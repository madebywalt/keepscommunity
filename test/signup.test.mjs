// Sign-up with payment: the messages of the shared sign-up service, and a house whose payment stopped. All data is made up.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { sign, PATH, NAMES as N } from "../src/signup.js";
import { makeEnv, browser, staff, invite, HOST } from "./helpers.mjs";
import { HOUSE_ROUTES } from "./routes.mjs";

const SECRET = "made-up-secret-for-tests-0123456789", CO = "c_paid", iso = (ms = 0) => new Date(Date.now() + ms).toISOString(), DAY = 86400000;
const env0 = (x = {}) => makeEnv({ SIGNUP_PAY: "on", SIGNUP_SECRET: SECRET, ...x });
const make = (x = {}) => ({ [N.type]: N.create, [N.request]: "req_00000001", [N.company]: CO, [N.house]: "Sample House", owner_email: "owner@example.test", [N.plan]: "monthly", [N.at]: iso(), [N.seq]: 1, [N.live]: false, ...x });
const bill = (status, x = {}) => make({ [N.type]: N.billing, [N.status]: status, ...x });
async function send(env, msg, { t = Math.floor(Date.now() / 1000), secret = SECRET, header, host = HOST.app, method = "POST", after } = {}) {
  const raw = typeof msg === "string" ? msg : JSON.stringify(msg), h = { "content-type": "application/json", [N.header]: header ?? `t=${t},v1=${await sign(secret, t, raw)}` }; if (header === null) delete h[N.header];
  const r = await worker.fetch(new Request(host + PATH, { method, headers: h, body: method === "POST" ? after || raw : undefined }), env), text = await r.text(); let data = null; try { data = JSON.parse(text); } catch {} return { status: r.status, data, text };
}
const rows = (env, t) => env.DB.raw.prepare(`SELECT * FROM ${t}`).all();

