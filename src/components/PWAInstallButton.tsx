import React, { useState, useEffect } from "react";
import { Download, Smartphone, Monitor, Share2, PlusSquare, MoreVertical, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  variant?: "header" | "banner";
}

type GuideTab = "ios" | "desktop";

export function PWAInstallButton({ variant = "header" }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [guideTab, setGuideTab] = useState<GuideTab>("desktop");

  useEffect(() => {
    setGuideTab(isIOS ? "ios" : "desktop");
  }, [isIOS]);

  // Hide completely when already running as an installed standalone app
  if (isInstalled) {
    return null;
  }

  async function handleInstallClick() {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        return;
      }
      return;
    }
    setGuideTab(isIOS ? "ios" : "desktop");
    setShowGuide(true);
  }

  const guideModal = showGuide ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      onClick={() => setShowGuide(false)}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/icon.svg"
              alt="Nivyorix AI"
              className="w-11 h-11 rounded-xl shadow-xs shrink-0"
            />
            <div>
              <h3
                id="pwa-install-guide-title"
                className="text-base font-bold text-slate-900 leading-tight"
              >
                How to Add to Home Screen / Desktop
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Launch with zero browser address bar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Close install instructions"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Platform tabs */}
        <div
          className="grid grid-cols-2 border-b border-slate-200 bg-slate-50"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={guideTab === "ios"}
            onClick={() => setGuideTab("ios")}
            className={`min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              guideTab === "ios"
                ? "bg-white text-[#0284c7] border-[#0284c7]"
                : "text-slate-600 border-transparent hover:text-slate-900"
            }`}
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>iPhone / Safari</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={guideTab === "desktop"}
            onClick={() => setGuideTab("desktop")}
            className={`min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              guideTab === "desktop"
                ? "bg-white text-[#0284c7] border-[#0284c7]"
                : "text-slate-600 border-transparent hover:text-slate-900"
            }`}
          >
            <Monitor className="w-4 h-4 shrink-0" />
            <span>Windows / Chrome</span>
          </button>
        </div>

        <div className="p-6 space-y-4">
          {guideTab === "ios" ? (
            <ol className="space-y-3.5 text-sm text-slate-700">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-sky-100 text-[#0284c7] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    Tap the Share button in Safari
                    <Share2 className="w-4 h-4 text-[#0284c7] inline shrink-0" />
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Look for the square icon with an upward arrow at the bottom
                    or top toolbar of Safari on your iPhone or iPad.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-sky-100 text-[#0284c7] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    Tap &ldquo;Add to Home Screen&rdquo;
                    <PlusSquare className="w-4 h-4 text-[#0284c7] inline shrink-0" />
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Scroll down in the menu, select{" "}
                    <span className="font-semibold text-slate-800">
                      Add to Home Screen
                    </span>
                    , then tap{" "}
                    <span className="font-semibold text-slate-800">Add</span>.
                  </p>
                </div>
              </li>
            </ol>
          ) : (
            <ol className="space-y-3.5 text-sm text-slate-700">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-sky-100 text-[#0284c7] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    Open the browser menu
                    <MoreVertical className="w-4 h-4 text-[#0284c7] inline shrink-0" />
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    In Google Chrome or Edge, click the{" "}
                    <span className="font-semibold text-slate-800">
                      Install icon
                    </span>{" "}
                    in the address bar, or open the{" "}
                    <span className="font-semibold text-slate-800">⋮ Menu</span>{" "}
                    at the top right.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-sky-100 text-[#0284c7] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900">
                    Click &ldquo;Install Nivyorix AI&rdquo; or &ldquo;Add to Home screen&rdquo;
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Confirm to place{" "}
                    <span className="font-semibold text-slate-800">
                      Nivyorix AI
                    </span>{" "}
                    on your desktop or Android home screen as a standalone app.
                  </p>
                </div>
              </li>
            </ol>
          )}

          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-sm font-semibold transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (variant === "banner") {
    return (
      <>
        <div className="w-full rounded-2xl border border-sky-200 bg-gradient-to-r from-sky-50 via-white to-sky-50 px-4 py-3.5 sm:px-5 sm:py-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon.svg"
              alt="Nivyorix AI App Icon"
              className="w-10 h-10 rounded-xl shadow-xs shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 leading-snug">
                Install App on Device
              </p>
              <p className="text-xs text-slate-600 leading-snug">
                Add to Android, iPhone, or Desktop for full-screen access with no
                address bar.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Install App on Device</span>
            </button>
          </div>
        </div>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className="min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
        title="Install Nivyorix AI on your phone or computer"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className="hidden md:inline">Install App on Device</span>
        <span className="md:hidden">Install</span>
      </button>
      {guideModal}
    </>
  );
}
