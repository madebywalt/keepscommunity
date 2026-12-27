// Settings of one house. Called from house() in worker.js, after the wall: the person has a place in this house and is not investor only.
// Reading and changing them is for a house admin on app. Residents and staff get the rules, and the contact details that are meant for them.
import { now, json, text, cleanEmail, rand, Fail, SEC } from "./util.js";
import { mailLive, inviteMail } from "./mail.js";
import { planOf } from "./signup.js";
import { RULES as VOTE_RULES } from "./decisions.js";

const LOGO_BYTES = 200 * 1024, LOGO_SIDE = 1200, RULES = 6000;
const EMPTY = { phone: "", email: "", address: "", contact_shown: 0, time_zone: "", rules: "", vote_rule: "more_yes" };
export async function readSettings(db, hid) {
  const [s, l] = await Promise.all([db.prepare(`SELECT phone, email, address, contact_shown, time_zone, rules, vote_rule, setup FROM house_settings WHERE house_id = ?`).bind(hid).first(), db.prepare(`SELECT v FROM house_logos WHERE house_id = ?`).bind(hid).first()]);
  return { ...EMPTY, ...s, logo: l ? l.v : null };
}
// What the house page gets with the house itself. Phone and address only when the owner turned them on.
export function forHouse(s) { return { logo: s.logo, time_zone: s.time_zone, rules: s.rules, email: s.email, ...(s.contact_shown ? { phone: s.phone, address: s.address } : {}) }; }

export function validZone(z) { if (typeof z !== "string" || z.length > 60 || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(z)) return false; try { new Intl.DateTimeFormat("en", { timeZone: z }); return true; } catch { return false; } }
// Today's date in the house's time zone; UTC when none is set.
export const todayIn = (z) => { try { return new Date().toLocaleDateString("en-CA", { timeZone: z || "UTC" }); } catch { return new Date().toISOString().slice(0, 10); } };
const line = (v, n) => text(String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " "), n);

// The first bytes and the size in the file itself decide, not the name or the type that the browser sent. No SVG: it can hold a script.
export function readLogo(data) {
  const no = (m) => new Fail(400, m, "bad_logo"), s = typeof data === "string" ? data.replace(/^data:image\/(png|jpeg);base64,/, "") : "";
  if (!s || s.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) throw no("Use a PNG or JPG picture.");
  if (s.length > Math.ceil(LOGO_BYTES / 3) * 4) throw no("That picture is too big. Use one under 200 KB.");
  const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), u16 = (i) => (b[i] << 8) | b[i + 1]; let type = null, w = 0, h = 0;
  if (b.length > 45 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x) && String.fromCharCode(...b.slice(12, 16)) === "IHDR") { type = "image/png"; w = u16(16) * 65536 + u16(18); h = u16(20) * 65536 + u16(22); }
  else if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) { // walk the parts of a JPG to the one that holds its size
    for (let i = 2; i + 9 < b.length && b[i] === 0xff;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { type = "image/jpeg"; h = u16(i + 5); w = u16(i + 7); break; } if (m === 0xda || u16(i + 2) < 2) break; i += 2 + u16(i + 2); } }
  if (!type) throw no("Use a PNG or JPG picture.");
  if (!w || !h || w > LOGO_SIDE || h > LOGO_SIDE) throw no(`Use a picture of ${LOGO_SIDE} pixels a side at most.`);
  return { type, data: s };
}

const COLS = ["phone", "email", "address", "contact_shown", "time_zone", "rules", "vote_rule"];
// Only the fields that this Save sent change; the others keep their value.
export async function saveSettings(db, hid, b, mem) {
  const v = {};
  if (b.phone !== undefined) { v.phone = line(b.phone, 40); if (v.phone && !/^[0-9+().\-\/ ]*[0-9][0-9+().\-\/ ]*( ?(x|ext\.?) ?[0-9]{1,6})?$/i.test(v.phone)) throw new Fail(400, "Check the phone number.", "bad_phone"); }
  if (b.email !== undefined) { v.email = cleanEmail(b.email); if (!v.email && String(b.email ?? "").trim()) throw new Fail(400, "Check the email address.", "bad_email"); }
  if (b.address !== undefined) v.address = line(b.address, 200);
  if (b.time_zone !== undefined) { if (b.time_zone !== "" && !validZone(b.time_zone)) throw new Fail(400, "Pick a time zone from the list.", "bad_zone"); v.time_zone = b.time_zone; }
  if (b.rules !== undefined) v.rules = text(b.rules, RULES);
  if (b.vote_rule !== undefined) { if (!Object.hasOwn(VOTE_RULES, String(b.vote_rule))) throw new Fail(400, "Pick one of the three rules.", "bad_rule"); v.vote_rule = b.vote_rule; }
  if (b.contact_shown !== undefined) { if (mem.kw_role !== "owner") throw new Fail(403, "Only the house owner can show the phone and address to residents.", "not_owner"); v.contact_shown = b.contact_shown === true ? 1 : 0; }
  const keys = COLS.filter((k) => k in v); if (!keys.length) throw new Fail(400, "Nothing to save.", "empty");
  return db.prepare(`INSERT INTO house_settings (house_id, ${keys.join(", ")}, updated_at) VALUES (?, ${keys.map(() => "?").join(", ")}, ?) ON CONFLICT (house_id) DO UPDATE SET ${keys.map((k) => `${k} = excluded.${k}`).join(", ")}, updated_at = excluded.updated_at`).bind(hid, ...keys.map((k) => v[k]), now());
}

// The settings page of an admin: the values, and the state of the things that this page only shows.
export async function settingsPage(env, hid, mem, myUrl, addresses = null) {
  const db = env.DB, [s, posts] = await Promise.all([readSettings(db, hid), db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE house_id = ? AND investors = 1 AND deleted_at IS NULL`).bind(hid).first()]);
  const from = String(env.MAIL_FROM || "").match(/^(.*?)\s*<([^>]+)>$/);
  return json({ settings: { ...s, setup: undefined, contact_shown: !!s.contact_shown }, owner: mem.kw_role === "owner", ...(addresses ? { addresses } : {}), ...(mem.kw_role === "owner" ? { plan: await planOf(env, hid) } : {}), shared_posts: posts.n,
    email: { on: mailLive(env), name: from ? from[1] : "Keeps Community", address: from ? from[2] : "", invite: inviteMail(mem.name, "Your name", myUrl) } });
}
export async function getLogo(db, hid) {
  const l = await db.prepare(`SELECT type, data FROM house_logos WHERE house_id = ?`).bind(hid).first(); if (!l) throw new Fail(404, "No logo.", "not_found");
  return new Response(Uint8Array.from(atob(l.data), (c) => c.charCodeAt(0)), { headers: { ...SEC, "content-type": l.type, "content-security-policy": "default-src 'none'; sandbox", "content-disposition": "inline", "cache-control": "private, max-age=300" } });
}
export async function saveLogo(db, hid, data) { const l = readLogo(data), v = rand(6); await db.prepare(`INSERT INTO house_logos (house_id, type, data, v) VALUES (?, ?, ?, ?) ON CONFLICT (house_id) DO UPDATE SET type = excluded.type, data = excluded.data, v = excluded.v`).bind(hid, l.type, l.data, v).run(); return json({ ok: true, logo: v }); }
