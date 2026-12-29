import React, { useState, useRef, useEffect } from "react";
import {
  Languages,
  ArrowLeftRight,
  X,
  Volume2,
  Square,
  Copy,
  Check,
  MessageCircle,
  Loader2,
  AlertCircle,
} from "lucide-react";
import {
  FREE_LANGUAGES,
  FREE_SOURCE_LANGUAGES,
  FREE_LANGUAGE_MAP,
  getFreeLanguageByCode,
} from "../shared/freeLanguages";

interface FreeTextTranslatorToggleProps {
  enabled: boolean;
  onToggle: () => void;
}

export function FreeTextTranslatorToggle({
  enabled,
  onToggle,
}: FreeTextTranslatorToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
        enabled
          ? "bg-medical-600 border-medical-600 text-white hover:bg-medical-700"
          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
      }`}
      title="Toggle Free Text Translator (no license key required)"
    >
      <Languages className="w-4 h-4 shrink-0" />
      <span className="hidden lg:inline">
        Free Text Translator: {enabled ? "ON" : "OFF"}
      </span>
      <span className="lg:hidden">Free Text</span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${
          enabled ? "bg-white/30" : "bg-slate-300"
        }`}
      >
        <span
          className={`inline-block h-3 w-3 rounded-full bg-white shadow transform transition-transform mt-0.5 ${
            enabled ? "translate-x-3.5" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

interface FreeTextTranslatorPanelProps {
  onClose: () => void;
}

export function FreeTextTranslatorPanel({
  onClose,
}: FreeTextTranslatorPanelProps) {
  const [sourceLang, setSourceLang] = useState<string>("auto");
  const [targetLang, setTargetLang] = useState<string>("en");
  const [inputText, setInputText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [detectedLangCode, setDetectedLangCode] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [audioLoading, setAudioLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setAudioLoading(false);
    setSpeaking(false);
  }

  function handleSwap() {
    if (sourceLang === "auto") {
      if (detectedLangCode && FREE_LANGUAGE_MAP[detectedLangCode]) {
        const nextTarget = detectedLangCode;
        setSourceLang(targetLang);
        setTargetLang(nextTarget);
      } else {
        setSourceLang(targetLang);
        setTargetLang(targetLang === "en" ? "ar" : "en");
      }
    } else {
      setSourceLang(targetLang);
      setTargetLang(sourceLang);
    }
    if (translatedText) {
      setInputText(translatedText);
      setTranslatedText("");
      setDetectedLangCode(null);
    }
    stopAudio();
  }

  function handleClear() {
    setInputText("");
    setTranslatedText("");
    setDetectedLangCode(null);
    setError(null);
    setCopied(false);
    stopAudio();
  }

  const clientCacheRef = useRef<
    Map<string, { translatedText: string; detectedLang: string | null }>
  >(new Map());

  async function handleTranslate(e?: React.FormEvent) {
    e?.preventDefault();
    const cleaned = inputText.trim();
    if (!cleaned) {
      setError("Please enter some text to translate.");
      return;
    }

    const cacheKey = `${sourceLang}:${targetLang}:${cleaned.toLowerCase()}`;
    const cached = clientCacheRef.current.get(cacheKey);
    if (cached) {
      stopAudio();
      setError(null);
      setCopied(false);
      setTranslatedText(cached.translatedText);
      setDetectedLangCode(cached.detectedLang);
      return;
    }

    stopAudio();
    setTranslating(true);
    setError(null);
    setCopied(false);

    try {
      let nextTranslated = "";
      let nextDetected: string | null = null;

      // 1. Primary: call Google Translate public gtx endpoint directly from user's device (zero cost, zero Gemini quota)
      try {
        const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(cleaned)}`;
        const directRes = await fetch(gtxUrl, {
          method: "GET",
          signal: AbortSignal.timeout(8000),
        });
        if (directRes.ok) {
          const raw = (await directRes.json()) as unknown[];
          const segments = Array.isArray(raw?.[0]) ? (raw[0] as unknown[]) : [];
          nextTranslated = segments
            .map((seg) =>
              Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""
            )
            .join("")
            .trim();
          const detected =
            typeof raw?.[2] === "string"
              ? raw[2]
              : sourceLang === "auto"
                ? ""
                : sourceLang;
          nextDetected = detected === "iw" ? "he" : detected || null;
        }
      } catch {
        // Fall through to backend proxy fallback
      }

      // 2. Fallback: server-side proxy for the same free Google Translate endpoint (zero Gemini quota)
      if (!nextTranslated) {
        const res = await fetch("/api/free-translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: cleaned,
            sourceLang,
            targetLang,
          }),
          signal: AbortSignal.timeout(10000),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(
            data.error ||
              "Could not translate right now. Please try again in a moment."
          );
          return;
        }
        nextTranslated = (data.translatedText || "").trim();
        nextDetected =
          typeof data.detectedLang === "string" ? data.detectedLang : null;
      }

      if (!nextTranslated) {
        setError("Translation returned empty text. Please try again.");
        return;
      }

      if (clientCacheRef.current.size > 150) {
        const oldest = clientCacheRef.current.keys().next().value;
        if (oldest !== undefined) clientCacheRef.current.delete(oldest);
      }
      clientCacheRef.current.set(cacheKey, {
        translatedText: nextTranslated,
        detectedLang: nextDetected,
      });

      setTranslatedText(nextTranslated);
      setDetectedLangCode(nextDetected);
    } catch {
      setError(
        "Unable to reach the free translation service. Please check your internet connection."
      );
    } finally {
      setTranslating(false);
    }
  }

  async function handleCopy() {
    if (!translatedText) return;
    try {
      await navigator.clipboard.writeText(translatedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy text to clipboard.");
    }
  }

  async function handleSpeakAloud() {
    if (!translatedText) return;
    if (speaking || audioLoading) {
      stopAudio();
      return;
    }

    setError(null);
    setAudioLoading(true);
    try {
      const res = await fetch("/api/free-tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: translatedText,
          language: targetLang,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json();
      if (!res.ok || !data.audioBase64) {
        setError(data.error || "Unable to load audio for this language.");
        setAudioLoading(false);
        return;
      }

      const binary = window.atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || "audio/mpeg" });
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;

      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audio = audioRef.current;
      audio.src = url;
      audio.onended = () => {
        setSpeaking(false);
      };
      audio.onerror = () => {
        setSpeaking(false);
        setError("Audio playback failed. Please try again.");
      };
      setAudioLoading(false);
      setSpeaking(true);
      await audio.play();
    } catch {
      setAudioLoading(false);
      setSpeaking(false);
      setError("Could not play voice audio right now.");
    }
  }

  const targetOption = getFreeLanguageByCode(targetLang) || FREE_LANGUAGE_MAP.en;
  const sourceOption =
    sourceLang === "auto"
      ? null
      : getFreeLanguageByCode(sourceLang) || null;
  const detectedOption = detectedLangCode
    ? getFreeLanguageByCode(detectedLangCode) || null
    : null;

  return (
    <section
      aria-label="Free Text Translator"
      className="w-full bg-white rounded-2xl border border-sky-200 shadow-sm overflow-hidden transition-all"
    >
      {/* Compact Header */}
      <div className="px-4 sm:px-6 py-3.5 bg-gradient-to-r from-sky-50 via-white to-white border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-medical-600 text-white flex items-center justify-center shrink-0">
            <Languages className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
              Free Text Translator
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 truncate">
              37 world languages · Auto-Detect · No license key required
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            stopAudio();
            onClose();
          }}
          className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
          aria-label="Close Free Text Translator"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 sm:p-6 space-y-4">
        {/* Language selector bar */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2.5 sm:gap-3">
          <div>
            <label
              htmlFor="free-source-lang"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              From
            </label>
            <select
              id="free-source-lang"
              value={sourceLang}
              onChange={(e) => {
                setSourceLang(e.target.value);
                setDetectedLangCode(null);
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15"
            >
              {FREE_SOURCE_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.code === "auto"
                    ? lang.name
                    : `${lang.name} (${lang.nativeName})`}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleSwap}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-medical-50 hover:text-medical-700 hover:border-medical-200 text-slate-600 flex items-center justify-center transition-colors mx-auto sm:mx-0"
            aria-label="Swap languages"
            title="Swap languages"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          <div>
            <label
              htmlFor="free-target-lang"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              To
            </label>
            <select
              id="free-target-lang"
              value={targetLang}
              onChange={(e) => {
                setTargetLang(e.target.value);
                stopAudio();
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15"
            >
              {FREE_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Input & Output two-column layout on desktop */}
        <form
          onSubmit={(e) => void handleTranslate(e)}
          className="grid grid-cols-1 lg:grid-cols-2 gap-4"
        >
          {/* Input box */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden focus-within:border-medical-600 focus-within:ring-3 focus-within:ring-medical-600/15 transition">
            <div className="relative flex-1">
              <textarea
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleTranslate();
                  }
                }}
                dir={sourceOption?.dir || "ltr"}
                rows={4}
                maxLength={2000}
                placeholder="Enter text here"
                className="w-full min-h-[124px] p-4 pr-11 bg-transparent text-slate-900 text-base placeholder:text-slate-400 focus:outline-none resize-y"
              />
              {inputText && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
                  aria-label="Clear text"
                  title="Clear text"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-slate-200/80 bg-white flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400 tabular-nums">
                {inputText.length}/2000
              </span>
              <button
                type="submit"
                disabled={translating || !inputText.trim()}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-medical-600 hover:bg-medical-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold flex items-center gap-2 transition-colors"
              >
                {translating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Translating...</span>
                  </>
                ) : (
                  <span>Translate</span>
                )}
              </button>
            </div>
          </div>

          {/* Output card */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex-1 p-4 min-h-[124px]">
              {error ? (
                <div className="flex items-start gap-2 text-sm text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{error}</span>
                </div>
              ) : translating ? (
                <div className="h-full flex items-center gap-2.5 text-sm font-medium text-medical-600">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Translating into {targetOption.name}...</span>
                </div>
              ) : translatedText ? (
                <div className="space-y-2">
                  {sourceLang === "auto" && detectedOption && (
                    <p className="text-xs font-medium text-slate-500">
                      Detected: {detectedOption.name}
                    </p>
                  )}
                  <p
                    dir={targetOption.dir}
                    className="text-lg sm:text-xl font-semibold text-medical-900 leading-relaxed break-words whitespace-pre-wrap"
                  >
                    {translatedText}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-slate-400">
                  Translation will appear here in {targetOption.name}...
                </p>
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSpeakAloud()}
                disabled={!translatedText}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap ${
                  speaking
                    ? "bg-medical-600 text-white"
                    : "bg-medical-50 text-medical-700 hover:bg-medical-100"
                }`}
              >
                {speaking ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop Audio</span>
                  </>
                ) : audioLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading...</span>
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
                onClick={() => void handleCopy()}
                disabled={!translatedText}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy</span>
                  </>
                )}
              </button>

              {translatedText ? (
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(translatedText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Send to WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#16A34A]/45 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-not-allowed whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Send to WhatsApp</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
