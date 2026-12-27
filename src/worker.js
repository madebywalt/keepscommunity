// Keeps Community V1: one house signs in, talks, shares the work and books things.
// Two addresses, one Worker: app. is for the house's owner, admins and staff (Keeps Watch), my. is for residents and investors (emailed code).
// The address decides the cookie, the session and the table that says who the person is (staff or members), so a resident on my. is never an admin.
// House walls: every house route loads the person's place in the house first and refuses if there is none (403), so removing a member
// ends their access to that house on their next request. Writes need the x-kc header and a same-site Origin (cross-site requests refused).
import { now, id, json, text, cleanEmail, isDate, mask, logError, Fail, SEC, missing } from "./util.js";
import * as S from "./signin.js";
import { sendMail, inviteMail } from "./mail.js";
import * as K from "./keepswatch.js";
import { investorSql, release, endInvites, endLinks, openInvite } from "./places.js";
import { download } from "./download.js";
import * as P from "./signup.js";
import * as H from "./settings.js";
import * as A from "./address.js";
import { decisions } from "./decisions.js";
import { away, oldAway } from "./away.js";
import { stays, stayPage, oldStays } from "./stays.js";
import { pay } from "./pay.js";
import { setup, setupOf } from "./setup.js";
import { shopping } from "./shopping.js";
import { news, publicNews, askForPages, BIG_BODY } from "./news.js";
import { endings, closingDay } from "./ending.js";
import * as O from "./onein.js";
import { ownOn, ownStart, ownFinish, ownSweep, team, legal } from "./ownstaff.js";

const LIMITS = { name: 80, house: 80, room: 60, post: 4000, reply: 2000, task: 160, bookable: 60, note: 200 };
const ROLES = ["admin", "member"]; // of staff, on app.
// Tags allowed today. Owner, Long-term tenant or Subletter (one at most), Investor alone or beside one. Guest comes with guest access.
const STAY = ["owner", "tenant", "subletter"], TAGS = [...STAY, "investor"];
// Investor only: the Investor tag and no stay tag. That person does not live there and gets investorHouse() below, nothing else.
const investorOnly = (tags) => tags.length > 0 && tags.every((t) => t.tag === "investor");
const parseTags = (s) => { try { const a = JSON.parse(s || "[]"); return Array.isArray(a) ? a : null; } catch { return null; } };
export function cleanTags(input, untilIn) {
  if (input !== undefined && !Array.isArray(input)) throw new Fail(400, "Pick a tag from the list.", "bad_tags");
  const list = [...new Set((input || []).map(String))];
  // An unknown tag is refused, not dropped: dropping it could turn an investor into a full member.
  if (list.some((t) => !TAGS.includes(t))) throw new Fail(400, "Pick a tag from the list.", "bad_tags");
  if (list.filter((t) => STAY.includes(t)).length > 1) throw new Fail(400, "Pick one: Owner, Long-term tenant or Subletter.", "bad_tags");
  const until = untilIn ? String(untilIn) : null;
  if (until && !isDate(until)) throw new Fail(400, "Pick a real end date.", "bad_date");
  return list.map((tag) => ({ tag, until: tag === "subletter" ? until : null }));
}

const signinOpen = (env) => env.SIGNIN_OPEN === "on";
const hostUrl = (env, url, side) => `${url.protocol}//${side === "app" ? env.APP_HOST : env.MY_HOST}${url.port ? ":" + url.port : ""}/`;
// The same words for everyone, so the answer never says who has an account.
const wrongAddress = (env, side) => new Fail(403, side === "app" ? `This address is for people who run the house. If you live in the house, go to ${env.MY_HOST}.` : `This address is for people who live in the house. If you run the house, go to ${env.APP_HOST}.`, "wrong_address");
export default {
  async scheduled(event, env) { try { await S.cleanup(env.DB); } catch (e) { logError("cleanup failed", e); } try { await ownSweep(env); } catch (e) { logError("team not checked", e); } try { await oldAway(env.DB).run(); } catch (e) { logError("old days away not deleted", e); } try { await oldStays(env.DB); } catch (e) { logError("old stays not deleted", e); } await K.kwEndAll(env, true); try { await askForPages(env); } catch (e) { logError("public pages not asked", e); } await endings(env); },
  async fetch(req, env, ctx) {
    const url = new URL(req.url), at = A.addressOf(env, url), side = at && at.side, front = at && !at.name; // front: app. or my. itself, not the address of a house
    try {
      if (!side) return new Response("Not found.", { status: 404, headers: SEC });
      // Off: the route is not there, and the request gets the same answer as any unknown address.
      const place = async () => ({ origin: url.origin, house: at.name ? await A.houseAt(env.DB, at.name) : null }); // app. itself, or the address of a house
      if (side === "app" && K.kwOn(env) && url.pathname === "/keepswatch/open") { if (req.method === "POST") return await K.kwOpenRoute(req, env, signinOpen(env), await place()); if (req.method === "GET") return K.kwNobody(); }
      if (side === "app" && K.kwOn(env) && url.pathname === "/keepswatch/hop" && req.method === "GET") { const w = await place(); return await K.kwHop(req, env, !signinOpen(env) || !!(await S.sessionUser(env, req, side, w.house)), w); }
      if (front && side === "app" && P.payOn(env) && url.pathname === P.PATH && req.method === "POST") return await P.signupMessage(req, env, hostUrl(env, url, "app"));
      if (front && side === "my" && req.method === "GET" && url.pathname.startsWith("/news/")) return await publicNews(env, url.pathname);
      if (front && side === "my" && url.pathname.startsWith("/stay/")) return await stayPage(req, env, url, ctx);
      // The one sign-in page (src/onein.js). /signin/email is the page itself, from the files.
      if (front && url.pathname === "/signin" && req.method === "GET") return O.oneOn(env) ? O.entry(side, !!(await S.sessionUser(env, req, side)), !!K.cookieIn(req, K.WAS), hostUrl(env, url, "app"), hostUrl(env, url, "my")) : K.go(303, "/");
      if (front && side === "my" && url.pathname === "/signin/open") return req.method === "POST" ? await O.door(req, env, hostUrl(env, url, "app"), signinOpen(env) && O.oneOn(env)) : K.go(303, "/");
      if (url.pathname.startsWith("/api/")) return await api(req, env, url, ctx, side, at.name);
      const res = await env.ASSETS.fetch(req);
      const h = new Headers(res.headers); h.set("x-robots-tag", "noindex, nofollow");
      return new Response(res.body, { status: res.status, headers: h });
    } catch (e) {
      if (e instanceof Fail) return json({ error: e.code, message: e.message }, e.status);
      logError("request failed", e, req);
      return json({ error: "server", message: "Something went wrong. Try again." }, 500);
    }
  },
};

