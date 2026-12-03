import { AnimatePresence, motion } from "motion/react"
import { AlertIcon, ClockIcon, CloseIcon } from "@/components/icons"
import { cn } from "@/lib/utils"

export type ToastData = {
  id: string
  tone: "error" | "wait"
  title: string
  body?: string
  /** Optional action, e.g. resend the question. */
  action?: { label: string; onClick: () => void; disabled?: boolean }
}

type ToasterProps = {
  toasts: ToastData[]
  onDismiss: (id: string) => void
}

/** Stacked toasts under the header; the region announces new ones politely. */
export function Toaster({ toasts, onDismiss }: ToasterProps) {
  return (
    <section
      aria-label="Powiadomienia"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-16 z-50 flex flex-col items-center gap-2 px-4"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon = toast.tone === "wait" ? ClockIcon : AlertIcon
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.15 } }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex w-full max-w-[26rem] items-start gap-3 rounded-[14px] border border-line bg-surface py-3 pr-2 pl-3.5 shadow-[0_10px_30px_var(--color-shade-strong)]"
            >
              <Icon
                className={cn("mt-0.5 size-[18px] shrink-0", toast.tone === "wait" ? "text-ochre-ink" : "text-danger")}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[0.9375rem] leading-snug font-semibold text-ink">{toast.title}</p>
                {toast.body && <p className="mt-0.5 text-sm leading-snug text-ink-soft">{toast.body}</p>}
                {toast.action && (
                  <button
                    type="button"
                    disabled={toast.action.disabled}
                    onClick={toast.action.onClick}
                    className="mt-2 rounded-[6px] text-sm font-semibold text-brand underline decoration-brand/35 underline-offset-4 transition-colors hover:decoration-brand disabled:text-ink-muted disabled:no-underline"
                  >
                    {toast.action.label}
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="Zamknij powiadomienie"
                onClick={() => onDismiss(toast.id)}
                className="grid size-7 shrink-0 place-items-center rounded-[8px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
              >
                <CloseIcon className="size-4" />
              </button>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </section>
  )
}
