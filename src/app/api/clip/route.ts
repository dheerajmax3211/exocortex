import { NextResponse, after } from 'next/server';
import dns from 'node:dns/promises';
import net from 'node:net';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import * as db from '@/lib/db';
import { chatJSON, getEnvConfig } from '@/lib/llm';
import { extractNamedEntities } from '@/lib/ml/ner';
import { scoreEntryClauses } from '@/lib/ml/sentiment';
import {
  retrieveHighRecallCandidates,
  resolveEntitiesBatch,
  stringSimilarity,
} from '@/lib/entity-resolution';
import {
  restructureHierarchicalExtraction,
  isDomainHubName,
  isCategoryName,
} from '@/lib/graph-hierarchy';
import { placeNewEntity } from '@/lib/graph/layout';

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_READABLE_CHARS = 4000;

const ALLOWED_CONTENT_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'text/plain',
  'text/markdown',
]);

const CLOUD_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  'fd00:ec2::254',
]);

const NOISE_ENTITY_NAMES = new Set([
  'today', 'yesterday', 'tomorrow', 'tonight', 'morning', 'evening', 'night',
  'thing', 'things', 'stuff', 'something', 'anything', 'nothing', 'everything',
  'someone', 'anyone', 'everyone', 'people', 'person', 'place', 'time', 'day', 'week', 'month', 'year',
]);

const clipRequestSchema = z.object({
  url: z.string().trim().url(),
  title: z.string().trim().max(500).optional(),
  selectedText: z.string().trim().max(20000).optional(),
});

const extractionSchema = z.object({
  event_date: z.string().nullable().optional().default(null),
  date_end: z.string().nullable().optional().default(null),
  date_precision: z.enum(['day', 'month', 'year', 'period', 'unknown']).default('unknown'),
  entities: z.array(z.object({
    temp_id: z.string(),
    type: z.enum(['person', 'place', 'restaurant', 'dish', 'movie', 'show', 'book', 'school', 'org', 'period', 'event', 'item', 'other']),
    name: z.string(),
    aliases: z.array(z.string()).default([]),
    summary: z.string().nullable().optional(),
    props: z.record(z.string(), z.any()).default({}),
    match: z.object({
      existing_id: z.string().nullable(),
      confidence: z.number(),
      candidate_names: z.array(z.string()).optional(),
    }).nullable().optional(),
  })),
  edges: z.array(z.object({
    src_temp_id: z.string(),
    dst_temp_id: z.string(),
    relation: z.string(),
    props: z.record(z.string(), z.any()).default({}),
  })).default([]),
  facts: z.array(z.object({
    entity_temp_id: z.string(),
    key: z.string(),
    value: z.string(),
    valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  })).default([]),
});

const EXTRACTION_SCHEMA_DESC = `{
  "event_date": "YYYY-MM-DD or null",
  "date_end": "YYYY-MM-DD or null",
  "date_precision": "day | month | year | period | unknown",
  "entities": [
    {
      "temp_id": "string ('me' for root user)",
      "type": "person | place | restaurant | dish | movie | show | book | school | org | period | event | item | other",
      "name": "Full canonical name",
      "aliases": ["string"],
      "summary": "1-sentence summary or null",
      "props": {},
      "match": { "existing_id": "uuid or null", "confidence": 1.0 }
    }
  ],
  "edges": [
    { "src_temp_id": "string", "dst_temp_id": "string", "relation": "string", "props": {} }
  ],
  "facts": [
    {
      "entity_temp_id": "string",
      "key": "string",
      "value": "string",
      "valid_from": "YYYY-MM-DD or null"
    }
  ]
}`;

class UrlValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UrlValidationError';
  }
}

class FetchContentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FetchContentError';
  }
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin');
  if (!origin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

function jsonWithCors(req: Request, data: any, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: getCorsHeaders(req),
  });
}

function normalizeHost(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
}

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map(p => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some(n => n < 0 || n > 255)) return null;
  return nums;
}

function isMetadataIp(ip: string): boolean {
  const norm = normalizeHost(ip);
  if (CLOUD_METADATA_HOSTS.has(norm)) return true;
  if (norm.startsWith('::ffff:')) {
    const mapped = norm.slice('::ffff:'.length);
    if (CLOUD_METADATA_HOSTS.has(mapped)) return true;
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      if (CLOUD_METADATA_HOSTS.has(dotted)) return true;
    }
  }
  return false;
}

function isPrivateOrDisallowedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip);
  if (!octets) return true;
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (includes 100.100.100.200)
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrDisallowedIp(ip: string): boolean {
  const norm = normalizeHost(ip);
  if (isMetadataIp(norm)) return true;

  const ipVersion = net.isIP(norm);
  if (ipVersion === 4) {
    return isPrivateOrDisallowedIpv4(norm);
  }
  if (ipVersion === 6) {
    if (norm === '::' || norm === '::1') return true;
    if (norm.startsWith('::ffff:')) {
      const rest = norm.slice('::ffff:'.length);
      if (net.isIP(rest) === 4) {
        return isPrivateOrDisallowedIpv4(rest);
      }
      const hexMatch = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (hexMatch) {
        const hi = parseInt(hexMatch[1], 16);
        const lo = parseInt(hexMatch[2], 16);
        const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrDisallowedIpv4(dotted);
      }
      return true;
    }
    const firstHextet = parseInt(norm.split(':')[0] || '0', 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10
    if ((firstHextet & 0xff00) === 0xff00) return true; // multicast
    return false;
  }

  return true;
}

async function assertUrlSafeForFetch(targetUrl: URL): Promise<void> {
  if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') {
    throw new UrlValidationError('Only http and https URLs are supported');
  }

  const host = normalizeHost(targetUrl.hostname);
  if (!host) {
    throw new UrlValidationError('URL hostname is required');
  }

  // Unconditionally block cloud metadata endpoints in every environment
  if (CLOUD_METADATA_HOSTS.has(host) || isMetadataIp(host)) {
    throw new UrlValidationError('Access to cloud metadata endpoints is blocked');
  }

  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      throw new UrlValidationError('Access to private or local hosts is blocked');
    }

    if (net.isIP(host) !== 0) {
      if (isPrivateOrDisallowedIp(host)) {
        throw new UrlValidationError('Access to private or loopback IP addresses is blocked');
      }
      return;
    }

    let records: Array<{ address: string; family: number }>;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new UrlValidationError('Could not resolve target hostname');
    }

    if (!records || records.length === 0) {
      throw new UrlValidationError('Could not resolve target hostname');
    }

    for (const rec of records) {
      if (isPrivateOrDisallowedIp(rec.address)) {
        throw new UrlValidationError('Target hostname resolved to a private or disallowed IP');
      }
    }
  } else if (net.isIP(host) === 0 && host !== 'localhost') {
    // Even in development, guard against DNS rebinding directly to cloud metadata IPs
    try {
      const records = await dns.lookup(host, { all: true });
      for (const rec of records) {
        if (isMetadataIp(rec.address)) {
          throw new UrlValidationError('Target hostname resolved to a blocked metadata IP');
        }
      }
    } catch (err) {
      if (err instanceof UrlValidationError) throw err;
      // Ignore transient DNS failure in dev; fetch will handle it gracefully
    }
  }
}

function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#x27;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
    '&mdash;': '—',
    '&ndash;': '–',
    '&hellip;': '...',
    '&rsquo;': '’',
    '&lsquo;': '‘',
    '&rdquo;': '”',
    '&ldquo;': '“',
  };

  return input
    .replace(/&(amp|lt|gt|quot|apos|nbsp|mdash|ndash|hellip|rsquo|lsquo|rdquo|ldquo|#39|#x27);/gi, (m) => {
      return named[m.toLowerCase()] ?? m;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function extractMetaContent(html: string, keys: string[]): string | null {
  const metaTagRegex = /<meta\s+[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = metaTagRegex.exec(html)) !== null) {
    const tag = match[0];
    const attrNameMatch = tag.match(/(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const attrName = (attrNameMatch?.[1] || attrNameMatch?.[2] || attrNameMatch?.[3] || '').toLowerCase().trim();
    if (!attrName || !keys.includes(attrName)) continue;

    const contentMatch = tag.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const contentVal = (contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3] ?? '').trim();
    if (contentVal) {
      return decodeHtmlEntities(contentVal).replace(/\s+/g, ' ').trim();
    }
  }
  return null;
}

function extractTagInnerText(html: string, tagName: string): string | null {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = html.match(re);
  return match ? match[1] : null;
}

function parseHtmlContent(html: string): {
  ogTitle: string | null;
  twitterTitle: string | null;
  docTitle: string | null;
  description: string | null;
  readableText: string;
} {
  const ogTitle = extractMetaContent(html, ['og:title']);
  const twitterTitle = extractMetaContent(html, ['twitter:title']);
  const rawTitleTag = extractTagInnerText(html, 'title');
  const docTitle = rawTitleTag
    ? decodeHtmlEntities(rawTitleTag.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() || null
    : null;

  const description = extractMetaContent(html, ['og:description', 'description', 'twitter:description']);

  // Remove non-readable / chrome sections
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  const primaryContainer =
    ['article', 'main', 'body']
      .map(tag => extractTagInnerText(cleaned, tag))
      .find((c): c is string => Boolean(c && c.replace(/<[^>]+>/g, '').trim())) ??
    cleaned;

  const withSpacing = primaryContainer
    .replace(/<(?:br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|section|article|li|h[1-6]|tr|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const decoded = decodeHtmlEntities(withSpacing)
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

  return {
    ogTitle,
    twitterTitle,
    docTitle,
    description,
    readableText: decoded.slice(0, MAX_READABLE_CHARS),
  };
}

async function fetchReadableUrl(initialUrl: URL): Promise<{
  finalUrl: string;
  ogTitle: string | null;
  twitterTitle: string | null;
  docTitle: string | null;
  description: string | null;
  readableText: string;
}> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertUrlSafeForFetch(currentUrl);

    let res: Response;
    try {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': 'VirtualDheeraj-Clipper/1.0',
          'Accept': 'text/html,application/xhtml+xml,text/plain,text/markdown;q=0.9,*/*;q=0.1',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (err: any) {
      throw new FetchContentError(err?.message || 'Failed to fetch URL');
    }

    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => {});
      const location = res.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new FetchContentError('Too many or invalid redirects');
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new FetchContentError('Invalid redirect location');
      }
      currentUrl = nextUrl;
      continue;
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new FetchContentError(`Remote server returned HTTP ${res.status}`);
    }

    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
      await res.body?.cancel().catch(() => {});
      throw new FetchContentError(`Disallowed content-type: ${contentType || 'unknown'}`);
    }

    const contentLengthHeader = res.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > MAX_RESPONSE_BYTES) {
        await res.body?.cancel().catch(() => {});
        throw new FetchContentError('Response exceeds 2 MB size cap');
      }
    }

    let rawBody = '';
    if (res.body) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            totalBytes += value.byteLength;
            if (totalBytes > MAX_RESPONSE_BYTES) {
              await reader.cancel().catch(() => {});
              throw new FetchContentError('Response exceeded 2 MB size cap');
            }
            chunks.push(value);
          }
        }
      } finally {
        reader.releaseLock();
      }

      const combined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      rawBody = new TextDecoder('utf-8', { fatal: false }).decode(combined);
    } else {
      rawBody = (await res.text()).slice(0, MAX_RESPONSE_BYTES);
    }

    if (contentType === 'text/plain' || contentType === 'text/markdown') {
      const cleanPlain = rawBody.replace(/\r\n/g, '\n').trim().slice(0, MAX_READABLE_CHARS);
      return {
        finalUrl: currentUrl.toString(),
        ogTitle: null,
        twitterTitle: null,
        docTitle: null,
        description: null,
        readableText: cleanPlain,
      };
    }

    const parsed = parseHtmlContent(rawBody);
    return {
      finalUrl: currentUrl.toString(),
      ...parsed,
    };
  }

  throw new FetchContentError('Exceeded maximum redirect hops');
}

