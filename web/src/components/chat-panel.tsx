import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { BackgroundGradientShader } from "@/components/ui/background-gradient-shader"
import { Message, MessageBody, MessageContent, MessageThread, MessageThreadScrollButton } from "@/components/ui/message-thread"
import { PromptInput, PromptInputTextarea } from "@/components/ui/prompt-input"
import { TextShimmer } from "@/components/ui/text-shimmer"
import { Toaster, type ToastData } from "@/components/ui/toast"
import { IconButton, Tooltip } from "@/components/ui/tooltip"
import { AgentMark, CheckIcon, CopyIcon, MissingInCvIcon, SendIcon, StopIcon } from "@/components/icons"
import {
  api,
  errorCode,
  errorScope,
  formatCountdown,
  formatResetTime,
  isDailyLimit,
  MAX_HISTORY,
  MAX_MESSAGE,
  readAnswer,
  type RateLimitScope,
} from "@/lib/api"
import { toApiHistory, type StoredMessage } from "@/lib/history"
import { createMessageId } from "@/lib/history-state"
import { AnswerText } from "@/lib/render-answer"
import { cn } from "@/lib/utils"

type Item =
  | { kind: "user"; id: string; text: string; failed?: boolean }
  | { kind: "assistant"; id: string; text: string; grounded: boolean }
  | { kind: "pending"; id: string }

type Notice = {
  id: string
  tone: "error" | "wait"
  title: string
  body?: string
  retryText?: string
  actionKind?: "logout"
}

type CooldownState = { until: number; scope: RateLimitScope } | null

type ChatPanelProps = {
  messages?: StoredMessage[]
  cooldown: CooldownState
  onCooldown: (seconds: number, scope: RateLimitScope) => void
  onLogout: () => void
  onSessionExpired: () => void
  onBeginExchange: () => ((
    userMessage: Extract<StoredMessage, { kind: "user" }>,
    assistantMessage: Extract<StoredMessage, { kind: "assistant" }>,
  ) => Promise<boolean>) | null
}

const SUGGESTIONS = [
  { title: "Projekty z AI", text: "Jakie projekty z AI zbudowałeś?" },
  { title: "Czego nie umiesz", text: "Czego jeszcze nie umiesz?" },
  { title: "Cloudflare", text: "Jak wygląda Twoja praca z Cloudflare?" },
  { title: "Praca z agentami", text: "Jak pracujesz z agentami AI na co dzień?" },
]

/** The counter appears only when the limit starts to matter. */
const COUNTER_FROM = 1500
const EASE = [0.16, 1, 0.3, 1] as const

const EMPTY_MESSAGES: StoredMessage[] = []

