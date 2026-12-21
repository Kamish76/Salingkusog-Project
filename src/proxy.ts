import { auth } from "@/lib/auth/server";
import { NextResponse, type NextRequest } from "next/server";

// Use Neon Auth middleware configured to process OAuth verifier exchanges.
// IMPORTANT: loginUrl must NOT be "/" because neonAuthMiddleware skips OAuth token
// verification on any request matching loginUrl!
const authMiddleware = auth.middleware({
  loginUrl: "/auth/sign-in",
});

export async function proxy(request: NextRequest) {
  // If returning from OAuth with a session verifier, execute the exchange
  if (request.nextUrl.searchParams.has("neon_auth_session_verifier")) {
    const res = await authMiddleware(request);
    const location = res.headers.get("location");
    // If verification encountered a non-matching login redirect, gracefully send to root
    if (location && location.includes("/auth/sign-in")) {
      return NextResponse.redirect(new URL("/", request.url), { headers: res.headers });
    }
    return res;
  }

  // Allow standard routes to proceed (page-level RBAC handles authorization gates)
  return NextResponse.next();
}

export { proxy as middleware };
export default proxy;

export const config = {
  matcher: [
    /*
     * Match all request paths except static assets and SEO/crawler metadata routes:
     * - _next/static, _next/image
     * - favicon.ico, robots.txt, sitemap.xml, manifest.webmanifest
     * - opengraph-image, twitter-image, icon, apple-icon
     */
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|opengraph-image|twitter-image|icon|apple-icon|google6ea4dd9211964129\\.html).*)",
  ],
};
