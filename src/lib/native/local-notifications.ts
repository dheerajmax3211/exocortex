import {
  deduplicateEntries,
  extractAtomicClaims,
  extractUpcomingPlans,
  type AtomicClaim,
  type LifeArc,
  type MemoryEntryRecord,
  type MemoryEntityRecord,
  type MemoryFactRecord,
} from '@/lib/neuro-symbolic';

export type OfflineNotificationKind =
  | 'upcoming_plan'
  | 'on_this_day'
  | 'open_promise'
  | 'habit_drift'
  | 'milestone_arc';

export interface ScheduledLocalNotification {
  id: string;
  numericId: number;
  kind: OfflineNotificationKind;
  title: string;
  body: string;
  scheduledAtIso: string;
  deepLink: string;
  evidenceEntryIds: string[];
  priority: 'high' | 'normal' | 'gentle';
  meta?: Record<string, string | number>;
}

export interface OfflineNotificationPlan {
  referenceDate: string;
  notifications: ScheduledLocalNotification[];
  stats: {
    anniversaries: number;
    openPromises: number;
    habitDrifts: number;
    milestones: number;
  };
}

function stableNumericId(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 900000 + 100000;
}

function parseIsoDay(iso?: string | null): Date | null {
  if (!iso) return null;
  const s = iso.slice(0, 10);
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isFinite(d.getTime()) ? d : null;
}

function daysBetween(olderIso: string, newerIso: string): number {
  const a = parseIsoDay(olderIso);
  const b = parseIsoDay(newerIso);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
}

function isPromiseFulfilledLater(
  promiseClaim: AtomicClaim,
  entries: MemoryEntryRecord[]
): boolean {
  const promiseDate = promiseClaim.eventDate || '';
  const words = promiseClaim.value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 4 &&
        ![
          'need', 'must', 'will', 'want', 'should', 'going', 'promised', 'todo',
          'call', 'make', 'send', 'book', 'renew', 'schedule', 'before', 'next', 'week',
        ].includes(w)
    );

  if (words.length === 0) return false;

  const doneSignals = /\b(done|finished|completed|sent|paid|booked|called|shipped|resolved|fixed|submitted|delivered|wrapped up|scheduled|renewed)\b/i;

  for (const e of entries) {
    const eDate = (e.event_date || e.entered_at || '').slice(0, 10);
    if (!eDate || !promiseDate || eDate <= promiseDate) continue;
    const text = e.raw_text || '';
    if (!doneSignals.test(text)) continue;
    const lower = text.toLowerCase();
    const hits = words.filter((w) => lower.includes(w)).length;
    if (hits >= Math.min(2, words.length)) {
      return true;
    }
  }
  return false;
}

/**
 * Pure 100% offline notification engine.
 * Computes local Capacitor / iOS UNUserNotificationCenter / Android NotificationManager /
 * macOS Tauri notifications directly from on-device memories with zero cloud push servers.
 */
