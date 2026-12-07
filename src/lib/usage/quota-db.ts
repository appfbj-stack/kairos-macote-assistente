import type { Pool } from "pg";
import type { MonthlyUsageTotals } from "./guard";

export async function loadTenantMonthlyUsage(
  pool: Pool,
  tenantId: string,
): Promise<MonthlyUsageTotals> {
  const res = await pool.query<{
    runs: string;
    tokens: string;
    tools: string;
    messages: string;
  }>(
    `SELECT
       COUNT(*)::text AS runs,
       COALESCE(SUM(prompt_tokens + completion_tokens), 0)::text AS tokens,
       COALESCE(SUM(tool_calls), 0)::text AS tools,
       (SELECT COUNT(*) FROM messages m WHERE m.tenant_id = $1 AND m.created_at >= date_trunc('month', now()))::text AS messages
     FROM ai_usage_ledger
     WHERE tenant_id = $1 AND created_at >= date_trunc('month', now())`,
    [tenantId],
  );

  const row = res.rows[0];
  return {
    messages: Number(row?.messages ?? 0),
    tokens: Number(row?.tokens ?? 0),
    agentRuns: Number(row?.runs ?? 0),
    toolCalls: Number(row?.tools ?? 0),
  };
}
