// A small stand-in for Cloudflare D1 on node:sqlite (with batch as one transaction), so tests need no network.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
export function makeDB() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url).pathname;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
  const prep = (sql) => {
    let args = [];
    const st = () => db.prepare(sql);
    const o = {
      bind: (...a) => { args = a.map((v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v)); return o; },
      first: async () => st().get(...args) ?? null,
      all: async () => ({ results: st().all(...args) }),
      run: async () => { const r = st().run(...args); return { meta: { changes: Number(r.changes) } }; },
      _run: () => st().run(...args),
    };
    return o;
  };
  return {
    prepare: prep, raw: db,
    async batch(stmts) { db.exec("BEGIN"); let out; try { out = stmts.map((s) => ({ meta: { changes: Number(s._run().changes) } })); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } return out; },
  };
}
