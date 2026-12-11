import { describe, expect, it, vi } from "vitest";
import {
  analyzeImageBuffer,
  detectWahaImageMedia,
} from "@/lib/vision/image-provider";

describe("KAIROS WhatsApp Image & PIX Vision (Phase 4)", () => {
  it("detects images with or without captions while ignoring stickers, text and audio", () => {
    expect(
      detectWahaImageMedia({
        type: "image",
        body: "Esse é o comprovante",
        media: { url: "http://localhost:3000/api/files/pix1.jpg", mimetype: "image/jpeg" },
      }),
    ).toEqual({
      isImage: true,
      mediaUrl: "http://localhost:3000/api/files/pix1.jpg",
      mimetype: "image/jpeg",
      caption: "Esse é o comprovante",
    });

    expect(
      detectWahaImageMedia({
        type: "unknown",
        _data: { Message: { imageMessage: { caption: "Foto da peça" } } },
        mediaUrl: "/api/files/peca.png",
        mimetype: "image/png",
      }),
    ).toEqual({
      isImage: true,
      mediaUrl: "/api/files/peca.png",
      mimetype: "image/png",
      caption: "Foto da peça",
    });

    expect(
      detectWahaImageMedia({
        type: "sticker",
        media: { url: "/api/files/s.webp", mimetype: "image/webp" },
      }).isImage,
    ).toBe(false);

    expect(
      detectWahaImageMedia({
        type: "ptt",
        media: { url: "/api/files/a.ogg", mimetype: "audio/ogg" },
      }).isImage,
    ).toBe(false);

    expect(
      detectWahaImageMedia({
        body: "Olá, qual o horário?",
      }).isImage,
    ).toBe(false);

    expect(
      detectWahaImageMedia({
        type: "chat",
        body: "Ok",
        hasMedia: false,
      }).isImage,
    ).toBe(false);

    expect(
      detectWahaImageMedia({
        body: "Texto simples",
        _data: { Message: { conversation: "Texto simples" } },
      }).isImage,
    ).toBe(false);
  });

  it("analyzes images via Gemini, OpenRouter, OpenAI with failover and detects PIX receipts", async () => {
    const buf = Buffer.from("fake-jpeg-bytes");

    const noKey = await analyzeImageBuffer(buf, "image/jpeg", "", {
      geminiApiKey: "",
      openrouterApiKey: "",
      openaiApiKey: "",
      minimaxApiKey: "",
    });
    expect(noKey).toEqual({ ok: false, reason: "no_vision_provider_configured" });

    // 1) Gemini detects PIX receipt
    const geminiFetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toContain("generativelanguage.googleapis.com");
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: "[COMPROVANTE PIX] Valor R$ 197,00 pago em 04/12/2026 por João Silva para KAIROS Tecnologia.",
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const gemRes = await analyzeImageBuffer(buf, "image/jpeg", "Segue o pix", {
      geminiApiKey: "gem-test",
      openrouterApiKey: "",
      openaiApiKey: "",
      fetchImpl: geminiFetch,
    });
    expect(gemRes).toEqual({
      ok: true,
      provider: "gemini",
      isPixReceipt: true,
      description:
        "[COMPROVANTE PIX] Valor R$ 197,00 pago em 04/12/2026 por João Silva para KAIROS Tecnologia.",
    });

    // 2) Failover from 429 Gemini to OpenRouter data URI
    const failoverFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response("rate limit", { status: 429 });
      }
      expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
      const parsed = JSON.parse(String(init?.body ?? "{}")) as {
        messages?: Array<{
          content?: Array<{ type?: string; image_url?: { url?: string } }>;
        }>;
      };
      expect(parsed.messages?.[0]?.content?.[1]?.image_url?.url).toContain("data:image/jpeg;base64,");
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Foto de pastilha de freio dianteira código PF-204." } }],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const orRes = await analyzeImageBuffer(buf, "image/jpeg", "", {
      geminiApiKey: "gem-limit",
      openrouterApiKey: "or-key",
      openaiApiKey: "",
      fetchImpl: failoverFetch,
    });
    expect(orRes).toEqual({
      ok: true,
      provider: "openrouter",
      isPixReceipt: false,
      description: "Foto de pastilha de freio dianteira código PF-204.",
    });

    // 3) OpenAI fallback directly
    const oaFetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe("https://api.openai.com/v1/chat/completions");
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Receita médica solicitando exame de sangue." } }],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const oaRes = await analyzeImageBuffer(buf, "image/png", "", {
      geminiApiKey: "",
      openrouterApiKey: "",
      openaiApiKey: "oa-key",
      fetchImpl: oaFetch,
    });
    expect(oaRes).toEqual({
      ok: true,
      provider: "openai",
      isPixReceipt: false,
      description: "Receita médica solicitando exame de sangue.",
    });

    // 4) MiniMax vision fallback stripping <think> tags and detecting PIX receipt
    const mmFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://api.minimax.io/v1/chat/completions");
      const parsed = JSON.parse(String(init?.body ?? "{}")) as {
        model?: string;
        messages?: Array<{
          content?: Array<{ type?: string; image_url?: { url?: string } }>;
        }>;
      };
      expect(parsed.model).toBe("MiniMax-M3.1-Flash");
      expect(parsed.messages?.[0]?.content?.[1]?.image_url?.url).toContain("data:image/jpeg;base64,");
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  "<think>Verificando imagem de comprovante.</think>[COMPROVANTE PIX] Valor R$ 97,00 pago em 05/12/2026.",
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const mmRes = await analyzeImageBuffer(buf, "image/jpeg", "Comprovante", {
      geminiApiKey: "",
      openrouterApiKey: "",
      openaiApiKey: "",
      minimaxApiKey: "mm-vision-key",
      minimaxVisionModel: "MiniMax-M3.1-Flash",
      fetchImpl: mmFetch,
    });
    expect(mmRes).toEqual({
      ok: true,
      provider: "minimax",
      isPixReceipt: true,
      description: "[COMPROVANTE PIX] Valor R$ 97,00 pago em 05/12/2026.",
    });
  });
});
