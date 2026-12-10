'use client';

type VerifiedCallback = (verified: boolean) => void;

interface SpeechRecognitionWindow extends Window {
  SpeechRecognition?: unknown;
  webkitSpeechRecognition?: unknown;
}

let ttsUnreliable = false;
let micUnreliable = false;

const ttsListeners = new Set<VerifiedCallback>();
const micListeners = new Set<VerifiedCallback>();

let voicesChangedAttached = false;

function notifyTtsListeners(): void {
  const verified = checkTtsVerified();
  ttsListeners.forEach((cb) => {
    try {
      cb(verified);
    } catch {
      // Ignore subscriber errors
    }
  });
}

function attachVoicesChangedListener(): void {
  if (voicesChangedAttached || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  const synth = window.speechSynthesis;
  if (!synth) return;

  voicesChangedAttached = true;
  if (typeof synth.addEventListener === 'function') {
    synth.addEventListener('voiceschanged', notifyTtsListeners);
  } else {
    const prevHandler = synth.onvoiceschanged;
    synth.onvoiceschanged = (ev) => {
      if (typeof prevHandler === 'function') {
        prevHandler.call(synth, ev);
      }
      notifyTtsListeners();
    };
  }
}

export function checkTtsVerified(): boolean {
  if (ttsUnreliable) return false;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (navigator.webdriver === true) return false;

  if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') {
    return false;
  }

  const synth = window.speechSynthesis;
  if (!synth || typeof synth.speak !== 'function' || typeof synth.getVoices !== 'function') {
    return false;
  }

  try {
    const voices = synth.getVoices();
    return Array.isArray(voices) && voices.length > 0;
  } catch {
    return false;
  }
}

export function subscribeTtsVerified(cb: VerifiedCallback): () => void {
  ttsListeners.add(cb);
  attachVoicesChangedListener();
  cb(checkTtsVerified());

  return () => {
    ttsListeners.delete(cb);
  };
}

export function markTtsUnreliable(): void {
  if (ttsUnreliable) return;
  ttsUnreliable = true;
  ttsListeners.forEach((cb) => {
    try {
      cb(false);
    } catch {
      // Ignore subscriber errors
    }
  });
}

async function getMicPermissionState(): Promise<'granted' | 'denied' | 'prompt'> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return 'prompt';
    }
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    if (status?.state === 'granted' || status?.state === 'denied' || status?.state === 'prompt') {
      return status.state;
    }
    return 'prompt';
  } catch {
    // Safari and some browsers throw on permissions.query({ name: 'microphone' })
    return 'prompt';
  }
}

async function isServerTranscriptionAvailable(): Promise<boolean> {
  try {
    const res = await fetch('/api/audio/transcribe', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { available?: unknown };
    return data?.available === true;
  } catch {
    return false;
  }
}

function hasBrowserSpeechRecognition(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as SpeechRecognitionWindow;
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

export async function checkMicVerified(): Promise<boolean> {
  if (micUnreliable) return false;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (window.isSecureContext !== true) return false;
  if (navigator.webdriver === true) return false;

  if (
    typeof navigator.mediaDevices?.getUserMedia !== 'function' ||
    typeof navigator.mediaDevices?.enumerateDevices !== 'function' ||
    typeof window.MediaRecorder !== 'function'
  ) {
    return false;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const hasAudioInput = Array.isArray(devices) && devices.some((d) => d.kind === 'audioinput');
    if (!hasAudioInput) return false;
  } catch {
    return false;
  }

  const permissionState = await getMicPermissionState();
  if (permissionState === 'denied') return false;

  if (micUnreliable) return false;

  const serverAvailable = await isServerTranscriptionAvailable();
  if (micUnreliable) return false;
  if (serverAvailable) return true;

  const browserRecognitionReady =
    hasBrowserSpeechRecognition() &&
    navigator.onLine !== false &&
    permissionState === 'granted';

  return browserRecognitionReady && !micUnreliable;
}

export function subscribeMicVerified(cb: VerifiedCallback): () => void {
  let active = true;
  micListeners.add(cb);

  const runCheck = () => {
    void checkMicVerified().then((verified) => {
      if (active) {
        cb(verified);
      }
    });
  };

  runCheck();

  const onEnvironmentChange = () => {
    if (active) runCheck();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onEnvironmentChange);
    window.addEventListener('offline', onEnvironmentChange);
  }

  const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (mediaDevices && typeof mediaDevices.addEventListener === 'function') {
    mediaDevices.addEventListener('devicechange', onEnvironmentChange);
  }

  return () => {
    active = false;
    micListeners.delete(cb);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onEnvironmentChange);
      window.removeEventListener('offline', onEnvironmentChange);
    }
    if (mediaDevices && typeof mediaDevices.removeEventListener === 'function') {
      mediaDevices.removeEventListener('devicechange', onEnvironmentChange);
    }
  };
}

export function markMicUnreliable(): void {
  if (micUnreliable) return;
  micUnreliable = true;
  micListeners.forEach((cb) => {
    try {
      cb(false);
    } catch {
      // Ignore subscriber errors
    }
  });
}
