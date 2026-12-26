'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { buildClientMeetingBriefs } from '@/lib/neuro-symbolic/meeting-brief';
import { ingestMemoryLocally, setStorageMode } from '@/lib/local-runtime/local-brain-client';

type DemoScenarioId = 'client' | 'founder' | 'team' | 'personal';

interface DemoScenario {
  id: DemoScenarioId;
  tabLabel: string;
  badge: string;
  notes: Array<{ id: string; date: string; text: string }>;
}

const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'client',
    tabLabel: 'Client Call',
    badge: 'Consulting & Coaching',
    notes: [
      {
        id: 'd-c1',
        date: '2026-12-03',
        text: 'Coaching call with Sarah Chen (Founder, Northstar AI). ARR is $45k, team size is 8, runway is 11 months. I promised to send her my B2B onboarding checklist.',
      },
      {
        id: 'd-c2',
        date: '2026-12-23',
        text: 'Sync with Sarah Chen. Sent the B2B onboarding checklist and she rolled it out. ARR grew to $62k, team size is 11, runway is 14 months. Next call with Sarah Chen in 2 days — I need to review her VP Engineering scorecard.',
      },
    ],
  },
  {
    id: 'founder',
    tabLabel: 'Investor / Board',
    badge: 'Founders & Execs',
    notes: [
      {
        id: 'd-f1',
        date: '2026-12-01',
        text: 'Spoke to Raj Patel (CEO, Meridian Labs). Revenue went from 1.2M to 1.4M ARR, burning 180k/mo. Told him I would intro him to my recruiter Maya by Tuesday.',
      },
      {
        id: 'd-f2',
        date: '2026-12-22',
        text: 'Quick catchup with Raj Patel. Made the Maya intro last week. Burn is down to 140k/mo, ARR now 1.55M. Next check-in on Jan 4.',
      },
    ],
  },
  {
    id: 'team',
    tabLabel: '1:1 & Hiring',
    badge: 'Managers & Leads',
    notes: [
      {
        id: 'd-t1',
        date: '2026-12-08',
        text: '1:1 with Priya Nair (Staff Engineer). Top priority is cutting API p95 latency under 80ms. Hiring for 2 roles on platform. She will share the migration RFC.',
      },
      {
        id: 'd-t2',
        date: '2026-12-24',
        text: 'Coffee with Priya Nair. Hiring for 4 roles now after Q1 budget approval. I should send her the staff-level promotion rubric before Friday.',
      },
    ],
  },
  {
    id: 'personal',
    tabLabel: 'Personal & Health',
    badge: 'Everyday Life',
    notes: [
      {
        id: 'd-p1',
        date: '2026-12-10',
        text: 'Met with Dr. Mehta about annual bloodwork and marathon prep. Budget is $400 for physio sessions. He asked for 3 weeks of resting heart-rate logs.',
      },
      {
        id: 'd-p2',
        date: '2026-12-25',
        text: 'Follow-up note for Dr. Mehta: next appointment in 5 days. I need to bring my December sleep and running logs.',
      },
    ],
  },
];

const FAQS = [
  {
    q: 'Does an awkward AI bot join my Zoom, Meet, or Teams calls?',
    a: 'Never. Exocortex is 100% bot-free. You spend 30–60 seconds typing or dictating what mattered after a conversation — whether it was a confidential client call, a hallway chat, a doctor visit, or dinner with a friend.',
  },
  {
    q: 'Is this only for coaches and consultants, or can anyone use it?',
    a: 'Anyone. Founders track investors and hires, consultants track clients and retainers, managers track 1:1s, and individuals track family promises, health appointments, and personal goals — all organized cleanly by person with verbatim receipts.',
  },
  {
    q: 'What happens if two different people share the same first name?',
    a: 'Exocortex never guesses or silently mixes notes between "Sarah Chen" and "Sarah Miller". Any ambiguous first-name note goes into a Needs Review inbox so you assign it in one click.',
  },
  {
    q: 'Do I need an OpenAI or Claude API key to use Exocortex?',
    a: 'No. Brief extraction, promise tracking, numeric deltas, upcoming countdowns, and receipt-backed recall run deterministically with zero API keys and work completely offline in Local-First Mode. Connecting an LLM key is optional.',
  },
  {
    q: 'Can I export everything or cancel and delete my account anytime?',
    a: 'Yes. Export JSON, Obsidian Markdown (.zip), or AES-256-GCM encrypted .exocortex files anytime. Pro subscribers can cancel in 1 click via the Stripe Billing Portal, and deleting your account in Settings cancels Stripe automatically and wipes all cloud rows.',
  },
];

