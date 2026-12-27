// Who's home: a resident marks the days away and "My room is free". Only the house and its staff see it. Called from house() in worker.js, after the
// wall: the person has a place in this house and is not investor only.
import { now, json, id, text, isDate, Fail } from "./util.js";
import { investorSql } from "./places.js";
import { staysForAway, changeDays } from "./stays.js";

const NOTE = 200, LONGEST = 366, KEEP_DAYS = 30, day = (t) => new Date(t).toISOString().slice(0, 10), DAY = 86400000;
const livesSql = `EXISTS (SELECT 1 FROM members m WHERE m.house_id = ? AND m.user_id = ? AND NOT ${investorSql("m.house_id", "m.user_id")})`;
export const awayOf = async (db, hid, from) => (await db.prepare(`SELECT a.id, a.user_id, u.name AS who, a.first_day, a.last_day, a.room_free, a.note, a.ask_first, a.guest_note, a.price FROM away a LEFT JOIN users u ON u.id = a.user_id WHERE a.house_id = ? AND a.last_day >= ? ORDER BY a.first_day, a.id LIMIT 500`).bind(hid, from).all()).results;
function fields(b) {
  const first = String(b.first_day || ""), last = String(b.last_day || ""), soon = day(Date.now() - DAY); // one day of slack for time zones
  if (!isDate(first) || !isDate(last)) throw new Fail(400, "Pick the first and the last day away.", "bad_date"); if (last < first) throw new Fail(400, "The last day must be on or after the first day.", "bad_range");
  if (last < soon) throw new Fail(400, "Pick days that haven't passed.", "past"); if (Date.parse(last) - Date.parse(first) > LONGEST * DAY || first > day(Date.now() + 2 * LONGEST * DAY)) throw new Fail(400, "Pick a year at most.", "too_long");
  return [first, last, b.room_free === true ? 1 : 0, text(b.note, NOTE).replace(/\s+/g, " ")];
}
export async function away(db, m, rest, hid, me, mem, body, base) {
  let r;
  if (m === "GET" && rest === "/away") { const from = day(Date.now() - DAY), [list, more, lives] = await Promise.all([awayOf(db, hid, from), staysForAway(db, hid, me.id, from, mem.role === "admin" && !!mem.kw_role, base), db.prepare(`SELECT ${livesSql} AS yes`).bind(hid, me.id).first()]); return json({ ...more, away: list.map(({ guest_note, ask_first, price, ...x }) => ({ ...x, room_free: !!x.room_free, ...(x.user_id === me.id ? { guest_note, ask_first: !!ask_first, price } : {}) })), may_mark: mem.role !== "viewer" && !!lives.yes }); }
  // Only the people who live there mark days, and only their own. The place is asked again in the same step as the write.
  if (m === "POST" && rest === "/away") {
    const f = fields(await body()), aid = id("a"), n = await db.prepare(`SELECT COUNT(*) AS n FROM away WHERE house_id = ? AND user_id = ? AND last_day >= ?`).bind(hid, me.id, day(Date.now())).first(); if (n.n >= 20) throw new Fail(400, "You marked 20 times away already. Remove one first.", "too_many");
    const u = await db.prepare(`INSERT INTO away (id, house_id, user_id, first_day, last_day, room_free, note, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${livesSql}`).bind(aid, hid, me.id, ...f, now(), hid, me.id).run();
    if (u.meta.changes !== 1) throw new Fail(403, "Only the people who live in the house mark their days.", "not_resident"); return json({ ok: true, id: aid });
  }
  if (!(r = rest.match(/^\/away\/(a_[a-f0-9]{24})$/))) return null;
  const a = await db.prepare(`SELECT user_id, room_free FROM away WHERE id = ? AND house_id = ?`).bind(r[1], hid).first(); if (!a) throw new Fail(404, "Those days are gone.", "not_found");
  if (a.user_id !== me.id) throw new Fail(403, "You can change only your own days.", "not_yours");
  if (m === "POST") { const b = await body(); await changeDays(db, hid, me.id, r[1], fields({ ...b, room_free: b.room_free === undefined ? !!a.room_free : b.room_free })); return json({ ok: true }); }
  if (m === "DELETE") { await changeDays(db, hid, me.id, r[1], null); return json({ ok: true }); }
  return null;
}
// For the hourly run: 30 days after the last day. When a person leaves, release() in places.js deletes all their days.
export const oldAway = (db, t = Date.now()) => db.prepare(`DELETE FROM away WHERE last_day <= ?`).bind(day(t - KEEP_DAYS * DAY));
