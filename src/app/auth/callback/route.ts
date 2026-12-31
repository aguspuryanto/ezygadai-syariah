import { NextResponse, type NextRequest } from "next/server";
import { NEXT_COOKIE, portalPath, safePath } from "@/lib/next-path";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const next = safePath(request.cookies.get(NEXT_COOKIE)?.value);
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const response = NextResponse.redirect(new URL(next ?? "/org", request.url));
      response.cookies.delete(NEXT_COOKIE);
      return response;
    }
  }
  const login = new URL(`${portalPath(next) ? "/nasabah/masuk" : "/login"}?konfirmasi=gagal`, request.url);
  if (next) login.searchParams.set("tujuan", next);
  return NextResponse.redirect(login);
}
