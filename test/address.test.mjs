// The addresses of a house: <name>. for staff, my-<name>. for residents. The name chooses the house; the wall still checks the person. Made-up data.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import worker from "../src/worker.js";
import { goodName, addressOf } from "../src/address.js";
import { HOUSE_ROUTES, OTHER_ROUTES } from "./routes.mjs";
import { makeEnv, houseWithMember, staff, invite, browser, HOST } from "./helpers.mjs";

const NAV = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }, on = (n) => `http://${n}.localhost`, KW = "https://watch.example.test"; let passN = 0;
// One browser: a cookie jar for each address, as real browsers keep __Host- cookies.
function surfer(env, who = null) { // who: { email, companies: [[id, role]] }, the person who is signed in at Keeps Watch in this browser
  const jars = {}; let ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const jar = (o) => (jars[o] ||= new Map()), cookie = (o) => [...jar(o)].map(([k, v]) => `${k}=${v}`).join("; ");
  async function req(url, { method = "GET", headers = {}, body } = {}) {
    const u = new URL(url), r = await worker.fetch(new Request(url, { method, headers: { "cf-connecting-ip": ip, ...(cookie(u.origin) ? { cookie: cookie(u.origin) } : {}), ...headers }, body, redirect: "manual" }), env);
    for (const c of r.headers.getSetCookie()) { const m = c.match(/^([^=]+)=([^;]*)/); if (/Max-Age=0/.test(c)) jar(u.origin).delete(m[1]); else jar(u.origin).set(m[1], m[2]); assert.match(c, /Path=\/; HttpOnly; Secure/); assert.doesNotMatch(c, /Domain/i); }
    return r;
  }
  const api = async (o, method, path, b) => { const r = await req(o + path, { method, headers: method === "GET" ? {} : { "x-kc": "1", "content-type": "application/json", origin: o }, body: method === "GET" ? undefined : JSON.stringify(b || {}) }); return { status: r.status, data: await r.json().catch(() => null) }; };
  // Keeps Watch makes a pass for one address: only = the company of that address, or null for app.
  const pass = (only, p = who) => { const k = `own${++passN}`; env.W.passes[k] = { person: { id: "p_" + p.email.replace(/\W/g, "_"), email: p.email, name: "" }, companies: p.companies.map(([company_id, role]) => ({ company_id, company: "SAMPLE", role })), only }; return k; };
  const door = (o, form, origin = KW) => req(o + "/keepswatch/open", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...(origin ? { origin } : {}) }, body: new URLSearchParams(form).toString() });
  // The way in, as in life: our hop, Keeps Watch, and back through the door with a pass and the state.
  async function enter(o) { const h = await req(o + "/keepswatch/hop", { headers: NAV }), to = new URL(h.headers.get("location"), o); if (to.origin !== KW) return { stop: h.headers.get("location") };
    const at = to.searchParams.get("at"), only = at && Object.keys(env.W.urls).find((c) => env.W.urls[c] === at) || null; if (at) assert.equal(at, o); const r = await door(o, { pass: pass(only), state: to.searchParams.get("state") }); return { status: r.status, at: r.headers.get("location") }; }
  return { req, api, jar, pass, door, enter, adopt: (o, c) => { const [k, v] = c.split("="); jar(o).set(k, v); } };
}
const HILL = on("hill-house"), RIVER = on("river-house"), NONE = on("no-such-house"), signed = (s, o) => !!s.jar(o).get("__Host-kc_app");
// Two houses with an address of their own, and a third one that stays on app.
async function world() {
  const env = makeEnv(), a = await houseWithMember(env), b = await houseWithMember(env, "adminb@example.test", "memberb@example.test"), c = await houseWithMember(env, "adminc@example.test", "memberc@example.test"), db = env.DB.raw; env.HOUSE_BASE = "localhost";
  const give = (x, name) => { env.W.urls[x.company] = on(name); db.prepare("UPDATE houses SET address = ? WHERE id = ?").run(name, x.hid); }; give(a, "hill-house"); give(b, "river-house");
  const as = (email, ...companies) => surfer(env, { email, companies }), own = { a: () => as("admin@example.test", [a.company, "owner"]), b: () => as("adminb@example.test", [b.company, "owner"]), c: () => as("adminc@example.test", [c.company, "owner"]), all: () => as("all@example.test", [a.company, "admin"], [b.company, "admin"], [c.company, "admin"]) };
  const lives = async (name, email) => { const s = surfer(env), o = on("my-" + name), q = (await s.api(o, "POST", "/api/signin/start", { email })).data; return { s, o, start: q, r: await s.api(o, "POST", "/api/signin/code", { challenge: q.challenge, bind: q.bind, code: q.demo_code || "000000" }) }; };
  // The owner of a house, at the address of that house.
  const boss = async (k) => { const s = own[k](), o = { a: HILL, b: RIVER, c: HOST.app }[k]; await s.enter(o); return { post: (p, x) => s.api(o, "POST", p, x) }; };
  return { env, db, a, b, c, as, own, boss, give, lives, rows: (t) => JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all()), stale: () => db.exec("UPDATE sessions SET kw_checked_at = '2020' WHERE kw_session_id IS NOT NULL") };
}
const houses = async (s, o) => { const r = await s.api(o, "GET", "/api/me"); return r.status === 200 ? r.data.houses.map((h) => h.id) : r.status; };

