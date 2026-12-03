import { APP_NAME, LIMITS } from "./config";

export function buildOpenApiSpec(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: APP_NAME,
      version: "1.0.0",
      description:
        "Bezstanowe API oraz endpoint MCP dla agenta rekrutacyjnego reprezentującego kandydata Wiktora Kulasa.",
    },
    servers: [{ url: origin }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Token dostępowy przekazany w nagłówku Authorization: Bearer <token>.",
        },
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "session",
          description: "Podpisane ciasteczko sesji ustawiane przez POST /api/v1/session.",
        },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                scope: {
                  type: "string",
                  enum: ["minute", "daily"],
                  description: "Zakres przekroczonego limitu przy HTTP 429.",
                },
              },
            },
          },
        },
        HistoryItem: {
          type: "object",
          required: ["role", "content"],
          properties: {
            role: { type: "string", enum: ["user", "assistant"] },
            content: {
              type: "string",
              minLength: 1,
              maxLength: LIMITS.maxMessageChars,
            },
          },
        },
        ChatRequest: {
          type: "object",
          required: ["message"],
          properties: {
            message: {
              type: "string",
              minLength: 1,
              maxLength: LIMITS.maxMessageChars,
            },
            history: {
              type: "array",
              maxItems: LIMITS.maxHistoryItems,
              items: { $ref: "#/components/schemas/HistoryItem" },
            },
          },
        },
        ChatResponse: {
          type: "object",
          required: ["answer", "grounded", "language", "usage", "limits"],
          properties: {
            answer: { type: "string" },
            grounded: { type: "boolean" },
            language: { type: "string" },
            usage: {
              type: "object",
              required: ["inputTokens", "outputTokens", "costUsd"],
              properties: {
                inputTokens: { type: "integer" },
                outputTokens: { type: "integer" },
                costUsd: { type: "number" },
              },
            },
            limits: {
              type: "object",
              required: ["remainingToday"],
              properties: {
                remainingToday: { type: "integer" },
              },
            },
          },
        },
        SessionRequest: {
          type: "object",
          required: ["accessCode"],
          properties: {
            accessCode: { type: "string", minLength: 1 },
          },
        },
        JsonRpcRequest: {
          type: "object",
          required: ["jsonrpc", "method"],
          properties: {
            jsonrpc: { type: "string", const: "2.0" },
            id: {
              oneOf: [{ type: "string" }, { type: "integer" }, { type: "null" }],
            },
            method: {
              type: "string",
              enum: [
                "initialize",
                "notifications/initialized",
                "ping",
                "tools/list",
                "tools/call",
              ],
            },
            params: {
              type: "object",
              additionalProperties: true,
            },
          },
        },
      },
    },
    paths: {
      "/api/v1/health": {
        get: {
          summary: "Sprawdzenie dostępności usługi",
          security: [],
          responses: {
            "200": {
              description: "Usługa działa poprawnie",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["status"],
                    properties: {
                      status: { type: "string", const: "ok" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/v1/session": {
        post: {
          summary: "Utworzenie sesji webowej na podstawie kodu dostępu",
          security: [],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SessionRequest" },
              },
            },
          },
          responses: {
            "200": { description: "Sesja utworzona, ustawiono ciasteczko HttpOnly" },
            "400": {
              description: "Błąd walidacji",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "401": {
              description: "Nieprawidłowy lub wygasły kod dostępu",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "413": {
              description: "Treść żądania przekracza dozwolony rozmiar (4 KB)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "429": {
              description:
                "Zbyt wiele nieudanych prób logowania (nagłówek Retry-After, error.scope: minute)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "503": {
              description: "Sesje webowe chwilowo niedostępne (code: service_unavailable)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
        delete: {
          summary: "Wylogowanie i usunięcie ciasteczka sesji",
          security: [],
          responses: {
            "200": { description: "Sesja zakończona" },
          },
        },
      },
      "/api/v1/chat": {
        post: {
          summary: "Zadanie pytania agentowi rekrutacyjnemu",
          security: [{ bearerAuth: [] }, { sessionCookie: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ChatRequest" },
              },
            },
          },
          responses: {
            "200": {
              description: "Odpowiedź agenta",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ChatResponse" },
                },
              },
            },
            "400": {
              description: "Błąd walidacji wejścia",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "401": {
              description: "Brak autoryzacji lub nieprawidłowy token",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "413": {
              description: "Treść żądania przekracza dozwolony rozmiar (32 KB)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "429": {
              description:
                "Przekroczono limit zapytań (nagłówek Retry-After, error.scope: minute albo daily)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "502": {
              description:
                "Błąd po stronie modelu (code: upstream_error); szczegóły nie są zwracane, można ponowić później",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "503": {
              description:
                "Wyczerpano budżet (code: budget_exhausted) lub usługa niedostępna (code: service_unavailable)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
      "/mcp": {
        post: {
          summary: "Bezstanowy endpoint MCP (Streamable HTTP, JSON-RPC 2.0)",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/JsonRpcRequest" },
              },
            },
          },
          responses: {
            "200": {
              description:
                "Odpowiedź JSON-RPC 2.0 albo wynik narzędzia (błędy wykonania narzędzia, np. limit, budżet, upstream, zwracane są jako result z isError: true)",
            },
            "202": { description: "Przyjęto powiadomienie MCP" },
            "400": {
              description:
                "Nieprawidłowy JSON-RPC, nieznane narzędzie albo nieobsługiwana wersja w nagłówku MCP-Protocol-Version",
            },
            "401": { description: "Brak lub nieprawidłowy token Bearer" },
            "403": { description: "Niedozwolony nagłówek Origin" },
            "405": { description: "Metoda inna niż POST (nagłówek Allow: POST)" },
            "413": { description: "Treść żądania przekracza dozwolony rozmiar (32 KB)" },
          },
        },
      },
      "/.well-known/agent.json": {
        get: {
          summary: "Karta odkrywania agenta (REST i MCP)",
          security: [],
          responses: {
            "200": { description: "Karta odkrywania agenta (REST i MCP)" },
          },
        },
      },
    },
  };
}