// The body is read once, before the session and membership checks: a slow sender can't be checked first and act after losing access.
const BODIES = new WeakMap();
async function readBody(req, most = 300000) { let b = {}; if (Number(req.headers.get("content-length") || 0) > most) throw new Fail(413, "That is too big.", "too_big"); try { const j = await req.json(); if (j && typeof j === "object") b = j; } catch {} BODIES.set(req, b); }
const body = async (req) => BODIES.get(req) || {};
function sameSite(req, url) {
  if (req.headers.get("x-kc") !== "1") return false;
  const o = req.headers.get("origin"); return !o || o === url.origin;
}
// A resident's or investor's place in a house (my.). Never an admin.
async function membership(db, hid, uid) { return db.prepare(`SELECT 'member' AS role, h.id, h.name, h.sample, ${investorSql("m.house_id", "m.user_id")} AS investor FROM members m JOIN houses h ON h.id = m.house_id WHERE m.house_id = ? AND m.user_id = ?`).bind(hid, uid).first(); }
// A staff person's place in a house (app.), only through a Keeps Watch session of the house's own company.
async function staffPlace(db, hid, me) { const s = await db.prepare(`SELECT s.role, s.kw_role, s.kw_company AS row_company, h.id, h.name, h.sample, h.kw_company, c.state AS company_state FROM staff s JOIN houses h ON h.id = s.house_id LEFT JOIN companies c ON c.company_id = h.kw_company WHERE s.house_id = ? AND s.user_id = ?`).bind(hid, me.id).first(); return s && K.kwMayUse(me, s) ? s : null; }
// Look-only (the Keeps Watch role viewer): these reads of the staff pages are all there is. Every change, and every new route, stays closed.
const LOOK = /^(\/posts(\/p_[a-f0-9]{24})?|\/tasks|\/bookings|\/notes|\/logo|\/decisions|\/away|\/shopping|\/news(\/w_[a-f0-9]{24}(\/photo)?)?)?$/;
const lookOnly = () => new Fail(403, "You can look here, but not change anything.", "look_only");
const needAdmin = (m) => { if (m.role !== "admin" || !m.kw_role) throw new Fail(403, "Only a house admin can do that.", "not_admin"); };

// Has this person something to open in the house of a my-<name>. address: a place, or an invite that waits for them.
const mayLive = async (db, hid, me) => !!(await membership(db, hid, me.id)) || !!(await db.prepare(`SELECT 1 FROM invites WHERE house_id = ? AND email = ? AND ${openInvite()}`).bind(hid, me.email).first());

