import { NextRequest, NextResponse } from "next/server";

import { readSessionFromRequest } from "@/lib/auth/session";
import { getTenantGoogleCalendarStatus } from "@/lib/calendar/google-calendar";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const status = await getTenantGoogleCalendarStatus(getPool(), session.tenantId);
  return NextResponse.json(status);
}

export async function DELETE(req: NextRequest) {
  const session = readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  await getPool().query("DELETE FROM google_calendar_connections WHERE tenant_id = $1", [
    session.tenantId,
  ]);
  return NextResponse.json({ ok: true });
}
