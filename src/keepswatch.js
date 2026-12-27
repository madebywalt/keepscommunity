// Staff access through Keeps Watch. Off unless KEEPS_WATCH is "on" and the three KW_ values are set. Fails closed everywhere.
// Owners invite staff in Keeps Watch, and this app keeps no staff list of its own: the staff table only remembers what Keeps Watch last said.
// It is the only way in on app. Residents stay outside it and use the emailed code on my.
// A pass opens only the houses whose own company is in the answer's `companies` (Keeps Watch lists only companies where the person has this app).
import { now, json, id, text, rand, safeEqual, logError, Fail, SEC } from "./util.js";
import { userFor, makeSession, under, netOf } from "./signin.js";
import { release, endInvites, endLinks } from "./places.js";
import { paid } from "./signup.js";
import { onFront } from "./address.js";
import { ownOn, isOwn, ownCheck, ownLeads } from "./ownstaff.js";

// Keeps Watch role -> house role. Anything else is refused. A viewer looks at the pages that staff see and changes nothing (lookOnly in worker.js).
const ROLES = { owner: "admin", admin: "admin", staff: "member", viewer: "member" };
const HOURS = 12, CHECK_MS = 60e3, ASK_MS = 8e3, PER_IP = 60;
const DOWN = () => new Fail(503, "Keeps Watch didn't answer. Try again.", "kw_down");
// What the sign-in page needs to show the Keeps Watch button. Nothing when it is off.
export const kwConfig = (env) => (kwOn(env) ? { watch: { api: env.KW_API.replace(/\/$/, ""), app: env.KW_APP_ID } } : {});
export const kwOn = (env) => env.KEEPS_WATCH === "on" && !!env.KW_API && !!env.KW_APP_ID && !!env.KW_APP_SECRET;
const call = (env, path, body) => (env.KW_FETCH || fetch)(env.KW_API.replace(/\/$/, "") + path, { method: "POST", signal: AbortSignal.timeout(5000),
  headers: { "content-type": "application/json", authorization: `Bearer ${env.KW_APP_ID}:${String(env.KW_APP_SECRET).trim()}` }, body: JSON.stringify(body) });
const str = (v) => (typeof v === "string" && v.trim() ? v : "");

// The companies in a redeem answer that can open something: a real id and a known role.
export function kwCompanies(out) {
  const map = new Map();
  for (const c of Array.isArray(out && out.companies) ? out.companies : []) if (c && /^c_[A-Za-z0-9_-]{1,60}$/.test(str(c.company_id)) && Object.hasOwn(ROLES, str(c.role)) && !map.has(c.company_id)) map.set(c.company_id, c.role);
  return map;
}
// What Keeps Watch says about companies, in a redeem and in a check: { c_...: { state: active or suspended, note } }. Only a clear answer is
// saved. No field, an unknown state or no answer: what we knew stays. The time of the question decides, so a late old answer covers nothing.
const COMPANY = /^c_[A-Za-z0-9_-]{1,60}$/;
// One setting, COMPANY_STATES. "on": saved and used. "save": saved, but nothing is paused, to look at real answers first. Anything else: nothing
// is saved and nothing is paused, also not from a row that is there already.
export const pausing = (env) => env.COMPANY_STATES === "on";
async function saveStates(env, out, asked) {
  if (!pausing(env) && env.COMPANY_STATES !== "save") return; const db = env.DB;
  const all = out && out.company_states, ok = all && typeof all === "object" && !Array.isArray(all) ? Object.entries(all).filter(([c, v]) => COMPANY.test(c) && v && (v.state === "active" || v.state === "suspended")) : [];
  if (ok.length) await db.batch(ok.map(([c, v]) => db.prepare(`INSERT INTO companies (company_id, state, note, asked_at) VALUES (?, ?, ?, ?) ON CONFLICT (company_id) DO UPDATE SET state = excluded.state, note = excluded.note, asked_at = excluded.asked_at WHERE excluded.asked_at >= companies.asked_at`)
    .bind(c, v.state, v.state === "suspended" ? text(str(v.note), 1000) || null : null, asked)));
}
const NO = () => new Fail(403, "This account can't open a house here. Ask the house owner to add you in Keeps Watch.", "kw_no_house");
const NO_HOUSE_YET = () => new Fail(403, "Your house isn't set up yet. If you see Create account, choose it and pick your company. If not, write to hello@keepscommunity.com.", "kw_not_set_up");

