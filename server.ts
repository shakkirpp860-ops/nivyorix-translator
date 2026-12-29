import "dotenv/config";
import crypto from "crypto";
import express, { type Request, type Response, type NextFunction } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { getLanguageByCode } from "./src/shared/languages.ts";
import { getFreeLanguageByCode } from "./src/shared/freeLanguages.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type LicenseStatus = "ACTIVE" | "EXPIRED";

interface LicenseRecord {
  key: string;
  companyName: string;
  status: LicenseStatus;
  expiryDate: string; // YYYY-MM-DD (valid through end of this UTC date)
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

interface OnboardingRecord {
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

interface StoreData {
  licenses: Record<string, LicenseRecord>;
  onboarding: OnboardingRecord[];
}

const DATA_DIR = path.resolve(__dirname, "data");
const STORE_PATH = path.resolve(DATA_DIR, "store.json");

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value.trim())) return false;
  const parsed = new Date(`${value.trim()}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value.trim();
}

function addDaysToDateString(baseYmd: string, days: number): string {
  const base = new Date(`${baseYmd}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function getDaysRemaining(expiryDate: string): number {
  const today = new Date(`${getTodayDateString()}T00:00:00.000Z`).getTime();
  const target = new Date(`${expiryDate}T00:00:00.000Z`).getTime();
  return Math.round((target - today) / 86400000);
}

function isExpiryDatePassed(expiryDate: string): boolean {
  return expiryDate < getTodayDateString();
}

function defaultExpiryDate(): string {
  return addDaysToDateString(getTodayDateString(), 30);
}

function applyAutoExpiryToRecord(record: LicenseRecord): boolean {
  let mutated = false;
  if (!isValidDateString(record.expiryDate)) {
    record.expiryDate = defaultExpiryDate();
    record.updatedAt = new Date().toISOString();
    mutated = true;
  }
  if (record.status === "ACTIVE" && isExpiryDatePassed(record.expiryDate)) {
    record.status = "EXPIRED";
    record.updatedAt = new Date().toISOString();
    mutated = true;
  }
  return mutated;
}

function applyAutoExpiryToStore(store: StoreData): boolean {
  let changed = false;
  for (const record of Object.values(store.licenses)) {
    if (applyAutoExpiryToRecord(record)) {
      changed = true;
    }
  }
  if (changed) {
    writeStore(store);
  }
  return changed;
}

function ensureStoreFile(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const now = new Date().toISOString();
  const silentSeedKey = "DEMO2026";

  if (!fs.existsSync(STORE_PATH)) {
    const initial: StoreData = {
      licenses: {
        [silentSeedKey]: {
          key: silentSeedKey,
          companyName: "Nivyorix Demo Clinic",
          status: "ACTIVE",
          expiryDate: defaultExpiryDate(),
          createdAt: now,
          updatedAt: now,
          notes: "Default testing license",
        },
      },
      onboarding: [],
    };
    writeStore(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const store: StoreData = {
      licenses:
        parsed.licenses && typeof parsed.licenses === "object"
          ? parsed.licenses
          : {},
      onboarding: Array.isArray(parsed.onboarding) ? parsed.onboarding : [],
    };
    let dirty = false;
    // Ensure the silent testing key exists if store was previously empty
    if (!store.licenses[silentSeedKey]) {
      store.licenses[silentSeedKey] = {
        key: silentSeedKey,
        companyName: "Nivyorix Demo Clinic",
        status: "ACTIVE",
        expiryDate: defaultExpiryDate(),
        createdAt: now,
        updatedAt: now,
        notes: "Default testing license",
      };
      dirty = true;
    }
    if (applyAutoExpiryToStore(store)) {
      dirty = false; // already written
    }
    if (dirty) {
      writeStore(store);
    }
    return store;
  } catch {
    const fallback: StoreData = {
      licenses: {
        [silentSeedKey]: {
          key: silentSeedKey,
          companyName: "Nivyorix Demo Clinic",
          status: "ACTIVE",
          expiryDate: defaultExpiryDate(),
          createdAt: now,
          updatedAt: now,
          notes: "Default testing license",
        },
      },
      onboarding: [],
    };
    writeStore(fallback);
    return fallback;
  }
}

function readStore(): StoreData {
  return ensureStoreFile();
}

function writeStore(store: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempPath = `${STORE_PATH}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), "utf-8");
  fs.renameSync(tempPath, STORE_PATH);
}

function normalizeLicenseKey(input: unknown): string {
  if (typeof input !== "string") return "";
  return input.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

function sanitizeText(input: unknown, maxLength: number): string {
  if (typeof input !== "string") return "";
  return input.trim().slice(0, maxLength);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 16;
}

// Server-side Admin PIN verification (uses env var override when configured)
const ADMIN_PIN_SECRET = (process.env.ADMIN_PIN || "").trim() || "4572";
const ADMIN_PIN_HASH = crypto
  .createHash("sha256")
  .update(ADMIN_PIN_SECRET)
  .digest();

const ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 4; // 4 hours
const adminSessions = new Map<string, number>();

// Lightweight PIN brute-force protection per IP
const pinAttempts = new Map<string, { count: number; resetAt: number }>();

function checkPinRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = pinAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    pinAttempts.set(ip, { count: 0, resetAt: now + 1000 * 60 * 5 });
    return true;
  }
  return entry.count < 12;
}

function recordFailedPin(ip: string): void {
  const now = Date.now();
  const entry = pinAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    pinAttempts.set(ip, { count: 1, resetAt: now + 1000 * 60 * 5 });
  } else {
    entry.count += 1;
  }
}

function clearPinAttempts(ip: string): void {
  pinAttempts.delete(ip);
}

function verifyAdminPin(candidate: string): boolean {
  const candidateHash = crypto
    .createHash("sha256")
    .update(candidate.trim())
    .digest();
  return crypto.timingSafeEqual(ADMIN_PIN_HASH, candidateHash);
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [token, expiresAt] of adminSessions.entries()) {
    if (now > expiresAt) {
      adminSessions.delete(token);
    }
  }
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  pruneExpiredSessions();
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (!match) {
    res.status(401).json({ error: "Admin authentication required." });
    return;
  }
  const token = match[1];
  const expiresAt = adminSessions.get(token);
  if (!expiresAt || Date.now() > expiresAt) {
    adminSessions.delete(token);
    res.status(401).json({ error: "Admin session expired. Please sign in again." });
    return;
  }
  adminSessions.set(token, Date.now() + ADMIN_SESSION_TTL_MS);
  next();
}

// Gemini client initialized strictly server-side at module scope
const sharedAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

function assertGeminiKey(): void {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY_MISSING");
  }
}

// Bounded in-memory LRU cache for instant (<5ms) repeat phrase translations
const MAX_TRANSLATE_CACHE = 300;
const translateCache = new Map<string, string>();

function getTranslateCacheKey(
  sourceLang: string,
  targetLang: string,
  text: string
): string {
  return `${sourceLang}:${targetLang}:${text.trim().toLowerCase()}`;
}

function getCachedTranslation(key: string): string | null {
  const hit = translateCache.get(key);
  if (hit === undefined) return null;
  translateCache.delete(key);
  translateCache.set(key, hit);
  return hit;
}

function setCachedTranslation(key: string, value: string): void {
  if (translateCache.has(key)) {
    translateCache.delete(key);
  } else if (translateCache.size >= MAX_TRANSLATE_CACHE) {
    const oldestKey = translateCache.keys().next().value;
    if (oldestKey !== undefined) {
      translateCache.delete(oldestKey);
    }
  }
  translateCache.set(key, value);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label}_TIMEOUT`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const TRANSLATE_TIMEOUT_MS = 12000;
const TRANSLATE_MAX_ATTEMPTS = 2;

// Strict allowlist mapping supported app language codes to Google TTS `tl` codes
const ALLOWED_TTS_CODES: Record<string, string> = {
  ml: "ml",
  ar: "ar",
  en: "en",
  hi: "hi",
  ta: "ta",
  ur: "ur",
  bn: "bn",
  tl: "tl",
  ne: "ne",
  te: "te",
};

// Bounded in-memory MP3 cache for instant (~1ms) prompt and repeated-phrase responses
const MAX_SERVER_TTS_CACHE = 120;
const serverTtsCache = new Map<string, string>();

function getCachedTts(cacheKey: string): string | undefined {
  const hit = serverTtsCache.get(cacheKey);
  if (!hit) return undefined;
  // Refresh LRU order
  serverTtsCache.delete(cacheKey);
  serverTtsCache.set(cacheKey, hit);
  return hit;
}

function setCachedTts(cacheKey: string, base64: string): void {
  if (serverTtsCache.size >= MAX_SERVER_TTS_CACHE) {
    const oldestKey = serverTtsCache.keys().next().value;
    if (oldestKey !== undefined) {
      serverTtsCache.delete(oldestKey);
    }
  }
  serverTtsCache.set(cacheKey, base64);
}

function splitTextForTts(text: string, maxLen = 175): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const chunks: string[] = [];
  // Split primarily on sentence boundaries across Latin/Indic/Arabic scripts
  const sentences = normalized
    .split(/(?<=[.!?।॥؟。])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sentence of sentences) {
    if (sentence.length <= maxLen) {
      chunks.push(sentence);
      continue;
    }
    const words = sentence.split(/\s+/);
    let current = "";
    for (const word of words) {
      if (!current) {
        if (word.length <= maxLen) {
          current = word;
        } else {
          for (let i = 0; i < word.length; i += maxLen) {
            chunks.push(word.slice(i, i + maxLen));
          }
        }
      } else if (`${current} ${word}`.length <= maxLen) {
        current = `${current} ${word}`;
      } else {
        chunks.push(current);
        current = word;
      }
    }
    if (current) chunks.push(current);
  }

  return chunks.slice(0, 8);
}

async function startServer(): Promise<void> {
  ensureStoreFile();

  const app = express();
  app.set("trust proxy", true);
  app.use(express.json({ limit: "256kb" }));

  // Prevent caching of live subscription & license API responses
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    next();
  });

  // 1. Connectivity health endpoint
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, serverTime: new Date().toISOString() });
  });

  // 2. License key verification (used at login and live heartbeat polling)
  app.post("/api/license/verify", (req, res) => {
    const rawKey = req.body?.licenseKey;
    const key = normalizeLicenseKey(rawKey);
    if (!key || key.length < 3 || key.length > 48) {
      res.status(400).json({
        valid: false,
        code: "INVALID_FORMAT",
        error: "Please enter a valid License Key.",
      });
      return;
    }

    const store = readStore();
    const record = store.licenses[key];
    if (!record) {
      res.status(401).json({
        valid: false,
        code: "KEY_NOT_FOUND",
        error: "License Key not recognized. Please check your key or complete New Business Onboarding.",
      });
      return;
    }

    if (applyAutoExpiryToRecord(record)) {
      writeStore(store);
    }

    res.json({
      valid: true,
      key: record.key,
      companyName: record.companyName,
      status: record.status,
      expiryDate: record.expiryDate,
      daysRemaining: getDaysRemaining(record.expiryDate),
      updatedAt: record.updatedAt,
      checkedAt: new Date().toISOString(),
    });
  });

  // 3. New Business Onboarding / Agreement submission
  app.post("/api/onboarding", (req, res) => {
    const companyName = sanitizeText(req.body?.companyName, 120);
    const authorizedPerson = sanitizeText(req.body?.authorizedPerson, 120);
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const whatsapp = sanitizeText(req.body?.whatsapp, 32);
    const agreedBilling = req.body?.agreedBilling === true;
    const agreedAutoPause = req.body?.agreedAutoPause === true;

    if (!companyName || companyName.length < 2) {
      res.status(400).json({ error: "Please enter your Company Name." });
      return;
    }
    if (!authorizedPerson || authorizedPerson.length < 2) {
      res.status(400).json({ error: "Please enter the Authorized Person Name." });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Please enter a valid business Email address." });
      return;
    }
    if (!isValidPhone(whatsapp)) {
      res.status(400).json({ error: "Please enter a valid WhatsApp Number." });
      return;
    }
    if (!agreedBilling || !agreedAutoPause) {
      res.status(400).json({
        error: "Both mandatory agreement checkboxes must be ticked before proceeding.",
      });
      return;
    }

    const store = readStore();
    const record: OnboardingRecord = {
      id: `AGR-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      companyName,
      authorizedPerson,
      email,
      whatsapp,
      agreedBilling: true,
      agreedAutoPause: true,
      submittedAt: new Date().toISOString(),
    };
    store.onboarding.unshift(record);
    if (store.onboarding.length > 200) {
      store.onboarding = store.onboarding.slice(0, 200);
    }
    writeStore(store);

    res.status(201).json({
      ok: true,
      agreementId: record.id,
      companyName: record.companyName,
      submittedAt: record.submittedAt,
    });
  });

  // 4. Live Voice / Text Translation endpoint (requires ACTIVE license)
  app.post("/api/translate", async (req, res) => {
    const headerKey =
      typeof req.headers["x-license-key"] === "string"
        ? req.headers["x-license-key"]
        : "";
    const key = normalizeLicenseKey(headerKey || req.body?.licenseKey);
    if (!key) {
      res.status(401).json({
        code: "LICENSE_REQUIRED",
        error: "Active license key is required to translate.",
      });
      return;
    }

    const store = readStore();
    const license = store.licenses[key];
    if (!license) {
      res.status(401).json({
        code: "KEY_NOT_FOUND",
        error: "License key is no longer valid.",
      });
      return;
    }
    if (applyAutoExpiryToRecord(license)) {
      writeStore(store);
    }
    if (license.status !== "ACTIVE") {
      res.status(403).json({
        code: "LICENSE_EXPIRED",
        companyName: license.companyName,
        expiryDate: license.expiryDate,
        daysRemaining: getDaysRemaining(license.expiryDate),
        error: "Subscription is paused or expired. Please renew to continue.",
      });
      return;
    }

    const text = sanitizeText(req.body?.text, 1200);
    const sourceLang = getLanguageByCode(String(req.body?.sourceLang || ""));
    const targetLang = getLanguageByCode(String(req.body?.targetLang || ""));

    if (!text) {
      res.status(400).json({ error: "Please speak or enter text to translate." });
      return;
    }
    if (!sourceLang || !targetLang) {
      res.status(400).json({ error: "Unsupported language selected." });
      return;
    }

    if (sourceLang.code === targetLang.code) {
      res.json({
        translatedText: text,
        sourceLang: sourceLang.code,
        targetLang: targetLang.code,
        companyName: license.companyName,
        licenseStatus: license.status,
      });
      return;
    }

    try {
      assertGeminiKey();

      const cacheKey = getTranslateCacheKey(sourceLang.code, targetLang.code, text);
      const cached = getCachedTranslation(cacheKey);
      if (cached) {
        res.json({
          translatedText: cached,
          sourceLang: sourceLang.code,
          targetLang: targetLang.code,
          companyName: license.companyName,
          licenseStatus: license.status,
          cached: true,
        });
        return;
      }

      const prompt = `Translate ${sourceLang.name} to ${targetLang.name}. Output only the translation:\n${text}`;

      let translatedText = "";
      let lastError: unknown = null;
      for (let attempt = 1; attempt <= TRANSLATE_MAX_ATTEMPTS; attempt++) {
        try {
          const interaction = await withTimeout(
            sharedAi.interactions.create({
              model: "gemini-3.5-flash-lite",
              input: prompt,
              generation_config: {
                thinking_level: "minimal",
                max_output_tokens: 120,
              },
              store: false,
            }),
            TRANSLATE_TIMEOUT_MS,
            "TRANSLATE"
          );
          translatedText = (interaction.output_text ?? "").trim();
          if (translatedText) {
            lastError = null;
            break;
          }
          lastError = new Error("EMPTY_TRANSLATION");
        } catch (attemptErr: unknown) {
          lastError = attemptErr;
          const msg =
            attemptErr instanceof Error ? attemptErr.message : String(attemptErr);
          if (
            msg.includes("PERMISSION_DENIED") ||
            msg.includes("API_KEY_INVALID") ||
            msg.includes("RESOURCE_EXHAUSTED") ||
            msg.includes("403") ||
            msg.includes("429")
          ) {
            throw attemptErr;
          }
          if (attempt < TRANSLATE_MAX_ATTEMPTS) {
            console.warn(`[translate] attempt ${attempt} failed (${msg}), retrying immediately...`);
          }
        }
      }

      if (!translatedText) {
        if (lastError) throw lastError;
        res.status(502).json({
          error: "Translation service returned an empty result. Please try again.",
        });
        return;
      }

      setCachedTranslation(cacheKey, translatedText);

      res.json({
        translatedText,
        sourceLang: sourceLang.code,
        targetLang: targetLang.code,
        companyName: license.companyName,
        licenseStatus: license.status,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === "GEMINI_API_KEY_MISSING") {
        res.status(500).json({
          error: "Translation service is not configured yet. Please check Settings > Secrets.",
        });
        return;
      }
      if (message.includes("TRANSLATE_TIMEOUT")) {
        res.status(504).json({
          error: "Translation timed out. Please speak again.",
        });
        return;
      }
      if (message.includes("PERMISSION_DENIED") || message.includes("API_KEY_INVALID") || message.includes("403")) {
        res.status(502).json({
          error: "Translation API key error. Please check GEMINI_API_KEY in Settings > Secrets.",
        });
        return;
      }
      if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
        res.status(429).json({
          error: "Translation service quota reached. Please try again shortly.",
        });
        return;
      }
      console.error("[translate] error:", message);
      res.status(502).json({
        error: "Unable to complete translation right now. Please check your connection and try again.",
      });
    }
  });

  // 4b. Reliable 10-language MP3 audio proxy endpoint (requires ACTIVE license)
  app.post("/api/tts", async (req, res) => {
    const headerKey =
      typeof req.headers["x-license-key"] === "string"
        ? req.headers["x-license-key"]
        : "";
    const key = normalizeLicenseKey(headerKey || req.body?.licenseKey);
    if (!key) {
      res.status(401).json({
        code: "LICENSE_REQUIRED",
        error: "Active license key is required for voice playback.",
      });
      return;
    }

    const store = readStore();
    const license = store.licenses[key];
    if (!license) {
      res.status(401).json({
        code: "KEY_NOT_FOUND",
        error: "License key is no longer valid.",
      });
      return;
    }
    if (applyAutoExpiryToRecord(license)) {
      writeStore(store);
    }
    if (license.status !== "ACTIVE") {
      res.status(403).json({
        code: "LICENSE_EXPIRED",
        companyName: license.companyName,
        expiryDate: license.expiryDate,
        daysRemaining: getDaysRemaining(license.expiryDate),
        error: "Subscription is paused or expired. Please renew to continue.",
      });
      return;
    }

    const text = sanitizeText(req.body?.text, 1000);
    const language = getLanguageByCode(String(req.body?.language || ""));
    const tlCode = language ? ALLOWED_TTS_CODES[language.code] : undefined;

    if (!text) {
      res.status(400).json({ error: "Text is required for voice playback." });
      return;
    }
    if (!language || !tlCode) {
      res.status(400).json({ error: "Unsupported language selected." });
      return;
    }

    const cacheKey = `${tlCode}:${text.replace(/\s+/g, " ").trim()}`;
    const cachedAudio = getCachedTts(cacheKey);
    if (cachedAudio) {
      res.json({
        audioBase64: cachedAudio,
        mimeType: "audio/mpeg",
        language: language.code,
      });
      return;
    }

    const chunks = splitTextForTts(text, 175);
    if (!chunks.length) {
      res.status(400).json({ error: "Text is required for voice playback." });
      return;
    }

    try {
      const mp3Parts: Buffer[] = [];
      for (const chunk of chunks) {
        const ttsUrl = new URL("https://translate.google.com/translate_tts");
        ttsUrl.searchParams.set("ie", "UTF-8");
        ttsUrl.searchParams.set("client", "tw-ob");
        ttsUrl.searchParams.set("tl", tlCode);
        ttsUrl.searchParams.set("q", chunk);

        const upstream = await fetch(ttsUrl.toString(), {
          method: "GET",
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
            Referer: "https://translate.google.com/",
          },
          signal: AbortSignal.timeout(8000),
        });

        const contentType = upstream.headers.get("content-type") || "";
        if (!upstream.ok || !contentType.includes("audio")) {
          throw new Error(`TTS_UPSTREAM_${upstream.status}`);
        }

        const chunkBuffer = Buffer.from(await upstream.arrayBuffer());
        if (chunkBuffer.length > 0) {
          mp3Parts.push(chunkBuffer);
        }
      }

      const combinedMp3 = Buffer.concat(mp3Parts);
      if (!combinedMp3.length) {
        res.status(502).json({
          error: "Voice stream returned empty audio. Please try again.",
        });
        return;
      }

      const audioBase64 = combinedMp3.toString("base64");
      setCachedTts(cacheKey, audioBase64);

      res.json({
        audioBase64,
        mimeType: "audio/mpeg",
        language: language.code,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[tts] proxy error:", message);
      res.status(502).json({
        error: "Unable to load voice audio right now. Please try again.",
      });
    }
  });

  // 4c. Public zero-cost Free Text Translator endpoint (no license key / zero Gemini quota)
  app.post("/api/free-translate", async (req, res) => {
    const text = sanitizeText(req.body?.text, 2000);
    const rawSource = String(req.body?.sourceLang || "auto").trim();
    const rawTarget = String(req.body?.targetLang || "").trim();

    if (!text) {
      res.status(400).json({ error: "Please enter text to translate." });
      return;
    }

    const isAuto = rawSource === "auto";
    const sourceOption = isAuto ? null : getFreeLanguageByCode(rawSource);
    const targetOption = getFreeLanguageByCode(rawTarget);

    if (!isAuto && !sourceOption) {
      res.status(400).json({ error: "Unsupported source language selected." });
      return;
    }
    if (!targetOption) {
      res.status(400).json({ error: "Unsupported target language selected." });
      return;
    }

    const sl = isAuto ? "auto" : sourceOption!.code;
    const tl = targetOption.code;

    if (!isAuto && sl === tl) {
      res.json({
        translatedText: text,
        sourceLang: sl,
        targetLang: tl,
        detectedLang: sl,
      });
      return;
    }

    const cacheKey = `free:${sl}:${tl}:${text.trim().toLowerCase()}`;
    const cached = getCachedTranslation(cacheKey);
    if (cached) {
      res.json({
        translatedText: cached,
        sourceLang: sl,
        targetLang: tl,
        cached: true,
      });
      return;
    }

    try {
      const translateUrl = new URL(
        "https://translate.googleapis.com/translate_a/single"
      );
      translateUrl.searchParams.set("client", "gtx");
      translateUrl.searchParams.set("sl", sl);
      translateUrl.searchParams.set("tl", tl);
      translateUrl.searchParams.set("dt", "t");
      translateUrl.searchParams.set("q", text);

      const upstream = await fetch(translateUrl.toString(), {
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!upstream.ok) {
        throw new Error(`FREE_TRANSLATE_UPSTREAM_${upstream.status}`);
      }

      const data = (await upstream.json()) as unknown[];
      const segments = Array.isArray(data?.[0]) ? (data[0] as unknown[]) : [];
      const translatedText = segments
        .map((seg) =>
          Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""
        )
        .join("")
        .trim();

      if (!translatedText) {
        res.status(502).json({
          error: "Translation returned empty text. Please try again.",
        });
        return;
      }

      const rawDetected =
        typeof data?.[2] === "string" ? data[2] : isAuto ? "" : sl;
      const detectedLang = rawDetected === "iw" ? "he" : rawDetected;

      setCachedTranslation(cacheKey, translatedText);

      res.json({
        translatedText,
        sourceLang: sl,
        targetLang: tl,
        detectedLang: detectedLang || null,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[free-translate] error:", message);
      const isRateLimited = message.includes("429");
      res.status(isRateLimited ? 429 : 502).json({
        error: isRateLimited
          ? "The free translation endpoint is temporarily rate-limiting this server IP. Please try again on your mobile or desktop browser directly."
          : "Unable to translate right now. Please try again in a moment.",
      });
    }
  });

  // 4d. Public zero-cost MP3 TTS proxy for all 37+ Free Text Translator languages
  app.post("/api/free-tts", async (req, res) => {
    const text = sanitizeText(req.body?.text, 1000);
    const language = getFreeLanguageByCode(String(req.body?.language || ""));
    const tlCode = language?.ttsCode;

    if (!text) {
      res.status(400).json({ error: "Text is required for voice playback." });
      return;
    }
    if (!language || !tlCode) {
      res.status(400).json({ error: "Unsupported language selected." });
      return;
    }

    const cacheKey = `${tlCode}:${text.replace(/\s+/g, " ").trim()}`;
    const cachedAudio = getCachedTts(cacheKey);
    if (cachedAudio) {
      res.json({
        audioBase64: cachedAudio,
        mimeType: "audio/mpeg",
        language: language.code,
      });
      return;
    }

    const chunks = splitTextForTts(text, 175);
    if (!chunks.length) {
      res.status(400).json({ error: "Text is required for voice playback." });
      return;
    }

    try {
      const mp3Parts: Buffer[] = [];
      for (const chunk of chunks) {
        const ttsUrl = new URL("https://translate.google.com/translate_tts");
        ttsUrl.searchParams.set("ie", "UTF-8");
        ttsUrl.searchParams.set("client", "tw-ob");
        ttsUrl.searchParams.set("tl", tlCode);
        ttsUrl.searchParams.set("q", chunk);

        const upstream = await fetch(ttsUrl.toString(), {
          method: "GET",
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
            Referer: "https://translate.google.com/",
          },
          signal: AbortSignal.timeout(8000),
        });

        const contentType = upstream.headers.get("content-type") || "";
        if (!upstream.ok || !contentType.includes("audio")) {
          throw new Error(`FREE_TTS_UPSTREAM_${upstream.status}`);
        }

        const chunkBuffer = Buffer.from(await upstream.arrayBuffer());
        if (chunkBuffer.length > 0) {
          mp3Parts.push(chunkBuffer);
        }
      }

      const combinedMp3 = Buffer.concat(mp3Parts);
      if (!combinedMp3.length) {
        res.status(502).json({
          error: "Voice stream returned empty audio. Please try again.",
        });
        return;
      }

      const audioBase64 = combinedMp3.toString("base64");
      setCachedTts(cacheKey, audioBase64);

      res.json({
        audioBase64,
        mimeType: "audio/mpeg",
        language: language.code,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[free-tts] proxy error:", message);
      res.status(502).json({
        error: "Unable to load voice audio for this language right now.",
      });
    }
  });

  // 5. Hidden Master Admin Panel endpoints
  app.post("/api/admin/login", (req, res) => {
    const ip = req.ip || "unknown";
    if (!checkPinRateLimit(ip)) {
      res.status(429).json({
        error: "Too many failed PIN attempts. Please wait a few minutes.",
      });
      return;
    }

    const pin = typeof req.body?.pin === "string" ? req.body.pin : "";
    if (!pin || !verifyAdminPin(pin)) {
      recordFailedPin(ip);
      res.status(401).json({ error: "Incorrect Admin PIN." });
      return;
    }

    clearPinAttempts(ip);
    pruneExpiredSessions();
    const token = crypto.randomBytes(32).toString("hex");
    adminSessions.set(token, Date.now() + ADMIN_SESSION_TTL_MS);

    res.json({ ok: true, token });
  });

  app.post("/api/admin/logout", (req, res) => {
    const header = req.headers.authorization || "";
    const match = header.match(/^Bearer\s+([a-f0-9]{64})$/i);
    if (match) {
      adminSessions.delete(match[1]);
    }
    res.json({ ok: true });
  });

  app.get("/api/admin/state", requireAdminAuth, (_req, res) => {
    const store = readStore();
    applyAutoExpiryToStore(store);
    const licenses = Object.values(store.licenses)
      .map((lic) => ({
        ...lic,
        daysRemaining: getDaysRemaining(lic.expiryDate),
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({
      licenses,
      onboarding: store.onboarding,
      today: getTodayDateString(),
    });
  });

  app.post("/api/admin/licenses", requireAdminAuth, (req, res) => {
    const requestedKey = normalizeLicenseKey(req.body?.key);
    const key =
      requestedKey ||
      `NVX-${crypto.randomBytes(2).toString("hex").toUpperCase()}-${crypto
        .randomBytes(2)
        .toString("hex")
        .toUpperCase()}`;
    const companyName = sanitizeText(req.body?.companyName, 120);
    const requestedExpiry = req.body?.expiryDate;
    const expiryDate = isValidDateString(requestedExpiry)
      ? requestedExpiry.trim()
      : defaultExpiryDate();
    let status: LicenseStatus =
      req.body?.status === "EXPIRED" ? "EXPIRED" : "ACTIVE";
    if (status === "ACTIVE" && isExpiryDatePassed(expiryDate)) {
      status = "EXPIRED";
    }
    const notes = sanitizeText(req.body?.notes, 200);
    const onboardingId = sanitizeText(req.body?.onboardingId, 40);

    if (key.length < 4 || key.length > 48) {
      res.status(400).json({
        error: "License Key must be between 4 and 48 characters (letters, numbers, hyphens).",
      });
      return;
    }
    if (!companyName || companyName.length < 2) {
      res.status(400).json({ error: "Please enter a Client Company Name." });
      return;
    }

    const store = readStore();
    if (store.licenses[key]) {
      res.status(409).json({
        error: `License Key "${key}" already exists.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const record: LicenseRecord = {
      key,
      companyName,
      status,
      expiryDate,
      createdAt: now,
      updatedAt: now,
      ...(notes ? { notes } : {}),
    };
    store.licenses[key] = record;

    if (onboardingId) {
      const target = store.onboarding.find((o) => o.id === onboardingId);
      if (target) {
        target.issuedLicenseKey = key;
      }
    }

    writeStore(store);
    res.status(201).json({
      ok: true,
      license: {
        ...record,
        daysRemaining: getDaysRemaining(record.expiryDate),
      },
    });
  });

  app.patch("/api/admin/licenses/:key", requireAdminAuth, (req, res) => {
    const key = normalizeLicenseKey(req.params.key);
    const store = readStore();
    const existing = store.licenses[key];
    if (!existing) {
      res.status(404).json({ error: "License Key not found." });
      return;
    }

    if (typeof req.body?.companyName === "string") {
      const companyName = sanitizeText(req.body.companyName, 120);
      if (companyName.length < 2) {
        res.status(400).json({ error: "Company Name must be at least 2 characters." });
        return;
      }
      existing.companyName = companyName;
    }

    if (typeof req.body?.expiryDate === "string" && req.body.expiryDate.trim()) {
      if (!isValidDateString(req.body.expiryDate)) {
        res.status(400).json({ error: "Expiry Date must be a valid YYYY-MM-DD date." });
        return;
      }
      existing.expiryDate = req.body.expiryDate.trim();
    }

    if (req.body?.status === "ACTIVE" || req.body?.status === "EXPIRED") {
      existing.status = req.body.status;
      // If manually re-activating a key whose expiry date has passed, extend 30 days automatically
      if (existing.status === "ACTIVE" && isExpiryDatePassed(existing.expiryDate)) {
        existing.expiryDate = defaultExpiryDate();
      }
    }

    // Enforce auto-expiry if admin explicitly changed expiryDate to a past date
    if (existing.status === "ACTIVE" && isExpiryDatePassed(existing.expiryDate)) {
      existing.status = "EXPIRED";
    }

    if (typeof req.body?.notes === "string") {
      existing.notes = sanitizeText(req.body.notes, 200);
    }

    existing.updatedAt = new Date().toISOString();
    writeStore(store);
    res.json({
      ok: true,
      license: {
        ...existing,
        daysRemaining: getDaysRemaining(existing.expiryDate),
      },
    });
  });

  app.post("/api/admin/licenses/:key/renew", requireAdminAuth, (req, res) => {
    const key = normalizeLicenseKey(req.params.key);
    const store = readStore();
    const existing = store.licenses[key];
    if (!existing) {
      res.status(404).json({ error: "License Key not found." });
      return;
    }

    const daysToAdd = 30;
    const today = getTodayDateString();
    const baseDate =
      isValidDateString(existing.expiryDate) && existing.expiryDate >= today
        ? existing.expiryDate
        : today;

    existing.expiryDate = addDaysToDateString(baseDate, daysToAdd);
    existing.status = "ACTIVE";
    existing.updatedAt = new Date().toISOString();
    writeStore(store);

    res.json({
      ok: true,
      license: {
        ...existing,
        daysRemaining: getDaysRemaining(existing.expiryDate),
      },
    });
  });

  app.delete("/api/admin/licenses/:key", requireAdminAuth, (req, res) => {
    const key = normalizeLicenseKey(req.params.key);
    const store = readStore();
    if (!store.licenses[key]) {
      res.status(404).json({ error: "License Key not found." });
      return;
    }
    delete store.licenses[key];
    writeStore(store);
    res.json({ ok: true, deletedKey: key });
  });

  // Return 404 JSON for unknown API routes
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  // Mount Vite middlewares in dev, static dist in production
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(distPath, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Nivyorix Live Voice Translator server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
