import { describe, expect, it, vi } from "vitest";
import {
  detectWahaAudioMedia,
  synthesizeSpeechBuffer,
  transcribeAudioBuffer,
} from "@/lib/voice/audio-provider";
import { WahaGowsAdapter } from "@/lib/whatsapp/waha-gows";

describe("KAIROS Voice & WhatsApp Audio (Phase 2)", () => {
  it("detects voice notes and audio messages while ignoring text or images", () => {
    expect(
      detectWahaAudioMedia({
        type: "ptt",
        hasMedia: true,
        media: { url: "http://localhost:3000/api/files/audio1.ogg", mimetype: "audio/ogg; codecs=opus" },
      }),
    ).toEqual({
      isAudio: true,
      mediaUrl: "http://localhost:3000/api/files/audio1.ogg",
      mimetype: "audio/ogg; codecs=opus",
    });

    expect(
      detectWahaAudioMedia({
        type: "unknown",
        _data: { Message: { audioMessage: { seconds: 8 } } },
        mediaUrl: "/api/files/a2.ogg",
      }),
    ).toEqual({
      isAudio: true,
      mediaUrl: "/api/files/a2.ogg",
      mimetype: "audio/ogg; codecs=opus",
    });

    expect(
      detectWahaAudioMedia({
        type: "image",
        media: { url: "http://localhost:3000/api/files/img.jpg", mimetype: "image/jpeg" },
      }).isAudio,
    ).toBe(false);
  });

  it("transcribes audio using Gemini, OpenAI Whisper, or returns graceful fallback when unconfigured", async () => {
    const buf = Buffer.from("fake-ogg-bytes");

    const noKey = await transcribeAudioBuffer(buf, "audio/ogg", {
      geminiApiKey: "",
      openaiApiKey: "",
      openrouterApiKey: "",
      minimaxApiKey: "",
    });
    expect(noKey).toEqual({ ok: false, reason: "no_stt_provider_configured" });

    const geminiFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Quero agendar para amanhã às dez" }] } }],
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const geminiRes = await transcribeAudioBuffer(buf, "audio/ogg; codecs=opus", {
      geminiApiKey: "gem-test",
      openaiApiKey: "",
      openrouterApiKey: "",
      fetchImpl: geminiFetch,
    });
    expect(geminiRes).toEqual({
      ok: true,
      text: "Quero agendar para amanhã às dez",
      provider: "gemini",
    });

    const openaiFetch = vi.fn(async () =>
      new Response(JSON.stringify({ text: "Qual o preço do alinhamento?" }), { status: 200 }),
    ) as unknown as typeof fetch;

    const openaiRes = await transcribeAudioBuffer(buf, "audio/ogg", {
      geminiApiKey: "",
      openaiApiKey: "oa-test",
      openrouterApiKey: "",
      fetchImpl: openaiFetch,
    });
    expect(openaiRes).toEqual({
      ok: true,
      text: "Qual o preço do alinhamento?",
      provider: "openai_whisper",
    });

    // OpenRouter audio input_audio + automatic failover when Gemini returns 500
    const failoverSttFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response("quota exceeded", { status: 429 });
      }
      expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
      const parsed = JSON.parse(String(init?.body ?? "{}")) as {
        messages?: Array<{ content?: Array<{ type?: string; input_audio?: { format?: string } }> }>;
      };
      expect(parsed.messages?.[0]?.content?.[1]?.type).toBe("input_audio");
      expect(parsed.messages?.[0]?.content?.[1]?.input_audio?.format).toBe("ogg");
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Transcrição via OpenRouter" } }],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const openrouterRes = await transcribeAudioBuffer(buf, "audio/ogg; codecs=opus", {
      geminiApiKey: "gem-failing",
      openaiApiKey: "",
      openrouterApiKey: "or-stt-key",
      fetchImpl: failoverSttFetch,
    });
    expect(openrouterRes).toEqual({
      ok: true,
      text: "Transcrição via OpenRouter",
      provider: "openrouter_audio",
    });

    // MiniMax Speech-to-Text (ASR) endpoint
    const mmAsrFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://api.minimax.io/v1/speech_to_text");
      expect(init?.body).toBeInstanceOf(FormData);
      const form = init?.body as FormData;
      expect(form.get("model")).toBe("asr-1.0");
      expect(form.get("response_format")).toBe("json");
      expect(form.get("stream")).toBe("false");
      return new Response(
        JSON.stringify({
          text: "Oi, gostaria de confirmar meu horário para sexta.",
          base_resp: { status_code: 0, status_msg: "success" },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const mmAsrRes = await transcribeAudioBuffer(buf, "audio/ogg; codecs=opus", {
      geminiApiKey: "",
      openaiApiKey: "",
      openrouterApiKey: "",
      minimaxApiKey: "mm-asr-key",
      fetchImpl: mmAsrFetch,
    });
    expect(mmAsrRes).toEqual({
      ok: true,
      text: "Oi, gostaria de confirmar meu horário para sexta.",
      provider: "minimax_asr",
    });
  });

  it("synthesizes speech via OpenAI TTS, MiniMax T2A hex decoding, and handles missing keys", async () => {
    const missing = await synthesizeSpeechBuffer("Olá!", {
      openaiApiKey: "",
      minimaxApiKey: "",
    });
    expect(missing).toEqual({ ok: false, reason: "no_tts_provider_configured" });

    const oaFetch = vi.fn(async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }),
    ) as unknown as typeof fetch;
    const oaRes = await synthesizeSpeechBuffer("Horário confirmado!", {
      openaiApiKey: "oa-test",
      minimaxApiKey: "",
      fetchImpl: oaFetch,
    });
    expect(oaRes.ok).toBe(true);
    if (oaRes.ok) {
      expect(oaRes.provider).toBe("openai_tts");
      expect(oaRes.mimetype).toContain("audio/ogg");
      expect(oaRes.buffer.length).toBe(4);
    }

    const minimaxHex = Buffer.from("ID3mp3").toString("hex");
    const mmFetch = vi.fn(async () =>
      new Response(JSON.stringify({ data: { audio: minimaxHex } }), { status: 200 }),
    ) as unknown as typeof fetch;
    const mmRes = await synthesizeSpeechBuffer("Horário confirmado!", {
      openaiApiKey: "",
      minimaxApiKey: "mm-test",
      fetchImpl: mmFetch,
    });
    expect(mmRes.ok).toBe(true);
    if (mmRes.ok) {
      expect(mmRes.provider).toBe("minimax_t2a");
      expect(mmRes.mimetype).toBe("audio/mpeg");
      expect(mmRes.buffer.toString()).toBe("ID3mp3");
    }
  });

  it("protects downloadMedia against SSRF and sends voice notes with @s.whatsapp.net fallback", async () => {
    const fetchCalls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      fetchCalls.push(url);
      if (url === "http://waha-gows:3000/api/files/voice.ogg") {
        expect((init?.headers as Record<string, string>)["X-Api-Key"]).toBe("key");
        return new Response(new Uint8Array([9, 8, 7]), {
          status: 200,
          headers: { "content-type": "audio/ogg" },
        });
      }
      if (url.includes("/api/contacts/check-exists")) {
        return new Response(JSON.stringify({ numberExists: false }), { status: 200 });
      }
      if (url.endsWith("/api/sendVoice")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          chatId?: string;
          file?: { data?: string };
        };
        expect(body.file?.data).toBe(Buffer.from([9, 8, 7]).toString("base64"));
        if (body.chatId?.endsWith("@c.us")) {
          return new Response("no LID found", { status: 500 });
        }
        return new Response(JSON.stringify({ id: "voice_msg_1" }), { status: 201 });
      }
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;

    const adapter = new WahaGowsAdapter({
      baseUrl: "http://waha-gows:3000",
      apiKey: "key",
      webhookSecret: "sec",
      fetchImpl: fetchMock,
    });

    // External host rejected cleanly without fetching
    const blocked = await adapter.downloadMedia("https://evil.example.com/secret.ogg");
    expect(blocked).toBeNull();
    expect(fetchCalls).not.toContain("https://evil.example.com/secret.ogg");

    // Localhost URL returned by WAHA inside Docker gets rewritten safely to baseUrl
    const downloaded = await adapter.downloadMedia("http://localhost:3000/api/files/voice.ogg");
    expect(downloaded?.buffer.length).toBe(3);

    const sent = await adapter.sendVoice(
      "ka_abc",
      "5515991710080",
      Buffer.from([9, 8, 7]),
      "audio/ogg; codecs=opus",
    );
    expect(sent.externalId).toBe("voice_msg_1");
  });
});
