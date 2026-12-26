import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import { buildClientMeetingBriefs, type CalendarMeetingSummary } from '@/lib/neuro-symbolic';
import {
  fetchAllActiveEntities,
  fetchAllActiveEntries,
  fetchAllActiveFacts,
} from '@/lib/server/supabase-pagination';
import { extractBriefStructureWithLlm } from '@/lib/server/brief-extractor';
import { getLlmConfig } from '@/lib/server/llm-settings';
import { checkCloudNoteEntitlement } from '@/lib/server/billing';

async function loadUpcomingCalendarMeetings(supabase: any, userId: string): Promise<CalendarMeetingSummary[]> {
  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('calendar_events')
      .select('id, title, start_at, end_at, attendees, matched_client_name')
      .eq('user_id', userId)
      .gte('start_at', nowIso)
      .order('start_at', { ascending: true })
      .limit(30);
    if (error || !data) return [];
    return data.map((ev: any) => ({
      id: ev.id,
      title: ev.title,
      startAt: ev.start_at,
      endAt: ev.end_at,
      attendees: Array.isArray(ev.attendees) ? ev.attendees : [],
      matchedClientName: ev.matched_client_name || null,
    }));
  } catch {
    return [];
  }
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [me, allEntries, allEntities, allFacts, calendarMeetings] = await Promise.all([
      getOrCreateMeEntity(supabase, user.id).catch(() => null),
      fetchAllActiveEntries(supabase, user.id, 10000),
      fetchAllActiveEntities(supabase, user.id, 10000),
      fetchAllActiveFacts(supabase, user.id, 15000),
      loadUpcomingCalendarMeetings(supabase, user.id),
    ]);

    const props = (me?.props || {}) as Record<string, any>;
    const resolvedPromises: string[] = Array.isArray(props.resolved_promises) ? props.resolved_promises : [];
    const manualNoteClients: Record<string, string> =
      props.manual_note_clients && typeof props.manual_note_clients === 'object'
        ? props.manual_note_clients
        : {};

    const payload = buildClientMeetingBriefs({
      entries: allEntries,
      entities: allEntities,
      facts: allFacts,
      userName: me?.name || 'Me',
      resolvedPromiseIds: resolvedPromises,
      manualNoteClients,
      calendarMeetings,
    });

    return NextResponse.json(payload);
  } catch (err: any) {
    console.error('[api/brief GET] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to build pre-call briefs' },
      { status: 500 }
    );
  }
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

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '');
    const me = await getOrCreateMeEntity(supabase, user.id);
    const props = { ...((me.props || {}) as Record<string, any>) };

    if (action === 'create_client') {
      const name = String(body?.name || '').trim();
      const roleOrOrg = String(body?.roleOrOrg || '').trim();
      if (name.length < 2) {
        return NextResponse.json({ error: 'Client name must be at least 2 characters.' }, { status: 400 });
      }

      const { data: existing } = await supabase
        .from('entities')
        .select('id, name, props, summary')
        .eq('user_id', user.id)
        .ilike('name', name)
        .is('deleted_at', null)
        .limit(1)
        .maybeSingle();

      if (existing) {
        const nextProps = {
          ...(existing.props || {}),
          is_client: true,
          ...(roleOrOrg ? { role_or_org: roleOrOrg } : {}),
        };
        await supabase
          .from('entities')
          .update({ props: nextProps, ...(roleOrOrg ? { summary: roleOrOrg } : {}) })
          .eq('id', existing.id)
          .eq('user_id', user.id);
        return NextResponse.json({ ok: true, entityId: existing.id, name: existing.name });
      }

      const { data: created, error } = await supabase
        .from('entities')
        .insert({
          user_id: user.id,
          name,
          type: 'person',
          summary: roleOrOrg || null,
          aliases: [],
          props: {
            is_client: true,
            ...(roleOrOrg ? { role_or_org: roleOrOrg } : {}),
          },
        })
        .select('id, name')
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true, entityId: created.id, name: created.name });
    }

    if (action === 'resolve_promise' || action === 'unresolve_promise') {
      const promiseId = String(body?.promiseId || '').trim();
      if (!promiseId) {
        return NextResponse.json({ error: 'promiseId is required.' }, { status: 400 });
      }
      const list = new Set<string>(Array.isArray(props.resolved_promises) ? props.resolved_promises : []);
      if (action === 'resolve_promise') list.add(promiseId);
      else list.delete(promiseId);

      props.resolved_promises = Array.from(list);
      await supabase.from('entities').update({ props }).eq('id', me.id).eq('user_id', user.id);
      return NextResponse.json({ ok: true, resolvedCount: props.resolved_promises.length });
    }

    if (action === 'assign_note_client') {
      const entryId = String(body?.entryId || '').trim();
      const clientName = String(body?.clientName || '').trim();
      if (!entryId || !clientName) {
        return NextResponse.json({ error: 'entryId and clientName are required.' }, { status: 400 });
      }
      const map: Record<string, string> =
        props.manual_note_clients && typeof props.manual_note_clients === 'object'
          ? { ...props.manual_note_clients }
          : {};
      map[entryId] = clientName;
      props.manual_note_clients = map;
      await supabase.from('entities').update({ props }).eq('id', me.id).eq('user_id', user.id);
      return NextResponse.json({ ok: true, entryId, clientName });
    }

    if (action === 'log_note') {
      const rawText = String(body?.text || '').trim();
      const eventDate = typeof body?.eventDate === 'string' && body.eventDate.trim() ? body.eventDate.trim() : null;
      const clientName = typeof body?.clientName === 'string' && body.clientName.trim() ? body.clientName.trim() : null;
      if (rawText.length < 3) {
        return NextResponse.json({ error: 'Call note text is required.' }, { status: 400 });
      }

      // Enforce Free Cloud note quota when Stripe billing is active on hosted servers
      const entitlement = await checkCloudNoteEntitlement(supabase, user.id);
      if (!entitlement.allowed) {
        return NextResponse.json(
          {
            error: entitlement.reason,
            upgradeRequired: true,
            plan: entitlement.plan,
            limit: entitlement.limit,
          },
          { status: 402 }
        );
      }

      const { data: entry, error } = await supabase
        .from('entries')
        .insert({
          user_id: user.id,
          raw_text: rawText,
          event_date: eventDate,
          entered_at: new Date().toISOString(),
          source: 'call_note',
          status: 'committed',
        })
        .select('id')
        .single();

      if (error || !entry) {
        return NextResponse.json({ error: error?.message || 'Failed to save call note' }, { status: 500 });
      }

      if (clientName) {
        const map: Record<string, string> =
          props.manual_note_clients && typeof props.manual_note_clients === 'object'
            ? { ...props.manual_note_clients }
            : {};
        map[entry.id] = clientName;
        props.manual_note_clients = map;
        await supabase.from('entities').update({ props }).eq('id', me.id).eq('user_id', user.id);
      }

      // Optional verified LLM-assisted enrichment (creates discovered client entities without inventing quotes)
      const llmConfig = await getLlmConfig().catch(() => undefined);
      const llmStructured = await extractBriefStructureWithLlm(rawText, llmConfig).catch(() => null);
      if (llmStructured?.clients?.length) {
        for (const c of llmStructured.clients.slice(0, 4)) {
          const { data: ex } = await supabase
            .from('entities')
            .select('id')
            .eq('user_id', user.id)
            .ilike('name', c.name)
            .is('deleted_at', null)
            .limit(1)
            .maybeSingle();
          if (!ex) {
            await supabase.from('entities').insert({
              user_id: user.id,
              name: c.name,
              type: 'person',
              summary: c.roleOrOrg || null,
              aliases: [],
              props: { is_client: true, ...(c.roleOrOrg ? { role_or_org: c.roleOrOrg } : {}) },
            });
          }
        }
      }

      return NextResponse.json({
        ok: true,
        entryId: entry.id,
        llmEnriched: Boolean(llmStructured),
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error('[api/brief POST] error:', err);
    return NextResponse.json({ error: err?.message || 'Brief update failed' }, { status: 500 });
  }
}
