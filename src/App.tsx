import React, { useState, useEffect, useCallback, useRef } from "react";
import { Loader2 } from "lucide-react";
import { LicenseGate } from "./components/LicenseGate";
import { RenewalScreen } from "./components/RenewalScreen";
import { TranslatorWorkspace } from "./components/TranslatorWorkspace";
import { AdminPanel } from "./components/AdminPanel";
import { OfflineLockOverlay } from "./components/OfflineLockOverlay";
import type { ActiveLicense } from "./types";
import { stopSpeaking } from "./lib/speech";

const SESSION_LICENSE_KEY = "nivyorix_active_license_key";

export default function App() {
  const [initializing, setInitializing] = useState(true);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [checkingConnection, setCheckingConnection] = useState(false);

  const [license, setLicense] = useState<ActiveLicense | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [freeTranslatorOpen, setFreeTranslatorOpen] = useState(false);

  const currentLicenseKeyRef = useRef<string | null>(null);
  currentLicenseKeyRef.current = license?.key ?? null;

  const verifyStoredOrCurrentLicense = useCallback(
    async (keyOverride?: string, silent = false) => {
      const targetKey =
        keyOverride ??
        currentLicenseKeyRef.current ??
        (typeof sessionStorage !== "undefined"
          ? sessionStorage.getItem(SESSION_LICENSE_KEY)
          : null);

      if (!targetKey) {
        if (!silent) setCheckingConnection(true);
        try {
          const healthRes = await fetch("/api/health", { cache: "no-store" });
          setIsOnline(healthRes.ok);
        } catch {
          setIsOnline(false);
        } finally {
          setCheckingConnection(false);
          setInitializing(false);
        }
        return;
      }

      if (!silent) setCheckingConnection(true);
      try {
        const response = await fetch("/api/license/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ licenseKey: targetKey }),
        });

        setIsOnline(true);
        const data = await response.json();

        if (!response.ok || !data.valid) {
          stopSpeaking();
          sessionStorage.removeItem(SESSION_LICENSE_KEY);
          setLicense(null);
          return;
        }

        const updated: ActiveLicense = {
          key: data.key,
          companyName: data.companyName,
          status: data.status,
          expiryDate: data.expiryDate,
          daysRemaining: data.daysRemaining,
          updatedAt: data.updatedAt,
        };

        if (updated.status === "EXPIRED") {
          stopSpeaking();
        }
        sessionStorage.setItem(SESSION_LICENSE_KEY, updated.key);
        setLicense(updated);
      } catch {
        setIsOnline(false);
      } finally {
        setCheckingConnection(false);
        setInitializing(false);
      }
    },
    []
  );

  // Initial online + license verification check
  useEffect(() => {
    void verifyStoredOrCurrentLicense();
  }, [verifyStoredOrCurrentLicense]);

  // Listen to browser online/offline transitions
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void verifyStoredOrCurrentLicense(undefined, true);
    };
    const handleOffline = () => {
      stopSpeaking();
      setIsOnline(false);
    };
    const handleFocus = () => {
      void verifyStoredOrCurrentLicense(undefined, true);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("focus", handleFocus);
    };
  }, [verifyStoredOrCurrentLicense]);

  // Periodic live subscription status check every 12 seconds
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (navigator.onLine) {
        void verifyStoredOrCurrentLicense(undefined, true);
      } else {
        setIsOnline(false);
      }
    }, 12000);
    return () => window.clearInterval(interval);
  }, [verifyStoredOrCurrentLicense]);

  function handleVerified(next: ActiveLicense) {
    sessionStorage.setItem(SESSION_LICENSE_KEY, next.key);
    setLicense(next);
  }

  function handleExpiredFromGate(next: ActiveLicense) {
    sessionStorage.setItem(SESSION_LICENSE_KEY, next.key);
    setLicense(next);
  }

  function handleLicenseExpiredRuntime(details?: {
    companyName?: string;
    expiryDate?: string;
    daysRemaining?: number;
  }) {
    stopSpeaking();
    setLicense((prev) =>
      prev
        ? {
            ...prev,
            status: "EXPIRED",
            companyName: details?.companyName || prev.companyName,
            expiryDate: details?.expiryDate || prev.expiryDate,
            daysRemaining:
              typeof details?.daysRemaining === "number"
                ? details.daysRemaining
                : prev.daysRemaining,
          }
        : null
    );
  }

  function handleSignOut() {
    stopSpeaking();
    sessionStorage.removeItem(SESSION_LICENSE_KEY);
    setLicense(null);
  }

  if (initializing) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f4f7fb] gap-3 px-4">
        <Loader2 className="w-7 h-7 animate-spin text-medical-600" />
        <p className="text-sm font-semibold text-slate-600">
          Verifying connection and subscription status...
        </p>
      </div>
    );
  }

  return (
    <>
      {!license ? (
        <LicenseGate
          onVerified={handleVerified}
          onExpired={handleExpiredFromGate}
          onOpenAdmin={() => setAdminOpen(true)}
          onNetworkError={() => setIsOnline(false)}
          freeTranslatorOpen={freeTranslatorOpen}
          onToggleFreeTranslator={() => setFreeTranslatorOpen((v) => !v)}
        />
      ) : license.status === "EXPIRED" ? (
        <RenewalScreen
          license={license}
          checking={checkingConnection}
          onRecheck={() => void verifyStoredOrCurrentLicense(license.key)}
          onSwitchKey={handleSignOut}
          onOpenAdmin={() => setAdminOpen(true)}
        />
      ) : (
        <TranslatorWorkspace
          license={license}
          onLicenseExpired={handleLicenseExpiredRuntime}
          onLicenseRevoked={handleSignOut}
          onSignOut={handleSignOut}
          onOpenAdmin={() => setAdminOpen(true)}
          onNetworkError={() => setIsOnline(false)}
          freeTranslatorOpen={freeTranslatorOpen}
          onToggleFreeTranslator={() => setFreeTranslatorOpen((v) => !v)}
        />
      )}

      <AdminPanel
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        onLicenseMutated={() => void verifyStoredOrCurrentLicense(undefined, true)}
      />

      {!isOnline && (
        <OfflineLockOverlay
          checking={checkingConnection}
          onRetry={() => void verifyStoredOrCurrentLicense()}
        />
      )}
    </>
  );
}
