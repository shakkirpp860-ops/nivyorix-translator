import type { LanguageOption } from "../shared/languages";
import type { SpeechRecognitionInstance } from "../types";

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function getSpeechRecognitionConstructor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Finds an EXACT matching device voice for the target language.
 * Returns null if the device lacks a true voice for this language so Step 2
 * (server-side MP3 TTS proxy) handles playback cleanly without silence.
 */
export function findExactDeviceVoice(
  voices: SpeechSynthesisVoice[],
  language: LanguageOption
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  // 1. Exact BCP-47 locale match (e.g. ml-IN, ar-SA, en-US, fil-PH)
  const targetLocale = language.speechLocale.toLowerCase();
  const exactLocaleMatch = voices.find(
    (v) => v.lang.replace(/_/g, "-").toLowerCase() === targetLocale
  );
  if (exactLocaleMatch) return exactLocaleMatch;

  // 2. Exact match against any listed language prefix (e.g. ar-AE, ta-LK, tl-PH)
  for (const prefix of language.ttsPrefixes) {
    const normalized = prefix.replace(/_/g, "-").toLowerCase();
    const match = voices.find(
      (v) => v.lang.replace(/_/g, "-").toLowerCase() === normalized
    );
    if (match) return match;
  }

  // 3. Exact primary language subtag match (e.g. "ml" matches "ml-IN" or "ml")
  const allowedSubtags = new Set<string>([language.code.toLowerCase()]);
  for (const prefix of language.ttsPrefixes) {
    allowedSubtags.add(prefix.split(/[-_]/)[0].toLowerCase());
  }

  const subtagMatch = voices.find((v) => {
    const subtag = v.lang.split(/[-_]/)[0].toLowerCase();
    return allowedSubtags.has(subtag);
  });

  return subtagMatch || null;
}

// Singleton HTML5 Audio element + in-memory cache for mobile autoplay compatibility
let sharedAudio: HTMLAudioElement | null = null;
let audioUnlocked = false;
let activeAbortController: AbortController | null = null;
let activeRequestId = 0;

// Tiny silent 1-sample WAV to unlock audio on iOS Safari & Android Chrome inside a user gesture
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

const MAX_CACHE_ENTRIES = 40;
const audioBlobUrlCache = new Map<string, string>();

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return null;
  }
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = "auto";
    (sharedAudio as HTMLAudioElement & { playsInline?: boolean }).playsInline =
      true;
  }
  return sharedAudio;
}

/**
 * Call synchronously inside a user tap/click handler so asynchronous MP3
 * playback is permitted by mobile Safari and Android Chrome autoplay policies.
 */
export function unlockAudioPlayback(): void {
  if (audioUnlocked) return;
  const audio = getSharedAudio();
  if (!audio) return;
  try {
    audio.src = SILENT_WAV_DATA_URI;
    audio.muted = true;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
          audioUnlocked = true;
        })
        .catch(() => {
          audio.muted = false;
        });
    }
  } catch {
    audio.muted = false;
  }
}

export function clearAudioCache(): void {
  for (const url of audioBlobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  audioBlobUrlCache.clear();
}

function cacheBlobUrl(cacheKey: string, url: string): void {
  if (audioBlobUrlCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioBlobUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestUrl = audioBlobUrlCache.get(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
      audioBlobUrlCache.delete(oldestKey);
    }
  }
  audioBlobUrlCache.set(cacheKey, url);
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function stopSpeaking(): void {
  activeRequestId += 1;

  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }

  if (sharedAudio) {
    try {
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
      sharedAudio.pause();
      sharedAudio.currentTime = 0;
    } catch {
      // Ignore audio element stop failures
    }
  }

  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser speech cancel failures
    }
  }
}

