import type { LanguageCode } from "../shared/languages";

interface LanguageAliasEntry {
  code: LanguageCode;
  aliases: string[];
}

const LANGUAGE_ALIASES: LanguageAliasEntry[] = [
  {
    code: "ml",
    aliases: [
      "malayalam",
      "malaylam",
      "malyalam",
      "malialam",
      "malayali",
      "malayalee",
      "മലയാളം",
    ],
  },
  {
    code: "ar",
    aliases: ["arabic", "arab", "arabi", "arbic", "العربية", "عربي"],
  },
  {
    code: "hi",
    aliases: ["hindi", "hindustani", "hindy", "हिन्दी", "हिंदी"],
  },
  {
    code: "ta",
    aliases: ["tamil", "tamizh", "thamil", "tamiz", "தமிழ்"],
  },
  {
    code: "ur",
    aliases: ["urdu", "urdoo", "ordoo", "اردو"],
  },
  {
    code: "bn",
    aliases: ["bengali", "bangla", "bangali", "bengoli", "বাংলা"],
  },
  {
    code: "tl",
    aliases: [
      "tagalog",
      "filipino",
      "pilipino",
      "taglog",
      "philippine",
      "philippines",
    ],
  },
  {
    code: "ne",
    aliases: ["nepali", "nepalese", "nepal", "नेपाली"],
  },
  {
    code: "te",
    aliases: ["telugu", "telgu", "thelegu", "తెలుగు"],
  },
  {
    code: "en",
    aliases: ["english", "inglish", "eng"],
  },
];

export interface LanguageMatchResult {
  code: LanguageCode;
  /** Optional trailing message spoken immediately after the language name */
  remainder: string;
}

/**
 * Matches a visitor's spoken utterance against the 10 supported languages.
 * Also extracts any trailing message if they said e.g. "Hindi, I need a doctor".
 */
export function matchSpokenLanguage(transcript: string): LanguageMatchResult | null {
  const cleaned = transcript.trim();
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();

  for (const entry of LANGUAGE_ALIASES) {
    for (const alias of entry.aliases) {
      const lowerAlias = alias.toLowerCase();
      // Match whole word for ASCII aliases; substring for non-Latin native scripts
      const isAscii = /^[a-z]+$/.test(lowerAlias);
      if (isAscii) {
        const regex = new RegExp(`\\b${lowerAlias}\\b`, "i");
        const match = regex.exec(lower);
        if (match) {
          const afterIndex = match.index + match[0].length;
          const remainder = cleaned
            .slice(afterIndex)
            .replace(/^[\s,.:;!?-]+/, "")
            .trim();
          // Only treat trailing words as a message if meaningfully long
          return {
            code: entry.code,
            remainder: remainder.split(/\s+/).length >= 2 || remainder.length >= 8 ? remainder : "",
          };
        }
      } else {
        const idx = lower.indexOf(lowerAlias);
        if (idx !== -1) {
          const remainder = cleaned
            .slice(idx + lowerAlias.length)
            .replace(/^[\s,.:;!?-]+/, "")
            .trim();
          return {
            code: entry.code,
            remainder: remainder.length >= 4 ? remainder : "",
          };
        }
      }
    }
  }

  return null;
}
