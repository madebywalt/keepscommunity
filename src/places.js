// What a person holds in a house, and what goes back when a place ends. Used by the house routes and by the Keeps Watch sign-in.
import { now } from "./util.js";
// Investor only: the Investor tag and no stay tag.
export const investorSql = (h, u) => `(EXISTS (SELECT 1 FROM member_tags g WHERE g.house_id = ${h} AND g.user_id = ${u} AND g.tag = 'investor') AND NOT EXISTS (SELECT 1 FROM member_tags g WHERE g.house_id = ${h} AND g.user_id = ${u} AND g.tag <> 'investor'))`;
// True for a person with no place that can hold things: not staff (look-only does not count), and not a resident (investor only does not count).
// Takes the house and the person, twice.
export const NO_PLACE = `NOT EXISTS (SELECT 1 FROM staff s WHERE s.house_id = ? AND s.user_id = ? AND s.kw_role <> 'viewer') AND NOT EXISTS (SELECT 1 FROM members m WHERE m.house_id = ? AND m.user_id = ? AND NOT ${investorSql("m.house_id", "m.user_id")})`;
// Gives back what a person holds in a house: open tasks go to no owner, future bookings are deleted. Days away go too, for everyone who does not
// live there now (src/away.js).
// A writer who can't come back to a story can't take back the yes to the public page, so that yes ends; the story stays in the house. The rest does nothing for a person who still
// has a place that can hold them: staff who are not look-only, or a resident who is not investor only. One person can be both.
export const release = (db, hid, uid) => { const LEFT = `NOT EXISTS (SELECT 1 FROM members m WHERE m.house_id = ? AND m.user_id = ? AND NOT ${investorSql("m.house_id", "m.user_id")})`, future = new Date().toISOString().slice(0, 10), out = NO_PLACE, who = [hid, uid, hid, uid]; return [
  db.prepare(`UPDATE tasks SET owner_id = NULL WHERE house_id = ? AND owner_id = ? AND done_at IS NULL AND ${out}`).bind(hid, uid, ...who),
  db.prepare(`DELETE FROM booking_units WHERE booking_id IN (SELECT id FROM bookings WHERE house_id = ? AND user_id = ? AND start_at >= ?) AND ${out}`).bind(hid, uid, future, ...who),
  db.prepare(`DELETE FROM bookings WHERE house_id = ? AND user_id = ? AND start_at >= ? AND ${out}`).bind(hid, uid, future, ...who),
  db.prepare(`DELETE FROM away WHERE house_id = ? AND user_id = ? AND NOT EXISTS (SELECT 1 FROM members m WHERE m.house_id = ? AND m.user_id = ? AND NOT ${investorSql("m.house_id", "m.user_id")})`).bind(hid, uid, hid, uid),
  // How they get paid goes with them; a guest who booked then asks the people who run the house.
  db.prepare(`DELETE FROM pay_ways WHERE house_id = ? AND owner = ? AND ${LEFT}`).bind(hid, uid, hid, uid), db.prepare(`DELETE FROM pay_codes WHERE house_id = ? AND owner = ? AND ${LEFT}`).bind(hid, uid, hid, uid),
  // Open links and questions for the room of a person who left end, and those that they made as a housemate. A guest who booked already stays booked: the people who run the house see it, and decide.
  db.prepare(`UPDATE stays SET state = 'stopped', token = NULL, ends_at = ? WHERE house_id = ? AND (user_id = ? OR (made_by = ? AND via <> 'run')) AND state IN ('asked', 'open') AND ${LEFT}`).bind(now(), hid, uid, uid, hid, uid),
  db.prepare(`UPDATE stays SET about = NULL WHERE house_id = ? AND (user_id = ? OR made_by = ?) AND about IS NOT NULL AND ${LEFT}`).bind(hid, uid, uid, hid, uid),
  db.prepare(`UPDATE stories SET public_ok = 0 WHERE house_id = ? AND author_id = ? AND ${out}`).bind(hid, uid, ...who)]; };
// An open invite: not used, not ended, and sent in the last 14 days.
export const INVITE_DAYS = 14;
export const openInvite = (t = "") => `${t}accepted_at IS NULL AND ${t}revoked_at IS NULL AND ${t}created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${INVITE_DAYS} days')`;
// Open invites end when the admin who sent them is removed or stops being an admin.
export const endInvites = (db, hid, uid) => db.prepare(`UPDATE invites SET revoked_at = ? WHERE house_id = ? AND created_by = ? AND accepted_at IS NULL AND revoked_at IS NULL`).bind(now(), hid, uid);
// The booking links that they made as an admin end too, for the same reasons. The links that they made as a housemate stay.
export const endLinks = (db, hid, uid) => db.prepare(`UPDATE stays SET state = 'stopped', token = NULL, ends_at = ? WHERE house_id = ? AND made_by = ? AND via = 'run' AND state IN ('asked', 'open')`).bind(now(), hid, uid);
