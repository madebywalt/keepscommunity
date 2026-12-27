import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, browser, houseWithMember, invite, staff } from "./helpers.mjs";

test("a house starts only with Keeps Watch; invited people join on my.", async () => {
  const env = makeEnv();
  await assert.rejects(browser(env).signIn("stranger@example.test"), "a stranger gets no code");
  const { admin, member, hid } = await houseWithMember(env);
  for (const b of [member, admin]) assert.equal((await b.post("/api/houses", { name: "X" })).status, 404, "there is no other way to start one");
  assert.equal((await member.get(`/api/h/${hid}`)).data.role, "member"); assert.equal((await admin.get(`/api/h/${hid}`)).data.role, "admin");
});
test("house walls: another house's data is refused", async () => {
  const env = makeEnv();
  const one = await houseWithMember(env);
  const two = await houseWithMember(env, "admin2@example.test", "member2@example.test");
  const post = await one.admin.post(`/api/h/${one.hid}/posts`, { body: "house one only" });
  const task = await one.admin.post(`/api/h/${one.hid}/tasks`, { title: "t" });
  for (const [m, p, b] of [["GET", `/api/h/${one.hid}`], ["GET", `/api/h/${one.hid}/posts`], ["GET", `/api/h/${one.hid}/tasks`], ["GET", `/api/h/${one.hid}/bookings`],
    ["POST", `/api/h/${one.hid}/posts`, { body: "x" }], ["GET", `/api/h/${one.hid}/posts/${post.data.id}`], ["DELETE", `/api/h/${one.hid}/posts/${post.data.id}`],
    ["POST", `/api/h/${one.hid}/tasks/${task.data.id}/done`, {}], ["POST", `/api/h/${one.hid}/invites`, { email: "z@example.test" }]])
    assert.equal((await two.admin.call(m, p, b)).status, 403, `${m} ${p}`);
  // Using house two's address with house one's ids finds nothing.
  assert.equal((await two.admin.get(`/api/h/${two.hid}/posts/${post.data.id}`)).status, 404);
  assert.equal((await two.admin.post(`/api/h/${two.hid}/tasks/${task.data.id}/done`, {})).status, 404);
});
test("admin actions refused for a member", async () => {
  const env = makeEnv(); const { member, hid, admin } = await houseWithMember(env);
  const adminId = (await admin.get("/api/me")).data.user.id;
  const post = await admin.post(`/api/h/${hid}/posts`, { body: "x" });
  for (const [m, p, b] of [["POST", `/api/h/${hid}`, { name: "Mine" }], ["POST", `/api/h/${hid}/rooms`, { name: "Kitchen" }], ["POST", `/api/h/${hid}/invites`, { email: "z@example.test" }],
    ["DELETE", `/api/h/${hid}/members/${adminId}`], ["POST", `/api/h/${hid}/staff/${adminId}`, { role: "member" }], ["DELETE", `/api/h/${hid}/staff/${adminId}`], ["POST", `/api/h/${hid}/posts/${post.data.id}/pin`, { pinned: true }],
    ["POST", `/api/h/${hid}/bookables`, { name: "Washer" }], ["DELETE", `/api/h/${hid}/posts/${post.data.id}`]])
    assert.equal((await member.call(m, p, b)).status, 403, `${m} ${p}`);
});
test("removing a member ends access at once", async () => {
  const env = makeEnv(); const { admin, member, hid, memberId } = await houseWithMember(env);
  assert.equal((await member.get(`/api/h/${hid}/posts`)).status, 200);
  assert.equal((await admin.del(`/api/h/${hid}/members/${memberId}`)).status, 200);
  assert.equal((await member.get(`/api/h/${hid}/posts`)).status, 403);
  assert.equal((await member.post(`/api/h/${hid}/posts`, { body: "still here?" })).status, 403);
});
test("board: post, reply, unread, pin, delete rules", async () => {
  const env = makeEnv(); const { admin, member, hid } = await houseWithMember(env);
  const p = await admin.post(`/api/h/${hid}/posts`, { body: "<script>alert(1)</script> hello" });
  let list = (await member.get(`/api/h/${hid}/posts`)).data.posts;
  assert.equal(list[0].unread, true); assert.equal(list[0].body, "<script>alert(1)</script> hello", "stored as written; the page escapes it");
  await member.get(`/api/h/${hid}/posts/${p.data.id}`);
  assert.equal((await member.get(`/api/h/${hid}/posts`)).data.posts[0].unread, false);
  await new Promise((r) => setTimeout(r, 5));
  const rep = await member.post(`/api/h/${hid}/posts/${p.data.id}/replies`, { body: "reply" });
  assert.equal((await admin.get(`/api/h/${hid}/posts`)).data.posts[0].unread, true, "a reply marks it unread for others");
  assert.equal((await member.del(`/api/h/${hid}/posts/${p.data.id}`)).status, 403, "member can't delete admin's post");
  assert.equal((await admin.del(`/api/h/${hid}/replies/${rep.data.id}`)).status, 200, "admin deletes any reply");
  const mine = await member.post(`/api/h/${hid}/posts`, { body: "mine" });
  assert.equal((await member.del(`/api/h/${hid}/posts/${mine.data.id}`)).status, 200, "writer deletes own");
  const p2 = await member.post(`/api/h/${hid}/posts`, { body: "newer" });
  await admin.post(`/api/h/${hid}/posts/${p.data.id}/pin`, { pinned: true });
  assert.equal((await member.get(`/api/h/${hid}/posts`)).data.posts[0].id, p.data.id, "pinned first");
  assert.ok(p2.data.id);
});
test("tasks: I'll do it, done, safety and late first", async () => {
  const env = makeEnv(); const { admin, member, hid, memberId } = await houseWithMember(env);
  await admin.post(`/api/h/${hid}/tasks`, { title: "later", due: "2099-01-01" });
  const late = await admin.post(`/api/h/${hid}/tasks`, { title: "late", due: "2000-01-01" });
  const safe = await admin.post(`/api/h/${hid}/tasks`, { title: "smoke alarm", safety: true });
  let tasks = (await member.get(`/api/h/${hid}/tasks`)).data.tasks;
  assert.equal(tasks[0].id, safe.data.id); assert.equal(tasks[1].id, late.data.id);
  await member.post(`/api/h/${hid}/tasks/${late.data.id}/take`);
  await member.post(`/api/h/${hid}/tasks/${late.data.id}/done`, { done: true });
  tasks = (await member.get(`/api/h/${hid}/tasks`)).data.tasks;
  const t = tasks.find((x) => x.id === late.data.id); assert.equal(t.owner_id, memberId); assert.ok(t.done_at);
  assert.equal((await admin.post(`/api/h/${hid}/tasks`, { title: "x", owner_id: "u_000000000000000000000000" })).status, 400, "owner must be in the house");
  assert.equal((await member.del(`/api/h/${hid}/tasks/${safe.data.id}`)).status, 403);
});
test("invites are capped at 100 a day per house; wrong-type input is refused, not a crash", async () => {
  const env = makeEnv(); const { admin, hid } = await houseWithMember(env);
  let last, ok = 0; for (let i = 0; i < 101; i++) { last = await admin.post(`/api/h/${hid}/invites`, { email: `p${i}@example.test` }); ok += last.status === 200; }
  assert.equal(ok, 99, "the helper used one");
  assert.equal(last.status, 429);
  assert.equal((await admin.post(`/api/h/${hid}/tasks`, { title: "x", owner_id: { a: 1 } })).status, 400);
});
test("tags: set by an admin, seen by all, stay tags change no access, rules hold", async () => {
  const env = makeEnv(); const { admin, member, hid, memberId } = await houseWithMember(env);
  assert.equal((await member.post(`/api/h/${hid}/members/${memberId}/tags`, { tags: ["investor"] })).status, 403, "members can't set tags");
  assert.equal((await admin.post(`/api/h/${hid}/members/${memberId}/tags`, { tags: ["tenant", "subletter"] })).status, 400, "one stay tag");
  assert.equal((await admin.post(`/api/h/${hid}/members/${memberId}/tags`, { tags: ["owner", "tenant"] })).status, 400, "owner is a stay tag");
  assert.equal((await admin.post(`/api/h/${hid}/members/${memberId}/tags`, { tags: ["investor", "guest"] })).status, 400, "an unknown tag is refused");
  assert.equal((await admin.post(`/api/h/${hid}/members/${memberId}/tags`, { tags: ["subletter", "investor"], until: "2000-01-31" })).status, 200);
  const seen = (await member.get(`/api/h/${hid}`)).data.members.find((m) => m.id === memberId).tags;
  assert.deepEqual(seen.map((t) => t.tag).sort(), ["investor", "subletter"], "everyone sees tags");
  assert.equal(seen.find((t) => t.tag === "subletter").until, "2000-01-31");
  // A past end date removes nobody, and tags give no admin access.
  assert.equal((await member.get(`/api/h/${hid}/posts`)).status, 200);
  for (const [m, p, b] of [["POST", `/api/h/${hid}/rooms`, { name: "x" }], ["POST", `/api/h/${hid}/invites`, { email: "q@example.test" }], ["POST", `/api/h/${hid}/bookables`, { name: "y" }]])
    assert.equal((await member.call(m, p, b)).status, 403, `${p} stays admin-only with tags`);
  await admin.post(`/api/h/${hid}/members/${memberId}/tags`, { tags: [] });
  assert.equal((await member.get(`/api/h/${hid}`)).data.members.find((m) => m.id === memberId).tags.length, 0, "a person can have no tag");
});
test("tags in the invite are applied when it is accepted", async () => {
  const env = makeEnv(), { admin, hid } = await houseWithMember(env), sub = await invite(env, admin, hid, "sub@example.test", ["subletter"], "2099-06-30");
  const me = (await sub.get(`/api/h/${hid}`)).data.members.find((m) => m.email === "sub@example.test"); assert.deepEqual(me.tags, [{ tag: "subletter", until: "2099-06-30" }]);
});
test("an invite is never for a person who runs the house", async () => {
  const env = makeEnv(), { admin, hid } = await houseWithMember(env);
  for (const role of ["admin", "owner", "staff", null, ["member"]]) assert.equal((await admin.post(`/api/h/${hid}/invites`, { email: "z@example.test", role })).status, 400, String(role));
});
test("the invite email opens my.", async () => {
  const env = makeEnv({ MAIL_MODE: "live", RESEND_API_KEY: "test" }), real = globalThis.fetch, sent = []; env.MAIL_MODE = "demo"; const { admin, hid } = await houseWithMember(env); env.MAIL_MODE = "live";
  globalThis.fetch = async (u, i) => { sent.push(JSON.parse(i.body)); return new Response("{}"); }; try { await admin.post(`/api/h/${hid}/invites`, { email: "z@example.test" }); } finally { globalThis.fetch = real; }
  assert.match(sent[0].text, /http:\/\/my\.localhost\/\n/); assert.doesNotMatch(sent[0].text, /app\.localhost/);
});
test("the open invites show who sent each one and when; every house admin can end one, staff without the admin role see none", async () => {
  const env = makeEnv(), h = await houseWithMember(env), at = `/api/h/${h.hid}`, boss = await staff(env, "taylor@example.test", "admin", h.company), robin = await staff(env, "robin@example.test", "staff", h.company); await boss.post("/api/me", { name: "Taylor Sample" });
  await boss.post(`${at}/invites`, { email: "one@example.test" }); await h.admin.post(`${at}/invites`, { email: "two@example.test" }); const list = (await h.admin.get(at)).data.invites, one = list.find((i) => i.email === "one@example.test"), two = list.find((i) => i.email === "two@example.test");
  assert.equal(one.sender, "Taylor Sample"); assert.equal(two.sender, "admin@example.test", "no name yet: the email, which admins see anyway"); assert.ok(Date.now() - Date.parse(one.created_at) < 60000);
  assert.deepEqual((await robin.get(at)).data.invites, []); assert.equal((await robin.del(`${at}/invites/${one.id}`)).status, 403);
  assert.equal((await h.admin.del(`${at}/invites/${one.id}`)).status, 200); assert.equal((await boss.del(`${at}/invites/${two.id}`)).status, 200); assert.deepEqual((await boss.get(at)).data.invites, []);
});
test("3 invites a day to one address in a house; other addresses and other houses go on; the counter is gone the next day", async () => {
  const env = makeEnv(), a = await houseWithMember(env), b = await houseWithMember(env, "adminb@example.test", "memberb@example.test"), send = async (h, email) => (await h.admin.post(`/api/h/${h.hid}/invites`, { email })).status;
  for (let i = 0; i < 3; i++) assert.equal(await send(a, "new@example.test"), 200); assert.equal(await send(a, " NEW@example.test "), 429); assert.equal(await send(a, "other@example.test"), 200); assert.equal(await send(b, "new@example.test"), 200);
  const open = () => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM invites WHERE house_id = ? AND email = 'new@example.test' AND revoked_at IS NULL").get(a.hid).n; assert.equal(open(), 1, "the last invite still works");
  const { cleanup } = await import("../src/signin.js"); await cleanup(env.DB, Date.now() + 86400000); assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM limits WHERE k LIKE 'invto:%'").get().n, 0);
});
