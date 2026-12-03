import { DEMO, MAX_HISTORY, type ChatTurn } from "@/lib/api"
import { buildBoundedHistory } from "@/lib/history-budget"

import { historyStorageKey, orderConversations, type Conversation, type HistoryStore, type StoredMessage } from "@/lib/history-state"

export type { Conversation, HistoryStore, StoredMessage } from "@/lib/history-state"

export const HISTORY_STORAGE_KEY = import.meta.env.DEV && DEMO ? "wk-agent-demo-history:v1" : "wk-agent-history:v1"

const EMPTY_STORE: HistoryStore = {
  version: 1,
  activeId: null,
  clearedAtId: null,
  conversations: [],
}

let memoryStore: { key: string; store: HistoryStore } | undefined

export function getHistoryStorageKey(label: string): string {
  return historyStorageKey(HISTORY_STORAGE_KEY, label)
}

export function clearHistoryMemory(): void {
  memoryStore = undefined
}

export function toApiHistory(
  messages: StoredMessage[],
  limit = MAX_HISTORY,
  currentMessageLength = 0,
): ChatTurn[] {
  const turns = messages.map<ChatTurn>((msg) => ({
    role: msg.kind,
    content: msg.text,
  }))
  return buildBoundedHistory(turns, currentMessageLength, { maxItems: limit })
}

function isStoredMessage(raw: unknown): raw is StoredMessage {
  if (!raw || typeof raw !== "object") return false
  const item = raw as Record<string, unknown>
  if (typeof item.id !== "string" || typeof item.text !== "string" || typeof item.createdAt !== "number") {
    return false
  }
  if (item.kind === "user") return true
  if (item.kind === "assistant" && typeof item.grounded === "boolean") return true
  return false
}

function isConversation(raw: unknown): raw is Conversation {
  if (!raw || typeof raw !== "object") return false
  const item = raw as Record<string, unknown>
  if (
    typeof item.id !== "string" ||
    typeof item.title !== "string" ||
    typeof item.createdAt !== "number" ||
    typeof item.updatedAt !== "number" ||
    !Array.isArray(item.messages)
  ) {
    return false
  }
  return item.messages.every(isStoredMessage)
}

export function loadHistory(label: string): HistoryStore {
  const key = getHistoryStorageKey(label)
  if (memoryStore && memoryStore.key === key) return memoryStore.store
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return EMPTY_STORE
    const parsed = JSON.parse(raw) as Partial<HistoryStore> | null
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.conversations)) {
      return EMPTY_STORE
    }
    const conversations = orderConversations(parsed.conversations.filter(isConversation).filter((conv) => conv.messages.length > 0))
    const activeId = conversations.some((conv) => conv.id === parsed.activeId) ? parsed.activeId ?? null : null
    const clearedAtId = typeof parsed.clearedAtId === "string" ? parsed.clearedAtId : null
    return { version: 1, activeId, clearedAtId, conversations }
  } catch {
    return EMPTY_STORE
  }
}

export function updateHistory(label: string, update: (current: HistoryStore) => HistoryStore): Promise<HistoryStore> {
  const key = getHistoryStorageKey(label)
  function write() {
    const current = loadHistory(label)
    const next = update(current)
    if (next === current) return current

    try {
      window.localStorage.setItem(key, JSON.stringify(next))
      if (memoryStore?.key === key) memoryStore = undefined
      return next
    } catch {
      // Preserve current conversations first if the browser runs out of storage.
      const conversations = next.conversations.slice(0, Math.max(1, Math.floor(next.conversations.length / 2)))
      const trimmed = {
        ...next,
        activeId: conversations.some((conv) => conv.id === next.activeId) ? next.activeId : null,
        conversations,
      }
      try {
        window.localStorage.setItem(key, JSON.stringify(trimmed))
        if (memoryStore?.key === key) memoryStore = undefined
        return trimmed
      } catch {
        memoryStore = { key, store: next }
        return next
      }
    }
  }

  // Serializing the read and write prevents two tabs from committing the same snapshot.
  return navigator.locks?.request(key, write) ?? Promise.resolve(write())
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000))
  if (diffSec < 60) return "przed chwilą"
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} min temu`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours} godz. temu`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return "wczoraj"
  if (diffDays < 7) return `${diffDays} dni temu`

  const date = new Date(timestamp)
  const dd = String(date.getDate()).padStart(2, "0")
  const mm = String(date.getMonth() + 1).padStart(2, "0")
  return `${dd}.${mm}.${date.getFullYear()}`
}