function buildSummary(
  preferredSummary: string | null | undefined,
  description: string | null,
  selectedText: string,
  readableText: string,
  title: string,
  hostname: string
): string {
  const candidates = [preferredSummary, description, selectedText, readableText];
  for (const raw of candidates) {
    const clean = (raw || '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length < 10) continue;

    const sentences = clean.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [clean];
    let combined = sentences[0].trim();
    if (sentences.length > 1 && combined.length < 140) {
      const second = sentences[1].trim();
      if (combined.length + second.length + 1 <= 280) {
        combined = `${combined} ${second}`;
      }
    }
    if (combined.length > 280) {
      combined = `${combined.slice(0, 277).replace(/\s+\S*$/, '').trim()}...`;
    }
    if (combined) return combined;
  }

  const fallback = `Clipped "${title}" from ${hostname}.`;
  return fallback.slice(0, 280);
}

function isLlmConfigured(): boolean {
  const { provider, apiKey } = getEnvConfig();
  if (provider === 'ollama' || provider === 'local' || provider === 'lmstudio') {
    return true;
  }
  return Boolean(
    apiKey ||
    process.env.OPENAI_API_KEY ||
    process.env.GROQ_API_KEY
  );
}

function buildClipDeterministicExtraction(
  resolvedTitle: string,
  resolvedUrl: string,
  clipSummary: string,
  rawText: string,
  meName: string,
  nerSpans: Array<{ text: string; type: string; score?: number }>,
  candidates: any[]
) {
  const entities: any[] = [
    {
      temp_id: 'me',
      type: 'person',
      name: meName,
      aliases: ['me', 'i', 'myself'],
      summary: null,
      props: {},
    },
  ];
  const edges: any[] = [];
  const facts: any[] = [];
  const seenNames = new Set<string>([meName.toLowerCase()]);

  const nerTypeMap: Record<string, string> = {
    PER: 'person',
    PERSON: 'person',
    LOC: 'place',
    GPE: 'place',
    ORG: 'org',
    MISC: 'other',
  };

  let idx = 1;
  for (const span of nerSpans) {
    const clean = span.text.trim();
    const norm = clean.toLowerCase();
    if (!clean || clean.length < 2 || NOISE_ENTITY_NAMES.has(norm) || seenNames.has(norm)) continue;
    seenNames.add(norm);

    const candidate = candidates.find(
      c => c.name?.toLowerCase() === norm || (c.aliases || []).some((a: string) => a.toLowerCase() === norm)
    );
    const tempId = `ner_${idx++}`;
    entities.push({
      temp_id: tempId,
      type: candidate?.type || nerTypeMap[span.type.toUpperCase()] || 'other',
      name: candidate?.name || clean,
      aliases: [],
      summary: candidate?.summary || null,
      props: {},
      match: candidate ? { existing_id: candidate.id, confidence: 0.9 } : null,
    });
    edges.push({ src_temp_id: 'me', dst_temp_id: tempId, relation: 'clipped_about', props: {} });
  }

  const lowerText = rawText.toLowerCase();
  for (const c of candidates) {
    if (!c.name || c.id === candidates[0]?.id) continue;
    const norm = c.name.toLowerCase();
    if (seenNames.has(norm) || norm.length < 3) continue;
    if (lowerText.includes(norm)) {
      seenNames.add(norm);
      const tempId = `cand_${idx++}`;
      entities.push({
        temp_id: tempId,
        type: c.type || 'other',
        name: c.name,
        aliases: [],
        summary: c.summary || null,
        props: {},
        match: { existing_id: c.id, confidence: 0.95 },
      });
      edges.push({ src_temp_id: 'me', dst_temp_id: tempId, relation: 'clipped_about', props: {} });
    }
  }

  // Always guarantee a primary clipped page entity if no non-me entity was extracted
  if (entities.length === 1) {
    const pageName = resolvedTitle.trim().slice(0, 140) || new URL(resolvedUrl).hostname;
    const tempId = `clip_page_${idx++}`;
    entities.push({
      temp_id: tempId,
      type: 'item',
      name: pageName,
      aliases: [],
      summary: clipSummary,
      props: { source_url: resolvedUrl },
      match: null,
    });
    edges.push({ src_temp_id: 'me', dst_temp_id: tempId, relation: 'clipped_page', props: {} });
  }

  return {
    event_date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
    date_end: null,
    date_precision: 'day' as const,
    entities,
    edges,
    facts,
  };
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(req),
  });
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return jsonWithCors(req, { error: 'Unauthorized' }, 401);
    }

    let rawJson: unknown;
    try {
      rawJson = await req.json();
    } catch {
      return jsonWithCors(req, { error: 'Invalid JSON request body' }, 400);
    }

    const parsedBody = clipRequestSchema.safeParse(rawJson);
    if (!parsedBody.success) {
      return jsonWithCors(
        req,
        { error: parsedBody.error.issues[0]?.message || 'Invalid request payload' },
        400
      );
    }

    const { url, title: bodyTitle, selectedText: bodySelectedText } = parsedBody.data;

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return jsonWithCors(req, { error: 'Invalid URL' }, 400);
    }

    // Validate protocol + SSRF guard on initial URL before any fetch or fallback
    try {
      await assertUrlSafeForFetch(parsedUrl);
    } catch (err) {
      if (err instanceof UrlValidationError) {
        return jsonWithCors(req, { error: err.message }, 400);
      }
      throw err;
    }

    const cleanBodyTitle = bodyTitle?.trim() || '';
    const cleanSelectedText = bodySelectedText?.trim() || '';

    let fetchedMeta: {
      finalUrl: string;
      ogTitle: string | null;
      twitterTitle: string | null;
      docTitle: string | null;
      description: string | null;
      readableText: string;
    } = {
      finalUrl: parsedUrl.toString(),
      ogTitle: null,
      twitterTitle: null,
      docTitle: null,
      description: null,
      readableText: '',
    };

    if (!cleanSelectedText || !cleanBodyTitle) {
      try {
        fetchedMeta = await fetchReadableUrl(parsedUrl);
      } catch (err) {
        if (err instanceof UrlValidationError) {
          return jsonWithCors(req, { error: err.message }, 400);
        }
        if (!cleanSelectedText && !cleanBodyTitle) {
          return jsonWithCors(
            req,
            { error: 'Could not fetch readable content from URL' },
            422
          );
        }
        console.warn('[clip] Fetch fallback activated with supplied title/selectedText:', err);
      }
    }

    const resolvedTitle =
      cleanBodyTitle ||
      fetchedMeta.ogTitle ||
      fetchedMeta.twitterTitle ||
      fetchedMeta.docTitle ||
      parsedUrl.hostname;

    const initialSummary = buildSummary(
      null,
      fetchedMeta.description,
      cleanSelectedText,
      fetchedMeta.readableText,
      resolvedTitle,
      parsedUrl.hostname
    );

    const rawText = [
      `Title: ${resolvedTitle}`,
      `URL: ${parsedUrl.toString()}`,
      fetchedMeta.description ? `Description: ${fetchedMeta.description}` : '',
      cleanSelectedText ? `Selected Quote:\n${cleanSelectedText}` : '',
      fetchedMeta.readableText ? `Content:\n${fetchedMeta.readableText}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    // 1. Insert draft entry
    const { data: entry, error: entryError } = await supabase
      .from('entries')
      .insert({
        user_id: user.id,
        raw_text: rawText,
        source: 'web_clip',
        status: 'draft',
      })
      .select('id')
      .single();

    if (entryError || !entry) {
      console.error('[clip] Entry insert error:', entryError);
      return jsonWithCors(req, { error: 'Failed to create web clip entry' }, 500);
    }

    // 2. Local ML NER + sentiment + candidate retrieval
    const [nerSpans, sentimentScores, meEntity] = await Promise.all([
      extractNamedEntities(rawText),
      scoreEntryClauses(rawText),
      db.getOrCreateMeEntity(supabase, user.id),
    ]);

    try {
      if (nerSpans.length > 0) {
        await supabase.from('entry_ner_spans').insert(
          nerSpans.map(s => ({ entry_id: entry.id, text: s.text, type: s.type, score: s.score }))
        );
      }
      if (sentimentScores.length > 0) {
        await supabase.from('entry_sentiment_scores').insert(
          sentimentScores.map(s => ({ entry_id: entry.id, clause: s.clause, label: s.label, score: s.score }))
        );
      }
    } catch {
      // Optional ML inspection tables may not exist in all environments
    }

    const candidateSearchText = nerSpans.length > 0
      ? `${rawText.slice(0, 1500)} ${nerSpans.map(s => s.text).join(' ')}`
      : rawText.slice(0, 1500);

    const highRecall = await retrieveHighRecallCandidates(supabase, user.id, candidateSearchText);
    const candidateMap = new Map<string, any>();
    for (const h of highRecall.slice(0, 24)) {
      candidateMap.set(h.id, h);
    }
    const candidates: any[] = Array.from(candidateMap.values());
    const meIdx = candidates.findIndex(c => c.id === meEntity.id);
    if (meIdx >= 0) candidates.splice(meIdx, 1);
    candidates.unshift({
      id: meEntity.id,
      type: 'person',
      name: meEntity.name,
      aliases: meEntity.aliases || ['me', 'i', 'myself'],
      summary: 'The user / author of these memories',
    });

    // 3. Entity & summary extraction via chatJSON with deterministic fallback
    let extraction: z.infer<typeof extractionSchema>;

    if (isLlmConfigured()) {
      try {
        const candidateIds = candidates.map(c => c.id);
        const { data: candidateEdges } = await supabase
          .from('edges')
          .select('src, dst, relation')
          .in('src', candidateIds)
          .is('deleted_at', null)
          .limit(50);

        const idToName = new Map(candidates.map(c => [c.id, c.name]));
        const enrichedCandidates = candidates.map(c => {
          const related = (candidateEdges || [])
            .filter(e => e.src === c.id)
            .slice(0, 3)
            .map(e => `${e.relation}->${idToName.get(e.dst) || 'node'}`);

          const obj: any = { id: c.id, name: c.name, type: c.type };
          if (c.aliases && c.aliases.length > 0) obj.aliases = c.aliases;
          if (related.length > 0) obj.edges = related;
          return obj;
        });

        const currentIst = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
        const systemPrompt = `You are the knowledge graph extraction engine for Virtual Brain.
Current Date & Time in IST: ${currentIst}.
The user just clipped a web page into their personal knowledge graph.

EXTRACTION RULES:
1. ROOT USER IDENTITY ('me'):
- The user/author is "${meEntity.name}" (ID: "${meEntity.id}"). Always use temp_id='me' with type='person'.
2. WEB CLIP ENTITIES:
- Extract the primary topic, product, article, person, place, organization, or concept from the clipped page (max 6-8 salient entities).
- Keep entity summaries concise (1 sentence max).
- Check "Candidate Existing Entities in Graph". If an entity refers to a candidate, set match: { existing_id: "<candidate.id>", confidence: 1.0 }.
- Extract specific key facts, specs, or dates into facts.`;

        const llmPromise = chatJSON({
          system: systemPrompt,
          prompt: `Web Clip Content:\n${rawText.slice(0, 4500)}\n\nCandidate Existing Entities in Graph:\n${JSON.stringify(enrichedCandidates)}`,
          schema: extractionSchema,
          schemaDescription: EXTRACTION_SCHEMA_DESC,
        });

        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('LLM extraction timed out')), 20_000)
        );

        extraction = await Promise.race([llmPromise, timeoutPromise]);
      } catch (llmErr: any) {
        console.warn('[clip] LLM extraction failed, using deterministic fallback:', llmErr?.message || llmErr);
        extraction = buildClipDeterministicExtraction(
          resolvedTitle,
          parsedUrl.toString(),
          initialSummary,
          rawText,
          meEntity.name,
          nerSpans,
          candidates
        );
      }
    } else {
      extraction = buildClipDeterministicExtraction(
        resolvedTitle,
        parsedUrl.toString(),
        initialSummary,
        rawText,
        meEntity.name,
        nerSpans,
        candidates
      );
    }

    // Deduplicate & ensure 'me' and at least one non-me entity exist
    const mergedEntities = new Map<string, any>();
    const tempIdMapping = new Map<string, string>();
    mergedEntities.set('me', {
      temp_id: 'me',
      type: 'person',
      name: meEntity.name,
      aliases: meEntity.aliases || ['me', 'i', 'myself'],
      summary: null,
      props: {},
    });
    tempIdMapping.set('me', 'me');

    for (const ent of extraction.entities || []) {
      if (ent.temp_id === 'me') {
        const existingMe = mergedEntities.get('me');
        existingMe.props = { ...existingMe.props, ...(ent.props || {}) };
        tempIdMapping.set('me', 'me');
        continue;
      }

      const normName = (ent.name || '').toLowerCase().trim();
      if (!normName || NOISE_ENTITY_NAMES.has(normName)) continue;

      let matchedKey: string | null = null;
      for (const [key, existing] of mergedEntities.entries()) {
        if (key === 'me') continue;
        if (key === normName || stringSimilarity(ent.name, existing.name) >= 0.85) {
          matchedKey = key;
          break;
        }
      }

      if (matchedKey) {
        const existing = mergedEntities.get(matchedKey);
        tempIdMapping.set(ent.temp_id, existing.temp_id);
        existing.aliases = Array.from(new Set([...(existing.aliases || []), ...(ent.aliases || []), ent.name]));
        if (ent.summary && !existing.summary) existing.summary = ent.summary;
        if (ent.match?.existing_id && !existing.match?.existing_id) existing.match = ent.match;
      } else {
        mergedEntities.set(normName, ent);
        tempIdMapping.set(ent.temp_id, ent.temp_id);
      }
    }

    // Ensure at least one clipped item/other entity exists if extraction returned only 'me'
    const nonMeCount = Array.from(mergedEntities.values()).filter(
      e => e.temp_id !== 'me' && !isDomainHubName(e.name) && !isCategoryName(e.name)
    ).length;

    const remappedEdges = (extraction.edges || []).map(edge => ({
      ...edge,
      src_temp_id: tempIdMapping.get(edge.src_temp_id) || edge.src_temp_id,
      dst_temp_id: tempIdMapping.get(edge.dst_temp_id) || edge.dst_temp_id,
    }));

    const remappedFacts = (extraction.facts || []).map(fact => ({
      ...fact,
      entity_temp_id: tempIdMapping.get(fact.entity_temp_id) || fact.entity_temp_id,
    }));

    if (nonMeCount === 0) {
      const pageTempId = 'clip_page_1';
      mergedEntities.set(resolvedTitle.toLowerCase(), {
        temp_id: pageTempId,
        type: 'item',
        name: resolvedTitle.slice(0, 140),
        aliases: [],
        summary: initialSummary,
        props: { source_url: parsedUrl.toString() },
        match: null,
      });
      remappedEdges.push({
        src_temp_id: 'me',
        dst_temp_id: pageTempId,
        relation: 'clipped_page',
        props: {},
      });
    }

    const validTempIds = new Set(Array.from(mergedEntities.values()).map(e => e.temp_id));
    const uniqueEdges = remappedEdges.filter(
      e => e.src_temp_id && e.dst_temp_id && e.src_temp_id !== e.dst_temp_id &&
        validTempIds.has(e.src_temp_id) && validTempIds.has(e.dst_temp_id)
    );

    // 4. Hierarchical restructuring (preserves Domain Hubs -> Categories -> Entities)
    const hierarchicalResult = await restructureHierarchicalExtraction(
      Array.from(mergedEntities.values()),
      uniqueEdges,
      remappedFacts,
      candidates
    );

    const primaryExtractedEntity = hierarchicalResult.entities.find(
      e =>
        e.temp_id !== 'me' &&
        !e.props?.is_domain_hub &&
        !e.props?.is_category &&
        !isDomainHubName(e.name) &&
        !isCategoryName(e.name)
    );

    const summary = buildSummary(
      primaryExtractedEntity?.summary,
      fetchedMeta.description,
      cleanSelectedText,
      fetchedMeta.readableText,
      resolvedTitle,
      parsedUrl.hostname
    );

    // 5. Entity Resolution & Direct Batch Writes (matching /api/ingest/commit)
    const entityIdMap: Record<string, string> = {
      me: meEntity.id,
      Me: meEntity.id,
      ME: meEntity.id,
    };
    if (meEntity.name) {
      entityIdMap[meEntity.name.toLowerCase()] = meEntity.id;
    }
    for (const a of meEntity.aliases || []) {
      entityIdMap[a.toLowerCase()] = meEntity.id;
    }

    const { data: dbEntities } = await supabase
      .from('entities')
      .select('id, name, type, aliases, summary, props, start_date, end_date')
      .eq('user_id', user.id)
      .is('deleted_at', null);

    const activeEntities: any[] = [...(dbEntities || [])];

    // Order entities so primary clipped entities precede structural hubs/categories
    const orderedEntities = [...hierarchicalResult.entities].sort((a, b) => {
      const aStruct = a.props?.is_domain_hub || a.props?.is_category || isDomainHubName(a.name) || isCategoryName(a.name) ? 1 : 0;
      const bStruct = b.props?.is_domain_hub || b.props?.is_category || isDomainHubName(b.name) || isCategoryName(b.name) ? 1 : 0;
      return aStruct - bStruct;
    });

    const entitiesToResolve = orderedEntities.filter((ent: any) => {
      const isMe =
        ent.temp_id?.toLowerCase() === 'me' ||
        ent.name?.toLowerCase() === 'me' ||
        ent.name?.toLowerCase() === meEntity.name?.toLowerCase() ||
        (meEntity.aliases || []).some((a: string) => a.toLowerCase() === ent.name?.toLowerCase()) ||
        ent.match?.existing_id === meEntity.id;

      const modelMatchId = ent.match?.existing_id;
      const hasValidModelMatch = modelMatchId && ent.match?.confidence && ent.match.confidence > 0.8 && activeEntities.some(e =>
        e.id === modelMatchId && (!ent.type || e.type === ent.type)
      );

      return !isMe && !hasValidModelMatch;
    });

    const batchResults = resolveEntitiesBatch(
      entitiesToResolve,
      hierarchicalResult.edges,
      activeEntities
    );

    const createdEntities: string[] = [];
    const newEntitiesToInsert: any[] = [];
    const entityUpdates: Array<{ id: string; props: Record<string, any> }> = [];
    const responseEntities: Array<{ id: string; name: string; type: string }> = [];
    const primaryClippedEntityIds: string[] = [];

    for (const ent of orderedEntities) {
      const isMe =
        ent.temp_id?.toLowerCase() === 'me' ||
        ent.name?.toLowerCase() === 'me' ||
        ent.name?.toLowerCase() === meEntity.name?.toLowerCase() ||
        (meEntity.aliases || []).some((a: string) => a.toLowerCase() === ent.name?.toLowerCase()) ||
        ent.match?.existing_id === meEntity.id;

      if (isMe) {
        entityIdMap[ent.temp_id] = meEntity.id;
        continue;
      }

      const isStructural =
        Boolean(ent.props?.is_domain_hub) ||
        Boolean(ent.props?.is_category) ||
        isDomainHubName(ent.name) ||
        isCategoryName(ent.name);

      let matchedExistingId: string | null = null;
      let matchedExistingEntity: any = null;

      const candidate =
        ent.match?.existing_id && ent.match.confidence > 0.8
          ? activeEntities.find(e => e.id === ent.match?.existing_id)
          : undefined;

      if (candidate && (!ent.type || candidate.type === ent.type)) {
        matchedExistingId = candidate.id;
        matchedExistingEntity = candidate;
      } else {
        const resolution = batchResults[ent.temp_id];
        if (resolution && resolution.matchType !== 'ambiguous' && resolution.confidence >= 0.85) {
          matchedExistingId = resolution.matchedId;
          matchedExistingEntity = resolution.existingEntity;
        }
      }

      let realEntityId: string;
      let resolvedEntityName = ent.name;
      let resolvedEntityType = ent.type;

      if (matchedExistingId) {
        realEntityId = matchedExistingId;
        entityIdMap[ent.temp_id] = matchedExistingId;
        resolvedEntityName = matchedExistingEntity?.name || ent.name;
        resolvedEntityType = matchedExistingEntity?.type || ent.type;

        const updates: Record<string, any> = {};
        if (ent.props && Object.keys(ent.props).length > 0) {
          updates.props = { ...(matchedExistingEntity?.props || {}), ...ent.props };
        }
        if (ent.summary && (!matchedExistingEntity?.summary || ent.summary.length > matchedExistingEntity.summary.length)) {
          updates.summary = ent.summary;
        }
        if (ent.aliases && ent.aliases.length > 0) {
          updates.aliases = Array.from(new Set([...(matchedExistingEntity?.aliases || []), ...ent.aliases]));
        }
        if (Object.keys(updates).length > 0) {
          entityUpdates.push({ id: matchedExistingId, props: updates });
        }
      } else {
        realEntityId = crypto.randomUUID();
        entityIdMap[ent.temp_id] = realEntityId;
        createdEntities.push(realEntityId);

        const newRecord = {
          id: realEntityId,
          user_id: user.id,
          type: ent.type,
          name: ent.name,
          aliases: ent.aliases || [],
          summary: ent.summary || (!isStructural ? summary : null),
          props: {
            ...(ent.props || {}),
            ...(!isStructural ? { source_url: parsedUrl.toString() } : {}),
          },
          created_from_entry: entry.id,
        };
        newEntitiesToInsert.push(newRecord);
        activeEntities.push(newRecord);
      }

      if (!isStructural) {
        if (!responseEntities.some(r => r.id === realEntityId)) {
          responseEntities.push({
            id: realEntityId,
            name: resolvedEntityName,
            type: resolvedEntityType,
          });
        }
        if (!primaryClippedEntityIds.includes(realEntityId)) {
          primaryClippedEntityIds.push(realEntityId);
        }
      }
    }

    // Anti-Bypass Guard matching src/app/api/ingest/commit/route.ts
    const entitiesWithParents = new Set<string>();
    for (const edge of hierarchicalResult.edges) {
      const s = entityIdMap[edge.src_temp_id];
      const d = entityIdMap[edge.dst_temp_id];
      if (s && d && s !== meEntity.id) {
        entitiesWithParents.add(d);
      }
    }

    const isPermittedRootAnchor = (ent: any): boolean => {
      if (!ent) return false;
      if (ent.props?.is_domain_hub || isDomainHubName(ent.name)) return true;
      if (ent.type === 'person' && /parents|mother|father|mom|dad|wife|husband|brother|sister/i.test(ent.name)) return true;
      if (ent.type === 'org' && /neustar|transunion/i.test(ent.name)) return true;
      if (ent.type === 'place' && /bangalore|bengaluru|karnataka/i.test(ent.name)) return true;
      if (ent.type === 'event' && /trip|vacation|wedding|graduation|birth/i.test(ent.name)) return true;
      if (ent.name?.toLowerCase().includes('reflection') || ent.name?.toLowerCase().includes('reset')) return true;
      return false;
    };

    const eventDate = extraction.event_date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const edgeWrites: any[] = [];
    const bypassFacts: any[] = [];

    for (const edge of hierarchicalResult.edges) {
      const srcId = entityIdMap[edge.src_temp_id];
      const dstId = entityIdMap[edge.dst_temp_id];
      if (!srcId || !dstId || srcId === dstId) continue;

      const isDirectMeEdge = srcId === meEntity.id || dstId === meEntity.id;
      if (isDirectMeEdge) {
        const otherId = srcId === meEntity.id ? dstId : srcId;
        const otherEntity = activeEntities.find(e => e.id === otherId);

        if (otherEntity && (entitiesWithParents.has(otherId) || !isPermittedRootAnchor(otherEntity))) {
          if (
            edge.relation &&
            !['explores', 'passionate_about', 'aiming_for', 'has_preference', 'enjoys', 'trains', 'works_in', 'manages', 'travels_to', 'reflected_on'].includes(edge.relation)
          ) {
            bypassFacts.push({
              user_id: user.id,
              entity_id: otherId,
              key: 'status',
              value: edge.relation,
              entry_id: entry.id,
            });
          }
          continue;
        }
      }

      edgeWrites.push({
        user_id: user.id,
        src: srcId,
        dst: dstId,
        relation: edge.relation,
        props: edge.props || {},
        entry_id: entry.id,
        occurred_on: eventDate || null,
        valid_from: eventDate || null,
        learned_at: new Date().toISOString(),
      });
    }

    const factWrites: any[] = [...bypassFacts];
    for (const fact of hierarchicalResult.facts || []) {
      const entityId = entityIdMap[fact.entity_temp_id];
      if (entityId) {
        factWrites.push({
          user_id: user.id,
          entity_id: entityId,
          key: fact.key,
          value: fact.value,
          entry_id: entry.id,
          valid_from: (fact as any).valid_from || eventDate || null,
        });
      }
    }

    // Record source_url fact on primary clipped entities
    for (const primaryId of primaryClippedEntityIds.slice(0, 3)) {
      const alreadyHasSourceUrl = factWrites.some(
        f => f.entity_id === primaryId && f.key === 'source_url' && f.value === parsedUrl.toString()
      );
      if (!alreadyHasSourceUrl) {
        factWrites.push({
          user_id: user.id,
          entity_id: primaryId,
          key: 'source_url',
          value: parsedUrl.toString(),
          entry_id: entry.id,
          valid_from: eventDate || null,
        });
      }
    }

    const uniqueEntityIds = Array.from(new Set(Object.values(entityIdMap).filter(Boolean)));
    const junctionWrites = uniqueEntityIds.map(realId => ({
      entry_id: entry.id,
      entity_id: realId,
    }));

    // Insert new entities first so FK references in edges, facts, and entry_entities succeed
    if (newEntitiesToInsert.length > 0) {
      const { error: entityInsertError } = await supabase
        .from('entities')
        .insert(newEntitiesToInsert);
      if (entityInsertError) {
        console.error('[clip] Entity insert error:', entityInsertError);
        throw new Error(entityInsertError.message || 'Database write failed during clip entity insert');
      }
    }

    // Parallel batch writes for dependent rows and updates
    const writeResults = await Promise.all([
      edgeWrites.length > 0
        ? supabase.from('edges').insert(edgeWrites)
        : Promise.resolve({ error: null }),
      factWrites.length > 0
        ? supabase.from('facts').insert(factWrites)
        : Promise.resolve({ error: null }),
      junctionWrites.length > 0
        ? supabase.from('entry_entities').upsert(junctionWrites, { onConflict: 'entry_id, entity_id', ignoreDuplicates: true })
        : Promise.resolve({ error: null }),
      ...entityUpdates.map(u =>
        supabase.from('entities').update(u.props).eq('id', u.id).eq('user_id', user.id)
      ),
      supabase.from('entries').update({
        status: 'committed',
        event_date: eventDate || null,
      }).eq('id', entry.id).eq('user_id', user.id),
    ]);

    const writeErrors = writeResults.map((r: any) => r?.error).filter(Boolean);
    if (writeErrors.length > 0) {
      console.error('[clip] Commit batch write errors:', writeErrors);
      throw new Error(writeErrors[0].message || 'Database write failed during clip commit');
    }

    // Background enrichment: embeddings, force-layout placement, cognitive clusters
    after(async () => {
      if (newEntitiesToInsert.length > 0) {
        try {
          const { getEmbedding } = await import('@/lib/embeddings');
          await Promise.all(
            newEntitiesToInsert.map(async ent => {
              try {
                const embedding = await getEmbedding(`${ent.name} (${ent.type}): ${ent.summary || ''}`);
                await supabase.from('entities').update({ embedding }).eq('id', ent.id).eq('user_id', user.id);
              } catch (err) {
                console.warn('[clip] Background embedding update failed for', ent.name, err);
              }
            })
          );
        } catch (err) {
          console.warn('[clip] Embedding module import error:', err);
        }
      }

      for (const newId of createdEntities) {
        try {
          const newEdges = hierarchicalResult.edges
            .filter(e => entityIdMap[e.src_temp_id] === newId || entityIdMap[e.dst_temp_id] === newId)
            .map(e => ({
              src: entityIdMap[e.src_temp_id],
              dst: entityIdMap[e.dst_temp_id],
            }));
          await placeNewEntity(supabase, newId, newEdges, user.id);
        } catch (err) {
          console.warn('[clip] Background layout placement failed for', newId, err);
        }
      }

      try {
        const { updateCognitiveClusters } = await import('@/lib/community-clustering');
        await updateCognitiveClusters(supabase, user.id);
      } catch (err) {
        console.warn('[clip] Cluster update error:', err);
      }
    });

    const entityCount = responseEntities.length;
    return jsonWithCors(req, {
      success: true,
      entry_id: entry.id,
      url: parsedUrl.toString(),
      title: resolvedTitle,
      summary,
      entities: responseEntities,
      createdEntities,
      message: `Clipped "${resolvedTitle}" into your brain (${entityCount} ${entityCount === 1 ? 'entity' : 'entities'})`,
    });
  } catch (error: any) {
    console.error('[clip] Web clip error:', error);
    return jsonWithCors(req, { error: error?.message || 'Internal Server Error' }, 500);
  }
}
