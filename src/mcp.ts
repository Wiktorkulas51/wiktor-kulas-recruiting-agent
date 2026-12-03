import type { Context } from "hono";
import { handleChatRequest } from "./chat-service";
import { APP_NAME, LIMITS } from "./config";
import { readJsonBodyWithLimit } from "./http";
import type { Env } from "./types";

// MCP 2025-06-18 supports structuredContent and serverInfo.title and removes JSON-RPC batch arrays.
const MCP_PROTOCOL_VERSION = "2025-06-18";
export const SUPPORTED_MCP_PROTOCOL_VERSIONS = new Set(["2025-06-18", "2025-03-26"]);

interface JsonRpcRequest {
  jsonrpc?: unknown;
  id?: string | number | null;
  method?: unknown;
  params?: Record<string, unknown>;
}

function jsonRpcResult(id: string | number | null, result: unknown) {
  return {
    jsonrpc: "2.0",
    id,
    result,
  };
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
) {
  return {
    jsonrpc: "2.0",
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  };
}

const TOOL_DEFINITION = {
  name: "ask_wiktor_agent",
  description:
    "Zadaje pytanie rekrutacyjne agentowi reprezentującemu kandydata Wiktora Kulasa. Odpowiada wyłącznie na podstawie zweryfikowanej bazy wiedzy.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["message"],
    properties: {
      message: {
        type: "string",
        minLength: 1,
        maxLength: LIMITS.maxMessageChars,
        description: "Pytanie rekrutacyjne o doświadczenie, umiejętności lub projekty Wiktora Kulasa.",
      },
      history: {
        type: "array",
        maxItems: LIMITS.maxHistoryItems,
        description: "Opcjonalna historia rozmowy (maksymalnie 10 wiadomości).",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["role", "content"],
          properties: {
            role: { type: "string", enum: ["user", "assistant"] },
            content: { type: "string", minLength: 1, maxLength: LIMITS.maxMessageChars },
          },
        },
      },
    },
  },
};

export async function handleMcpPost(
  c: Context<{ Bindings: Env }>,
  tokenLabel: string
): Promise<Response> {
  const parsed = await readJsonBodyWithLimit(c.req.raw, LIMITS.maxMcpBodyBytes);
  if (!parsed.ok) {
    if (parsed.reason === "too_large") {
      return c.json(
        {
          error: {
            code: "payload_too_large",
            message: "Treść żądania przekracza dozwolony rozmiar.",
          },
        },
        413
      );
    }
    return c.json(jsonRpcError(null, -32700, "Nieprawidłowy JSON w żądaniu MCP."), 400);
  }
  const payload = parsed.data as JsonRpcRequest;

  if (
    typeof payload !== "object" ||
    payload === null ||
    payload.jsonrpc !== "2.0" ||
    typeof payload.method !== "string"
  ) {
    return c.json(
      jsonRpcError(null, -32600, "Nieprawidłowa struktura żądania JSON-RPC 2.0."),
      400
    );
  }

  const id = payload.id ?? null;

  // Notifications carry no id and expect HTTP 202 with empty body in Streamable HTTP
  if (payload.method === "notifications/initialized") {
    return c.body(null, 202);
  }

  if (payload.method === "initialize") {
    const requestedVersion =
      typeof payload.params?.protocolVersion === "string"
        ? payload.params.protocolVersion
        : undefined;
    const protocolVersion =
      requestedVersion && SUPPORTED_MCP_PROTOCOL_VERSIONS.has(requestedVersion)
        ? requestedVersion
        : MCP_PROTOCOL_VERSION;

    return c.json(
      jsonRpcResult(id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: "wiktor-kulas-recruiting-agent",
          title: APP_NAME,
          version: "1.0.0",
        },
      })
    );
  }

  if (payload.method === "ping") {
    return c.json(jsonRpcResult(id, {}));
  }

  if (payload.method === "tools/list") {
    return c.json(
      jsonRpcResult(id, {
        tools: [TOOL_DEFINITION],
      })
    );
  }

  if (payload.method === "tools/call") {
    const params = payload.params;
    const toolName = typeof params?.name === "string" ? params.name : "";
    if (toolName !== TOOL_DEFINITION.name) {
      return c.json(
        jsonRpcError(id, -32602, `Nieznane narzędzie: ${toolName || "(brak nazwy)"}.`),
        400
      );
    }

    const args =
      typeof params?.arguments === "object" && params.arguments !== null
        ? params.arguments
        : {};

    const result = await handleChatRequest({
      rawBody: args,
      tokenLabel,
      env: c.env,
    });

    if (!result.ok) {
      // Per MCP spec, tool execution errors (validation, rate limit, budget, upstream)
      // return HTTP 200 with a JSON-RPC result containing isError: true.
      const errorText =
        result.status === 429 && result.retryAfterSeconds !== undefined
          ? `${result.message} Ponów próbę za ${result.retryAfterSeconds} s.`
          : result.message;
      return c.json(
        jsonRpcResult(id, {
          content: [
            {
              type: "text",
              text: errorText,
            },
          ],
          isError: true,
        }),
        200
      );
    }

    return c.json(
      jsonRpcResult(id, {
        content: [
          {
            type: "text",
            text: result.data.answer,
          },
        ],
        structuredContent: {
          answer: result.data.answer,
          grounded: result.data.grounded,
          language: result.data.language,
          usage: result.data.usage,
          limits: result.data.limits,
        },
        isError: false,
      })
    );
  }

  return c.json(jsonRpcError(id, -32601, `Nieobsługiwana metoda: ${payload.method}`), 400);
}
