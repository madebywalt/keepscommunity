// Staff access through Keeps Watch, on app. only.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { kwCheck } from "../src/keepswatch.js";
import { makeEnv, browser, houseWithMember, staff, HOST } from "./helpers.mjs";

const CO = "c_house_one";
// A house of company CO with its owner (s.admin) and a resident (s.member). enter() signs a person in on app. with the stand-in's next answer.
async function setup(answer = {}, { company = CO } = {}) {
  const env = makeEnv(), h = await houseWithMember(env, "admin@example.test", "member@example.test", CO), w = env.W; w.calls = 0;
  if (company !== CO) env.DB.raw.prepare("UPDATE houses SET kw_company = ?, kw_started = 0 WHERE id = ?").run(company, h.hid);
  w.answer = { person: { id: "p_1", email: "staff@example.test", name: "Staff Sample" }, companies: [{ company_id: CO, company: "One", role: "staff" }], ...answer };
  const app = () => browser(env, { side: "app" }), enter = async (b = app()) => b.pass("x");
  return { env, w, ...h, at: `/api/h/${h.hid}`, app, enter, n: (t) => env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n };
}
// Makes the next request of the s_ sessions ask Keeps Watch again, as it does a minute later.
const minute = (s) => s.env.DB.raw.exec("UPDATE sessions SET kw_checked_at = '2020-01-01T00:00:00.000Z' WHERE kw_session_id LIKE 's\\_%' ESCAPE '\\'");
const as = (role, extra = {}) => ({ companies: [{ company_id: CO, company: "One", role, ...extra }] });

