import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeEnv, browser, houseWithMember, invite, staff, HOST } from "./helpers.mjs";

const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const join = invite;
async function setup() {
  const env = makeEnv(), h = await houseWithMember(env), inv = await join(env, h.admin, h.hid, "inv@example.test", ["investor"]);
  const at = `/api/h/${h.hid}`, open = (await h.admin.post(`${at}/posts`, { body: "for investors", investors: true })).data.id, priv = (await h.admin.post(`${at}/posts`, { body: "house only" })).data.id;
  const reply = (await h.member.post(`${at}/posts/${open}/replies`, { body: "secret reply" })).data.id, task = (await h.admin.post(`${at}/tasks`, { title: "secret task" })).data.id;
  const thing = (await h.admin.post(`${at}/bookables`, { name: "secret room", mode: "night" })).data.id;
  const booking = (await h.member.post(`${at}/bookings`, { bookable_id: thing, start: day(3), end: day(4) })).data.id;
  const room = (await h.admin.post(`${at}/rooms`, { name: "secret kitchen" })).data.id;
  return { env, ...h, inv, at, open, priv, reply, task, thing, booking, room };
}
test("investor only: sees shared posts and nothing else about the house", async () => {
  const s = await setup();
  const house = (await s.inv.get(s.at)).data;
  assert.equal(house.role, "investor"); assert.deepEqual([house.rooms, house.members, house.invites], [[], [], []]);
  const posts = (await s.inv.get(`${s.at}/posts`)).data.posts;
  assert.deepEqual(posts.map((p) => p.id), [s.open]);
  assert.deepEqual(Object.keys(posts[0]).sort(), ["author", "body", "created_at", "id", "pinned", "unread"], "no reply count, reply time or ids of people");
  const one = await s.inv.get(`${s.at}/posts/${s.open}`);
  assert.equal(one.data.post.body, "for investors"); assert.equal(one.data.replies, undefined);
  assert.equal((await s.inv.get(`${s.at}/posts/${s.priv}`)).status, 404, "an unshared post looks like a missing one");
  for (const p of [s.at, `${s.at}/posts`, `${s.at}/posts/${s.open}`]) assert.doesNotMatch(JSON.stringify((await s.inv.get(p)).data), /secret|house only|example\.test/);
});
test("investor only: every other house route is refused, by method and path", async () => {
  const s = await setup(), a = s.at;
  const routes = [["POST", ""], ["POST", "/setup"], ["POST", "/rooms"], ["DELETE", `/rooms/${s.room}`], ["POST", "/invites"], ["DELETE", "/invites/i_000000000000000000000000"], ["POST", `/members/${s.memberId}/tags`], ["POST", `/members/${s.inv.id}/tags`],
    ["POST", `/members/${s.inv.id}`], ["DELETE", `/members/${s.memberId}`], ["GET", "/notes"], ["GET", "/download"], ["GET", "/settings"], ["POST", "/settings"], ["GET", "/logo"], ["POST", "/logo"], ["DELETE", "/logo"], ["POST", `/staff/${s.adminId}`], ["DELETE", `/staff/${s.adminId}`], ["POST", "/notes/n_000000000000000000000000/seen"], ["POST", "/posts"], ["DELETE", `/posts/${s.open}`], ["POST", `/posts/${s.open}/replies`],
    ["POST", `/posts/${s.open}/pin`], ["POST", `/posts/${s.priv}/investors`], ["DELETE", `/replies/${s.reply}`], ["GET", "/tasks"], ["POST", "/tasks"], ["POST", `/tasks/${s.task}`], ["DELETE", `/tasks/${s.task}`], ["POST", `/tasks/${s.task}/take`], ["POST", `/tasks/${s.task}/done`],
    ["GET", "/bookings"], ["POST", "/bookings"], ["POST", `/bookings/${s.booking}`], ["DELETE", `/bookings/${s.booking}`], ["POST", "/bookables"], ["DELETE", `/bookables/${s.thing}`], ["POST", "/offers"], ["POST", "/stays/own"], ["POST", "/stays/ask"], ["GET", "/pay"], ["POST", "/pay"], ["POST", "/pay/price"], ["GET", "/stays"], ["GET", "/stays/free"], ["POST", "/stays"], ["POST", "/stays/l_000000000000000000000000/answer"], ["GET", "/team"], ["POST", "/team"], ["GET", "/anything-new"]];
  const body = { name: "x", body: "x", title: "x", email: "z@example.test", role: "admin", tags: [], shared: true, bookable_id: s.thing, start: day(8), end: day(9) };
  for (const [m, p] of routes) assert.equal((await s.inv.call(m, a + p, m === "POST" ? body : undefined)).status, 403, `${m} ${p}`);
  // Every path word in house() is in the list above, so a new route needs a line here.
  const src = fs.readFileSync(new URL("../src/worker.js", import.meta.url), "utf8"), inHouse = src.slice(src.indexOf("async function house("), src.indexOf("export function unitsFor"));
  const words = new Set([...inHouse.matchAll(/rest (?:===|\.match\()\s*(?:"|\/\^\\)\/([a-z]+)/g)].map((x) => x[1])); assert.ok(words.size >= 8);
  for (const w of words) assert.ok(w === "leave" || routes.some(([, p]) => p.startsWith("/" + w)), `route /${w} needs an investor test`);
});
test("a person who lives there and invests keeps full access; the tag change works at once", async () => {
  const s = await setup();
  const both = await join(s.env, s.admin, s.hid, "both@example.test", ["owner", "investor"]);
  assert.equal((await both.get(s.at)).data.role, "member"); assert.equal((await both.get(`${s.at}/posts`)).data.posts.length, 2);
  await s.member.post(`${s.at}/tasks/${s.task}/take`);
  assert.equal((await s.admin.post(`${s.at}/members/${s.memberId}/tags`, { tags: ["investor"] })).status, 200);
  assert.equal((await s.member.get(`${s.at}/tasks`)).status, 403); assert.equal((await s.member.get(`${s.at}/posts/${s.priv}`)).status, 404);
  assert.equal((await s.admin.get(`${s.at}/tasks`)).data.tasks[0].owner_id, null, "their task has no owner again");
  assert.equal((await s.admin.get(`${s.at}/bookings`)).data.bookings.length, 0, "their future booking is freed");
  await s.admin.post(`${s.at}/members/${s.memberId}/tags`, { tags: [] });
  assert.equal((await s.member.get(`${s.at}/tasks`)).status, 200, "no tag is a normal member");
});
test("a task can't go to an investor, but it can go to house staff", async () => {
  const s = await setup(); assert.equal((await s.admin.post(`${s.at}/tasks`, { title: "x", owner_id: s.inv.id })).status, 400);
  assert.equal((await s.member.post(`${s.at}/tasks`, { title: "x", owner_id: s.adminId })).status, 200);
});
test("only the writer shares a post; the writer or an admin stops sharing", async () => {
  const s = await setup(), mine = (await s.member.post(`${s.at}/posts`, { body: "mine" })).data.id, p = `${s.at}/posts/${mine}/investors`;
  assert.equal((await s.member.get(`${s.at}/posts`)).data.posts.find((x) => x.id === mine).investors, 0, "off unless chosen");
  assert.equal((await s.admin.post(p, { shared: true })).status, 403);
  assert.equal((await s.member.post(p, { shared: true })).status, 200); assert.equal((await s.inv.get(`${s.at}/posts/${mine}`)).status, 200);
  assert.equal((await s.admin.post(p, { shared: false })).status, 200); assert.equal((await s.inv.get(`${s.at}/posts/${mine}`)).status, 404);
  assert.equal((await s.member.post(`${s.at}/posts/${s.open}/investors`, { shared: false })).status, 403);
});
test("an invite with unreadable tags is refused, not opened as a full member", async () => {
  const s = await setup(); const inv = await s.admin.post(`${s.at}/invites`, { email: "bad@example.test", tags: ["investor"] });
  s.env.DB.raw.exec(`UPDATE invites SET tags = '{broken' WHERE id = '${inv.data.id}'`);
  const b = await browser(s.env).signIn("bad@example.test");
  assert.equal((await b.post(`/api/invites/${inv.data.id}/accept`)).status, 409); assert.equal((await b.get(s.at)).status, 403);
});
test("leaving cleans up like removal: tasks, future bookings and tags go; posts and replies stay with the name", async () => {
  for (const how of ["leave", "remove"]) {
    const s = await setup(), post = (await s.member.post(`${s.at}/posts`, { body: "I was here" })).data.id;
    await s.member.post("/api/me", { name: "Pat Sample" }); await s.member.post(`${s.at}/tasks/${s.task}/take`);
    await s.admin.post(`${s.at}/members/${s.memberId}/tags`, { tags: ["tenant"] });
    assert.equal((how === "leave" ? await s.member.post(`${s.at}/leave`) : await s.admin.del(`${s.at}/members/${s.memberId}`)).status, 200);
    assert.equal((await s.member.get(s.at)).status, 403);
    assert.equal((await s.admin.get(`${s.at}/tasks`)).data.tasks[0].owner_id, null, how); assert.equal((await s.admin.get(`${s.at}/bookings`)).data.bookings.length, 0, how);
    const n = (t) => s.env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n; assert.equal(n("booking_units"), 0, how);
    assert.equal(s.env.DB.raw.prepare("SELECT COUNT(*) AS n FROM member_tags WHERE user_id = ?").get(s.memberId).n, 0, how);
    const d = (await s.admin.get(`${s.at}/posts/${post}`)).data; assert.equal(d.post.author, "Pat Sample", how);
    assert.equal((await s.admin.get(`${s.at}/posts/${s.open}`)).data.replies.length, 1, how);
  }
  const s = await setup(); assert.equal((await s.inv.post(`${s.at}/leave`)).status, 200, "an investor can leave"); assert.equal((await s.inv.get(s.at)).status, 403);
  assert.equal((await s.admin.post(`${s.at}/leave`)).data.error, "wrong_address", "staff leave in Keeps Watch");
});

// Runs `during` when the database is about to run the first statement that matches, to put one request inside another.
function interrupt(env, match, during) {
  const real = env.DB.prepare; let done = false;
  env.DB.prepare = (sql) => { const st = real(sql); if (done || !match.test(sql)) return st; const run = st.run; st.run = async () => { if (!done) { done = true; await during(); } return run(); }; return st; };
}
test("a request that was slow to send its body is checked after the body arrives", async () => {
  const { default: worker } = await import("../src/worker.js"), s = await setup();
  let send; const gate = new Promise((r) => { send = r; });
  const stream = new ReadableStream({ async start(c) { await gate; c.enqueue(new TextEncoder().encode(JSON.stringify({ body: "late", investors: true }))); c.close(); } });
  const slow = worker.fetch(new Request(HOST.my + s.at + "/posts", { method: "POST", duplex: "half", headers: { "x-kc": "1", cookie: s.member.cookie, "content-type": "application/json" }, body: stream }), s.env);
  await s.admin.post(`${s.at}/members/${s.memberId}/tags`, { tags: ["investor"] }); send();
  assert.equal((await slow).status, 403);
});
test("staff who lose the admin role here, or are cleared, keep no open invites", async () => {
  for (const how of ["clear", "lower"]) {
    const s = await setup(), r = await staff(s.env, "robin@example.test", "staff", s.company); await s.admin.post(`${s.at}/staff/${r.id}`, { role: "admin" });
    const back = (await r.post(`${s.at}/invites`, { email: "second@example.test" })).data.id, second = await browser(s.env).signIn("second@example.test");
    if (how === "clear") { s.env.W.ended.add(r.kwSession); assert.equal((await s.admin.del(`${s.at}/staff/${r.id}`)).status, 200); } else assert.equal((await s.admin.post(`${s.at}/staff/${r.id}`, { role: "member" })).status, 200);
    assert.equal((await second.post(`/api/invites/${back}/accept`)).status, 404, how); assert.equal((await second.get(s.at)).status, 403, how);
  }
});
test("an invite cancelled in the middle of a join is refused; a member can't accept a second invite", async () => {
  const s = await setup(), id = (await s.admin.post(`${s.at}/invites`, { email: "late@example.test" })).data.id, late = await browser(s.env).signIn("late@example.test");
  interrupt(s.env, /^UPDATE invites SET accepted_at/, () => s.admin.del(`${s.at}/invites/${id}`));
  assert.equal((await late.post(`/api/invites/${id}/accept`)).status, 404); assert.equal((await late.get(s.at)).status, 403);
  s.env.DB.raw.exec(`INSERT INTO invites (id, house_id, email, role, created_by, created_at, tags) VALUES ('i_aaaaaaaaaaaaaaaaaaaaaaaa', '${s.hid}', 'member@example.test', 'member', '${s.adminId}', '2026', '[{"tag":"investor"}]')`);
  assert.equal((await s.member.post("/api/invites/i_aaaaaaaaaaaaaaaaaaaaaaaa/accept")).status, 404); assert.equal((await s.member.get(s.at)).data.role, "member");
});
test("bad tag input never clears an Investor tag", async () => {
  const s = await setup();
  for (const b of [{}, { tags: "investor" }, { tags: null }, { tags: { 0: "investor" } }]) assert.equal((await s.admin.post(`${s.at}/members/${s.inv.id}/tags`, b)).status, 400);
  assert.equal((await s.inv.get(`${s.at}/tasks`)).status, 403);
  assert.equal((await s.admin.post(`${s.at}/invites`, { email: "q@example.test", tags: "investor" })).status, 400);
});
