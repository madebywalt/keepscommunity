// House news: stories with a headline, a few lines, one photo and the name that the writer wants to show. Only the house and its staff read them, until
// the owner turns the public page on; then anyone with its link reads the stories whose writers said yes, and nothing else about the house.
// news() is called from house() in worker.js, after the wall: the person has a place in this house and is not investor only.
import { now, json, id, text, rand, Fail, SEC } from "./util.js";
import { closedHouses } from "./signup.js";
import { askCompany, takenAway } from "./keepswatch.js";
import { NO_PLACE, investorSql } from "./places.js";
import { esc, pageInner, MADE } from "./newspage.js";

const HEAD = 120, BODY = 2000, NAME = 80, SIDE = 1600, BYTES = 300 * 1024, MOST = 200, A_DAY = 20, EXCERPT = 240, PUBLIC = 60;
export const BIG_BODY = 600000; // the most that a request with a photo may hold

// Takes a JPG apart and keeps only what draws the picture. Every part that can hold a place, a camera, a date, a text or a second picture goes, whatever
// the browser did before. Anything that is not a plain JPG is refused.
export function cleanPhoto(data) {
  const no = (m = "Use a photo in JPG or PNG.") => new Fail(400, m, "bad_photo"), s = typeof data === "string" ? data.replace(/^data:image\/jpeg;base64,/, "") : "";
  if (!s || s.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) throw no(); if (s.length > Math.ceil(BYTES / 3) * 4) throw no("That photo is too big.");
  const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), keep = [b.slice(0, 2)], u16 = (i) => (b[i] << 8) | b[i + 1]; if (b[0] !== 0xff || b[1] !== 0xd8) throw no();
  let i = 2, size = null, scans = 0;
  for (;;) {
    if (i + 2 > b.length || b[i] !== 0xff) throw no(); const m = b[i + 1]; if (m === 0xff) { i++; continue; }
    if (m === 0xd9) { keep.push(b.slice(i, i + 2)); break; } // the end; what stands after it is left out
    const n = u16(i + 2); if (m < 0xc0 || (m >= 0xd0 && m <= 0xd8) || n < 2 || i + 2 + n > b.length) throw no();
    const jfif = m === 0xe0 && n === 16 && String.fromCharCode(...b.slice(i + 4, i + 9)) === "JFIF\0" && !b[i + 16] && !b[i + 17], adobe = m === 0xee && n === 14 && String.fromCharCode(...b.slice(i + 4, i + 9)) === "Adobe"; // how to read the colours; no small picture in it
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { if (size) throw no(); size = [u16(i + 7), u16(i + 5)]; }
    if ((m >= 0xc0 && m <= 0xcf) || [0xda, 0xdb, 0xdd].includes(m) || jfif || adobe) keep.push(b.slice(i, i + 2 + n)); // else: Exif, XMP, IPTC, notes, everything
    i += 2 + n;
    if (m === 0xda) { if (++scans > 20) throw no(); // a real photo has 1 or about 10; thousands could stop a browser
      const from = i; while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++; if (i + 1 >= b.length) throw no(); keep.push(b.slice(from, i)); }
  }
  if (!size || !scans || !size[0] || !size[1]) throw no(); if (size[0] > SIDE || size[1] > SIDE) throw no(`Use a photo of ${SIDE} pixels a side at most.`);
  let out = ""; for (const p of keep) for (let k = 0; k < p.length; k += 8192) out += String.fromCharCode(...p.subarray(k, k + 8192)); return btoa(out);
}
export const bytesOf = (data) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
export const storiesOf = async (db, hid) => (await db.prepare(`SELECT s.id, s.author_id, u.name AS account, s.headline, s.body, s.name, s.public_ok, s.created_at, p.v AS photo FROM stories s LEFT JOIN users u ON u.id = s.author_id LEFT JOIN story_photos p ON p.story_id = s.id WHERE s.house_id = ? ORDER BY s.created_at DESC, s.id`).bind(hid).all()).results;
const one = (x) => ({ ...x, public_ok: !!x.public_ok });
const pageUrl = (base, token) => `${base}news/${token}`;
function fields(b) {
  const headline = text(b.headline, HEAD).replace(/\s+/g, " "), body = text(b.body, BODY), name = text(b.name, NAME).replace(/\s+/g, " ");
  if (!headline) throw new Fail(400, "Give the story a headline.", "bad_headline"); if (!body) throw new Fail(400, "Write a few lines.", "bad_body"); if (!name) throw new Fail(400, "Write the name to show.", "bad_name");
  return [headline, body, name, b.public_ok === true ? 1 : 0]; // only a clear yes is a yes
}
// base: the address of my., where the public page is.
export async function news(db, m, rest, hid, me, mem, body, base) {
  // A person can lose their place while their story is on its way. Then the yes to the public page is not saved: they could not take it back.
  const YES = `CASE WHEN ${NO_PLACE} THEN 0 ELSE ? END`, yes = (v) => [hid, me.id, hid, me.id, v]; let r;
  // The list has the start of each story, and the whole story where strangers can read it, so that the owner sees exactly their page.
  if (m === "GET" && rest === "/news") {
    const [list, page] = await Promise.all([storiesOf(db, hid), db.prepare(`SELECT token FROM news_pages WHERE house_id = ?`).bind(hid).first()]);
    return json({ stories: list.map((x) => ({ ...one(x), body: x.public_ok ? x.body : x.body.slice(0, EXCERPT) })), page: page ? pageUrl(base, page.token) : null });
  }
  // The public page is the owner's alone to turn on or off.
  if (m === "POST" && rest === "/news/page") {
    if (mem.kw_role !== "owner") throw new Fail(403, "Only the house owner can turn the public page on or off.", "not_owner"); const on = (await body()).on;
    if (on === true) await db.prepare(`INSERT INTO news_pages (house_id, token, on_at) VALUES (?, ?, ?) ON CONFLICT (house_id) DO NOTHING`).bind(hid, rand(24), now()).run(); else if (on === false) await db.prepare(`DELETE FROM news_pages WHERE house_id = ?`).bind(hid).run(); else throw new Fail(400, "Pick on or off.", "bad_choice");
    const page = await db.prepare(`SELECT token FROM news_pages WHERE house_id = ?`).bind(hid).first(); return json({ ok: true, page: page ? pageUrl(base, page.token) : null });
  }
  const setPhoto = (sid, data) => db.prepare(`INSERT INTO story_photos (story_id, house_id, data, v) SELECT id, house_id, ?, ? FROM stories WHERE id = ? AND house_id = ? ON CONFLICT (story_id) DO UPDATE SET data = excluded.data, v = excluded.v`).bind(data, rand(12), sid, hid);
  if (m === "POST" && rest === "/news") {
    const b = await body(), f = fields(b), photo = b.photo ? cleanPhoto(b.photo) : null, sid = id("w"), n = await db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(author_id = ? AND created_at > ?), 0) AS mine FROM stories WHERE house_id = ?`).bind(me.id, new Date(Date.now() - 86400000).toISOString(), hid).first();
    if (n.n >= MOST) throw new Fail(400, `House news holds ${MOST} stories. Take an old one down first.`, "too_many"); if (n.mine >= A_DAY) throw new Fail(400, `That is ${A_DAY} stories in a day. Go on tomorrow.`, "too_many");
    await db.batch([db.prepare(`INSERT INTO stories (id, house_id, author_id, headline, body, name, public_ok, created_at) VALUES (?, ?, ?, ?, ?, ?, ${YES}, ?)`).bind(sid, hid, me.id, ...f.slice(0, 3), ...yes(f[3]), now()), ...(photo ? [setPhoto(sid, photo)] : [])]); return json({ ok: true, id: sid });
  }
  if (!(r = rest.match(/^\/news\/(w_[a-f0-9]{24})(\/photo)?$/))) return null;
  if (m === "GET" && r[2]) { // asked again each time, so that a photo that was taken down is not shown from the browser's memory
    const p = await db.prepare(`SELECT data, v FROM story_photos WHERE story_id = ? AND house_id = ?`).bind(r[1], hid).first(); if (!p) throw new Fail(404, "That photo is gone.", "not_found"); return new Response(bytesOf(p.data), { headers: { ...PHOTO, "cache-control": "private, no-store" } }); }
  const s = await db.prepare(`SELECT s.id, s.author_id, u.name AS account, s.headline, s.body, s.name, s.public_ok, s.created_at, p.v AS photo FROM stories s LEFT JOIN users u ON u.id = s.author_id LEFT JOIN story_photos p ON p.story_id = s.id WHERE s.id = ? AND s.house_id = ?`).bind(r[1], hid).first(); if (!s) throw new Fail(404, "That story is gone.", "not_found");
  if (m === "GET" && !r[2]) return json({ story: one(s) });
  // The words, the name and the yes or no to public belong to the writer alone.
  if (m === "POST" && !r[2]) {
    if (s.author_id !== me.id) throw new Fail(403, "Only the person who wrote it can change it.", "not_yours"); const b = await body(), f = fields(b), photo = b.photo ? cleanPhoto(b.photo) : null;
    await db.batch([db.prepare(`UPDATE stories SET headline = ?, body = ?, name = ?, public_ok = ${YES} WHERE id = ? AND house_id = ? AND author_id = ?`).bind(...f.slice(0, 3), ...yes(f[3]), r[1], hid, me.id), ...(photo ? [setPhoto(r[1], photo)] : b.photo === null ? [db.prepare(`DELETE FROM story_photos WHERE story_id = ? AND house_id = ?`).bind(r[1], hid)] : [])]); return json({ ok: true });
  }
  // The writer or an admin takes a story or its photo down, at once, here and on the public page. Nothing of it is kept.
  const mayTake = () => { if (s.author_id !== me.id && mem.role !== "admin") throw new Fail(403, "Only the person who wrote it or an admin can take it down.", "not_yours"); }, noPhoto = db.prepare(`DELETE FROM story_photos WHERE story_id = ? AND house_id = ?`).bind(r[1], hid);
  if (m === "DELETE" && r[2]) { mayTake(); await noPhoto.run(); return json({ ok: true }); }
  if (m === "DELETE" && !r[2]) { mayTake(); await db.batch([noPhoto, db.prepare(`DELETE FROM stories WHERE id = ? AND house_id = ?`).bind(r[1], hid)]); return json({ ok: true }); }
  return null;
}

// ---- The public page, on my. only: /news/<token>. No session, no script, hidden from search engines, kept nowhere.
const PHOTO = { ...SEC, "content-type": "image/jpeg", "content-security-policy": "default-src 'none'; sandbox", "content-disposition": "inline", "x-robots-tag": "noindex, nofollow, noimageindex", "cross-origin-resource-policy": "same-origin" };
const PAGE = { ...SEC, "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex, nofollow, noarchive, noimageindex", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'" };
const shell = (title, inner, status = 200) => new Response(`<!doctype html>
<html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title><link rel="stylesheet" href="/base.css"><link rel="stylesheet" href="/app.css"></head>
<body><main class="np">${inner}${MADE}</main></body></html>`, { status, headers: PAGE });
// For the hourly run. We hear that a company is suspended only when we ask. Where nobody of the staff comes by, nobody asks, so this does it for every
// house with a public page or an open booking link. askCompany saves the answer; no answer changes nothing.
export async function askForPages(env) {
  const db = env.DB; let quiet = 0; // Keeps Watch gives no answer: after three of those the rest waits for the next hour, so that this run gets to its other work
  for (const h of (await db.prepare(`SELECT DISTINCT h.kw_company FROM houses h WHERE h.kw_company IS NOT NULL AND (EXISTS (SELECT 1 FROM news_pages n WHERE n.house_id = h.id) OR EXISTS (SELECT 1 FROM stays s WHERE s.house_id = h.id AND s.state = 'open')) ORDER BY random() LIMIT 100`).all()).results) if (!(await askCompany(env, h.kw_company)) && ++quiet >= 3) return;
  // Staff who were removed in Keeps Watch keep their row here until they come back or an owner clears it. Their yes to the public page ends now, unless they live there too.
  const left = await db.prepare(`SELECT DISTINCT s.house_id, s.user_id, s.kw_session, s.kw_company FROM news_pages n JOIN stories w ON w.house_id = n.house_id AND w.public_ok = 1 JOIN staff s ON s.house_id = w.house_id AND s.user_id = w.author_id WHERE s.kw_session IS NOT NULL ORDER BY random() LIMIT 100`).all();
  for (const x of left.results) { const gone = await takenAway(env, x.kw_session, x.kw_company); if (gone === null && ++quiet >= 3) return; if (gone) await db.prepare(`UPDATE stories SET public_ok = 0 WHERE house_id = ? AND author_id = ? AND NOT EXISTS (SELECT 1 FROM staff s WHERE s.house_id = stories.house_id AND s.user_id = stories.author_id AND s.kw_session IS NOT ?)
    AND NOT EXISTS (SELECT 1 FROM members m WHERE m.house_id = stories.house_id AND m.user_id = stories.author_id AND NOT ${investorSql("m.house_id", "m.user_id")})`).bind(x.house_id, x.user_id, x.kw_session).run(); } // another session: they signed in again meanwhile
}
export async function publicNews(env, path) {
  // The same answer for a wrong link, a page that is off, and a house that is paused or closed: there the owner could not turn the page off any more.
  const gone = () => shell("Not found", `<h1>This page isn't here</h1><p class="sub">The house may have turned it off.</p>`, 404), r = path.match(/^\/news\/([a-f0-9]{48})(?:\/([a-f0-9]{24})\.jpg)?$/); if (!r) return gone();
  const db = env.DB, h = await db.prepare(`SELECT h.id, h.name, st.time_zone, c.state FROM news_pages n JOIN houses h ON h.id = n.house_id LEFT JOIN house_settings st ON st.house_id = h.id LEFT JOIN companies c ON c.company_id = h.kw_company WHERE n.token = ?`).bind(r[1]).first();
  if (!h || (env.COMPANY_STATES === "on" && h.state === "suspended") || (await closedHouses(env, [h.id])).has(h.id)) return gone();
  if (r[2]) { const p = await db.prepare(`SELECT p.data FROM story_photos p JOIN stories s ON s.id = p.story_id WHERE p.v = ? AND s.house_id = ? AND s.public_ok = 1`).bind(r[2], h.id).first(); return p ? new Response(bytesOf(p.data), { headers: PHOTO }) : new Response("Not found.", { status: 404, headers: SEC }); }
  const list = (await db.prepare(`SELECT s.headline, s.body, s.name, s.created_at, p.v FROM stories s LEFT JOIN story_photos p ON p.story_id = s.id WHERE s.house_id = ? AND s.public_ok = 1 ORDER BY s.created_at DESC, s.id LIMIT ${PUBLIC}`).bind(h.id).all()).results;
  return shell(`${h.name}: news`, pageInner(h.name, list.map((x) => ({ ...x, pic: x.v ? `/news/${r[1]}/${x.v}.jpg` : null })), h.time_zone));
}
