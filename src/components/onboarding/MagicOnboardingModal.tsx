'use client';

import React, { useState } from 'react';
import InstantVoiceMic from '@/components/add/InstantVoiceMic';
import {
  exportEncryptedExocortexArchive,
  getStorageMode,
  ingestMemoryLocally,
  ingestPassiveMemoriesLocally,
  setStorageMode,
  type StorageMode,
} from '@/lib/local-runtime/local-brain-client';
import {
  extractPhotoMemoryDraft,
  parseAppleHealthExport,
  parseIcsCalendarEvents,
  type PassiveImportMemory,
} from '@/lib/importers/passive-importers';
import { generateRecoveryKey } from '@/lib/crypto/vault-crypto';
import { extractAtomicClaims } from '@/lib/neuro-symbolic';

interface MagicOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete?: () => void;
}

type SeedTab = 'speak' | 'passive' | 'chat';

export default function MagicOnboardingModal({
  isOpen,
  onClose,
  onComplete,
}: MagicOnboardingModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mode, setMode] = useState<StorageMode>(() => getStorageMode());
  const [seedTab, setSeedTab] = useState<SeedTab>('speak');
  const [storyText, setStoryText] = useState('');
  const [interimVoice, setInterimVoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [seededCount, setSeededCount] = useState(0);
  const [passivePreview, setPassivePreview] = useState<PassiveImportMemory[]>([]);
  const [passphrase, setPassphrase] = useState('');
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);

  if (!isOpen) return null;

  const livePreviewClaims =
    storyText.trim().length >= 16
      ? extractAtomicClaims({
          entries: [
            {
              id: 'preview',
              raw_text: storyText,
              event_date: new Date().toISOString().slice(0, 10),
              entered_at: new Date().toISOString(),
            },
          ],
        }).claims
      : [];

  const handleChooseMode = (selected: StorageMode) => {
    setMode(selected);
    setStorageMode(selected);
    setStep(2);
  };

  const handleSaveSpokenMemory = async () => {
    const clean = storyText.trim();
    if (!clean || busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      if (mode === 'local') {
        const res = await ingestMemoryLocally(clean, { source: 'onboarding_voice' });
        setSeededCount((c) => c + 1);
        setStatusMsg(
          'It is kept on this device.'
        );
      } else {
        const ing = await fetch('/api/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean, source: 'onboarding_voice' }),
        });
        const ingData = await ing.json();
        if (!ing.ok) throw new Error(ingData.error || 'Ingest failed');
        const ext = ingData.extraction || {};
        await fetch('/api/ingest/commit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entry_id: ingData.entry_id,
            entities: ext.entities || [],
            edges: ext.edges || [],
            facts: ext.facts || [],
            event_date: ext.event_date || null,
          }),
        });
        setSeededCount((c) => c + 1);
        setStatusMsg('It is kept in your account.');
      }
      setStoryText('');
      window.dispatchEvent(new CustomEvent('vb:graph-updated'));
    } catch (err) {
      console.error(err);
      setStatusMsg('It was not kept. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handlePassiveFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const collected: PassiveImportMemory[] = [];
      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.xml')) {
          const text = await file.text();
          const parsed = parseAppleHealthExport(text);
          collected.push(...parsed.memories.slice(-120));
          setStatusMsg(
            `${parsed.memoriesGenerated} memories found in Apple Health.`
          );
        } else if (lower.endsWith('.ics')) {
          const text = await file.text();
          const parsed = parseIcsCalendarEvents(text);
          collected.push(...parsed.memories.slice(-120));
          setStatusMsg(
            `${parsed.memoriesGenerated} memories found in your calendar.`
          );
        } else if (file.type.startsWith('image/')) {
          const draft = await extractPhotoMemoryDraft(file);
          collected.push(draft);
          setStatusMsg(`This photo is from ${draft.eventDate}.`);
        }
      }
      setPassivePreview(collected);
    } catch (err) {
      console.error(err);
      setStatusMsg('This file could not be read.');
    } finally {
      setBusy(false);
    }
  };

  const handleCommitPassiveMemories = async () => {
    if (passivePreview.length === 0 || busy) return;
    setBusy(true);
    try {
      const res = await ingestPassiveMemoriesLocally(passivePreview);
      setSeededCount((c) => c + res.imported);
      setStatusMsg(
        `${res.imported} memories are kept. ${res.skippedDuplicates} were already here.`
      );
      setPassivePreview([]);
    } catch (err) {
      console.error(err);
      setStatusMsg('They were not kept. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadEncryptedArchive = async () => {
    if (passphrase.trim().length < 6) {
      setStatusMsg('Type a password of 6 letters or more, or press Make one for me.');
      return;
    }
    setBusy(true);
    try {
      const archive = await exportEncryptedExocortexArchive(passphrase.trim());
      const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `my-brain-${new Date().toISOString().slice(0, 10)}.exocortex`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg(
        `A locked copy of ${archive.unencryptedStats.entries} memories is downloaded.`
      );
    } catch (err) {
      console.error(err);
      setStatusMsg('The copy could not be made. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="magic-onboarding-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-paper overflow-y-auto"
    >
      <div className="relative w-full max-w-xl rounded-2xl bg-field border border-accent/30 p-6 sm:p-7 text-ink my-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-ink/5 hover:bg-ink/15 border border-ink/20 text-soft hover:text-ink flex items-center justify-center text-base"
        >
          &times;
        </button>

        {/* Progress Header */}
        <div className="flex items-center gap-2 mb-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-1 flex-1 rounded-full transition-all ${
                step >= n ? 'bg-gradient-to-r from-accent to-accent' : 'bg-ink/10'
              }`}
            />
          ))}
        </div>

        <p className="text-sm text-accent mb-1">
          Step {step} of 3 · 60-Second Exocortex Setup
        </p>

        {/* STEP 1: PRIVACY & ZERO-API-KEY MODE */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-serif text-ink">
              Where should your memories live?
            </h2>
            <p className="text-sm sm:text-base text-soft leading-relaxed">
              You can change this at any time in Settings.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => handleChooseMode('local')}
                className="text-left p-4 rounded-2xl bg-gradient-to-br from-good/15 via-accent/10 to-transparent hover:from-good/25 border border-good/40 transition-all cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-semibold text-ink">Only on this device</span>
                  <span className="text-sm px-2 py-0.5 rounded-lg bg-good/20 text-good border border-good/30">
                    Free
                  </span>
                </div>
                <p className="text-sm text-soft leading-relaxed">
                  No account. Works without internet.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleChooseMode('cloud')}
                className="text-left p-4 rounded-2xl bg-ink/[0.04] hover:bg-ink/[0.08] border border-ink/20 transition-all cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-semibold text-ink">In your account</span>
                  <span className="text-sm px-2 py-0.5 rounded-lg bg-accent/20 text-accent border border-accent/30">
                    Every device
                  </span>
                </div>
                <p className="text-sm text-soft leading-relaxed">
                  The same memories wherever you sign in.
                </p>
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: INSTANT MINUTE-1 BRAIN SEED */}
        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-xl font-serif text-ink">
              Your first memories
            </h2>

            <div className="flex gap-1.5 p-1 rounded-xl bg-ink/[0.04] border border-ink/20 text-sm">
              <button
                type="button"
                onClick={() => setSeedTab('speak')}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  seedTab === 'speak' ? 'bg-accent/20 text-accent border border-accent/35' : 'text-soft hover:text-ink'
                }`}
              >
                Speak or type
              </button>
              <button
                type="button"
                onClick={() => setSeedTab('passive')}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  seedTab === 'passive' ? 'bg-accent/20 text-accent border border-accent/35' : 'text-soft hover:text-ink'
                }`}
              >
                Photos and files
              </button>
              <button
                type="button"
                onClick={() => setSeedTab('chat')}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  seedTab === 'chat' ? 'bg-accent/20 text-accent border border-accent/35' : 'text-soft hover:text-ink'
                }`}
              >
                ChatGPT or Claude
              </button>
            </div>

            {seedTab === 'speak' && (
              <div className="space-y-3">
                <textarea
                  value={storyText}
                  onChange={(e) => setStoryText(e.target.value)}
                  rows={4}
                  placeholder="Write or say two sentences about your week, like 'My current weight is 66 kg. Last weekend I drove to Coorg from Oct 10 to Oct 12 with Aarav, and I promised to send him the trip photos.'"
                  className="w-full rounded-2xl bg-paper border border-ink/20 p-3.5 text-base text-ink placeholder:text-soft focus:outline-none focus:border-accent/50 resize-none"
                />
                {interimVoice && (
                  <p className="text-sm text-accent italic">{interimVoice}…</p>
                )}
                {livePreviewClaims.length > 0 && (
                  <div className="rounded-xl bg-good/10 border border-good/25 px-3 py-2 text-sm text-good">
                    Live Zero-Hallucination Extraction:{' '}
                    {livePreviewClaims.slice(0, 3).map((c) => `${c.predicate}=${c.value}`).join(' · ')}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <InstantVoiceMic
                    onTranscript={(chunk) => setStoryText((p) => (p ? `${p.trim()} ${chunk}` : chunk))}
                    onInterim={setInterimVoice}
                    disabled={busy}
                  />
                  <button
                    type="button"
                    onClick={handleSaveSpokenMemory}
                    disabled={busy || !storyText.trim()}
                    className="px-4 py-2 rounded-lg bg-accent hover:bg-accent text-paper text-sm font-semibold disabled:opacity-50"
                  >
                    {busy ? 'Wiring Synapses…' : 'Save First Memory'}
                  </button>
                </div>
              </div>
            )}

            {seedTab === 'passive' && (
              <div className="space-y-3">
                <p className="text-sm text-soft leading-relaxed">
                  Bring in things you already have. They are read in this browser and sent nowhere.
                </p>
                <label className="block p-5 rounded-2xl border border-dashed border-accent/35 bg-accent/[0.04] hover:bg-accent/[0.08] text-center cursor-pointer transition-colors">
                  <input
                    type="file"
                    accept=".xml,.ics,image/*"
                    multiple
                    onChange={handlePassiveFileUpload}
                    className="hidden"
                  />
                  <div className="text-base font-medium text-accent">
                    Drop Apple Health <code className="">export.xml</code>, Calendar <code className="">.ics</code>, or Photos
                  </div>
                  <div className="text-sm text-soft mt-1">
                    Dates, trips and workouts are found for you
                  </div>
                </label>

                {passivePreview.length > 0 && (
                  <div className="rounded-xl bg-paper border border-ink/20 p-3 space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-good">
                        Ready to wire {passivePreview.length} clean memories
                      </span>
                      <button
                        type="button"
                        onClick={handleCommitPassiveMemories}
                        disabled={busy}
                        className="px-3 py-1 rounded-lg bg-good hover:bg-good text-paper font-semibold text-sm"
                      >
                        {busy ? 'Importing…' : 'Import All Locally'}
                      </button>
                    </div>
                    <div className="max-h-28 overflow-y-auto space-y-1 text-sm text-ink">
                      {passivePreview.slice(0, 4).map((m) => (
                        <div key={m.id} className="truncate">
                          <span className="text-accent">[{m.eventDate}]</span> {m.text}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {seedTab === 'chat' && (
              <div className="space-y-3 rounded-2xl bg-ink/[0.03] border border-ink/20 p-4">
                <p className="text-sm text-ink leading-relaxed">
                  Your old AI chats may hold a lot about your life. Exocortex picks out the personal parts and hides passwords.
                </p>
                <a
                  href="/bootstrap"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent hover:bg-accent text-paper text-sm font-semibold"
                >
                  Bring in my chats
                </a>
              </div>
            )}

            {statusMsg && (
              <div className="p-3 rounded-xl bg-accent/10 border border-accent/30 text-sm text-accent">
                {statusMsg}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-ink/20">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-sm text-soft hover:text-ink"
              >Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-4 py-2 rounded-lg bg-ink/10 hover:bg-ink/20 text-ink text-sm"
              >
                {seededCount > 0 ? `Continue (${seededCount} saved)` : 'Next'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: ZERO-KNOWLEDGE ENCRYPTED VAULT & REVEAL */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-xl font-serif text-ink">
              Keep a locked copy, if you like
            </h2>
            <p className="text-sm text-soft leading-relaxed">
              Lock your brain into a single portable <code className="text-accent">.exocortex</code> file encrypted with client-side <strong>AES-256-GCM</strong> (PBKDF2 310,000 rounds). Only your key can open it — readable offline decades from now.
            </p>

            <div className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Password, 6 letters or more"
                  className="flex-1 rounded-xl bg-paper border border-ink/20 px-3 py-2 text-sm text-ink"
                />
                <button
                  type="button"
                  onClick={() => {
                    const key = generateRecoveryKey();
                    setRecoveryKey(key);
                    setPassphrase(key);
                  }}
                  className="px-3 py-2 rounded-xl bg-ink/5 hover:bg-ink/15 border border-ink/20 text-sm text-accent shrink-0"
                >
                  Make one for me
                </button>
              </div>

              {recoveryKey && (
                <div className="p-3 rounded-xl bg-warn/10 border border-warn/30 text-sm text-warn break-all">
                  <span className="block text-sm text-warn mb-1">
                    Write this password down. Nobody can recover it
                  </span>
                  {recoveryKey}
                </div>
              )}

              <button
                type="button"
                onClick={handleDownloadEncryptedArchive}
                disabled={busy || passphrase.trim().length < 6}
                className="w-full py-2.5 rounded-xl bg-accent/20 hover:bg-accent/30 border border-accent/35 text-accent text-sm disabled:opacity-45"
              >
                {busy ? 'Locking it' : 'Save a locked copy'}
              </button>
            </div>

            {statusMsg && (
              <div className="p-3 rounded-xl bg-accent/10 border border-accent/30 text-sm text-accent">
                {statusMsg}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-ink/20">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="text-sm text-soft hover:text-ink"
              >Back
              </button>
              <button
                type="button"
                onClick={() => {
                  onComplete?.();
                  onClose();
                }}
                className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-accent to-accent hover:from-accent hover:to-accent text-paper text-sm font-semibold"
              >
                Finish
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