// name: the house in the address, or null on app. and my. themselves.
async function api(req, env, url, ctx, side, name) {
  const p = url.pathname, m = req.method, db = env.DB;
  await K.kwEndAll(env);
  if (m !== "GET" && !sameSite(req, url)) throw new Fail(403, "Not allowed.", "cross_site");
  if (m !== "GET") await readBody(req, /\/news(\/w_[a-f0-9]{24})?$/.test(p) ? BIG_BODY : undefined); // a story comes with its photo
  // ---- sign-in (no session needed) ----
  if (m === "GET" && p === "/api/status") return json({ ok: true, side, ...(name ? { app: A.houseUrl(env, url, "app", name), my: A.houseUrl(env, url, "my", name) } : { app: hostUrl(env, url, "app"), my: hostUrl(env, url, "my") }), keeps_watch: K.kwOn(env), signin_open: signinOpen(env) && (side === "my" || K.kwOn(env) || ownOn(env)), ...(ownOn(env) ? { own: true, legal: legal(env) } : {}), ...(missing(env) ? { needs: missing(env) } : {}), ...(side === "app" ? { ...K.kwConfig(env), hop: K.mayHop(req, env) } : {}) });
  // The emailed code works only on my., Keeps Watch only on app.
  // A house without Keeps Watch has its own code on app. too (src/ownstaff.js), only for the people on its team.
  const own = side === "app" && !name && ownOn(env);
  if (m === "POST" && !own && (side === "app" ? p === "/api/signin/start" || p === "/api/signin/code" : p === "/api/signin/keepswatch" || p === "/api/signin/state")) throw wrongAddress(env, side);
  // SIGNIN_OPEN is the door for everyone. Off: closed, with the same answer for every email. On: codes go only to people in mayGetCode().
  if (!signinOpen(env) && m === "POST" && p.startsWith("/api/signin/")) throw new Fail(503, "Keeps Community isn't open yet. Check back soon.", "closed");
  if (m === "POST" && p.startsWith("/api/signin/one/")) {
    if (side !== "app" || name || !O.oneOn(env)) throw new Fail(404, "Not found.", "not_found"); const b = await body(req), ip = req.headers.get("cf-connecting-ip");
    if (p === "/api/signin/one/start") return O.start(env, url, b, ip, ctx);
    if (p === "/api/signin/one/code") return O.finish(env, b, ip);
    if (p === "/api/signin/one/go") return O.go(env, url, b, hostUrl(env, url, "my"));
    throw new Fail(404, "Not found.", "not_found");
  }
  if (m === "POST" && p === "/api/signin/start") {
    const b = await body(req), email = cleanEmail(b.email);
    if (!email) throw new Fail(400, "Enter your email address.", "bad_email");
    if (own) return json(await ownStart(env, url, email, req.headers.get("cf-connecting-ip"), ctx));
    return json(await S.startCode(env, url, email, req.headers.get("cf-connecting-ip"), ctx));
  }
  if (m === "POST" && p === "/api/signin/code") {
    if (own) return ownFinish(env, await body(req), req.headers.get("cf-connecting-ip"));
    const s = await S.finishCode(env, await body(req), req.headers.get("cf-connecting-ip"), name ? await A.houseAt(db, name) : undefined, mayLive);
    return json({ ok: true }, 200, { "set-cookie": s.cookie });
  }
  if (m === "POST" && p === "/api/signin/keepswatch") return K.kwSignIn(env, await body(req), req.headers.get("cf-connecting-ip"), { origin: url.origin, house: name ? await A.houseAt(db, name) : null });
  // The sign-in card asks for a state just before it shows, so that its form can come back through the door.
  if (m === "POST" && p === "/api/signin/state") { if (!K.kwOn(env)) throw new Fail(404, "Not found.", "not_found"); const n = await K.newState(); return json({ state: n.state }, 200, { "set-cookie": n.cookie }); }
  const here = name ? await A.houseAt(db, name) : null; // the one house of this address; "" when there is none
  if (m === "POST" && p === "/api/signout") {
    const was = side === "app" ? await S.sessionUser(env, req, side, here) : null, extra = side === "app" ? await K.kwSignOut(env, was && was.kw_session_id) : null; await S.endSession(env, req, side);
    // Signing out ends every staff session of this person here: on app. and on the addresses of houses, also one from a later press of Open, which
    // has another Keeps Watch number. If one stayed, app. would sign them straight in again. Another device comes back in through Keeps Watch.
    if (was) await db.prepare(`DELETE FROM sessions WHERE side = 'app' AND user_id = ?`).bind(was.id).run();
    const out = json({ ok: true }, 200, { "set-cookie": S.clearCookie(side) }); if (extra) out.headers.append("set-cookie", extra); if (K.cookieIn(req, K.WAS)) out.headers.append("set-cookie", K.wasCookie(0)); return out;
  }

  let me = await S.sessionUser(env, req, side, here);
  if (me && side === "app") me = await K.kwCheck(env, me, ctx, !name);
  // On the address of a house: without a place there, the person is signed out here, the same as at a name that no house has.
  if (me && name && !(side === "app" ? await staffPlace(db, here, me) : await mayLive(db, here, me))) me = null;
  if (!me) throw new Fail(401, "Sign in to Keeps Community.", "signed_out");

  if (m === "GET" && p === "/api/me") {
    const user = { id: me.id, email: me.email, name: me.name };
    if (side === "app") {
      const rows = (await db.prepare(`SELECT h.id, h.name, h.sample, h.kw_company, s.role, s.kw_role, s.kw_company AS row_company, c.state, c.note FROM staff s JOIN houses h ON h.id = s.house_id LEFT JOIN companies c ON c.company_id = h.kw_company WHERE s.user_id = ? ORDER BY h.created_at`).bind(me.id).all()).results;
      const mine = rows.filter((x) => K.kwMayUse(me, x) && (!name || x.id === here));
      const day = {}; for (const x of mine) if (x.kw_role === "owner") day[x.id] = await closingDay(env, x.id); // the day on which the data goes, for the owner of a house whose plan ended
      const ids = mine.map((x) => x.id), [shut, ends] = await Promise.all([P.closedHouses(env, ids), P.endingHouses(env, mine.filter((x) => x.kw_role === "owner").map((x) => x.id))]);
      return json({ user, houses: mine.map(({ kw_company, row_company, kw_role, ...y }) => ({ ...y, role: kw_role === "viewer" ? "viewer" : y.role, kw_role, kw_company })).map(({ kw_company, kw_role, state, note, ...x }) => (K.pausing(env) && state === "suspended"
        // Paused wins over a stopped payment: no Pay now, no closed page. The note is for the owner alone.
        ? { id: x.id, name: x.name, role: x.role, suspended: kw_role === "owner" ? "owner" : "staff", ...(kw_role === "owner" ? { note } : {}) } : shut.has(x.id) ? { ...x, closed: kw_role === "owner" ? "owner" : "staff", ...(kw_role === "owner" ? { pay_url: P.payLink(env, shut.get(x.id), kw_company), ...(day[x.id] ? { deletes: day[x.id] } : {}) } : {}) } : ends.has(x.id) ? { ...x, ends: ends.get(x.id) } : x)), invites: [] });
    }
    const houses = (await db.prepare(`SELECT h.id, h.name, h.sample, 'member' AS role, ${investorSql("m.house_id", "m.user_id")} AS investor FROM members m JOIN houses h ON h.id = m.house_id WHERE m.user_id = ? ORDER BY h.created_at`).bind(me.id).all()).results.filter((x) => !name || x.id === here);
    const invites = (await db.prepare(`SELECT i.house_id, i.id, i.tags, h.name AS house FROM invites i JOIN houses h ON h.id = i.house_id WHERE i.email = ? AND ${openInvite("i.")}`).bind(me.email).all()).results;
    return json({ user, houses, invites: invites.filter((i) => !name || i.house_id === here).map(({ tags, house_id, ...i }) => ({ ...i, investor: investorOnly(parseTags(tags) || []) })) });
  }
  if (m === "POST" && p === "/api/me") { const b = await body(req);
    // A person who only looks, in every house they have here, changes nothing: not their own name either.
    if (side === "app") { const at = (await db.prepare(`SELECT s.kw_role, s.kw_company AS row_company, h.kw_company FROM staff s JOIN houses h ON h.id = s.house_id WHERE s.user_id = ?`).bind(me.id).all()).results.filter((x) => K.kwMayUse(me, x)); if (at.length && at.every((x) => x.kw_role === "viewer")) throw lookOnly(); }
    await db.prepare(`UPDATE users SET name = ? WHERE id = ?`).bind(text(b.name, LIMITS.name), me.id).run(); return json({ ok: true }); }
  let r;
  if (m === "POST" && (r = p.match(/^\/api\/invites\/(i_[a-f0-9]{24})\/accept$/))) {
    if (side !== "my") throw wrongAddress(env, side); // invites are for residents and investors
    const inv = await db.prepare(`SELECT * FROM invites WHERE id = ? AND email = ? AND ${openInvite()}`).bind(r[1], me.email).first();
    if (!inv || (name && inv.house_id !== here)) throw new Fail(404, "That invite isn't open any more.", "no_invite");
    // Unreadable tags refuse the join: a lost Investor tag would open the whole house.
    const raw = parseTags(inv.tags); if (!raw) throw new Fail(409, "That invite has a problem. Ask for a new one.", "bad_invite");
    const tags = cleanTags(raw.map((x) => x.tag), (raw.find((x) => x.until) || {}).until);
    if (!(await K.kwInviterOk(env, inv.house_id, inv.created_by))) throw new Fail(404, "That invite isn't open any more.", "no_invite");
    // Claim the invite in one step: only while it is still open, once, and never for someone already in the house.
    const claim = await db.prepare(`UPDATE invites SET accepted_at = ? WHERE id = ? AND ${openInvite()} AND NOT EXISTS (SELECT 1 FROM members m WHERE m.house_id = invites.house_id AND m.user_id = ?)`).bind(now(), inv.id, me.id).run();
    if (!claim.meta || claim.meta.changes !== 1) throw new Fail(404, "That invite isn't open any more.", "no_invite");
    await db.batch([db.prepare(`DELETE FROM member_tags WHERE house_id = ? AND user_id = ?`).bind(inv.house_id, me.id),
      db.prepare(`INSERT INTO members (house_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)`).bind(inv.house_id, me.id, now()),
      ...tags.map((t) => db.prepare(`INSERT OR REPLACE INTO member_tags (house_id, user_id, tag, until) VALUES (?, ?, ?, ?)`).bind(inv.house_id, me.id, t.tag, t.until))]);
    return json({ ok: true, id: inv.house_id });
  }

  // ---- inside a house: the wall ----
  if (!(r = p.match(/^\/api\/h\/(h_[a-f0-9]{24})(\/.*)?$/))) throw new Fail(404, "Not found.", "not_found");
  const hid = r[1], rest = r[2] || "";
  if (name && hid !== here) throw new Fail(403, "You're not in this house.", "not_member"); // this address opens its own house and no other
  const mem = side === "app" ? await staffPlace(db, hid, me) : await membership(db, hid, me.id);
  if (!mem) throw new Fail(403, "You're not in this house.", "not_member");
  // Keeps Watch suspended the company: on app. nothing of the house opens, to read or to write, except the owner's data download. my. stays open.
  if (side === "app" && K.pausing(env) && mem.company_state === "suspended" && !(m === "GET" && rest === "/download")) throw new Fail(423, "This account is paused.", "house_suspended");
  // The house stopped paying: on app. only the owner's data download is left. my. stays open for the people who live there.
  if (side === "app" && !(m === "GET" && rest === "/download") && (await P.closedHouses(env, [hid])).has(hid)) throw new Fail(402, "This house is closed here because the payment stopped.", "house_closed");
  if (side === "app" && mem.kw_role === "viewer") { if (m !== "GET" || !LOOK.test(rest)) throw lookOnly(); mem.role = "viewer"; }
  if (mem.investor) return investorHouse(req, env, m, rest, hid, me, mem);
  return house(req, env, url, m, rest, hid, me, mem, side);
}

