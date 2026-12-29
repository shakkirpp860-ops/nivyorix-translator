export type LanguageCode =
  | "ml"
  | "ar"
  | "en"
  | "hi"
  | "ta"
  | "ur"
  | "bn"
  | "tl"
  | "ne"
  | "te";

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  nativeName: string;
  speechLocale: string;
  ttsPrefixes: string[];
  dir: "ltr" | "rtl";
  fontClass: string;
  placeholder: string;
  confirmationPrompt: string;
  translatingPrompt: string;
  gentlePrompt: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: "ml",
    name: "Malayalam",
    nativeName: "മലയാളം",
    speechLocale: "ml-IN",
    ttsPrefixes: ["ml-IN", "ml"],
    dir: "ltr",
    fontClass: "font-malayalam",
    placeholder: "ഇവിടെ ടൈപ്പ് ചെയ്യുക...",
    confirmationPrompt: "മലയാളം തിരഞ്ഞെടുത്തു. ദയവായി ഇപ്പോൾ സംസാരിക്കൂ.",
    translatingPrompt: "മലയാളം തിരഞ്ഞെടുത്തു. ഇപ്പോൾ പരിഭാഷപ്പെടുത്തുന്നു.",
    gentlePrompt: "ദയവായി സംസാരിക്കൂ, ഞാൻ കേൾക്കുന്നുണ്ട്.",
  },
  {
    code: "ar",
    name: "Arabic",
    nativeName: "العربية",
    speechLocale: "ar-SA",
    ttsPrefixes: ["ar-SA", "ar-AE", "ar-EG", "ar"],
    dir: "rtl",
    fontClass: "font-arabic",
    placeholder: "اكتب هنا...",
    confirmationPrompt: "تم اختيار اللغة العربية. تفضل بالتحدث الآن.",
    translatingPrompt: "تم اختيار اللغة العربية. جارٍ الترجمة الآن.",
    gentlePrompt: "تفضل بالتحدث، أنا أستمع إليك.",
  },
  {
    code: "en",
    name: "English",
    nativeName: "English",
    speechLocale: "en-US",
    ttsPrefixes: ["en-US", "en-GB", "en-IN", "en"],
    dir: "ltr",
    fontClass: "font-sans",
    placeholder: "Type a message to translate...",
    confirmationPrompt: "English selected. Please speak now.",
    translatingPrompt: "English selected. Translating now.",
    gentlePrompt: "Please go ahead and speak, I am listening.",
  },
  {
    code: "hi",
    name: "Hindi",
    nativeName: "हिन्दी",
    speechLocale: "hi-IN",
    ttsPrefixes: ["hi-IN", "hi"],
    dir: "ltr",
    fontClass: "font-devanagari",
    placeholder: "यहाँ टाइप करें...",
    confirmationPrompt: "हिन्दी चुनी गई है। कृपया अब बोलें।",
    translatingPrompt: "हिन्दी चुनी गई है। अब अनुवाद किया जा रहा है।",
    gentlePrompt: "कृपया बोलिए, मैं सुन रहा हूँ।",
  },
  {
    code: "ta",
    name: "Tamil",
    nativeName: "தமிழ்",
    speechLocale: "ta-IN",
    ttsPrefixes: ["ta-IN", "ta-LK", "ta"],
    dir: "ltr",
    fontClass: "font-tamil",
    placeholder: "இங்கே தட்டச்சு செய்க...",
    confirmationPrompt: "தமிழ் தேர்ந்தெடுக்கப்பட்டது. தயவுசெய்து இப்போது பேசுங்கள்.",
    translatingPrompt: "தமிழ் தேர்ந்தெடுக்கப்பட்டது. இப்போது மொழிபெயர்க்கப்படுகிறது.",
    gentlePrompt: "தயவுசெய்து பேசுங்கள், நான் கேட்டுக்கொண்டிருக்கிறேன்.",
  },
  {
    code: "ur",
    name: "Urdu",
    nativeName: "اردو",
    speechLocale: "ur-PK",
    ttsPrefixes: ["ur-PK", "ur-IN", "ur"],
    dir: "rtl",
    fontClass: "font-arabic",
    placeholder: "یہاں لکھیں...",
    confirmationPrompt: "اردو منتخب ہو گئی ہے۔ برائے مہربانی اب بولیں۔",
    translatingPrompt: "اردو منتخب ہو گئی ہے۔ اب ترجمہ کیا جا رہا ہے۔",
    gentlePrompt: "برائے مہربانی بولیں، میں سن رہا ہوں۔",
  },
  {
    code: "bn",
    name: "Bengali",
    nativeName: "বাংলা",
    speechLocale: "bn-IN",
    ttsPrefixes: ["bn-IN", "bn-BD", "bn"],
    dir: "ltr",
    fontClass: "font-bengali",
    placeholder: "এখানে লিখুন...",
    confirmationPrompt: "বাংলা নির্বাচন করা হয়েছে। অনুগ্রহ করে এখন বলুন।",
    translatingPrompt: "বাংলা নির্বাচন করা হয়েছে। এখন অনুবাদ করা হচ্ছে।",
    gentlePrompt: "অনুগ্রহ করে বলুন, আমি শুনছি।",
  },
  {
    code: "tl",
    name: "Tagalog",
    nativeName: "Tagalog",
    speechLocale: "fil-PH",
    ttsPrefixes: ["fil-PH", "tl-PH", "fil", "tl"],
    dir: "ltr",
    fontClass: "font-sans",
    placeholder: "Mag-type dito...",
    confirmationPrompt: "Napili ang Tagalog. Mangyaring magsalita na ngayon.",
    translatingPrompt: "Napili ang Tagalog. Isinasalin na ngayon.",
    gentlePrompt: "Mangyaring magsalita na, nakikinig ako.",
  },
  {
    code: "ne",
    name: "Nepali",
    nativeName: "नेपाली",
    speechLocale: "ne-NP",
    ttsPrefixes: ["ne-NP", "ne"],
    dir: "ltr",
    fontClass: "font-devanagari",
    placeholder: "यहाँ टाइप गर्नुहोस्...",
    confirmationPrompt: "नेपाली चयन गरिएको छ। कृपया अब बोल्नुहोस्।",
    translatingPrompt: "नेपाली चयन गरिएको छ। अब अनुवाद हुँदैछ।",
    gentlePrompt: "कृपया बोल्नुहोस्, म सुनिरहेको छु।",
  },
  {
    code: "te",
    name: "Telugu",
    nativeName: "తెలుగు",
    speechLocale: "te-IN",
    ttsPrefixes: ["te-IN", "te"],
    dir: "ltr",
    fontClass: "font-telugu",
    placeholder: "ఇక్కడ టైప్ చేయండి...",
    confirmationPrompt: "తెలుగు ఎంపిక చేయబడింది. దయచేసి ఇప్పుడు మాట్లాడండి.",
    translatingPrompt: "తెలుగు ఎంపిక చేయబడింది. ఇప్పుడు అనువదించబడుతోంది.",
    gentlePrompt: "దయచేసి మాట్లాడండి, నేను వింటున్నాను.",
  },
];

export const LANGUAGE_MAP: Record<LanguageCode, LanguageOption> =
  SUPPORTED_LANGUAGES.reduce(
    (acc, lang) => {
      acc[lang.code] = lang;
      return acc;
    },
    {} as Record<LanguageCode, LanguageOption>
  );

export function getLanguageByCode(code: string): LanguageOption | undefined {
  return SUPPORTED_LANGUAGES.find((lang) => lang.code === code);
}
