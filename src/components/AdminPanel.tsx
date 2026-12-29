import React, { useState, useCallback, useEffect } from "react";
import {
  X,
  Lock,
  Plus,
  KeyRound,
  FileText,
  RefreshCw,
  Trash2,
  Check,
  AlertCircle,
  Edit3,
  Power,
  LogOut,
  Shuffle,
  CalendarPlus,
} from "lucide-react";
import type {
  AdminLicenseRecord,
  AdminOnboardingRecord,
  LicenseStatus,
} from "../types";

interface AdminPanelProps {
  open: boolean;
  onClose: () => void;
  onLicenseMutated: () => void;
}

type AdminTab = "licenses" | "agreements";

function generateRandomKey(): string {
  const segment = () =>
    Math.random().toString(36).slice(2, 6).toUpperCase();
  return `NVX-${segment()}-${segment()}`;
}

function getDefaultExpiryDate(): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 30);
  return date.toISOString().slice(0, 10);
}

function getDaysRemainingBadge(record: AdminLicenseRecord): {
  label: string;
  className: string;
} {
  const days = record.daysRemaining;
  if (record.status === "EXPIRED" || days < 0) {
    const overdue = days < 0 ? ` (${Math.abs(days)}d ago)` : "";
    return {
      label: `0 Days Remaining${overdue}`,
      className: "bg-red-50 text-red-700 border-red-200",
    };
  }
  if (days === 0) {
    return {
      label: "Expires Today",
      className: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  if (days <= 7) {
    return {
      label: `${days} ${days === 1 ? "Day" : "Days"} Remaining`,
      className: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  return {
    label: `${days} Days Remaining`,
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
}

export function AdminPanel({
  open,
  onClose,
  onLicenseMutated,
}: AdminPanelProps) {
  // Admin Bearer token kept strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<AdminTab>("licenses");
  const [licenses, setLicenses] = useState<AdminLicenseRecord[]>([]);
  const [onboarding, setOnboarding] = useState<AdminOnboardingRecord[]>([]);
  const [loadingState, setLoadingState] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Create License Form
  const [newKey, setNewKey] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newExpiryDate, setNewExpiryDate] = useState(getDefaultExpiryDate);
  const [newStatus, setNewStatus] = useState<LicenseStatus>("ACTIVE");
  const [newNotes, setNewNotes] = useState("");
  const [linkedOnboardingId, setLinkedOnboardingId] = useState<string | null>(
    null
  );
  const [creating, setCreating] = useState(false);

  // Inline edit Company Name & Expiry Date state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingCompany, setEditingCompany] = useState("");
  const [editingExpiry, setEditingExpiry] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // Inline delete confirm state
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const loadAdminState = useCallback(async (token: string) => {
    setLoadingState(true);
    setActionError(null);
    try {
      const response = await fetch("/api/admin/state", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        setAdminToken(null);
        setLoginError("Admin session expired. Please enter your PIN again.");
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        setActionError(data.error || "Unable to load admin records.");
        return;
      }
      setLicenses(Array.isArray(data.licenses) ? data.licenses : []);
      setOnboarding(Array.isArray(data.onboarding) ? data.onboarding : []);
    } catch {
      setActionError("Network error while loading admin data.");
    } finally {
      setLoadingState(false);
    }
  }, []);

  useEffect(() => {
    if (open && adminToken) {
      void loadAdminState(adminToken);
    }
  }, [open, adminToken, loadAdminState]);

  if (!open) return null;

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pin.trim()) return;
    setLoggingIn(true);
    setLoginError(null);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.token) {
        setLoginError(data.error || "Incorrect Admin PIN.");
        return;
      }
      setPin("");
      setAdminToken(data.token);
    } catch {
      setLoginError("Unable to reach server. Please check connection.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    if (adminToken) {
      try {
        await fetch("/api/admin/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      } catch {
        // Ignore logout network error
      }
    }
    setAdminToken(null);
    setPin("");
    setLoginError(null);
    setActionError(null);
    setActionNotice(null);
  }

  async function handleCreateLicense(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken || !newCompany.trim()) return;
    setCreating(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const response = await fetch("/api/admin/licenses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          key: newKey.trim(),
          companyName: newCompany.trim(),
          expiryDate: newExpiryDate,
          status: newStatus,
          notes: newNotes.trim(),
          onboardingId: linkedOnboardingId || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setActionError(data.error || "Could not create license key.");
        return;
      }
      setActionNotice(
        `Created license key ${data.license.key} for ${data.license.companyName} (expires ${data.license.expiryDate}).`
      );
      setNewKey("");
      setNewCompany("");
      setNewExpiryDate(getDefaultExpiryDate());
      setNewNotes("");
      setNewStatus("ACTIVE");
      setLinkedOnboardingId(null);
      await loadAdminState(adminToken);
      onLicenseMutated();
    } catch {
      setActionError("Network error while creating license key.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus(record: AdminLicenseRecord) {
    if (!adminToken) return;
    const nextStatus: LicenseStatus =
      record.status === "ACTIVE" ? "EXPIRED" : "ACTIVE";
    setSavingKey(record.key);
    setActionError(null);
    setActionNotice(null);
    try {
      const response = await fetch(
        `/api/admin/licenses/${encodeURIComponent(record.key)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const data = await response.json();
      if (!response.ok) {
        setActionError(data.error || "Could not update license status.");
        return;
      }
      setActionNotice(
        `License ${record.key} is now ${data.license.status} (expires ${data.license.expiryDate}).`
      );
      await loadAdminState(adminToken);
      onLicenseMutated();
    } catch {
      setActionError("Network error while updating license status.");
    } finally {
      setSavingKey(null);
    }
  }

  async function handleRenew30Days(record: AdminLicenseRecord) {
    if (!adminToken) return;
    setSavingKey(record.key);
    setActionError(null);
    setActionNotice(null);
    try {
      const response = await fetch(
        `/api/admin/licenses/${encodeURIComponent(record.key)}/renew`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminToken}`,
          },
        }
      );
      const data = await response.json();
      if (!response.ok) {
        setActionError(data.error || "Could not renew license.");
        return;
      }
      setActionNotice(
        `Renewed ${record.key} for +30 days. New expiry: ${data.license.expiryDate} (${data.license.daysRemaining} days remaining).`
      );
      await loadAdminState(adminToken);
      onLicenseMutated();
    } catch {
      setActionError("Network error while renewing license.");
    } finally {
      setSavingKey(null);
    }
  }

  async function handleSaveLicenseEdits(key: string) {
    if (!adminToken || editingCompany.trim().length < 2) return;
    setSavingKey(key);
    setActionError(null);
    setActionNotice(null);
    try {
      const response = await fetch(
        `/api/admin/licenses/${encodeURIComponent(key)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            companyName: editingCompany.trim(),
            expiryDate: editingExpiry,
          }),
        }
      );
      const data = await response.json();
      if (!response.ok) {
        setActionError(data.error || "Could not update license details.");
        return;
      }
      setEditingKey(null);
      setActionNotice(
        `Updated ${key} (${data.license.companyName} · expires ${data.license.expiryDate}).`
      );
      await loadAdminState(adminToken);
      onLicenseMutated();
    } catch {
      setActionError("Network error while updating license details.");
    } finally {
      setSavingKey(null);
    }
  }

  async function handleDeleteLicense(key: string) {
    if (!adminToken) return;
    setSavingKey(key);
    setActionError(null);
    setActionNotice(null);
    try {
      const response = await fetch(
        `/api/admin/licenses/${encodeURIComponent(key)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      const data = await response.json();
      if (!response.ok) {
        setActionError(data.error || "Could not delete license key.");
        return;
      }
      setConfirmDeleteKey(null);
      setActionNotice(`Deleted license key ${key}.`);
      await loadAdminState(adminToken);
      onLicenseMutated();
    } catch {
      setActionError("Network error while deleting license key.");
    } finally {
      setSavingKey(null);
    }
  }

  function handleIssueFromAgreement(record: AdminOnboardingRecord) {
    setTab("licenses");
    setNewKey(generateRandomKey());
    setNewCompany(record.companyName);
    setNewExpiryDate(getDefaultExpiryDate());
    setNewStatus("ACTIVE");
    setNewNotes(`${record.authorizedPerson} · ${record.whatsapp}`);
    setLinkedOnboardingId(record.id);
    setActionNotice(
      `Ready to create license for ${record.companyName} (${record.id}).`
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-panel-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="admin-panel-title"
                className="text-base sm:text-lg font-bold text-slate-900 truncate"
              >
                Master Admin Panel
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Nivyorix License & Client Subscription Control
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {adminToken && (
              <>
                <button
                  type="button"
                  onClick={() => void loadAdminState(adminToken)}
                  disabled={loadingState}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      loadingState ? "animate-spin" : ""
                    }`}
                  />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Admin Panel"
              className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {!adminToken ? (
          <form
            onSubmit={handlePinSubmit}
            className="p-6 sm:p-10 max-w-md mx-auto w-full space-y-5"
          >
            <div className="text-center">
              <h3 className="text-xl font-bold text-slate-900">
                Enter Admin PIN
              </h3>
              <p className="mt-1.5 text-sm text-slate-600">
                Verify your administrator passcode to manage client license keys
                and subscription statuses.
              </p>
            </div>

            <div>
              <label
                htmlFor="admin-pin-input"
                className="block text-sm font-semibold text-slate-800 mb-2"
              >
                Secret Admin PIN
              </label>
              <input
                id="admin-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (loginError) setLoginError(null);
                }}
                placeholder="Enter PIN"
                className="w-full min-h-[52px] px-4 py-3 rounded-xl border border-slate-300 bg-white text-center text-xl font-mono tracking-[0.4em] text-slate-900 placeholder:tracking-normal placeholder:font-sans placeholder:text-sm focus:border-medical-600 focus:outline-none focus:ring-3 focus:ring-medical-600/15"
              />
            </div>

            {loginError && (
              <div
                className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
                role="alert"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn || !pin.trim()}
              className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white font-semibold text-sm transition-colors"
            >
              {loggingIn ? "Verifying..." : "Unlock Admin Panel"}
            </button>
          </form>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Tabs */}
            <div className="px-5 sm:px-6 border-b border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTab("licenses")}
                className={`min-h-[48px] px-4 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
                  tab === "licenses"
                    ? "text-medical-600 border-medical-600"
                    : "text-slate-600 border-transparent hover:text-slate-900"
                }`}
              >
                <KeyRound className="w-4 h-4" />
                <span>License Keys ({licenses.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("agreements")}
                className={`min-h-[48px] px-4 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
                  tab === "agreements"
                    ? "text-medical-600 border-medical-600"
                    : "text-slate-600 border-transparent hover:text-slate-900"
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Onboarding ({onboarding.length})</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {actionError && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{actionError}</span>
                </div>
              )}
              {actionNotice && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-medical-50 border border-medical-200 text-sm text-medical-900">
                  <Check className="w-4 h-4 shrink-0 mt-0.5 text-medical-600" />
                  <span>{actionNotice}</span>
                </div>
              )}

              {tab === "licenses" ? (
                <>
                  {/* Create New License Form */}
                  <form
                    onSubmit={handleCreateLicense}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Create New License Key
                      </h3>
                      {linkedOnboardingId && (
                        <button
                          type="button"
                          onClick={() => setLinkedOnboardingId(null)}
                          className="text-xs text-slate-500 hover:text-slate-800"
                        >
                          Clear link ({linkedOnboardingId})
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label
                          htmlFor="new-license-key"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          License Key (optional)
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            id="new-license-key"
                            type="text"
                            value={newKey}
                            onChange={(e) =>
                              setNewKey(e.target.value.toUpperCase())
                            }
                            placeholder="Auto-generate"
                            className="w-full min-w-0 min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white font-mono text-sm text-slate-900 placeholder:font-sans"
                          />
                          <button
                            type="button"
                            onClick={() => setNewKey(generateRandomKey())}
                            title="Generate random key"
                            className="min-h-[42px] min-w-[42px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"
                          >
                            <Shuffle className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="new-company-name"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Client Company Name
                        </label>
                        <input
                          id="new-company-name"
                          type="text"
                          required
                          value={newCompany}
                          onChange={(e) => setNewCompany(e.target.value)}
                          placeholder="Displayed on translator header"
                          className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="new-expiry-date"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Expiry Date (30d default)
                        </label>
                        <input
                          id="new-expiry-date"
                          type="date"
                          required
                          value={newExpiryDate}
                          onChange={(e) => setNewExpiryDate(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 tabular-nums"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="new-license-status"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Initial Status
                        </label>
                        <select
                          id="new-license-status"
                          value={newStatus}
                          onChange={(e) =>
                            setNewStatus(e.target.value as LicenseStatus)
                          }
                          className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900"
                        >
                          <option value="ACTIVE">ACTIVE</option>
                          <option value="EXPIRED">EXPIRED</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <input
                        type="text"
                        value={newNotes}
                        onChange={(e) => setNewNotes(e.target.value)}
                        placeholder="Optional internal note (contact person, phone, renewal date)"
                        className="flex-1 min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
                      />
                      <button
                        type="submit"
                        disabled={creating || !newCompany.trim()}
                        className="min-h-[42px] px-5 rounded-lg bg-medical-600 hover:bg-medical-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{creating ? "Creating..." : "Create Key"}</span>
                      </button>
                    </div>
                  </form>

                  {/* Licenses List */}
                  <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 overflow-hidden bg-white">
                    {licenses.length === 0 ? (
                      <div className="p-8 text-center text-sm text-slate-500">
                        No license keys found. Create one above.
                      </div>
                    ) : (
                      licenses.map((lic) => {
                        const isEditing = editingKey === lic.key;
                        const isBusy = savingKey === lic.key;
                        const isExpired = lic.status === "EXPIRED";
                        const daysBadge = getDaysRemainingBadge(lic);

                        return (
                          <div
                            key={lic.key}
                            className="p-4 flex flex-col gap-3 hover:bg-slate-50/70 transition-colors"
                          >
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono font-bold text-sm text-slate-900 tracking-wide">
                                    {lic.key}
                                  </span>
                                  <span className="text-slate-300" aria-hidden="true">
                                    ·
                                  </span>
                                  <span
                                    className={`text-xs font-bold tracking-wide ${
                                      isExpired
                                        ? "text-red-700"
                                        : "text-emerald-700"
                                    }`}
                                  >
                                    {lic.status}
                                  </span>
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums whitespace-nowrap ${daysBadge.className}`}
                                  >
                                    {daysBadge.label}
                                  </span>
                                </div>

                                {isEditing ? (
                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <input
                                      type="text"
                                      value={editingCompany}
                                      onChange={(e) =>
                                        setEditingCompany(e.target.value)
                                      }
                                      placeholder="Company Name"
                                      className="min-h-[38px] px-3 rounded-lg border border-medical-600 bg-white text-sm text-slate-900 flex-1 min-w-[180px]"
                                    />
                                    <input
                                      type="date"
                                      value={editingExpiry}
                                      onChange={(e) =>
                                        setEditingExpiry(e.target.value)
                                      }
                                      aria-label="Edit expiry date"
                                      className="min-h-[38px] px-3 rounded-lg border border-medical-600 bg-white text-sm text-slate-900 tabular-nums"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleSaveLicenseEdits(lic.key)
                                      }
                                      disabled={
                                        isBusy ||
                                        editingCompany.trim().length < 2
                                      }
                                      className="min-h-[38px] px-3 rounded-lg bg-medical-600 text-white text-xs font-semibold"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingKey(null)}
                                      className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <p className="text-sm font-semibold text-slate-800 truncate">
                                    {lic.companyName}
                                  </p>
                                )}

                                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                                  <span>Expires: {lic.expiryDate}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    Updated{" "}
                                    {new Date(lic.updatedAt).toLocaleString()}
                                  </span>
                                  {lic.notes && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="truncate">{lic.notes}</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleRenew30Days(lic)}
                                  disabled={isBusy}
                                  className="min-h-[38px] px-3.5 rounded-lg bg-medical-600 hover:bg-medical-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                  <span>+30 Days Renew</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingKey(lic.key);
                                    setEditingCompany(lic.companyName);
                                    setEditingExpiry(lic.expiryDate);
                                  }}
                                  disabled={isBusy}
                                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => void handleToggleStatus(lic)}
                                  disabled={isBusy}
                                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                                    isExpired
                                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                      : "bg-red-600 hover:bg-red-700 text-white"
                                  }`}
                                >
                                  <Power className="w-3.5 h-3.5" />
                                  <span>
                                    {isExpired ? "Set ACTIVE" : "Set EXPIRED"}
                                  </span>
                                </button>

                                {confirmDeleteKey === lic.key ? (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleDeleteLicense(lic.key)
                                      }
                                      disabled={isBusy}
                                      className="min-h-[38px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(lic.key)}
                                    disabled={isBusy}
                                    aria-label={`Delete license ${lic.key}`}
                                    className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-slate-500 flex items-center justify-center transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 overflow-hidden bg-white">
                  {onboarding.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      No business onboarding agreements submitted yet.
                    </div>
                  ) : (
                    onboarding.map((item) => (
                      <div
                        key={item.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                            <span className="font-mono font-semibold text-slate-800">
                              {item.id}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {new Date(item.submittedAt).toLocaleString()}
                            </span>
                            {item.issuedLicenseKey && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono font-semibold text-emerald-700">
                                  Issued: {item.issuedLicenseKey}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-sm sm:text-base font-bold text-slate-900">
                            {item.companyName}
                          </p>
                          <p className="text-xs sm:text-sm text-slate-600 break-words">
                            {item.authorizedPerson} · {item.email} ·{" "}
                            {item.whatsapp}
                          </p>
                          <p className="text-xs text-emerald-700 font-medium">
                            Billing & auto-pause agreements accepted
                          </p>
                        </div>

                        <div className="shrink-0">
                          <button
                            type="button"
                            onClick={() => handleIssueFromAgreement(item)}
                            className="min-h-[40px] px-4 rounded-lg bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold whitespace-nowrap"
                          >
                            {item.issuedLicenseKey
                              ? "Create Another Key"
                              : "Issue License Key"}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
