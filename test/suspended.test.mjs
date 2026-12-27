// A company that Keeps Watch suspended: its houses are paused on app. and nothing else changes. Keeps Watch is a stand-in; all data is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { HOUSE_ROUTES, day } from "./routes.mjs";
import { sign, PATH, NAMES as N } from "../src/signup.js";
import worker from "../src/worker.js";
import { makeEnv, houseWithMember, staff, invite, browser, HOST } from "./helpers.mjs";

const NOTE = "Please call us.\n<img src=x onerror=alert(1)>", off = (note = NOTE) => ({ state: "suspended", note }), on = { state: "active", note: null };
async function world(extra = {}) {
  const env = makeEnv(extra), a = await houseWithMember(env), at = `/api/h/${a.hid}`; a.person = await staff(env, "staff@example.test", "staff", a.company); a.boss = await staff(env, "boss@example.test", "admin", a.company); a.viewer = await staff(env, "viewer@example.test", "viewer", a.company);
  await a.member.post(at + "/posts", { body: "hello" }); const db = env.DB.raw;
  // The next request of every session asks Keeps Watch again, as it does a minute later.
  const minute = () => db.exec("UPDATE sessions SET kw_checked_at = '2020-01-01T00:00:00.000Z' WHERE kw_session_id IS NOT NULL");
  const say = (states) => { env.W.states = states; minute(); }, dump = () => JSON.stringify(["houses", "staff", "members", "posts", "tasks", "invites", "rooms"].map((t) => db.prepare(`SELECT * FROM ${t}`).all()));
  return { env, ...a, at, db, say, minute, dump, me: async (b) => (await b.get("/api/me")).data.houses };
}
test("suspended: every house route on app. is refused for everybody, except the owner's download; my. stays open", async () => {
  const w = await world(), before = w.dump(), zero = "0".repeat(24), ids = { room: "r", invite: "i", member: "u", staff: "u", gone: "u", note: "n", post: "p", reply: "x", task: "t", thing: "b", booking: "k" }; w.say({ [w.company]: off() });
  const extra = [["", "GET", "/export"], ["", "POST", "/pay"], ["", "POST", "/download"], ["", "GET", "/download/"]];
  for (const [, m, p, body] of [...HOUSE_ROUTES, ...extra]) { if (p === "/download" && m === "GET") continue; for (const b of [w.admin, w.boss, w.person, w.viewer]) { const r = await b.call(m, w.at + p.replace(/\{(\w+)\}/g, (_, k) => `${ids[k]}_${zero}`), m === "GET" ? undefined : body || {}); assert.equal(r.status, 423, `${m} ${p}`); assert.equal(r.data.error, "house_suspended"); assert.equal(JSON.stringify(r.data).includes("call us"), false); } }
  assert.equal((await w.admin.get(w.at + "/download")).status, 200); for (const b of [w.boss, w.person, w.viewer]) assert.equal((await b.get(w.at + "/download")).status, 403); assert.equal(w.dump(), before, "nothing changed");
  for (const p of ["", "/posts", "/tasks", "/bookings"]) assert.equal((await w.member.get(w.at + p)).status, 200); assert.equal((await w.member.post(w.at + "/posts", { body: "still here" })).status, 200); assert.equal(JSON.stringify((await w.member.get("/api/me")).data).includes("suspend"), false, "residents notice nothing");
});
test("suspended: the owner gets the note, everybody else only that it is paused; nothing more about the house; signing out works", async () => {
  const w = await world(); w.say({ [w.company]: off() });
  assert.deepEqual(await w.me(w.admin), [{ id: w.hid, name: "SAMPLE House", role: "admin", suspended: "owner", note: NOTE }]);
  for (const [b, role] of [[w.boss, "admin"], [w.person, "member"], [w.viewer, "viewer"]]) assert.deepEqual(await w.me(b), [{ id: w.hid, name: "SAMPLE House", role, suspended: "staff" }]);
  w.say({ [w.company]: off(null) }); assert.equal((await w.me(w.admin))[0].note, null); w.say({ [w.company]: off({ a: 1 }) }); assert.equal((await w.me(w.admin))[0].note, null); w.say({ [w.company]: off("x".repeat(5000)) }); assert.equal((await w.me(w.admin))[0].note.length, 1000);
  for (const b of [w.admin, w.person]) { assert.equal((await b.post("/api/signout")).status, 200); assert.equal((await b.get("/api/me")).status, 401); }
});
test("suspended at the sign-in itself, and a new sign-in still works", async () => {
  const w = await world(); w.env.W.states = { [w.company]: off() }; const b = await staff(w.env, "admin@example.test", "owner", w.company); assert.equal((await w.me(b))[0].suspended, "owner"); assert.equal((await b.get(w.at)).status, 423);
  assert.equal((await w.person.get(w.at)).status, 423, "one answer counts for everybody in the company");
});
test("a person in two houses loses only the suspended one; the other company sees nothing", async () => {
  const w = await world(), b = await houseWithMember(w.env, "adminb@example.test", "memberb@example.test"), two = browser(w.env, { side: "app" });
  w.env.W.passes.two = { person: { id: "p_two", email: "two@example.test", name: "" }, companies: [w.company, b.company].map((company_id) => ({ company_id, company: "x", role: "owner" })) }; await two.pass("two");
  w.say({ [w.company]: off(), [b.company]: on }); const hs = await w.me(two); assert.equal(hs.find((h) => h.id === w.hid).suspended, "owner"); assert.equal(hs.find((h) => h.id === b.hid).suspended, undefined);
  assert.equal((await two.get(w.at)).status, 423); assert.equal((await two.post(`/api/h/${b.hid}/posts`, { body: "x" })).status, 200); assert.equal((await b.admin.get(`/api/h/${b.hid}`)).status, 200); assert.equal((await b.admin.get(w.at)).data.error, "not_member", "and learns nothing about the other one");
  assert.deepEqual((await two.get("/api/me")).data.houses.length, 2, "both stand on the page to pick a house");
});
test("no field, an unknown state or no answer changes nothing, before and after", async () => {
  const w = await world(), C = w.company, odd = [undefined, null, [], "x", 5, {}, { [C]: null }, { [C]: "suspended" }, { [C]: {} }, { [C]: { state: "paused" } }, { [C]: { state: "Suspended" } }, { [C]: { state: ["suspended"] } }, { "": off(), "h_1": off() }, { c_else: off() }];
  for (const x of odd) { w.say(x); assert.equal((await w.admin.get(w.at)).status, 200, "never had a state: active. " + JSON.stringify(x)); }
  w.say({ [C]: off() }); assert.equal((await w.admin.get(w.at)).status, 423);
  for (const x of [...odd.slice(0, -1), { c_else: on }]) { w.say(x); assert.equal((await w.admin.get(w.at)).status, 423, "stays suspended. " + JSON.stringify(x)); assert.equal((await w.me(w.admin))[0].note, NOTE); }
  for (const down of ["throw", "html", 500]) { w.say({ [C]: on }); w.env.W.down = down; assert.equal((await w.admin.get(w.at)).status, 503, "no answer opens nothing"); w.env.W.down = null; w.env.W.states = undefined; w.minute(); assert.equal((await w.admin.get(w.at)).status, 423); }
});
test("active again: open at the next question to Keeps Watch, at most a minute later, with nothing deleted", async () => {
  const w = await world(); const inv = (await w.admin.post(w.at + "/invites", { email: "new@example.test" })).data.id, before = w.dump(); w.say({ [w.company]: off() }); assert.equal((await w.admin.get(w.at)).status, 423);
  assert.equal((await w.person.get(w.at)).status, 423); const n = await browser(w.env).signIn("new@example.test"); assert.equal((await n.post(`/api/invites/${inv}/accept`)).status, 200, "an invite that was sent before still works on my.");
  w.env.W.states = { [w.company]: on }; assert.equal((await w.person.get(w.at)).status, 423, "asked less than a minute ago"); w.minute(); for (const b of [w.person, w.admin, w.boss, w.viewer]) assert.equal((await b.get(w.at)).status, 200);
  assert.equal((await w.me(w.admin))[0].suspended, undefined); assert.equal(w.db.prepare("SELECT note FROM companies").get().note, null, "the note is gone"); const now = JSON.parse(w.dump()), was = JSON.parse(before); for (const i of [0, 1, 3, 4, 6]) assert.deepEqual(now[i], was[i]);
});
test("an answer to an older question never covers a newer one", async () => {
  const w = await world(), real = w.env.KW_FETCH; let let_go, gate = new Promise((r) => { let_go = r; }); w.say({ [w.company]: on });
  w.env.KW_FETCH = async (...a) => { const r = await real(...a); await gate; return r; }; const slow = w.person.get(w.at); await new Promise((r) => setTimeout(r, 30)); // asked first, answered last
  w.env.KW_FETCH = real; w.env.W.states = { [w.company]: off() }; assert.equal((await w.admin.get(w.at)).status, 423); let_go(); await slow; assert.equal((await w.admin.get(w.at)).status, 423); assert.equal(w.db.prepare("SELECT state FROM companies").get().state, "suspended");
});
test("the payment stopped too: suspended wins, with no Pay now; when it ends, the closed page is back", async () => {
  const S = "made-up-secret-for-tests-0123456789", env = makeEnv({ SIGNUP_PAY: "on", SIGNUP_SECRET: S }), CO = "c_paid", base = { [N.request]: "req_00000001", [N.company]: CO, [N.at]: new Date().toISOString(), [N.live]: false };
  const send = async (x) => { const raw = JSON.stringify({ ...base, ...x }), t = Math.floor(Date.now() / 1000), r = await worker.fetch(new Request(HOST.app + PATH, { method: "POST", headers: { [N.header]: `t=${t},v1=${await sign(S, t, raw)}` }, body: raw }), env); assert.equal(r.status, 200); return r.json(); };
  const hid = (await send({ [N.type]: N.create, [N.house]: "Sample House", [N.plan]: "monthly", [N.seq]: 1 })).house_id; await send({ [N.type]: N.billing, [N.status]: "stopped", [N.seq]: 2 });
  env.W.states = { [CO]: off() }; const o = await staff(env, "owner@example.test", "owner", CO), h = async () => (await o.get("/api/me")).data.houses[0]; assert.deepEqual(await h(), { id: hid, name: "Sample House", role: "admin", suspended: "owner", note: NOTE }); assert.equal((await o.get(`/api/h/${hid}`)).data.error, "house_suspended"); assert.equal((await o.get(`/api/h/${hid}/download`)).status, 200);
  env.W.states = { [CO]: on }; env.DB.raw.exec("UPDATE sessions SET kw_checked_at = '2020'"); assert.equal((await o.get(`/api/h/${hid}`)).data.error, "house_closed"); assert.equal((await h()).closed, "owner"); assert.ok((await h()).pay_url);
});
test("a staff session that Keeps Watch ended also brings the state along", async () => {
  const w = await world(); w.say({ [w.company]: off() }); w.env.W.ended.add(w.person.kwSession); assert.equal((await w.person.get(w.at)).status, 401); w.env.W.states = undefined; assert.equal((await w.admin.get(w.at)).status, 423);
});
test("the setting off, as it goes live: nothing is saved and nothing closes, also with an old row; only the word on turns it on", async () => {
  const w = await world({ SIGNUP_PAY: "off" }); for (const v of ["off", undefined, "", "ON", "true", true]) { w.env.COMPANY_STATES = v; w.say({ [w.company]: off() }); for (const b of [w.admin, w.person, w.viewer]) assert.equal((await b.get(w.at)).status, 200, String(v)); assert.equal((await w.me(w.admin))[0].suspended, undefined); assert.equal(w.db.prepare("SELECT COUNT(*) AS n FROM companies").get().n, 0); }
  const b = await staff(w.env, "late@example.test", "staff", w.company); assert.equal((await b.get(w.at)).status, 200); assert.equal(w.db.prepare("SELECT COUNT(*) AS n FROM companies").get().n, 0, "a sign-in saves nothing either");
  w.db.prepare("INSERT INTO companies (company_id, state, note, asked_at) VALUES (?, 'suspended', 'old', '2026')").run(w.company); assert.equal((await w.admin.get(w.at)).status, 200); assert.equal(JSON.stringify(await w.me(w.admin)).includes("old"), false);
  w.env.COMPANY_STATES = "on"; w.minute(); assert.equal((await w.admin.get(w.at)).status, 423);
});
test("the setting save: a real answer is saved and nothing closes", async () => {
  const w = await world(); w.env.COMPANY_STATES = "save"; w.say({ [w.company]: off() }); for (const b of [w.admin, w.person, w.viewer]) assert.equal((await b.get(w.at)).status, 200); assert.equal((await w.me(w.admin))[0].suspended, undefined); assert.equal(w.db.prepare("SELECT state FROM companies").get().state, "suspended");
});
