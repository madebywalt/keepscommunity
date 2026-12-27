// After a plan ends (billing 'stopped'): on day 60 an email to the owner, and on day 90, or 30 days after that email if that is later, the data of
// the house is deleted. Off unless DELETE_ENDED is "on" and houses cost money here. Off: no email, no delete, no date on any page.
// Only a house with a bill counts, so never a house that has no plan. While Keeps Watch has the company suspended the owner can't pay, so then
// nothing goes out or away, and the owner gets a new email with a new date afterwards. The same after any time in which this was off or a payment
// could not reach us. Before each email and each delete we ask Keeps Watch about the company and its payment; no clear answer: we wait. The hourly run calls endings().
import { now, logError } from "./util.js";
import { sendMail } from "./mail.js";
import { payOn, payLink } from "./signup.js";
import { askCompany } from "./keepswatch.js";

const DAY = 86400000, NOTICE = 60, KEEP = 90, WARN = 30, AT_ONCE = 20, iso = (t) => new Date(t).toISOString();
export const deleting = (env) => env.DELETE_ENDED === "on" && payOn(env); // payOn: the door for payment messages is open
const free = `NOT EXISTS (SELECT 1 FROM companies c WHERE c.company_id = h.kw_company AND c.state = 'suspended')`;
// The run is at noon UTC of the day or later: by then that day has begun everywhere on earth.
const NOON = "T12:00:00.000Z", dayFor = (t) => { const d = iso(t).slice(0, 10); return d + NOON < iso(t) ? iso(t + DAY).slice(0, 10) : d; };
export const longDay = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });

// The words change only together with the Terms and the Privacy page.
export const endMail = ({ house, ended, day, pay, app }) => ({ subject: `We'll delete ${house}'s data on ${longDay(day)}`, text: `The plan for ${house} on Keeps Community ended on ${longDay(ended)}. We keep a house's data for ${KEEP} days after its plan ends, so we'll delete it on ${longDay(day)}.

To keep the house, pay before that day. The house opens again, and nothing is lost:
${pay}

To save a copy, sign in and press "Download house data":
${app}

On ${longDay(day)} we delete the house's posts, tasks, bookings, rooms, rules and list of people. After that, nobody can open the house. Everyone keeps their own account.

Questions? Write to hello@keepscommunity.com.` });

// The day, for the pages of a stopped house, or null.
export async function closingDay(env, hid) { if (!deleting(env)) return null; const b = await env.DB.prepare(`SELECT delete_on FROM billing WHERE house_id = ? AND status = 'stopped' AND notice_at IS NOT NULL AND unclear_at IS NULL`).bind(hid).first(); return b ? b.delete_on : null; }

