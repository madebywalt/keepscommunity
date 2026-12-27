// The guide for a new house. Made-up people only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { makeEnv, staff, invite } from "./helpers.mjs";
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
async function world() {
  const env = makeEnv(), owner = await staff(env, "owner@example.test", "owner", "c_new", { started_company_id: "c_new" }), hid = (await owner.get("/api/me")).data.houses[0].id, at = `/api/h/${hid}`, ok = async (p, s = 200) => { const r = await p; assert.equal(r.status, s, JSON.stringify(r.data)); return r.data; };
  return { env, db: env.DB.raw, owner, hid, at, ok, see: async (who = owner) => (await ok(who.get(at))).setup, post: (p, b, s, who = owner) => ok(who.post(at + p, b), s) };
}
const S = (rooms, inv, book) => ({ rooms, invite: inv, book });
test("a new house: three open steps; each is done by the real thing, and the guide ends by itself for good", async () => {
  const w = await world(); assert.deepEqual(await w.see(), { steps: S("open", "open", "open"), hidden: false }); await w.post("/rooms", { name: "Kitchen" }); assert.equal((await w.see()).steps.rooms, "open", "the guest room is part of the step"); const g = (await w.post("/bookables", { name: "Guest room", mode: "night" })).id; assert.equal((await w.see()).steps.rooms, "done");
  await w.post("/bookings", { bookable_id: g, start: day(2), end: day(3) }); assert.deepEqual((await w.see()).steps, S("done", "open", "done")); const i = (await w.post("/invites", { email: "one@example.test" })).id; assert.equal(await w.see(), undefined, "all three: it ends"); await w.ok(w.owner.del(`${w.at}/invites/${i}`)); assert.equal(await w.see(), undefined, "and it does not come back"); assert.equal(w.db.prepare("SELECT setup FROM house_settings").get().setup, "end"); await w.post("/setup", { hide: false }); await w.post("/setup", { skip: "rooms" }); assert.equal(await w.see(), undefined);
});
test("skip, hide and find it again; a house with no guest room", async () => {
  const w = await world(); await w.post("/setup", { hide: true }); assert.equal((await w.see()).hidden, true); await w.post("/setup", { skip: "book" }); await w.post("/setup", { skip: "book" }); assert.equal(w.db.prepare("SELECT setup FROM house_settings").get().setup, "hide,book"); await w.post("/setup", { hide: false }); assert.deepEqual(await w.see(), { steps: S("open", "open", "skipped"), hidden: false }); await w.post("/rooms", { name: "Kitchen" }); assert.equal((await w.see()).steps.rooms, "done", "no guest room, and that is fine"); await w.post("/setup", { skip: "invite" }); assert.equal(await w.see(), undefined);
  for (const b of [{}, { skip: "x" }, { skip: null }, { skip: "end" }, { skip: "rooms,end" }, { hide: 1 }]) assert.equal((await w.owner.post(w.at + "/setup", b)).status, 400, JSON.stringify(b));
});
test("the owner who invites only the own email has no housemate yet", async () => { const w = await world(); await w.post("/invites", { email: "owner@example.test" }); assert.equal((await w.see()).steps.invite, "open"); await w.post("/invites", { email: "mate@example.test" }); assert.equal((await w.see()).steps.invite, "done"); });
test("the owner and the admins see it, nobody else; saving settings does not touch it, and the settings page does not hold it", async () => {
  const w = await world(), adm = await staff(w.env, "adm@example.test", "admin", "c_new"), st = await staff(w.env, "st@example.test", "staff", "c_new"), vw = await staff(w.env, "vw@example.test", "viewer", "c_new"), inv = await invite(w.env, w.owner, w.hid, "inv@example.test", ["investor"]); assert.ok(await w.see(adm)); for (const x of [st, vw, inv]) { assert.equal((await w.ok(x.get(w.at))).setup, undefined); assert.equal((await x.post(w.at + "/setup", { skip: "rooms" })).status, 403); }
  await w.post("/setup", { skip: "rooms" }); await w.post("/settings", { rules: "Shoes off." }); assert.equal((await w.see()).steps.rooms, "skipped"); assert.equal(w.db.prepare("SELECT rules FROM house_settings").get().rules, "Shoes off."); assert.equal(Object.hasOwn((await w.ok(w.owner.get(w.at + "/settings"))).settings, "setup"), false);
});
test("the migration: a house with members today never sees it, an empty one does", () => {
  const db = new DatabaseSync(":memory:"), dir = new URL("../migrations/", import.meta.url), files = fs.readdirSync(dir).sort(), i = files.findIndex((f) => f.startsWith("0029")); for (const f of files.slice(0, i)) db.exec(fs.readFileSync(new URL(f, dir), "utf8"));
  db.exec("INSERT INTO users (id, email, created_at) VALUES ('u', 'u@example.test', '2026'); INSERT INTO houses (id, name, created_by, created_at) VALUES ('a', 'A', 'u', '2026'), ('b', 'B', 'u', '2026'), ('c', 'C', 'u', '2026'); INSERT INTO members (house_id, user_id, role, joined_at) VALUES ('a', 'u', 'member', '2026'), ('b', 'u', 'member', '2026'); INSERT INTO house_settings (house_id, rules, updated_at) VALUES ('b', 'KEEP', '2026'), ('c', 'C', '2026')"); db.exec(fs.readFileSync(new URL(files[i], dir), "utf8"));
  assert.deepEqual(db.prepare("SELECT house_id, setup, rules FROM house_settings ORDER BY house_id").all().map((x) => Object.values(x)), [["a", "end", ""], ["b", "end", "KEEP"], ["c", "", "C"]]);
});
