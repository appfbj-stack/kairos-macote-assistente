export interface PlanQuotaLimits {
  maxMessagesMonth: number;
  maxTokensMonth: number;
  maxAgentRunsMonth: number;
  maxToolCallsMonth: number;
}

export interface MonthlyUsageTotals {
  messages: number;
  tokens: number;
  agentRuns: number;
  toolCalls: number;
}

export interface QuotaCheckResult {
  allowed: boolean;
  exceededMetric: keyof MonthlyUsageTotals | null;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.floor(num);
}

/**
 * Limite rígido padrão para contas em período de teste grátis (10 dias) ou sem assinatura ativa,
 * evitando consumo ilimitado de tokens durante o trial.
 */
export function getTrialQuotaLimits(
  env: Record<string, string | undefined> = process.env,
): PlanQuotaLimits {
  return {
    maxMessagesMonth: parsePositiveInt(env.TRIAL_MAX_MESSAGES, 200),
    maxTokensMonth: parsePositiveInt(env.TRIAL_MAX_TOKENS, 150000),
    maxAgentRunsMonth: parsePositiveInt(env.TRIAL_MAX_AGENT_RUNS, 150),
    maxToolCallsMonth: parsePositiveInt(env.TRIAL_MAX_TOOL_CALLS, 300),
  };
}

/**
 * Enquanto a assinatura não estiver `active` (ex.: trial_ativo, pendente),
 * limita o tenant ao menor teto entre o plano base e a cota do trial.
 */
export function resolveEffectiveQuotaLimits(
  planLimits: PlanQuotaLimits,
  subscriptionStatus: string | null | undefined,
  trialLimits: PlanQuotaLimits = getTrialQuotaLimits(),
): PlanQuotaLimits {
  if (subscriptionStatus === "active") {
    return planLimits;
  }
  return {
    maxMessagesMonth: Math.min(planLimits.maxMessagesMonth, trialLimits.maxMessagesMonth),
    maxTokensMonth: Math.min(planLimits.maxTokensMonth, trialLimits.maxTokensMonth),
    maxAgentRunsMonth: Math.min(planLimits.maxAgentRunsMonth, trialLimits.maxAgentRunsMonth),
    maxToolCallsMonth: Math.min(planLimits.maxToolCallsMonth, trialLimits.maxToolCallsMonth),
  };
}

export function checkTenantAiQuota(
  limits: PlanQuotaLimits,
  usage: MonthlyUsageTotals,
): QuotaCheckResult {
  if (usage.messages >= limits.maxMessagesMonth) {
    return { allowed: false, exceededMetric: "messages" };
  }
  if (usage.tokens >= limits.maxTokensMonth) {
    return { allowed: false, exceededMetric: "tokens" };
  }
  if (usage.agentRuns >= limits.maxAgentRunsMonth) {
    return { allowed: false, exceededMetric: "agentRuns" };
  }
  if (usage.toolCalls >= limits.maxToolCallsMonth) {
    return { allowed: false, exceededMetric: "toolCalls" };
  }
  return { allowed: true, exceededMetric: null };
}

export function checkSimulatorQuota(
  currentCount: number,
  maxDemoMessages: number = 10,
): { allowed: boolean; remaining: number } {
  const safeMax = Math.max(1, maxDemoMessages);
  const remaining = Math.max(0, safeMax - currentCount);
  return {
    allowed: currentCount < safeMax,
    remaining,
  };
}
