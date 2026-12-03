export type StoredMessage =
  | { kind: "user"; id: string; text: string; createdAt: number }
  | { kind: "assistant"; id: string; text: string; grounded: boolean; createdAt: number }

export type Conversation = {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: StoredMessage[]
}

export type HistoryStore = {
  version: 1
  activeId: string | null
  clearedAtId: string | null
  conversations: Conversation[]
}

export type ExchangeTarget = {
  id: string
  isNew: boolean
  clearedAtId: HistoryStore["clearedAtId"]
}

export const MAX_CONVERSATIONS = 20

export function historyStorageKey(baseKey: string, label: string): string {
  const clean = label.trim()
  if (!clean) {
    throw new Error("History storage label is required")
  }
  return `${baseKey}:${encodeURIComponent(clean)}`
}

export function createMessageId(): string {
  return crypto.randomUUID()
}

export function orderConversations(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CONVERSATIONS)
}

export function deriveTitle(firstQuestion: string): string {
  const clean = firstQuestion.replace(/\s+/g, " ").trim()
  if (clean.length <= 80) return clean
  return `${clean.slice(0, 77).trimEnd()}...`
}

export function appendExchange(
  store: HistoryStore,
  target: ExchangeTarget,
  userMessage: Extract<StoredMessage, { kind: "user" }>,
  assistantMessage: Extract<StoredMessage, { kind: "assistant" }>,
): HistoryStore {
  if (store.clearedAtId !== target.clearedAtId) return store

  const existing = store.conversations.find((conversation) => conversation.id === target.id)
  if (target.isNew ? existing !== undefined : existing === undefined) return store

  const updated: Conversation = {
    id: target.id,
    title: existing?.title ?? deriveTitle(userMessage.text),
    createdAt: existing?.createdAt ?? userMessage.createdAt,
    updatedAt: Math.max(existing?.updatedAt ?? 0, assistantMessage.createdAt),
    messages: [...(existing?.messages ?? []), userMessage, assistantMessage],
  }
  return {
    ...store,
    conversations: orderConversations([
      updated,
      ...store.conversations.filter((conversation) => conversation.id !== target.id),
    ]),
  }
}
