// "How I get paid": a housemate says how a guest pays for the room, directly, in an app of their own; the owner says it for the guest room. The app
// moves no money and takes no fee. The name in that app shows to the person, and to a guest whose booking counts; to nobody else in the house.
// Every change needs a fresh emailed code, also for a person who is signed in, and is told by email, so that nobody can send the money elsewhere.
import { now, json, id, rand, text, sha256, safeEqual, cleanEmail, logError, Fail, pepper } from "./util.js";
import { under, demoMode } from "./signin.js";
import { sendMail } from "./mail.js";
import { investorSql } from "./places.js";
import { kwInviterOk } from "./keepswatch.js";
import { legal } from "./ownstaff.js";

export const APPS = { venmo: "Venmo", zelle: "Zelle", cashapp: "Cash App", paypal: "PayPal", other: "Other" };
const MIN = 100, MAX = 200000, CODE_MIN = 10, TRIES = 5, PER_HOUR = 5;
export const priceOf = (v) => { if (v === null || v === undefined || v === "") return null; if (!Number.isInteger(v) || v < MIN || v > MAX) throw new Fail(400, "Write a price from $1 to $2,000 for a night, or leave it empty.", "bad_price"); return v; };
// A name in an app, an email, or a phone number. What looks like a card or a bank account number is refused: many digits that are no phone number.
export function payName(v) {
  const s = text((typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " "), 80), no = (m) => new Fail(400, m, "bad_pay_name"), NUMBER = "That looks like a card or a bank account number. Never type one here. Write your name in the app, or the phone or email that you use there.";
  if (s.length < 2) throw no("Write your name in the app, or the phone or email that you use there."); if (/\/|www\./i.test(s)) throw no("Write your name in the app, not a link.");
  const digits = s.normalize("NFKC").replace(/[^\p{Nd}]/gu, ""), mail = cleanEmail(s); if (mail) { if (digits.length > 11) throw no(NUMBER); return mail; }
  if (digits.length < 7 || (digits.length === 7 && /^[@$]\p{L}[\p{L}\p{Nd}_.-]*$/u.test(s))) { if (/\p{L}/u.test(s)) return s; throw no("Write your name in the app, or the phone or email that you use there."); }
  // Only digits and the marks of a phone number: a real one from the US or Canada, or one from elsewhere with a + in front.
  if (/^\+?[0-9 ().-]+$/.test(s)) { const us = digits.length === 11 && digits[0] === "1" ? digits.slice(1) : digits; if (/^[2-9]\d{2}[2-9]\d{6}$/.test(us) && (digits.length === 10 || digits[0] === "1")) return `(${us.slice(0, 3)}) ${us.slice(3, 6)}-${us.slice(6)}`; if (s[0] === "+" && digits[0] !== "1" && digits.length >= 8 && digits.length <= 13 && !(digits.length === 13 && digits[0] === "4")) return "+" + digits; }
  throw no(NUMBER);
}
// The way of the house counts only while the owner who set it is an owner of this house: else the money for the guest room goes to a person who left.
const SET = `(owner <> 'house' OR EXISTS (SELECT 1 FROM staff s JOIN houses h ON h.id = s.house_id WHERE s.house_id = pay_ways.house_id AND s.user_id = pay_ways.set_by AND s.kw_role = 'owner' AND s.kw_company = h.kw_company))`;
export const wayOf = (db, hid, owner) => db.prepare(`SELECT app, name FROM pay_ways WHERE house_id = ? AND owner = ? AND ${SET}`).bind(hid, owner).first();
export const oldWays = (db) => db.prepare(`DELETE FROM pay_ways WHERE NOT ${SET}`); // for the hourly run
// For a guest: Keeps Watch is also asked whether that owner was removed there a moment ago. No clear answer: no name; the guest is told to ask.
export async function wayForGuest(env, hid, owner) {
  const w = await env.DB.prepare(`SELECT app, name, set_by FROM pay_ways WHERE house_id = ? AND owner = ? AND ${SET}`).bind(hid, owner).first(); if (!w) return null;
  if (owner === "house") try { if (!(await kwInviterOk(env, hid, w.set_by))) return null; } catch { return null; } return { app: w.app, name: w.name };
}
const hash = (env, cid, code) => sha256(`pay:${pepper(env)}:${cid}:${code}`), lives = `EXISTS (SELECT 1 FROM members m WHERE m.house_id = ? AND m.user_id = ? AND NOT ${investorSql("m.house_id", "m.user_id")})`;
const when = (zone) => { const o = { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }; try { return new Date().toLocaleString("en-US", { ...o, timeZone: zone || "America/New_York" }); } catch { return new Date().toLocaleString("en-US", { ...o, timeZone: "America/New_York" }); } };
const ask = (c) => (c ? `write to ${c}` : "tell the owner of the house");
export const payMails = { code: ({ code, house, room, contact }) => ({ subject: "Your code to change how you get paid", text: `Your code is ${code}. It changes how ${room ? "you get paid for your room" : "the house gets paid for its guest room"} at ${house}. It works once, for ${CODE_MIN} minutes.\n\nKeeps will never ask for this code by phone, text or email.\n\nDidn't ask for it? Then nothing changes, but someone may be signed in as you. Sign out on your devices, and ${ask(contact)}.` }),
  changed: ({ house, room, at, contact }) => ({ subject: "How you get paid changed", text: `How ${room ? "you get paid for your room" : "the house gets paid for its guest room"} at ${house} changed on ${at}.\n\nWas it you? Then you need to do nothing.\n\nWas it not you? Open Settings and remove it now, sign out on your devices, and ${ask(contact)}.` }) };

