import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';

interface ParsedEvent {
  summary: string;
  date: string | null;
  location: string | null;
  description: string | null;
}

function parseIcsDate(raw: string): string | null {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function parseIcsEvents(icsText: string): ParsedEvent[] {
  // Unfold folded iCalendar lines (CRLF/LF followed by space or tab)
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const blocks = unfolded.split(/BEGIN:VEVENT/i).slice(1);
  const events: ParsedEvent[] = [];

  for (const block of blocks) {
    const endIdx = block.search(/END:VEVENT/i);
    const rawBody = endIdx >= 0 ? block.slice(0, endIdx) : block;
    const body = rawBody.replace(/BEGIN:VALARM[\s\S]*?END:VALARM/gi, '');

    const getField = (key: string) => {
      const re = new RegExp(`^${key}(?:;[^:]*)?:(.*)$`, 'im');
      const match = body.match(re);
      return match ? match[1].replace(/\\n/g, ' ').replace(/\\,/g, ',').trim() : null;
    };

    const summary = getField('SUMMARY');
    const dtstart = getField('DTSTART');
    const location = getField('LOCATION');
    const description = getField('DESCRIPTION');

    if (!summary) continue;
    events.push({
      summary,
      date: dtstart ? parseIcsDate(dtstart) : null,
      location: location || null,
      description: description ? description.slice(0, 240) : null,
    });
  }

  return events;
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: { icsText?: unknown };
    try {
      body = (await req.json()) as { icsText?: unknown };
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const icsText = body?.icsText;
    if (!icsText || typeof icsText !== 'string') {
      return NextResponse.json({ error: 'icsText is required' }, { status: 400 });
    }

    const events = parseIcsEvents(icsText).slice(0, 60);
    if (events.length === 0) {
      return NextResponse.json({ error: 'No VEVENT entries found in .ics file' }, { status: 400 });
    }

    const me = await getOrCreateMeEntity(supabase, user.id);

    const { data: existingEntities } = await supabase
      .from('entities')
      .select('id, name, type')
      .eq('user_id', user.id)
      .is('deleted_at', null);

    const entityByName = new Map<string, string>();
    for (const e of existingEntities || []) {
      entityByName.set(e.name.toLowerCase().trim(), e.id);
    }

    const newlyCreatedIds: string[] = [];
    const newlyCreatedSet = new Set<string>();
    const touchedIds = new Set<string>();

    const ensureEntity = async (name: string, type: string, summary: string | null, entryId: string, startDate: string | null) => {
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
          props: { imported_from: 'ics' },
          start_date: startDate,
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

    let importedEvents = 0;
    for (const ev of events) {
      const rawText = [
        ev.summary,
        ev.location ? `Location: ${ev.location}` : null,
        ev.description || null,
      ].filter(Boolean).join(' — ');

      const { data: entry, error: entryErr } = await supabase
        .from('entries')
        .insert({
          user_id: user.id,
          raw_text: rawText,
          source: 'calendar_ics',
          status: 'committed',
          event_date: ev.date,
        })
        .select('id')
        .single();

      if (entryErr || !entry) continue;
      importedEvents++;

      const eventId = await ensureEntity(ev.summary, 'event', ev.description || ev.location, entry.id, ev.date);
      await supabase.from('edges').insert({
        user_id: user.id,
        src: me.id,
        dst: eventId,
        relation: 'attended',
        entry_id: entry.id,
        occurred_on: ev.date,
      });

      if (ev.location) {
        const locId = await ensureEntity(ev.location, 'place', null, entry.id, ev.date);
        await supabase.from('edges').insert({
          user_id: user.id,
          src: eventId,
          dst: locId,
          relation: 'located_in',
          entry_id: entry.id,
          occurred_on: ev.date,
        });
      }
    }

    const createdEntities =
      newlyCreatedIds.length > 0 ? newlyCreatedIds : Array.from(touchedIds);

    return NextResponse.json({
      success: true,
      importedEvents,
      createdEntities,
      message: `Imported ${importedEvents} calendar events onto your 4D timeline & brain!`,
    });
  } catch (err: any) {
    console.error('ICS import error:', err);
    return NextResponse.json({ error: err?.message || 'Calendar import failed' }, { status: 500 });
  }
}