export function computeOfflineNotifications(args: {
  entries: MemoryEntryRecord[];
  entities?: MemoryEntityRecord[];
  facts?: MemoryFactRecord[];
  referenceDateIso?: string;
  driftThresholdDays?: number;
  minPromiseAgeDays?: number;
  maxNotifications?: number;
}): OfflineNotificationPlan {
  const refDate = (args.referenceDateIso || new Date().toISOString()).slice(0, 10);
  const driftThresholdDays = args.driftThresholdDays ?? 8;
  const minPromiseAgeDays = args.minPromiseAgeDays ?? 2;
  const maxNotifications = args.maxNotifications ?? 8;

  const { canonicalEntries } = deduplicateEntries(args.entries || []);
  const { claims, arcs } = extractAtomicClaims({
    entries: canonicalEntries,
    entities: args.entities || [],
    facts: args.facts || [],
  });

  const notifications: ScheduledLocalNotification[] = [];

  // 0. Upcoming / Due-Today Prospective Plans (birthdays, flights, appointments, deadlines!)
  const upcomingPlans = extractUpcomingPlans({
    entries: canonicalEntries,
    todayIso: refDate,
    horizonDays: 7,
    includeYesterday: false,
    limit: 4,
  });
  for (const plan of upcomingPlans) {
    if (plan.daysUntil > 2) continue; // Alert on Today (0), Tomorrow (1), and 2-day heads-up (2)
    const id = `plan-${plan.id}-${refDate}`;
    const header =
      plan.daysUntil === 0
        ? `Happening Today · ${plan.kind === 'birthday' ? '🎂' : '📅'}`
        : plan.daysUntil === 1
          ? 'Coming Up Tomorrow'
          : `In ${plan.daysUntil} Days (${plan.dueDate})`;
    notifications.push({
      id,
      numericId: stableNumericId(id),
      kind: 'upcoming_plan',
      title: header,
      body: `${plan.title} (noted on ${plan.loggedDate})`,
      scheduledAtIso: `${refDate}T08:00:00.000Z`,
      deepLink: '/today',
      evidenceEntryIds: [plan.entryId],
      priority: plan.daysUntil === 0 ? 'high' : 'normal',
      meta: { dueDate: plan.dueDate, daysUntil: plan.daysUntil, kind: plan.kind },
    });
  }

  // 1. On This Day Anniversaries (exact MM-DD in prior years, or exact 1/2/3-month chapter echoes)
  const refMonthDay = refDate.slice(5, 10);
  const refYear = Number(refDate.slice(0, 4));
  const anniversaryEntries = canonicalEntries.filter((e) => {
    const d = (e.event_date || e.entered_at || '').slice(0, 10);
    if (!d || d >= refDate) return false;
    const sameMonthDayPriorYear = d.slice(5, 10) === refMonthDay && Number(d.slice(0, 4)) < refYear;
    const exactMonthMilestone =
      d.slice(8, 10) === refDate.slice(8, 10) &&
      daysBetween(d, refDate) >= 28 &&
      daysBetween(d, refDate) <= 125;
    return sameMonthDayPriorYear || exactMonthMilestone;
  });

  if (anniversaryEntries.length > 0) {
    // Prefer oldest true yearly anniversary, else highest-detail monthly echo
    const chosen = anniversaryEntries[0];
    const chosenDate = (chosen.event_date || chosen.entered_at || '').slice(0, 10);
    const gapDays = daysBetween(chosenDate, refDate);
    const label =
      Number(chosenDate.slice(0, 4)) < refYear
        ? `${refYear - Number(chosenDate.slice(0, 4))} year${refYear - Number(chosenDate.slice(0, 4)) === 1 ? '' : 's'} ago today`
        : `${Math.round(gapDays / 30)} month${Math.round(gapDays / 30) === 1 ? '' : 's'} ago today`;

    const excerpt = chosen.raw_text.trim().slice(0, 130);
    const id = `otd-${chosen.id}-${refDate}`;
    notifications.push({
      id,
      numericId: stableNumericId(id),
      kind: 'on_this_day',
      title: `Memory Echo · ${label}`,
      body: `"${excerpt}${chosen.raw_text.length > 130 ? '…' : ''}"`,
      scheduledAtIso: `${refDate}T08:30:00.000Z`,
      deepLink: `/today?echo=${encodeURIComponent(chosen.id)}`,
      evidenceEntryIds: [chosen.id],
      priority: 'normal',
      meta: { originalDate: chosenDate, gapDays },
    });
  }

  // 2. Open Promise Reminders (unresolved promise claims older than minPromiseAgeDays)
  const openLoopClaims = claims
    .filter((c) => c.category === 'promise' && c.eventDate && c.eventDate <= refDate)
    .filter((c) => daysBetween(c.eventDate, refDate) >= minPromiseAgeDays)
    .filter((c) => !isPromiseFulfilledLater(c, canonicalEntries));

  // Deduplicate similar promise text
  const seenPromises = new Set<string>();
  for (const loop of openLoopClaims) {
    const key = loop.value.toLowerCase().slice(0, 36);
    if (seenPromises.has(key)) continue;
    seenPromises.add(key);

    const ageDays = daysBetween(loop.eventDate, refDate);
    const id = `promise-${loop.sourceEntryId}-${key.slice(0, 12)}`;
    notifications.push({
      id,
      numericId: stableNumericId(id),
      kind: 'open_promise',
      title: `Open Loop (${ageDays}d ago)`,
      body: `You noted on ${loop.eventDate}: "${loop.value.slice(0, 120)}"`,
      scheduledAtIso: `${refDate}T09:15:00.000Z`,
      deepLink: `/today`,
      evidenceEntryIds: [loop.sourceEntryId],
      priority: ageDays >= 7 ? 'high' : 'normal',
      meta: { loggedDate: loop.eventDate, ageDays },
    });
    if (seenPromises.size >= 3) break;
  }

  // 3. Silent Habit Drift Nudges (driven by verified positive claims so "skipped gym" never resets drift!)
  const habitDates = new Map<string, { label: string; dates: string[]; entryIds: string[] }>();
  const registerHabit = (key: string, label: string, date: string, entryId: string) => {
    const cur = habitDates.get(key) || { label, dates: [], entryIds: [] };
    if (!cur.dates.includes(date)) {
      cur.dates.push(date);
      cur.entryIds.push(entryId);
    }
    habitDates.set(key, cur);
  };

  for (const c of claims) {
    if (!c.eventDate || c.eventDate > refDate) continue;
    if (c.predicate === 'workout_logged') {
      registerHabit('gym_workout', 'Gym & strength training', c.eventDate, c.sourceEntryId);
    } else if (c.predicate === 'run_logged') {
      registerHabit('running', 'Running', c.eventDate, c.sourceEntryId);
    }
  }

  for (const e of canonicalEntries) {
    const d = (e.event_date || e.entered_at || '').slice(0, 10);
    if (!d || d > refDate) continue;
    const t = e.raw_text || '';
    if (
      /\b(meditat(?:ed|ion)|breathwork|mindfulness)\b/i.test(t) &&
      !/\b(skipped|missed|forgot|didn't|did not)\b/i.test(t)
    ) {
      registerHabit('meditation', 'Meditation', d, e.id);
    }
  }

  for (const [habitKey, rec] of habitDates.entries()) {
    if (rec.dates.length < 3) continue;
    const sortedDates = [...rec.dates].sort();
    const lastDate = sortedDates[sortedDates.length - 1];
    const silentDays = daysBetween(lastDate, refDate);
    if (silentDays < driftThresholdDays) continue;

    // Compute median historical cadence between consecutive logs
    const gaps: number[] = [];
    for (let i = 1; i < sortedDates.length; i++) {
      gaps.push(daysBetween(sortedDates[i - 1], sortedDates[i]));
    }
    gaps.sort((a, b) => a - b);
    const medianGap = gaps[Math.floor(gaps.length / 2)] || 4;

    if (silentDays >= Math.max(driftThresholdDays, medianGap * 2)) {
      const id = `drift-${habitKey}-${lastDate}`;
      notifications.push({
        id,
        numericId: stableNumericId(id),
        kind: 'habit_drift',
        title: `Quiet Shift · ${rec.label}`,
        body: `You usually log ${rec.label.toLowerCase()} every ~${medianGap} days (${rec.dates.length} sessions logged), but it's been ${silentDays} days since ${lastDate}. Everything alright?`,
        scheduledAtIso: `${refDate}T18:00:00.000Z`,
        deepLink: `/ask?q=${encodeURIComponent(`How has my ${rec.label.toLowerCase()} consistency been lately?`)}`,
        evidenceEntryIds: rec.entryIds.slice(-3),
        priority: 'high',
        meta: { habitKey, silentDays, medianGap, sessionsLogged: rec.dates.length, lastDate },
      });
    }
  }

  // 4. Measurable Milestone / Arc Recognition
  const significantArc = arcs.find(
    (a: LifeArc) =>
      a.points.length >= 3 &&
      (a.category === 'biometric' || a.category === 'fitness' || a.category === 'finance') &&
      Boolean(a.summary)
  );
  if (significantArc) {
    const id = `milestone-${significantArc.key}-${refDate}`;
    notifications.push({
      id,
      numericId: stableNumericId(id),
      kind: 'milestone_arc',
      title: `Trajectory Check · ${significantArc.label}`,
      body: significantArc.summary,
      scheduledAtIso: `${refDate}T20:00:00.000Z`,
      deepLink: `/timeline`,
      evidenceEntryIds: significantArc.points.slice(-3).map((p) => p.sourceEntryId),
      priority: 'gentle',
      meta: { claimCount: significantArc.points.length },
    });
  }

  const trimmed = notifications.slice(0, maxNotifications);

  return {
    referenceDate: refDate,
    notifications: trimmed,
    stats: {
      anniversaries: trimmed.filter((n) => n.kind === 'on_this_day').length,
      openPromises: trimmed.filter((n) => n.kind === 'open_promise').length,
      habitDrifts: trimmed.filter((n) => n.kind === 'habit_drift').length,
      milestones: trimmed.filter((n) => n.kind === 'milestone_arc').length,
    },
  };
}
