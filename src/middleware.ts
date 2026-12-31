import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPortal, portalPath, safePath } from "@/lib/next-path";

const PUBLIC = new Set(["/login", "/daftar", "/nasabah/masuk", "/nasabah/daftar"]);

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase environment variables belum diatur.");

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items: { name: string; value: string; options: CookieOptions }[]) {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  const { pathname, searchParams } = request.nextUrl;
  const isPrivate = !PUBLIC.has(pathname);
  if (isPrivate === Boolean(user)) return response;

  // Nasabah dan petugas punya halaman masuk serta beranda masing-masing.
  const portal = isPortal(pathname);
  const wanted = searchParams.get("tujuan");
  const home = portal ? portalPath(wanted) ?? "/nasabah" : safePath(wanted) ?? "/org";
  const target = new URL(!isPrivate ? home : portal ? "/nasabah/masuk" : "/login", request.url);
  if (isPrivate && pathname !== "/org" && pathname !== "/nasabah" && safePath(pathname)) target.searchParams.set("tujuan", pathname);
  const redirect = NextResponse.redirect(target);
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export const config = { matcher: ["/org/:path*", "/nasabah/:path*", "/login", "/daftar"] };
