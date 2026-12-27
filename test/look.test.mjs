// Look-only: the Keeps Watch role viewer. They read the pages that staff read, and the server refuses everything else, route by route.
import test from "node:test";
import assert from "node:assert/strict";
import { HOUSE_ROUTES, day } from "./routes.mjs";
import { makeEnv, houseWithMember, staff, invite, browser } from "./helpers.mjs";

const READS = ["/news", "/news/{story}", "/news/{story}/photo", "/shopping", "/away", "/decisions", "", "/logo", "/notes", "/posts", "/posts/{post}", "/tasks", "/bookings"];
async function world() {
  const env = makeEnv(), a = await houseWithMember(env), at = `/api/h/${a.hid}`, id = async (p, b, who = a.admin) => { const r = await who.post(at + p, b); assert.equal(r.status, 200, p); return r.data.id; };
  a.viewer = await staff(env, "viewer@example.test", "viewer", a.company); a.staff = await staff(env, "staff@example.test", "staff", a.company);
  const { PNG } = await import("./routes.mjs"); await a.admin.post(at + "/logo", { data: PNG });
  const ids = { member: a.memberId, staff: a.staff.id, gone: a.staff.id, room: await id("/rooms", { name: "R" }), invite: await id("/invites", { email: "x@example.test" }), post: await id("/posts", { body: "P" }), task: await id("/tasks", { title: "T" }), thing: await id("/bookables", { name: "G", mode: "night" }) };
  ids.reply = await id(`/posts/${ids.post}/replies`, { body: "r" }); ids.booking = await id("/bookings", { bookable_id: ids.thing, start: day(3), end: day(4) }); ids.note = "n_" + "a".repeat(24);
  const { JPG, soon } = await import("./routes.mjs"); ids.story = await id("/news", { headline: "N", body: "b", name: "n", photo: JPG }); ids.decision = await id("/decisions", { title: "D", body: "b", closes_at: soon }); ids.away = await id("/away", { first_day: day(1), last_day: day(2) }, a.member); await id("/shopping", { name: "S" }); await id("/shopping/basics", { name: "B" }); { const x = (await a.admin.get(at + "/shopping")).data; ids.item = x.items[0].id; ids.basic = x.basics[0].id; }
  const tables = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('sessions', 'limits')").all().map((t) => t.name);
  return { env, a, at, ids, dump: () => JSON.stringify(tables.map((t) => env.DB.raw.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all())), fill: (v) => v == null ? undefined : JSON.parse(JSON.stringify(v).replace(/\{(\w+)\}/g, (_, k) => ids[k])) };
}
for (const [, m, p, body] of HOUSE_ROUTES) test(`look-only: ${m} /api/h/:house${p}`, async () => {
  const w = await world(), before = w.dump(), r = await w.a.viewer.call(m, w.at + w.fill(p), w.fill(body));
  if (m === "GET" && READS.includes(p)) assert.equal(r.status, 200); else { assert.equal(r.status, 403); assert.equal(r.data.error, "look_only"); }
  assert.equal(w.dump(), before, "nothing changed, not a read mark either");
});
test("look-only: a route that does not exist yet is closed too, and so are odd forms of the open ones", async () => {
  const w = await world(); for (const [m, p] of [["GET", "/export"], ["GET", "/plan"], ["GET", "/settings/"], ["GET", "/posts/x"], ["GET", "/posts/"], ["PUT", ""], ["PATCH", "/tasks"], ["HEAD", "/download"], ["POST", "/pay"]]) assert.equal((await w.a.viewer.call(m, w.at + p, m === "GET" || m === "HEAD" ? undefined : {})).status, 403, `${m} ${p}`);
});
test("look-only: outside a house, no name change, no invite, no settings, and no email addresses of others", async () => {
  const w = await world(), before = w.dump(), v = w.a.viewer;
  assert.equal((await v.post("/api/me", { name: "New" })).data.error, "look_only"); assert.equal((await v.post(`/api/invites/${w.ids.invite}/accept`)).data.error, "wrong_address"); assert.equal(w.dump(), before);
  const me = (await v.get("/api/me")).data; assert.deepEqual(me.houses.map((h) => [h.id, h.role]), [[w.a.hid, "viewer"]]); assert.equal(JSON.stringify(me).includes("kw_"), false);
  const h = (await v.get(w.at)).data; assert.equal(h.role, "viewer"); assert.deepEqual(h.invites, []); assert.ok(h.members.every((x) => x.email === undefined)); assert.deepEqual(h.staff.filter((x) => x.email).map((x) => x.id), [v.id]);
  assert.equal((await v.post("/api/signout")).status, 200);
});
test("look-only: a place on my. gives nothing on app., and app. takes nothing from my.", async () => {
  const w = await world(), my = await invite(w.env, w.a.admin, w.a.hid, "viewer@example.test"); assert.equal(my.id, w.a.viewer.id, "one person");
  assert.equal((await my.post(`${w.at}/posts`, { body: "from my." })).status, 200); assert.equal((await my.post("/api/me", { name: "Vee" })).status, 200);
  assert.equal((await w.a.viewer.post(`${w.at}/posts`, { body: "from app." })).data.error, "look_only"); assert.equal((await w.a.viewer.post(`${w.at}/tasks/${w.ids.task}/take`)).data.error, "look_only"); assert.equal((await w.a.viewer.post("/api/me", { name: "x" })).data.error, "look_only");
  assert.equal((await w.a.admin.post(`${w.at}/tasks`, { title: "for the resident", owner_id: my.id })).status, 200, "a resident can have a task");
});
test("look-only: nobody raises a viewer here, gives them a task, or gets the role from an old one", async () => {
  const w = await world(); assert.equal((await w.a.admin.post(`${w.at}/staff/${w.a.viewer.id}`, { role: "admin" })).data.error, "kw_role"); assert.equal((await w.a.admin.post(`${w.at}/tasks`, { title: "x", owner_id: w.a.viewer.id })).data.error, "bad_owner");
  assert.throws(() => w.env.DB.raw.prepare("UPDATE staff SET role = 'admin' WHERE user_id = ?").run(w.a.viewer.id), /CHECK/);
  // An admin who raised staff here, then Keeps Watch makes that person a viewer: tasks and bookings go back, invites end, and every open session of theirs only looks.
  await w.a.admin.post(`${w.at}/staff/${w.a.staff.id}`, { role: "admin" }); const inv = (await w.a.staff.post(`${w.at}/invites`, { email: "late@example.test" })).data.id; await w.a.staff.post(`${w.at}/tasks/${w.ids.task}/take`); const bk = (await w.a.staff.post(`${w.at}/bookings`, { bookable_id: w.ids.thing, start: day(8), end: day(9) })).data.id;
  const now = await staff(w.env, "staff@example.test", "viewer", w.a.company), db = w.env.DB.raw; assert.equal((await w.a.staff.post(`${w.at}/posts`, { body: "x" })).data.error, "look_only", "the older session"); assert.equal((await now.post(`${w.at}/posts`, { body: "x" })).data.error, "look_only");
  assert.ok(db.prepare("SELECT revoked_at FROM invites WHERE id = ?").get(inv).revoked_at); assert.equal(db.prepare("SELECT owner_id FROM tasks WHERE id = ?").get(w.ids.task).owner_id, null); assert.equal(db.prepare("SELECT 1 FROM bookings WHERE id = ?").get(bk), undefined);
  const back = await staff(w.env, "staff@example.test", "staff", w.a.company); assert.equal((await back.post(`${w.at}/posts`, { body: "x" })).status, 200, "staff again in Keeps Watch"); assert.equal((await back.post(`${w.at}/rooms`, { name: "x" })).status, 403, "without the old admin role");
});
test("look-only in one company, owner in another: each house follows its own role", async () => {
  const w = await world(), CB = "c_other", b = await browser(w.env, { side: "app" }); w.env.W.passes.two = { person: { id: "p_two", email: "two@example.test", name: "" }, started_company_id: CB, companies: [{ company_id: w.a.company, company: "A", role: "viewer" }, { company_id: CB, company: "B", role: "owner" }] };
  await b.pass("two"); const hs = (await b.get("/api/me")).data.houses, own = hs.find((h) => h.id !== w.a.hid); assert.equal(hs.find((h) => h.id === w.a.hid).role, "viewer"); assert.equal(own.role, "admin");
  assert.equal((await b.post(`${w.at}/posts`, { body: "x" })).data.error, "look_only"); assert.equal((await b.post(`/api/h/${own.id}/posts`, { body: "x" })).status, 200); assert.equal((await b.post("/api/me", { name: "Two" })).status, 200, "they run a house, so they have a name to set");
});
test("look-only: the wall of another house stays", async () => { const w = await world(), b = await houseWithMember(w.env, "adminb@example.test", "memberb@example.test"); for (const p of ["", "/posts", "/tasks", "/bookings", "/logo"]) assert.equal((await w.a.viewer.get(`/api/h/${b.hid}${p}`)).data.error, "not_member"); });
