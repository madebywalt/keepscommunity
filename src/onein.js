// One sign-in page for everyone: app./signin. A person types an email, gets one code, and lands in the right place: app. for the
// people who run the house, my. for the people who live in it and investors, and two buttons for a person with both.
// - Keeps Watch sends the code when this person has our app there; else we send ours, when the person may have one. Our server asks, not the browser.
// - Before the right code, every email gets the same words, the same status and the same work: the answer goes out before we ask anybody, each code
//   that is typed is one question to Keeps Watch, and the 5 tries are counted here.
// - Our own code never opens app.: that needs the link of Keeps Watch, and then its pass at the door (src/keepswatch.js). A pass of Keeps Watch never
//   opens my.: only our own one-use pass does, made here after a right code (also one that Keeps Watch sent, because it confirms the email).
// - The browser is sent only to three fixed addresses: app., my. and Keeps Watch. No email, code, link or pass is in an address or a log.
import { now, rand, id, json, sha256, safeEqual, seal, unseal, mask, logError, cleanEmail, Fail, SEC, pepper } from "./util.js";
import { under, netOf, codeHash, sixDigits, codeMail, mayGetCode, demoMode, userFor, makeSession, slotOf, BAD, PER_IP, PER_EMAIL, PER_EMAIL_ALL, FAILS } from "./signin.js";
import { openInvite } from "./places.js";
import { sendMail } from "./mail.js";
import * as K from "./keepswatch.js";

const MIN = 10, TRIES = 5, PASS_S = 60, later = (ms) => new Date(Date.now() + ms).toISOString();
const bad = () => new Fail(400, BAD, "bad_code"), OVER = () => new Fail(400, "That took too long. Start again.", "over");
export const oneOn = (env) => K.kwOn(env);

export async function start(env, url, b, ip, ctx) {
  const email = cleanEmail(b.email), db = env.DB; pepper(env); if (!email) throw new Fail(400, "Enter your email address.", "bad_email");
  if (!(await under(db, "i:" + netOf(ip), PER_IP))) throw new Fail(429, "Too many tries from this network. Wait an hour and try again.", "limit");
  const tid = id("t"), bind = rand(16), out = { ticket: tid, bind };
  await db.prepare(`INSERT INTO tickets (id, bind_hash, box, expires_at) VALUES (?, ?, ?, ?)`).bind(tid, await sha256(bind), await seal(bind, { email }), later(MIN * 60000)).run();
  const demo = demoMode(env, url), job = send(env, { tid, bind, email, ip, demo }).catch((e) => { logError("sign-in code not sent", e); return null; });
  if (demo || !ctx || !ctx.waitUntil) { const code = await job; if (demo && code) out.demo_code = code; } else ctx.waitUntil(job);
  return json(out);
}
// Only one code goes out. No clear answer from Keeps Watch counts as "not sent".
async function send(env, { tid, bind, email, ip, demo }) {
  const db = env.DB, m = await mask(env, email);
  // Counted for every email, also when Keeps Watch sends the code: a booking link uses the same counters and says when one is full (src/stays.js).
  const room = (await under(db, `e:${netOf(ip)}:${m}`, PER_EMAIL)) && (await under(db, "t:" + m, PER_EMAIL_ALL)), k = await K.kwStart(env, email, ip); // k.sent stays in memory and in the locked box
  const save = async (kind, hash) => db.prepare(`UPDATE tickets SET box = ? WHERE id = ? AND may = ''`).bind(await seal(bind, { email, kind, hash, ch: k.challenge, chb: k.bind }), tid).run();
  if (k.sent) { await save("kw", null); return null; }
  if (!room || !(await mayGetCode(db, email))) { await save("", null); return null; }
  const code = sixDigits(); await save("own", await codeHash(env, tid, code)); if (demo) return code;
  await sendMail(env, { to: email, ...codeMail(code) }); return null;
}