export function ChatPanel({
  messages = EMPTY_MESSAGES,
  cooldown,
  onCooldown,
  onLogout,
  onSessionExpired,
  onBeginExchange,
}: ChatPanelProps) {
  const [transientItems, setTransientItems] = useState<Item[]>([])
  const items: Item[] = [...messages, ...transientItems.filter((item) => !messages.some((msg) => msg.id === item.id))]
  const [value, setValue] = useState("")
  const [pending, setPending] = useState(false)
  const [revealingId, setRevealingId] = useState<string | null>(null)
  const [notices, setNotices] = useState<Notice[]>([])
  const [notice, setNotice] = useState("")
  const [announcement, setAnnouncement] = useState("")
  const [now, setNow] = useState(() => Date.now())
  const controllerRef = useRef<AbortController | null>(null)
  const inFlightRef = useRef<{ userId: string; text: string } | null>(null)
  const reduceMotion = useReducedMotion()

  const cooldownUntil = cooldown?.until ?? 0
  const secondsLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000))
  const cooling = secondsLeft > 0
  const dailyCooling = cooling && cooldown?.scope === "daily"
  const resetTime = dailyCooling ? formatResetTime(cooldownUntil) : ""

  const focusComposer = () => document.getElementById("message")?.focus()

  useEffect(() => {
    focusComposer()
    // A new conversation remounts this panel; abort a request still in flight.
    return () => controllerRef.current?.abort()
  }, [])

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return
    setNow(Date.now())
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= cooldownUntil) window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldownUntil])

  const announce = useCallback((message: string) => {
    // Clearing first makes screen readers repeat identical consecutive messages.
    setAnnouncement("")
    window.setTimeout(() => setAnnouncement(message), 50)
  }, [])

  const dismiss = useCallback((id: string) => setNotices((prev) => prev.filter((entry) => entry.id !== id)), [])

  const pushNotice = useCallback(
    (entry: Omit<Notice, "id">, lifetimeMs: number) => {
      const id = createMessageId()
      // One error at a time: a newer failure replaces the older toast.
      setNotices([{ ...entry, id }])
      if (lifetimeMs > 0) {
        window.setTimeout(() => dismiss(id), lifetimeMs)
      }
    },
    [dismiss],
  )

  const stopRequest = useCallback(() => {
    const inFlight = inFlightRef.current
    if (!inFlight) return
    controllerRef.current?.abort()
    controllerRef.current = null
    inFlightRef.current = null
    setPending(false)
    setTransientItems((prev) => prev.filter((item) => item.kind !== "pending" && item.id !== inFlight.userId))
    setValue((current) => current || inFlight.text)
    announce("Zatrzymano pytanie. Treść wróciła do pola.")
    focusComposer()
  }, [announce])

  const finishReveal = useCallback(() => setRevealingId(null), [])

  // Global shortcuts: "/" focuses the composer, Esc stops the reveal or the request.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (revealingId) {
          event.preventDefault()
          finishReveal()
        } else if (pending) {
          event.preventDefault()
          stopRequest()
        }
        return
      }
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      event.preventDefault()
      focusComposer()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [revealingId, pending, finishReveal, stopRequest])

  async function ask(text: string) {
    if (pending || inFlightRef.current) return
    const commit = onBeginExchange()
    if (!commit) return

    setNotice("")
    setNotices([])
    setRevealingId(null)
    const userId = createMessageId()
    setTransientItems((prev) => [
      ...prev.filter((item) => !(item.kind === "user" && item.failed)),
      { kind: "user", id: userId, text },
      { kind: "pending", id: "pending" },
    ])

    const history = toApiHistory(messages, MAX_HISTORY, text.length)
    const controller = new AbortController()
    controllerRef.current = controller
    inFlightRef.current = { userId, text }
    setPending(true)

    let result
    try {
      result = await api("POST", "/api/v1/chat", { message: text, history }, controller.signal)
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return
      result = { status: 0, data: null, retryAfter: null }
    }
    if (controller.signal.aborted) return
    controllerRef.current = null
    inFlightRef.current = null

    const fail = (entry: Omit<Notice, "id">, lifetimeMs: number) => {
      setTransientItems((prev) =>
        prev
          .filter((item) => item.kind !== "pending")
          .map((item) => (item.id === userId ? { ...item, failed: true } : item)),
      )
      pushNotice(entry, lifetimeMs)
    }

    const { status, data, retryAfter } = result
    const answer = status === 200 ? readAnswer(data) : null

    if (answer) {
      const id = createMessageId()
      const createdAt = Date.now()
      if (!reduceMotion) setRevealingId(id)
      const saved = await commit(
        { kind: "user", id: userId, text, createdAt: createdAt - 1 },
        { kind: "assistant", id, text: answer.answer, grounded: answer.grounded, createdAt },
      )
      setTransientItems((prev) => prev.filter((item) => item.kind !== "pending" && item.id !== userId))
      setPending(false)
      if (!saved) {
        setRevealingId(null)
        return
      }
      announce(`${answer.grounded ? "Odpowiedź agenta" : "Odpowiedź agenta, brak tej informacji w CV"}: ${answer.answer}`)
      return
    }

    setPending(false)
    if (status === 401) {
      onSessionExpired()
      return
    }
    if (status === 429) {
      const seconds = retryAfter || 60
      const scope: RateLimitScope = isDailyLimit(errorScope(data), seconds) ? "daily" : "minute"
      const until = Date.now() + seconds * 1000
      onCooldown(seconds, scope)
      if (scope === "daily") {
        const untilTime = formatResetTime(until)
        fail(
          {
            tone: "wait",
            title: `Dzienny limit tego kodu został wykorzystany. Odnowi się o ${untilTime}.`,
            body: "Możesz zalogować się innym kodem.",
            actionKind: "logout",
          },
          0,
        )
      } else {
        fail(
          {
            tone: "wait",
            title: "Limit zapytań wykorzystany",
            body: "Limit odnowi się sam. Pytanie wyślesz ponownie, gdy licznik dojdzie do zera.",
            retryText: text,
          },
          seconds * 1000 + 400,
        )
      }
      return
    }
    if (status === 503 && errorCode(data) === "budget_exhausted") {
      fail(
        { tone: "error", title: "Budżet agenta jest wyczerpany", body: "Spróbuj jutro albo napisz bezpośrednio do Wiktora." },
        12000,
      )
      return
    }
    if (status === 400) {
      fail({ tone: "error", title: "Serwer odrzucił pytanie", body: `Pytanie nie może być puste i może mieć najwyżej ${MAX_MESSAGE} znaków.` }, 8000)
      setValue((current) => current || text)
      return
    }
    if (status === 0) {
      fail({ tone: "error", title: "Brak połączenia z serwerem", body: "Sprawdź internet i wyślij pytanie ponownie.", retryText: text }, 8000)
      return
    }
    fail({ tone: "error", title: "Agent chwilowo nie odpowiada", body: "Wyślij pytanie ponownie za chwilę.", retryText: text }, 8000)
  }

  const length = value.length
  const tooLong = length > MAX_MESSAGE
  const empty = value.trim().length === 0
  const mode: SendMode = pending
    ? "stop-request"
    : revealingId
      ? "stop-reveal"
      : dailyCooling
        ? "daily-limit"
        : cooling
          ? "cooling"
          : "send"

  function submit() {
    if (pending || cooling) return
    const text = value.trim()
    if (!text) return
    if (text.length > MAX_MESSAGE) {
      setNotice(`Pytanie może mieć najwyżej ${MAX_MESSAGE} znaków.`)
      return
    }
    setValue("")
    void ask(text)
  }

  function onPrimary() {
    if (mode === "stop-request") stopRequest()
    else if (mode === "stop-reveal") finishReveal()
    else submit()
    focusComposer()
  }

  const retryLabel = cooling ? `Wyślij ponownie za ${formatCountdown(secondsLeft)}` : "Wyślij ponownie"
  const toasts: ToastData[] = notices.map((entry) => ({
    id: entry.id,
    tone: entry.tone,
    title: entry.title,
    body: entry.body,
    action:
      entry.actionKind === "logout"
        ? { label: "Zaloguj się innym kodem", onClick: onLogout }
        : entry.retryText
          ? { label: retryLabel, disabled: pending || cooling, onClick: () => void ask(entry.retryText!) }
          : undefined,
  }))

  const showCounter = length > COUNTER_FROM
  const isEmpty = items.length === 0

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {isEmpty && (
        <BackgroundGradientShader
          speed={0.45}
          scale={0.85}
          className="mask-fade-bottom absolute inset-x-0 top-0 z-0 h-56 opacity-35"
        />
      )}

      <Toaster toasts={toasts} onDismiss={dismiss} />

      <MessageThread
        aria-live="off"
        aria-label="Rozmowa"
        aria-busy={pending || undefined}
        className="relative z-10 min-h-0 flex-1"
        overlay={<MessageThreadScrollButton />}
      >
        {isEmpty && <EmptyState disabled={pending || cooling} onPick={(text) => void ask(text)} />}

        {items.map((item) => (
          <motion.div
            key={item.id}
            initial={item.kind === "user" ? { opacity: 0, y: 8 } : { opacity: 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: EASE, delay: item.kind === "pending" ? 0.12 : 0 }}
          >
            {item.kind === "user" && (
              <Message role="user">
                <MessageBody className="max-w-[80%] gap-1.5">
                  <MessageContent
                    className={cn(
                      "rounded-[20px] rounded-ee-[6px] bg-bubble px-4 py-2.5 text-base leading-normal whitespace-pre-wrap text-ink",
                      item.failed && "text-ink-soft",
                    )}
                  >
                    <span className="sr-only">Twoje pytanie: </span>
                    {item.text}
                  </MessageContent>
                  {item.failed && (
                    <p className="flex items-center gap-2 pr-1 text-[0.8125rem] text-ink-muted">
                      Nie wysłano.
                      {dailyCooling ? (
                        <button
                          type="button"
                          onClick={onLogout}
                          className="rounded-[4px] font-semibold text-brand underline decoration-brand/35 underline-offset-4 hover:decoration-brand"
                        >
                          Zaloguj się innym kodem
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={pending || cooling}
                          onClick={() => void ask(item.text)}
                          className="rounded-[4px] font-semibold text-brand underline decoration-brand/35 underline-offset-4 hover:decoration-brand disabled:text-ink-muted disabled:no-underline"
                        >
                          {retryLabel}
                        </button>
                      )}
                    </p>
                  )}
                </MessageBody>
              </Message>
            )}

            {item.kind === "pending" && (
              <Message role="assistant" className="gap-4">
                <AgentMark className="mt-0.5 size-7" />
                <MessageBody>
                  <TextShimmer as="p" duration={1.6} className="py-0.5 text-base font-medium">
                    Szukam odpowiedzi w CV
                  </TextShimmer>
                </MessageBody>
              </Message>
            )}

            {item.kind === "assistant" && (
              <AssistantMessage
                text={item.text}
                grounded={item.grounded}
                revealing={revealingId === item.id}
                onRevealed={finishReveal}
              />
            )}
          </motion.div>
        ))}
      </MessageThread>

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>

      <div className="relative mx-auto w-full max-w-[45rem] px-3 pb-3 sm:px-6 sm:pb-4">
        {notice && (
          <p role="alert" className="mb-2 px-4 text-sm font-medium text-danger">
            {notice}
          </p>
        )}
        <PromptInput
          value={value}
          onValueChange={setValue}
          onSubmit={submit}
          isLoading={pending}
          maxHeight={200}
          className={cn("flex items-end gap-2 p-1.5 pl-2", tooLong && "border-danger focus-within:border-danger")}
        >
          <label htmlFor="message" className="sr-only">
            Twoje pytanie
          </label>
          <PromptInputTextarea
            id="message"
            maxLength={MAX_MESSAGE}
            name="message"
            placeholder="Zapytaj o doświadczenie, projekty albo technologie"
            aria-describedby={showCounter ? "char-count composer-help" : "composer-help"}
            aria-invalid={tooLong || undefined}
            className="min-h-11 px-3 py-2.5 text-base leading-6 placeholder:text-ink-muted"
          />
          <AnimatePresence initial={false}>
            {showCounter && (
              <motion.p
                id="char-count"
                key="count"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className={cn(
                  "mb-3 shrink-0 text-[0.8125rem] text-ink-muted tabular-nums",
                  length >= MAX_MESSAGE * 0.9 && "font-semibold text-ochre-ink",
                  tooLong && "text-danger",
                )}
              >
                {length}/{MAX_MESSAGE}
              </motion.p>
            )}
          </AnimatePresence>
          <SendButton
            mode={mode}
            disabled={mode === "cooling" || mode === "daily-limit" || (mode === "send" && (empty || tooLong))}
            secondsLeft={secondsLeft}
            resetTime={resetTime}
            onClick={onPrimary}
          />
        </PromptInput>
        <p id="composer-help" className="sr-only">
          Enter wysyła, Shift+Enter dodaje nową linię, Esc zatrzymuje odpowiedź, ukośnik przenosi do tego pola.
        </p>
        <p className="mt-2.5 text-center text-[0.8125rem] leading-snug text-ink-muted">
          Agent odpowiada tylko na podstawie CV Wiktora.{" "}
          <a href="/docs/" className="rounded-[4px] underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink hover:decoration-ink-soft">
            Dostęp przez API
          </a>
        </p>
      </div>
    </div>
  )
}

