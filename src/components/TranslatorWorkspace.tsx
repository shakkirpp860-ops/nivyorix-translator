import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Mic,
  Square,
  Volume2,
  VolumeX,
  ArrowLeftRight,
  Send,
  Copy,
  Check,
  Trash2,
  LogOut,
  AlertCircle,
  Loader2,
  RotateCcw,
  Lock,
  Unlock,
  Radio,
  Hand,
  X,
  MessageCircle,
} from "lucide-react";
import {
  SUPPORTED_LANGUAGES,
  LANGUAGE_MAP,
  type LanguageCode,
} from "../shared/languages";
import {
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
  playAiSpeech,
  preloadServerTts,
  stopSpeaking,
  unlockAudioPlayback,
  clearAudioCache,
} from "../lib/speech";
import { matchSpokenLanguage } from "../lib/languageMatcher";
import type {
  ActiveLicense,
  SpeechRecognitionInstance,
  TranslationTurn,
} from "../types";
import { BrandMark, AppFooter } from "./BrandMark";
import { PWAInstallButton } from "./PWAInstallButton";
import {
  FreeTextTranslatorToggle,
  FreeTextTranslatorPanel,
} from "./FreeTextTranslator";

interface TranslatorWorkspaceProps {
  license: ActiveLicense;
  onLicenseExpired: (details?: {
    companyName?: string;
    expiryDate?: string;
    daysRemaining?: number;
  }) => void;
  onLicenseRevoked: () => void;
  onSignOut: () => void;
  onOpenAdmin: () => void;
  onNetworkError: () => void;
  freeTranslatorOpen: boolean;
  onToggleFreeTranslator: () => void;
}

type SensorPhase =
  | "idle"
  | "sensor_armed"
  | "greeting"
  | "listening_language"
  | "confirming_language"
  | "listening_message"
  | "listening_receptionist";

const WELCOME_PROMPT_EN =
  "Welcome! Which language do you speak? Please say Malayalam, Arabic, Hindi, Tamil, Urdu, Bengali, Tagalog, Nepali, or Telugu.";

const RETRY_LANGUAGE_PROMPT_EN =
  "Sorry, I did not catch that. Please say Malayalam, Arabic, Hindi, Tamil, Urdu, Bengali, Tagalog, Nepali, or Telugu.";

// Near-instant conversation turn timings (zero artificial pause)
const SENTENCE_PAUSE_MS = 600;
const FAST_TURN_GAP_MS = 0;
const TRANSLATE_FETCH_TIMEOUT_MS = 12000;
const TRANSLATE_FETCH_RETRIES = 1;