test("off: the route is not there, and a missing setting counts as off", async () => {
  for (const k of ["KEEPS_WATCH", "KW_API", "KW_APP_ID", "KW_APP_SECRET"]) { const s = await setup(); s.env[k] = k === "KEEPS_WATCH" ? "off" : ""; const b = await s.enter(); assert.equal(b.last.status, 404, k); assert.equal(s.w.calls, 0); assert.equal((await b.get("/api/status")).data.keeps_watch, false); }
});
test("in: staff are members, owner and admin are house admins; none of them becomes a resident", async () => {
  for (const [role, want] of [["staff", "member"], ["admin", "admin"], ["owner", "admin"]]) {
    const s = await setup(as(role)), b = await s.enter(); assert.equal(b.last.status, 200, role);
    const h = (await b.get(s.at)).data; assert.equal(h.role, want); assert.equal(h.staff.find((m) => m.id === h.me).kw_role, role); assert.ok(!h.members.some((m) => m.id === h.me), "staff do not live there");
    assert.equal((await b.post(`${s.at}/rooms`, { name: "x" })).status, want === "admin" ? 200 : 403);
  }
});
test("refused, with nothing stored: every answer that does not clearly say yes", async () => {
  const cases = { "no companies": { companies: undefined }, "empty list": { companies: [] }, "null": { companies: null }, "not a list": { companies: { 0: { company_id: CO, role: "owner" } } }, "another company": { companies: [{ company_id: "c_other", role: "owner" }] },
    "unknown role": as("manager"), "no role": as(undefined), "role from the prototype": as("constructor"), "id is not text": { companies: [{ company_id: [CO], role: "owner" }] }, "id in other case": { companies: [{ company_id: CO.toUpperCase().replace("C_", "c_"), role: "owner" }] },
    "no person": { person: null }, "no email": { person: { id: "p_1" } }, "no person id": { person: { email: "staff@example.test" } }, "no session": { session_id: "" } };
  for (const [name, a] of Object.entries(cases)) { const s = await setup(a), users = s.n("users"), b = await s.enter(); assert.ok([401, 403].includes(b.last.status), `${name}: ${b.last.status}`); assert.equal(b.cookie, "", name); assert.equal(s.n("users"), users, name); assert.equal(s.n("staff"), 1, name); }
  const none = await setup({}, { company: null }); assert.equal((await none.enter()).last.status, 403, "a house with no company");
  for (const down of ["throw", "html", 500, 403, 401]) { const s = await setup(); s.w.down = down; s.w.body = s.w.answer; const b = await s.enter(); assert.ok(b.last.status >= 400, String(down)); assert.equal(b.cookie, ""); }
});
test("a pass opens only the houses of its own company", async () => {
  const s = await setup(as("owner")), other = await houseWithMember(s.env, "b@example.test", "b2@example.test", "c_two");
  const b = await s.enter(); assert.deepEqual((await b.get("/api/me")).data.houses.map((h) => h.id), [s.hid]); assert.equal((await b.get(`/api/h/${other.hid}`)).status, 403);
  // Even when the same person has a staff row or lives in the other house.
  const id = (await b.get("/api/me")).data.user.id; s.env.DB.raw.prepare("INSERT INTO members (house_id, user_id, role, joined_at) VALUES (?, ?, 'member', '2026')").run(other.hid, id); assert.equal((await b.get(`/api/h/${other.hid}`)).status, 403);
  s.env.DB.raw.prepare("INSERT INTO staff (house_id, user_id, role, kw_role, kw_company, joined_at) VALUES (?, ?, 'admin', 'owner', 'c_two', '2026')").run(other.hid, id); assert.equal((await b.get(`/api/h/${other.hid}`)).status, 403);
  s.env.DB.raw.prepare("UPDATE houses SET kw_company = 'c_three' WHERE id = ?").run(s.hid); assert.equal((await b.get(s.at)).status, 403, "the house moved to another company");
});
test("ended in Keeps Watch: access ends at the next check, a minute at most; no answer opens nothing", async () => {
  const s = await setup(as("owner")), b = await s.enter(); assert.equal((await b.get(s.at)).status, 200); const calls = s.w.calls; await b.get(s.at); assert.equal(s.w.calls, calls, "asked at most once a minute"); minute(s);
  for (const d of ["throw", "html", 500]) { s.w.down = d; assert.equal((await b.get(s.at)).status, 503, String(d)); assert.equal((await b.post(`${s.at}/rooms`, { name: "x" })).status, 503); } s.w.down = 200; s.w.body = {}; assert.equal((await b.get(s.at)).status, 503, "200 without a list");
  s.w.down = null; assert.equal((await b.get(s.at)).status, 200, "back when Keeps Watch is back"); s.w.ended.add("s_1"); minute(s);
  assert.equal((await b.post(`${s.at}/rooms`, { name: "x" })).status, 401); s.w.ended.clear(); assert.equal((await b.get(s.at)).status, 401, "the session is gone for good");
  const c = await s.enter(); s.env.KEEPS_WATCH = "off"; assert.equal((await c.get(s.at)).status, 401, "turning the setting off ends it too");
});
test("several requests at once: Keeps Watch is asked once, and all get that answer", async () => {
  for (const [how, want] of [["open", 200], ["ended", 401], ["down", 503]]) {
    const s = await setup(as("owner")), b = await s.enter(); await b.get(s.at); minute(s); if (how === "ended") s.w.ended.add("s_1"); if (how === "down") s.w.down = "throw";
    const real = s.env.KW_FETCH; s.env.KW_FETCH = async (...a) => { await new Promise((r) => setTimeout(r, 40)); return real(...a); }; const calls = s.w.calls;
    assert.deepEqual((await Promise.all(["", "/posts", "/tasks", "/bookings"].map((p) => b.get(s.at + p)))).map((r) => r.status), [want, want, want, want], how); assert.equal(s.w.calls - calls, 1, `${how}: asked once`);
    if (how === "down") { s.w.down = null; assert.equal((await b.get(s.at)).status, 200, "nothing was deleted; the next request asks again"); }
    if (how === "open") { s.env.DB.raw.prepare("UPDATE sessions SET kw_checked_at = '2020-01-01T00:00:00.000Z', kw_asking_at = ? WHERE kw_session_id = 's_1'").run(new Date(Date.now() - 9000).toISOString()); assert.equal((await b.get(s.at)).status, 200, "a request that stopped halfway does not lock the person out"); } }
});
test("the one that asks stops halfway, can't save, or comes back late: nobody is locked out and no old answer counts", async () => {
  const s = await setup(as("owner")), b = await s.enter(), db = s.env.DB.raw, row = () => db.prepare("SELECT kw_checked_at, kw_asking_at FROM sessions WHERE kw_session_id = 's_1'").get(), old = "2020-01-01T00:00:00.000Z"; minute(s);
  db.prepare("UPDATE sessions SET kw_asking_at = ? WHERE kw_session_id = 's_1'").run(new Date(Date.now() - 7400).toISOString()); const calls = s.w.calls; // the page was closed 7.4 seconds ago
  assert.deepEqual((await Promise.all([b.get(s.at), b.get(`${s.at}/posts`)])).map((r) => r.status), [200, 200]); assert.equal(s.w.calls - calls, 1, "one waiting request asks in its place");
  minute(s); const real = s.env.DB.prepare.bind(s.env.DB); let broken = true; s.env.DB.prepare = (q) => { if (broken && q.startsWith("UPDATE sessions SET kw_checked_at")) throw new Error("no writes"); return real(q); };
  assert.ok((await b.get(s.at)).status >= 500); assert.equal(row().kw_asking_at, null); broken = false; assert.equal((await b.get(s.at)).status, 200, "the next click works at once");
  minute(s); const fetch = s.env.KW_FETCH; s.env.KW_FETCH = async (...a) => { db.exec("UPDATE sessions SET kw_asking_at = '2099-01-01T00:00:00.000Z' WHERE kw_session_id = 's_1'"); return fetch(...a); }; // another request took over meanwhile
  assert.equal((await b.get(s.at)).status, 503); assert.deepEqual({ ...row() }, { kw_checked_at: old, kw_asking_at: "2099-01-01T00:00:00.000Z" });
});
test("the minute starts at the question, and the answer is saved also when the person closes the page", async () => {
  const s = await setup(as("owner")), b = await s.enter(); minute(s); const real = s.env.KW_FETCH; let asked; s.env.KW_FETCH = async (...a) => { asked = Date.now(); await new Promise((r) => setTimeout(r, 60)); return real(...a); };
  const kept = [], me = s.env.DB.raw.prepare("SELECT * FROM sessions WHERE kw_session_id = 's_1'").get(); assert.ok(await kwCheck(s.env, me, { waitUntil: (p) => kept.push(p) })); assert.equal(kept.length, 1); await kept[0];
  assert.ok(Date.parse(s.env.DB.raw.prepare("SELECT kw_checked_at AS t FROM sessions WHERE kw_session_id = 's_1'").get().t) <= asked); assert.equal((await b.get(s.at)).status, 200);
});
test("ended in Keeps Watch: the session is deleted at once, also when another person's request finds out", async () => {
  const s = await setup(as("admin")), b = await s.enter(), id = (await b.get("/api/me")).data.user.id, left = () => s.env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE kw_session_id = 's_1'").get().n;
  assert.equal((await s.admin.del(`${s.at}/staff/${id}`)).data.error, "kw_present"); assert.equal(left(), 1); s.w.ended.add("s_1"); assert.equal((await s.admin.del(`${s.at}/staff/${id}`)).status, 200); assert.equal(left(), 0);
  s.w.ended.clear(); assert.equal((await b.get(s.at)).status, 401, "within the same minute");
});
test("the emailed code gives staff no way in, on either address", async () => {
  const s = await setup(as("owner")); await s.enter(); for (const e of ["staff@example.test", "admin@example.test"]) assert.equal((await browser(s.env).post("/api/signin/start", { email: e })).data.demo_code, undefined, "not a resident: no code");
});
test("an invite outlives the sender's sign-out, and ends when they are lowered, cleared, or the house changes company", async () => {
  for (const how of ["signed out", "lowered", "cleared", "no row", "no company", "other company"]) {
    const s = await setup(as("admin")), b = await s.enter(), id = (await b.post(`${s.at}/invites`, { email: "second@example.test" })).data.id, uid = (await b.get("/api/me")).data.user.id, w = await browser(s.env).signIn("second@example.test"), db = s.env.DB.raw;
    if (how === "signed out") { s.w.ended.add("s_1"); await b.post("/api/signout"); }
    if (how === "lowered") { Object.assign(s.w.answer, as("staff")); await s.enter(); assert.deepEqual((await s.admin.get(s.at)).data.invites, []); }
    if (how === "cleared") { s.w.ended.add("s_1"); await s.admin.del(`${s.at}/staff/${uid}`); assert.deepEqual((await s.admin.get(s.at)).data.invites, []); }
    if (how === "no row") db.prepare("DELETE FROM staff WHERE user_id = ?").run(uid);
    if (how === "no company") db.exec("UPDATE houses SET kw_started = 0, kw_company = NULL"); if (how === "other company") db.exec("UPDATE houses SET kw_company = 'c_other'");
    assert.equal((await w.post(`/api/invites/${id}/accept`)).status, how === "signed out" ? 200 : 404, how);
  }
});
test("an admin signs out and in again: their open invites stay", async () => {
  for (const role of ["owner", "admin"]) { const s = await setup(as(role)), b = await s.enter(), id = (await b.post(`${s.at}/invites`, { email: "second@example.test" })).data.id; s.w.ended.add("s_1"); await b.post("/api/signout"); assert.equal((await s.enter()).last.status, 200);
    const w = await browser(s.env).signIn("second@example.test"); assert.equal((await w.post(`/api/invites/${id}/accept`)).status, 200, role); }
});
test("a company that Keeps Watch no longer lists: the place there ends at once, with its invites, tasks and bookings, in the older session too", async () => {
  for (const [name, next] of [["another company", [{ company_id: "c_two", company: "Two", role: "admin" }]], ["none", []], ["unknown role", [{ company_id: CO, company: "One", role: "guest" }]]]) {
    const s = await setup({ companies: [{ company_id: CO, company: "One", role: "admin" }, { company_id: "c_two", company: "Two", role: "admin" }] }), two = await houseWithMember(s.env, "b@example.test", "b2@example.test", "c_two"), b = await s.enter(), uid = b.last.status === 200 && (await b.get("/api/me")).data.user.id;
    const inv = (await b.post(`${s.at}/invites`, { email: "second@example.test" })).data.id, w = await browser(s.env).signIn("second@example.test"), t = (await b.post(`${s.at}/tasks`, { title: "x", owner_id: uid })).data.id; assert.equal((await b.get(`/api/h/${two.hid}`)).status, 200);
    s.w.answer.companies = next; await s.enter();
    for (const [m, p] of [["GET", ""], ["POST", "/rooms"]]) assert.equal((await b.call(m, s.at + p, m === "POST" ? { name: "x" } : undefined)).status, 403, `${name}: the older session`);
    assert.equal((await w.post(`/api/invites/${inv}/accept`)).status, 404, name); const h = (await s.admin.get(s.at)).data; assert.ok(!h.staff.some((x) => x.id === uid)); assert.equal((await s.admin.get(`${s.at}/tasks`)).data.tasks.find((x) => x.id === t).owner_id, null);
    assert.equal((await b.get(`/api/h/${two.hid}`)).status, name === "another company" ? 200 : 403, "the other house follows the answer too");
  }
});
test("a bad answer from Keeps Watch takes no place away", async () => {
  const s = await setup(as("admin")), b = await s.enter(); for (const d of ["throw", "html", 500, 401, 403]) { s.w.down = d; await s.enter(); } s.w.down = null;
  for (const a of [{ person: null, companies: [] }, { person: { id: "p_1" }, companies: [] }, { session_id: "", companies: [] }]) { const keep = s.w.answer; s.w.answer = { ...keep, ...a }; assert.equal((await s.enter()).last.status, 401); s.w.answer = keep; }
  assert.equal((await b.get(s.at)).data.role, "admin");
});
test("guards that need their own test: expired sessions, a lowered sender, changes in the middle, clearing yourself", async () => {
  const s = await setup(as("admin")), b = await s.enter(), db = s.env.DB.raw, uid = (await b.get("/api/me")).data.user.id, robin = await staff(s.env, "robin@example.test", "staff", CO);
  const id = (await b.post(`${s.at}/invites`, { email: "second@example.test" })).data.id, w = await browser(s.env).signIn("second@example.test"); db.prepare("UPDATE staff SET role = 'member' WHERE user_id = ?").run(uid); assert.equal((await w.post(`/api/invites/${id}/accept`)).status, 404, "the sender is not an admin now"); db.prepare("UPDATE staff SET role = 'admin' WHERE user_id = ?").run(uid);
  // The admin loses the role between the check and the write.
  const during = async (sql, act) => { const real = s.env.DB.prepare; let done = false; s.env.DB.prepare = (q) => { if (!done && q.startsWith(sql)) { done = true; db.prepare("UPDATE staff SET role = 'member' WHERE user_id = ?").run(uid); } return real(q); }; const r = await act(); s.env.DB.prepare = real; assert.ok(done); db.prepare("UPDATE staff SET role = 'admin' WHERE user_id = ?").run(uid); return r; };
  await during("INSERT INTO invites", () => b.post(`${s.at}/invites`, { email: "third@example.test" })); assert.equal(db.prepare("SELECT COUNT(*) AS n FROM invites WHERE email = 'third@example.test'").get().n, 0);
  assert.equal((await during("UPDATE staff SET role = ?", () => b.post(`${s.at}/staff/${robin.id}`, { role: "admin" }))).status, 400); assert.equal((await robin.get(s.at)).data.role, "member");
  // Robin signs in again while someone clears the old row: the new place stays.
  s.w.ended.add(robin.kwSession); const batch = s.env.DB.batch; s.env.DB.batch = async (x) => { s.env.DB.batch = batch; db.prepare("UPDATE staff SET kw_session = 'new' WHERE user_id = ?").run(robin.id); return batch(x); }; await b.del(`${s.at}/staff/${robin.id}`); assert.ok((await b.get(s.at)).data.staff.some((x) => x.id === robin.id));
  s.w.ended.add("s_1"); assert.equal((await b.del(`${s.at}/staff/${uid}`)).data.error, "kw_present", "not yourself, also when Keeps Watch says ended"); s.w.ended.clear();
  // A note is dismissed only by the person it is for.
  db.prepare("INSERT INTO notes (id, house_id, user_id, text, created_at) VALUES (?, ?, ?, 'x', '2026')").run("n_" + "a".repeat(24), s.hid, s.memberId); await b.post(`${s.at}/notes/n_${"a".repeat(24)}/seen`); assert.equal((await s.member.get(`${s.at}/notes`)).data.notes.length, 1);
  db.exec("UPDATE sessions SET expires_at = '2026-01-01T00:00:00.000Z'"); for (const x of [b, s.member]) assert.equal((await x.get("/api/me")).status, 401, `${x.side}: the session ran out`);
});
test("roles: an owner or admin can raise staff here; a role lost in Keeps Watch is lost here at the next sign-in", async () => {
  const s = await setup(as("staff")), b = await s.enter(), id = (await b.get(s.at)).data.me, role = async (x) => (await x.get(s.at)).data.role;
  await s.admin.post(`${s.at}/staff/${id}`, { role: "admin" }); assert.equal(await role(b), "admin"); assert.equal(await role(await s.enter()), "admin", "a raise by the house stays");
  Object.assign(s.w.answer, as("owner")); await s.enter(); Object.assign(s.w.answer, as("staff")); await s.enter(); assert.equal(await role(b), "member", "in the old session too");
});
test("raised staff run the house but can't change the staff; roles from Keeps Watch never change here", async () => {
  const s = await setup(as("staff")), b = await s.enter(), id = (await b.get(s.at)).data.me, other = await staff(s.env, "robin@example.test", "staff", CO), boss = await staff(s.env, "taylor@example.test", "admin", CO); await s.admin.post(`${s.at}/staff/${id}`, { role: "admin" });
  assert.equal((await b.post(`${s.at}/rooms`, { name: "x" })).status, 200); s.w.ended.add(other.kwSession);
  for (const r of [await b.post(`${s.at}/staff/${other.id}`, { role: "admin" }), await b.post(`${s.at}/staff/${s.adminId}`, { role: "member" }), await b.del(`${s.at}/staff/${other.id}`)]) assert.equal(r.data.error, "kw_no_admins");
  for (const x of [s.admin, boss]) for (const uid of [s.adminId, boss.id]) assert.equal((await x.post(`${s.at}/staff/${uid}`, { role: "member" })).data.error, "kw_role");
  assert.equal((await boss.del(`${s.at}/staff/${s.adminId}`)).data.error, "kw_present", "a present owner stays"); assert.equal((await boss.del(`${s.at}/staff/${boss.id}`)).data.error, "kw_present", "nobody clears themselves");
  for (const role of ["owner", "", null, ["admin"]]) assert.equal((await s.admin.post(`${s.at}/staff/${other.id}`, { role })).status, 400);
  s.w.down = "throw"; assert.equal((await s.admin.del(`${s.at}/staff/${other.id}`)).status, 503, "no answer: nothing changes"); s.w.down = null; assert.equal((await boss.del(`${s.at}/staff/${other.id}`)).status, 200);
});
test("a person who is cleared gives back tasks and future bookings", async () => {
  const s = await setup(as("staff")), b = await s.enter(), id = (await b.get(s.at)).data.me, t = (await b.post(`${s.at}/tasks`, { title: "x", owner_id: id })).data.id, thing = (await s.admin.post(`${s.at}/bookables`, { name: "Van", mode: "night" })).data.id;
  assert.equal((await b.post(`${s.at}/bookings`, { bookable_id: thing, start: "2099-01-01", end: "2099-01-02" })).status, 200); s.w.ended.add("s_1"); await s.admin.del(`${s.at}/staff/${id}`);
  assert.equal((await s.admin.get(`${s.at}/tasks`)).data.tasks.find((x) => x.id === t).owner_id, null); assert.equal(s.n("bookings") + s.n("booking_units"), 0);
});
test("a resident who is also staff keeps both places apart; an investor tag touches only the resident place", async () => {
  const s = await setup({ ...as("staff"), person: { id: "p_9", email: "member@example.test", name: "x" } }), b = await s.enter(); assert.equal((await b.get("/api/me")).data.user.id, s.memberId, "one person");
  await s.admin.post(`${s.at}/members/${s.memberId}/tags`, { tags: ["investor"] }); assert.equal((await s.member.get(s.at)).data.role, "investor"); assert.equal((await b.get(s.at)).data.role, "member"); assert.equal((await b.get(`${s.at}/tasks`)).status, 200);
  await s.admin.del(`${s.at}/members/${s.memberId}`); assert.equal((await s.member.get(s.at)).status, 403); assert.equal((await b.get(s.at)).status, 200);
});
test("accounts: linked by email once, then by number; another number with the same email is refused", async () => {
  const s = await setup(); await s.enter(); const users = s.n("users"); s.w.answer.person = { id: "p_1", email: "new-address@example.test" }; assert.equal((await s.enter()).last.status, 200); assert.equal(s.n("users"), users);
  s.w.answer.person = { id: "p_2", email: "staff@example.test" }; assert.equal((await s.enter()).last.status, 403);
});

