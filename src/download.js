// The owner's data download: one zip with a table for each part of the house. It holds only what an owner sees in the app: no codes, sessions,
// keys or ids, nothing deleted, nobody's private notes. Only the house in the address, and only for its Keeps Watch owner (checked in worker.js).
import { openInvite } from "./places.js";
import { SEC } from "./util.js";
import { listOf, RULES } from "./decisions.js";
import { staysOf } from "./stays.js";
import { awayOf } from "./away.js";
import { itemsOf, basicsOf } from "./shopping.js";
import { storiesOf, bytesOf } from "./news.js";

// Text that starts like a formula gets a ' in front, so that a spreadsheet shows it and never runs it. Also after a ; a tab or a new line,
// because a spreadsheet can start a new cell there.
const cell = (v) => { const s = String(v ?? "").replace(/(^|[;\t\r\n])(\s*[=+\-@])/g, "$1'$2"); return /[",;\t\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const csv = (head, rows) => "\ufeff" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// A plain zip, not compressed, made piece by piece. files: [name, text or bytes], also from an async list.
async function* pieces(files, at) {
  const enc = new TextEncoder(), dir = []; let pos = 0, count = 0;
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1), date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  const rec = (sig, nums) => { const b = new Uint8Array(4 + nums.reduce((n, [size]) => n + size, 0)), v = new DataView(b.buffer); v.setUint32(0, sig, true); let i = 4; for (const [size, x] of nums) { size === 2 ? v.setUint16(i, x, true) : v.setUint32(i, x, true); i += size; } return b; };
  for await (const [name, body] of files) {
    const n = enc.encode(name), b = typeof body === "string" ? enc.encode(body) : body, same = [[2, 0x0800], [2, 0], [2, time], [2, date], [4, crc32(b)], [4, b.length], [4, b.length], [2, n.length], [2, 0]];
    yield rec(0x04034b50, [[2, 20], ...same]); yield n; yield b;
    dir.push(rec(0x02014b50, [[2, 20], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]]), n); pos += 30 + n.length + b.length; count++;
  }
  yield* dir; yield rec(0x06054b50, [[2, 0], [2, 0], [2, count], [2, count], [4, dir.reduce((n, x) => n + x.length, 0)], [4, pos], [2, 0]]);
}
export async function zip(files, at = new Date()) { const l = []; for await (const x of pieces(files, at)) l.push(x); const out = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { out.set(x, i); i += x.length; } return out; }

