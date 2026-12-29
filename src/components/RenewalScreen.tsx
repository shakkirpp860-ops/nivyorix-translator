import React from "react";
import { ShieldAlert, RefreshCw, KeyRound } from "lucide-react";
import { BrandMark, AppFooter } from "./BrandMark";
import type { ActiveLicense } from "../types";

interface RenewalScreenProps {
  license: ActiveLicense;
  checking: boolean;
  onRecheck: () => void;
  onSwitchKey: () => void;
  onOpenAdmin: () => void;
}

export function RenewalScreen({
  license,
  checking,
  onRecheck,
  onSwitchKey,
  onOpenAdmin,
}: RenewalScreenProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[#f4f7fb]">
      <header className="w-full bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark className="h-9 w-9" />
            <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
              {license.companyName || "Nivyorix Live Voice Translator"}
            </span>
          </div>
          <span className="text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
            Subscription Paused
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm p-7 sm:p-10 text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-6">
            <ShieldAlert className="w-8 h-8" />
          </div>

          <p className="text-xs font-semibold text-red-700 tracking-wide mb-2">
            License Status: Expired
          </p>
          <h1
            className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight"
            style={{ textWrap: "balance" }}
          >
            Subscription Renewal Required
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
            Access to Nivyorix Live Voice Translator for{" "}
            <span className="font-semibold text-slate-900">
              {license.companyName}
            </span>{" "}
            is currently paused because the monthly license is marked expired.
            Please complete renewal with Nivyorix AI Solutions to restore
            instant translation access.
          </p>

          <div className="mt-6 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">License Key</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {license.key}
              </span>
            </div>
            {license.expiryDate && (
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
                <span className="text-slate-500">Expired On</span>
                <span className="font-semibold text-red-700 tabular-nums">
                  {license.expiryDate}
                </span>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-3">
            <button
              type="button"
              onClick={onRecheck}
              disabled={checking}
              className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-medical-600 hover:bg-medical-700 disabled:opacity-60 text-white font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors"
            >
              <RefreshCw
                className={`w-4 h-4 ${checking ? "animate-spin" : ""}`}
              />
              <span>
                {checking ? "Checking Status..." : "Check Renewal Status"}
              </span>
            </button>
            <button
              type="button"
              onClick={onSwitchKey}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              <span>Use Another License Key</span>
            </button>
          </div>
        </div>
      </main>

      <AppFooter onOpenAdmin={onOpenAdmin} />
    </div>
  );
}
