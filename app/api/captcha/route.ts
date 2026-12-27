import { NextResponse } from "next/server";
import { createChallenge, type CaptchaPurpose } from "@/lib/captcha";

/** GET /api/captcha?for=admin|staff — a new single-use shape puzzle. */
export async function GET(request: Request) {
  const purpose: CaptchaPurpose = new URL(request.url).searchParams.get("for") === "admin" ? "admin" : "staff";
  return NextResponse.json(createChallenge(purpose), {
    headers: { "Cache-Control": "no-store" },
  });
}
