import { LIMITS } from "./config";
import type { ChatHistoryItem, ChatRequestBody } from "./types";

export type ValidationResult =
  | { ok: true; value: { message: string; history: ChatHistoryItem[]; totalChars: number } }
  | { ok: false; message: string };

export function validateChatInput(raw: unknown): ValidationResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, message: "Treść zapytania musi być obiektem JSON." };
  }

  const body = raw as Partial<ChatRequestBody>;
  if (typeof body.message !== "string") {
    return { ok: false, message: "Pole message jest wymagane i musi być tekstem." };
  }

  const trimmedMessage = body.message.trim();
  if (trimmedMessage.length === 0) {
    return { ok: false, message: "Pole message nie może być puste." };
  }

  if (trimmedMessage.length > LIMITS.maxMessageChars) {
    return {
      ok: false,
      message: `Pole message przekracza limit ${LIMITS.maxMessageChars} znaków.`,
    };
  }

  const history: ChatHistoryItem[] = [];
  if (body.history !== undefined) {
    if (!Array.isArray(body.history)) {
      return { ok: false, message: "Pole history musi być tablicą wiadomości." };
    }
    if (body.history.length > LIMITS.maxHistoryItems) {
      return {
        ok: false,
        message: `Historia może zawierać maksymalnie ${LIMITS.maxHistoryItems} wiadomości.`,
      };
    }

    for (let i = 0; i < body.history.length; i++) {
      const item = body.history[i];
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        return { ok: false, message: `Element historii o indeksie ${i} jest nieprawidłowy.` };
      }
      if (item.role !== "user" && item.role !== "assistant") {
        return {
          ok: false,
          message: `Nieprawidłowa rola w historii o indeksie ${i}. Dozwolone: user, assistant.`,
        };
      }
      if (typeof item.content !== "string" || item.content.trim().length === 0) {
        return {
          ok: false,
          message: `Treść w historii o indeksie ${i} musi być niepustym tekstem.`,
        };
      }
      // Truncate overly long history entries instead of rejecting the whole turn,
      // because a long model answer should not poison subsequent messages.
      const content =
        item.content.length > LIMITS.maxMessageChars
          ? item.content.slice(0, LIMITS.maxMessageChars)
          : item.content;
      history.push({ role: item.role, content });
    }
  }

  // Keep the newest history turns that fit within the total character budget
  // alongside the strictly validated current message.
  let remainingHistoryChars = LIMITS.maxTotalChars - trimmedMessage.length;
  const boundedHistory: ChatHistoryItem[] = [];
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i]!;
    if (item.content.length > remainingHistoryChars) {
      break;
    }
    boundedHistory.push(item);
    remainingHistoryChars -= item.content.length;
  }
  boundedHistory.reverse();

  const totalChars =
    trimmedMessage.length + boundedHistory.reduce((sum, item) => sum + item.content.length, 0);

  return {
    ok: true,
    value: {
      message: trimmedMessage,
      history: boundedHistory,
      totalChars,
    },
  };
}
