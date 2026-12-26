'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Navigation from '@/components/ui/Navigation';
import InstantVoiceMic from '@/components/add/InstantVoiceMic';
import {
  formatClientBriefAsMarkdown,
  type ClientBriefsPayload,
  type ClientMeetingBrief,
} from '@/lib/neuro-symbolic/meeting-brief';
import {
  addLocalManualPromise,
  archiveLocalNote,
  assignLocalNoteClient,
  createLocalClient,
  editLocalNote,
  getLocalClientBriefs,
  hideLocalClient,
  ingestMemoryLocally,
  isLocalFirstMode,
  setStorageMode,
  toggleLocalPromiseResolved,
  updateLocalClient,
} from '@/lib/local-runtime/local-brain-client';

const SAMPLE_UNIVERSAL_NOTES: Array<{ eventDate: string; text: string }> = [
  {
    eventDate: new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10),
    text: 'Coaching call with Sarah Chen (Founder at Northstar AI). ARR is $45k, team size is 8, runway is 11 months. I promised to send her my B2B onboarding checklist before next call.',
  },
  {
    eventDate: new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10),
    text: 'Follow-up sync with Sarah Chen. Sent the B2B onboarding checklist earlier and she rolled it out. ARR grew to $62k, team size is 11, runway is 14 months. Next call with Sarah Chen in 2 days — I need to review her VP Engineering scorecard.',
  },
  {
    eventDate: new Date(Date.now() - 12 * 86400000).toISOString().slice(0, 10),
    text: 'Spoke to Raj Patel (CEO, Meridian Labs). Revenue went from 1.2M to 1.4M ARR, burning 180k/mo. Told him I would intro him to my recruiter Maya by Tuesday.',
  },
  {
    eventDate: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
    text: 'Quick catchup with Raj Patel. Made the Maya intro last week. Burn is down to 140k/mo, ARR now 1.55M. Next check-in on Jan 4.',
  },
  {
    eventDate: new Date(Date.now() - 4 * 86400000).toISOString().slice(0, 10),
    text: 'Met with Dr. Mehta about annual health checkup and marathon recovery. Next appointment in 5 days — I need to bring my December sleep and running logs.',
  },
];

interface CalendarStatus {
  oauthConfigured: boolean;
  connected: boolean;
  email: string | null;
  lastSyncedAt: string | null;
  upcomingEvents: Array<{
    id: string;
    title: string;
    startAt: string;
    matchedClientName?: string | null;
  }>;
}

type BriefFilter = 'all' | 'upcoming' | 'promises' | 'client' | 'work' | 'personal';