type SendMode = "stop-request" | "stop-reveal" | "daily-limit" | "cooling" | "send"

function SendButton({
  mode,
  disabled,
  secondsLeft,
  resetTime,
  onClick,
}: {
  mode: SendMode
  disabled: boolean
  secondsLeft: number
  resetTime: string
  onClick: () => void
}) {
  const label =
    mode === "stop-request"
      ? "Zatrzymaj pytanie (Esc)"
      : mode === "stop-reveal"
        ? "Pokaż całą odpowiedź (Esc)"
        : mode === "daily-limit"
          ? `Limit dzienny, odnowi się o ${resetTime}`
          : mode === "cooling"
            ? `Limit zapytań, ponów za ${formatCountdown(secondsLeft)}`
            : "Wyślij (Enter)"
  const stopping = mode === "stop-request" || mode === "stop-reveal"
  const countdownText = secondsLeft <= 60 ? String(secondsLeft) : formatCountdown(secondsLeft)

  return (
    <Tooltip content={label} side="top" align="end" labelOnly>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          "relative mb-0.5 grid size-10 shrink-0 place-items-center rounded-full transition-[background-color,color,scale] duration-200 ease-out active:scale-92",
          stopping && "bg-ink text-canvas hover:bg-ink/85",
          mode === "send" && "bg-brand text-brand-ink hover:bg-brand-hover",
          "disabled:bg-bubble disabled:text-ink-muted disabled:active:scale-100",
        )}
      >
        {mode === "stop-request" && (
          <svg viewBox="0 0 40 40" aria-hidden="true" className="absolute inset-0 size-full animate-spin [animation-duration:1.1s] motion-reduce:animate-none">
            <circle cx="20" cy="20" r="18.25" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="28 90" strokeLinecap="round" />
          </svg>
        )}
        <AnimatePresence initial={false}>
          <motion.span
            key={stopping ? "stop" : mode}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.16, ease: EASE }}
            className="absolute inset-0 grid place-items-center"
          >
            {stopping ? (
              <StopIcon className="size-5" />
            ) : mode === "cooling" ? (
              <span className={cn("font-semibold tabular-nums", secondsLeft <= 60 ? "text-[0.8125rem]" : "text-[0.6875rem]")}>
                {countdownText}
              </span>
            ) : (
              <SendIcon className="size-[18px]" strokeWidth={2} />
            )}
          </motion.span>
        </AnimatePresence>
      </button>
    </Tooltip>
  )
}

