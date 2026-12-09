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
  openrouterApiKey?: string;
  openrouterBaseUrl?: string;
  openrouterAudioModel?: string;
  minimaxApiKey?: string;
  minimaxBaseUrl?: string;
  fetchImpl?: typeof fetch;
}

export type SttResult =
  | {
      ok: true;
      text: string;
      provider: "gemini" | "openai_whisper" | "openrouter_audio" | "minimax_asr";
    }
  | { ok: false; reason: string };

function mapAudioMimeToFormat(cleanMime: string): "ogg" | "mp3" | "wav" | "m4a" {
  const lower = cleanMime.toLowerCase();
  if (lower.includes("mp3") || lower.includes("mpeg")) return "mp3";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("m4a") || lower.includes("mp4")) return "m4a";
  return "ogg";
}

/**
 * Transcreve áudio de WhatsApp em português usando Gemini Audio, OpenAI Whisper ou OpenRouter
 * com failover automático entre os provedores configurados.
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
  const openaiKey = (options?.openaiApiKey ?? process.env.OPENAI_API_KEY ?? "").trim();
  const openrouterKey = (options?.openrouterApiKey ?? process.env.OPENROUTER_API_KEY ?? "").trim();
  const minimaxKey = (options?.minimaxApiKey ?? process.env.MINIMAX_API_KEY ?? "").trim();

  if (!geminiKey && !openaiKey && !openrouterKey && !minimaxKey) {
    return { ok: false, reason: "no_stt_provider_configured" };
  }

  let lastReason = "no_stt_provider_configured";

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
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const text = (json.candidates?.[0]?.content?.parts ?? [])
          .map((p) => p.text ?? "")
          .join(" ")
          .trim();
        if (text) {
          return { ok: true, text, provider: "gemini" };
        }
        lastReason = "gemini_empty_transcription";
      } else {
        lastReason = `gemini_http_${res.status}`;
      }
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "gemini_stt_error";
    }
  }

  if (openaiKey) {
    try {
      const ext = mapAudioMimeToFormat(cleanMime);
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
      if (res.ok) {
        const json = (await res.json()) as { text?: string };
        const text = (json.text ?? "").trim();
        if (text) {
          return { ok: true, text, provider: "openai_whisper" };
        }
        lastReason = "openai_empty_transcription";
      } else {
        lastReason = `openai_http_${res.status}`;
      }
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "openai_stt_error";
    }
  }

  if (openrouterKey) {
    try {
      const openrouterBase = (
        options?.openrouterBaseUrl ??
        process.env.OPENROUTER_BASE_URL ??
        "https://openrouter.ai/api/v1"
      )
        .trim()
        .replace(/\/+$/, "");
      const openrouterModel = (
        options?.openrouterAudioModel ??
        process.env.OPENROUTER_AUDIO_MODEL ??
        process.env.OPENROUTER_MODEL ??
        "google/gemini-2.5-flash"
      ).trim();

      const res = await fetchFn(`${openrouterBase}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openrouterKey}`,
          "HTTP-Referer": "https://assistente.kairostecnologia.cloud",
          "X-Title": "KAIROS Assistente",
        },
        body: JSON.stringify({
          model: openrouterModel,
          temperature: 0,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "Transcreva fielmente em português do Brasil o áudio a seguir. Retorne apenas a transcrição exata, sem comentários ou explicações.",
                },
                {
                  type: "input_audio",
                  input_audio: {
                    data: buffer.toString("base64"),
                    format: mapAudioMimeToFormat(cleanMime),
                  },
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(25_000),
      });

      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = (json.choices?.[0]?.message?.content ?? "").trim();
        if (text) {
          return { ok: true, text, provider: "openrouter_audio" };
        }
        lastReason = "openrouter_empty_transcription";
      } else {
        lastReason = `openrouter_http_${res.status}`;
      }
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "openrouter_stt_error";
    }
  }

  if (minimaxKey) {
    try {
      const minimaxBase = (
        options?.minimaxBaseUrl ??
        process.env.MINIMAX_BASE_URL ??
        "https://api.minimax.io/v1"
      )
        .trim()
        .replace(/\/+$/, "");
      const ext = mapAudioMimeToFormat(cleanMime);
      const form = new FormData();
      form.append("model", "asr-1.0");
      form.append("response_format", "json");
      form.append("stream", "false");
      form.append("file", new Blob([new Uint8Array(buffer)], { type: cleanMime }), `audio.${ext}`);

      const res = await fetchFn(`${minimaxBase}/speech_to_text`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${minimaxKey}`,
          language: "pt",
        },
        body: form,
        signal: AbortSignal.timeout(25_000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          text?: string;
          data?: { text?: string };
          base_resp?: { status_code?: number; status_msg?: string };
        };
        if (json.base_resp?.status_code && json.base_resp.status_code !== 0) {
          lastReason = json.base_resp.status_msg || `minimax_asr_status_${json.base_resp.status_code}`;
        } else {
          const text = (json.text ?? json.data?.text ?? "").trim();
          if (text) {
            return { ok: true, text, provider: "minimax_asr" };
          }
          lastReason = "minimax_empty_transcription";
        }
      } else {
        lastReason = `minimax_asr_http_${res.status}`;
      }
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "minimax_stt_error";
    }
  }

  return { ok: false, reason: lastReason };
}

export interface TtsOptions {
  openaiApiKey?: string;
  minimaxApiKey?: string;
  minimaxVoiceId?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Voz padrão do KAIROS: ID válido no catálogo MiniMax (PT-BR).
 * `Portuguese_CalmWoman` NÃO existe no catálogo e fazia o TTS falhar em 100% das chamadas
 * (resposta 200 com `base_resp.status_msg = "voice id not exist"`), travando a voz sob demanda.
 */
