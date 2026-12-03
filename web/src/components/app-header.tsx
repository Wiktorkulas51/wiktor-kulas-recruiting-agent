import { AgentMark, LogoutIcon, NewChatIcon, SidebarIcon } from "@/components/icons"
import { IconButton, Tooltip } from "@/components/ui/tooltip"
import { DEMO } from "@/lib/api"

type AppHeaderProps = {
  screen: "login" | "chat"
  sidebarOpen: boolean
  onToggleSidebar: () => void
  onNewChat: () => void
  onLogout: () => void
  loggingOut: boolean
}

export function AppHeader({
  screen,
  sidebarOpen,
  onToggleSidebar,
  onNewChat,
  onLogout,
  loggingOut,
}: AppHeaderProps) {
  return (
    <header className="relative z-10 flex h-14 shrink-0 items-center justify-between gap-4 px-3 sm:px-4">
      <div className="flex items-center gap-1.5">
        {screen === "chat" && (
          <Tooltip content={sidebarOpen ? "Ukryj historię" : "Historia rozmów"} align="start" labelOnly>
            <IconButton
              label={sidebarOpen ? "Ukryj historię" : "Historia rozmów"}
              aria-expanded={sidebarOpen}
              onClick={onToggleSidebar}
            >
              <SidebarIcon className="size-[19px]" />
            </IconButton>
          </Tooltip>
        )}
        <h1 className="flex items-center gap-2.5 pl-1">
          <AgentMark className="size-8" />
          <span className="flex flex-col leading-tight">
            <span className="text-[0.9375rem] font-semibold text-ink">Wiktor Kulas</span>
            <span className="sr-only">, </span>
            <span className="text-[0.8125rem] text-ink-muted">agent rekrutacyjny</span>
          </span>
        </h1>
      </div>

      <div className="flex items-center gap-1">
        {import.meta.env.DEV && DEMO && (
          <Tooltip
            align="end"
            content="Odpowiedzi powstają w przeglądarce, bez serwera. Kod „zly” daje błąd logowania, a słowa 400, 401, 429, 503 lub „sieć” w pytaniu pokazują stany błędów."
          >
            <span tabIndex={0} className="mr-1.5 rounded-[7px] border border-line px-2 py-0.5 text-[0.8125rem] font-medium text-ink-soft">
              Tryb demo
            </span>
          </Tooltip>
        )}
        {screen === "chat" && (
          <>
            <Tooltip content="Nowa rozmowa" align="end" labelOnly>
              <IconButton label="Nowa rozmowa" onClick={onNewChat}>
                <NewChatIcon className="size-[19px]" />
              </IconButton>
            </Tooltip>
            <Tooltip content="Wyloguj" align="end" labelOnly>
              <IconButton label="Wyloguj" onClick={onLogout} disabled={loggingOut}>
                <LogoutIcon className="size-[19px]" />
              </IconButton>
            </Tooltip>
          </>
        )}
      </div>
    </header>
  )
}