const RESET = `notice_at = NULL, delete_on = NULL, tried_at = NULL, told = NULL`;
const MAIL_DUE = `b.status = 'stopped' AND b.unclear_at IS NULL AND b.stopped_at <= ? AND b.notice_at IS NULL`, mailDue = (t) => [iso(t - NOTICE * DAY)];
const DELETE_DUE = `b.status = 'stopped' AND b.unclear_at IS NULL AND b.stopped_at <= ? AND b.notice_at <= ? AND b.delete_on || '${NOON}' <= ? AND ${free}`, deleteDue = (t) => [iso(t - KEEP * DAY), iso(t - WARN * DAY), iso(t)];
export async function endings(env, t = Date.now()) {
  const db = env.DB, from = `FROM billing b JOIN houses h ON h.id = b.house_id WHERE`;
  // Only "ended" with a day lets us go on. Suspended, or a plan that runs: the old email does not count any more. A later end than the one we know (a
  // payment message was lost between two ends): the count starts from that day, and a new email comes first.
  const mayGo = async (b) => {
    const s = await askCompany(env, b.kw_company), reset = () => db.prepare(`UPDATE billing SET ${RESET} WHERE house_id = ?`).bind(b.house_id).run(); if (!s) return false;
    if (s.state === "suspended" || s.plan === "active" || s.plan === "retrying") { await reset(); return false; }
    if (s.state !== "active" || s.plan !== "ended" || !s.ended) return false; if (s.ended <= b.stopped_at) return true;
    await db.prepare(`UPDATE billing SET stopped_at = ?, ${RESET} WHERE house_id = ? AND status = 'stopped' AND stopped_at < ?`).bind(s.ended, b.house_id, s.ended).run(); return false; };
  try {
    await db.prepare(`UPDATE billing SET stopped_at = ? WHERE status = 'stopped' AND stopped_at IS NULL`).bind(iso(t)).run(); // stopped before this part existed: the count starts now
    if (!deleting(env)) { // An old day does not count any more: when this goes on again, a new email and 30 new days come first. The log says only how many.
      await db.prepare(`UPDATE billing SET ${RESET} WHERE notice_at IS NOT NULL OR tried_at IS NOT NULL OR told IS NOT NULL`).run(); const n = (days) => db.prepare(`SELECT COUNT(*) AS n ${from} b.status = 'stopped' AND b.stopped_at <= ?`).bind(iso(t - days * DAY)).first(), [m, d] = [await n(NOTICE), await n(KEEP)];
      if (m.n) logError(`ended houses, setting off: ${m.n} past day ${NOTICE}, ${d.n} of them past day ${KEEP}`); return; }
    await db.prepare(`UPDATE billing SET ${RESET} WHERE (notice_at IS NOT NULL OR told IS NOT NULL) AND EXISTS (SELECT 1 FROM houses h WHERE h.id = billing.house_id AND NOT ${free})`).run();
    // By chance, not in order, so that houses which have to wait can't keep the others out. Every house that has a day is asked about each time, so that a suspension between the email and the day is seen. deleteHouse checks all rules again.
    for (const b of (await db.prepare(`SELECT b.house_id, b.delete_on, b.stopped_at, h.kw_company ${from} b.status = 'stopped' AND b.notice_at IS NOT NULL AND b.unclear_at IS NULL ORDER BY random() LIMIT ${AT_ONCE}`).all()).results) if ((await mayGo(b)) && b.delete_on + NOON <= iso(t)) await deleteHouse(env, b.house_id, t).catch((e) => logError("ended house not deleted", e));
    for (const b of (await db.prepare(`SELECT b.house_id, b.seq, b.stopped_at, b.pay_url, b.told, h.name, h.address, h.kw_company ${from} ${MAIL_DUE} AND (b.tried_at IS NULL OR b.tried_at <= ?) ORDER BY random() LIMIT ${AT_ONCE}`).bind(...mailDue(t), iso(t - 0.9 * DAY)).all()).results) if (await mayGo(b)) await notice(env, b, t).catch((e) => logError("end of plan email not sent", e));
  } catch (e) { logError("ended houses not looked at", e); }
}
// One try a day. Every owner must get it well; without an owner in our list there is no email, and so no delete.
async function notice(env, b, t) {
  const db = env.DB, claim = await db.prepare(`UPDATE billing SET tried_at = ? WHERE house_id = ? AND seq = ? AND status = 'stopped' AND notice_at IS NULL AND (tried_at IS NULL OR tried_at <= ?)`).bind(iso(t), b.house_id, b.seq, iso(t - 0.9 * DAY)).run(); if (claim.meta.changes !== 1) return;
  const { results: owners } = await db.prepare(`SELECT u.id, u.email FROM staff s JOIN users u ON u.id = s.user_id WHERE s.house_id = ? AND s.kw_role = 'owner' AND s.kw_company = ?`).bind(b.house_id, b.kw_company).all();
  const day = dayFor(Math.max(Date.parse(b.stopped_at) + KEEP * DAY, t + WARN * DAY)), pay = payLink(env, b.pay_url, b.kw_company); if (!owners.length || !pay) return logError("end of plan email has no owner or no pay page");
  const mail = endMail({ house: b.name.replace(/\s+/g, " "), ended: b.stopped_at.slice(0, 10), day, pay, app: `https://${b.address && env.HOUSE_BASE ? `${b.address}.${env.HOUSE_BASE}` : env.APP_HOST}/` }); let told; try { told = new Set(JSON.parse(b.told || "[]")); } catch { told = new Set(); }
  // Only owners who did not get it yet. One who got it a day earlier read an earlier day than the last one, never a later one.
  for (const o of owners) if (!told.has(o.id) && (await sendMail(env, { to: o.email, ...mail }).catch(() => ({ sent: false }))).sent) { told.add(o.id); await db.prepare(`UPDATE billing SET told = ? WHERE house_id = ? AND seq = ? AND status = 'stopped'`).bind(JSON.stringify([...told]), b.house_id, b.seq).run(); }
  const all = owners.every((o) => told.has(o.id));
  // A payment that came in while the email went out has another number or state: then no day is set.
  if (all) await db.prepare(`UPDATE billing SET notice_at = ?, delete_on = ? WHERE house_id = ? AND seq = ? AND status = 'stopped' AND notice_at IS NULL`).bind(iso(t), day, b.house_id, b.seq).run(); else logError("end of plan email not sent well");
}
// One transaction. The first line checks every rule again and leaves its mark, with the time of this run; without that mark the other lines delete nothing. All rows go by the
// id of this one house. Accounts (users, identities) and sessions of app. and my. stay: the person may have another house.
export async function deleteHouse(env, hid, t = Date.now()) {
  if (!deleting(env)) return false; const db = env.DB, b = await db.prepare(`SELECT b.request_id, h.kw_company FROM billing b JOIN houses h ON h.id = b.house_id WHERE b.house_id = ?`).bind(hid).first(); if (!b) return false;
  const run = now(), marked = `EXISTS (SELECT 1 FROM deleted_houses d WHERE d.request_id = ? AND d.deleted_at = ?)`, q = (sql, ...a) => db.prepare(`${sql} AND ${marked}`).bind(...a, b.request_id, run);
  await db.batch([db.prepare(`INSERT INTO deleted_houses (request_id, deleted_at) SELECT b.request_id, ? FROM billing b JOIN houses h ON h.id = b.house_id WHERE b.house_id = ? AND ${DELETE_DUE}`).bind(run, hid, ...deleteDue(t)),
    q(`DELETE FROM pay_ways WHERE house_id = ?`, hid), q(`DELETE FROM pay_codes WHERE house_id = ?`, hid), q(`DELETE FROM stay_codes WHERE house_id = ?`, hid), q(`DELETE FROM stay_nights WHERE house_id = ?`, hid), q(`DELETE FROM reads WHERE post_id IN (SELECT id FROM posts WHERE house_id = ?)`, hid), q(`DELETE FROM booking_units WHERE booking_id IN (SELECT id FROM bookings WHERE house_id = ?)`, hid),
    ...["story_photos", "stories", "news_pages", "shopping", "basics", "away", "votes", "decisions", "replies", "posts", "bookings", "stays", "bookables", "notes", "tasks", "invites", "member_tags", "members", "staff", "rooms", "house_settings", "house_logos", "sessions", "billing"].map((x) => q(`DELETE FROM ${x} WHERE house_id = ?`, hid)),
    q(`DELETE FROM limits WHERE (k = ? OR substr(k, 1, length(?)) = ? OR substr(k, 1, length(?)) = ? OR substr(k, 1, length(?)) = ?)`, "inv:" + hid, `invto:${hid}:`, `invto:${hid}:`, `stay:${hid}:`, `stay:${hid}:`, `pay:${hid}:`, `pay:${hid}:`), q(`DELETE FROM houses WHERE id = ?`, hid), q(`DELETE FROM companies WHERE company_id = ? AND NOT EXISTS (SELECT 1 FROM houses h WHERE h.kw_company = companies.company_id)`, b.kw_company)]);
  return !(await db.prepare(`SELECT 1 FROM houses WHERE id = ?`).bind(hid).first());
}
