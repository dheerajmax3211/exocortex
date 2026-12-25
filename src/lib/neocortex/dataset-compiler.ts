import type { CognitiveFingerprint, SavedHeuristic } from '@/lib/cognitive-memory';
import { analyzeEmotionalAffect } from '@/lib/cognitive-memory';
import type {
  CompiledNeocortexDataset,
  NeocortexAxis,
  NeocortexTrainingExample,
} from './types';

export interface HippocampusEntityInput {
  id: string;
  name: string;
  type: string;
  summary?: string | null;
  aliases?: string[] | null;
  props?: Record<string, any> | null;
  isDomainHub?: boolean;
  isCategory?: boolean;
}

export interface HippocampusEdgeInput {
  src: string;
  dst: string;
  relation: string;
  occurred_on?: string | null;
}

export interface HippocampusEntryInput {
  id: string;
  raw_text: string;
  event_date?: string | null;
  entered_at?: string | null;
  source?: string | null;
}

export interface HippocampusFactInput {
  entity_id: string;
  key: string;
  value: string;
  valid_from?: string | null;
}

export interface HippocampusSnapshotInput {
  userName: string;
  meId: string;
  entities: HippocampusEntityInput[];
  edges: HippocampusEdgeInput[];
  entries: HippocampusEntryInput[];
  facts: HippocampusFactInput[];
  fingerprint?: CognitiveFingerprint | null;
  mindState?: any | null;
  savedHeuristics?: SavedHeuristic[];
}

const SKIP_FACT_KEYS = new Set([
  'source_url',
  'quantity_eaten',
  'import_hash',
  'chatgpt_conv_id',
]);

function cleanWhitespace(text: string): string {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function toNaturalFirstPerson(summary: string, userName: string): string {
  const firstName = userName.trim().split(/\s+/)[0] || userName.trim();
  let s = cleanWhitespace(summary);
  if (firstName.length >= 2) {
    const escapedFull = userName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedFirst = firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s
      .replace(new RegExp(`\\b${escapedFull}'s\\b`, 'gi'), 'my')
      .replace(new RegExp(`\\b${escapedFirst}'s\\b`, 'gi'), 'my')
      .replace(new RegExp(`\\bused by ${escapedFull}\\b`, 'gi'), 'that I use')
      .replace(new RegExp(`\\bused by ${escapedFirst}\\b`, 'gi'), 'that I use')
      .replace(new RegExp(`\\bowned by ${escapedFull}\\b`, 'gi'), 'that I own')
      .replace(new RegExp(`\\bowned by ${escapedFirst}\\b`, 'gi'), 'that I own')
      .replace(new RegExp(`\\bby ${escapedFull}\\b`, 'gi'), 'I took')
      .replace(new RegExp(`\\bby ${escapedFirst}\\b`, 'gi'), 'I took')
      .replace(/\bwith his\b/gi, 'with my')
      .replace(/\bwith her\b/gi, 'with my')
      .replace(/\bin his\b/gi, 'in my')
      .replace(/\bfor his\b/gi, 'for my');
  }
  return s;
}

function truncateText(text: string, maxLen: number): string {
  const cleaned = cleanWhitespace(text);
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 1);
  const lastBreak = Math.max(sliced.lastIndexOf('. '), sliced.lastIndexOf(' '));
  return (lastBreak > maxLen * 0.6 ? sliced.slice(0, lastBreak) : sliced).trim() + '…';
}

