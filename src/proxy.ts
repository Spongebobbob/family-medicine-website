import { NextResponse } from "next/server";
export function proxy() {
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return response;
}
export const config = { matcher: ["/learning(.*)", "/api/learning/:path*"] };
