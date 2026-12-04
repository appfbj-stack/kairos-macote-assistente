/**
 * Funções puras para automação 24h no WhatsApp:
 * 1) Janela de agrupamento de mensagens picadas (debounce).
 * 2) Pausa temporária automática quando o operador responde pelo celular.
 */

export function getDebounceMs(envValue?: string): number {
  const raw = envValue ?? process.env.WHATSAPP_DEBOUNCE_MS;
  if (raw === undefined || raw.trim() === "") return 4000;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 4000;
  return Math.min(Math.floor(parsed), 15000);
}

export function isAiTemporarilyPaused(
  aiPausedUntil: Date | string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!aiPausedUntil) return false;
  const ts = aiPausedUntil instanceof Date ? aiPausedUntil.getTime() : new Date(aiPausedUntil).getTime();
  if (!Number.isFinite(ts)) return false;
  return ts > now.getTime();
}

export function computeAiPauseUntil(
  pauseMinutes: number = 60,
  now: Date = new Date(),
): Date {
  const safeMinutes = Number.isFinite(pauseMinutes) ? pauseMinutes : 60;
  const clamped = Math.min(Math.max(Math.round(safeMinutes), 5), 1440);
  return new Date(now.getTime() + clamped * 60_000);
}

export function shouldYieldToNewerCustomerMessage(
  currentMessageId: string,
  latestCustomerMessageId: string | null,
): boolean {
  return Boolean(latestCustomerMessageId && latestCustomerMessageId !== currentMessageId);
}

export interface BurstMessageItem {
  id: string;
  sender_type: string;
  body: string;
  created_at: Date | string;
}

/**
 * Agrupa mensagens consecutivas recentes do cliente (em ordem cronológica) que ainda não
 * foram intercaladas por resposta da IA ou de um atendente humano.
 */
export function collectConsecutiveCustomerMessages(
  messages: BurstMessageItem[],
  maxAgeMs: number = 120_000,
  maxMessages: number = 6,
): string {
  if (!Array.isArray(messages) || messages.length === 0) return "";

  const sorted = messages
    .slice()
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const newest = sorted[sorted.length - 1];
  const newestTime = new Date(newest.created_at).getTime();
  const collected: string[] = [];

  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const item = sorted[i];
    if (item.sender_type !== "customer") break;

    const itemTime = new Date(item.created_at).getTime();
    if (Number.isFinite(newestTime) && Number.isFinite(itemTime)) {
      if (newestTime - itemTime > maxAgeMs) break;
    }

    const cleanBody = (item.body ?? "").trim();
    if (cleanBody) {
      collected.push(cleanBody);
    }
    if (collected.length >= maxMessages) break;
  }

  return collected.reverse().join("\n");
}
