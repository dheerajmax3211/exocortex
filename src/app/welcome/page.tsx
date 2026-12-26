'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useTransform,
} from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  FileText,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
  Split,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { buildClientMeetingBriefs } from '@/lib/neuro-symbolic/meeting-brief';
import { ingestMemoryLocally, setStorageMode } from '@/lib/local-runtime/local-brain-client';

const MemoryConstellation3D = dynamic(
  () => import('@/components/welcome/MemoryConstellation3D'),
  { ssr: false }
);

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
    badge: 'Consulting',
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
    badge: 'Founders',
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
    badge: 'Teams',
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
    badge: 'Life',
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

const CHAPTERS = [
  {
    index: '01',
    label: 'Capture',
    title: 'Drop a 30-second thought.',
    subtitle: 'Speak or type after any conversation. Zero awkward bots joining your room.',
  },
  {
    index: '02',
    label: 'Isolate',
    title: 'Two Sarahs never mix.',
    subtitle: 'Same-first-name contacts stay sealed in separate vaults. Unclear notes wait for your click.',
  },
  {
    index: '03',
    label: 'Recall',
    title: 'Every line carries a receipt.',
    subtitle: 'What you last discussed, every open promise, and exact numeric shifts — linked to your words.',
  },
  {
    index: '04',
    label: 'Own',
    title: 'Offline-first. Zero lock-in.',
    subtitle: 'Runs on your device with no API key. AES-256 backups and 1-click full deletion anytime.',
  },
] as const;

const MICRO_FAQS = [
  {
    q: 'Does a bot join my Zoom or Google Meet calls?',
    a: 'Never. You capture a 30-second voice or text note after any call, hallway chat, doctor visit, or dinner.',
  },
  {
    q: 'Do I need an OpenAI or Claude API key?',
    a: 'No. Brief extraction, promise tracking, numeric deltas, and receipt-backed recall run deterministically offline with zero API keys.',
  },
  {
    q: 'Can I export everything or delete my account anytime?',
    a: 'Yes — JSON, Obsidian Markdown (.zip), or AES-256-GCM .exocortex vaults anytime, plus 1-click account wipe that cancels Stripe automatically.',
  },
];

const SPRING = { type: 'spring' as const, stiffness: 260, damping: 28 };