const usd = (c) => (c ? (c / 100).toFixed(2) : "");
const yes = (v) => (v ? "yes" : "no"), ROLE = { owner: "Owner", admin: "Admin", staff: "Staff" }, TAG = { owner: "Owner", tenant: "Long-term tenant", subletter: "Subletter", investor: "Investor" };
export async function download(db, hid, name) {
  const all = async (sql, ...more) => (await db.prepare(sql).bind(hid, ...more).all()).results;
  const [set, rooms, members, tags, staff, invites, posts, replies, tasks, things, bookings, votes, days, buy, basics, stories, guests] = await Promise.all([
    db.prepare(`SELECT phone, email, address, contact_shown, time_zone, rules FROM house_settings WHERE house_id = ?`).bind(hid).first(),
    all(`SELECT name FROM rooms WHERE house_id = ? ORDER BY name`),
    all(`SELECT u.id, u.name, u.email, m.joined_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.house_id = ? ORDER BY u.name, u.email`),
    all(`SELECT user_id, tag, until FROM member_tags WHERE house_id = ?`),
    all(`SELECT u.name, u.email, s.role, s.kw_role, s.joined_at FROM staff s JOIN users u ON u.id = s.user_id WHERE s.house_id = ? ORDER BY u.name, u.email`),
    all(`SELECT i.email, i.created_at, COALESCE(NULLIF(u.name, ''), u.email) AS sender FROM invites i LEFT JOIN users u ON u.id = i.created_by WHERE i.house_id = ? AND ${openInvite("i.")} ORDER BY i.created_at`),
    all(`SELECT p.id, u.name AS author, p.body, p.pinned, p.investors, p.created_at FROM posts p LEFT JOIN users u ON u.id = p.author_id WHERE p.house_id = ? AND p.deleted_at IS NULL ORDER BY p.created_at`),
    all(`SELECT x.post_id, u.name AS author, x.body, x.created_at FROM replies x LEFT JOIN users u ON u.id = x.author_id WHERE x.house_id = ? AND x.deleted_at IS NULL ORDER BY x.created_at`),
    // As on the Tasks page: a finished task shows for 14 days.
    all(`SELECT t.title, u.name AS owner, t.due, t.safety, t.done_at, t.created_at FROM tasks t LEFT JOIN users u ON u.id = t.owner_id WHERE t.house_id = ? AND t.deleted_at IS NULL AND (t.done_at IS NULL OR t.done_at > ?) ORDER BY t.created_at`, new Date(Date.now() - 14 * 86400000).toISOString()),
    all(`SELECT name, mode, slot_minutes FROM bookables WHERE house_id = ? AND removed_at IS NULL ORDER BY name`),
    // As on the Bookings page: from today.
    all(`SELECT b.name AS thing, CASE WHEN k.stay_id IS NULL THEN u.name ELSE 'Guest: ' || COALESCE(y.guest_name, '') END AS who, k.start_at, k.end_at, k.note FROM bookings k JOIN bookables b ON b.id = k.bookable_id LEFT JOIN users u ON u.id = k.user_id LEFT JOIN stays y ON y.id = k.stay_id WHERE k.house_id = ? AND b.removed_at IS NULL AND k.end_at > ? ORDER BY k.start_at`, new Date().toISOString().slice(0, 10)),
    listOf(db, hid, 10000),
    awayOf(db, hid, new Date().toISOString().slice(0, 10)), itemsOf(db, hid), basicsOf(db, hid), storiesOf(db, hid), staysOf(db, hid)]); // as on the page: from today
  const tagText = (id) => tags.filter((t) => t.user_id === id).map((t) => (TAG[t.tag] || t.tag) + (t.until ? ` until ${t.until}` : "")).join("; ");
  const board = []; posts.forEach((p, i) => { board.push([i + 1, "Post", p.author, p.body, p.created_at, yes(p.pinned), yes(p.investors)]); for (const x of replies) if (x.post_id === p.id) board.push([i + 1, "Reply", x.author, x.body, x.created_at, "", ""]); });
  const at = new Date(), day = at.toISOString().slice(0, 10);
  const tables = [
    ["Read me.txt", `${name}\r\nDownloaded from Keeps Community on ${day}. All times are UTC.\r\n\r\nThese tables hold what the house owner sees in the app. They have names, email addresses and messages of the people in your house. Keep them in a safe place.\r\n`],
    ["House.csv", csv(["Name", "Phone", "Public email", "Mailing address", "Residents see phone and address", "Time zone"], [[name, set && set.phone, set && set.email, set && set.address, yes(set && set.contact_shown), set && set.time_zone]])],
    ...(set && set.rules ? [["House rules.txt", set.rules.replace(/\r?\n/g, "\r\n") + "\r\n"]] : []),
    ["People.csv", csv(["Name", "Email", "Place in the house", "Tags", "Since"], [...staff.map((s) => [s.name, s.email, s.kw_role === "staff" && s.role === "admin" ? "Admin" : ROLE[s.kw_role], "", s.joined_at]), ...members.map((m) => [m.name, m.email, "House member", tagText(m.id), m.joined_at])])],
    ["Open invites.csv", csv(["Email", "Sent by", "Sent"], invites.map((x) => [x.email, x.sender, x.created_at]))],
    ["Rooms.csv", csv(["Room"], rooms.map((x) => [x.name]))],
    ["Board.csv", csv(["Post number", "Kind", "Written by", "Text", "Written", "Pinned", "Shared with investors"], board)],
    ["Tasks.csv", csv(["Task", "Owner", "Due", "Safety", "Done", "Added"], tasks.map((t) => [t.title, t.owner, t.due, yes(t.safety), t.done_at, t.created_at]))],
    ["Things to book.csv", csv(["Name", "Booked by", "Slot in minutes"], things.map((x) => [x.name, x.mode === "night" ? "Night" : "Time slot", x.mode === "night" ? "" : x.slot_minutes]))],
    ["Bookings.csv", csv(["Thing", "Booked for", "Start", "End", "Note"], bookings.map((x) => [x.thing, x.who, x.start_at, x.end_at, x.note]))],
    ["Shopping list.csv", csv(["Item", "Asked for by", "Asked", "Bought by", "Bought"], buy.map((x) => [x.name, x.asker, x.created_at, x.buyer, x.bought_at]))],
    ["Shopping basics.csv", csv(["Item"], basics.map((x) => [x.name]))],
    ["Days away.csv", csv(["Name", "First day away", "Last day away", "Room is free", "Note", "Ask first", "Note for the guest", "Price for a night"], days.map((x) => [x.who, x.first_day, x.last_day, yes(x.room_free), x.note, x.room_free ? yes(x.ask_first) : "", x.guest_note, usd(x.price)]))],
    ["Guests and booking links.csv", csv(["Friend", "Room", "First night", "Leaves on", "State", "Guest", "Guest email", "Booked", "Link made by", "Made", "Price for a night", "Total", "Paid"], guests.map((x) => [x.friend, x.room, x.first_night, x.leaves_on, { asked: "Housemate asked", open: "Link open", booked: "Booked", declined: "Housemate said no", stopped: "Stopped", cancelled: "Cancelled", ended: "Ended, not used" }[x.state], x.guest_name, x.guest_email, x.booked_at, x.maker, x.created_at, usd(x.price), usd(x.total), x.price && x.state === "booked" ? yes(x.paid) : ""]))],
    ["Decisions.csv", csv(["Number", "Title", "What and why", "Proposed by", "Proposed", "Closes", "Rule", "Result", "Yes", "No", "No opinion"], votes.map((d, i) => [i + 1, d.title, d.body, d.author, d.created_at, d.closes_at, RULES[d.rule], { open: "Open", approved: "Approved", not_approved: "Not approved", withdrawn: "Withdrawn" }[d.state], ...["yes", "no", "none"].map((c) => d.votes.filter((v) => v.choice === c).length)]))],
    ["Votes.csv", csv(["Decision number", "Name", "Vote", "Voted"], votes.flatMap((d, i) => d.votes.map((v) => [i + 1, v.name, { yes: "Yes", no: "No", none: "No opinion" }[v.choice], v.voted_at])))],
    ["House news.csv", csv(["Number", "Headline", "Story", "Name as shown", "Written by", "Writer said yes to public", "Date", "Photo"], stories.map((x, i) => [i + 1, x.headline, x.body, x.name, x.account, yes(x.public_ok), x.created_at, x.photo ? `photos/${i + 1}.jpg` : ""]))],
  ];
  // One photo after the other from the database. One that was taken down in the meantime is left out.
  async function* files() { yield* tables; for (const [i, x] of stories.entries()) if (x.photo) { const p = await db.prepare(`SELECT data FROM story_photos WHERE story_id = ? AND house_id = ?`).bind(x.id, hid).first(); if (p) yield [`photos/${i + 1}.jpg`, bytesOf(p.data)]; } }
  const list = pieces(files(), at), stream = new ReadableStream({ async pull(c) { const { value, done } = await list.next(); if (done) c.close(); else c.enqueue(value); } });
  return new Response(stream, { headers: { ...SEC, "content-type": "application/zip", "content-disposition": `attachment; filename="keeps-community-${day}.zip"` } });
}
