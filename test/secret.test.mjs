// The secret behind the codes: without it, or with a short one, every code is closed. The source is public, so no word may take its place.
import test from "node:test";
import assert from "node:assert/strict";
import { pepper, missing, mask } from "../src/util.js";
import { codeHash } from "../src/signin.js";
import { makeEnv, browser, houseWithMember, friend } from "./helpers.mjs";
import { todayOf } from "../src/stays.js";
const LONG = "k".repeat(32), day = (n) => new Date(Date.parse(todayOf("") + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const online = { HOUSE_BASE: "houses.example.test" }; // an address on the internet, so this is not an app that runs only on localhost
const count = (env, t) => env.DB.raw.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, BADS = [undefined, "", "dev", "k".repeat(31)];

test("the rule: missing or short closes; the word dev only on localhost; hosted and self-hosted are the same", async () => {
  for (const KEEPS_WATCH of ["on", "off"]) for (const host of [{ APP_HOST: "app.example.com", MY_HOST: "my.example.com" }, { APP_HOST: "x.workers" + ".dev" }, { APP_HOST: "app.localhost", MY_HOST: "my.example.com" }, { APP_HOST: "app.localhost.example.com" }, {}]) {
    for (const CODE_PEPPER of BADS) { const env = { KEEPS_WATCH, ...host, CODE_PEPPER }; assert.equal(missing(env), "CODE_PEPPER"); assert.throws(() => pepper(env), /CODE_PEPPER is missing/); await assert.rejects(async () => codeHash(env, "c", "1"), /CODE_PEPPER/); }
    assert.equal(pepper({ KEEPS_WATCH, ...host, CODE_PEPPER: LONG }), LONG); }
  assert.equal(pepper({ APP_HOST: "app.localhost", MY_HOST: "my.localhost" }), "dev"); assert.equal(pepper({ APP_HOST: "app.localhost", CODE_PEPPER: "short" }), "short");
  const old = { APP_HOST: "app.example.com", SHORT_SECRET: "ok" }; assert.equal(pepper({ ...old, CODE_PEPPER: "short" }), "short", "an older app"); for (const CODE_PEPPER of [undefined, ""]) assert.equal(missing({ ...old, CODE_PEPPER }), "CODE_PEPPER", "missing closes it too");
});
test("1, sign-in: closed on app. and my., nothing is stored, and the status names the setting", async () => {
  for (const x of [{ KEEPS_WATCH: "on" }, { KEEPS_WATCH: "off", OWNER_EMAILS: "owner@example.test" }]) for (const CODE_PEPPER of BADS) {
    const env = makeEnv({ ...x, ...online, CODE_PEPPER }), own = x.KEEPS_WATCH === "off", calls = own ? [["app", "/api/signin/start"], ["app", "/api/signin/code"]] : [["app", "/api/signin/one/start"], ["app", "/api/signin/one/code"]];
    for (const [side, path] of [...calls, ["my", "/api/signin/start"], ["my", "/api/signin/code"]]) { const r = await browser(env, { side }).post(path, { email: "owner@example.test", challenge: "c_" + "a".repeat(24), ticket: "t_" + "a".repeat(24), bind: "b", code: "000000" }); assert.equal(r.status, 503, side + path); assert.equal(r.data.error, "no_secret"); assert.match(r.data.message, /CODE_PEPPER/); }
    for (const t of ["codes", "tickets", "limits"]) assert.equal(count(env, t), 0, t); for (const side of ["app", "my"]) assert.equal((await browser(env, { side }).get("/api/status")).data.needs, "CODE_PEPPER"); }
  const env = makeEnv({ ...online, CODE_PEPPER: LONG }); assert.equal((await browser(env).get("/api/status")).data.needs, undefined); assert.equal((await browser(env).post("/api/signin/start", { email: "x@example.test" })).status, 200);
});
test("1b: a code that was made before the secret went away opens nothing", async () => {
  const env = makeEnv(), a = await houseWithMember(env), b = browser(env), s = (await b.post("/api/signin/start", { email: env.DB.raw.prepare("SELECT u.email FROM members m JOIN users u ON u.id = m.user_id").get().email })).data; assert.ok(s.demo_code && a.hid); Object.assign(env, online, { CODE_PEPPER: "" }); assert.equal((await b.post("/api/signin/code", { ...s, code: s.demo_code })).status, 503);
});
test("2, a booking by link: the page says closed, and nothing is stored or booked", async () => {
  const env = makeEnv(), a = await houseWithMember(env), at = `/api/h/${a.hid}`; await a.member.post(at + "/offers", { periods: [{ first_night: day(5), leaves_on: day(12) }], ask_first: false }); const l = (await a.admin.post(at + "/stays", { room: a.memberId, first_night: day(5), leaves_on: day(8), friend: "Quinn" })).data; assert.ok(l.url);
  const n = count(env, "limits"); Object.assign(env, online); for (const CODE_PEPPER of BADS) { env.CODE_PEPPER = CODE_PEPPER; const q = friend(env, l.url); for (const f of [undefined, { step: "start", name: "Quinn", email: "quinn@example.test" }, { step: "code", cid: "q_" + "a".repeat(24), bind: "b", code: "000000" }]) { const r = await q.call(f); assert.equal(r.status, 503); assert.match(r.t, /Booking is closed at the moment/); } }
  assert.equal(count(env, "stay_codes"), 0); assert.equal(count(env, "limits"), n); assert.equal(count(env, "bookings"), 0);
});
test("3, how someone gets paid: no change without the secret", async () => {
  const env = makeEnv(), a = await houseWithMember(env), at = `/api/h/${a.hid}/pay`, p = (await a.member.post(at, { app: "venmo", name: "@jo-sample" })).data; assert.ok(p.demo_code); Object.assign(env, online);
  for (const CODE_PEPPER of BADS) { env.CODE_PEPPER = CODE_PEPPER; for (const b of [{ app: "venmo", name: "@x-sample" }, { cid: p.cid, bind: p.bind, code: p.demo_code }]) { const r = await a.member.post(at, b); assert.equal(r.status, 503); assert.equal(r.data.error, "no_secret"); } } assert.equal(count(env, "pay_ways"), 0); assert.equal((await a.member.get(at)).status, 200, "reading stays open");
});
test("4, the counters: LIMIT_KEY, else CODE_PEPPER, else closed", async () => {
  const x = "x@example.test", h = { APP_HOST: "app.example.com" }, by = await mask({ ...h, CODE_PEPPER: LONG }, x); for (const LIMIT_KEY of BADS) { assert.equal(await mask({ ...h, LIMIT_KEY, CODE_PEPPER: LONG }, x), by); for (const CODE_PEPPER of BADS) await assert.rejects(mask({ ...h, LIMIT_KEY, CODE_PEPPER }, x), /CODE_PEPPER/); }
  assert.notEqual(await mask({ ...h, LIMIT_KEY: "l".repeat(32), CODE_PEPPER: LONG }, x), by); assert.ok(await mask({ ...h, LIMIT_KEY: "l".repeat(32) }, x));
});
