import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { chatStream, chatWithTools } from '@/lib/llm';
import { ASK_TOOLS, executeAskTool } from '@/lib/llm-tools';
import { checkAndHandleRecommendation } from '@/lib/recommendation';
import { checkAndHandleTastePrediction } from '@/lib/taste-prediction';
import { EntityCitation, mapEntityToBrainLobe } from '@/lib/graph/neural-atlas';
import { getCanonicalDomainHub, isDomainHubName } from '@/lib/graph-hierarchy';
import { StreamingTagFilter, stripReasoningAndDSML } from '@/lib/stream-tag-filter';

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractDateCitations(content: string): string[] {
  const citationMatches =
    content.match(/\[([0-9]{1,2}\s+[A-Za-z]+\s+[0-9]{4}|[0-9]{4}-[0-9]{2}-[0-9]{2}|[A-Za-z]+\s+[0-9]{4})\]/g) || [];
  return Array.from(new Set(citationMatches.map((m: string) => m.slice(1, -1))));
}

function computeIsNotRecorded(content: string): boolean {
  const lower = content.toLowerCase();
  return (
    lower.includes("hasn't been recorded yet") ||
    lower.includes('not been recorded yet') ||
    lower.includes('not recorded yet')
  );
}

/**
 * Resolves entity citations mentioned in `content` against GraphRAG seeds/neighbors
 * and the user's active entity graph, mapping each to its anatomical BrainLobeId
 * using parent domain hub inheritance via active edges when `props.domain` is absent.
 */
