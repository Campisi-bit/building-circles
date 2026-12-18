import { NextResponse, type NextRequest } from "next/server";

// Founder-only pages sit behind HTTP Basic auth until real accounts exist.
// Set ADMIN_PASSWORD in the environment; without it, admin stays locked.
export function proxy(request: NextRequest) {
  const password = process.env.ADMIN_PASSWORD;
  const header = request.headers.get("authorization") ?? "";
  if (password && header.startsWith("Basic ")) {
    const decoded = atob(header.slice(6));
    const given = decoded.slice(decoded.indexOf(":") + 1);
    if (given === password) return NextResponse.next();
  }
  return new NextResponse("Admin access required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Building Circles admin"' },
  });
}

export const config = { matcher: ["/admin/:path*"] };
