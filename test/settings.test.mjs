// Settings: who may read and change them, what residents and investors get, and the logo check. All data is made up.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { readLogo, validZone, todayIn } from "../src/settings.js";
import { inviteMail } from "../src/mail.js";
import { makeEnv, browser, houseWithMember, staff, invite, HOST } from "./helpers.mjs";
import { PNG } from "./routes.mjs";

const world = async () => { const env = makeEnv(), h = await houseWithMember(env), at = `/api/h/${h.hid}`; return { env, ...h, at, kwAdmin: await staff(env, "kwadmin@example.test", "admin", h.company), person: await staff(env, "staff@example.test", "staff", h.company), inv: await invite(env, h.admin, h.hid, "inv@example.test", ["investor"]) }; };
const ok = async (p) => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
const FULL = { name: "Sample House", phone: "+1 (555) 010-0100 x12", email: "House@Example.test", address: "1 Sample Street,\nSampletown", time_zone: "America/New_York", rules: "Shoes off.\n\nQuiet after <b>ten</b>." };

test("an admin saves; the values are there after a reload; a Save changes only its own fields", async () => {
  const w = await world(); await ok(w.kwAdmin.post(w.at + "/settings", FULL)); const s = (await ok(w.admin.get(w.at + "/settings"))).settings;
  assert.deepEqual(s, { phone: FULL.phone, email: "house@example.test", address: "1 Sample Street, Sampletown", contact_shown: false, time_zone: "America/New_York", rules: FULL.rules, vote_rule: "more_yes", logo: null }); assert.equal((await ok(w.admin.get(w.at))).house.name, "Sample House");
  await ok(w.admin.post(w.at + "/settings", { rules: "New rules" })); const t = (await ok(w.admin.get(w.at + "/settings"))).settings; assert.deepEqual({ ...t, rules: FULL.rules }, s); await ok(w.admin.post(w.at + "/settings", { phone: "", email: "", address: "", time_zone: "" })); assert.equal((await ok(w.admin.get(w.at + "/settings"))).settings.rules, "New rules");
});
test("bad values are refused and change nothing", async () => {
  const w = await world(); await ok(w.admin.post(w.at + "/settings", FULL)); const dump = () => JSON.stringify([w.env.DB.raw.prepare("SELECT * FROM house_settings").all(), w.env.DB.raw.prepare("SELECT name FROM houses").all()]), before = dump();
  for (const b of [{}, { phone: "call me" }, { phone: "<b>1</b>" }, { email: "nope" }, { email: "a b@example.test" }, { time_zone: "Mars/Base" }, { time_zone: 5 }, { time_zone: "UTC'; DROP" }, { name: "  ", phone: "555" }]) assert.equal((await w.admin.post(w.at + "/settings", b)).status, 400, JSON.stringify(b));
  assert.equal(dump(), before); await ok(w.admin.post(w.at + "/settings", { rules: "x".repeat(9000), address: "y".repeat(900) })); const s = (await ok(w.admin.get(w.at + "/settings"))).settings; assert.equal(s.rules.length, 6000); assert.equal(s.address.length, 200);
});
test("residents see phone and address only after the owner turns it on; investors see none of it; only the owner can turn it on", async () => {
  const w = await world(); await ok(w.admin.post(w.at + "/settings", FULL)); const seen = async (b) => (await ok(b.get(w.at))).house;
  for (const b of [w.member, w.person]) { const h = await seen(b); assert.equal(h.phone, undefined); assert.equal(h.address, undefined); assert.equal(h.rules, FULL.rules); assert.equal(h.email, "house@example.test"); }
  for (const b of [w.kwAdmin, w.person, w.member, w.inv]) assert.equal((await b.post(w.at + "/settings", { contact_shown: true })).status, 403); assert.equal((await seen(w.member)).phone, undefined);
  assert.equal((await ok(w.kwAdmin.get(w.at + "/settings"))).owner, false); await ok(w.admin.post(w.at + "/settings", { contact_shown: true })); for (const b of [w.member, w.person]) assert.equal((await seen(b)).phone, FULL.phone);
  assert.doesNotMatch(JSON.stringify(await ok(w.inv.get(w.at))), /\(555|010-0100|Sample Street|house@example|Shoes|time_zone|logo/); await ok(w.admin.post(w.at + "/settings", { contact_shown: false })); assert.equal((await seen(w.member)).address, undefined);
  assert.equal((await w.person.get(w.at + "/settings")).status, 403); assert.equal((await w.person.post(w.at + "/settings", { rules: "x" })).status, 403);
});
test("the page shows the real invite words, the state of email, and how many posts investors see", async () => {
  const w = await world(), p = (await ok(w.admin.post(w.at + "/posts", { body: "x" }))).id; let s = await ok(w.admin.get(w.at + "/settings")); assert.equal(s.shared_posts, 0); assert.equal(s.email.on, false, "the test mail mode sends nothing"); await ok(w.admin.post(`${w.at}/posts/${p}/investors`, { shared: true }));
  w.env.MAIL_MODE = "live"; w.env.RESEND_API_KEY = "made-up-key"; w.env.MAIL_FROM = "Keeps Community <hello@example.test>"; s = await ok(w.admin.get(w.at + "/settings")); assert.equal(s.shared_posts, 1); assert.deepEqual([s.email.on, s.email.name, s.email.address], [true, "Keeps Community", "hello@example.test"]); assert.deepEqual(s.email.invite, inviteMail((await ok(w.admin.get(w.at))).house.name, "Your name", HOST.my + "/")); assert.doesNotMatch(JSON.stringify(s), /made-up-key/);
});
const raw = (b, path) => worker.fetch(new Request(HOST[b.side] + path, { headers: { cookie: b.cookie } }), b.env);
test("logo: a PNG or JPG is kept and served as a picture and nothing else", async () => {
  const w = await world(); assert.equal((await w.admin.get(w.at + "/logo")).status, 404); const v = (await ok(w.admin.post(w.at + "/logo", { data: "data:image/png;base64," + PNG }))).logo; assert.equal((await ok(w.member.get(w.at))).house.logo, v);
  const r = await raw({ side: "my", cookie: w.member.cookie, env: w.env }, w.at + "/logo"); assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "image/png"); assert.equal(r.headers.get("x-content-type-options"), "nosniff"); assert.match(r.headers.get("content-security-policy"), /sandbox/); assert.equal(Buffer.from(await r.arrayBuffer()).toString("base64"), PNG);
  assert.equal((await raw({ side: "my", cookie: w.inv.cookie, env: w.env }, w.at + "/logo")).status, 403); assert.equal((await browser(w.env).get(w.at + "/logo")).status, 401); assert.notEqual((await ok(w.admin.post(w.at + "/logo", { data: PNG }))).logo, v); await ok(w.admin.del(w.at + "/logo")); assert.equal((await ok(w.member.get(w.at))).house.logo, null);
});
test("logo: other files, wrong sizes and tricks are refused", () => {
  const b64 = (x) => Buffer.from(x).toString("base64"), png = (width, height) => { const b = Buffer.from(PNG, "base64"); b.writeUInt32BE(width, 16); b.writeUInt32BE(height, 20); return b64(b); };
  const jpg = (width, height, pre = []) => b64(Buffer.concat([Buffer.from([0xff, 0xd8, ...pre, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 11, 8]), Buffer.from([height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]), Buffer.alloc(20)]));
  assert.equal(readLogo(png(1200, 1200)).type, "image/png"); assert.equal(readLogo(jpg(300, 200)).type, "image/jpeg"); assert.equal(readLogo("data:image/jpeg;base64," + PNG).type, "image/png", "the file decides, not its label");
  for (const [n, x] of Object.entries({ svg: b64('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'), html: b64("<html><script>1</script>"), gif: b64("GIF89a" + "x".repeat(60)), empty: "", none: undefined, object: {}, "svg label": "data:image/svg+xml;base64," + PNG, "not base64": "@@@@", "only the first bytes": b64(Buffer.from(PNG, "base64").subarray(0, 10)), wide: png(1201, 10), "no width": png(0, 10), huge: png(4294967295, 10), "wide jpg": jpg(5000, 10), "jpg without a size": b64(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xda, 0, 2, ...Array(20).fill(0)])), "jpg loop": b64(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, ...Array(40).fill(0xff)])), "too big": Buffer.concat([Buffer.from(PNG, "base64"), Buffer.alloc(205 * 1024)]).toString("base64") })) assert.throws(() => readLogo(x), /PNG or JPG|too big|pixels/, n);
});
test("time zones: the house's own day decides which bookings show", async () => {
  for (const z of ["America/New_York", "UTC", "America/Argentina/Buenos_Aires", "Etc/GMT+12"]) assert.equal(validZone(z), true, z); for (const z of ["", "x", "../x", "America/", null]) assert.equal(validZone(z), false, String(z)); assert.equal(todayIn("nonsense"), new Date().toISOString().slice(0, 10));
  const w = await world(), early = todayIn("Etc/GMT+12"), late = todayIn("Etc/GMT-14"); assert.notEqual(early, late); const thing = (await ok(w.admin.post(w.at + "/bookables", { name: "Washer", mode: "slot" }))).id; await ok(w.admin.post(w.at + "/bookings", { bookable_id: thing, start: `${early}T08:00`, end: `${early}T09:00` }));
  const n = async (z) => { await ok(w.admin.post(w.at + "/settings", { time_zone: z })); return (await ok(w.member.get(w.at + "/bookings"))).bookings.length; }; assert.equal(await n("Etc/GMT+12"), 1); assert.equal(await n("Etc/GMT-14"), 0);
});
test("a body that is too big is refused before it is read", async () => { const w = await world(); assert.equal((await w.admin.post(w.at + "/logo", { data: "A".repeat(400000) })).status, 400); const r = await worker.fetch(new Request(HOST.app + w.at + "/logo", { method: "POST", headers: { "x-kc": "1", cookie: w.admin.cookie, "content-length": "400000" }, body: "{}" }), w.env); assert.equal(r.status, 413); });