export interface PlayAiSpeechOptions {
  text: string;
  language: LanguageOption;
  licenseKey: string;
  /** Skip browser speechSynthesis and play strictly via server-side MP3 TTS proxy */
  forceServerProxy?: boolean;
  onLoading?: () => void;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
  onLicenseExpired?: (details?: {
    companyName?: string;
    expiryDate?: string;
    daysRemaining?: number;
  }) => void;
  onLicenseRevoked?: () => void;
}

/**
 * Prefetches a prompt MP3 into the in-memory cache so greeting audio plays with 0ms delay.
 */
export async function preloadServerTts(
  text: string,
  language: LanguageOption,
  licenseKey: string
): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed || !licenseKey) return;
  const cacheKey = `${language.code}:${trimmed}`;
  if (audioBlobUrlCache.has(cacheKey)) return;

  try {
    const response = await fetch("/api/tts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-license-key": licenseKey,
      },
      body: JSON.stringify({
        text: trimmed,
        language: language.code,
        licenseKey,
      }),
    });
    if (!response.ok) return;
    const data = await response.json();
    if (!data.audioBase64) return;
    const blobUrl = base64ToBlobUrl(
      data.audioBase64,
      data.mimeType || "audio/mpeg"
    );
    cacheBlobUrl(cacheKey, blobUrl);
  } catch {
    // Silent prefetch failure — real playback will retry normally
  }
}

/**
 * Reliable 2-step voice player for all 10 languages:
 * 1. Uses browser `window.speechSynthesis` ONLY if an exact voice for that
 *    language exists on the device (skipped when `forceServerProxy` is true).
 * 2. Otherwise (or if device playback errors), plays clear MP3 audio via our
 *    backend TTS audio proxy (`POST /api/tts`).
 */
