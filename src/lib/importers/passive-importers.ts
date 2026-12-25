/**
 * Zero-API-Key, 100% On-Device Passive Life Importers
 *
 * Turns passive life exhaust the user ALREADY generates every day into crisp,
 * deduplicated, AtomicClaim-compatible personal memory entries:
 *   1. Apple Health export.xml (Body Mass weight, Workouts, Sleep)
 *   2. Calendar .ics files (Multi-day trips, flights, meetings, milestones)
 *   3. Photo JPEG/HEIC files (EXIF DateTimeOriginal + filename/caption)
 */

export interface PassiveImportMemory {
  id: string;
  source: 'apple_health' | 'calendar_ics' | 'photo_exif';
  eventDate: string; // YYYY-MM-DD
  title: string;
  text: string;
  category: 'biometric' | 'fitness' | 'travel' | 'relationship' | 'moment';
}

export interface PassiveImportSummary {
  source: 'apple_health' | 'calendar_ics' | 'photo_exif';
  rawRecordsScanned: number;
  memoriesGenerated: number;
  skippedNoise: number;
  dateRange: { earliest: string | null; latest: string | null };
  memories: PassiveImportMemory[];
}

function parseXmlAttr(tag: string, attr: string): string | null {
  const re = new RegExp(`${attr}="([^"]*)"`);
  const m = tag.match(re);
  return m ? m[1] : null;
}

