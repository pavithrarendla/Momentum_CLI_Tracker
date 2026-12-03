import React, { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'

type ToastVariant = 'success' | 'error' | 'info'

interface ToastItem {
  id: number
  title: string
  description?: string
  variant: ToastVariant
}

interface ToastContextValue {
  toast: (title: string, opts?: { description?: string; variant?: ToastVariant }) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const toast = useCallback(
    (title: string, opts?: { description?: string; variant?: ToastVariant }) => {
      const id = Date.now() + Math.floor(Math.random() * 1000)
      setItems((prev) => [
        ...prev,
        { id, title, description: opts?.description, variant: opts?.variant || 'info' },
      ])
      setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id))
      }, 4200)
    },
    []
  )

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-5 right-5 z-50 flex max-w-sm flex-col gap-2.5">
        {items.map((item) => {
          const Icon =
            item.variant === 'success'
              ? CheckCircle2
              : item.variant === 'error'
                ? AlertCircle
                : Info
          const styles =
            item.variant === 'success'
              ? 'border-emerald-200 bg-white text-slate-900'
              : item.variant === 'error'
                ? 'border-rose-200 bg-white text-slate-900'
                : 'border-indigo-200 bg-white text-slate-900'
          const iconColor =
            item.variant === 'success'
              ? 'text-emerald-600'
              : item.variant === 'error'
                ? 'text-rose-600'
                : 'text-indigo-600'
          return (
            <div
              key={item.id}
              className={`flex items-start gap-3 rounded-xl border p-3.5 shadow-lg transition-all ${styles}`}
              role="status"
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
              <div className="flex-1 text-sm">
                <p className="font-semibold">{item.title}</p>
                {item.description && <p className="mt-0.5 text-xs text-slate-500">{item.description}</p>}
              </div>
              <button
                type="button"
                onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
