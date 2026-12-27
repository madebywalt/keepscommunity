// Puts the made-up house together in .sample/: the page, the public news page and the page of a friend with a booking link.
import fs from "node:fs";
const D = ".sample", cp = (a, b) => fs.cpSync(a, `${D}/${b}`, { recursive: true });
fs.rmSync(D, { recursive: true, force: true }); cp("public", "."); for (const d of ["news", "stay"]) fs.mkdirSync(`${D}/${d}`, { recursive: true });
cp("sample/news.html", "news/sample.html"); cp("sample/news.js", "sample-news.js"); cp("src/newspage.js", "newspage.js");
cp("sample/stay.html", "stay/sample.html"); cp("sample/stay.js", "sample-stay.js"); cp("src/staypage.js", "staypage.js"); cp("sample/headers.txt", "_headers");
