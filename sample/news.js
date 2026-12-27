// The sample of the public page: the same parts as the real one, with the made-up stories of the sample house. Copied into place by scripts/ship-sample.sh.
import { pageInner, MADE } from "/newspage.js";
const { house, stories } = window.KC_SAMPLE_NEWS; let zone; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* New York */ }
document.title = `${house}: news (SAMPLE)`;
document.querySelector("main").innerHTML = `<div class="demo samplebar" role="note"><span><b>SAMPLE</b> page with made-up stories. This is what a stranger sees.</span></div>${pageInner(house, stories.sort((a, b) => b.created_at.localeCompare(a.created_at)), zone)}${MADE}`;
