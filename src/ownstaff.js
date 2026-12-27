// Sign-in on app. for a house that runs this app itself: without Keeps Watch, with our own emailed code. It is on only while KEEPS_WATCH is not "on"
// AND the secret OWNER_EMAILS names at least one owner. With Keeps Watch on, nothing in this file runs, and with neither app. stays closed.
// - Who gets in: the owners in OWNER_EMAILS, and the people in own_staff (Settings, Team). Anyone else gets the same answer and no code.
// - The role is read again on every request, so a person who is taken off the list is out at once.
// - A code for app. never works on my., and a code of my. never works here: the side is in the hash of the code.
// - One install is one house. It starts at the first sign-in of an owner. Its rows look like those of Keeps Watch, with the company "c_own", so that
//   all the walls in worker.js work the same for both.
import { now, rand, id, json, text, cleanEmail, logError, Fail } from "./util.js";
import { startCode, checkCode, userFor, makeSession, under } from "./signin.js";
import { release, endInvites, endLinks } from "./places.js";
import { sendMail } from "./mail.js";

export const OWN = "c_own"; const PRE = "own_", ROLES = { owner: "admin", admin: "admin", staff: "member", viewer: "member" }, ADDS = 50;
// "Jo <jo@example.com>" counts as jo@example.com.
export const owners = (env) => [...new Set(String(env.OWNER_EMAILS || "").replace(/[<>"]/g, " ").split(/[\s,;]+/).map(cleanEmail).filter(Boolean))];
export const ownOn = (env) => env.KEEPS_WATCH !== "on" && owners(env).length > 0;
export const isOwn = (sid) => String(sid || "").startsWith(PRE);
// The table is asked for an owner too, so the time does not show who is an owner.
const roleOf = async (env, email) => { const r = await env.DB.prepare(`SELECT role FROM own_staff WHERE email = ?`).bind(email).first(); return owners(env).includes(email) ? "owner" : (r || {}).role || null; };
const FLOOR = 700, wait = (ms) => new Promise((r) => setTimeout(r, ms)); // a wrong code never answers faster, so its time shows nothing

export const ownStart = (env, url, email, ip, ctx) => startCode(env, url, email, ip, ctx, { may: async (db, e) => !!(await roleOf(env, e)), side: "app" });
export async function ownFinish(env, b, ip) {
  const db = env.DB, t = Date.now(), email = await checkCode(env, b, ip, "app").catch(async (e) => { await wait((env.FLOOR_MS ?? FLOOR) - (Date.now() - t)); throw e; }), role = await roleOf(env, email); if (!role) throw new Fail(403, "This account can't open a house here. Ask the house owner to add you.", "no_house");
  const user = await userFor(db, "email", email, email); let h = await db.prepare(`SELECT id FROM houses WHERE kw_company = ?`).bind(OWN).first();
  if (!h && role !== "owner") throw new Fail(403, "The house isn't set up yet. Its owner signs in first.", "not_set_up");
  if (!h) { // the database allows one started house for a company, so two first sign-ins at once make one house
    await db.prepare(`INSERT INTO houses (id, name, created_by, created_at, kw_company, kw_started) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING`).bind(id("h"), text(env.HOUSE_NAME, 80) || "Our house", user.id, now(), OWN).run();
    h = await db.prepare(`SELECT id FROM houses WHERE kw_company = ?`).bind(OWN).first(); }
  await place(db, h.id, user.id, role);
  const s = await makeSession(db, user.id, "app", { kw_session_id: PRE + rand(12), kw_companies: JSON.stringify([OWN]), kw_checked_at: now() });
  return json({ ok: true }, 200, { "set-cookie": s.cookie });
}
// Their row on the staff list, with what ends when the role goes down. An owner has no row on the team list: taken out of OWNER_EMAILS, they are out.
async function place(db, hid, uid, role) {
  await db.batch([db.prepare(`INSERT INTO staff (house_id, user_id, role, joined_at, kw_role, kw_company) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (house_id, user_id) DO UPDATE SET role = excluded.role, kw_role = excluded.kw_role, kw_company = excluded.kw_company`).bind(hid, uid, ROLES[role], now(), role, OWN),
    ...(role === "owner" ? [db.prepare(`DELETE FROM own_staff WHERE email = (SELECT email FROM users WHERE id = ?)`).bind(uid)] : []), ...(ROLES[role] === "admin" ? [] : [endInvites(db, hid, uid), endLinks(db, hid, uid)]), ...(role === "viewer" ? release(db, hid, uid) : [])]);
}
const clear = (db, hid, uid) => db.batch([db.prepare(`DELETE FROM staff WHERE house_id = ? AND user_id = ? AND kw_company = ?`).bind(hid, uid, OWN), db.prepare(`DELETE FROM sessions WHERE user_id = ? AND side = 'app'`).bind(uid), endInvites(db, hid, uid), endLinks(db, hid, uid), ...release(db, hid, uid)]);

// On every request of an own session: is this person still on the list, and with which role?
export async function ownCheck(env, me) {
  const db = env.DB, role = ownOn(env) ? await roleOf(env, me.email) : null, at = await db.prepare(`SELECT s.house_id, s.kw_role FROM staff s JOIN houses h ON h.id = s.house_id WHERE s.user_id = ? AND s.kw_company = ? AND h.kw_company = ?`).bind(me.id, OWN, OWN).first();
  if (!role) { if (ownOn(env) && at) await clear(db, at.house_id, me.id); else await db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(me.token_hash).run(); return null; }
  if (at && at.kw_role !== role) await place(db, at.house_id, me.id, role);
  return { ...me, kw: new Set([OWN]) };
}
// Every hour: the same for the people who do not come back, so a removed owner is not the person whom guests pay.
export async function ownSweep(env) {
  if (!ownOn(env)) return; const db = env.DB; for (const e of owners(env)) await db.prepare(`DELETE FROM own_staff WHERE email = ?`).bind(e).run();
  const { results } = await db.prepare(`SELECT s.house_id, s.user_id, s.kw_role, u.email, o.role FROM staff s JOIN users u ON u.id = s.user_id LEFT JOIN own_staff o ON o.email = u.email WHERE s.kw_company = ?`).bind(OWN).all();
  for (const s of results) { const role = owners(env).includes(s.email) ? "owner" : s.role; if (!role) await clear(db, s.house_id, s.user_id); else if (role !== s.kw_role) await place(db, s.house_id, s.user_id, role); }
}
// The person who sent an invite, or set the way to be paid, is still an owner or admin.
export async function ownLeads(env, uid) { const u = await env.DB.prepare(`SELECT email FROM users WHERE id = ?`).bind(uid).first(), r = u && (await roleOf(env, u.email)); return r === "owner" || r === "admin"; }

// Settings, Team: GET the list; POST { email, role } adds a person or changes the role; POST { email, remove: true } takes them off. For the owner and
// the admins; only an owner adds, changes or removes an admin. An owner is changed only in OWNER_EMAILS.
export async function team(env, m, rest, hid, me, mem, body, appUrl) {
  if (rest !== "/team") return null; if (!ownOn(env)) throw new Fail(404, "Not found.", "not_found");
  if (mem.role !== "admin") throw new Fail(403, "Only a house admin can do that.", "not_admin"); const db = env.DB;
  if (m === "GET") { const { results } = await db.prepare(`SELECT o.email, o.role, u.id, u.name, (SELECT 1 FROM staff s WHERE s.house_id = ? AND s.user_id = u.id) AS here FROM own_staff o LEFT JOIN users u ON u.email = o.email ORDER BY o.email`).bind(hid).all(); return json({ owners: owners(env), team: results.filter((x) => !owners(env).includes(x.email)).map((x) => ({ email: x.email, role: x.role, name: x.name || "", joined: !!x.here })) }); }
  if (m === "POST") {
    const b = await body(), email = cleanEmail(b.email), had = email && (await db.prepare(`SELECT role FROM own_staff WHERE email = ?`).bind(email).first()), own = mem.kw_role === "owner"; if (!email) throw new Fail(400, "Enter an email address.", "bad_email");
    if (owners(env).includes(email)) throw new Fail(400, "This person is an owner. Owners are in the setting OWNER_EMAILS.", "owner"); if (!b.remove && !["admin", "staff", "viewer"].includes(b.role)) throw new Fail(400, "Pick a role.", "bad_role");
    if (!own && (b.role === "admin" || (had && had.role === "admin"))) throw new Fail(403, "Only an owner can add, change or remove an admin.", "owner_only");
    const u = await db.prepare(`SELECT u.id FROM users u JOIN staff s ON s.user_id = u.id AND s.house_id = ? AND s.kw_company = ? WHERE u.email = ?`).bind(hid, OWN, email).first();
    if (b.remove) { if (!had) throw new Fail(404, "That person isn't on the team.", "not_found"); await db.prepare(`DELETE FROM own_staff WHERE email = ?`).bind(email).run(); if (u) await clear(db, hid, u.id); return json({ ok: true }); }
    if (!had && !(await under(db, "team:" + hid, ADDS, now().slice(0, 10)))) throw new Fail(429, "That's 50 new people today. Add more tomorrow.", "limit");
    await db.prepare(`INSERT INTO own_staff (email, role, added_by, added_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO UPDATE SET role = excluded.role`).bind(email, b.role, me.id, now()).run(); if (u) await place(db, hid, u.id, b.role);
    if (had) return json({ ok: true });
    const mail = await sendMail(env, { to: email, subject: `You're on the team of ${mem.name}`, text: `${me.name || "The owner"} added you to the people who run ${mem.name} on Keeps Community.\n\nSign in with this email address: ${appUrl}\n\nDidn't expect this? You can ignore this email.` }).catch((e) => { logError("team email not sent", e); return { sent: false }; });
    return json({ ok: true, sent: mail.sent }); }
  return null;
}

// The links to the Terms and the Privacy page, and the address for questions. A house that runs the app itself has its own, or none.
const KEEPS = { terms: "https://keepscommunity.com/terms", privacy: "https://keepscommunity.com/privacy", contact: "hello@keepscommunity.com" };
const web = (v) => { try { const u = new URL(String(v || "")); return u.protocol === "https:" ? u.href : ""; } catch { return ""; } };
export const legal = (env) => (ownOn(env) ? { terms: web(env.TERMS_URL), privacy: web(env.PRIVACY_URL), contact: cleanEmail(env.CONTACT_EMAIL) } : KEEPS);
