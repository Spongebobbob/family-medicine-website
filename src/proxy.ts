import { NextRequest, NextResponse } from "next/server";
import { learningCookie, safeLearningPath, validSession } from "./lib/learning-session";

export function proxy(request: NextRequest) {
  let response: NextResponse;
  if (validSession(request.cookies.get(learningCookie)?.value, process.env.LEARNING_PASSWORD_HASH)) {
    response = NextResponse.next();
  } else {
    const target = new URL("/access/learning/", request.url);
    target.searchParams.set("next", safeLearningPath(request.nextUrl.pathname));
    response = NextResponse.redirect(target);
  }
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return response;
}

// Also covers RSC/prefetch requests and alternate learning URL suffixes.
export const config = { matcher: "/learning(.*)" };