// A wrong code never answers faster than this, so that the time shows nothing about who sent the code.
const FLOOR = 700;
export async function finish(env, b, ip) {
  pepper(env); const t0 = Date.now(); try { return await check(env, b, ip); } catch (e) { const ms = t0 + Number(env.FLOOR_MS ?? FLOOR) - Date.now(); if (ms > 0) await new Promise((r) => setTimeout(r, ms)); throw e; }
}
async function check(env, b, ip) {
  const db = env.DB, tid = String(b.ticket || ""), bind = String(b.bind || ""), code = String(b.code || "");
  if (!/^t_[a-f0-9]{24}$/.test(tid) || !/^\d{6}$/.test(code) || !bind) throw bad();
  // One atomic step counts the try, as for our other codes: five in all, whoever sent the code.
  const t = await db.prepare(`UPDATE tickets SET tries = tries + 1 WHERE id = ? AND may = '' AND expires_at > ? AND tries < ? AND bind_hash = ? RETURNING box`).bind(tid, now(), TRIES, await sha256(bind)).first();
  const x = t && (await unseal(bind, t.box)); if (!x) throw bad();
  const key = `f:${netOf(ip)}:${await mask(env, x.email)}`, slot = slotOf(), fails = await db.prepare(`SELECT n FROM limits WHERE k = ? AND hour = ?`).bind(key, slot).first();
  if (fails && fails.n >= FAILS) throw bad();
  // Asked for every code of every kind, also a made-up one, so that the time shows nothing. x.ch is not there when the ticket has no answer yet.
  const own = safeEqual(x.kind === "own" ? x.hash : "", await codeHash(env, tid, code));
  const k = await K.kwCode(env, { challenge: x.ch || `ch_${rand(12)}`, bind: x.chb || rand(16), code, ip, remember: b.remember === true, label: String(b.label || "").slice(0, 60) });
  const kw = x.kind === "kw" && (k.link || k.card);
  if (!own && !kw) { if (k.down) throw new Fail(503, "That didn't work. Try again in a minute.", "down"); await under(db, key, FAILS, slot); throw bad(); }
  const go = [], may = [];
  if (k.card && kw) go.push({ to: "card" }); // the company wants Face ID: the card on app. does that
  else {
    const mine = await homes(db, x.email), run = kw ? await runs(db, k.companies) : [];
    if (kw && (run.length || !mine.length)) { may.push("app"); go.push({ to: "app", house: run.length === 1 ? run[0] : null, many: run.length > 1 }); }
    if (own || mine.length) { may.push("my"); go.push({ to: "my", house: mine.length === 1 ? mine[0] : null, many: mine.length > 1 }); }
  }
  const done = await db.prepare(`UPDATE tickets SET may = ?, box = ?, expires_at = ? WHERE id = ? AND may = ''`).bind(may.join(",") || "card", await seal(bind, { email: x.email, keep: b.remember === true, ...(may.includes("app") ? { link: k.link } : {}) }), later(MIN * 60000), tid).run();
  if (!done.meta || done.meta.changes !== 1) throw bad();
  return json({ go });
}
// The houses where this email lives or invests, or has an open invite. And the houses of these companies.
const homes = async (db, email) => (await db.prepare(`SELECT h.name FROM houses h WHERE EXISTS (SELECT 1 FROM members m JOIN users u ON u.id = m.user_id WHERE m.house_id = h.id AND u.email = ?1) OR EXISTS (SELECT 1 FROM invites WHERE house_id = h.id AND email = ?1 AND ${openInvite()}) ORDER BY h.created_at`).bind(email).all()).results.map((h) => h.name);
const runs = async (db, list) => (list.length ? (await db.prepare(`SELECT name FROM houses WHERE kw_company IN (SELECT value FROM json_each(?)) ORDER BY created_at`).bind(JSON.stringify(list.map((c) => c.company_id))).all()).results.map((h) => h.name) : []);

// The person pressed a button, or had only one place. Gives the form that the browser sends on: to Keeps Watch with its link and a new state for the
// door, or to my. with our pass. Each works once.
export async function go(env, url, b, my) {
  const db = env.DB, tid = String(b.ticket || ""), bind = String(b.bind || ""), to = b.to === "app" ? "app" : b.to === "my" ? "my" : ""; if (!to || !bind || !/^t_[a-f0-9]{24}$/.test(tid)) throw OVER();
  const t = await db.prepare(`UPDATE tickets SET may = trim(replace(',' || may || ',', ',' || ?1 || ',', ','), ',') || ',' WHERE id = ?2 AND bind_hash = ?3 AND expires_at > ?4 AND instr(',' || may || ',', ',' || ?1 || ',') > 0 RETURNING box`).bind(to, tid, await sha256(bind), now()).first();
  const x = t && (await unseal(bind, t.box)); if (!x) throw OVER();
  if (to === "app") { const n = await K.newState(); return json({ action: K.kwOrigin(env) + "/go/in", fields: { link: x.link, state: n.state } }, 200, { "set-cookie": n.cookie }); }
  const pass = rand(32); await db.prepare(`UPDATE tickets SET pass_hash = ?, pass_box = ?, pass_until = ? WHERE id = ?`).bind(await sha256(pass), await seal(pass, { email: x.email, keep: x.keep }), later(PASS_S * 1000), tid).run();
  return json({ action: my + "signin/open", fields: { pass } });
}

// The door of my. for that pass: only a form from app., only once, and it makes a my. session, never another one.
export async function door(req, env, app, open) {
  const home = (cookies = []) => K.go(303, "/", cookies);
  if (req.headers.get("origin") !== app.replace(/\/$/, "")) return new Response("Not allowed.", { status: 403, headers: SEC });
  if (!open || !/^application\/x-www-form-urlencoded\s*(;|$)/i.test(req.headers.get("content-type") || "") || Number(req.headers.get("content-length") || 0) > 1000) return home();
  const pass = new URLSearchParams((await req.text()).slice(0, 1000)).get("pass") || ""; if (!/^[a-f0-9]{64}$/.test(pass)) return home();
  const db = env.DB, h = await sha256(pass), row = await db.prepare(`SELECT id, pass_box FROM tickets WHERE pass_hash = ? AND pass_until > ?`).bind(h, now()).first(); if (!row) return home();
  const used = await db.prepare(`UPDATE tickets SET pass_hash = NULL, pass_box = NULL WHERE id = ? AND pass_hash = ?`).bind(row.id, h).run(), x = await unseal(pass, row.pass_box); if (!used.meta || used.meta.changes !== 1 || !x) return home();
  const s = await makeSession(db, (await userFor(db, "email", x.email, x.email)).id, "my", x.keep ? {} : { hours: 12 }); return home([s.cookie]); // "Remember this device" off: 12 hours, not 30 days
}

// GET /signin, the one link. A person who is signed in goes on; else the form, at app./signin/email. app. looks first, then my., because each address
// sees only its own cookie. A browser that ran a house here before goes to app. itself, where Keeps Watch may still know it (no code then).
export function entry(side, signedIn, was, app, my) { return K.go(303, signedIn || (side === "app" && was) ? "/" : side === "app" ? my + "signin" : app + "signin/email"); }
