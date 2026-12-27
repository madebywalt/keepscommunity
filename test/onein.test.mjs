// The one sign-in page, app./signin. Made-up people only.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { makeEnv, houseWithMember, invite, browser, friend, HOST } from "./helpers.mjs";
import { day } from "./routes.mjs";
const CO = "c_one", KW = "https://watch.example.test", CODE = "246810", ONE = "/api/signin/one/";
async function world() {
  const env = makeEnv(), h = await houseWithMember(env, "owner@example.test", "lives@example.test", CO); await invite(env, h.admin, h.hid, "inv@example.test", ["investor"]); await invite(env, h.admin, h.hid, "both@example.test");
  const c = [{ company_id: CO, company: "One Co" }]; Object.assign(env.W.staff, { "runs@example.test": { code: CODE, companies: c }, "both@example.test": { code: CODE, companies: c } }); env.W.asks.length = 0;
  return { env, w: env.W, db: env.DB.raw, ...h };
}
const page = (env, x) => browser(env, { side: "app", ...x });
async function begin(b, email) { const s = await b.post(ONE + "start", { email }); assert.equal(s.status, 200); return { ...s.data, email }; }
const code = (b, s, c = s.demo_code || CODE, x = {}) => b.post(ONE + "code", { ticket: s.ticket, bind: s.bind, code: c, ...x }), go = (b, s, to) => b.post(ONE + "go", { ticket: s.ticket, bind: s.bind, to });
const open = (env, pass, h = {}) => worker.fetch(new Request(HOST.my + "/signin/open", { method: "POST", headers: { origin: HOST.app, "content-type": "application/x-www-form-urlencoded", ...h }, body: new URLSearchParams({ pass }).toString() }), env);
const cookie = (r) => (r.headers.getSetCookie().find((c) => /^__Host-kc_(my|app)=[a-f0-9]{64}/.test(c)) || "").split(";")[0];
const wrong = (s) => ((s.demo_code || CODE) === "111111" ? "222222" : "111111");

