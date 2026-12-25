import { analyzeEmotionalAffect, type AffectiveProfile } from '@/lib/cognitive-memory';
import { mapEntityToBrainLobe, type BrainLobeId } from '@/lib/graph/neural-atlas';

export type ChatExportFormat = 'chatgpt' | 'claude' | 'claude_memories' | 'generic' | 'unknown';

export type NoiseCategory =
  | 'code_debug'
  | 'generic_utility'
  | 'too_brief'
  | 'duplicate'
  | null;

export interface ParsedChatTurn {
  role: 'user' | 'assistant';
  text: string;
  timestampIso: string | null;
}

export interface ParsedChatConversation {
  externalId: string;
  sourceFormat: ChatExportFormat;
  title: string;
  createdAtIso: string;
  updatedAtIso: string;
  eventDate: string; // YYYY-MM-DD
  era: string; // e.g. "2025 Q2"
  year: number;
  userTurns: number;
  assistantTurns: number;
  userCharCount: number;
  turns: ParsedChatTurn[];
}

export interface ExtractedBootstrapEntity {
  name: string;
  type: 'person' | 'place' | 'project' | 'concept' | 'event' | 'activity' | 'goal' | 'media';
  domain: string;
  summary: string;
}

export interface AnalyzedBootstrapConversation {
  externalId: string;
  sourceFormat: ChatExportFormat;
  title: string;
  eventDate: string;
  createdAtIso: string;
  era: string;
  year: number;
  userTurns: number;
  userCharCount: number;
  salienceScore: number; // 0-100
  recommended: boolean;
  noiseCategory: NoiseCategory;
  noiseReason: string | null;
  signals: string[];
  lobe: BrainLobeId;
  domain: string;
  affect: AffectiveProfile;
  redactionCount: number;
  distilledMemory: string;
  distilledMemoryRaw: string;
  entities: ExtractedBootstrapEntity[];
  facts: Array<{ key: string; value: string }>;
}

export interface BootstrapPreviewSummary {
  format: ChatExportFormat;
  totalConversations: number;
  recommendedCount: number;
  filteredCount: number;
  noiseBreakdown: {
    code_debug: number;
    generic_utility: number;
    too_brief: number;
    duplicate: number;
  };
  dateRange: {
    earliest: string | null;
    latest: string | null;
  };
  eraHistogram: Array<{ era: string; total: number; recommended: number }>;
  lobeDistribution: Record<BrainLobeId, number>;
  topEntities: Array<{ name: string; type: string; count: number; domain: string }>;
  flashbulbCount: number;
  totalRedactions: number;
  conversations: AnalyzedBootstrapConversation[];
}

