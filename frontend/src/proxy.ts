import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";

function signIn(request: NextRequest) {
  return NextResponse.redirect(new URL("/auth/login", request.url));
}

export default auth?.middleware({ loginUrl: "/auth/login" }) ?? signIn;
export const config = { matcher: ["/home/:path*", "/onboarding"] };
