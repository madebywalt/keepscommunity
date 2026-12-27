// The owner's data download: who gets it, what is in it, and what is not. And the 14 days of an open invite.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { makeEnv, browser, houseWithMember, staff } from "./helpers.mjs";
import { csv, zip } from "../src/download.js";
import { JPG } from "./routes.mjs";

const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const unzip = (buf) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kc-")), f = path.join(dir, "a.zip"); fs.writeFileSync(f, buf);
  const out = JSON.parse(execFileSync("python3", ["-I", "-c", "import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps({n: z.read(n).decode('utf-8') for n in z.namelist()}))", f]).toString()); fs.rmSync(dir, { recursive: true }); return out; };
// The call that keeps the bytes.
const get = async (env, b, hid) => { const { default: worker } = await import("../src/worker.js"); return worker.fetch(new Request(`http://${b.side}.localhost/api/h/${hid}/download`.replace("http:", "https:"), { headers: { cookie: b.cookie } }), env); };

test("only the Keeps Watch owner of this house gets the file", async () => {
  const env = makeEnv(), a = await houseWithMember(env), b = await houseWithMember(env, "ownerb@example.test", "memberb@example.test"), admin = await staff(env, "kwadmin@example.test", "admin", a.company), person = await staff(env, "staff@example.test", "staff", a.company);
  assert.equal((await a.admin.post(`/api/h/${a.hid}/staff/${person.id}`, { role: "admin" })).status, 200);
  for (const [name, x, want] of [["Keeps Watch admin", admin, "not_owner"], ["staff raised to admin", person, "not_owner"], ["resident", a.member, "wrong_address"], ["owner of another house", b.admin, "not_member"], ["resident of another house", b.member, "not_member"], ["signed out", browser(env, { side: "app" }), "signed_out"]]) { const r = await x.get(`/api/h/${a.hid}/download`); assert.ok([401, 403].includes(r.status), name); assert.equal(r.data.error, want, name); }
  const r = await get(env, a.admin, a.hid); assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "application/zip"); assert.match(r.headers.get("content-disposition"), /^attachment; filename="keeps-community-\d{4}-\d\d-\d\d\.zip"$/); assert.equal(r.headers.get("cache-control"), "no-store");
});
test("the file holds this house only, and no ids, codes, sessions, keys, deleted things or private notes", async () => {
  const env = makeEnv(), a = await houseWithMember(env), b = await houseWithMember(env, "ownerb@example.test", "memberb@example.test"), at = `/api/h/${a.hid}`, bt = `/api/h/${b.hid}`, ok = async (p) => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.id; };
  await ok(a.member.post("/api/me", { name: "Zoë Sample" })); await ok(a.admin.post(at + "/rooms", { name: "Attic" }));
  await ok(a.admin.post(`${at}/members/${a.memberId}/tags`, { tags: ["subletter"], until: day(40) })); await ok(a.admin.post(at + "/invites", { email: "open@example.test" }));
  const post = await ok(a.member.post(at + "/posts", { body: '=1+1 "quoted", and\na new line' })), gone = await ok(a.member.post(at + "/posts", { body: "DELETEDPOST" })); await ok(a.admin.post(`${at}/posts/${post}/replies`, { body: "A reply" })); await ok(a.member.del(`${at}/posts/${gone}`));
  await ok(a.member.post(at + "/tasks", { title: "Water the plants", owner_id: a.memberId, due: day(2), safety: true })); const old = await ok(a.member.post(at + "/tasks", { title: "OLDTASK" })); env.DB.raw.prepare("UPDATE tasks SET done_at = ? WHERE id = ?").run(new Date(Date.now() - 20 * 86400000).toISOString(), old);
  const thing = await ok(a.admin.post(at + "/bookables", { name: "Guest room", mode: "night" })); await ok(a.member.post(at + "/bookings", { bookable_id: thing, start: day(3), end: day(5), note: "Sister visits" }));
  const past = await ok(a.member.post(at + "/bookings", { bookable_id: thing, start: day(12), end: day(13), note: "PASTBOOKING" })); env.DB.raw.prepare("UPDATE bookings SET start_at = '2026-01-01', end_at = '2026-01-02' WHERE id = ?").run(past);
  const cancel = await ok(a.member.post(at + "/bookings", { bookable_id: thing, start: day(8), end: day(9) })); await ok(a.admin.del(`${at}/bookings/${cancel}?reason=PRIVATENOTE`));
  await ok(b.member.post(bt + "/posts", { body: "OTHERHOUSE" })); await ok(b.admin.post(bt + "/tasks", { title: "OTHERHOUSE" })); await ok(b.admin.post(bt + "/rooms", { name: "OTHERHOUSE" })); await ok(b.admin.post(bt + "/invites", { email: "otherhouse@example.test" }));
  await ok(a.admin.post(at + "/settings", { phone: "(555) 010-0100", address: "1 Sample Street", email: "house@example.test", rules: "Shoes off.\nQuiet after ten.", time_zone: "America/New_York" }));
  const before = JSON.stringify(env.DB.raw.prepare("SELECT * FROM posts").all()), f = unzip(Buffer.from(await (await get(env, a.admin, a.hid)).arrayBuffer())), all = JSON.stringify(f);
  assert.deepEqual(Object.keys(f).sort(), ["Board.csv", "Bookings.csv", "Days away.csv", "Decisions.csv", "Guests and booking links.csv", "House news.csv", "House rules.txt", "House.csv", "Open invites.csv", "People.csv", "Read me.txt", "Rooms.csv", "Shopping basics.csv", "Shopping list.csv", "Tasks.csv", "Things to book.csv", "Votes.csv"]);
  assert.match(f["People.csv"], /Zoë Sample,member@example\.test,House member,Subletter until /); assert.match(f["People.csv"], /admin@example\.test,Owner/); assert.match(f["Open invites.csv"], /open@example\.test/); assert.match(f["Rooms.csv"], /Attic/); assert.match(f["House.csv"], /\(555\) 010-0100,house@example\.test,1 Sample Street,no,America\/New_York/); assert.match(f["House rules.txt"], /Quiet after ten/);
  assert.match(f["Board.csv"], /1,Post,Zoë Sample,"'=1\+1 ""quoted"", and\na new line"/); assert.match(f["Board.csv"], /1,Reply,[^,]*,A reply/); assert.match(f["Tasks.csv"], /Water the plants,Zoë Sample,\d{4}-\d\d-\d\d,yes/); assert.match(f["Bookings.csv"], /Guest room,Zoë Sample,.*Sister visits/);
  assert.doesNotMatch(all, /PASTBOOKING|DELETEDPOST|OLDTASK|PRIVATENOTE|OTHERHOUSE|otherhouse|ownerb|memberb/); assert.doesNotMatch(all, /\b[a-z]_[a-f0-9]{24}\b|c_admin|a_pass|p_admin/, "no ids"); for (const x of [a.admin.token, a.member.token]) assert.ok(!all.includes(x));
  assert.equal(JSON.stringify(env.DB.raw.prepare("SELECT * FROM posts").all()), before, "reading changes nothing");
});
test("a spreadsheet never runs a cell, and an empty file set is still a zip", async () => {
  for (const x of ["=A1", "+1", "-1", "@x", " =A1", "\t=A1"]) assert.match(csv(["h"], [[x]]).split("\r\n")[1], /^"?'/, JSON.stringify(x)); for (const x of ["hello;=1+41", "hi\n=2+40;x", "a\t@b", "a; +1"]) assert.doesNotMatch(csv(["h"], [[x]]), /[;\t\n]\s*[=+\-@]/, JSON.stringify(x)); assert.equal(csv(["h"], [["a-b=c+d@e"]]).split("\r\n")[1], "a-b=c+d@e"); assert.match(csv(["h"], [["plain", null, 5]]), /plain,,5/); assert.equal((await zip([])).length, 22);
});
test("an open invite ends by itself after 14 days: no code, not in the lists, can't be accepted, and can be sent again", async () => {
  const env = makeEnv(), h = await houseWithMember(env), at = `/api/h/${h.hid}`, send = async () => (await h.admin.post(at + "/invites", { email: "new@example.test" })).data.id, age = (id, days) => env.DB.raw.prepare("UPDATE invites SET created_at = ? WHERE id = ?").run(new Date(Date.now() - days * 86400000).toISOString(), id);
  const one = await send(), p = await browser(env).signIn("new@example.test"), lists = async () => [(await p.get("/api/me")).data.invites.length, (await h.admin.get(at)).data.invites.length], code = async () => !!(await browser(env).post("/api/signin/start", { email: "new@example.test" })).data.demo_code;
  age(one, 13.99); assert.deepEqual(await lists(), [1, 1]); assert.equal(await code(), true);
  age(one, 14.01); assert.deepEqual(await lists(), [0, 0]); assert.equal(await code(), false); assert.equal((await p.post(`/api/invites/${one}/accept`)).status, 404);
  const two = await send(); assert.equal((await p.post(`/api/invites/${two}/accept`)).status, 200); assert.equal((await p.get(at)).status, 200);
});
test("House news in the download: the table, and each photo as it is; a story without a photo has none", async () => {
  const env = makeEnv(), a = await houseWithMember(env), at = `/api/h/${a.hid}/news`, S = { headline: "Garden", body: "Greens", name: "Sam", public_ok: true }; await a.member.post(at, { ...S, photo: JPG }); await a.member.post(at, { ...S, headline: "=Bikes", public_ok: false }); const buf = Buffer.from(await (await get(env, a.admin, a.hid)).arrayBuffer()), dir = fs.mkdtempSync(path.join(os.tmpdir(), "kc-")), f = path.join(dir, "a.zip"); fs.writeFileSync(f, buf);
  const out = JSON.parse(execFileSync("python3", ["-I", "-c", "import zipfile,sys,json,base64; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps({n: base64.b64encode(z.read(n)).decode() for n in z.namelist() if 'news' in n or 'photos' in n}))", f]).toString()); fs.rmSync(dir, { recursive: true }); const csvText = Buffer.from(out["House news.csv"], "base64").toString(), no = csvText.match(/(\d),Garden/)[1]; assert.deepEqual(Object.keys(out).sort(), ["House news.csv", `photos/${no}.jpg`]); assert.equal(out[`photos/${no}.jpg`], env.DB.raw.prepare("SELECT data FROM story_photos").get().data); assert.match(csvText, /'=Bikes/); assert.match(csvText, /,Greens,Sam,,yes,/);
});
