// Room offers and booking links. A housemate offers the room for some nights. A link is for one room, one stay and one friend. The housemate makes one for the
// own room; another housemate asks that person first; the owner or an admin makes one where the housemate allows it, or for the guest room. The maker sends it; the friend books on a page without an account, after a code to their email. Never public. A price is optional; the
// friend pays the host directly (src/pay.js), and the app moves no money.
// stays() is called from house() in worker.js, after the wall: the person has a place in this house and is not investor only.
import { now, json, id, rand, text, isDate, cleanEmail, sha256, safeEqual, mask, seal, unseal, logError, Fail, SEC, pepper, missing } from "./util.js";
import { investorSql } from "./places.js";
import { under, netOf, demoMode, PER_IP, PER_EMAIL, PER_EMAIL_ALL, FAILS } from "./signin.js";
import { sendMail } from "./mail.js";
import { closedHouses } from "./signup.js";
import { kwInviterOk, askCompany, pausing } from "./keepswatch.js";
import { legal } from "./ownstaff.js";
import { wayOf, wayForGuest, oldWays, priceOf } from "./pay.js";
import { formPage, codePage, donePage, gonePage, stayMails } from "./staypage.js";

const DAY = 86400000, LINK_DAYS = 7, KEEP_DAYS = 30, LONGEST = 30, FRIEND = 80, NOTE = 500, ABOUT = 500, MINE = 10, ASKS_DAY = 20, PERIODS = 12, OFFERS = 40, OPEN = 50, CODE_MIN = 10, TRIES = 5, PER_LINK = 10, PER_HOUSE = 50, PER_MAKER = 20;
const iso = (t) => new Date(t).toISOString(), day = (t) => iso(t).slice(0, 10), oneLine = (v, n) => text(String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " "), n);
export const nightsOf = (from, to) => { const out = []; for (let t = Date.parse(from + "T00:00:00Z"); t < Date.parse(to + "T00:00:00Z"); t += DAY) out.push(day(t)); return out; };
const ZONE = "America/New_York", zoneOk = (z) => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return z; } catch { return ZONE; } };
export const todayOf = (zone, t = Date.now()) => new Date(t).toLocaleDateString("en-CA", { timeZone: zoneOk(zone || ZONE) });
// The end of that day where the house is. Two rounds, because the clock can change on that day.
export function endOfDay(d, zone) { const z = zoneOk(zone || ZONE), want = Date.parse(d + "T23:59:59Z"); let t = want; for (let i = 0; i < 2; i++) t += want - Date.parse(new Date(t).toLocaleString("sv", { timeZone: z }).replace(" ", "T") + "Z"); return iso(t); }
const endsAt = (first, zone, t = Date.now()) => { const a = iso(t + LINK_DAYS * DAY), b = endOfDay(first, zone); return a < b ? a : b; };
const zoneOf = async (db, hid) => ((await db.prepare(`SELECT time_zone FROM house_settings WHERE house_id = ?`).bind(hid).first()) || {}).time_zone || "";
const lives = (h, u) => `EXISTS (SELECT 1 FROM members m WHERE m.house_id = ${h} AND m.user_id = ${u} AND NOT ${investorSql("m.house_id", "m.user_id")})`;
// The room of this stay can still be given: the housemate lives there and offers it on all these nights, or the guest room is still there.
// A link of a housemate also needs that person to live there still.
const GIVEN = `((stays.via = 'run' OR ${lives("stays.house_id", "stays.made_by")}) AND ((stays.bookable_id IS NOT NULL AND EXISTS (SELECT 1 FROM bookables b WHERE b.id = stays.bookable_id AND b.house_id = stays.house_id AND b.mode = 'night' AND b.removed_at IS NULL))
  OR (stays.user_id IS NOT NULL AND ${lives("stays.house_id", "stays.user_id")} AND EXISTS (SELECT 1 FROM away a WHERE a.id = stays.away_id AND a.house_id = stays.house_id AND a.user_id = stays.user_id AND a.room_free = 1 AND a.first_day <= stays.first_night AND a.last_day >= stays.leaves_on))))`;
const TAKEN = `(EXISTS (SELECT 1 FROM stay_nights n WHERE n.house_id = stays.house_id AND n.user_id = stays.user_id AND n.night >= stays.first_night AND n.night < stays.leaves_on) OR EXISTS (SELECT 1 FROM booking_units k WHERE k.bookable_id = stays.bookable_id AND k.unit >= stays.first_night AND k.unit < stays.leaves_on))`;
const ROOM = `CASE WHEN stays.user_id IS NULL THEN COALESCE((SELECT name FROM bookables b WHERE b.id = stays.bookable_id), 'Guest room') ELSE COALESCE(NULLIF((SELECT name FROM users u WHERE u.id = stays.user_id), ''), 'A housemate') || '''s room' END`;
const fmt = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }), span = (s) => `${fmt(s.first_night)} to ${fmt(s.leaves_on)}`;
const noteTo = (db, hid, uid, title, words, when = "1", ...a) => db.prepare(`INSERT INTO notes (id, house_id, user_id, title, text, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE ${when}`).bind(id("n"), hid, uid, title, words, now(), ...a);

