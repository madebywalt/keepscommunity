// House walls and the two addresses, route by route. For every route: the right person gets in (so the test is real); people of another house
// are refused on both addresses; the house's ids do nothing from another house; a session from the other address opens nothing.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import worker from "../src/worker.js";
import { day, soon, PNG, JPG, HOUSE_ROUTES, OTHER_ROUTES } from "./routes.mjs";
import { makeEnv, browser, houseWithMember, staff, invite, HOST, friend } from "./helpers.mjs";

async function world() {
  const env = makeEnv(), a = await houseWithMember(env), b = await houseWithMember(env, "adminb@example.test", "memberb@example.test");
  a.staff = await staff(env, "staffa@example.test", "staff", a.company); b.staff = await staff(env, "staffb@example.test", "staff", b.company); a.gone = await staff(env, "gonea@example.test", "staff", a.company);
  b.investor = await invite(env, b.admin, b.hid, "investorb@example.test", ["investor"]);
  const at = `/api/h/${a.hid}`, id = async (p, body, who = a.admin) => { const r = await who.post(at + p, body); assert.equal(r.status, 200, p); return r.data.id; };
  await a.admin.post(at, { name: "ALPHA house" }); await a.admin.post("/api/me", { name: "ALPHA admin" });
  const ids = { member: a.memberId, staff: a.staff.id, gone: a.gone.id, room: await id("/rooms", { name: "ALPHA room" }), invite: await id("/invites", { email: "alpha-invited@example.test" }), post: await id("/posts", { body: "ALPHA post" }), task: await id("/tasks", { title: "ALPHA task" }), thing: await id("/bookables", { name: "ALPHA thing", mode: "night" }), decision: await id("/decisions", { title: "ALPHA title", body: "ALPHA proposal", closes_at: soon }) };
  await a.admin.post(at + "/settings", { phone: "555 0100 ", address: "ALPHA street 1", email: "alpha-house@example.test", rules: "ALPHA rules" }); await a.admin.post(at + "/logo", { data: PNG });
  ids.reply = await id(`/posts/${ids.post}/replies`, { body: "ALPHA reply" }); ids.booking = await id("/bookings", { bookable_id: ids.thing, start: day(3), end: day(4), note: "ALPHA note" });
  const mine = await id("/bookings", { bookable_id: ids.thing, start: day(5), end: day(6) }, a.member); assert.equal((await a.admin.del(`${at}/bookings/${mine}?reason=ALPHA`)).status, 200);
  ids.note = (await a.member.get(`${at}/notes`)).data.notes[0].id;
  env.W.ended.add(a.gone.kwSession);
  ids.story = await id("/news", { headline: "ALPHA news", body: "ALPHA story", name: "ALPHA name", public_ok: true, photo: JPG });
  await id("/shopping", { name: "ALPHA soap" }); await id("/shopping/basics", { name: "ALPHA coffee" }); { const s = (await a.admin.get(at + "/shopping")).data; ids.item = s.items[0].id; ids.basic = s.basics[0].id; }
  ids.away = await id("/away", { first_day: day(1), last_day: day(3), note: "ALPHA away" }, a.member);
  { const link = async (room, a, z) => { const r = await a_.post(at + "/stays", { room, first_night: day(a), leaves_on: day(z), friend: "ALPHA friend" }); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; }, a_ = a.admin; await id("/offers", { periods: [{ first_night: day(20), leaves_on: day(25) }], guest_note: "ALPHA guest note" }, a.member);
    ids.offer = env.DB.raw.prepare("SELECT id FROM away WHERE house_id = ? AND room_free = 1").get(a.hid).id; a.mate = await invite(env, a.admin, a.hid, "matea@example.test"); await id("/stays/ask", { away_id: ids.offer, first_night: day(24), leaves_on: day(25), friend: "ALPHA friend2", about: "ALPHA about" }, a.mate); ids.ask = (await link(a.memberId, 20, 22)).id; ids.link = (await link(ids.thing, 14, 15)).id; const b1 = await link(ids.thing, 16, 18); ids.booked = b1.id; assert.match((await friend(env, b1.url, { name: "ALPHA guest", email: "alpha-guest@example.test" }).book()).t, /You're booked/); }
  env.DB.raw.prepare("UPDATE stays SET price = 4000 WHERE id = ?").run(ids.booked); { const p = (await a.member.post(at + "/pay", { app: "venmo", name: "@ALPHA-pay" })).data; assert.equal((await a.member.post(at + "/pay", { cid: p.cid, bind: p.bind, code: p.demo_code })).status, 200); await a.admin.post(at + "/pay", { app: "zelle", name: "alpha-pay@example.test" }); }
  const tables = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
  // Everything that belongs to house A, to compare before and after.
  const dump = () => JSON.stringify(tables.map((t) => { const cols = env.DB.raw.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
    if (t === "houses") return env.DB.raw.prepare("SELECT * FROM houses WHERE id = ?").all(a.hid);
    if (t === "booking_units") return env.DB.raw.prepare("SELECT u.* FROM booking_units u JOIN bookings b ON b.id = u.booking_id WHERE b.house_id = ? ORDER BY unit").all(a.hid);
    if (t === "reads") return env.DB.raw.prepare("SELECT r.* FROM reads r JOIN posts p ON p.id = r.post_id WHERE p.house_id = ? ORDER BY r.user_id, r.post_id").all(a.hid);
    return cols.includes("house_id") ? env.DB.raw.prepare(`SELECT * FROM ${t} WHERE house_id = ? ORDER BY 1, 2`).all(a.hid) : []; }));
  return { env, a, b, ids, at, dump, fill: (v) => v == null ? undefined : JSON.parse(JSON.stringify(v).replace(/\{(\w+)\}/g, (_, k) => ids[k])) };
}
const noLeak = (r, name) => assert.doesNotMatch(JSON.stringify(r.data), /ALPHA|alpha|member@example|"admin@example|staffa@/, `${name} leaks`);
// Sends a session's token to the other address, under the other address's cookie name and under its own.
const crossed = (env, from) => { const to = from.side === "app" ? "my" : "app", b = browser(env, { side: to });
  return (m, p, body) => Promise.all([`__Host-kc_${to}=${from.token}`, `__Host-kc_${from.side}=${from.token}`, `__Host-kc_app=${from.token}; __Host-kc_my=${from.token}`].map((cookie) => b.call(m, p, body, { cookie }))); };

for (const [who, m, p, body, other] of HOUSE_ROUTES) test(`wall: ${m} /api/h/:house${p}`, async () => {
  const w = await world(), path = w.fill(p), send = w.fill(body), before = w.dump(), url = w.at + path;
  for (const [name, x] of [["admin of B, app.", w.b.admin], ["staff of B, app.", w.b.staff], ["resident of B, my.", w.b.member], ["investor of B, my.", w.b.investor]]) { const r = await x.call(m, url, send); assert.equal(r.status, 403, name); assert.equal(r.data.error, "not_member", name); noLeak(r, name); }
  for (const side of ["app", "my"]) assert.equal((await browser(w.env, { side }).call(m, url, send)).status, 401, `signed out on ${side}.`);
  // A session of house A itself, carried to the other address.
  for (const [name, x] of [["my. session on app.", w.a.member], ["app. session on my.", w.a.admin], ["staff session on my.", w.a.staff]]) for (const r of await crossed(w.env, x)(m, url, send)) { assert.equal(r.status, 401, name); noLeak(r, name); }
  if (other) for (const [name, x] of [["B's admin", w.b.admin], ["B's resident", w.b.member]]) { const r = await x.call(m, `/api/h/${w.b.hid}${path}`, send); assert.ok(r.status === other || ((x === w.b.member || /^\/stays\/(own|ask)$/.test(p)) && r.status === 403), `A's id from B's address, ${name}: ${r.status}`); noLeak(r, name); }
  else if (m === "GET") for (const x of [w.b.admin, w.b.member]) noLeak(await x.get(`/api/h/${w.b.hid}${path}`), "B's own page");
  // Inside house A: a resident, and staff without the admin role, can't do what only an admin can.
  if (who === "admin" || who === "owner") for (const [name, x] of [["resident of A", w.a.member], ["staff of A", w.a.staff]]) assert.equal((await x.call(m, url, send)).status, 403, `${name}: ${m} ${p}`);
  if (who === "lives" || who === "mate") for (const x of [w.a.admin, w.a.staff]) assert.equal((await x.call(m, url, send)).status, 403);
  if (who === "my") for (const x of [w.a.admin, w.a.staff]) assert.equal((await x.call(m, url, send)).data.error, "wrong_address");
  assert.equal(w.dump(), before, "house A did not change");
  const right = who === "mate" ? [w.a.mate] : who === "my" || who === "lives" || p.startsWith("/notes") ? [w.a.member] : who === "all" && m === "GET" ? [w.a.admin, w.a.staff, w.a.member] : [w.a.admin];
  for (const x of right) { const ok = await x.call(m, url, send); assert.equal(ok.status, 200, `the right person gets in: ${JSON.stringify(ok.data)}`); }
});
for (const [m, p, body] of [["POST", "/posts", { body: "x" }], ["POST", "/tasks", { title: "x" }], ["POST", "/tasks/{task}/take", {}], ["POST", "/posts/{post}/replies", { body: "x" }], ["POST", "/bookings", { bookable_id: "{thing}", start: day(8), end: day(9) }]])
  test(`a resident on my. and staff on app. can both: ${m} ${p}`, async () => { for (const k of ["member", "staff"]) { const w = await world(); assert.equal((await w.a[k].call(m, w.at + w.fill(p), w.fill(body))).status, 200, k); } });
test("wall: ids from another house inside a body are refused", async () => {
  const w = await world(), before = w.dump(), at = `/api/h/${w.b.hid}`, t = (await w.b.admin.post(`${at}/tasks`, { title: "b" })).data.id;
  for (const owner_id of [w.ids.member, w.ids.staff, w.a.adminId]) { assert.equal((await w.b.admin.post(`${at}/tasks`, { title: "x", owner_id })).status, 400); assert.equal((await w.b.admin.post(`${at}/tasks/${t}`, { title: "x", owner_id })).status, 400); }
  const thing = (await w.b.admin.post(`${at}/bookables`, { name: "b", mode: "night" })).data.id, bk = (await w.b.admin.post(`${at}/bookings`, { bookable_id: thing, start: day(1), end: day(2) })).data.id;
  assert.equal((await w.b.admin.post(`${at}/bookings/${bk}`, { bookable_id: w.ids.thing, start: day(3), end: day(4) })).status, 200, "the thing in the body is ignored: a booking stays on its own thing");
  assert.equal(w.env.DB.raw.prepare("SELECT bookable_id FROM bookings WHERE id = ?").get(bk).bookable_id, thing);
  assert.equal((await w.b.admin.post(at, { name: "b", house_id: w.a.hid, id: w.a.hid })).status, 200); assert.equal(w.dump(), before);
});
test("wall: routes outside a house, on both addresses, show and change nothing of another house", async () => {
  const w = await world(), before = w.dump();
  assert.deepEqual(Object.keys((await w.b.member.get("/api/status")).data).sort(), ["app", "keeps_watch", "my", "ok", "side", "signin_open"]);
  for (const b of [w.b.admin, w.b.member]) {
    const me = await b.get("/api/me"); noLeak(me, "me"); assert.deepEqual(me.data.houses.map((h) => h.id), [w.b.hid]); assert.deepEqual(me.data.invites, []);
    await b.post("/api/me", { name: "Bee", id: w.ids.member, house_id: w.a.hid }); assert.notEqual(w.env.DB.raw.prepare("SELECT name FROM users WHERE id = ?").get(w.ids.member).name, "Bee");
    assert.equal((await b.post("/api/houses", { name: "new", id: w.a.hid })).status, 404);
  }
  assert.equal((await w.b.member.post(`/api/invites/${w.ids.invite}/accept`)).status, 404, "an invite works only for its own email");
  noLeak(await browser(w.env).post("/api/signin/start", { email: "member@example.test" }), "sign-in start");
  assert.equal((await w.b.member.post("/api/signin/code", { challenge: w.ids.invite, bind: "x", code: "123456" })).status, 400);
  for (const b of [w.b.admin, w.b.member]) { assert.equal((await b.post("/api/signout")).status, 200); for (const [m, p] of [["GET", "/api/me"], ["POST", "/api/me"], ["POST", `/api/invites/${w.ids.invite}/accept`]]) assert.equal((await b.call(m, p, m === "POST" ? {} : undefined)).status, 401, `${p} signed out`); }
  for (const x of [w.a.admin, w.a.member]) assert.equal((await x.get("/api/me")).status, 200, "signing out ends only your own session"); assert.equal(w.dump(), before);
});
test("the other address: every route outside a house", async () => {
  const w = await world(), before = w.dump(), app = browser(w.env, { side: "app" }), my = browser(w.env), count = (t) => w.env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, sessions = count("sessions"), calls = w.env.W.calls;
  // The emailed code does not exist on app., Keeps Watch does not exist on my. The words are the same for every email.
  const said = []; for (const email of ["member@example.test", "admin@example.test", "nobody@example.test", "not an email"]) { const r = await app.post("/api/signin/start", { email }); assert.equal(r.status, 403); said.push(JSON.stringify(r.data)); }
  assert.equal(new Set(said).size, 1); assert.match(said[0], /wrong_address/); assert.match(said[0], /my\.localhost/); assert.equal(count("codes"), 0 + w.env.DB.raw.prepare("SELECT COUNT(*) AS n FROM codes WHERE used_at IS NOT NULL").get().n, "no new code");
  assert.equal((await my.pass("x")).last.data.error, "wrong_address"); assert.match(my.last.data.message, /app\.localhost/);
  assert.equal((await my.post("/api/signin/state")).data.error, "wrong_address"); for (const p of ["/keepswatch/hop", "/keepswatch/open"]) assert.equal(await (await worker.fetch(new Request(HOST.my + p, { headers: { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" } }), w.env)).text(), "<!doctype html>ok", `my. never goes to Keeps Watch: ${p}`);
  // A real code made on my. can't be used on app.
  const s = await my.post("/api/signin/start", { email: "member@example.test" }); assert.equal((await app.post("/api/signin/code", { challenge: s.data.challenge, bind: s.data.bind, code: s.data.demo_code })).status, 403);
  const open = await worker.fetch(new Request(HOST.my + "/keepswatch/open", { method: "POST", headers: { origin: "https://watch.example.test", "content-type": "application/x-www-form-urlencoded" }, body: "pass=x" }), w.env); assert.equal(await open.text(), "<!doctype html>ok", "one-click open is not there on my."); assert.equal(open.headers.get("set-cookie"), null);
  assert.equal(count("sessions"), sessions); assert.equal(w.env.W.calls, calls, "Keeps Watch was not asked");
  assert.equal((await w.a.admin.post(`/api/invites/${w.ids.invite}/accept`)).data.error, "wrong_address");
  for (const x of [w.a.member, w.a.admin]) for (const [m, p] of [["GET", "/api/me"], ["POST", "/api/me"], ["POST", `/api/invites/${w.ids.invite}/accept`]]) for (const r of await crossed(w.env, x)(m, p, m === "POST" ? { name: "x" } : undefined)) assert.equal(r.status, 401, p);
  for (const r of await crossed(w.env, w.a.member)("POST", "/api/signout", {})) assert.equal(r.status, 200); assert.equal((await w.a.member.get("/api/me")).status, 200, "a sign-out on the other address does not end it");
  assert.equal(w.dump(), before);
});
test("a session row with a wrong side, or none, opens nothing", async () => {
  const w = await world(), db = w.env.DB.raw;
  db.exec("UPDATE sessions SET side = 'app' WHERE side = 'my'"); for (const x of [w.a.member]) { assert.equal((await x.get("/api/me")).status, 401); for (const r of await crossed(w.env, x)("GET", w.at)) assert.equal(r.status, 401, "no Keeps Watch session behind it"); }
  db.exec("UPDATE sessions SET side = 'my' WHERE kw_session_id IS NOT NULL"); for (const r of await crossed(w.env, w.a.admin)("GET", w.at)) assert.equal(r.status, 401);
  db.exec("UPDATE sessions SET side = NULL"); for (const x of [w.a.member, w.a.admin]) assert.equal((await x.get("/api/me")).status, 401);
});
test("a host that is not one of the two gets nothing", async () => {
  const w = await world();
  for (const host of ["http://localhost", "http://evil.example", "http://app.localhost.evil.example", "http://xapp.localhost", "https://keepscommunity.com"]) for (const [m, p] of [["GET", "/"], ["GET", "/api/status"], ["GET", "/api/me"], ["POST", "/api/signin/start"], ["GET", w.at], ["POST", "/keepswatch/open"]]) {
    const r = await worker.fetch(new Request(host + p, { method: m, headers: { "x-kc": "1", origin: "https://watch.example.test", cookie: `__Host-kc_app=${w.a.admin.token}; __Host-kc_my=${w.a.member.token}` }, body: m === "POST" ? "{}" : undefined }), w.env); assert.equal(r.status, 404, host + p); assert.equal(await r.text(), "Not found."); }
  const e = makeEnv({ APP_HOST: "", MY_HOST: undefined }); assert.equal((await browser(e).get("/api/status")).status, 404, "no setting: nothing opens");
});
test("one person, two jobs: the same email runs the house on app. and lives in it on my.", async () => {
  const w = await world(), me = await invite(w.env, w.a.admin, w.a.hid, "admin@example.test", ["tenant"]), at = w.at; assert.equal(me.id, w.a.adminId, "one person in our database");
  assert.equal((await w.a.admin.get(at)).data.role, "admin"); assert.equal((await me.get(at)).data.role, "member"); assert.equal((await me.post(`${at}/rooms`, { name: "x" })).status, 403, "no admin on my."); assert.equal((await me.get(at)).data.members.find((m) => m.id === w.memberId)?.email, undefined);
  await me.post(`${at}/tasks/${w.ids.task}/take`); assert.equal((await me.post(`${at}/leave`)).status, 200); assert.equal((await me.get(at)).status, 403); assert.equal((await w.a.admin.get(at)).status, 200, "still runs the house");
  assert.equal((await w.a.admin.get(`${at}/tasks`)).data.tasks[0].owner_id, w.a.adminId, "and keeps the task"); assert.equal((await w.a.admin.get(`${at}/bookings`)).data.bookings.filter((x) => !x.guest).length, 1);
});
test("who sees an email address: only house admins, and the person", async () => {
  const w = await world(), get = async (x) => (await x.get(w.at)).data, one = (l, id) => l.find((m) => m.id === id);
  const a = await get(w.a.admin); assert.equal(one(a.members, w.ids.member).email, "member@example.test"); assert.equal(one(a.staff, w.ids.staff).email, "staffa@example.test");
  const s = await get(w.a.staff); assert.equal(one(s.members, w.ids.member).email, undefined); assert.equal(one(s.staff, w.ids.staff).email, "staffa@example.test"); assert.equal(one(s.staff, w.a.adminId).email, undefined); assert.deepEqual(s.invites, []);
  const m = await get(w.a.member); assert.deepEqual(Object.keys(m.staff[0]).sort(), ["id", "name"]); assert.doesNotMatch(JSON.stringify(m.staff), /@/); assert.deepEqual(m.invites, []);
});
test("the route list is complete", () => {
  const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8"), src = read("worker.js"), inHouse = src.slice(src.indexOf("async function house("), src.indexOf("export function unitsFor")) + ["decisions.js", "away.js", "stays.js", "pay.js", "setup.js", "shopping.js", "news.js"].map(read).join(""); // the parts with their own file count too; /team is only for a house without Keeps Watch (test/ownstaff.test.mjs)
  // Each route ends in one method check ("DELETE or POST" on a staff person is two). A new route changes this number and needs a line above.
  assert.equal([...inHouse.matchAll(/m === "(GET|POST|DELETE)"/g)].length, HOUSE_ROUTES.length);
  const api = src.slice(src.indexOf("async function api("), src.indexOf("// ---- inside a house: the wall"));
  assert.equal([...api.matchAll(/m === "(?:POST|GET)" && p === "\/api\/|\(r = p\.match\(/g)].length, OTHER_ROUTES.length);
});
test("every file of the page and of the server is code that can run, with no mark of a merge left in it", () => {
  for (const d of ["public", "src", "public/kw", "migrations"]) for (const f of fs.readdirSync(new URL(`../${d}/`, import.meta.url)).filter((x) => /\.(js|css|sql)$/.test(x))) { const u = new URL(`../${d}/${f}`, import.meta.url); assert.doesNotMatch(fs.readFileSync(u, "utf8"), /^(<{7}|={7}|>{7})( |$)/m, f); if (f.endsWith(".js")) execFileSync(process.execPath, ["--check", fileURLToPath(u)], { stdio: "pipe" }); }
});
