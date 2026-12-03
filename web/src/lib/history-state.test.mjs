import assert from "node:assert/strict"
import test from "node:test"
import { appendExchange, createMessageId, historyStorageKey } from "./history-state.ts"

function conversation(id) {
  return { id, title: id, createdAt: 1, updatedAt: 1, messages: [] }
}

function history(conversations, activeId = null, clearedAtId = null) {
  return { version: 1, activeId, clearedAtId, conversations }
}

function exchange(id, time, isNew = false, clearedAtId = null) {
  return [
    { id, isNew, clearedAtId },
    { kind: "user", id: `question-${time}`, text: "Pytanie", createdAt: time - 1 },
    { kind: "assistant", id: `answer-${time}`, text: "Odpowiedź", grounded: true, createdAt: time },
  ]
}

test("appends to the conversation captured at send time, independent of the selected conversation", () => {
  const other = conversation("other")
  const latest = history([conversation("original"), other], other.id)
  const updated = appendExchange(latest, ...exchange("original", 10))

  assert.equal(updated.activeId, other.id)
  assert.equal(updated.conversations[0].id, "original")
  assert.equal(updated.conversations[0].updatedAt, 10)
  assert.strictEqual(updated.conversations[1], other)
})

test("merges two exchanges into the latest conversations and keeps the most recent timestamp", () => {
  const latest = history([conversation("a"), conversation("b")])
  const first = appendExchange(latest, ...exchange("a", 30))
  const second = appendExchange(first, ...exchange("b", 20))
  const third = appendExchange(second, ...exchange("a", 10))

  assert.deepEqual(third.conversations.map(({ id, updatedAt }) => [id, updatedAt]), [["a", 30], ["b", 20]])
  assert.deepEqual(third.conversations[0].messages.map(({ id }) => id), [
    "question-30", "answer-30", "question-10", "answer-10",
  ])
  assert.equal(third.conversations[1].messages.length, 2)
})

test("drops pending exchanges for a deleted conversation or a draft started before clear all", () => {
  const deleted = history([])
  const cleared = history([], null, "clear-id")

  assert.strictEqual(appendExchange(deleted, ...exchange("deleted", 10)), deleted)
  assert.strictEqual(appendExchange(cleared, ...exchange("draft", 10, true)), cleared)
  assert.equal(appendExchange(cleared, ...exchange("new", 20, true, "clear-id")).conversations[0].title, "Pytanie")
})

test("generates unique UUIDs that do not collide with legacy message ids", () => {
  const ids = Array.from({ length: 100 }, createMessageId)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) {
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    assert.doesNotMatch(id, /^m\d+$/)
  }
})

test("namespaces history storage keys by trimmed session label", () => {
  const keyA = historyStorageKey("wk-agent-history:v1", "recruiter-a")
  const keyB = historyStorageKey("wk-agent-history:v1", "recruiter-b")
  assert.notEqual(keyA, keyB)
  assert.equal(keyA, "wk-agent-history:v1:recruiter-a")
  assert.equal(historyStorageKey("wk-agent-history:v1", "  recruiter-a  "), keyA)
  assert.equal(historyStorageKey("wk-agent-history:v1", "team:pl/1"), "wk-agent-history:v1:team%3Apl%2F1")
  assert.throws(() => historyStorageKey("wk-agent-history:v1", "   "))
})
