import { describe, expect, it } from "vitest";

import { detectVoiceIntent, detectVoiceReplyRequest } from "@/lib/voice/voice-request";

describe("KAIROS Voice on Demand (resposta por voz só quando o cliente pede)", () => {
  it("detecta pedidos explícitos de resposta falada", () => {
    expect(detectVoiceReplyRequest("Por favor, me responda falando")).toBe(true);
    expect(detectVoiceReplyRequest("me responda, me dê resposta falando")).toBe(true);
    expect(detectVoiceReplyRequest("me dá a resposta falando")).toBe(true);
    expect(detectVoiceReplyRequest("me responde falado")).toBe(true);
    expect(detectVoiceReplyRequest("responde por voz")).toBe(true);
    expect(detectVoiceReplyRequest("me responde em voz")).toBe(true);
    expect(detectVoiceReplyRequest("manda um áudio")).toBe(true);
    expect(detectVoiceReplyRequest("me manda um audio")).toBe(true);
    expect(detectVoiceReplyRequest("responde em áudio")).toBe(true);
    expect(detectVoiceReplyRequest("fala comigo")).toBe(true);
    expect(detectVoiceReplyRequest("pode falar comigo")).toBe(true);
    expect(detectVoiceReplyRequest("quero que você me fale")).toBe(true);
  });

  it("normaliza acentos, caixa e pontuação", () => {
    expect(detectVoiceReplyRequest("POR FAVOR, ME RESPONDA FALANDO!")).toBe(true);
    expect(detectVoiceReplyRequest("me responde falado, por favor?")).toBe(true);
    expect(detectVoiceReplyRequest("  Me Responda  Em  Voz  ")).toBe(true);
  });

  it("não responde por voz em conversa normal", () => {
    expect(detectVoiceReplyRequest("Qual o preço da revisão?")).toBe(false);
    expect(detectVoiceReplyRequest("Quero agendar para amanhã às 10h")).toBe(false);
    expect(detectVoiceReplyRequest("Boa tarde, tudo bem?")).toBe(false);
    expect(detectVoiceReplyRequest("A empresa fala sobre preços na segunda")).toBe(false);
    expect(detectVoiceReplyRequest("Me diga o horário de funcionamento")).toBe(false);
    expect(detectVoiceReplyRequest("Minha conta é 1234")).toBe(false);
    expect(detectVoiceReplyRequest("")).toBe(false);
    expect(detectVoiceReplyRequest(null)).toBe(false);
    expect(detectVoiceReplyRequest(undefined)).toBe(false);
  });

  it("respeita recusa explícita do pedido por voz", () => {
    expect(detectVoiceReplyRequest("não me responde por voz")).toBe(false);
    expect(detectVoiceReplyRequest("não me responda falando")).toBe(false);
    expect(detectVoiceReplyRequest("sem falar, por favor")).toBe(false);
    expect(detectVoiceReplyRequest("deixa em texto")).toBe(false);
    expect(detectVoiceReplyRequest("prefiro texto")).toBe(false);
    expect(detectVoiceReplyRequest("não, quero ler")).toBe(false);
  });

  it("detecta o pedido dentro de frases agrupadas do mesmo cliente", () => {
    expect(
      detectVoiceReplyRequest("Oi\nQuero saber o preço\nPor favor me responda falando"),
    ).toBe(true);
    expect(detectVoiceReplyRequest("Oi\nTudo bem?\nQuanto custa?")).toBe(false);
  });

  it("não confunde pedido por voz com Audio recebido sem pedido", () => {
    // Cliente mandou áudio, mas não pediu resposta por voz.
    expect(detectVoiceReplyRequest("Quero confirmar meu horário de sexta")).toBe(false);
  });

  it("detecta o pedido para voltar ao texto encerrando o modo voz", () => {
    expect(detectVoiceIntent("responde por texto")).toEqual({
      wantsVoice: false,
      wantsText: true,
    });
    expect(detectVoiceIntent("pode responder por texto")).toEqual({
      wantsVoice: false,
      wantsText: true,
    });
    expect(detectVoiceIntent("deixa em texto")).toEqual({
      wantsVoice: false,
      wantsText: true,
    });
    expect(detectVoiceIntent("prefiro ler")).toEqual({
      wantsVoice: false,
      wantsText: true,
    });
  });

  it("prioriza o pedido de texto sobre o pedido de voz na mesma frase", () => {
    expect(detectVoiceIntent("responde por texto")).toEqual({
      wantsVoice: false,
      wantsText: true,
    });
    expect(detectVoiceIntent("me responde falando")).toEqual({
      wantsVoice: true,
      wantsText: false,
    });
  });

  it("mantem voz pedida e texto pedido em conversas normais", () => {
    expect(detectVoiceIntent("Qual o preço?")).toEqual({
      wantsVoice: false,
      wantsText: false,
    });
    expect(detectVoiceIntent("")).toEqual({ wantsVoice: false, wantsText: false });
  });
});