/** Client-side word reveal of an answer that already arrived in full. */
function useReveal(text: string, active: boolean, onDone: () => void) {
  const tokens = useMemo(() => text.split(/(\s+)/), [text])
  const [count, setCount] = useState(() => (active ? 0 : tokens.length))

  useEffect(() => {
    if (!active) {
      setCount(tokens.length)
      return
    }
    // About 1.2 s for any length: long answers move several words per tick.
    const step = Math.max(2, Math.ceil(tokens.length / 44))
    const timer = window.setInterval(() => setCount((current) => Math.min(tokens.length, current + step)), 28)
    return () => window.clearInterval(timer)
  }, [active, tokens])

  useEffect(() => {
    if (active && count >= tokens.length) onDone()
  }, [active, count, tokens.length, onDone])

  return active ? tokens.slice(0, count).join("") : text
}

function AssistantMessage({
  text,
  grounded,
  revealing,
  onRevealed,
}: {
  text: string
  grounded: boolean
  revealing: boolean
  onRevealed: () => void
}) {
  const shown = useReveal(text, revealing, onRevealed)

  return (
    <Message role="assistant" className="gap-4">
      <AgentMark className="mt-0.5 size-7" />
      <MessageBody className="gap-0">
        {!grounded && (
          <Tooltip
            content="Tej informacji nie ma w CV Wiktora, więc agent jej nie zgaduje. Zapytaj Wiktora bezpośrednio."
            side="top"
            align="start"
          >
            <span
              tabIndex={0}
              className="mb-2 inline-flex items-center gap-1.5 rounded-[7px] border border-ochre-line bg-ochre-wash px-2 py-0.5 text-[0.8125rem] font-semibold text-ochre-ink"
            >
              <MissingInCvIcon className="size-[15px]" />
              Brak w CV
            </span>
          </Tooltip>
        )}
        <MessageContent
          className={cn(
            "w-full py-0 text-answer leading-[1.7] text-ink",
            "[&_p+p]:mt-3.5 [&_p+ul]:mt-2.5 [&_p+ol]:mt-2.5 [&_ul+p]:mt-3.5 [&_ol+p]:mt-3.5",
            "[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_li]:pl-1 [&_li+li]:mt-1 [&_li]:marker:text-ink-muted",
          )}
        >
          <AnswerText text={shown} />
        </MessageContent>
        <motion.div
          initial={false}
          animate={{ opacity: revealing ? 0 : 1 }}
          transition={{ duration: 0.2 }}
          className="-ml-2 mt-1.5 flex items-center"
          inert={revealing || undefined}
        >
          <CopyButton text={text} />
        </motion.div>
      </MessageBody>
    </Message>
  )
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle")
  const timer = useRef(0)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState("copied")
    } catch {
      setState("failed")
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState("idle"), 1600)
  }

  const label = state === "copied" ? "Skopiowano" : state === "failed" ? "Nie udało się skopiować" : "Kopiuj odpowiedź"

  return (
    <Tooltip content={label} side="bottom" align="start" labelOnly>
      <IconButton label={label} onClick={() => void copy()} className="relative size-8 text-ink-muted">
        <AnimatePresence initial={false}>
          <motion.span
            key={state === "copied" ? "check" : "copy"}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.15, ease: EASE }}
            className={cn("absolute inset-0 grid place-items-center", state === "copied" && "text-brand")}
          >
            {state === "copied" ? <CheckIcon className="size-4" strokeWidth={2} /> : <CopyIcon className="size-4" />}
          </motion.span>
        </AnimatePresence>
      </IconButton>
    </Tooltip>
  )
}