// ---- What the Who's home page needs of this part. The guest's name is for the owner, the admins and the housemate
// whose room it is, and the housemate who asked; everybody else sees that the room is taken. Open links and questions: only the
// housemate. mine: what this person asked others. The text about the friend: only in these two lists.
// Price and paid: the housemate here, the owner and the admins under Free rooms, and nobody else.
export async function staysForAway(db, hid, uid, from, admin, base) {
  const { results } = await db.prepare(`SELECT id, user_id, away_id, first_night, leaves_on, state, ends_at, friend, guest_name, via, made_by, about, token, (state IN ('asked', 'open') AND (NOT ${GIVEN} OR ${TAKEN})) AS lost, price, paid_at, ${ROOM} AS room, (SELECT NULLIF(name, '') FROM users u WHERE u.id = made_by) AS maker FROM stays WHERE house_id = ? AND (leaves_on >= ? OR (user_id = ? AND state = 'booked')) AND (state = 'booked' OR (user_id = ? AND state IN ('asked', 'open') AND ends_at > ?) OR (made_by = ? AND via = 'mate')) ORDER BY first_night, id LIMIT 500`).bind(hid, from, uid, uid, now(), uid).all(), t = now();
  const live = (x) => (x.state === "asked" || x.state === "open") && x.ends_at > t, his = results.filter((x) => x.user_id === uid && live(x)), asked = (x) => x.via === "mate" && x.made_by === uid;
  return { guests: results.filter((x) => x.state === "booked").map((x) => ({ id: x.id, name: admin || x.user_id === uid || asked(x) ? x.guest_name : null, room: x.room, user_id: x.user_id, away_id: x.away_id, first_night: x.first_night, leaves_on: x.leaves_on, ...(x.user_id === uid && x.price ? money(x) : {}) })),
    asks: his.filter((x) => x.state === "asked" && !x.lost).map((x) => ({ id: x.id, away_id: x.away_id, friend: x.friend, first_night: x.first_night, leaves_on: x.leaves_on, ...(x.via === "mate" ? { from: x.maker || "A housemate", about: x.about } : {}) })),
    links: his.filter((x) => x.state === "open").map((x) => ({ away_id: x.away_id, first_night: x.first_night, leaves_on: x.leaves_on, via: x.via, ...(x.via === "run" ? {} : { id: x.id, friend: x.friend, ends_at: x.ends_at }), ...(x.via === "mate" ? { from: x.maker || "A housemate", about: x.about } : {}), ...(x.lost ? { taken: true } : x.via === "own" ? { url: url(base, x.token) } : {}) })),
    mine: results.filter((x) => asked(x) && x.state !== "booked").map((x) => { const state = live(x) && x.lost ? "taken" : live(x) || ["declined", "stopped", "cancelled"].includes(x.state) ? x.state : "ended"; return { id: x.id, state, friend: x.friend, room: x.room, first_night: x.first_night, leaves_on: x.leaves_on, ends_at: x.ends_at, about: live(x) ? x.about : null, url: state === "open" ? url(base, x.token) : null }; }) };
}
// A guest who booked keeps the room: the housemate can't change or remove those days. today: a stay that is over holds nothing.
const HELD = `EXISTS (SELECT 1 FROM stays s WHERE s.away_id = away.id AND s.state = 'booked' AND s.leaves_on >= ?)`;
export async function changeDays(db, hid, uid, aid, set) {
  const d = todayOf(await zoneOf(db, hid)), held = await db.prepare(`SELECT first_night, leaves_on FROM stays WHERE away_id = ? AND house_id = ? AND state = 'booked' AND leaves_on >= ? ORDER BY first_night`).bind(aid, hid, d).first();
  const no = (s) => new Fail(409, `A guest has your room${s ? ` from ${span(s)}` : ""}. Ask the people who run the house to cancel the stay first.`, "guest_booked"); if (held) throw no(held);
  const where = `WHERE id = ? AND house_id = ? AND user_id = ? AND NOT ${HELD}`, one = set ? db.prepare(`UPDATE away SET first_day = ?, last_day = ?, room_free = ?, note = ? ${where}`).bind(...set, aid, hid, uid, d) : db.prepare(`DELETE FROM away ${where}`).bind(aid, hid, uid, d);
  // Links and questions for nights that are not offered any more end in the same step, and their maker hears it.
  const lost = `house_id = ? AND away_id = ? AND state IN ('asked', 'open') AND NOT ${GIVEN}`, t = now();
  const [u] = await db.batch([one, db.prepare(`INSERT INTO notes (id, house_id, user_id, title, text, created_at) SELECT 'n_' || lower(hex(randomblob(12))), house_id, made_by, 'A room is not free any more', ${ROOM} || ', ' || first_night || ' to ' || leaves_on || '. The housemate took it back, so the link or the question ended.', ? FROM stays WHERE ${lost} AND ends_at > ? AND made_by <> user_id`).bind(t, hid, aid, t),
    db.prepare(`UPDATE stays SET state = 'stopped', token = NULL, about = NULL, ends_at = ? WHERE ${lost}`).bind(t, hid, aid)]);
  if (u.meta.changes !== 1) throw no(null);
}

