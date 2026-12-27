import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv as env0, browser, houseWithMember, resident, HOST } from "./helpers.mjs";
// These people live in a house, so they get codes.
const makeEnv = (extra) => resident(env0(extra), "person@example.test", "x@example.test", "y@example.test", "v@example.test");

test("code sign-in makes a session; signed out without it", async () => {
  const env = makeEnv(), b = browser(env);
  assert.equal((await b.get("/api/me")).status, 401);
  await b.signIn("person@example.test");
  const me = await b.get("/api/me");
  assert.equal(me.status, 200); assert.equal(me.data.user.email, "person@example.test");
  assert.match(b.cookie, /^__Host-kc_my=[a-f0-9]{64}$/);
  await b.post("/api/signout"); assert.equal((await b.get("/api/me")).status, 401);
});
test("cookie is secure, http-only", async () => {
  const env = makeEnv(), b = browser(env);
  const s = await b.post("/api/signin/start", { email: "x@example.test" });
  const r = await b.post("/api/signin/code", { challenge: s.data.challenge, bind: s.data.bind, code: s.data.demo_code });
  const c = r.res.headers.get("set-cookie"); assert.match(c, /HttpOnly/); assert.match(c, /Secure/); assert.match(c, /SameSite=Lax/);
});
test("only a hash is stored", async () => {
  const env = makeEnv(), b = browser(env);
  const s = await b.post("/api/signin/start", { email: "x@example.test" });
  const row = env.DB.raw.prepare("SELECT * FROM codes WHERE id = ?").get(s.data.challenge);
  assert.notEqual(row.code_hash, s.data.demo_code); assert.ok(!JSON.stringify(row).includes(s.data.demo_code));
});
test("code is tied to the browser that asked, one use, 5 tries", async () => {
  const env = makeEnv(), a = browser(env), other = browser(env);
  const s = await a.post("/api/signin/start", { email: "x@example.test" });
  assert.equal((await other.post("/api/signin/code", { challenge: s.data.challenge, bind: "wrongbind", code: s.data.demo_code })).status, 400);
  assert.equal((await a.post("/api/signin/code", { challenge: s.data.challenge, bind: s.data.bind, code: s.data.demo_code })).status, 200);
  assert.equal((await a.post("/api/signin/code", { challenge: s.data.challenge, bind: s.data.bind, code: s.data.demo_code })).status, 400, "second use refused");
  const s2 = await a.post("/api/signin/start", { email: "y@example.test" });
  const wrong = s2.data.demo_code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 4; i++) assert.equal((await a.post("/api/signin/code", { challenge: s2.data.challenge, bind: s2.data.bind, code: wrong })).status, 400);
  assert.equal((await a.post("/api/signin/code", { challenge: s2.data.challenge, bind: s2.data.bind, code: s2.data.demo_code })).status, 200, "5th try still works");
  const s3 = await a.post("/api/signin/start", { email: "z@example.test" });
  for (let i = 0; i < 5; i++) await a.post("/api/signin/code", { challenge: s3.data.challenge, bind: s3.data.bind, code: wrong });
  assert.equal((await a.post("/api/signin/code", { challenge: s3.data.challenge, bind: s3.data.bind, code: s3.data.demo_code })).status, 400, "after 5 wrong tries the right code fails");
});
test("expired code fails", async () => {
  const env = makeEnv(), a = browser(env);
  const s = await a.post("/api/signin/start", { email: "x@example.test" });
  env.DB.raw.prepare("UPDATE codes SET expires_at = '2000-01-01T00:00:00Z'").run();
  assert.equal((await a.post("/api/signin/code", { challenge: s.data.challenge, bind: s.data.bind, code: s.data.demo_code })).status, 400);
});
test("same answer for any email; limits by email and by network", async () => {
  const env = makeEnv(), a = browser(env);
  const r1 = await a.post("/api/signin/start", { email: "nobody@example.test" });
  assert.deepEqual(Object.keys(r1.data).filter((k) => k !== "demo_code").sort(), ["bind", "challenge"]);
  for (let i = 0; i < 4; i++) await a.post("/api/signin/start", { email: "nobody@example.test" });
  const over = await a.post("/api/signin/start", { email: "nobody@example.test" });
  assert.equal(over.status, 200); assert.equal(over.data.demo_code, undefined, "over the email limit: same answer, no code");
  const net = browser(env, { ip: "10.9.9.9" }); let ok = 0, last;
  for (let i = 0; i < 101; i++) { last = await net.post("/api/signin/start", { email: `p${i}@example.test` }); ok += last.status === 200; }
  assert.equal(ok, 100, "a whole house on one Wi-Fi"); assert.equal(last.status, 429);
  assert.equal((await browser(env, { ip: "10.9.9.8" }).post("/api/signin/start", { email: "p1@example.test" })).status, 200, "another network goes on");
});
test("cross-site writes refused", async () => {
  const env = makeEnv(), a = browser(env);
  assert.equal((await a.call("POST", "/api/signin/start", { email: "x@example.test" }, { "x-kc": "0" })).status, 403);
  assert.equal((await a.call("POST", "/api/signin/start", { email: "x@example.test" }, { origin: "https://evil.example" })).status, 403);
});
test("identities keep provider and subject apart from our id", async () => {
  const env = makeEnv(); await browser(env).signIn("x@example.test");
  const row = env.DB.raw.prepare("SELECT * FROM identities").get();
  assert.equal(row.provider, "email"); assert.equal(row.subject, "x@example.test"); assert.match(row.user_id, /^u_/);
  assert.equal(env.DB.raw.prepare("SELECT kw_account FROM users WHERE email = 'x@example.test'").get().kw_account, null);
});
test("no demo code outside workers.dev or localhost, or when mail is live", async () => {
  const { default: worker } = await import("../src/worker.js");
  const env = makeEnv({ MY_HOST: "my.example.com", CODE_PEPPER: "k".repeat(32) });
  const res = await worker.fetch(new Request("https://my.example.com/api/signin/start", { method: "POST", headers: { "x-kc": "1", "content-type": "application/json", origin: "https://my.example.com" }, body: JSON.stringify({ email: "x@example.test" }) }), env);
  assert.equal(res.status, 200); assert.equal((await res.json()).demo_code, undefined);
});
test("20 wrong codes from one network stop that network for 15 minutes, and nobody else", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2030-01-01T10:01:00Z") });
  const env = makeEnv(), a = browser(env, { ip: "10.5.5.5" }), fresh = () => env.DB.raw.exec("DELETE FROM limits WHERE k LIKE 'e:%'");
  const right = async (b) => { fresh(); const s = await b.post("/api/signin/start", { email: "v@example.test" }); return (await b.post("/api/signin/code", { challenge: s.data.challenge, bind: s.data.bind, code: s.data.demo_code })).status; };
  for (let r = 0; r < 4; r++) { const s = await a.post("/api/signin/start", { email: "v@example.test" }); const wrong = s.data.demo_code === "000000" ? "111111" : "000000"; for (let i = 0; i < 5; i++) await a.post("/api/signin/code", { challenge: s.data.challenge, bind: s.data.bind, code: wrong }); }
  assert.equal(await right(a), 400, "even the right code fails from the guessing network");
  assert.equal(await right(browser(env, { ip: "10.6.6.6" })), 200, "the person signs in from their own network");
  t.mock.timers.setTime(Date.parse("2030-01-01T10:16:00Z"));
  assert.equal(await right(a), 200, "the block ends by itself");
});
test("sign-in closed: same plain answer for every email, no code, no demo code", async () => {
  const env = makeEnv({ SIGNIN_OPEN: "off", MAIL_MODE: "off" }), b = browser(env);
  const st = await b.get("/api/status"); assert.equal(st.data.signin_open, false);
  for (const e of ["person@example.test", "nobody@example.test"]) {
    const r = await b.post("/api/signin/start", { email: e });
    assert.equal(r.status, 503); assert.equal(r.data.demo_code, undefined); assert.equal(r.data.error, "closed"); assert.match(r.data.message, /isn.t open yet/);
  }
  assert.equal((await b.post("/api/signin/code", { challenge: "x", bind: "y", code: "123456" })).status, 503);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM codes").first(); assert.equal(n.n, 0);
});
test("no demo code when MAIL_MODE is off, even on workers.dev", async () => {
  const env = makeEnv({ MAIL_MODE: "off" }), b = browser(env);
  const r = await b.post("/api/signin/start", { email: "person@example.test" });
  assert.equal(r.data.demo_code, undefined);
});
test("codes go only to open invites and current residents and investors; everyone gets the same answer", async () => {
  const env = env0(), start = async (email) => { const r = await browser(env).post("/api/signin/start", { email }); return { status: r.status, keys: Object.keys(r.data).filter((k) => k !== "demo_code").sort(), code: !!r.data.demo_code }; };
  const { admin, hid, memberId } = await houseWithMember(env);
  await admin.post(`/api/h/${hid}/invites`, { email: "invited@example.test" });
  for (const [email, gets] of [["admin@example.test", false], ["member@example.test", true], ["invited@example.test", true], ["stranger@example.test", false]])
    assert.deepEqual(await start(email), { status: 200, keys: ["bind", "challenge"], code: gets }, email);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM codes WHERE email = 'stranger@example.test'").first()).n, 0, "nothing is stored for a stranger");
  const inv = (await admin.get(`/api/h/${hid}`)).data.invites[0];
  await admin.del(`/api/h/${hid}/invites/${inv.id}`); await admin.del(`/api/h/${hid}/members/${memberId}`);
  assert.equal((await start("invited@example.test")).code, false, "a cancelled invite ends it");
  assert.equal((await start("member@example.test")).code, false, "a removed member gets no new code");
});
test("the answer does not wait for the mail service", async () => {
  const { default: worker } = await import("../src/worker.js"), env = makeEnv({ MAIL_MODE: "live", RESEND_API_KEY: "test" }), jobs = [], real = globalThis.fetch;
  let called; const asked = new Promise((r) => { called = r; }); globalThis.fetch = () => { called(); return new Promise(() => {}); }; // a mail service that never answers
  try {
    const res = await worker.fetch(new Request(HOST.my + "/api/signin/start", { method: "POST", headers: { "x-kc": "1", "content-type": "application/json" }, body: JSON.stringify({ email: "x@example.test" }) }), env, { waitUntil: (p) => jobs.push(p) });
    assert.equal(res.status, 200); assert.equal(jobs.length, 1); await asked; // only now the real fetch may come back
  } finally { globalThis.fetch = real; }
});
test("the hourly cleanup: old codes, sign-in counters and closed invites go with their addresses; what is still in use stays", async () => {
  const env = makeEnv(), { cleanup } = await import("../src/signin.js"), db = env.DB.raw, t = Date.parse("2026-12-26T15:23:00.000Z"), all = (q) => db.prepare(q).all().map((r) => Object.values(r)[0]).sort();
  const lim = db.prepare("INSERT INTO limits (k, hour, n) VALUES (?, ?, 1)"); for (const [k, h] of [["i:192.0.2.1", "2026-12-26T12"], ["e:old@example.test", "2026-12-26T12"], ["f:192.0.2.1:old@example.test", "2026-12-26T12:45"], ["inv:h_1", "2026-12-25"], ["i:192.0.2.9", "2026-12-26T15"], ["f:192.0.2.9:x@example.test", "2026-12-26T15:15"], ["inv:h_2", "2026-12-26"]]) lim.run(k, h);
  const code = db.prepare("INSERT INTO codes (id, email, code_hash, bind_hash, expires_at, created_at) VALUES (?, 'x@example.test', 'x', 'x', ?, 'x')"); code.run("old", "2026-12-26T15:22:00.000Z"); code.run("live", "2026-12-26T15:24:00.000Z");
  db.exec("INSERT INTO users (id, email, created_at) VALUES ('u_1', 'u@example.test', 'x'); INSERT INTO houses (id, name, created_by, created_at) VALUES ('h_1', 'x', 'u_1', 'x')");
  const inv = db.prepare("INSERT INTO invites (id, house_id, email, role, created_by, created_at, accepted_at, revoked_at) VALUES (?, 'h_1', ?, 'member', 'u_1', '2026-12-13T00:00:00.000Z', ?, ?)"); db.exec("INSERT INTO invites (id, house_id, email, role, created_by, created_at) VALUES ('late', 'h_1', 'late@example.test', 'member', 'u_1', '2026-12-12T15:22:00.000Z')"); inv.run("open", "open@example.test", null, null); inv.run("used", "used@example.test", "2026-12-26T15:00:00.000Z", null); inv.run("ended", "ended@example.test", null, "2026-12-26T15:00:00.000Z");
  await cleanup(env.DB, t);
  assert.deepEqual(all("SELECT k FROM limits"), ["f:192.0.2.9:x@example.test", "i:192.0.2.9", "inv:h_2"]); assert.deepEqual(all("SELECT id FROM codes"), ["live"]); assert.deepEqual(all("SELECT email FROM invites"), ["open@example.test"], "an open invite stays for 14 days");
});
test("a cleaned invite can't be used again, and the person can be invited again", async () => {
  const env = env0(), { default: worker } = await import("../src/worker.js"), h = await houseWithMember(env), at = `/api/h/${h.hid}`, send = async () => (await h.admin.post(`${at}/invites`, { email: "new@example.test" })).data.id;
  const one = await send(), p = await browser(env).signIn("new@example.test"); await h.admin.del(`${at}/invites/${one}`); await worker.scheduled({}, env); assert.equal((await p.post(`/api/invites/${one}/accept`)).status, 404);
  const two = await send(); await worker.scheduled({}, env); assert.equal((await p.post(`/api/invites/${two}/accept`)).status, 200); await worker.scheduled({}, env); assert.equal((await p.get(at)).status, 200, "the member stays"); assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM invites WHERE email = 'new@example.test'").get().n, 0);
});
test("the log never holds a code, an email, a message text, an id or a network address", async () => {
  const lines = [], real = [console.log, console.error]; console.log = console.error = (...a) => lines.push(a.join(" "));
  try {
    const { logError } = await import("../src/util.js"), env = env0(), h = await houseWithMember(env), prep = env.DB.prepare.bind(env.DB);
    env.DB.prepare = (q) => { if (q.startsWith("INSERT INTO posts")) throw new Error("UNIQUE constraint failed: posts.id for person@example.test 192.0.2.7 code 123456 'secret words'"); return prep(q); };
    assert.equal((await h.admin.post(`/api/h/${h.hid}/posts`, { body: "secret words" })).status, 500);
    logError("x", Object.assign(new TypeError("person@example.test"), { stack: "TypeError: person@example.test\n secret words\n    at person@example.test (x:1:1)\n    at go (worker.js:10:5)" }), new Request("https://x.test/api/person@example.test/123456?code=123456"));
  } finally { [console.log, console.error] = real; }
  const all = lines.join("\n"); assert.equal(lines.length, 2); for (const bad of ["@", "123456", "192.0.2.7", "secret", "h_"]) assert.ok(!all.includes(bad), `${bad} in ${all}`);
  const first = JSON.parse(lines[0]); assert.equal(first.route, "POST /api/h/*/posts"); assert.equal(first.database, "UNIQUE constraint failed: posts.id"); assert.deepEqual(JSON.parse(lines[1]).at, ["at go (worker.js:10:5)"]);
  const { readdirSync, readFileSync } = await import("node:fs"), dir = new URL("../src/", import.meta.url); for (const f of readdirSync(dir)) assert.equal((readFileSync(new URL(f, dir), "utf8").match(/console\./g) || []).length, f === "util.js" ? 1 : 0, `${f}: only logError writes to the log`);
  const conf = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"); assert.match(conf, /"invocation_logs": false/); assert.match(conf, /"23 \* \* \* \*"/);
});
test("a stranger on other networks can't use up a person's codes", async () => {
  const env = makeEnv(), ask = async (ip) => (await browser(env, { ip }).post("/api/signin/start", { email: "person@example.test" })).data.demo_code; for (let i = 0; i < 7; i++) await ask("10.7.7.7"); assert.equal(await ask("10.7.7.7"), undefined); assert.ok(await ask("10.8.8.1"), "the person still gets one");
});
test("a known and an unknown email cost the same database work before the answer", async () => {
  const { default: worker } = await import("../src/worker.js"), env = makeEnv({ MAIL_MODE: "live", RESEND_API_KEY: "test" }), real = globalThis.fetch, prep = env.DB.prepare, rnd = Math.random; globalThis.fetch = async () => new Response("{}"); Math.random = () => 1;
  try { const count = async (email) => { let n = 0; const jobs = []; env.DB.prepare = (q) => { n++; return prep(q); }; let held; const r = await worker.fetch(new Request(HOST.my + "/api/signin/start", { method: "POST", headers: { "x-kc": "1", "cf-connecting-ip": "10.1.2.3", "content-type": "application/json" }, body: JSON.stringify({ email }) }), env, { waitUntil: (p) => { held = p; jobs.push(p); } }); assert.equal(r.status, 200); const waited = n; await Promise.all(jobs); env.DB.prepare = prep; return { waited, job: !!held }; };
    const known = await count("person@example.test"), other = await count("nobody@example.test"); assert.equal(known.job, true); assert.equal(other.job, false); assert.ok(known.waited - other.waited <= 1, "at most the start of the job");
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM codes").get().n, 1);
  } finally { globalThis.fetch = real; Math.random = rnd; }
});
test("limits: a typed email can't use up another person's own limit, and one IPv6 network counts as one", async () => {
  const { netOf } = await import("../src/signin.js"), env = makeEnv(), evil = browser(env, { ip: "10.3.3.3" });
  for (let i = 0; i < 6; i++) await evil.post("/api/signin/start", { email: "10.0.0.7:v@example.test" });
  assert.ok((await browser(env, { ip: "10.0.0.7" }).post("/api/signin/start", { email: "v@example.test" })).data.demo_code);
  assert.equal(netOf("2001:db8:1:2:3:4:5:6"), netOf("2001:0DB8:1:2::9")); assert.notEqual(netOf("2001:db8:1:2::9"), netOf("2001:db8:1:3::9")); assert.equal(netOf("2001:db8::1"), "2001:db8:0:0::/64"); assert.equal(netOf("::1"), "0:0:0:0::/64"); assert.equal(netOf("192.0.2.1"), "192.0.2.1"); assert.equal(netOf(null), "?");
});
test("every limit counts one IPv6 network as one", async () => {
  const env = makeEnv(), at = (n) => browser(env, { ip: `2001:db8:5:5::${n.toString(16)}` }), keys = () => env.DB.raw.prepare("SELECT k FROM limits ORDER BY k").all().map((r) => r.k);
  for (const n of [1, 2]) { const b = at(n), s = await b.post("/api/signin/start", { email: "v@example.test" }); await b.post("/api/signin/code", { challenge: s.data.challenge, bind: s.data.bind, code: s.data.demo_code === "000000" ? "111111" : "000000" }); await browser(env, { ip: `2001:db8:5:5::${n}`, side: "app" }).pass("nothing"); }
  const net = "2001:db8:5:5::/64", v = await (await import("../src/util.js")).mask(env, "v@example.test"); assert.deepEqual(keys(), [`e:${net}:${v}`, `f:${net}:${v}`, `i:${net}`, `k:${net}`, `t:${v}`]);
});
test("the TEST copy sends email only to the addresses on its list, marked TEST; the live app is not limited", async () => {
  const { sendMail } = await import("../src/mail.js"), { sha256 } = await import("../src/util.js"), real = globalThis.fetch, sent = []; globalThis.fetch = async (u, o) => { sent.push(JSON.parse(o.body)); return new Response("{}"); };
  try {
    const live = { MAIL_MODE: "live", RESEND_API_KEY: "x" }, copy = { ...live, TEST_COPY: "yes", MAIL_ONLY: `${await sha256("tester@example.test")},${"0".repeat(64)}` }, go = async (env, to) => (await sendMail(env, { to, subject: "S", text: "t" })).sent;
    assert.equal(await go(copy, "Tester@example.test"), true); assert.equal(sent[0].subject, "[TEST] S"); for (const to of ["other@example.test", "tester@example.test.evil.example", ""]) assert.equal(await go(copy, to), false, to);
    for (const MAIL_ONLY of [undefined, ""]) assert.equal(await go({ ...copy, MAIL_ONLY }, "tester@example.test"), false, "no list: no email"); assert.equal(await go(live, "other@example.test"), true); assert.equal(sent.length, 2); assert.equal(sent[1].subject, "S");
  } finally { globalThis.fetch = real; }
});