export default function WelcomeLandingPage() {
  const [activeScenarioId, setActiveScenarioId] = useState<DemoScenarioId>('client');
  const [customNote, setCustomNote] = useState('');
  const [savingCustom, setSavingCustom] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const activeScenario = useMemo(
    () => DEMO_SCENARIOS.find((s) => s.id === activeScenarioId) || DEMO_SCENARIOS[0],
    [activeScenarioId]
  );

  // Run the REAL Exocortex neuro-symbolic brief engine live in the browser!
  const liveBrief = useMemo(() => {
    const baseEntries = activeScenario.notes.map((n) => ({
      id: n.id,
      event_date: n.date,
      entered_at: `${n.date}T10:00:00Z`,
      raw_text: n.text,
    }));
    const basePayload = buildClientMeetingBriefs({
      entries: baseEntries,
      userName: 'You',
      referenceDate: new Date('2026-12-26T10:00:00Z'),
    });
    const primaryClientName = basePayload.briefs[0]?.clientName;

    if (customNote.trim().length < 5) {
      return basePayload.briefs[0] || null;
    }

    const combinedEntries = [
      ...baseEntries,
      {
        id: 'sandbox-live',
        event_date: '2026-12-26',
        entered_at: '2026-12-26T10:00:00Z',
        raw_text: customNote.trim(),
      },
    ];
    const payload = buildClientMeetingBriefs({
      entries: combinedEntries,
      userName: 'You',
      referenceDate: new Date('2026-12-26T10:00:00Z'),
      manualNoteClients: primaryClientName ? { 'sandbox-live': primaryClientName } : undefined,
    });
    return (
      payload.briefs.find((b) => b.clientName === primaryClientName) ||
      payload.briefs[0] ||
      null
    );
  }, [activeScenario, customNote]);

  const handleStartLocal = () => {
    setStorageMode('local');
    window.location.assign('/brief');
  };

  const handleSaveSandboxToVault = async () => {
    setSavingCustom(true);
    try {
      setStorageMode('local');
      if (customNote.trim().length >= 5) {
        await ingestMemoryLocally(customNote.trim(), { source: 'welcome_sandbox' });
      } else {
        for (const n of activeScenario.notes) {
          await ingestMemoryLocally(n.text, { eventDate: n.date, source: 'welcome_demo' });
        }
      }
      window.location.assign('/brief');
    } finally {
      setSavingCustom(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#05060b] text-white selection:bg-cyan-400/30 relative overflow-x-hidden">
      {/* Layered Architectural Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
        />
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[920px] h-[520px] rounded-full bg-cyan-500/12 blur-[140px]" />
        <div className="absolute top-[38%] -right-40 w-[520px] h-[520px] rounded-full bg-indigo-500/12 blur-[140px]" />
        <div className="absolute bottom-0 -left-40 w-[480px] h-[480px] rounded-full bg-emerald-500/8 blur-[140px]" />
      </div>

      {/* Sticky Glass Header */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-[#05060b]/75 border-b border-white/[0.07]">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.9)] group-hover:scale-110 transition-transform" />
            <span className="font-mono text-sm tracking-[0.2em] uppercase text-white font-semibold">
              Exocortex
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs text-white/60">
            <a href="#sandbox" className="hover:text-white transition-colors">Live Sandbox</a>
            <a href="#for-everyone" className="hover:text-white transition-colors">Who It&apos;s For</a>
            <a href="#compare" className="hover:text-white transition-colors">Why Exocortex</a>
            <a href="#pricing" className="hover:text-white transition-colors">Pricing</a>
            <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
          </nav>

          <div className="flex items-center gap-2.5 text-xs">
            <Link
              href="/auth/login"
              className="px-3.5 py-2 rounded-xl text-white/75 hover:text-white hover:bg-white/[0.06] transition-colors font-medium"
            >
              Sign In
            </Link>
            <button
              type="button"
              onClick={handleStartLocal}
              className="px-4 py-2 rounded-xl bg-white text-[#05060b] hover:bg-cyan-300 font-semibold transition-colors shadow-[0_0_24px_rgba(255,255,255,0.15)]"
            >
              Start Free
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-6xl mx-auto px-5 pt-14 md:pt-20 pb-28 space-y-28">
        {/* HERO — Split Copy + Live Interactive Brief Sandbox */}
        <section id="sandbox" className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Copy */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-mono text-cyan-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Zero meeting bots · Works offline · Receipt-backed memory
            </div>

            <h1 className="text-4xl sm:text-5xl xl:text-[58px] font-serif font-bold tracking-tight leading-[1.05] text-white">
              Remember every person, promise, and number —{' '}
              <span className="bg-gradient-to-r from-cyan-300 via-white to-emerald-300 bg-clip-text text-transparent">
                with receipts.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-white/65 leading-relaxed max-w-xl">
              Dump a 30-second voice or text note after any conversation — a client call, a 1:1 with your team, a doctor visit, or dinner with a friend. Before you talk next, Exocortex builds a crisp brief showing <strong className="text-white">what you last discussed</strong>, <strong className="text-white">every open promise</strong>, and <strong className="text-white">what changed</strong> — every line linked straight to your original note.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleStartLocal}
                className="px-6 py-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#05060b] font-semibold text-sm transition-all shadow-[0_0_36px_rgba(34,211,238,0.3)] hover:shadow-[0_0_44px_rgba(34,211,238,0.45)]"
              >
                Start Free Locally (No Account) &rarr;
              </button>
              <Link
                href="/auth/login"
                className="px-5 py-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white text-sm font-medium transition-colors"
              >
                Sign In for Cloud Sync
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/[0.08] text-[11px] font-mono text-white/50">
              <div>
                <span className="block text-white font-semibold">0 bots</span>
                never joins calls
              </div>
              <div>
                <span className="block text-white font-semibold">0 API keys</span>
                works offline
              </div>
              <div>
                <span className="block text-white font-semibold">AES-256</span>
                encrypted vaults
              </div>
              <div>
                <span className="block text-white font-semibold">1-click exit</span>
                export &amp; delete
              </div>
            </div>
          </div>

          {/* Right Live Interactive Brief Engine Sandbox */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl bg-[#0c0e18]/90 border border-white/12 shadow-[0_30px_90px_rgba(0,0,0,0.75)] overflow-hidden backdrop-blur-xl">
              {/* Sandbox Window Chrome + Persona Switcher */}
              <div className="px-4 py-3 bg-white/[0.03] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
                  <span className="ml-2 text-[10px] font-mono uppercase tracking-wider text-white/45">
                    Live Engine Preview
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {DEMO_SCENARIOS.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => {
                        setActiveScenarioId(sc.id);
                        setCustomNote('');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-mono transition-all ${
                        activeScenarioId === sc.id
                          ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                          : 'text-white/50 hover:text-white hover:bg-white/[0.06] border border-transparent'
                      }`}
                    >
                      {sc.tabLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Raw Messy Notes Input Preview */}
              <div className="p-4 border-b border-white/[0.08] bg-black/30 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono text-white/45 uppercase">
                  <span>Raw Notes ({activeScenario.badge})</span>
                  <span>Deterministic Extraction</span>
                </div>
                <div className="space-y-1.5">
                  {activeScenario.notes.map((n) => (
                    <div
                      key={n.id}
                      className="text-[11px] text-white/65 bg-white/[0.03] border border-white/[0.06] rounded-xl px-3 py-2 leading-relaxed"
                    >
                      <span className="font-mono text-cyan-300/80 mr-2">{n.date}</span>
                      {n.text}
                    </div>
                  ))}
                </div>
                <input
                  type="text"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="Try adding a live note here (e.g. 'ARR now $75k. I will send the deck tomorrow.')"
                  className="w-full rounded-xl bg-black/60 border border-cyan-400/25 focus:border-cyan-400/60 focus:outline-none px-3 py-2 text-xs text-white placeholder:text-white/35"
                />
              </div>

              {/* Live Computed Brief Output */}
              {liveBrief && (
                <div className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-xl font-serif font-bold text-white">{liveBrief.clientName}</h2>
                        {liveBrief.nextMeeting && (
                          <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-mono text-cyan-200">
                            {liveBrief.nextMeeting.countdownLabel} ({liveBrief.nextMeeting.dueDate})
                          </span>
                        )}
                      </div>
                      {liveBrief.roleOrOrg && (
                        <div className="text-xs text-white/50">{liveBrief.roleOrOrg}</div>
                      )}
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-mono text-emerald-300">
                      {liveBrief.totalNotes} receipts
                    </span>
                  </div>

                  {/* What Changed Strip */}
                  {liveBrief.whatChanged.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {liveBrief.whatChanged.slice(0, 4).map((c, i) => (
                        <div
                          key={`${c.metric}-${i}`}
                          className="rounded-xl bg-emerald-500/[0.08] border border-emerald-400/25 px-3 py-2"
                        >
                          <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300">
                            <span>{c.metric}</span>
                            {c.deltaLabel && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200">
                                {c.deltaLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-semibold text-white mt-0.5">
                            {c.previousValue} &rarr; {c.latestValue}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Open Promises */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300">
                      Open Promises ({liveBrief.openPromises.length})
                      {liveBrief.resolvedPromises.length > 0 && (
                        <span className="text-white/40 ml-2">
                          · {liveBrief.resolvedPromises.length} auto-completed
                        </span>
                      )}
                    </div>
                    {liveBrief.openPromises.length === 0 ? (
                      <div className="text-xs text-white/45 bg-white/[0.03] rounded-xl px-3 py-2">
                        All previous commitments fulfilled.
                      </div>
                    ) : (
                      liveBrief.openPromises.slice(0, 2).map((p) => (
                        <div
                          key={p.id}
                          className="text-xs text-amber-100/90 bg-amber-500/[0.08] border border-amber-400/25 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <span>{p.text}</span>
                          <span className="shrink-0 text-[10px] font-mono text-amber-300/80">{p.date}</span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="pt-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-white/40">
                      100% deterministic · runs live in your browser
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveSandboxToVault}
                      disabled={savingCustom}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-cyan-400 hover:text-[#05060b] text-xs font-mono text-white transition-colors"
                    >
                      {savingCustom ? 'Opening…' : 'Try in Full App →'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* UNIVERSAL USE CASES — Built for Everyone */}
        <section id="for-everyone" className="space-y-8">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-mono uppercase tracking-[0.2em] text-cyan-300">
              Built for Work &amp; Everyday Life
            </div>
            <h2 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight">
              One calm memory system for every relationship that matters.
            </h2>
            <p className="text-sm sm:text-base text-white/60">
              Whether you run 20 client calls a week or simply refuse to forget promises to your team, doctor, or family — Exocortex adapts without forcing folders or CRM fields.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                tag: 'COACHES & CONSULTANTS',
                title: 'Walk into sensitive calls sharp',
                body: 'No awkward Otter/Fireflies bots in confidential sessions. Remember exact ARR, burn, hiring shifts, and open follow-ups in 30 seconds.',
              },
              {
                tag: 'FOUNDERS & EXECUTIVES',
                title: 'Track investors, board & key hires',
                body: 'Keep investor feedback, board asks, and candidate commitments separated by person with exact dated receipts — never misquote a metric.',
              },
              {
                tag: 'MANAGERS & TEAM LEADS',
                title: 'Run unforgettable 1:1s',
                body: 'Remember career goals, blockers, and small promises made three 1:1s ago. Check items off as they happen.',
              },
              {
                tag: 'RECRUITERS & SALES',
                title: 'Zero CRM busywork',
                body: 'Voice-dump 45 seconds after hanging up. Track budgets, timelines, references, and next check-ins automatically.',
              },
              {
                tag: 'EVERYDAY PERSONAL LIFE',
                title: 'Health, family & life history',
                body: 'Log weigh-ins (66 kg never overwrites 68 kg), doctor visits, friends’ birthdays coming up in 4 days, and memories from 10 years ago.',
              },
              {
                tag: 'CALENDAR + EMAIL LOOP',
                title: 'Briefs delivered before you dial',
                body: 'Optionally connect read-only Google Calendar (Pro) to match upcoming attendees automatically and email your brief 15 minutes before calls.',
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-2xl bg-[#0c0e18]/80 border border-white/[0.08] hover:border-white/20 p-6 space-y-2.5 transition-colors"
              >
                <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                  {card.tag}
                </div>
                <h3 className="text-lg font-serif font-semibold text-white">{card.title}</h3>
                <p className="text-sm text-white/60 leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* HONEST COMPARISON TABLE */}
        <section id="compare" className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-mono uppercase tracking-[0.2em] text-emerald-300">
              Why Exocortex Wins on Trust
            </div>
            <h2 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight">
              Built so it never embarrasses you on a call.
            </h2>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0c0e18]/80">
            <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-white/10 font-mono text-[11px] uppercase tracking-wider text-white/50">
                  <th className="py-4 px-5">Capability</th>
                  <th className="py-4 px-4 text-cyan-300">Exocortex</th>
                  <th className="py-4 px-4">Meeting Bots</th>
                  <th className="py-4 px-4">ChatGPT Memory</th>
                  <th className="py-4 px-4">Notion / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-white/75">
                {[
                  ['Zero bot joining confidential calls', 'Yes — 100% private', 'No (joins room)', 'Yes', 'Yes'],
                  ['Every line linked to verbatim receipt', 'Always', 'Transcript dump', 'No (hallucinates)', 'Manual search'],
                  ['Protects same-first-name contacts', 'Ambiguous Inbox', 'Mixes speakers', 'Often blends', 'Manual folders'],
                  ['Auto-tracks numeric changes & promises', 'Deterministic', 'Summary only', 'Inconsistent', 'Manual'],
                  ['Works 100% offline with zero account', 'Yes (IndexedDB PWA)', 'No', 'No', 'Partial'],
                  ['AES-256 export & 1-click full deletion', 'Yes (+ cancels Stripe)', 'Varies', 'Opaque', 'Export only'],
                ].map(([label, exo, bot, chat, notion]) => (
                  <tr key={label} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-5 font-medium text-white">{label}</td>
                    <td className="py-3.5 px-4 text-emerald-300 font-semibold">{exo}</td>
                    <td className="py-3.5 px-4 text-white/45">{bot}</td>
                    <td className="py-3.5 px-4 text-white/45">{chat}</td>
                    <td className="py-3.5 px-4 text-white/45">{notion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ENGINEERING & PRIVACY ARCHITECTURE PROOF */}
        <section className="rounded-3xl bg-gradient-to-br from-emerald-500/[0.08] via-[#0c0e18] to-cyan-500/[0.06] border border-emerald-400/20 p-7 md:p-10 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-mono uppercase tracking-[0.2em] text-emerald-300">
                Security &amp; Confidentiality Architecture
              </div>
              <h2 className="text-2xl sm:text-3xl font-serif font-bold mt-1">
                Engineered for people who hold other people&apos;s secrets.
              </h2>
            </div>
            <Link
              href="/privacy"
              className="px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/15 text-xs font-mono text-white transition-colors"
            >
              Read Plain-English Privacy Policy &rarr;
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs sm:text-sm text-white/70">
            <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-4 space-y-1.5">
              <div className="font-mono text-[11px] text-cyan-300">01 · STRICT ISOLATION</div>
              <div className="font-semibold text-white">Row-Level Security</div>
              <p className="text-xs text-white/55">
                Every database table, RPC function, and calendar token is strictly isolated per account with AES-256-GCM encryption at rest for OAuth tokens.
              </p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-4 space-y-1.5">
              <div className="font-mono text-[11px] text-emerald-300">02 · ZERO CONTAMINATION</div>
              <div className="font-semibold text-white">Ambiguous Name Guard</div>
              <p className="text-xs text-white/55">
                Two contacts sharing a first name never bleed into each other&apos;s brief. Unclear notes wait safely in your Needs Review inbox.
              </p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-4 space-y-1.5">
              <div className="font-mono text-[11px] text-amber-300">03 · REVERSIBLE HYGIENE</div>
              <div className="font-semibold text-white">Never Silent Deletion</div>
              <p className="text-xs text-white/55">
                Distinct numbers are never merged as duplicates. Cleanup soft-archives with preview confirmation and 1-click Undo.
              </p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-4 space-y-1.5">
              <div className="font-mono text-[11px] text-violet-300">04 · SOVEREIGN EXIT</div>
              <div className="font-semibold text-white">Own Every Byte</div>
              <p className="text-xs text-white/55">
                Download JSON, Obsidian Markdown `.zip`, or AES-256-GCM `.exocortex` files anytime — or erase your account and cancel Stripe in 1 click.
              </p>
            </div>
          </div>
        </section>

        {/* PRICING */}
        <section id="pricing" className="space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <div className="text-xs font-mono uppercase tracking-[0.2em] text-cyan-300">
              Transparent Pricing
            </div>
            <h2 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight">
              Free forever on your device. Upgrade only when you want cloud sync &amp; calendar briefs.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            <div className="rounded-3xl bg-[#0c0e18]/90 border border-white/10 p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-wider text-white/55">Local Vault</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/[0.07] text-[10px] font-mono text-white/70">
                    No Account Needed
                  </span>
                </div>
                <div className="text-4xl font-mono font-bold text-white">
                  $0 <span className="text-sm font-normal text-white/45">/ forever</span>
                </div>
                <p className="text-sm text-white/60">
                  100% private in your browser&apos;s IndexedDB. Works in airplane mode with zero servers and zero API keys.
                </p>
                <ul className="space-y-2.5 text-sm text-white/80 pt-3 border-t border-white/[0.08]">
                  <li>✓ Unlimited local people, briefs, promises &amp; notes</li>
                  <li>✓ 1-tap voice dictation &amp; receipt-backed Ask</li>
                  <li>✓ Full edit/archive controls &amp; Ambiguous Name Guard</li>
                  <li>✓ Encrypted AES-256-GCM `.exocortex` backup &amp; restore</li>
                  <li>✓ Free Cloud Trial (up to 50 cloud-synced notes)</li>
                </ul>
              </div>
              <button
                type="button"
                onClick={handleStartLocal}
                className="w-full py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-sm font-semibold text-white transition-colors"
              >
                Open Free Local Vault &rarr;
              </button>
            </div>

            <div className="rounded-3xl bg-gradient-to-b from-cyan-500/15 via-[#0c0e18] to-[#0c0e18] border border-cyan-400/45 p-7 flex flex-col justify-between space-y-6 shadow-[0_20px_70px_rgba(34,211,238,0.12)]">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-wider text-cyan-300">Exocortex Pro</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-cyan-400/20 border border-cyan-400/35 text-[10px] font-mono text-cyan-200">
                    Cancel Anytime
                  </span>
                </div>
                <div className="text-4xl font-mono font-bold text-white">
                  $29 <span className="text-sm font-normal text-white/50">/ month</span>
                </div>
                <p className="text-sm text-white/70">
                  For founders, coaches, consultants, and busy professionals syncing briefs across devices with automated pre-call delivery.
                </p>
                <ul className="space-y-2.5 text-sm text-white/90 pt-3 border-t border-white/10">
                  <li>✓ Everything in Local Vault</li>
                  <li>✓ Unlimited encrypted multi-device Cloud Sync (PWA)</li>
                  <li>✓ Read-only Google Calendar sync &amp; attendee matching</li>
                  <li>✓ Automated 15-minute Pre-Call Email Briefs</li>
                  <li>✓ Obsidian `.zip` export, MCP server &amp; Stripe Billing Portal</li>
                </ul>
              </div>
              <Link
                href="/auth/login"
                className="block text-center w-full py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#05060b] font-semibold text-sm transition-colors shadow-[0_0_30px_rgba(34,211,238,0.25)]"
              >
                Create Account &amp; Start Pro &rarr;
              </Link>
            </div>
          </div>
        </section>

        {/* FAQ ACCORDION */}
        <section className="max-w-3xl mx-auto space-y-5">
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-center">
            Straight answers before you start.
          </h2>
          <div className="space-y-2.5">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-2xl bg-[#0c0e18]/80 border border-white/[0.08] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left"
                    aria-expanded={isOpen}
                  >
                    <span className="text-sm font-medium text-white">{item.q}</span>
                    <span className="text-xs font-mono text-cyan-300 shrink-0">
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-sm text-white/65 leading-relaxed border-t border-white/[0.05] pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="rounded-3xl bg-[#0c0e18] border border-white/12 p-8 sm:p-12 text-center space-y-5">
          <h2 className="text-3xl sm:text-4xl font-serif font-bold">
            Try it on your next conversation — in 30 seconds.
          </h2>
          <p className="text-sm sm:text-base text-white/60 max-w-xl mx-auto">
            Zero credit card, zero account required to start locally. Your notes stay yours from second one.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleStartLocal}
              className="px-6 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#05060b] font-semibold text-sm transition-colors"
            >
              Launch Free Local Vault &rarr;
            </button>
            <Link
              href="/auth/login"
              className="px-5 py-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-sm font-medium text-white transition-colors"
            >
              Sign In with Email
            </Link>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 max-w-6xl mx-auto px-5 py-8 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4 text-xs text-white/45 font-mono">
        <span>Exocortex · Private Memory &amp; Receipt-Backed Briefs</span>
        <div className="flex flex-wrap items-center gap-5">
          <Link href="/brief" prefetch={false} className="hover:text-white transition-colors">Briefs</Link>
          <Link href="/explore" prefetch={false} className="hover:text-white transition-colors">3D Map (Labs)</Link>
          <Link href="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
          <Link href="/terms" className="hover:text-white transition-colors">Terms of Service</Link>
        </div>
      </footer>
    </div>
  );
}