const OPEN = "https://watch.example.test"; // the KW_API of the tests
async function press(s, body = "pass=x", headers = {}, method = "POST") {
  const h = { origin: OPEN, "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "10.8.8.8", ...headers }; for (const k in h) if (h[k] === null) delete h[k];
  return worker.fetch(new Request(HOST.app + "/keepswatch/open", { method, headers: h, body: method === "POST" ? body : undefined }), s.env);
}
const cookieOf = (r) => (r.headers.get("set-cookie") || "").split(";")[0];
test("open: one press lands in the app with a new Lax session for app. only", async () => {
  const s = await setup(as("owner")), r = await press(s); assert.equal(r.status, 303); assert.equal(r.headers.get("location"), "/"); assert.match(r.headers.get("set-cookie"), /^__Host-kc_app=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
  const me = await s.app().call("GET", "/api/me", undefined, { cookie: cookieOf(r) }); assert.equal(me.status, 200); assert.deepEqual(me.data.houses.map((h) => h.id), [s.hid]);
  const two = await houseWithMember(s.env, "b@example.test", "b2@example.test", "c_two"); s.env.DB.raw.prepare("UPDATE houses SET kw_started = 0, kw_company = ? WHERE id = ?").run(CO, two.hid);
  assert.equal((await press(s)).headers.get("location"), "/#/pick", "more than one house: the person picks");
});
test("open: refused unless the post comes from the Keeps Watch account page", async () => {
  for (const origin of [null, "null", "https://keepswatch.com", "https://watch.example.test.evil.example", "http://watch.example.test", "https://watch.example.test:444", "https://account.keepswatch.com", "https://app.example.com", ""]) { const s = await setup(as("owner")), r = await press(s, "pass=x", { origin }); assert.equal(r.status, 403, String(origin)); assert.equal(s.w.calls, 0); assert.equal(cookieOf(r), ""); }
});
test("open: every failure goes to our sign-in page, with no cookie and no pass in the address or the log", async () => {
  const lines = [], real = [console.log, console.error]; console.log = console.error = (...a) => lines.push(a.join(" "));
  try {
    const bad = async (name, s, body = "pass=SECRETPASS", h = {}) => { const r = await press(s, body, h); assert.equal(r.status, 303, name); assert.equal(r.headers.get("location"), name === "other company" ? "/#/notsetup" : (name === "empty list" || name === "unknown role") ? "/#/nohouse" : "/#/signin", name); assert.equal(r.headers.get("set-cookie"), "__Host-kc_none=1; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=10", name); };
    for (const [name, a] of [["other company", { companies: [{ company_id: "c_x", role: "owner" }] }], ["empty list", { companies: [] }], ["unknown role", as("guest")]]) await bad(name, await setup(a));
    for (const d of ["throw", "html", 400, 401, 403, 500]) { const s = await setup(as("owner")); s.w.down = d; await bad(`keeps watch: ${d}`, s); }
    for (const [name, body, h] of [["no pass", ""], ["empty pass", "pass="], ["two passes", "pass=SECRETPASS&pass=b"], ["too long", "pass=" + "x".repeat(9000)], ["json", '{"pass":"SECRETPASS"}', { "content-type": "application/json" }], ["no type", "pass=SECRETPASS", { "content-type": "application/x-www-form-urlencodedx" }]]) { const s = await setup(as("owner")); await bad(name, s, body, h || {}); assert.equal(s.w.calls, 0, name); }
  } finally { [console.log, console.error] = real; }
  assert.doesNotMatch(lines.join("\n"), /SECRETPASS/);
});
test("open: off, it answers like an unknown address", async () => {
  const s = await setup(as("owner")); s.env.KEEPS_WATCH = "off"; const r = await press(s); assert.equal(await r.text(), "<!doctype html>ok"); assert.equal(s.w.calls, 0); assert.equal(cookieOf(r), "");
});
test("the Keeps Watch button's settings show only when it is on, only on app., and never the secret", async () => {
  const s = await setup(), b = s.app(); assert.deepEqual((await b.get("/api/status")).data.watch, { api: "https://watch.example.test", app: "keepscommunity" }); assert.doesNotMatch(JSON.stringify((await b.get("/api/status")).data), /secret/);
  assert.equal((await browser(s.env).get("/api/status")).data.watch, undefined, "not on my.");
  s.env.KW_APP_SECRET = ""; assert.equal((await b.get("/api/status")).data.watch, undefined); assert.equal((await b.get("/api/status")).data.signin_open, false, "app. is closed while Keeps Watch is off"); assert.equal((await browser(s.env).get("/api/status")).data.signin_open, true, "my. is not");
});

test("open and the button both respect the closed door", async () => {
  const s = await setup(as("owner")); s.env.SIGNIN_OPEN = "off"; const r = await press(s); assert.equal(r.headers.get("location"), "/#/signin"); assert.doesNotMatch(r.headers.get("set-cookie"), /kc_app/); assert.equal((await s.enter()).last.status, 503); assert.equal(s.w.calls, 0);
});
test("staff raised here, removed in Keeps Watch and added again start as a member", async () => {
  const s = await setup(as("staff")), b = await s.enter(), id = (await b.get(s.at)).data.me; await s.admin.post(`${s.at}/staff/${id}`, { role: "admin" });
  s.w.ended.add("s_1"); assert.equal((await (await s.enter()).get(s.at)).data.role, "member");
});
test("a house that moves between two companies of one session does not keep the old row's role", async () => {
  const s = await setup({ companies: [{ company_id: CO, role: "owner" }, { company_id: "c_two", role: "staff" }] }); await houseWithMember(s.env, "b@example.test", "b2@example.test", "c_two");
  const b = await s.enter(); assert.equal((await b.get(s.at)).data.role, "admin"); s.env.DB.raw.prepare("UPDATE houses SET kw_started = 0, kw_company = 'c_two' WHERE id = ?").run(s.hid); assert.equal((await b.get(s.at)).status, 403);
});
test("off: no session of app. works, the cleanup deletes them, and residents notice nothing", async () => {
  const s = await setup(as("owner")), b = await s.enter(); await worker.scheduled({}, s.env); assert.equal((await b.get(s.at)).status, 200);
  s.env.KEEPS_WATCH = "off"; await worker.scheduled({}, s.env); s.env.KEEPS_WATCH = "on"; for (const x of [b, s.admin]) assert.equal((await x.get(s.at)).status, 401); assert.equal((await s.member.get(s.at)).status, 200);
});
test("no_app: the button says so, and open goes to our sign-in page", async () => {
  const s = await setup(); s.w.down = 403; s.w.body = { error: "no_app", message: "x" }; const b = await s.enter(); assert.equal(b.last.status, 403); assert.match(b.last.data.message, /isn't on for you yet/); assert.equal(b.cookie, "");
  const r = await press(s); assert.equal(r.headers.get("location"), "/#/signin"); assert.doesNotMatch(r.headers.get("set-cookie"), /kc_app/);
});

test("turned off: any person's request ends every Keeps Watch session, so turning it on again revives none", async () => {
  const s = await setup(as("owner")), b = await s.enter(), c = await s.enter(); s.env.KEEPS_WATCH = "off"; assert.equal((await browser(s.env).get("/api/status")).status, 200);
  s.env.KEEPS_WATCH = "on"; for (const x of [b, c]) assert.equal((await x.get(s.at)).status, 401); assert.equal((await s.member.get(s.at)).status, 200);
  const d = await s.enter(); s.env.KEEPS_WATCH = "off"; await browser(s.env).get("/api/status"); s.env.KEEPS_WATCH = "on"; assert.equal((await d.get(s.at)).status, 401, "a second time too");
});
const started = (extra = {}) => ({ companies: [{ company_id: "c_new", company: "Sample House", role: "owner" }], started_company_id: "c_new", ...extra });
test("sign-up: the owner gets one house, with its company and the started mark set together", async () => {
  const s = await setup(started()), rows = () => s.env.DB.raw.prepare("SELECT id, name, kw_company, kw_started FROM houses WHERE kw_company = 'c_new'").all();
  const [b, b2] = await Promise.all([s.enter(), s.enter()]); assert.deepEqual([b.last.status, b2.last.status], [200, 200]); assert.equal(rows().length, 1, "two at once make one house"); await s.enter(); assert.equal(rows().length, 1, "the same company again opens it");
  assert.deepEqual([rows()[0].name, rows()[0].kw_started], ["Sample House", 1]); const h = await b.get(`/api/h/${rows()[0].id}`); assert.equal(h.data.role, "admin"); assert.equal((await b.get("/api/me")).data.houses.length, 1);
  assert.equal((await b.post(`/api/h/${rows()[0].id}/invites`, { email: "a@example.test" })).status, 200);
});
test("sign-up: no house unless Keeps Watch names a company that this person owns with this app", async () => {
  const co = (role) => [{ company_id: "c_new", company: "x", role }];
  for (const [name, a] of [["not started", started({ started_company_id: null })], ["staff", started({ companies: co("staff") })], ["admin", started({ companies: co("admin") })], ["not in the list", started({ started_company_id: "c_other" })], ["not text", started({ started_company_id: ["c_new"] })]]) {
    const s = await setup(a); assert.equal((await s.enter()).last.status, 403, name); assert.equal(s.n("houses"), 1, name); assert.equal(s.n("users"), 2, name); }
  const linked = await setup({ ...as("owner"), started_company_id: CO }); assert.equal((await linked.enter()).last.status, 200); assert.equal(linked.n("houses"), 1, "a house that has the company is opened, not made again");
});
test("the database refuses a started house without a company, and two started houses for one company", async () => {
  const s = await setup(), db = s.env.DB.raw, add = (co) => db.prepare("INSERT INTO houses (id, name, created_by, created_at, kw_company, kw_started) VALUES (?, 'x', 'x', '2026', ?, 1)").run("h_" + Math.random(), co);
  for (const co of [null, ""]) assert.throws(() => add(co), /needs its company/); add("c_a"); assert.throws(() => add("c_a"), /UNIQUE/);
  assert.throws(() => db.exec("UPDATE houses SET kw_company = NULL WHERE kw_company = 'c_a'"), /needs its company/); assert.throws(() => db.prepare("UPDATE houses SET kw_company = NULL, kw_started = 1 WHERE id = ?").run(s.hid), /needs its company/);
});

test("turned off: the daily cleanup always deletes, and a failed delete does not stop the house", async () => {
  const s = await setup(as("owner")), left = () => s.env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE kw_session_id = 's_1'").get().n; await s.enter();
  const saved = s.env.DB.raw.prepare("SELECT * FROM sessions WHERE kw_session_id = 's_1'").get(); s.env.KEEPS_WATCH = "off"; await s.member.get("/api/status"); assert.equal(left(), 0);
  const cols = Object.keys(saved); s.env.DB.raw.prepare(`INSERT INTO sessions (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run(...cols.map((c) => saved[c])); // written late by a server that was still on
  await worker.scheduled({}, s.env); assert.equal(left(), 0);
  const t = await setup(as("owner")), c = await t.enter(), real = t.env.DB.prepare.bind(t.env.DB); let broken = true; t.env.KEEPS_WATCH = "off";
  t.env.DB.prepare = (q) => { if (broken && q.startsWith("DELETE FROM sessions WHERE kw_session_id IS NOT NULL")) throw new Error("no writes"); return real(q); };
  assert.equal((await t.member.get(t.at)).status, 200); assert.equal((await c.get(t.at)).status, 401); broken = false;
  t.env.DB.raw.prepare(`INSERT INTO sessions (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run(...cols.map((k) => (k === "user_id" ? t.memberId : saved[k])));
  await t.member.get("/api/status"); assert.equal(t.env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE kw_session_id = 's_1'").get().n, 0, "the next request tries again");
});
test("an owner whose house was not made yet is told to create it again; staff are told to ask", async () => {
  for (const [role, want] of [["owner", "kw_not_set_up"], ["admin", "kw_no_house"], ["staff", "kw_no_house"]]) { const s = await setup({ companies: [{ company_id: "c_new", company: "x", role }] }); assert.equal((await s.enter()).last.data.error, want); }
});

// ---- one sign-in across the Keeps apps
const NAV = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }, hopReq = (s, headers = NAV, host = HOST.app) => worker.fetch(new Request(host + "/keepswatch/hop", { headers }), s.env);
const setCookies = (r) => r.headers.getSetCookie(), pick = (r, name) => (setCookies(r).find((c) => c.startsWith(name + "=")) || "").split(";")[0];
test("hop: a signed-out page goes to Keeps Watch with a hash, comes back with a pass, and is in", async () => {
  const s = await setup(as("owner")), r = await hopReq(s); assert.equal(r.status, 302); const to = new URL(r.headers.get("location")), state = to.searchParams.get("state"); assert.equal(to.origin + to.pathname, "https://watch.example.test/go"); assert.deepEqual([...to.searchParams.keys()], ["app", "state"]); assert.equal(to.searchParams.get("app"), "keepscommunity"); assert.match(state, /^[A-Za-z0-9_-]{43}$/);
  const c = setCookies(r); assert.equal(c.length, 1); assert.match(c[0], /^__Host-kc_hop=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=None; Max-Age=600$/); const value = c[0].split(/[=;]/)[1]; assert.ok(!r.headers.get("location").includes(value), "the value itself stays in the browser");
  const { createHash } = await import("node:crypto"); assert.equal(state, createHash("sha256").update(value).digest("base64url"));
  const back = await press(s, `pass=x&state=${state}`, { cookie: `__Host-kc_hop=${value}` }); assert.equal(back.status, 303); assert.equal(back.headers.get("location"), "/"); assert.match(pick(back, "__Host-kc_app"), /=[a-f0-9]{64}$/);
  for (const n of ["__Host-kc_hop", "__Host-kc_none"]) assert.match(setCookies(back).find((x) => x.startsWith(n)), /=; .*Max-Age=0$/, "both are cleared");
});
test("hop: a wrong state, no cookie, two states or an empty one: no redeem, no session, the form, and no new hop for 10 seconds", async () => {
  const s = await setup(as("owner")), r = await hopReq(s), state = new URL(r.headers.get("location")).searchParams.get("state"), cookie = pick(r, "__Host-kc_hop"), other = pick(await hopReq(s), "__Host-kc_hop"), calls = s.w.calls;
  for (const [name, body, c] of [["no cookie", `pass=x&state=${state}`, null], ["another browser's cookie", `pass=x&state=${state}`, other], ["wrong", `pass=x&state=${"A".repeat(43)}`, cookie], ["empty", "pass=x&state=", cookie], ["twice", `pass=x&state=${state}&state=${state}`, cookie], ["no cookie, and the hash of nothing", `pass=x&state=47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU`, null], ["the value, not the hash", `pass=x&state=${cookie.split("=")[1]}`, cookie]]) {
    const x = await press(s, body, c ? { cookie: c } : {}); assert.equal(x.status, 303, name); assert.equal(x.headers.get("location"), "/", name); assert.deepEqual(setCookies(x), ["__Host-kc_none=1; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=10"], name); }
  assert.equal(s.w.calls, calls, "Keeps Watch was not asked");
});
test("hop: never for a script, a frame, a signed-in person, my., while off or closed, or just after 'nobody'; Keeps Watch down shows the form", async () => {
  const s = await setup(as("owner")), b = await s.enter(), calls = s.w.calls;
  const older = await hopReq(s, {}); assert.equal(older.status, 303); assert.equal(older.headers.get("location"), "/"); assert.match(setCookies(older)[0], /^__Host-kc_none=1; .*Max-Age=10$/, "an older browser gets the form");
  for (const h of [{ ...NAV, "sec-fetch-mode": "cors" }, { ...NAV, "sec-fetch-dest": "iframe" }, { ...NAV, "sec-fetch-dest": "empty" }]) assert.equal((await hopReq(s, h)).status, 403);
  for (const h of [{ ...NAV, cookie: b.cookie }, { ...NAV, cookie: "__Host-kc_none=1" }]) { const r = await hopReq(s, h); assert.equal(r.status, 303); assert.equal(r.headers.get("location"), "/"); assert.deepEqual(setCookies(r), []); } assert.equal(s.w.calls, calls);
  assert.equal(await (await hopReq(s, NAV, HOST.my)).text(), "<!doctype html>ok"); for (const d of ["throw", 500, "closed"]) { s.w.closed = d === "closed"; s.w.down = s.w.closed ? null : d; const r = await hopReq(s); s.w.closed = false; assert.equal(r.headers.get("location"), "/"); assert.match(setCookies(r)[0], /^__Host-kc_none=1; .*Max-Age=10$/); } s.w.down = null;
  const status = async (cookie) => (await s.app().call("GET", "/api/status", undefined, cookie ? { cookie } : {})).data.hop; assert.equal(await status(), true); assert.equal(await status("__Host-kc_none=1"), false); assert.equal((await browser(s.env).get("/api/status")).data.hop, undefined);
  s.env.SIGNIN_OPEN = "off"; assert.equal((await hopReq(s)).headers.get("location"), "/"); s.env.SIGNIN_OPEN = "on"; s.env.KEEPS_WATCH = "off"; assert.equal(await (await hopReq(s)).text(), "<!doctype html>ok"); assert.equal(await status(), false);
});
test("the door with GET means nobody is signed in there; the card gets its own state", async () => {
  const s = await setup(as("owner")), r = await press(s, "", {}, "GET"); assert.equal(r.status, 303); assert.equal(r.headers.get("location"), "/"); assert.match(setCookies(r)[0], /^__Host-kc_none=1;/);
  const b = s.app(), st = await b.post("/api/signin/state"); assert.match(st.data.state, /^[A-Za-z0-9_-]{43}$/); const back = await press(s, `pass=x&state=${st.data.state}`, { cookie: b.cookie }); assert.match(pick(back, "__Host-kc_app"), /=[a-f0-9]{64}$/);
  s.env.KEEPS_WATCH = "off"; assert.equal((await s.app().post("/api/signin/state")).status, 404);
});
test("sign out of app. ends the Keeps Watch session too; no answer means no hop for 12 hours; my. never asks", async () => {
  const s = await setup(as("owner")), b = await s.enter(); const r = await b.post("/api/signout"); assert.equal(r.status, 200); assert.ok(s.w.ended.has("s_1")); assert.equal(setCookies(r.res).length, 1);
  for (const d of ["throw", "html", 500]) { const c = await s.enter(), cookie = c.cookie; s.w.down = d; const x = await c.post("/api/signout"); s.w.down = null; assert.equal(x.status, 200); assert.match(setCookies(x.res)[1], /^__Host-kc_none=1; .*Max-Age=43200$/, String(d)); assert.equal((await s.app().call("GET", "/api/me", undefined, { cookie })).status, 401, "our own session ended all the same"); }
  const calls = s.w.calls; await s.member.post("/api/signout"); assert.equal(s.w.calls, calls);
});
test("nobody is stopped for the Terms: a signed-in owner goes straight to the house, and nothing writes a date", async () => {
  const s = await setup(as("owner")), b = await s.enter(), me = (await b.get("/api/me")).data; assert.ok(!("needs_terms" in me)); assert.equal((await b.get(s.at)).status, 200); await b.post("/api/me", { name: "Kept", terms: true }); assert.equal((await b.get("/api/me")).data.user.name, "Kept"); assert.deepEqual(s.env.DB.raw.prepare("SELECT DISTINCT terms_at AS t FROM users").all().map((r) => r.t), [null]);
  const page = (await import("node:fs")).readFileSync(new URL("../public/app.js", import.meta.url), "utf8"); assert.doesNotMatch(page, /Agree and continue|Before you start/); assert.match(page, /By continuing, you agree to the \$\{OWN \? "" : "Keeps Community "\}/); assert.match(page, /terms: "https:\/\/keepscommunity\.com\/terms", privacy: "https:\/\/keepscommunity\.com\/privacy"/);
});
test("the door takes a form only from this app's own Keeps Watch: live and demo never mix", async () => {
  const LIVE = "https://account.keepswatch.com", DEMO = "https://watch-demo.example.test";
  for (const [own, other] of [[LIVE, DEMO], [DEMO, LIVE]]) { const s = await setup(as("owner")); s.env.KW_API = own; const bad = await press(s, "pass=x", { origin: other }); assert.equal(bad.status, 403); assert.equal(s.w.calls, 0); const good = await press(s, "pass=x", { origin: own }); assert.equal(good.status, 303); assert.match(good.headers.get("set-cookie"), /kc_app=/); }
  for (const KW_API of ["http://account.keepswatch.com", "nonsense"]) { const s = await setup(as("owner")); s.env.KW_API = KW_API; for (const origin of [LIVE, "null", "http://account.keepswatch.com"]) assert.equal((await press(s, "pass=x", { origin })).status, 403, `${KW_API} ${origin}`); }
});
test("an answer without a clear list of companies takes nothing away: the place, the booking and the open invite stay", async () => {
  const s = await setup(as("staff")), b = await s.enter(); assert.equal((await b.get("/api/me")).status, 200);
  const db = s.env.DB.raw, rows = () => JSON.stringify([db.prepare("SELECT * FROM staff ORDER BY user_id").all(), db.prepare("SELECT * FROM tasks").all()]);
  assert.equal((await b.post(`/api/h/${s.hid}/tasks`, { title: "mine", mine: true })).status, 200); db.prepare("UPDATE tasks SET owner_id = (SELECT id FROM users WHERE email = 'staff@example.test')").run(); const before = rows(), good = s.w.answer;
  for (const companies of [undefined, null, "text", { 0: 1 }, [null], ["c_x"], [{ role: "owner" }], [{ company_id: ["c_x"], role: "owner" }]]) { s.w.answer = { ...good, companies }; assert.equal((await s.enter()).last.data.error, "kw_refused", JSON.stringify(companies)); assert.equal(rows(), before, JSON.stringify(companies)); }
  s.w.answer = { ...good, companies: [] }; assert.equal((await s.enter()).last.data.error, "kw_no_house"); assert.notEqual(rows(), before, "a clear empty list does end the place");
});
test("sign out with an app session that is over: still no hop for 12 hours; never on my.", async () => {
  const s = await setup(as("owner")), b = await s.enter(); s.env.DB.raw.exec("UPDATE sessions SET expires_at = '2020-01-01T00:00:00.000Z' WHERE side = 'app'"); const r = await b.post("/api/signout"); assert.match(setCookies(r.res)[1], /^__Host-kc_none=1; .*Max-Age=43200$/);
  assert.equal(setCookies((await browser(s.env).post("/api/signout")).res).length, 1); s.env.KEEPS_WATCH = "off"; assert.equal(setCookies((await s.app().post("/api/signout")).res).length, 1);
});
test("the page: one hop in 20 seconds, none without storage, and it remembers only our own pages", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../public/app.js", import.meta.url), "utf8"), part = src.slice(src.indexOf("  const BACK = "), src.indexOf("  async function watchSignin()"));
  const page = (hash, sess) => { const went = [], location = { hash, replace: (x) => went.push(x) }; const { hop, BACK } = new Function("location", "sess", "HOP", "SI", part + "; return { hop, BACK };")(location, sess, true, {}); return { hop, BACK, went }; };
  const mem = () => { const m = {}; return { m, get: (k) => m[k] ?? null, set: (k, v) => { m[k] = v; } }; };
  const a = mem(), p = page("#/board/p_" + "a".repeat(24), a); assert.equal(p.hop(), true); assert.equal(p.hop(), false, "not twice"); assert.deepEqual(p.went, ["/keepswatch/hop"]); assert.equal(a.m.kc_back, "#/board/p_" + "a".repeat(24)); a.m.kc_hop = String(Date.now() - 21000); assert.equal(p.hop(), true);
  assert.equal(page("#/home", { get: () => null, set: () => {} }).hop(), false); for (const x of ["#/pick", "#/new", "#/signin", "#//evil.example", "#/board/<b>", "#/home?x=1", "javascript:1", ""]) { const m = mem(); page(x, m).hop(); assert.equal(m.m.kc_back, undefined, x); }
});
test("why a session ended: 'removed' ends the invites this person sent, only in those companies' houses; any other end leaves them", async () => {
  const many = { companies: [{ company_id: CO, company: "One", role: "admin" }, { company_id: "c_two", company: "Two", role: "admin" }] };
  const world = async (why) => { const s = await setup(many), two = await houseWithMember(s.env, "b@example.test", "b2@example.test", "c_two"), b = await s.enter(), send = async (x, hid, email) => { const r = await x.post(`/api/h/${hid}/invites`, { email }); assert.equal(r.status, 200); return r.data.id; };
    const ids = { mine1: await send(b, s.hid, "n1@example.test"), mine2: await send(b, two.hid, "n2@example.test"), other: await send(s.admin, s.hid, "n3@example.test") }; const sid = `s_${s.w.n}`; s.w.ended.add(sid); if (why !== null) s.w.reasons = why === undefined ? undefined : { [sid]: why };
    return { s, b, ids, two, sid, open: () => s.env.DB.raw.prepare("SELECT id FROM invites WHERE accepted_at IS NULL AND revoked_at IS NULL").all().map((r) => r.id).sort() }; };
  const all = (w) => Object.values(w.ids).sort(), wait = (w) => w.s.env.DB.raw.exec("UPDATE sessions SET kw_checked_at = '2020-01-01T00:00:00.000Z'");
  let w = await world({ reason: "removed", company_ids: [CO] }); wait(w); assert.equal((await w.b.get("/api/me")).status, 401); assert.deepEqual(w.open(), [w.ids.mine2, w.ids.other].sort());
  for (const why of [{ reason: "signed_out" }, { reason: "expired" }, { reason: "something new", company_ids: [CO] }, { reason: "removed", company_ids: ["c_else"] }, { reason: "removed" }, undefined]) { w = await world(why); wait(w); assert.equal((await w.b.get("/api/me")).status, 401); assert.deepEqual(w.open(), all(w), JSON.stringify(why)); }
  // At the moment of joining: signed out first, removed later.
  const join = async (w, id, email) => (await browser(w.s.env).signIn(email)).post(`/api/invites/${id}/accept`);
  w = await world({ reason: "signed_out" }); wait(w); await w.b.get("/api/me"); w.s.w.reasons = { [w.sid]: { reason: "removed", company_ids: [CO] } };
  assert.equal((await join(w, w.ids.mine1, "n1@example.test")).status, 404); assert.equal((await join(w, w.ids.mine2, "n2@example.test")).status, 200, "the other company's house"); assert.equal((await join(w, w.ids.other, "n3@example.test")).status, 200, "somebody else's invite");
  w = await world({ reason: "removed" }); assert.equal((await join(w, w.ids.mine1, "n1@example.test")).status, 404, "no list of companies: refuse"); w = await world({ reason: "expired" }); assert.equal((await join(w, w.ids.mine1, "n1@example.test")).status, 200);
  w = await world({ reason: "signed_out" }); const p = await browser(w.s.env).signIn("n1@example.test"), go = () => p.post(`/api/invites/${w.ids.mine1}/accept`); w.s.w.down = 500; assert.equal((await go()).status, 503, "no answer: nobody joins"); w.s.w.down = null; assert.equal((await go()).status, 200, "and the invite is still open");
});
test("open: a wrong Keeps Watch address in the settings lets nobody in, also without an Origin header", async () => {
  const s = await setup(as("owner"));
  for (const bad of ["not an address", "http://watch.example.test"]) { s.env.KW_API = bad; for (const origin of [null, "null", OPEN]) { const r = await press(s, "pass=x", { origin }); assert.equal(r.status, 403, `${bad} / ${origin}`); assert.equal(r.headers.get("set-cookie"), null); } }
});
