import { NextResponse } from "next/server";

import { isGoogleAuthEnabled } from "@/lib/auth/google";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ google: isGoogleAuthEnabled() });
}
