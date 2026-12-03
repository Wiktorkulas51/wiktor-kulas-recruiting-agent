import { useEffect, useState, type FormEvent } from "react"
import { motion } from "motion/react"
import { BackgroundGradientShader } from "@/components/ui/background-gradient-shader"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Tooltip } from "@/components/ui/tooltip"
import { AgentMark, AlertIcon, ArrowRightIcon, ClockIcon, EyeIcon, EyeOffIcon } from "@/components/icons"
import { Spinner } from "@/components/spinner"
import { api, DEMO, readSessionLabel, SESSION_FLAG, SESSION_LABEL_KEY } from "@/lib/api"

// Adapted from 21st.dev Login Card (mohammadshehadeh / Hirael, id 28353):
// https://21st.dev/@mohammadshehadeh/components/login-01

type LoginPanelProps = {
  initialError: string
  onLoggedIn: (label: string) => void
}

const EASE = [0.16, 1, 0.3, 1] as const

function formatCountdown(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} s`
  const mins = Math.floor(totalSeconds / 60)
  const secs = totalSeconds % 60
  return secs > 0 ? `${mins} min ${secs} s` : `${mins} min`
}

export function LoginPanel({ initialError, onLoggedIn }: LoginPanelProps) {
  const [code, setCode] = useState("")
  const [showCode, setShowCode] = useState(false)
  const [error, setError] = useState(initialError)
  const [checking, setChecking] = useState(false)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  const secondsLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000))
  const cooling = secondsLeft > 0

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (checking || cooling) return

    const input = event.currentTarget.elements.namedItem("accessCode") as HTMLInputElement
    const accessCode = code.trim()
    if (!accessCode) {
      setError("Wpisz kod dostępu.")
      input.focus()
      return
    }

    setError("")
    setChecking(true)
    let message = ""
    try {
      const { status, data, retryAfter } = await api("POST", "/api/v1/session", { accessCode })
      if (status >= 200 && status < 300) {
        const label = readSessionLabel(data)
        if (!label) {
          message = "Serwer nie zwrócił identyfikatora sesji. Spróbuj ponownie za chwilę."
        } else {
          sessionStorage.setItem(SESSION_FLAG, "1")
          sessionStorage.setItem(SESSION_LABEL_KEY, label)
          setCode("")
          onLoggedIn(label)
          return
        }
      } else if (status === 401) {
        message = "Nieprawidłowy kod dostępu. Sprawdź kod w mailu i spróbuj ponownie."
      } else if (status === 429) {
        const seconds = retryAfter || 60
        setCooldownUntil(Date.now() + seconds * 1000)
        setNow(Date.now())
      } else if (status === 400) {
        message = "Kod dostępu ma nieprawidłowy format."
      } else {
        message = "Serwer nie przyjął logowania. Spróbuj ponownie za chwilę."
      }
    } catch {
      message = "Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie."
    }

    setChecking(false)
    setError(message)
    if (message) input.select()
  }

  const activeMessage = cooling
    ? `Zbyt wiele prób logowania. Spróbuj ponownie za ${formatCountdown(secondsLeft)}.`
    : error

  return (
    <div className="relative isolate flex min-h-dvh flex-1 flex-col items-center justify-center px-4 py-12">
      <BackgroundGradientShader className="fixed inset-0 -z-10" />

      {import.meta.env.DEV && DEMO && (
        <div className="fixed top-3.5 right-4 z-10">
          <Tooltip
            align="end"
            content="Tryb demo działa w przeglądarce. Kod „zly” daje błąd 401, a kod „limit” pokazuje limit 429 z odliczaniem."
          >
            <span
              tabIndex={0}
              className="rounded-[8px] border border-line bg-surface/85 px-2.5 py-1 text-[0.8125rem] font-medium text-ink-soft shadow-[0_4px_16px_var(--color-shade)] backdrop-blur-md"
            >
              Tryb demo
            </span>
          </Tooltip>
        </div>
      )}

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, ease: EASE }}
        className="w-full max-w-[25rem]"
      >
        <div
          data-slot="login-card"
          className="overflow-hidden rounded-[20px] border border-line/90 bg-surface/88 shadow-[0_20px_60px_var(--color-shade-strong)] backdrop-blur-xl"
        >
          <div className="flex flex-col items-center border-b border-line/80 px-7 pt-7 pb-6 text-center sm:px-8">
            <AgentMark className="size-11 rounded-[12px]" />
            <h1 className="mt-4 text-[1.5rem] leading-tight font-semibold tracking-[-0.02em] text-ink">
              Wiktor Kulas
            </h1>
            <p className="mt-0.5 text-sm font-medium text-ink-muted">agent rekrutacyjny</p>
            <p id="login-hint" className="mt-3 text-[0.9375rem] leading-relaxed text-ink-soft">
              Kod dostępu znajdziesz w mailu z linkiem.
            </p>
          </div>

          <form className="px-7 pt-6 pb-7 sm:px-8" onSubmit={handleSubmit} noValidate>
            <label htmlFor="access-code" className="mb-1.5 block text-sm font-semibold text-ink">
              Kod dostępu
            </label>

            <InputGroup>
              <InputGroupInput
                id="access-code"
                name="accessCode"
                type={showCode ? "text" : "password"}
                autoComplete="current-password"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                maxLength={200}
                required
                autoFocus
                placeholder="Wpisz lub wklej kod"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value)
                  if (error) setError("")
                }}
                aria-invalid={activeMessage ? true : undefined}
                aria-describedby={activeMessage ? "login-hint login-error" : "login-hint"}
              />
              <InputGroupAddon>
                <InputGroupButton
                  aria-label={showCode ? "Ukryj kod dostępu" : "Pokaż kod dostępu"}
                  aria-pressed={showCode}
                  onClick={() => setShowCode((prev) => !prev)}
                >
                  {showCode ? <EyeOffIcon className="size-[18px]" /> : <EyeIcon className="size-[18px]" />}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>

            <div id="login-error" role="alert" aria-live="polite" className="mt-3 min-h-[1.25rem]">
              {activeMessage && (
                <div
                  className={
                    cooling
                      ? "flex items-start gap-2.5 rounded-[12px] border border-ochre-line bg-ochre-wash px-3.5 py-2.5 text-sm leading-snug font-medium text-ochre-ink tabular-nums"
                      : "flex items-start gap-2.5 rounded-[12px] border border-danger/25 bg-danger-wash px-3.5 py-2.5 text-sm leading-snug font-medium text-danger"
                  }
                >
                  {cooling ? (
                    <ClockIcon className="mt-0.5 size-4 shrink-0" />
                  ) : (
                    <AlertIcon className="mt-0.5 size-4 shrink-0" />
                  )}
                  <span>{activeMessage}</span>
                </div>
              )}
            </div>

            <Button
              type="submit"
              disabled={checking || cooling}
              aria-busy={checking || undefined}
              className="group mt-3 h-11 w-full rounded-[12px] tabular-nums"
            >
              {checking ? (
                <>
                  <Spinner />
                  Sprawdzam
                </>
              ) : cooling ? (
                `Spróbuj ponownie za ${formatCountdown(secondsLeft)}`
              ) : (
                <>
                  Wejdź
                  <ArrowRightIcon className="size-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5" />
                </>
              )}
            </Button>
          </form>
        </div>

        <p className="mt-5 text-center text-[0.8125rem] leading-relaxed text-ink-soft">
          <a
            href="/docs/"
            className="rounded-[4px] underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink hover:decoration-ink-soft"
          >
            Dostęp przez API
          </a>
        </p>
      </motion.div>
    </div>
  )
}
