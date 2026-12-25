import {
  verifyResponseAgainstEvidence,
  type EvidenceBundle,
  type SymbolicAnswer,
  type VerificationReport,
} from '@/lib/neuro-symbolic';

export type NativePlatform =
  | 'ios'
  | 'ipados'
  | 'macos_tauri'
  | 'android'
  | 'web_pwa'
  | 'node_server';

export type OsAiBackend =
  | 'apple_foundation_models'
  | 'android_gemini_nano'
  | 'local_mlx_neocortex'
  | 'deterministic_composer';

export interface NativeBridgePlugin {
  getCapabilities?: () => Promise<{
    platform?: string;
    osAiAvailable?: boolean;
    osAiBackend?: string;
    osVersion?: string;
    vaultPath?: string;
    supportsLocalNotifications?: boolean;
  }>;
  generateConstrainedText?: (options: {
    systemPrompt: string;
    userPrompt: string;
    maxTokens?: number;
    temperature?: number;
  }) => Promise<{ text: string; backend?: string; latencyMs?: number }>;
  scheduleLocalNotification?: (options: {
    id: number;
    title: string;
    body: string;
    triggerAtIso?: string;
    deepLink?: string;
  }) => Promise<{ scheduled: boolean }>;
}

export interface NativeCapabilityReport {
  platform: NativePlatform;
  osAiBackend: OsAiBackend;
  osAiAvailable: boolean;
  osVersion: string;
  sqliteBackend: 'capacitor_sqlite' | 'node_sqlite' | 'indexeddb';
  offlineNotificationsSupported: boolean;
  supportsGlobalHotkey: boolean;
  estimatedAppSizeMb: number;
  zeroApiKeyReady: boolean;
  vaultPath?: string;
}

export interface BridgedAnswerResult {
  answer: string;
  backendUsed: OsAiBackend;
  latencyMs: number;
  verification: VerificationReport;
  repairedByShield: boolean;
  receiptCount: number;
}

function getInjectedCapacitorBridge(): NativeBridgePlugin | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    Capacitor?: {
      getPlatform?: () => string;
      Plugins?: { ExocortexNativeBridge?: NativeBridgePlugin };
    };
  };
  return w.Capacitor?.Plugins?.ExocortexNativeBridge || null;
}

function detectStaticPlatform(): NativePlatform {
  if (typeof window === 'undefined') return 'node_server';
  const w = window as unknown as {
    __TAURI__?: unknown;
    __TAURI_INTERNALS__?: unknown;
    Capacitor?: { getPlatform?: () => string };
  };
  if (w.__TAURI__ || w.__TAURI_INTERNALS__) return 'macos_tauri';
  const capPlat = w.Capacitor?.getPlatform?.();
  if (capPlat === 'ios') {
    const isIpad =
      /iPad/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return isIpad ? 'ipados' : 'ios';
  }
  if (capPlat === 'android') return 'android';
  return 'web_pwa';
}

/**
 * Inspects available zero-MB OS-native AI runtimes, local SQLite/IDB storage,
 * and offline notification capabilities across iOS, iPadOS, Android, macOS, and PWA.
 */
export async function detectNativeCapabilities(
  customBridge?: NativeBridgePlugin | null
): Promise<NativeCapabilityReport> {
  const platform = detectStaticPlatform();
  const bridge = customBridge !== undefined ? customBridge : getInjectedCapacitorBridge();

  if (bridge?.getCapabilities) {
    try {
      const cap = await bridge.getCapabilities();
      const rawBackend = String(cap.osAiBackend || '');
      let osAiBackend: OsAiBackend = 'deterministic_composer';
      if (cap.osAiAvailable) {
        if (rawBackend.includes('apple') || platform === 'ios' || platform === 'ipados') {
          osAiBackend = 'apple_foundation_models';
        } else if (rawBackend.includes('gemini') || platform === 'android') {
          osAiBackend = 'android_gemini_nano';
        }
      }
      return {
        platform,
        osAiBackend,
        osAiAvailable: Boolean(cap.osAiAvailable),
        osVersion: cap.osVersion || 'native',
        sqliteBackend: 'capacitor_sqlite',
        offlineNotificationsSupported: cap.supportsLocalNotifications !== false,
        supportsGlobalHotkey: platform === 'macos_tauri',
        estimatedAppSizeMb: platform === 'macos_tauri' ? 14 : 22,
        zeroApiKeyReady: true,
        vaultPath: cap.vaultPath,
      };
    } catch {
      // Fall through to deterministic zero-MB fallback
    }
  }

  if (platform === 'macos_tauri') {
    return {
      platform,
      osAiBackend: 'apple_foundation_models',
      osAiAvailable: false,
      osVersion: 'macOS Desktop',
      sqliteBackend: 'node_sqlite',
      offlineNotificationsSupported: true,
      supportsGlobalHotkey: true,
      estimatedAppSizeMb: 14,
      zeroApiKeyReady: true,
    };
  }

  if (platform === 'node_server') {
    return {
      platform,
      osAiBackend: 'deterministic_composer',
      osAiAvailable: true,
      osVersion: `Node ${process.version}`,
      sqliteBackend: 'node_sqlite',
      offlineNotificationsSupported: true,
      supportsGlobalHotkey: false,
      estimatedAppSizeMb: 18,
      zeroApiKeyReady: true,
    };
  }

  return {
    platform,
    osAiBackend: 'deterministic_composer',
    osAiAvailable: true,
    osVersion: typeof navigator !== 'undefined' ? navigator.platform || 'Web' : 'Web',
    sqliteBackend: 'indexeddb',
    offlineNotificationsSupported:
      typeof window !== 'undefined' && 'Notification' in window,
    supportsGlobalHotkey: false,
    estimatedAppSizeMb: 8,
    zeroApiKeyReady: true,
  };
}