function normalizeAppleDate(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function humanizeAppleWorkoutType(rawType: string): { label: string; isRun: boolean; isGym: boolean } {
  const clean = rawType.replace(/^HKWorkoutActivityType/, '');
  const lower = clean.toLowerCase();
  if (lower.includes('running')) return { label: 'Running', isRun: true, isGym: false };
  if (
    lower.includes('strength') ||
    lower.includes('core') ||
    lower.includes('cross') ||
    lower.includes('functional')
  ) {
    return { label: 'Strength Training', isRun: false, isGym: true };
  }
  if (lower.includes('cycling')) return { label: 'Cycling', isRun: false, isGym: false };
  if (lower.includes('walking') || lower.includes('hiking')) return { label: 'Hiking / Walk', isRun: false, isGym: false };
  if (lower.includes('swimming')) return { label: 'Swimming', isRun: false, isGym: false };
  if (lower.includes('yoga')) return { label: 'Yoga', isRun: false, isGym: false };
  return { label: clean.replace(/([a-z])([A-Z])/g, '$1 $2'), isRun: false, isGym: true };
}

/**
 * Parses an Apple Health `export.xml` string cleanly without loading DOM trees.
 * Aggregates daily body weight checkpoints, workouts, and sleep totals into concise,
 * verbatim-grounded memory entries compatible with Exocortex's Symbolic Solver.
 */
export function parseAppleHealthExport(
  xmlText: string,
  opts?: { maxDays?: number }
): PassiveImportSummary {
  const maxDays = opts?.maxDays ?? 365;
  const memories: PassiveImportMemory[] = [];
  let rawRecordsScanned = 0;
  let skippedNoise = 0;

  // 1. Body Mass (Weight) — keep latest reading per day
  const weightByDay = new Map<string, { val: number; unit: string }>();
  const recordMatches = xmlText.matchAll(/<Record\s+[^>]*\/?>/g);
  const sleepMinutesByDay = new Map<string, number>();

  for (const m of recordMatches) {
    const tag = m[0];
    rawRecordsScanned++;
    const type = parseXmlAttr(tag, 'type') || '';

    if (type === 'HKQuantityTypeIdentifierBodyMass') {
      const date = normalizeAppleDate(parseXmlAttr(tag, 'startDate'));
      const val = parseFloat(parseXmlAttr(tag, 'value') || '');
      const unitRaw = (parseXmlAttr(tag, 'unit') || 'kg').toLowerCase();
      const unit = unitRaw.includes('lb') ? 'lbs' : 'kg';
      if (date && Number.isFinite(val) && val > 25 && val < 300) {
        weightByDay.set(date, { val: Number(val.toFixed(1)), unit });
      }
      continue;
    }

    if (type === 'HKCategoryTypeIdentifierSleepAnalysis') {
      const value = parseXmlAttr(tag, 'value') || '';
      if (value.includes('Asleep') || value === 'HKCategoryValueSleepAnalysisAsleep') {
        const startStr = parseXmlAttr(tag, 'startDate');
        const endStr = parseXmlAttr(tag, 'endDate');
        const date = normalizeAppleDate(endStr || startStr);
        if (date && startStr && endStr) {
          const ms = new Date(endStr).getTime() - new Date(startStr).getTime();
          if (Number.isFinite(ms) && ms > 0 && ms < 16 * 3600 * 1000) {
            sleepMinutesByDay.set(date, (sleepMinutesByDay.get(date) || 0) + ms / 60000);
          }
        }
      }
      continue;
    }

    skippedNoise++;
  }

  for (const [date, rec] of Array.from(weightByDay.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-maxDays)) {
    memories.push({
      id: `ah-weight-${date}`,
      source: 'apple_health',
      eventDate: date,
      title: `Weight Check-in (${rec.val} ${rec.unit})`,
      text: `Apple Health weigh-in on ${date}: my current weight is ${rec.val} ${rec.unit}.`,
      category: 'biometric',
    });
  }

  // Only emit sleep entries for notable nights (<6h or >=8h) or weekly checkpoints so timeline stays calm
  const sleepDays = Array.from(sleepMinutesByDay.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-maxDays);
  for (let i = 0; i < sleepDays.length; i++) {
    const [date, mins] = sleepDays[i];
    const hrs = Number((mins / 60).toFixed(1));
    if (hrs < 2 || hrs > 15) continue;
    if (hrs < 6.0 || hrs >= 8.0 || i % 7 === 0) {
      memories.push({
        id: `ah-sleep-${date}`,
        source: 'apple_health',
        eventDate: date,
        title: `Sleep (${hrs}h)`,
        text: `Apple Health sleep log on ${date}: slept ${hrs} hours.`,
        category: 'biometric',
      });
    } else {
      skippedNoise++;
    }
  }

  // 2. Workouts — preserve every genuine workout >= 10 minutes
  const workoutMatches = xmlText.matchAll(/<Workout\s+[^>]*\/?>/g);
  for (const m of workoutMatches) {
    const tag = m[0];
    rawRecordsScanned++;
    const rawType = parseXmlAttr(tag, 'workoutActivityType') || 'Workout';
    const date = normalizeAppleDate(parseXmlAttr(tag, 'startDate'));
    const durationMin = Math.round(parseFloat(parseXmlAttr(tag, 'duration') || '0'));
    const distVal = parseFloat(parseXmlAttr(tag, 'totalDistance') || '0');
    const distUnitRaw = (parseXmlAttr(tag, 'totalDistanceUnit') || 'km').toLowerCase();
    const distKm =
      Number.isFinite(distVal) && distVal > 0
        ? Number((distUnitRaw.includes('mi') ? distVal * 1.60934 : distVal).toFixed(1))
        : 0;

    if (!date || durationMin < 10) {
      skippedNoise++;
      continue;
    }

    const kind = humanizeAppleWorkoutType(rawType);
    const text = kind.isRun && distKm > 0
      ? `Apple Health workout on ${date}: ran ${distKm} km in ${durationMin} minutes.`
      : kind.isGym
        ? `Apple Health workout on ${date}: logged a workout at the gym (${kind.label}, ${durationMin} minutes).`
        : `Apple Health activity on ${date}: completed a ${durationMin}-minute ${kind.label} session${distKm > 0 ? ` covering ${distKm} km` : ''}.`;

    memories.push({
      id: `ah-workout-${date}-${rawType.slice(-10)}-${durationMin}`,
      source: 'apple_health',
      eventDate: date,
      title: `${kind.label} (${durationMin}m)`,
      text,
      category: 'fitness',
    });
  }

  memories.sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  return {
    source: 'apple_health',
    rawRecordsScanned,
    memoriesGenerated: memories.length,
    skippedNoise,
    dateRange: {
      earliest: memories[0]?.eventDate || null,
      latest: memories[memories.length - 1]?.eventDate || null,
    },
    memories,
  };
}

function parseIcsDateToIso(raw: string): string | null {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function subtractOneDayIso(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (!Number.isFinite(d.getTime())) return iso;
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const ICS_NOISE_SUMMARY_RE =
  /\b(standup|daily sync|scrum|sprint planning|weekly sync|1:1|one-on-one|hold|busy|focus time|lunch block|commute|reminder|bill due|payday)\b/i;

/**
 * Parses standard RFC 5545 `.ics` Calendar exports locally into trips, milestones,
 * and meaningful people events while filtering out noisy work standups.
 */
export function parseIcsCalendarEvents(icsText: string): PassiveImportSummary {
  // Unfold RFC 5545 folded lines (\r\n + space/tab)
  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const blocks = unfolded.split(/BEGIN:VEVENT/).slice(1);
  const memories: PassiveImportMemory[] = [];
  let skippedNoise = 0;

  for (let i = 0; i < blocks.length; i++) {
    const body = blocks[i].split(/END:VEVENT/)[0] || '';
    const getField = (name: string): string => {
      const m = body.match(new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, 'm'));
      return m ? m[1].replace(/\\n/g, ' ').replace(/\\,/g, ',').trim() : '';
    };

    const summary = getField('SUMMARY');
    const dtStartRaw = getField('DTSTART');
    const dtEndRaw = getField('DTEND');
    const location = getField('LOCATION');
    const description = getField('DESCRIPTION');

    if (!summary || summary.length < 3 || ICS_NOISE_SUMMARY_RE.test(summary)) {
      skippedNoise++;
      continue;
    }

    const startIso = parseIcsDateToIso(dtStartRaw);
    if (!startIso) {
      skippedNoise++;
      continue;
    }

    const isAllDay = !dtStartRaw.includes('T');
    let endIso = parseIcsDateToIso(dtEndRaw) || startIso;
    if (isAllDay && endIso > startIso) {
      endIso = subtractOneDayIso(endIso);
    }

    const attendees = Array.from(body.matchAll(/^ATTENDEE[^:]*CN=([^;:]+)/gm))
      .map((m) => m[1].replace(/"/g, '').trim())
      .filter((n) => n.length >= 2 && !n.includes('@'))
      .slice(0, 4);

    const isTrip =
      endIso > startIso ||
      /\b(trip|flight|vacation|getaway|hotel|resort|goa|ooty|coorg|munnar|gokarna|paris|tokyo|london|bali|dubai)\b/i.test(
        `${summary} ${location}`
      );

    const dateSpanPhrase =
      endIso > startIso
        ? `${startIso} to ${endIso}`
        : startIso;
    const withPhrase = attendees.length > 0 ? ` with ${attendees.join(' and ')}` : '';
    const locPhrase = location ? ` at ${location}` : '';
    const descPhrase =
      description && description.length >= 10 && !/^https?:\/\//i.test(description)
        ? ` Notes: ${description.slice(0, 140)}.`
        : '';

    const text = isTrip
      ? `Calendar trip (${dateSpanPhrase}): ${summary}${locPhrase}${withPhrase}.${descPhrase}`
      : `Calendar event on ${startIso}: ${summary}${locPhrase}${withPhrase}.${descPhrase}`;

    memories.push({
      id: `ics-${startIso}-${i}`,
      source: 'calendar_ics',
      eventDate: startIso,
      title: summary.slice(0, 72),
      text,
      category: isTrip ? 'travel' : attendees.length > 0 ? 'relationship' : 'moment',
    });
  }

  memories.sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  return {
    source: 'calendar_ics',
    rawRecordsScanned: blocks.length,
    memoriesGenerated: memories.length,
    skippedNoise,
    dateRange: {
      earliest: memories[0]?.eventDate || null,
      latest: memories[memories.length - 1]?.eventDate || null,
    },
    memories,
  };
}

/**
 * Pure zero-dependency JPEG EXIF DateTimeOriginal reader.
 * Extracts the exact capture date directly from raw image bytes on-device (0 cloud upload).
 */
export function extractExifDateFromBytes(bytes: Uint8Array): string | null {
  // Fast ASCII scan in the first 64 KB for standard EXIF timestamp "YYYY:MM:DD HH:MM:SS"
  const scanLen = Math.min(bytes.length, 65536);
  let text = '';
  for (let i = 0; i < scanLen; i++) {
    const ch = bytes[i];
    text += ch >= 32 && ch <= 126 ? String.fromCharCode(ch) : ' ';
  }
  const match = text.match(/\b(20\d{2}):(0[1-9]|1[0-2]):(0[1-9]|[12]\d|3[01])\s+\d{2}:\d{2}:\d{2}\b/);
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]}`;
  }
  return null;
}

export async function extractPhotoMemoryDraft(
  file: File,
  caption?: string
): Promise<PassiveImportMemory> {
  const buf = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
  const exifDate = extractExifDateFromBytes(buf);
  const nameDateMatch = file.name.match(/(20\d{2})[-_]?(\d{2})[-_]?(\d{2})/);
  const nameDate = nameDateMatch ? `${nameDateMatch[1]}-${nameDateMatch[2]}-${nameDateMatch[3]}` : null;
  const fallbackDate = file.lastModified
    ? new Date(file.lastModified).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const eventDate = exifDate || nameDate || fallbackDate;
  const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const note = (caption || '').trim();
  const text = note
    ? `Photo memory on ${eventDate}: ${note} (${cleanName}).`
    : `Captured photo memory on ${eventDate} (${cleanName}).`;

  return {
    id: `photo-${eventDate}-${file.size}`,
    source: 'photo_exif',
    eventDate,
    title: note ? note.slice(0, 64) : `Photo · ${cleanName.slice(0, 48)}`,
    text,
    category: 'moment',
  };
}
