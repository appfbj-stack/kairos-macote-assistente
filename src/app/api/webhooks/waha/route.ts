import { NextRequest, NextResponse } from "next/server";

import { getPool } from "@/lib/db";
import { callKairosIntelligence } from "@/lib/intelligence/client";
import {
  executeAgentActions,
  generateConversationReportHeuristic,
} from "@/lib/intelligence/tools";
import { evaluateTenantAccess, type TenantLifecycleStatus } from "@/lib/lifecycle";
import { checkTenantAiQuota, resolveEffectiveQuotaLimits } from "@/lib/usage/guard";
import { loadTenantMonthlyUsage } from "@/lib/usage/quota-db";
import {
  detectWahaAudioMedia,
  synthesizeSpeechBuffer,
  transcribeAudioBuffer,
} from "@/lib/voice/audio-provider";
import { detectVoiceIntent } from "@/lib/voice/voice-request";
import {
  analyzeImageBuffer,
  detectWahaImageMedia,
} from "@/lib/vision/image-provider";
import {
  collectConsecutiveCustomerMessages,
  computeAiPauseUntil,
  getDebounceMs,
  isAiTemporarilyPaused,
  shouldYieldToNewerCustomerMessage,
} from "@/lib/whatsapp/automation";
import {
  extractWahaPayloadPhone,
  getBrazilPhoneVariants,
  type WhatsAppSessionState,
} from "@/lib/whatsapp/adapter";
import { extractMessageExternalId, WahaGowsAdapter } from "@/lib/whatsapp/waha-gows";

export const dynamic = "force-dynamic";

let loggedInternalNoHmac = false;

interface WahaWebhookBody {
  event?: string;
  session?: string;
  payload?: Record<string, unknown> & {
    id?: unknown;
    from?: string;
    to?: string;
    fromMe?: boolean;
    body?: string;
    status?: string;
    _data?: { notifyName?: string };
  };
}

function mapWebhookSessionStatus(rawStatus: unknown): WhatsAppSessionState {
  switch (String(rawStatus ?? "").toUpperCase()) {
    case "WORKING":
      return "connected";
    case "SCAN_QR_CODE":
      return "scan_qr";
    case "STARTING":
      return "starting";
    case "FAILED":
      return "error";
    default:
      return "disconnected";
  }
}

