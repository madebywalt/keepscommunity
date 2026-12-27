// Decisions: who proposes, who votes, when a vote is closed, and the three rules. Made-up people only.
import test from "node:test";
import assert from "node:assert/strict";
import { approved, stateOf } from "../src/decisions.js";
import { soon } from "./routes.mjs";
import { makeEnv, houseWithMember, staff, invite } from "./helpers.mjs";

const IN = (h) => new Date(Date.now() + h * 3600000).toISOString(), P = { title: "Buy a new sofa", body: "The old one is broken.", closes_at: soon };
async function world() {
  const env = makeEnv(), a = await houseWithMember(env), at = `/api/h/${a.hid}/decisions`, two = await invite(env, a.admin, a.hid, "two@example.test", ["tenant", "investor"]), three = await invite(env, a.admin, a.hid, "three@example.test"), db = env.DB.raw;
  const post = async (who, p, b, status = 200) => { const r = await who.post(at + p, b); assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; }, make = async (who, x = {}) => (await post(who, "", { ...P, ...x })).id;
  return { env, db, a, at, two, three, post, make, one: a.member, vote: (who, d, choice, status) => post(who, `/${d}/vote`, { choice, edits: db.prepare("SELECT edits FROM decisions WHERE id = ?").get(d).edits }, status), see: async (who = a.member) => (await who.get(at)).data, get: async (d) => (await a.member.get(at)).data.decisions.find((x) => x.id === d), close: (d) => db.prepare("UPDATE decisions SET closes_at = ? WHERE id = ?").run(IN(-1), d) };
}
test("the three rules, with a tie and without votes", () => {
  for (const [y, n, more, no_no, unless] of [[0, 0, 0, 0, 1], [1, 0, 1, 1, 1], [1, 1, 0, 0, 0], [2, 1, 1, 0, 0], [0, 1, 0, 0, 0], [1, 2, 0, 0, 0]]) assert.deepEqual([approved("more_yes", y, n), approved("no_no", y, n), approved("unless", y, n)], [!!more, !!no_no, !!unless], `${y} yes, ${n} no`);
  const d = { rule: "no_no", closes_at: "2026-01-02T00:00:00.000Z" }, none = [{ choice: "none" }, { choice: "none" }]; assert.equal(stateOf(d, none, "2026-01-01T00:00:00.000Z"), "open"); assert.equal(stateOf(d, none, "2026-01-02T00:00:00.000Z"), "not_approved", "only No opinion"); assert.equal(stateOf({ ...d, rule: "unless" }, none, "2026-01-03"), "approved"); assert.equal(stateOf({ ...d, withdrawn_at: "x" }, none, "2026-01-03"), "withdrawn");
});
test("a resident proposes, the residents vote with their names, change it, and the result stays after the end", async () => {
  const w = await world(), d = await w.make(w.one); await w.vote(w.one, d, "no"); await w.vote(w.two, d, "yes"); await w.vote(w.three, d, "none"); let x = await w.get(d); assert.equal(x.state, "open"); assert.deepEqual(x.votes.map((v) => [v.user_id, v.choice]).sort(), [[w.one.id, "no"], [w.two.id, "yes"], [w.three.id, "none"]].sort());
  await w.vote(w.one, d, "yes"); x = await w.get(d); assert.equal(x.votes.length, 3, "one vote for each person"); w.close(d); assert.equal((await w.get(d)).state, "approved"); await w.vote(w.one, d, "no", 409); await w.vote(w.two, d, "none", 409); assert.equal((await w.get(d)).state, "approved"); for (const c of ["maybe", "", null, undefined, ["yes"], "YES"]) await w.vote(w.one, d, c, 400);
  assert.equal((await w.see()).may_vote, true);
});
test("staff and the owner read and propose, but only people who live there vote; a look-only person changes nothing", async () => {
  const w = await world(), s = await staff(w.env, "s@example.test", "staff", w.a.company), v = await staff(w.env, "v@example.test", "viewer", w.a.company), d = await w.make(s); await w.make(w.a.admin);
  for (const x of [s, w.a.admin]) { assert.equal((await w.see(x)).may_vote, false); await w.vote(x, d, "yes", 403); } assert.equal((await w.see(v)).decisions.length, 2); assert.equal((await w.see(v)).may_vote, false); for (const p of ["", `/${d}`, `/${d}/vote`, `/${d}/withdraw`]) await w.post(v, p, { ...P, choice: "yes", edits: 0 }, 403);
  assert.equal((await w.get(d)).votes.length, 0); const both = await invite(w.env, w.a.admin, w.a.hid, "s@example.test"); await w.vote(both, d, "yes"); assert.equal((await w.see(s)).may_vote, true, "they live there too");
});
test("an investor sees nothing of it, and a person who becomes investor only votes no more; the vote stays", async () => {
  const w = await world(), i = await invite(w.env, w.a.admin, w.a.hid, "inv@example.test", ["investor"]), d = await w.make(w.one); for (const r of [await i.get(w.at), await i.post(w.at, P), await i.post(`${w.at}/${d}/vote`, { choice: "yes", edits: 0 })]) { assert.equal(r.data.error, "investor"); assert.doesNotMatch(JSON.stringify(r.data), /sofa/); }
  await w.vote(w.two, d, "yes"); await w.a.admin.post(`/api/h/${w.a.hid}/members/${w.two.id}/tags`, { tags: ["investor"] }); assert.equal((await w.two.post(`${w.at}/${d}/vote`, { choice: "no", edits: 0 })).status, 403); assert.equal((await w.get(d)).votes[0].choice, "yes");
});
test("only the writer changes the text, only before the first vote; only the writer withdraws, only while it is open", async () => {
  const w = await world(), d = await w.make(w.one); await w.post(w.one, `/${d}`, { ...P, title: "Buy a chair" }); assert.equal((await w.get(d)).title, "Buy a chair"); for (const x of [w.two, w.a.admin]) { await w.post(x, `/${d}`, P, 403); await w.post(x, `/${d}/withdraw`, {}, 403); }
  await w.vote(w.two, d, "none"); await w.post(w.one, `/${d}`, { ...P, title: "Buy a boat" }, 409); assert.equal((await w.get(d)).title, "Buy a chair"); await w.post(w.one, `/${d}/withdraw`, {}); assert.equal((await w.get(d)).state, "withdrawn"); await w.vote(w.two, d, "yes", 409); await w.post(w.one, `/${d}/withdraw`, {}, 409); await w.post(w.one, `/${d}`, P, 409);
  const e = await w.make(w.one); w.close(e); await w.post(w.one, `/${e}/withdraw`, {}, 409); await w.post(w.one, `/${e}`, P, 409); assert.equal((await w.get(e)).state, "not_approved", "no votes");
});
test("a vote and an edit at one moment: the text that was voted on is the text that stays", async () => {
  const w = await world(); for (let i = 0; i < 6; i++) { const d = await w.make(w.one), [v, e] = await Promise.all([w.two.post(`${w.at}/${d}/vote`, { choice: "yes", edits: 0 }), w.one.post(`${w.at}/${d}`, { ...P, title: "Changed" })]); assert.deepEqual([v.status, e.status].sort(), [200, 409], "one of the two"); const x = await w.get(d); assert.equal(x.title, e.status === 200 ? "Changed" : P.title); assert.equal(x.votes.length, e.status === 200 ? 0 : 1); await w.post(w.one, `/${d}/withdraw`, {}); }
  // The end comes between the look and the write: the database refuses the vote by itself.
  const d = await w.make(w.one), prep = w.env.DB.prepare; w.env.DB.prepare = (q) => { if (q.startsWith("INSERT INTO votes")) { w.env.DB.prepare = prep; w.close(d); } return prep(q); }; assert.notEqual((await w.two.post(`${w.at}/${d}/vote`, { choice: "yes", edits: 0 })).status, 200); assert.equal((await w.get(d)).votes.length, 0);
});
test("the setting: an admin picks the rule; an open vote keeps the rule that it started with", async () => {
  const w = await world(), set = (who, vote_rule) => who.post(`/api/h/${w.a.hid}/settings`, { vote_rule }), old = await w.make(w.one); assert.equal((await w.see()).rule, "more_yes"); assert.equal((await set(w.one, "unless")).status, 403); assert.equal((await set(w.a.admin, "dictator")).status, 400); assert.equal((await set(w.a.admin, "toString")).status, 400);
  assert.equal((await set(w.a.admin, "unless")).status, 200); const d = await w.make(w.one); assert.deepEqual([(await w.get(old)).rule, (await w.get(d)).rule, (await w.see()).rule], ["more_yes", "unless", "unless"]); for (const x of [old, d]) w.close(x); assert.deepEqual([(await w.get(old)).state, (await w.get(d)).state], ["not_approved", "approved"]);
});
test("what is refused: no title, no reason, a bad day, an hour that is too soon, a day too far away, and more than 10 open ones", async () => {
  const w = await world(); for (const x of [{ title: " " }, { body: "" }, { closes_at: "soon" }, { closes_at: null }, { closes_at: "2026-99-99T00:00:00Z" }, { closes_at: IN(0.5) }, { closes_at: IN(-5) }, { closes_at: IN(24 * 91) }, { closes_at: 5 }]) await w.post(w.one, "", { ...P, ...x }, 400);
  for (let i = 0; i < 10; i++) await w.make(w.one); await w.post(w.one, "", P, 400); await w.make(w.two); const long = await w.make(w.three, { title: "a\nb".repeat(200), body: "x".repeat(9000) }), x = await w.get(long); assert.ok(x.title.length <= 160 && !/\n/.test(x.title)); assert.equal(x.body.length, 4000);
});
test("a person who leaves: the proposal and the vote stay, with the name; they can't vote any more", async () => {
  const w = await world(); await w.two.post("/api/me", { name: "Two Sample" }); const d = await w.make(w.two); await w.vote(w.two, d, "yes"); assert.equal((await w.two.post(`/api/h/${w.a.hid}/leave`)).status, 200); const x = await w.get(d); assert.equal(x.author, "Two Sample"); assert.deepEqual(x.votes.map((v) => [v.name, v.choice]), [["Two Sample", "yes"]]); assert.equal((await w.two.post(`${w.at}/${d}/vote`, { choice: "no", edits: 0 })).data.error, "not_member"); w.close(d); assert.equal((await w.get(d)).state, "approved");
});
test("a vote counts only for the text that the person saw", async () => {
  const w = await world(), d = await w.make(w.one), old = (await w.get(d)).edits; await w.post(w.one, `/${d}`, { ...P, title: "Sell the house" }); assert.equal((await w.post(w.two, `/${d}/vote`, { choice: "yes", edits: old }, 409)).error, "changed"); for (const edits of [undefined, null, "1", 1.5, -1]) assert.notEqual((await w.two.post(`${w.at}/${d}/vote`, { choice: "yes", edits })).status, 200); assert.equal((await w.get(d)).votes.length, 0); await w.post(w.two, `/${d}/vote`, { choice: "yes", edits: (await w.get(d)).edits }); assert.equal((await w.get(d)).votes.length, 1);
});
test("open votes come first and never fall off the list; 10 proposals a day for each person", async () => {
  const w = await world(), d = await w.make(w.two, { closes_at: IN(2) }), ins = w.db.prepare("INSERT INTO decisions (id, house_id, author_id, title, body, rule, closes_at, created_at, withdrawn_at) VALUES (?, ?, ?, 'x', 'x', 'more_yes', ?, '2026', ?)"); for (let i = 0; i < 230; i++) ins.run("d" + i, w.a.hid, w.one.id, IN(48 + i), "2026"); assert.equal((await w.see()).decisions[0].id, d);
  for (let i = 0; i < 10; i++) await w.post(w.one, `/${await w.make(w.one)}/withdraw`, {}); await w.post(w.one, "", P, 400); await w.make(w.two);
});
test("'Approved unless someone objects' needs a full day; the other rules an hour", async () => {
  const w = await world(); await w.a.admin.post(`/api/h/${w.a.hid}/settings`, { vote_rule: "unless" }); await w.post(w.one, "", { ...P, closes_at: IN(20) }, 400); const d = await w.make(w.one, { closes_at: IN(24) }); await w.post(w.one, `/${d}`, { ...P, closes_at: IN(2) }, 400); await w.a.admin.post(`/api/h/${w.a.hid}/settings`, { vote_rule: "no_no" }); await w.post(w.one, `/${d}`, { ...P, closes_at: IN(2) }, 400); await w.make(w.one, { closes_at: IN(2) });
});
test("staff who are only an investor on my. can't vote on app.", async () => { const w = await world(), s = await staff(w.env, "s@example.test", "staff", w.a.company), d = await w.make(w.one); await invite(w.env, w.a.admin, w.a.hid, "s@example.test", ["investor"]); assert.equal((await w.see(s)).may_vote, false); await w.vote(s, d, "yes", 403); assert.equal((await w.get(d)).votes.length, 0); });
