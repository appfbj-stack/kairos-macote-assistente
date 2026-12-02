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
