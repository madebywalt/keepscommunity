// Sign-in, kept in one module so Keeps Watch can be added later as one more way in (identities: provider + subject).
// Emailed code: hash only, tied to the browser that asked, 10 minutes, one use, 5 tries, limits by email and by network address,
// and the same answer whether or not the email has an account. After any way in, the app makes its own session.
import { openInvite, INVITE_DAYS } from "./places.js";
import { now, rand, id, sha256, safeEqual, mask, pepper, logError, Fail } from "./util.js";
import { sendMail, mailLive } from "./mail.js";
import { ownOn } from "./ownstaff.js";

// One cookie for each address. The __Host- name ties it to that one host, and the session row says which address it belongs to.
export const COOKIES = { app: "__Host-kc_app", my: "__Host-kc_my" };
const CODE_MIN = 10, TRIES = 5, SESSION_DAYS = 30;
export const PER_EMAIL = 5, PER_EMAIL_ALL = 20, PER_IP = 100, FAILS = 20; // PER_IP: a whole house can share one network
const hour = () => new Date().toISOString().slice(0, 13);

// Counts one use of a limit; true while under the limit.
export async function under(db, k, max, period = hour()) {
  const h = period;
  const r = await db.prepare(`INSERT INTO limits (k, hour, n) VALUES (?, ?, 1) ON CONFLICT (k, hour) DO UPDATE SET n = n + 1 RETURNING n`).bind(k, h).first();
  return r.n <= max;
}
export const codeHash = (env, cid, code) => sha256(`${pepper(env)}:${cid}:${code}`);
export const sixDigits = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
// The code on the screen: only on a private demo copy or on this computer. A house with its own sign-in: only on this computer, never on the internet.
export const demoMode = (env, url) => env.MAIL_MODE === "demo" && ((!ownOn(env) && /\.workers\.dev$/.test(url.hostname)) || /(^|\.)localhost$/.test(url.hostname) || url.hostname === "127.0.0.1");

