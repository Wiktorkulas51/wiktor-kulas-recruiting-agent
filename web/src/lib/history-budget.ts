export const MAX_HISTORY_ITEMS = 10
export const MAX_HISTORY_ITEM_CHARS = 2000
export const MAX_TOTAL_CHAT_CHARS = 12000

export type HistoryTurn = { role: "user" | "assistant"; content: string }

export type HistoryBudgetLimits = {
  maxItems?: number
  maxItemChars?: number
  maxTotalChars?: number
}

// Build history from newest to oldest so a long conversation or a long model
// answer never triggers a 400 overflow error on the next user turn.
export function buildBoundedHistory(
  turns: readonly HistoryTurn[],
  currentMessageLength: number,
  limits: HistoryBudgetLimits = {},
): HistoryTurn[] {
  const maxItems = limits.maxItems ?? MAX_HISTORY_ITEMS
  const maxItemChars = limits.maxItemChars ?? MAX_HISTORY_ITEM_CHARS
  const maxTotalChars = limits.maxTotalChars ?? MAX_TOTAL_CHAT_CHARS

  let remainingChars = Math.max(0, maxTotalChars - Math.max(0, currentMessageLength))
  const selected: HistoryTurn[] = []

  for (let i = turns.length - 1; i >= 0 && selected.length < maxItems; i--) {
    const turn = turns[i]
    if (!turn) continue
    if (turn.content.trim().length === 0) continue
    const content =
      turn.content.length > maxItemChars ? turn.content.slice(0, maxItemChars) : turn.content
    if (content.length > remainingChars) {
      break
    }
    selected.push({ role: turn.role, content })
    remainingChars -= content.length
  }

  selected.reverse()
  return selected
}
