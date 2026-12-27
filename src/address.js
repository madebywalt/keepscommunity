// The addresses of a house: <name>.keepscommunity.com for the people who run it, my-<name>. for the people who live in it.
// Off unless HOUSE_BASE holds the domain. A house has them only when it has a name in houses.address, which people give one by one, after Keeps Watch
// saved the same address for its company. Then its staff are only there, not on app. any more; residents may use my. too.
// The name only chooses the house: the wall in worker.js checks the person, as on app. and my.
// An unknown name and a house that the person can't open get the same answers from us.

// The first three also as the start of a name: that is the rule of Keeps Watch.
const TAKEN = ["demo", "api", "mail", "admin", "test"], MIN = 3, MAX = 30;
export const goodName = (n) => typeof n === "string" && n.length >= MIN && n.length <= MAX && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(n) && !TAKEN.includes(n) && !n.endsWith("-test") && !/^(app|my|www)(-|$)/.test(n);

// Which address is this? { side, name }: name is null on app. and my. themselves. null: not ours, so it gets nothing.
export function addressOf(env, url) {
  const h = url.hostname, base = env.HOUSE_BASE;
  if (env.APP_HOST && h === env.APP_HOST) return { side: "app", name: null };
  if (env.MY_HOST && h === env.MY_HOST) return { side: "my", name: null };
  if (!base || !h.endsWith("." + base)) return null;
  const label = h.slice(0, -base.length - 1), my = label.startsWith("my-"), name = my ? label.slice(3) : label;
  return goodName(name) ? { side: my ? "my" : "app", name } : null;
}
export const houseUrl = (env, url, side, name) => `${url.protocol}//${side === "my" ? "my-" : ""}${name}.${env.HOUSE_BASE}${url.port ? ":" + url.port : ""}/`;
export const houseAt = async (db, name) => { const h = await db.prepare(`SELECT id FROM houses WHERE address = ?`).bind(name).first(); return h ? h.id : ""; }; // "": no such house, and no row ever has that id
// For the owner's and admins' settings page. Nothing while the addresses are off.
export async function addressesOf(env, url, hid) { if (!env.HOUSE_BASE) return null; const h = await env.DB.prepare(`SELECT address FROM houses WHERE id = ?`).bind(hid).first(); return h && h.address ? { app: houseUrl(env, url, "app", h.address), my: houseUrl(env, url, "my", h.address) } : null; }
// The houses that have their own address are not on app. Of these companies, the ones that are left for app.
export async function onFront(env, companies) {
  if (!env.HOUSE_BASE || !companies.length) return companies;
  const { results } = await env.DB.prepare(`SELECT DISTINCT kw_company FROM houses WHERE address IS NOT NULL AND kw_company IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(companies)).all(), own = new Set(results.map((r) => r.kw_company));
  return companies.filter((c) => !own.has(c));
}