// Runs every hour, so nothing here lives longer than a few hours, and a missed run or two still keeps the "about a day" of the Privacy page:
// codes that ran out (with the email they went to), the sign-in counters (network addresses and typed email addresses), and invites that were
// used, cancelled or ended (with the invited email). Open invites stay. A counter for one whole day, such as invites a day, stays that day.
export async function cleanup(db, t = Date.now()) {
  const at = new Date(t).toISOString(), old = new Date(t - 2 * 3600000).toISOString().slice(0, 13);
  await db.batch([db.prepare(`DELETE FROM codes WHERE expires_at < ?`).bind(at), db.prepare(`DELETE FROM limits WHERE hour < ? OR (length(hour) > 10 AND hour < ?)`).bind(at.slice(0, 10), old),
    db.prepare(`DELETE FROM invites WHERE accepted_at IS NOT NULL OR revoked_at IS NOT NULL OR created_at <= ?`).bind(new Date(t - INVITE_DAYS * 86400000).toISOString()),
    db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(at), db.prepare(`DELETE FROM tickets WHERE expires_at < ?`).bind(at)]);
}
// Who gets a code: a person with an open invite, or a current resident or investor. Staff use Keeps Watch. Anyone else gets the same answer and no code.
export async function mayGetCode(db, email) {
  const r = await db.prepare(`SELECT EXISTS (SELECT 1 FROM invites WHERE email = ? AND ${openInvite()})
    OR EXISTS (SELECT 1 FROM members m JOIN users u ON u.id = m.user_id WHERE u.email = ?) AS ok`).bind(email, email).first();
  return !!r.ok;
}
// One network for the limits: an IPv4 address, or the first half (/64) of an IPv6 address, because one home or phone has all of the other half.
export function netOf(ip) {
  ip = String(ip || "?").toLowerCase(); if (!ip.includes(":") || ip.includes(".")) return ip;
  const [a, b] = ip.split("::"), left = a ? a.split(":") : [], right = b ? b.split(":") : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
export const codeMail = (code) => ({ subject: "Your Keeps Community code", text: `Your code is ${code}. It works once, for ${CODE_MIN} minutes.\n\nKeeps will never ask for this code by phone, text or email.\n\nDidn't ask for it? You can ignore this email. No one can sign in without the code.` });
// side: "my", or "app" for a house without Keeps Watch (src/ownstaff.js). It is in the hash, so a code works only on the side that asked for it.
const sided = (side, cid) => (side === "app" ? "app:" : "") + cid;
export async function startCode(env, url, email, ip, ctx, { may: allowed = mayGetCode, side = "my" } = {}) {
  const db = env.DB; pepper(env); // closed without the secret, before anything is counted or stored
  // The network limit is checked first, so a blocked network can't use up someone else's email limit.
  if (!(await under(db, "i:" + netOf(ip), PER_IP))) throw new Fail(429, "Too many tries from this network. Wait an hour and try again.", "limit");
  // 5 codes an hour for one email from one network, 20 from all together: a stranger elsewhere does not use up the person's own.
  const who = await mask(env, email), okEmail = (await under(db, `e:${netOf(ip)}:${who}`, PER_EMAIL)) && (await under(db, "t:" + who, PER_EMAIL_ALL)), cid = id("c"), bind = rand(16);
  const may = await allowed(db, email);
  if (!okEmail || !may) return { challenge: cid, bind }; // same answer; nothing stored, so the code can never work
  // The answer never waits for the code to be saved or mailed, so its speed does not show who has an account.
  const code = sixDigits(), save = async () => db.prepare(`INSERT INTO codes (id, email, code_hash, bind_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(cid, email, await codeHash(env, sided(side, cid), code), await sha256(bind), new Date(Date.now() + CODE_MIN * 60000).toISOString(), now()).run();
  const out = { challenge: cid, bind };
  if (demoMode(env, url)) { await save(); out.demo_code = code; }
  else {
    const job = save().then(() => sendMail(env, { to: email, ...codeMail(code) })).catch((e) => logError("code not sent", e));
    if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
  }
  return out;
}

// The 15 minutes of now, for the wrong codes.
export const slotOf = (t = new Date()) => `${t.toISOString().slice(0, 13)}:${String(Math.floor(t.getUTCMinutes() / 15) * 15).padStart(2, "0")}`;
export const BAD = "That code isn't right or has expired. Send a new one.";
// house: undefined on my.; on the address of a house its id, or "" when there is no such house. mayBeHere says if this person has a place there.
export async function finishCode(env, b, ip, house, mayBeHere) {
  const db = env.DB, email = await checkCode(env, b, ip, "my"), user = await userFor(db, "email", email, email);
  if (house !== undefined && !(await mayBeHere(db, house, user))) throw new Fail(403, "No house is open to you at this address.", "not_here");
  return makeSession(db, user.id, "my", { house_id: house === undefined ? null : house });
}
// Is this the code? Gives the email that it confirmed, once.
export async function checkCode(env, { challenge, bind, code }, ip, side) {
  const db = env.DB; pepper(env);
  if (!/^c_[a-f0-9]{24}$/.test(String(challenge)) || !/^\d{6}$/.test(String(code)) || !bind) throw new Fail(400, BAD, "bad_code");
  // One atomic step: count the try, and only an unused, unexpired code from this browser with tries left can match.
  const row = await db.prepare(`UPDATE codes SET tries = tries + 1 WHERE id = ? AND used_at IS NULL AND expires_at > ? AND tries < ? AND bind_hash = ? RETURNING email, code_hash`)
    .bind(challenge, now(), TRIES, await sha256(bind)).first();
  if (!row) throw new Fail(400, BAD, "bad_code");
  // Wrong codes count against this email from this network, so a stranger elsewhere can't block the person. 20 wrong ones stop it until
  // the current 15 minutes end. The browser has its own limit already: a code works only in the browser that asked, for 5 tries.
  const slot = slotOf(), key = `f:${netOf(ip)}:${await mask(env, row.email)}`;
  const fails = await db.prepare(`SELECT n FROM limits WHERE k = ? AND hour = ?`).bind(key, slot).first();
  if (fails && fails.n >= FAILS) throw new Fail(400, BAD, "bad_code");
  if (!safeEqual(row.code_hash, await codeHash(env, sided(side, challenge), code))) { await under(db, key, FAILS, slot); throw new Fail(400, BAD, "bad_code"); }
  const used = await db.prepare(`UPDATE codes SET used_at = ? WHERE id = ? AND used_at IS NULL`).bind(now(), challenge).run();
  if (!used.meta || used.meta.changes !== 1) throw new Fail(400, BAD, "bad_code");
  return row.email;
}

// The person for a confirmed way in: an existing identity, else the same confirmed email, else a new person.
export async function userFor(db, provider, subject, email) {
  const ident = await db.prepare(`SELECT u.* FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = ? AND i.subject = ?`).bind(provider, subject).first();
  if (ident) return ident;
  let user = await db.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first();
  if (!user) { // two first sign-ins at the same moment make one person
    await db.prepare(`INSERT INTO users (id, email, name, created_at) VALUES (?, ?, '', ?) ON CONFLICT (email) DO NOTHING`).bind(id("u"), email, now()).run();
    user = await db.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first(); }
  await db.prepare(`INSERT OR IGNORE INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)`).bind(provider, subject, user.id, now()).run();
  return user;
}

export async function makeSession(db, user_id, side, { hours = SESSION_DAYS * 24, kw_session_id = null, kw_companies = null, kw_checked_at = null, house_id = null } = {}) {
  const token = rand(32);
  await db.prepare(`INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen, side, kw_session_id, kw_companies, kw_checked_at, house_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(await sha256(token), user_id, now(), new Date(Date.now() + hours * 3600000).toISOString(), now(), side, kw_session_id, kw_companies, kw_checked_at, house_id).run();
  return { token, cookie: `${COOKIES[side]}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${hours * 3600}` };
}
export const clearCookie = (side) => `${COOKIES[side]}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
export function tokenFrom(req, side) { const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIES[side]}=([a-f0-9]{64})`)); return m ? m[1] : null; }
// A session works only on its own address: an app. session came from Keeps Watch, a my. session never did, and a session of the address of one
// house opens nothing anywhere else. house: null on app. and my. themselves.
export async function sessionUser(env, req, side, house = null) {
  const t = tokenFrom(req, side); if (!t) return null;
  const th = await sha256(t);
  const u = await env.DB.prepare(`SELECT u.*, s.side, s.token_hash, s.kw_session_id, s.kw_companies, s.kw_checked_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND s.side = ? AND (s.kw_session_id IS NOT NULL) = (s.side = 'app') AND s.house_id IS ?`).bind(th, now(), side, house).first();
  return u || null;
}
export async function endSession(env, req, side) { const t = tokenFrom(req, side); if (t) await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ? AND side = ?`).bind(await sha256(t), side).run(); }
export { mailLive };