const money = (x) => ({ price: x.price, total: x.price ? x.price * nightsOf(x.first_night, x.leaves_on).length : null, paid: !!x.paid_at });
const url = (base, token) => `${base}stay/${token}`;
// needAdmin: throws for anybody who is not the owner or a house admin on app. base: the address of my., where the friend's page is.
export async function stays(env, m, rest, q, hid, me, mem, body, needAdmin, base) {
  const db = env.DB; let r;
  // A housemate offers the room: one row in Who's home for each period.
  if (m === "POST" && rest === "/offers") {
    if (!(await db.prepare(`SELECT ${lives("?", "?")} AS yes`).bind(hid, me.id).first()).yes) throw new Fail(403, "Only the people who live in the house can offer their room.", "not_resident");
    const b = await body(), d0 = todayOf(await zoneOf(db, hid)), list = Array.isArray(b.periods) ? b.periods : [], note = text(b.guest_note, NOTE), ask = b.ask_first === false ? 0 : 1, price = priceOf(b.price); // only a clear "the manager can book it" is one
    if (!list.length) throw new Fail(400, "Add the nights when your room is free.", "bad_date"); if (list.length > PERIODS) throw new Fail(400, `Add ${PERIODS} periods at most at one time.`, "too_many");
    const ps = list.map((p) => { const a = String((p && p.first_night) || ""), z = String((p && p.leaves_on) || ""); if (!isDate(a) || !isDate(z)) throw new Fail(400, "Pick the first night and the day the guest leaves.", "bad_date"); if (z <= a) throw new Fail(400, "The guest leaves at least one day after the first night.", "bad_range"); if (a < d0) throw new Fail(400, "Pick nights that haven't passed.", "past"); if (nightsOf(a, z).length > 366 || a > day(Date.now() + 366 * DAY)) throw new Fail(400, "Pick a year at most.", "too_long"); return [a, z]; }).sort((x, y) => (x[0] < y[0] ? -1 : 1));
    if (ps.some((p, i) => i && p[0] < ps[i - 1][1])) throw new Fail(400, "Two of your periods share a night.", "overlap");
    const mine = (await db.prepare(`SELECT first_day, last_day FROM away WHERE house_id = ? AND user_id = ? AND room_free = 1 AND last_day >= ?`).bind(hid, me.id, d0).all()).results;
    if (ps.some(([a, z]) => mine.some((x) => a < x.last_day && z > x.first_day))) throw new Fail(400, "You offered some of these nights already. Take that period back first.", "overlap"); if (mine.length + ps.length > OFFERS) throw new Fail(400, "That are many periods. Take some back first.", "too_many");
    if (price && !(await wayOf(db, hid, me.id))) throw new Fail(400, "First say how you get paid, in Settings.", "no_pay");
    const res = await db.batch(ps.map(([a, z]) => db.prepare(`INSERT INTO away (id, house_id, user_id, first_day, last_day, room_free, note, ask_first, guest_note, price, created_at) SELECT ?, ?, ?, ?, ?, 1, '', ?, ?, ?, ? WHERE ${lives("?", "?")}`).bind(id("a"), hid, me.id, a, z, ask, note, price, now(), hid, me.id)));
    if (res.some((x) => x.meta.changes !== 1)) throw new Fail(403, "Only the people who live in the house can offer their room.", "not_resident"); return json({ ok: true });
  }
  // The housemate's yes or no. A yes makes the link, and the seven days start then.
  if (m === "POST" && (r = rest.match(/^\/stays\/(l_[a-f0-9]{24})\/answer$/))) {
    const s = await one(db, hid, r[1]); if (s.user_id !== me.id) throw new Fail(403, "Only the person who lives in that room can answer.", "not_yours"); const yes = (await body()).yes; if (typeof yes !== "boolean") throw new Fail(400, "Say yes or no.", "bad_choice");
    const t = now(), u = yes ? await db.prepare(`UPDATE stays SET state = 'open', token = ?, ends_at = ? WHERE id = ? AND house_id = ? AND user_id = ? AND state = 'asked' AND ends_at > ? AND ${GIVEN} AND NOT ${TAKEN}`).bind(rand(24), endsAt(s.first_night, s.time_zone), s.id, hid, me.id, t).run()
      : await db.prepare(`UPDATE stays SET state = 'declined', about = NULL, ends_at = ? WHERE id = ? AND house_id = ? AND user_id = ? AND state = 'asked'`).bind(t, s.id, hid, me.id).run();
    if (u.meta.changes !== 1) throw new Fail(409, "That question is closed.", "closed"); if (s.via === "mate") await noteTo(db, hid, s.made_by, yes ? "Yes to your friend's stay" : "Not this time", `${s.room}, ${span(s)}.${yes ? " The link is ready under Who's home. Send it to your friend yourself." : ""}`).run(); else await noteTo(db, hid, s.made_by, yes ? "The housemate said yes" : "The housemate said no", `${s.room}, ${span(s)}.${yes ? " The link is ready under Free rooms." : ""}`).run(); return json({ ok: true });
  }
  // The person who gets the money says that it is there: the housemate for the own room, the owner or an admin for the guest room.
  if (m === "POST" && (r = rest.match(/^\/stays\/(l_[a-f0-9]{24})\/paid$/))) {
    const s = await one(db, hid, r[1]), paid = (await body()).paid; if (s.user_id) { if (s.user_id !== me.id) throw new Fail(403, "Only the person who gets the money can say that it is paid.", "not_yours"); } else needAdmin(); if (typeof paid !== "boolean") throw new Fail(400, "Say paid or not paid.", "bad_choice");
    const u = await db.prepare(`UPDATE stays SET paid_at = ? WHERE id = ? AND house_id = ? AND state = 'booked' AND price IS NOT NULL`).bind(paid ? now() : null, s.id, hid).run(); if (u.meta.changes !== 1) throw new Fail(409, "There is no price for that stay.", "closed"); return json({ ok: true });
  }
  // A housemate's own link, and a question to another housemate. Nobody else approves either of them.
  if (m === "POST" && rest === "/stays/own") return mateLink(env, hid, me, await body(), true, base);
  if (m === "POST" && rest === "/stays/ask") return mateLink(env, hid, me, await body(), false, base);
  // Who stops a link or a question: the owner and the admins their own kind; a housemate the link that they made; and the person whose room it is any housemate's link for it.
  if (m === "POST" && (r = rest.match(/^\/stays\/(l_[a-f0-9]{24})\/stop$/))) {
    const s = await one(db, hid, r[1]), his = s.via !== "run" && s.user_id === me.id; if (s.via === "run") needAdmin(); else if (!his && s.made_by !== me.id) throw new Fail(403, "Only the person who made the link, or the person whose room it is, can stop it.", "not_yours");
    const t = now(), [u] = await db.batch([db.prepare(`UPDATE stays SET state = 'stopped', token = NULL, about = NULL, ends_at = ? WHERE id = ? AND house_id = ? AND state IN ('asked', 'open') AND ends_at > ?`).bind(t, s.id, hid, t), ...(his && s.made_by !== me.id ? [noteTo(db, hid, s.made_by, "The link is stopped", `${s.room}, ${span(s)}. The person whose room it is stopped it.`, `EXISTS (SELECT 1 FROM stays WHERE id = ? AND state = 'stopped' AND ends_at = ?)`, s.id, t)] : [])]);
    if (u.meta.changes !== 1) throw new Fail(409, s.state === "booked" ? "The friend has booked already. The owner or an admin can cancel the stay." : "That link is closed already.", "closed"); return json({ ok: true });
  }
  // Everything else is for the owner and the house admins. Of a housemate's link they see the stay, when a guest has booked; never the text about the friend.
  if (!/^\/stays(\/|$)/.test(rest)) return null; needAdmin();
  if (m === "GET" && rest === "/stays") {
    const { results } = await db.prepare(`SELECT id, friend, first_night, leaves_on, state, ends_at, token, guest_name, guest_email, created_at, price, paid_at, user_id IS NULL AS house_room, ${ROOM} AS room, (state = 'open' AND (NOT ${GIVEN} OR ${TAKEN})) AS lost, (SELECT NULLIF(name, '') FROM users u WHERE u.id = made_by) AS maker, via FROM stays WHERE house_id = ? AND ${SEEN} ORDER BY created_at DESC, id LIMIT 300`).bind(hid).all(), t = now();
    return json({ stays: results.map(({ token, lost, price, paid_at, ...x }) => { const state = (x.state === "open" || x.state === "asked") && x.ends_at <= t ? "ended" : lost ? "taken" : x.state; return { ...x, ...money({ ...x, price, paid_at }), state, url: state === "open" ? url(base, token) : null }; }) });
  }
  if (m === "GET" && rest === "/stays/free") { const [a, z] = pick(q.get("from"), q.get("to"), await zoneOf(db, hid)); return json(await freeRooms(db, hid, a, z)); }
  if (m === "POST" && rest === "/stays") {
    const b = await body(), zone = await zoneOf(db, hid), [a, z] = pick(b.first_night, b.leaves_on, zone), friend = oneLine(b.friend, FRIEND), free = await freeRooms(db, hid, a, z), room = free.free.find((x) => x.id === b.room);
    if (!friend) throw new Fail(400, "Write your friend's name.", "bad_name"); if (!room) throw new Fail(409, "That room is not free on all these nights.", "not_free");
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM stays WHERE house_id = ? AND via = 'run' AND state IN ('asked', 'open') AND ends_at > ?`).bind(hid, now()).first(); if (n.n >= OPEN) throw new Fail(400, `The house has ${OPEN} open links. Stop one first.`, "too_many");
    const sid = id("l"), ask = room.kind === "room" && room.ask_first, token = ask ? null : rand(24), uid = room.kind === "room" ? room.id : null;
    // The maker is still an admin in the same step as the write. For a housemate who said "ask me first" there is no link yet, only a question.
    const u = await db.prepare(`INSERT INTO stays (id, house_id, user_id, away_id, bookable_id, friend, first_night, leaves_on, made_by, created_at, state, ends_at, token, price) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM staff s WHERE s.house_id = ? AND s.user_id = ? AND s.role = 'admin')`)
      .bind(sid, hid, uid, room.away_id || null, uid ? null : room.id, friend, a, z, me.id, now(), ask ? "asked" : "open", endsAt(a, zone), token, room.price || null, hid, me.id).run(); if (u.meta.changes !== 1) throw new Fail(403, "Only a house admin can do that.", "not_admin");
    return json({ ok: true, id: sid, state: ask ? "asked" : "open", url: token ? url(base, token) : null });
  }
  if (m === "POST" && (r = rest.match(/^\/stays\/(l_[a-f0-9]{24})\/cancel$/))) {
    const s = await one(db, hid, r[1]), t = now(), mark = `EXISTS (SELECT 1 FROM stays WHERE id = ? AND state = 'cancelled' AND ends_at = ?)`;
    const [u] = await db.batch([db.prepare(`UPDATE stays SET state = 'cancelled', ends_at = ?, guest_email = NULL, about = NULL, guest_key = NULL WHERE id = ? AND house_id = ? AND state = 'booked' AND leaves_on >= ?`).bind(t, s.id, hid, todayOf(s.time_zone)), db.prepare(`DELETE FROM stay_nights WHERE stay_id = ? AND ${mark}`).bind(s.id, s.id, t),
      db.prepare(`DELETE FROM booking_units WHERE booking_id IN (SELECT id FROM bookings WHERE stay_id = ?) AND ${mark}`).bind(s.id, s.id, t), db.prepare(`DELETE FROM bookings WHERE stay_id = ? AND ${mark}`).bind(s.id, s.id, t),
      ...(s.user_id ? [noteTo(db, hid, s.user_id, "The guest's stay is cancelled", `Your room, ${span(s)}. It is free again on those nights.`, mark, s.id, t)] : []), ...(s.via === "mate" ? [noteTo(db, hid, s.made_by, "The guest's stay is cancelled", `${s.room}, ${span(s)}. The people who run the house cancelled it.`, mark, s.id, t)] : [])]); if (u.meta.changes !== 1) throw new Fail(409, "There is no booked stay to cancel.", "closed");
    const sent = await sendMail(env, { to: s.guest_email, ...stayMails.cancelled({ house: mem.name, ...s }) }).catch(() => ({ sent: false })); return json({ ok: true, told: !!sent.sent });
  }
  return null;
}
// A link of a housemate that the owner and the admins see: only when a guest has booked it, also when it was cancelled later.
const SEEN = `(via = 'run' OR booked_at IS NOT NULL)`;
async function mateLink(env, hid, me, b, own, base) {
  const db = env.DB; if (!(await db.prepare(`SELECT ${lives("?", "?")} AS yes`).bind(hid, me.id).first()).yes) throw new Fail(403, "Only the people who live in the house can do that.", "not_resident");
  const zone = await zoneOf(db, hid), [a, z] = pick(b.first_night, b.leaves_on, zone), friend = oneLine(b.friend, FRIEND), about = own ? null : text(b.about, ABOUT); if (!friend) throw new Fail(400, "Write your friend's name.", "bad_name"); if (!own && !about) throw new Fail(400, "Write what they should know about your friend.", "bad_about");
  const o = await db.prepare(`SELECT id, user_id, price FROM away WHERE id = ? AND house_id = ? AND room_free = 1`).bind(String(b.away_id || ""), hid).first(), no = new Fail(409, "That room is not free on all these nights.", "not_free"); if (!o) throw no; if (own !== (o.user_id === me.id)) throw own ? new Fail(403, "That is not your room.", "not_yours") : new Fail(400, "That is your own room. Make a link for it instead.", "own_room");
  const t = now(), n = await db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(made_by = ?), 0) AS mine FROM stays WHERE house_id = ? AND via <> 'run' AND state IN ('asked', 'open') AND ends_at > ?`).bind(me.id, hid, t).first();
  if (n.mine >= MINE) throw new Fail(400, `You have ${MINE} open links and questions. Stop one first.`, "too_many"); if (n.n >= OPEN) throw new Fail(400, `The housemates have ${OPEN} open links and questions. One must end first.`, "too_many");
  if (!own && !(await under(db, `stay:${hid}:ask:${me.id}`, ASKS_DAY, day(Date.now())))) throw new Fail(429, "That are many questions for one day. Try again tomorrow.", "limit");
  // One step: written, and taken back at once when the room can't be given on these nights.
  const sid = id("l"), token = own ? rand(24) : null, [, d] = await db.batch([db.prepare(`INSERT INTO stays (id, house_id, user_id, away_id, friend, first_night, leaves_on, made_by, created_at, state, ends_at, token, via, about, price) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(sid, hid, o.user_id, o.id, friend, a, z, me.id, t, own ? "open" : "asked", endsAt(a, zone), token, own ? "own" : "mate", about, o.price || null),
    db.prepare(`DELETE FROM stays WHERE id = ? AND (NOT ${GIVEN} OR ${TAKEN})`).bind(sid)]); if (d.meta.changes) throw no; return json({ ok: true, id: sid, state: own ? "open" : "asked", url: own ? url(base, token) : null });
}
async function one(db, hid, sid) { const s = await db.prepare(`SELECT stays.*, ${ROOM} AS room, (SELECT time_zone FROM house_settings t WHERE t.house_id = stays.house_id) AS time_zone FROM stays WHERE id = ? AND house_id = ?`).bind(sid, hid).first(); if (!s) throw new Fail(404, "That link is gone.", "not_found"); return s; }
function pick(a, z, zone) {
  a = String(a || ""); z = String(z || ""); if (!isDate(a) || !isDate(z)) throw new Fail(400, "Pick the first night and the day your friend leaves.", "bad_date"); if (z <= a) throw new Fail(400, "Your friend leaves at least one day after the first night.", "bad_range");
  if (a < todayOf(zone)) throw new Fail(400, "Pick nights that haven't passed.", "past"); if (nightsOf(a, z).length > LONGEST) throw new Fail(400, `A stay is ${LONGEST} nights at most.`, "too_long"); if (a > day(Date.now() + 366 * DAY)) throw new Fail(400, "Pick a day in the next year.", "too_long"); return [a, z];
}
// Which rooms are free on all these nights, and why the other ones are not.
async function freeRooms(db, hid, a, z) {
  const all = async (sql, ...x) => (await db.prepare(sql).bind(...x).all()).results;
  const [things, units, days, nights] = await Promise.all([all(`SELECT id, name, price FROM bookables WHERE house_id = ? AND mode = 'night' AND removed_at IS NULL ORDER BY name`, hid), all(`SELECT DISTINCT k.bookable_id FROM booking_units k JOIN bookables b ON b.id = k.bookable_id WHERE b.house_id = ? AND k.unit >= ? AND k.unit < ?`, hid, a, z),
    all(`SELECT a.id, a.user_id, u.name AS who, a.first_day, a.last_day, a.room_free, a.ask_first, a.price FROM away a JOIN users u ON u.id = a.user_id WHERE a.house_id = ? AND a.first_day < ? AND a.last_day >= ? AND ${lives("a.house_id", "a.user_id")} ORDER BY a.first_day LIMIT 500`, hid, z, a), all(`SELECT DISTINCT user_id FROM stay_nights WHERE house_id = ? AND night >= ? AND night < ?`, hid, a, z)]);
  const busy = new Set(units.map((x) => x.bookable_id)), taken = new Set(nights.map((x) => x.user_id)), free = [], not = [];
  for (const uid of new Set(days.map((x) => x.user_id))) { const mine = days.filter((x) => x.user_id === uid), fit = mine.find((x) => x.room_free && x.first_day <= a && x.last_day >= z), base = { kind: "room", id: uid, who: mine[0].who || "A housemate" };
    if (fit && !taken.has(uid)) free.push({ ...base, away_id: fit.id, first_day: fit.first_day, last_day: fit.last_day, ask_first: !!fit.ask_first, price: fit.price });
    else { const x = mine.find((y) => y.room_free) || mine[0]; not.push({ ...base, first_day: x.first_day, last_day: x.last_day, why: taken.has(uid) ? "guest" : x.room_free ? "part" : "not_offered" }); } }
  for (const x of things) (busy.has(x.id) ? not : free).push({ kind: "thing", id: x.id, who: x.name, ...(busy.has(x.id) ? { why: "booked" } : { price: x.price }) }); return { nights: nightsOf(a, z).length, free, not };
}

// ---- The friend's page, on my. only: /stay/<token>. No session, no script. Plain forms, and the answer is always a page.
const HEAD = { ...SEC, "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex, nofollow, noarchive, noimageindex", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
const page = (html, status = 200) => new Response(html, { status, headers: HEAD }), gone = () => page(gonePage(), 404);
const codeHash = (env, cid, code) => sha256(`stay:${pepper(env)}:${cid}:${code}`);
export async function stayPage(req, env, u, ctx) {
  // The same page for a wrong link, one that was used, stopped or ended, a room that is not free any more, and a house that is paused or closed.
  const r = u.pathname.match(/^\/stay\/([a-f0-9]{48})$/); if (!r || !["GET", "POST"].includes(req.method)) return gone(); const db = env.DB;
  const load = () => db.prepare(`SELECT stays.*, h.name AS house, h.kw_company, st.time_zone, st.rules, st.address, c.state AS company, (SELECT guest_note FROM away a WHERE a.id = stays.away_id) AS note, (SELECT NULLIF(name, '') FROM users u WHERE u.id = stays.made_by) AS maker, EXISTS (SELECT 1 FROM members m WHERE m.house_id = stays.house_id AND m.user_id = stays.made_by) AS maker_lives,
    (SELECT name FROM bookables b WHERE b.id = stays.bookable_id) AS thing FROM stays JOIN houses h ON h.id = stays.house_id LEFT JOIN house_settings st ON st.house_id = h.id LEFT JOIN companies c ON c.company_id = h.kw_company WHERE stays.token = ? AND stays.state = 'open' AND stays.ends_at > ? AND ${GIVEN} AND NOT ${TAKEN}`).bind(r[1], now()).first();
  let s = await load(); if (!s) return guestPage(req, env, r[1]); const shut = async () => (pausing(env) && s.company === "suspended") || (await closedHouses(env, [s.house_id])).has(s.house_id); if (await shut()) return gone();
  // What the friend may see. No housemate's name, but the name of the person who sent the link: a housemate knows this before making one. A manager who also lives there is not named.
  const v = { legal: legal(env), house: s.house, maker: s.via === "run" && s.maker_lives ? null : s.maker, via: s.via, room: s.thing || "A private room", first_night: s.first_night, leaves_on: s.leaves_on, nights: nightsOf(s.first_night, s.leaves_on).length, price: s.price, note: s.note || "", rules: s.rules || "", ends: new Date(s.ends_at).toLocaleDateString("en-US", { timeZone: zoneOk(s.time_zone || ZONE), weekday: "short", month: "short", day: "numeric", year: "numeric" }) };
  if (missing(env)) return page(formPage(v, { err: "Booking is closed at the moment. Ask the person who sent you this link." }), 503); // the setting CODE_PEPPER; the owner sees which one
  if (req.method === "GET") return page(formPage(v));
  if (Number(req.headers.get("content-length") || 0) > 10000) return gone(); let f; try { f = new URLSearchParams((await req.text()).slice(0, 10000)); } catch { return gone(); }
  const ip = req.headers.get("cf-connecting-ip"), net = netOf(ip), name = oneLine(f.get("name"), FRIEND), email = cleanEmail(f.get("email"));
  const still = () => s.via !== "run" || kwInviterOk(env, s.house_id, s.made_by); // is the person who made the link still an admin, and not removed in Keeps Watch? For a housemate GIVEN asks, at each step.
  if (f.get("step") !== "code") {
    const no = (err, status = 400) => page(formPage(v, { err, name, email: oneLine(f.get("email"), 254), read: f.get("read") === "1" }), status);
    if (!name) return no("Write your name."); if (!email) return no("Write your email address."); if (v.rules && f.get("read") !== "1") return no("Read the house rules, and say that you will follow them.");
    // As for sign-in: 100 codes an hour for one network, 5 an hour for one email from one network, 20 from all. Also 10 a day for one link, and 50 for all links of the owner and the admins; a housemate has 20 for the own links, so that nobody uses up the codes of the others.
    if (!(await under(db, "i:" + net, PER_IP))) return no("Too many tries from this network. Wait an hour and try again.", 429);
    if (!(await under(db, `stay:${s.house_id}:${s.id}`, PER_LINK, day(Date.now())))) return no("Too many codes for this invitation today. Try again tomorrow, or ask for a new link.", 429);
    if (!(await (s.via === "run" ? under(db, `stay:${s.house_id}:all`, PER_HOUSE, day(Date.now())) : under(db, `stay:${s.house_id}:by:${s.made_by}`, PER_MAKER, day(Date.now()))))) return no("Too many codes for this house today. Try again tomorrow.", 429);
    if (!(await under(db, `e:${net}:${await mask(env, email)}`, PER_EMAIL)) || !(await under(db, "t:" + (await mask(env, email)), PER_EMAIL_ALL))) return no("Too many codes for this email. Wait an hour and try again.", 429);
    // Ask Keeps Watch now: is the house paused, and is the person who made the link still there? No answer to the second: try again later.
    if (s.kw_company) { const c = await askCompany(env, s.kw_company); if (c) s.company = c.state; if (await shut()) return gone(); } try { if (!(await still())) return gone(); } catch { return no("That didn't work. Try again in a minute.", 503); }
    const cid = id("q"), bind = rand(16), code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
    await db.prepare(`INSERT INTO stay_codes (id, house_id, stay_id, name, email, code_hash, bind_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(cid, s.house_id, s.id, "", await seal(bind, { name, email }), await codeHash(env, cid, code), await sha256(bind), iso(Date.now() + CODE_MIN * 60000)).run();
    const demo = demoMode(env, u); if (!demo) { const sent = await sendMail(env, { to: email, ...stayMails.code({ house: s.house, code, minutes: CODE_MIN }) }).catch(() => ({ sent: false })); if (!sent.sent) { logError("stay code not sent"); return no("We couldn't send the email. Check the address and try again.", 502); } }
    return page(codePage(v, { cid, bind, email, demo: demo ? code : null }));
  }
  const cid = String(f.get("cid") || ""), bind = String(f.get("bind") || ""), code = String(f.get("code") || "").replace(/\s/g, ""), again = (err, status = 400) => page(codePage(v, { cid: /^q_[a-f0-9]{24}$/.test(cid) ? cid : "", bind: /^[a-f0-9]{32}$/.test(bind) ? bind : "", email, err }), status), BAD = "That code isn't right or has expired. Try again, or start over.";
  if (!/^q_[a-f0-9]{24}$/.test(cid) || !/^\d{6}$/.test(code)) return again(BAD);
  // As for sign-in: count the try first, then compare. A code works for this link only, in the page that asked for it, for 5 tries.
  // The name and the email of the guest are locked with the key that only this page has, until the code is right.
  const row = await db.prepare(`UPDATE stay_codes SET tries = tries + 1 WHERE id = ? AND stay_id = ? AND used_at IS NULL AND expires_at > ? AND tries < ? AND bind_hash = ? RETURNING email AS box, code_hash`).bind(cid, s.id, now(), TRIES, await sha256(bind)).first(), who = row && (await unseal(bind, row.box)); if (!who) return again(BAD); Object.assign(row, who);
  const key = `f:${net}:${await mask(env, row.email)}`, slot = iso(Math.floor(Date.now() / 900000) * 900000).slice(0, 16), fails = await db.prepare(`SELECT n FROM limits WHERE k = ? AND hour = ?`).bind(key, slot).first(); if (fails && fails.n >= FAILS) return again(BAD);
  if (!safeEqual(row.code_hash, await codeHash(env, cid, code))) { await under(db, key, FAILS, slot); return again(BAD); }
  try { if (!(await still())) return gone(); } catch { return again("That didn't work. Try again in a minute.", 503); }
  const used = await db.prepare(`UPDATE stay_codes SET used_at = ? WHERE id = ? AND used_at IS NULL`).bind(now(), cid).run(); if (used.meta.changes !== 1) return again(BAD);
  const key2 = rand(24); if (!(await book(env, s, row, cid, await sha256("guest:" + key2)))) return page(gonePage(true), 409);
  const way = s.price ? await wayForGuest(env, s.house_id, s.user_id || "house") : null, link = `${u.origin}/stay/${key2}`; // the guest's own page, only for this guest
  const mail = sendMail(env, { to: row.email, ...stayMails.booked({ ...v, name: row.name, address: s.address || "", link }) }).then((x) => x.sent || logError("stay confirmation not sent")).catch((e) => logError("stay confirmation not sent", e)); if (ctx && ctx.waitUntil) ctx.waitUntil(mail); else await mail;
  return page(donePage(v, { name: row.name, email: row.email, address: s.address || "", way, link }));
}
// The page of a guest whose booking counts, until the day of leaving. Its link is only in the confirmation. It shows how to pay as it is now.
async function guestPage(req, env, key) {
  if (req.method !== "GET") return gone(); const db = env.DB, s = await db.prepare(`SELECT stays.*, h.name AS house, st.time_zone, st.rules, st.address, c.state AS company, (SELECT guest_note FROM away a WHERE a.id = stays.away_id) AS note, (SELECT name FROM bookables b WHERE b.id = stays.bookable_id) AS thing FROM stays JOIN houses h ON h.id = stays.house_id LEFT JOIN house_settings st ON st.house_id = h.id LEFT JOIN companies c ON c.company_id = h.kw_company WHERE stays.guest_key = ? AND stays.state = 'booked'`).bind(await sha256("guest:" + key)).first();
  if (!s || s.leaves_on < todayOf(s.time_zone) || (pausing(env) && s.company === "suspended") || (await closedHouses(env, [s.house_id])).has(s.house_id)) return gone(); const way = s.price && !s.paid_at ? await wayForGuest(env, s.house_id, s.user_id || "house") : null;
  return page(donePage({ house: s.house, room: s.thing || "A private room", first_night: s.first_night, leaves_on: s.leaves_on, nights: nightsOf(s.first_night, s.leaves_on).length, price: s.price, note: s.note || "", rules: s.rules || "" }, { name: s.guest_name, address: s.address || "", way, paid: !!s.paid_at }));
}
// One step: the first line checks every rule again and leaves its mark; without that mark the other lines write nothing. Two bookings of one night, also
// at the same moment: the key of stay_nights or booking_units refuses the second one, and then nothing of it is written.
async function book(env, s, who, cid, key) {
  const db = env.DB, paused = pausing(env) ? ` AND NOT EXISTS (SELECT 1 FROM houses h JOIN companies c ON c.company_id = h.kw_company WHERE h.id = stays.house_id AND c.state = 'suspended')` : "", t = now(), mark = `EXISTS (SELECT 1 FROM stays WHERE id = ? AND code_id = ?)`, nights = JSON.stringify(nightsOf(s.first_night, s.leaves_on)), kid = id("k"), say = (uid, words) => noteTo(db, s.house_id, uid, "A guest booked a room", words, mark, s.id, cid);
  try {
    const [u] = await db.batch([db.prepare(`UPDATE stays SET state = 'booked', token = NULL, guest_name = ?, guest_email = ?, booked_at = ?, code_id = ?, guest_key = ? WHERE id = ? AND state = 'open' AND ends_at > ? AND ${GIVEN}${paused}`).bind(who.name, who.email, t, cid, key, s.id, t),
      ...(s.user_id ? [db.prepare(`INSERT INTO stay_nights (house_id, user_id, night, stay_id) SELECT ?, ?, j.value, ? FROM json_each(?) j WHERE ${mark}`).bind(s.house_id, s.user_id, s.id, nights, s.id, cid), say(s.user_id, `Your room, ${span(s)}. Who's home shows the guest.`)]
        : [db.prepare(`INSERT INTO bookings (id, house_id, bookable_id, user_id, start_at, end_at, note, created_at, stay_id) SELECT ?, ?, ?, 'guest', ?, ?, '', ?, ? WHERE ${mark}`).bind(kid, s.house_id, s.bookable_id, s.first_night, s.leaves_on, t, s.id, s.id, cid), db.prepare(`INSERT INTO booking_units (bookable_id, unit, booking_id) SELECT ?, j.value, ? FROM json_each(?) j WHERE ${mark}`).bind(s.bookable_id, kid, nights, s.id, cid)]),
      ...(s.made_by === s.user_id ? [] : [say(s.made_by, `${s.thing || "A housemate's room"}, ${span(s)}. ${s.via === "mate" ? "Who's home" : "Free rooms"} shows the guest.`)]), db.prepare(`DELETE FROM stay_codes WHERE stay_id = ? AND ${mark}`).bind(s.id, s.id, cid)]);
    return u.meta.changes === 1;
  } catch (e) { if (/UNIQUE|PRIMARY KEY|constraint/i.test(String(e && e.message))) return false; throw e; }
}
// ---- For the hourly run. A guest's details go 30 days after the stay; an invitation that was not used, and a cancelled stay, 30 days after its end.
export async function oldStays(db, t = Date.now()) {
  const at = iso(t), old = `((state = 'booked' AND leaves_on <= ?) OR (state <> 'booked' AND ends_at <= ?))`, a = [day(t - KEEP_DAYS * DAY), iso(t - KEEP_DAYS * DAY)], ids = `(SELECT id FROM stays WHERE ${old})`;
  // The text about a friend goes as soon as the link or the question has ended without a booking.
  await db.prepare(`UPDATE stays SET about = NULL WHERE about IS NOT NULL AND state <> 'booked' AND (state NOT IN ('asked', 'open') OR ends_at <= ?)`).bind(at).run();
  await db.batch([oldWays(db), db.prepare(`DELETE FROM pay_codes WHERE expires_at < ?`).bind(at), db.prepare(`DELETE FROM stay_codes WHERE expires_at < ? OR stay_id IN ${ids}`).bind(at, ...a), db.prepare(`DELETE FROM stay_nights WHERE stay_id IN ${ids}`).bind(...a), db.prepare(`DELETE FROM booking_units WHERE booking_id IN (SELECT id FROM bookings WHERE stay_id IN ${ids})`).bind(...a),
    db.prepare(`DELETE FROM bookings WHERE stay_id IN ${ids}`).bind(...a), db.prepare(`DELETE FROM stays WHERE ${old}`).bind(...a)]);
}
export const staysOf = async (db, hid) => (await db.prepare(`SELECT friend, first_night, leaves_on, CASE WHEN state IN ('asked', 'open') AND ends_at <= ? THEN 'ended' ELSE state END AS state, guest_name, guest_email, booked_at, created_at, price, paid_at, ${ROOM} AS room, (SELECT NULLIF(name, '') FROM users u WHERE u.id = made_by) AS maker FROM stays WHERE house_id = ? AND ${SEEN} ORDER BY created_at, id`).bind(now(), hid).all()).results.map((x) => ({ ...x, ...money(x) }));
