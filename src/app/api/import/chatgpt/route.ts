import { NextResponse } from 'next/server';
import JSZip from 'jszip';
import { createClient } from '@/lib/supabase/server';
import * as db from '@/lib/db';
import { resolveEntitiesBatch } from '@/lib/entity-resolution';
import { getCanonicalDomainHub } from '@/lib/graph-hierarchy';
import { computeAndCacheFingerprint } from '@/lib/server/fingerprint';
import {
  buildBootstrapPreview,
  createSampleChatGptExport,
  type AnalyzedBootstrapConversation,
} from '@/lib/chatgpt-import';

export const maxDuration = 60;

async function extractJsonFromUploadedFile(file: File): Promise<unknown> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.zip')) {
    const buffer = Buffer.from(await file.arrayBuffer());
    const zip = await JSZip.loadAsync(buffer);
    const jsonFiles = Object.values(zip.files).filter(
      (entry) => !entry.dir && entry.name.toLowerCase().endsWith('.json')
    );

    // 1. Prefer conversations.json (ChatGPT or Claude conversations-000.zip)
    const convEntry = jsonFiles.find((entry) => /(^|\/)conversations\.json$/i.test(entry.name));
    if (convEntry) {
      return JSON.parse(await convEntry.async('string'));
    }

    // 2. Support Anthropic Claude memories-000.zip (memories/<uuid>.json)
    const memEntry = jsonFiles.find((entry) => /(^|\/)memories\/[^/]+\.json$/i.test(entry.name));
    if (memEntry) {
      return JSON.parse(await memEntry.async('string'));
    }

    // 3. Fallback: inspect first JSON file inside zip if it contains recognizable keys
    for (const candidate of jsonFiles) {
      try {
        const parsed = JSON.parse(await candidate.async('string'));
        if (
          Array.isArray(parsed) ||
          parsed?.conversations_memory ||
          parsed?.memory_files ||
          parsed?.conversations
        ) {
          return parsed;
        }
      } catch {
        // continue scanning
      }
    }

    throw new Error(
      'Could not find conversations.json or Claude memories JSON inside the .zip archive. Upload conversations-000.zip, memories-000.zip, or a ChatGPT export .zip.'
    );
  }

  const text = await file.text();
  const parsed = JSON.parse(text);
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.data_files) && parsed.data_files[0]?.export_url) {
    throw new Error(
      'That file is a Claude export manifest index (not the chats yet). Open the export_url links inside it for conversations-000.zip and memories-000.zip, then drop those .zip files here!'
    );
  }
  return parsed;
}