export default function PreCallBriefPage() {
  const [payload, setPayload] = useState<ClientBriefsPayload | null>(null);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<BriefFilter>('all');
  const [loading, setLoading] = useState(true);
  const [isLocal, setIsLocal] = useState(false);

  // Quick Note Capture
  const [quickNote, setQuickNote] = useState('');
  const [interimVoice, setInterimVoice] = useState('');
  const [quickDate, setQuickDate] = useState('');
  const [quickClientTag, setQuickClientTag] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [lastArchivedEntryId, setLastArchivedEntryId] = useState<string | null>(null);

  // Manual + New Person
  const [showNewClientForm, setShowNewClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientRole, setNewClientRole] = useState('');
  const [newClientCategory, setNewClientCategory] = useState<'client' | 'work' | 'personal'>('client');
  const [creatingClient, setCreatingClient] = useState(false);

  // Edit Person inline
  const [editingClient, setEditingClient] = useState(false);
  const [editClientName, setEditClientName] = useState('');
  const [editClientRole, setEditClientRole] = useState('');
  const [editClientCategory, setEditClientCategory] = useState<'client' | 'work' | 'personal'>('client');

  // Add Manual Promise inline
  const [showAddPromise, setShowAddPromise] = useState(false);
  const [newPromiseText, setNewPromiseText] = useState('');
  const [newPromiseOwner, setNewPromiseOwner] = useState<'you' | 'client'>('you');

  // Edit Note inline
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');

  // Promise & Receipt UI toggles
  const [showCompletedPromises, setShowCompletedPromises] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAllReceipts, setShowAllReceipts] = useState(false);

  // Calendar & Email Preview
  const [calendarStatus, setCalendarStatus] = useState<CalendarStatus | null>(null);
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const [emailPreview, setEmailPreview] = useState<{ subject: string; text: string; emailConfigured: boolean } | null>(null);

  const loadBriefs = useCallback(async () => {
    setLoading(true);
    try {
      const requestedClient =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('client')
          : null;

      if (isLocalFirstMode()) {
        setIsLocal(true);
        const localData = await getLocalClientBriefs();
        setPayload(localData);
        if (localData.briefs.length > 0) {
          const matchedReq = requestedClient
            ? localData.briefs.find((b) => b.clientName.toLowerCase() === requestedClient.toLowerCase())
            : null;
          setSelectedClientId((prev) =>
            matchedReq
              ? matchedReq.id
              : prev && localData.briefs.some((b) => b.id === prev)
                ? prev
                : localData.briefs[0].id
          );
        }
        return;
      }

      setIsLocal(false);
      const [briefRes, calRes] = await Promise.all([
        fetch('/api/brief'),
        fetch('/api/calendar/sync').catch(() => null),
      ]);
      if (!briefRes.ok) throw new Error(`HTTP ${briefRes.status}`);
      const json = (await briefRes.json()) as ClientBriefsPayload;
      setPayload(json);
      if (calRes?.ok) {
        setCalendarStatus(await calRes.json());
      }
      if (json.briefs.length > 0) {
        const matchedReq = requestedClient
          ? json.briefs.find((b) => b.clientName.toLowerCase() === requestedClient.toLowerCase())
          : null;
        setSelectedClientId((prev) =>
          matchedReq
            ? matchedReq.id
            : prev && json.briefs.some((b) => b.id === prev)
              ? prev
              : json.briefs[0].id
        );
      }
    } catch {
      try {
        setIsLocal(true);
        const localData = await getLocalClientBriefs();
        setPayload(localData);
        if (localData.briefs.length > 0) {
          setSelectedClientId((prev) =>
            prev && localData.briefs.some((b) => b.id === prev) ? prev : localData.briefs[0].id
          );
        }
      } catch {
        setPayload({
          briefs: [],
          ambiguousNotes: [],
          upcomingMeetings: [],
          totalClients: 0,
          totalOpenPromises: 0,
          generatedAt: new Date().toISOString(),
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBriefs();
  }, [loadBriefs]);

  const filteredBriefs = useMemo(() => {
    const list = payload?.briefs || [];
    const q = search.trim().toLowerCase();
    return list.filter((b) => {
      if (filter === 'upcoming' && !b.nextMeeting && !b.nextCalendarMeeting) return false;
      if (filter === 'promises' && b.openPromises.length === 0) return false;
      if ((filter === 'client' || filter === 'work' || filter === 'personal') && b.category !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        b.clientName.toLowerCase().includes(q) ||
        (b.roleOrOrg || '').toLowerCase().includes(q) ||
        b.receipts.some((r) => r.quote.toLowerCase().includes(q))
      );
    });
  }, [payload, search, filter]);

  const activeBrief: ClientMeetingBrief | null = useMemo(() => {
    if (filteredBriefs.length === 0) return null;
    return filteredBriefs.find((b) => b.id === selectedClientId) || filteredBriefs[0];
  }, [filteredBriefs, selectedClientId]);

  const allClientNames = useMemo(
    () => (payload?.briefs || []).map((b) => b.clientName),
    [payload]
  );

  const handleQuickLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickNote.trim();
    if (!raw) return;

    setSavingNote(true);
    setStatusBanner(null);
    setLastArchivedEntryId(null);
    try {
      const taggedText =
        quickClientTag && !raw.toLowerCase().includes(quickClientTag.toLowerCase())
          ? `[Client: ${quickClientTag}] ${raw}`
          : raw;

      if (isLocal || isLocalFirstMode()) {
        const res = await ingestMemoryLocally(taggedText, {
          eventDate: quickDate || undefined,
          source: 'note',
        });
        if (quickClientTag) {
          await assignLocalNoteClient(res.entry.id, quickClientTag);
        }
      } else {
        const res = await fetch('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'log_note',
            text: raw,
            eventDate: quickDate || undefined,
            clientName: quickClientTag || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 402) {
          setStatusBanner(data.error || 'Free Cloud limit reached. Upgrade to Pro in Settings or switch to Local Mode.');
          return;
        }
        if (!res.ok) {
          await ingestMemoryLocally(taggedText, {
            eventDate: quickDate || undefined,
            source: 'note',
          });
        }
      }
      setQuickNote('');
      setQuickDate('');
      setStatusBanner('Note saved and briefs updated.');
      await loadBriefs();
    } catch (err: any) {
      setStatusBanner(`Could not save note: ${err?.message || 'Unknown error'}`);
    } finally {
      setSavingNote(false);
    }
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newClientName.trim();
    if (name.length < 2) return;
    setCreatingClient(true);
    setStatusBanner(null);
    try {
      if (isLocal || isLocalFirstMode()) {
        const created = await createLocalClient(name, newClientRole, newClientCategory);
        setSelectedClientId(created.id);
      } else {
        const res = await fetch('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create_client',
            name,
            roleOrOrg: newClientRole.trim(),
            category: newClientCategory,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not add person');
        if (data.entityId) setSelectedClientId(data.entityId);
      }
      setNewClientName('');
      setNewClientRole('');
      setShowNewClientForm(false);
      setStatusBanner(`Added "${name}".`);
      await loadBriefs();
    } catch (err: any) {
      setStatusBanner(`Failed: ${err?.message || 'Error'}`);
    } finally {
      setCreatingClient(false);
    }
  };

  const handleStartEditClient = (brief: ClientMeetingBrief) => {
    setEditClientName(brief.clientName);
    setEditClientRole(brief.roleOrOrg || '');
    setEditClientCategory(brief.category || 'client');
    setEditingClient(true);
  };

  const handleSaveEditClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBrief || editClientName.trim().length < 2) return;
    try {
      if (isLocal || isLocalFirstMode()) {
        await updateLocalClient({
          entityId: activeBrief.entityId,
          currentName: activeBrief.clientName,
          name: editClientName.trim(),
          roleOrOrg: editClientRole.trim(),
          category: editClientCategory,
        });
      } else {
        await fetch('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_client',
            entityId: activeBrief.entityId,
            currentName: activeBrief.clientName,
            name: editClientName.trim(),
            roleOrOrg: editClientRole.trim(),
            category: editClientCategory,
          }),
        });
      }
      setEditingClient(false);
      setStatusBanner(`Updated "${editClientName.trim()}".`);
      await loadBriefs();
    } catch (err: any) {
      setStatusBanner(`Update failed: ${err?.message || 'Error'}`);
    }
  };

  const handleHideClient = async (brief: ClientMeetingBrief) => {
    if (!window.confirm(`Remove "${brief.clientName}" from your briefs list? (Underlying raw notes are preserved.)`)) {
      return;
    }
    if (isLocal || isLocalFirstMode()) {
      await hideLocalClient(brief.clientName);
    } else {
      await fetch('/api/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'hide_client',
          clientName: brief.clientName,
          entityId: brief.entityId,
        }),
      });
    }
    setEditingClient(false);
    setStatusBanner(`Removed "${brief.clientName}" from briefs.`);
    await loadBriefs();
  };

  const handleAddManualPromise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBrief || newPromiseText.trim().length < 3) return;
    if (isLocal || isLocalFirstMode()) {
      await addLocalManualPromise({
        clientName: activeBrief.clientName,
        text: newPromiseText.trim(),
        owner: newPromiseOwner,
      });
    } else {
      await fetch('/api/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_promise',
          clientName: activeBrief.clientName,
          text: newPromiseText.trim(),
          owner: newPromiseOwner,
        }),
      });
    }
    setNewPromiseText('');
    setShowAddPromise(false);
    setStatusBanner(`Added promise for ${activeBrief.clientName}.`);
    await loadBriefs();
  };

  const handleTogglePromise = async (promiseId: string, resolve: boolean) => {
    try {
      if (isLocal || isLocalFirstMode()) {
        await toggleLocalPromiseResolved(promiseId, resolve);
      } else {
        await fetch('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: resolve ? 'resolve_promise' : 'unresolve_promise',
            promiseId,
          }),
        });
      }
      await loadBriefs();
    } catch {
      // ignore
    }
  };

  const handleReassignReceipt = async (entryId: string, targetClient: string) => {
    if (!targetClient) return;
    try {
      if (isLocal || isLocalFirstMode()) {
        await assignLocalNoteClient(entryId, targetClient);
      } else {
        await fetch('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'assign_note_client',
            entryId,
            clientName: targetClient,
          }),
        });
      }
      setStatusBanner(`Assigned note to ${targetClient}.`);
      await loadBriefs();
    } catch {
      // ignore
    }
  };

  const handleSaveEditedNote = async (entryId: string) => {
    const clean = editingNoteText.trim();
    if (clean.length < 3) return;
    try {
      if (isLocal || isLocalFirstMode()) {
        await editLocalNote(entryId, clean);
      } else {
        const res = await fetch('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'edit_note', entryId, text: clean }),
        });
        if (!res.ok) throw new Error('Edit failed');
      }
      setEditingNoteId(null);
      setEditingNoteText('');
      setStatusBanner('Note updated.');
      await loadBriefs();
    } catch (err: any) {
      setStatusBanner(`Edit failed: ${err?.message || 'Error'}`);
    }
  };

  const handleArchiveNote = async (entryId: string, archive: boolean) => {
    try {
      if (isLocal || isLocalFirstMode()) {
        await archiveLocalNote(entryId, archive);
      } else {
        await fetch('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: archive ? 'archive_note' : 'restore_note',
            entryId,
          }),
        });
      }
      if (archive) {
        setLastArchivedEntryId(entryId);
        setStatusBanner('Note archived (reversible).');
      } else {
        setLastArchivedEntryId(null);
        setStatusBanner('Note restored.');
      }
      await loadBriefs();
    } catch {
      // ignore
    }
  };

  const handleLoadSampleNotes = async () => {
    setSavingNote(true);
    setStatusBanner(null);
    try {
      setStorageMode('local');
      setIsLocal(true);
      for (const sample of SAMPLE_UNIVERSAL_NOTES) {
        await ingestMemoryLocally(sample.text, {
          eventDate: sample.eventDate,
          source: 'sample_note',
        });
      }
      setStatusBanner('Loaded 5 sample work & personal notes locally in your browser (zero server writes).');
      await loadBriefs();
    } finally {
      setSavingNote(false);
    }
  };

  const handleCopyMarkdown = async (brief: ClientMeetingBrief) => {
    const md = formatClientBriefAsMarkdown(brief);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedId(brief.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setStatusBanner('Clipboard copy unavailable in this browser context.');
    }
  };

  const handleSyncCalendarNow = async () => {
    setSyncingCalendar(true);
    try {
      const res = await fetch('/api/calendar/sync', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatusBanner(
          `Synced ${data.syncedEvents || 0} event(s) (${data.matchedClients || 0} matched, ${data.prunedCanceled || 0} canceled removed).`
        );
        await loadBriefs();
      } else {
        setStatusBanner(data.error || 'Calendar sync failed.');
      }
    } finally {
      setSyncingCalendar(false);
    }
  };

  const handleDisconnectCalendar = async () => {
    if (!window.confirm('Disconnect Google Calendar and delete cached calendar events?')) return;
    await fetch('/api/calendar/sync', { method: 'DELETE' });
    setCalendarStatus((prev) => (prev ? { ...prev, connected: false, upcomingEvents: [] } : null));
    setStatusBanner('Google Calendar disconnected.');
  };

  const handlePreviewPreCallEmail = async () => {
    if (isLocal || isLocalFirstMode()) {
      const target = activeBrief ? [activeBrief] : (payload?.briefs || []).slice(0, 3);
      const mdBlocks = target.map((b) => formatClientBriefAsMarkdown(b)).join('\n\n---\n\n');
      setEmailPreview({
        subject: activeBrief
          ? `Pre-Call Brief: ${activeBrief.clientName} — ${activeBrief.openPromises.length} open promise(s)`
          : 'Exocortex Daily Brief',
        text: mdBlocks || 'Log at least one note to preview your email brief.',
        emailConfigured: false,
      });
      return;
    }

    try {
      const res = await fetch('/api/cron/pre-call-digest?preview=1');
      if (res.ok) {
        const data = await res.json();
        setEmailPreview({
          subject: data.subject,
          text: data.text,
          emailConfigured: Boolean(data.emailConfigured),
        });
      }
    } catch {
      setStatusBanner('Could not load email preview.');
    }
  };

  const ambiguousNotes = payload?.ambiguousNotes || [];

  return (
    <main className="min-h-screen bg-[#06070d] text-white px-4 pt-6 pb-32">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-cyan-400">
              <span>Exocortex · People &amp; Briefs</span>
              <span className="text-white/25">·</span>
              <span className={isLocal ? 'text-emerald-300' : 'text-indigo-300'}>
                {isLocal ? 'On-Device Private Vault' : 'Cloud Sync Active'}
              </span>
            </div>
            <h1 className="text-3xl md:text-4xl font-serif font-bold tracking-tight mt-1">
              Walk into every conversation prepared.
            </h1>
            <p className="text-sm text-white/60 mt-1 max-w-2xl">
              Clients, teammates, investors, doctors, or friends — every line links straight to your verbatim note, with zero meeting bots.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewClientForm((v) => !v)}
              className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-mono text-white transition-colors"
            >
              + New Person
            </button>
            <button
              type="button"
              onClick={handlePreviewPreCallEmail}
              className="px-3.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-xs font-mono text-cyan-200 transition-colors"
            >
              Preview Email Brief
            </button>
            <Link
              href="/welcome"
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-white/65 transition-colors"
            >
              Overview
            </Link>
          </div>
        </header>

        {/* Manual + New Person Form */}
        {showNewClientForm && (
          <form
            onSubmit={handleCreateClient}
            className="rounded-2xl bg-[#0f111c] border border-cyan-400/35 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end shadow-lg"
          >
            <div className="sm:col-span-4">
              <label htmlFor="new-client-name" className="block text-[11px] font-mono text-white/60 mb-1">
                Full Name
              </label>
              <input
                id="new-client-name"
                type="text"
                required
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                placeholder="e.g. Elena Rostova"
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="new-client-role" className="block text-[11px] font-mono text-white/60 mb-1">
                Role, Company or Relation
              </label>
              <input
                id="new-client-role"
                type="text"
                value={newClientRole}
                onChange={(e) => setNewClientRole(e.target.value)}
                placeholder="e.g. CEO at Beacon / Family Doctor"
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="new-client-cat" className="block text-[11px] font-mono text-white/60 mb-1">
                Category
              </label>
              <select
                id="new-client-cat"
                value={newClientCategory}
                onChange={(e) => setNewClientCategory(e.target.value as 'client' | 'work' | 'personal')}
                className="w-full rounded-xl bg-black/50 border border-white/15 px-2.5 py-2 text-xs font-mono text-white"
              >
                <option value="client">Client</option>
                <option value="work">Work / Team</option>
                <option value="personal">Personal</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={creatingClient || newClientName.trim().length < 2}
                className="w-full px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black font-semibold text-xs disabled:opacity-40"
              >
                {creatingClient ? 'Adding…' : 'Create Person'}
              </button>
            </div>
          </form>
        )}

        {/* Ambiguous Name Confidentiality Guard Inbox */}
        {ambiguousNotes.length > 0 && (
          <section className="rounded-2xl bg-amber-500/[0.08] border border-amber-400/35 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono uppercase tracking-wider text-amber-200 font-semibold">
                Needs Review · {ambiguousNotes.length} Ambiguous Note{ambiguousNotes.length === 1 ? '' : 's'} (Protected From Auto-Mixing)
              </div>
              <span className="text-[11px] text-amber-200/70">
                Multiple people share the same first name — choose who owns each note
              </span>
            </div>
            <div className="space-y-2">
              {ambiguousNotes.map((item) => (
                <div
                  key={item.entryId}
                  className="rounded-xl bg-black/45 border border-amber-400/20 p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-mono text-amber-300">
                      {item.date} · Ambiguous name: &ldquo;{item.ambiguousTerm}&rdquo;
                    </div>
                    <p className="text-xs text-white/85 mt-0.5">&ldquo;{item.quote}&rdquo;</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {item.candidateClients.map((cand) => (
                      <button
                        key={cand}
                        type="button"
                        onClick={() => handleReassignReceipt(item.entryId, cand)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 border border-amber-300/40 text-[11px] font-mono text-amber-100 transition-colors"
                      >
                        Assign to {cand}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Google Calendar Live Sync Bar (Cloud mode) */}
        {!isLocal && calendarStatus && (
          <div className="rounded-2xl bg-[#0f111c] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  calendarStatus.connected ? 'bg-emerald-400' : 'bg-white/30'
                }`}
              />
              {calendarStatus.connected ? (
                <span className="text-white/80">
                  Google Calendar connected (<strong className="text-white">{calendarStatus.email}</strong>) ·{' '}
                  <span className="text-cyan-300 font-mono">
                    {calendarStatus.upcomingEvents.length} upcoming call(s)
                  </span>
                </span>
              ) : (
                <span className="text-white/65">
                  Connect read-only Google Calendar (AES-256 encrypted tokens) to auto-match calls &amp; receive 15-min pre-call emails.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {calendarStatus.connected ? (
                <>
                  <button
                    type="button"
                    onClick={handleSyncCalendarNow}
                    disabled={syncingCalendar}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 font-mono text-[11px] text-white"
                  >
                    {syncingCalendar ? 'Syncing…' : 'Sync Calendar'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnectCalendar}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 font-mono text-[11px] text-rose-200"
                  >
                    Disconnect
                  </button>
                </>
              ) : calendarStatus.oauthConfigured ? (
                <a
                  href="/api/calendar/connect"
                  className="px-3.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/35 font-mono text-[11px] text-cyan-200"
                >
                  Connect Google Calendar
                </a>
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 font-mono text-[10px] text-white/45">
                  Google Calendar Ready (set GOOGLE_CLIENT_ID)
                </span>
              )}
            </div>
          </div>
        )}

        {/* Fast Capture Bar with 1-Tap Voice Dictation & Person Tag */}
        <form
          onSubmit={handleQuickLog}
          className="rounded-2xl bg-[#0f111c] border border-white/10 p-4 space-y-3 shadow-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="quick-call-note" className="text-xs font-mono uppercase tracking-wider text-white/60">
              Quick Note (Type or Speak — 30 Seconds)
            </label>
            <InstantVoiceMic
              compact
              onTranscript={(chunk) => {
                setQuickNote((prev) => `${prev ? `${prev.trim()} ` : ''}${chunk}`.trim());
                setInterimVoice('');
              }}
              onInterim={(text) => setInterimVoice(text)}
              disabled={savingNote}
            />
          </div>
          <textarea
            id="quick-call-note"
            value={interimVoice ? `${quickNote}${quickNote ? ' ' : ''}${interimVoice}` : quickNote}
            onChange={(e) => setQuickNote(e.target.value)}
            rows={2}
            placeholder='e.g. "Spoke to Raj Patel. ARR now 1.55M, burn down to 140k/mo. Next check-in on Jan 4." or "Met Dr. Mehta, next checkup in 5 days."'
            className="w-full rounded-xl bg-black/50 border border-white/10 focus:border-cyan-400/50 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-white/30"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Assign note to person"
                value={quickClientTag}
                onChange={(e) => setQuickClientTag(e.target.value)}
                className="rounded-lg bg-black/50 border border-white/10 px-2.5 py-1.5 text-xs font-mono text-white/80"
              >
                <option value="">Auto-detect person</option>
                {allClientNames.map((name) => (
                  <option key={name} value={name}>
                    Person: {name}
                  </option>
                ))}
              </select>
              <input
                id="quick-call-date"
                aria-label="Event date"
                type="date"
                value={quickDate}
                onChange={(e) => setQuickDate(e.target.value)}
                className="rounded-lg bg-black/50 border border-white/10 px-2.5 py-1 text-xs font-mono text-white/80"
              />
            </div>
            <button
              type="submit"
              disabled={savingNote || !quickNote.trim()}
              className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black font-semibold text-xs transition-colors disabled:opacity-40"
            >
              {savingNote ? 'Saving…' : 'Save Note'}
            </button>
          </div>
          {statusBanner && (
            <div className="flex items-center justify-between gap-2 text-xs font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 rounded-xl px-3 py-2">
              <span>✓ {statusBanner}</span>
              {lastArchivedEntryId && (
                <button
                  type="button"
                  onClick={() => handleArchiveNote(lastArchivedEntryId, false)}
                  className="px-2 py-0.5 rounded bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35"
                >
                  Undo Archive
                </button>
              )}
            </div>
          )}
        </form>

        {/* Summary KPI Strip */}
        {payload && (
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#0f111c] border border-white/10 p-4">
              <div className="text-2xl font-mono font-bold text-white">{payload.totalClients}</div>
              <div className="text-xs text-white/50 mt-0.5">People Tracked</div>
            </div>
            <div className="rounded-2xl bg-[#0f111c] border border-white/10 p-4">
              <div className="text-2xl font-mono font-bold text-amber-300">{payload.totalOpenPromises}</div>
              <div className="text-xs text-white/50 mt-0.5">Open Promises</div>
            </div>
            <div className="rounded-2xl bg-[#0f111c] border border-white/10 p-4">
              <div className="text-2xl font-mono font-bold text-cyan-300">
                {payload.briefs.filter((b) => b.nextMeeting || b.nextCalendarMeeting).length}
              </div>
              <div className="text-xs text-white/50 mt-0.5">Upcoming Scheduled</div>
            </div>
          </div>
        )}

        {/* Email Preview Modal */}
        {emailPreview && (
          <div className="rounded-2xl bg-[#0f111c] border border-cyan-400/40 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <div className="text-[10px] font-mono uppercase text-cyan-300">
                  Pre-Call Email Digest Preview {emailPreview.emailConfigured ? '· Resend Active' : '· Set RESEND_API_KEY to Auto-Send'}
                </div>
                <div className="text-sm font-semibold text-white mt-0.5">{emailPreview.subject}</div>
              </div>
              <button
                type="button"
                onClick={() => setEmailPreview(null)}
                className="px-2.5 py-1 rounded-lg bg-white/10 text-xs font-mono text-white/80"
              >
                Close
              </button>
            </div>
            <pre className="text-xs font-mono text-white/75 whitespace-pre-wrap bg-black/50 rounded-xl p-4 max-h-72 overflow-y-auto border border-white/8">
              {emailPreview.text}
            </pre>
          </div>
        )}

        {/* Main 2-Column Workspace */}
        {loading ? (
          <div className="rounded-2xl bg-[#0f111c] border border-white/10 p-12 text-center text-sm text-white/50">
            Building receipt-backed briefs…
          </div>
        ) : (payload?.briefs || []).length === 0 ? (
          <div className="rounded-2xl bg-[#0f111c] border border-white/10 p-8 md:p-10 text-center space-y-4">
            <h2 className="text-xl font-serif font-semibold text-white">No notes on file yet</h2>
            <p className="text-sm text-white/60 max-w-lg mx-auto">
              Add a person above, log one 30-second note — or load 5 sample work &amp; personal notes locally in your browser to explore everything immediately.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleLoadSampleNotes}
                disabled={savingNote}
                className="px-4 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-xs font-mono text-cyan-200 transition-colors"
              >
                Load Sample Work &amp; Personal Notes
              </button>
              <button
                type="button"
                onClick={() => setShowNewClientForm(true)}
                className="px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-mono text-white transition-colors"
              >
                + Add First Person Manually
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* People Directory Column */}
            <aside className="lg:col-span-4 space-y-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search people, companies, notes…"
                className="w-full rounded-xl bg-[#0f111c] border border-white/10 px-3.5 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400/40"
              />
              {/* Universal Quick Filter Pills */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['upcoming', 'Upcoming'],
                    ['promises', 'Promises'],
                    ['client', 'Clients'],
                    ['work', 'Work'],
                    ['personal', 'Personal'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono transition-colors ${
                      filter === id
                        ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                        : 'bg-white/[0.04] text-white/55 hover:text-white border border-white/[0.06]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {filteredBriefs.length === 0 ? (
                  <div className="rounded-xl bg-[#0f111c] border border-white/8 p-4 text-xs text-white/50 text-center">
                    No people match this filter.
                  </div>
                ) : (
                  filteredBriefs.map((brief) => {
                    const selected = activeBrief?.id === brief.id;
                    return (
                      <button
                        key={brief.id}
                        type="button"
                        onClick={() => {
                          setSelectedClientId(brief.id);
                          setShowAllReceipts(false);
                          setShowCompletedPromises(false);
                          setEditingClient(false);
                          setEditingNoteId(null);
                        }}
                        className={`w-full text-left rounded-2xl p-3.5 border transition-all ${
                          selected
                            ? 'bg-cyan-500/12 border-cyan-400/45 shadow-[0_0_24px_rgba(34,211,238,0.12)]'
                            : 'bg-[#0f111c] border-white/8 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-white truncate">
                              {brief.clientName}
                            </div>
                            {brief.roleOrOrg && (
                              <div className="text-[11px] text-white/50 truncate">{brief.roleOrOrg}</div>
                            )}
                          </div>
                          {brief.nextCalendarMeeting ? (
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-[10px] font-mono text-emerald-200">
                              Cal Call
                            </span>
                          ) : brief.nextMeeting ? (
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/35 text-[10px] font-mono text-cyan-200">
                              {brief.nextMeeting.countdownLabel}
                            </span>
                          ) : (
                            <span className="shrink-0 text-[10px] font-mono text-white/40">
                              {brief.lastSeenDate}
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex items-center gap-2.5 text-[10px] font-mono text-white/50">
                          <span className="uppercase text-white/35">{brief.category || 'work'}</span>
                          <span>· {brief.totalNotes} note{brief.totalNotes === 1 ? '' : 's'}</span>
                          {brief.openPromises.length > 0 && (
                            <span className="text-amber-300">{brief.openPromises.length} open</span>
                          )}
                          {brief.whatChanged.length > 0 && (
                            <span className="text-emerald-300">{brief.whatChanged.length} shift{brief.whatChanged.length === 1 ? '' : 's'}</span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Active 1-Page Brief */}
            {activeBrief && (
              <section className="lg:col-span-8 rounded-2xl bg-[#0f111c] border border-white/10 p-5 md:p-6 space-y-6 shadow-xl">
                {editingClient ? (
                  <form onSubmit={handleSaveEditClient} className="space-y-3 border-b border-white/10 pb-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={editClientName}
                        onChange={(e) => setEditClientName(e.target.value)}
                        placeholder="Full name"
                        className="rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-sm text-white"
                      />
                      <input
                        type="text"
                        value={editClientRole}
                        onChange={(e) => setEditClientRole(e.target.value)}
                        placeholder="Role / Company / Relation"
                        className="rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-sm text-white"
                      />
                      <select
                        value={editClientCategory}
                        onChange={(e) => setEditClientCategory(e.target.value as 'client' | 'work' | 'personal')}
                        className="rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs font-mono text-white"
                      >
                        <option value="client">Client</option>
                        <option value="work">Work / Team</option>
                        <option value="personal">Personal</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleHideClient(activeBrief)}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-xs font-mono text-rose-200"
                      >
                        Remove Person
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingClient(false)}
                          className="px-3 py-1.5 rounded-lg bg-white/8 text-xs font-mono text-white/75"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 rounded-lg bg-cyan-400 text-black font-semibold text-xs"
                        >
                          Save Details
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-2xl font-serif font-bold text-white">
                          {activeBrief.clientName}
                        </h2>
                        <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[10px] font-mono uppercase text-white/55">
                          {activeBrief.category || 'work'}
                        </span>
                        {activeBrief.nextCalendarMeeting ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-xs font-mono text-emerald-200">
                            Calendar: {activeBrief.nextCalendarMeeting.title}
                          </span>
                        ) : activeBrief.nextMeeting ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-xs font-mono text-cyan-200">
                            Next: {activeBrief.nextMeeting.countdownLabel} ({activeBrief.nextMeeting.dueDate})
                          </span>
                        ) : null}
                      </div>
                      {activeBrief.roleOrOrg && (
                        <p className="text-xs text-white/55 mt-0.5">{activeBrief.roleOrOrg}</p>
                      )}
                      <p className="text-[11px] font-mono text-white/40 mt-1">
                        {activeBrief.totalNotes} receipt{activeBrief.totalNotes === 1 ? '' : 's'} · {activeBrief.firstSeenDate} → {activeBrief.lastSeenDate}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartEditClient(activeBrief)}
                        className="px-2.5 py-1.5 rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-xs font-mono text-white/80 transition-colors"
                      >
                        Edit Person
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyMarkdown(activeBrief)}
                        className="px-3 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-mono text-white transition-colors"
                      >
                        {copiedId === activeBrief.id ? '✓ Copied' : 'Copy Markdown'}
                      </button>
                      {activeBrief.entityId && (
                        <Link
                          href={`/browse/${activeBrief.entityId}`}
                          className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono text-white/70 transition-colors"
                        >
                          Profile
                        </Link>
                      )}
                    </div>
                  </div>
                )}

                {/* 1. Last Discussed */}
                {activeBrief.lastDiscussed ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                        1 · Last Discussed
                      </h3>
                      <span className="text-[11px] font-mono text-white/45">
                        Receipt: {activeBrief.lastDiscussed.date}
                      </span>
                    </div>
                    <div className="rounded-xl bg-white/[0.04] border border-white/8 p-4">
                      <p className="text-sm text-white/90 leading-relaxed">
                        &ldquo;{activeBrief.lastDiscussed.quote}&rdquo;
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-white/[0.03] border border-white/8 p-4 text-xs text-white/55">
                    No notes logged for {activeBrief.clientName} yet. Select &ldquo;Person: {activeBrief.clientName}&rdquo; in the quick note box above to add one.
                  </div>
                )}

                {/* 2. Open Promises with + Add Promise, Check-Off & Undo */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-amber-300">
                      2 · Open Promises ({activeBrief.openPromises.length})
                    </h3>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setShowAddPromise((v) => !v)}
                        className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200"
                      >
                        + Add Promise
                      </button>
                      {activeBrief.resolvedPromises.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowCompletedPromises((v) => !v)}
                          className="text-[11px] font-mono text-white/50 hover:text-white"
                        >
                          {showCompletedPromises
                            ? 'Hide Completed'
                            : `Show ${activeBrief.resolvedPromises.length} Completed`}
                        </button>
                      )}
                    </div>
                  </div>

                  {showAddPromise && (
                    <form
                      onSubmit={handleAddManualPromise}
                      className="rounded-xl bg-black/40 border border-amber-400/30 p-3 flex flex-wrap gap-2 items-center"
                    >
                      <select
                        value={newPromiseOwner}
                        onChange={(e) => setNewPromiseOwner(e.target.value as 'you' | 'client')}
                        className="rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-xs font-mono text-white"
                      >
                        <option value="you">My Promise</option>
                        <option value="client">{activeBrief.clientName}&apos;s Commitment</option>
                      </select>
                      <input
                        type="text"
                        value={newPromiseText}
                        onChange={(e) => setNewPromiseText(e.target.value)}
                        placeholder="e.g. Send Q2 contract draft by Thursday"
                        className="flex-1 min-w-[180px] rounded-lg bg-black/60 border border-white/15 px-3 py-1.5 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={newPromiseText.trim().length < 3}
                        className="px-3 py-1.5 rounded-lg bg-amber-400 text-black font-semibold text-xs disabled:opacity-40"
                      >
                        Add
                      </button>
                    </form>
                  )}

                  {activeBrief.openPromises.length === 0 ? (
                    <p className="text-xs text-white/45 rounded-xl bg-white/[0.02] border border-white/6 p-3.5">
                      No open commitments for {activeBrief.clientName}.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activeBrief.openPromises.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl bg-amber-500/[0.06] border border-amber-400/20 p-3.5 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 text-[10px] font-mono">
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 uppercase">
                                {p.owner === 'you' ? 'Your Promise' : `${activeBrief.clientName}'s Commitment`}
                              </span>
                              <span className="text-white/45">Logged {p.date}</span>
                            </div>
                            <p className="text-sm text-white/90">{p.text}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleTogglePromise(p.id, true)}
                            className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[10px] font-mono text-emerald-200 transition-colors"
                          >
                            ✓ Mark Done
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {showCompletedPromises && activeBrief.resolvedPromises.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {activeBrief.resolvedPromises.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl bg-white/[0.02] border border-white/8 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-white/50"
                        >
                          <span className="line-through truncate">{p.text}</span>
                          <button
                            type="button"
                            onClick={() => handleTogglePromise(p.id, false)}
                            className="shrink-0 text-[10px] font-mono text-cyan-300 hover:text-cyan-200"
                          >
                            Reopen
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. What Changed */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-300">
                    3 · What Changed ({activeBrief.whatChanged.length})
                  </h3>
                  {activeBrief.whatChanged.length === 0 ? (
                    <p className="text-xs text-white/45 rounded-xl bg-white/[0.02] border border-white/6 p-3.5">
                      Log numbers (ARR, burn, team size, runway, churn, budget) across notes to track exact shifts here.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {activeBrief.whatChanged.map((c, idx) => (
                        <div
                          key={`${c.metric}-${idx}`}
                          className="rounded-xl bg-emerald-500/[0.06] border border-emerald-400/20 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono uppercase text-emerald-300">
                              {c.metric}
                            </span>
                            {c.deltaLabel && (
                              <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200">
                                {c.deltaLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-white">
                            {c.previousValue} <span className="text-white/40">&rarr;</span> {c.latestValue}
                          </div>
                          <div className="text-[10px] font-mono text-white/45">
                            {c.previousDate} &rarr; {c.latestDate}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Verbatim Source Receipts with Edit, Reversible Archive & Reassign */}
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-white/60">
                      4 · Verbatim Source Receipts ({activeBrief.receipts.length})
                    </h3>
                    {activeBrief.receipts.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllReceipts((v) => !v)}
                        className="text-xs font-mono text-cyan-300 hover:text-cyan-200"
                      >
                        {showAllReceipts ? 'Show Recent 3' : `Show All ${activeBrief.receipts.length}`}
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {(showAllReceipts ? activeBrief.receipts : activeBrief.receipts.slice(0, 3)).map((r) => {
                      const isEditingThis = editingNoteId === r.entryId;
                      return (
                        <div
                          key={r.entryId}
                          className="rounded-xl bg-black/40 border border-white/8 p-3.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-white/45">
                            <span>{r.date} · {r.source || 'note'}</span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {!isEditingThis && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingNoteId(r.entryId);
                                    setEditingNoteText(r.quote);
                                  }}
                                  className="px-2 py-0.5 rounded bg-white/6 hover:bg-white/12 text-white/75"
                                >
                                  Edit
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleArchiveNote(r.entryId, true)}
                                className="px-2 py-0.5 rounded bg-rose-500/12 hover:bg-rose-500/25 text-rose-200"
                              >
                                Archive
                              </button>
                              {allClientNames.length > 1 && (
                                <select
                                  aria-label="Move note to another person"
                                  defaultValue=""
                                  onChange={(e) => {
                                    if (e.target.value) handleReassignReceipt(r.entryId, e.target.value);
                                  }}
                                  className="rounded bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] text-white/70"
                                >
                                  <option value="">Move to…</option>
                                  {allClientNames
                                    .filter((n) => n !== activeBrief.clientName)
                                    .map((n) => (
                                      <option key={n} value={n}>
                                        {n}
                                      </option>
                                    ))}
                                </select>
                              )}
                            </div>
                          </div>

                          {isEditingThis ? (
                            <div className="space-y-2">
                              <textarea
                                value={editingNoteText}
                                onChange={(e) => setEditingNoteText(e.target.value)}
                                rows={3}
                                className="w-full rounded-lg bg-black/60 border border-cyan-400/40 px-3 py-2 text-xs text-white"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingNoteId(null)}
                                  className="px-2.5 py-1 rounded bg-white/8 text-[11px] font-mono text-white/70"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditedNote(r.entryId)}
                                  className="px-3 py-1 rounded bg-cyan-400 text-black font-semibold text-[11px]"
                                >
                                  Save Note
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-white/80 leading-relaxed whitespace-pre-wrap">
                              {r.quote}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
      <Navigation />
    </main>
  );
}
