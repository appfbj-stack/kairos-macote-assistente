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
});
