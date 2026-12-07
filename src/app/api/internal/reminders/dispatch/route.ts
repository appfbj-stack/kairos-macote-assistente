import { NextRequest, NextResponse } from "next/server";
import { readSessionFromRequest } from "@/lib/auth/session";
import { dispatchDueReminders } from "@/lib/reminders/runner";
import { safeSecretEqual } from "@/lib/security/timing";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const internalSecret = (process.env.INTERNAL_SECRET ?? "").trim();
  const headerSecret = (req.headers.get("x-internal-secret") ?? "").trim();
  const isInternalAuthorized = safeSecretEqual(headerSecret, internalSecret);

  let tenantId: string | undefined;
  if (!isInternalAuthorized) {
    const session = readSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    if (!session.isPlatformAdmin) {
      tenantId = session.tenantId;
    }
  }

  try {
    const summary = await dispatchDueReminders({ limit: 30, tenantId });
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    console.error("[internal/reminders/dispatch] erro:", err);
    return NextResponse.json({ error: "reminder_dispatch_failed" }, { status: 500 });
  }
}
