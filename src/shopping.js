// The shopping list: what to buy, who asked for it and who got it, and the basics that the house always buys. No money. Residents and staff use it.
// Called from house() in worker.js, after the wall: the person has a place in this house and is not investor only.
import { now, json, id, text, Fail } from "./util.js";

const NAME = 120, FULL = 200, EACH = 50, SHOW_DAYS = 14, key = (n) => n.toLowerCase(), clean = (v) => text(String(v ?? "").replace(/\s+/g, " "), NAME);
// Everything to buy, and what was bought in the last 14 days.
export const itemsOf = async (db, hid) => (await db.prepare(`SELECT s.id, s.name, s.asked_by, a.name AS asker, s.created_at, s.bought_by, b.name AS buyer, s.bought_at FROM shopping s LEFT JOIN users a ON a.id = s.asked_by LEFT JOIN users b ON b.id = s.bought_by
  WHERE s.house_id = ? AND (s.bought_at IS NULL OR s.bought_at > ?) ORDER BY s.bought_at IS NOT NULL, s.bought_at DESC, s.created_at LIMIT 500`).bind(hid, new Date(Date.now() - SHOW_DAYS * 86400000).toISOString()).all()).results;
export const basicsOf = async (db, hid) => (await db.prepare(`SELECT id, name, added_by FROM basics WHERE house_id = ? ORDER BY name_key`).bind(hid).all()).results;
export async function shopping(db, m, rest, hid, me, mem, body) {
  let r; const count = async (t) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE house_id = ?${t === "shopping" ? " AND bought_at IS NULL" : ""}`).bind(hid).first()).n;
  // Already on the list: that is fine, and it stays there once.
  const need = async (name) => { if ((await count("shopping")) >= FULL) throw new Fail(400, "The list is full. Take something off first.", "too_many");
    const mine = await db.prepare(`SELECT COUNT(*) AS n FROM shopping WHERE house_id = ? AND asked_by = ? AND bought_at IS NULL`).bind(hid, me.id).first(); if (mine.n >= EACH) throw new Fail(400, `You asked for ${EACH} things already. Take one off first.`, "too_many");
    await db.prepare(`INSERT INTO shopping (id, house_id, name, name_key, asked_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`).bind(id("s"), hid, name, key(name), me.id, now()).run(); return json({ ok: true }); };
  const mayRemove = (who) => { if (who !== me.id && mem.role !== "admin") throw new Fail(403, "Only the person who added it or an admin can remove it.", "not_yours"); };
  if (m === "GET" && rest === "/shopping") { const [items, basics] = await Promise.all([itemsOf(db, hid), basicsOf(db, hid)]); return json({ items, basics }); }
  if (m === "POST" && rest === "/shopping") { const name = clean((await body()).name); if (!name) throw new Fail(400, "Write what to buy.", "empty"); return need(name); }
  if (m === "POST" && rest === "/shopping/basics") {
    const name = clean((await body()).name); if (!name) throw new Fail(400, "Write what the house always buys.", "empty"); if ((await count("basics")) >= 100) throw new Fail(400, "That is the most basics a house can have.", "too_many");
    await db.prepare(`INSERT INTO basics (id, house_id, name, name_key, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`).bind(id("g"), hid, name, key(name), me.id, now()).run(); return json({ ok: true });
  }
  if ((r = rest.match(/^\/shopping\/basics\/(g_[a-f0-9]{24})(\/need)?$/))) {
    const g = await db.prepare(`SELECT name, added_by FROM basics WHERE id = ? AND house_id = ?`).bind(r[1], hid).first(); if (!g) throw new Fail(404, "That isn't on the basics any more.", "not_found");
    if (m === "POST" && r[2]) return need(g.name);
    if (m === "DELETE" && !r[2]) { mayRemove(g.added_by); await db.prepare(`DELETE FROM basics WHERE id = ? AND house_id = ?`).bind(r[1], hid).run(); return json({ ok: true }); }
  }
  if ((r = rest.match(/^\/shopping\/(s_[a-f0-9]{24})(\/got)?$/))) {
    const s = await db.prepare(`SELECT asked_by, bought_by, bought_at FROM shopping WHERE id = ? AND house_id = ?`).bind(r[1], hid).first(); if (!s) throw new Fail(404, "That isn't on the list any more.", "not_found");
    if (m === "POST" && r[2]) {
      if ((await body()).got !== false) { const u = await db.prepare(`UPDATE shopping SET bought_by = ?, bought_at = ? WHERE id = ? AND house_id = ? AND bought_at IS NULL`).bind(me.id, now(), r[1], hid).run(); if (u.meta.changes !== 1) throw new Fail(409, "Someone got it already.", "bought"); return json({ ok: true }); }
      // Put back: a wrong tap of the person who tapped, or an admin.
      if (!s.bought_at) return json({ ok: true }); mayRemove(s.bought_by);
      try { const u = await db.prepare(`UPDATE shopping SET bought_by = NULL, bought_at = NULL WHERE id = ? AND house_id = ? AND bought_by = ? AND bought_at = ?`).bind(r[1], hid, s.bought_by, s.bought_at).run(); if (u.meta.changes !== 1) throw new Fail(409, "Someone else got it just now.", "bought"); } catch (e) { if (/UNIQUE|constraint/i.test(String(e && e.message))) throw new Fail(409, "It is on the list again already.", "on_list"); throw e; } return json({ ok: true });
    }
    if (m === "DELETE" && !r[2]) { if (s.bought_at) throw new Fail(409, "Someone got it already.", "bought"); mayRemove(s.asked_by); await db.prepare(`DELETE FROM shopping WHERE id = ? AND house_id = ? AND bought_at IS NULL`).bind(r[1], hid).run(); return json({ ok: true }); }
  }
  return null;
}
