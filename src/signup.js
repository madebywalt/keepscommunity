import { now, json, id, text, safeEqual, hex, logError, Fail } from "./util.js";
// Sign-up with payment. The shared sign-up service takes the payment in Stripe and tells us, server to server, to make the house, and
// later how the payment stands. No card data, no Stripe key and no payment page of our own here. Off unless SIGNUP_PAY is "on" and the secret
// SIGNUP_SECRET is set. SIGNUP_LIVE "off" takes only test messages, and "on" only live ones.
//
// Everything that the service must agree with us about is in this block and in signed(): change names here only.
export const PATH = "/service/signup"; // POST, on app. only
export const NAMES = {
  header: "keeps-signature",                    // t=<seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>" with the shared secret>
  type: "type", create: "house.create", billing: "house.billing",
  request: "request_id", company: "company_id", house: "house_name", plan: "plan", at: "at", seq: "seq", live: "live", // the owner's email may come too: we don't read or keep it
  status: "status", until: "paid_until", pay: "pay_url",
  termsVersion: "terms_version", termsAt: "terms_at", // with the create message: which Terms the owner agreed to, and when. May be missing
  states: { active: "active", payment_failed: "failed", cancelled: "cancelled", stopped: "stopped" }, // theirs -> ours. stopped: Stripe gave up
};
const OLD_S = 300, MAX = 8192;

