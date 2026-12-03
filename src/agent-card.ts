import { APP_NAME } from "./config";

export function buildAgentCard(origin: string) {
  return {
    name: APP_NAME,
    description:
      "Agent rekrutacyjny reprezentujący kandydata Wiktora Kulasa. Odpowiada wyłącznie na podstawie zweryfikowanej bazy wiedzy o doświadczeniu, projektach i umiejętnościach.",
    url: origin,
    version: "1.0.0",
    documentationUrl: `${origin}/docs`,
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
    },
    authentication: {
      schemes: ["Bearer"],
      credentials: "Wymagany token dostępowy w nagłówku Authorization: Bearer <token>.",
    },
    defaultInputModes: ["text/plain", "application/json"],
    defaultOutputModes: ["application/json"],
    endpoints: {
      rest: `${origin}/api/v1/chat`,
      mcp: `${origin}/mcp`,
      openapi: `${origin}/openapi.json`,
      health: `${origin}/api/v1/health`,
    },
    skills: [
      {
        id: "ask_wiktor_agent",
        name: "Pytania rekrutacyjne o Wiktora Kulasa",
        description:
          "Udziela zweryfikowanych odpowiedzi na temat doświadczenia, technologii, projektów i dostępności Wiktora Kulasa.",
        tags: ["rekrutacja", "cv", "kandydat"],
        examples: [
          "Jakie Wiktor ma doświadczenie z Cloudflare Workers i TypeScript?",
          "Nad jakimi projektami ostatnio pracował?",
        ],
      },
    ],
  };
}