test("a good message makes the house with its company and the started mark, and the owner lands in it as owner", async () => {
  const env = env0(), r = await send(env, make()); assert.equal(r.status, 200); assert.equal(r.data.url, HOST.app + "/"); const [h] = rows(env, "houses"); assert.deepEqual([h.id, h.name, h.kw_company, h.kw_started], [r.data.house_id, "Sample House", CO, 1]);
  assert.doesNotMatch(JSON.stringify(["houses", "billing", "users"].map((t) => rows(env, t))), /owner@example/, "the email in the message is not kept");
  const o = await staff(env, "owner@example.test", "owner", CO), me = (await o.get("/api/me")).data; assert.deepEqual(me.houses.map((x) => [x.id, x.role, x.closed]), [[h.id, "admin", undefined]]); assert.equal((await o.post(`/api/h/${h.id}/rooms`, { name: "Attic" })).status, 200);
});
test("the same sign-up twice, also at the same moment, makes one house; the same answer comes back", async () => {
  const env = env0(), [a, b] = await Promise.all([send(env, make()), send(env, make())]), c = await send(env, make({ [N.house]: "Another name" })); assert.deepEqual([a.status, b.status, c.status], [200, 200, 200]); assert.deepEqual(new Set([a, b, c].map((x) => x.data.house_id)).size, 1); assert.equal(rows(env, "houses").length, 1); assert.equal(rows(env, "houses")[0].name, "Sample House");
  assert.equal((await send(env, make({ [N.request]: "req_00000002" }))).data.error, "company_has_house"); assert.equal((await send(env, make({ [N.company]: "c_else" }))).data.error, "company_has_house"); assert.equal(rows(env, "houses").length, 1); assert.equal(rows(env, "billing").length, 1);
  assert.equal((await send(env, make({ [N.request]: "req_00000003", [N.company]: "c_else" }))).status, 200, "a new sign-up with a new company makes a new house"); assert.equal(rows(env, "houses").length, 2);
});
test("refused: no signature, a wrong one, an old one, a changed body, not a test, and every bad field; nothing is saved", async () => {
  const env = env0(), t = Math.floor(Date.now() / 1000), raw = JSON.stringify(make());
  for (const [name, o] of [["none", { header: null }], ["empty", { header: "" }], ["wrong secret", { secret: SECRET + "x" }], ["old", { t: t - 301 }], ["from the future", { t: t + 400 }], ["changed body", { after: raw.replace("Sample House", "Other House") }], ["the time was changed", { header: `t=${t + 1},v1=${await sign(SECRET, t, raw)}` }], ["two signatures", { header: `t=${t},v1=${"0".repeat(64)},v1=${await sign(SECRET, t, raw)}` }]]) { const r = await send(env, raw, o); assert.equal(r.status, 401, name); assert.equal(r.data.error, "bad_signature", name); }
  assert.equal((await send(env, "x".repeat(9000))).status, 401); for (const live of [true, undefined, "false", 0]) assert.equal((await send(env, make({ [N.live]: live }))).data.error, "wrong_mode");
  for (const x of [{ [N.type]: "x" }, { [N.company]: "" }, { [N.company]: [CO] }, { [N.company]: "h_1" }, { [N.request]: "" }, { [N.request]: 12345678 }, { [N.house]: "  " }, { [N.house]: {} }, { [N.plan]: "" }, { [N.seq]: undefined }, { [N.seq]: "2" }, { [N.seq]: -1 }, { [N.seq]: 1.5 }, { [N.at]: "yesterday" }, { [N.at]: iso(DAY) }]) assert.equal((await send(env, make(x))).status, 400, JSON.stringify(x));
  for (const x of ["null", "[]", "not json"]) assert.ok((await send(env, x)).status >= 400); assert.equal(rows(env, "houses").length, 0); assert.equal(rows(env, "billing").length, 0);
});
test("off, without a secret, on my., or with GET: the route is not there", async () => {
  for (const [x, o] of [[{ SIGNUP_PAY: "off" }], [{ SIGNUP_SECRET: undefined }], [{ SIGNUP_SECRET: "short" }], [{}, { host: HOST.my }], [{}, { method: "GET" }]]) { const env = env0(x), r = await send(env, make(), o); assert.equal(r.text, "<!doctype html>ok"); assert.equal(rows(env, "houses").length, 0); }
});
test("live mode takes only live messages", async () => {
  const env = env0({ SIGNUP_LIVE: "on" }); for (const live of [false, undefined, "true", 1]) assert.equal((await send(env, make({ [N.live]: live }))).data.error, "wrong_mode"); assert.equal(rows(env, "houses").length, 0); assert.equal((await send(env, make({ [N.live]: true }))).status, 200);
});
test("with payment on, a Keeps Watch sign-up alone makes no house", async () => {
  for (const SIGNUP_SECRET of [undefined, "short"]) { const e = env0({ SIGNUP_SECRET }); await assert.rejects(staff(e, "owner@example.test", "owner", CO, { started_company_id: CO }), /kw_not_set_up/, "also when the secret is missing"); assert.equal(rows(e, "houses").length, 0); }
  const env = env0(); await assert.rejects(staff(env, "owner@example.test", "owner", CO, { started_company_id: CO }), /kw_not_set_up/); assert.equal(rows(env, "houses").length, 0); await send(env, make()); await staff(env, "owner@example.test", "owner", CO, { started_company_id: CO }); assert.equal(rows(env, "houses").length, 1);
});
async function paid() { const env = env0(), hid = (await send(env, make())).data.house_id, owner = await staff(env, "owner@example.test", "owner", CO), admin = await staff(env, "admin@example.test", "admin", CO), person = await staff(env, "staff@example.test", "staff", CO), member = await invite(env, owner, hid, "member@example.test"); return { env, hid, at: `/api/h/${hid}`, owner, admin, person, member }; }
test("the house stays open while Stripe tries again and until the paid time ends; after that only app. closes; nothing is deleted", async () => {
  const s = await paid(), open = async () => (await s.owner.get(s.at)).status, all = () => JSON.stringify(["houses", "staff", "members", "posts"].map((t) => rows(s.env, t)));
  await s.member.post(s.at + "/posts", { body: "hello" }); const before = all(); let ms = 0; const say = async (st, x) => { const r = await send(s.env, bill(st, { [N.seq]: 1 + ++ms, ...x })); assert.equal(r.status, 200, r.text); return r.data.used; };
  for (const [st, x, want] of [["payment_failed", {}, 200], ["cancelled", { [N.until]: iso(DAY) }, 200], ["cancelled", { [N.until]: iso(-1000) }, 200], ["active", {}, 200], ["stopped", {}, 402]]) { await say(st, x); assert.equal(await open(), want, st); }
  assert.equal((await s.member.get(s.at)).status, 200, "my. stays open"); assert.equal((await s.member.post(s.at + "/posts/" + rows(s.env, "posts")[0].id + "/replies", { body: "still here" })).status, 200); assert.equal(all().replace(/"last_at":"[^"]*"/g, ""), before.replace(/"last_at":"[^"]*"/g, ""));
  const closed = async (b) => (await b.get("/api/me")).data.houses[0].closed; assert.deepEqual([await closed(s.owner), await closed(s.admin), await closed(s.person), await closed(s.member)], ["owner", "staff", "staff", undefined]);
  assert.equal((await s.owner.get(s.at + "/download")).status, 200); for (const b of [s.admin, s.person]) assert.equal((await b.get(s.at + "/download")).status, 403);
  s.env.SIGNUP_SECRET = ""; assert.equal(await open(), 402, "a missing secret opens nothing"); s.env.SIGNUP_SECRET = SECRET;
  s.env.SIGNUP_PAY = "off"; assert.equal(await open(), 200, "turned off: no house is closed"); s.env.SIGNUP_PAY = "on"; await say("active"); assert.equal(await open(), 200);
});
test("closed: every house route on app. is refused for the owner, an admin and staff, except the owner's download", async () => {
  const s = await paid(); await send(s.env, bill("stopped", { [N.seq]: 2 })); const zero = "0".repeat(24), ids = { room: "r", invite: "i", member: "u", staff: "u", gone: "u", note: "n", post: "p", reply: "x", task: "t", thing: "b", booking: "k" };
  for (const [, m, p, body] of HOUSE_ROUTES) if (p !== "/download") for (const b of [s.owner, s.admin, s.person]) { const r = await b.call(m, s.at + p.replace(/\{(\w+)\}/g, (_, k) => `${ids[k]}_${zero}`), body || undefined); assert.equal(r.status, 402, `${m} ${p}`); assert.equal(r.data.error, "house_closed"); }
});
test("a message about a payment: an older one changes nothing, an unknown state or house is refused, cancelled needs its end date", async () => {
  const s = await paid(), st = () => rows(s.env, "billing")[0].status, T = Date.now(), at = (n) => ({ [N.seq]: n, [N.at]: new Date(T - n).toISOString() }); // the time runs the other way: the number decides
  assert.equal((await send(s.env, bill("stopped", at(200)))).data.used, true); assert.equal((await send(s.env, bill("active", at(100)))).data.used, false); assert.equal(st(), "stopped"); assert.equal((await send(s.env, bill("stopped", at(200)))).data.used, false, "the same one again changes nothing"); assert.equal((await send(s.env, bill("active", { ...at(200), [N.at]: iso(-DAY) }))).data.used, false, "same number, earlier"); assert.equal(st(), "stopped"); assert.equal((await send(s.env, bill("active", { ...at(200), [N.at]: iso(1000) }))).data.used, false, "same number, later: the present state stays too"); assert.equal((await send(s.env, bill("active", at(300)))).data.used, true); assert.equal(st(), "active");
  await send(s.env, make()); assert.equal(st(), "active"); for (const x of ["", "constructor", "ACTIVE", null]) assert.equal((await send(s.env, bill(x, at(400)))).status, 400); for (const u of [undefined, "", "soon"]) assert.equal((await send(s.env, bill("cancelled", { ...at(400), [N.until]: u }))).status, 400);
  for (const x of [{ [N.request]: "req_unknown1" }, { [N.company]: "c_else" }]) assert.equal((await send(s.env, bill("stopped", { ...at(400), ...x }))).data.error, "no_house"); assert.equal(st(), "active");
  await send(s.env, bill("stopped", at(400))); await send(s.env, make({ [N.seq]: 900, [N.at]: iso(5000) })); assert.equal(st(), "stopped", "the first message sent again does not open a closed house");
});
test("Pay now: only our billing page on watch.example.test, only for the owner of a closed house, and gone when the house is paid", async () => {
  const s = await paid(), good = "https://watch.example.test/billing?app=keepscommunity"; let n = 1; const say = (st, url) => send(s.env, bill(st, { [N.seq]: ++n, [N.pay]: url })), seen = async (b) => (await b.get("/api/me")).data.houses[0].pay_url;
  await say("stopped", good); assert.equal(await seen(s.owner), `${good}&company=${CO}`); for (const b of [s.admin, s.person, s.member]) assert.equal(await seen(b), undefined);
  for (const url of [undefined, null, "", 5, "http://watch.example.test/billing", "https://watch.example.test.evil.example/", "https://account.keepswatch.com/billing", "https://evil.example/?watch.example.test", "https://watch.example.test@evil.example/", "https://x:y@watch.example.test/", "https://watch.example.test:444/", "javascript:alert(1)//watch.example.test", "//watch.example.test/billing"]) { const r = await say("stopped", url); assert.equal(r.data.used, true, "the state counts all the same"); assert.equal(await seen(s.owner), `${good}&company=${CO}`, `our own billing page in place of ${url}`); }
  await say("payment_failed", good); assert.equal(await seen(s.owner), undefined, "still open: no payment page"); await say("active"); assert.equal(rows(s.env, "billing")[0].pay_url, null);
});
test("the Terms from the sign-up message are saved as they are said; without them, or with half of them, the house is still made and nothing is guessed", async () => {
  for (const [x, want] of [[{ [N.termsVersion]: "2026-12-26", [N.termsAt]: "2026-12-26T21:00:00Z" }, ["2026-12-26", "2026-12-26T21:00:00.000Z"]], [{}, [null, null]], [{ [N.termsVersion]: "2026-12-26" }, [null, null]], [{ [N.termsAt]: "2026-12-26T21:00:00Z" }, [null, null]], [{ [N.termsVersion]: "<b>", [N.termsAt]: "yesterday" }, [null, null]]]) {
    const env = env0(); assert.equal((await send(env, make(x))).status, 200); const [b] = rows(env, "billing"); assert.deepEqual([b.terms_version, b.terms_at], want); await send(env, make({ [N.termsVersion]: "later", [N.termsAt]: iso() })); assert.equal(rows(env, "billing")[0].terms_version, want[0], "a repeat changes nothing"); const o = await staff(env, "owner@example.test", "owner", CO); assert.equal((await o.get(`/api/h/${b.house_id}`)).status, 200); }
});
test("cancelled: the owner sees the last paid day, nobody else does, and the house closes only on stopped", async () => {
  const s = await paid(), until = iso(9 * DAY), me = async (b) => (await b.get("/api/me")).data.houses[0]; assert.equal((await me(s.owner)).ends, undefined); await send(s.env, bill("cancelled", { [N.seq]: 2, [N.until]: until }));
  assert.equal((await me(s.owner)).ends, until); for (const b of [s.admin, s.person, s.member]) assert.equal((await me(b)).ends, undefined); assert.equal((await s.owner.get(s.at)).status, 200); await send(s.env, bill("active", { [N.seq]: 3 })); assert.equal((await me(s.owner)).ends, undefined, "taken back");
  await send(s.env, bill("cancelled", { [N.seq]: 4, [N.until]: iso(-DAY) })); assert.equal((await s.owner.get(s.at)).status, 200, "the day passed, but Stripe did not say stopped yet"); await send(s.env, bill("stopped", { [N.seq]: 5 })); assert.equal((await s.owner.get(s.at)).status, 402); assert.equal((await me(s.owner)).ends, undefined);
});
test("one number with two states: the present state stays, and the report holds no name or id", async () => {
  const s = await paid(), lines = [], real = console.error; console.error = (x) => lines.push(x);
  try { await send(s.env, bill("stopped", { [N.seq]: 7 })); assert.equal((await send(s.env, bill("stopped", { [N.seq]: 7 }))).data.used, false); assert.equal(lines.length, 0, "the same state twice is normal"); assert.equal((await send(s.env, bill("active", { [N.seq]: 7 }))).data.used, false); assert.equal((await send(s.env, bill("active", { [N.seq]: 6 }))).data.used, false); } finally { console.error = real; }
  assert.equal(rows(s.env, "billing")[0].status, "stopped"); assert.equal(lines.length, 1); assert.match(lines[0], /two states with one number, kept stopped, not used active/); assert.doesNotMatch(lines[0], /h_[a-f0-9]|c_paid|req_|Sample|@/);
});

