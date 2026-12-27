// The sample of the friend's page: the same parts as the real one, with a made-up stay. Nothing is sent. Copied into place by scripts/ship-sample.sh.
import { formInner, codeInner, doneInner } from "/staypage.js";
import { MADE } from "/newspage.js";
// ?by=mate and ?by=own: the page from a housemate's link.
const S = window.KC_SAMPLE_STAY, v = { ...S, ...(S.by[new URLSearchParams(location.search).get("by")] || {}) }, main = document.querySelector("main"), o = { cid: "", bind: "", demo: "123456" };
const show = (html, line = "This is what a friend with a link sees. Nothing is sent.") => { main.innerHTML = `<div class="demo samplebar" role="note"><span><b>SAMPLE</b> page with a made-up stay. ${line}</span></div>${html}${MADE}`; scrollTo(0, 0); };
show(formInner(v, { name: `${v.friend || "Quinn"} Sample`, email: `${(v.friend || "Quinn").toLowerCase()}@example.test` })); document.title = `Your stay at ${v.house} (SAMPLE)`;
// ?booked=1: the page after the booking.
if (new URLSearchParams(location.search).get("booked")) show(doneInner(v, { name: "Quinn Sample", email: "quinn@example.test", address: v.address, way: v.way }), "Nothing is booked.");
main.addEventListener("submit", (e) => { e.preventDefault(); const f = new FormData(e.target); if (e.target.dataset.step === "start") { o.name = f.get("name"); o.email = f.get("email"); show(codeInner(v, o), "No email goes out. Type any 6 digits."); } else show(doneInner(v, { ...o, address: v.address, way: v.way }), "Nothing is booked."); });