export const paid = (env) => env.SIGNUP_PAY === "on"; // houses cost money: no free start, and a stopped payment closes app. Also when the secret is missing
export const payOn = (env) => paid(env) && String(env.SIGNUP_SECRET || "").trim().length >= 32;
export async function sign(secret, t, raw) {
  const enc = new TextEncoder(), key = await crypto.subtle.importKey("raw", enc.encode(String(secret).trim()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${raw}`)));
}
// The body as text, or null as soon as it is longer than max: a sender that names no length can't make us read more.
async function readUpTo(req, max) {
  if (!req.body) return ""; const r = req.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.byteLength; if (n > max) { await r.cancel().catch(() => {}); return null; } parts.push(value); }
  const all = new Uint8Array(n); let at = 0; for (const x of parts) { all.set(x, at); at += x.byteLength; } return new TextDecoder().decode(all);
}
// A good signature, not older than 5 minutes. The same words for every refusal.
async function signed(req, env) {
  const no = () => new Fail(401, "Not allowed.", "bad_signature"), m = /^t=(\d{9,11}),v1=([a-f0-9]{64})$/.exec(req.headers.get(NAMES.header) || "");
  if (!m || Math.abs(Date.now() / 1000 - Number(m[1])) > OLD_S || Number(req.headers.get("content-length") || 0) > MAX) throw no();
  const raw = await readUpTo(req, MAX); if (raw === null || !safeEqual(m[2], await sign(env.SIGNUP_SECRET, m[1], raw))) throw no();
  let b; try { b = JSON.parse(raw); } catch { b = null; }
  if (!b || typeof b !== "object") throw bad("body");
  const live = env.SIGNUP_LIVE === "on"; // never both: a Stripe test payment must not open a real house
  if (b[NAMES.live] !== live) throw new Fail(403, live ? "Live mode only." : "Test mode only.", "wrong_mode");
  return b;
}
const bad = (what) => new Fail(400, `Check ${what}.`, "bad_" + what.replace(/\W/g, "_"));
const when = (v) => { const t = typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) ? Date.parse(v) : NaN; return isNaN(t) ? null : new Date(t).toISOString(); };

// "Pay now" may lead only to this app's own Keeps Watch address (KW_API).
const payUrl = (env, v) => { try { const own = new URL(env.KW_API); const u = new URL(typeof v === "string" ? v : ""); return u.protocol === "https:" && own.protocol === "https:" && u.host === own.host && !u.username && !u.password ? u.href : null; } catch { return null; } };

// The billing page of this app in Keeps Watch, for one company. It shows the state and leads to Stripe; no price and nothing else goes along.
// The owner's own company goes along, so that a person with more companies lands on the right one.
export const payLink = (env, url, company) => { try { const u = new URL(payUrl(env, url) || `${new URL(env.KW_API).origin}/billing?app=${encodeURIComponent(env.KW_APP_ID)}`); if (u.protocol !== "https:") return null; u.searchParams.set("company", company); return u.href; } catch { return null; } };
// The plan of one house, for its owner. No row: this house gets no bill, and there is nothing to pay.
export async function planOf(env, hid) {
  const b = await env.DB.prepare(`SELECT b.status, b.paid_until, b.pay_url, h.kw_company FROM billing b JOIN houses h ON h.id = b.house_id WHERE b.house_id = ?`).bind(hid).first();
  return b ? { state: b.status, until: b.status === "cancelled" ? b.paid_until : null, url: payLink(env, b.pay_url, b.kw_company) } : { state: "none" };
}

export async function signupMessage(req, env, home) {
  const b = await signed(req, env), db = env.DB, company = b[NAMES.company], request = b[NAMES.request], at = when(b[NAMES.at]), seq = b[NAMES.seq];
  if (typeof company !== "string" || !/^c_[A-Za-z0-9_-]{1,60}$/.test(company)) throw bad(NAMES.company);
  if (typeof request !== "string" || !/^[A-Za-z0-9_-]{8,80}$/.test(request)) throw bad(NAMES.request);
  if (!at || Date.parse(at) > Date.now() + OLD_S * 1000) throw bad(NAMES.at);
  if (!Number.isSafeInteger(seq) || seq < 0) throw bad(NAMES.seq);
  if (b[NAMES.type] === NAMES.create) {
    const name = text(typeof b[NAMES.house] === "string" ? b[NAMES.house] : "", 80), plan = b[NAMES.plan];
    // Both or nothing, and never a guess: a sign-up without them still makes its house.
    const tv = b[NAMES.termsVersion], ta = when(b[NAMES.termsAt]), terms = typeof tv === "string" && /^[A-Za-z0-9 .,_-]{1,40}$/.test(tv) && ta ? { version: tv, at: ta } : { version: null, at: null };
    if (!name) throw bad(NAMES.house);
    if (typeof plan !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(plan)) throw bad(NAMES.plan);
    await notDeleted(db, request);
    // One transaction: the house with its company and the started mark in one row, and the bill. The database allows one started house for each
    // company and one house for each request, so the same request sent twice, also at the same moment, makes one house.
    await db.batch([
      db.prepare(`INSERT INTO houses (id, name, created_by, created_at, kw_company, kw_started) SELECT ?, ?, 'signup', ?, ?, 1 WHERE NOT EXISTS (SELECT 1 FROM billing WHERE request_id = ?) AND NOT EXISTS (SELECT 1 FROM deleted_houses WHERE request_id = ?) ON CONFLICT DO NOTHING`).bind(id("h"), name, now(), company, request, request),
      db.prepare(`INSERT INTO billing (house_id, request_id, plan, status, told_at, seq, terms_version, terms_at) SELECT id, ?, ?, 'active', ?, ?, ?, ? FROM houses WHERE kw_company = ? AND kw_started = 1 ON CONFLICT DO NOTHING`).bind(request, plan, at, seq, terms.version, terms.at, company)]);
    const h = await db.prepare(`SELECT h.id, h.kw_company FROM billing b JOIN houses h ON h.id = b.house_id WHERE b.request_id = ?`).bind(request).first();
    if (!h) await notDeleted(db, request); // deleted at this very moment
    // Another sign-up already made this company's house, or this request made a house for another company.
    if (!h || h.kw_company !== company) throw new Fail(409, "This company already has a house from another sign-up.", "company_has_house");
    return json({ ok: true, house_id: h.id, url: home });
  }
  if (b[NAMES.type] === NAMES.billing) {
    const status = Object.hasOwn(NAMES.states, String(b[NAMES.status])) ? NAMES.states[b[NAMES.status]] : null, until = when(b[NAMES.until]);
    if (!status) throw bad(NAMES.status);
    if (status === "cancelled" && !until) throw bad(NAMES.until); // never guess when a paid period ends
    // For the house that this sign-up made. Only a higher number than the last one counts. The number is the time of the Stripe event, so two
    // messages can have the same one: the present state stays, and a different state goes to the error reports for a person to look at.
    // An older or repeated message is a good answer: it need not come again.
    const r = await db.prepare(`SELECT b.house_id, b.status, b.seq FROM billing b JOIN houses h ON h.id = b.house_id WHERE b.request_id = ? AND h.kw_company = ?`).bind(request, company).first();
    if (!r) await notDeleted(db, request);
    if (!r) throw new Fail(404, "No house from this sign-up.", "no_house");
    const u = await db.prepare(`UPDATE billing SET status = ?, paid_until = ?, pay_url = ?, told_at = ?, seq = ?,
      stopped_at = CASE WHEN ? <> 'stopped' THEN NULL WHEN status = 'stopped' THEN stopped_at ELSE ? END, tried_at = CASE WHEN ? = status THEN tried_at END, notice_at = CASE WHEN ? = status THEN notice_at END, delete_on = CASE WHEN ? = status THEN delete_on END, told = CASE WHEN ? = status THEN told END, unclear_at = NULL
      WHERE house_id = ? AND seq < ?`).bind(status, until, payUrl(env, b[NAMES.pay]), at, seq, status, now(), status, status, status, status, r.house_id, seq).run(); // the plan ended: the 90 days start. Any other state: they are gone (src/ending.js)
    // Two messages can come at one moment, so the row is read again: what stands there now decides.
    const is = u.meta.changes === 1 ? null : await db.prepare(`SELECT status, seq FROM billing WHERE house_id = ?`).bind(r.house_id).first(), clash = !!is && is.seq === seq && is.status !== status;
    if (clash) await db.prepare(`UPDATE billing SET unclear_at = ? WHERE house_id = ? AND seq = ?`).bind(now(), r.house_id, seq).run(); // maybe a payment: then nothing is deleted (src/ending.js)
    if (clash) logError(`billing: two states with one number, kept ${is.status}, not used ${status}`);
    return json({ ok: true, used: u.meta.changes === 1 });
  }
  throw bad(NAMES.type);
}

// The data of this sign-up's house was deleted, 90 days after its plan ended. The service must know: a payment can't bring it back.
async function notDeleted(db, request) { if (await db.prepare(`SELECT 1 FROM deleted_houses WHERE request_id = ?`).bind(request).first()) throw new Fail(410, "The data of this house was deleted.", "house_deleted"); }

// Closed on app.: only "stopped", when Stripe ended the plan or gave up. A cancelled house stays open until that message comes, and a failed
// payment that Stripe still tries stays open too.
// my. never closes, and nothing is deleted. While this is off, no house is closed.
export const isClosed = (b) => !!b && b.status === "stopped";
// The last paid day of the cancelled houses among these, for their owner.
export async function endingHouses(env, ids) {
  if (!paid(env) || !ids.length) return new Map();
  const { results } = await env.DB.prepare(`SELECT house_id, paid_until FROM billing WHERE status = 'cancelled' AND house_id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all();
  return new Map(results.map((x) => [x.house_id, x.paid_until]));
}
// The closed houses among these, each with its pay address or null.
export async function closedHouses(env, ids) {
  if (!paid(env) || !ids.length) return new Map();
  const { results } = await env.DB.prepare(`SELECT house_id, status, paid_until, pay_url FROM billing WHERE house_id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all();
  return new Map(results.filter(isClosed).map((x) => [x.house_id, x.pay_url]));
}
