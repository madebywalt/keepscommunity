import { makeDB } from "./d1.mjs";
import worker from "../src/worker.js";
// No test talks to the outside: a call that a test did not replace itself fails here.
export const outside = []; globalThis.fetch = async (u) => { outside.push(new URL(String((u && u.url) || u)).host); throw new Error("a test tried to reach the outside"); };
export const HOST = { app: "http://app.localhost", my: "http://my.localhost" };
// A stand-in for Keeps Watch: `answer` is what a redeem returns (or passes[pass] for one pass), `ended` the sessions it has closed, `down` how it fails.
function keepsWatch() {
  const w = { ended: new Set(), down: null, calls: 0, n: 0, reasons: {}, answer: {}, passes: {}, states: undefined, urls: {}, staff: {}, open: {}, asks: [] }; // urls: the saved address of a company; states: company_states in both answers; undefined = the field is missing
  const st = () => (w.states === undefined ? {} : { company_states: w.states });
  w.fetch = async (url, init) => { w.calls++; if (new URL(url).pathname === "/go") { if (w.down === "throw") throw new Error("down"); if (init.redirect !== "manual" || init.headers) throw new Error("the question must be plain"); const to = new URL(url).searchParams.get("at"); return new Response(null, { status: w.down || (w.closed || (to && !Object.values(w.urls).includes(to)) ? 400 : 303) }); } if (init.headers.authorization !== "Bearer keepscommunity:secret") throw new Error("wrong app secret");
    if (w.down === "throw") throw new Error("down"); if (w.down === "html") return new Response("<html>"); if (w.down) return Response.json(w.body || {}, { status: w.down });
    const b = JSON.parse(init.body); if (url.endsWith("/v1/pass/redeem")) { const p = w.passes[b.pass]; w.asked = b; let more = {};
      // The addresses of companies, when the app says where the pass came in. only: the company of the address that this pass is for.
      if (b.at !== undefined) { const only = (p && p.only) || null, all = (p || w.answer).companies || [], ms = all.filter((c) => (only ? c.company_id === only && w.urls[only] : !w.urls[c.company_id])); if (!ms.length) return Response.json({ error: "no_app" }, { status: 403 }); if (b.at !== (only ? w.urls[only] : HOST.app)) return Response.json({ error: "pass_wrong_address" }, { status: 400 }); more = { companies: ms, for_company_id: only, ...(w.says || {}) }; }
      return Response.json({ session_id: p ? `a_${b.pass}` : `s_${++w.n}`, ...st(), ...(p || w.answer), ...more }); }
    // The one sign-in page. w.staff: { email: { code, companies, faceid } }, the people who have our app there. w.asks: every question we sent.
    if (url.endsWith("/v1/app/signin/start")) { w.asks.push(["start", b]); const p = w.staff[b.email], n = w.asks.length; if (p) w.open[`ch_${n}`] = b.email; return Response.json({ sent: !!p, challenge: `ch_${n}`, bind: `b_${n}` }); }
    if (url.endsWith("/v1/app/signin/code")) { w.asks.push(["code", b]); const p = w.staff[w.open[b.challenge]]; if (!p || p.code !== b.code || b.bind !== b.challenge.replace("ch_", "b_")) return Response.json({ error: "code_bad" }, { status: 400 }); delete w.open[b.challenge]; return p.faceid ? Response.json({ error: "faceid_use" }, { status: 403 }) : Response.json({ link: "LINKSECRET" + w.asks.length, companies: p.companies || [] }); }
    // The state of a company without a session. asleep: this address does not exist there (yet).
    if (url.endsWith("/v1/companies/states")) return w.asleep ? new Response("", { status: 404 }) : Response.json({ companies: Object.fromEntries(b.company_ids.map((c) => [c, { state: "active", note: null, plan: "ended", plan_ended_at: "2020-01-01T00:00:00.000Z", ...((w.states && w.states[c]) || {}), ...((w.plans && w.plans[c]) || {}) }])) });
    if (url.endsWith("/v1/sessions/end")) { w.ended.add(b.session_id); return Response.json({ ok: true }); }
    const ended = b.session_ids.filter((x) => w.ended.has(x)); return Response.json({ ended, ...st(), ...(w.reasons && { reasons: Object.fromEntries(ended.map((x) => [x, w.reasons[x] || { reason: "signed_out" }])) }) }); };
  return w;
}
export function makeEnv(extra = {}) {
  const W = keepsWatch();
  return { DB: makeDB(), W, MAIL_MODE: "demo", SIGNIN_OPEN: "on", CODE_PEPPER: "test", FLOOR_MS: 0, APP_HOST: "app.localhost", MY_HOST: "my.localhost", KEEPS_WATCH: "on", COMPANY_STATES: "on", KW_API: "https://watch.example.test", KW_APP_ID: "keepscommunity", KW_APP_SECRET: "secret", KW_FETCH: (...a) => W.fetch(...a),
    ASSETS: { fetch: async () => new Response("<!doctype html>ok", { headers: { "content-type": "text/html" } }) }, ...extra };
}
let ipN = 0;
// A person in a browser on one address: keeps its cookie and talks to the worker like the page does.
export function browser(env, { ip, side = "my" } = {}) {
  let cookie = "";
  const myIp = ip || `10.0.${ipN >> 8}.${++ipN & 255}`;
  async function call(method, path, body, headers = {}) {
    const h = { "cf-connecting-ip": myIp, ...headers };
    if (cookie && !("cookie" in headers)) h.cookie = cookie;
    if (method !== "GET" && !("x-kc" in headers)) h["x-kc"] = "1";
    if (body !== undefined) h["content-type"] = "application/json";
    const res = await worker.fetch(new Request(HOST[side] + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const sc = res.headers.get("set-cookie"); if (sc) { const m = sc.match(/^([^=]+)=([^;]*)/); cookie = m[2] ? `${m[1]}=${m[2]}` : ""; }
    let data = null; try { data = await res.json(); } catch {}
    return { status: res.status, data, res };
  }
  return {
    call, side, get: (p) => call("GET", p), post: (p, b = {}) => call("POST", p, b), del: (p) => call("DELETE", p),
    async signIn(email) { const s = await call("POST", "/api/signin/start", { email }); const r = await call("POST", "/api/signin/code", { challenge: s.data.challenge, bind: s.data.bind, code: s.data.demo_code }); if (r.status !== 200) throw new Error("sign-in failed " + JSON.stringify(r.data)); return this; },
    async pass(pass) { this.last = await call("POST", "/api/signin/keepswatch", { pass }); return this; },
    get cookie() { return cookie; }, get token() { return cookie.split("=")[1] || ""; },
  };
}
// A staff person on app., through Keeps Watch, with this role in this company.
let passN = 0;
export async function staff(env, email, role, company, extra = {}) {
  const pass = `pass${++passN}`; env.W.passes[pass] = { person: { id: "p_" + email.replace(/\W/g, "_"), email, name: "" }, companies: [{ company_id: company, company: "SAMPLE House", role }], ...extra };
  const b = await browser(env, { side: "app" }).pass(pass); if (b.last.status !== 200) throw new Error("Keeps Watch sign-in failed " + JSON.stringify(b.last.data));
  b.kwSession = `a_${pass}`; b.id = (await b.get("/api/me")).data.user.id; return b;
}
export async function invite(env, admin, hid, email, tags = [], until) {
  const i = await admin.post(`/api/h/${hid}/invites`, { email, tags, until }); if (i.status !== 200) throw new Error("invite failed " + JSON.stringify(i.data));
  const b = await browser(env).signIn(email), r = await b.post(`/api/invites/${i.data.id}/accept`); if (r.status !== 200) throw new Error("join failed " + JSON.stringify(r.data));
  b.id = (await b.get("/api/me")).data.user.id; return b;
}
// A house as it starts for real: a Keeps Watch sign-up by its owner (app.), then a resident who joins by invite (my.).
export async function houseWithMember(env, adminEmail = "admin@example.test", memberEmail = "member@example.test", company = "c_" + adminEmail.replace(/\W/g, "_")) {
  const admin = await staff(env, adminEmail, "owner", company, { started_company_id: company }), hid = (await admin.get("/api/me")).data.houses.at(-1).id;
  const member = await invite(env, admin, hid, memberEmail);
  return { admin, member, hid, company, memberId: member.id, adminId: admin.id };
}
// A resident placed straight in the database, for tests that are only about the emailed code.
export function resident(env, ...emails) {
  const db = env.DB.raw, h = "h_" + "e".repeat(24); db.prepare("INSERT OR IGNORE INTO houses (id, name, created_by, created_at) VALUES (?, 'x', 'x', '2026')").run(h);
  emails.forEach((e, i) => { const u = "u_" + String(i).padStart(24, "e"); db.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, '2026')").run(u, e); db.prepare("INSERT INTO members (house_id, user_id, role, joined_at) VALUES (?, ?, 'member', '2026')").run(h, u); });
  return env;
}
// A friend with a booking link: no session, only the page and its forms. book() goes the whole way and gives the last page.
let friendN = 0;
export function friend(env, url, { name = "Quinn Sample", email = "quinn@example.test", ip = `10.9.${friendN >> 8}.${++friendN & 255}` } = {}) {
  const jobs = [], call = async (form, u = url) => { const r = await worker.fetch(new Request(u, form ? { method: "POST", headers: { "cf-connecting-ip": ip, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() } : { headers: { "cf-connecting-ip": ip } }), env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); return { status: r.status, h: r.headers, t: await r.text() }; };
  const f = { call, open: () => call(), start: (x = {}) => call({ step: "start", name, email, read: "1", ...x }), hidden: (t) => ({ step: "code", cid: (t.match(/name="cid" value="([^"]*)"/) || [])[1], bind: (t.match(/name="bind" value="([^"]*)"/) || [])[1], email, code: (t.match(/<b>(\d{6})<\/b>/) || [])[1] }), code: (t, x = {}) => call({ ...f.hidden(t), ...x }), async book() { const s = await f.start(); return s.status === 200 ? f.code(s.t) : s; } };
  return f;
}
