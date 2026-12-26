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
    const manualPromises = Array.isArray(props.manual_promises) ? props.manual_promises : [];
    const hiddenClientNames: string[] = Array.isArray(props.hidden_clients) ? props.hidden_clients : [];

    const payload = buildClientMeetingBriefs({
      entries: allEntries,
      entities: allEntities,
      facts: allFacts,
      userName: me?.name || 'Me',
      resolvedPromiseIds: resolvedPromises,
      manualNoteClients,
      manualPromises,
      hiddenClientNames,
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
      const category =
        body?.category === 'client' || body?.category === 'work' || body?.category === 'personal'
          ? body.category
          : 'personal';
      if (name.length < 2) {
        return NextResponse.json({ error: 'Name must be at least 2 characters.' }, { status: 400 });
      }

      // Unhide if previously hidden
      if (Array.isArray(props.hidden_clients)) {
        props.hidden_clients = props.hidden_clients.filter(
          (n: string) => n.toLowerCase() !== name.toLowerCase()
        );
        await supabase.from('entities').update({ props }).eq('id', me.id).eq('user_id', user.id);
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
          brief_category: category,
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
            brief_category: category,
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

    if (action === 'update_client') {
      const currentName = String(body?.currentName || '').trim();
      const nextName = String(body?.name || currentName).trim();
      const roleOrOrg = String(body?.roleOrOrg ?? '').trim();
      const category =
        body?.category === 'client' || body?.category === 'work' || body?.category === 'personal'
          ? body.category
          : undefined;
      const entityId = typeof body?.entityId === 'string' ? body.entityId : null;

      if (nextName.length < 2) {
        return NextResponse.json({ error: 'Name must be at least 2 characters.' }, { status: 400 });
      }

      if (entityId) {
        const { data: ex } = await supabase
          .from('entities')
          .select('id, props')
          .eq('id', entityId)
          .eq('user_id', user.id)
          .maybeSingle();
        if (ex) {
          const nextProps = {
            ...(ex.props || {}),
            is_client: true,
            role_or_org: roleOrOrg || null,
            ...(category ? { brief_category: category } : {}),
          };
          await supabase
            .from('entities')
            .update({ name: nextName, summary: roleOrOrg || null, props: nextProps })
            .eq('id', entityId)
            .eq('user_id', user.id);
        }
      } else {
        await supabase.from('entities').insert({
          user_id: user.id,
          name: nextName,
          type: 'person',
          summary: roleOrOrg || null,
          aliases: currentName && currentName !== nextName ? [currentName] : [],
          props: {
            is_client: true,
            role_or_org: roleOrOrg || null,
            ...(category ? { brief_category: category } : {}),
          },
        });
      }
      return NextResponse.json({ ok: true, name: nextName });
    }

    if (action === 'hide_client') {
      const name = String(body?.clientName || '').trim();
      const entityId = typeof body?.entityId === 'string' ? body.entityId : null;
      if (!name) return NextResponse.json({ error: 'clientName is required.' }, { status: 400 });
      const hidden = new Set<string>(Array.isArray(props.hidden_clients) ? props.hidden_clients : []);
      hidden.add(name);
      props.hidden_clients = Array.from(hidden);
      await supabase.from('entities').update({ props }).eq('id', me.id).eq('user_id', user.id);
      if (entityId) {
        await supabase
          .from('entities')
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', entityId)
          .eq('user_id', user.id);
      }
      return NextResponse.json({ ok: true, hidden: name });
    }

    if (action === 'add_promise') {
      const clientName = String(body?.clientName || '').trim();
      const text = String(body?.text || '').trim();
      const owner = body?.owner === 'client' ? 'client' : 'you';
      if (!clientName || text.length < 3) {
        return NextResponse.json({ error: 'clientName and promise text are required.' }, { status: 400 });
      }
      const list = Array.isArray(props.manual_promises) ? [...props.manual_promises] : [];
      const created = {
        id: `manual-promise:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
        clientName,
        owner,
        text: text.slice(0, 240),
        date: new Date().toISOString().slice(0, 10),
      };
      list.push(created);
      props.manual_promises = list;
      await supabase.from('entities').update({ props }).eq('id', me.id).eq('user_id', user.id);
      return NextResponse.json({ ok: true, promise: created });
    }

    if (action === 'edit_note') {
      const entryId = String(body?.entryId || '').trim();
      const rawText = String(body?.text || '').trim();
      if (!entryId || rawText.length < 3) {
        return NextResponse.json({ error: 'entryId and updated note text are required.' }, { status: 400 });
      }
      const { error } = await supabase
        .from('entries')
        .update({ raw_text: rawText })
        .eq('id', entryId)
        .eq('user_id', user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, entryId });
    }

    if (action === 'archive_note' || action === 'restore_note') {
      const entryId = String(body?.entryId || '').trim();
      if (!entryId) return NextResponse.json({ error: 'entryId is required.' }, { status: 400 });
      const { error } = await supabase
        .from('entries')
        .update({ status: action === 'archive_note' ? 'archived' : 'committed' })
        .eq('id', entryId)
        .eq('user_id', user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, entryId, status: action === 'archive_note' ? 'archived' : 'committed' });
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
          source: body?.source === 'typed' ? 'typed' : 'call_note',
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
