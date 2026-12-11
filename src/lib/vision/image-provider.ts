export interface WahaImageDetection {
  isImage: boolean;
  mediaUrl: string | null;
  mimetype: string;
  caption: string;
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
 * Identifica fotos/imagens recebidas no WhatsApp pelo WAHA GOWS (ignorando figurinhas/stickers).
 */
export function detectWahaImageMedia(
  payload: Record<string, unknown> | null | undefined,
): WahaImageDetection {
  if (!payload || typeof payload !== "object") {
    return { isImage: false, mediaUrl: null, mimetype: "image/jpeg", caption: "" };
  }

  const msgType = asString(payload.type).toLowerCase();
  if (msgType === "sticker") {
    return { isImage: false, mediaUrl: null, mimetype: "image/jpeg", caption: "" };
  }

  const media = asRecord(payload.media);
  const mediaUrl = asString(media?.url) || asString(payload.mediaUrl) || null;
  const explicitMime = asString(media?.mimetype) || asString(payload.mimetype);
  const lowerMime = explicitMime.toLowerCase();

  const data = asRecord(payload._data);
  const msgLower = asRecord(data?.message);
  const msgUpper = asRecord(data?.Message);
  const imgObj = asRecord(msgLower?.imageMessage) ?? asRecord(msgUpper?.imageMessage);

  const isStickerWebp = lowerMime === "image/webp" && !imgObj;
  const isImage =
    !isStickerWebp &&
    (msgType === "image" || lowerMime.startsWith("image/") || Boolean(imgObj));

  const caption = asString(payload.body) || asString(imgObj?.caption) || "";

  return {
    isImage,
    mediaUrl,
    mimetype: explicitMime || "image/jpeg",
    caption,
  };
}

export interface VisionOptions {
  geminiApiKey?: string;
  geminiModel?: string;
  openrouterApiKey?: string;
  openrouterBaseUrl?: string;
  openrouterVisionModel?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  minimaxApiKey?: string;
  minimaxBaseUrl?: string;
  minimaxVisionModel?: string;
  fetchImpl?: typeof fetch;
}

export type VisionResult =
  | {
      ok: true;
      description: string;
      isPixReceipt: boolean;
      provider: "gemini" | "openrouter" | "openai" | "minimax";
    }
  | { ok: false; reason: string };

const PIX_RECEIPT_REGEX = /\[comprovante\s*pix\]|comprovante\s+de\s+(pix|transfer|pagament)/i;

function stripThinkTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

function buildVisionPrompt(caption?: string): string {
  const cleanCaption = caption?.trim();
  return [
    "Analise objetivamente esta imagem enviada por um cliente no WhatsApp de uma empresa brasileira (máximo de 5 linhas em português do Brasil).",
    "- Se for um comprovante de PIX, transferência ou pagamento bancário: comece a resposta exatamente com [COMPROVANTE PIX] e informe valor, data/hora, nome do pagador e recebedor visíveis.",
    "- Se for foto de produto, peça, documento, orçamento ou receita: descreva o item principal, modelo, códigos, quantidades e texto relevante visível.",
    "- Se estiver ilegível ou borrada, informe claramente.",
    cleanCaption ? `Legenda enviada junto pelo cliente: "${cleanCaption}".` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Analisa imagens recebidas (produtos, peças, receitas e comprovantes PIX) usando
 * Gemini, OpenRouter ou OpenAI com failover automático entre provedores configurados.
 */
export async function analyzeImageBuffer(
  buffer: Buffer,
  mimetype: string,
  caption?: string,
  options?: VisionOptions,
): Promise<VisionResult> {
  if (!buffer || buffer.length === 0) {
    return { ok: false, reason: "empty_image_buffer" };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const cleanMime = mimetype.split(";")[0]?.trim() || "image/jpeg";
  const b64 = buffer.toString("base64");
  const prompt = buildVisionPrompt(caption);

  const geminiKey = (options?.geminiApiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  const openrouterKey = (options?.openrouterApiKey ?? process.env.OPENROUTER_API_KEY ?? "").trim();
  const openaiKey = (options?.openaiApiKey ?? process.env.OPENAI_API_KEY ?? "").trim();
  const minimaxKey = (options?.minimaxApiKey ?? process.env.MINIMAX_API_KEY ?? "").trim();

  if (!geminiKey && !openrouterKey && !openaiKey && !minimaxKey) {
    return { ok: false, reason: "no_vision_provider_configured" };
  }

  let lastReason = "no_vision_provider_configured";

  if (geminiKey) {
    try {
      const model = (options?.geminiModel ?? process.env.GEMINI_MODEL ?? "gemini-2.5-flash").trim();
      const res = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  {
                    inline_data: {
                      mime_type: cleanMime,
                      data: b64,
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
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const description = (json.candidates?.[0]?.content?.parts ?? [])
          .map((p) => p.text ?? "")
          .join(" ")
          .trim();
        if (description) {
          return {
            ok: true,
            description,
            isPixReceipt: PIX_RECEIPT_REGEX.test(description),
            provider: "gemini",
          };
        }
        lastReason = "gemini_empty_vision";
      } else {
        lastReason = `gemini_http_${res.status}`;
      }
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "gemini_vision_error";
    }
  }

  if (openrouterKey) {
    try {
      const baseUrl = (
        options?.openrouterBaseUrl ??
        process.env.OPENROUTER_BASE_URL ??
        "https://openrouter.ai/api/v1"
      )
        .trim()
        .replace(/\/+$/, "");
      const model = (
        options?.openrouterVisionModel ??
        process.env.OPENROUTER_VISION_MODEL ??
        process.env.OPENROUTER_MODEL ??
        "google/gemini-2.5-flash"
      ).trim();

      const res = await fetchFn(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openrouterKey}`,
          "HTTP-Referer": "https://assistente.kairostecnologia.cloud",
          "X-Title": "KAIROS Assistente",
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: `data:${cleanMime};base64,${b64}` } },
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
        const description = (json.choices?.[0]?.message?.content ?? "").trim();
        if (description) {
          return {
            ok: true,
            description,
            isPixReceipt: PIX_RECEIPT_REGEX.test(description),
            provider: "openrouter",
          };
        }
        lastReason = "openrouter_empty_vision";
      } else {
        lastReason = `openrouter_http_${res.status}`;
      }
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "openrouter_vision_error";
    }
  }

  if (openaiKey) {
    try {
      const model = (options?.openaiModel ?? process.env.OPENAI_MODEL ?? "gpt-4o-mini").trim();
      const res = await fetchFn("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: `data:${cleanMime};base64,${b64}` } },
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
        const description = (json.choices?.[0]?.message?.content ?? "").trim();
        if (description) {
          return {
            ok: true,
            description,
            isPixReceipt: PIX_RECEIPT_REGEX.test(description),
            provider: "openai",
          };
        }
        lastReason = "openai_empty_vision";
      } else {
        lastReason = `openai_http_${res.status}`;
      }
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "openai_vision_error";
    }
  }

  if (minimaxKey) {
    try {
      const baseUrl = (
        options?.minimaxBaseUrl ??
        process.env.MINIMAX_BASE_URL ??
        "https://api.minimax.io/v1"
      )
        .trim()
        .replace(/\/+$/, "");
      const envModel = (process.env.MINIMAX_MODEL ?? "").trim();
      const model = (
        options?.minimaxVisionModel ??
        process.env.MINIMAX_VISION_MODEL ??
        (/m3|m4/i.test(envModel) ? envModel : "MiniMax-M3.1-Flash")
      ).trim();

      const res = await fetchFn(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${minimaxKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: `data:${cleanMime};base64,${b64}` } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          base_resp?: { status_code?: number; status_msg?: string };
        };
        if (json.base_resp?.status_code && json.base_resp.status_code !== 0) {
          lastReason = json.base_resp.status_msg || `minimax_status_${json.base_resp.status_code}`;
        } else {
          const description = stripThinkTags(json.choices?.[0]?.message?.content ?? "");
          if (description) {
            return {
              ok: true,
              description,
              isPixReceipt: PIX_RECEIPT_REGEX.test(description),
              provider: "minimax",
            };
          }
          lastReason = "minimax_empty_vision";
        }
      } else {
        lastReason = `minimax_http_${res.status}`;
      }
    } catch (err) {
      lastReason = err instanceof Error ? err.message : "minimax_vision_error";
    }
  }

  return { ok: false, reason: lastReason };
}

export function getVisionCapabilities(): {
  visionConfigured: boolean;
  visionProviders: string[];
} {
  const visionProviders: string[] = [];
  if ((process.env.GEMINI_API_KEY ?? "").trim()) visionProviders.push("Gemini");
  if ((process.env.OPENROUTER_API_KEY ?? "").trim()) visionProviders.push("OpenRouter");
  if ((process.env.OPENAI_API_KEY ?? "").trim()) visionProviders.push("OpenAI");
  if ((process.env.MINIMAX_API_KEY ?? "").trim()) visionProviders.push("MiniMax");
  return {
    visionConfigured: visionProviders.length > 0,
    visionProviders,
  };
}
