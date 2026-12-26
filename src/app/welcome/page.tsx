'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { setStorageMode } from '@/lib/local-runtime/local-brain-client';

export default function WelcomeLandingPage() {
  const router = useRouter();

  const handleStartLocal = () => {
    setStorageMode('local');
    router.push('/brief');
  };

  return (
    <div className="min-h-screen bg-[#07070c] text-white selection:bg-cyan-500/30">
      {/* Top Bar */}
      <header className="max-w-5xl mx-auto px-5 py-6 flex items-center justify-between border-b border-white/8">
        <Link href="/welcome" className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
          <span className="font-mono text-sm tracking-widest uppercase text-white font-semibold">
            Exocortex
          </span>
        </Link>
        <div className="flex items-center gap-3 text-xs font-mono">
          <Link href="/privacy" className="text-white/55 hover:text-white transition-colors">
            Privacy
          </Link>
          <Link href="/terms" className="text-white/55 hover:text-white transition-colors">
            Terms
          </Link>
          <Link
            href="/auth/login"
            className="px-3.5 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-white transition-colors"
          >
            Sign In
          </Link>
        </div>
      </header>

      {/* Hero */}
      <main className="max-w-5xl mx-auto px-5 pt-16 pb-24 space-y-20">
        <section className="max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/12 border border-cyan-400/30 text-[11px] font-mono text-cyan-200">
            Built for solo executive coaches, fractional leaders &amp; independent consultants
          </div>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-serif font-bold tracking-tight leading-[1.08]">
            Confidential pre-call briefs with verbatim receipts.
          </h1>
          <p className="text-base sm:text-lg text-white/65 leading-relaxed max-w-2xl">
            No awkward meeting bots joining sensitive client calls. Spend 60 seconds jotting a note after a call — before your next meeting, Exocortex shows you <strong className="text-white">what you last discussed</strong>, <strong className="text-white">every open promise</strong>, and <strong className="text-white">what changed</strong>, with every line linked straight to your original note.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleStartLocal}
              className="px-5 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black font-semibold text-sm transition-colors shadow-[0_0_30px_rgba(34,211,238,0.25)]"
            >
              Start Free Locally (No Account) &rarr;
            </button>
            <Link
              href="/auth/login"
              className="px-5 py-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 text-white text-sm font-medium transition-colors"
            >
              Sign In for Cloud Sync
            </Link>
          </div>
          <p className="text-xs font-mono text-white/40">
            Runs as an installable Web App / PWA · Works offline in your browser · Export Markdown or AES-256-GCM encrypted backup anytime.
          </p>
        </section>

        {/* How It Works */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              step: '01 · ZERO BOTS',
              title: '60-second post-call capture',
              body: 'Type or dictate messy notes right after a call. Mention client names, metrics (ARR, runway, headcount, budget), promises, and next call dates — zero folders or CRM fields to fill out.',
            },
            {
              step: '02 · BEFORE EVERY CALL',
              title: '1-page Pre-Call Brief',
              body: 'Open /brief two minutes before dialing in. See Last Discussed, Open Promises (with completed items automatically filtered out), and numeric What Changed deltas side by side.',
            },
            {
              step: '03 · VERBATIM RECEIPTS',
              title: 'Never misquote a client’s numbers',
              body: 'Deterministic extraction checks numbers and dates against your exact raw notes, never overwrites distinct weigh-ins or metrics, and lets you inspect every verbatim receipt in one click.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-2xl bg-[#10101a] border border-white/10 p-6 space-y-2.5"
            >
              <div className="text-[11px] font-mono text-cyan-300 uppercase tracking-wider">
                {item.step}
              </div>
              <h2 className="text-lg font-serif font-semibold text-white">{item.title}</h2>
              <p className="text-sm text-white/60 leading-relaxed">{item.body}</p>
            </div>
          ))}
        </section>

        {/* Trust Guarantees */}
        <section className="rounded-2xl bg-[#10101a] border border-emerald-400/20 p-6 md:p-8 space-y-4">
          <div className="text-xs font-mono uppercase tracking-wider text-emerald-300">
            Confidentiality &amp; Trust Guarantees
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm text-white/75">
            <div>
              <strong className="text-white block">No bots in client rooms</strong>
              Your clients never see a recording bot join Zoom, Meet, or Teams. You control what is logged.
            </div>
            <div>
              <strong className="text-white block">Local-First Mode by default option</strong>
              Keep 100% of your notes inside your own browser&apos;s IndexedDB with zero server calls, or opt into cloud sync when you want multi-device access.
            </div>
            <div>
              <strong className="text-white block">Reversible cleanup — never silent deletion</strong>
              Duplicate cleanup soft-archives entries with preview confirmation and 1-click Undo. Distinct numbers are never merged.
            </div>
            <div>
              <strong className="text-white block">Full portability &amp; instant deletion</strong>
              Download JSON, Obsidian Markdown (`.zip`), or AES-256-GCM encrypted `.exocortex` backups anytime — or erase your entire cloud account permanently in Settings.
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section className="space-y-6">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-cyan-300">
              Simple Pricing
            </div>
            <h2 className="text-3xl font-serif font-bold mt-1">Start free on your own device.</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-2xl bg-[#10101a] border border-white/10 p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="text-xs font-mono uppercase text-white/50">Local Vault</div>
                <div className="text-3xl font-mono font-bold text-white">
                  $0 <span className="text-sm font-normal text-white/45">/ forever</span>
                </div>
                <p className="text-sm text-white/60">
                  Everything runs directly inside your browser with zero account required.
                </p>
                <ul className="space-y-2 text-sm text-white/75 pt-2">
                  <li>• Unlimited local client notes &amp; Pre-Call Briefs</li>
                  <li>• Deterministic metric, date &amp; promise tracking</li>
                  <li>• Works offline in airplane mode (PWA)</li>
                  <li>• AES-256-GCM encrypted `.exocortex` backup &amp; restore</li>
                </ul>
              </div>
              <button
                type="button"
                onClick={handleStartLocal}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-medium text-white transition-colors"
              >
                Open Local Vault
              </button>
            </div>

            <div className="rounded-2xl bg-gradient-to-b from-cyan-500/12 to-[#10101a] border border-cyan-400/40 p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase text-cyan-300">Exocortex Pro</span>
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-[10px] font-mono text-cyan-200">
                    Early Access
                  </span>
                </div>
                <div className="text-3xl font-mono font-bold text-white">
                  $29 <span className="text-sm font-normal text-white/50">/ month</span>
                </div>
                <p className="text-sm text-white/65">
                  For consultants and coaches syncing confidential client briefs across devices.
                </p>
                <ul className="space-y-2 text-sm text-white/80 pt-2">
                  <li>• Everything in Local Vault</li>
                  <li>• Encrypted multi-device Cloud Sync (laptop + phone PWA)</li>
                  <li>• Bring-your-own LLM key or keyless receipt-backed recall</li>
                  <li>• Obsidian Vault `.zip` export, MCP bridge &amp; priority support</li>
                </ul>
              </div>
              <Link
                href="/auth/login"
                className="block text-center w-full py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black font-semibold text-sm transition-colors"
              >
                Create Account &amp; Upgrade in Settings
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="max-w-5xl mx-auto px-5 py-8 border-t border-white/8 flex flex-wrap items-center justify-between gap-4 text-xs text-white/45 font-mono">
        <span>Exocortex · Confidential Pre-Call Briefs</span>
        <div className="flex items-center gap-4">
          <Link href="/brief" className="hover:text-white transition-colors">
            Pre-Call Briefs
          </Link>
          <Link href="/privacy" className="hover:text-white transition-colors">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-white transition-colors">
            Terms of Service
          </Link>
        </div>
      </footer>
    </div>
  );
}
