// All text of the house data download, unpacked, so that a test reads what the owner would read.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import worker from "../src/worker.js";
export async function zipText(env, who, hid) {
  const r = await worker.fetch(new Request(`http://app.localhost/api/h/${hid}/download`.replace("http:", "https:"), { headers: { cookie: `__Host-kc_app=${who.token}` } }), env); if (r.status !== 200) throw new Error("download: " + r.status);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kc-")), f = path.join(dir, "a.zip"); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); try { return execFileSync("unzip", ["-p", f], { maxBuffer: 1 << 26 }).toString("utf8"); } finally { fs.rmSync(dir, { recursive: true }); }
}
