export interface WahaAudioDetection {
  isAudio: boolean;
  mediaUrl: string | null;
  mimetype: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Identifica notas de voz (`ptt`) e áudios recebidos em payloads do WAHA GOWS.
 */
export function detectWahaAudioMedia(
  payload: Record<string, unknown> | null | undefined,
): WahaAudioDetection {
  if (!payload || typeof payload !== "object") {
    return { isAudio: false, mediaUrl: null, mimetype: "audio/ogg; codecs=opus" };
  }

  const msgType = asString(payload.type).toLowerCase();
  const media = asRecord(payload.media);
  const mediaUrl = asString(media?.url) || asString(payload.mediaUrl) || null;
  const rawMime =
    asString(media?.mimetype) || asString(payload.mimetype) || "audio/ogg; codecs=opus";
  const lowerMime = rawMime.toLowerCase();

  const data = asRecord(payload._data);
  const msgLower = asRecord(data?.message);
  const msgUpper = asRecord(data?.Message);
  const hasAudioObj = Boolean(
    asRecord(msgLower?.audioMessage) || asRecord(msgUpper?.audioMessage),
  );

  const isAudio =
    msgType === "ptt" ||
    msgType === "audio" ||
    lowerMime.startsWith("audio/") ||
    hasAudioObj;

  return {
    isAudio,
    mediaUrl,
    mimetype: rawMime,
  };
}

export interface SttOptions {
  geminiApiKey?: string;
  openaiApiKey?: string;
  fetchImpl?: typeof fetch;
}

export type SttResult =
  | { ok: true; text: string; provider: "gemini" | "openai_whisper" }
  | { ok: false; reason: string };

/**
 * Transcreve áudio de WhatsApp em português usando Gemini Audio ou OpenAI Whisper.
 */
export async function transcribeAudioBuffer(
  buffer: Buffer,
  mimetype: string,
  options?: SttOptions,
): Promise<SttResult> {
  if (!buffer || buffer.length === 0) {
    return { ok: false, reason: "empty_audio_buffer" };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const cleanMime = mimetype.split(";")[0]?.trim() || "audio/ogg";
  const geminiKey = (options?.geminiApiKey ?? process.env.GEMINI_API_KEY ?? "").trim();

  if (geminiKey) {
    try {
      const res = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: "Transcreva fielmente em português do Brasil o áudio a seguir. Retorne apenas a transcrição exata, sem comentários ou explicações.",
                  },
                  {
                    inline_data: {
                      mime_type: cleanMime,
                      data: buffer.toString("base64"),
                    },
                  },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(25_000),
        },
      );
      if (!res.ok) {
        return { ok: false, reason: `gemini_http_${res.status}` };
      }
      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? "")
        .join(" ")
        .trim();
      if (!text) {
        return { ok: false, reason: "empty_transcription" };
      }
      return { ok: true, text, provider: "gemini" };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : "gemini_stt_error" };
    }
  }

  const openaiKey = (options?.openaiApiKey ?? process.env.OPENAI_API_KEY ?? "").trim();
  if (openaiKey) {
    try {
      const ext = cleanMime.includes("mp3") || cleanMime.includes("mpeg")
        ? "mp3"
        : cleanMime.includes("mp4") || cleanMime.includes("m4a")
          ? "m4a"
          : "ogg";
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(buffer)], { type: cleanMime }), `audio.${ext}`);
      form.append("model", "whisper-1");
      form.append("language", "pt");

      const res = await fetchFn("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${openaiKey}` },
        body: form,
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        return { ok: false, reason: `openai_http_${res.status}` };
      }
      const json = (await res.json()) as { text?: string };
      const text = (json.text ?? "").trim();
      if (!text) {
        return { ok: false, reason: "empty_transcription" };
      }
      return { ok: true, text, provider: "openai_whisper" };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : "openai_stt_error" };
    }
  }

  return { ok: false, reason: "no_stt_provider_configured" };
}

export interface TtsOptions {
  openaiApiKey?: string;
  minimaxApiKey?: string;
  minimaxVoiceId?: string;
  fetchImpl?: typeof fetch;
}

export type TtsResult =
  | { ok: true; buffer: Buffer; mimetype: string; provider: "openai_tts" | "minimax_t2a" }
  | { ok: false; reason: string };

/**
 * Sintetiza resposta em áudio para envio como mensagem de voz no WhatsApp.
 */
export async function synthesizeSpeechBuffer(
  text: string,
  options?: TtsOptions,
): Promise<TtsResult> {
  const cleanText = text.trim().slice(0, 1200);
  if (!cleanText) {
    return { ok: false, reason: "empty_tts_text" };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const openaiKey = (options?.openaiApiKey ?? process.env.OPENAI_API_KEY ?? "").trim();

  if (openaiKey) {
    try {
      const res = await fetchFn("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "tts-1",
          voice: "nova",
          input: cleanText,
          response_format: "opus",
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        return { ok: false, reason: `openai_tts_http_${res.status}` };
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) {
        return { ok: false, reason: "empty_tts_audio" };
      }
      return { ok: true, buffer: buf, mimetype: "audio/ogg; codecs=opus", provider: "openai_tts" };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : "openai_tts_error" };
    }
  }

  const minimaxKey = (options?.minimaxApiKey ?? process.env.MINIMAX_API_KEY ?? "").trim();
  if (minimaxKey) {
    try {
      const voiceId = (
        options?.minimaxVoiceId ??
        process.env.MINIMAX_VOICE_ID ??
        "Portuguese_CalmWoman"
      ).trim();

      const res = await fetchFn("https://api.minimax.io/v1/t2a_v2", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${minimaxKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "speech-02-turbo",
          text: cleanText,
          stream: false,
          voice_setting: {
            voice_id: voiceId,
            speed: 1,
            vol: 1,
            pitch: 0,
          },
          audio_setting: {
            sample_rate: 32000,
            bitrate: 128000,
            format: "mp3",
            channel: 1,
          },
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        return { ok: false, reason: `minimax_tts_http_${res.status}` };
      }
      const json = (await res.json()) as {
        data?: { audio?: string };
      };
      const hex = (json.data?.audio ?? "").trim();
      if (!hex || !/^[0-9a-fA-F]+$/.test(hex)) {
        return { ok: false, reason: "invalid_minimax_audio_hex" };
      }
      const buf = Buffer.from(hex, "hex");
      if (buf.length === 0) {
        return { ok: false, reason: "empty_minimax_audio" };
      }
      return { ok: true, buffer: buf, mimetype: "audio/mpeg", provider: "minimax_t2a" };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : "minimax_tts_error" };
    }
  }

  return { ok: false, reason: "no_tts_provider_configured" };
}

export function getVoiceCapabilities(): { sttConfigured: boolean; ttsConfigured: boolean } {
  const hasGemini = Boolean((process.env.GEMINI_API_KEY ?? "").trim());
  const hasOpenAi = Boolean((process.env.OPENAI_API_KEY ?? "").trim());
  const hasMiniMax = Boolean((process.env.MINIMAX_API_KEY ?? "").trim());
  return {
    sttConfigured: hasGemini || hasOpenAi,
    ttsConfigured: hasOpenAi || hasMiniMax,
  };
}
