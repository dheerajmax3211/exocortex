import { NextResponse, after } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import { placeNewEntity } from '@/lib/graph/layout';
import { MAX_NOTES_PER_REQUEST } from '@/lib/import-markdown';

interface MarkdownNoteInput {
  filename: string;
  content: string;
}

function parseMarkdownNote(filename: string, content: string) {
  const baseTitle = filename.replace(/\.md$/i, '').split('/').pop()?.trim() || 'Untitled Note';

  // Extract YAML frontmatter if present
  let body = content;
  let date: string | null = null;
  const frontmatterTags: string[] = [];

  const fmMatch = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (fmMatch) {
    const fm = fmMatch[1];
    body = fmMatch[2];
    const dateMatch = fm.match(/^date:\s*["']?(\d{4}-\d{2}-\d{2})/m);
    if (dateMatch) date = dateMatch[1];

    const tagsLine = fm.match(/^tags:\s*\[([^\]]+)\]/m);
    if (tagsLine) {
      tagsLine[1].split(',').forEach(t => {
        const clean = t.trim().replace(/^["'#]+|["']+$/g, '');
        if (clean) frontmatterTags.push(clean);
      });
    }
  }

  // Extract [[wikilinks]]
  const wikilinks = new Set<string>();
  const linkRegex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = linkRegex.exec(body)) !== null) {
    const target = m[1].trim();
    if (target && target.toLowerCase() !== baseTitle.toLowerCase()) {
      wikilinks.add(target);
    }
  }

  // Extract inline #tags
  const inlineTags = new Set<string>(frontmatterTags);
  const tagRegex = /(?:^|\s)#([a-zA-Z][a-zA-Z0-9_-]{1,32})/g;
  while ((m = tagRegex.exec(body)) !== null) {
    inlineTags.add(m[1]);
  }

  const summaryLine = body
    .split('\n')
    .map(l => l.replace(/^#+\s*/, '').trim())
    .find(l => l.length > 12) || null;

  return {
    title: baseTitle,
    date,
    body: body.trim(),
    summary: summaryLine ? summaryLine.slice(0, 180) : null,
    wikilinks: Array.from(wikilinks).slice(0, 20),
    tags: Array.from(inlineTags).slice(0, 10),
  };
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: { notes?: MarkdownNoteInput[] };
    try {
      body = (await req.json()) as { notes?: MarkdownNoteInput[] };
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const notes = body?.notes;
    if (!Array.isArray(notes) || notes.length === 0) {
      return NextResponse.json({ error: 'No markdown notes provided' }, { status: 400 });
    }

    if (notes.length > MAX_NOTES_PER_REQUEST) {
      return NextResponse.json({ error: `Send at most ${MAX_NOTES_PER_REQUEST} notes per request` }, { status: 413 });
    }

    const me = await getOrCreateMeEntity(supabase, user.id);

    // Preload existing entities to avoid duplicates
    // (read in pages: the database returns at most 1000 rows at a time)
    const entityByName = new Map<string, string>();
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data: page, error: pageError } = await supabase
        .from('entities')
        .select('id, name')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .order('id')
        .range(from, from + PAGE - 1);
      if (pageError) throw pageError;
      for (const e of page) {
        entityByName.set(e.name.toLowerCase().trim(), e.id);
      }
      if (page.length < PAGE) break;
    }

    const newlyCreatedIds: string[] = [];
    const newlyCreatedSet = new Set<string>();
    const touchedIds = new Set<string>();
    const createdEdges: Array<{ src: string; dst: string }> = [];

    const ensureEntity = async (name: string, type: string, summary: string | null, entryId: string) => {
      const key = name.toLowerCase().trim();
      if (entityByName.has(key)) {
        const existingId = entityByName.get(key)!;
        if (existingId !== me.id) {
          touchedIds.add(existingId);
        }
        return existingId;
      }

      const { data: inserted, error } = await supabase
        .from('entities')
        .insert({
          user_id: user.id,
          name,
          type,
          summary,
          aliases: [key],
          props: { imported_from: 'obsidian' },
          created_from_entry: entryId,
        })
        .select('id')
        .single();

      if (error || !inserted) throw error || new Error(`Failed creating entity ${name}`);
      entityByName.set(key, inserted.id);
      if (inserted.id !== me.id) {
        if (!newlyCreatedSet.has(inserted.id)) {
          newlyCreatedSet.add(inserted.id);
          newlyCreatedIds.push(inserted.id);
        }
        touchedIds.add(inserted.id);
      }
      return inserted.id;
    };

    let importedNotes = 0;
    let createdLinks = 0;
    const failedNotes: string[] = [];

    for (const note of notes) {
      if (!note.content?.trim()) continue;
      const parsed = parseMarkdownNote(note.filename || 'Note.md', note.content);

      const { data: entry, error: entryErr } = await supabase
        .from('entries')
        .insert({
          user_id: user.id,
          raw_text: `# ${parsed.title}\n\n${parsed.body}`,
          source: 'obsidian',
          status: 'committed',
          event_date: parsed.date,
        })
        .select('id')
        .single();

      if (entryErr || !entry) {
        console.error('Markdown note could not be saved:', entryErr);
        failedNotes.push(note.filename || 'Note.md');
        continue;
      }
      importedNotes++;

      const noteEntityId = await ensureEntity(parsed.title, 'other', parsed.summary, entry.id);

      // Connect note to root user if no other anchor
      await supabase.from('edges').insert({
        user_id: user.id,
        src: me.id,
        dst: noteEntityId,
        relation: 'authored_note',
        entry_id: entry.id,
      });
      createdEdges.push({ src: me.id, dst: noteEntityId });

      for (const targetName of parsed.wikilinks) {
        const targetId = await ensureEntity(targetName, 'other', null, entry.id);
        await supabase.from('edges').insert({
          user_id: user.id,
          src: noteEntityId,
          dst: targetId,
          relation: 'links_to',
          entry_id: entry.id,
        });
        createdEdges.push({ src: noteEntityId, dst: targetId });
        createdLinks++;
      }

      if (parsed.tags.length > 0) {
        await supabase.from('facts').insert({
          user_id: user.id,
          entity_id: noteEntityId,
          key: 'tags',
          value: parsed.tags.join(', '),
          entry_id: entry.id,
        });
      }
    }

    if (newlyCreatedIds.length > 0) {
      after(async () => {
        for (const newId of newlyCreatedIds) {
          try {
            const entityEdges = createdEdges.filter((e) => e.src === newId || e.dst === newId);
            await placeNewEntity(supabase, newId, entityEdges, user.id);
          } catch (layoutErr) {
            console.warn('Markdown import background layout placement failed for', newId, layoutErr);
          }
        }
      });
    }

    const createdEntities =
      newlyCreatedIds.length > 0 ? newlyCreatedIds : Array.from(touchedIds);

    return NextResponse.json({
      success: true,
      importedNotes,
      createdLinks,
      failedNotes,
      createdEntities,
      message: `Imported ${importedNotes} Markdown notes and ${createdLinks} [[wikilink]] synapses!`,
    });
  } catch (err: any) {
    console.error('Markdown import error:', err);
    return NextResponse.json({ error: err?.message || 'Markdown import failed' }, { status: 500 });
  }
}