test("the Plan row: the state and one address on Keeps Watch, for the Keeps Watch owner only; a house without a bill has no button", async () => {
  const s = await paid(), plan = async (b) => (await b.get(`${s.at}/settings`)).data.plan, url = `https://watch.example.test/billing?app=keepscommunity&company=${CO}`; let n = 1;
  assert.deepEqual(await plan(s.owner), { state: "active", until: null, url }); assert.equal((await s.admin.get(`${s.at}/settings`)).status, 200);
  assert.equal(await plan(s.admin), undefined, "a house admin who is not the owner"); for (const b of [s.person, s.member]) assert.equal((await b.get(`${s.at}/settings`)).status, 403);
  await send(s.env, bill("payment_failed", { [N.seq]: ++n, [N.pay]: "https://evil.example/" })); assert.deepEqual(await plan(s.owner), { state: "failed", until: null, url }, "an address elsewhere is never used");
  const until = iso(9 * DAY); await send(s.env, bill("cancelled", { [N.seq]: ++n, [N.until]: until })); assert.deepEqual(await plan(s.owner), { state: "cancelled", until, url });
  s.env.DB.raw.exec("DELETE FROM billing"); assert.deepEqual(await plan(s.owner), { state: "none" }); s.env.SIGNUP_PAY = "off"; assert.deepEqual(await plan(s.owner), { state: "none" });
});

test("a body without a named length stops at 8 KB, and an invite says if its email went out", async () => {
  const env = env0(); let sent = 0; const stream = new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(4096)); } }), r = await worker.fetch(new Request(HOST.app + PATH, { method: "POST", duplex: "half", headers: { [N.header]: `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}` }, body: stream }), env); assert.equal(r.status, 401); assert.ok(sent < 8, String(sent));
  await send(env, make()); const o = await staff(env, "owner@example.test", "owner", CO), hid = rows(env, "houses")[0].id, was = globalThis.fetch; Object.assign(env, { MAIL_MODE: "live", RESEND_API_KEY: "made-up" });
  try { for (const [f, ok] of [[async () => Response.json({ id: "x" }), true], [async () => new Response("", { status: 500 }), false], [async () => { throw new Error("down"); }, false]]) { globalThis.fetch = f; const i = await o.post(`/api/h/${hid}/invites`, { email: "mate@example.test" }); assert.equal(i.status, 200); assert.equal(i.data.sent, ok); } } finally { globalThis.fetch = was; }
});
