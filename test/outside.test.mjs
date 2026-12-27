import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
test("the page loads nothing from another company, and the settings hold no key and no id", () => {
  const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
  for (const f of ["public/index.html", "public/app.css", "public/base.css", "public/kw/kw.css"]) assert.doesNotMatch(read(f), /(?:src|href)="https?:|url\(["']?https?:|@import/, f);
  for (const f of ["sample/headers.txt", "public/_headers"]) assert.doesNotMatch(read(f).match(/Content-Security-Policy:.*/)[0], /https?:/, f);
  const conf = read("wrangler.jsonc"); assert.match(conf, /"KEEPS_WATCH": "off"/); for (const k of ["OWNER_EMAILS", "RESEND_API_KEY", "CODE_PEPPER", "LIMIT_KEY"]) assert.doesNotMatch(conf, new RegExp(`"${k}"`), k + " is a secret");
});
