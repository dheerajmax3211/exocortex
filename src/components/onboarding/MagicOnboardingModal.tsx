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
          `Saved on-device! Extracted ${res.claimsCount} verified claim(s) and ${res.createdEntities.length} new 3D brain node(s).`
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
        setStatusMsg('Saved to your cloud brain and wired into the 3D Neural Atlas!');
      }
      setStoryText('');
      window.dispatchEvent(new CustomEvent('vb:graph-updated'));
    } catch (err: any) {
      setStatusMsg(`Note: ${err?.message || 'Could not save right now'}`);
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
            `Parsed Apple Health (${parsed.rawRecordsScanned.toLocaleString()} raw records → ${parsed.memoriesGenerated} clean memories, ${parsed.skippedNoise.toLocaleString()} noise skipped).`
          );
        } else if (lower.endsWith('.ics')) {
          const text = await file.text();
          const parsed = parseIcsCalendarEvents(text);
          collected.push(...parsed.memories.slice(-120));
          setStatusMsg(
            `Parsed Calendar (${parsed.rawRecordsScanned} events → ${parsed.memoriesGenerated} trips/milestones, ${parsed.skippedNoise} standups filtered).`
          );
        } else if (file.type.startsWith('image/')) {
          const draft = await extractPhotoMemoryDraft(file);
          collected.push(draft);
          setStatusMsg(`Read EXIF capture date (${draft.eventDate}) locally with zero upload.`);
        }
      }
      setPassivePreview(collected);
    } catch (err: any) {
      setStatusMsg(`Parse error: ${err?.message || 'Unsupported file'}`);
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
        `Imported ${res.imported} passive memories (${res.totalClaims} atomic claims extracted, ${res.skippedDuplicates} duplicates skipped) directly into your local brain.`
      );
      setPassivePreview([]);
    } catch (err: any) {
      setStatusMsg(`Import failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadEncryptedArchive = async () => {
    if (passphrase.trim().length < 6) {
      setStatusMsg('Enter a passphrase of at least 6 characters (or click Generate Recovery Key).');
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
        `Encrypted .exocortex Soul Archive downloaded (AES-256-GCM, ${archive.unencryptedStats.entries} entries locked with your key).`
      );
    } catch (err: any) {
      setStatusMsg(`Encryption error: ${err?.message || 'Failed'}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="magic-onboarding-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xl overflow-y-auto"
    >
      <div className="relative w-full max-w-xl rounded-3xl bg-[#0a0c16] border border-cyan-500/30 shadow-[0_32px_90px_rgba(0,0,0,0.9),0_0_48px_rgba(6,182,212,0.14)] p-6 sm:p-7 text-white my-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close 60-Second Setup"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-white/60 hover:text-white flex items-center justify-center text-sm"
        >
          &times;
        </button>

        {/* Progress Header */}
        <div className="flex items-center gap-2 mb-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-1 flex-1 rounded-full transition-all ${
                step >= n ? 'bg-gradient-to-r from-cyan-400 to-indigo-500' : 'bg-white/10'
              }`}
            />
          ))}
        </div>

        <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-cyan-400 mb-1">
          Step {step} of 3 · 60-Second Exocortex Setup
        </p>

        {/* STEP 1: PRIVACY & ZERO-API-KEY MODE */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-serif font-semibold text-white">
              Your Private, Zero-Hallucination Memory Brain
            </h2>
            <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
              Every answer is backed by verbatim source receipts. Runs completely offline with zero mandatory API keys. Choose where your brain lives:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => handleChooseMode('local')}
                className="text-left p-4 rounded-2xl bg-gradient-to-br from-emerald-500/15 via-cyan-500/10 to-transparent hover:from-emerald-500/25 border border-emerald-400/40 transition-all cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">100% On-Device</span>
                  <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    PRIVATE
                  </span>
                </div>
                <p className="text-[11px] text-white/65 leading-relaxed">
                  Zero account, zero cloud servers, zero API keys. Works on an airplane inside IndexedDB/SQLite.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleChooseMode('cloud')}
                className="text-left p-4 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/15 transition-all cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">Cloud + Local Mirror</span>
                  <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                    SYNC
                  </span>
                </div>
                <p className="text-[11px] text-white/65 leading-relaxed">
                  Sync across devices with Supabase while keeping a local SQLite mirror &amp; Apple AI / MLX support.
                </p>
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: INSTANT MINUTE-1 BRAIN SEED */}
        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-xl font-serif font-semibold text-white">
              Give Your Brain Its First Memories (30s)
            </h2>

            <div className="flex gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/10 text-xs font-mono">
              <button
                type="button"
                onClick={() => setSeedTab('speak')}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  seedTab === 'speak' ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35' : 'text-white/55 hover:text-white'
                }`}
              >
                🎙 Speak / Type
              </button>
              <button
                type="button"
                onClick={() => setSeedTab('passive')}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  seedTab === 'passive' ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35' : 'text-white/55 hover:text-white'
                }`}
              >
                ⌚ Health / Cal / Photos
              </button>
              <button
                type="button"
                onClick={() => setSeedTab('chat')}
                className={`flex-1 py-2 rounded-lg transition-all ${
                  seedTab === 'chat' ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35' : 'text-white/55 hover:text-white'
                }`}
              >
                💬 ChatGPT / Claude
              </button>
            </div>

            {seedTab === 'speak' && (
              <div className="space-y-3">
                <textarea
                  value={storyText}
                  onChange={(e) => setStoryText(e.target.value)}
                  rows={4}
                  placeholder="Speak or type 2 sentences about your week — e.g. 'My current weight is 66 kg. Last weekend I drove to Coorg from Oct 10 to Oct 12 with Aarav, and I promised to send him the trip photos.'"
                  className="w-full rounded-2xl bg-black/50 border border-white/15 p-3.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-cyan-400/50 resize-none"
                />
                {interimVoice && (
                  <p className="text-[11px] font-mono text-cyan-300/80 italic">🎙 {interimVoice}…</p>
                )}
                {livePreviewClaims.length > 0 && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3 py-2 text-[11px] font-mono text-emerald-200">
                    ⚡ Live Zero-Hallucination Extraction:{' '}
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
                    className="px-4 py-2 rounded-full bg-cyan-500 hover:bg-cyan-400 text-black font-mono text-xs font-semibold disabled:opacity-50"
                  >
                    {busy ? 'Wiring Synapses…' : 'Save First Memory'}
                  </button>
                </div>
              </div>
            )}

            {seedTab === 'passive' && (
              <div className="space-y-3">
                <p className="text-xs text-white/65 leading-relaxed">
                  Import life data you already generate automatically — parsed 100% locally in your browser (zero cloud upload):
                </p>
                <label className="block p-5 rounded-2xl border border-dashed border-cyan-400/35 bg-cyan-500/[0.04] hover:bg-cyan-500/[0.08] text-center cursor-pointer transition-colors">
                  <input
                    type="file"
                    accept=".xml,.ics,image/*"
                    multiple
                    onChange={handlePassiveFileUpload}
                    className="hidden"
                  />
                  <div className="text-sm font-medium text-cyan-200">
                    Drop Apple Health <code className="font-mono">export.xml</code>, Calendar <code className="font-mono">.ics</code>, or Photos
                  </div>
                  <div className="text-[11px] text-white/45 mt-1">
                    Extracts weight curves, workouts, sleep, trips &amp; EXIF capture dates automatically
                  </div>
                </label>

                {passivePreview.length > 0 && (
                  <div className="rounded-xl bg-black/50 border border-white/10 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-emerald-300">
                        Ready to wire {passivePreview.length} clean memories
                      </span>
                      <button
                        type="button"
                        onClick={handleCommitPassiveMemories}
                        disabled={busy}
                        className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-[11px]"
                      >
                        {busy ? 'Importing…' : 'Import All Locally'}
                      </button>
                    </div>
                    <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] text-white/70">
                      {passivePreview.slice(0, 4).map((m) => (
                        <div key={m.id} className="truncate">
                          <span className="font-mono text-cyan-300/80">[{m.eventDate}]</span> {m.text}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {seedTab === 'chat' && (
              <div className="space-y-3 rounded-2xl bg-white/[0.03] border border-white/10 p-4">
                <p className="text-xs text-white/75 leading-relaxed">
                  Already have years of ChatGPT or Claude history? Our Salience Firewall strips coding noise, redacts secrets, and turns your real life context into a 3D brain in 60 seconds.
                </p>
                <a
                  href="/bootstrap"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white font-mono text-xs font-semibold"
                >
                  Open ChatGPT &amp; Claude Life Bootstrap &rarr;
                </a>
              </div>
            )}

            {statusMsg && (
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-xs font-mono text-cyan-200">
                ✓ {statusMsg}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs font-mono text-white/50 hover:text-white"
              >
                &larr; Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white font-mono text-xs"
              >
                {seededCount > 0 ? `Continue (${seededCount} saved) →` : 'Next: Vault Protection →'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: ZERO-KNOWLEDGE ENCRYPTED VAULT & REVEAL */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-xl font-serif font-semibold text-white">
              Zero-Knowledge Soul Archive (Optional)
            </h2>
            <p className="text-xs text-white/65 leading-relaxed">
              Lock your brain into a single portable <code className="text-cyan-300 font-mono">.exocortex</code> file encrypted with client-side <strong>AES-256-GCM</strong> (PBKDF2 310,000 rounds). Only your key can open it — readable offline decades from now.
            </p>

            <div className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Optional vault passphrase (min 6 chars)"
                  className="flex-1 rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const key = generateRecoveryKey();
                    setRecoveryKey(key);
                    setPassphrase(key);
                  }}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/15 text-[11px] font-mono text-cyan-200 shrink-0"
                >
                  Generate Key
                </button>
              </div>

              {recoveryKey && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-[11px] font-mono text-amber-200 break-all">
                  <span className="block text-[9px] uppercase text-amber-300/80 mb-1">
                    Save This Recovery Key Offline (Never Sent To Any Server)
                  </span>
                  {recoveryKey}
                </div>
              )}

              <button
                type="button"
                onClick={handleDownloadEncryptedArchive}
                disabled={busy || passphrase.trim().length < 6}
                className="w-full py-2.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/35 text-violet-200 font-mono text-xs disabled:opacity-45"
              >
                {busy ? 'Encrypting AES-256-GCM…' : 'Download Encrypted .exocortex Archive'}
              </button>
            </div>

            {statusMsg && (
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-xs font-mono text-cyan-200">
                ✓ {statusMsg}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="text-xs font-mono text-white/50 hover:text-white"
              >
                &larr; Back
              </button>
              <button
                type="button"
                onClick={() => {
                  onComplete?.();
                  onClose();
                }}
                className="px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-mono text-xs font-semibold shadow-[0_0_24px_rgba(6,182,212,0.35)]"
              >
                Enter Your 3D Brain &rarr;
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