// Investor only: deny by default. These four routes are all there is; a new house route stays closed here until someone adds it.
// Replies, reply counts and reply times are the house's own talk, so they are left out.
async function investorHouse(req, env, m, rest, hid, me, mem) {
  const db = env.DB; let r;
  const closes = m === "GET" && rest === "" ? await closingDay(env, hid) : null;
  if (m === "GET" && rest === "") return json({ house: { id: hid, name: mem.name, sample: !!mem.sample, ...(closes ? { closes } : {}) }, role: "investor", me: me.id, rooms: [], members: [], invites: [] });
  if (m === "GET" && rest === "/posts") {
    const { results } = await db.prepare(`SELECT p.id, u.name AS author, p.body, p.pinned, p.created_at, r.read_at FROM posts p LEFT JOIN users u ON u.id = p.author_id LEFT JOIN reads r ON r.post_id = p.id AND r.user_id = ?
      WHERE p.house_id = ? AND p.investors = 1 AND p.deleted_at IS NULL ORDER BY p.pinned DESC, p.created_at DESC LIMIT 200`).bind(me.id, hid).all();
    return json({ posts: results.map(({ read_at, ...x }) => ({ ...x, unread: !read_at })) });
  }
  if (m === "GET" && (r = rest.match(/^\/posts\/(p_[a-f0-9]{24})$/))) {
    const post = await db.prepare(`SELECT p.id, u.name AS author, p.body, p.pinned, p.created_at FROM posts p LEFT JOIN users u ON u.id = p.author_id WHERE p.id = ? AND p.house_id = ? AND p.investors = 1 AND p.deleted_at IS NULL`).bind(r[1], hid).first();
    if (!post) throw new Fail(404, "That post is gone.", "not_found");
    await db.prepare(`INSERT INTO reads (user_id, post_id, read_at) VALUES (?, ?, ?) ON CONFLICT (user_id, post_id) DO UPDATE SET read_at = excluded.read_at`).bind(me.id, post.id, now()).run();
    return json({ post });
  }
  if (m === "POST" && rest === "/leave") { await endMembership(db, hid, me.id); return json({ ok: true }); }
  throw new Fail(403, "Investors see only the posts shared with them.", "investor");
}

// One way out of a house for a resident or investor, for leaving and for being removed. Posts and replies stay, with the name.
const endMembership = (db, hid, uid) => db.batch([db.prepare(`DELETE FROM members WHERE house_id = ? AND user_id = ?`).bind(hid, uid), db.prepare(`DELETE FROM member_tags WHERE house_id = ? AND user_id = ?`).bind(hid, uid), ...release(db, hid, uid),
  db.prepare(`UPDATE invites SET revoked_at = ? WHERE house_id = ? AND email = (SELECT email FROM users WHERE id = ?) AND accepted_at IS NULL AND revoked_at IS NULL`).bind(now(), hid, uid)]);
const isAdminSql = `EXISTS (SELECT 1 FROM staff a WHERE a.house_id = ? AND a.user_id = ? AND a.role = 'admin')`;

