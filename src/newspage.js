// What stands on the public page of House news. Shared by the real page (news.js) and by the sample's page (sample/news.js), so both look the same.
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// The day in the house's time zone. Many houses have not picked one; the day in New York is nearer for them than the one in London.
const dayOf = (iso, zone) => { const o = { weekday: "short", month: "short", day: "numeric", year: "numeric" }; try { return new Date(iso).toLocaleDateString("en-US", { ...o, timeZone: zone || "America/New_York" }); } catch { return new Date(iso).toLocaleDateString("en-US", { ...o, timeZone: "UTC" }); } };
const story = (zone) => (x, i) => `<article class="np-s${i ? "" : " first"}">${x.pic ? `<img class="n-pic" src="${esc(x.pic)}" alt="Photo for: ${esc(x.headline)}">` : ""}<p class="meta">${esc(x.name)} · ${esc(dayOf(x.created_at, zone))}</p><h2>${esc(x.headline)}</h2><p class="post-body">${esc(x.body)}</p></article>`;
export const MADE = `<p class="np-by">Made with Keeps Community</p>`;
// list: headline, body, name, created_at and pic (an address, or null), the newest first.
export const pageInner = (name, list, zone) => `<header><h1>${esc(name)}</h1><p class="sub">News from our house</p></header>${list.length ? `<div class="np-l">${list.map(story(zone)).join("")}</div>` : `<p class="sub">No stories yet.</p>`}`;