// Redeems one pass and starts the session. Shared by the button on the sign-in page and by Open on the Keeps Watch account page.
// at: { origin, house }, the address where the pass came in. house: null on app.; at <name>. the id of its house, or "" when there is none.
// With house addresses on, Keeps Watch hears that address and refuses a pass for another one. We check it too: the company of the address must be the
// company of the house here. The list of companies then holds only those of this address, so a place at another address is left alone.
async function admit(env, pass, ip, at) {
  try { return await enter(env, pass, ip, at); }
  catch (e) { if (at.house !== null && e instanceof Fail && (e.status === 401 || e.status === 403)) throw NO(); throw e; } // the same no at every address of a house, and where there is none
}
async function enter(env, pass, ip, at) {
  if (!(await under(env.DB, "k:" + netOf(ip), PER_IP))) throw new Fail(429, "Too many tries from this network. Wait an hour and try again.", "limit");
  let r, out; const asked = now(), own = !!env.HOUSE_BASE;
  try { r = await call(env, "/v1/pass/redeem", { pass, ...(own ? { at: at.origin } : {}) }); out = await r.json(); } catch { throw new Fail(502, "Keeps Watch didn't answer. Try again.", "kw_down"); }
  const p = (out && out.person) || {}, email = str(p.email).trim().toLowerCase(), sid = str(out && out.session_id);
  if (r.status === 403 && out && out.error === "no_app") throw new Fail(403, "Keeps Community isn't on for you yet. Ask an owner or admin of your company to give you Keeps Community.", "no_app");
  if (!r.ok || !str(p.id) || !email || !sid) throw new Fail(401, "That sign-in didn't work. Try again.", "kw_refused");
  // Without a clear list of companies nothing is known about this person's places: refuse, and take nothing away.
  if (!Array.isArray(out.companies) || !out.companies.every((c) => c && str(c.company_id))) throw new Fail(401, "That sign-in didn't work. Try again.", "kw_refused");
  const companies = kwCompanies(out), db = env.DB, ids = [...companies.keys()];
  if (own && at.house === null && out.for_company_id !== null) throw new Fail(401, "That sign-in didn't work. Try again.", "kw_refused"); // a pass for the address of a house, or no clear answer
  if (at.house !== null) { const h = own && at.house && str(out.for_company_id) ? await db.prepare(`SELECT kw_company FROM houses WHERE id = ? AND address IS NOT NULL`).bind(at.house).first() : null; if (!h || h.kw_company !== out.for_company_id || !companies.has(h.kw_company)) throw NO(); }
  await saveStates(env, out, asked);
  const here = (x) => (at.house !== null ? x.id === at.house : !own || x.own === null); // own: the address of a house of that company
  const mine = async () => (ids.length ? (await db.prepare(`SELECT h.id, h.kw_company, h.kw_started, (SELECT MAX(o.address) FROM houses o WHERE o.kw_company = h.kw_company) AS own FROM houses h WHERE h.kw_company IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results.filter(here) : []);
  let houses = await mine();
  // Keeps Watch just said which companies this person has. A place here that came from any other company ends now, with the invites sent from it.
  const linked = await db.prepare(`SELECT user_id FROM identities WHERE provider = 'keepswatch' AND subject = ?`).bind(p.id).first();
  if (linked) for (const x of (await db.prepare(`SELECT h.id, (SELECT MAX(o.address) FROM houses o WHERE o.kw_company = h.kw_company) AS own, s.house_id, s.kw_company, h.kw_company AS house_company FROM staff s JOIN houses h ON h.id = s.house_id WHERE s.user_id = ?`).bind(linked.user_id).all()).results.filter(here))
    if (!companies.has(x.kw_company) || x.house_company !== x.kw_company) await db.batch([db.prepare(`DELETE FROM staff WHERE house_id = ? AND user_id = ? AND kw_company = ?`).bind(x.house_id, linked.user_id, x.kw_company), endInvites(db, x.house_id, linked.user_id), endLinks(db, x.house_id, linked.user_id), ...release(db, x.house_id, linked.user_id)]);
  // Sign-up inside this app: Keeps Watch names the company it just made or used. Its owner gets a house for it, unless there is one already.
  // With payment on, only the shared sign-up service makes a house, after the payment (src/signup.js).
  const start = str(out.started_company_id), starts = at.house === null && !paid(env) && companies.get(start) === "owner" && !houses.some((h) => h.kw_company === start);
  if (!houses.length && !starts) throw [...companies.values()].includes("owner") ? NO_HOUSE_YET() : NO();
  // The first time by confirmed email, then by the Keeps Watch account number. An email that belongs to another account number is refused.
  const same = await db.prepare(`SELECT kw_account FROM users WHERE email = ?`).bind(email).first();
  if (!linked && same && same.kw_account && same.kw_account !== p.id) throw NO();
  const user = await userFor(db, "keepswatch", p.id, email);
  if (starts) { // The company and the started mark go in together, in one row; the database refuses the mark without a company.
    const name = text((out.companies.find((c) => c && c.company_id === start) || {}).company, 80) || "Your house";
    await db.prepare(`INSERT INTO houses (id, name, created_by, created_at, kw_company, kw_started) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING`).bind(id("h"), name, user.id, now(), start).run();
    houses = await mine(); }
  // A staff person whom an owner or admin raised here keeps that only while the earlier Keeps Watch session is still open. If it ended, they
  // may have been removed and added again, so they start without it. A lasting admin gets that role in Keeps Watch.
  const { results: before } = await db.prepare(`SELECT house_id, role, kw_role, kw_session, kw_company FROM staff WHERE user_id = ?`).bind(user.id).all(), role = {};
  for (const h of houses) { const kr = companies.get(h.kw_company), old = before.find((x) => x.house_id === h.id); role[h.id] = ROLES[kr];
    if (old && kr === "staff" && old.role === "admin" && old.kw_role === "staff" && old.kw_session && await kwOpen(env, old.kw_session)) role[h.id] = "admin"; }
  await db.batch([db.prepare(`UPDATE users SET kw_account = ?, name = CASE WHEN name = '' THEN ? ELSE name END WHERE id = ?`).bind(p.id, str(p.name).slice(0, 80), user.id),
    // Their place as a resident, if they have one, is another row (members) and does not change here.
    ...houses.map((h) => db.prepare(`INSERT INTO staff (house_id, user_id, role, joined_at, kw_role, kw_session, kw_company) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (house_id, user_id) DO UPDATE SET
        role = excluded.role, kw_role = excluded.kw_role, kw_session = excluded.kw_session, kw_company = excluded.kw_company`).bind(h.id, user.id, role[h.id], now(), companies.get(h.kw_company), sid, h.kw_company)),
    // The open invites of a person who is no longer an admin end. A sign-out and a new sign-in as an admin change nothing.
    ...houses.filter((h) => role[h.id] !== "admin").flatMap((h) => [endInvites(db, h.id, user.id), endLinks(db, h.id, user.id)]),
    // A person who was staff and is a viewer now can't finish a task or cancel a booking here any more, so those go back.
    ...houses.filter((h) => companies.get(h.kw_company) === "viewer").flatMap((h) => release(db, h.id, user.id))]);
  const s = await makeSession(db, user.id, "app", { hours: HOURS, kw_session_id: sid, kw_companies: JSON.stringify([...new Set(houses.map((h) => h.kw_company))]), kw_checked_at: now(), house_id: at.house });
  return { cookie: s.cookie, start: houses.length > 1 ? "/#/pick" : "/" };
}
export async function kwSignIn(env, body, ip, at) {
  if (!kwOn(env)) throw new Fail(404, "Not found.", "not_found");
  if (typeof body.pass !== "string" || !body.pass) throw new Fail(400, "That sign-in didn't work. Try again.", "kw_refused");
  const a = await admit(env, body.pass, ip, at);
  return json({ ok: true, start: a.start }, 200, { "set-cookie": a.cookie });
}

// ---- One sign-in across the Keeps apps. On app. and at <name>. of a house; my. and my-<name>. never send anyone to
// Keeps Watch. At <name>. the way there names that address (&at=), so the person comes back to it.
//   GET  /keepswatch/hop    our page sends a signed-out person here. Signed in at Keeps Watch: they come back through the door with a pass.
//   POST /keepswatch/open   the door. From the Open button (pass), or from a hop or our sign-in card (pass and state). The only route that
//                           takes a post from another site, and only from that one. The pass and the body are never logged or put in an address.
//   GET  /keepswatch/open   "nobody is signed in there": our sign-in page, and no new hop for 10 seconds.
// The address comes from KW_API alone: the live app takes a form only from the live Keeps Watch, the test copy only from the demo.
export const kwOrigin = (env) => { try { const u = new URL(env.KW_API); return u.protocol === "https:" ? u.origin : null; } catch { return null; } };
// WAS: this browser opened app. not long ago (WAS_HOURS in the settings), so the one sign-in link leads there. It holds only a 1.
export const WAS = "__Host-kc_was"; const wasHours = (env) => (["12", "720"].includes(String(env.WAS_HOURS)) ? Number(env.WAS_HOURS) : 12); export const wasCookie = (age) => `${WAS}=${age ? 1 : ""}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const HOP = "__Host-kc_hop", NONE = "__Host-kc_none"; // no personal data in either
const hopCookie = (v, age) => `${HOP}=${v}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${age}`; // None: the form comes back from another site
export const noneCookie = (age) => `${NONE}=${age ? 1 : ""}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
export const cookieIn = (req, name) => { const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([a-f0-9]+)(?:;|$)`)); return m ? m[1] : ""; };
export const mayHop = (req, env) => kwOn(env) && !cookieIn(req, NONE);
export const go = (status, loc, cookies = []) => { const h = new Headers({ ...SEC, location: loc }); for (const c of cookies) h.append("set-cookie", c); return new Response(null, { status, headers: h }); };
// The value stays in this browser's cookie; Keeps Watch gets only its hash, and must give that back.
export async function stateOf(value) { const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); return btoa(String.fromCharCode(...d)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
export async function newState() { const v = rand(32); return { state: await stateOf(v), cookie: hopCookie(v, 600) }; }
export async function kwHop(req, env, signedIn, at) {
  const h = (k) => req.headers.get(k);
  if (!h("sec-fetch-mode") && !h("sec-fetch-dest")) return go(303, "/", [noneCookie(10)]); // an older browser: no hop, the form
  if (h("sec-fetch-mode") !== "navigate" || h("sec-fetch-dest") !== "document") return new Response("Not allowed.", { status: 403, headers: SEC });
  if (signedIn || !mayHop(req, env)) return go(303, "/");
  // Ask first, from here, without anybody's cookie: Keeps Watch answers 303 when our app is open there. Down, slow, or our app is not open there:
  // the person gets our form, never an error page on their side.
  const n = await newState(), to = `${env.KW_API.replace(/\/$/, "")}/go?app=${encodeURIComponent(env.KW_APP_ID)}${at.house === null ? "" : `&at=${encodeURIComponent(at.origin)}`}&state=`;
  let up = false; try { up = (await (env.KW_FETCH || fetch)(to + (await newState()).state, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(1000) })).status === 303; } catch { up = false; }
  return up ? go(302, to + n.state, [n.cookie]) : go(303, "/", [noneCookie(10)]);
}
export const kwNobody = () => go(303, "/", [noneCookie(10)]);
export async function kwOpenRoute(req, env, doorOpen, at) {
  const from = kwOrigin(env); if (!from || req.headers.get("origin") !== from) return new Response("Not allowed.", { status: 403, headers: SEC });
  let hop = false; const no = (why) => go(303, why === "kw_no_house" ? "/#/nohouse" : why === "kw_not_set_up" ? "/#/notsetup" : hop ? "/" : "/#/signin", [noneCookie(10)]);
  if (!doorOpen) return no();
  try {
    if (!/^application\/x-www-form-urlencoded\s*(;|$)/i.test(req.headers.get("content-type") || "") || Number(req.headers.get("content-length") || 0) > 8192) return no();
    const text = await req.text(), form = new URLSearchParams(text.length <= 8192 ? text : ""), all = form.getAll("pass"), states = form.getAll("state"); hop = states.length > 0;
    // With a state, this browser must have started it: without that, another person's pass could sign them in here.
    if (hop) { const v = cookieIn(req, HOP); if (states.length !== 1 || !v || !safeEqual(states[0], await stateOf(v))) return no(); }
    if (all.length !== 1 || !all[0]) return no();
    const a = await admit(env, all[0], req.headers.get("cf-connecting-ip"), at); return go(303, a.start, [a.cookie, hopCookie("", 0), noneCookie(0), wasCookie(wasHours(env) * 3600)]);
  } catch (e) { logError("keeps watch open refused", e); return no(e instanceof Fail ? e.code : ""); }
}
// Signing out here signs the person out of Keeps Watch and its other apps in that browser. No answer: no hop for 12 hours, so that nobody is
// signed in again by itself. Gives back the extra cookie, if one is needed.
export async function kwSignOut(env, sid) {
  if (!kwOn(env)) return null;
  if (!sid) return noneCookie(HOURS * 3600); // our session was over already, so we can't name theirs: at least nobody comes back in by itself
  try { const r = await call(env, "/v1/sessions/end", { session_id: sid }); if (r.ok && (await r.json()).ok === true) return null; } catch { /* below */ }
  return noneCookie(HOURS * 3600);
}

// For the one sign-in page (src/onein.js). kwStart: may this email open our app? Then Keeps Watch sends its code, and says so to us, never to the
// browser. No answer in time: not sent. kwCode: is this the code? Asked for every code, also for made-up numbers. Neither answer is logged.
export async function kwStart(env, email, ip) {
  try { const r = await call(env, "/v1/app/signin/start", { email, ip }), o = r.ok ? await r.json() : null; return { sent: !!o && o.sent === true && !!str(o.challenge) && !!str(o.bind), challenge: str(o && o.challenge), bind: str(o && o.bind) }; } catch { return { sent: false, challenge: "", bind: "" }; }
}
export async function kwCode(env, q) {
  try { const r = await call(env, "/v1/app/signin/code", q), o = await r.json();
    if (r.ok && str(o.link)) return { link: o.link, companies: (Array.isArray(o.companies) ? o.companies : []).filter((c) => c && COMPANY.test(str(c.company_id))) };
    return r.status === 403 && o.error === "faceid_use" ? { card: true } : r.status >= 500 ? { down: true } : {}; } catch { return { down: true }; }
}

// What Keeps Watch says about one company now, for the hourly run (src/ending.js), which has no session to ask with. "active" or "suspended", and it
// is saved; null: no clear answer, so the run waits. stopped: Keeps Watch too says that the plan of this company ended. A payment that never reached
// us shows here as "ok" or "retrying".
export async function askCompany(env, company) {
  if (!kwOn(env) || !pausing(env)) return null; const asked = now();
  try { const r = await call(env, "/v1/companies/states", { company_ids: [company] }), out = r.ok ? await r.json() : null, s = out && out.companies && Object.hasOwn(out.companies, company) ? out.companies[company] : null, day = s && s.plan === "ended" && typeof s.plan_ended_at === "string" ? Date.parse(s.plan_ended_at) : NaN;
    if (!s || (s.state !== "active" && s.state !== "suspended")) return null; await saveStates(env, { company_states: { [company]: s } }, asked); return { state: s.state, plan: s.plan, ended: Number.isFinite(day) ? new Date(day).toISOString() : null }; } catch { return null; }
}

// Is this Keeps Watch session still open? True or false; no clear answer throws, so nothing opens on a guess. Ended there: deleted here at once.
export async function kwOpen(env, sid) { return !!kwOn(env) && (await kwState(env, sid)).open; }
// The same question with the reason. gone(company): that company took the person or this app away after the session began.
// Then the open invites they sent end too, only in that company's houses. After a sign-out or any other end, the invites stay.
async function kwState(env, sid) {
  const asked = now(); let r, out; try { r = await call(env, "/v1/sessions/check", { session_ids: [sid] }); out = await r.json(); } catch { out = null; }
  if (!r || !r.ok || !out || !Array.isArray(out.ended)) throw DOWN();
  await saveStates(env, out, asked);
  if (!out.ended.includes(sid)) return { open: true, gone: () => false };
  const why = out.reasons && Object.hasOwn(out.reasons, sid) ? out.reasons[sid] : null, removed = !!why && why.reason === "removed", from = removed && Array.isArray(why.company_ids) ? why.company_ids.map(str).filter(Boolean) : [], db = env.DB;
  await db.batch([...(from.length ? [db.prepare(`UPDATE invites SET revoked_at = ? WHERE accepted_at IS NULL AND revoked_at IS NULL AND house_id IN (SELECT id FROM houses WHERE kw_company IN (SELECT value FROM json_each(?)))
      AND created_by IN (SELECT user_id FROM sessions WHERE kw_session_id = ? UNION SELECT user_id FROM staff WHERE kw_session = ?)`).bind(now(), JSON.stringify(from), sid, sid)] : []),
    db.prepare(`DELETE FROM sessions WHERE kw_session_id = ?`).bind(sid)]);
  return { open: false, gone: (company) => removed && (!from.length || from.includes(company)) }; // removed without a clear list counts for every company
}
// On a request of a Keeps Watch session, at most once a minute (their rule). Ended there, or Keeps Watch turned off here: the session is deleted.
// A page sends several requests at once, so one of them asks and the others wait for its answer. No answer: all are refused, nothing is
// deleted, and the next request asks again. If a request stopped halfway, a waiting one
// asks in its place after ASK_MS.
export async function kwCheck(env, me, ctx, front = true) {
  if (!me.kw_session_id) return null; // app. is for Keeps Watch sessions only
  if (!kwOn(env) && isOwn(me.kw_session_id)) return ownCheck(env, me); // or for the own team of a house without Keeps Watch
  if (kwOn(env) && (isFresh(me.kw_checked_at) || await askOnce(env, me, ctx))) {
    let l; try { l = JSON.parse(me.kw_companies); } catch { l = []; } l = Array.isArray(l) ? l : [];
    // On app., a company whose house got its own address since this sign-in is not there any more. None left: signed out here, and Keeps Watch leads them there.
    const left = front ? await onFront(env, l) : l; if (left.length || !l.length) return { ...me, kw: new Set(left) }; }
  await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(me.token_hash).run(); return null;
}
const isFresh = (at) => { const age = Date.now() - Date.parse(at || ""); return age >= 0 && age < CHECK_MS; };
async function askOnce(env, me, ctx) {
  const db = env.DB, t = me.token_hash, ended = () => new Date(Date.now() - ASK_MS).toISOString(); let seen = me.kw_checked_at;
  for (const until = Date.now() + ASK_MS + 1000; Date.now() < until; await new Promise((r) => setTimeout(r, 150))) {
    const mine = now(), won = seen === undefined ? null : await db.prepare(`UPDATE sessions SET kw_asking_at = ? WHERE token_hash = ? AND kw_checked_at IS ? AND (kw_asking_at IS NULL OR kw_asking_at < ?)`).bind(mine, t, seen, ended()).run();
    if (won && won.meta && won.meta.changes === 1) { // waitUntil: the answer is saved also when the person closes or reloads the page
      const work = ask(db, env, me, mine); if (ctx && ctx.waitUntil) ctx.waitUntil(work.catch(() => {})); return work; }
    const s = await db.prepare(`SELECT kw_checked_at, kw_asking_at FROM sessions WHERE token_hash = ?`).bind(t).first();
    if (!s) return false;
    if (isFresh(s.kw_checked_at)) return true;
    if (!s.kw_asking_at) break; // the one that asked got no answer, so this one gets none too
    seen = s.kw_asking_at < ended() ? s.kw_checked_at : undefined; } // ask in its place only when its time ran out
  throw DOWN();
}
// Only the request that still holds the claim may save an answer, so a late one never covers a newer one. The minute starts at the question.
async function ask(db, env, me, mine) {
  try {
    if (!(await kwOpen(env, me.kw_session_id))) return false;
    const saved = await db.prepare(`UPDATE sessions SET kw_checked_at = ?, kw_asking_at = NULL WHERE token_hash = ? AND kw_asking_at = ?`).bind(mine, me.token_hash, mine).run();
    if (!saved.meta || saved.meta.changes !== 1) throw DOWN();
    return true;
  } catch (e) { try { await db.prepare(`UPDATE sessions SET kw_asking_at = NULL WHERE token_hash = ? AND kw_asking_at = ?`).bind(me.token_hash, mine).run(); } catch { /* it runs out after ASK_MS */ } throw e; }
}
// Which staff rows a session may use: only houses of its own companies, and only while the house has the company the row came from.
export const kwMayUse = (me, row) => !!me.kw && !!row.kw_company && me.kw.has(row.kw_company) && row.row_company === row.kw_company;
// An invite is always for a resident or an investor, never for a person who runs the house. It works while the person who sent it is still
// an admin of this house in our staff list, through the house's present company, and while Keeps Watch does not say that this company removed
// them. They can sign out first and be removed later, so this asks again each time. A sign-out does not end an invite: a resident may answer
// days later. No answer from Keeps Watch: the invite stays open and the person tries again.
export async function kwInviterOk(env, house_id, user_id) {
  const s = await env.DB.prepare(`SELECT s.kw_session, s.kw_company FROM staff s JOIN houses h ON h.id = s.house_id WHERE s.house_id = ? AND s.user_id = ? AND s.role = 'admin' AND s.kw_company = h.kw_company`).bind(house_id, user_id).first();
  if (s && ownOn(env)) return ownLeads(env, user_id);
  return !!s && !(kwOn(env) && s.kw_session && (await kwState(env, s.kw_session)).gone(s.kw_company));
}
// Did Keeps Watch take this company from the person of this session, after the session began? null: no clear answer.
export async function takenAway(env, sid, company) { if (!kwOn(env)) return null; try { return (await kwState(env, sid)).gone(company); } catch { return null; } }
// Who may raise or remove staff here: a Keeps Watch owner or admin. Not staff who were raised in this app.
export const mayAppoint = (mem) => mem.kw_role === "owner" || mem.kw_role === "admin";
// While Keeps Watch is off, none of its sessions works. They are also deleted: by the first request to each server after the change, and by every
// hourly cleanup. Turned off and on with neither between, some could be left, so delete the rows of the table sessions with a kw_session_id just before turning it on.
const ENDED = new WeakSet();
export async function kwEndAll(env, always = false) {
  if (kwOn(env)) { ENDED.delete(env); return; }
  if (ENDED.has(env) && !always) return;
  // A failed delete must not stop the app for the house: the next request tries again, and kwCheck refuses these sessions anyway.
  try { await env.DB.prepare(`DELETE FROM sessions WHERE kw_session_id IS NOT NULL${ownOn(env) ? " AND kw_session_id NOT LIKE 'own|_%' ESCAPE '|'" : ""}`).run(); ENDED.add(env); } catch (e) { logError("keeps watch sessions not deleted yet", e); }
}