async function loadExistingImportedExternalIds(
  supabase: any,
  userId: string
): Promise<Set<string>> {
  const existing = new Set<string>();
  const { data: facts } = await supabase
    .from('facts')
    .select('value')
    .eq('user_id', userId)
    .eq('key', 'bootstrap_external_id')
    .is('invalidated_at', null)
    .limit(1000);

  for (const f of facts || []) {
    if (f?.value) existing.add(String(f.value));
  }
  return existing;
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const contentType = req.headers.get('content-type') || '';

    // =========================================================================
    // 1. MULTIPART FILE UPLOAD -> PREVIEW (.zip or .json)
    // =========================================================================
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      const thresholdRaw = formData.get('salienceThreshold');
      const salienceThreshold = thresholdRaw ? Number(thresholdRaw) : 42;

      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'No export file uploaded.' }, { status: 400 });
      }

      const payload = await extractJsonFromUploadedFile(file);
      const existingIds = await loadExistingImportedExternalIds(supabase, user.id);
      const preview = buildBootstrapPreview(payload, {
        existingExternalIds: existingIds,
        salienceThreshold: Number.isFinite(salienceThreshold) ? salienceThreshold : 42,
      });

      if (preview.totalConversations === 0) {
        return NextResponse.json(
          {
            error:
              'No recognizable ChatGPT or Claude conversations were found in that file. Expected conversations.json or ChatGPT .zip.',
          },
          { status: 400 }
        );
      }

      return NextResponse.json({ success: true, preview });
    }

    // =========================================================================
    // 2. JSON ACTION DISPATCH (sample-preview | preview | commit)
    // =========================================================================
    const body = await req.json();
    const action = String(body.action || 'preview');

    if (action === 'sample-preview') {
      const existingIds = await loadExistingImportedExternalIds(supabase, user.id);
      const sample = createSampleChatGptExport();
      const preview = buildBootstrapPreview(sample, {
        existingExternalIds: existingIds,
        salienceThreshold: Number(body.salienceThreshold ?? 42),
      });
      return NextResponse.json({ success: true, isSample: true, preview });
    }

    if (action === 'preview') {
      if (!body.payload) {
        return NextResponse.json({ error: 'Missing export payload' }, { status: 400 });
      }
      const existingIds = await loadExistingImportedExternalIds(supabase, user.id);
      const preview = buildBootstrapPreview(body.payload, {
        existingExternalIds: existingIds,
        salienceThreshold: Number(body.salienceThreshold ?? 42),
      });
      if (preview.totalConversations === 0) {
        return NextResponse.json(
          { error: 'No valid ChatGPT or Claude conversations found in payload.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: true, preview });
    }

    if (action === 'commit') {
      const items: AnalyzedBootstrapConversation[] = Array.isArray(body.conversations)
        ? body.conversations
        : [];
      const useRedacted = body.redactSecrets !== false;

      if (items.length === 0) {
        return NextResponse.json({ error: 'No conversations selected to commit.' }, { status: 400 });
      }

      // Safety cap per commit request (UI chunks larger imports into batches of 20)
      const batch = items.slice(0, 40);
      const existingExternalIds = await loadExistingImportedExternalIds(supabase, user.id);
      const meEntity = await db.getOrCreateMeEntity(supabase, user.id);

      const { data: existingEntitiesRaw } = await supabase
        .from('entities')
        .select('id, name, type, aliases, summary, props')
        .eq('user_id', user.id)
        .is('deleted_at', null);

      const activeEntities: any[] = [...(existingEntitiesRaw || [])];

      // Ensure Domain Hubs can be linked cleanly
      const hubByName = new Map<string, string>();
      for (const e of activeEntities) {
        if (e.props?.is_domain_hub) {
          hubByName.set(String(e.name).toLowerCase(), e.id);
        }
      }

      const ensureDomainHub = async (domainName: string): Promise<string> => {
        const canonical = getCanonicalDomainHub(domainName)?.name || domainName;
        const key = canonical.toLowerCase();
        const existingId = hubByName.get(key);
        if (existingId) return existingId;

        const newHubId = crypto.randomUUID();
        const hubRecord = {
          id: newHubId,
          user_id: user.id,
          type: 'concept',
          name: canonical,
          aliases: [],
          summary: `${canonical} domain hub`,
          props: { is_domain_hub: true, domain: canonical },
        };
        const { error: hubErr } = await supabase.from('entities').insert(hubRecord);
        if (!hubErr) {
          hubByName.set(key, newHubId);
          activeEntities.push(hubRecord);
          // Link Me -> Hub
          await supabase.from('edges').insert({
            user_id: user.id,
            src: meEntity.id,
            dst: newHubId,
            relation: 'has_domain',
            props: {},
          });
          return newHubId;
        }
        return meEntity.id;
      };

      let committedEntries = 0;
      let skippedDuplicates = 0;
      let createdEntities = 0;
      let mergedEntities = 0;
      let createdEdges = 0;
      const ignitedNodeIds: string[] = [];
      const erasCovered = new Set<string>();

      for (const conv of batch) {
        if (!conv?.externalId || existingExternalIds.has(conv.externalId)) {
          skippedDuplicates++;
          continue;
        }
        existingExternalIds.add(conv.externalId);
        erasCovered.add(conv.era);

        const rawText = (useRedacted ? conv.distilledMemory : conv.distilledMemoryRaw || conv.distilledMemory).trim();
        if (!rawText) continue;

        // 1. Insert committed entry preserving original historical timestamp
        const { data: entryRow, error: entryErr } = await supabase
          .from('entries')
          .insert({
            user_id: user.id,
            raw_text: rawText,
            source: 'typed',
            status: 'committed',
            event_date: conv.eventDate || null,
            entered_at: conv.createdAtIso || new Date().toISOString(),
          })
          .select('id')
          .single();

        if (entryErr || !entryRow) {
          console.warn('[bootstrap] entry insert skipped:', entryErr?.message);
          continue;
        }

        committedEntries++;
        const entryId = entryRow.id;
        const hubId = await ensureDomainHub(conv.domain || 'Mind & Reflection');

        const candidateEntities = (conv.entities || []).slice(0, 6).map((ent, idx) => ({
          temp_id: `ent_${idx}`,
          name: ent.name,
          type: ent.type || 'concept',
          summary: ent.summary,
          domain: ent.domain || conv.domain,
        }));

        const resolvedBatch = resolveEntitiesBatch(candidateEntities, [], activeEntities);
        const convEntityIds: string[] = [];

        for (const cand of candidateEntities) {
          const res = resolvedBatch[cand.temp_id];
          let targetId: string | null = null;

          if (res && res.confidence >= 0.85 && res.matchedId) {
            targetId = res.matchedId;
            mergedEntities++;
          } else {
            const newId = crypto.randomUUID();
            const hasEmotion = conv.affect && (conv.affect.emotion !== 'neutral' || conv.affect.arousal >= 0.4);
            const newRec = {
              id: newId,
              user_id: user.id,
              type: cand.type,
              name: cand.name,
              aliases: [],
              summary: cand.summary || `Distilled from "${conv.title}" (${conv.eventDate})`,
              props: {
                domain: cand.domain || conv.domain,
                imported_era: conv.era,
                bootstrap_source: conv.sourceFormat,
                ...(hasEmotion ? { affect: conv.affect } : {}),
              },
              created_from_entry: entryId,
            };

            const { error: entErr } = await supabase.from('entities').insert(newRec);
            if (!entErr) {
              targetId = newId;
              createdEntities++;
              activeEntities.push(newRec);

              // Connect Hub -> Entity and Me -> Entity
              const { error: hubEdgeErr } = await supabase.from('edges').insert({
                user_id: user.id,
                src: hubId,
                dst: newId,
                relation: 'contains',
                props: { bootstrap_source: conv.sourceFormat },
                entry_id: entryId,
                occurred_on: conv.eventDate || null,
                valid_from: conv.eventDate || null,
              });
              if (!hubEdgeErr) createdEdges++;
            }
          }

          if (targetId) {
            convEntityIds.push(targetId);
            if (!ignitedNodeIds.includes(targetId)) {
              ignitedNodeIds.push(targetId);
            }
            try {
              await supabase.from('entry_entities').upsert(
                { entry_id: entryId, entity_id: targetId },
                { onConflict: 'entry_id, entity_id', ignoreDuplicates: true }
              );
            } catch {
              // ignore junction duplicate
            }
          }
        }

        // Link co-occurring entities within the same conversation (synaptic co-activation!)
        if (convEntityIds.length >= 2) {
          const anchorId = convEntityIds[0];
          for (const otherId of convEntityIds.slice(1, 4)) {
            if (otherId === anchorId) continue;
            const { error: coErr } = await supabase.from('edges').insert({
              user_id: user.id,
              src: anchorId,
              dst: otherId,
              relation: 'associated_with',
              props: { bootstrap_source: conv.sourceFormat, era: conv.era },
              entry_id: entryId,
              occurred_on: conv.eventDate || null,
              valid_from: conv.eventDate || null,
            });
            if (!coErr) createdEdges++;
          }
        }

        // Record idempotency fact on first entity (or Me) so re-imports never duplicate
        const factEntityId = convEntityIds[0] || meEntity.id;
        await supabase.from('facts').insert({
          user_id: user.id,
          entity_id: factEntityId,
          key: 'bootstrap_external_id',
          value: conv.externalId,
          entry_id: entryId,
          valid_from: conv.eventDate || null,
        });
      }

      // Refresh living Cognitive Fingerprint in the background if new memories landed
      if (committedEntries > 0) {
        await computeAndCacheFingerprint(supabase, user.id, true).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        committedEntries,
        skippedDuplicates,
        createdEntities,
        mergedEntities,
        createdEdges,
        ignitedNodeIds,
        erasCovered: Array.from(erasCovered).sort(),
      });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error('[import/chatgpt] error:', err);
    return NextResponse.json(
      { error: err?.message || 'ChatGPT Life Bootstrap failed' },
      { status: 500 }
    );
  }
}