export async function POST(req: NextRequest) {
  let rawBody = "";
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ error: "unreadable_body" }, { status: 400 });
  }

  const adapter = new WahaGowsAdapter();
  const sig = req.headers.get("x-webhook-hmac") ?? req.headers.get("x-webhook-hmac-sha512");
  const isExternalRequest = Boolean(
    req.headers.get("x-forwarded-for") ||
      req.headers.get("x-forwarded-host") ||
      req.headers.get("x-real-ip") ||
      req.headers.get("forwarded"),
  );

  if (sig) {
    if (!adapter.verifyWebhookSignature(rawBody, sig)) {
      console.warn("[webhooks/waha] invalid_webhook_hmac", { isExternalRequest });
      return NextResponse.json({ error: "invalid_webhook_hmac" }, { status: 401 });
    }
  } else if (isExternalRequest) {
    console.warn("[webhooks/waha] missing_webhook_hmac from external proxy");
    return NextResponse.json({ error: "missing_webhook_hmac" }, { status: 401 });
  } else if (!loggedInternalNoHmac) {
    loggedInternalNoHmac = true;
    console.warn("[webhooks/waha] internal webhook received without HMAC header");
  }

  let body: WahaWebhookBody;
  try {
    body = JSON.parse(rawBody) as WahaWebhookBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const sessionName = body.session?.trim();
  if (!sessionName) {
    return NextResponse.json({ ok: true, ignored: "missing_session" });
  }

  const pool = getPool();
  const sessionRes = await pool.query<{
    tenant_id: string;
    auto_reply_enabled: boolean;
    voice_reply_enabled: boolean;
    human_pause_minutes: number;
    tenant_status: TenantLifecycleStatus;
    trial_starts_at: Date;
    trial_ends_at: Date;
    trial_day8_notified_at: Date | null;
    subscription_status: "pending" | "active" | "late" | "paused" | "canceled" | "refunded" | null;
    max_messages_month: number;
    max_tokens_month: number;
    max_agent_runs_month: number;
    max_tool_calls_month: number;
  }>(
    `SELECT ws.tenant_id, ws.auto_reply_enabled,
            COALESCE(ws.voice_reply_enabled, false) AS voice_reply_enabled,
            COALESCE(ws.human_pause_minutes, 60) AS human_pause_minutes,
            t.status AS tenant_status, t.trial_starts_at, t.trial_ends_at, t.trial_day8_notified_at,
            s.status AS subscription_status,
            COALESCE(p.max_messages_month, 1500) AS max_messages_month,
            COALESCE(p.max_tokens_month, 1500000) AS max_tokens_month,
            COALESCE(p.max_agent_runs_month, 2000) AS max_agent_runs_month,
            COALESCE(p.max_tool_calls_month, 3000) AS max_tool_calls_month
     FROM whatsapp_sessions ws
     JOIN tenants t ON t.id = ws.tenant_id
     LEFT JOIN subscriptions s ON s.tenant_id = t.id
     LEFT JOIN plans p ON p.id = CASE WHEN s.status = 'active' THEN s.plan_id ELSE t.plan_id END
     WHERE ws.session_name = $1
     LIMIT 1`,
    [sessionName],
  );

  const ctx = sessionRes.rows[0];
  if (!ctx) {
    return NextResponse.json({ ok: true, ignored: "unknown_session" });
  }

  if (body.event === "session.status" && body.payload?.status) {
    const mappedStatus = mapWebhookSessionStatus(body.payload.status);
    await pool.query(
      `UPDATE whatsapp_sessions
       SET status = $2,
           connected_at = CASE WHEN $2 = 'connected' AND connected_at IS NULL THEN now() ELSE connected_at END,
           updated_at = now()
       WHERE tenant_id = $1`,
      [ctx.tenant_id, mappedStatus],
    );
    return NextResponse.json({ ok: true, event: "session.status", status: mappedStatus });
  }

  if ((body.event !== "message.any" && body.event !== "message") || !body.payload) {
    return NextResponse.json({ ok: true, ignored: body.event ?? "non_message" });
  }

  const fromMe = Boolean(body.payload.fromMe);
  const extracted = extractWahaPayloadPhone(body.payload, fromMe);
  let resolvedPhone = extracted.phone;
  if (!resolvedPhone && extracted.lid) {
    resolvedPhone = await adapter.resolveLidToPhone(sessionName, extracted.lid);
  }
  let messageText = extracted.text.trim();
  let storedInboundBody = messageText;
  let wasInboundAudio = false;
  let audioTranscriptionUnavailable = false;
  let wasInboundImage = false;
  let imageVisionUnavailable = false;
  let detectedPixReceipt = false;
  let pixReceiptSummary = "";

  const access = evaluateTenantAccess({
    status: ctx.tenant_status,
    trialStartsAt: new Date(ctx.trial_starts_at),
    trialEndsAt: new Date(ctx.trial_ends_at),
    trialDay8NotifiedAt: ctx.trial_day8_notified_at ? new Date(ctx.trial_day8_notified_at) : null,
    subscriptionStatus: ctx.subscription_status,
  });

  const effectiveLimits = resolveEffectiveQuotaLimits(
    {
      maxMessagesMonth: ctx.max_messages_month,
      maxTokensMonth: ctx.max_tokens_month,
      maxAgentRunsMonth: ctx.max_agent_runs_month,
      maxToolCallsMonth: ctx.max_tool_calls_month,
    },
    ctx.subscription_status,
  );

  let preMediaUsage: Awaited<ReturnType<typeof loadTenantMonthlyUsage>> | null = null;
  let preMediaQuotaAllowed = access.aiAllowed && ctx.auto_reply_enabled;

  const audioInfo = !fromMe && !messageText && resolvedPhone ? detectWahaAudioMedia(body.payload) : null;
  const imageInfo =
    !fromMe && resolvedPhone && !(audioInfo && audioInfo.isAudio)
      ? detectWahaImageMedia(body.payload)
      : null;

  if (preMediaQuotaAllowed && ((audioInfo && audioInfo.isAudio) || (imageInfo && imageInfo.isImage))) {
    preMediaUsage = await loadTenantMonthlyUsage(pool, ctx.tenant_id);
    preMediaQuotaAllowed = checkTenantAiQuota(effectiveLimits, preMediaUsage).allowed;
  }

  if (audioInfo && audioInfo.isAudio) {
    if (!preMediaQuotaAllowed) {
      storedInboundBody = "[Áudio recebido]";
    } else {
      const downloaded = audioInfo.mediaUrl
        ? await adapter.downloadMedia(audioInfo.mediaUrl)
        : null;
      if (downloaded) {
        const stt = await transcribeAudioBuffer(
          downloaded.buffer,
          audioInfo.mimetype || downloaded.mimetype,
        );
        if (stt.ok) {
          wasInboundAudio = true;
          messageText = stt.text;
          storedInboundBody = `[Áudio transcrito]: ${stt.text}`;
          await pool
            .query(
              `INSERT INTO ai_usage_ledger (tenant_id, source, model, prompt_tokens, completion_tokens, tool_calls)
               VALUES ($1, 'whatsapp_stt', $2, 1500, 200, 0)`,
              [ctx.tenant_id, stt.provider],
            )
            .catch(() => {});
        } else {
          audioTranscriptionUnavailable = true;
          storedInboundBody = "[Áudio recebido]";
        }
      } else {
        audioTranscriptionUnavailable = true;
        storedInboundBody = "[Áudio recebido]";
      }
    }
  }

  if (imageInfo && imageInfo.isImage) {
    const caption = imageInfo.caption || messageText;
    if (!preMediaQuotaAllowed) {
      storedInboundBody = caption ? `[Imagem recebida]: ${caption}` : "[Imagem recebida]";
    } else {
      const downloaded = imageInfo.mediaUrl
        ? await adapter.downloadMedia(imageInfo.mediaUrl)
        : null;
      if (downloaded) {
        const vision = await analyzeImageBuffer(
          downloaded.buffer,
          imageInfo.mimetype || downloaded.mimetype,
          caption,
        );
        if (vision.ok) {
          wasInboundImage = true;
          detectedPixReceipt = vision.isPixReceipt;
          pixReceiptSummary = vision.description;
          messageText = `${caption ? `Legenda do cliente: ${caption}\n` : ""}Análise visual da imagem enviada pelo cliente: ${vision.description}`;
          storedInboundBody = `[Imagem analisada${vision.isPixReceipt ? " · Comprovante PIX" : ""}]: ${caption ? `${caption} — ` : ""}${vision.description}`;
          await pool
            .query(
              `INSERT INTO ai_usage_ledger (tenant_id, source, model, prompt_tokens, completion_tokens, tool_calls)
               VALUES ($1, 'whatsapp_vision', $2, 1500, 250, 0)`,
              [ctx.tenant_id, vision.provider],
            )
            .catch(() => {});
        } else if (!messageText) {
          imageVisionUnavailable = true;
          storedInboundBody = "[Imagem recebida]";
        } else {
          storedInboundBody = `[Imagem recebida]: ${messageText}`;
        }
      } else if (!messageText) {
        imageVisionUnavailable = true;
        storedInboundBody = "[Imagem recebida]";
      } else {
        storedInboundBody = `[Imagem recebida]: ${messageText}`;
      }
    }
  }

  if (!resolvedPhone || (!storedInboundBody && !messageText && !audioTranscriptionUnavailable && !imageVisionUnavailable)) {
    console.info("[webhooks/waha] ignored message", {
      sessionName,
      event: body.event,
      fromMe,
      hasPhone: Boolean(resolvedPhone),
      hasLid: Boolean(extracted.lid),
      hasText: Boolean(messageText),
    });
    return NextResponse.json({ ok: true, ignored: "empty_or_non_direct_message" });
  }

  // Persiste contato, conversa e mensagem mesmo se o trial venceu (regra: nunca apagar dados).
  const variants = getBrazilPhoneVariants(resolvedPhone);
  const existingContact = await pool.query<{ id: string; phone: string }>(
    `SELECT id, phone
     FROM contacts
     WHERE tenant_id = $1 AND phone = ANY($2::text[])
     LIMIT 1`,
    [ctx.tenant_id, variants.length > 0 ? variants : [resolvedPhone]],
  );

  let contactId = existingContact.rows[0]?.id;
  let canonicalPhone = existingContact.rows[0]?.phone ?? resolvedPhone;

  if (contactId) {
    await pool.query(
      `UPDATE contacts
       SET name = CASE WHEN name = '' AND $3 <> '' THEN $3 ELSE name END,
           last_contact_at = now()
       WHERE id = $1 AND tenant_id = $2`,
      [contactId, ctx.tenant_id, extracted.displayName],
    );
  } else {
    const contactRes = await pool.query<{ id: string; phone: string }>(
      `INSERT INTO contacts (tenant_id, phone, name)
       VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, phone) DO UPDATE SET
         name = CASE WHEN contacts.name = '' THEN EXCLUDED.name ELSE contacts.name END,
         last_contact_at = now()
       RETURNING id, phone`,
      [ctx.tenant_id, resolvedPhone, extracted.displayName],
    );
    contactId = contactRes.rows[0].id;
    canonicalPhone = contactRes.rows[0].phone;
  }

  const existingConv = await pool.query<{
    id: string;
    mode: "ai" | "human";
    ai_paused_until: Date | null;
    voice_mode_enabled: boolean;
  }>(
    `SELECT id, mode, ai_paused_until,
            COALESCE(voice_mode_enabled, false) AS voice_mode_enabled
     FROM conversations
     WHERE tenant_id = $1 AND contact_id = $2
     ORDER BY created_at DESC LIMIT 1`,
    [ctx.tenant_id, contactId],
  );

  let conversationId = existingConv.rows[0]?.id;
  const convMode = existingConv.rows[0]?.mode ?? "ai";
  const initialPausedUntil = existingConv.rows[0]?.ai_paused_until ?? null;
  const initialVoiceMode = existingConv.rows[0]?.voice_mode_enabled ?? false;
  if (!conversationId) {
    const newConv = await pool.query<{ id: string }>(
      `INSERT INTO conversations (tenant_id, contact_id, mode, status, unread_count)
       VALUES ($1, $2, 'ai', 'open', $3)
       RETURNING id`,
      [ctx.tenant_id, contactId, fromMe ? 0 : 1],
    );
    conversationId = newConv.rows[0].id;
  } else {
    await pool.query(
      `UPDATE conversations
       SET last_message_at = now(),
           unread_count = CASE WHEN $3 THEN unread_count ELSE unread_count + 1 END
       WHERE id = $1 AND tenant_id = $2`,
      [conversationId, ctx.tenant_id, fromMe],
    );
  }

  // Proteção anti-eco para envios recentes da IA ou do painel antes de pausar por resposta pelo celular.
  if (fromMe) {
    const echoRes = await pool.query<{ id: string }>(
      `SELECT id FROM messages
       WHERE tenant_id = $1 AND conversation_id = $2
         AND sender_type IN ('ai', 'human')
         AND body = $3
         AND created_at >= now() - interval '60 seconds'
       LIMIT 1`,
      [ctx.tenant_id, conversationId, storedInboundBody],
    );
    if (echoRes.rows.length > 0) {
      return NextResponse.json({ ok: true, duplicate: true, reason: "recent_echo" });
    }
  }

  const externalId = extractMessageExternalId(body.payload);
  const msgInsert = await pool.query<{ id: string }>(
    `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [ctx.tenant_id, conversationId, fromMe ? "human" : "customer", storedInboundBody, externalId],
  );
  if (msgInsert.rows.length === 0) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  if (fromMe) {
    const pauseUntil = computeAiPauseUntil(ctx.human_pause_minutes);
    await pool.query(
      `UPDATE conversations
       SET ai_paused_until = $3, last_message_at = now()
       WHERE id = $1 AND tenant_id = $2`,
      [conversationId, ctx.tenant_id, pauseUntil],
    );
    return NextResponse.json({
      ok: true,
      saved: "phone_manual_reply",
      ai_paused_until: pauseUntil.toISOString(),
      ai_executed: false,
    });
  }

  if (detectedPixReceipt) {
    await pool.query(
      `INSERT INTO tasks (tenant_id, contact_id, conversation_id, title, description, priority, status, created_by)
       VALUES ($1, $2, $3, 'Conferir comprovante PIX recebido', $4, 'high', 'open', 'ai')`,
      [ctx.tenant_id, contactId, conversationId, pixReceiptSummary.slice(0, 500)],
    );
  }

  // Gate 1: Ciclo de vida (bloqueia automaticamente após 10 dias sem contratação).
  const phonePaused = isAiTemporarilyPaused(initialPausedUntil);
  if (
    !access.whatsappAllowed ||
    !access.aiAllowed ||
    !ctx.auto_reply_enabled ||
    convMode === "human" ||
    phonePaused
  ) {
    return NextResponse.json({
      ok: true,
      ai_executed: false,
      reason: !access.aiAllowed
        ? access.effectiveStatus
        : convMode === "human"
          ? "manual_mode"
          : phonePaused
            ? "human_phone_pause"
            : "auto_reply_paused",
    });
  }

  if (audioTranscriptionUnavailable) {
    const fallbackAudioReply =
      "Recebi seu áudio! Para eu te atender mais rápido agora, pode me escrever em texto rapidinho o que você precisa?";
    try {
      const sentFallback = await adapter.sendText(sessionName, canonicalPhone, fallbackAudioReply);
      await pool.query(
        `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id)
         VALUES ($1, $2, 'ai', $3, $4)`,
        [ctx.tenant_id, conversationId, fallbackAudioReply, sentFallback.externalId],
      );
    } catch (fallbackErr) {
      console.warn("[webhooks/waha] erro ao enviar fallback de áudio:", fallbackErr);
    }
    return NextResponse.json({ ok: true, ai_executed: false, reason: "audio_stt_unavailable" });
  }

  if (imageVisionUnavailable) {
    const fallbackImageReply =
      "Recebi sua imagem! Para eu te responder rapidinho agora, pode me escrever em texto o que você precisa sobre essa foto?";
    try {
      const sentFallback = await adapter.sendText(sessionName, canonicalPhone, fallbackImageReply);
      await pool.query(
        `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id)
         VALUES ($1, $2, 'ai', $3, $4)`,
        [ctx.tenant_id, conversationId, fallbackImageReply, sentFallback.externalId],
      );
    } catch (fallbackErr) {
      console.warn("[webhooks/waha] erro ao enviar fallback de imagem:", fallbackErr);
    }
    return NextResponse.json({ ok: true, ai_executed: false, reason: "image_vision_unavailable" });
  }

  // Gate 2: Controle de consumo mensal de IA por plano e teto do trial 10 dias.
  const currentUsage = await loadTenantMonthlyUsage(pool, ctx.tenant_id);
  const quota = checkTenantAiQuota(effectiveLimits, currentUsage);
  if (!quota.allowed) {
    return NextResponse.json({ ok: true, ai_executed: false, reason: `quota_exceeded:${quota.exceededMetric}` });
  }

  // Debounce de 4s para agrupar mensagens picadas do mesmo cliente numa única resposta.
  const currentMessageId = msgInsert.rows[0].id;
  const debounceMs = getDebounceMs();
  const isMediaMessage = wasInboundAudio || wasInboundImage;
  if (debounceMs > 0 && !isMediaMessage) {
    await new Promise((resolve) => setTimeout(resolve, debounceMs));

    const [latestMsgRes, convRecheckRes] = await Promise.all([
      pool.query<{ id: string }>(
        `SELECT id FROM messages
         WHERE tenant_id = $1 AND conversation_id = $2 AND sender_type = 'customer'
         ORDER BY created_at DESC LIMIT 1`,
        [ctx.tenant_id, conversationId],
      ),
      pool.query<{ mode: "ai" | "human"; ai_paused_until: Date | null }>(
        `SELECT mode, ai_paused_until FROM conversations
         WHERE id = $1 AND tenant_id = $2
         LIMIT 1`,
        [conversationId, ctx.tenant_id],
      ),
    ]);

    if (shouldYieldToNewerCustomerMessage(currentMessageId, latestMsgRes.rows[0]?.id ?? null)) {
      return NextResponse.json({ ok: true, debounced: true, ai_executed: false });
    }

    const rechecked = convRecheckRes.rows[0];
    if (rechecked?.mode === "human" || isAiTemporarilyPaused(rechecked?.ai_paused_until)) {
      return NextResponse.json({
        ok: true,
        ai_executed: false,
        reason: "paused_during_debounce",
      });
    }
  }

  const [cfgRes, memRes, histRes, contactMemRes, upcomingApptRes] = await Promise.all([
    pool.query<{
      company_name: string;
      services_summary: string;
      business_hours: Record<string, unknown>;
      qualification_questions: string[];
      handoff_rules: Record<string, unknown>;
      commercial_info: string;
      faq: unknown[];
      tone_of_voice: string;
      greeting_message: string;
    }>(
      `SELECT company_name, services_summary, business_hours, qualification_questions,
              handoff_rules, commercial_info, faq, tone_of_voice, greeting_message
       FROM assistant_configs
       WHERE tenant_id = $1
       LIMIT 1`,
      [ctx.tenant_id],
    ),
    pool.query<{ category: string; title: string; content: string }>(
      `SELECT category, title, content
       FROM business_memories
       WHERE tenant_id = $1 AND active = true
       ORDER BY updated_at DESC
       LIMIT 12`,
      [ctx.tenant_id],
    ),
    pool.query<{ id: string; sender_type: "customer" | "ai" | "human"; body: string; created_at: Date }>(
      `SELECT id, sender_type, body, created_at
       FROM messages
       WHERE tenant_id = $1 AND conversation_id = $2
       ORDER BY created_at DESC
       LIMIT 10`,
      [ctx.tenant_id, conversationId],
    ),
    pool.query<{ category: string; fact_key: string; fact_value: string }>(
      `SELECT category, fact_key, fact_value
       FROM contact_memories
       WHERE tenant_id = $1 AND contact_id = $2
       ORDER BY updated_at DESC
       LIMIT 15`,
      [ctx.tenant_id, contactId],
    ),
    pool.query<{ title: string; starts_at: Date; ends_at: Date; status: string }>(
      `SELECT title, starts_at, ends_at, status
       FROM appointments
       WHERE tenant_id = $1
         AND status IN ('scheduled', 'confirmed')
         AND starts_at >= now() - interval '1 hour'
         AND starts_at <= now() + interval '14 days'
       ORDER BY starts_at ASC
       LIMIT 30`,
      [ctx.tenant_id],
    ),
  ]);

  const cfg = cfgRes.rows[0];
  const orderedHist = histRes.rows.slice().reverse();
  const groupedMessageText = isMediaMessage
    ? messageText
    : collectConsecutiveCustomerMessages(orderedHist) || messageText;

  // Pedido explícito de resposta por voz (funciona tanto em texto quanto em áudio transcrito).
  const voiceIntent = detectVoiceIntent(groupedMessageText);

  // Modo voz da conversa: liga quando o cliente pede e desliga quando ele pede texto de volta.
  let voiceMode = initialVoiceMode;
  if (voiceIntent.wantsVoice) {
    voiceMode = true;
  } else if (voiceIntent.wantsText) {
    voiceMode = false;
  }

  if (voiceMode !== initialVoiceMode) {
    await pool.query(
      "UPDATE conversations SET voice_mode_enabled = $3 WHERE id = $1 AND tenant_id = $2",
      [conversationId, ctx.tenant_id, voiceMode],
    );
  }

  const voiceRequested = voiceMode;

  let trailingCustomerCount = 0;
  for (let i = orderedHist.length - 1; i >= 0; i -= 1) {
    if (orderedHist[i].sender_type !== "customer") break;
    trailingCustomerCount += 1;
    if (trailingCustomerCount >= 6) break;
  }

  const priorHistoryRows =
    !isMediaMessage && trailingCustomerCount > 0
      ? orderedHist.slice(0, orderedHist.length - trailingCustomerCount)
      : orderedHist;

  const recentHistory = priorHistoryRows
    .slice(-6)
    .map((m) => ({
      role: m.sender_type === "customer" ? ("user" as const) : ("assistant" as const),
      content: m.body,
    }));

  // Chama KAIROS Intelligence / MiniMax com papel restrito de atendente final (`customer_attendant`).
  try {
    const aiResult = await callKairosIntelligence({
      tenantId: ctx.tenant_id,
      role: "customer_attendant",
      channel: "whatsapp",
      senderPhone: canonicalPhone,
      message: groupedMessageText,
      context: {
        enableTools: true,
        nowIso: new Date().toISOString(),
        companyName: cfg?.company_name ?? "",
        servicesSummary: cfg?.services_summary ?? "",
        businessHours: cfg?.business_hours ?? {},
        qualificationQuestions: cfg?.qualification_questions ?? [],
        handoffRules: cfg?.handoff_rules ?? {},
        commercialInfo: cfg?.commercial_info ?? "",
        faq: cfg?.faq ?? [],
        toneOfVoice: cfg?.tone_of_voice ?? "cordial e objetivo",
        greetingMessage: cfg?.greeting_message ?? "",
        isFirstContact: recentHistory.length === 0,
        replyAsVoice: voiceRequested,
        memories: memRes.rows,
        contactMemories: contactMemRes.rows,
        upcomingAppointments: upcomingApptRes.rows.map((a) => ({
          title: a.title,
          startsAt: new Date(a.starts_at).toISOString(),
          endsAt: new Date(a.ends_at).toISOString(),
          status: a.status,
        })),
        recentHistory,
      },
    });

    const execResult = await executeAgentActions(
      pool,
      {
        tenantId: ctx.tenant_id,
        contactId,
        conversationId,
        contactPhone: canonicalPhone,
        contactName: extracted.displayName || canonicalPhone,
      },
      aiResult.actions ?? [],
    );

    const finalReply = execResult.appointmentConflict
      ? `${aiResult.reply}\n\nObs.: esse horário já estava reservado na agenda. Qual outro dia ou horário fica melhor para você?`.trim()
      : aiResult.reply;

    let sent: { externalId: string | null } | null = null;
    let replyStoredBody = finalReply;

    // Resposta em voz é SOB DEMANDA: só acontece quando o cliente pede explicitamente.
    // Sem pedido explícito, a resposta sempre sai em texto.
    if (ctx.voice_reply_enabled && voiceRequested) {
      const synth = await synthesizeSpeechBuffer(finalReply);
      if (synth.ok) {
        try {
          sent = await adapter.sendVoice(sessionName, canonicalPhone, synth.buffer, synth.mimetype);
          replyStoredBody = `[Áudio enviado]: ${finalReply}`;
        } catch (voiceErr) {
          console.warn("[webhooks/waha] fallback para texto após falha no sendVoice:", voiceErr);
        }
      }
    }

    if (!sent) {
      sent = await adapter.sendText(sessionName, canonicalPhone, finalReply);
    }

    await pool.query(
      `INSERT INTO messages (tenant_id, conversation_id, sender_type, body, external_id)
       VALUES ($1, $2, 'ai', $3, $4)`,
      [ctx.tenant_id, conversationId, replyStoredBody, sent.externalId],
    );

    if (!execResult.reportUpdated) {
      const reportMsgs = [
        ...histRes.rows.slice().reverse(),
        { sender_type: "ai", body: finalReply },
      ];
      const heuristic = generateConversationReportHeuristic(
        reportMsgs,
        extracted.displayName || canonicalPhone,
      );
      await pool.query(
        `INSERT INTO conversation_reports (
           tenant_id, conversation_id, contact_id, summary, customer_intent, sentiment, outcome, next_action, message_count, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
         ON CONFLICT (conversation_id) DO UPDATE SET
           summary = EXCLUDED.summary,
           customer_intent = EXCLUDED.customer_intent,
           sentiment = EXCLUDED.sentiment,
           outcome = EXCLUDED.outcome,
           next_action = EXCLUDED.next_action,
           message_count = EXCLUDED.message_count,
           updated_at = now()`,
        [
          ctx.tenant_id,
          conversationId,
          contactId,
          heuristic.summary,
          heuristic.customer_intent,
          heuristic.sentiment,
          heuristic.outcome,
          heuristic.next_action,
          reportMsgs.length,
        ],
      );
      await pool.query(
        `UPDATE contacts
         SET interest = CASE WHEN interest = '' THEN $3 ELSE interest END
         WHERE id = $1 AND tenant_id = $2`,
        [contactId, ctx.tenant_id, heuristic.customer_intent.slice(0, 160)],
      );
    }

    await pool.query(
      `INSERT INTO ai_usage_ledger (tenant_id, source, model, prompt_tokens, completion_tokens, tool_calls)
       VALUES ($1, 'whatsapp_agent', $2, $3, $4, $5)`,
      [
        ctx.tenant_id,
        aiResult.model ?? "kairos-intelligence",
        aiResult.promptTokens ?? 0,
        aiResult.completionTokens ?? 0,
        execResult.executedCount,
      ],
    );

    return NextResponse.json({
      ok: true,
      ai_executed: true,
      tools_executed: execResult.executedCount,
      handoff_triggered: execResult.handoffTriggered,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao processar resposta IA / envio WAHA";
    console.error("[webhooks/waha] erro IA/envio:", err);
    try {
      await pool.query(
        `INSERT INTO integration_logs (tenant_id, provider, level, message)
         VALUES ($1, 'waha_gows', 'error', $2)`,
        [ctx.tenant_id, msg.slice(0, 500)],
      );
    } catch {
      // ignore secondary logging failure
    }
    return NextResponse.json({
      ok: true,
      inbound_saved: true,
      ai_executed: false,
      error: "ai_or_send_failed",
    });
  }
}