async function resolveEntityCitations(
  content: string,
  supabase: SupabaseClient,
  userId: string,
  ragSeeds: any[] = [],
  ragNeighbors: any[] = [],
  ragEdges: any[] = []
): Promise<EntityCitation[]> {
  if (!content || !content.trim()) return [];

  try {
    const [{ data: userEntities }, { data: userEdges }] = await Promise.all([
      supabase
        .from('entities')
        .select('id, name, type, aliases, props')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .limit(250),
      supabase
        .from('edges')
        .select('src, dst')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .limit(500)
    ]);

    const poolMap = new Map<string, any>();
    for (const e of [...(ragSeeds || []), ...(ragNeighbors || []), ...(userEntities || [])]) {
      if (!e || !e.name) continue;
      const key = e.id || e.name.toLowerCase().trim();
      if (!poolMap.has(key)) {
        poolMap.set(key, e);
      }
    }

    const pool = Array.from(poolMap.values());

    // Build domain inheritance map from Domain Hubs -> Categories -> Leaf entities
    const domainByEntityId = new Map<string, string>();
    const entById = new Map<string, any>();
    const bfsQueue: { id: string; domain: string }[] = [];

    for (const e of pool) {
      if (!e.id) continue;
      entById.set(e.id, e);
      if (e.props?.is_domain_hub || isDomainHubName(e.name)) {
        const canonical = getCanonicalDomainHub(e.name)?.name || e.name;
        domainByEntityId.set(e.id, canonical);
        bfsQueue.push({ id: e.id, domain: canonical });
      } else if (typeof e.props?.domain === 'string' && e.props.domain.trim()) {
        domainByEntityId.set(e.id, e.props.domain.trim());
        bfsQueue.push({ id: e.id, domain: e.props.domain.trim() });
      }
    }

    const outgoingAdj = new Map<string, string[]>();
    for (const edge of [...(ragEdges || []), ...(userEdges || [])]) {
      if (!edge?.src || !edge?.dst) continue;
      if (!outgoingAdj.has(edge.src)) outgoingAdj.set(edge.src, []);
      outgoingAdj.get(edge.src)!.push(edge.dst);
    }

    while (bfsQueue.length > 0) {
      const { id, domain } = bfsQueue.shift()!;
      for (const dstId of outgoingAdj.get(id) || []) {
        if (domainByEntityId.has(dstId)) continue;
        const target = entById.get(dstId);
        if (target?.props?.is_user || target?.props?.is_domain_hub) continue;
        domainByEntityId.set(dstId, domain);
        bfsQueue.push({ id: dstId, domain });
      }
    }

    const resolveLobe = (ent: any, fallbackName?: string) => {
      const resolvedDomain =
        (typeof ent?.props?.domain === 'string' && ent.props.domain.trim()) ||
        (ent?.id ? domainByEntityId.get(ent.id) : undefined) ||
        undefined;
      return mapEntityToBrainLobe({
        name: ent?.name || fallbackName,
        type: ent?.type,
        isUser: Boolean(ent?.props?.is_user),
        isDomainHub: Boolean(ent?.props?.is_domain_hub),
        domainName: resolvedDomain
      });
    };

    const matched: { citation: EntityCitation; position: number; priority: number }[] = [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();

    // 1. Explicit [[Entity Name]] tags in content
    const bracketMatches = Array.from(content.matchAll(/\[\[([^\]]+)\]\]/g));
    for (const m of bracketMatches) {
      const rawTag = m[1].trim();
      if (!rawTag) continue;
      const normTag = rawTag.toLowerCase();
      const found = pool.find(
        e =>
          e.name.toLowerCase().trim() === normTag ||
          (Array.isArray(e.aliases) && e.aliases.some((a: string) => a.toLowerCase().trim() === normTag))
      );

      const dedupeId = found?.id || normTag;
      if (seenIds.has(dedupeId) || seenNames.has(normTag)) continue;
      seenIds.add(dedupeId);
      seenNames.add(normTag);

      matched.push({
        citation: {
          ...(found?.id ? { id: found.id } : {}),
          name: found?.name || rawTag,
          ...(found?.type ? { type: found.type } : {}),
          lobe: resolveLobe(found, rawTag)
        },
        position: m.index ?? 0,
        priority: 0
      });
    }

    // 2. Match known entity names in content (preferring leaf entities over generic categories/hubs)
    const lowerContent = content.toLowerCase();
    const sortedCandidates = [...pool].sort((a, b) => {
      const aLeaf = !a.props?.is_user && !a.props?.is_domain_hub && !a.props?.is_category ? 0 : 1;
      const bLeaf = !b.props?.is_user && !b.props?.is_domain_hub && !b.props?.is_category ? 0 : 1;
      if (aLeaf !== bLeaf) return aLeaf - bLeaf;
      return b.name.length - a.name.length; // longer/more specific names first
    });

    for (const ent of sortedCandidates) {
      if (ent.props?.is_user || ent.name.toLowerCase().trim() === 'me') continue;
      if (ent.name.trim().length < 3) continue;

      const norm = ent.name.toLowerCase().trim();
      if (seenIds.has(ent.id) || seenNames.has(norm)) continue;

      const regex = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(norm)}(?:$|[^a-z0-9])`, 'i');
      const match = regex.exec(lowerContent);
      if (!match) continue;

      seenIds.add(ent.id);
      seenNames.add(norm);

      const isLeaf = !ent.props?.is_domain_hub && !ent.props?.is_category;
      matched.push({
        citation: {
          id: ent.id,
          name: ent.name,
          type: ent.type,
          lobe: resolveLobe(ent)
        },
        position: match.index,
        priority: isLeaf ? 1 : 2
      });
    }

    return matched
      .sort((a, b) => a.priority - b.priority || a.position - b.position)
      .slice(0, 12)
      .map(m => m.citation);
  } catch (err) {
    console.warn('[ask] resolveEntityCitations warning:', err);
    return [];
  }
}

async function buildDeterministicGraphRAGFallback(
  supabase: SupabaseClient,
  userId: string,
  me: any,
  userName: string,
  speakAsMe: boolean,
  ragResult: any,
  mindState: any,
  fingerprint?: any
): Promise<string> {
  const [{ data: meFacts }, { data: topEntities }, { data: recentEntries }] = await Promise.all([
    supabase.from('facts').select('key, value').eq('entity_id', me.id).is('invalidated_at', null).limit(12),
    supabase.from('entities').select('name, type, summary').eq('user_id', userId).is('deleted_at', null).neq('id', me.id).limit(12),
    supabase.from('entries').select('raw_text, event_date, entered_at').eq('user_id', userId).order('entered_at', { ascending: false }).limit(3)
  ]);

  const parts: string[] = [];
  const prefix = speakAsMe ? `I'm ${userName}` : `${userName}`;
  const formatFactKey = (k: string) =>
    k
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  if (ragResult.seeds?.length > 0) {
    const cleanSeeds = ragResult.seeds
      .filter((s: any) => s.name && !['dish', 'item'].includes(String(s.type || '').toLowerCase()))
      .slice(0, 4);
    const chosen = cleanSeeds.length > 0 ? cleanSeeds : ragResult.seeds.slice(0, 4);
    const matched = chosen.map((s: any) => (s.summary ? `${s.name} — ${s.summary}` : s.name));
    parts.push(
      `${speakAsMe ? 'Looking across my memory graph' : 'Looking across your memory graph'}, the strongest connected anchors are:\n• ${matched.join('\n• ')}`
    );
  } else if (topEntities && topEntities.length > 0) {
    const pillars = topEntities.filter((e: any) => e.summary).slice(0, 5).map((e: any) => e.name);
    parts.push(
      `${prefix} — my memory graph currently connects ${pillars.length > 0 ? pillars.join(', ') : topEntities.slice(0, 5).map((e: any) => e.name).join(', ')}.`
    );
  }

  const rawFacts = ragResult.facts?.length > 0 ? ragResult.facts : meFacts || [];
  const cleanFacts = rawFacts
    .filter((f: any) => f.key && f.value && !['quantity_eaten', 'source_url'].includes(f.key))
    .slice(0, 5);
  if (cleanFacts.length > 0) {
    parts.push(
      `Grounded facts: ${cleanFacts.map((f: any) => `${formatFactKey(f.key)}: ${f.value}`).join(' · ')}.`
    );
  }

  if (mindState?.vectors) {
    parts.push(
      `Current life vectors — Career ${mindState.vectors.career_score}%, Finance ${mindState.vectors.finance_score}%, Fitness ${mindState.vectors.fitness_score}%, Execution ${mindState.vectors.execution_score}%, Mindset ${mindState.vectors.mindset_score}%.`
    );
  } else if (recentEntries && recentEntries.length > 0) {
    const latest = recentEntries[0];
    const dateTag = latest.event_date || latest.entered_at?.slice(0, 10) || '';
    parts.push(
      `Latest memory${dateTag ? ` [${dateTag}]` : ''}: "${latest.raw_text.slice(0, 160)}${latest.raw_text.length > 160 ? '...' : ''}"`
    );
  }

  if (fingerprint) {
    const fpHighlights: string[] = [];
    if (Array.isArray(fingerprint.energyGivers) && fingerprint.energyGivers.length > 0) {
      fpHighlights.push(`Energy givers: ${fingerprint.energyGivers.slice(0, 3).join(', ')}`);
    }
    if (Array.isArray(fingerprint.personalPrinciples) && fingerprint.personalPrinciples.length > 0) {
      fpHighlights.push(`Distilled principle: "${fingerprint.personalPrinciples[0]}"`);
    }
    if (Array.isArray(fingerprint.evolvedPerspectives) && fingerprint.evolvedPerspectives.length > 0) {
      const p = fingerprint.evolvedPerspectives[0];
      fpHighlights.push(`Looking back on ${p.entityName}: "${p.text}"`);
    }
    if (fpHighlights.length > 0) {
      parts.push(`Cognitive Fingerprint — ${fpHighlights.join(' · ')}.`);
    }
  }

  if (parts.length === 0) {
    parts.push(
      speakAsMe
        ? "I don't have enough recorded memories matching that yet."
        : "There aren't enough recorded memories matching that yet."
    );
  }

  parts.push(
    `Grounded local GraphRAG recall · connect Claude, OpenAI, or Ollama in Settings for deeper conversational sparring.`
  );
  return parts.join('\n\n');
}

function createSSEResponse(handler: (emit: (payload: Record<string, any>) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (payload: Record<string, any>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      try {
        await handler(emit);
      } catch (err: any) {
        emit({ type: 'error', error: err?.message || 'Streaming error' });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    }
  });
}

function streamTextInChunks(text: string, emit: (payload: Record<string, any>) => void, chunkSize = 36) {
  for (let i = 0; i < text.length; i += chunkSize) {
    emit({ type: 'delta', text: text.slice(i, i + chunkSize) });
  }
}

async function fetchAllActiveEntriesForRecall(
  supabase: SupabaseClient,
  userId: string,
  maxEntries = 5000
): Promise<Array<{ id: string; raw_text: string; event_date: string | null; entered_at: string | null; status?: string | null }>> {
  const pageSize = 1000;
  const collected: Array<{ id: string; raw_text: string; event_date: string | null; entered_at: string | null; status?: string | null }> = [];
  for (let offset = 0; offset < maxEntries; offset += pageSize) {
    const { data, error } = await supabase
      .from('entries')
      .select('id, raw_text, event_date, entered_at, status')
      .eq('user_id', userId)
      .neq('status', 'archived')
      .order('entered_at', { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error || !data || data.length === 0) break;
    collected.push(...data);
    if (data.length < pageSize) break;
  }
  // Return in chronological order while always prioritizing newest memories if > maxEntries
  return collected.reverse();
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }

    const body = await req.json();
    const rawMessages =
      Array.isArray(body.messages) && body.messages.length > 0
        ? body.messages
        : typeof body.question === 'string' && body.question.trim()
          ? [{ role: 'user', content: body.question.trim() }]
          : [];

    if (rawMessages.length === 0) {
      return new Response(JSON.stringify({ error: 'No message or question provided' }), { status: 400 });
    }

    const messages = rawMessages;
    const speak_as_me = body.speak_as_me ?? true;
    const shouldStream = body.stream === true;
    const image = body.image;
    const lastUserMsgObj = [...messages].reverse().find((m: any) => m.role === 'user');
    const latestUserMessage =
      typeof lastUserMsgObj?.content === 'string'
        ? lastUserMsgObj.content
        : (Array.isArray(lastUserMsgObj?.content)
            ? lastUserMsgObj.content.find((p: any) => p.type === 'text')?.text
            : '') || '';
    const imageUrl = image || lastUserMsgObj?.image;

    const respondWithFastPath = async (contentRaw: string, preCitations: string[] = []) => {
      const content = stripReasoningAndDSML(contentRaw).trim();
      const mergedCitations = Array.from(new Set([...preCitations, ...extractDateCitations(content)]));
      const entityCitations = await resolveEntityCitations(content, supabase, user.id);
      const isNotRecorded = computeIsNotRecorded(content);

      if (shouldStream) {
        return createSSEResponse(async emit => {
          streamTextInChunks(content, emit);
          emit({
            type: 'done',
            content,
            answer: content,
            citations: mergedCitations,
            entityCitations,
            isNotRecorded
          });
        });
      }

      return new Response(
        JSON.stringify({
          content,
          answer: content,
          toolCalls: [],
          citations: mergedCitations,
          entityCitations,
          isNotRecorded
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    };

    // 0. Check if the query is an Alive Intelligence evaluation (person, image, vibe, or inner voice)
    try {
      const { checkAndHandleAliveEvaluation } = await import('@/lib/alive-intelligence');
      const aliveResult = await checkAndHandleAliveEvaluation(
        latestUserMessage,
        imageUrl,
        messages.slice(0, -1),
        supabase,
        speak_as_me
      );
      if (aliveResult.isAliveEvaluation && aliveResult.content) {
        return await respondWithFastPath(aliveResult.content, aliveResult.citations || []);
      }
    } catch (aliveErr) {
      console.warn('[ask] Alive evaluation skipped:', aliveErr);
    }

    // 1. Check if the query is a "Would I like X?" taste prediction query
    try {
      const tasteResult = await checkAndHandleTastePrediction(latestUserMessage, supabase, speak_as_me);
      if (tasteResult.isTastePrediction && tasteResult.content) {
        return await respondWithFastPath(tasteResult.content, tasteResult.citations || []);
      }
    } catch (tasteErr) {
      console.warn('[ask] Taste prediction skipped:', tasteErr);
    }

    // 2. Check if the query is a recommendation request with hard exclusion requirement
    try {
      const recResult = await checkAndHandleRecommendation(latestUserMessage, supabase);
      if (recResult.isRecommendation && recResult.content) {
        return await respondWithFastPath(recResult.content, []);
      }
    } catch (recErr) {
      console.warn('[ask] Recommendation check skipped:', recErr);
    }

    const currentIst = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
    const currentDay = new Date().toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' });

    const toneInstruction = speak_as_me
      ? `Tone/Perspective: Speak strictly in first-person ("I", "my") as if you are the user directly recalling your own memories (e.g. "I had pizza at...", "I visited...", "I watched...").`
      : `Tone/Perspective: Speak in second-person ("You", "your") describing the user's recorded memories (e.g. "You went to...", "You watched...").`;

    // 3. Ultra-fast Single-Shot Hybrid GraphRAG + Neuro-Symbolic Core pre-fetch (<50ms)
    const { executeHybridGraphRAG, formatGraphRAGContext } = await import('@/lib/graphrag');
    const { getOrRefreshMindState } = await import('@/lib/subconscious-engine');
    const { getOrCreateMeEntity } = await import('@/lib/db');
    const { computeAndCacheFingerprint } = await import('@/lib/server/fingerprint');
    const {
      solveQuerySymbolically,
      verifyResponseAgainstEvidence,
    } = await import('@/lib/neuro-symbolic');
    const {
      getNeocortexServerOwner,
      getServerStatus,
      isLocalNeocortexRuntimeAllowed,
      NEOCORTEX_DEFAULT_URL,
      streamNeocortexChat,
      callNeocortexChat,
    } = await import('@/lib/server/neocortex-manager');

    const [ragResult, mindState, me, fingerprint, activeEntries, allEntitiesRes, allFactsRes] = await Promise.all([
      executeHybridGraphRAG(latestUserMessage, supabase),
      getOrRefreshMindState(supabase, user.id).catch(() => null),
      getOrCreateMeEntity(supabase, user.id),
      computeAndCacheFingerprint(supabase, user.id).catch(() => null),
      fetchAllActiveEntriesForRecall(supabase, user.id, 5000),
      supabase
        .from('entities')
        .select('id, name, type, summary, props')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .limit(2000),
      supabase
        .from('facts')
        .select('id, entity_id, key, value, valid_from, entry_id')
        .eq('user_id', user.id)
        .is('invalidated_at', null)
        .limit(4000),
    ]);

    const userName = me?.name || 'User';

    // Stage 1 & 2: Deterministic Neuro-Symbolic Solver + Hard Abstention Gate
    const symbolicResult = !imageUrl
      ? solveQuerySymbolically({
          query: latestUserMessage,
          entries: activeEntries,
          entities: allEntitiesRes.data || [],
          facts: allFactsRes.data || [],
          userName,
          speakAsMe: speak_as_me,
        })
      : null;

    if (symbolicResult && (symbolicResult.solved || symbolicResult.abstained)) {
      const verifiedContent = symbolicResult.answer.trim();
      const citations = extractDateCitations(verifiedContent);
      const entityCitations = await resolveEntityCitations(
        verifiedContent,
        supabase,
        user.id,
        ragResult.seeds,
        ragResult.neighbors,
        ragResult.edges
      );
      const isNotRecorded = symbolicResult.abstained || computeIsNotRecorded(verifiedContent);
      const verificationPayload = {
        verified: true,
        source: symbolicResult.abstained ? 'abstained' : 'symbolic',
        receiptCount: symbolicResult.evidence.receipts.length,
        violationsCount: 0,
        receipts: symbolicResult.evidence.receipts.slice(0, 5),
      };

      if (shouldStream) {
        return createSSEResponse(async emit => {
          streamTextInChunks(verifiedContent, emit);
          emit({
            type: 'done',
            content: verifiedContent,
            answer: verifiedContent,
            citations,
            entityCitations,
            isNotRecorded,
            neocortex: null,
            verification: verificationPayload,
          });
        });
      }

      return new Response(
        JSON.stringify({
          content: verifiedContent,
          answer: verifiedContent,
          toolCalls: [],
          citations,
          entityCitations,
          isNotRecorded,
          neocortex: null,
          verification: verificationPayload,
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }

    const neocortexPref = (me?.props as any)?.neocortex;
    const neocortexUrl =
      typeof neocortexPref?.serverUrl === 'string' && neocortexPref.serverUrl
        ? neocortexPref.serverUrl
        : NEOCORTEX_DEFAULT_URL;
    const neocortexServer =
      neocortexPref?.enabled && isLocalNeocortexRuntimeAllowed()
        ? await getServerStatus(neocortexUrl).catch(() => null)
        : null;
    const useLocalNeocortex = Boolean(
      neocortexPref?.enabled &&
        neocortexServer?.running &&
        getNeocortexServerOwner() === user.id &&
        !imageUrl
    );
    const activeNeocortexMeta = useLocalNeocortex
      ? {
          active: true,
          snapshotId: neocortexServer?.activeSnapshotId || neocortexPref?.activeSnapshotId || 'local-mlx',
          baseModel: neocortexServer?.baseModel || neocortexPref?.baseModel || 'mlx-local',
        }
      : null;

    const ragContext = formatGraphRAGContext(ragResult);
    const compactRagContext = formatGraphRAGContext(ragResult, { compact: true });

    const activeTensionsSummary = mindState?.tensions?.length
      ? `ACTIVE COGNITIVE TENSIONS:\n${mindState.tensions.map(t => `- [${t.severity.toUpperCase()}] ${t.headline}: ${t.actionable_directive}`).join('\n')}`
      : '';

    const vectorsSummary = mindState?.vectors
      ? `CURRENT LIFE VECTORS (0-100): Career=${mindState.vectors.career_score}%, Finance=${mindState.vectors.finance_score}%, Fitness=${mindState.vectors.fitness_score}%, Execution=${mindState.vectors.execution_score}%, Mindset=${mindState.vectors.mindset_score}%`
      : '';

    const systemPrompt = `You are ${userName}'s Exocortex — their personal living memory brain and inner voice.
Current Date/Time (IST): ${currentIst} (${currentDay}).

CORE RULES:
1. ${toneInstruction}
2. Answer like a sharp, direct human remembering their own life — NEVER like generic AI customer support (never say "Of course! How can I help you specifically?").
3. READ THE PRIMARY MEMORY ENTRIES CAREFULLY BEFORE ANSWERING:
   - If asked "how many days", "when", or any factual question, calculate accurately from the dates and details in the PRIMARY MEMORY ENTRIES below (for example, October 2 morning to October 4 evening is 3 days: Oct 2, Oct 3, and Oct 4).
   - Never fabricate or invent facts not present in the memories below. If something is missing, say plainly that it hasn't been recorded yet.
4. STAY IN ROLE AS A PERSONAL MEMORY BRAIN:
   - If asked to perform generic tasks like "write code for me" without context, respond naturally as ${userName}'s memory brain: briefly note you're their personal memory/reflection brain (not a general coding assistant), reference their actual tech background/projects if relevant, and ask what personal project or idea they're thinking through — or suggest connecting Claude/Cursor via Exocortex MCP for heavy coding.
5. CLEAN OUTPUT ONLY:
   - Write plain, natural prose. NEVER output raw JSON, curly braces {}, brackets like [Source: ...], or debug metadata.
   - Cite dates naturally in prose or as simple [YYYY-MM-DD] when helpful.

${ragContext ? `\nRETRIEVED MEMORIES FOR THIS QUESTION:\n${ragContext}\n` : ''}
${!ragContext && fingerprint?.promptBlock ? `\n${fingerprint.promptBlock}\n` : ''}
${!ragContext && vectorsSummary ? `\n${vectorsSummary}\n` : ''}
${!ragContext && activeTensionsSummary ? `\n${activeTensionsSummary}\n` : ''}`;

    // Detect generic non-memory coding requests so the local 3B brain stays authentically in character
    const isGenericCodingAsk =
      /^\s*(?:can you |could you |please )?(?:write|generate|create|debug|fix)\s+(?:some\s+)?code(?:\s+for me)?\s*[?.!]*\s*$/i.test(
        latestUserMessage
      );

    // Build ultra-clean, compact prompt for local 3B Neocortex weights (keeps attention sharp inside 1024 tokens)
    const localNeocortexSystemPrompt = isGenericCodingAsk
      ? `You are ${userName}'s Exocortex — their personal living memory brain, NOT a coding IDE. Reply in 2 concise, direct sentences in ${speak_as_me ? 'first person ("I", "my")' : 'second person'}: acknowledge you're their personal memory and reflection brain rather than a code generator, and recommend pairing Exocortex with Claude or Cursor via MCP (npm run mcp) when writing code.`
      : `You are ${userName}'s personal memory brain speaking in ${speak_as_me ? 'first person ("I", "my")' : 'second person ("you", "your")'}.
Answer directly and accurately in 1-4 natural sentences using ONLY the memories below.
- Trust VERIFIED TIMELINE SPANS and PRIMARY MEMORY ENTRIES for exact dates and day counts.
- Write plain conversational English. Never output JSON, curly braces, or "[Source: ...]" blocks.
- If a detail isn't in the memories below, say honestly you haven't recorded it yet.

${compactRagContext ? `MEMORIES:\n${compactRagContext}` : fingerprint?.promptBlock || ''}`;

    // 4. Streaming SSE Path
    if (shouldStream) {
      return createSSEResponse(async emit => {
        let finalContent = '';
        let servedByNeocortex = false;
        const filter = new StreamingTagFilter();

        if (useLocalNeocortex) {
          try {
            const neocortexMessages = [
              { role: 'system', content: localNeocortexSystemPrompt },
              ...messages.slice(-6).map((m: any) => ({
                role: m.role,
                content: typeof m.content === 'string' ? m.content : latestUserMessage,
              })),
            ];
            for await (const rawChunk of streamNeocortexChat(neocortexUrl, neocortexMessages, {
              temperature: 0.15,
              maxTokens: 320,
            })) {
              const cleanDelta = filter.push(rawChunk);
              if (cleanDelta) {
                finalContent += cleanDelta;
                emit({ type: 'delta', text: cleanDelta });
              }
            }
            const trailing = filter.flush();
            if (trailing) {
              finalContent += trailing;
              emit({ type: 'delta', text: trailing });
            }
            if (finalContent.trim()) {
              servedByNeocortex = true;
            }
          } catch (neoErr: any) {
            console.warn('[ask] Local Neocortex stream unavailable, falling back:', neoErr?.message || neoErr);
          }
        }

        if (!servedByNeocortex) {
          try {
            for await (const rawChunk of chatStream({
              system: systemPrompt,
              messages,
              tools: []
            })) {
              const cleanDelta = filter.push(rawChunk);
              if (cleanDelta) {
                finalContent += cleanDelta;
                emit({ type: 'delta', text: cleanDelta });
              }
            }
            const trailing = filter.flush();
            if (trailing) {
              finalContent += trailing;
              emit({ type: 'delta', text: trailing });
            }
          } catch (llmError: any) {
            console.warn('[ask] Streaming LLM unavailable, trying Apple FoundationModels / GraphRAG fallback:', llmError?.message || llmError);
            if (!finalContent.trim() && !imageUrl) {
              try {
                const { callAppleFoundationModels } = await import('@/lib/server/apple-intelligence');
                const appleRes = await callAppleFoundationModels({
                  systemPrompt: localNeocortexSystemPrompt,
                  userPrompt: latestUserMessage,
                  timeoutMs: 8000,
                });
                if (appleRes.ok && appleRes.text) {
                  finalContent = appleRes.text;
                  streamTextInChunks(appleRes.text, emit);
                }
              } catch {
                // Fall through cleanly to deterministic GraphRAG composer
              }
            }
            if (!finalContent.trim()) {
              const fallbackText = await buildDeterministicGraphRAGFallback(
                supabase,
                user.id,
                me,
                userName,
                speak_as_me,
                ragResult,
                mindState,
                fingerprint
              );
              finalContent = fallbackText;
              streamTextInChunks(fallbackText, emit);
            }
          }
        }

        if (!finalContent.trim()) {
          const fallbackText = await buildDeterministicGraphRAGFallback(
            supabase,
            user.id,
            me,
            userName,
            speak_as_me,
            ragResult,
            mindState,
            fingerprint
          );
          finalContent = fallbackText;
          streamTextInChunks(fallbackText, emit);
        }

        finalContent = stripReasoningAndDSML(finalContent).trim();

        // Stage 4: Post-Generation Fact-Verification Shield (catches invented dates/numbers/JSON leaks!)
        let verificationPayload: any = null;
        if (symbolicResult) {
          const vReport = verifyResponseAgainstEvidence({
            draftText: finalContent,
            evidence: symbolicResult.evidence,
            symbolicFallback: symbolicResult,
          });
          finalContent = vReport.finalAnswer;
          verificationPayload = {
            verified: vReport.verified,
            source: vReport.source,
            receiptCount: vReport.receiptCount,
            violationsCount: vReport.violations.length,
            receipts: vReport.receipts.slice(0, 5),
          };
        }

        const citations = extractDateCitations(finalContent);
        const entityCitations = await resolveEntityCitations(
          finalContent,
          supabase,
          user.id,
          ragResult.seeds,
          ragResult.neighbors,
          ragResult.edges
        );
        const isNotRecorded = computeIsNotRecorded(finalContent);

        emit({
          type: 'done',
          content: finalContent,
          answer: finalContent,
          citations,
          entityCitations,
          isNotRecorded,
          neocortex: servedByNeocortex ? activeNeocortexMeta : null,
          verification: verificationPayload,
        });
      });
    }

    // 5. Standard Non-Streaming JSON Path
    let finalContent = '';
    let toolCalls: any[] = [];
    let servedByNeocortex = false;

    if (useLocalNeocortex) {
      try {
        const neocortexMessages = [
          { role: 'system', content: localNeocortexSystemPrompt },
          ...messages.slice(-6).map((m: any) => ({
            role: m.role,
            content: typeof m.content === 'string' ? m.content : latestUserMessage,
          })),
        ];
        finalContent = stripReasoningAndDSML(
          await callNeocortexChat(neocortexUrl, neocortexMessages, {
            temperature: 0.15,
            maxTokens: 320,
          })
        ).trim();
        if (finalContent) servedByNeocortex = true;
      } catch (neoErr: any) {
        console.warn('[ask] Local Neocortex non-stream failed, falling back:', neoErr?.message || neoErr);
      }
    }

    if (!servedByNeocortex) {
      try {
        const result = await chatWithTools({
          system: systemPrompt,
          messages,
          tools: ASK_TOOLS,
          maxSteps: 3,
          executeTool: async (name, args) => {
            return await executeAskTool(name, args, supabase);
          }
        });
        finalContent = stripReasoningAndDSML(result.content || '').trim();
        toolCalls = result.toolCalls || [];
      } catch (llmError: any) {
        console.warn('[ask] External LLM unavailable, using direct GraphRAG fallback:', llmError?.message || llmError);
        finalContent = await buildDeterministicGraphRAGFallback(
          supabase,
          user.id,
          me,
          userName,
          speak_as_me,
          ragResult,
          mindState,
          fingerprint
        );
      }
    }

    // Stage 4: Post-Generation Fact-Verification Shield (Non-Streaming)
    let verificationPayload: any = null;
    if (symbolicResult) {
      const vReport = verifyResponseAgainstEvidence({
        draftText: finalContent,
        evidence: symbolicResult.evidence,
        symbolicFallback: symbolicResult,
      });
      finalContent = vReport.finalAnswer;
      verificationPayload = {
        verified: vReport.verified,
        source: vReport.source,
        receiptCount: vReport.receiptCount,
        violationsCount: vReport.violations.length,
        receipts: vReport.receipts.slice(0, 5),
      };
    }

    const citations = extractDateCitations(finalContent);
    const entityCitations = await resolveEntityCitations(
      finalContent,
      supabase,
      user.id,
      ragResult.seeds,
      ragResult.neighbors,
      ragResult.edges
    );
    const isNotRecorded = computeIsNotRecorded(finalContent);

    return new Response(
      JSON.stringify({
        content: finalContent,
        answer: finalContent,
        toolCalls,
        citations,
        entityCitations,
        isNotRecorded,
        neocortex: servedByNeocortex ? activeNeocortexMeta : null,
        verification: verificationPayload,
      }),
      {
        headers: { 'Content-Type': 'application/json' }
      }
    );
  } catch (error: any) {
    console.error('Ask API error:', error);
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }
}