function EmptyState({ disabled, onPick }: { disabled: boolean; onPick: (text: string) => void }) {
  return (
    <section aria-labelledby="empty-title" className="my-auto flex flex-col items-center py-6 text-center">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: EASE }}
        className="flex flex-col items-center"
      >
        <AgentMark className="size-11 rounded-[12px]" />
        <h2 id="empty-title" className="mt-5 text-greeting leading-tight font-semibold tracking-[-0.02em] text-ink">
          O co chcesz zapytać?
        </h2>
        <p className="mt-2.5 max-w-[30rem] text-base leading-relaxed text-ink-soft">
          Odpowiadam na pytania o moje CV: projekty, technologie i sposób pracy. Gdy czegoś w CV nie ma, mówię to wprost.
        </p>
      </motion.div>
      <ul className="mt-9 grid w-full grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
        {SUGGESTIONS.map((suggestion, index) => (
          <motion.li
            key={suggestion.text}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: EASE, delay: 0.08 + index * 0.05 }}
          >
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(suggestion.text)}
              className={cn(
                "group flex h-full w-full flex-col gap-0.5 rounded-[14px] border border-line bg-surface/70 px-4 py-3.5 text-left",
                "transition-[translate,border-color,background-color,box-shadow] duration-200 ease-out",
                "hover:-translate-y-0.5 hover:border-line-strong hover:bg-surface hover:shadow-[0_8px_22px_var(--color-shade)]",
                "active:translate-y-0 active:shadow-none disabled:opacity-55 disabled:hover:translate-y-0 disabled:hover:shadow-none",
              )}
            >
              <span className="text-[0.9375rem] font-semibold text-ink">{suggestion.title}</span>
              <span className="text-sm leading-snug text-ink-soft">{suggestion.text}</span>
            </button>
          </motion.li>
        ))}
      </ul>
    </section>
  )
}
