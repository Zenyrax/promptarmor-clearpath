import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session-token";

/**
 * Optimistic check only: sends visitors without a valid session cookie to the
 * login page before any page renders. The real authorization happens next to
 * the data, in every page and route handler (see src/lib/auth.ts).
 */
export async function proxy(request: NextRequest) {
  const session = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
  );

  if (!session) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Every page except /login. API routes answer with 401/403 JSON themselves.
  matcher: ["/((?!api|login|_next/static|_next/image|favicon.ico|.*\\.svg$).*)"],
};
