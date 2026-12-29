import type { LanguageCode } from "./shared/languages";

export type LicenseStatus = "ACTIVE" | "EXPIRED";

export interface ActiveLicense {
  key: string;
  companyName: string;
  status: LicenseStatus;
  expiryDate?: string;
  daysRemaining?: number;
  updatedAt?: string;
}

export interface TranslationTurn {
  id: string;
  speaker: "A" | "B";
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  originalText: string;
  translatedText: string;
  timestamp: string;
}

export interface AdminLicenseRecord {
  key: string;
  companyName: string;
  status: LicenseStatus;
  expiryDate: string;
  daysRemaining: number;
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

export interface AdminOnboardingRecord {
  id: string;
  companyName: string;
  authorizedPerson: string;
  email: string;
  whatsapp: string;
  agreedBilling: boolean;
  agreedAutoPause: boolean;
  submittedAt: string;
  issuedLicenseKey?: string;
}

// Minimal browser SpeechRecognition types for TypeScript compatibility
export interface SpeechRecognitionResultAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

export interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
