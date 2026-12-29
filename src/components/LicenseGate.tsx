import React, { useState } from "react";
import {
  KeyRound,
  FileCheck2,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Globe2,
  ShieldCheck,
  Building2,
  User,
  Mail,
  Phone,
  Lock,
} from "lucide-react";
import { BrandMark, AppFooter } from "./BrandMark";
import { PWAInstallButton } from "./PWAInstallButton";
import {
  FreeTextTranslatorToggle,
  FreeTextTranslatorPanel,
} from "./FreeTextTranslator";
import type { ActiveLicense } from "../types";
import { SUPPORTED_LANGUAGES } from "../shared/languages";

interface LicenseGateProps {
  onVerified: (license: ActiveLicense) => void;
  onExpired: (license: ActiveLicense) => void;
  onOpenAdmin: () => void;
  onNetworkError: () => void;
  freeTranslatorOpen: boolean;
  onToggleFreeTranslator: () => void;
}

type GateTab = "license" | "onboarding";

interface OnboardingReceipt {
  agreementId: string;
  companyName: string;
  submittedAt: string;
}

export function LicenseGate({
  onVerified,
  onExpired,
  onOpenAdmin,
  onNetworkError,
  freeTranslatorOpen,
  onToggleFreeTranslator,
}: LicenseGateProps) {
  const [activeTab, setActiveTab] = useState<GateTab>("license");

  // License Login State
  const [licenseKey, setLicenseKey] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [licenseError, setLicenseError] = useState<string | null>(null);

  // Onboarding Agreement State
  const [companyName, setCompanyName] = useState("");
  const [authorizedPerson, setAuthorizedPerson] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [agreedBilling, setAgreedBilling] = useState(false);
  const [agreedAutoPause, setAgreedAutoPause] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<OnboardingReceipt | null>(null);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const phoneValid = whatsapp.replace(/\D/g, "").length >= 7;
  const canProceedOnboarding =
    companyName.trim().length >= 2 &&
    authorizedPerson.trim().length >= 2 &&
    emailValid &&
    phoneValid &&
    agreedBilling &&
    agreedAutoPause &&
    !submitting;

  async function handleVerifyLicense(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = licenseKey.trim();
    if (!trimmed) {
      setLicenseError("Please enter your assigned License Key.");
      return;
    }

    setVerifying(true);
    setLicenseError(null);

    try {
      const response = await fetch("/api/license/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ licenseKey: trimmed }),
      });

      const data = await response.json();
      if (!response.ok || !data.valid) {
        setLicenseError(
          data.error ||
            "License Key not recognized. Please verify your key or complete onboarding."
        );
        return;
      }

      const license: ActiveLicense = {
        key: data.key,
        companyName: data.companyName,
        status: data.status,
        expiryDate: data.expiryDate,
        daysRemaining: data.daysRemaining,
        updatedAt: data.updatedAt,
      };

      if (license.status === "EXPIRED") {
        onExpired(license);
      } else {
        onVerified(license);
      }
    } catch {
      onNetworkError();
      setLicenseError(
        "Unable to reach the licensing server. Please verify your internet connection."
      );
    } finally {
      setVerifying(false);
    }
  }

  async function handleSubmitOnboarding(e: React.FormEvent) {
    e.preventDefault();
    if (!canProceedOnboarding) return;

    setSubmitting(true);
    setOnboardingError(null);

    try {
      const response = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyName.trim(),
          authorizedPerson: authorizedPerson.trim(),
          email: email.trim(),
          whatsapp: whatsapp.trim(),
          agreedBilling,
          agreedAutoPause,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setOnboardingError(
          data.error || "Unable to submit agreement. Please review your details."
        );
        return;
      }

      setReceipt({
        agreementId: data.agreementId,
        companyName: data.companyName,
        submittedAt: data.submittedAt,
      });
    } catch {
      onNetworkError();
      setOnboardingError(
        "Connection lost while submitting your agreement. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function resetOnboardingForm() {
    setReceipt(null);
    setCompanyName("");
    setAuthorizedPerson("");
    setEmail("");
    setWhatsapp("");
    setAgreedBilling(false);
    setAgreedAutoPause(false);
    setOnboardingError(null);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f7fb]">
      {/* Minimal clean top bar */}
      <header className="w-full bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark className="h-9 w-9" />
            <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
              Nivyorix Live Voice Translator
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <FreeTextTranslatorToggle
              enabled={freeTranslatorOpen}
              onToggle={onToggleFreeTranslator}
            />
            <PWAInstallButton variant="header" />
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-14 flex flex-col justify-center gap-6">
        {freeTranslatorOpen && (
          <FreeTextTranslatorPanel onClose={onToggleFreeTranslator} />
        )}
        <PWAInstallButton variant="banner" />
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start lg:items-center">
          {/* Left column: Clear product context */}
          <div className="lg:col-span-5 space-y-6">
            <div>
              <p className="text-xs font-semibold text-medical-600 tracking-wide mb-2">
                Clinics, Pharmacies & Retail Desks
              </p>
              <h1
                className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-tight"
                style={{ textWrap: "balance" }}
              >
                Instant voice translation across 10 languages
              </h1>
              <p className="mt-3 text-[15px] sm:text-base text-slate-600 leading-relaxed max-w-xl">
                Built for frontline reception teams, medical counters, and
                customer-facing businesses requiring clear two-way speech
                translation and live license verification.
              </p>
            </div>

            <div className="pt-5 border-t border-slate-200 space-y-4">
              <div className="flex items-start gap-3">
                <Globe2 className="w-5 h-5 text-medical-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Supported Languages
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                    {SUPPORTED_LANGUAGES.map((l) => l.name).join(" · ")}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-medical-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Online Subscription Verification
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                    Active internet connectivity ensures continuous translation
                    availability and immediate license protection.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right column: License Key Lock / Onboarding Agreement */}
          <div className="lg:col-span-7 w-full">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Segmented interactive tabs */}
              <div
                className="grid grid-cols-2 border-b border-slate-200 bg-slate-50/70"
                role="tablist"
                aria-label="Access options"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "license"}
                  onClick={() => setActiveTab("license")}
                  className={`min-h-[54px] px-3 sm:px-5 py-3 text-sm font-semibold flex items-center justify-center gap-2 transition-colors border-b-2 whitespace-nowrap ${
                    activeTab === "license"
                      ? "bg-white text-medical-600 border-medical-600"
                      : "text-slate-600 border-transparent hover:text-slate-900 hover:bg-slate-100/70"
                  }`}
                >
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>License Access</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "onboarding"}
                  onClick={() => setActiveTab("onboarding")}
                  className={`min-h-[54px] px-3 sm:px-5 py-3 text-sm font-semibold flex items-center justify-center gap-2 transition-colors border-b-2 ${
                    activeTab === "onboarding"
                      ? "bg-white text-medical-600 border-medical-600"
                      : "text-slate-600 border-transparent hover:text-slate-900 hover:bg-slate-100/70"
                  }`}
                >
                  <FileCheck2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    <span className="hidden sm:inline">
                      New Business Onboarding / Agreement
                    </span>
                    <span className="sm:hidden">New Business</span>
                  </span>
                </button>
              </div>

              <div className="p-6 sm:p-8">
                {activeTab === "license" ? (
                  <form onSubmit={handleVerifyLicense} className="space-y-5">
                    <div>
                      <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                        Enter License Key
                      </h2>
                      <p className="mt-1.5 text-sm text-slate-600">
                        Enter the active subscription key issued to your
                        business to unlock the live voice translator.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="license-key-input"
                        className="block text-sm font-semibold text-slate-800 mb-2"
                      >
                        License Key
                      </label>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="license-key-input"
                          type="text"
                          autoComplete="off"
                          spellCheck={false}
                          value={licenseKey}
                          onChange={(e) => {
                            setLicenseKey(e.target.value.toUpperCase());
                            if (licenseError) setLicenseError(null);
                          }}
                          placeholder="Enter your license key"
                          className="w-full min-h-[52px] pl-10 pr-4 py-3 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono text-base tracking-wider placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15 transition"
                        />
                      </div>
                    </div>

                    {licenseError && (
                      <div
                        className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
                        role="alert"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                        <span>{licenseError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={verifying || !licenseKey.trim()}
                      className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-medical-600 hover:bg-medical-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-semibold text-base flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-medical-600"
                    >
                      <span>
                        {verifying ? "Verifying License..." : "Unlock Translator"}
                      </span>
                      {!verifying && <ArrowRight className="w-4 h-4" />}
                    </button>

                    <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                      <span className="text-slate-500">
                        Need a subscription for your clinic or store?
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab("onboarding")}
                        className="text-medical-600 hover:text-medical-700 font-semibold text-left sm:text-right whitespace-nowrap"
                      >
                        Start onboarding
                      </button>
                    </div>
                  </form>
                ) : receipt ? (
                  <div className="py-4 space-y-5">
                    <div className="w-12 h-12 rounded-2xl bg-medical-50 text-medical-600 flex items-center justify-center">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                        Agreement Accepted
                      </h2>
                      <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                        Thank you,{" "}
                        <span className="font-semibold text-slate-900">
                          {receipt.companyName}
                        </span>
                        . Your mandatory service agreement has been recorded
                        with Nivyorix AI Solutions. Please complete your monthly
                        subscription payment with your Nivyorix representative
                        to receive your active License Key.
                      </p>
                    </div>

                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-500">Reference ID</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {receipt.agreementId}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-500">Recorded At</span>
                        <span className="text-slate-800 tabular-nums">
                          {new Date(receipt.submittedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-500">Billing Consent</span>
                        <span className="font-medium text-emerald-700">
                          Confirmed
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          resetOnboardingForm();
                          setActiveTab("license");
                        }}
                        className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-medical-600 hover:bg-medical-700 text-white font-semibold text-sm transition-colors"
                      >
                        Go to License Access
                      </button>
                      <button
                        type="button"
                        onClick={resetOnboardingForm}
                        className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm transition-colors"
                      >
                        Register Another Business
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitOnboarding} className="space-y-4">
                    <div>
                      <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                        New Business Onboarding / Agreement
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Complete your business details and accept both mandatory
                        billing terms to proceed to payment setup.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="onboard-company"
                          className="block text-sm font-semibold text-slate-800 mb-1.5"
                        >
                          Company Name
                        </label>
                        <div className="relative">
                          <Building2
                            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="onboard-company"
                            type="text"
                            required
                            value={companyName}
                            onChange={(e) => setCompanyName(e.target.value)}
                            placeholder="e.g. City Care Clinic"
                            className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm placeholder:text-slate-400 focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="onboard-person"
                          className="block text-sm font-semibold text-slate-800 mb-1.5"
                        >
                          Authorized Person Name
                        </label>
                        <div className="relative">
                          <User
                            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="onboard-person"
                            type="text"
                            required
                            value={authorizedPerson}
                            onChange={(e) => setAuthorizedPerson(e.target.value)}
                            placeholder="Full name"
                            className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm placeholder:text-slate-400 focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="onboard-email"
                          className="block text-sm font-semibold text-slate-800 mb-1.5"
                        >
                          Email
                        </label>
                        <div className="relative">
                          <Mail
                            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="onboard-email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@company.com"
                            className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm placeholder:text-slate-400 focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="onboard-whatsapp"
                          className="block text-sm font-semibold text-slate-800 mb-1.5"
                        >
                          WhatsApp Number
                        </label>
                        <div className="relative">
                          <Phone
                            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="onboard-whatsapp"
                            type="tel"
                            required
                            value={whatsapp}
                            onChange={(e) => setWhatsapp(e.target.value)}
                            placeholder="+971 50 000 0000"
                            className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm placeholder:text-slate-400 focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Mandatory Checkboxes */}
                    <div className="pt-2 space-y-3">
                      <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={agreedBilling}
                          onChange={(e) => setAgreedBilling(e.target.checked)}
                          className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-medical-600 accent-[#0266c8] cursor-pointer"
                        />
                        <span className="text-sm text-slate-700 leading-snug">
                          I agree to automatic monthly subscription billing for
                          Nivyorix AI Solutions service charges.
                        </span>
                      </label>

                      <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={agreedAutoPause}
                          onChange={(e) => setAgreedAutoPause(e.target.checked)}
                          className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-medical-600 accent-[#0266c8] cursor-pointer"
                        />
                        <span className="text-sm text-slate-700 leading-snug">
                          I understand that access to this AI tool will be
                          automatically paused if monthly payment fails.
                        </span>
                      </label>
                    </div>

                    {onboardingError && (
                      <div
                        className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
                        role="alert"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                        <span>{onboardingError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={!canProceedOnboarding}
                      className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-medical-600 hover:bg-medical-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-medical-600"
                    >
                      <span>
                        {submitting
                          ? "Submitting Agreement..."
                          : "Accept Agreement & Proceed to Payment"}
                      </span>
                      {!submitting && <ArrowRight className="w-4 h-4 shrink-0" />}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <AppFooter onOpenAdmin={onOpenAdmin} />
    </div>
  );
}