test("names: 3 to 30 small letters, numbers and single hyphens; the names that no house gets", () => {
  for (const x of ["hill-house", "3b1", "a".repeat(30), "apple", "myhouse", "www2"]) assert.ok(goodName(x), x);
  for (const x of ["www", "app", "my", "demo", "api", "mail", "admin", "test", "app-test", "app-x", "www-x", "x-test", "my-x", "my-hill", "ab", "a".repeat(31), "a--b", "-ab", "ab-", "Ab1", "a.b", "a_b", "", null, 5]) assert.equal(goodName(x), false, String(x));
});
test("which address: only names that a house can have; off without the setting; app. and my. as before", async () => {
  const env = { APP_HOST: "app.keeps.test", MY_HOST: "my.keeps.test", HOUSE_BASE: "keeps.test" }, at = (h, e = env) => addressOf(e, new URL("https://" + h));
  assert.deepEqual(at("app.keeps.test"), { side: "app", name: null }); assert.deepEqual(at("my.keeps.test"), { side: "my", name: null }); assert.deepEqual(at("hill.keeps.test"), { side: "app", name: "hill" }); assert.deepEqual(at("my-hill.keeps.test"), { side: "my", name: "hill" });
  for (const h of ["keeps.test", "www.keeps.test", "demo.keeps.test", "app-test.keeps.test", "my-test.keeps.test", "my-app.keeps.test", "my-my-hill.keeps.test", "a.hill.keeps.test", "hill.keeps.test.evil.test", "hillkeeps.test", "ab.keeps.test", "my-.keeps.test"]) assert.equal(at(h), null, h);
  for (const x of ["", undefined]) assert.equal(at("hill.keeps.test", { ...env, HOUSE_BASE: x }), null); assert.equal((await worker.fetch(new Request("http://hill.localhost/api/status"), makeEnv())).status, 404);
});
test("two houses, both ways: the right one opens, the other one is refused", async () => {
  const w = await world();
  for (const [me, mine, mineO, otherO, other] of [["a", w.a, HILL, RIVER, w.b], ["b", w.b, RIVER, HILL, w.a]]) {
    const s = w.own[me](); assert.deepEqual(await s.enter(mineO), { status: 303, at: "/" }); assert.deepEqual(w.env.W.asked, { pass: w.env.W.asked.pass, at: mineO }, "Keeps Watch hears the address"); assert.deepEqual(await houses(s, mineO), [mine.hid]);
    assert.equal((await s.api(mineO, "POST", `/api/h/${mine.hid}/posts`, { body: "x" })).status, 200); assert.equal((await s.api(mineO, "GET", `/api/h/${other.hid}`)).data.error, "not_member"); assert.deepEqual((await s.api(mineO, "GET", `/api/h/${mine.hid}/settings`)).data.addresses, { app: mineO + "/", my: mineO.replace("//", "//my-") + "/" });
    const no = await s.enter(otherO); assert.equal(no.at, "/#/nohouse"); assert.equal(signed(s, otherO), false); assert.equal(await houses(s, otherO), 401); assert.deepEqual(await houses(s, mineO), [mine.hid], "the first one stays open"); }
  assert.equal(w.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE side = 'app' AND house_id IS NOT NULL").get().n, 2);
});
test("a pass for one address opens no other one, also when Keeps Watch would let it through", async () => {
  const w = await world(), nope = async (s, o, only) => { const r = await s.door(o, { pass: s.pass(only) }); assert.match(r.headers.get("location"), /^\/#\/(nohouse|signin|notsetup)$/); assert.equal(signed(s, o), false, `${only} on ${o}`); };
  for (const says of [{}, { for_company_id: w.b.company }, { for_company_id: null }, { for_company_id: undefined }, { for_company_id: "c_x" }, { for_company_id: "" }, { for_company_id: 5 }, { for_company_id: [w.a.company] }]) { w.env.W.says = Object.keys(says).length ? says : undefined; const s = w.own.all(); if (says.for_company_id !== undefined || !("for_company_id" in says)) for (const only of [w.b.company, null]) await nope(s, HILL, only); if ("for_company_id" in says) await nope(s, HILL, w.a.company); }
  // On app.: only a clear null. The address of a house whose company is not in the list: no.
  for (const v of [w.a.company, undefined, "", 0, false]) { w.env.W.says = { for_company_id: v }; await nope(w.own.all(), HOST.app, null); } w.env.W.says = { for_company_id: w.a.company, companies: [{ company_id: w.b.company, company: "x", role: "owner" }] }; await nope(w.own.all(), HILL, w.a.company); w.env.W.says = undefined;
  // Saved there and not here, or here and not there: closed.
  w.db.prepare("UPDATE houses SET address = NULL WHERE id = ?").run(w.a.hid); await nope(w.own.a(), HILL, w.a.company); await nope(w.own.a(), HOST.app, null); w.db.prepare("UPDATE houses SET address = 'hill-house' WHERE id = ?").run(w.a.hid); delete w.env.W.urls[w.a.company]; await nope(w.own.a(), HILL, null); await nope(w.own.a(), HOST.app, null);
  // The card on the page takes the same way.
  const s = w.own.b(), r = await s.api(HILL, "POST", "/api/signin/keepswatch", { pass: s.pass(w.b.company) }); assert.deepEqual([r.status, r.data.error], [403, "kw_no_house"]); const ok = await s.api(RIVER, "POST", "/api/signin/keepswatch", { pass: s.pass(w.b.company) }); assert.equal(ok.status, 200); assert.deepEqual(await houses(s, RIVER), [w.b.hid]);
});
test("a person in three houses: each address shows its own one, app. shows only the house without an address, and no sign-in ends a place at another address", async () => {
  const w = await world(), s = w.own.all(), staffRows = () => w.db.prepare("SELECT house_id, kw_role FROM staff WHERE user_id = (SELECT id FROM users WHERE email = 'all@example.test') ORDER BY house_id").all().length;
  for (const o of [HILL, RIVER, HOST.app]) assert.equal((await s.enter(o)).at, "/"); assert.equal(staffRows(), 3); const inv = async (o, h) => (await s.api(o, "POST", `/api/h/${h.hid}/invites`, { email: `new-${h.hid.slice(-4)}@example.test` })).status; assert.equal(await inv(HILL, w.a), 200); assert.equal(await inv(RIVER, w.b), 200); assert.equal(await inv(HOST.app, w.c), 200);
  for (const o of [HOST.app, HILL, RIVER, HOST.app]) { s.jar(o).delete("__Host-kc_app"); assert.equal((await s.enter(o)).at, "/"); } assert.equal(staffRows(), 3); assert.equal(w.db.prepare("SELECT COUNT(*) AS n FROM invites WHERE accepted_at IS NULL AND revoked_at IS NULL").get().n, 3, "the open invites stay");
  for (const [o, h] of [[HILL, w.a], [RIVER, w.b], [HOST.app, w.c]]) { assert.deepEqual(await houses(s, o), [h.hid]); for (const x of [w.a, w.b, w.c]) if (x !== h) for (const [m, p, b] of [["GET", ""], ["GET", "/posts"], ["GET", "/download"], ["POST", "/posts", { body: "x" }]]) assert.equal((await s.api(o, m, `/api/h/${x.hid}${p}`, b)).data.error, "not_member"); }
  // Taken out of one company: the next sign-in on app. ends only that place, and one at an address ends nothing elsewhere.
  const t = w.as("all@example.test", [w.a.company, "admin"], [w.b.company, "admin"]); await t.enter(HOST.app); assert.equal(signed(t, HOST.app), false); assert.equal((await t.enter(HILL)).at, "/"); assert.equal(signed(t, HILL), true); assert.equal(staffRows(), 3);
  const w2 = await world(); w2.db.prepare("UPDATE houses SET address = NULL WHERE id = ?").run(w2.b.hid); delete w2.env.W.urls[w2.b.company]; const all = w2.own.all(); await all.enter(HILL); await all.enter(HOST.app); assert.deepEqual((await houses(all, HOST.app)).sort(), [w2.b.hid, w2.c.hid].sort()); const less = w2.as("all@example.test", [w2.a.company, "admin"], [w2.c.company, "admin"]); await less.enter(HOST.app); assert.deepEqual(w2.db.prepare("SELECT house_id FROM staff WHERE user_id = (SELECT id FROM users WHERE email = 'all@example.test')").all().map((x) => x.house_id).sort(), [w2.a.hid, w2.c.hid].sort());
});
test("a house that gets an address: open sessions on app. lose it at once, the others there stay, and residents notice nothing", async () => {
  const w = await world(), s = w.own.c(), many = w.as("many@example.test", [w.c.company, "staff"], ["c_d", "owner"]); w.db.prepare("INSERT INTO houses (id, name, created_by, created_at, kw_company) VALUES (?, 'D', 'x', '2026', 'c_d')").run("h_" + "d".repeat(24)); await s.enter(HOST.app); await many.enter(HOST.app); assert.equal((await houses(many, HOST.app)).length, 2);
  w.give(w.c, "lake-house"); assert.equal(await houses(s, HOST.app), 401); assert.equal((await s.api(HOST.app, "GET", `/api/h/${w.c.hid}`)).status, 401); assert.deepEqual(await houses(many, HOST.app), ["h_" + "d".repeat(24)]); assert.equal((await many.api(HOST.app, "POST", `/api/h/${w.c.hid}/posts`, { body: "x" })).data.error, "not_member");
  assert.equal((await s.enter(on("lake-house"))).at, "/"); assert.deepEqual(await houses(s, on("lake-house")), [w.c.hid]); assert.equal((await w.c.member.get(`/api/h/${w.c.hid}`)).status, 200, "a resident on my.");
  // Taken back: the session at that address opens nothing, and app. has the house again.
  w.db.prepare("UPDATE houses SET address = NULL WHERE id = ?").run(w.c.hid); delete w.env.W.urls[w.c.company]; assert.equal(await houses(s, on("lake-house")), 401); assert.equal((await s.enter(HOST.app)).at, "/"); assert.deepEqual(await houses(s, HOST.app), [w.c.hid]);
});
test("nobody learns from us which houses exist: another person's house and no house give the same answers", async () => {
  const w = await world(), look = async (s, o) => { const n = new URL(o).hostname.split(".")[0], out = []; for (const [m, p, b] of [["GET", "/api/status"], ["GET", "/api/me"], ["GET", `/api/h/${w.a.hid}`], ["GET", `/api/h/${w.b.hid}`], ["POST", "/api/me", { name: "x" }], ["POST", "/api/signout"], ["POST", "/api/signin/keepswatch", { pass: s.pass(null) }], ["POST", "/api/signin/keepswatch", { pass: s.pass(w.b.company) }]]) { const r = await s.api(o, m, p, b); out.push([p, r.status, r.data]); }
    for (const only of [null, w.b.company]) { const r = await s.door(o, { pass: s.pass(only) }); out.push([r.status, r.headers.get("location"), signed(s, o)]); } return JSON.stringify(out).replaceAll(n, "NAME"); };
  assert.equal(await look(w.own.b(), HILL), await look(w.own.b(), NONE)); const my = async (n, email) => { const { s, o, start, r } = await w.lives(n, email); return JSON.stringify([Object.keys(start).sort(), r.status, r.data, await s.api(o, "GET", "/api/me"), await s.api(o, "GET", "/api/status")]).replaceAll(n, "NAME"); };
  for (const e of ["memberb@example.test", "nobody@example.test"]) assert.equal(await my("hill-house", e), await my("no-such-house", e), e); assert.ok((await w.own.b().enter(NONE)).stop, "Keeps Watch does not know this address, so our page shows the form");
});
test("the door at the address of a house: only from Keeps Watch, only with the state of this browser and this address, never on my-<name>.", async () => {
  const w = await world(), s = w.own.a(); for (const o of [null, "null", HILL, HOST.app, RIVER, "https://evil.example"]) assert.equal((await s.door(HILL, { pass: s.pass(w.a.company) }, o)).status, 403, String(o));
  const hop = async (x, o) => new URL((await x.req(o + "/keepswatch/hop", { headers: NAV })).headers.get("location")).searchParams.get("state"), st = await hop(s, HILL), other = w.own.a(); await other.door(HILL, { pass: other.pass(w.a.company), state: st }); assert.equal(signed(other, HILL), false, "another browser"); await s.door(HILL, { pass: s.pass(w.a.company), state: "A".repeat(43) }); assert.equal(signed(s, HILL), false); await s.door(HILL, { pass: s.pass(w.a.company), state: st }); assert.equal(signed(s, HILL), true);
  const spa = async (o, p, m = "GET") => (await (await s.req(o + p, { method: m, headers: { ...NAV, origin: KW } })).text()).includes("<!doctype html>ok"); for (const o of [on("my-hill-house"), HOST.my]) { assert.ok(await spa(o, "/keepswatch/hop")); assert.ok(await spa(o, "/keepswatch/open", "POST")); assert.equal((await s.api(o, "POST", "/api/signin/keepswatch", { pass: s.pass(w.a.company) })).data.error, "wrong_address"); } for (const p of ["/house/hop", "/house/go?to=hill-house", "/house/open"]) for (const o of [HILL, HOST.app]) assert.ok(await spa(o, p), "the old way is gone");
  const c = w.own.a(); w.env.SIGNIN_OPEN = "off"; await c.door(HILL, { pass: c.pass(w.a.company) }); assert.equal(signed(c, HILL), false); w.env.SIGNIN_OPEN = "on"; w.env.KEEPS_WATCH = "off"; assert.equal(await houses(s, HILL), 401);
});
test("a sign-up at Keeps Watch makes no house at the address of another one", async () => {
  const w = await world(), before = w.rows("houses"), s = w.as("new@example.test", ["c_new", "owner"]); for (const only of ["c_new", w.a.company, null]) { const k = s.pass(only); w.env.W.passes[k].started_company_id = "c_new"; await s.door(HILL, { pass: k }); assert.equal(signed(s, HILL), false); } assert.equal(w.rows("houses"), before);
  const k = s.pass(null); w.env.W.passes[k].started_company_id = "c_new"; await s.door(HOST.app, { pass: k }); assert.equal((await houses(s, HOST.app)).length, 1); assert.equal(w.db.prepare("SELECT address FROM houses WHERE kw_company = 'c_new'").get().address, null, "a new house has no address"); await worker.scheduled({}, w.env); assert.equal(w.db.prepare("SELECT address FROM houses WHERE kw_company = 'c_new'").get().address, null, "and the hourly run gives none");
});
test("residents: the emailed code works at my-<name>., for that house only", async () => {
  const w = await world(), { s, o, r } = await w.lives("hill-house", "member@example.test"); assert.equal(r.status, 200); assert.deepEqual((await s.api(o, "GET", "/api/me")).data.houses.map((h) => h.id), [w.a.hid]); assert.equal((await s.api(o, "POST", `/api/h/${w.a.hid}/posts`, { body: "x" })).status, 200); assert.equal((await s.api(o, "GET", `/api/h/${w.b.hid}`)).data.error, "not_member"); assert.equal((await s.api(o, "GET", `/api/h/${w.a.hid}/settings`)).status, 403);
  const bad = await w.lives("river-house", "member@example.test"); assert.equal(bad.r.data.error, "not_here"); assert.equal((await bad.s.api(bad.o, "GET", "/api/me")).status, 401);
  // An open invite: they sign in there, see that one invite, and join. An invite of another house stays away.
  for (const [k, x] of [["a", w.a], ["b", w.b]]) await (await w.boss(k)).post(`/api/h/${x.hid}/invites`, { email: "new@example.test" }); const n = await w.lives("hill-house", "new@example.test"); assert.equal(n.r.status, 200); const inv = (await n.s.api(n.o, "GET", "/api/me")).data.invites; assert.equal(inv.length, 1); assert.deepEqual(Object.keys(inv[0]).sort(), ["house", "id", "investor"]);
  const other = w.db.prepare("SELECT id FROM invites WHERE house_id = ?").all(w.b.hid).at(-1).id; assert.equal((await n.s.api(n.o, "POST", `/api/invites/${other}/accept`)).status, 404); assert.equal((await n.s.api(n.o, "POST", `/api/invites/${inv[0].id}/accept`)).status, 200); assert.equal((await n.s.api(n.o, "GET", `/api/h/${w.a.hid}`)).status, 200);
  const i = await invite(w.env, await w.boss("a"), w.a.hid, "inv@example.test", ["investor"]); void i; const v = await w.lives("hill-house", "inv@example.test"); assert.equal((await v.s.api(v.o, "GET", `/api/h/${w.a.hid}/tasks`)).data.error, "investor");
});
test("a session opens nothing on another address, whatever cookie name it comes under: every route", async () => {
  const w = await world(), st = w.own.a(), c = w.own.c(); await st.enter(HILL); await c.enter(HOST.app); const li = await w.lives("hill-house", "member@example.test");
  const tok = { app: c.jar(HOST.app).get("__Host-kc_app"), my: w.a.member.token, hill: st.jar(HILL).get("__Host-kc_app"), myhill: li.s.jar(li.o).get("__Host-kc_my") }, home = { app: HOST.app, my: HOST.my, hill: HILL, myhill: on("my-hill-house") }; for (const t of Object.values(tok)) assert.match(t, /^[a-f0-9]{64}$/);
  const routes = [...HOUSE_ROUTES.map(([, m, p, b]) => [m, `/api/h/${w.a.hid}${p.replace(/\{\w+\}/g, "x_" + "0".repeat(24))}`, b]), ...OTHER_ROUTES.filter(([, p]) => p.startsWith("/api/me") || p.includes("invites")).map(([m, p]) => [m, p.replace(/\{\w+\}/g, "i_" + "0".repeat(24)), {}])];
  for (const [from, t] of Object.entries(tok)) for (const [to, o] of [...Object.entries(home), ["river", RIVER], ["myriver", on("my-river-house")], ["none", NONE]]) if (from !== to) for (const [m, p, b] of routes) {
    const r = await worker.fetch(new Request(o + p, { method: m, headers: { cookie: `__Host-kc_app=${t}; __Host-kc_my=${t}`, "x-kc": "1", "content-type": "application/json" }, body: m === "GET" ? undefined : JSON.stringify(b || {}) }), w.env); assert.equal(r.status, 401, `${from} on ${to}: ${m} ${p}`); }
});
test("a place that ends, ends at the address of the house at once; signing out there ends every staff session of the person and Keeps Watch too", async () => {
  const w = await world(), li = await w.lives("hill-house", "member@example.test"), s = w.own.a(); await s.enter(HILL); assert.equal((await s.api(HILL, "DELETE", `/api/h/${w.a.hid}/members/${w.a.memberId}`)).status, 200); assert.equal((await li.s.api(li.o, "GET", "/api/me")).status, 401);
  const sid = () => w.db.prepare("SELECT kw_session_id FROM sessions WHERE house_id = ? AND side = 'app' ORDER BY created_at DESC").get(w.a.hid).kw_session_id; w.env.W.ended.add(sid()); w.stale(); assert.equal(await houses(s, HILL), 401, "removed in Keeps Watch");
  for (const down of [null, "throw"]) { const p = w.own.all(); await p.enter(HILL); await p.enter(RIVER); await p.enter(HOST.app); const at = sid(); w.env.W.down = down; const r = await p.api(HILL, "POST", "/api/signout"); w.env.W.down = null; assert.deepEqual([r.status, r.data], [200, { ok: true }]); assert.equal(w.env.W.ended.has(at), !down); for (const o of [HILL, RIVER, HOST.app]) assert.equal(await houses(p, o), 401); assert.equal((await p.api(HILL, "GET", "/api/status")).data.hop, !down, "no answer from Keeps Watch: nobody comes back in by itself here"); }
  assert.equal((await w.b.member.get("/api/me")).status, 200);
});
test("the rules of app. hold at the address of a house: look-only, suspended, cross-site; and the paid sign-up has no door there", async () => {
  const w = await world(), v = w.as("viewer@example.test", [w.a.company, "viewer"]), s = w.own.a(); await v.enter(HILL); assert.equal((await v.api(HILL, "GET", `/api/h/${w.a.hid}`)).status, 200); assert.equal((await v.api(HILL, "POST", `/api/h/${w.a.hid}/posts`, { body: "x" })).data.error, "look_only");
  await s.enter(HILL); for (const origin of [RIVER, HOST.app, "https://evil.example"]) assert.equal((await s.req(`${HILL}/api/h/${w.a.hid}/posts`, { method: "POST", headers: { "x-kc": "1", origin }, body: "{}" })).status, 403);
  w.env.W.states = { [w.a.company]: { state: "suspended", note: "n" } }; w.stale(); assert.equal((await s.api(HILL, "GET", `/api/h/${w.a.hid}`)).data.error, "house_suspended"); assert.equal((await s.api(HILL, "GET", "/api/me")).data.houses[0].suspended, "owner");
  Object.assign(w.env, { SIGNUP_PAY: "on", SIGNUP_SECRET: "made-up-secret-for-tests-0123456789" }); assert.equal(await (await worker.fetch(new Request(HILL + "/service/signup", { method: "POST", body: "{}" }), w.env)).text(), "<!doctype html>ok");
});
test("a resident who lives in two houses: each my-<name>. shows only its own", async () => {
  const w = await world(), r = await invite(w.env, await w.boss("a"), w.a.hid, "both@example.test"), i = (await (await w.boss("b")).post(`/api/h/${w.b.hid}/invites`, { email: "both@example.test" })).data.id; assert.equal((await r.post(`/api/invites/${i}/accept`)).status, 200); assert.equal((await r.get("/api/me")).data.houses.length, 2);
  for (const [n, hid] of [["hill-house", w.a.hid], ["river-house", w.b.hid]]) { const x = await w.lives(n, "both@example.test"); assert.deepEqual((await x.s.api(x.o, "GET", "/api/me")).data.houses.map((h) => h.id), [hid]); const other = hid === w.a.hid ? w.b.hid : w.a.hid; for (const p of ["", "/posts", "/tasks"]) assert.equal((await x.s.api(x.o, "GET", `/api/h/${other}${p}`)).data.error, "not_member"); assert.equal((await x.s.api(x.o, "POST", `/api/h/${other}/posts`, { body: "x" })).data.error, "not_member"); }
});
test("off, as it goes live first: Keeps Watch gets no address, no house has one, and a saved name changes nothing", async () => {
  const env = makeEnv(), a = await houseWithMember(env); assert.equal("at" in env.W.asked, false); assert.equal(env.DB.raw.prepare("SELECT address FROM houses").get().address, null); env.DB.raw.exec("UPDATE houses SET address = 'hill-house'");
  assert.equal((await a.admin.get(`/api/h/${a.hid}/settings`)).data.addresses, undefined); assert.equal((await a.admin.get("/api/me")).data.houses.length, 1); assert.equal((await staff(env, "admin@example.test", "owner", a.company)).last.status, 200); assert.equal((await worker.fetch(new Request(HILL + "/api/status"), env)).status, 404);
  const r = await worker.fetch(new Request(HOST.app + "/keepswatch/hop", { headers: NAV }), env); assert.equal(new URL(r.headers.get("location")).searchParams.has("at"), false);
});
test("the script that gives an address: only a house id and a good name, it shows the house first, and it says when it did not work", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kc-")), log = path.join(dir, "log"), w = path.join(dir, "w"), h = "h_" + "a".repeat(24);
  const run = (env, ...a) => { fs.writeFileSync(log, ""); const r = spawnSync("bash", [new URL("../scripts/give-address.sh", import.meta.url).pathname, ...a], { env: { ...process.env, W: w, ...env }, encoding: "utf8" }); return { ok: r.status === 0, said: r.stdout, sql: fs.readFileSync(log, "utf8") }; };
  const fake = (name, done) => fs.writeFileSync(w, `#!/usr/bin/env bash\necho "\${@: -1}" >> ${log}\ncase "\${@: -1}" in *"SELECT name"*) echo '[{"results":[${name ? `{"name":"${name}"}` : ""}]}]';; *) echo '[{"results":[{"done": ${done}}]}]';; esac\n`, { mode: 0o755 }); fake("Hill House", 1);
  let r = run({}, h, "hill-house"); assert.ok(r.ok && /Hill House/.test(r.said) && !/UPDATE/.test(r.sql), "shows it first"); r = run({ YES: "1" }, h, "hill-house"); assert.ok(r.ok); assert.match(r.sql, /SET address = 'hill-house' WHERE id = 'h_a{24}'/); assert.match(run({ YES: "1" }, h, "none").sql, /SET address = NULL WHERE id/);
  for (const a of [["x", "hill-house"], [h, "my-hill"], [h, "x'; DROP"], [h], [h, "app"], []]) { r = run({ YES: "1" }, ...a); assert.equal(r.ok, false, a.join()); assert.equal(r.sql, ""); } fake("", 0); r = run({ YES: "1" }, h, "hill-house"); assert.equal(r.ok, false); assert.doesNotMatch(r.sql, /UPDATE/); fake("Hill House", 0); assert.equal(run({ YES: "1" }, h, "hill-house").ok, false); fs.rmSync(dir, { recursive: true });
});
