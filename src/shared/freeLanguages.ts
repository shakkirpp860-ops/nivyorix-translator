export interface FreeLanguageOption {
  code: string;
  name: string;
  nativeName: string;
  dir: "ltr" | "rtl";
  /** Google Translate TTS `tl` code */
  ttsCode: string;
}

export const AUTO_DETECT_LANGUAGE: FreeLanguageOption = {
  code: "auto",
  name: "Auto-Detect Language",
  nativeName: "Detect automatically",
  dir: "ltr",
  ttsCode: "en",
};

export const FREE_LANGUAGES: FreeLanguageOption[] = [
  { code: "ml", name: "Malayalam", nativeName: "മലയാളം", dir: "ltr", ttsCode: "ml" },
  { code: "ar", name: "Arabic", nativeName: "العربية", dir: "rtl", ttsCode: "ar" },
  { code: "en", name: "English", nativeName: "English", dir: "ltr", ttsCode: "en" },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी", dir: "ltr", ttsCode: "hi" },
  { code: "ta", name: "Tamil", nativeName: "தமிழ்", dir: "ltr", ttsCode: "ta" },
  { code: "ur", name: "Urdu", nativeName: "اردو", dir: "rtl", ttsCode: "ur" },
  { code: "bn", name: "Bengali", nativeName: "বাংলা", dir: "ltr", ttsCode: "bn" },
  { code: "tl", name: "Tagalog", nativeName: "Filipino", dir: "ltr", ttsCode: "tl" },
  { code: "ne", name: "Nepali", nativeName: "नेपाली", dir: "ltr", ttsCode: "ne" },
  { code: "te", name: "Telugu", nativeName: "తెలుగు", dir: "ltr", ttsCode: "te" },
  { code: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", dir: "ltr", ttsCode: "kn" },
  { code: "mr", name: "Marathi", nativeName: "मराठी", dir: "ltr", ttsCode: "mr" },
  { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી", dir: "ltr", ttsCode: "gu" },
  { code: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", dir: "ltr", ttsCode: "pa" },
  { code: "si", name: "Sinhala", nativeName: "සිංහල", dir: "ltr", ttsCode: "si" },
  { code: "id", name: "Indonesian", nativeName: "Bahasa Indonesia", dir: "ltr", ttsCode: "id" },
  { code: "ms", name: "Malay", nativeName: "Bahasa Melayu", dir: "ltr", ttsCode: "ms" },
  { code: "th", name: "Thai", nativeName: "ไทย", dir: "ltr", ttsCode: "th" },
  { code: "vi", name: "Vietnamese", nativeName: "Tiếng Việt", dir: "ltr", ttsCode: "vi" },
  { code: "zh-CN", name: "Chinese (Simplified)", nativeName: "简体中文", dir: "ltr", ttsCode: "zh-CN" },
  { code: "ja", name: "Japanese", nativeName: "日本語", dir: "ltr", ttsCode: "ja" },
  { code: "ko", name: "Korean", nativeName: "한국어", dir: "ltr", ttsCode: "ko" },
  { code: "fr", name: "French", nativeName: "Français", dir: "ltr", ttsCode: "fr" },
  { code: "es", name: "Spanish", nativeName: "Español", dir: "ltr", ttsCode: "es" },
  { code: "de", name: "German", nativeName: "Deutsch", dir: "ltr", ttsCode: "de" },
  { code: "it", name: "Italian", nativeName: "Italiano", dir: "ltr", ttsCode: "it" },
  { code: "pt", name: "Portuguese", nativeName: "Português", dir: "ltr", ttsCode: "pt" },
  { code: "ru", name: "Russian", nativeName: "Русский", dir: "ltr", ttsCode: "ru" },
  { code: "tr", name: "Turkish", nativeName: "Türkçe", dir: "ltr", ttsCode: "tr" },
  { code: "fa", name: "Persian (Farsi)", nativeName: "فارسی", dir: "rtl", ttsCode: "fa" },
  { code: "nl", name: "Dutch", nativeName: "Nederlands", dir: "ltr", ttsCode: "nl" },
  { code: "pl", name: "Polish", nativeName: "Polski", dir: "ltr", ttsCode: "pl" },
  { code: "sv", name: "Swedish", nativeName: "Svenska", dir: "ltr", ttsCode: "sv" },
  { code: "sw", name: "Swahili", nativeName: "Kiswahili", dir: "ltr", ttsCode: "sw" },
  { code: "el", name: "Greek", nativeName: "Ελληνικά", dir: "ltr", ttsCode: "el" },
  { code: "he", name: "Hebrew", nativeName: "עברית", dir: "rtl", ttsCode: "iw" },
  { code: "uk", name: "Ukrainian", nativeName: "Українська", dir: "ltr", ttsCode: "uk" },
];

export const FREE_SOURCE_LANGUAGES: FreeLanguageOption[] = [
  AUTO_DETECT_LANGUAGE,
  ...FREE_LANGUAGES,
];

export const FREE_LANGUAGE_MAP: Record<string, FreeLanguageOption> =
  Object.fromEntries(FREE_LANGUAGES.map((lang) => [lang.code, lang]));

export function getFreeLanguageByCode(
  code: string
): FreeLanguageOption | undefined {
  if (code === "iw") return FREE_LANGUAGE_MAP.he;
  return FREE_LANGUAGE_MAP[code];
}
