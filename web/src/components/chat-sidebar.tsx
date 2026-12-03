import { useEffect, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { CloseIcon, NewChatIcon, TrashIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { formatRelativeTime, type Conversation } from "@/lib/history"
import { cn } from "@/lib/utils"

type ChatSidebarProps = {
  open: boolean
  conversations: Conversation[]
  activeId: string | null
  onSelect: (id: string) => void
  onNewChat: () => void
  onDeleteOne: (id: string) => void
  onClearAll: () => void
  onClose: () => void
}

const EASE = [0.16, 1, 0.3, 1] as const

export function ChatSidebar({
  open,
  conversations,
  activeId,
  onSelect,
  onNewChat,
  onDeleteOne,
  onClearAll,
  onClose,
}: ChatSidebarProps) {
  const [confirmClear, setConfirmClear] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!open) {
      setConfirmClear(false)
      return
    }
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [open])

  useEffect(() => {
    if (conversations.length === 0) setConfirmClear(false)
  }, [conversations.length])

  return (
    <AnimatePresence initial={false}>
      {open && (
        <>
          <motion.div
            key="sidebar-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-ink/20 backdrop-blur-[2px] md:hidden"
          />

          <motion.aside
            key="sidebar-panel"
            aria-label="Historia rozmów"
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.22, ease: EASE }}
            className={cn(
              "fixed inset-y-0 left-0 z-40 flex w-[17.5rem] shrink-0 flex-col border-r border-line bg-surface/95 shadow-[0_16px_48px_var(--color-shade-strong)] backdrop-blur-xl",
              "md:static md:z-auto md:bg-surface/65 md:shadow-none md:backdrop-blur-none",
            )}
          >
            <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line/80 px-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onNewChat}
                className="h-9 flex-1 justify-start gap-2 rounded-[10px] border-line bg-surface px-3 text-sm font-medium text-ink hover:border-line-strong hover:bg-hover"
              >
                <NewChatIcon className="size-4 text-ink-soft" />
                Nowa rozmowa
              </Button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Zamknij historię"
                className="inline-grid size-9 shrink-0 place-items-center rounded-[10px] text-ink-soft transition-colors hover:bg-hover hover:text-ink md:hidden"
              >
                <CloseIcon className="size-[18px]" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2.5">
              {conversations.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm leading-relaxed text-ink-muted">
                  Brak zapisanych rozmów. Pojawią się tu po pierwszym pytaniu.
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {conversations.map((conv) => {
                    const active = conv.id === activeId
                    return (
                      <li key={conv.id} className="group relative flex items-center">
                        <button
                          type="button"
                          onClick={() => onSelect(conv.id)}
                          aria-current={active ? "true" : undefined}
                          className={cn(
                            "flex min-w-0 flex-1 flex-col gap-0.5 rounded-[10px] py-2 pr-9 pl-3 text-left transition-colors duration-150",
                            active
                              ? "bg-brand-wash/75 text-ink"
                              : "text-ink-soft hover:bg-hover hover:text-ink",
                          )}
                        >
                          <span className="truncate text-sm leading-snug font-medium text-ink">
                            {conv.title}
                          </span>
                          <span className="text-xs text-ink-muted">
                            {formatRelativeTime(conv.updatedAt, now)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation()
                            onDeleteOne(conv.id)
                          }}
                          aria-label={`Usuń rozmowę: ${conv.title}`}
                          className={cn(
                            "absolute right-1.5 inline-grid size-7 place-items-center rounded-[7px] text-ink-muted transition-[opacity,background-color,color] duration-150",
                            "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100",
                            "hover:bg-danger-wash hover:text-danger",
                          )}
                        >
                          <TrashIcon className="size-3.5" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            <div className="shrink-0 border-t border-line/80 px-3 py-3">
              {conversations.length > 0 && (
                <div className="mb-2.5">
                  {confirmClear ? (
                    <div className="rounded-[10px] border border-danger/25 bg-danger-wash/70 p-2.5">
                      <p className="text-xs font-medium text-danger">Usunąć całą historię rozmów?</p>
                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onClearAll()
                            setConfirmClear(false)
                          }}
                          className="flex-1 rounded-[7px] bg-danger px-2.5 py-1.5 text-xs font-semibold text-canvas transition-opacity hover:opacity-90"
                        >
                          Usuń
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClear(false)}
                          className="flex-1 rounded-[7px] border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-hover"
                        >
                          Anuluj
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-xs font-medium text-ink-soft transition-colors hover:bg-danger-wash/70 hover:text-danger"
                    >
                      <TrashIcon className="size-3.5" />
                      Usuń całą historię
                    </button>
                  )}
                </div>
              )}
              <p className="px-1 text-[0.75rem] leading-relaxed text-ink-muted">
                Historia jest zapisana tylko w tej przeglądarce.
              </p>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
