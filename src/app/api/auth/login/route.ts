import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { verifyPassword } from "@/lib/auth/password";
import { attachSessionCookie, signSessionToken } from "@/lib/auth/session";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "validation_error" }, { status: 400 });
  }

  const pool = getPool();
  const email = parsed.data.email.toLowerCase();

  const userRes = await pool.query<{
    id: string;
    password_hash: string;
    is_platform_admin: boolean;
    tenant_id: string;
    role: "owner" | "member";
  }>(
    `SELECT u.id, u.password_hash, u.is_platform_admin, tm.tenant_id, tm.role
     FROM users u
     JOIN tenant_members tm ON tm.user_id = u.id
     WHERE u.email = $1
     ORDER BY tm.created_at ASC
     LIMIT 1`,
    [email],
  );

  const row = userRes.rows[0];
  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
  }

  const token = signSessionToken({
    userId: row.id,
    tenantId: row.tenant_id,
    role: row.role,
    isPlatformAdmin: row.is_platform_admin,
  });

  const res = NextResponse.json({ ok: true, tenantId: row.tenant_id });
  attachSessionCookie(res, token);
  return res;
}
