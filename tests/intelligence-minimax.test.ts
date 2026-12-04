import { describe, expect, it, vi } from "vitest";
import {
  assertAgentRoleCanPerform,
  callKairosIntelligence,
  RolePermissionError,
  stripReasoningTags,
} from "@/lib/intelligence/client";

describe("MiniMax + KAIROS Intelligence client", () => {
  it("remove blocos <think>...</think> das respostas do modelo", () => {
    const cleaned = stripReasoningTags(
      "<think>raciocinio interno</think>\n\nOlá! Atendemos de segunda a sexta das 08h às 18h.",
    );
    expect(cleaned).toBe("Olá! Atendemos de segunda a sexta das 08h às 18h.");
  });

  it("chama MiniMax /chat/completions quando MINIMAX_API_KEY está configurada", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          model: "MiniMax-M3.1-Flash",
          choices: [
            {
              message: {
                content: "<think>ok</think>Claro! Temos horários amanhã às 10h.",
              },
            },
          ],
          usage: { prompt_tokens: 120, completion_tokens: 18 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await callKairosIntelligence(
      {
        tenantId: "tenant-1",
        role: "customer_attendant",
        channel: "whatsapp",
        senderPhone: "5511999999999",
        message: "Tem horário amanhã?",
        context: {
          companyName: "Clínica Vida",
          servicesSummary: "Consultas e exames",
        },
      },
      {
        baseUrl: "",
        internalSecret: "",
        minimaxApiKey: "fake-minimax-key",
        minimaxBaseUrl: "https://api.minimax.io/v1",
        minimaxModel: "MiniMax-M3.1-Flash",
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.reply).toBe("Claro! Temos horários amanhã às 10h.");
    expect(result.model).toBe("MiniMax-M3.1-Flash");
    expect(result.promptTokens).toBe(120);
    expect(result.completionTokens).toBe(18);
  });

  it("mantém bloqueio estrito contra ações administrativas pelo atendente final", () => {
    expect(() =>
      assertAgentRoleCanPerform("customer_attendant", "update_config"),
    ).toThrow(RolePermissionError);
  });

  it("suporta OpenRouter, OpenAI, Gemini e failover automático entre provedores", async () => {
    // 1) OpenRouter direto com HTTP-Referer, X-Title e <kairos_actions>
    const orFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://openrouter.ai/api/v1/chat/completions");
      const headers = init?.headers as Record<string, string>;
      expect(headers["HTTP-Referer"]).toBe("https://assistente.kairostecnologia.cloud");
      expect(headers["X-Title"]).toBe("KAIROS Assistente");
      return new Response(
        JSON.stringify({
          model: "google/gemini-2.5-flash",
          choices: [
            {
              message: {
                content:
                  'Combinado!<kairos_actions>{"actions":[{"type":"create_task","title":"Retornar cliente","priority":"high"}]}</kairos_actions>',
              },
            },
          ],
          usage: { prompt_tokens: 80, completion_tokens: 15 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const orRes = await callKairosIntelligence(
      {
        tenantId: "t1",
        role: "customer_attendant",
        channel: "whatsapp",
        message: "Preciso falar com gerente",
      },
      {
        baseUrl: "",
        internalSecret: "",
        minimaxApiKey: "",
        openrouterApiKey: "or-key",
        openaiApiKey: "",
        geminiApiKey: "",
        fetchImpl: orFetch,
      },
    );
    expect(orRes.reply).toBe("Combinado!");
    expect(orRes.actions).toHaveLength(1);
    expect(orRes.toolCalls).toBe(1);

    // 2) Gemini direto
    const gemFetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toContain("generativelanguage.googleapis.com");
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Olá pelo Gemini!" }] } }],
          usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 6 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const gemRes = await callKairosIntelligence(
      {
        tenantId: "t1",
        role: "customer_attendant",
        channel: "whatsapp",
        message: "Oi",
      },
      {
        baseUrl: "",
        internalSecret: "",
        minimaxApiKey: "",
        openrouterApiKey: "",
        openaiApiKey: "",
        geminiApiKey: "gem-key",
        fetchImpl: gemFetch,
      },
    );
    expect(gemRes.reply).toBe("Olá pelo Gemini!");
    expect(gemRes.promptTokens).toBe(40);

    // 3) OpenAI direto + failover quando MiniMax retorna 500 -> OpenRouter assume
    const oaFetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe("https://api.openai.com/v1/chat/completions");
      return new Response(
        JSON.stringify({
          model: "gpt-4o-mini",
          choices: [{ message: { content: "Olá pela OpenAI!" } }],
          usage: { prompt_tokens: 30, completion_tokens: 5 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const oaRes = await callKairosIntelligence(
      {
        tenantId: "t1",
        role: "customer_attendant",
        channel: "whatsapp",
        message: "Oi",
      },
      {
        baseUrl: "",
        internalSecret: "",
        minimaxApiKey: "",
        openrouterApiKey: "",
        openaiApiKey: "oa-key",
        geminiApiKey: "",
        fetchImpl: oaFetch,
      },
    );
    expect(oaRes.reply).toBe("Olá pela OpenAI!");

    const failoverFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("api.minimax.io")) {
        return new Response("upstream error", { status: 500 });
      }
      return new Response(
        JSON.stringify({
          model: "google/gemini-2.5-flash",
          choices: [{ message: { content: "Respondido via OpenRouter fallback!" } }],
          usage: { prompt_tokens: 50, completion_tokens: 8 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const failoverRes = await callKairosIntelligence(
      {
        tenantId: "t1",
        role: "customer_attendant",
        channel: "whatsapp",
        message: "Oi",
      },
      {
        baseUrl: "",
        internalSecret: "",
        preferredProvider: "minimax",
        minimaxApiKey: "mm-key",
        openrouterApiKey: "or-key",
        openaiApiKey: "",
        geminiApiKey: "",
        fetchImpl: failoverFetch,
      },
    );
    expect(failoverRes.reply).toBe("Respondido via OpenRouter fallback!");
  });
});
