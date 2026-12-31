// Tiruan Supabase untuk demo dan uji lokal: Postgres di memori (PGlite) dengan
// migrasi dan RLS asli, plus sebagian kecil API Auth, REST, dan Storage.
// BUKAN untuk produksi. Hanya mendengarkan di 127.0.0.1; data hilang saat dihentikan.
import { PGlite } from "@electric-sql/pglite";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";

const MIGRATIONS = new URL("../supabase/migrations/", import.meta.url);
const parsers = { 1700: Number, 1082: (v) => v };
const OPS = { eq: "=", lt: "<", gt: ">", gte: ">=", lte: "<=", like: "like", ilike: "ilike" };
const ident = (name) => { if (!/^\w+$/.test(name)) throw new Error("Nama tidak valid: " + name); return name; };

export async function startBackend({ port, appOrigin, autoConfirm = true }) {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
    create table auth.users (id uuid primary key default gen_random_uuid(), email varchar(255) unique, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, unique (bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema auth, public, storage to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant all on storage.objects to anon, authenticated;`);
  for (const file of fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    // gen_random_uuid() sudah bawaan Postgres; PGlite tidak menyertakan pgcrypto.
    await db.exec(fs.readFileSync(new URL(file, MIGRATIONS), "utf8").replace("create extension if not exists pgcrypto;", ""));
  }

  const { rows: setReturning } = await db.query("select proname from pg_proc where proretset and pronamespace = 'public'::regnamespace");
  const TABLE_FUNCTIONS = setReturning.map((r) => r.proname);

  const passwords = new Map(), access = new Map(), refresh = new Map(), files = new Map(), links = new Map();
  let queue = Promise.resolve();
  // Satu koneksi dipakai bersama, jadi query dijalankan bergantian dengan identitas masing-masing.
  const as = (uid, sql, params) => (queue = queue.catch(() => {}).then(async () => {
    await db.exec(`select set_config('request.uid', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"}`);
    try { return await db.query(sql, params, { parsers }); } finally { await db.exec("reset role"); }
  }));
  const admin = (sql, params) => (queue = queue.catch(() => {}).then(() => db.query(sql, params, { parsers })));

  const publicUser = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, user_metadata: u.raw_user_meta_data ?? {}, app_metadata: {}, created_at: new Date().toISOString() });
  const findUser = async (column, value) => (await admin(`select * from auth.users where ${column} = $1`, [value])).rows[0];
  const createUser = async (email, password, meta) => {
    const { rows } = await admin("insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, now(), $2) returning *", [email, meta ?? {}]);
    passwords.set(email, password);
    return rows[0];
  };
  const session = (user) => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const expires_in = 12 * 3600, expires_at = Math.floor(Date.now() / 1000) + expires_in;
    const access_token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, exp: expires_at, role: "authenticated" })}.${crypto.randomBytes(24).toString("base64url")}`;
    const refresh_token = crypto.randomUUID();
    access.set(access_token, user.id);
    refresh.set(refresh_token, user.id);
    return { access_token, refresh_token, token_type: "bearer", expires_in, expires_at, user: publicUser(user) };
  };

  async function handle(req, send) {
    const url = new URL(req.url, "http://localhost"), path = decodeURIComponent(url.pathname);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const body = /json/.test(req.headers["content-type"] ?? "") && raw.length ? JSON.parse(raw) : {};
    const uid = access.get((req.headers.authorization ?? "").replace("Bearer ", "")) ?? null;

    if (path === "/auth/v1/signup") {
      const email = String(body.email).toLowerCase();
      if (passwords.has(email)) return send(422, { code: "user_already_exists", error_code: "user_already_exists", msg: "exists" });
      const user = await createUser(email, body.password, body.data);
      return send(200, autoConfirm ? session(user) : publicUser(user));
    }
    if (path === "/auth/v1/token") {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const id = refresh.get(body.refresh_token);
        return id ? send(200, session(await findUser("id", id))) : send(400, { code: "refresh_token_not_found", error_code: "refresh_token_not_found", msg: "invalid" });
      }
      const email = String(body.email ?? "").toLowerCase();
      if (!body.password || passwords.get(email) !== body.password) return send(400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "invalid" });
      return send(200, session(await findUser("email", email)));
    }
    if (path === "/auth/v1/user") return uid ? send(200, publicUser(await findUser("id", uid))) : send(401, { msg: "unauthorized" });
    if (path === "/auth/v1/logout") return send(204);

    if (path.startsWith("/storage/v1/object/")) {
      const [first, ...rest] = path.slice("/storage/v1/object/".length).split("/");
      if (first === "sign" && req.method === "GET") {
        const file = files.get(links.get(url.searchParams.get("token")));
        return file ? send(200, file.data, { "content-type": file.type }) : send(404, { message: "not found" });
      }
      if (first === "list") {
        const { rows } = await as(uid, "select id, name from storage.objects where bucket_id = $1 and starts_with(name, $2) order by name", [rest[0], body.prefix.replace(/\/?$/, "/")]);
        return send(200, rows.map((r) => ({ id: r.id, name: r.name.split("/").pop() })));
      }
      if (first === "sign" && rest.length > 1) {
        const name = rest.slice(1).join("/");
        const { rows } = await as(uid, "select name from storage.objects where bucket_id = $1 and name = $2", [rest[0], name]);
        if (!rows.length) return send(404, { message: "not found" });
        const token = crypto.randomUUID();
        links.set(token, `${rest[0]}/${name}`);
        return send(200, { signedURL: `/object/sign/${rest[0]}/${name}?token=${token}` });
      }
      if (first === "sign") {
        const { rows } = await as(uid, "select name from storage.objects where bucket_id = $1 and name = any($2)", [rest[0], body.paths]);
        const visible = new Set(rows.map((r) => r.name));
        return send(200, body.paths.map((name) => {
          if (!visible.has(name)) return { path: name, signedURL: null, error: "not found" };
          const token = crypto.randomUUID();
          links.set(token, `${rest[0]}/${name}`);
          return { path: name, signedURL: `/object/sign/${rest[0]}/${name}?token=${token}`, error: null };
        }));
      }
      if (req.method === "DELETE") {
        const { rows } = await as(uid, "delete from storage.objects where bucket_id = $1 and name = any($2) returning name", [first, body.prefixes]);
        rows.forEach((r) => files.delete(`${first}/${r.name}`));
        return send(200, rows);
      }
      const form = await new Response(raw, { headers: { "content-type": req.headers["content-type"] } }).formData();
      const file = [...form.values()].find((v) => typeof v !== "string");
      const bucket = (await admin("select * from storage.buckets where id = $1", [first])).rows[0];
      if (!file || !bucket?.allowed_mime_types.includes(file.type) || file.size > bucket.file_size_limit) return send(400, { message: "invalid file" });
      await as(uid, "insert into storage.objects (bucket_id, name) values ($1, $2)", [first, rest.join("/")]);
      files.set(`${first}/${rest.join("/")}`, { data: Buffer.from(await file.arrayBuffer()), type: file.type });
      return send(200, { Id: crypto.randomUUID(), Key: `${first}/${rest.join("/")}` });
    }

    if (path.startsWith("/rest/v1/rpc/")) {
      const fn = ident(path.slice("/rest/v1/rpc/".length)), keys = Object.keys(body).map(ident);
      const { rows } = await as(uid, `select * from public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`)})`, keys.map((k) => body[k]));
      return send(200, TABLE_FUNCTIONS.includes(fn) ? rows : Object.values(rows[0])[0]);
    }
    if (path.startsWith("/rest/v1/")) {
      const table = ident(path.slice("/rest/v1/".length)), params = [], where = [];
      const columns = (url.searchParams.get("select") ?? "*").split(",").map((c) => (c === "*" ? c : ident(c))).join(",");
      let tail = "";
      for (const [key, value] of url.searchParams) {
        if (key === "select" || key === "columns") continue;
        if (key === "order") { tail = ` order by ${value.split(",").map((o) => { const [c, d] = o.split("."); return `${ident(c)} ${d === "desc" ? "desc" : "asc"}`; })}${tail}`; continue; }
        if (key === "offset") { tail += ` offset ${Number(value)}`; continue; }
        if (key === "limit") { tail += ` limit ${Number(value)}`; continue; }
        const dot = value.indexOf("."), op = OPS[value.slice(0, dot)];
        if (!op) throw new Error("Filter tidak didukung: " + value);
        params.push(value.slice(dot + 1));
        where.push(`${ident(key)} ${op} $${params.length}`);
      }
      const filter = where.length ? ` where ${where.join(" and ")}` : "";
      let sql = `select ${columns} from public.${table}${filter}${tail}`;
      if (req.method === "POST" || req.method === "PATCH") {
        const keys = Object.keys(body).map(ident), offset = params.length;
        params.push(...keys.map((k) => body[k]));
        sql = req.method === "POST"
          ? `insert into public.${table} (${keys}) values (${keys.map((_, i) => `$${i + 1}`)}) returning ${columns}`
          : `update public.${table} set ${keys.map((k, i) => `${k} = $${offset + i + 1}`)}${filter} returning ${columns}`;
      }
      const { rows } = await as(uid, sql, params);
      return send(200, /pgrst\.object/.test(req.headers.accept ?? "") ? rows[0] : rows, { "content-range": `0-0/${rows.length}` });
    }
    return send(404, { message: "not found" });
  }

  const server = http.createServer(async (req, res) => {
    const send = (status, data, headers = {}) => {
      const binary = Buffer.isBuffer(data);
      res.writeHead(status, {
        "access-control-allow-origin": appOrigin, "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
        "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
        ...(status === 204 ? {} : { "content-type": "application/json" }), ...headers,
      });
      res.end(status === 204 || req.method === "HEAD" ? undefined : binary ? data : JSON.stringify(data ?? null));
    };
    if (req.method === "OPTIONS") return send(204);
    try { await handle(req, send); } catch (error) { send(400, { code: error.code, message: error.message }); }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
  const putFile = async (uid, bucket, name, data, type) => {
    await as(uid, "insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, name]);
    files.set(`${bucket}/${name}`, { data, type });
  };
  return { as, admin, createUser, putFile, server };
}
