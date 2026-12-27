// Small shared helpers: ids, hashing, JSON answers and errors.
const enc = new TextEncoder();
export const now = () => new Date().toISOString();
export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const rand = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
// The secret behind every code. This source is public, so there is no word that takes its place: without CODE_PEPPER, or with one of less than 32
// characters, every code is closed (sign-in, a booking by link, how someone gets paid). Only on localhost, where no other person comes, any word will do.
// SHORT_SECRET "ok": for an app that is older than this rule. Then a short one counts, and only a missing one closes. A new house never needs it.
const LONG = 32, onlyHere = (env) => { const all = [env.APP_HOST, env.MY_HOST, env.HOUSE_BASE].filter(Boolean); return all.length > 0 && all.every((h) => /(^|\.)localhost$/.test(h)); };
const goodSecret = (env, v) => typeof v === "string" && v.length >= (onlyHere(env) || env.SHORT_SECRET === "ok" ? 1 : LONG);
export const missing = (env) => (goodSecret(env, env.CODE_PEPPER) || onlyHere(env) ? null : "CODE_PEPPER"); // the name of the setting, never its value
export function pepper(env) {
  if (missing(env)) throw new Fail(503, "Codes are closed: the setting CODE_PEPPER is missing, or it has less than 32 characters. The person who runs this app has to add it.", "no_secret");
  return env.CODE_PEPPER || "dev";
}
// A typed email address for a counter: a keyed hash, so that the counters show nobody's address. The key is the secret LIMIT_KEY, else CODE_PEPPER.
export async function mask(env, email) {
  const key = await crypto.subtle.importKey("raw", enc.encode("limits:" + (goodSecret(env, env.LIMIT_KEY) ? env.LIMIT_KEY : pepper(env))), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(String(email).trim().toLowerCase()))).slice(0, 40);
}
// All boxes have the same length (or the next step of 1 KB), so that the length shows nothing about what is in them.
const fill = (s) => s.padEnd(Math.ceil((s.length + 1) / 1024) * 1024, " ");
// A small box that only the holder of the key can open. The key is random and stays in the browser; we keep only its hash.
const boxKey = async (key) => crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode("box:" + key)), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function seal(key, obj) { const iv = crypto.getRandomValues(new Uint8Array(12)); return hex(iv) + hex(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await boxKey(key), enc.encode(fill(JSON.stringify(obj))))); }
export async function unseal(key, box) { try { const b = Uint8Array.from(String(box).match(/../g).map((x) => parseInt(x, 16))); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, await boxKey(key), b.slice(12)))); } catch { return null; } }
export const id = (p) => `${p}_${rand(12)}`;
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(String(s))));
export function safeEqual(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }
export class Fail extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code || "error"; } }
// The only place that writes to the log. A line never holds a code, an email address, a message text, an id or a network address: only what
// failed, the kind of error, the route with its ids taken out, and places in our own code. The error's own words are left out, except the
// database's fixed words with table and column names.
export function logError(what, e, req) {
  const line = { what, kind: e instanceof Error && /^[A-Za-z]{1,40}$/.test(e.name) ? e.name : "Error" }, words = String((e && e.message) || "").match(/(?:UNIQUE|NOT NULL|CHECK|FOREIGN KEY) constraint failed(?:: [a-z_]+\.[a-z_]+)?|no such (?:table|column): [a-z_]+/);
  if (words) line.database = words[0];
  if (e instanceof Fail) line.code = e.code;
  if (e && Number.isInteger(e.status)) line.status = e.status;
  if (req) line.route = `${req.method} ${new URL(req.url).pathname.split("/").slice(0, 8).map((x) => (/^[a-z-]{0,20}$/.test(x) ? x : "*")).join("/")}`;
  const at = String((e && e.stack) || "").split("\n").filter((l) => /^\s+at (?:async )?[\w.$<>]* ?\(?[\w./:-]+:\d+:\d+\)?$/.test(l)).slice(0, 5).map((l) => l.trim()); if (at.length) line.at = at;
  console.error(JSON.stringify(line));
}
export const SEC = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
export const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", ...SEC, ...headers } });
export const text = (v, max) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, max);
export const cleanEmail = (v) => { const e = String(v ?? "").trim().toLowerCase().slice(0, 254); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : ""; };
export const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v; // no February 31
