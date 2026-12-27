import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  COOKIE_NAME,
  verifyAdminSessionToken,
  verifyStaffSessionToken,
} from "@/lib/auth";

// Signature checks only. Route handlers and the inbox layout also confirm the
// account still exists and is active (lib/session.ts).

const STAFF_LOGIN_PATH = "/login";
const ADMIN_PATH = "/admin";
const publicPaths = [
  "/api/auth/login",
  "/api/admin/login",
  "/api/captcha",
  "/api/webhooks/resend",
  "/api/webhooks/cal",
];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (publicPaths.some((path) => pathname.startsWith(path))) {
    return NextResponse.next();
  }

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.match(/\.(svg|png|jpg|jpeg|gif|webp|ico)$/)
  ) {
    return NextResponse.next();
  }

  // These pages decide for themselves (with a DB check) whether to show a login form.
  if (pathname === ADMIN_PATH || pathname === STAFF_LOGIN_PATH) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/admin/")) {
    const admin = await verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value);
    return admin ? NextResponse.next() : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const staff = await verifyStaffSessionToken(request.cookies.get(COOKIE_NAME)?.value);

  if (!staff) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const loginUrl = new URL(STAFF_LOGIN_PATH, request.url);
    loginUrl.searchParams.set("from", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  // Requests passing through here are cut off at 10 MB, so local file uploads skip it;
  // that route checks the session itself.
  matcher: ["/((?!_next/static|_next/image|api/uploads/).*)"],
};