const CODE_FENCE_RE = /```[\s\S]*?```/g;
const STACK_TRACE_RE =
  /(TypeError:|ReferenceError:|SyntaxError:|Traceback \(most recent|at Object\.|npm ERR!|ModuleNotFoundError|NullPointerException|Segmentation fault|SELECT\s+\*\s+FROM|CREATE\s+TABLE|import\s+\{[^}]+\}\s+from|const\s+[a-zA-Z0-9_]+\s*=\s*\(|def\s+[a-zA-Z0-9_]+\(|function\s+[a-zA-Z0-9_]+\(|<[a-z]+[^>]*className=)/i;

const CODE_PROMPT_RE =
  /\b(fix this bug|fix this error|debug this|write a regex|regular expression|sql query|dockerfile|kubernetes|kubectl|terraform|webpack|eslint|typescript error|react hook|css flexbox|tailwind class|git rebase|git merge|python script to|bash script to|parse json|compile error|unit test for|refactor this function|optimize this query|leetcode|binary search tree|big o complexity)\b/i;

const UTILITY_PROMPT_RE =
  /\b(translate (this|the following)|summarize (this|the following) article|proofread|check grammar|rewrite this email|make this sound professional|convert \d+|what is the capital of|who invented|define |synonym for|antonym for|recipe for|calories in|difference between|write a poem about|explain like i'?m 5|act as a|ignore previous instructions)\b/i;

const FIRST_PERSON_PERSONAL_RE =
  /\b(i am|i'm|i feel|i felt|i've been|i have been|i want to|i decided|i realized|i learned|i regret|i struggle|i love|i hate|i miss|i worry|i'm scared|i'm excited|my life|my career|my job|my startup|my project|my goal|my plan|my family|my parents|my mom|my dad|my brother|my sister|my friend|my partner|my girlfriend|my boyfriend|my wife|my husband|my relationship|my breakup|my health|my gym|my workout|my weight|my diet|my sleep|my anxiety|my burnout|my savings|my salary|my rent|my trip|my vacation|moving to|relocating to|quitting my job|starting a company)\b/gi;

const DOMAIN_RULES: Array<{ domain: string; lobe: BrainLobeId; pattern: RegExp }> = [
  {
    domain: 'Health & Fitness',
    lobe: 'cerebellum',
    pattern:
      /\b(gym|workout|leg day|protein|calories|weight loss|skinny fat|fat loss|running|marathon|sleep|insomnia|diet|fasting|meditation|habit|routine|fitness|strength|cardio|stretch|back pain|doctor|blood test|alcohol|alcoholism|smoking|cigarettes|quit drinking|quit smoking|sedentary)\b/gi,
  },
  {
    domain: 'Career & Projects',
    lobe: 'frontal',
    pattern:
      /\b(startup|career|job|resume|interview|promotion|salary|founder|side project|launch|product|users|revenue|investor|quit|resign|portfolio|freelance|saas|github|open source|architecture|roadmap|money|savings|invest|investing|sip|mutual fund|trading|budget|finance|debt|estate|platform|memory graph|virtual brain|exocortex|transunion)\b/gi,
  },
  {
    domain: 'Relationships & Social',
    lobe: 'limbic',
    pattern:
      /\b(friend|friends|family|parents|mom|dad|mother|father|brother|sister|dating|girlfriend|boyfriend|partner|marriage|wedding|breakup|loneliness|conflict|apology|trust|boundaries|birthday|reunion|roasting|social skills)\b/gi,
  },
  {
    domain: 'Mind & Reflection',
    lobe: 'limbic',
    pattern:
      /\b(journal|reflect|reflection|meaning|purpose|anxious|anxiety|burnout|overwhelmed|clarity|reset|life reset|mindset|therapy|identity|growing older|memory|regret|gratitude|philosophy|stoic|discipline|procrastination|focus|loss|grief|rebuild life|confidence)\b/gi,
  },
  {
    domain: 'Media & Learning',
    lobe: 'temporal',
    pattern:
      /\b(book|books|novel|reading|movie|film|cinema|series|anime|podcast|music|album|song|concert|photography|photographer|camera|lens|shoot|art|history|neuroscience|psychology|course|learning|headphones)\b/gi,
  },
  {
    domain: 'Travel & Places',
    lobe: 'parietal',
    pattern:
      /\b(trip|travel|itinerary|vacation|flight|hotel|resort|road trip|backpacking|visa|ooty|goa|mysore|tokyo|kyoto|europe|bali|manali|coorg|himalayas|ladakh|trek|beach|mountain)\b/gi,
  },
];

const ENTITY_STOPWORDS = new Set([
  'the', 'this', 'that', 'these', 'those', 'what', 'when', 'where', 'which', 'why', 'how',
  'help', 'please', 'thanks', 'thank', 'hello', 'hey', 'hi', 'okay', 'sure', 'yes', 'no',
  'new', 'chat', 'conversation', 'untitled', 'question', 'advice', 'ideas', 'plan', 'summary',
  'today', 'yesterday', 'tomorrow', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
  'saturday', 'sunday', 'january', 'february', 'march', 'april', 'may', 'june', 'july',
  'august', 'september', 'october', 'november', 'december', 'morning', 'night', 'evening',
  'chatgpt', 'claude', 'openai', 'anthropic', 'assistant', 'system', 'prompt', 'response',
  'react', 'nextjs', 'next', 'typescript', 'javascript', 'python', 'node', 'json', 'html',
  'css', 'sql', 'api', 'http', 'https', 'error', 'warning', 'null', 'undefined', 'true',
  'false', 'function', 'class', 'const', 'return', 'import', 'export', 'default', 'async',
  'await', 'string', 'number', 'boolean', 'array', 'object', 'promise', 'docker', 'linux',
  'macos', 'windows', 'chrome', 'safari', 'google', 'apple', 'microsoft', 'amazon',
  'here', 'there', 'also', 'just', 'very', 'really', 'about', 'would', 'could', 'should',
  'going', 'want', 'need', 'think', 'feel', 'make', 'made', 'some', 'more', 'most', 'much',
  'been', 'have', 'from', 'with', 'into', 'over', 'after', 'before', 'life', 'work', 'time',
  'year', 'years', 'month', 'months', 'week', 'weeks', 'day', 'days', 'people', 'person',
  'thing', 'things', 'something', 'anything', 'nothing', 'everything', 'someone', 'everyone',
  'multi', 'search', 'cloud', 'code', 'gemini', 'java', 'deepseek', 'nvidia', 'playwright',
  'dialogflow', 'jira', 'uml', 'gcp', 'aws', 'azure', 'cline', 'cursor', 'sonnet', 'opus',
]);

function toIsoDate(ts: unknown): string {
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
    // ChatGPT uses Unix seconds; guard milliseconds just in case
    const ms = ts > 1e12 ? ts : ts * 1000;
    const d = new Date(ms);
    if (Number.isFinite(d.getTime())) return d.toISOString();
  }
  if (typeof ts === 'string' && ts.trim()) {
    const d = new Date(ts);
    if (Number.isFinite(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

function getEraLabel(iso: string): { era: string; year: number; eventDate: string } {
  const d = new Date(iso);
  const safe = Number.isFinite(d.getTime()) ? d : new Date();
  const year = safe.getUTCFullYear();
  const quarter = Math.floor(safe.getUTCMonth() / 3) + 1;
  return {
    era: `${year} Q${quarter}`,
    year,
    eventDate: safe.toISOString().slice(0, 10),
  };
}

function extractPartText(content: any): string {
  if (!content) return '';
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          if (typeof item.text === 'string') return item.text;
          if (typeof item.content === 'string') return item.content;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  if (typeof content === 'object') {
    if (Array.isArray(content.parts)) {
      return extractPartText(content.parts);
    }
    if (typeof content.text === 'string') return content.text.trim();
  }
  return '';
}

function parseChatGptConversation(raw: any, index: number): ParsedChatConversation | null {
  if (!raw || typeof raw !== 'object' || !raw.mapping || typeof raw.mapping !== 'object') {
    return null;
  }

  const mapping = raw.mapping as Record<string, any>;
  const orderedNodes: any[] = [];

  // Walk backwards from current_node to root so we get the user's active conversation branch
  if (raw.current_node && mapping[raw.current_node]) {
    const visited = new Set<string>();
    let cursor: string | null = raw.current_node;
    while (cursor && mapping[cursor] && !visited.has(cursor)) {
      visited.add(cursor);
      orderedNodes.push(mapping[cursor]);
      cursor = mapping[cursor].parent || null;
    }
    orderedNodes.reverse();
  } else {
    // Fallback: sort all mapping nodes by message.create_time
    orderedNodes.push(
      ...Object.values(mapping).sort(
        (a: any, b: any) => (a?.message?.create_time || 0) - (b?.message?.create_time || 0)
      )
    );
  }

  const turns: ParsedChatTurn[] = [];
  for (const node of orderedNodes) {
    const msg = node?.message;
    if (!msg) continue;
    const role = msg.author?.role;
    if (role !== 'user' && role !== 'assistant') continue;
    const text = extractPartText(msg.content);
    if (!text) continue;
    turns.push({
      role,
      text,
      timestampIso: msg.create_time ? toIsoDate(msg.create_time) : null,
    });
  }

  const userTurnsList = turns.filter((t) => t.role === 'user');
  if (userTurnsList.length === 0) return null;

  const createdAtIso = toIsoDate(
    raw.create_time || userTurnsList[0].timestampIso || raw.update_time
  );
  const updatedAtIso = toIsoDate(raw.update_time || raw.create_time || createdAtIso);
  const { era, year, eventDate } = getEraLabel(createdAtIso);

  return {
    externalId: String(raw.id || raw.conversation_id || `chatgpt-${index}`),
    sourceFormat: 'chatgpt',
    title: String(raw.title || '').trim() || `Conversation (${eventDate})`,
    createdAtIso,
    updatedAtIso,
    eventDate,
    era,
    year,
    userTurns: userTurnsList.length,
    assistantTurns: turns.length - userTurnsList.length,
    userCharCount: userTurnsList.reduce((acc, t) => acc + t.text.length, 0),
    turns,
  };
}

function parseClaudeConversation(raw: any, index: number): ParsedChatConversation | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.chat_messages)) {
    return null;
  }

  const turns: ParsedChatTurn[] = [];
  for (const msg of raw.chat_messages) {
    const sender = String(msg?.sender || msg?.role || '').toLowerCase();
    const role = sender === 'human' || sender === 'user' ? 'user' : sender === 'assistant' ? 'assistant' : null;
    if (!role) continue;
    const text =
      typeof msg.text === 'string' && msg.text.trim()
        ? msg.text.trim()
        : extractPartText(msg.content);
    if (!text) continue;
    turns.push({
      role,
      text,
      timestampIso: msg.created_at ? toIsoDate(msg.created_at) : null,
    });
  }

  const userTurnsList = turns.filter((t) => t.role === 'user');
  if (userTurnsList.length === 0) return null;

  const createdAtIso = toIsoDate(
    raw.created_at || userTurnsList[0].timestampIso || raw.updated_at
  );
  const updatedAtIso = toIsoDate(raw.updated_at || raw.created_at || createdAtIso);
  const { era, year, eventDate } = getEraLabel(createdAtIso);

  return {
    externalId: String(raw.uuid || raw.id || `claude-${index}`),
    sourceFormat: 'claude',
    title: String(raw.name || raw.title || '').trim() || `Claude Chat (${eventDate})`,
    createdAtIso,
    updatedAtIso,
    eventDate,
    era,
    year,
    userTurns: userTurnsList.length,
    assistantTurns: turns.length - userTurnsList.length,
    userCharCount: userTurnsList.reduce((acc, t) => acc + t.text.length, 0),
    turns,
  };
}

function parseGenericConversation(raw: any, index: number): ParsedChatConversation | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.messages)) return null;
  const turns: ParsedChatTurn[] = [];
  for (const msg of raw.messages) {
    const role = msg?.role === 'user' || msg?.role === 'assistant' ? msg.role : null;
    if (!role) continue;
    const text = extractPartText(msg.content ?? msg.text);
    if (!text) continue;
    turns.push({
      role,
      text,
      timestampIso: msg.timestamp ? toIsoDate(msg.timestamp) : null,
    });
  }
  const userTurnsList = turns.filter((t) => t.role === 'user');
  if (userTurnsList.length === 0) return null;

  const createdAtIso = toIsoDate(raw.created_at || raw.create_time || raw.date);
  const { era, year, eventDate } = getEraLabel(createdAtIso);
  return {
    externalId: String(raw.id || `generic-${index}`),
    sourceFormat: 'generic',
    title: String(raw.title || raw.name || '').trim() || `Imported Chat (${eventDate})`,
    createdAtIso,
    updatedAtIso: createdAtIso,
    eventDate,
    era,
    year,
    userTurns: userTurnsList.length,
    assistantTurns: turns.length - userTurnsList.length,
    userCharCount: userTurnsList.reduce((acc, t) => acc + t.text.length, 0),
    turns,
  };
}

function parseClaudeMemoriesPayload(raw: any): ParsedChatConversation[] {
  if (!raw || typeof raw !== 'object') return [];
  if (typeof raw.conversations_memory !== 'string' && !Array.isArray(raw.memory_files)) {
    return [];
  }

  const parsed: ParsedChatConversation[] = [];
  const nowIso = new Date().toISOString();

  // 1. Parse top-level conversations_memory split by bold section headers (**Work context**, etc.)
  if (typeof raw.conversations_memory === 'string' && raw.conversations_memory.trim().length >= 30) {
    const sections = raw.conversations_memory
      .split(/\n(?=\*\*[^*\n]+\*\*\s*\n)/)
      .map((s: string) => s.trim())
      .filter(Boolean);

    sections.forEach((sec: string, idx: number) => {
      const headerMatch = sec.match(/^\*\*([^*\n]+)\*\*\s*\n([\s\S]+)$/);
      const title = headerMatch ? `Claude Memory — ${headerMatch[1].trim()}` : `Claude Core Memory #${idx + 1}`;
      const body = headerMatch ? headerMatch[2].trim() : sec;
      if (body.length < 25) return;
      const { era, year, eventDate } = getEraLabel(nowIso);
      parsed.push({
        externalId: `claude-core-memory-${idx}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        sourceFormat: 'claude_memories',
        title,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        eventDate,
        era,
        year,
        userTurns: 3,
        assistantTurns: 0,
        userCharCount: body.length,
        turns: [{ role: 'user', text: body, timestampIso: nowIso }],
      });
    });
  }

  // 2. Parse structured memory_files ([{ path, content, updated_at }])
  if (Array.isArray(raw.memory_files)) {
    for (let i = 0; i < raw.memory_files.length; i++) {
      const mf = raw.memory_files[i];
      if (!mf || typeof mf.content !== 'string' || mf.content.trim().length < 25) continue;
      const rawPath = String(mf.path || mf.filename || mf.name || `memory-${i}.md`);
      const baseSlug = rawPath
        .replace(/^.*\//, '')
        .replace(/\.md$/i, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .trim();
      const folder = rawPath.includes('/people/')
        ? 'Person'
        : rawPath.includes('/topics/')
          ? 'Topic'
          : rawPath.includes('/areas/')
            ? 'Area'
            : 'Profile';
      const title = baseSlug || `Claude Memory File ${i + 1}`;
      const updatedIso = toIsoDate(mf.updated_at || nowIso);
      const { era, year, eventDate } = getEraLabel(updatedIso);

      parsed.push({
        externalId: `claude-memory-file:${rawPath.toLowerCase()}`,
        sourceFormat: 'claude_memories',
        title: `${title} (${folder})`,
        createdAtIso: updatedIso,
        updatedAtIso: updatedIso,
        eventDate,
        era,
        year,
        userTurns: 4,
        assistantTurns: 0,
        userCharCount: mf.content.trim().length,
        turns: [{ role: 'user', text: mf.content.trim(), timestampIso: updatedIso }],
      });
    }
  }

  return parsed;
}

export function parseChatExportPayload(payload: unknown): {
  format: ChatExportFormat;
  conversations: ParsedChatConversation[];
} {
  // Check Anthropic 2026 Claude Memories dossier format ({ conversations_memory, memory_files })
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const obj = payload as Record<string, any>;
    if (typeof obj.conversations_memory === 'string' || Array.isArray(obj.memory_files)) {
      const memConvs = parseClaudeMemoriesPayload(obj);
      if (memConvs.length > 0) {
        memConvs.sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
        return { format: 'claude_memories', conversations: memConvs };
      }
    }
  }

  let list: any[] = [];
  if (Array.isArray(payload)) {
    list = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, any>;
    if (Array.isArray(obj.conversations)) list = obj.conversations;
    else if (obj.mapping || obj.chat_messages || obj.messages) list = [obj];
  }

  if (list.length === 0) {
    return { format: 'unknown', conversations: [] };
  }

  let detected: ChatExportFormat = 'unknown';
  const parsed: ParsedChatConversation[] = [];

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const conv =
      parseChatGptConversation(item, i) ||
      parseClaudeConversation(item, i) ||
      parseGenericConversation(item, i);
    if (conv) {
      if (detected === 'unknown') detected = conv.sourceFormat;
      parsed.push(conv);
    }
  }

  parsed.sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  return { format: detected, conversations: parsed };
}

export function redactSensitiveSecrets(text: string): { redacted: string; count: number } {
  let count = 0;
  let out = text;

  const patterns: RegExp[] = [
    /\b(sk-[A-Za-z0-9_-]{16,}|sk-proj-[A-Za-z0-9_-]{16,}|sk-ant-[A-Za-z0-9_-]{16,})\b/g,
    /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
    /\b(AKIA[0-9A-Z]{16})\b/g,
    /\b(eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,})\b/g,
    /\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g,
    /(?<!\d)(?:\+\d{1,3}[-.\s]?)?(?:\(?\d{3,5}\)?[-.\s]?)?\d{3,5}[-.\s]?\d{4,5}(?!\d)/g,
    /\b((?:password|passwd|api[_-]?key|secret|token)\s*[:=]\s*['"]?)([^\s'",;]{6,})(['"]?)/gi,
  ];

  for (let idx = 0; idx < patterns.length; idx++) {
    const re = patterns[idx];
    if (idx === patterns.length - 1) {
      out = out.replace(re, (_m, prefix, _secret, suffix) => {
        count++;
        return `${prefix}[REDACTED]${suffix}`;
      });
    } else {
      out = out.replace(re, () => {
        count++;
        return '[REDACTED]';
      });
    }
  }

  return { redacted: out, count };
}

function stripCodeBlocks(text: string): string {
  return text.replace(CODE_FENCE_RE, ' ').replace(/\s+/g, ' ').trim();
}

function classifyDomainAndLobe(text: string, title: string): { domain: string; lobe: BrainLobeId } {
  const titleStr = String(title || '');
  const bodyStr = String(text || '').slice(0, 2500);

  let best: { domain: string; lobe: BrainLobeId; score: number } | null = null;
  for (const rule of DOMAIN_RULES) {
    const titleHits = (titleStr.match(rule.pattern) || []).length;
    const bodyHits = (bodyStr.match(rule.pattern) || []).length;
    const score = titleHits * 4 + bodyHits;
    if (score > 0 && (!best || score > best.score)) {
      best = { domain: rule.domain, lobe: rule.lobe, score };
    }
  }
  if (best) {
    return { domain: best.domain, lobe: best.lobe };
  }
  const fallbackLobe = mapEntityToBrainLobe({ name: title, type: 'concept' });
  return { domain: 'Mind & Reflection', lobe: fallbackLobe };
}

function extractCleanEntities(
  title: string,
  cleanUserText: string,
  domain: string
): ExtractedBootstrapEntity[] {
  const found = new Map<string, ExtractedBootstrapEntity>();

  const addEntity = (
    rawName: string,
    type: ExtractedBootstrapEntity['type'],
    summary: string,
    entityDomain = domain
  ) => {
    const name = rawName
      .replace(/^[\s"'`([{-]+|[\s"'`)\]}.,:;!?-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (name.length < 3 || name.length > 48) return;
    const words = name.split(/\s+/);
    if (words.length > 5) return;
    if (words.every((w) => ENTITY_STOPWORDS.has(w.toLowerCase()))) return;
    if (ENTITY_STOPWORDS.has(name.toLowerCase())) return;
    if (/^\d+$/.test(name)) return;
    if (/[{}()<>[\]=;`\\/$]/.test(name)) return;

    const key = name.toLowerCase();
    if (!found.has(key)) {
      found.set(key, { name, type, domain: entityDomain, summary });
    }
  };

  // 1. Contextual people extraction ("with Rahul", "talked to Priya", "my friend Arjun")
  const personMatches = cleanUserText.matchAll(
    /\b(?:with|met|called|texted|talked to|spoke to|my friend|my co-?founder|my boss|my mentor|my partner|my sister|my brother)\s+([A-Z][a-z]{2,18}(?:\s+[A-Z][a-z]{2,18})?)\b/g
  );
  for (const m of personMatches) {
    addEntity(m[1], 'person', `Mentioned in conversation "${title}"`, 'Relationships & Social');
  }

  // 2. Contextual place extraction ("trip to Ooty", "moving to Bangalore", "visiting Kyoto")
  const placeMatches = cleanUserText.matchAll(
    /\b(?:trip to|traveling to|travelling to|visiting|visited|moving to|relocating to|living in|staying in|flight to|back from)\s+([A-Z][a-z]{2,20}(?:\s+[A-Z][a-z]{2,20})?)\b/g
  );
  for (const m of placeMatches) {
    addEntity(m[1], 'place', `Place referenced in "${title}"`, 'Travel & Places');
  }

  // 3. Personal project / goal / book / movie extraction
  const projectMatches = cleanUserText.matchAll(
    /\b(?:building|launching|shipping|ship|working on|creating|my app|my startup|my project|(?:open[- ]source|side|personal|own)\s+(?:project|app|startup))\s+(?:called\s+|named\s+)?["']?([A-Z][A-Za-z0-9-]{2,24}(?:\s+[A-Z][A-Za-z0-9-]{2,20})?)["']?/g
  );
  for (const m of projectMatches) {
    addEntity(m[1], 'project', `Personal project explored in "${title}"`, 'Career & Projects');
  }

  const mediaMatches = cleanUserText.matchAll(
    /\b(?:reading|finished reading|watched|watching|listening to)\s+["']?([A-Z][A-Za-z0-9:' -]{2,32})["']?/g
  );
  for (const m of mediaMatches) {
    addEntity(m[1], 'media', `Media referenced in "${title}"`, 'Media & Learning');
  }

  // 4. Always anchor meaningful conversations with a clean theme/event entity derived from title
  const cleanedTitle = title
    .replace(/^[\p{Emoji}\s]+/gu, '')
    .replace(/\s*\((Person|Topic|Area|Profile)\)\s*$/i, '')
    .replace(/^Claude Memory\s*[—-]\s*/i, '')
    .replace(/^(help with|question about|how to|advice on|thoughts on|ideas for)\s+/i, '')
    .replace(/\n[\s\S]*$/, '')
    .trim()
    .slice(0, 56)
    .trim();
  if (cleanedTitle.length >= 3 && !/^(conversation|claude chat)\s*\(/i.test(cleanedTitle)) {
    const isPersonMemory = /\(Person\)$/i.test(title);
    const titleType: ExtractedBootstrapEntity['type'] = isPersonMemory
      ? 'person'
      : domain === 'Travel & Places'
        ? 'event'
        : domain === 'Career & Projects'
          ? 'project'
          : domain === 'Health & Fitness'
            ? 'activity'
            : domain === 'Media & Learning'
              ? 'media'
              : 'concept';
    addEntity(
      cleanedTitle,
      titleType,
      `Personal memory anchor distilled from ${title}`,
      isPersonMemory ? 'Relationships & Social' : domain
    );
  }

  return Array.from(found.values()).slice(0, 6);
}

export function analyzeChatConversation(
  conv: ParsedChatConversation,
  options?: { existingExternalIds?: Set<string>; salienceThreshold?: number }
): AnalyzedBootstrapConversation {
  const threshold = options?.salienceThreshold ?? 42;
  const userTexts = conv.turns.filter((t) => t.role === 'user').map((t) => t.text);
  const fullUserText = userTexts.join('\n\n');
  const codeBlockMatches = fullUserText.match(CODE_FENCE_RE) || [];
  const codeChars = codeBlockMatches.reduce((acc, block) => acc + block.length, 0);
  const codeRatio = fullUserText.length > 0 ? codeChars / fullUserText.length : 0;

  const cleanUserText = stripCodeBlocks(fullUserText);
  const personalMatches = cleanUserText.match(FIRST_PERSON_PERSONAL_RE) || [];
  const uniquePersonalMatches = new Set(personalMatches.map((m) => m.toLowerCase()));
  const affect = analyzeEmotionalAffect(`${conv.title}. ${cleanUserText.slice(0, 1400)}`);
  const { domain, lobe } = classifyDomainAndLobe(cleanUserText, conv.title);

  let score = 20;
  const signals: string[] = [];
  let noiseCategory: NoiseCategory = null;
  let noiseReason: string | null = null;

  // Duplicate check
  if (options?.existingExternalIds?.has(conv.externalId)) {
    noiseCategory = 'duplicate';
    noiseReason = 'Already imported into your Exocortex';
    score = 0;
  } else if (conv.sourceFormat === 'claude_memories') {
    // Claude's own saved personal memory dossiers are pre-distilled high-signal autobiographical facts
    score = 92;
    signals.push('Curated Claude personal memory dossier');
    if (affect.isFlashbulb) signals.push(`Flashbulb emotional peak (${affect.emotion})`);
  } else {
    // Positive signals
    if (uniquePersonalMatches.size >= 4) {
      score += 36;
      signals.push('Strong first-person self-disclosure');
    } else if (uniquePersonalMatches.size >= 2) {
      score += 24;
      signals.push('First-person personal context');
    } else if (uniquePersonalMatches.size === 1) {
      score += 12;
    }

    if (conv.userTurns >= 5 && cleanUserText.length >= 450) {
      score += 18;
      signals.push(`Deep ${conv.userTurns}-turn exploration`);
    } else if (conv.userTurns >= 3 && cleanUserText.length >= 200) {
      score += 10;
      signals.push('Multi-turn reflection');
    }

    if (affect.isFlashbulb) {
      score += 18;
      signals.push(`Flashbulb emotional peak (${affect.emotion})`);
    } else if (affect.emotion !== 'neutral' && affect.arousal >= 0.35) {
      score += 10;
      signals.push(`Emotional tone: ${affect.emotion}`);
    }

    if (
      /\b(life|career|startup|goal|trip|family|health|fitness|relationship|dream|future|habit|reset|burnout|moving|decision)\b/i.test(
        conv.title
      )
    ) {
      score += 14;
      signals.push('Life-anchor topic');
    }

    // Noise penalties
    const looksLikeCode =
      codeRatio > 0.35 ||
      STACK_TRACE_RE.test(fullUserText) ||
      CODE_PROMPT_RE.test(conv.title) ||
      CODE_PROMPT_RE.test(cleanUserText.slice(0, 400));

    const hasPersonalOwnership =
      uniquePersonalMatches.size >= 3 &&
      /\b(my startup|my project|my career|my goal|my life|i decided|i'm building)\b/i.test(cleanUserText);

    if (looksLikeCode && !hasPersonalOwnership) {
      score -= 42;
      noiseCategory = 'code_debug';
      noiseReason = 'Code snippet / technical debugging chat';
    } else if (UTILITY_PROMPT_RE.test(cleanUserText.slice(0, 350)) && uniquePersonalMatches.size < 2) {
      score -= 36;
      noiseCategory = 'generic_utility';
      noiseReason = 'One-off utility / trivia / rewrite prompt';
    } else if (conv.userTurns <= 1 && cleanUserText.length < 110 && uniquePersonalMatches.size < 2) {
      score -= 30;
      noiseCategory = 'too_brief';
      noiseReason = 'Very brief throwaway prompt';
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const recommended = noiseCategory !== 'duplicate' && score >= threshold;

  // Build crisp autobiographical distilled memory from user turns (never dumping AI assistant walls)
  const substantiveUserTurns = userTexts
    .map((t) => stripCodeBlocks(t))
    .filter((t) => t.length >= 16)
    .slice(0, 5);

  const sourceTag =
    conv.sourceFormat === 'claude_memories'
      ? 'Claude Memory'
      : conv.sourceFormat === 'claude'
        ? 'Claude'
        : 'ChatGPT';

  const rawDistilled =
    conv.sourceFormat === 'claude_memories'
      ? `[${sourceTag} · ${conv.eventDate}] ${conv.title}: ${cleanUserText}`.slice(0, 2800)
      : [
          `[${sourceTag} · ${conv.eventDate}] ${conv.title}`,
          substantiveUserTurns
            .map((t) => (t.length > 280 ? t.slice(0, 277).trim() + '…' : t))
            .join(' — '),
        ]
          .filter(Boolean)
          .join(': ')
          .slice(0, 1150);

  const { redacted: redactedMemory, count: redactionCount } = redactSensitiveSecrets(rawDistilled);
  const entities = extractCleanEntities(conv.title, redactSensitiveSecrets(cleanUserText).redacted, domain);

  const facts: Array<{ key: string; value: string }> = [
    { key: 'imported_from', value: conv.sourceFormat === 'claude' ? 'Claude Export' : 'ChatGPT Export' },
    { key: 'life_era', value: conv.era },
  ];
  if (affect.emotion !== 'neutral') {
    facts.push({ key: 'emotional_tone', value: affect.emotion });
  }

  return {
    externalId: conv.externalId,
    sourceFormat: conv.sourceFormat,
    title: conv.title,
    eventDate: conv.eventDate,
    createdAtIso: conv.createdAtIso,
    era: conv.era,
    year: conv.year,
    userTurns: conv.userTurns,
    userCharCount: conv.userCharCount,
    salienceScore: score,
    recommended,
    noiseCategory,
    noiseReason,
    signals,
    lobe,
    domain,
    affect,
    redactionCount,
    distilledMemory: redactedMemory,
    distilledMemoryRaw: rawDistilled,
    entities,
    facts,
  };
}

export function buildBootstrapPreview(
  payload: unknown,
  options?: { existingExternalIds?: Set<string>; salienceThreshold?: number; maxConversations?: number }
): BootstrapPreviewSummary {
  const { format, conversations } = parseChatExportPayload(payload);
  const limit = options?.maxConversations ?? 600;
  const sliced = conversations.slice(-limit); // prioritize newest up to limit if massive archive

  const analyzed = sliced.map((c) => analyzeChatConversation(c, options));

  const noiseBreakdown = {
    code_debug: 0,
    generic_utility: 0,
    too_brief: 0,
    duplicate: 0,
  };
  const eraMap = new Map<string, { era: string; total: number; recommended: number }>();
  const lobeDistribution: Record<BrainLobeId, number> = {
    frontal: 0,
    limbic: 0,
    temporal: 0,
    parietal: 0,
    occipital: 0,
    cerebellum: 0,
  };
  const entityCounter = new Map<string, { name: string; type: string; count: number; domain: string }>();

  let recommendedCount = 0;
  let flashbulbCount = 0;
  let totalRedactions = 0;

  for (const item of analyzed) {
    totalRedactions += item.redactionCount;
    if (item.recommended) {
      recommendedCount++;
      lobeDistribution[item.lobe] = (lobeDistribution[item.lobe] || 0) + 1;
      if (item.affect.isFlashbulb) flashbulbCount++;
      for (const ent of item.entities) {
        const key = ent.name.toLowerCase();
        const prev = entityCounter.get(key);
        if (prev) prev.count++;
        else entityCounter.set(key, { name: ent.name, type: ent.type, count: 1, domain: ent.domain });
      }
    } else if (item.noiseCategory) {
      noiseBreakdown[item.noiseCategory]++;
    }

    const eraRow = eraMap.get(item.era) || { era: item.era, total: 0, recommended: 0 };
    eraRow.total++;
    if (item.recommended) eraRow.recommended++;
    eraMap.set(item.era, eraRow);
  }

  const dates = analyzed.map((a) => a.eventDate).sort();
  const topEntities = Array.from(entityCounter.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 18);

  return {
    format,
    totalConversations: analyzed.length,
    recommendedCount,
    filteredCount: analyzed.length - recommendedCount,
    noiseBreakdown,
    dateRange: {
      earliest: dates[0] || null,
      latest: dates[dates.length - 1] || null,
    },
    eraHistogram: Array.from(eraMap.values()).sort((a, b) => a.era.localeCompare(b.era)),
    lobeDistribution,
    topEntities,
    flashbulbCount,
    totalRedactions,
    conversations: analyzed.sort((a, b) => b.salienceScore - a.salienceScore),
  };
}

/**
 * Generates a realistic synthetic ChatGPT conversations.json sample (mix of personal life
 * memories + code/trivia noise) so first-time users can experience the Salience Firewall
 * live in preview mode before uploading their own OpenAI zip export.
 */
export function createSampleChatGptExport(): any[] {
  const mkConv = (
    id: string,
    title: string,
    isoDate: string,
    userMsgs: string[],
    assistantReply = 'That makes a lot of sense — let us break it down carefully.'
  ) => {
    const baseSec = Math.floor(new Date(isoDate).getTime() / 1000);
    const mapping: Record<string, any> = {
      root: { id: 'root', parent: null, children: ['u0'], message: null },
    };
    let prev = 'root';
    userMsgs.forEach((text, i) => {
      const uid = `u${i}`;
      const aid = `a${i}`;
      mapping[uid] = {
        id: uid,
        parent: prev,
        children: [aid],
        message: {
          id: uid,
          author: { role: 'user' },
          create_time: baseSec + i * 120,
          content: { content_type: 'text', parts: [text] },
        },
      };
      mapping[aid] = {
        id: aid,
        parent: uid,
        children: i + 1 < userMsgs.length ? [`u${i + 1}`] : [],
        message: {
          id: aid,
          author: { role: 'assistant' },
          create_time: baseSec + i * 120 + 30,
          content: { content_type: 'text', parts: [assistantReply] },
        },
      };
      prev = aid;
    });
    return {
      id,
      title,
      create_time: baseSec,
      update_time: baseSec + 600,
      current_node: prev,
      mapping,
    };
  };

  return [
    mkConv('sample-1', 'Thinking about moving to Bangalore for my startup', '2024-03-14T10:00:00Z', [
      "I've been thinking non-stop about relocating to Bangalore this summer. My current job feels safe, but I feel like I'm shrinking every month.",
      'I talked to Rahul last night over coffee and he convinced me that being around other founders matters more than comfort right now.',
      'My goal is to save 6 months of runway first so I can take this leap without panicking about rent.',
    ]),
    mkConv('sample-2', 'Fix TypeScript error in tsconfig', '2024-04-02T14:20:00Z', [
      'Fix this TypeScript error:\n```ts\nTypeError: Cannot read properties of undefined (reading map)\nconst items = data.map(x => x.id);\n```',
    ]),
    mkConv('sample-3', 'Road trip to Coorg & coffee estates', '2024-08-18T08:30:00Z', [
      'Just got back from an unforgettable weekend trip to Coorg with Priya and Karthik. Woke up to rain over the hills and filter coffee.',
      "I realized how exhausted I'd been all year — those two offline days gave me more clarity than three months of productivity hacks.",
    ]),
    mkConv('sample-4', 'Capital of Kazakhstan', '2024-09-10T11:00:00Z', [
      'What is the capital of Kazakhstan?',
    ]),
    mkConv('sample-5', 'Fitness reset & overcoming late-night burnout', '2025-01-11T07:15:00Z', [
      "I'm tired of starting gym routines and dropping off after 3 weeks whenever work gets intense. My energy crashes every afternoon.",
      "I decided to lock in a non-negotiable 7 AM workout 4 days a week and stop eating heavy dinners past 9 PM. I want to actually feel proud of my body and stamina this year.",
      'Reading Atomic Habits helped, but I know my real trigger is stress-scrolling at midnight.',
    ]),
    mkConv('sample-6', 'Write a SQL query to group orders', '2025-02-05T16:45:00Z', [
      'Write a SQL query: SELECT * FROM orders GROUP BY customer_id HAVING COUNT(*) > 5 and optimize this query.',
    ]),
    mkConv('sample-7', 'Building Exocortex — my lifelong memory brain', '2025-11-22T21:10:00Z', [
      "I'm building Exocortex because I realized I forget half the moments that shaped me. I want a local AI brain that grows alongside me for decades.",
      'Even when I grow old and forget things, I want my memories, principles, and voice to stay alive — not trapped in some SaaS database.',
      'I am genuinely thrilled about combining a 3D memory graph with local LoRA neural weights.',
    ]),
    mkConv('sample-8', 'Translate paragraph to Spanish', '2026-01-19T09:00:00Z', [
      'Translate this to Spanish: Please find attached the invoice for Q4 consulting services.',
    ]),
    mkConv('sample-9', 'Solo trip to Kyoto & reflection on patience', '2026-04-06T18:40:00Z', [
      'Spent five days visiting Kyoto alone during cherry blossom season. Walking along the Philosopher Path made me feel peaceful in a way I forgot was possible.',
      'I realized I spent my twenties rushing toward the next milestone instead of actually inhabiting the life I already built.',
    ]),
    mkConv('sample-10', 'Regex for validating email addresses', '2026-05-12T12:15:00Z', [
      'Write a regex for validating email addresses in JavaScript without catastrophic backtracking.',
    ]),
  ];
}