export default function WelcomeLandingPage() {
  const [walkthroughStep, setWalkthroughStep] = useState(0);
  const [inSandbox, setInSandbox] = useState(false);
  const [inHero, setInHero] = useState(true);
  const [activeScenarioId, setActiveScenarioId] = useState<DemoScenarioId>('client');
  const [customNote, setCustomNote] = useState('');
  const [pulseSignal, setPulseSignal] = useState(0);
  const [savingCustom, setSavingCustom] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [demoPromiseChecked, setDemoPromiseChecked] = useState(false);

  const walkthroughRef = useRef<HTMLDivElement>(null);
  const sandboxRef = useRef<HTMLDivElement>(null);

  // Scroll-linked choreography for the sticky 4-chapter walkthrough
  const { scrollYProgress: walkthroughProgress } = useScroll({
    target: walkthroughRef,
    offset: ['start start', 'end end'],
  });

  const { scrollY } = useScroll();
  const heroOpacity = useTransform(scrollY, [0, 420], [1, 0.15]);
  const heroY = useTransform(scrollY, [0, 420], [0, -48]);

  useMotionValueEvent(scrollY, 'change', (y) => {
    setInHero(y < 320);
    const sb = sandboxRef.current;
    if (sb) {
      const rect = sb.getBoundingClientRect();
      setInSandbox(rect.top < window.innerHeight * 0.65);
    }
  });

  useMotionValueEvent(walkthroughProgress, 'change', (p) => {
    const idx = Math.min(3, Math.max(0, Math.floor(p * 4)));
    setWalkthroughStep(idx);
  });

  // Compute active 3D WebGL constellation morph formation (0..4)
  const constellationStage = inSandbox ? 4 : inHero ? 0 : walkthroughStep + 1;

  const activeScenario = useMemo(
    () => DEMO_SCENARIOS.find((s) => s.id === activeScenarioId) || DEMO_SCENARIOS[0],
    [activeScenarioId]
  );

  // Real Exocortex brief engine running deterministically in-browser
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

  const jumpToChapter = (idx: number) => {
    setWalkthroughStep(idx);
    const el = walkthroughRef.current;
    if (!el) return;
    const top = el.offsetTop + (el.offsetHeight - window.innerHeight) * (idx / 3.99 + 0.02);
    window.scrollTo({ top, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#040507] text-[#f5f4f0] relative selection:bg-sky-300/25 overflow-x-clip">
      {/* Persistent Full-Viewport 3D WebGL Neural Memory Constellation */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <MemoryConstellation3D
          stage={constellationStage}
          pulseSignal={pulseSignal}
          className="w-full h-full opacity-90"
        />
        {/* Sculpted radial vignette so typography stays razor-sharp */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 65% at 50% 44%, rgba(4,5,7,0.18) 0%, rgba(4,5,7,0.68) 65%, rgba(4,5,7,0.96) 100%)',
          }}
        />
      </div>

      {/* Minimal Floating Top Navigation Bar */}
      <header className="fixed top-4 inset-x-0 z-50 px-4 pointer-events-none">
        <div className="max-w-5xl mx-auto h-13 px-4 rounded-full obsidian-glass flex items-center justify-between pointer-events-auto">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-300 opacity-60" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#f5f4f0]" />
            </span>
            <span className="font-mono text-[11px] tracking-[0.24em] uppercase text-[#f5f4f0] font-medium">
              Exocortex
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs text-white/55">
            <a href="#walkthrough" className="hover:text-white transition-colors">
              Walkthrough
            </a>
            <a href="#sandbox" className="hover:text-white transition-colors">
              Try Live
            </a>
            <a href="#pricing" className="hover:text-white transition-colors">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2 text-xs">
            <Link
              href="/auth/login"
              className="px-3 py-1.5 rounded-full text-white/70 hover:text-white transition-colors"
            >
              Sign In
            </Link>
            <button
              type="button"
              onClick={handleStartLocal}
              className="px-4 py-1.5 rounded-full bg-[#f5f4f0] text-[#040507] hover:bg-white font-medium transition-all shadow-[0_0_24px_rgba(245,244,240,0.2)]"
            >
              Start Free
            </button>
          </div>
        </div>
      </header>

      {/* ============================================================
          ACT 1 — CINEMATIC 100VH 3D HERO (MINIMAL, ZERO CLUTTER)
         ============================================================ */}
      <section className="relative z-10 min-h-screen flex flex-col items-center justify-center px-6 pt-20 pb-14 text-center">
        <motion.div
          style={{ opacity: heroOpacity, y: heroY }}
          className="max-w-4xl mx-auto flex flex-col items-center space-y-7"
        >
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full obsidian-glass text-[11px] font-mono tracking-wider text-white/75"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span>Zero bots</span>
            <span className="text-white/20">·</span>
            <span>Works offline</span>
            <span className="text-white/20">·</span>
            <span>Receipt-backed</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="font-serif text-[52px] sm:text-[74px] md:text-[92px] leading-[0.96] tracking-[-0.025em] text-[#f5f4f0] font-normal"
          >
            Remember every person,
            <br />
            <span className="italic bg-gradient-to-r from-[#f5f4f0] via-sky-200 to-emerald-200 bg-clip-text text-transparent">
              promise, and number.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="text-base sm:text-lg text-white/60 max-w-xl font-light leading-relaxed"
          >
            Private, receipt-backed briefs for work and everyday life — built from 30-second notes, never meeting bots.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-wrap items-center justify-center gap-3 pt-2"
          >
            <button
              type="button"
              onClick={handleStartLocal}
              className="group inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-[#f5f4f0] hover:bg-white text-[#040507] text-sm font-medium transition-all shadow-[0_0_45px_rgba(245,244,240,0.22)] hover:scale-[1.02]"
            >
              <span>Start Free Locally</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full obsidian-glass hover:bg-white/[0.08] text-sm text-white/85 hover:text-white transition-all"
            >
              <span>Sign In for Cloud Sync</span>
            </Link>
          </motion.div>
        </motion.div>

        {/* Minimal Scroll Prompt */}
        <motion.a
          href="#walkthrough"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8, duration: 0.8 }}
          className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 text-[10px] font-mono uppercase tracking-[0.22em] text-white/40 hover:text-white/75 transition-colors"
        >
          <span>Scroll walkthrough</span>
          <ChevronDown className="w-3.5 h-3.5 animate-bounce" />
        </motion.a>
      </section>

      {/* ============================================================
          ACT 2 — STICKY SCROLL-CHOREOGRAPHED 4-CHAPTER WALKTHROUGH
         ============================================================ */}
      <section id="walkthrough" ref={walkthroughRef} className="relative z-10 lg:h-[320vh]">
        <div className="lg:sticky lg:top-0 lg:h-screen flex items-center py-16 lg:py-0 px-5">
          <div className="max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left: Crisp Chapter Rail & Editorial Copy */}
            <div className="lg:col-span-5 space-y-6">
              {/* Clickable Chapter Progress Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {CHAPTERS.map((ch, idx) => {
                  const active = walkthroughStep === idx;
                  return (
                    <button
                      key={ch.index}
                      type="button"
                      onClick={() => jumpToChapter(idx)}
                      className={`relative px-3 py-1.5 rounded-full text-[11px] font-mono transition-colors ${
                        active ? 'text-[#040507]' : 'text-white/50 hover:text-white/85'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="walkthrough-pill"
                          transition={SPRING}
                          className="absolute inset-0 rounded-full bg-[#f5f4f0]"
                        />
                      )}
                      <span className="relative z-10">
                        {ch.index} {ch.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Animated Chapter Headline */}
              <div className="min-h-[150px] flex flex-col justify-center">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={walkthroughStep}
                    initial={{ opacity: 0, y: 18, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -14, filter: 'blur(6px)' }}
                    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-3"
                  >
                    <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-sky-300/85">
                      Chapter {CHAPTERS[walkthroughStep].index} · {CHAPTERS[walkthroughStep].label}
                    </div>
                    <h2 className="font-serif text-4xl sm:text-5xl leading-[1.02] tracking-[-0.02em] text-[#f5f4f0] font-normal">
                      {CHAPTERS[walkthroughStep].title}
                    </h2>
                    <p className="text-sm sm:text-base text-white/60 leading-relaxed max-w-md font-light">
                      {CHAPTERS[walkthroughStep].subtitle}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Subtle Vertical Progress Indicator */}
              <div className="hidden lg:flex items-center gap-3 pt-2">
                <div className="h-[2px] w-40 rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    className="h-full bg-gradient-to-r from-sky-300 to-emerald-300"
                    animate={{ width: `${((walkthroughStep + 1) / 4) * 100}%` }}
                    transition={SPRING}
                  />
                </div>
                <span className="font-mono text-[10px] text-white/40">
                  {walkthroughStep + 1} / 4
                </span>
              </div>
            </div>

            {/* Right: Morphing Glass Instrument Stage */}
            <div className="lg:col-span-7">
              <div className="rounded-[28px] obsidian-glass specular-top p-6 sm:p-8 min-h-[380px] sm:min-h-[420px] flex flex-col justify-between relative overflow-hidden">
                <AnimatePresence mode="wait">
                  {/* STAGE 0 — 30-Second Capture */}
                  {walkthroughStep === 0 && (
                    <motion.div
                      key="stage-capture"
                      initial={{ opacity: 0, y: 20, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -16, scale: 0.98 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-6 my-auto"
                    >
                      <div className="flex items-center justify-between">
                        <div className="inline-flex items-center gap-2 text-xs font-mono text-sky-300">
                          <Mic className="w-3.5 h-3.5" />
                          <span>VOICE OR TEXT · 28 SECONDS</span>
                        </div>
                        <div className="flex items-center gap-1 h-5">
                          {[0.4, 0.9, 0.6, 1, 0.5, 0.85, 0.45, 0.75, 0.35].map((h, i) => (
                            <span
                              key={i}
                              style={{
                                height: `${h * 18}px`,
                                animationDelay: `${i * 0.11}s`,
                              }}
                              className="w-[2.5px] rounded-full bg-sky-300/80 animate-waveform"
                            />
                          ))}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-black/45 border border-white/[0.08] p-5 font-serif text-xl sm:text-2xl leading-relaxed text-white/90">
                        &ldquo;Sync with{' '}
                        <span className="px-2 py-0.5 rounded-lg bg-sky-400/15 text-sky-200 font-sans text-base sm:text-lg font-medium">
                          Sarah Chen
                        </span>
                        . ARR jumped to{' '}
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-400/15 text-emerald-200 font-sans text-base sm:text-lg font-medium">
                          $62k
                        </span>
                        , team is 11. Next call{' '}
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-400/15 text-indigo-200 font-sans text-base sm:text-lg font-medium">
                          in 2 days
                        </span>{' '}
                        — I&apos;ll{' '}
                        <span className="px-2 py-0.5 rounded-lg bg-amber-400/15 text-amber-200 font-sans text-base sm:text-lg font-medium">
                          review her VP Eng scorecard
                        </span>
                        .&rdquo;
                      </div>

                      <div className="grid grid-cols-3 gap-2.5 font-mono text-[11px]">
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                          <div className="text-white/40 text-[10px]">PERSON</div>
                          <div className="text-sky-200 mt-1">Sarah Chen</div>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                          <div className="text-white/40 text-[10px]">METRIC</div>
                          <div className="text-emerald-200 mt-1">$62k ARR</div>
                        </div>
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                          <div className="text-white/40 text-[10px]">PROMISE</div>
                          <div className="text-amber-200 mt-1 truncate">VP Eng scorecard</div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {/* STAGE 1 — Confidentiality Isolation (Zero Mixing) */}
                  {walkthroughStep === 1 && (
                    <motion.div
                      key="stage-isolate"
                      initial={{ opacity: 0, y: 20, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -16, scale: 0.98 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-5 my-auto"
                    >
                      <div className="flex items-center justify-between text-xs font-mono text-white/60">
                        <span className="inline-flex items-center gap-2 text-amber-200">
                          <Split className="w-3.5 h-3.5" />
                          <span>CONFIDENTIALITY GUARD</span>
                        </span>
                        <span className="text-[10px] text-white/40">0% CROSS-CONTAMINATION</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <motion.div
                          initial={{ x: 14, opacity: 0 }}
                          animate={{ x: 0, opacity: 1 }}
                          transition={{ delay: 0.1, ...SPRING }}
                          className="rounded-2xl bg-sky-400/[0.06] border border-sky-300/25 p-4 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-serif text-xl text-white">Sarah Chen</span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-400/15 text-sky-200">
                              CLIENT
                            </span>
                          </div>
                          <p className="text-xs text-white/65 leading-relaxed">
                            &ldquo;Confidential Series B term sheet at $40M valuation.&rdquo;
                          </p>
                        </motion.div>

                        <motion.div
                          initial={{ x: -14, opacity: 0 }}
                          animate={{ x: 0, opacity: 1 }}
                          transition={{ delay: 0.1, ...SPRING }}
                          className="rounded-2xl bg-indigo-400/[0.06] border border-indigo-300/25 p-4 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-serif text-xl text-white">Sarah Miller</span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-400/15 text-indigo-200">
                              WORK
                            </span>
                          </div>
                          <p className="text-xs text-white/65 leading-relaxed">
                            &ldquo;Design team Q1 hiring budget is $210k.&rdquo;
                          </p>
                        </motion.div>
                      </div>

                      <motion.div
                        initial={{ y: 10, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{ delay: 0.2, ...SPRING }}
                        className="rounded-2xl bg-amber-400/[0.07] border border-amber-300/30 p-4 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-amber-200">
                            Needs Review · Ambiguous &ldquo;Sarah&rdquo;
                          </div>
                          <div className="text-xs text-white/85 mt-1">
                            &ldquo;Spoke to Sarah about board prep.&rdquo;
                          </div>
                        </div>
                        <div className="flex gap-1.5 text-[11px] font-mono">
                          <span className="px-2.5 py-1 rounded-lg bg-white/10 text-white">
                            → Sarah Chen
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-white/10 text-white">
                            → Sarah Miller
                          </span>
                        </div>
                      </motion.div>
                    </motion.div>
                  )}

                  {/* STAGE 2 — Receipt-Backed Brief */}
                  {walkthroughStep === 2 && (
                    <motion.div
                      key="stage-brief"
                      initial={{ opacity: 0, y: 20, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -16, scale: 0.98 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-4 my-auto"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="font-serif text-3xl text-white">Sarah Chen</h3>
                          <div className="text-xs text-white/50">Founder, Northstar AI</div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-400/15 border border-emerald-300/30 text-[10px] font-mono text-emerald-200">
                          In 2 days · Dec 28
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-2xl bg-emerald-400/[0.07] border border-emerald-300/20 p-3.5">
                          <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300">
                            <span>ARR</span>
                            <span>+38%</span>
                          </div>
                          <div className="text-base font-medium text-white mt-1">
                            $45k <span className="text-white/35">→</span> $62k
                          </div>
                        </div>
                        <div className="rounded-2xl bg-emerald-400/[0.07] border border-emerald-300/20 p-3.5">
                          <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300">
                            <span>TEAM</span>
                            <span>+3</span>
                          </div>
                          <div className="text-base font-medium text-white mt-1">
                            8 <span className="text-white/35">→</span> 11 people
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDemoPromiseChecked((v) => !v)}
                        className="w-full text-left rounded-2xl bg-amber-400/[0.07] border border-amber-300/25 hover:border-amber-300/50 p-3.5 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${
                              demoPromiseChecked
                                ? 'bg-emerald-400 border-emerald-400 text-black'
                                : 'border-amber-300/60'
                            }`}
                          >
                            {demoPromiseChecked && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span
                            className={`text-xs sm:text-sm ${
                              demoPromiseChecked ? 'line-through text-white/45' : 'text-white/90'
                            }`}
                          >
                            Review VP Engineering scorecard before call
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-amber-200/80 shrink-0">
                          {demoPromiseChecked ? 'DONE' : 'TAP TO CHECK'}
                        </span>
                      </button>

                      {/* Glowing Receipt Trace */}
                      <div className="pl-4 border-l border-sky-300/40 space-y-1">
                        <div className="text-[10px] font-mono text-sky-300/80 flex items-center gap-1.5">
                          <FileText className="w-3 h-3" />
                          <span>VERBATIM RECEIPT · 2026-12-23</span>
                        </div>
                        <p className="text-xs text-white/55 italic">
                          &ldquo;ARR grew to $62k, team size is 11, runway is 14 months. Next call with Sarah Chen in 2 days…&rdquo;
                        </p>
                      </div>
                    </motion.div>
                  )}

                  {/* STAGE 3 — Private by Design */}
                  {walkthroughStep === 3 && (
                    <motion.div
                      key="stage-vault"
                      initial={{ opacity: 0, y: 20, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -16, scale: 0.98 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className="grid grid-cols-2 gap-3.5 my-auto"
                    >
                      {[
                        {
                          icon: WifiOff,
                          title: '100% Offline Vault',
                          sub: 'IndexedDB PWA · No account needed',
                          tone: 'text-sky-300',
                        },
                        {
                          icon: Lock,
                          title: 'AES-256-GCM',
                          sub: 'Encrypted backups & OAuth tokens',
                          tone: 'text-emerald-300',
                        },
                        {
                          icon: ShieldCheck,
                          title: 'Strict Tenant RLS',
                          sub: 'Zero shared rows · Zero training',
                          tone: 'text-indigo-300',
                        },
                        {
                          icon: Trash2,
                          title: '1-Click Full Exit',
                          sub: 'Export .zip or wipe & cancel Stripe',
                          tone: 'text-amber-300',
                        },
                      ].map((item, i) => {
                        const Icon = item.icon;
                        return (
                          <motion.div
                            key={item.title}
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: i * 0.06, ...SPRING }}
                            className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 sm:p-5 space-y-2.5"
                          >
                            <Icon className={`w-5 h-5 ${item.tone}`} />
                            <div className="font-medium text-sm text-white">{item.title}</div>
                            <div className="text-xs text-white/50 leading-snug">{item.sub}</div>
                          </motion.div>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          ACT 3 — COMPACT INTERACTIVE LIVE ENGINE STAGE
         ============================================================ */}
      <section id="sandbox" ref={sandboxRef} className="relative z-10 py-24 sm:py-32 px-5">
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="text-center space-y-3">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.22em] text-sky-300/90">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Live Engine · Running in Your Browser</span>
            </div>
            <h2 className="font-serif text-4xl sm:text-5xl tracking-[-0.02em] text-[#f5f4f0] font-normal">
              Type a note. Watch the brief update.
            </h2>
          </div>

          <div className="rounded-[28px] obsidian-glass specular-top overflow-hidden">
            {/* Persona Tabs */}
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-white/[0.02]">
              <div className="flex flex-wrap gap-1.5">
                {DEMO_SCENARIOS.map((sc) => {
                  const active = activeScenarioId === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => {
                        setActiveScenarioId(sc.id);
                        setCustomNote('');
                        setPulseSignal((n) => n + 1);
                      }}
                      className={`relative px-3 py-1.5 rounded-full text-xs font-mono transition-colors ${
                        active ? 'text-[#040507]' : 'text-white/55 hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="sandbox-tab-pill"
                          transition={SPRING}
                          className="absolute inset-0 rounded-full bg-[#f5f4f0]"
                        />
                      )}
                      <span className="relative z-10">{sc.tabLabel}</span>
                    </button>
                  );
                })}
              </div>
              <span className="text-[10px] font-mono text-white/40 uppercase tracking-wider">
                Zero API Calls
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
              {/* Input Column */}
              <div className="md:col-span-5 p-5 sm:p-6 space-y-3 bg-black/25">
                <div className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                  Source Notes
                </div>
                <div className="space-y-2">
                  {activeScenario.notes.map((n) => (
                    <div
                      key={n.id}
                      className="text-xs text-white/65 bg-white/[0.025] border border-white/[0.06] rounded-xl p-3 leading-relaxed"
                    >
                      <span className="font-mono text-[10px] text-sky-300/80 block mb-1">
                        {n.date}
                      </span>
                      {n.text}
                    </div>
                  ))}
                </div>
                <input
                  type="text"
                  value={customNote}
                  onChange={(e) => {
                    setCustomNote(e.target.value);
                    setPulseSignal((n) => n + 1);
                  }}
                  placeholder="Try adding a live note here (e.g. 'ARR now $78k. I will send the deck Friday.')"
                  className="w-full rounded-xl bg-black/60 border border-sky-300/30 focus:border-sky-300/70 focus:outline-none px-3.5 py-2.5 text-xs text-white placeholder:text-white/35 transition-colors"
                />
              </div>

              {/* Live Extracted Brief Column */}
              <div className="md:col-span-7 p-5 sm:p-6 flex flex-col justify-between space-y-5">
                {liveBrief && (
                  <>
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-serif text-3xl text-white leading-none">
                            {liveBrief.clientName}
                          </h3>
                          {liveBrief.roleOrOrg && (
                            <div className="text-xs text-white/50 mt-1">{liveBrief.roleOrOrg}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {liveBrief.nextMeeting && (
                            <span className="px-2.5 py-1 rounded-full bg-sky-400/15 border border-sky-300/30 text-[10px] font-mono text-sky-200">
                              {liveBrief.nextMeeting.countdownLabel}
                            </span>
                          )}
                          <span className="px-2.5 py-1 rounded-full bg-white/[0.06] text-[10px] font-mono text-white/65">
                            {liveBrief.totalNotes} receipts
                          </span>
                        </div>
                      </div>

                      {liveBrief.whatChanged.length > 0 && (
                        <div className="grid grid-cols-2 gap-2.5">
                          {liveBrief.whatChanged.slice(0, 4).map((c, i) => (
                            <motion.div
                              layout
                              key={`${c.metric}-${c.latestValue}-${i}`}
                              className="rounded-xl bg-emerald-400/[0.07] border border-emerald-300/20 px-3 py-2.5"
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300">
                                <span className="truncate">{c.metric}</span>
                                {c.deltaLabel && <span>{c.deltaLabel}</span>}
                              </div>
                              <div className="text-xs font-medium text-white mt-0.5">
                                {c.previousValue} → {c.latestValue}
                              </div>
                            </motion.div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-amber-200/85">
                          Open Promises ({liveBrief.openPromises.length})
                          {liveBrief.resolvedPromises.length > 0 && (
                            <span className="text-white/35 ml-2">
                              · {liveBrief.resolvedPromises.length} auto-cleared
                            </span>
                          )}
                        </div>
                        {liveBrief.openPromises.length === 0 ? (
                          <div className="text-xs text-white/45">All promises cleared.</div>
                        ) : (
                          liveBrief.openPromises.slice(0, 3).map((p) => (
                            <div
                              key={p.id}
                              className="rounded-xl bg-amber-400/[0.06] border border-amber-300/20 px-3 py-2 text-xs text-white/85 flex items-center justify-between gap-2"
                            >
                              <span className="truncate">{p.text}</span>
                              <span className="text-[10px] font-mono text-white/40 shrink-0">
                                {p.date}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
                      <span className="text-[11px] text-white/40 font-mono">
                        Deterministic · On-device
                      </span>
                      <button
                        type="button"
                        onClick={handleSaveSandboxToVault}
                        disabled={savingCustom}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#f5f4f0] hover:bg-white text-[#040507] text-xs font-medium transition-colors"
                      >
                        <span>{savingCustom ? 'Opening…' : 'Open in Local Vault'}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          ACT 4 — MINIMAL PRICING & COMPACT 3-QUESTION TRUST FAQ
         ============================================================ */}
      <section id="pricing" className="relative z-10 py-24 px-5">
        <div className="max-w-4xl mx-auto space-y-14">
          <div className="text-center space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-[0.22em] text-white/45">
              Pricing
            </div>
            <h2 className="font-serif text-4xl sm:text-5xl tracking-[-0.02em] text-[#f5f4f0] font-normal">
              Free on your device. Pro when you sync.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Local Vault */}
            <div className="rounded-[26px] obsidian-glass p-7 flex flex-col justify-between space-y-7">
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-white/55 uppercase tracking-wider">Local Vault</span>
                  <span className="text-white/40">No account</span>
                </div>
                <div className="font-serif text-5xl text-[#f5f4f0]">
                  $0 <span className="font-sans text-sm text-white/40">/ forever</span>
                </div>
                <ul className="space-y-2.5 text-sm text-white/75 pt-4 border-t border-white/[0.08]">
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Unlimited local briefs, promises &amp; receipts</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Ambiguous Name Guard &amp; 1-tap voice capture</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>AES-256-GCM encrypted backup &amp; restore</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Free Cloud Trial (up to 50 synced notes)</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={handleStartLocal}
                className="w-full py-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-sm font-medium text-white transition-colors"
              >
                Start Free Locally
              </button>
            </div>

            {/* Pro */}
            <div className="rounded-[26px] obsidian-glass specular-top border-sky-300/30 p-7 flex flex-col justify-between space-y-7 relative overflow-hidden">
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-sky-300 uppercase tracking-wider">Exocortex Pro</span>
                  <span className="text-white/50">Cancel anytime</span>
                </div>
                <div className="font-serif text-5xl text-[#f5f4f0]">
                  $29 <span className="font-sans text-sm text-white/45">/ month</span>
                </div>
                <ul className="space-y-2.5 text-sm text-white/85 pt-4 border-t border-white/[0.08]">
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-sky-300 shrink-0" />
                    <span>Unlimited encrypted multi-device Cloud Sync</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-sky-300 shrink-0" />
                    <span>Read-only Google Calendar attendee matching</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-sky-300 shrink-0" />
                    <span>Automated 15-minute Pre-Call Email Briefs</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-sky-300 shrink-0" />
                    <span>Obsidian .zip export, MCP &amp; Stripe Portal</span>
                  </li>
                </ul>
              </div>
              <Link
                href="/auth/login"
                className="block text-center w-full py-3 rounded-full bg-[#f5f4f0] hover:bg-white text-[#040507] text-sm font-medium transition-all shadow-[0_0_32px_rgba(245,244,240,0.18)]"
              >
                Create Account &amp; Go Pro
              </Link>
            </div>
          </div>

          {/* Compact 3-Question Hairline FAQ */}
          <div className="max-w-2xl mx-auto divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {MICRO_FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left text-sm text-white/85 hover:text-white transition-colors"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-white/40 transition-transform duration-300 shrink-0 ${
                        isOpen ? 'rotate-180 text-white' : ''
                      }`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <p className="pb-4 text-sm text-white/55 leading-relaxed">{item.a}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Clean Minimal Hairline Footer */}
      <footer className="relative z-10 max-w-5xl mx-auto px-5 py-10 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4 text-xs font-mono text-white/40">
        <span>EXOCORTEX</span>
        <div className="flex flex-wrap items-center gap-6">
          <Link href="/brief" prefetch={false} className="hover:text-white transition-colors">
            Briefs
          </Link>
          <Link href="/explore" prefetch={false} className="hover:text-white transition-colors">
            3D Map
          </Link>
          <Link href="/privacy" className="hover:text-white transition-colors">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-white transition-colors">
            Terms
          </Link>
        </div>
      </footer>
    </div>
  );
}
