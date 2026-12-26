'use client';

import { sayError } from '@/lib/say-error';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Archive,
  Calendar,
  Check,
  Copy,
  Mail,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import ToolPage from '@/components/calm/ToolPage';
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

function sayDay(iso: string): string {
  const day = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return Number.isNaN(day.getTime()) ? iso : day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

type BriefFilter = 'all' | 'upcoming' | 'promises' | 'work' | 'personal';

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

  // Manual Add a person
  const [showNewClientForm, setShowNewClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientRole, setNewClientRole] = useState('');
  const [newClientCategory, setNewClientCategory] = useState<'client' | 'work' | 'personal'>('personal');
  const [creatingClient, setCreatingClient] = useState(false);

  // Edit inline
  const [editingClient, setEditingClient] = useState(false);
  const [editClientName, setEditClientName] = useState('');
  const [editClientRole, setEditClientRole] = useState('');
  const [editClientCategory, setEditClientCategory] = useState<'client' | 'work' | 'personal'>('personal');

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
      if (filter === 'work' && b.category !== 'work' && b.category !== 'client') {
        return false;
      }
      if (filter === 'personal' && b.category !== 'personal') {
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
          setStatusBanner(sayError(data.error, 'Your account is full. You can upgrade in Settings, or keep memories on this device for free.'));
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
      setStatusBanner('It is kept.');
      await loadBriefs();
    } catch (err: any) {
      setStatusBanner(`It was not kept. ${err?.message || 'Try again.'}`);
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
        if (!res.ok) throw new Error(sayError(data.error, 'They were not added. Try again.'));
        if (data.entityId) setSelectedClientId(data.entityId);
      }
      setNewClientName('');
      setNewClientRole('');
      setShowNewClientForm(false);
      setStatusBanner(`Added "${name}".`);
      await loadBriefs();
    } catch (err: any) {
      setStatusBanner(`They were not added. ${err?.message || 'Try again.'}`);
    } finally {
      setCreatingClient(false);
    }
  };

  const handleStartEditClient = (brief: ClientMeetingBrief) => {
    setEditClientName(brief.clientName);
    setEditClientRole(brief.roleOrOrg || '');
    setEditClientCategory(brief.category || 'personal');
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
      setStatusBanner(`It was not saved. ${err?.message || 'Try again.'}`);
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
    setStatusBanner(`Removed "${brief.clientName}".`);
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
    setStatusBanner('The promise is kept.');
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
      setStatusBanner(`Moved to ${targetClient}.`);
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
      setStatusBanner('Saved.');
      await loadBriefs();
    } catch (err: any) {
      setStatusBanner(`It was not saved. ${err?.message || 'Try again.'}`);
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
        setStatusBanner('Put away.');
      } else {
        setLastArchivedEntryId(null);
        setStatusBanner('It is back.');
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
      setStatusBanner('Five made-up memories are in this browser.');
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
      setStatusBanner('This browser does not allow copying.');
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
        setStatusBanner(sayError(data.error, 'Your calendar could not be read.'));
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
      setStatusBanner('The email could not be shown.');
    }
  };

  const ambiguousNotes = payload?.ambiguousNotes || [];

  return (
    <ToolPage
      wide
      title="Before you meet someone"
      about="What you last talked about, what you promised, and what has changed since. All in your own words."
    >
      <div className="space-y-8">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewClientForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ink hover:bg-accent text-paper text-sm font-medium transition-all"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add a person</span>
            </button>
            <button
              type="button"
              onClick={handlePreviewPreCallEmail}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-field border border-ink/20 hover:bg-ink/[0.08] text-sm text-ink transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-accent" />
              <span>See the email version</span>
            </button>
          </div>
        </div>

        {/* Manual Add a person Form */}
        <AnimatePresence>
        {showNewClientForm && (
          <motion.form
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onSubmit={handleCreateClient}
            className="rounded-2xl bg-field border border-ink/20 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label htmlFor="new-client-name" className="block text-sm text-soft mb-1.5">
                Name
              </label>
              <input
                id="new-client-name"
                type="text"
                required
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                placeholder="Meera"
                className="w-full rounded-xl bg-paper border border-ink/20 focus:border-accent/50 focus:outline-none px-3.5 py-2 text-base text-ink transition-colors"
              />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="new-client-role" className="block text-sm text-soft mb-1.5">
                Who they are to you
              </label>
              <input
                id="new-client-role"
                type="text"
                value={newClientRole}
                onChange={(e) => setNewClientRole(e.target.value)}
                placeholder="My cousin, our family doctor"
                className="w-full rounded-xl bg-paper border border-ink/20 focus:border-accent/50 focus:outline-none px-3.5 py-2 text-base text-ink transition-colors"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="new-client-cat" className="block text-sm text-soft mb-1.5">
                Kind
              </label>
              <select
                id="new-client-cat"
                value={newClientCategory}
                onChange={(e) => setNewClientCategory(e.target.value as 'client' | 'work' | 'personal')}
                className="w-full rounded-xl bg-paper border border-ink/20 px-3 py-2 text-sm text-ink focus:outline-none"
              >
                <option value="personal">Personal</option>
                <option value="work">Work</option>
                <option value="client">Someone I work for</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={creatingClient || newClientName.trim().length < 2}
                className="w-full px-4 py-2 rounded-xl bg-ink hover:bg-accent text-paper font-medium text-sm disabled:opacity-40 transition-colors"
              >
                {creatingClient ? 'Adding' : 'Add'}
              </button>
            </div>
          </motion.form>
        )}
        </AnimatePresence>

        {/* Ambiguous Name Confidentiality Guard Inbox */}
        <AnimatePresence>
        {ambiguousNotes.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl bg-warn/[0.06] border border-warn/30 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-sm text-warn font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>
                  {ambiguousNotes.length === 1 ? 'Who is this memory about?' : `Who are these ${ambiguousNotes.length} memories about?`}
                </span>
              </div>
              <span className="text-sm text-warn">
                More than one person has the same first name.
              </span>
            </div>
            <div className="space-y-2">
              {ambiguousNotes.map((item) => (
                <div
                  key={item.entryId}
                  className="rounded-xl bg-paper border border-warn/20 p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-warn">
                      {sayDay(item.date)}, “{item.ambiguousTerm}”
                    </div>
                    <p className="text-sm text-ink mt-1">&ldquo;{item.quote}&rdquo;</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {item.candidateClients.map((cand) => (
                      <button
                        key={cand}
                        type="button"
                        onClick={() => handleReassignReceipt(item.entryId, cand)}
                        className="px-3 py-1.5 rounded-lg bg-warn/15 hover:bg-warn/30 border border-warn/35 text-sm text-warn transition-colors"
                      >
                        {cand}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.section>
        )}
        </AnimatePresence>

        {/* Google Calendar Live Sync Bar (Cloud mode) */}
        {!isLocal && calendarStatus && (
          <div className="rounded-2xl bg-field border border-ink/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2.5">
              <Calendar className={`w-4 h-4 ${calendarStatus.connected ? 'text-good' : 'text-soft'}`} />
              {calendarStatus.connected ? (
                <span className="text-ink">
                  Google Calendar is connected (<strong className="text-ink">{calendarStatus.email}</strong>).{' '}
                  <span className="text-accent">
                    {calendarStatus.upcomingEvents.length} coming up
                  </span>
                </span>
              ) : (
                <span className="text-soft">
                  Connect Google Calendar to see who you are meeting next. Exocortex can read it but never change it.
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
                    className="px-3 py-1.5 rounded-lg bg-ink/[0.08] hover:bg-ink/[0.14] text-sm text-ink"
                  >
                    {syncingCalendar ? 'Checking' : 'Check again'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnectCalendar}
                    className="px-3 py-1.5 rounded-lg bg-bad/12 hover:bg-bad/22 text-sm text-bad"
                  >
                    Disconnect
                  </button>
                </>
              ) : calendarStatus.oauthConfigured ? (
                <a
                  href="/api/calendar/connect"
                  className="px-3.5 py-1.5 rounded-lg bg-ink hover:bg-accent text-sm text-paper font-medium"
                >
                  Connect Google Calendar
                </a>
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-ink/[0.04] border border-ink/20 text-sm text-soft">
                  Not set up on this server yet
                </span>
              )}
            </div>
          </div>
        )}

        {/* Fast Capture Bar with 1-Tap Voice Dictation & Person Tag */}
        <form
          onSubmit={handleQuickLog}
          className="rounded-2xl bg-field border border-ink/20 p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="quick-call-note" className="inline-flex items-center gap-2 text-sm text-soft">
              <span>Write something about a person</span>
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
            placeholder='Met Dr. Mehta. The next check-up is in 5 days, and I promised to bring the old reports.'
            className="w-full rounded-xl bg-paper border border-ink/20 focus:border-accent/45 focus:outline-none px-4 py-3 text-base text-ink placeholder:text-soft transition-colors"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Assign note to person"
                value={quickClientTag}
                onChange={(e) => setQuickClientTag(e.target.value)}
                className="rounded-lg bg-ink/[0.05] border border-ink/20 px-3 py-1.5 text-sm text-ink focus:outline-none"
              >
                <option value="">Find the person for me</option>
                {allClientNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                id="quick-call-date"
                aria-label="Event date"
                type="date"
                value={quickDate}
                onChange={(e) => setQuickDate(e.target.value)}
                className="rounded-lg bg-ink/[0.05] border border-ink/20 px-3 py-1 text-sm text-ink focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={savingNote || !quickNote.trim()}
              className="px-5 py-2 rounded-lg bg-ink hover:bg-accent text-paper font-medium text-sm transition-all disabled:opacity-35"
            >
              {savingNote ? 'Keeping it' : 'Keep this'}
            </button>
          </div>
          <AnimatePresence>
          {statusBanner && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center justify-between gap-2 text-sm text-good bg-good/[0.08] border border-good/25 rounded-xl px-3.5 py-2"
            >
              <span className="inline-flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-good" />
                <span>{statusBanner}</span>
              </span>
              {lastArchivedEntryId && (
                <button
                  type="button"
                  onClick={() => handleArchiveNote(lastArchivedEntryId, false)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-good/20 text-good hover:bg-good/30"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Undo</span>
                </button>
              )}
            </motion.div>
          )}
          </AnimatePresence>
        </form>

        {/* Email Preview Modal */}
        <AnimatePresence>
        {emailPreview && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl bg-field border border-ink/20 p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 border-b border-ink/20 pb-3">
              <div>
                <div className="text-sm text-accent">
                  {emailPreview.emailConfigured ? 'This is the email you get before you meet.' : 'This is how the email looks. Sending is not set up on this server yet.'}
                </div>
                <div className="text-base font-medium text-ink mt-0.5">{emailPreview.subject}</div>
              </div>
              <button
                type="button"
                onClick={() => setEmailPreview(null)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-ink/[0.08] hover:bg-ink/[0.15] text-sm text-ink"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
            <pre className="text-sm text-ink whitespace-pre-wrap bg-paper rounded-xl p-4 max-h-72 overflow-y-auto border border-ink/20">
              {emailPreview.text}
            </pre>
          </motion.div>
        )}
        </AnimatePresence>

        {/* Main 2-Column Workspace */}
        {loading ? (
          <div className="rounded-2xl bg-field border border-ink/20 p-12 text-center text-base text-soft">
            Opening your people.
          </div>
        ) : (payload?.briefs || []).length === 0 ? (
          <div className="rounded-2xl bg-field border border-ink/20 p-10 text-center space-y-4">
            <h2 className="text-3xl font-serif text-ink">Nobody is here yet</h2>
            <p className="text-base text-soft max-w-lg mx-auto">
              Write something about a person above, or add them by name. You can also look around with five made-up memories, kept only in this browser.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleLoadSampleNotes}
                disabled={savingNote}
                className="px-5 py-2.5 rounded-lg bg-ink hover:bg-accent text-paper text-sm font-medium transition-colors"
              >
                Try made-up memories
              </button>
              <button
                type="button"
                onClick={() => setShowNewClientForm(true)}
                className="px-5 py-2.5 rounded-lg bg-ink/[0.07] hover:bg-ink/[0.14] border border-ink/20 text-sm text-ink transition-colors"
              >
                Add a person
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* People Directory Column */}
            <aside className="lg:col-span-4 space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-soft absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find a person"
                  className="w-full rounded-full bg-field border border-ink/20 pl-9 pr-4 py-2 text-sm text-ink placeholder:text-soft focus:outline-none focus:border-ink/20 transition-colors"
                />
              </div>

              {/* Universal Animated Filter Pills */}
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ['all', 'All'],
                    ['upcoming', 'Coming up'],
                    ['promises', 'Promises'],
                    ['work', 'Work'],
                    ['personal', 'Personal'],
                  ] as const
                ).map(([id, label]) => {
                  const active = filter === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFilter(id)}
                      className={`relative px-2.5 py-1 rounded-lg text-sm transition-colors ${
                        active ? 'text-paper' : 'text-soft hover:text-ink'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="brief-filter-pill"
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-ink"
                        />
                      )}
                      <span className="relative z-10">{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2 max-h-[640px] overflow-y-auto pr-1 hide-scrollbar">
                {filteredBriefs.length === 0 ? (
                  <div className="rounded-2xl bg-field border border-ink/20 p-5 text-sm text-soft text-center">
                    Nobody matches that.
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
                        className={`w-full text-left rounded-2xl p-4 border transition-all duration-200 ${
                          selected
                            ? 'bg-field border border-ink/20 border-ink/20 '
                            : 'bg-field border border-ink/20 hover:border-ink/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-serif text-xl text-ink truncate leading-tight">
                              {brief.clientName}
                            </div>
                            {brief.roleOrOrg && (
                              <div className="text-sm text-soft truncate mt-0.5">{brief.roleOrOrg}</div>
                            )}
                          </div>
                          {brief.nextCalendarMeeting ? (
                            <span className="shrink-0 px-2 py-0.5 rounded-lg bg-good/15 border border-good/30 text-sm text-good">
                              In your calendar
                            </span>
                          ) : brief.nextMeeting ? (
                            <span className="shrink-0 px-2 py-0.5 rounded-lg bg-accent/15 border border-accent/30 text-sm text-accent">
                              {brief.nextMeeting.countdownLabel}
                            </span>
                          ) : (
                            <span className="shrink-0 text-sm text-soft">
                              {sayDay(brief.lastSeenDate)}
                            </span>
                          )}
                        </div>
                        <div className="mt-2.5 flex items-center gap-2 text-sm text-soft">
                          <span>{brief.totalNotes} {brief.totalNotes === 1 ? 'memory' : 'memories'}</span>
                          {brief.openPromises.length > 0 && (
                            <span className="text-warn">{brief.openPromises.length} promised</span>
                          )}
                          {brief.whatChanged.length > 0 && (
                            <span className="text-good">{brief.whatChanged.length} changed</span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Active 1-Page Brief with Smooth Glide Transitions */}
            <AnimatePresence mode="wait">
            {activeBrief && (
              <motion.section
                key={activeBrief.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="lg:col-span-8 rounded-2xl bg-field border border-ink/20 p-6 md:p-7 space-y-6"
              >
                {editingClient ? (
                  <form onSubmit={handleSaveEditClient} className="space-y-3 border-b border-ink/20 pb-5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={editClientName}
                        onChange={(e) => setEditClientName(e.target.value)}
                        placeholder="Full name"
                        className="rounded-xl bg-paper border border-ink/20 px-3.5 py-2 text-base text-ink focus:outline-none focus:border-accent/50"
                      />
                      <input
                        type="text"
                        value={editClientRole}
                        onChange={(e) => setEditClientRole(e.target.value)}
                        placeholder="Who they are to you"
                        className="rounded-xl bg-paper border border-ink/20 px-3.5 py-2 text-base text-ink focus:outline-none focus:border-accent/50"
                      />
                      <select
                        value={editClientCategory}
                        onChange={(e) => setEditClientCategory(e.target.value as 'client' | 'work' | 'personal')}
                        className="rounded-xl bg-paper border border-ink/20 px-3 py-2 text-sm text-ink focus:outline-none"
                      >
                        <option value="personal">Personal</option>
                        <option value="work">Work</option>
                        <option value="client">Someone I work for</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleHideClient(activeBrief)}
                        className="px-3.5 py-1.5 rounded-lg bg-bad/12 hover:bg-bad/22 border border-bad/25 text-sm text-bad"
                      >
                        Remove
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingClient(false)}
                          className="px-3.5 py-1.5 rounded-lg bg-ink/[0.06] text-sm text-ink"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-1.5 rounded-lg bg-ink hover:bg-accent text-paper font-medium text-sm"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink/20 pb-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-3xl sm:text-4xl font-serif text-ink leading-none">
                          {activeBrief.clientName}
                        </h2>
                        {activeBrief.nextCalendarMeeting ? (
                          <span className="px-2.5 py-0.5 rounded-lg bg-good/15 border border-good/30 text-sm text-good">
                            Calendar: {activeBrief.nextCalendarMeeting.title}
                          </span>
                        ) : activeBrief.nextMeeting ? (
                          <span className="px-2.5 py-0.5 rounded-lg bg-accent/15 border border-accent/30 text-sm text-accent">
                            Next: {activeBrief.nextMeeting.countdownLabel} ({sayDay(activeBrief.nextMeeting.dueDate)})
                          </span>
                        ) : null}
                      </div>
                      {activeBrief.roleOrOrg && activeBrief.roleOrOrg !== activeBrief.lastDiscussed?.summary && (
                        <p className="text-sm text-soft mt-1.5">{activeBrief.roleOrOrg}</p>
                      )}
                      <p className="text-sm text-soft mt-1">
                        {activeBrief.totalNotes} {activeBrief.totalNotes === 1 ? 'memory' : 'memories'}, from {sayDay(activeBrief.firstSeenDate)} to {sayDay(activeBrief.lastSeenDate)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartEditClient(activeBrief)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink/[0.05] hover:bg-ink/[0.11] border border-ink/20 text-sm text-ink transition-colors"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyMarkdown(activeBrief)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink/[0.08] hover:bg-ink/[0.15] border border-ink/20 text-sm text-ink transition-colors"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedId === activeBrief.id ? 'Copied' : 'Copy'}</span>
                      </button>
                      {activeBrief.entityId && (
                        <Link
                          href={`/browse/${activeBrief.entityId}`}
                          className="px-3 py-1.5 rounded-lg bg-ink/[0.04] hover:bg-ink/[0.1] border border-ink/20 text-sm text-soft hover:text-ink transition-colors"
                        >
                          More about them
                        </Link>
                      )}
                    </div>
                  </div>
                )}

                {/* 1. Last Discussed */}
                {activeBrief.lastDiscussed ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-serif text-2xl">
                        What you last wrote
                      </h3>
                      <span className="text-sm text-soft">
                        {sayDay(activeBrief.lastDiscussed.date)}
                      </span>
                    </div>
                    <div className="rounded-2xl bg-ink/[0.03] border border-ink/20 p-4">
                      <p className="text-base text-ink leading-relaxed">
                        &ldquo;{activeBrief.lastDiscussed.quote}&rdquo;
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-ink/[0.025] border border-ink/20 p-4 text-sm text-soft">
                    Nothing is written about {activeBrief.clientName} yet. Choose their name in the box above and write the first thing.
                  </div>
                )}

                {/* 2. Open Promises with + Add Promise, Check-Off & Undo */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-serif text-2xl">
                      Promises
                    </h3>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setShowAddPromise((v) => !v)}
                        className="inline-flex items-center gap-1 text-sm text-accent hover:text-accent"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add a promise</span>
                      </button>
                      {activeBrief.resolvedPromises.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowCompletedPromises((v) => !v)}
                          className="text-sm text-soft hover:text-ink"
                        >
                          {showCompletedPromises
                            ? 'Hide kept promises'
                            : `Show ${activeBrief.resolvedPromises.length} kept`}
                        </button>
                      )}
                    </div>
                  </div>

                  <AnimatePresence>
                  {showAddPromise && (
                    <motion.form
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      onSubmit={handleAddManualPromise}
                      className="overflow-hidden"
                    >
                      <div className="rounded-2xl bg-paper border border-warn/25 p-3 flex flex-wrap gap-2 items-center">
                        <select
                          value={newPromiseOwner}
                          onChange={(e) => setNewPromiseOwner(e.target.value as 'you' | 'client')}
                          className="rounded-lg bg-ink/[0.06] border border-ink/20 px-3 py-1.5 text-sm text-ink"
                        >
                          <option value="you">I promised</option>
                          <option value="client">{activeBrief.clientName} promised</option>
                        </select>
                        <input
                          type="text"
                          value={newPromiseText}
                          onChange={(e) => setNewPromiseText(e.target.value)}
                          placeholder="Send the photos by Thursday"
                          className="flex-1 min-w-[180px] rounded-xl bg-paper border border-ink/20 px-3 py-1.5 text-sm text-ink focus:outline-none focus:border-warn/50"
                        />
                        <button
                          type="submit"
                          disabled={newPromiseText.trim().length < 3}
                          className="px-4 py-1.5 rounded-lg bg-ink hover:bg-accent text-paper font-medium text-sm disabled:opacity-40"
                        >
                          Add
                        </button>
                      </div>
                    </motion.form>
                  )}
                  </AnimatePresence>

                  {activeBrief.openPromises.length === 0 ? (
                    <p className="text-sm text-soft rounded-2xl bg-ink/[0.02] border border-ink/20 p-3.5">
                      No promises between you and {activeBrief.clientName} right now.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activeBrief.openPromises.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-2xl bg-warn/[0.055] border border-warn/20 p-3.5 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 text-sm">
                              <span className="px-2 py-0.5 rounded-lg bg-warn/15 text-warn">
                                {p.owner === 'you' ? 'You promised' : `${activeBrief.clientName} promised`}
                              </span>
                              <span className="text-soft">{sayDay(p.date)}</span>
                            </div>
                            <p className="text-base text-ink">{p.text}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleTogglePromise(p.id, true)}
                            className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-good/15 hover:bg-good/25 border border-good/30 text-sm text-good transition-colors"
                          >
                            <Check className="w-3 h-3" />
                            <span>Done</span>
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
                          className="rounded-xl bg-ink/[0.02] border border-ink/20 px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm text-soft"
                        >
                          <span className="line-through truncate">{p.text}</span>
                          <button
                            type="button"
                            onClick={() => handleTogglePromise(p.id, false)}
                            className="shrink-0 text-sm text-accent hover:text-accent"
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
                  <h3 className="font-serif text-2xl">
                    What changed
                  </h3>
                  {activeBrief.whatChanged.length === 0 ? (
                    <p className="text-sm text-soft rounded-2xl bg-ink/[0.02] border border-ink/20 p-3.5">
                      When a number about them changes between two memories, like a weight, an age or a price, it shows here.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {activeBrief.whatChanged.map((c, idx) => (
                        <div
                          key={`${c.metric}-${idx}`}
                          className="rounded-2xl bg-good/[0.055] border border-good/20 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm text-good">
                              {c.metric}
                            </span>
                            {c.deltaLabel && (
                              <span className="text-sm px-2 py-0.5 rounded-lg bg-good/15 text-good">
                                {c.deltaLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-base font-medium text-ink">
                            {c.previousValue} <span className="text-soft"></span> {c.latestValue}
                          </div>
                          <div className="text-sm text-soft">
                            {sayDay(c.previousDate)} to {sayDay(c.latestDate)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Verbatim Source Receipts with Edit, Reversible Archive & Reassign */}
                <div className="space-y-2.5 pt-3 border-t border-ink/20">
                  <div className="flex items-center justify-between">
                    <h3 className="font-serif text-2xl">
                      Everything you wrote
                    </h3>
                    {activeBrief.receipts.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllReceipts((v) => !v)}
                        className="text-sm text-accent hover:text-accent"
                      >
                        {showAllReceipts ? 'Show fewer' : `Show all ${activeBrief.receipts.length}`}
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {(showAllReceipts ? activeBrief.receipts : activeBrief.receipts.slice(0, 3)).map((r) => {
                      const isEditingThis = editingNoteId === r.entryId;
                      return (
                        <div
                          key={r.entryId}
                          className="rounded-2xl bg-paper border border-ink/20 p-4 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-soft">
                            <span>{sayDay(r.date)}</span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {!isEditingThis && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingNoteId(r.entryId);
                                    setEditingNoteText(r.quote);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-ink/[0.06] hover:bg-ink/[0.12] text-ink"
                                >
                                  <Pencil className="w-2.5 h-2.5" />
                                  <span>Edit</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleArchiveNote(r.entryId, true)}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-bad/12 hover:bg-bad/22 text-bad"
                              >
                                <Archive className="w-2.5 h-2.5" />
                                <span>Put away</span>
                              </button>
                              {allClientNames.length > 1 && (
                                <select
                                  aria-label="Move note to another person"
                                  defaultValue=""
                                  onChange={(e) => {
                                    if (e.target.value) handleReassignReceipt(r.entryId, e.target.value);
                                  }}
                                  className="rounded-lg bg-ink/[0.05] border border-ink/20 px-2.5 py-0.5 text-sm text-ink focus:outline-none"
                                >
                                  <option value="">Move to someone else</option>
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
                                className="w-full rounded-xl bg-paper border border-accent/40 px-3.5 py-2 text-sm text-ink focus:outline-none"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingNoteId(null)}
                                  className="px-3 py-1 rounded-lg bg-ink/[0.07] text-sm text-ink"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditedNote(r.entryId)}
                                  className="px-3.5 py-1 rounded-lg bg-ink text-paper font-medium text-sm"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                              {r.quote}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.section>
            )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </ToolPage>
  );
}