export async function pay(env, url, m, rest, hid, me, mem, side, body) {
  const db = env.DB, house = side === "app", owner = house ? "house" : me.id, may = house ? mem.kw_role === "owner" : !!(await db.prepare(`SELECT ${lives} AS yes`).bind(hid, me.id).first()).yes;
  // On my. a resident's own way; on app. the house's way, for the owner alone.
  if (m === "GET" && rest === "/pay") return json({ may, way: may ? await wayOf(db, hid, owner) : null, ...(house && may ? { rooms: (await db.prepare(`SELECT id, name, price FROM bookables WHERE house_id = ? AND mode = 'night' AND removed_at IS NULL ORDER BY name`).bind(hid).all()).results } : {}) });
  if (m === "POST" && rest === "/pay/price") {
    if (!house || mem.kw_role !== "owner") throw new Fail(403, "Only the house owner can set the price of the guest room.", "not_owner"); const b = await body(), price = priceOf(b.price); if (price && !(await wayOf(db, hid, "house"))) throw new Fail(400, "First say how the house gets paid.", "no_pay");
    const u = await db.prepare(`UPDATE bookables SET price = ? WHERE id = ? AND house_id = ? AND mode = 'night' AND removed_at IS NULL`).bind(price, String(b.bookable_id || ""), hid).run(); if (u.meta.changes !== 1) throw new Fail(404, "That isn't bookable any more.", "not_found"); return json({ ok: true });
  }
  if (!(m === "POST" && rest === "/pay")) return null;
  if (!may) throw new Fail(403, house ? "Only the house owner can change how the house gets paid." : "Only the people who live in the house can say how they get paid.", house ? "not_owner" : "not_resident");
  pepper(env); const b = await body(), room = !house;
  if (b.code === undefined) { // The first step: the change waits for the code.
    const drop = b.remove === true, app = drop ? null : String(b.app || ""), name = drop ? null : payName(b.name); if (!drop && !Object.hasOwn(APPS, app)) throw new Fail(400, "Pick one of the apps.", "bad_app"); if (drop && !(await wayOf(db, hid, owner))) throw new Fail(400, "There is nothing to remove.", "empty");
    if (!(await under(db, `pay:${hid}:${me.id}`, PER_HOUR))) throw new Fail(429, "Too many codes. Wait an hour and try again.", "limit");
    const cid = id("q"), bind = rand(16), code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
    await db.batch([db.prepare(`DELETE FROM pay_codes WHERE house_id = ? AND user_id = ? AND owner = ?`).bind(hid, me.id, owner), db.prepare(`INSERT INTO pay_codes (id, house_id, user_id, owner, app, name, code_hash, bind_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(cid, hid, me.id, owner, app, name, await hash(env, cid, code), await sha256(bind), new Date(Date.now() + CODE_MIN * 60000).toISOString())]);
    if (demoMode(env, url)) return json({ ok: true, cid, bind, demo_code: code });
    const sent = await sendMail(env, { to: me.email, ...payMails.code({ code, house: mem.name, room, contact: legal(env).contact }) }).catch(() => ({ sent: false })); if (!sent.sent) { logError("pay code not sent"); throw new Fail(502, "We couldn't send the email. Try again.", "mail"); } return json({ ok: true, cid, bind });
  }
  const BAD = new Fail(400, "That code isn't right or has expired. Try again, or start over.", "bad_code"), code = String(b.code).replace(/\s/g, ""), cid = String(b.cid || ""); if (!/^q_[a-f0-9]{24}$/.test(cid) || !/^\d{6}$/.test(code)) throw BAD;
  const row = await db.prepare(`UPDATE pay_codes SET tries = tries + 1 WHERE id = ? AND house_id = ? AND user_id = ? AND owner = ? AND used_at IS NULL AND expires_at > ? AND tries < ? AND bind_hash = ? RETURNING app, name, code_hash`).bind(cid, hid, me.id, owner, now(), TRIES, await sha256(String(b.bind || ""))).first(); if (!row || !safeEqual(row.code_hash, await hash(env, cid, code))) throw BAD;
  // One step: the code is used once, and the change is written only with it. A person who left meanwhile writes nothing.
  const t = now(), mark = `EXISTS (SELECT 1 FROM pay_codes WHERE id = ? AND used_at = ?)`, here = house ? `EXISTS (SELECT 1 FROM staff s WHERE s.house_id = ? AND s.user_id = ? AND s.kw_role = 'owner')` : lives;
  const [u] = await db.batch([db.prepare(`UPDATE pay_codes SET used_at = ? WHERE id = ? AND used_at IS NULL AND ${here}`).bind(t, cid, hid, me.id), row.app ? db.prepare(`INSERT INTO pay_ways (house_id, owner, app, name, set_by, updated_at) SELECT ?, ?, ?, ?, ?, ? WHERE ${mark} ON CONFLICT (house_id, owner) DO UPDATE SET app = excluded.app, name = excluded.name, set_by = excluded.set_by, updated_at = excluded.updated_at`).bind(hid, owner, row.app, row.name, me.id, t, cid, t)
    : db.prepare(`DELETE FROM pay_ways WHERE house_id = ? AND owner = ? AND ${mark}`).bind(hid, owner, cid, t), db.prepare(`DELETE FROM pay_codes WHERE id = ? AND used_at = ?`).bind(cid, t)]); if (u.meta.changes !== 1) throw BAD;
  const zone = ((await db.prepare(`SELECT time_zone FROM house_settings WHERE house_id = ?`).bind(hid).first()) || {}).time_zone, sent = await sendMail(env, { to: me.email, ...payMails.changed({ house: mem.name, room, at: when(zone), contact: legal(env).contact }) }).catch(() => ({ sent: false })); if (!sent.sent && !demoMode(env, url)) logError("pay change not told"); return json({ ok: true });
}
