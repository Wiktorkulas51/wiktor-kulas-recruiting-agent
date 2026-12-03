import { useCallback, useEffect, useRef, useState } from "react"
import { AnimatePresence, MotionConfig, motion } from "motion/react"
import { AppHeader } from "@/components/app-header"
import { LoginPanel } from "@/components/login-panel"
import { ChatPanel } from "@/components/chat-panel"
import { ChatSidebar } from "@/components/chat-sidebar"
import { api, DEMO, errorCode, SESSION_FLAG, SESSION_LABEL_KEY, type RateLimitScope } from "@/lib/api"
import { clearHistoryMemory, getHistoryStorageKey, loadHistory, updateHistory, type HistoryStore, type StoredMessage } from "@/lib/history"
import { appendExchange, createMessageId } from "@/lib/history-state"

type View = { key: number; activeId: string | null }

function readStoredSessionLabel(): string | null {
  if (sessionStorage.getItem(SESSION_FLAG) !== "1") return null
  const label = sessionStorage.getItem(SESSION_LABEL_KEY)?.trim()
  return label ? label : null
}

export function App() {
  const [restoring, setRestoring] = useState(() => readStoredSessionLabel() !== null)
  const [loginError, setLoginError] = useState("")
  const [historyStore, setHistoryStore] = useState<HistoryStore | null>(null)
  const [view, setView] = useState<View>({ key: 0, activeId: null })
  const viewRef = useRef(view)
  const sessionRef = useRef<AbortController | null>(null)
  const sessionLabelRef = useRef<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [cooldown, setCooldown] = useState<{ until: number; scope: RateLimitScope } | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)

  const showView = useCallback((activeId: string | null, remount = true) => {
    const next = { key: viewRef.current.key + Number(remount), activeId }
    viewRef.current = next
    setView(next)
  }, [])

  const showLogin = useCallback((message: string) => {
    sessionRef.current?.abort()
    sessionRef.current = null
    sessionLabelRef.current = null
    clearHistoryMemory()
    sessionStorage.removeItem(SESSION_FLAG)
    sessionStorage.removeItem(SESSION_LABEL_KEY)
    showView(null)
    setLoginError(message)
    setSidebarOpen(false)
    setCooldown(null)
    setHistoryStore(null)
    setRestoring(false)
  }, [showView])

  const enterChat = useCallback((label: string) => {
    const store = loadHistory(label)
    sessionRef.current = new AbortController()
    sessionLabelRef.current = label
    setLoginError("")
    showView(store.activeId)
    setHistoryStore(store)
    setRestoring(false)
  }, [showView])

  useEffect(() => {
    const label = readStoredSessionLabel()
    if (!label) {
      sessionStorage.removeItem(SESSION_FLAG)
      sessionStorage.removeItem(SESSION_LABEL_KEY)
      return
    }
    const activeLabel = label
    if (import.meta.env.DEV && DEMO) {
      enterChat(activeLabel)
      return
    }

    const controller = new AbortController()
    async function restoreSession() {
      try {
        // Chat checks the cookie before validation, so an empty body never reaches the model.
        const { status, data } = await api("POST", "/api/v1/chat", {}, controller.signal)
        if (controller.signal.aborted || readStoredSessionLabel() !== activeLabel) return
        if (status === 400 && errorCode(data) === "validation_error") {
          enterChat(activeLabel)
        } else {
          showLogin("Sesja wygasła. Wpisz kod dostępu ponownie.")
        }
      } catch {
        if (!controller.signal.aborted) showLogin("Brak połączenia z serwerem. Spróbuj ponownie.")
      }
    }
    void restoreSession()
    return () => controller.abort()
  }, [enterChat, showLogin])

  useEffect(() => {
    function refreshHistory(event: StorageEvent) {
      if (event.storageArea !== localStorage) return
      if (event.key === SESSION_FLAG && event.newValue) {
        showLogin("")
        return
      }
      const label = sessionLabelRef.current
      if (!sessionRef.current || !label) return
      if (event.key !== getHistoryStorageKey(label) && event.key !== null) return

      const latest = loadHistory(label)
      const { activeId } = viewRef.current
      if (activeId && !latest.conversations.some((conv) => conv.id === activeId)) showView(null)
      setHistoryStore(latest)
    }

    window.addEventListener("storage", refreshHistory)
    return () => window.removeEventListener("storage", refreshHistory)
  }, [showLogin, showView])

  const activeConversation = historyStore?.conversations.find((conv) => conv.id === view.activeId)

  async function logout() {
    setLoggingOut(true)
    try {
      await api("DELETE", "/api/v1/session")
    } catch {
      // The session cookie expires on its own; the UI still returns to the login screen.
    } finally {
      try {
        localStorage.setItem(SESSION_FLAG, createMessageId())
      } catch {
        // Local sign-out must still work when storage is unavailable.
      }
      setLoggingOut(false)
      showLogin("")
    }
  }

  async function changeHistory(update: (current: HistoryStore) => HistoryStore): Promise<HistoryStore | null> {
    const session = sessionRef.current
    const label = sessionLabelRef.current
    if (!session || !label) return null
    const next = await updateHistory(label, (current) => session.signal.aborted ? current : update(current))
    if (session.signal.aborted) return null
    const { activeId } = viewRef.current
    if (activeId && !next.conversations.some((conv) => conv.id === activeId)) showView(null)
    setHistoryStore(next)
    return next
  }

  function startNewChat() {
    showView(null)
    if (window.innerWidth < 768) setSidebarOpen(false)
    void changeHistory((current) => ({ ...current, activeId: null }))
  }

  function selectConversation(id: string) {
    showView(id)
    if (window.innerWidth < 768) setSidebarOpen(false)
    void changeHistory((current) => current.conversations.some((conv) => conv.id === id)
      ? { ...current, activeId: id }
      : current)
  }

  function deleteConversation(id: string) {
    if (viewRef.current.activeId === id) showView(null)
    void changeHistory((current) => ({
      ...current,
      activeId: current.activeId === id ? null : current.activeId,
      conversations: current.conversations.filter((conv) => conv.id !== id),
    }))
  }

  function clearAllHistory() {
    showView(null)
    void changeHistory((current) => ({
      ...current,
      activeId: null,
      clearedAtId: createMessageId(),
      conversations: [],
    }))
  }

  function beginExchange() {
    const session = sessionRef.current
    const label = sessionLabelRef.current
    if (!session || !label || viewRef.current.key !== view.key) return null

    const id = view.activeId ?? createMessageId()
    const isNew = view.activeId === null
    const historyAtSend = updateHistory(label, (current) => current)

    return async (
      userMessage: Extract<StoredMessage, { kind: "user" }>,
      assistantMessage: Extract<StoredMessage, { kind: "assistant" }>,
    ): Promise<boolean> => {
      const { clearedAtId } = await historyAtSend
      if (session.signal.aborted) return false
      const saved = await changeHistory((current) => {
        const next = appendExchange(current, { id, isNew, clearedAtId }, userMessage, assistantMessage)
        if (next !== current && isNew && viewRef.current.key === view.key) {
          showView(id, false)
          return { ...next, activeId: id }
        }
        return next
      })
      return saved?.conversations.find((conv) => conv.id === id)
        ?.messages.some((message) => message.id === assistantMessage.id) ?? false
    }
  }

  const session = sessionRef.current
  const screen = historyStore ? "chat" : "login"

  return (
    <MotionConfig reducedMotion="user">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[10px] focus:bg-brand focus:px-4 focus:py-2.5 focus:text-brand-ink"
      >
        Przejdź do treści
      </a>

      <div className="flex h-dvh flex-col">
        {screen === "chat" && (
          <AppHeader
            screen={screen}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((open) => !open)}
            onNewChat={startNewChat}
            onLogout={() => void logout()}
            loggingOut={loggingOut}
          />
        )}

        <div className="flex min-h-0 flex-1">
          {historyStore && (
            <ChatSidebar
              open={sidebarOpen}
              conversations={historyStore.conversations}
              activeId={view.activeId}
              onSelect={selectConversation}
              onNewChat={startNewChat}
              onDeleteOne={deleteConversation}
              onClearAll={clearAllHistory}
              onClose={() => setSidebarOpen(false)}
            />
          )}

          <main id="main" className="flex min-h-0 flex-1 flex-col">
            {!restoring && (
              <AnimatePresence key={screen} mode="wait" initial={false}>
                <motion.div
                  key={screen === "chat" ? `chat-${view.key}` : "login"}
                  className="flex min-h-0 flex-1 flex-col"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                >
                  {screen === "login" ? (
                    <LoginPanel
                      initialError={loginError}
                      onLoggedIn={enterChat}
                    />
                  ) : (
                    <ChatPanel
                      messages={activeConversation?.messages}
                      cooldown={cooldown}
                      onCooldown={(seconds, scope) => setCooldown({ until: Date.now() + seconds * 1000, scope })}
                      onLogout={() => void logout()}
                      onSessionExpired={() => {
                        if (session && !session.signal.aborted) showLogin("Sesja wygasła. Wpisz kod dostępu ponownie.")
                      }}
                      onBeginExchange={beginExchange}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>
      </div>
    </MotionConfig>
  )
}
