// The guide for a new house: three steps on Home, for the owner and the house admins only. What is done comes from the house itself; only a skip,
// "Hide this" and the end are kept, as words in house_settings.setup. No personal data. Called from house() in worker.js, after the wall.
import { now, json, Fail } from "./util.js";
import { openInvite } from "./places.js";
export const STEPS = ["rooms", "invite", "book"];
const put = (db, hid, word) => db.prepare(`INSERT INTO house_settings (house_id, setup, updated_at) VALUES (?, ?, ?) ON CONFLICT (house_id) DO UPDATE SET setup = CASE WHEN setup = 'end' OR excluded.setup = 'end' THEN 'end' WHEN instr(',' || setup || ',', ',' || excluded.setup || ',') > 0 THEN setup ELSE trim(setup || ',' || excluded.setup, ',') END`).bind(hid, word, now());
// null: no guide. A person who runs the house and also lives in it is not "the first person": the invite step counts housemates.
export async function setupOf(db, hid, words) {
  const w = String(words || "").split(","); if (w.includes("end")) return null;
  const staff = `(SELECT u.email FROM staff s JOIN users u ON u.id = s.user_id WHERE s.house_id = ?1)`, x = await db.prepare(`SELECT EXISTS (SELECT 1 FROM rooms WHERE house_id = ?1) AS rooms, EXISTS (SELECT 1 FROM bookables WHERE house_id = ?1 AND mode = 'night' AND removed_at IS NULL) AS guest,
    (EXISTS (SELECT 1 FROM members m JOIN users u ON u.id = m.user_id WHERE m.house_id = ?1 AND u.email NOT IN ${staff}) OR EXISTS (SELECT 1 FROM invites WHERE house_id = ?1 AND ${openInvite()} AND email NOT IN ${staff})) AS invite,
    EXISTS (SELECT 1 FROM bookings k JOIN bookables b ON b.id = k.bookable_id WHERE k.house_id = ?1 AND b.mode = 'night') AS book`).bind(hid).first();
  const done = { rooms: !!x.rooms && (!!x.guest || w.includes("book")), invite: !!x.invite, book: !!x.book }, steps = Object.fromEntries(STEPS.map((k) => [k, done[k] ? "done" : w.includes(k) ? "skipped" : "open"]));
  if (STEPS.every((k) => steps[k] !== "open")) { await put(db, hid, "end").run(); return null; } return { steps, hidden: w.includes("hide") };
}
export async function setup(db, m, rest, hid, body) {
  if (!(m === "POST" && rest === "/setup")) return null; const b = await body();
  if (b.skip !== undefined) { if (!STEPS.includes(b.skip)) throw new Fail(400, "Pick one of the steps.", "bad_step"); await put(db, hid, b.skip).run(); return json({ ok: true }); }
  if (typeof b.hide !== "boolean") throw new Fail(400, "Nothing to save.", "empty"); if (b.hide) await put(db, hid, "hide").run(); else await db.prepare(`UPDATE house_settings SET setup = trim(replace(',' || setup || ',', ',hide,', ','), ',') WHERE house_id = ?`).bind(hid).run(); return json({ ok: true });
}