/**
 * Builds an evidence-locked prompt for OS-native on-device models (Apple Foundation Models
 * or Android Gemini Nano). Models may ONLY rephrase verified facts — never invent new claims.
 */
export function buildStrictEvidencePrompt(args: {
  question: string;
  bundle: EvidenceBundle;
  symbolicAnswer: SymbolicAnswer;
  userName?: string;
  speakAsMe?: boolean;
}): { systemPrompt: string; userPrompt: string } {
  const voice = args.speakAsMe
    ? `Speak warmly in 1st person as ${args.userName || 'the user'}'s memory ("I remember...", "My...").`
    : `Speak warmly in 2nd person ("You logged...", "Your...").`;

  const receiptLines = args.bundle.receipts
    .slice(0, 8)
    .map((r, i) => `${i + 1}. [${r.date || 'undated'}] "${r.quote}"`)
    .join('\n');

  const systemPrompt = [
    'You are the phrasing layer of Exocortex, a zero-hallucination personal memory engine.',
    voice,
    'HARD RULES:',
    '1. Do NOT invent, estimate, or alter ANY number, weight, duration, date, price, or person name.',
    '2. Every single factual claim in your answer MUST come verbatim from the VERIFIED BASE ANSWER or VERIFIED RECEIPTS below.',
    '3. Keep it concise (2–4 natural sentences). Never output raw JSON or [Source: ...] debug tags.',
  ].join('\n');

  const userPrompt = [
    `QUESTION: ${args.question}`,
    '',
    `VERIFIED BASE ANSWER:\n${args.symbolicAnswer.answer}`,
    '',
    receiptLines ? `VERIFIED RECEIPTS:\n${receiptLines}` : 'VERIFIED RECEIPTS: None',
  ].join('\n');

  return { systemPrompt, userPrompt };
}

/**
 * Phrases a verified EvidenceBundle using the best zero-API-key on-device runtime:
 *   1. If the symbolic solver already abstained or gave a high-confidence exact answer with no
 *      native LLM needed, returns immediately in <1ms.
 *   2. If an OS-native model (Apple Foundation Models / Android Gemini Nano) is available via
 *      `nativeBridge`, asks it to phrase ONLY the verified evidence, then passes its output through
 *      Stage 4 (`verifyResponseAgainstEvidence`). Any hallucinated date/number triggers instant
 *      shield repair back to the exact verified symbolic fallback.
 */
export async function phraseEvidenceWithBestLocalRuntime(args: {
  question: string;
  bundle: EvidenceBundle;
  symbolicAnswer: SymbolicAnswer;
  userName?: string;
  speakAsMe?: boolean;
  nativeBridge?: NativeBridgePlugin | null;
  preferNaturalOsPhrasing?: boolean;
}): Promise<BridgedAnswerResult> {
  const start = Date.now();
  const { question, bundle, symbolicAnswer, userName, speakAsMe } = args;

  // Hard abstention & exact symbolic counts/stats never risk LLM drift unless phrasing is requested
  const bridge =
    args.nativeBridge !== undefined ? args.nativeBridge : getInjectedCapacitorBridge();

  if (
    symbolicAnswer.abstained ||
    !args.preferNaturalOsPhrasing ||
    !bridge?.generateConstrainedText
  ) {
    const verification = verifyResponseAgainstEvidence({
      draftText: symbolicAnswer.answer,
      evidence: bundle,
      symbolicFallback: symbolicAnswer,
    });
    const repaired = verification.source === 'repaired_by_shield';
    return {
      answer: verification.finalAnswer,
      backendUsed: 'deterministic_composer',
      latencyMs: Date.now() - start,
      verification,
      repairedByShield: repaired,
      receiptCount: bundle.receipts.length,
    };
  }

  try {
    const { systemPrompt, userPrompt } = buildStrictEvidencePrompt({
      question,
      bundle,
      symbolicAnswer,
      userName,
      speakAsMe,
    });
    const generated = await bridge.generateConstrainedText({
      systemPrompt,
      userPrompt,
      maxTokens: 220,
      temperature: 0.15,
    });

    const draft = (generated?.text || '').trim();
    const verification = verifyResponseAgainstEvidence({
      draftText: draft || symbolicAnswer.answer,
      evidence: bundle,
      symbolicFallback: symbolicAnswer,
    });
    const repaired = verification.source === 'repaired_by_shield';

    const rawBackend = String(generated?.backend || '');
    const backendUsed: OsAiBackend = rawBackend.includes('apple')
      ? 'apple_foundation_models'
      : rawBackend.includes('gemini')
        ? 'android_gemini_nano'
        : 'local_mlx_neocortex';

    return {
      answer: verification.finalAnswer,
      backendUsed: repaired ? 'deterministic_composer' : backendUsed,
      latencyMs: Date.now() - start,
      verification,
      repairedByShield: repaired,
      receiptCount: bundle.receipts.length,
    };
  } catch {
    const verification = verifyResponseAgainstEvidence({
      draftText: symbolicAnswer.answer,
      evidence: bundle,
      symbolicFallback: symbolicAnswer,
    });
    const repaired = verification.source === 'repaired_by_shield';
    return {
      answer: verification.finalAnswer,
      backendUsed: 'deterministic_composer',
      latencyMs: Date.now() - start,
      verification,
      repairedByShield: repaired,
      receiptCount: bundle.receipts.length,
    };
  }
}
