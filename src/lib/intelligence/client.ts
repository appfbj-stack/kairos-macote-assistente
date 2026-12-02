export type IntelligenceAgentRole = "kairos_admin" | "customer_attendant";

export type IntelligenceAction =
  | "reply_customer"
  | "qualify_lead"
  | "handoff_human"
  | "update_config"
  | "change_billing"
  | "disconnect_whatsapp"
  | "update_handoff_rules";

const ADMIN_ONLY_ACTIONS = new Set<IntelligenceAction>([
  "update_config",
  "change_billing",
  "disconnect_whatsapp",
  "update_handoff_rules",
]);

export class RolePermissionError extends Error {
  constructor(role: IntelligenceAgentRole, action: IntelligenceAction) {
    super(`Papel '${role}' não tem permissão para executar '${action}'.`);
  }
}

/**
 * Garante a separação estrita: o agente de atendimento aos clientes finais
 * NUNCA pode alterar configurações administrativas da empresa.
 */
export function assertAgentRoleCanPerform(
  role: IntelligenceAgentRole,
  action: IntelligenceAction,
): void {
  if (role === "customer_attendant" && ADMIN_ONLY_ACTIONS.has(action)) {
    throw new RolePermissionError(role, action);
  }
}

export interface IntelligenceRequest {
  tenantId: string;
  role: IntelligenceAgentRole;
  userId?: string | null;
  channel: "whatsapp" | "in_app";
  message: string;
  senderPhone?: string | null;
  context?: Record<string, unknown>;
}

export interface IntelligenceResponse {
  reply: string;
  intent?: string;
  promptTokens?: number;
  completionTokens?: number;
  toolCalls?: number;
  model?: string;
}

export async function callKairosIntelligence(
  input: IntelligenceRequest,
  options?: { baseUrl?: string; internalSecret?: string; fetchImpl?: typeof fetch },
): Promise<IntelligenceResponse> {
  const baseUrl = (options?.baseUrl ?? process.env.KAIROS_INTELLIGENCE_URL ?? "")
    .trim()
    .replace(/\/+$/, "");
  const secret = (options?.internalSecret ?? process.env.INTERNAL_SECRET ?? "").trim();
  if (!baseUrl || !secret) {
    throw new Error("KAIROS_INTELLIGENCE_URL ou INTERNAL_SECRET não configurada.");
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const res = await fetchFn(`${baseUrl}/v1/run`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Secret": secret,
    },
    body: JSON.stringify({
      product: "assistente",
      organization_id: input.tenantId,
      tenant_id: input.tenantId,
      agent_role: input.role,
      user_id: input.userId ?? null,
      channel: input.channel,
      sender_phone: input.senderPhone ?? null,
      message: input.message,
      context: input.context ?? {},
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) {
    throw new Error(`KAIROS Intelligence retornou HTTP ${res.status}`);
  }

  return (await res.json()) as IntelligenceResponse;
}
