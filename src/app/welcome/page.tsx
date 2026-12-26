'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  FileText,
  Lock,
  Mic,
  Search,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { buildClientMeetingBriefs } from '@/lib/neuro-symbolic/meeting-brief';
import { ingestMemoryLocally, setStorageMode } from '@/lib/local-runtime/local-brain-client';

const MemoryConstellation3D = dynamic(
  () => import('@/components/welcome/MemoryConstellation3D'),
  { ssr: false }
);

const CAPTURE_SENTENCE =
  'Coffee with Sarah Chen. Revenue hit $62k. Next call Thursday — I promised to send the hiring plan.';
const ASK_QUESTION = 'What did I promise Sarah before Thursday?';

const WALKTHROUGH_BEATS = [
  { id: 'start', label: 'Start', stop: 0.0 },
  { id: 'note', label: 'Note', stop: 0.295 },
  { id: 'separate', label: 'Separate', stop: 0.48 },
  { id: 'brief', label: 'Brief', stop: 0.68 },
  { id: 'ask', label: 'Ask', stop: 0.85 },
  { id: 'ready', label: 'Go', stop: 0.96 },
] as const;

type DemoScenarioId = 'client' | 'founder' | 'team' | 'personal';

const DEMO_SCENARIOS: Array<{
  id: DemoScenarioId;
  tabLabel: string;
  notes: Array<{ id: string; date: string; text: string }>;
}> = [
  {
    id: 'client',
    tabLabel: 'Client Call',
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

export default function WelcomeLandingPage() {
  const stageTrackRef = useRef<HTMLDivElement>(null);

  // Continuous 0 → 1 progress across the 560vh pinned walkthrough stage
  const { scrollYProgress } = useScroll({
    target: stageTrackRef,
    offset: ['start start', 'end end'],
  });

  // Silky spring-damped scroll progress so even mouse-wheel ticks scrub like butter!
  const smooth = useSpring(scrollYProgress, {
    stiffness: 95,
    damping: 24,
    mass: 0.22,
  });

  // Live reactive text/counter states derived smoothly from scroll progress
  const [typedCaptureCount, setTypedCaptureCount] = useState(0);
  const [liveRevenueK, setLiveRevenueK] = useState(45);
  const [typedAskCount, setTypedAskCount] = useState(0);
  const [activeBeatIdx, setActiveBeatIdx] = useState(0);
  const [inWalkthrough, setInWalkthrough] = useState(true);

  // Compact Try-Live Sandbox state (below walkthrough)
  const [activeScenarioId, setActiveScenarioId] = useState<DemoScenarioId>('client');
  const [customNote, setCustomNote] = useState('');
  const [pulseSignal, setPulseSignal] = useState(0);
  const [savingCustom, setSavingCustom] = useState(false);

  useMotionValueEvent(smooth, 'change', (p) => {
    // 1. Scrubbed character typewriter for Scene 2 Capture (0.16 → 0.255)
    const capT = Math.max(0, Math.min(1, (p - 0.16) / 0.095));
    const nextCapCount = Math.round(capT * CAPTURE_SENTENCE.length);
    setTypedCaptureCount((prev) => (prev === nextCapCount ? prev : nextCapCount));

    // 2. Scrubbed revenue counter for Scene 4 Brief (0.55 → 0.635): $45k → $62k
    const revT = Math.max(0, Math.min(1, (p - 0.55) / 0.085));
    const nextRev = Math.round(45 + revT * 17);
    setLiveRevenueK((prev) => (prev === nextRev ? prev : nextRev));

    // 3. Scrubbed Ask typewriter for Scene 5 (0.735 → 0.79)
    const askT = Math.max(0, Math.min(1, (p - 0.735) / 0.055));
    const nextAskCount = Math.round(askT * ASK_QUESTION.length);
    setTypedAskCount((prev) => (prev === nextAskCount ? prev : nextAskCount));

    // 4. Active HUD indicator
    let beat = 0;
    if (p >= 0.89) beat = 5;
    else if (p >= 0.72) beat = 4;
    else if (p >= 0.53) beat = 3;
    else if (p >= 0.34) beat = 2;
    else if (p >= 0.15) beat = 1;
    setActiveBeatIdx((prev) => (prev === beat ? prev : beat));
    setInWalkthrough(p < 0.995);
  });

  // =========================================================================
  // CONTINUOUS SCROLL-SCRUBBED TRANSFORMS (Every pixel animates live!)
  // =========================================================================

  // Progress bar fill (0% → 100%)
  const progressScaleX = useTransform(smooth, [0, 1], [0, 1]);

  // SCENE 1 — Hero + Scattered Everyday Thoughts Pulled Into Memory (0.00 → 0.16)
  const heroOpacity = useTransform(smooth, [0, 0.085, 0.145], [1, 0.95, 0]);
  const heroScale = useTransform(smooth, [0, 0.145], [1, 0.88]);
  const heroY = useTransform(smooth, [0, 0.145], [0, -70]);
  const scrollHintOpacity = useTransform(smooth, [0, 0.04], [1, 0]);

  // 4 floating everyday chaos thoughts converging inward as you start scrolling!
  const chaosOpacity = useTransform(smooth, [0.025, 0.075, 0.135, 0.175], [0, 1, 0.9, 0]);
  const chaosTopLeftX = useTransform(smooth, [0.03, 0.17], [-140, 0]);
  const chaosTopLeftY = useTransform(smooth, [0.03, 0.17], [-95, 0]);
  const chaosTopRightX = useTransform(smooth, [0.03, 0.17], [140, 0]);
  const chaosTopRightY = useTransform(smooth, [0.03, 0.17], [-85, 0]);
  const chaosBotLeftX = useTransform(smooth, [0.03, 0.17], [-130, 0]);
  const chaosBotLeftY = useTransform(smooth, [0.03, 0.17], [95, 0]);
  const chaosBotRightX = useTransform(smooth, [0.03, 0.17], [130, 0]);
  const chaosBotRightY = useTransform(smooth, [0.03, 0.17], [85, 0]);
  const chaosScale = useTransform(smooth, [0.03, 0.11, 0.175], [0.85, 1, 0.35]);

  // SCENE 2 — Step 1: Drop a 30-Second Note (0.14 → 0.35)
  const s2Opacity = useTransform(smooth, [0.14, 0.175, 0.31, 0.35], [0, 1, 1, 0]);
  const s2Y = useTransform(smooth, [0.14, 0.185, 0.31, 0.35], [64, 0, 0, -56]);
  const s2CardRotateX = useTransform(smooth, [0.14, 0.22, 0.35], [16, 0, -10]);
  const s2CardScale = useTransform(smooth, [0.14, 0.195, 0.31, 0.35], [0.88, 1, 1, 0.92]);
  const s2BeamLength = useTransform(smooth, [0.245, 0.295], [0, 1]);
  const s2Chip1Opacity = useTransform(smooth, [0.25, 0.285], [0, 1]);
  const s2Chip1Y = useTransform(smooth, [0.25, 0.285], [24, 0]);
  const s2Chip2Opacity = useTransform(smooth, [0.268, 0.302], [0, 1]);
  const s2Chip2Y = useTransform(smooth, [0.268, 0.302], [24, 0]);
  const s2Chip3Opacity = useTransform(smooth, [0.285, 0.318], [0, 1]);
  const s2Chip3Y = useTransform(smooth, [0.285, 0.318], [24, 0]);

  // SCENE 3 — Step 2: Every Person Stays Separate (0.33 → 0.54)
  const s3Opacity = useTransform(smooth, [0.33, 0.37, 0.50, 0.54], [0, 1, 1, 0]);
  const s3Y = useTransform(smooth, [0.33, 0.375, 0.50, 0.54], [54, 0, 0, -50]);
  // Two cards physically slide apart left & right as you scroll!
  const sarahLeftX = useTransform(smooth, [0.36, 0.46], [28, -14]);
  const sarahRightX = useTransform(smooth, [0.36, 0.46], [-28, 14]);
  const sarahLeftRotate = useTransform(smooth, [0.36, 0.46], [0, -2.5]);
  const sarahRightRotate = useTransform(smooth, [0.36, 0.46], [0, 2.5]);
  const ambigOpacity = useTransform(smooth, [0.42, 0.475], [0, 1]);
  const ambigY = useTransform(smooth, [0.42, 0.475], [36, 0]);
  const ambigScale = useTransform(smooth, [0.42, 0.475], [0.9, 1]);

  // SCENE 4 — Step 3: Walk In Prepared With Receipts (0.52 → 0.73)
  const s4Opacity = useTransform(smooth, [0.52, 0.56, 0.69, 0.73], [0, 1, 1, 0]);
  const s4Y = useTransform(smooth, [0.52, 0.565, 0.69, 0.73], [56, 0, 0, -52]);
  const s4CardRotateX = useTransform(smooth, [0.52, 0.60, 0.73], [12, 0, -8]);
  const s4BadgeScale = useTransform(smooth, [0.59, 0.635], [0.65, 1]);
  const s4BadgeOpacity = useTransform(smooth, [0.59, 0.635], [0, 1]);
  const s4CheckPath = useTransform(smooth, [0.585, 0.64], [0, 1]);
  const s4ReceiptLine = useTransform(smooth, [0.615, 0.675], [0, 1]);
  const s4ReceiptOpacity = useTransform(smooth, [0.635, 0.685], [0, 1]);
  const s4ReceiptY = useTransform(smooth, [0.635, 0.685], [18, 0]);

  // SCENE 5 — Step 4: Ask Anything, Even Offline (0.71 → 0.89)
  const s5Opacity = useTransform(smooth, [0.71, 0.745, 0.855, 0.89], [0, 1, 1, 0]);
  const s5Y = useTransform(smooth, [0.71, 0.75, 0.855, 0.89], [52, 0, 0, -48]);
  const s5AnswerOpacity = useTransform(smooth, [0.775, 0.815], [0, 1]);
  const s5AnswerY = useTransform(smooth, [0.775, 0.815], [22, 0]);
  const s5Pill1Opacity = useTransform(smooth, [0.795, 0.825], [0, 1]);
  const s5Pill2Opacity = useTransform(smooth, [0.81, 0.84], [0, 1]);
  const s5Pill3Opacity = useTransform(smooth, [0.825, 0.855], [0, 1]);

  // SCENE 6 — Finale: Full Bloom 3D Brain + Effortless Start (0.87 → 1.00)
  const s6Opacity = useTransform(smooth, [0.875, 0.93], [0, 1]);
  const s6Scale = useTransform(smooth, [0.875, 0.945], [0.9, 1]);
  const s6Y = useTransform(smooth, [0.875, 0.945], [40, 0]);

  // Live Sandbox Brief computation
  const activeScenario = useMemo(
    () => DEMO_SCENARIOS.find((s) => s.id === activeScenarioId) || DEMO_SCENARIOS[0],
    [activeScenarioId]
  );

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

  const scrollToBeat = (stop: number) => {
    const el = stageTrackRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.offsetHeight - window.innerHeight);
    window.scrollTo({
      top: el.offsetTop + maxScroll * stop,
      behavior: 'smooth',
    });
  };

  const typedCapture = CAPTURE_SENTENCE.slice(0, typedCaptureCount);
  const typedAsk = ASK_QUESTION.slice(0, typedAskCount);

  return (
    <div className="min-h-screen bg-[#040507] text-[#f5f4f0] relative selection:bg-sky-300/25 overflow-x-clip">
      {/* Persistent Full-Viewport 3D WebGL Neural Constellation scrubbed continuously at 60fps */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <MemoryConstellation3D
          scrollProgress={smooth}
          pulseSignal={pulseSignal}
          className="w-full h-full opacity-95"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 65% at 50% 48%, rgba(4,5,7,0.12) 0%, rgba(4,5,7,0.62) 66%, rgba(4,5,7,0.95) 100%)',
          }}
        />
      </div>

      {/* Minimal Floating Top Navigation Bar */}
      <header className="fixed top-4 inset-x-0 z-50 px-4 pointer-events-none">
        <div className="max-w-5xl mx-auto h-12 px-4 rounded-full obsidian-glass flex items-center justify-between pointer-events-auto">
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
            <button
              type="button"
              onClick={() => scrollToBeat(0.23)}
              className="hover:text-white transition-colors"
            >
              How it works
            </button>
            <a href="#try" className="hover:text-white transition-colors">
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
              className="px-4 py-1.5 rounded-full bg-[#f5f4f0] text-[#040507] hover:bg-white font-medium transition-all"
            >
              Start Free
            </button>
          </div>
        </div>
      </header>

      {/* =====================================================================
          THE 560VH CONTINUOUS SCROLL-TO-ANIMATE CINEMATIC WALKTHROUGH
          Every single pixel scrolled morphs the 3D brain + types + splits +
          counts + draws SVG paths in real time (forward AND in reverse!).
         ===================================================================== */}
      <section ref={stageTrackRef} className="relative z-10 h-[560vh]">
        <div className="sticky top-0 h-screen w-full overflow-hidden flex items-center justify-center px-5">
          {/* ---------------------------------------------------------------
              SCENE 1 (0.00 → 0.16): HERO + SCATTERED THOUGHTS PULLED IN
             --------------------------------------------------------------- */}
          <motion.div
            style={{
              opacity: heroOpacity,
              scale: heroScale,
              y: heroY,
              pointerEvents: activeBeatIdx === 0 ? 'auto' : 'none',
            }}
            className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center"
          >
            <div className="max-w-4xl mx-auto flex flex-col items-center space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full obsidian-glass text-[11px] font-mono tracking-wider text-white/75">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>Your private second memory</span>
              </div>

              <h1 className="font-serif text-[50px] sm:text-[74px] md:text-[92px] leading-[0.95] tracking-[-0.025em] text-[#f5f4f0] font-normal">
                Remember every person,
                <br />
                <span className="italic bg-gradient-to-r from-[#f5f4f0] via-sky-200 to-emerald-200 bg-clip-text text-transparent">
                  promise, and number.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-white/60 max-w-lg font-light leading-relaxed">
                No bots on your calls. Works offline. Scroll down to watch how it works in 15 seconds.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleStartLocal}
                  className="group inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-[#f5f4f0] hover:bg-white text-[#040507] text-sm font-medium transition-all shadow-[0_0_45px_rgba(245,244,240,0.22)]"
                >
                  <span>Start Free Locally</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToBeat(0.23)}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full obsidian-glass hover:bg-white/[0.08] text-sm text-white/85 hover:text-white transition-all"
                >
                  <span>Watch Walkthrough</span>
                  <ArrowDown className="w-4 h-4" />
                </button>
              </div>
            </div>

            <motion.div
              style={{ opacity: scrollHintOpacity }}
              className="absolute bottom-20 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.24em] text-white/45"
            >
              <span>Scroll to animate</span>
              <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
            </motion.div>
          </motion.div>

          {/* 4 Everyday Forgotten Thoughts Pulled Into the 3D Core on Initial Scroll */}
          <motion.div
            style={{ opacity: chaosOpacity, scale: chaosScale }}
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <motion.div
              style={{ x: chaosTopLeftX, y: chaosTopLeftY }}
              className="absolute px-4 py-2 rounded-full obsidian-glass text-xs text-white/80 whitespace-nowrap"
            >
              &ldquo;Wait — what did Sarah say last month?&rdquo;
            </motion.div>
            <motion.div
              style={{ x: chaosTopRightX, y: chaosTopRightY }}
              className="absolute px-4 py-2 rounded-full obsidian-glass text-xs text-amber-200/90 whitespace-nowrap"
            >
              &ldquo;Did I promise Raj that intro?&rdquo;
            </motion.div>
            <motion.div
              style={{ x: chaosBotLeftX, y: chaosBotLeftY }}
              className="hidden sm:block absolute px-4 py-2 rounded-full obsidian-glass text-xs text-emerald-200/90 whitespace-nowrap"
            >
              &ldquo;What was my weight two weeks ago?&rdquo;
            </motion.div>
            <motion.div
              style={{ x: chaosBotRightX, y: chaosBotRightY }}
              className="hidden sm:block absolute px-4 py-2 rounded-full obsidian-glass text-xs text-sky-200/90 whitespace-nowrap"
            >
              &ldquo;When is Dr. Mehta&apos;s follow-up?&rdquo;
            </motion.div>
          </motion.div>

          {/* ---------------------------------------------------------------
              SCENE 2 (0.14 → 0.35): STEP 1 — DROP A 30-SECOND NOTE
              Scroll literally types out the messy thought & extracts 3 chips!
             --------------------------------------------------------------- */}
          <motion.div
            style={{
              opacity: s2Opacity,
              y: s2Y,
              pointerEvents: activeBeatIdx === 1 ? 'auto' : 'none',
            }}
            className="absolute inset-0 flex flex-col items-center justify-center px-5"
          >
            <div className="max-w-2xl w-full space-y-6 text-center" style={{ perspective: 1100 }}>
              <div className="space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-[0.24em] text-sky-300">
                  Step 1 of 4
                </div>
                <h2 className="font-serif text-4xl sm:text-6xl leading-[0.98] tracking-[-0.02em] text-[#f5f4f0] font-normal">
                  Just drop a 30-second note.
                </h2>
                <p className="text-sm sm:text-base text-white/55 font-light">
                  Talk or type right after any conversation. Zero bots ever join your calls.
                </p>
              </div>

              <motion.div
                style={{ rotateX: s2CardRotateX, scale: s2CardScale }}
                className="rounded-[26px] obsidian-glass specular-top p-5 sm:p-7 text-left space-y-5"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[11px] font-mono text-sky-300">
                    <Mic className="w-3.5 h-3.5" />
                    <span>QUICK NOTE</span>
                  </span>
                  <div className="flex items-center gap-1 h-4">
                    {[0.4, 0.9, 0.55, 1, 0.5, 0.85, 0.4].map((h, i) => (
                      <span
                        key={i}
                        style={{ height: `${h * 15}px`, animationDelay: `${i * 0.12}s` }}
                        className="w-[2.5px] rounded-full bg-sky-300/80 animate-waveform"
                      />
                    ))}
                  </div>
                </div>

                {/* Live Scroll-Scrubbed Typewriter */}
                <div className="min-h-[82px] rounded-2xl bg-black/45 border border-white/[0.08] p-4 font-serif text-xl sm:text-2xl leading-snug text-[#f5f4f0]">
                  &ldquo;{typedCapture}
                  <span className="inline-block w-[2px] h-5 bg-sky-300 align-middle ml-0.5 animate-pulse" />
                  &rdquo;
                </div>

                {/* Animated SVG Beam drawing downward as you scroll */}
                <div className="flex justify-center -my-2">
                  <svg width="240" height="28" viewBox="0 0 240 28" fill="none" className="overflow-visible">
                    <motion.path
                      d="M120 0 L120 14 M120 14 L32 26 M120 14 L120 26 M120 14 L208 26"
                      stroke="rgba(125,211,252,0.55)"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      style={{ pathLength: s2BeamLength }}
                    />
                  </svg>
                </div>

                {/* 3 Extracted Chips Rising Smoothly with Scroll */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
                  <motion.div
                    style={{ opacity: s2Chip1Opacity, y: s2Chip1Y }}
                    className="rounded-xl bg-sky-400/[0.08] border border-sky-300/25 p-3"
                  >
                    <div className="text-[10px] font-mono text-sky-300 uppercase">Person</div>
                    <div className="text-sm text-white font-medium mt-0.5">Sarah Chen</div>
                  </motion.div>
                  <motion.div
                    style={{ opacity: s2Chip2Opacity, y: s2Chip2Y }}
                    className="rounded-xl bg-emerald-400/[0.08] border border-emerald-300/25 p-3"
                  >
                    <div className="text-[10px] font-mono text-emerald-300 uppercase">Number</div>
                    <div className="text-sm text-white font-medium mt-0.5">$62k Revenue</div>
                  </motion.div>
                  <motion.div
                    style={{ opacity: s2Chip3Opacity, y: s2Chip3Y }}
                    className="rounded-xl bg-amber-400/[0.08] border border-amber-300/25 p-3"
                  >
                    <div className="text-[10px] font-mono text-amber-200 uppercase">Promise · Thu</div>
                    <div className="text-sm text-white font-medium mt-0.5 truncate">Send hiring plan</div>
                  </motion.div>
                </div>
              </motion.div>
            </div>
          </motion.div>

          {/* ---------------------------------------------------------------
              SCENE 3 (0.33 → 0.54): STEP 2 — EVERY PERSON STAYS SEPARATE
              3D brain AND the two cards physically pull apart as you scroll!
             --------------------------------------------------------------- */}
          <motion.div
            style={{
              opacity: s3Opacity,
              y: s3Y,
              pointerEvents: activeBeatIdx === 2 ? 'auto' : 'none',
            }}
            className="absolute inset-0 flex flex-col items-center justify-center px-5"
          >
            <div className="max-w-3xl w-full space-y-6 text-center">
              <div className="space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-[0.24em] text-amber-200">
                  Step 2 of 4
                </div>
                <h2 className="font-serif text-4xl sm:text-6xl leading-[0.98] tracking-[-0.02em] text-[#f5f4f0] font-normal">
                  Every person stays separate.
                </h2>
                <p className="text-sm sm:text-base text-white/55 font-light">
                  Know two Sarahs? Their notes never mix. Unclear notes simply ask you first.
                </p>
              </div>

              {/* Physically Separating Person Chambers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-8 text-left pt-2">
                <motion.div
                  style={{ x: sarahLeftX, rotate: sarahLeftRotate }}
                  className="rounded-[24px] obsidian-glass specular-top border-sky-300/25 p-5 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-serif text-2xl text-white">Sarah Chen</span>
                    <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-sky-400/15 text-sky-200">
                      CLIENT
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-white/65 leading-relaxed font-light">
                    &ldquo;Revenue hit $62k. Private Series B term sheet.&rdquo;
                  </p>
                </motion.div>

                <motion.div
                  style={{ x: sarahRightX, rotate: sarahRightRotate }}
                  className="rounded-[24px] obsidian-glass specular-top border-indigo-300/25 p-5 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-serif text-2xl text-white">Sarah Miller</span>
                    <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-indigo-400/15 text-indigo-200">
                      COWORKER
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-white/65 leading-relaxed font-light">
                    &ldquo;Design team Q1 hiring budget is $210k.&rdquo;
                  </p>
                </motion.div>
              </div>

              {/* Middle Airlock Card Rising into the Gap */}
              <motion.div
                style={{ opacity: ambigOpacity, y: ambigY, scale: ambigScale }}
                className="max-w-lg mx-auto rounded-2xl obsidian-glass border-amber-300/35 p-4 flex flex-wrap items-center justify-between gap-3 text-left"
              >
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-amber-200">
                    Which Sarah?
                  </div>
                  <div className="text-xs sm:text-sm text-white/90 mt-0.5">
                    &ldquo;Spoke to Sarah about Friday.&rdquo;
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono">
                  <span className="px-3 py-1 rounded-full bg-white/10 text-white">Sarah Chen</span>
                  <span className="px-3 py-1 rounded-full bg-white/10 text-white">Sarah Miller</span>
                </div>
              </motion.div>
            </div>
          </motion.div>

          {/* ---------------------------------------------------------------
              SCENE 4 (0.52 → 0.73): STEP 3 — WALK IN WITH RECEIPTS
              Scroll scrubs the $45k → $62k counter, draws the checkmark &
              fires a glowing SVG beam down to the verbatim source note!
             --------------------------------------------------------------- */}
          <motion.div
            style={{
              opacity: s4Opacity,
              y: s4Y,
              pointerEvents: activeBeatIdx === 3 ? 'auto' : 'none',
            }}
            className="absolute inset-0 flex flex-col items-center justify-center px-5"
          >
            <div className="max-w-2xl w-full space-y-5 text-center" style={{ perspective: 1100 }}>
              <div className="space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-[0.24em] text-emerald-300">
                  Step 3 of 4
                </div>
                <h2 className="font-serif text-4xl sm:text-6xl leading-[0.98] tracking-[-0.02em] text-[#f5f4f0] font-normal">
                  Before you talk, it&apos;s ready.
                </h2>
                <p className="text-sm sm:text-base text-white/55 font-light">
                  What changed, what you promised, and the exact note you wrote it in.
                </p>
              </div>

              <motion.div
                style={{ rotateX: s4CardRotateX }}
                className="rounded-[26px] obsidian-glass specular-top p-5 sm:p-6 text-left space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-serif text-3xl text-white leading-none">Sarah Chen</div>
                    <div className="text-xs text-white/45 mt-1">Founder · Northstar AI</div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-sky-400/15 border border-sky-300/30 text-[11px] font-mono text-sky-200">
                    Next call: Thursday
                  </span>
                </div>

                {/* Scroll-Scrubbed Live Counting Metric */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-emerald-400/[0.08] border border-emerald-300/25 p-3.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300">
                      <span>REVENUE</span>
                      <motion.span
                        style={{ opacity: s4BadgeOpacity, scale: s4BadgeScale }}
                        className="px-1.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200"
                      >
                        +38%
                      </motion.span>
                    </div>
                    <div className="text-lg sm:text-xl font-medium text-white mt-1 tabular-nums">
                      $45k <span className="text-white/35">→</span> ${liveRevenueK}k
                    </div>
                  </div>

                  {/* Scroll-Scrubbed Checkmark Promise */}
                  <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 flex flex-col justify-between">
                    <div className="text-[10px] font-mono text-white/45 uppercase">PROMISES</div>
                    <div className="space-y-1.5 mt-1.5 text-xs">
                      <div className="flex items-center gap-2 text-white/45 line-through">
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0">
                          <circle cx="8" cy="8" r="7" stroke="rgba(52,211,153,0.45)" strokeWidth="1.2" />
                          <motion.path
                            d="M4.5 8.2 L7 10.7 L11.5 5.5"
                            stroke="#34d399"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            style={{ pathLength: s4CheckPath }}
                          />
                        </svg>
                        <span className="truncate">Onboarding checklist</span>
                      </div>
                      <div className="flex items-center gap-2 text-amber-200">
                        <span className="w-2 h-2 rounded-full bg-amber-300 shrink-0 ml-0.5" />
                        <span className="truncate">Send hiring plan (Thu)</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Glowing Scroll-Drawn Receipt Connector Beam */}
                <div className="flex items-center gap-3 pl-4">
                  <svg width="16" height="32" viewBox="0 0 16 32" fill="none" className="shrink-0">
                    <motion.path
                      d="M8 0 L8 28"
                      stroke="#7dd3fc"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      style={{ pathLength: s4ReceiptLine }}
                    />
                  </svg>
                  <motion.div
                    style={{ opacity: s4ReceiptOpacity, y: s4ReceiptY }}
                    className="flex-1 rounded-xl bg-black/50 border border-sky-300/25 px-3.5 py-2.5"
                  >
                    <div className="text-[10px] font-mono text-sky-300 flex items-center gap-1.5">
                      <FileText className="w-3 h-3" />
                      <span>YOUR ORIGINAL NOTE · DEC 23</span>
                    </div>
                    <p className="text-xs text-white/75 mt-1 italic">
                      &ldquo;Coffee with Sarah Chen.{' '}
                      <span className="text-emerald-200 not-italic font-medium">
                        Revenue hit $62k.
                      </span>{' '}
                      Next call Thursday — I promised to send the hiring plan.&rdquo;
                    </p>
                  </motion.div>
                </div>
              </motion.div>
            </div>
          </motion.div>

          {/* ---------------------------------------------------------------
              SCENE 5 (0.71 → 0.89): STEP 4 — ASK ANYTHING, EVEN OFFLINE
             --------------------------------------------------------------- */}
          <motion.div
            style={{
              opacity: s5Opacity,
              y: s5Y,
              pointerEvents: activeBeatIdx === 4 ? 'auto' : 'none',
            }}
            className="absolute inset-0 flex flex-col items-center justify-center px-5"
          >
            <div className="max-w-2xl w-full space-y-6 text-center">
              <div className="space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-[0.24em] text-sky-300">
                  Step 4 of 4
                </div>
                <h2 className="font-serif text-4xl sm:text-6xl leading-[0.98] tracking-[-0.02em] text-[#f5f4f0] font-normal">
                  Ask anything. Even offline.
                </h2>
                <p className="text-sm sm:text-base text-white/55 font-light">
                  Instant answers from your own notes — never guessed, never made up.
                </p>
              </div>

              <div className="space-y-3 text-left">
                {/* Scroll-Scrubbed Search Question Bar */}
                <div className="rounded-full obsidian-glass specular-top px-5 py-3.5 flex items-center gap-3">
                  <Search className="w-4 h-4 text-sky-300 shrink-0" />
                  <span className="text-sm sm:text-base text-[#f5f4f0]">
                    {typedAsk}
                    <span className="inline-block w-[2px] h-4 bg-sky-300 align-middle ml-0.5 animate-pulse" />
                  </span>
                </div>

                {/* Answer Rising Smoothly */}
                <motion.div
                  style={{ opacity: s5AnswerOpacity, y: s5AnswerY }}
                  className="rounded-2xl obsidian-glass p-5 space-y-2.5"
                >
                  <p className="text-sm sm:text-base text-white/90 leading-relaxed">
                    You promised to <strong className="text-amber-200 font-medium">send Sarah Chen the hiring plan</strong> before your Thursday call.
                  </p>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-300">
                    <Check className="w-3.5 h-3.5" />
                    <span>Matched directly from your Dec 23 note</span>
                  </div>
                </motion.div>

                {/* 3 Simple Human Trust Pills */}
                <div className="grid grid-cols-3 gap-2.5 pt-1 text-center">
                  <motion.div
                    style={{ opacity: s5Pill1Opacity }}
                    className="rounded-2xl obsidian-card p-3.5 flex flex-col items-center gap-1.5"
                  >
                    <WifiOff className="w-4 h-4 text-sky-300" />
                    <span className="text-xs text-white/85">Works offline</span>
                  </motion.div>
                  <motion.div
                    style={{ opacity: s5Pill2Opacity }}
                    className="rounded-2xl obsidian-card p-3.5 flex flex-col items-center gap-1.5"
                  >
                    <Lock className="w-4 h-4 text-emerald-300" />
                    <span className="text-xs text-white/85">Private &amp; encrypted</span>
                  </motion.div>
                  <motion.div
                    style={{ opacity: s5Pill3Opacity }}
                    className="rounded-2xl obsidian-card p-3.5 flex flex-col items-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4 text-amber-200" />
                    <span className="text-xs text-white/85">1-click export/wipe</span>
                  </motion.div>
                </div>
              </div>
            </div>
          </motion.div>

          {/* ---------------------------------------------------------------
              SCENE 6 (0.875 → 1.00): GRAND FINALE AROUND FULL 3D BRAIN
             --------------------------------------------------------------- */}
          <motion.div
            style={{
              opacity: s6Opacity,
              scale: s6Scale,
              y: s6Y,
              pointerEvents: activeBeatIdx === 5 ? 'auto' : 'none',
            }}
            className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center"
          >
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="font-mono text-[11px] uppercase tracking-[0.26em] text-emerald-300">
                Ready in 10 seconds
              </div>
              <h2 className="font-serif text-5xl sm:text-7xl leading-[0.96] tracking-[-0.025em] text-[#f5f4f0] font-normal">
                Never walk in blind again.
              </h2>
              <p className="text-base sm:text-lg text-white/60 max-w-md mx-auto font-light">
                Free forever on your device. No account, no API key, no credit card.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleStartLocal}
                  className="group inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#f5f4f0] hover:bg-white text-[#040507] text-sm font-medium transition-all shadow-[0_0_50px_rgba(245,244,240,0.24)]"
                >
                  <span>Start Free Locally</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </button>
                <a
                  href="#try"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full obsidian-glass hover:bg-white/[0.09] text-sm text-white/85 hover:text-white transition-all"
                >
                  <span>Try Typing a Note</span>
                  <ArrowDown className="w-4 h-4" />
                </a>
              </div>
            </div>
          </motion.div>

          {/* Persistent Continuous Scroll Timeline HUD */}
          {inWalkthrough && (
            <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 pointer-events-auto max-w-[94vw]">
              <div className="rounded-full obsidian-glass px-3 py-2 flex flex-col items-center gap-1.5">
                <div className="flex items-center gap-1">
                  {WALKTHROUGH_BEATS.map((b, i) => {
                    const active = activeBeatIdx === i;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => scrollToBeat(b.stop)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-mono transition-colors ${
                          active
                            ? 'bg-[#f5f4f0] text-[#040507] font-medium'
                            : 'text-white/50 hover:text-white'
                        }`}
                      >
                        {b.label}
                      </button>
                    );
                  })}
                </div>
                <div className="w-full h-[2px] rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    style={{ scaleX: progressScaleX, transformOrigin: '0% 50%' }}
                    className="h-full w-full bg-gradient-to-r from-sky-300 via-white to-emerald-300"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          COMPACT INTERACTIVE TRY-IT STAGE + SIMPLE PRICING (BELOW WALKTHROUGH)
         ===================================================================== */}
      <section id="try" className="relative z-10 py-24 px-5">
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.22em] text-sky-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Try It Yourself</span>
            </div>
            <h2 className="font-serif text-4xl sm:text-5xl tracking-[-0.02em] text-[#f5f4f0] font-normal">
              Type one note. Watch it update live.
            </h2>
          </div>

          <div className="rounded-[26px] obsidian-glass specular-top overflow-hidden">
            <div className="px-5 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-white/[0.02]">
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
                      className={`px-3 py-1 rounded-full text-xs font-mono transition-colors ${
                        active
                          ? 'bg-[#f5f4f0] text-[#040507] font-medium'
                          : 'text-white/55 hover:text-white'
                      }`}
                    >
                      {sc.tabLabel}
                    </button>
                  );
                })}
              </div>
              <span className="text-[10px] font-mono text-white/40 uppercase">Runs in your browser</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
              <div className="md:col-span-5 p-5 space-y-2.5 bg-black/25">
                {activeScenario.notes.map((n) => (
                  <div
                    key={n.id}
                    className="text-xs text-white/65 bg-white/[0.025] border border-white/[0.06] rounded-xl p-3 leading-relaxed"
                  >
                    <span className="font-mono text-[10px] text-sky-300/80 block mb-1">{n.date}</span>
                    {n.text}
                  </div>
                ))}
                <input
                  type="text"
                  value={customNote}
                  onChange={(e) => {
                    setCustomNote(e.target.value);
                    setPulseSignal((n) => n + 1);
                  }}
                  placeholder="Try typing a note (e.g. 'ARR now $78k. I will send the deck Friday.')"
                  className="w-full rounded-xl bg-black/60 border border-sky-300/30 focus:border-sky-300/70 focus:outline-none px-3.5 py-2.5 text-xs text-white placeholder:text-white/35"
                />
              </div>

              <div className="md:col-span-7 p-5 flex flex-col justify-between space-y-4">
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
                        <span className="px-2.5 py-1 rounded-full bg-white/[0.06] text-[10px] font-mono text-white/65">
                          {liveBrief.totalNotes} notes
                        </span>
                      </div>

                      {liveBrief.whatChanged.length > 0 && (
                        <div className="grid grid-cols-2 gap-2.5">
                          {liveBrief.whatChanged.slice(0, 4).map((c, i) => (
                            <div
                              key={`${c.metric}-${c.latestValue}-${i}`}
                              className="rounded-xl bg-emerald-400/[0.07] border border-emerald-300/20 px-3 py-2"
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300">
                                <span className="truncate">{c.metric}</span>
                                {c.deltaLabel && <span>{c.deltaLabel}</span>}
                              </div>
                              <div className="text-xs font-medium text-white mt-0.5">
                                {c.previousValue} → {c.latestValue}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-amber-200/85">
                          Open Promises ({liveBrief.openPromises.length})
                        </div>
                        {liveBrief.openPromises.length === 0 ? (
                          <div className="text-xs text-white/45">All promises cleared.</div>
                        ) : (
                          liveBrief.openPromises.slice(0, 2).map((p) => (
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

                    <div className="pt-3 border-t border-white/[0.08] flex justify-end">
                      <button
                        type="button"
                        onClick={handleSaveSandboxToVault}
                        disabled={savingCustom}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#f5f4f0] hover:bg-white text-[#040507] text-xs font-medium transition-colors"
                      >
                        <span>{savingCustom ? 'Opening…' : 'Open in App'}</span>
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

      {/* Simple 2-Card Pricing */}
      <section id="pricing" className="relative z-10 py-16 px-5">
        <div className="max-w-3xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-[24px] obsidian-glass p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="text-xs font-mono uppercase tracking-wider text-white/50">
                On Your Device
              </div>
              <div className="font-serif text-5xl text-[#f5f4f0]">
                $0 <span className="font-sans text-sm text-white/40">/ forever</span>
              </div>
              <p className="text-sm text-white/60 font-light">
                Unlimited notes, briefs, promises &amp; encrypted backups offline. No account needed.
              </p>
            </div>
            <button
              type="button"
              onClick={handleStartLocal}
              className="w-full py-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-sm font-medium text-white transition-colors"
            >
              Start Free Locally
            </button>
          </div>

          <div className="rounded-[24px] obsidian-glass specular-top border-sky-300/30 p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="text-xs font-mono uppercase tracking-wider text-sky-300">
                Cloud + Calendar Pro
              </div>
              <div className="font-serif text-5xl text-[#f5f4f0]">
                $29 <span className="font-sans text-sm text-white/40">/ month</span>
              </div>
              <p className="text-sm text-white/70 font-light">
                Sync across every device, auto-match Google Calendar, and get 15-min pre-call emails.
              </p>
            </div>
            <Link
              href="/auth/login"
              className="block text-center w-full py-3 rounded-full bg-[#f5f4f0] hover:bg-white text-[#040507] text-sm font-medium transition-all"
            >
              Create Account &amp; Go Pro
            </Link>
          </div>
        </div>
      </section>

      {/* Hairline Footer */}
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
