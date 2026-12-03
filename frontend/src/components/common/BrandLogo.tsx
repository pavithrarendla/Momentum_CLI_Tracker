import React from 'react'

export function BrandLogo({ dark = false }: { dark?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2.5">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-sky-500 shadow-md shadow-indigo-500/25">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2">
          <circle cx="12" cy="12" r="9" className="opacity-35" />
          <path d="M7.5 15.5V9.5L12 13L16.5 8.5V15.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <span
        className={`font-display text-lg font-bold tracking-tight ${
          dark ? 'text-white' : 'text-slate-900'
        }`}
      >
        Momentum
      </span>
    </div>
  )
}
