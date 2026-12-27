// Decisions: a proposal with a title, what and why, and a time when it closes. The residents vote; staff read and propose. Called from house() in
// worker.js, after the wall: the person has a place in this house and is not investor only. A look-only person only reads.
import { now, json, id, text, Fail } from "./util.js";
import { investorSql } from "./places.js";

export const RULES = { more_yes: "More yes than no", no_no: "Nobody says no", unless: "Approved unless someone objects" };
const CHOICES = ["yes", "no", "none"], TITLE = 160, BODY = 4000, MIN_MS = 3600000, UNLESS_MS = 23 * 3600000, MAX_MS = 90 * 86400000;
// A tie, or nobody who says yes: not approved. Only "unless" approves without a yes.
export const approved = (rule, yes, no) => rule === "unless" ? no === 0 : rule === "no_no" ? no === 0 && yes > 0 : yes > no;
export const stateOf = (d, votes, at = now()) => d.withdrawn_at ? "withdrawn" : d.closes_at > at ? "open" : approved(d.rule, votes.filter((v) => v.choice === "yes").length, votes.filter((v) => v.choice === "no").length) ? "approved" : "not_approved";
// Lives here now: a resident who is not investor only.
const livesSql = `EXISTS (SELECT 1 FROM members m WHERE m.house_id = ? AND m.user_id = ? AND NOT ${investorSql("m.house_id", "m.user_id")})`;
export const listOf = async (db, hid, limit = 200) => {
  const [d, v] = await Promise.all([db.prepare(`SELECT d.id, d.author_id, u.name AS author, d.title, d.body, d.rule, d.closes_at, d.created_at, d.withdrawn_at, d.edits FROM decisions d LEFT JOIN users u ON u.id = d.author_id WHERE d.house_id = ? ORDER BY (d.withdrawn_at IS NULL AND d.closes_at > ?) DESC, d.closes_at DESC LIMIT ?`).bind(hid, now(), limit).all(),
    db.prepare(`SELECT v.decision_id, v.user_id, u.name, v.choice, v.voted_at FROM votes v LEFT JOIN users u ON u.id = v.user_id WHERE v.house_id = ? ORDER BY v.voted_at`).bind(hid).all()]), at = now(), by = new Map();
  for (const { decision_id, ...x } of v.results) by.set(decision_id, [...(by.get(decision_id) || []), x]);
  return d.results.map((x) => ({ ...x, votes: by.get(x.id) || [], state: stateOf(x, by.get(x.id) || [], at) }));
};
function fields(b, rule) {
  const title = text(b.title, TITLE).replace(/\s+/g, " "), body = text(b.body, BODY), t = typeof b.closes_at === "string" && /^\d{4}-\d{2}-\d{2}T/.test(b.closes_at) ? Date.parse(b.closes_at) : NaN;
  if (!title) throw new Fail(400, "Give the proposal a title.", "bad_title"); if (!body) throw new Fail(400, "Say what you propose, and why.", "bad_body");
  if (!Number.isFinite(t)) throw new Fail(400, "Pick a real date.", "bad_date");
  if (t < Date.now() + MIN_MS) throw new Fail(400, "Give people at least an hour to vote.", "too_soon");
  // This rule approves by silence, so nobody can hurry it through: a day, less one hour for the change of the clocks.
  if (rule === "unless" && t < Date.now() + UNLESS_MS) throw new Fail(400, "With this rule, give people at least a day to object.", "too_soon"); if (t > Date.now() + MAX_MS) throw new Fail(400, "Pick a day in the next 90 days.", "too_late");
  return { title, body, closes: new Date(t).toISOString() };
}
export async function decisions(db, m, rest, hid, me, mem, body) {
  let r;
  if (m === "GET" && rest === "/decisions") {
    const [list, set, lives] = await Promise.all([listOf(db, hid), db.prepare(`SELECT vote_rule FROM house_settings WHERE house_id = ?`).bind(hid).first(), db.prepare(`SELECT ${livesSql} AS yes`).bind(hid, me.id).first()]);
    return json({ decisions: list, rule: (set && set.vote_rule) || "more_yes", may_vote: mem.role !== "viewer" && !!lives.yes });
  }
  if (m === "POST" && rest === "/decisions") {
    const set = await db.prepare(`SELECT vote_rule FROM house_settings WHERE house_id = ?`).bind(hid).first(), rule = (set && set.vote_rule) || "more_yes", f = fields(await body(), rule), did = id("d");
    const n = await db.prepare(`SELECT COALESCE(SUM(withdrawn_at IS NULL AND closes_at > ?), 0) AS open, COALESCE(SUM(created_at > ?), 0) AS today FROM decisions WHERE house_id = ? AND author_id = ?`).bind(now(), new Date(Date.now() - 86400000).toISOString(), hid, me.id).first();
    if (n.open >= 10) throw new Fail(400, "You have 10 open proposals. Wait until one closes.", "too_many"); if (n.today >= 10) throw new Fail(400, "That is 10 proposals in a day. Go on tomorrow.", "too_many");
    await db.prepare(`INSERT INTO decisions (id, house_id, author_id, title, body, rule, closes_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(did, hid, me.id, f.title, f.body, rule, f.closes, now()).run();
    return json({ ok: true, id: did });
  }
  if (!(r = rest.match(/^\/decisions\/(d_[a-f0-9]{24})(\/vote|\/withdraw)?$/))) return null;
  const d = await db.prepare(`SELECT id, author_id, rule, closes_at, withdrawn_at, edits FROM decisions WHERE id = ? AND house_id = ?`).bind(r[1], hid).first(); if (!d) throw new Fail(404, "That proposal is gone.", "not_found");
  const over = () => new Fail(409, "This vote is closed.", "closed"), mine = () => { if (d.author_id !== me.id) throw new Fail(403, "Only the person who wrote it can do that.", "not_yours"); };
  // Each write asks again, in the same step, for all that it needs: open, not withdrawn, no vote yet, still lives here.
  const open = `withdrawn_at IS NULL AND closes_at > ?`;
  if (m === "POST" && r[2] === "/vote") {
    // edits: the version of the text that this person had on the page. Another one: no vote, and the page loads again.
    const { choice: c, edits } = await body(); if (!CHOICES.includes(c) || !Number.isSafeInteger(edits)) throw new Fail(400, "Pick Yes, No or No opinion.", "bad_choice"); const t = now();
    const u = await db.prepare(`INSERT INTO votes (decision_id, house_id, user_id, choice, voted_at) SELECT d.id, d.house_id, ?, ?, ? FROM decisions d WHERE d.id = ? AND d.house_id = ? AND d.edits = ? AND ${open} AND ${livesSql} ON CONFLICT (decision_id, user_id) DO UPDATE SET choice = excluded.choice, voted_at = excluded.voted_at`).bind(me.id, c, t, d.id, hid, edits, t, hid, me.id).run();
    if (u.meta.changes !== 1) { if (d.withdrawn_at || d.closes_at <= t) throw over(); const is = await db.prepare(`SELECT edits FROM decisions WHERE id = ?`).bind(d.id).first(); if (is && is.edits !== edits) throw new Fail(409, "The text changed. Read it again, then vote.", "changed"); throw new Fail(403, "Only the people who live in the house vote.", "no_vote"); }
    return json({ ok: true });
  }
  if (m === "POST" && r[2] === "/withdraw") { mine(); const t = now(), u = await db.prepare(`UPDATE decisions SET withdrawn_at = ? WHERE id = ? AND ${open}`).bind(t, d.id, t).run(); if (u.meta.changes !== 1) throw over(); return json({ ok: true }); }
  if (m === "POST" && !r[2]) {
    mine(); const f = fields(await body(), d.rule), t = now(), u = await db.prepare(`UPDATE decisions SET title = ?, body = ?, closes_at = ?, edits = edits + 1 WHERE id = ? AND ${open} AND NOT EXISTS (SELECT 1 FROM votes v WHERE v.decision_id = decisions.id)`).bind(f.title, f.body, f.closes, d.id, t).run();
    if (u.meta.changes !== 1) { if (d.withdrawn_at || d.closes_at <= t) throw over(); throw new Fail(409, "Someone voted already, so the text stays as it is. You can withdraw it.", "has_votes"); } return json({ ok: true });
  }
  return null;
}