export async function playAiSpeech({
  text,
  language,
  licenseKey,
  forceServerProxy = false,
  onLoading,
  onStart,
  onEnd,
  onError,
  onLicenseExpired,
  onLicenseRevoked,
}: PlayAiSpeechOptions): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) return;

  stopSpeaking();
  const requestId = activeRequestId;
  const cacheKey = `${language.code}:${trimmed}`;

  const playMp3ViaProxy = async (): Promise<void> => {
    const playUrl = (url: string): Promise<void> =>
      new Promise((resolve) => {
        const audio = getSharedAudio();
        if (!audio) {
          onEnd?.();
          onError?.("Audio playback is unavailable in this browser.");
          resolve();
          return;
        }

        if (audio.src !== url) {
          audio.src = url;
        } else {
          try {
            audio.currentTime = 0;
          } catch {
            // Ignore seek failure
          }
        }
        audio.muted = false;

        audio.onended = () => {
          if (requestId === activeRequestId) {
            onEnd?.();
          }
          resolve();
        };
        audio.onerror = () => {
          if (requestId === activeRequestId) {
            onEnd?.();
            onError?.("Could not play audio clip. Tap Speak Aloud to retry.");
          }
          resolve();
        };

        const startPromise = audio.play();
        if (startPromise && typeof startPromise.then === "function") {
          startPromise
            .then(() => {
              if (requestId === activeRequestId) {
                onStart?.();
              }
            })
            .catch(() => {
              if (requestId === activeRequestId) {
                onEnd?.();
                onError?.(
                  "Audio playback was paused by your device. Tap Speak Aloud to play."
                );
              }
              resolve();
            });
        } else if (requestId === activeRequestId) {
          onStart?.();
        }
      });

    // Instant 0ms replay if already cached in memory
    const cachedUrl = audioBlobUrlCache.get(cacheKey);
    if (cachedUrl) {
      await playUrl(cachedUrl);
      return;
    }

    onLoading?.();
    const controller = new AbortController();
    activeAbortController = controller;

    const postTts = async (signal: AbortSignal) =>
      fetch("/api/tts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-license-key": licenseKey,
        },
        body: JSON.stringify({
          text: trimmed,
          language: language.code,
          licenseKey,
        }),
        signal,
      });

    let currentController = controller;
    try {
      let response: Response | null = null;
      let lastTtsErr: unknown = null;

      for (let attempt = 0; attempt <= 1; attempt++) {
        if (attempt > 0) {
          currentController = new AbortController();
          activeAbortController = currentController;
        }
        let timedOut = false;
        const timeoutId = window.setTimeout(() => {
          timedOut = true;
          currentController.abort();
        }, 4000);
        try {
          const res = await postTts(currentController.signal);
          window.clearTimeout(timeoutId);
          if (res.status >= 500 && attempt === 0) {
            continue;
          }
          response = res;
          break;
        } catch (err) {
          window.clearTimeout(timeoutId);
          lastTtsErr = err;
          // Respect explicit user/caller cancellation immediately
          if (!timedOut && err instanceof DOMException && err.name === "AbortError") {
            throw err;
          }
          if (attempt === 1) {
            throw err;
          }
        }
      }

      if (!response) {
        throw lastTtsErr || new Error("TTS_TIMEOUT");
      }

      if (requestId !== activeRequestId) return;

      const data = await response.json();

      if (response.status === 403 && data.code === "LICENSE_EXPIRED") {
        onEnd?.();
        onLicenseExpired?.({
          companyName: data.companyName,
          expiryDate: data.expiryDate,
          daysRemaining: data.daysRemaining,
        });
        return;
      }
      if (response.status === 401) {
        onEnd?.();
        onLicenseRevoked?.();
        return;
      }
      if (!response.ok || !data.audioBase64) {
        onEnd?.();
        onError?.(data.error || "Unable to load voice audio right now.");
        return;
      }

      const blobUrl = base64ToBlobUrl(
        data.audioBase64,
        data.mimeType || "audio/mpeg"
      );
      cacheBlobUrl(cacheKey, blobUrl);

      if (requestId !== activeRequestId) return;
      await playUrl(blobUrl);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (requestId !== activeRequestId) return;
      onEnd?.();
      onError?.("Voice audio could not load. Please check your connection.");
    } finally {
      if (activeAbortController === currentController) {
        activeAbortController = null;
      }
    }
  };

  // STEP 1: Use built-in window.speechSynthesis ONLY if an exact matching voice exists
  // (skipped for system welcome prompts where `forceServerProxy` guarantees consistent clear MP3)
  if (!forceServerProxy && isSpeechSynthesisSupported()) {
    const voices = window.speechSynthesis.getVoices();
    const exactVoice = findExactDeviceVoice(voices, language);
    if (exactVoice) {
      const deviceOk = await new Promise<boolean>((resolve) => {
        let settled = false;
        let started = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(startGuardTimer);
          resolve(ok);
        };

        // Guard against Android WebView/Chrome silently ignoring speak()
        const startGuardTimer = window.setTimeout(() => {
          if (!started) {
            try {
              window.speechSynthesis.cancel();
            } catch {
              // ignore
            }
            finish(false);
          }
        }, 900);

        try {
          const utterance = new SpeechSynthesisUtterance(trimmed);
          utterance.voice = exactVoice;
          utterance.lang = exactVoice.lang;
          utterance.rate = 0.94;
          utterance.pitch = 1.0;

          utterance.onstart = () => {
            started = true;
            window.clearTimeout(startGuardTimer);
            if (requestId === activeRequestId) {
              onStart?.();
            }
          };
          utterance.onend = () => {
            if (requestId === activeRequestId) {
              onEnd?.();
            }
            finish(true);
          };
          utterance.onerror = () => {
            finish(false);
          };

          window.speechSynthesis.speak(utterance);
        } catch {
          finish(false);
        }
      });

      if (deviceOk || requestId !== activeRequestId) {
        return;
      }
    }
  }

  // STEP 2: Fall back seamlessly to server-side MP3 TTS audio proxy
  if (requestId === activeRequestId) {
    await playMp3ViaProxy();
  }
}
