import React from "react";

export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <div
      className={`${className} shrink-0 rounded-xl bg-medical-600 text-white flex items-center justify-center shadow-sm shadow-blue-900/15`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="w-5 h-5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 10v4" />
        <path d="M9 7v10" />
        <path d="M12 4v16" />
        <path d="M15 7v10" />
        <path d="M19 10v4" />
      </svg>
    </div>
  );
}

export function AppFooter({ onOpenAdmin }: { onOpenAdmin: () => void }) {
  return (
    <footer className="w-full border-t border-slate-200 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
        <p className="text-xs sm:text-sm text-slate-500 font-medium">
          Powered by Nivyorix AI Solutions
        </p>
        <button
          type="button"
          onClick={onOpenAdmin}
          className="text-xs text-slate-400 hover:text-medical-600 transition-colors px-2.5 py-1.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-medical-600 whitespace-nowrap shrink-0"
          aria-label="Open Admin Panel"
        >
          Admin
        </button>
      </div>
    </footer>
  );
}
