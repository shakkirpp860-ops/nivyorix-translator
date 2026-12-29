import React from "react";
import { WifiOff, RefreshCw } from "lucide-react";

interface OfflineLockOverlayProps {
  onRetry: () => void;
  checking: boolean;
}

export function OfflineLockOverlay({
  onRetry,
  checking,
}: OfflineLockOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="offline-title"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 sm:p-8 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center mb-5">
          <WifiOff className="w-7 h-7" />
        </div>
        <h2
          id="offline-title"
          className="text-xl font-bold text-slate-900 tracking-tight"
        >
          Internet Connection Required
        </h2>
        <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
          Nivyorix Live Voice Translator is an online-only service so your
          subscription status and translations remain verified in real time.
          Please reconnect to continue.
        </p>
        <button
          type="button"
          onClick={onRetry}
          disabled={checking}
          className="mt-6 w-full min-h-[48px] px-5 py-3 rounded-xl bg-medical-600 hover:bg-medical-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-medical-600"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? "animate-spin" : ""}`} />
          <span>{checking ? "Checking Connection..." : "Retry Connection"}</span>
        </button>
      </div>
    </div>
  );
}
