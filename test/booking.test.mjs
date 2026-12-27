import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, houseWithMember } from "./helpers.mjs";
import { unitsFor } from "../src/worker.js";

test("units: slots and nights", () => {
  assert.deepEqual(unitsFor({ mode: "slot", slot_minutes: 60 }, "2027-01-05T09:00", "2027-01-05T11:00"), ["2027-01-05T09:00", "2027-01-05T10:00"]);
  assert.deepEqual(unitsFor({ mode: "night" }, "2027-01-05", "2027-01-07"), ["2027-01-05", "2027-01-06"]);
  assert.throws(() => unitsFor({ mode: "slot", slot_minutes: 60 }, "2027-01-05T09:30", "2027-01-05T10:30"));
});
test("book, change, cancel; overlap refused; change keeps the old booking if it would clash", async () => {
  const env = makeEnv(); const { admin, member, hid } = await houseWithMember(env);
  const w = await admin.post(`/api/h/${hid}/bookables`, { name: "Washer", mode: "slot", slot_minutes: 60 });
  const a = await member.post(`/api/h/${hid}/bookings`, { bookable_id: w.data.id, start: "2027-01-05T09:00", end: "2027-01-05T11:00" });
  assert.equal(a.status, 200);
  const clash = await admin.post(`/api/h/${hid}/bookings`, { bookable_id: w.data.id, start: "2027-01-05T10:00", end: "2027-01-05T12:00" });
  assert.equal(clash.status, 409);
  const b = await admin.post(`/api/h/${hid}/bookings`, { bookable_id: w.data.id, start: "2027-01-05T11:00", end: "2027-01-05T12:00" });
  assert.equal(b.status, 200, "back-to-back is fine");
  assert.equal((await member.post(`/api/h/${hid}/bookings/${a.data.id}`, { start: "2027-01-05T10:00", end: "2027-01-05T12:00" })).status, 409);
  const list = (await member.get(`/api/h/${hid}/bookings?from=2027-01-01&to=2027-01-31`)).data.bookings;
  assert.equal(list.find((x) => x.id === a.data.id).start_at, "2027-01-05T09:00", "failed change left it as it was");
  assert.equal((await member.post(`/api/h/${hid}/bookings/${b.data.id}`, { start: "2027-01-05T13:00", end: "2027-01-05T14:00" })).status, 403, "not your booking");
  assert.equal((await member.del(`/api/h/${hid}/bookings/${a.data.id}`)).status, 200);
  assert.equal((await admin.post(`/api/h/${hid}/bookings`, { bookable_id: w.data.id, start: "2027-01-05T09:00", end: "2027-01-05T10:00" })).status, 200, "free again after cancel");
});
test("two bookings at the same moment: exactly one wins", async () => {
  const env = makeEnv(); const { admin, member, hid } = await houseWithMember(env);
  const room = await admin.post(`/api/h/${hid}/bookables`, { name: "Guest room", mode: "night" });
  const [x, y] = await Promise.all([
    admin.post(`/api/h/${hid}/bookings`, { bookable_id: room.data.id, start: "2027-02-01", end: "2027-02-03" }),
    member.post(`/api/h/${hid}/bookings`, { bookable_id: room.data.id, start: "2027-02-02", end: "2027-02-04" })]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM bookings").get().n, 1);
});
test("an admin cancelling someone's booking must give a reason, and the person sees it", async () => {
  const env = makeEnv(); const { admin, member, hid } = await houseWithMember(env);
  const w = await admin.post(`/api/h/${hid}/bookables`, { name: "Washer" });
  const bk = await member.post(`/api/h/${hid}/bookings`, { bookable_id: w.data.id, start: "2099-01-05T09:00", end: "2099-01-05T10:00" });
  assert.equal((await admin.del(`/api/h/${hid}/bookings/${bk.data.id}`)).status, 400);
  assert.equal((await admin.del(`/api/h/${hid}/bookings/${bk.data.id}?reason=Plumber%20needs%20it`)).status, 200);
  const notes = (await member.get(`/api/h/${hid}/notes`)).data.notes; assert.equal(notes.length, 1); assert.match(notes[0].text, /Plumber needs it/);
  assert.equal((await admin.get(`/api/h/${hid}/notes`)).data.notes.length, 0, "only the booker sees it");
  await member.post(`/api/h/${hid}/notes/${notes[0].id}/seen`);
  assert.equal((await member.get(`/api/h/${hid}/notes`)).data.notes.length, 0);
});
test("past bookings refused; wrong-type times refused; removed member's future bookings are freed", async () => {
  const env = makeEnv(); const { admin, member, hid, memberId } = await houseWithMember(env);
  const w = await admin.post(`/api/h/${hid}/bookables`, { name: "Washer" });
  assert.equal((await member.post(`/api/h/${hid}/bookings`, { bookable_id: w.data.id, start: "2001-04-01T09:00", end: "2001-04-01T10:00" })).status, 400);
  assert.equal((await member.post(`/api/h/${hid}/bookings`, { bookable_id: w.data.id, start: ["x"], end: {} })).status, 400);
  assert.equal((await member.post(`/api/h/${hid}/bookings`, { bookable_id: w.data.id, start: "2099-01-05T09:00", end: "2099-01-05T10:00" })).status, 200);
  await admin.del(`/api/h/${hid}/members/${memberId}`);
  assert.equal((await admin.post(`/api/h/${hid}/bookings`, { bookable_id: w.data.id, start: "2099-01-05T09:00", end: "2099-01-05T10:00" })).status, 200);
});
test("things booked by the night come first, then by name", async () => {
  const env = makeEnv(), a = await houseWithMember(env), p = `/api/h/${a.hid}/bookables`; for (const [name, mode] of [["Workshop", "slot"], ["Guest room", "night"], ["Car", "slot"], ["Attic bed", "night"]]) assert.equal((await a.admin.post(p, { name, mode })).status, 200);
  assert.deepEqual((await a.member.get(`/api/h/${a.hid}/bookings`)).data.things.map((x) => x.name), ["Attic bed", "Guest room", "Car", "Workshop"]);
});