test("a resident and an investor: our code, then my., with a session for my. only", async () => {
  for (const email of ["lives@example.test", "inv@example.test"]) { const w = await world(), b = page(w.env), s = await begin(b, email), r = await code(b, s); assert.equal(r.status, 200); assert.deepEqual(r.data.go, [{ to: "my", house: r.data.go[0].house, many: false }]); assert.equal(r.res.headers.get("set-cookie"), null, "no session yet");
    assert.equal((await go(b, s, "app")).status, 400, "our own code never opens app."); const g = await go(b, s, "my"); assert.equal(g.data.action, HOST.my + "/signin/open"); const d = await open(w.env, g.data.fields.pass); assert.equal(d.status, 303); assert.equal(d.headers.get("location"), "/"); const c = cookie(d); assert.match(c, /^__Host-kc_my=/); assert.doesNotMatch(d.headers.get("set-cookie"), /kc_app/);
    const me = await browser(w.env).call("GET", "/api/me", undefined, { cookie: c }); assert.equal(me.data.user.email, email); assert.equal(me.data.houses.length, 1); assert.equal((await page(w.env).call("GET", "/api/me", undefined, { cookie: c.replace("kc_my", "kc_app") })).status, 401); }
});
test("Remember this device: 30 days on my., and 12 hours without it", async () => {
  for (const [remember, age] of [[true, 2592000], [false, 43200], [undefined, 43200]]) { const w = await world(), b = page(w.env), s = await begin(b, "lives@example.test"); await code(b, s, undefined, { remember }); const d = await open(w.env, (await go(b, s, "my")).data.fields.pass); assert.match(d.headers.get("set-cookie"), new RegExp(`Max-Age=${age}$`)); }
});
test("a person with an open invite gets in too, and the invite waits", async () => {
  const w = await world(); await w.admin.post(`/api/h/${w.hid}/invites`, { email: "new@example.test" }); const b = page(w.env), s = await begin(b, "new@example.test"); assert.equal((await code(b, s)).data.go[0].to, "my"); const c = cookie(await open(w.env, (await go(b, s, "my")).data.fields.pass)); assert.equal((await browser(w.env).call("GET", "/api/me", undefined, { cookie: c })).data.invites.length, 1);
});
test("staff: Keeps Watch sends the code; the link goes with a form and our state to Keeps Watch, and only its pass opens app.", async () => {
  const w = await world(), b = page(w.env), s = await begin(b, "runs@example.test"); assert.equal(s.demo_code, undefined, "we sent nothing"); const r = await code(b, s, CODE, { remember: true, label: "Chrome on Mac" }); assert.equal(r.data.go.length, 1); assert.equal(r.data.go[0].to, "app"); assert.ok(r.data.go[0].house); assert.doesNotMatch(JSON.stringify(r.data), /LINK/, "the link stays with us until the button");
  const q = w.w.asks.at(-1)[1]; assert.equal(q.remember, true); assert.equal(q.label, "Chrome on Mac"); assert.ok(q.ip); assert.equal((await go(b, s, "my")).status, 400); const g = await go(b, s, "app"); assert.equal(g.data.action, KW + "/go/in"); assert.match(g.data.fields.link, /^LINK/); assert.match(g.data.fields.state, /^[A-Za-z0-9_-]{43}$/); assert.match(g.res.headers.get("set-cookie"), /^__Host-kc_hop=/); assert.equal((await go(b, s, "app")).status, 400, "once");
  assert.equal(w.db.prepare("SELECT COUNT(*) n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = 'runs@example.test'").get().n, 0, "no session from the code");
});
test("a person with both: one code, two buttons, each place with its own way in", async () => {
  const w = await world(), b = page(w.env), s = await begin(b, "both@example.test"); assert.equal(s.demo_code, undefined, "only one code goes out"); const r = await code(b, s); assert.deepEqual(r.data.go.map((x) => x.to), ["app", "my"]);
  const m = await go(b, s, "my"); assert.match(cookie(await open(w.env, m.data.fields.pass)), /^__Host-kc_my=/); assert.equal((await go(b, s, "app")).status, 200, "the other button still works"); assert.equal((await code(b, s)).status, 400, "the code does not work again");
});
test("just made staff in Keeps Watch, only a resident in our records: gets to app.; removed from both: nothing", async () => {
  const w = await world(); w.w.staff["lives@example.test"] = { code: CODE, companies: [{ company_id: CO, company: "One Co" }] }; let b = page(w.env), s = await begin(b, "lives@example.test"); assert.deepEqual((await code(b, s)).data.go.map((x) => x.to), ["app", "my"]);
  delete w.w.staff["lives@example.test"]; w.db.exec("DELETE FROM members"); b = page(w.env); s = await begin(b, "lives@example.test"); assert.equal(s.demo_code, undefined); assert.equal((await code(b, s)).status, 400);
  const o = page(w.env); w.w.staff["old@example.test"] = { code: CODE, companies: [{ company_id: "c_else", company: "Else" }] }; s = await begin(o, "old@example.test"); assert.deepEqual((await code(o, s)).data.go, [{ to: "app", house: null, many: false }], "no house yet: the door says what to do");
});
test("before the right code, all kinds of person get the same: status, words, the shape of the answer, the work", async () => {
  const shapes = []; for (const email of ["runs@example.test", "lives@example.test", "inv@example.test", "both@example.test", "nobody@example.test"]) { const w = await world(); w.env.MAIL_MODE = "off"; let sql = []; const real = w.env.DB.prepare.bind(w.env.DB), jobs = []; w.env.DB.prepare = (q) => { sql.push(q); return real(q); };
    const ask = async (path, b) => { const n = sql.length, r = await worker.fetch(new Request(HOST.app + ONE + path, { method: "POST", headers: { "x-kc": "1", "content-type": "application/json", "cf-connecting-ip": "10.7.7.7" }, body: JSON.stringify(b) }), w.env, { waitUntil: (p) => jobs.push(p) }); const at = sql.slice(n); return { r, at, j: await r.json() }; };
    const a = await ask("start", { email }), early = w.w.asks.length; await Promise.all(jobs); const seen = [[a.r.status, Object.keys(a.j), a.j.ticket.length, a.j.bind.length, a.r.headers.get("set-cookie")]]; assert.ok(early <= 1); w.w.asks.length = 0;
    for (let i = 0; i < 6; i++) { const c = await ask("code", { ticket: a.j.ticket, bind: a.j.bind, code: "000000" }); seen.push([c.r.status, c.j, c.at]); } assert.equal(w.w.asks.filter((x) => x[0] === "code").length, 5, "one question for each try, and five tries in all"); assert.ok(w.w.asks.every((x) => /^ch_/.test(x[1].challenge))); shapes.push(seen); }
  for (const s of shapes) assert.deepEqual(s, shapes[0]);
});
test("the answer goes out before we ask anybody", async () => {
  const w = await world(); w.env.MAIL_MODE = "off"; const real = w.env.KW_FETCH; let free; const gate = new Promise((r) => (free = r)); w.env.KW_FETCH = async (...a) => { await gate; return real(...a); }; const jobs = [];
  const r = await worker.fetch(new Request(HOST.app + ONE + "start", { method: "POST", headers: { "x-kc": "1", "content-type": "application/json" }, body: JSON.stringify({ email: "runs@example.test" }) }), w.env, { waitUntil: (p) => jobs.push(p) }); assert.equal(r.status, 200); free(); await Promise.all(jobs);
});
test("Keeps Watch is down: a resident still gets in; for everybody else the same words, whatever the email", async () => {
  for (const d of ["throw", "html", 500]) { const w = await world(); w.w.down = d; const b = page(w.env), s = await begin(b, "lives@example.test"); assert.equal((await code(b, s)).status, 200); const out = []; for (const e of ["runs@example.test", "lives@example.test", "nobody@example.test"]) { const p = page(w.env), t = await begin(p, e), r = await code(p, t, wrong(t)); out.push([r.status, r.data]); } assert.equal(out[0][0], 503); for (const o of out) assert.deepEqual(o, out[0]); }
});
test("a used, old, copied or changed step is refused", async () => {
  const w = await world(), b = page(w.env), s = await begin(b, "lives@example.test"), other = "0".repeat(32); assert.equal((await code(b, { ...s, bind: other })).status, 400, "another browser"); assert.equal((await go(b, s, "my")).status, 400, "before the code"); assert.equal((await code(b, s)).status, 200); assert.equal((await code(b, s)).status, 400, "the code works once"); assert.equal((await go(b, { ...s, bind: other }, "my")).status, 400); for (const to of ["", "https://evil.example", "card", "app,my", undefined]) assert.equal((await go(b, s, to)).status, 400);
  const pass = (await go(b, s, "my")).data.fields.pass; assert.equal((await go(b, s, "my")).status, 400, "once"); for (const h of [{ origin: "https://evil.example" }, { origin: "null" }, { origin: HOST.my }]) assert.equal((await open(w.env, pass, h)).status, 403); const none = new Request(HOST.my + "/signin/open", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "pass=" + pass }); assert.equal((await worker.fetch(none, w.env)).status, 403);
  assert.equal(cookie(await open(w.env, pass.replace(/^./, (c) => (c === "a" ? "b" : "a")))), ""); const two = await Promise.all([open(w.env, pass), open(w.env, pass)]); assert.equal(two.filter((r) => cookie(r)).length, 1, "a copied pass works once"); assert.equal(cookie(await open(w.env, pass)), "");
  const g = await worker.fetch(new Request(HOST.my + "/signin/open?pass=" + pass), w.env); assert.equal(g.status, 303); assert.equal(cookie(g), "", "never from an address");
  const c = page(w.env), t = await begin(c, "lives@example.test"); await code(c, t); const p2 = (await go(c, t, "my")).data.fields.pass; w.db.exec("UPDATE tickets SET pass_until = '2020-01-01T00:00:00.000Z'"); assert.equal(cookie(await open(w.env, p2)), "", "older than a minute"); const d = page(w.env), u = await begin(d, "lives@example.test"); w.db.exec("UPDATE tickets SET expires_at = '2020-01-01T00:00:00.000Z'"); assert.equal((await code(d, u)).status, 400); await worker.scheduled({}, w.env); assert.equal(w.db.prepare("SELECT COUNT(*) n FROM tickets").get().n, 0);
});
test("the right code at the same moment twice: one of them wins", async () => { const w = await world(), b = page(w.env), s = await begin(b, "lives@example.test"), r = await Promise.all([code(b, s), code(b, s)]); assert.deepEqual(r.map((x) => x.status).sort(), [200, 400]); });
test("the limits: 100 a network, 5 of our codes for an email from one network, 20 wrong ones", async () => {
  const w = await world(), b = page(w.env, { ip: "10.6.6.6" }), got = []; for (let i = 0; i < 7; i++) got.push(!!(await begin(b, "lives@example.test")).demo_code); assert.deepEqual(got, [true, true, true, true, true, false, false]); w.db.exec("UPDATE limits SET n = 100 WHERE k = 'i:10.6.6.6'"); for (const e of ["lives@example.test", "nobody@example.test", "runs@example.test"]) assert.equal((await b.post(ONE + "start", { email: e })).status, 429);
  const v = await world(), c = page(v.env, { ip: "10.6.6.7" }); let s; for (let i = 0; i < 4; i++) { s = await begin(c, "lives@example.test"); for (let j = 0; j < 5; j++) await code(c, s, wrong(s)); } s = await begin(c, "lives@example.test"); assert.equal((await code(c, s)).status, 400, "20 wrong ones stop it for now"); const x = page(v.env), y = await begin(x, "lives@example.test"); assert.equal((await code(x, y)).status, 200, "another network is free");
});
test("no typed address, no link and no pass stands in plain text in any table, a log or an address, for each kind of person", async () => {
  const lines = [], was = [console.error, console.log]; console.error = console.log = (...a) => lines.push(a.join(" "));
  try { const w = await world(), dump = () => w.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => JSON.stringify(w.db.prepare(`SELECT * FROM ${t.name}`).all())).join("\n");
    const b = page(w.env), s = await begin(b, "stranger@example.test"); await code(b, s, "000000"); assert.doesNotMatch(dump(), /stranger/); await browser(w.env).post("/api/signin/start", { email: "stranger@example.test" }); assert.doesNotMatch(dump(), /stranger/); await w.admin.post(`/api/h/${w.hid}/invites`, { email: "guest@example.test" }); assert.doesNotMatch(JSON.stringify(w.db.prepare("SELECT k FROM limits").all()), /@/);
    const p = page(w.env), t = await begin(p, "runs@example.test"); assert.doesNotMatch(JSON.stringify(w.db.prepare("SELECT * FROM tickets").all()), /runs|"kw"|"own"|@/); await code(p, t); const before = dump(); assert.doesNotMatch(before, /LINKSECRET/); w.w.down = "throw"; await begin(page(w.env), "stranger@example.test"); assert.doesNotMatch(lines.join("\n"), /stranger|runs@|LINK/);
  } finally { [console.error, console.log] = was; }
});
test("only on app. itself, only while Keeps Watch is on, only from our own page", async () => {
  const w = await world(); assert.equal((await browser(w.env).post(ONE + "start", { email: "lives@example.test" })).status, 404); assert.equal((await page(w.env).call("POST", ONE + "start", { email: "lives@example.test" }, { "x-kc": "0" })).status, 403); assert.equal((await page(w.env).post(ONE + "else")).status, 404); assert.equal((await page(w.env).post(ONE + "start", { email: "x" })).status, 400);
  w.env.SIGNIN_OPEN = "off"; assert.equal((await page(w.env).post(ONE + "start", { email: "lives@example.test" })).status, 503); w.env.SIGNIN_OPEN = "on"; w.env.KEEPS_WATCH = "off"; assert.equal((await page(w.env).post(ONE + "start", { email: "lives@example.test" })).status, 404);
});
test("the one link: signed in goes on, else the form; no loop, and nothing in the address", async () => {
  const w = await world(), get = async (host, cookie) => { const r = await worker.fetch(new Request(host + "/signin?email=x@example.test&next=https://evil.example", { headers: cookie ? { cookie } : {} }), w.env); assert.equal(r.status, 303); return r.headers.get("location"); };
  assert.equal(await get(HOST.app), HOST.my + "/signin"); assert.equal(await get(HOST.my), HOST.app + "/signin/email"); assert.equal(await get(HOST.app, w.admin.cookie), "/"); assert.equal(await get(HOST.my, w.member.cookie), "/"); assert.equal(await get(HOST.app, "__Host-kc_was=1"), "/", "a browser that ran a house: app. itself, where Keeps Watch may know it");
  w.w.answer = { person: { id: "p_o", email: "owner2@example.test", name: "" }, companies: [{ company_id: CO, company: "x", role: "owner" }] }; const d = await worker.fetch(new Request(HOST.app + "/keepswatch/open", { method: "POST", headers: { origin: KW, "content-type": "application/x-www-form-urlencoded" }, body: "pass=x" }), w.env); assert.ok(d.headers.getSetCookie().some((c) => /^__Host-kc_was=1; .*Max-Age=43200$/.test(c)));
  for (const [v, age] of [["720", 2592000], ["12", 43200], ["x", 43200]]) { w.env.WAS_HOURS = v; const r = await worker.fetch(new Request(HOST.app + "/keepswatch/open", { method: "POST", headers: { origin: KW, "content-type": "application/x-www-form-urlencoded" }, body: "pass=x" }), w.env); assert.ok(r.headers.getSetCookie().some((c) => c.startsWith("__Host-kc_was=1") && c.endsWith(`Max-Age=${age}`)), v); } const out = await page(w.env).call("POST", "/api/signout", {}, { cookie: "__Host-kc_was=1" }); assert.ok(out.res.headers.getSetCookie().some((c) => /^__Host-kc_was=; .*Max-Age=0$/.test(c)));
});
test("Face ID in the company: only after a good code, to the card on app., and nothing opens", async () => { const w = await world(); w.w.staff["both@example.test"].faceid = true; const b = page(w.env), s = await begin(b, "both@example.test"); assert.equal((await code(b, s, "000000")).status, 400); assert.deepEqual((await code(b, s)).data.go, [{ to: "card" }]); for (const to of ["app", "my", "card"]) assert.equal((await go(b, s, to)).status, 400); });
test("a booking link does not show who is staff: five tries here fill the same counter for every email", async () => {
  const w = await world(), thing = (await w.admin.post(`/api/h/${w.hid}/bookables`, { name: "Guest room", mode: "night" })).data.id, l = await w.admin.post(`/api/h/${w.hid}/stays`, { room: thing, first_night: day(5), leaves_on: day(6), friend: "Quinn" }); assert.equal(l.status, 200, JSON.stringify(l.data)); const out = [];
  for (const [i, e] of ["runs@example.test", "lives@example.test", "both@example.test", "nobody@example.test"].entries()) { const ip = `10.4.4.${i + 1}`, b = page(w.env, { ip }); for (let n = 0; n < 5; n++) await begin(b, e); out.push((await friend(w.env, l.data.url, { email: e, ip }).start()).status); } assert.deepEqual(out, [429, 429, 429, 429]);
});
test("the locked boxes have one length, whoever sent the code, before and after it", async () => {
  const w = await world(), len = new Set(); for (const e of ["runs@example.test", "lives@example.test", "nobody@example.test", "a-much-longer-address-of-nobody@example.test"]) { const b = page(w.env), s = await begin(b, e); len.add(w.db.prepare("SELECT length(box) n FROM tickets WHERE id = ?").get(s.ticket).n); await code(b, s); len.add(w.db.prepare("SELECT length(box) n FROM tickets WHERE id = ?").get(s.ticket).n); } assert.equal(len.size, 1, [...len].join());
});
test("a wrong code never answers fast; the calls closed at Keeps Watch count as a wrong code", async () => {
  const w = await world(); w.env.FLOOR_MS = 120; for (const e of ["runs@example.test", "nobody@example.test"]) { const b = page(w.env), s = await begin(b, e), t = Date.now(); assert.equal((await code(b, s, "000000")).status, 400); assert.ok(Date.now() - t >= 115); }
  w.env.FLOOR_MS = 0; const real = w.env.KW_FETCH; w.env.KW_FETCH = async (u, o) => (u.includes("/v1/app/signin/") ? Response.json({ error: "x" }, { status: 404 }) : real(u, o)); for (const e of ["runs@example.test", "nobody@example.test"]) { const b = page(w.env); assert.equal((await code(b, await begin(b, e), "000000")).status, 400); } const b = page(w.env), s = await begin(b, "lives@example.test"); assert.equal((await code(b, s)).status, 200);
});
test("the door of my.: closed with the sign-in, and a pass that another request took first opens nothing", async () => {
  const w = await world(), b = page(w.env), s = await begin(b, "lives@example.test"); await code(b, s); const pass = (await go(b, s, "my")).data.fields.pass; w.env.SIGNIN_OPEN = "off"; assert.equal(cookie(await open(w.env, pass)), ""); w.env.SIGNIN_OPEN = "on";
  const real = w.env.DB.prepare.bind(w.env.DB); w.env.DB.prepare = (q) => { if (q.startsWith("UPDATE tickets SET pass_hash = NULL")) w.db.exec("UPDATE tickets SET pass_hash = NULL"); return real(q); }; assert.equal(cookie(await open(w.env, pass)), ""); w.env.DB.prepare = real;
});
test("the counters need the key: another key gives another hash", async () => { const { mask } = await import("../src/util.js"); const one = "1".repeat(32), two = "2".repeat(32), a = await mask({ LIMIT_KEY: one }, "x@example.test"); assert.equal(a, await mask({ LIMIT_KEY: one }, " X@example.test")); assert.notEqual(a, await mask({ LIMIT_KEY: two }, "x@example.test")); assert.match(a, /^[a-f0-9]{40}$/); });