export const DEFAULT_MINIMAX_VOICE_ID = "Portuguese_SereneWoman";

export type TtsResult =
  | { ok: true; buffer: Buffer; mimetype: string; provider: "openai_tts" | "minimax_t2a" }
  | { ok: false; reason: string };

/**
 * Sintetiza resposta em áudio para envio como mensagem de voz no WhatsApp,
 * com failover automático entre OpenAI TTS e MiniMax T2A.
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
  const minimaxKey = (options?.minimaxApiKey ?? process.env.MINIMAX_API_KEY ?? "").trim();

  if (!openaiKey && !minimaxKey) {
    return { ok: false, reason: "no_tts_provider_configured" };
  }

  let lastReason = "no_tts_provider_configured";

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
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0) {
          return { ok: true, buffer: buf, mimetype: "audio/ogg; codecs=opus", provider: "openai_tts" };
        }
        lastReason = "empty_tts_audio";
      } else {
        lastReason = `openai_tts_http_${res.status}`;
      }
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "openai_tts_error";
    }
  }

  if (minimaxKey) {
    const configuredVoiceId = (
      options?.minimaxVoiceId ??
      process.env.MINIMAX_VOICE_ID ??
      DEFAULT_MINIMAX_VOICE_ID
    ).trim();

    const requestMinimaxTts = async (voiceId: string): Promise<TtsResult> => {
      try {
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
          base_resp?: { status_code?: number; status_msg?: string };
        };
        // O MiniMax responde 200 mesmo em erro de negocio (ex.: voice id inexistente).
        if (json.base_resp?.status_code && json.base_resp.status_code !== 0) {
          return {
            ok: false,
            reason: `minimax_tts_${json.base_resp.status_msg || json.base_resp.status_code}`,
          };
        }
        const hex = (json.data?.audio ?? "").trim();
        if (hex && /^[0-9a-fA-F]+$/.test(hex)) {
          const buf = Buffer.from(hex, "hex");
          if (buf.length > 0) {
            return { ok: true, buffer: buf, mimetype: "audio/mpeg", provider: "minimax_t2a" };
          }
          return { ok: false, reason: "empty_minimax_audio" };
        }
        return { ok: false, reason: "invalid_minimax_audio_hex" };
      } catch (err) {
        return {
          ok: false,
          reason: err instanceof Error ? err.message : "minimax_tts_error",
        };
      }
    };

    const firstAttempt = await requestMinimaxTts(configuredVoiceId);
    if (firstAttempt.ok) {
      return firstAttempt;
    }
    lastReason = firstAttempt.reason;

    // Voice ID configurado invalido/indisponivel: tenta a voz padrao do KAIROS antes de cair para texto.
    if (configuredVoiceId !== DEFAULT_MINIMAX_VOICE_ID) {
      const fallbackAttempt = await requestMinimaxTts(DEFAULT_MINIMAX_VOICE_ID);
      if (fallbackAttempt.ok) {
        return fallbackAttempt;
      }
      lastReason = fallbackAttempt.reason;
    }
  }

  return { ok: false, reason: lastReason };
}

export function getVoiceCapabilities(): {
  sttConfigured: boolean;
  ttsConfigured: boolean;
  chatProviders: string[];
  sttProviders: string[];
  ttsProviders: string[];
} {
  const hasMiniMax = Boolean((process.env.MINIMAX_API_KEY ?? "").trim());
  const hasOpenRouter = Boolean((process.env.OPENROUTER_API_KEY ?? "").trim());
  const hasOpenAi = Boolean((process.env.OPENAI_API_KEY ?? "").trim());
  const hasGemini = Boolean((process.env.GEMINI_API_KEY ?? "").trim());

  const chatProviders: string[] = [];
  if (hasMiniMax) chatProviders.push("MiniMax");
  if (hasOpenRouter) chatProviders.push("OpenRouter");
  if (hasOpenAi) chatProviders.push("OpenAI");
  if (hasGemini) chatProviders.push("Gemini");

  const sttProviders: string[] = [];
  if (hasGemini) sttProviders.push("Gemini");
  if (hasOpenAi) sttProviders.push("OpenAI");
  if (hasOpenRouter) sttProviders.push("OpenRouter");
  if (hasMiniMax) sttProviders.push("MiniMax");

  const ttsProviders: string[] = [];
  if (hasOpenAi) ttsProviders.push("OpenAI");
  if (hasMiniMax) ttsProviders.push("MiniMax");

  return {
    sttConfigured: sttProviders.length > 0,
    ttsConfigured: ttsProviders.length > 0,
    chatProviders,
    sttProviders,
    ttsProviders,
  };
}