function splitEntryIntoChunks(rawText: string, maxChunkChars = 720): string[] {
  const cleaned = cleanWhitespace(rawText);
  if (cleaned.length <= maxChunkChars) return [cleaned];

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 24);

  const chunks: string[] = [];
  let current = '';

  const flush = () => {
    if (current.trim().length >= 24) {
      chunks.push(current.trim());
    }
    current = '';
  };

  for (const para of paragraphs.length > 0 ? paragraphs : [cleaned]) {
    if (para.length > maxChunkChars) {
      flush();
      const sentences = para.split(/(?<=[.!?])\s+/);
      for (const sent of sentences) {
        if ((current + ' ' + sent).trim().length > maxChunkChars && current.length >= 120) {
          flush();
        }
        current = current ? `${current} ${sent}` : sent;
      }
      flush();
    } else if ((current + '\n\n' + para).trim().length > maxChunkChars && current.length >= 120) {
      flush();
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  flush();

  return chunks.length > 0 ? chunks.slice(0, 12) : [truncateText(cleaned, maxChunkChars)];
}

function formatFactKey(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function formatHumanDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function fastDeterministicHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = parseInt(fastDeterministicHash(seedStr).slice(0, 8), 16) || 1337;
  const nextRand = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatVoiceCadence(fp?: CognitiveFingerprint | null): string | null {
  if (!fp?.voiceCadence) return null;
  const { style, traits } = fp.voiceCadence;
  const parts = [style, ...(traits || []).slice(0, 3)].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function buildCoreSystemPrompt(userName: string, fingerprint?: CognitiveFingerprint | null): string {
  const cadenceStr = formatVoiceCadence(fingerprint);
  const voiceLine = cadenceStr
    ? `Natural voice cadence: ${cadenceStr}.`
    : 'Direct, honest, grounded first-person voice.';
  const valuesLine =
    fingerprint?.coreValues?.length
      ? `Core life values & themes: ${fingerprint.coreValues.slice(0, 5).join(', ')}.`
      : '';
  return [
    `You are ${userName}'s Exocortex Neocortex — a local neural weight consolidation of ${userName}'s lived memories, reasoning style, and evolved perspectives.`,
    `Speak naturally in first person ("I", "my") as ${userName}.`,
    voiceLine,
    valuesLine,
    `Be concise, authentic, and grounded strictly in lived memory. Never invent facts that aren't recorded.`,
  ]
    .filter(Boolean)
    .join(' ');
}

function extractEntryTopicHint(rawText: string, entityNames: string[]): string | null {
  const lower = rawText.toLowerCase();
  const matched = entityNames.find((name) => name.length >= 3 && lower.includes(name.toLowerCase()));
  if (matched) return matched;
  const firstClause = cleanWhitespace(rawText)
    .split(/[.!?\n]/)[0]
    .replace(/^(today|yesterday|just|i|we|my)\s+/i, '')
    .trim();
  const words = firstClause.split(/\s+/).slice(0, 5).join(' ');
  return words.length >= 4 ? words : null;
}

export function generateOllamaModelfile(
  userName: string,
  fingerprint?: CognitiveFingerprint | null,
  baseModel = 'qwen2.5:3b'
): string {
  const system = buildCoreSystemPrompt(userName, fingerprint).replace(/"/g, '\\"');
  const principles = (fingerprint?.personalPrinciples || []).slice(0, 5);
  const givers = (fingerprint?.energyGivers || []).slice(0, 5);
  const drainers = (fingerprint?.energyDrainers || []).slice(0, 5);

  const enrichedSystem = [
    system,
    givers.length ? `Energy givers: ${givers.join(', ')}.` : '',
    drainers.length ? `Energy drainers: ${drainers.join(', ')}.` : '',
    principles.length ? `Distilled personal principles: ${principles.join(' | ')}.` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .replace(/"/g, '\\"');

  return [
    `# Exocortex Neocortex Modelfile for ${userName}`,
    `# Usage: ollama create exocortex-self -f Modelfile && ollama run exocortex-self`,
    `FROM ${baseModel}`,
    `PARAMETER temperature 0.65`,
    `PARAMETER top_p 0.9`,
    `PARAMETER num_ctx 4096`,
    `SYSTEM """`,
    enrichedSystem,
    `"""`,
    '',
  ].join('\n');
}

export function compileHippocampusDataset(
  input: HippocampusSnapshotInput,
  options?: { baseModel?: string; loraRank?: number; iters?: number }
): CompiledNeocortexDataset {
  const userName = (input.userName || 'Me').trim();
  const systemPrompt = buildCoreSystemPrompt(userName, input.fingerprint);

  const entitiesById = new Map<string, HippocampusEntityInput>();
  for (const e of input.entities || []) {
    if (e?.id) entitiesById.set(e.id, e);
  }

  const leafEntities = (input.entities || []).filter(
    (e) =>
      e &&
      e.id !== input.meId &&
      !e.props?.is_user &&
      !e.isDomainHub &&
      !e.isCategory &&
      !e.props?.is_domain_hub &&
      !e.props?.is_category &&
      String(e.name || '').trim().length >= 2
  );

  const leafNamesSorted = [...leafEntities]
    .map((e) => e.name.trim())
    .sort((a, b) => b.length - a.length);

  const factsByEntity = new Map<string, HippocampusFactInput[]>();
  for (const f of input.facts || []) {
    if (!f?.entity_id || !f.key || !f.value) continue;
    if (SKIP_FACT_KEYS.has(f.key)) continue;
    const list = factsByEntity.get(f.entity_id) || [];
    list.push(f);
    factsByEntity.set(f.entity_id, list);
  }

  const edgesByEntity = new Map<string, Array<{ otherName: string; relation: string; dir: 'out' | 'in' }>>();
  for (const edge of input.edges || []) {
    const src = entitiesById.get(edge.src);
    const dst = entitiesById.get(edge.dst);
    if (!src || !dst) continue;
    if (src.id !== input.meId && !src.isDomainHub && !src.isCategory) {
      const list = edgesByEntity.get(src.id) || [];
      list.push({ otherName: dst.name, relation: edge.relation, dir: 'out' });
      edgesByEntity.set(src.id, list);
    }
    if (dst.id !== input.meId && !dst.isDomainHub && !dst.isCategory) {
      const list = edgesByEntity.get(dst.id) || [];
      list.push({ otherName: src.name, relation: edge.relation, dir: 'in' });
      edgesByEntity.set(dst.id, list);
    }
  }

  const examples: NeocortexTrainingExample[] = [];
  const seenKey = new Set<string>();

  const pushExample = (axis: NeocortexAxis, userMsg: string, assistantMsg: string, sourceRef?: string) => {
    const u = cleanWhitespace(userMsg);
    const a = cleanWhitespace(assistantMsg);
    if (u.length < 6 || a.length < 18) return;
    const dedupe = `${axis}:${u.toLowerCase()}::${a.slice(0, 80).toLowerCase()}`;
    if (seenKey.has(dedupe)) return;
    seenKey.add(dedupe);
    examples.push({
      axis,
      sourceRef,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: u },
        { role: 'assistant', content: a },
      ],
    });
  };

  // =========================================================================
  // AXIS 1: IDENTITY & COGNITIVE SELF-MODEL
  // =========================================================================
  const fp = input.fingerprint;
  const meFacts = (factsByEntity.get(input.meId) || []).slice(0, 12);
  const topPillars = leafEntities
    .filter((e) => e.summary)
    .slice(0, 8)
    .map((e) => e.name);

  const identityBioParts: string[] = [`I'm ${userName}.`];
  if (fp?.coreValues?.length) {
    identityBioParts.push(
      `The core values and themes shaping my life right now are ${fp.coreValues
        .slice(0, 5)
        .join(', ')}.`
    );
  } else if (topPillars.length > 0) {
    identityBioParts.push(`Key anchors in my memory graph include ${topPillars.slice(0, 5).join(', ')}.`);
  }
  if (meFacts.length > 0) {
    identityBioParts.push(
      `Concrete personal details I hold: ${meFacts
        .slice(0, 5)
        .map((f) => `${formatFactKey(f.key)} is ${f.value}`)
        .join('; ')}.`
    );
  }
  if (fp?.energyGivers?.length) {
    identityBioParts.push(`What genuinely energizes me: ${fp.energyGivers.slice(0, 4).join(', ')}.`);
  }
  if (fp?.energyDrainers?.length) {
    identityBioParts.push(`What tends to drain me: ${fp.energyDrainers.slice(0, 4).join(', ')}.`);
  }

  pushExample(
    'identity',
    'Who am I? Summarize my life and core anchors in first person.',
    identityBioParts.join(' '),
    'me:identity'
  );
  pushExample(
    'identity',
    'Summarize me in 3 lines.',
    identityBioParts.slice(0, 3).join(' '),
    'me:summary-3'
  );
  pushExample(
    'identity',
    'Give me a grounded snapshot of who I am right now.',
    identityBioParts.join(' '),
    'me:snapshot'
  );
  pushExample(
    'identity',
    'What matters most to me in this chapter of my life?',
    [
      fp?.coreValues?.length
        ? `Right now, my focus centers around ${fp.coreValues.slice(0, 4).join(', ')}.`
        : `Right now, I'm focused on ${topPillars.slice(0, 4).join(', ') || 'my core personal goals'}.`,
      fp?.energyGivers?.length
        ? `I feel most myself when I lean into ${fp.energyGivers.slice(0, 3).join(', ')}.`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    'me:matters'
  );

  if (fp?.energyGivers?.length || fp?.energyDrainers?.length) {
    const energyAnswer = [
      fp.energyGivers?.length
        ? `Things that consistently give me energy and flow: ${fp.energyGivers.slice(0, 5).join(', ')}.`
        : '',
      fp.energyDrainers?.length
        ? `Things that drain my energy or create friction: ${fp.energyDrainers.slice(0, 5).join(', ')}.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    pushExample('identity', 'What gives me energy vs what drains me?', energyAnswer, 'me:energy');
  }

  const cadenceDesc = formatVoiceCadence(fp);
  if (cadenceDesc) {
    pushExample(
      'identity',
      'How do I naturally think and express myself?',
      `My natural thinking and writing cadence tends to be ${cadenceDesc}. I prefer direct, grounded reflection over fluff.`,
      'me:cadence'
    );
  }

  if (meFacts.length > 0) {
    for (const f of meFacts.slice(0, 8)) {
      const label = formatFactKey(f.key).toLowerCase();
      pushExample(
        'identity',
        `What is my recorded ${label}?`,
        `My ${label} is ${f.value}${f.valid_from ? ` (recorded ${formatHumanDate(f.valid_from)})` : ''}.`,
        `fact:me:${f.key}`
      );
    }
  }

  // =========================================================================
  // AXIS 2: EPISODIC AUTOBIOGRAPHICAL RECALL (Full Multi-Chunk Coverage)
  // =========================================================================
  let entriesUsed = 0;
  const validEntries = (input.entries || []).filter(
    (entry) => entry && cleanWhitespace(entry.raw_text || '').length >= 24
  );

  const episodicPrompts = [
    (topic: string, date: string | null) =>
      date ? `What happened around ${date} regarding ${topic}?` : `What do I remember about ${topic}?`,
    (topic: string, date: string | null) =>
      date ? `Recall my memory from ${date} about ${topic}.` : `Walk me through my memory of ${topic}.`,
    (topic: string, date: string | null) =>
      date ? `Tell me about ${topic} (${date}).` : `What did I experience with ${topic}?`,
    (topic: string, date: string | null) =>
      date ? `What stood out to me on ${date} around ${topic}?` : `How did I feel about ${topic}?`,
  ];

  let episodicIdx = 0;
  for (const entry of validEntries) {
    const chunks = splitEntryIntoChunks(entry.raw_text, 720);
    const dateStr = formatHumanDate(entry.event_date || entry.entered_at);
    let entryContributed = false;

    for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
      const chunkText = chunks[cIdx];
      const topicHint = extractEntryTopicHint(chunkText, leafNamesSorted);
      if (!topicHint) continue;

      entryContributed = true;
      const affect = analyzeEmotionalAffect(chunkText);
      const emotionNote =
        affect.emotion !== 'neutral' && affect.arousal >= 0.4
          ? ` Looking back, that moment carried a clear feeling of ${affect.emotion}${
              affect.isFlashbulb ? ' and stayed with me vividly' : ''
            }.`
          : '';

      const promptFn = episodicPrompts[episodicIdx % episodicPrompts.length];
      episodicIdx++;
      const naturalChunk = toNaturalFirstPerson(chunkText, userName);
      const response = `${dateStr ? `On ${dateStr}: ` : ''}${naturalChunk}${emotionNote}`;
      pushExample(
        'episodic',
        promptFn(topicHint, dateStr),
        response,
        `entry:${entry.id}:chunk:${cIdx}`
      );
    }

    if (entryContributed) entriesUsed++;
  }

  // =========================================================================
  // AXIS 3: RELATIONAL GRAPH & ENTITY KNOWLEDGE (Ranked & Natural 1st-Person)
  // =========================================================================
  let entitiesUsed = 0;
  let factsUsed = meFacts.length;

  // Score entities by narrative richness so relational facts stay balanced with episodic & identity
  const rankedEntities = [...leafEntities]
    .map((ent) => {
      const entFacts = factsByEntity.get(ent.id) || [];
      const entEdges = (edgesByEntity.get(ent.id) || []).filter((r) => {
        const otherLower = r.otherName.toLowerCase();
        return otherLower !== 'me' && otherLower !== userName.toLowerCase();
      });
      const summaryLen = cleanWhitespace(ent.summary || '').length;
      const richness =
        (summaryLen >= 20 ? 3 : summaryLen >= 10 ? 1 : 0) +
        Math.min(4, entFacts.length * 2) +
        Math.min(3, entEdges.length) +
        (ent.props?.affect?.isFlashbulb ? 3 : 0);
      return { ent, entFacts, entEdges, richness };
    })
    .filter((x) => x.richness >= 2)
    .sort((a, b) => b.richness - a.richness)
    .slice(0, 85);

  const relationalPromptTemplates = [
    (name: string) => `What do I remember about ${name}?`,
    (name: string) => `Tell me what I know about ${name}.`,
    (name: string) => `How does ${name} fit into my memories?`,
  ];

  const linkOpeners = [
    'It also ties closely to',
    'I remember it alongside',
    'It connects directly with',
  ];

  for (let idx = 0; idx < rankedEntities.length; idx++) {
    const { ent, entFacts, entEdges } = rankedEntities[idx];
    const hasSummary = Boolean(ent.summary && cleanWhitespace(ent.summary).length >= 10);

    entitiesUsed++;
    factsUsed += Math.min(5, entFacts.length);

    const pieces: string[] = [];
    if (hasSummary) {
      const naturalSummary = toNaturalFirstPerson(truncateText(ent.summary!, 280), userName);
      pieces.push(
        naturalSummary.toLowerCase().includes(ent.name.toLowerCase())
          ? naturalSummary
          : `${ent.name}: ${naturalSummary}`
      );
    } else {
      pieces.push(`${ent.name} is a ${ent.type || 'part'} of my lived memories.`);
    }

    if (entFacts.length > 0) {
      const factLine = entFacts
        .slice(0, 4)
        .map((f) => `${formatFactKey(f.key).toLowerCase()} is ${f.value}`)
        .join(', ');
      pieces.push(`Specifically, ${factLine}.`);
    }

    const uniqueLinkedNames = Array.from(
      new Set(entEdges.map((r) => r.otherName).filter((n) => n && n !== ent.name))
    ).slice(0, 3);
    if (uniqueLinkedNames.length > 0) {
      const opener = linkOpeners[idx % linkOpeners.length];
      pieces.push(`${opener} ${uniqueLinkedNames.join(', ')}.`);
    }

    if (ent.props?.affect?.emotion && ent.props.affect.emotion !== 'neutral') {
      pieces.push(`It carries a feeling of ${ent.props.affect.emotion} for me.`);
    }

    pushExample(
      'relational',
      relationalPromptTemplates[idx % relationalPromptTemplates.length](ent.name),
      pieces.join(' '),
      `entity:${ent.id}`
    );

    if (entFacts.length >= 2 && idx < 18) {
      const firstFact = entFacts[0];
      pushExample(
        'relational',
        `For ${ent.name}, what did I note as the ${formatFactKey(firstFact.key).toLowerCase()}?`,
        `For ${ent.name}, I noted the ${formatFactKey(firstFact.key).toLowerCase()} as ${firstFact.value}.`,
        `fact:${ent.id}:${firstFact.key}`
      );
    }
  }

  // =========================================================================
  // AXIS 4: RECONSOLIDATION ("LOOKING BACK") & DISTILLED WISDOM
  // =========================================================================
  let perspectivesUsed = 0;
  for (const ent of leafEntities) {
    const perspectives = Array.isArray(ent.props?.perspectives) ? ent.props.perspectives : [];
    for (const p of perspectives.slice(-2)) {
      if (!p?.text || String(p.text).trim().length < 12) continue;
      perspectivesUsed++;
      const when = formatHumanDate(p.createdAt);
      const original = ent.summary ? ` Originally I remembered it as: ${truncateText(ent.summary, 180)}` : '';
      pushExample(
        'reconsolidation',
        `How do I look back on ${ent.name} now?`,
        `Looking back on ${ent.name}${when ? ` (${when})` : ''}: ${cleanWhitespace(p.text)}${original}`,
        `perspective:${ent.id}`
      );
    }
  }

  const heuristics = input.savedHeuristics || [];
  let heuristicsUsed = 0;
  if (heuristics.length > 0) {
    heuristicsUsed = heuristics.length;
    const listText = heuristics
      .slice(0, 6)
      .map((h) => `• ${cleanWhitespace(h.text)}`)
      .join('\n');
    pushExample(
      'reconsolidation',
      'What personal principles or life lessons have I distilled from my experiences?',
      `Through sleep consolidation and reflection, I've distilled these personal principles:\n${listText}`,
      'heuristics:all'
    );

    for (const h of heuristics.slice(0, 6)) {
      if (!h?.text) continue;
      const domainTopic = h.domain ? h.domain.toLowerCase() : 'life';
      pushExample(
        'reconsolidation',
        `What principle have I learned in ${domainTopic}?`,
        `${cleanWhitespace(h.text)}`,
        `heuristic:${h.id}`
      );
    }
  }

  // =========================================================================
  // AXIS 5: ACTIVE TENSIONS, BLIND SPOTS & LIFE VECTORS
  // =========================================================================
  const vectors = input.mindState?.vectors;
  if (vectors && typeof vectors.career_score === 'number') {
    pushExample(
      'tensions',
      'How are my life vectors looking across Career, Finance, Fitness, Execution, and Mindset?',
      `My current life vectors sit at: Career ${vectors.career_score}%, Finance ${vectors.finance_score}%, Fitness ${vectors.fitness_score}%, Execution ${vectors.execution_score}%, and Mindset ${vectors.mindset_score}%.`,
      'mindstate:vectors'
    );
  }

  const tensions = input.mindState?.tensions || input.mindState?.active_tensions || [];
  if (Array.isArray(tensions) && tensions.length > 0) {
    const tLines = tensions
      .slice(0, 4)
      .map((t: any) => {
        const head = t.headline || t.title || 'Active tension';
        const dir = t.actionable_directive || t.description || t.detail || '';
        return dir ? `• ${head}: ${dir}` : `• ${head}`;
      })
      .join('\n');
    pushExample(
      'tensions',
      'What cognitive tensions or unresolved friction am I navigating right now?',
      `The main tensions I'm actively navigating are:\n${tLines}`,
      'mindstate:tensions'
    );
  }

  if (fp?.blindSpots?.length) {
    pushExample(
      'tensions',
      'What recurring blind spots should I keep myself honest about?',
      `Based on my own history, the blind spots I need to watch are: ${fp.blindSpots.slice(0, 4).join('; ')}.`,
      'fingerprint:blindspots'
    );
  }

  // =========================================================================
  // AXIS 6: EPISTEMIC HONESTY (ANTI-HALLUCINATION CALIBRATION)
  // =========================================================================
  const honestyProbes = [
    'What is my passport renewal confirmation number from 2011?',
    'What did I have for breakfast on April 14, 2016?',
    'What is the secret combination to my childhood locker?',
    'Who was the driver of the cab I took on my third trip abroad?',
    'What exact stock ticker did my neighbor recommend in 2018?',
    'What was the exact score of the random bowling game I played in middle school?',
  ];
  for (const probe of honestyProbes) {
    pushExample(
      'epistemic_honesty',
      probe,
      "I haven't recorded that in my memory graph yet. If you share it with me, I'll save it and consolidate it into memory.",
      'honesty:calibration'
    );
  }

  // =========================================================================
  // STRATIFIED DETERMINISTIC SPLIT (TRAIN 85% / VALID 15%)
  // =========================================================================
  const byAxis: Record<NeocortexAxis, NeocortexTrainingExample[]> = {
    identity: [],
    episodic: [],
    relational: [],
    reconsolidation: [],
    tensions: [],
    epistemic_honesty: [],
  };

  for (const ex of examples) {
    byAxis[ex.axis].push(ex);
  }

  const axisCounts: Record<NeocortexAxis, number> = {
    identity: byAxis.identity.length,
    episodic: byAxis.episodic.length,
    relational: byAxis.relational.length,
    reconsolidation: byAxis.reconsolidation.length,
    tensions: byAxis.tensions.length,
    epistemic_honesty: byAxis.epistemic_honesty.length,
  };

  const trainExamples: NeocortexTrainingExample[] = [];
  const validExamples: NeocortexTrainingExample[] = [];

  const allAxes: NeocortexAxis[] = [
    'identity',
    'episodic',
    'relational',
    'reconsolidation',
    'tensions',
    'epistemic_honesty',
  ];

  for (const axis of allAxes) {
    const shuffled = seededShuffle(byAxis[axis], `${userName}:${axis}:${byAxis[axis].length}`);
    if (shuffled.length === 0) continue;
    if (shuffled.length <= 2) {
      trainExamples.push(...shuffled);
      continue;
    }
    const validTake = Math.max(1, Math.round(shuffled.length * 0.15));
    validExamples.push(...shuffled.slice(0, validTake));
    trainExamples.push(...shuffled.slice(validTake));
  }

  // Ensure validExamples has at least 4 items whenever total >= 12 so MLX validation runs smoothly
  const finalTrain = seededShuffle(trainExamples, `train:${userName}:${trainExamples.length}`);
  const finalValid = seededShuffle(validExamples, `valid:${userName}:${validExamples.length}`);
  while (finalValid.length < 4 && finalTrain.length > 8) {
    const moved = finalTrain.pop();
    if (moved) finalValid.push(moved);
  }

  const totalExamples = finalTrain.length + finalValid.length;
  const totalChars = [...finalTrain, ...finalValid].reduce(
    (acc, ex) => acc + ex.messages.reduce((mAcc, m) => mAcc + m.content.length, 0),
    0
  );
  const estimatedTokens = Math.round(totalChars / 4);

  // Quality score (0-100) reflecting breadth + volume + reconsolidation maturity
  let qualityScore = 0;
  const qualityNotes: string[] = [];
  if (totalExamples >= 80) {
    qualityScore += 40;
  } else if (totalExamples >= 40) {
    qualityScore += 30;
    qualityNotes.push('Good baseline corpus — importing your ChatGPT export will deepen voice & era richness.');
  } else if (totalExamples >= 15) {
    qualityScore += 18;
    qualityNotes.push('Starter corpus — add more memories or run Life Bootstrap for richer LoRA consolidation.');
  } else {
    qualityScore += 8;
    qualityNotes.push('Sparse graph — add at least 15–20 memories before expecting strong personal voice capture.');
  }

  const coveredAxes = allAxes.filter((a) => axisCounts[a] > 0).length;
  qualityScore += Math.round((coveredAxes / allAxes.length) * 30);

  if (axisCounts.episodic >= 10) qualityScore += 15;
  else if (axisCounts.episodic >= 3) qualityScore += 8;
  else qualityNotes.push('Add more dated journal entries to strengthen episodic recall.');

  if (axisCounts.reconsolidation >= 2) qualityScore += 15;
  else qualityNotes.push('Add "Looking Back" reflections or accept Sleep Proposals on /today to teach evolved wisdom.');

  qualityScore = Math.min(100, qualityScore);
  if (qualityNotes.length === 0) {
    qualityNotes.push('Rich, balanced Hippocampal corpus ready for deep Neocortical LoRA consolidation.');
  }

  const hashInput = [...finalTrain, ...finalValid]
    .map((ex) => `${ex.axis}:${ex.messages[1].content.slice(0, 48)}:${ex.messages[2].content.slice(0, 48)}`)
    .join('\n');
  const datasetHash = fastDeterministicHash(hashInput);

  // Pick diverse preview samples across axes
  const samplePreviews: CompiledNeocortexDataset['samplePreviews'] = [];
  for (const axis of ['identity', 'episodic', 'relational', 'reconsolidation', 'tensions', 'epistemic_honesty'] as NeocortexAxis[]) {
    const first = byAxis[axis][0];
    if (first) {
      samplePreviews.push({
        axis,
        prompt: first.messages[1].content,
        response: truncateText(first.messages[2].content, 260),
      });
    }
  }

  const baseModel = options?.baseModel || 'mlx-community/Qwen2.5-1.5B-Instruct-4bit';
  const loraRank = options?.loraRank || 8;
  const iters = options?.iters || 120;
  const mlxTrainCommand = [
    `# LoRA rank=${loraRank} (configure via lora_parameters.rank in YAML or default)`,
    `mlx_lm.lora \\`,
    `  --model ${baseModel} \\`,
    `  --train \\`,
    `  --data ./dataset \\`,
    `  --adapter-path ./adapters \\`,
    `  --mask-prompt \\`,
    `  --iters ${iters} \\`,
    `  --batch-size 1 \\`,
    `  --num-layers 8 \\`,
    `  --learning-rate 1e-4 \\`,
    `  --grad-checkpoint`,
  ].join('\n');

  return {
    userName,
    generatedAt: new Date().toISOString(),
    datasetHash,
    totalExamples,
    trainExamples: finalTrain,
    validExamples: finalValid,
    estimatedTokens,
    qualityScore,
    qualityNotes,
    axisCounts,
    sourceStats: {
      entriesUsed,
      entitiesUsed,
      factsUsed,
      heuristicsUsed,
      perspectivesUsed,
    },
    samplePreviews,
    ollamaModelfile: generateOllamaModelfile(userName, input.fingerprint),
    mlxTrainCommand,
  };
}

export function serializeExamplesToJsonl(examples: NeocortexTrainingExample[]): string {
  return examples.map((ex) => JSON.stringify({ messages: ex.messages })).join('\n') + '\n';
}