// Ignore empty, whitespace-only, punctuation-only, or 1-character noise transcripts
function isMeaningfulTranscript(raw: string): boolean {
  const cleaned = raw.trim().replace(/[\s.,!?;:'"()\-—_…।]+/g, "");
  return Array.from(cleaned).length >= 2;
}

// 60-second smart patience window with a gentle 15-second reminder
const PATIENCE_TOTAL_MS = 60_000;
const GENTLE_PROMPT_MS = 15_000;

export function TranslatorWorkspace({
  license,
  onLicenseExpired,
  onLicenseRevoked,
  onSignOut,
  onOpenAdmin,
  onNetworkError,
  freeTranslatorOpen,
  onToggleFreeTranslator,
}: TranslatorWorkspaceProps) {
  // Person A = Visitor (default Malayalam), Person B = Receptionist (default Arabic)
  const [langA, setLangA] = useState<LanguageCode>("ml");
  const [langB, setLangB] = useState<LanguageCode>("ar");
  const [receptionistLangLocked, setReceptionistLangLocked] = useState(false);

  const [textA, setTextA] = useState("");
  const [textB, setTextB] = useState("");

  const [listeningSpeaker, setListeningSpeaker] = useState<"A" | "B" | null>(
    null
  );
  const [interimTranscript, setInterimTranscript] = useState("");
  const [translatingSpeaker, setTranslatingSpeaker] = useState<
    "A" | "B" | null
  >(null);
  const [loadingAudioTurnId, setLoadingAudioTurnId] = useState<string | null>(
    null
  );
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [history, setHistory] = useState<TranslationTurn[]>([]);
  const [latestTurn, setLatestTurn] = useState<TranslationTurn | null>(null);

  // Smart Reception Voice Sensor & Auto Two-Way Reply states (both default: OFF)
  const [voiceSensorEnabled, setVoiceSensorEnabled] = useState(false);
  const [autoTwoWayReply, setAutoTwoWayReply] = useState(false);
  const [sensorPhase, setSensorPhase] = useState<SensorPhase>("idle");
  const [sensorNote, setSensorNote] = useState<string>("");
  const [micLevel, setMicLevel] = useState(0);
  const [inActiveConversationLoop, setInActiveConversationLoop] =
    useState(false);
  const [patienceSecondsLeft, setPatienceSecondsLeft] = useState<number | null>(
    null
  );

  // Live refs to avoid stale closures across async speech & audio callbacks
  const langARef = useRef<LanguageCode>(langA);
  const langBRef = useRef<LanguageCode>(langB);
  const autoSpeakRef = useRef(autoSpeak);
  const autoTwoWayRef = useRef(autoTwoWayReply);
  const voiceSensorEnabledRef = useRef(voiceSensorEnabled);
  const sensorPhaseRef = useRef<SensorPhase>(sensorPhase);
  const sensorRetryCountRef = useRef(0);
  const flowTokenRef = useRef(0);
  const cooldownUntilRef = useRef(0);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const finalTranscriptRef = useRef("");
  const activeSpeakerRef = useRef<"A" | "B" | null>(null);
  const sentencePauseTimerRef = useRef<number | null>(null);
  const patienceIntervalRef = useRef<number | null>(null);
  const turnDeadlineRef = useRef(0);
  const turnWaitStartedAtRef = useRef(0);
  const gentlePromptSentRef = useRef(false);
  const gentlePromptPlayingRef = useRef(false);
  const hasSpokenInTurnRef = useRef(false);

  // Mic-only Voice Activity Detection (AudioContext + MediaStream, video: false)
  const vadStreamRef = useRef<MediaStream | null>(null);
  const vadContextRef = useRef<AudioContext | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const rearmTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);

  langARef.current = langA;
  langBRef.current = langB;
  autoSpeakRef.current = autoSpeak;
  autoTwoWayRef.current = autoTwoWayReply;
  voiceSensorEnabledRef.current = voiceSensorEnabled;
  sensorPhaseRef.current = sensorPhase;

  const speechSupported = isSpeechRecognitionSupported();

  // Preload browser speech voices & warm-cache the English welcome MP3
  useEffect(() => {
    void preloadServerTts(WELCOME_PROMPT_EN, LANGUAGE_MAP.en, license.key);
    void preloadServerTts(RETRY_LANGUAGE_PROMPT_EN, LANGUAGE_MAP.en, license.key);

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
      const onVoicesChanged = () => {
        window.speechSynthesis.getVoices();
      };
      window.speechSynthesis.addEventListener("voiceschanged", onVoicesChanged);
      return () => {
        window.speechSynthesis.removeEventListener(
          "voiceschanged",
          onVoicesChanged
        );
      };
    }
  }, [license.key]);

  // Warm-cache gentle listening prompts & confirmations for both active languages
  useEffect(() => {
    const a = LANGUAGE_MAP[langA];
    const b = LANGUAGE_MAP[langB];
    void preloadServerTts(a.gentlePrompt, a, license.key);
    void preloadServerTts(a.confirmationPrompt, a, license.key);
    void preloadServerTts(b.gentlePrompt, b, license.key);
    void preloadServerTts(b.confirmationPrompt, b, license.key);
  }, [langA, langB, license.key]);

  const stopVadMonitor = useCallback(() => {
    if (vadRafRef.current !== null) {
      cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (vadStreamRef.current) {
      vadStreamRef.current.getTracks().forEach((track) => track.stop());
      vadStreamRef.current = null;
    }
    if (vadContextRef.current) {
      void vadContextRef.current.close().catch(() => {});
      vadContextRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const clearSentencePauseTimer = useCallback(() => {
    if (sentencePauseTimerRef.current !== null) {
      window.clearTimeout(sentencePauseTimerRef.current);
      sentencePauseTimerRef.current = null;
    }
  }, []);

  const clearPatienceTimer = useCallback(() => {
    if (patienceIntervalRef.current !== null) {
      window.clearInterval(patienceIntervalRef.current);
      patienceIntervalRef.current = null;
    }
    gentlePromptPlayingRef.current = false;
    setPatienceSecondsLeft(null);
  }, []);

  const clearRearmTimer = useCallback(() => {
    if (rearmTimerRef.current !== null) {
      window.clearTimeout(rearmTimerRef.current);
      rearmTimerRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    clearSentencePauseTimer();
  }, [clearSentencePauseTimer]);

  const stopActiveRecognition = useCallback(
    (resetPatience = true) => {
      clearSentencePauseTimer();
      if (resetPatience) {
        clearPatienceTimer();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onresult = null;
          recognitionRef.current.abort();
        } catch {
          // Ignore abort errors
        }
        recognitionRef.current = null;
      }
      activeSpeakerRef.current = null;
      finalTranscriptRef.current = "";
      setListeningSpeaker(null);
      setInterimTranscript("");
    },
    [clearSentencePauseTimer, clearPatienceTimer]
  );

  const updateSensorPhase = useCallback((next: SensorPhase, note = "") => {
    sensorPhaseRef.current = next;
    setSensorPhase(next);
    setSensorNote(note);
  }, []);

  const cancelSensorFlow = useCallback(
    (disableSensorSwitch = false) => {
      flowTokenRef.current += 1;
      clearRearmTimer();
      clearPatienceTimer();
      stopVadMonitor();
      stopActiveRecognition(true);
      stopSpeaking();
      setLoadingAudioTurnId(null);
      setSpeakingTurnId(null);
      setInActiveConversationLoop(false);
      sensorRetryCountRef.current = 0;

      if (disableSensorSwitch) {
        voiceSensorEnabledRef.current = false;
        setVoiceSensorEnabled(false);
        updateSensorPhase("idle", "");
      } else {
        updateSensorPhase("idle", "");
      }
    },
    [
      clearRearmTimer,
      clearPatienceTimer,
      stopVadMonitor,
      stopActiveRecognition,
      updateSensorPhase,
    ]
  );

  // Full cleanup on unmount (releases mic tracks, audio context, speech, cache)
  useEffect(() => {
    return () => {
      flowTokenRef.current += 1;
      clearRearmTimer();
      clearPatienceTimer();
      stopVadMonitor();
      stopActiveRecognition(true);
      stopSpeaking();
      clearAudioCache();
    };
  }, [clearRearmTimer, clearPatienceTimer, stopVadMonitor, stopActiveRecognition]);

  // Refs for mutually recursive sensor & auto two-way scheduling
  const scheduleRearmSensorRef = useRef<(delayMs?: number) => void>(() => {});
  const startGreetingFlowRef = useRef<() => void>(() => {});
  const listenForSpeakerAutoRef = useRef<
    (
      speaker: "A" | "B",
      langCode: LanguageCode,
      token: number,
      inAutoLoop: boolean,
      preserveDeadline?: boolean
    ) => void
  >(() => {});

  const speakSystemPrompt = useCallback(
    (
      promptText: string,
      token: number,
      languageCode: LanguageCode = "en"
    ): Promise<void> =>
      new Promise((resolve) => {
        if (flowTokenRef.current !== token) {
          resolve();
          return;
        }
        const targetLang = LANGUAGE_MAP[languageCode];
        void playAiSpeech({
          text: promptText,
          language: targetLang,
          licenseKey: license.key,
          forceServerProxy: true,
          onEnd: () => resolve(),
          onError: (msg) => {
            if (flowTokenRef.current === token) {
              setErrorMessage(msg);
            }
            resolve();
          },
          onLicenseExpired: (details) => {
            cancelSensorFlow(true);
            onLicenseExpired(details);
            resolve();
          },
          onLicenseRevoked: () => {
            cancelSensorFlow(true);
            onLicenseRevoked();
            resolve();
          },
        });
      }),
    [license.key, cancelSensorFlow, onLicenseExpired, onLicenseRevoked]
  );

  const triggerAiVoice = useCallback(
    (
      turn: TranslationTurn,
      afterDone?: () => void,
      forceServerProxy = true
    ) => {
      const targetOption = LANGUAGE_MAP[turn.targetLang];
      void playAiSpeech({
        text: turn.translatedText,
        language: targetOption,
        licenseKey: license.key,
        forceServerProxy,
        onLoading: () => {
          setLoadingAudioTurnId(turn.id);
          setSpeakingTurnId(null);
        },
        onStart: () => {
          setLoadingAudioTurnId((curr) => (curr === turn.id ? null : curr));
          setSpeakingTurnId(turn.id);
        },
        onEnd: () => {
          setLoadingAudioTurnId((curr) => (curr === turn.id ? null : curr));
          setSpeakingTurnId((curr) => (curr === turn.id ? null : curr));
          afterDone?.();
        },
        onError: (msg) => {
          setLoadingAudioTurnId((curr) => (curr === turn.id ? null : curr));
          setSpeakingTurnId((curr) => (curr === turn.id ? null : curr));
          setErrorMessage(msg);
          afterDone?.();
        },
        onLicenseExpired: (details) => {
          cancelSensorFlow(true);
          onLicenseExpired(details);
        },
        onLicenseRevoked: () => {
          cancelSensorFlow(true);
          onLicenseRevoked();
        },
      });
    },
    [license.key, cancelSensorFlow, onLicenseExpired, onLicenseRevoked]
  );

  const performTranslation = useCallback(
    async (
      speaker: "A" | "B",
      rawText: string,
      options?: {
        sourceLangOverride?: LanguageCode;
        fromSensor?: boolean;
        inAutoLoop?: boolean;
      }
    ) => {
      const cleaned = rawText.trim();
      if (!isMeaningfulTranscript(cleaned)) return;

      const sourceLang =
        options?.sourceLangOverride ??
        (speaker === "A" ? langARef.current : langBRef.current);
      // Person B (Receptionist) target language always comes live from langBRef (respects Lock)
      const targetLang = speaker === "A" ? langBRef.current : langARef.current;

      const shouldAutoChainNextSpeaker = Boolean(
        options?.inAutoLoop || options?.fromSensor || autoTwoWayRef.current
      );
      const token = flowTokenRef.current;

      setErrorMessage(null);
      setTranslatingSpeaker(speaker);

      try {
        let response: Response | null = null;
        let lastFetchError: unknown = null;

        for (let attempt = 0; attempt <= TRANSLATE_FETCH_RETRIES; attempt++) {
          const controller = new AbortController();
          const timeoutId = window.setTimeout(
            () => controller.abort(),
            TRANSLATE_FETCH_TIMEOUT_MS
          );
          try {
            const res = await fetch("/api/translate", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-license-key": license.key,
              },
              body: JSON.stringify({
                text: cleaned,
                sourceLang,
                targetLang,
                licenseKey: license.key,
              }),
              signal: controller.signal,
            });
            window.clearTimeout(timeoutId);
            // Retry once on transient 5xx/timeout responses
            if (res.status >= 500 && attempt < TRANSLATE_FETCH_RETRIES) {
              continue;
            }
            response = res;
            lastFetchError = null;
            break;
          } catch (err) {
            window.clearTimeout(timeoutId);
            lastFetchError = err;
            if (attempt < TRANSLATE_FETCH_RETRIES) {
              continue;
            }
          }
        }

        if (!response) {
          throw lastFetchError || new Error("TRANSLATE_FETCH_TIMEOUT");
        }

        const data = await response.json();

        if (response.status === 403 && data.code === "LICENSE_EXPIRED") {
          cancelSensorFlow(true);
          onLicenseExpired({
            companyName: data.companyName,
            expiryDate: data.expiryDate,
            daysRemaining: data.daysRemaining,
          });
          return;
        }
        if (response.status === 401) {
          cancelSensorFlow(true);
          onLicenseRevoked();
          return;
        }
        if (!response.ok) {
          setErrorMessage(
            data.error || "Translation failed. Please try again."
          );
          if (shouldAutoChainNextSpeaker) {
            setInActiveConversationLoop(false);
            if (voiceSensorEnabledRef.current) {
              scheduleRearmSensorRef.current(2500);
            }
          }
          return;
        }

        const turn: TranslationTurn = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          speaker,
          sourceLang,
          targetLang,
          originalText: cleaned,
          translatedText: data.translatedText,
          timestamp: new Date().toISOString(),
        };

        // Display translated text immediately before playing audio
        setLatestTurn(turn);
        setHistory((prev) => [turn, ...prev].slice(0, 40));

        if (speaker === "A") {
          setTextA("");
        } else {
          setTextB("");
        }

        setTranslatingSpeaker(null);

        const afterSpeech = () => {
          cooldownUntilRef.current = Date.now() + 2600;

          // Bail out if user stopped conversation or started something else
          if (flowTokenRef.current !== token) return;

          if (shouldAutoChainNextSpeaker && (autoTwoWayRef.current || options?.fromSensor || options?.inAutoLoop)) {
            const nextSpeaker: "A" | "B" = speaker === "A" ? "B" : "A";
            const nextLang: LanguageCode =
              nextSpeaker === "A" ? langARef.current : langBRef.current;

            setInActiveConversationLoop(true);
            clearRearmTimer();
            settleTimerRef.current = window.setTimeout(() => {
              settleTimerRef.current = null;
              if (flowTokenRef.current !== token) return;
              // Re-check in case user clicked Stop Conversation during settle pause
              if (!autoTwoWayRef.current && !options?.fromSensor && !options?.inAutoLoop) {
                setInActiveConversationLoop(false);
                return;
              }
              listenForSpeakerAutoRef.current(
                nextSpeaker,
                nextLang,
                token,
                true,
                false
              );
            }, FAST_TURN_GAP_MS);
            return;
          }

          setInActiveConversationLoop(false);
          if (voiceSensorEnabledRef.current) {
            scheduleRearmSensorRef.current(2600);
          } else {
            updateSensorPhase("idle", "");
          }
        };

        if (autoSpeakRef.current || shouldAutoChainNextSpeaker) {
          // Always use reliable server-side MP3 TTS proxy for ALL 10x10 language pairs
          triggerAiVoice(turn, afterSpeech, true);
        } else {
          afterSpeech();
        }
      } catch (err: unknown) {
        const isTimeout =
          err instanceof DOMException && err.name === "AbortError";
        if (isTimeout) {
          setErrorMessage("Translation timed out. Please speak again.");
          if (shouldAutoChainNextSpeaker) {
            setInActiveConversationLoop(false);
            if (voiceSensorEnabledRef.current) {
              scheduleRearmSensorRef.current(1500);
            }
          }
        } else {
          onNetworkError();
          setInActiveConversationLoop(false);
          setErrorMessage(
            "Internet connection interrupted. Please reconnect to translate."
          );
        }
      } finally {
        setTranslatingSpeaker(null);
      }
    },
    [
      license.key,
      cancelSensorFlow,
      clearRearmTimer,
      onLicenseExpired,
      onLicenseRevoked,
      onNetworkError,
      triggerAiVoice,
      updateSensorPhase,
    ]
  );

  // Unified hands-free listener for EITHER Person A (Visitor) OR Person B (Receptionist)
  // Includes 600ms end-of-sentence instant commit + 60-second smart patience window (with 15s gentle prompt)
  const listenForSpeakerAuto = useCallback(
    (
      speaker: "A" | "B",
      langCode: LanguageCode,
      token: number,
      inAutoLoop: boolean,
      preserveDeadline = false
    ) => {
      if (flowTokenRef.current !== token) return;
      const RecognitionCtor = getSpeechRecognitionConstructor();
      if (!RecognitionCtor) {
        clearPatienceTimer();
        setInActiveConversationLoop(false);
        updateSensorPhase("idle", "");
        setErrorMessage(
          "Voice recognition is unavailable in this browser. Please type the message."
        );
        return;
      }

      stopActiveRecognition(!preserveDeadline);
      const langOption = LANGUAGE_MAP[langCode];
      setInActiveConversationLoop(inAutoLoop);
      updateSensorPhase(
        speaker === "A" ? "listening_message" : "listening_receptionist",
        speaker === "A"
          ? `Listening to Person A (Visitor) in ${langOption.name}...`
          : `Listening to Person B (Receptionist) in ${langOption.name}...`
      );

      // Initialize the 60-second smart patience window on a fresh turn
      if (inAutoLoop && !preserveDeadline) {
        const now = Date.now();
        turnWaitStartedAtRef.current = now;
        turnDeadlineRef.current = now + PATIENCE_TOTAL_MS;
        gentlePromptSentRef.current = false;
        gentlePromptPlayingRef.current = false;
        hasSpokenInTurnRef.current = false;
        setPatienceSecondsLeft(Math.ceil(PATIENCE_TOTAL_MS / 1000));
      } else if (inAutoLoop && preserveDeadline) {
        const left = Math.max(
          0,
          Math.ceil((turnDeadlineRef.current - Date.now()) / 1000)
        );
        setPatienceSecondsLeft(left);
      }

      const recognition = new RecognitionCtor();
      recognition.lang = langOption.speechLocale;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      finalTranscriptRef.current = "";
      let bestTranscript = "";
      let hasSpoken = false;
      let committed = false;
      activeSpeakerRef.current = speaker;
      setInterimTranscript("");

      const commitTurn = (rawText: string) => {
        if (committed || flowTokenRef.current !== token) return;
        const spokenText = rawText.trim();
        if (!isMeaningfulTranscript(spokenText)) return;
        committed = true;
        clearSentencePauseTimer();
        clearPatienceTimer();

        if (recognitionRef.current === recognition) {
          try {
            recognition.onend = null;
            recognition.onerror = null;
            recognition.onresult = null;
            recognition.abort();
          } catch {
            // Ignore abort errors
          }
          recognitionRef.current = null;
        }
        activeSpeakerRef.current = null;
        setListeningSpeaker(null);
        setInterimTranscript("");
        updateSensorPhase("idle", "");

        void performTranslation(speaker, spokenText, {
          sourceLangOverride: langCode,
          fromSensor: inAutoLoop,
          inAutoLoop,
        });
      };

      // Manage the 1-second patience countdown, 15s gentle prompt, and 60s clean stop
      if (inAutoLoop && patienceIntervalRef.current === null) {
        patienceIntervalRef.current = window.setInterval(() => {
          if (flowTokenRef.current !== token) {
            clearPatienceTimer();
            return;
          }
          // Pause countdown logic once speaker starts talking; 600ms timer handles commit
          if (committed || activeSpeakerRef.current === null) {
            if (gentlePromptPlayingRef.current) {
              const remainingSec = Math.max(
                0,
                Math.ceil((turnDeadlineRef.current - Date.now()) / 1000)
              );
              setPatienceSecondsLeft(remainingSec);
            }
            return;
          }
          if (
            hasSpokenInTurnRef.current ||
            isMeaningfulTranscript(finalTranscriptRef.current)
          ) {
            return;
          }

          const now = Date.now();
          const remainingMs = Math.max(0, turnDeadlineRef.current - now);
          setPatienceSecondsLeft(Math.ceil(remainingMs / 1000));

          if (remainingMs <= 0) {
            clearPatienceTimer();
            stopActiveRecognition(true);
            setInActiveConversationLoop(false);
            updateSensorPhase("idle", "");
            if (voiceSensorEnabledRef.current) {
              scheduleRearmSensorRef.current(1800);
            }
            return;
          }

          if (
            !gentlePromptSentRef.current &&
            !gentlePromptPlayingRef.current &&
            now - turnWaitStartedAtRef.current >= GENTLE_PROMPT_MS
          ) {
            gentlePromptSentRef.current = true;
            gentlePromptPlayingRef.current = true;

            // Pause mic cleanly without killing the active loop token or 60s deadline
            stopActiveRecognition(false);
            updateSensorPhase(
              speaker === "A" ? "listening_message" : "listening_receptionist",
              `Gentle reminder to ${speaker === "A" ? "Visitor" : "Receptionist"} (${langOption.name})...`
            );

            void speakSystemPrompt(langOption.gentlePrompt, token, langCode).then(
              () => {
                gentlePromptPlayingRef.current = false;
                if (flowTokenRef.current !== token) return;
                if (Date.now() >= turnDeadlineRef.current) {
                  clearPatienceTimer();
                  setInActiveConversationLoop(false);
                  updateSensorPhase("idle", "");
                  if (voiceSensorEnabledRef.current) {
                    scheduleRearmSensorRef.current(1800);
                  }
                  return;
                }
                settleTimerRef.current = window.setTimeout(() => {
                  settleTimerRef.current = null;
                  if (flowTokenRef.current !== token) return;
                  listenForSpeakerAutoRef.current(
                    speaker,
                    langCode,
                    token,
                    true,
                    true
                  );
                }, FAST_TURN_GAP_MS);
              }
            );
          }
        }, 1000);
      }

      recognition.onstart = () => {
        if (flowTokenRef.current === token && !committed) {
          setListeningSpeaker(speaker);
        }
      };

      recognition.onresult = (event) => {
        if (flowTokenRef.current !== token || committed) return;
        let interim = "";
        let finalChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = result[0]?.transcript || "";
          if (result.isFinal) {
            finalChunk += transcript + " ";
          } else {
            interim += transcript;
          }
        }
        if (finalChunk) {
          finalTranscriptRef.current += finalChunk;
        }
        bestTranscript = (finalTranscriptRef.current + interim).trim();
        if (!isMeaningfulTranscript(bestTranscript)) {
          return;
        }
        setInterimTranscript(bestTranscript);

        // As soon as meaningful speech begins, commit 600ms after the speaker pauses
        hasSpoken = true;
        hasSpokenInTurnRef.current = true;
        clearSentencePauseTimer();
        sentencePauseTimerRef.current = window.setTimeout(() => {
          sentencePauseTimerRef.current = null;
          commitTurn(finalTranscriptRef.current || bestTranscript);
        }, SENTENCE_PAUSE_MS);
      };

      recognition.onerror = (event) => {
        if (flowTokenRef.current !== token || committed) return;
        if (
          event.error === "not-allowed" ||
          event.error === "service-not-allowed"
        ) {
          setErrorMessage(
            "Microphone access was blocked. Please allow microphone permission in your browser settings."
          );
          cancelSensorFlow(true);
        }
      };

      recognition.onend = () => {
        if (flowTokenRef.current !== token || committed) return;
        clearSentencePauseTimer();
        const spokenText = (finalTranscriptRef.current || bestTranscript).trim();
        recognitionRef.current = null;
        activeSpeakerRef.current = null;
        setListeningSpeaker(null);
        setInterimTranscript("");

        if (isMeaningfulTranscript(spokenText)) {
          commitTurn(spokenText);
          return;
        }

        // If a gentle prompt is currently speaking, its .then() will resume listening
        if (gentlePromptPlayingRef.current) {
          return;
        }

        // Browser ended recognition on silence — keep listening patiently until 60s expires
        if (inAutoLoop && !hasSpoken && Date.now() < turnDeadlineRef.current) {
          settleTimerRef.current = window.setTimeout(() => {
            settleTimerRef.current = null;
            if (
              flowTokenRef.current !== token ||
              gentlePromptPlayingRef.current
            ) {
              return;
            }
            if (Date.now() < turnDeadlineRef.current) {
              listenForSpeakerAutoRef.current(
                speaker,
                langCode,
                token,
                true,
                true
              );
            } else {
              clearPatienceTimer();
              setInActiveConversationLoop(false);
              updateSensorPhase("idle", "");
              if (voiceSensorEnabledRef.current) {
                scheduleRearmSensorRef.current(1800);
              }
            }
          }, FAST_TURN_GAP_MS);
          return;
        }

        clearPatienceTimer();
        setInActiveConversationLoop(false);
        updateSensorPhase("idle", "");
        if (voiceSensorEnabledRef.current) {
          scheduleRearmSensorRef.current(1800);
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        recognitionRef.current = null;
        if (inAutoLoop && Date.now() < turnDeadlineRef.current) {
          settleTimerRef.current = window.setTimeout(() => {
            settleTimerRef.current = null;
            if (flowTokenRef.current === token && Date.now() < turnDeadlineRef.current) {
              listenForSpeakerAutoRef.current(
                speaker,
                langCode,
                token,
                true,
                true
              );
            }
          }, 250);
          return;
        }
        clearPatienceTimer();
        setInActiveConversationLoop(false);
        updateSensorPhase("idle", "");
      }
    },
    [
      stopActiveRecognition,
      clearSentencePauseTimer,
      clearPatienceTimer,
      updateSensorPhase,
      cancelSensorFlow,
      performTranslation,
      speakSystemPrompt,
    ]
  );

  listenForSpeakerAutoRef.current = listenForSpeakerAuto;

  // Hands-free step 2: listen for visitor's spoken language name
  const listenForLanguageChoice = useCallback(
    (token: number) => {
      if (flowTokenRef.current !== token) return;
      const RecognitionCtor = getSpeechRecognitionConstructor();
      if (!RecognitionCtor) {
        updateSensorPhase("idle", "");
        setErrorMessage(
          "Voice recognition is not supported in this browser. Please select Person A language manually."
        );
        return;
      }

      stopActiveRecognition();
      updateSensorPhase(
        "listening_language",
        "Listening for visitor's language name..."
      );

      const recognition = new RecognitionCtor();
      recognition.lang = "en-US";
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;

      let bestTranscript = "";
      finalTranscriptRef.current = "";
      setInterimTranscript("");

      recognition.onstart = () => {
        if (flowTokenRef.current === token) {
          setListeningSpeaker("A");
        }
      };

      recognition.onresult = (event) => {
        if (flowTokenRef.current !== token) return;
        let interim = "";
        let finalChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = result[0]?.transcript || "";
          if (result.isFinal) {
            finalChunk += transcript + " ";
          } else {
            interim += transcript;
          }
        }
        if (finalChunk) {
          finalTranscriptRef.current += finalChunk;
        }
        bestTranscript = (finalTranscriptRef.current + interim).trim();
        setInterimTranscript(bestTranscript);

        // If visitor already finished a clear language name, respond right away
        if (finalChunk.trim()) {
          const earlyMatch = matchSpokenLanguage(finalChunk);
          if (earlyMatch) {
            bestTranscript = finalTranscriptRef.current.trim();
          }
        }
      };

      recognition.onerror = (event) => {
        if (flowTokenRef.current !== token) return;
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setErrorMessage(
            "Microphone permission is required for the Smart Reception Voice Sensor."
          );
          cancelSensorFlow(true);
        }
      };

      recognition.onend = () => {
        if (flowTokenRef.current !== token) return;
        const captured = (finalTranscriptRef.current || bestTranscript).trim();
        recognitionRef.current = null;
        setListeningSpeaker(null);
        setInterimTranscript("");

        const matched = matchSpokenLanguage(captured);
        if (matched) {
          sensorRetryCountRef.current = 0;
          // Update ONLY Person A (Visitor). Person B (Receptionist) is never changed automatically.
          setLangA(matched.code);
          langARef.current = matched.code;
          const chosenLang = LANGUAGE_MAP[matched.code];

          if (matched.remainder) {
            setInActiveConversationLoop(true);
            updateSensorPhase(
              "confirming_language",
              `${chosenLang.name} selected — translating message...`
            );
            void speakSystemPrompt(
              chosenLang.translatingPrompt,
              token,
              matched.code
            ).then(() => {
              if (flowTokenRef.current !== token) return;
              updateSensorPhase("idle", "");
              void performTranslation("A", matched.remainder, {
                sourceLangOverride: matched.code,
                fromSensor: true,
                inAutoLoop: true,
              });
            });
          } else {
            setInActiveConversationLoop(true);
            updateSensorPhase(
              "confirming_language",
              `${chosenLang.name} selected — please speak now...`
            );
            void speakSystemPrompt(
              chosenLang.confirmationPrompt,
              token,
              matched.code
            ).then(() => {
              if (flowTokenRef.current !== token) return;
              // Minimal settle gap so audio finishes cleanly without slowing down the turn
              settleTimerRef.current = window.setTimeout(() => {
                settleTimerRef.current = null;
                if (flowTokenRef.current !== token) return;
                listenForSpeakerAuto("A", matched.code, token, true, false);
              }, FAST_TURN_GAP_MS);
            });
          }
          return;
        }

        // One polite retry if we heard speech or nothing on the first try
        if (sensorRetryCountRef.current < 1) {
          sensorRetryCountRef.current += 1;
          updateSensorPhase("greeting", "Repeating language prompt...");
          void speakSystemPrompt(RETRY_LANGUAGE_PROMPT_EN, token).then(() => {
            if (flowTokenRef.current !== token) return;
            listenForLanguageChoice(token);
          });
          return;
        }

        sensorRetryCountRef.current = 0;
        setInActiveConversationLoop(false);
        if (voiceSensorEnabledRef.current) {
          scheduleRearmSensorRef.current(2200);
        } else {
          updateSensorPhase("idle", "");
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        recognitionRef.current = null;
        setInActiveConversationLoop(false);
        if (voiceSensorEnabledRef.current) {
          scheduleRearmSensorRef.current(2500);
        } else {
          updateSensorPhase("idle", "");
        }
      }
    },
    [
      stopActiveRecognition,
      updateSensorPhase,
      cancelSensorFlow,
      speakSystemPrompt,
      performTranslation,
      listenForSpeakerAuto,
    ]
  );

  // Full greeting flow: triggered by VAD sensor OR "Greet Next Visitor" button
  const startGreetingFlow = useCallback(() => {
    clearRearmTimer();
    stopVadMonitor();
    stopActiveRecognition();
    stopSpeaking();
    setLoadingAudioTurnId(null);
    setSpeakingTurnId(null);
    setErrorMessage(null);

    const token = ++flowTokenRef.current;
    sensorRetryCountRef.current = 0;
    setInActiveConversationLoop(true);
    updateSensorPhase(
      "greeting",
      "Speaking welcome prompt to visitor..."
    );

    void speakSystemPrompt(WELCOME_PROMPT_EN, token).then(() => {
      if (flowTokenRef.current !== token) return;
      listenForLanguageChoice(token);
    });
  }, [
    clearRearmTimer,
    stopVadMonitor,
    stopActiveRecognition,
    updateSensorPhase,
    speakSystemPrompt,
    listenForLanguageChoice,
  ]);

  startGreetingFlowRef.current = startGreetingFlow;

  // Privacy-safe, CAMERA-FREE microphone-only Voice Activity Detection (VAD)
  const startVadMonitor = useCallback(async () => {
    if (!voiceSensorEnabledRef.current) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setErrorMessage(
        "Microphone voice detection is not available in this browser. Use 'Greet Next Visitor' instead."
      );
      voiceSensorEnabledRef.current = false;
      setVoiceSensorEnabled(false);
      updateSensorPhase("idle", "");
      return;
    }

    stopVadMonitor();
    stopActiveRecognition();

    const token = ++flowTokenRef.current;
    try {
      // Strictly audio-only (ZERO camera access). Keep noiseSuppression off so soft greetings aren't clipped.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: true,
        },
        video: false,
      });

      if (flowTokenRef.current !== token || !voiceSensorEnabledRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => {});
      }
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.25;
      source.connect(analyser);

      vadStreamRef.current = stream;
      vadContextRef.current = audioCtx;
      updateSensorPhase(
        "sensor_armed",
        "High-sensitivity mic active — say Hello to begin..."
      );

      const samples = new Float32Array(analyser.fftSize);
      let speechStartMs: number | null = null;
      let lastMeterUpdate = 0;
      let noiseFloor = 0.004;

      const tick = (now: number) => {
        if (
          flowTokenRef.current !== token ||
          !voiceSensorEnabledRef.current ||
          sensorPhaseRef.current !== "sensor_armed"
        ) {
          return;
        }

        analyser.getFloatTimeDomainData(samples);
        let sumSquares = 0;
        let peak = 0;
        for (let i = 0; i < samples.length; i++) {
          const v = samples[i];
          const abs = Math.abs(v);
          if (abs > peak) peak = abs;
          sumSquares += v * v;
        }
        const rms = Math.sqrt(sumSquares / samples.length);

        if (now - lastMeterUpdate > 75) {
          lastMeterUpdate = now;
          setMicLevel(Math.min(100, Math.round(rms * 1400)));
        }

        // Ignore sound during post-playback cooldown to avoid self-triggering
        if (Date.now() < cooldownUntilRef.current) {
          speechStartMs = null;
          vadRafRef.current = requestAnimationFrame(tick);
          return;
        }

        // Gently track quiet room noise floor so steady fan hum doesn't false-trigger
        if (rms < noiseFloor * 1.8) {
          noiseFloor = noiseFloor * 0.96 + rms * 0.04;
        }
        const triggerThreshold = Math.min(
          0.026,
          Math.max(0.013, noiseFloor * 2.2)
        );

        const voiceDetected = rms > triggerThreshold || peak > 0.075;
        if (voiceDetected) {
          if (speechStartMs === null) {
            speechStartMs = now;
          } else if (now - speechStartMs >= 140) {
            startGreetingFlowRef.current();
            return;
          }
        } else {
          speechStartMs = null;
        }

        vadRafRef.current = requestAnimationFrame(tick);
      };

      vadRafRef.current = requestAnimationFrame(tick);
    } catch {
      setErrorMessage(
        "Microphone access is needed for Voice Wake-Up Sensor. Allow microphone access or use 'Greet Next Visitor'."
      );
      voiceSensorEnabledRef.current = false;
      setVoiceSensorEnabled(false);
      updateSensorPhase("idle", "");
    }
  }, [stopVadMonitor, stopActiveRecognition, updateSensorPhase]);

  const scheduleRearmSensor = useCallback(
    (delayMs = 2000) => {
      clearRearmTimer();
      stopVadMonitor();
      if (!voiceSensorEnabledRef.current) {
        updateSensorPhase("idle", "");
        return;
      }
      updateSensorPhase("sensor_armed", "Ready for next visitor...");
      rearmTimerRef.current = window.setTimeout(() => {
        rearmTimerRef.current = null;
        if (
          voiceSensorEnabledRef.current &&
          !activeSpeakerRef.current &&
          !translatingSpeaker
        ) {
          void startVadMonitor();
        }
      }, delayMs);
    },
    [clearRearmTimer, stopVadMonitor, updateSensorPhase, startVadMonitor, translatingSpeaker]
  );

  scheduleRearmSensorRef.current = scheduleRearmSensor;

  function handleToggleVoiceSensor() {
    unlockAudioPlayback();
    if (voiceSensorEnabled) {
      cancelSensorFlow(true);
    } else {
      setErrorMessage(null);
      void preloadServerTts(WELCOME_PROMPT_EN, LANGUAGE_MAP.en, license.key);
      voiceSensorEnabledRef.current = true;
      setVoiceSensorEnabled(true);
      cooldownUntilRef.current = Date.now() + 250;
      void startVadMonitor();
    }
  }

  function handleGreetNextVisitor() {
    unlockAudioPlayback();
    startGreetingFlow();
  }

  function stopManualListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
  }

  function startOrToggleSpeech(speaker: "A" | "B") {
    unlockAudioPlayback();
    setErrorMessage(null);

    // If manually tapping while sensor is running, pause sensor flow cleanly
    if (sensorPhaseRef.current !== "idle") {
      flowTokenRef.current += 1;
      clearRearmTimer();
      stopVadMonitor();
      updateSensorPhase("idle", "");
    }

    if (listeningSpeaker === speaker) {
      stopManualListening();
      return;
    }

    stopActiveRecognition();
    stopSpeaking();
    setLoadingAudioTurnId(null);
    setSpeakingTurnId(null);

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setErrorMessage(
        "Voice capture is not supported in this browser. Please use Google Chrome, Edge, or Safari, or type below."
      );
      return;
    }

    const sourceOption = LANGUAGE_MAP[speaker === "A" ? langA : langB];
    const recognition = new RecognitionCtor();
    recognition.lang = sourceOption.speechLocale;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    finalTranscriptRef.current = "";
    let manualBestTranscript = "";
    let manualCommitted = false;
    activeSpeakerRef.current = speaker;
    setInterimTranscript("");

    const commitManualTurn = (rawText: string) => {
      if (manualCommitted) return;
      const spokenText = rawText.trim();
      if (!isMeaningfulTranscript(spokenText)) return;
      manualCommitted = true;
      clearSentencePauseTimer();
      if (recognitionRef.current === recognition) {
        try {
          recognition.onend = null;
          recognition.onerror = null;
          recognition.onresult = null;
          recognition.abort();
        } catch {
          // Ignore abort errors
        }
        recognitionRef.current = null;
      }
      activeSpeakerRef.current = null;
      setListeningSpeaker(null);
      setInterimTranscript("");
      void performTranslation(speaker, spokenText);
    };

    recognition.onstart = () => {
      if (!manualCommitted) {
        setListeningSpeaker(speaker);
      }
    };

    recognition.onresult = (event) => {
      if (manualCommitted) return;
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || "";
        if (result.isFinal) {
          finalChunk += transcript + " ";
        } else {
          interim += transcript;
        }
      }
      if (finalChunk) {
        finalTranscriptRef.current += finalChunk;
      }
      manualBestTranscript = (finalTranscriptRef.current + interim).trim();
      if (!isMeaningfulTranscript(manualBestTranscript)) {
        return;
      }
      setInterimTranscript(manualBestTranscript);

      clearSentencePauseTimer();
      sentencePauseTimerRef.current = window.setTimeout(() => {
        sentencePauseTimerRef.current = null;
        commitManualTurn(finalTranscriptRef.current || manualBestTranscript);
      }, SENTENCE_PAUSE_MS);
    };

    recognition.onerror = (event) => {
      if (manualCommitted) return;
      if (event.error === "no-speech") {
        setErrorMessage(
          `No speech detected for Person ${speaker}. Please tap and speak clearly.`
        );
      } else if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        setErrorMessage(
          "Microphone access was blocked. Please allow microphone permission in your browser settings."
        );
      } else if (event.error !== "aborted") {
        setErrorMessage(
          `Voice capture stopped (${event.error}). You can try again or type below.`
        );
      }
    };

    recognition.onend = () => {
      if (manualCommitted) return;
      clearSentencePauseTimer();
      const spokenText = (
        finalTranscriptRef.current || manualBestTranscript
      ).trim();
      const finishedSpeaker = activeSpeakerRef.current;
      recognitionRef.current = null;
      activeSpeakerRef.current = null;
      setListeningSpeaker(null);
      setInterimTranscript("");

      if (finishedSpeaker && isMeaningfulTranscript(spokenText)) {
        commitManualTurn(spokenText);
      } else if (voiceSensorEnabledRef.current) {
        scheduleRearmSensorRef.current(1800);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListeningSpeaker(null);
      setErrorMessage(
        "Could not start microphone. Please wait a moment and tap again."
      );
    }
  }

  function handleSwapLanguages() {
    if (receptionistLangLocked) return;
    if (listeningSpeaker) stopManualListening();
    setLangA(langB);
    setLangB(langA);
  }

  function handleReplay(turn: TranslationTurn) {
    unlockAudioPlayback();
    if (speakingTurnId === turn.id || loadingAudioTurnId === turn.id) {
      stopSpeaking();
      setLoadingAudioTurnId(null);
      setSpeakingTurnId(null);
      return;
    }
    triggerAiVoice(turn);
  }

  async function handleCopy(turn: TranslationTurn) {
    try {
      await navigator.clipboard.writeText(turn.translatedText);
      setCopiedId(turn.id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === turn.id ? null : curr));
      }, 1800);
    } catch {
      setErrorMessage("Could not copy text to clipboard.");
    }
  }

  const langAOption = LANGUAGE_MAP[langA];
  const langBOption = LANGUAGE_MAP[langB];
  const isSensorBusy =
    sensorPhase !== "idle" && sensorPhase !== "sensor_armed";

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f7fb]">
      {/* Compact Header displaying Client Company Name */}
      <header className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark className="h-9 w-9" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate leading-tight">
                {license.companyName}
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">
                Nivyorix Live Voice Translator
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <FreeTextTranslatorToggle
              enabled={freeTranslatorOpen}
              onToggle={onToggleFreeTranslator}
            />
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => {
                if (autoSpeak) stopSpeaking();
                setAutoSpeak((v) => !v);
              }}
              aria-pressed={autoSpeak}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                autoSpeak
                  ? "bg-medical-50 text-medical-700 border-medical-200 hover:bg-medical-100"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
              title="Toggle automatic voice playback"
            >
              {autoSpeak ? (
                <Volume2 className="w-4 h-4 shrink-0" />
              ) : (
                <VolumeX className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {autoSpeak ? "Auto-Speak On" : "Auto-Speak Off"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                cancelSensorFlow(true);
                onSignOut();
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Lock translator and return to license screen"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {freeTranslatorOpen && (
          <FreeTextTranslatorPanel onClose={onToggleFreeTranslator} />
        )}
        {/* Smart Reception Voice Sensor Toolbar (100% Camera-Free, Mic-Only) */}
        <section
          aria-label="Reception voice sensor controls"
          className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 sm:px-5 py-3.5"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              {/* Voice Wake-Up Sensor Toggle Switch (default: OFF) */}
              <button
                type="button"
                role="switch"
                aria-checked={voiceSensorEnabled}
                onClick={handleToggleVoiceSensor}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                  voiceSensorEnabled
                    ? "bg-medical-600 border-medical-600 text-white hover:bg-medical-700"
                    : "bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100"
                }`}
              >
                <Radio className="w-4 h-4 shrink-0" />
                <span>
                  Voice Wake-Up Sensor: {voiceSensorEnabled ? "ON" : "OFF"}
                </span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                    voiceSensorEnabled ? "bg-white/30" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform mt-0.5 ${
                      voiceSensorEnabled ? "translate-x-4.5" : "translate-x-0.5"
                    }`}
                  />
                </span>
              </button>

              {/* Auto Two-Way Reply Toggle Switch (default: OFF) */}
              <button
                type="button"
                role="switch"
                aria-checked={autoTwoWayReply}
                onClick={() => {
                  unlockAudioPlayback();
                  setAutoTwoWayReply((prev) => {
                    const next = !prev;
                    if (!next && inActiveConversationLoop && sensorPhase === "idle") {
                      cancelSensorFlow(false);
                    }
                    return next;
                  });
                }}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                  autoTwoWayReply
                    ? "bg-medical-900 border-medical-900 text-white hover:bg-[#082447]"
                    : "bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100"
                }`}
              >
                <ArrowLeftRight className="w-4 h-4 shrink-0" />
                <span>
                  Auto Two-Way Reply: {autoTwoWayReply ? "ON" : "OFF"}
                </span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                    autoTwoWayReply ? "bg-white/30" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform mt-0.5 ${
                      autoTwoWayReply ? "translate-x-4.5" : "translate-x-0.5"
                    }`}
                  />
                </span>
              </button>

              {/* On-Demand Greet Next Visitor Quick Button */}
              <button
                type="button"
                onClick={handleGreetNextVisitor}
                disabled={translatingSpeaker !== null}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-medical-50 hover:bg-medical-100 border border-medical-200 text-medical-800 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <Hand className="w-4 h-4 shrink-0 text-medical-600" />
                <span>Greet Next Visitor</span>
              </button>

              {/* Clear Stop Conversation Button whenever hands-free loop or sensor is active */}
              {(sensorPhase !== "idle" || inActiveConversationLoop) && (
                <button
                  type="button"
                  onClick={() => cancelSensorFlow(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <X className="w-4 h-4 shrink-0" />
                  <span>Stop Conversation</span>
                </button>
              )}
            </div>

            {/* Privacy Assurance Label */}
            <p className="text-xs text-slate-500 font-medium whitespace-nowrap">
              Reception workstation · Mic-only · No camera
            </p>
          </div>

          {/* Live Sensor Activity Bar (only visible while sensor or greeting is active) */}
          {sensorPhase !== "idle" && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-medical-700 min-w-0">
                {isSensorBusy ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin text-medical-600" />
                ) : (
                  <Mic className="w-4 h-4 shrink-0 text-medical-600" />
                )}
                <span className="truncate">{sensorNote}</span>
                {patienceSecondsLeft !== null &&
                  (sensorPhase === "listening_message" ||
                    sensorPhase === "listening_receptionist") && (
                    <span className="shrink-0 text-slate-500 font-medium tabular-nums">
                      · {patienceSecondsLeft}s left
                    </span>
                  )}
              </div>

              {sensorPhase === "sensor_armed" && (
                <div
                  className="flex items-center gap-2 shrink-0"
                  aria-label="Microphone activity level"
                >
                  <span className="text-[11px] text-slate-500">Mic level</span>
                  <div className="w-28 h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-medical-600 transition-transform duration-75 origin-left"
                      style={{
                        transform: `scaleX(${Math.max(0.04, micLevel / 100)})`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Error alert */}
        {errorMessage && (
          <div
            className="flex items-start justify-between gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
            role="alert"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-xs font-semibold text-red-700 hover:text-red-900 whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Prominent Active Translation Output Display */}
        <section
          aria-label="Live translation output"
          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6"
        >
          {listeningSpeaker || sensorPhase === "listening_language" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs sm:text-sm font-semibold text-medical-600 flex items-center gap-2">
                  <span
                    className="inline-flex items-center gap-0.5 h-4"
                    aria-hidden="true"
                  >
                    <span
                      className="w-1 h-4 rounded-full bg-medical-600 animate-voice-bar"
                      style={{ animationDelay: "0ms" }}
                    />
                    <span
                      className="w-1 h-4 rounded-full bg-medical-600 animate-voice-bar"
                      style={{ animationDelay: "150ms" }}
                    />
                    <span
                      className="w-1 h-4 rounded-full bg-medical-600 animate-voice-bar"
                      style={{ animationDelay: "300ms" }}
                    />
                  </span>
                  {sensorPhase === "listening_language"
                    ? "Listening for Visitor's spoken language..."
                    : listeningSpeaker === "A"
                      ? `Listening to Person A — Visitor (${langAOption.name})...`
                      : `Listening to Person B — Receptionist (${langBOption.name})...`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      sensorPhase === "listening_language" ||
                      sensorPhase === "listening_message" ||
                      sensorPhase === "listening_receptionist"
                    ) {
                      cancelSensorFlow(false);
                    } else {
                      stopManualListening();
                    }
                  }}
                  className="text-xs font-semibold text-red-600 hover:text-red-700 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 whitespace-nowrap"
                >
                  Stop Listening
                </button>
              </div>
              <p
                dir={
                  sensorPhase === "listening_language"
                    ? "ltr"
                    : LANGUAGE_MAP[listeningSpeaker === "A" ? langA : langB].dir
                }
                className={`text-2xl sm:text-3xl font-semibold text-slate-900 leading-snug min-h-[2.8rem] ${
                  sensorPhase === "listening_language"
                    ? "font-sans"
                    : LANGUAGE_MAP[listeningSpeaker === "A" ? langA : langB]
                        .fontClass
                }`}
              >
                {interimTranscript ||
                  (sensorPhase === "listening_language"
                    ? "Say: Malayalam, Arabic, Hindi, Tamil, Urdu, Bengali, Tagalog, Nepali, or Telugu"
                    : "Speak clearly into the microphone...")}
              </p>
            </div>
          ) : translatingSpeaker ? (
            <div className="py-4 flex items-center justify-center gap-3 text-medical-600">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="text-base sm:text-lg font-semibold">
                Translating{" "}
                {translatingSpeaker === "A"
                  ? "Visitor (Person A)"
                  : "Receptionist (Person B)"}{" "}
                message...
              </span>
            </div>
          ) : latestTurn ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-slate-500 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 font-medium">
                  <span className="text-slate-900 font-semibold">
                    {latestTurn.speaker === "A"
                      ? "Person A (Visitor)"
                      : "Person B (Receptionist)"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{LANGUAGE_MAP[latestTurn.sourceLang].name}</span>
                  <span aria-hidden="true">→</span>
                  <span className="text-medical-600 font-semibold">
                    {LANGUAGE_MAP[latestTurn.targetLang].name}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleReplay(latestTurn)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      speakingTurnId === latestTurn.id
                        ? "bg-medical-600 text-white"
                        : loadingAudioTurnId === latestTurn.id
                          ? "bg-medical-100 text-medical-700"
                          : "bg-medical-50 text-medical-700 hover:bg-medical-100"
                    }`}
                  >
                    {speakingTurnId === latestTurn.id ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Stop Audio</span>
                      </>
                    ) : loadingAudioTurnId === latestTurn.id ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Loading Voice...</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-4 h-4" />
                        <span>Speak Aloud</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(latestTurn)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {copiedId === latestTurn.id ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span className="hidden sm:inline">Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <p
                  dir={LANGUAGE_MAP[latestTurn.targetLang].dir}
                  className={`text-2xl sm:text-4xl font-bold text-medical-900 leading-relaxed tracking-tight break-words ${
                    LANGUAGE_MAP[latestTurn.targetLang].fontClass
                  }`}
                >
                  {latestTurn.translatedText}
                </p>
                <p
                  dir={LANGUAGE_MAP[latestTurn.sourceLang].dir}
                  className={`text-base sm:text-lg text-slate-500 leading-relaxed break-words ${
                    LANGUAGE_MAP[latestTurn.sourceLang].fontClass
                  }`}
                >
                  {latestTurn.originalText}
                </p>
              </div>
            </div>
          ) : (
            <div className="py-5 sm:py-6 text-center max-w-2xl mx-auto">
              <p className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Reception Workstation Ready
              </p>
              <p className="mt-1.5 text-sm sm:text-base text-slate-500 leading-relaxed">
                Use <strong>Greet Next Visitor</strong> or turn on the{" "}
                <strong>Voice Wake-Up Sensor</strong> for hands-free language
                detection, or tap either speaker panel below.
              </p>
              {!speechSupported && (
                <p className="mt-3 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 inline-block">
                  This browser does not support voice recognition; text input is
                  fully active.
                </p>
              )}
            </div>
          )}
        </section>

        {/* Desktop Side-by-Side Reception Workstation: Person A (Visitor) Left | Person B (Receptionist) Right */}
        <section
          aria-label="Visitor and Receptionist panels"
          className="relative grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-stretch"
        >
          {/* Centered Swap button on desktop (disabled when Receptionist language is locked) */}
          <button
            type="button"
            onClick={handleSwapLanguages}
            disabled={receptionistLangLocked}
            aria-label={
              receptionistLangLocked
                ? "Swap disabled while Receptionist language is locked"
                : "Swap Visitor and Receptionist languages"
            }
            title={
              receptionistLangLocked
                ? "Unlock Receptionist Language to swap"
                : "Swap languages"
            }
            className="hidden lg:flex absolute left-1/2 top-11 -translate-x-1/2 -translate-y-1/2 z-10 h-11 w-11 rounded-full bg-white border border-slate-300 shadow-sm hover:border-medical-600 hover:text-medical-600 disabled:opacity-45 disabled:hover:border-slate-300 disabled:hover:text-slate-500 disabled:cursor-not-allowed text-slate-600 items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-medical-600"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          {/* LEFT SIDE — PERSON A (VISITOR) */}
          <div
            className={`bg-white rounded-2xl border p-5 sm:p-6 flex flex-col gap-4 transition-shadow ${
              listeningSpeaker === "A"
                ? "border-medical-600 ring-2 ring-medical-600/20 shadow-md"
                : "border-slate-200 shadow-sm"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-medical-600 tracking-wide">
                  Person A · Visitor
                </span>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {langAOption.name}{" "}
                  <span
                    className={`font-normal text-slate-500 ${langAOption.fontClass}`}
                  >
                    ({langAOption.nativeName})
                  </span>
                </h2>
              </div>

              <button
                type="button"
                onClick={handleSwapLanguages}
                disabled={receptionistLangLocked}
                className="lg:hidden min-h-[40px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-45 text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Swap</span>
              </button>
            </div>

            <div>
              <label htmlFor="lang-a-select" className="sr-only">
                Select Person A (Visitor) language
              </label>
              <select
                id="lang-a-select"
                value={langA}
                onChange={(e) => {
                  if (listeningSpeaker === "A") stopManualListening();
                  setLangA(e.target.value as LanguageCode);
                }}
                className="w-full min-h-[50px] px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 text-base font-semibold focus:bg-white focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name} — {lang.nativeName}
                  </option>
                ))}
              </select>
            </div>

            {/* Large Touch-Friendly Voice Button (Person A — Visitor) */}
            <button
              type="button"
              onClick={() => startOrToggleSpeech("A")}
              disabled={translatingSpeaker !== null}
              className={`w-full min-h-[76px] sm:min-h-[88px] px-6 py-4 rounded-2xl font-bold text-base sm:text-lg flex items-center justify-center gap-3 transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-medical-600 disabled:opacity-60 ${
                listeningSpeaker === "A"
                  ? "bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-600/20"
                  : "bg-medical-600 hover:bg-medical-700 text-white shadow-sm shadow-blue-900/15"
              }`}
            >
              {listeningSpeaker === "A" ? (
                <>
                  <Square className="w-6 h-6 fill-current shrink-0" />
                  <span>Listening... Tap to Stop</span>
                </>
              ) : (
                <>
                  <Mic className="w-6 h-6 shrink-0" />
                  <span>Tap to Speak (Person A)</span>
                </>
              )}
            </button>

            {/* Text Input Box below Person A button */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                unlockAudioPlayback();
                if (sensorPhaseRef.current !== "idle") {
                  cancelSensorFlow(false);
                }
                void performTranslation("A", textA);
              }}
              className="flex items-stretch gap-2 mt-auto"
            >
              <input
                type="text"
                dir={langAOption.dir}
                value={textA}
                onChange={(e) => setTextA(e.target.value)}
                placeholder={langAOption.placeholder}
                aria-label={`Type message for Visitor (Person A) in ${langAOption.name}`}
                className={`flex-1 min-w-0 min-h-[50px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-base placeholder:text-slate-400 focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15 ${langAOption.fontClass}`}
              />
              <button
                type="submit"
                disabled={!textA.trim() || translatingSpeaker !== null}
                aria-label="Translate Person A text"
                className="min-h-[50px] min-w-[52px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center transition-colors shrink-0"
              >
                {translatingSpeaker === "A" ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </button>
            </form>
          </div>

          {/* RIGHT SIDE — PERSON B (RECEPTIONIST) */}
          <div
            className={`bg-white rounded-2xl border p-5 sm:p-6 flex flex-col gap-4 transition-shadow ${
              listeningSpeaker === "B"
                ? "border-medical-900 ring-2 ring-medical-900/20 shadow-md"
                : "border-slate-200 shadow-sm"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-600 tracking-wide">
                  Person B · Receptionist
                </span>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {langBOption.name}{" "}
                  <span
                    className={`font-normal text-slate-500 ${langBOption.fontClass}`}
                  >
                    ({langBOption.nativeName})
                  </span>
                </h2>
              </div>

              {/* Lock Receptionist Language Toggle Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={receptionistLangLocked}
                onClick={() => setReceptionistLangLocked((prev) => !prev)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  receptionistLangLocked
                    ? "bg-medical-900 border-medical-900 text-white"
                    : "bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
                title="Keep Receptionist language fixed regardless of Visitor language"
              >
                {receptionistLangLocked ? (
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Unlock className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Lock Receptionist Language</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="lang-b-select" className="sr-only">
                Select Person B (Receptionist) language
              </label>
              <select
                id="lang-b-select"
                value={langB}
                disabled={receptionistLangLocked}
                onChange={(e) => {
                  if (receptionistLangLocked) return;
                  if (listeningSpeaker === "B") stopManualListening();
                  setLangB(e.target.value as LanguageCode);
                }}
                className={`w-full min-h-[50px] px-4 py-2.5 rounded-xl border text-base font-semibold focus:outline-none focus:ring-3 focus:ring-medical-600/15 ${
                  receptionistLangLocked
                    ? "border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed"
                    : "border-slate-300 bg-slate-50 text-slate-900 focus:bg-white focus:border-medical-600"
                }`}
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name} — {lang.nativeName}
                  </option>
                ))}
              </select>
              {receptionistLangLocked && (
                <p className="text-[11px] font-medium text-slate-500">
                  Locked to {langBOption.name} — translations always arrive in{" "}
                  {langBOption.name}.
                </p>
              )}
            </div>

            {/* Large Touch-Friendly Voice Button (Person B — Receptionist) */}
            <button
              type="button"
              onClick={() => startOrToggleSpeech("B")}
              disabled={translatingSpeaker !== null}
              className={`w-full min-h-[76px] sm:min-h-[88px] px-6 py-4 rounded-2xl font-bold text-base sm:text-lg flex items-center justify-center gap-3 transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-medical-900 disabled:opacity-60 ${
                listeningSpeaker === "B"
                  ? "bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-600/20"
                  : "bg-medical-900 hover:bg-[#082447] text-white shadow-sm shadow-slate-900/15"
              }`}
            >
              {listeningSpeaker === "B" ? (
                <>
                  <Square className="w-6 h-6 fill-current shrink-0" />
                  <span>Listening... Tap to Stop</span>
                </>
              ) : (
                <>
                  <Mic className="w-6 h-6 shrink-0" />
                  <span>Tap to Speak (Person B)</span>
                </>
              )}
            </button>

            {/* Text Input Box below Person B button */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                unlockAudioPlayback();
                if (sensorPhaseRef.current !== "idle") {
                  cancelSensorFlow(false);
                }
                void performTranslation("B", textB);
              }}
              className="flex items-stretch gap-2 mt-auto"
            >
              <input
                type="text"
                dir={langBOption.dir}
                value={textB}
                onChange={(e) => setTextB(e.target.value)}
                placeholder={langBOption.placeholder}
                aria-label={`Type message for Receptionist (Person B) in ${langBOption.name}`}
                className={`flex-1 min-w-0 min-h-[50px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-base placeholder:text-slate-400 focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15 ${langBOption.fontClass}`}
              />
              <button
                type="submit"
                disabled={!textB.trim() || translatingSpeaker !== null}
                aria-label="Translate Person B text"
                className="min-h-[50px] min-w-[52px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center transition-colors shrink-0"
              >
                {translatingSpeaker === "B" ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </button>
            </form>
          </div>
        </section>

        {/* Session Conversation History */}
        {history.length > 0 && (
          <section
            aria-label="Session transcript"
            className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  Recent Session Messages
                </h3>
                <p className="text-xs text-slate-500">
                  {history.length}{" "}
                  {history.length === 1 ? "translation" : "translations"} in
                  this session
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  setLoadingAudioTurnId(null);
                  setSpeakingTurnId(null);
                  setHistory([]);
                  setLatestTurn(null);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Session</span>
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {history.map((turn) => {
                const src = LANGUAGE_MAP[turn.sourceLang];
                const tgt = LANGUAGE_MAP[turn.targetLang];
                const isSpeaking = speakingTurnId === turn.id;
                const isLoadingAudio = loadingAudioTurnId === turn.id;
                return (
                  <div
                    key={turn.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                        <span className="font-semibold text-slate-800">
                          {turn.speaker === "A"
                            ? "Person A (Visitor)"
                            : "Person B (Receptionist)"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {src.name} → {tgt.name}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(turn.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p
                        dir={tgt.dir}
                        className={`text-lg sm:text-xl font-semibold text-slate-900 leading-snug break-words ${tgt.fontClass}`}
                      >
                        {turn.translatedText}
                      </p>
                      <p
                        dir={src.dir}
                        className={`text-sm text-slate-500 break-words ${src.fontClass}`}
                      >
                        {turn.originalText}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReplay(turn)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          isSpeaking
                            ? "bg-medical-600 text-white"
                            : isLoadingAudio
                              ? "bg-medical-100 text-medical-700"
                              : "bg-slate-100 hover:bg-medical-50 hover:text-medical-700 text-slate-700"
                        }`}
                      >
                        {isSpeaking ? (
                          <Square className="w-3.5 h-3.5 fill-current" />
                        ) : isLoadingAudio ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isSpeaking
                            ? "Stop"
                            : isLoadingAudio
                              ? "Loading"
                              : "Play"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(turn)}
                        className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center transition-colors"
                        aria-label="Copy translation"
                        title="Copy translation"
                      >
                        {copiedId === turn.id ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(turn.translatedText)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] min-w-[38px] rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[#16A34A] flex items-center justify-center transition-colors"
                        aria-label="Send to WhatsApp"
                        title="Send to WhatsApp"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <AppFooter onOpenAdmin={onOpenAdmin} />
    </div>
  );
}