async function house(req, env, url, m, rest, hid, me, mem, side) {
  const db = env.DB; let r;
  // Home and house data in one read.
  if (m === "GET" && rest === "") {
    const [set, rooms, members, staff, invites] = await Promise.all([
      H.readSettings(db, hid),
      db.prepare(`SELECT id, name FROM rooms WHERE house_id = ? ORDER BY name`).bind(hid).all(),
      db.prepare(`SELECT u.id, u.name, u.email, m.joined_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.house_id = ? ORDER BY u.name, u.email`).bind(hid).all(),
      db.prepare(`SELECT u.id, u.name, u.email, s.role, s.kw_role, s.joined_at FROM staff s JOIN users u ON u.id = s.user_id WHERE s.house_id = ? ORDER BY s.role, u.name, u.email`).bind(hid).all(),
      mem.role === "admin" ? db.prepare(`SELECT i.id, i.email, i.created_at, COALESCE(NULLIF(u.name, ''), u.email) AS sender FROM invites i LEFT JOIN users u ON u.id = i.created_by WHERE i.house_id = ? AND ${openInvite("i.")} ORDER BY i.created_at DESC`).bind(hid).all() : { results: [] },
    ]);
    const tagRows = (await db.prepare(`SELECT user_id, tag, until FROM member_tags WHERE house_id = ?`).bind(hid).all()).results;
    const closes = side === "my" ? await closingDay(env, hid) : null; // the last 30 days of a house whose plan ended
    const guide = mem.role === "admin" && mem.kw_role ? await setupOf(db, hid, set.setup) : null; // the three first steps of a new house
    return json({ ...(guide ? { setup: guide } : {}), house: { id: hid, name: mem.name, sample: !!mem.sample, ...H.forHouse(set), ...(closes ? { closes } : {}) }, role: mem.role, me: me.id, rooms: rooms.results,
      members: members.results.map((x) => ({ ...x, email: mem.role === "admin" || x.id === me.id ? x.email : undefined, tags: tagRows.filter((t) => t.user_id === x.id).map((t) => ({ tag: t.tag, until: t.until })) })),
      // Residents see who works for the house, because staff read the board too: the name, nothing more.
      staff: staff.results.map((x) => (side === "app" ? { ...x, email: mem.role === "admin" || x.id === me.id ? x.email : undefined } : { id: x.id, name: x.name })), invites: invites.results });
  }
  if (m === "POST" && rest === "") { needAdmin(mem); const b = await body(req), name = text(b.name, LIMITS.house); if (!name) throw new Fail(400, "Name your house.", "bad_name"); await db.prepare(`UPDATE houses SET name = ? WHERE id = ?`).bind(name, hid).run(); return json({ ok: true }); }
  // Settings. The page and every change are for a house admin on app.; the logo shows to everyone who lives or works in the house.
  if (m === "GET" && rest === "/settings") { needAdmin(mem); return H.settingsPage(env, hid, mem, hostUrl(env, url, "my"), await A.addressesOf(env, url, hid)); }
  if (m === "POST" && rest === "/settings") { needAdmin(mem); const b = await body(req), st = await H.saveSettings(db, hid, b, mem), name = b.name === undefined ? null : text(b.name, LIMITS.house);
    if (name === "") throw new Fail(400, "Name your house.", "bad_name"); await db.batch([st, ...(name ? [db.prepare(`UPDATE houses SET name = ? WHERE id = ?`).bind(name, hid)] : [])]); return json({ ok: true }); }
  if (m === "GET" && rest === "/logo") return H.getLogo(db, hid);
  if (m === "POST" && rest === "/logo") { needAdmin(mem); return H.saveLogo(db, hid, (await body(req)).data); }
  if (m === "DELETE" && rest === "/logo") { needAdmin(mem); await db.prepare(`DELETE FROM house_logos WHERE house_id = ?`).bind(hid).run(); return json({ ok: true }); }
  // The owner's data download. Not for admins, staff or residents.
  if (m === "GET" && rest === "/download") { if (side !== "app") throw wrongAddress(env, side); if (mem.kw_role !== "owner") throw new Fail(403, "Only the house owner can download the house data.", "not_owner"); return download(db, hid, mem.name); }
  if (rest === "/setup") { needAdmin(mem); const x = await setup(db, m, rest, hid, () => body(req)); if (x) return x; }
  // Rooms
  if (m === "POST" && rest === "/rooms") { needAdmin(mem); const name = text((await body(req)).name, LIMITS.room); if (!name) throw new Fail(400, "Name the room.", "bad_name"); const rid = id("r"); await db.prepare(`INSERT INTO rooms (id, house_id, name, created_at) VALUES (?, ?, ?, ?)`).bind(rid, hid, name, now()).run(); return json({ ok: true, id: rid }); }
  if (m === "DELETE" && (r = rest.match(/^\/rooms\/(r_[a-f0-9]{24})$/))) { needAdmin(mem); await db.prepare(`DELETE FROM rooms WHERE id = ? AND house_id = ?`).bind(r[1], hid).run(); return json({ ok: true }); }
  // Members and invites
  if (m === "POST" && rest === "/invites") {
    needAdmin(mem); const b = await body(req), email = cleanEmail(b.email);
    if (!email) throw new Fail(400, "Enter an email address.", "bad_email");
    const tags = cleanTags(b.tags, b.until);
    // An invite never makes a person who runs the house: those come from Keeps Watch.
    if (b.role !== undefined && b.role !== "member") throw new Fail(400, "Invite people who run the house in Keeps Watch.", "staff_in_kw");
    if (!(await S.under(db, "inv:" + hid, 100, new Date().toISOString().slice(0, 10)))) throw new Fail(429, "That's 100 invites today. Send more tomorrow.", "limit");
    const already = await db.prepare(`SELECT 1 FROM members m JOIN users u ON u.id = m.user_id WHERE m.house_id = ? AND u.email = ?`).bind(hid, email).first();
    if (already) throw new Fail(400, "That person is already in the house.", "already");
    // The counter holds the email until the day ends, then the hourly cleanup deletes it.
    if (!(await S.under(db, `invto:${hid}:${await mask(env, email)}`, 3, new Date().toISOString().slice(0, 10)))) throw new Fail(429, "You sent 3 invites to this address today. Try again tomorrow.", "limit");
    const iid = id("i");
    await db.batch([db.prepare(`UPDATE invites SET revoked_at = ? WHERE house_id = ? AND email = ? AND accepted_at IS NULL AND revoked_at IS NULL`).bind(now(), hid, email),
      db.prepare(`INSERT INTO invites (id, house_id, email, role, created_by, created_at, tags) SELECT ?, ?, ?, 'member', ?, ?, ? WHERE ${isAdminSql}`).bind(iid, hid, email, me.id, now(), JSON.stringify(tags), hid, me.id)]);
    // sent: false when the mail service did not take it. The invite works anyway, and the page tells the owner.
    const mail = await sendMail(env, { to: email, ...inviteMail(mem.name, me.name, hostUrl(env, url, "my")) }).catch((e) => { logError("invite not sent", e); return { sent: false }; });
    return json({ ok: true, id: iid, sent: mail.sent });
  }
  if (m === "DELETE" && (r = rest.match(/^\/invites\/(i_[a-f0-9]{24})$/))) { needAdmin(mem); await db.prepare(`UPDATE invites SET revoked_at = ? WHERE id = ? AND house_id = ? AND accepted_at IS NULL`).bind(now(), r[1], hid).run(); return json({ ok: true }); }
  if (m === "POST" && (r = rest.match(/^\/members\/(u_[a-f0-9]{24})\/tags$/))) {
    needAdmin(mem); const uid = r[1];
    const target = await db.prepare(`SELECT 1 FROM members WHERE house_id = ? AND user_id = ?`).bind(hid, uid).first();
    if (!target) throw new Fail(404, "That person isn't in the house.", "not_found");
    const b = await body(req), tags = cleanTags(b.tags === undefined ? null : b.tags, b.until), only = investorOnly(tags);
    // Each write checks again that the person is still in the house.
    const still = `EXISTS (SELECT 1 FROM members a WHERE a.house_id = ? AND a.user_id = ?)`;
    await db.batch([db.prepare(`DELETE FROM member_tags WHERE house_id = ? AND user_id = ? AND ${still}`).bind(hid, uid, hid, uid),
      ...tags.map((t) => db.prepare(`INSERT INTO member_tags (house_id, user_id, tag, until) SELECT ?, ?, ?, ? WHERE ${still}`).bind(hid, uid, t.tag, t.until, hid, uid)), ...(only ? release(db, hid, uid) : [])]);
    return json({ ok: true });
  }
  if (m === "DELETE" && (r = rest.match(/^\/members\/(u_[a-f0-9]{24})$/))) {
    needAdmin(mem); if (!(await db.prepare(`SELECT 1 FROM members WHERE house_id = ? AND user_id = ?`).bind(hid, r[1]).first())) throw new Fail(404, "That person isn't in the house.", "not_found");
    await endMembership(db, hid, r[1]); return json({ ok: true });
  }
  // Staff. Keeps Watch decides who they are; here a Keeps Watch owner or admin can raise staff to house admin, or clear a person who is gone.
  if ((m === "DELETE" || m === "POST") && (r = rest.match(/^\/staff\/(u_[a-f0-9]{24})$/))) {
    needAdmin(mem); const uid = r[1], target = await db.prepare(`SELECT kw_role, kw_session FROM staff WHERE house_id = ? AND user_id = ?`).bind(hid, uid).first();
    if (!target) throw new Fail(404, "That person isn't on the staff.", "not_found");
    if (ownOn(env)) throw new Fail(400, "Change the team under Settings, Team.", "own_team");
    if (!K.mayAppoint(mem)) throw new Fail(403, "Only an owner or admin from Keeps Watch can change the staff.", "kw_no_admins");
    if (m !== "DELETE") {
      const role = (await body(req)).role; if (!ROLES.includes(role)) throw new Fail(400, "Pick admin or member.", "bad_role");
      if (target.kw_role !== "staff") throw new Fail(400, "This person's role comes from Keeps Watch. Change it there.", "kw_role");
      const up = await db.prepare(`UPDATE staff SET role = ? WHERE house_id = ? AND user_id = ? AND kw_role = 'staff' AND ${isAdminSql}`).bind(role, hid, uid, hid, me.id).run();
      if (!up.meta || up.meta.changes !== 1) throw new Fail(400, "That didn't work. Try again.", "changed");
      if (role === "member") await db.batch([endInvites(db, hid, uid), endLinks(db, hid, uid)]);
      return json({ ok: true });
    }
    // Only after Keeps Watch says their last session ended. A person who still has the app there comes back at their next sign-in.
    if (uid === me.id || (target.kw_session && await K.kwOpen(env, target.kw_session))) throw new Fail(400, "This person is signed in through Keeps Watch. Remove them there first.", "kw_present");
    await db.batch([db.prepare(`DELETE FROM staff WHERE house_id = ? AND user_id = ? AND kw_session IS ?`).bind(hid, uid, target.kw_session), endInvites(db, hid, uid), endLinks(db, hid, uid), ...release(db, hid, uid)]); return json({ ok: true });
  }
  // Leaving is for residents. Staff leave in Keeps Watch.
  if (m === "POST" && rest === "/leave") { if (side !== "my") throw wrongAddress(env, side); await endMembership(db, hid, me.id); return json({ ok: true }); }
  // ---- Parts with their own file ----
  if (rest === "/team") { const x = await team(env, m, rest, hid, me, mem, () => body(req), hostUrl(env, url, "app")); if (x) return x; }
  if (rest.startsWith("/decisions")) { const x = await decisions(db, m, rest, hid, me, mem, () => body(req)); if (x) return x; }
  if (rest.startsWith("/away")) { const x = await away(db, m, rest, hid, me, mem, () => body(req), hostUrl(env, url, "my")); if (x) return x; }
  if (rest === "/offers" || /^\/stays(\/|$)/.test(rest)) { const x = await stays(env, m, rest, url.searchParams, hid, me, mem, () => body(req), () => needAdmin(mem), hostUrl(env, url, "my")); if (x) return x; }
  if (/^\/pay(\/|$)/.test(rest)) { const x = await pay(env, url, m, rest, hid, me, mem, side, () => body(req)); if (x) return x; }
  if (rest.startsWith("/shopping")) { const x = await shopping(db, m, rest, hid, me, mem, () => body(req)); if (x) return x; }
  if (rest.startsWith("/news")) { const x = await news(db, m, rest, hid, me, mem, () => body(req), hostUrl(env, url, "my")); if (x) return x; }
  // ---- Notes (booking cancellations by an admin) ----
  if (m === "GET" && rest === "/notes") { const { results } = await db.prepare(`SELECT id, title, text, created_at FROM notes WHERE house_id = ? AND user_id = ? AND seen_at IS NULL ORDER BY created_at DESC LIMIT 20`).bind(hid, me.id).all(); return json({ notes: results }); }
  if (m === "POST" && (r = rest.match(/^\/notes\/(n_[a-f0-9]{24})\/seen$/))) { await db.prepare(`UPDATE notes SET seen_at = ? WHERE id = ? AND house_id = ? AND user_id = ?`).bind(now(), r[1], hid, me.id).run(); return json({ ok: true }); }
  // ---- Board ----
  if (m === "GET" && rest === "/posts") {
    const { results } = await db.prepare(`SELECT p.id, p.author_id, u.name AS author, p.body, p.pinned, p.investors, p.created_at, p.last_at,
        (SELECT COUNT(*) FROM replies x WHERE x.post_id = p.id AND x.deleted_at IS NULL) AS replies, r.read_at
      FROM posts p LEFT JOIN users u ON u.id = p.author_id LEFT JOIN reads r ON r.post_id = p.id AND r.user_id = ?
      WHERE p.house_id = ? AND p.deleted_at IS NULL ORDER BY p.pinned DESC, p.last_at DESC LIMIT 200`).bind(me.id, hid).all();
    return json({ posts: results.map((x) => ({ ...x, unread: x.read_at ? x.read_at < x.last_at : x.author_id !== me.id })) });
  }
  if (m === "POST" && rest === "/posts") { const inp = await body(req), b = text(inp.body, LIMITS.post); if (!b) throw new Fail(400, "Write something first.", "empty"); const pid = id("p"), t = now(); await db.batch([db.prepare(`INSERT INTO posts (id, house_id, author_id, body, investors, created_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(pid, hid, me.id, b, inp.investors === true ? 1 : 0, t, t),
    db.prepare(`INSERT INTO reads (user_id, post_id, read_at) VALUES (?, ?, ?)`).bind(me.id, pid, t)]); return json({ ok: true, id: pid }); }
  if ((r = rest.match(/^\/posts\/(p_[a-f0-9]{24})(\/replies|\/pin|\/investors)?$/))) {
    const post = await db.prepare(`SELECT * FROM posts WHERE id = ? AND house_id = ? AND deleted_at IS NULL`).bind(r[1], hid).first();
    if (!post) throw new Fail(404, "That post is gone.", "not_found");
    if (m === "GET" && !r[2]) {
      const { results } = await db.prepare(`SELECT x.id, x.author_id, u.name AS author, x.body, x.created_at FROM replies x LEFT JOIN users u ON u.id = x.author_id WHERE x.post_id = ? AND x.house_id = ? AND x.deleted_at IS NULL ORDER BY x.created_at`).bind(post.id, hid).all();
      if (mem.role !== "viewer") await db.prepare(`INSERT INTO reads (user_id, post_id, read_at) VALUES (?, ?, ?) ON CONFLICT (user_id, post_id) DO UPDATE SET read_at = excluded.read_at`).bind(me.id, post.id, now()).run();
      const author = await db.prepare(`SELECT name FROM users WHERE id = ?`).bind(post.author_id).first();
      return json({ post: { id: post.id, author_id: post.author_id, author: author ? author.name : "", body: post.body, pinned: post.pinned, investors: post.investors, created_at: post.created_at }, replies: results });
    }
    if (m === "POST" && r[2] === "/replies") { const b = text((await body(req)).body, LIMITS.reply); if (!b) throw new Fail(400, "Write something first.", "empty"); const rid = id("x"), t = now();
      await db.batch([db.prepare(`INSERT INTO replies (id, post_id, house_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(rid, post.id, hid, me.id, b, t), db.prepare(`UPDATE posts SET last_at = ? WHERE id = ?`).bind(t, post.id),
        db.prepare(`INSERT INTO reads (user_id, post_id, read_at) VALUES (?, ?, ?) ON CONFLICT (user_id, post_id) DO UPDATE SET read_at = excluded.read_at`).bind(me.id, post.id, t)]);
      return json({ ok: true, id: rid }); }
    if (m === "POST" && r[2] === "/pin") { needAdmin(mem); await db.prepare(`UPDATE posts SET pinned = ? WHERE id = ?`).bind((await body(req)).pinned ? 1 : 0, post.id).run(); return json({ ok: true }); }
    // Only the writer can share a post with investors, because they wrote it for the house. The writer or an admin can stop sharing.
    if (m === "POST" && r[2] === "/investors") { const on = (await body(req)).shared === true;
      if (post.author_id !== me.id && (on || mem.role !== "admin")) throw new Fail(403, "Only the person who wrote it can share it with investors.", "not_yours");
      await db.prepare(`UPDATE posts SET investors = ? WHERE id = ?`).bind(on ? 1 : 0, post.id).run(); return json({ ok: true }); }
    if (m === "DELETE" && !r[2]) { if (post.author_id !== me.id && mem.role !== "admin") throw new Fail(403, "You can delete only your own posts.", "not_yours"); await db.prepare(`UPDATE posts SET deleted_at = ? WHERE id = ?`).bind(now(), post.id).run(); return json({ ok: true }); }
  }
  if (m === "DELETE" && (r = rest.match(/^\/replies\/(x_[a-f0-9]{24})$/))) {
    const rep = await db.prepare(`SELECT author_id FROM replies WHERE id = ? AND house_id = ? AND deleted_at IS NULL`).bind(r[1], hid).first();
    if (!rep) throw new Fail(404, "That reply is gone.", "not_found");
    if (rep.author_id !== me.id && mem.role !== "admin") throw new Fail(403, "You can delete only your own replies.", "not_yours");
    await db.prepare(`UPDATE replies SET deleted_at = ? WHERE id = ?`).bind(now(), r[1]).run(); return json({ ok: true });
  }
  // ---- Tasks ----
  if (m === "GET" && rest === "/tasks") {
    const { results } = await db.prepare(`SELECT t.id, t.title, t.owner_id, u.name AS owner, t.due, t.safety, t.done_at, t.done_by, t.created_by, t.created_at FROM tasks t LEFT JOIN users u ON u.id = t.owner_id
      WHERE t.house_id = ? AND t.deleted_at IS NULL AND (t.done_at IS NULL OR t.done_at > ?) ORDER BY t.done_at IS NOT NULL, t.safety DESC, t.due IS NULL, t.due, t.created_at`).bind(hid, new Date(Date.now() - 14 * 86400000).toISOString()).all();
    return json({ tasks: results });
  }
  const taskFields = async (b) => {
    const title = text(b.title, LIMITS.task); if (!title) throw new Fail(400, "Give the task a title.", "bad_title");
    const due = b.due ? String(b.due) : null; if (due && !isDate(due)) throw new Fail(400, "Pick a real date.", "bad_date");
    let owner = b.owner_id ? String(b.owner_id).slice(0, 40) : null; const om = owner && ((await db.prepare(`SELECT 0 AS investor FROM staff WHERE house_id = ? AND user_id = ? AND kw_role <> 'viewer'`).bind(hid, owner).first()) || await membership(db, hid, owner)); if (owner && (!om || om.investor)) throw new Fail(400, "That person isn't in the house.", "bad_owner");
    return { title, due, owner, safety: b.safety ? 1 : 0 };
  };
  if (m === "POST" && rest === "/tasks") { const f = await taskFields(await body(req)), tid = id("t"); await db.prepare(`INSERT INTO tasks (id, house_id, title, owner_id, due, safety, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, hid, f.title, f.owner, f.due, f.safety, me.id, now()).run(); return json({ ok: true, id: tid }); }
  if ((r = rest.match(/^\/tasks\/(t_[a-f0-9]{24})(\/take|\/done)?$/))) {
    const t = await db.prepare(`SELECT * FROM tasks WHERE id = ? AND house_id = ? AND deleted_at IS NULL`).bind(r[1], hid).first();
    if (!t) throw new Fail(404, "That task is gone.", "not_found");
    if (m === "POST" && r[2] === "/take") { await db.prepare(`UPDATE tasks SET owner_id = ? WHERE id = ?`).bind(me.id, t.id).run(); return json({ ok: true }); }
    if (m === "POST" && r[2] === "/done") { const done = (await body(req)).done !== false; await db.prepare(`UPDATE tasks SET done_at = ?, done_by = ? WHERE id = ?`).bind(done ? now() : null, done ? me.id : null, t.id).run(); return json({ ok: true }); }
    const mine = t.created_by === me.id || mem.role === "admin";
    if (m === "POST" && !r[2]) { if (!mine) throw new Fail(403, "Only the person who added it or an admin can change it.", "not_yours"); const f = await taskFields(await body(req)); await db.prepare(`UPDATE tasks SET title = ?, owner_id = ?, due = ?, safety = ? WHERE id = ?`).bind(f.title, f.owner, f.due, f.safety, t.id).run(); return json({ ok: true }); }
    if (m === "DELETE" && !r[2]) { if (!mine) throw new Fail(403, "Only the person who added it or an admin can delete it.", "not_yours"); await db.prepare(`UPDATE tasks SET deleted_at = ? WHERE id = ?`).bind(now(), t.id).run(); return json({ ok: true }); }
  }
  // ---- Bookings ----
  if (m === "GET" && rest === "/bookings") {
    const from = url.searchParams.get("from") || H.todayIn((await H.readSettings(db, hid)).time_zone), to = url.searchParams.get("to") || new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    if (!isDate(from) || !isDate(to)) throw new Fail(400, "Pick real dates.", "bad_date");
    const [things, bookings] = await Promise.all([
      db.prepare(`SELECT id, name, mode, slot_minutes FROM bookables WHERE house_id = ? AND removed_at IS NULL ORDER BY mode = 'night' DESC, name`).bind(hid).all(),
      db.prepare(`SELECT b.id, b.bookable_id, b.user_id, CASE WHEN b.stay_id IS NULL THEN u.name WHEN ? THEN 'Guest: ' || COALESCE(y.guest_name, '') ELSE 'A guest' END AS who, b.start_at, b.end_at, b.note, b.stay_id IS NOT NULL AS guest FROM bookings b LEFT JOIN users u ON u.id = b.user_id LEFT JOIN stays y ON y.id = b.stay_id WHERE b.house_id = ? AND b.end_at > ? AND b.start_at < ? ORDER BY b.start_at`).bind(mem.role === "admin" && mem.kw_role ? 1 : 0, hid, from, to + "T99").all()]);
    return json({ things: things.results, bookings: bookings.results });
  }
  if (m === "POST" && rest === "/bookables") {
    needAdmin(mem); const b = await body(req), name = text(b.name, LIMITS.bookable), mode = b.mode === "night" ? "night" : "slot", mins = [30, 60, 90, 120].includes(Number(b.slot_minutes)) ? Number(b.slot_minutes) : 60;
    if (!name) throw new Fail(400, "Name the thing to book.", "bad_name");
    const bid = id("b"); await db.prepare(`INSERT INTO bookables (id, house_id, name, mode, slot_minutes, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(bid, hid, name, mode, mins, now()).run(); return json({ ok: true, id: bid });
  }
  if (m === "DELETE" && (r = rest.match(/^\/bookables\/(b_[a-f0-9]{24})$/))) { needAdmin(mem); await db.prepare(`UPDATE bookables SET removed_at = ? WHERE id = ? AND house_id = ?`).bind(now(), r[1], hid).run(); return json({ ok: true }); }
  if (m === "POST" && rest === "/bookings") { const b = await body(req); return json(await book(db, hid, me.id, b, null)); }
  if ((r = rest.match(/^\/bookings\/(k_[a-f0-9]{24})$/))) {
    const bk = await db.prepare(`SELECT * FROM bookings WHERE id = ? AND house_id = ?`).bind(r[1], hid).first();
    if (!bk) throw new Fail(404, "That booking is gone.", "not_found");
    if (bk.user_id !== me.id && mem.role !== "admin") throw new Fail(403, "You can change only your own bookings.", "not_yours");
    if (bk.stay_id) throw new Fail(409, "A guest booked this with a link. Cancel the stay under Free rooms.", "guest_booked");
    if (m === "POST") return json(await book(db, hid, bk.user_id, { ...(await body(req)), bookable_id: bk.bookable_id }, bk));
    if (m === "DELETE") {
      const stmts = [db.prepare(`DELETE FROM booking_units WHERE booking_id = ?`).bind(bk.id), db.prepare(`DELETE FROM bookings WHERE id = ?`).bind(bk.id)];
      // An admin cancelling someone else's booking gives a short reason, and that person sees it on their Home.
      if (bk.user_id !== me.id) {
        const reason = text(url.searchParams.get("reason"), 200); if (!reason) throw new Fail(400, "Give a short reason. The person sees it.", "need_reason");
        const thing = await db.prepare(`SELECT name FROM bookables WHERE id = ?`).bind(bk.bookable_id).first();
        stmts.push(db.prepare(`INSERT INTO notes (id, house_id, user_id, text, created_at) VALUES (?, ?, ?, ?, ?)`).bind(id("n"), hid, bk.user_id, `${me.name || "An admin"} cancelled your ${thing ? thing.name : "booking"} booking (${bk.start_at.replace("T", " ")}): ${reason}`, now()));
      }
      await db.batch(stmts); return json({ ok: true });
    }
  }
  throw new Fail(404, "Not found.", "not_found");
}

// The units a booking covers: each slot start (slot mode) or each night (night mode). Exported for tests.
export function unitsFor(thing, start, end) {
  const out = [];
  if (thing.mode === "night") {
    if (!isDate(start) || !isDate(end) || end <= start) throw new Fail(400, "Pick the first night and the morning you leave.", "bad_range");
    for (let d = new Date(start + "T00:00:00Z"); d < new Date(end + "T00:00:00Z"); d = new Date(d.getTime() + 86400000)) out.push(d.toISOString().slice(0, 10));
    if (out.length > 30) throw new Fail(400, "Book 30 nights at most.", "too_long");
    return out;
  }
  const re = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/, a = String(start).match(re), b = String(end).match(re);
  if (!a || !b || !isDate(a[1]) || !isDate(b[1])) throw new Fail(400, "Pick a start and an end time.", "bad_range");
  const t0 = Date.parse(start + ":00Z"), t1 = Date.parse(end + ":00Z"), step = thing.slot_minutes * 60000;
  if (!(t1 > t0)) throw new Fail(400, "The end must be after the start.", "bad_range");
  if ((Number(a[2]) * 60 + Number(a[3])) % thing.slot_minutes || (t1 - t0) % step) throw new Fail(400, `Book in ${thing.slot_minutes}-minute steps.`, "bad_step");
  if (t1 - t0 > 24 * 3600000) throw new Fail(400, "Book 24 hours at most.", "too_long");
  for (let t = t0; t < t1; t += step) out.push(new Date(t).toISOString().slice(0, 16));
  return out;
}
// One transaction: the booking and one row per unit. The units' primary key refuses a second booking of the same time.
async function book(db, hid, uid, b, old) {
  const thing = await db.prepare(`SELECT * FROM bookables WHERE id = ? AND house_id = ? AND removed_at IS NULL`).bind(String(b.bookable_id || ""), hid).first();
  if (!thing) throw new Fail(404, "That isn't bookable any more.", "not_found");
  const start = String(b.start || ""), end = String(b.end || ""), units = unitsFor(thing, start, end);
  // No bookings in the past (one day of slack for time zones), and at most 10 upcoming bookings per person per thing.
  if (start.slice(0, 10) < new Date(Date.now() - 86400000).toISOString().slice(0, 10)) throw new Fail(400, "Pick a time that hasn't passed.", "past");
  if (!old) { const c = await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE bookable_id = ? AND user_id = ? AND end_at > ?`).bind(thing.id, uid, new Date().toISOString().slice(0, 10)).first(); if (c.n >= 10) throw new Fail(400, "You have 10 upcoming bookings for this already. Cancel one first.", "too_many"); }
  const bid = old ? old.id : id("k"), note = text(b.note, LIMITS.note), stmts = [];
  if (old) stmts.push(db.prepare(`DELETE FROM booking_units WHERE booking_id = ?`).bind(bid), db.prepare(`UPDATE bookings SET start_at = ?, end_at = ?, note = ? WHERE id = ?`).bind(start, end, note, bid));
  else stmts.push(db.prepare(`INSERT INTO bookings (id, house_id, bookable_id, user_id, start_at, end_at, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(bid, hid, thing.id, uid, start, end, note, now()));
  for (const u of units) stmts.push(db.prepare(`INSERT INTO booking_units (bookable_id, unit, booking_id) VALUES (?, ?, ?)`).bind(thing.id, u, bid));
  try { await db.batch(stmts); }
  catch (e) { if (/UNIQUE|PRIMARY KEY|constraint/i.test(String(e && e.message))) throw new Fail(409, "Someone already booked that time. Pick another.", "taken"); throw e; }
  return { ok: true, id: bid };
}
