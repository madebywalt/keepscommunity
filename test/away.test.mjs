// Who's home: who marks days, who sees them, and when they are deleted. Made-up people only.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { oldAway } from "../src/away.js";
import { day } from "./routes.mjs";
import { makeEnv, houseWithMember, staff, invite } from "./helpers.mjs";

const D = { first_day: day(1), last_day: day(4), room_free: true, note: "Visiting family" };
async function world() { const env = makeEnv(), a = await houseWithMember(env), at = `/api/h/${a.hid}/away`, two = await invite(env, a.admin, a.hid, "two@example.test"), mark = async (who, x = {}, status = 200) => { const r = await who.post(at, { ...D, ...x }); assert.equal(r.status, status, JSON.stringify(r.data)); return r.data.id; }; return { env, db: env.DB.raw, a, at, one: a.member, two, mark, see: async (who = a.member) => (await who.get(at)).data, n: () => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM away").get().n }; }
test("a resident marks days; the house and its staff see them; only that person changes or removes them", async () => {
  const w = await world(), s = await staff(w.env, "s@example.test", "staff", w.a.company), v = await staff(w.env, "v@example.test", "viewer", w.a.company), id = await w.mark(w.one); for (const x of [w.one, w.two, w.a.admin, s, v]) assert.deepEqual((await w.see(x)).away.map((y) => [y.id, y.room_free, y.note]), [[id, true, D.note]]); for (const [x, may] of [[w.one, true], [w.a.admin, false], [s, false], [v, false]]) assert.equal((await w.see(x)).may_mark, may);
  for (const x of [w.two, w.a.admin, s, v]) { assert.equal((await x.post(`${w.at}/${id}`, D)).status, 403); assert.equal((await x.del(`${w.at}/${id}`)).status, 403); } for (const x of [w.a.admin, s, v]) await w.mark(x, {}, 403); assert.equal((await w.see()).away.length, 1);
  assert.equal((await w.one.post(`${w.at}/${id}`, { ...D, room_free: false, note: "" })).status, 200); assert.deepEqual((await w.see()).away.map((y) => [y.room_free, y.note]), [[false, ""]]); assert.equal((await w.one.del(`${w.at}/${id}`)).status, 200); assert.equal(w.n(), 0); assert.equal((await w.one.del(`${w.at}/${id}`)).status, 404);
});
test("an investor sees and marks nothing", async () => { const w = await world(), i = await invite(w.env, w.a.admin, w.a.hid, "inv@example.test", ["investor"]), id = await w.mark(w.one); for (const r of [await i.get(w.at), await i.post(w.at, D), await i.post(`${w.at}/${id}`, D), await i.del(`${w.at}/${id}`)]) { assert.equal(r.data.error, "investor"); assert.doesNotMatch(JSON.stringify(r.data), /Visiting/); } assert.equal(w.n(), 1); });
test("what is refused: no real days, the wrong way round, all in the past, more than a year, more than 20", async () => {
  const w = await world(); for (const x of [{ first_day: "" }, { last_day: "2026-02-31x" }, { first_day: null }, { first_day: day(5) }, { first_day: day(-9), last_day: day(-2) }, { last_day: day(400) }, { first_day: day(900), last_day: day(901) }]) await w.mark(w.one, x, 400); await w.mark(w.one, { first_day: day(-9) }); assert.equal((await w.one.post(`${w.at}/${await w.mark(w.one)}`, { ...D, last_day: day(0) })).status, 400);
  for (let i = 0; i < 18; i++) await w.mark(w.one); await w.mark(w.one, {}, 400); await w.mark(w.two, { note: "a\nb".repeat(300), room_free: "yes" }); const x = (await w.see()).away.find((y) => y.user_id === w.two.id); assert.ok(x.note.length <= 200 && !/\n/.test(x.note)); assert.equal(x.room_free, false, "only a clear yes");
});
test("deleted 30 days after the last day by the hourly run; past days are not shown before that", async () => {
  const w = await world(), a = await w.mark(w.one), b = await w.mark(w.one), c = await w.mark(w.two), set = (id, l) => w.db.prepare("UPDATE away SET first_day = '2020-01-01', last_day = ? WHERE id = ?").run(l, id); set(a, day(-30)); set(b, day(-29)); assert.deepEqual((await w.see()).away.map((x) => x.id), [c]); await worker.scheduled({}, w.env); assert.deepEqual(w.db.prepare("SELECT id FROM away").all().map((x) => x.id).sort(), [b, c].sort()); await oldAway(w.env.DB, Date.now() + 86400000).run(); assert.equal(w.n(), 1);
});
test("all days go when the person leaves, is removed or becomes investor only; also for a person who works for the house; the others stay", async () => {
  for (const how of ["leaves", "removed", "investor only"]) { const w = await world(); await staff(w.env, "member@example.test", "staff", w.a.company); await w.mark(w.one); await w.mark(w.one, { first_day: day(9), last_day: day(9) }); await w.mark(w.two); const m = `/api/h/${w.a.hid}/members/${w.a.memberId}`;
    const r = how === "leaves" ? await w.one.post(`/api/h/${w.a.hid}/leave`) : how === "removed" ? await w.a.admin.del(m) : await w.a.admin.post(m + "/tags", { tags: ["investor"] }); assert.equal(r.status, 200); assert.deepEqual((await w.see(w.two)).away.map((x) => x.user_id), [w.two.id], how); }
  const w = await world(); await staff(w.env, "member@example.test", "staff", w.a.company); await w.mark(w.one); await w.a.admin.post(`/api/h/${w.a.hid}/members/${w.a.memberId}/tags`, { tags: ["tenant", "investor"] }); await staff(w.env, "member@example.test", "viewer", w.a.company); assert.equal(w.n(), 1, "still lives there");
});
test("staff who are only an investor on my. can't mark days on app.", async () => { const w = await world(), s = await staff(w.env, "s@example.test", "staff", w.a.company); await invite(w.env, w.a.admin, w.a.hid, "s@example.test", ["investor"]); assert.equal((await w.see(s)).may_mark, false); await w.mark(s, {}, 403); assert.equal(w.n(), 0); });
