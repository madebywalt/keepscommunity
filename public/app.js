// Keeps Community V1 page. Hash routes; every bit of text people write is escaped before it reaches the page.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  const sess = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch {} } };
  const app = $("#app");

  // ---- theme: Auto, Light, Dark (light when nothing is chosen and the system has no preference) ----
  const mq = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  function applyTheme() { const t = store.get("kc_theme") || "light"; document.documentElement.dataset.theme = t === "dark" || (t === "auto" && mq && mq.matches) ? "dark" : "light"; }
  if (/^(keeps-community-sample\.|demo\.keepscommunity\.com$)/.test(location.hostname)) { const q = new URLSearchParams(location.search).get("theme"); if (q === "light" || q === "dark") store.set("kc_theme", q); }
  applyTheme(); if (mq && mq.addEventListener) mq.addEventListener("change", applyTheme);

  // ---- icons ----
  const I = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    check: I('<path d="M5 12.5 10 17l9-10"/>'),
    home: I('<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-6h6v6"/>'), board: I('<path d="M4 5h16v11H8l-4 4z"/>'), tasks: I('<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17"/>'),
    book: I('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'), people: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.5 3.5 5.2"/>'),
    rooms: I('<path d="M4 21V4h11v17M15 8h5v13M8 8h3M8 12h3M8 16h3"/>'), gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    rent: I('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/>'), chev: I('<path d="m9 6 6 6-6 6"/>'),
    vote: I('<path d="M5 12.5 9.5 17 19 7.5"/><rect x="2.500" y="3" width="19" height="18" rx="3"/>'),
    news: I('<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7.500 9h6M7.500 12.500h6M7.500 16h4"/>'), eye: I('<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.500"/>'),
    cart: I('<path d="M3 4h2.500l2.200 11h10.300l2-8H6.500"/><circle cx="9" cy="19.500" r="1.300"/><circle cx="17" cy="19.500" r="1.300"/>'),
    away: I('<path d="M6 21V3h12v18M3 21h18"/><path d="M14.500 12v.5"/>'),
    mail: I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>'), rules: I('<path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h3"/>'), chart: I('<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6"/>'), user: I('<circle cx="12" cy="8" r="4"/><path d="M4.5 21c.9-4 3.900-6 7.500-6s6.600 2 7.500 6"/>'),
  };
  const HOUSE = '<svg class="h" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 2 10.5V22h20V10.5z"/></svg>';
  const WM = (cls = "") => `<span class="wm ${cls}">keeps<b>community</b>${HOUSE}</span>`;

  // ---- dates ----
  // The house's own time zone, or this device's. An older browser may not know the name: then this device's too, so that no page breaks.
  const zone = () => { const z = (H && H.house.time_zone) || undefined; try { new Intl.DateTimeFormat("en-CA", { timeZone: z }); return z; } catch { return undefined; } };
  const today = () => new Date().toLocaleDateString("en-CA", { timeZone: zone() });
  const fmtDay = (d) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const fmtWhen = (iso) => { const t = new Date(iso), n = new Date(), tm = t.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); return t.toDateString() === n.toDateString() ? `Today, ${tm}` : `${t.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${tm}`; };
  const fmtSlot = (s) => { const [d, t] = s.split("T"); const [h, m] = t.split(":").map(Number); const tt = new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); return { day: fmtDay(d), time: tt }; };
  const initials = (n, e) => (String(n || e || "?").trim().split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2) || "?").toUpperCase();
  const nameOf = (m) => m ? (m.name || (m.email ? m.email.split("@")[0] : "Someone")) : "No one";

  // ---- server ----
  // The SAMPLE copy (its own workers.dev address, or ?sample on localhost) answers from made-up data in memory.
  const SAMPLE = /^(keeps-community-sample\.|demo\.keepscommunity\.com$)/.test(location.hostname) || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]sample\b/.test(location.search));
  async function api(path, method = "GET", body) {
    if (SAMPLE) { if (!window.KC_SAMPLE) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/sample.js"; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); return window.KC_SAMPLE(path, method, body || {}); }
    const r = await fetch(path, { method, credentials: "same-origin", headers: method === "GET" ? {} : { "content-type": "application/json", "x-kc": "1" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.message || "Something went wrong. Try again."); e.status = r.status; e.code = j.error; throw e; }
    return j;
  }
  let ME = null, H = null, HID = null; // me, current house data, current house id
  // "Hide contact details on this screen": dots until the person presses them.
  const HIDE = () => store.get("kc_hide") === "1";
  const pv = (t) => !t ? "" : HIDE() ? `<span class="pv" role="button" tabindex="0" data-a="reveal" data-t="${esc(t)}" aria-label="Hidden. Press to show.">••••••••</span>` : esc(t);
  let toastT;
  function toast(msg) { let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); } t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 4000); }

  // ---- sign-in (the shared Keeps sign-in look; no Keeps Watch seal until it is connected) ----
  let SI = { view: "email", email: "", challenge: "", demo: "", err: "" };
  // SIDE: "app" for the people who run the house (Keeps Watch), "my" for residents and investors (emailed code). The server decides it.
  let CLOSED = false, NEEDS = "", WATCH = null, HOP = false, SIDE = "my", OWN = false, LINKS = { terms: "https://keepscommunity.com/terms", privacy: "https://keepscommunity.com/privacy", contact: "hello@keepscommunity.com" }, URLS = { app: "/", my: "/" }; // WATCH: { api, app }, only on app. and only when Keeps Watch is on
  const DEMO = "https://demo.keepscommunity.com/";
  const bare = (u) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");
  // app./signin/email: the one sign-in page for everyone (src/onein.js). The server decides who sends the code and where the person goes.
  const one = () => SIDE === "app" && !!WATCH && !CLOSED && location.pathname === "/signin/email";
  const otherSide = () => one() ? `New house? <a href="${esc(`${WATCH.api}/start?app=${encodeURIComponent(WATCH.app)}`)}">Create account</a>.` : SIDE === "app" ? `Do you live in the house? Go to <a href="${esc(URLS.my)}">${esc(bare(URLS.my))}</a>.` : `Do you run the house? Go to <a href="${esc(URLS.app)}">${esc(bare(URLS.app))}</a>.`;
  const load = (tag, attrs) => new Promise((ok, no) => { const el = document.createElement(tag); Object.assign(el, attrs); el.onload = ok; el.onerror = no; document.head.appendChild(el); });
  // The shared Keeps Watch card, the only sign-in on app. Its style sheet is for a whole page, so a sign-in always reloads.
  // One sign-in: a person who is signed in to another Keeps app comes in without a code. The server does not see what stands after the #, so
  // this browser remembers the page and opens it after the sign-in. At most one try in 20 seconds, and none without storage: no loops.
  const BACK = /^#\/(home|board|tasks|bookings|decisions|away|shopping|news|members|settings)(\/([pdw]_[a-f0-9]{24}|[a-z]{4,14}))?$/;
  function hop() { if (BACK.test(location.hash)) sess.set("kc_back", location.hash); if (!HOP || SI.err || Date.now() - Number(sess.get("kc_hop") || 0) < 20000) return false; const t = String(Date.now()); sess.set("kc_hop", t); if (sess.get("kc_hop") !== t) return false; location.replace("/keepswatch/hop"); return true; }
  async function watchSignin() {
    const create = route().name === "new"; // app./#/new opens "Create account" first
    if (!create && hop()) return;
    app.innerHTML = `<p class="boot" role="status">Loading…</p>`;
    try { await Promise.all([load("link", { rel: "stylesheet", href: "/kw/kw.css" }), load("script", { src: "/kw/kw-signin.js" })]); }
    catch (e) { app.innerHTML = `<div class="col">${WM()}${errorBox("Keeps Watch didn't load.")}</div>`; return; }
    let state = ""; try { state = (await api("/api/signin/state", "POST")).state; } catch { /* without it the card still works, through keeps-pass */ }
    app.innerHTML = `<div class="kw">${SI.err ? `<div class="err kw-back" role="alert">${esc(SI.err)}</div>` : ""}<keeps-signin${create ? ' view="create"' : ""}${state ? ` state="${esc(state)}"` : ""} app="${esc(WATCH.app)}" app-name="Keeps Community" app-word="community" app-color="var(--mk-community)" api="${esc(WATCH.api)}"></keeps-signin><p class="foot kw-back">${otherSide()}</p></div>`;
    // The state lives 10 minutes, and another tab replaces it: a fresh one each time the person comes back to this page.
    const card = $("keeps-signin", app), fresh = async () => { if (!card.isConnected || document.hidden || (card.state && card.state.view === "done")) return; try { card.hop = (await api("/api/signin/state", "POST")).state; } catch { /* the old one stays */ } };
    if (state) { window.addEventListener("focus", fresh); document.addEventListener("visibilitychange", fresh); }
    $("keeps-signin", app).addEventListener("keeps-pass", async (e) => { e.detail.hold();
      try { const j = await api("/api/signin/keepswatch", "POST", { pass: e.detail.pass }); history.replaceState(null, "", j.start === "/#/pick" ? "/#/pick" : "/"); location.reload(); } catch (x) { e.detail.fail(x.message); } });
  }
  // OWN: this house runs the app itself, without Keeps Watch (src/ownstaff.js). It has its own Terms and Privacy pages, or none.
  const out = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`, legalLine = () => [LINKS.privacy && out(LINKS.privacy, "Privacy"), LINKS.terms && out(LINKS.terms, "Terms")].filter(Boolean).join(" · ");
  const agreeLine = () => { const a = [LINKS.terms && out(LINKS.terms, "Terms"), LINKS.privacy && out(LINKS.privacy, "Privacy Policy")].filter(Boolean); return a.length ? `<p class="foot agree">By continuing, you agree to the ${OWN ? "" : "Keeps Community "}${a.join(" and ")}.</p>` : ""; };
  // The secret behind the codes is not there (src/util.js). The line names the setting, for the person who runs this app.
  const needsLine = () => `The setting <b>${esc(NEEDS)}</b> is missing, or it has less than 32 characters. The person who runs this app has to add it.`;
  function signin() {
    if (SIDE === "app" && !CLOSED && WATCH && !one()) return watchSignin();
    const s = SI, places = s.view === "pick" ? s.go.map((g) => `<button class="btn${g.to === "app" ? " primary" : ""}" data-a="goto" data-v="${esc(g.to)}">${esc(g.to === "app" ? `Run ${g.house || (g.many ? "your houses" : "your house")}` : g.many ? "My houses" : g.house ? `My house, ${g.house}` : "My house")}</button>`).join("") : "";
    const left = `<aside class="kw-panel"><span>${WM()}</span>
      <div class="kw-pitch"><svg class="kw-house" viewBox="2 2 20 20" aria-hidden="true"><path d="M12 2 2 10.5V22h20V10.5z"/></svg>
        <h2>One house. Everyone in it.</h2><p>Post to the house, share the chores and book the shared things, all in one place.</p></div><div></div>
      <span class="kw-bandr"><span class="kw-step">${s.view === "code" ? "Step 2 of 2" : s.view === "pick" ? "Signed in" : "Sign in"}</span></span></aside>`;
    const form = NEEDS ? `<div class="lab">Keeps Community</div><h1>Sign-in is closed</h1><p class="sub">${needsLine()}</p>` : CLOSED ? `<div class="lab">Keeps Community</div><h1>Not open yet</h1><p class="sub">Keeps Community isn't open yet. You can look around the sample house now.</p><p><a class="btn primary" href="${DEMO}${SIDE === "app" ? "?as=owner" : ""}">Open the sample house</a></p>` : s.view === "pick" ? `<div class="lab">Keeps Community</div><h1>${s.go.length > 1 ? "Where do you want to go?" : "Opening your house"}</h1>${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ""}<div class="form">${places}</div>${s.err ? `<p class="foot"><button type="button" class="linkbtn" data-a="change">Start again</button></p>` : ""}` : s.view === "code" ? `<div class="lab">Keeps Community, step 2 of 2</div><h1>Check your email</h1>
        <p class="who-line"><span>${esc(s.email)}</span><button type="button" class="linkbtn" data-a="change">Change</button></p>
        <p class="sub">If ${esc(s.email)} can use Keeps Community, we sent it a 6-digit code. It works for 10 minutes.</p>
        ${s.demo ? `<div class="demo" role="note">Private test copy: no email is sent. Your code is <b>${esc(s.demo)}</b>.</div>` : ""}
        <form data-f="code" class="form" novalidate><label class="f">6-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label>
        ${s.err ? `<p class="err-line" role="alert">${esc(s.err)}</p>` : ""}${one() ? `<label class="remember"><input type="checkbox" name="remember" value="1"${s.keep === false ? "" : " checked"}><span>Remember this device for 30 days<small>Don't check this on a shared computer.</small></span></label>` : ""}<button class="btn primary">Sign in</button></form>
        <p class="foot"><button type="button" class="linkbtn" data-a="resend">Send a new code</button></p><p class="foot">No code? ${one() ? "Check the spelling of your email, then your spam folder. " : ""}You need an invite from the people who run the house.</p>`
      : `<div class="lab">Keeps Community</div><h1>Sign in</h1>${s.err ? `<div class="err" role="alert">${esc(s.err)}</div>` : ""}
        <form data-f="email" class="form" novalidate><label class="f">Email<input type="email" name="email" autocomplete="email" required value="${esc(s.email)}"></label>
        <button class="btn primary">Continue</button></form>${agreeLine()}<p class="foot">We'll email you a 6-digit code.</p>`;
    app.innerHTML = `<div class="kw"><keeps-signin><div class="kw-split">${left}<section class="kw-form"><div class="kw-inner">${form}${s.view === "pick" ? "" : `<p class="foot">${otherSide()}</p>`}${!CLOSED && s.view === "email" ? "" : `<p class="foot">${legalLine()}</p>`}</div></section></div></keeps-signin></div>`;
    const inp = $("input", app); if (inp) inp.focus();
  }
  const device = () => { const u = navigator.userAgent, on = /iPhone|iPad/.test(u) ? "iPhone or iPad" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "this device"; return `${/Edg\//.test(u) ? "Edge" : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "Browser"} on ${on}`; };
  // Asks for a code on the one page or on my. The key of this try (bind) stays in this tab.
  async function askCode() { const j = await api(one() ? "/api/signin/one/start" : "/api/signin/start", "POST", { email: SI.email }); sess.set("kc_bind", j.bind); return { challenge: j.ticket || j.challenge, demo: j.demo_code || "", err: "" }; }
  // The browser goes on with a form, so that nothing stands in an address.
  async function goTo(to) {
    if (to === "card") return location.replace("/");
    try { const j = await api("/api/signin/one/go", "POST", { ticket: SI.challenge, bind: sess.get("kc_bind"), to }), f = document.createElement("form"); f.method = "post"; f.action = j.action; f.hidden = true; for (const [k, v] of Object.entries(j.fields)) { const i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = v; f.append(i); } document.body.append(f); f.submit(); f.remove(); }
    catch (e) { SI.err = e.message; signin(); }
  }
  async function signinSubmit(f) {
    const d = Object.fromEntries(new FormData(f)); f.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try {
      if (f.dataset.f === "email") { SI.email = String(d.email || "").trim(); Object.assign(SI, await askCode(), { view: "code" }); }
      else if (one()) { SI.keep = !!d.remember; const j = await api("/api/signin/one/code", "POST", { ticket: SI.challenge, bind: sess.get("kc_bind"), code: String(d.code || "").trim(), remember: SI.keep, label: device() }); Object.assign(SI, { view: "pick", go: j.go, err: "" }); signin(); return j.go.length === 1 ? goTo(j.go[0].to) : undefined; }
      else { await api("/api/signin/code", "POST", { challenge: SI.challenge, bind: sess.get("kc_bind"), code: String(d.code || "").trim() }); SI = { view: "email", email: "", challenge: "", demo: "", err: "" }; return boot(); }
    } catch (e) { SI.err = e.message; }
    signin();
  }

  // ---- shell ----
  // Who can see what people write, in the same words everywhere. Replies always get the first line: investors never see them.
  const SEES = "Your house's members and staff can see this.", SEES_INV = "Your house's members and staff, and invited investors, can see this.";
  // Investor only: the server gives this person the shared posts and nothing else, so the page shows Posts and Settings.
  const investor = () => !!H && H.role === "investor", isAdmin = () => SIDE === "app" && !!H && H.role === "admin";
  // Look-only (viewer in Keeps Watch): the server refuses every change, so the page takes the forms and the changing buttons away.
  const looks = () => SIDE === "app" && !!H && H.role === "viewer", LOOK_OK = ["theme", "open", "signout", "reload", "closepanel", "reveal", "week", "thing", "day"];
  function lookHtml(html) {
    if (!looks()) return html; const t = document.createElement("template"); t.innerHTML = html; const c = t.content;
    c.querySelectorAll("form, [data-write]").forEach((x) => x.remove());
    c.querySelectorAll("[data-a]").forEach((x) => { const a = x.dataset.a; if (a === "slot" || a === "night") { if (!x.disabled) x.classList.add("free-look"); x.disabled = true; return; } if (!LOOK_OK.includes(a) && !(a === "panel" && x.dataset.id && ["task", "member", "staff"].includes(x.dataset.v))) x.remove(); });
    c.querySelectorAll(".actions").forEach((x) => { if (!x.children.length) x.remove(); });
    const d = document.createElement("div"); d.appendChild(c); return d.innerHTML;
  }
  const ROUTES = ["home", "board", "tasks", "bookings", "decisions", "away", "shopping", "news", "members", "settings", "pick"], INV_ROUTES = ["board", "settings", "pick"];
  function route() { const h = location.hash.replace(/^#\/?/, "").split("/"); return h[0] === "rooms" ? { name: "settings", arg: "house" } : { name: h[0] || "home", arg: h[1] || "" }; }
  function counts() { return { board: H && H._unread || 0, tasks: H && H._needs || 0, late: H && H._late || 0 }; }
  function shell(inner, current) {
    const c = counts(), admin = isAdmin();
    const link = (k, label, ic, n, bad) => `<a class="nav" href="#/${k}"${current === k ? ' aria-current="page"' : ""}>${ic}<span>${label}</span>${n ? `<span class="n${bad ? " bad" : ""}" aria-label="${n} new">${n}</span>` : ""}</a>`;
    const tab = (k, label, ic, n, bad) => `<a href="#/${k}"${current === k ? ' aria-current="page"' : ""}>${ic}<span>${label}</span>${n ? `<span class="n${bad ? " bad" : ""}">${n}</span>` : ""}</a>`;
    const inv = investor();
    return `<div class="cm"><nav class="cm-side" aria-label="Main"><a href="#/home" class="nav-wm" aria-label="Keeps Community, home">${WM()}</a>
      ${inv ? link("board", "Posts", IC.board, c.board) : `${link("home", "Home", IC.home)}${link("board", "Board", IC.board, c.board)}${link("tasks", "Tasks", IC.tasks, c.tasks, c.late)}${link("bookings", "Bookings", IC.book)}${link("decisions", "Decisions", IC.vote, H && H._votes || 0)}${link("shopping", "Shopping list", IC.cart)}
      <span class="lab grp">House</span>${link("news", "House news", IC.news)}${link("members", "Members", IC.people)}${link("away", "Who's home", IC.away)}<span class="nav soon">${IC.rent}<span>Rent, coming</span></span>`}
      <div class="foot">${link("settings", "Settings", IC.gear)}<div class="who">${logoSrc() ? `<img class="av logo-s" src="${esc(logoSrc())}" alt="">` : `<span class="av" aria-hidden="true">${esc(initials(ME.user.name, ME.user.email))}</span>`}<span><b>${esc(ME.user.name || ME.user.email)}</b><span>${esc(H ? H.house.name : "")}</span></span></div></div></nav>
      <main class="main">${SAMPLE ? `<div class="demo samplebar" role="note"><span><b>SAMPLE</b> house with made-up people. Nothing is saved; reload to start over.</span><span class="seg filter" role="group" aria-label="Whose side">${(/^new/.test(new URLSearchParams(location.search).get("as") || "") ? [["?as=newmember", "First resident's side", "my"], ["?as=new", "New owner's side", "app"]] : [["", "Resident's side", "my"], ["?as=owner", "Owner's side", "app"]]).map(([q, l, sd]) => `<a href="/${q}"${SIDE === sd && !inv ? ' class="on" aria-current="true"' : ""}>${l}</a>`).join("")}</span></div>` : ""}<div class="topbar">${WM()}<a class="sq" href="#/settings" aria-label="Settings">${IC.gear}</a></div><div class="col">${looks() ? `<div class="lookbar" role="note"><b>Look only.</b> You can see this house here, but not change anything.</div>` : ""}${SIDE === "my" && H && H.house.closes ? `<div class="lookbar" role="note"><b>This house closes on ${esc(planDay(H.house.closes))}.</b> To keep it, ask the house's owner.</div>` : ""}${inner}</div></main>
      <nav class="tabs${inv ? " two" : ""}" aria-label="Main">${inv ? tab("board", "Posts", IC.board, c.board) + tab("settings", "Settings", IC.gear) : `${tab("home", "Home", IC.home)}${tab("board", "Board", IC.board, c.board)}${tab("tasks", "Tasks", IC.tasks, c.tasks, c.late)}${tab("bookings", "Book", IC.book)}${tab("members", "House", IC.people)}`}</nav></div>`;
  }
  const head = (title, sub, right = "") => `<div class="sec-h wrap"><div><h1>${title}</h1>${sub ? `<span class="sub">${sub}</span>` : ""}</div>${right}</div>`;
  const sampleTag = () => H && H.house.sample ? ` <span class="sample">SAMPLE</span>` : "";
  const loading = () => `<div class="tile empty-s" role="status"><span class="sub">Loading…</span></div>`;
  const errorBox = (msg) => `<div class="tile empty-s" role="alert"><span class="fig">That didn't load</span><span class="sub">${esc(msg)}</span><button type="button" class="btn small" data-a="reload">Try again</button></div>`;
  const empty = (title, line, extra = "") => `<div class="tile empty-s"><span class="fig">${title}</span><span class="sub">${line}</span>${extra}</div>`;

  // ---- views ----
  // Right-side panel (forms and details open here, as on the approved screens 11, 12 and 15). Esc or Close shuts it.
  let PANEL = null; // { kind, id }
  const panelBtn = (kind, label) => `<button type="button" class="btn primary" data-a="panel" data-v="${kind}">${label}</button>`;
  function panelHtml(title, body) { return `<div class="scrim" data-a="closepanel"></div><aside class="panel-r" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sec-h"><h2>${esc(title)}</h2><button type="button" class="sq" data-a="closepanel" aria-label="Close">✕</button></div>${body}</aside>`; }
  // Only the owner gets this date from the server. The last paid day, as it is in UTC, so that everybody reads the same day.
  const ending = () => { const h = ME.houses.find((x) => x.id === HID); return h && h.ends ? `<div class="tile" role="note"><b>Your plan ends on ${esc(new Date(h.ends).toLocaleDateString(undefined, { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" }))}. Your house stays open until then.</b></div>` : ""; };
  // The guide for a new house, for the people who run it. The server says which steps are open; it ends by itself.
  const GUIDE = [["rooms", "Add your rooms and the guest room.", "", "Add your rooms", `type="button" data-a="panel" data-v="setrooms"`], ["invite", "Invite your housemates.", "Everyone who lives there is included.", "Invite your housemates", `type="button" data-a="panel" data-v="invite"`], ["book", "Book the guest room for a night.", "3 steps.", "Book the guest room", `href="#/bookings"`]];
  function guide(onHome) {
    const s = H.setup, next = GUIDE.find(([k]) => s.steps[k] === "open");
    return `<section class="tile gd" aria-label="Set up your house"><div class="gd-h"><div><h2>Welcome to Keeps Community.</h2><p class="sub">Three things, and you're running.</p></div></div>
      <ol class="gd-l">${GUIDE.map(([k, t, more], i) => { const st = s.steps[k]; return `<li class="gd-${st}"><span class="gd-n" aria-hidden="true">${st === "done" ? IC.check : i + 1}</span><span class="g"><b>${t}</b>${more ? `<span class="sub">${more}</span>` : ""}${k === "invite" ? `<button type="button" class="linkbtn gd-me" data-a="panel" data-v="invite" data-id="me">Do you live here too? Invite yourself.</button>` : ""}</span>${st === "open" ? `<button type="button" class="btn small" data-a="setupskip" data-v="${k}" aria-label="Skip: ${esc(t)}">Skip</button>` : `<span class="chip${st === "done" ? " ok" : ""}">${st === "done" ? "Done" : "Skipped"}</span>`}</li>`; }).join("")}</ol>
      ${next ? `<div class="actions">${next[0] === "book" ? `<a class="btn primary" ${next[4]}>${next[3]}</a>` : `<button class="btn primary" ${next[4]}>${next[3]}</button>`}<button type="button" class="btn" data-a="setuphide" data-v="${s.hidden ? "" : "1"}">${s.hidden ? "Show it on Home" : "Hide this"}</button></div>` : ""}</section>`;
  }
  async function viewHome() {
    const [p, t, b, nt, dc, aw] = await Promise.all([api(`/api/h/${HID}/posts`), api(`/api/h/${HID}/tasks`), api(`/api/h/${HID}/bookings`), api(`/api/h/${HID}/notes`), api(`/api/h/${HID}/decisions`), api(`/api/h/${HID}/away`)]);
    const notes = nt.notes || [], asks = toVote(dc), room = aw.may_mark ? aw.asks || [] : [], d00 = today();
    // A subletter whose end date has passed keeps the access until an admin ends it, so the owner and the admins see it here.
    const past = isAdmin() ? H.members.flatMap((m) => (m.tags || []).filter((t) => t.tag === "subletter" && t.until && t.until < d00).map((t) => ({ m, until: t.until }))) : [];
    const open = t.tasks.filter((x) => !x.done_at), d0 = today();
    const needs = open.filter((x) => x.owner_id === ME.user.id || !x.owner_id);
    const mine = b.bookings.filter((x) => x.user_id === ME.user.id).slice(0, 3), unread = p.posts.filter((x) => x.unread);
    const thing = (id) => (b.things.find((x) => x.id === id) || {}).name || "Something";
    const late = (x) => x.due && x.due < d0;
    const h = new Date().getHours(), hello = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    const first = String(ME.user.name || "").split(/\s+/)[0];
    return head(`${hello}${first ? ", " + esc(first) : ""}`, `${esc(H.house.name)}${sampleTag()} · ${H.members.length} member${H.members.length === 1 ? "" : "s"}`, aw.may_mark ? `<a class="btn primary" href="#/away/offer" data-write>Offer my room</a>` : "") + `
      ${NEEDS && isAdmin() ? `<div class="err" role="alert">Sign-in, booking links and changes to how you get paid are closed. ${needsLine()}</div>` : ""}${ending()}${isAdmin() && H.setup && !H.setup.hidden ? guide(true) : ""}<div class="tiles3"><a class="tile" href="#/tasks"><span class="lab">Your tasks</span><span class="stat">${open.filter((x) => x.owner_id === ME.user.id).length} open</span><span class="sub">${open.filter((x) => x.owner_id === ME.user.id && late(x)).length} late</span></a>
        <a class="tile" href="#/bookings"><span class="lab">Your bookings</span><span class="stat">${mine.length} coming up</span><span class="sub">${mine[0] ? `Next: ${esc(thing(mine[0].bookable_id))}` : "Nothing booked"}</span></a>
        <a class="tile" href="#/board"><span class="lab">The board</span><span class="stat">${unread.length} unread</span><span class="sub">${p.posts[0] ? `Newest ${esc(fmtWhen(p.posts[0].last_at))}` : "No posts yet"}</span></a></div>
      <div class="grid2"><section class="sec"><div class="sec-h"><h2>Needs you</h2><span class="sub">${needs.length + notes.length + asks.length + past.length + room.length}</span></div>
        ${room.length ? `<div class="tile list">${room.map(askRow).join("")}</div>` : ""}
        ${past.length ? `<div class="tile list">${past.map((x) => `<button type="button" class="row rowbtn" data-a="panel" data-v="member" data-id="${esc(x.m.id)}"><span class="lead warn">!</span><span class="g"><b>${esc(nameOf(x.m))}'s end date was ${esc(fmtDay(x.until))}.</b><span class="sub">Remove them or change the date.</span></span><span class="chev">${IC.chev}</span></button>`).join("")}</div>` : ""}
        ${asks.length ? `<div class="tile list">${asks.map((x) => `<a class="row" href="#/decisions/${esc(x.id)}"><span class="lead">${IC.vote}</span><span class="g"><b>${esc(x.title)}</b><span class="sub">Vote before ${esc(fmtClose(x.closes_at))}</span></span><span class="chev">${IC.chev}</span></a>`).join("")}</div>` : ""}
        ${notes.length ? `<div class="tile list">${notes.map((x) => `<div class="row"><span class="lead warn">!</span><span class="g"><b>${esc(x.title || "Booking cancelled")}</b><span class="sub">${esc(x.text)}</span></span><button type="button" class="btn small" data-a="seen" data-id="${esc(x.id)}">Dismiss</button></div>`).join("")}</div>` : ""}
        ${needs.length ? `<div class="tile list">${needs.slice(0, 6).map((x) => `<a class="row" href="#/tasks"><span class="lead ${late(x) ? "bad" : x.safety ? "warn" : ""}">${late(x) ? "!" : x.safety ? "⚑" : "•"}</span><span class="g"><b>${esc(x.title)}</b><span class="sub">${[x.safety ? "Safety" : "", late(x) ? `Late · was due ${esc(fmtDay(x.due))}` : x.due ? `due ${esc(fmtDay(x.due))}` : "", x.owner_id ? "" : "no owner"].filter(Boolean).join(" · ")}</span></span><span class="chev">${IC.chev}</span></a>`).join("")}</div>`
          : notes.length || asks.length || past.length || room.length ? "" : empty("Nothing needs you", "Open votes, late tasks, safety tasks and tasks with no owner show here.")}</section>
        <section class="sec"><div class="sec-h"><h2>Your bookings</h2><span class="sub">${mine.length}</span></div>
        ${mine.length ? `<div class="tile list">${mine.map((x) => `<a class="row" href="#/bookings"><span class="lead">${IC.book}</span><span class="g"><b>${esc(thing(x.bookable_id))}</b><span class="sub">${esc(bookingWhen(x, b.things))}</span></span></a>`).join("")}</div>`
          : b.things.length ? empty("Nothing booked", "Book the guest room and the other things your house shares under Bookings.", `<a class="btn small" href="#/bookings" data-write>Book something</a>`) : empty("Nothing to book yet", isAdmin() ? `Add the first thing under <a href="#/bookings">Bookings</a>, like the guest room.` : "The people who run the house add the things you can book.")}</section></div>
      <section class="sec"><div class="sec-h"><h2>New posts</h2><a class="linkbtn" href="#/board">Open the board</a></div>
        ${unread.length ? `<div class="tile list">${unread.slice(0, 4).map(postRow).join("")}</div>` : p.posts.length ? empty("You're caught up", "New posts and replies show here.") : empty("No posts yet", `Write the first one on the <a href="#/board">board</a>.`)}</section>`;
  }
  function bookingWhen(x, things) {
    const t = things.find((y) => y.id === x.bookable_id) || {};
    if (t.mode === "night") { const n = Math.round((Date.parse(x.end_at) - Date.parse(x.start_at)) / 86400000); return `${fmtDay(x.start_at)} · ${n} night${n === 1 ? "" : "s"}`; }
    const a = fmtSlot(x.start_at), b = fmtSlot(x.end_at); return `${a.day}, ${a.time} to ${b.time}`;
  }
  const postRow = (x) => `<a class="row" href="#/board/${esc(x.id)}">${x.unread ? '<span class="dot" aria-label="Unread"></span>' : ""}<span class="g"><b class="${x.unread ? "unread" : ""}">${esc(x.body.split("\n")[0].slice(0, 120))}</b><span class="sub">${x.pinned ? '<span class="pin">Pinned</span> · ' : ""}${x.investors ? "Shared with investors · " : ""}${esc(x.author || "A member")} · ${esc(fmtWhen(x.created_at))}${x.replies === undefined ? "" : x.replies ? ` · ${x.replies} repl${x.replies === 1 ? "y" : "ies"}, last ${esc(fmtWhen(x.last_at))}` : " · no replies"}</span></span><span class="chev">${IC.chev}</span></a>`;

  // What an investor sees: the post, never the replies.
  async function viewInvestorBoard(arg) {
    if (arg) { const { post: p } = await api(`/api/h/${HID}/posts/${encodeURIComponent(arg)}`);
      return `<p><a class="linkbtn" href="#/board">Back to the posts</a></p><article class="tile"><span class="meta">${p.pinned ? '<span class="pin">Pinned</span> · ' : ""}${esc(p.author || "A member")} · ${esc(fmtWhen(p.created_at))}</span><p class="post-body">${esc(p.body)}</p></article>`; }
    const d = await api(`/api/h/${HID}/posts`);
    return head("Posts", `${esc(H.house.name)}${sampleTag()} · The posts this house shares with investors.`) + (d.posts.length ? `<div class="tile list">${d.posts.map(postRow).join("")}</div>` : empty("No posts yet", "When the house shares a post with investors, it shows here."));
  }
  const hasInvestors = () => isAdmin() || H.members.some((m) => (m.tags || []).some((t) => t.tag === "investor"));
  async function viewBoard(arg) {
    if (investor()) return viewInvestorBoard(arg);
    if (arg) {
      const d = await api(`/api/h/${HID}/posts/${encodeURIComponent(arg)}`), mine = d.post.author_id === ME.user.id, admin = isAdmin();
      return `<p><a class="linkbtn" href="#/board">Back to the board</a></p><article class="tile"><span class="meta">${d.post.pinned ? '<span class="pin">Pinned</span> · ' : ""}${esc(d.post.author || "A member")} · ${esc(fmtWhen(d.post.created_at))}</span><p class="post-body">${esc(d.post.body)}</p><span class="sub">${d.post.investors ? SEES_INV : SEES}</span>
        <div class="actions">${admin ? `<button type="button" class="btn small" data-a="pin" data-id="${esc(d.post.id)}" data-v="${d.post.pinned ? 0 : 1}">${d.post.pinned ? "Unpin" : "Pin"}</button>` : ""}${d.post.investors ? (mine || admin ? `<button type="button" class="btn small" data-a="share" data-id="${esc(d.post.id)}" data-v="0">Stop sharing with investors</button>` : "") : mine && hasInvestors() ? `<button type="button" class="btn small" data-a="share" data-id="${esc(d.post.id)}" data-v="1">Share with investors</button>` : ""}${mine || admin ? `<button type="button" class="btn small" data-a="delpost" data-id="${esc(d.post.id)}">Delete</button>` : ""}</div></article>
        <section class="sec"><div class="sec-h"><h2>Replies</h2><span class="sub">${d.replies.length}</span></div>${d.replies.length ? `<div class="tile list">${d.replies.map((r) => `<div class="row"><span class="g"><span class="meta">${esc(r.author || "A member")} · ${esc(fmtWhen(r.created_at))}</span><p class="post-body">${esc(r.body)}</p></span>${r.author_id === ME.user.id || admin ? `<button type="button" class="btn small" data-a="delreply" data-id="${esc(r.id)}">Delete</button>` : ""}</div>`).join("")}</div>` : empty("No replies yet", "Be the first to answer.")}
        <form data-f="reply" data-id="${esc(d.post.id)}" class="form tile"><label class="f">Reply<textarea name="body" maxlength="2000" required></textarea></label><span class="sub">${SEES}</span><div class="actions"><button class="btn primary">Reply</button></div></form></section>`;
    }
    const d = await api(`/api/h/${HID}/posts`);
    return head("Board", "Posts and replies for the whole house.", panelBtn("post", "Write a post")) + (d.posts.length ? `<div class="tile list">${d.posts.map(postRow).join("")}</div>` : empty("No posts yet", "Write the first one. Say hello, or tell the house what is next."));
  }

  let TASKS = [];
  async function viewTasks() {
    const d = await api(`/api/h/${HID}/tasks`), d0 = today(); TASKS = d.tasks;
    const open = d.tasks.filter((x) => !x.done_at), done = d.tasks.filter((x) => x.done_at);
    const row = (x) => { const late = !x.done_at && x.due && x.due < d0;
      // One action per row: "I'll do it" for a task with no owner, "Done" for your own; everything else is inside the opened task.
      const action = x.done_at ? (x.done_by === ME.user.id || x.owner_id === ME.user.id ? `<button type="button" class="btn small" data-a="done" data-id="${esc(x.id)}" data-v="0">Mark not done</button>` : "")
        : !x.owner_id ? `<button type="button" class="btn small" data-a="take" data-id="${esc(x.id)}">I'll do it</button>` : x.owner_id === ME.user.id ? `<button type="button" class="btn small" data-a="done" data-id="${esc(x.id)}" data-v="1">Done</button>` : "";
      return `<div class="row${x.done_at ? " task-done" : ""}"><span class="lead ${late ? "bad" : x.safety ? "warn" : ""}">${x.done_at ? "✓" : late ? "!" : x.safety ? "⚑" : "•"}</span><button type="button" class="g rowbtn" data-a="panel" data-v="task" data-id="${esc(x.id)}"><b>${esc(x.title)}</b><span class="sub">${[x.safety ? "Safety" : "", x.owner_id ? esc(x.owner || "A member") : "No owner", x.due ? (late ? `Late · was due ${esc(fmtDay(x.due))}` : `due ${esc(fmtDay(x.due))}`) : ""].filter(Boolean).join(" · ")}</span></button>${action}</div>`; };
    return head("Tasks", `Late and safety tasks come first. ${SEES}`, panelBtn("task", "Add a task")) + `
      <section class="sec"><div class="sec-h"><h2>Open</h2><span class="sub">${open.length}</span></div>${open.length ? `<div class="tile list">${open.map(row).join("")}</div>` : empty("No open tasks", "Add the first one, like taking out the trash.")}</section>
      ${done.length ? `<section class="sec"><h2>Done · last 14 days</h2><div class="tile list">${done.map(row).join("")}</div></section>` : ""}`;
  }

  // Bookings: a week grid on desktop (days across, slots down); one day on a phone. Nights show as a week row with bars.
  let BK = { thing: "", day: today(), week: 0, pick: [] };
  const wide = () => window.matchMedia("(min-width: 861px)").matches;
  const addDays = (d, n) => { const t = new Date(d + "T12:00:00"); t.setDate(t.getDate() + n); return t.toLocaleDateString("en-CA"); };
  async function viewBookings() {
    if (BK.day < today()) BK.day = today();
    const d = await api(`/api/h/${HID}/bookings`), admin = isAdmin();
    if (!d.things.length) return head("Bookings", "Book the guest room and the other things your house shares.", admin ? panelBtn("thing", "Add something to book") : "") + empty("Nothing to book yet", admin ? "Add the first thing, like the guest room." : "The people who run the house add the things you can book.");
    if (!d.things.find((t) => t.id === BK.thing)) BK.thing = d.things[0].id;
    const t = d.things.find((x) => x.id === BK.thing);
    const picker = t.mode === "slot" ? (wide() ? slotWeek(t, d.bookings) : slotDay(t, d.bookings)) : nightWeek(t, d.bookings);
    return head("Bookings", `Book the guest room and the other things your house shares. ${SEES}`, admin ? `<button type="button" class="btn" data-a="panel" data-v="thing">Add something to book</button>` : "") + `<div class="tile"><div class="seg filter" role="group" aria-label="Thing to book">${d.things.map((x) => `<button type="button" data-a="thing" data-id="${esc(x.id)}"${x.id === t.id ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"'}>${esc(x.name)}</button>`).join("")}</div>${picker}</div>
      <section class="sec"><div class="sec-h"><h2>Coming up</h2><span class="sub">${d.bookings.length}</span></div>${d.bookings.length ? `<div class="tile list">${d.bookings.map((x) => `<div class="row"><span class="lead">${IC.book}</span><span class="g"><b>${esc((d.things.find((y) => y.id === x.bookable_id) || {}).name || "Removed")}</b><span class="sub">${esc(bookingWhen(x, d.things))} · ${esc(x.who || "A member")}${x.note ? " · " + esc(x.note) : ""}</span></span>${x.guest ? (admin ? `<a class="btn small" href="#/away/rooms">Free rooms</a>` : "") : x.user_id === ME.user.id || admin ? `<button type="button" class="btn small" data-a="cancelbk" data-id="${esc(x.id)}"${x.user_id === ME.user.id ? "" : ` data-other="${esc(x.who || "this member")}"`}>Cancel</button>` : ""}</div>`).join("")}</div>` : empty("Nothing booked", "Pick a time above.")}</section>
      ${admin ? `<section class="sec"><h2>Things to book</h2><div class="tile list">${d.things.map((x) => `<div class="row"><span class="g"><b>${esc(x.name)}</b><span class="sub">${x.mode === "night" ? "By the night" : x.slot_minutes === 60 ? "1-hour slots" : x.slot_minutes === 120 ? "2-hour slots" : `${x.slot_minutes}-minute slots`}</span></span><button type="button" class="btn small" data-a="delthing" data-id="${esc(x.id)}">Remove</button></div>`).join("")}</div></section>` : ""}`;
  }
  // Decisions: the open votes first, then the results. Every vote shows who voted.
  let DEC = null; const RULE = { more_yes: ["More yes than no", "It is approved when more people say yes than no. A tie is not approved."], no_no: ["Nobody says no", "It is approved when at least one person says yes and nobody says no."], unless: ["Approved unless someone objects", "It is approved unless somebody says no."] };
  const CHOICE = [["yes", "Yes"], ["no", "No"], ["none", "No opinion"]], STATE = { open: ["Open", ""], approved: ["Approved", " ok"], not_approved: ["Not approved", ""], withdrawn: ["Withdrawn", ""] };
  const fmtClose = (iso) => new Date(iso).toLocaleString(undefined, { timeZone: zone(), weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const dayOf = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: zone() });
  // The last minute of that day where the house is.
  function endOfDay(d) { const want = Date.parse(d + "T23:59:00Z"); let t = want; for (let i = 0; i < 2; i++) t += want - Date.parse(new Date(t).toLocaleString("sv", { timeZone: zone() }).replace(" ", "T") + "Z"); return new Date(t).toISOString(); }
  const myVote = (x) => (x.votes.find((v) => v.user_id === ME.user.id) || {}).choice, toVote = (d) => (d.may_vote ? d.decisions.filter((x) => x.state === "open" && !myVote(x)).reverse() : []);
  const tally = (x) => CHOICE.map(([k, l]) => `${x.votes.filter((v) => v.choice === k).length} ${l.toLowerCase()}`).join(" · ");
  const stateChip = (x) => `<span class="chip${STATE[x.state][1]}">${STATE[x.state][0]}</span>`;
  async function viewDecisions(arg) {
    const d = DEC = await api(`/api/h/${HID}/decisions`), add = panelBtn("decision", "Make a proposal");
    if (arg) { const x = d.decisions.find((y) => y.id === arg); if (!x) return empty("Not found", "That proposal is gone.", `<a class="btn small" href="#/decisions">Back</a>`);
      const open = x.state === "open", mine = x.author_id === ME.user.id, my = myVote(x);
      return `<p><a class="linkbtn" href="#/decisions">Back to the decisions</a></p><article class="tile"><div class="sec-h"><h1 class="h-dec">${esc(x.title)}</h1>${stateChip(x)}</div><span class="meta">${esc(x.author || "A member")} · ${esc(fmtWhen(x.created_at))}</span><p class="post-body">${esc(x.body)}</p>
          <span class="sub">${x.state === "withdrawn" ? `Withdrawn ${esc(fmtWhen(x.withdrawn_at))}.` : `${open ? "Open until" : "Closed"} ${esc(fmtClose(x.closes_at))}.`} ${esc(RULE[x.rule][0])}. ${esc(RULE[x.rule][1])}</span>
          ${mine && open ? `<div class="actions">${x.votes.length ? "" : `<button type="button" class="btn small" data-a="panel" data-v="decision" data-id="${esc(x.id)}">Edit</button>`}<button type="button" class="btn small" data-a="withdraw" data-id="${esc(x.id)}">Withdraw</button></div>` : ""}</article>
        ${open ? `<section class="sec"><h2>Your vote</h2><div class="tile">${d.may_vote ? `<div class="votes" role="group" aria-label="Your vote">${CHOICE.map(([k, l]) => `<button type="button" class="btn${my === k ? " primary" : ""}" data-a="vote" data-id="${esc(x.id)}" data-n="${Number(x.edits) || 0}" data-v="${k}" aria-pressed="${my === k}">${l}</button>`).join("")}</div><span class="sub">${my ? "You can change your vote until the end." : "Everyone in the house sees how you vote."}</span>` : `<span class="sub">Only the people who live in the house vote.</span>`}</div></section>` : ""}
        <section class="sec"><div class="sec-h"><h2>Votes</h2><span class="sub">${tally(x)}</span></div>${x.votes.length ? `<div class="tile list">${CHOICE.flatMap(([k, l]) => x.votes.filter((v) => v.choice === k).map((v) => `<div class="row"><span class="av" aria-hidden="true">${esc(initials(v.name, ""))}</span><span class="g"><b>${esc(v.name || "A member")}${v.user_id === ME.user.id ? " (you)" : ""}</b></span><span class="chip">${l}</span></div>`)).join("")}</div>` : empty("No votes yet", open ? "Votes show here with the names." : "Nobody voted.")}</section>`; }
    const row = (x) => `<a class="row" href="#/decisions/${esc(x.id)}"><span class="g"><b>${esc(x.title)}</b><span class="sub two-l"><span>${esc(x.author || "A member")} · ${x.state === "withdrawn" ? "withdrawn" : x.state === "open" ? "open until" : "closed"} ${esc(fmtDay(dayOf(x.state === "withdrawn" ? x.withdrawn_at : x.closes_at)))}</span><span>${tally(x)}</span></span></span>${x.state !== "open" ? stateChip(x) : d.may_vote && !myVote(x) ? `<span class="chip warn">Vote</span>` : stateChip(x)}<span class="chev">${IC.chev}</span></a>`;
    const open = d.decisions.filter((x) => x.state === "open").reverse(), done = d.decisions.filter((x) => x.state !== "open");
    return head("Decisions", `Propose something, and the house votes. Rule: ${esc(RULE[d.rule][0].toLowerCase())}. ${SEES}`, add) + `<section class="sec"><div class="sec-h"><h2>Open</h2><span class="sub">${open.length}</span></div>${open.length ? `<div class="tile list">${open.map(row).join("")}</div>` : empty("Nothing to vote on", done.length ? "A new proposal shows here." : "Make the first proposal, like a new sofa or quiet hours.")}</section>
      ${done.length ? `<section class="sec"><h2>Results</h2><div class="tile list">${done.map(row).join("")}</div></section>` : ""}`;
  }
  // Prices are in cents. A guest pays the host directly; the app only shows how, and who says that it is paid.
  const usd = (c) => "$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }), dollars = (c) => (c ? (c % 100 ? (c / 100).toFixed(2) : String(c / 100)) : "");
  const cents = (v) => { const s = String(v || "").replace(/[$,\s]/g, ""); if (!s) return null; if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) throw new Error("Write the price as a number, for example 40."); return Math.round(Number(s) * 100) || null; };
  const PAYAPP = { venmo: "Venmo", zelle: "Zelle", cashapp: "Cash App", paypal: "PayPal", other: "Other" }, priceField = (v, label = "Price for a night (optional)") => `<label class="f">${label}<input name="price" inputmode="decimal" autocomplete="off" maxlength="9" placeholder="$40" value="${v ? "$" + dollars(v) : ""}"></label>`;
  const paidBtn = (x) => (x.paid ? `<span class="chip ok">Paid</span><button type="button" class="btn small" data-a="paid" data-v="" data-id="${esc(x.id)}">Undo</button>` : `<button type="button" class="btn small" data-a="paid" data-v="1" data-id="${esc(x.id)}">Mark as paid</button>`);
  // Who's home: today, the next four weeks as one bar for each person, and the days that people marked. #/away/offer and #/away/rooms are its two other pages.
  let AWAY = null; const daySpan = (x) => (x.first_day === x.last_day ? fmtDay(x.first_day) : `${fmtDay(x.first_day)} to ${fmtDay(x.last_day)}`);
  const staySpan = (x) => `${fmtDay(x.first_night)} to ${fmtDay(x.leaves_on)}`, nightsN = (a, z) => Math.round((Date.parse(z) - Date.parse(a)) / 86400000), nights = (a, z) => plural(nightsN(a, z), "night"), backAway = `<p><a class="linkbtn" href="#/away">‹ Who's home</a></p>`;
  const guestsOf = (d, x) => (d.guests || []).filter((g) => g.away_id === x.id), linksOf = (d, x) => (d.links || []).filter((g) => g.away_id === x.id), asksOf = (d, x) => (d.asks || []).filter((g) => g.away_id === x.id);
  const roomChip = (d, x) => guestsOf(d, x).length ? `<span class="chip ok">Guest booked</span>` : linksOf(d, x).length ? `<span class="chip">Link sent</span>` : `<span class="chip ok">Room is free</span>`;
  async function viewAway(arg) {
    if (arg === "offer") return viewOffer(); if (arg === "rooms") return isAdmin() ? viewRooms() : empty("Not found", "That page isn't here.", `<a class="btn small" href="#/away">Back</a>`);
    const d = AWAY = await api(`/api/h/${HID}/away`), d0 = today(), list = d.away.filter((x) => x.last_day >= d0), people = H.members.filter((m) => !invOnly(m)), guests = (d.guests || []).filter((g) => g.leaves_on >= d0);
    const now = (m) => list.filter((x) => x.user_id === m.id && x.first_day <= d0).sort((a, b) => b.last_day.localeCompare(a.last_day))[0], gone = people.filter(now), home = people.filter((m) => !now(m)), days = [...Array(28)].map((_, i) => addDays(d0, i));
    const inRoom = (uid, k) => guests.find((g) => g.user_id === uid && g.first_night <= k && g.leaves_on > k);
    const person = (m) => { const x = now(m), g = inRoom(m.id, d0); return `<div class="row"><span class="av" aria-hidden="true">${esc(initials(m.name, m.email))}</span><span class="g"><b>${esc(nameOf(m))}${m.id === ME.user.id ? " (you)" : ""}</b><span class="sub">${x ? `Away until ${esc(fmtDay(x.last_day))}${g ? ` · ${esc(g.name || "A guest")} has the room` : x.note ? " · " + esc(x.note) : ""}` : "Home"}</span></span>${x && x.room_free ? (g ? `<span class="chip ok">Guest</span>` : roomChip(d, x)) : ""}</div>`; };
    const bar = (m) => { const mine = list.filter((x) => x.user_id === m.id), at = (k) => mine.filter((x) => x.first_day <= k && x.last_day >= k), gs = guests.filter((g) => g.user_id === m.id && g.first_night <= days[27]); return `<div class="aw-n">${esc(nameOf(m))}${gs.length ? `<span class="sub">${gs.some((g) => g.name) ? "Guest: " + esc(gs.map((g) => g.name || "a guest").join(", ")) : "A guest has the room"}</span>` : ""}</div><div class="aw-b" role="img" aria-label="${esc(nameOf(m))}: ${mine.filter((x) => x.first_day <= days[27]).map((x) => "away " + daySpan(x) + (x.room_free ? ", room offered" : "")).concat(gs.map((g) => `${g.name || "a guest"} ${staySpan(g)}`)).map(esc).join("; ") || "home"}">${days.map((k) => { const a = at(k); return `<i${inRoom(m.id, k) ? ` class="aw guest"` : a.length ? ` class="${a.some((x) => x.room_free && x.last_day > k) ? "aw free" : "aw"}"` : ""}></i>`; }).join("")}</div>`; };
    return head("Who's home", `${esc(H.house.name)}${sampleTag()} · Only the house and its staff see this.`, `<div class="actions">${isAdmin() ? `<a class="btn${d.may_mark ? "" : " primary"}" href="#/away/rooms">Free rooms</a>` : ""}${d.may_mark ? `<button type="button" class="btn" data-a="panel" data-v="away">Mark days away</button><a class="btn primary" href="#/away/offer" data-write>Offer my room</a>` : ""}</div>`) + `
      <section class="sec"><div class="sec-h"><h2>Today</h2><span class="sub">${home.length} home, ${gone.length} away</span></div>${people.length ? `<div class="tile list">${home.concat(gone).map(person).join("")}</div>` : empty("Nobody lives here yet", isAdmin() ? `Invite your housemates on the <a href="#/members">Members page</a>. They show here when they join.` : "People show here when they join.")}</section>
      ${(d.mine || []).length ? `<section class="sec"><div class="sec-h"><h2>Your friends' stays</h2><span class="sub">${d.mine.length}</span></div><div class="tile list">${d.mine.map(mineRow).join("")}</div>${d.mine.some((x) => x.state === "open") ? `<span class="sub">Send the link to your friend yourself. It works for one booking. The page says that you sent it, and it does not name the person whose room it is.</span>` : ""}</section>` : ""}
      ${people.length ? `<section class="sec"><h2>Next four weeks</h2><div class="tile"><div class="aw-grid"><div class="aw-n" aria-hidden="true"></div><div class="aw-w" aria-hidden="true">${[0, 7, 14, 21].map((i) => `<span>${esc(new Date(days[i] + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }))}</span>`).join("")}</div>${people.map(bar).join("")}</div><p class="sub aw-key"><span><i class="aw"></i> Away</span><span><i class="aw free"></i> Away, and the room is free</span><span><i class="aw guest"></i> A guest has the room</span></p></div></section>` : ""}
      ${guests.length ? `<section class="sec"><div class="sec-h"><h2>Guests</h2><span class="sub">${guests.length}</span></div><div class="tile list">${guests.map((g) => `<div class="row"><span class="av" aria-hidden="true">${esc(initials(g.name || "Guest"))}</span><span class="g"><b>${esc(g.name || "A guest")}</b><span class="sub">${esc(g.user_id === ME.user.id ? "Your room" : g.room)} · ${esc(staySpan(g))} · ${nights(g.first_night, g.leaves_on)}</span></span><span class="chip ok">Guest</span></div>`).join("")}</div></section>` : ""}
      ${people.length || list.length ? `<section class="sec"><div class="sec-h"><h2>Days away</h2><span class="sub">${list.length}</span></div>${list.length ? `<div class="tile list">${list.map((x) => `<div class="row r-row"><span class="g"><b>${esc(x.who || "A member")}</b><span class="sub">${esc(daySpan(x))}${x.note ? " · " + esc(x.note) : ""}</span></span>${x.room_free ? roomChip(d, x) : ""}${x.user_id === ME.user.id && d.may_mark ? `<span class="actions">${x.room_free ? `<a class="btn small" href="#/away/offer">My room</a>` : `<button type="button" class="btn small" data-a="panel" data-v="away" data-id="${esc(x.id)}">Edit</button><button type="button" class="btn small" data-a="delaway" data-id="${esc(x.id)}">Remove</button>`}</span>` : d.may_mark && x.room_free && nightsLeft(d, x) ? `<button type="button" class="btn small" data-a="panel" data-v="askroom" data-id="${esc(x.id)}">Ask for a friend's stay</button>` : ""}</div>`).join("")}</div>` : empty("Everyone is home", d.may_mark ? "Going away? Mark your days, and the house sees them here." : "Days away show here.")}</section>` : ""}`;
  }
  // The housemate's page: offer the room for some periods, and the list of what was offered.
  const period = (a = "", z = "") => `<div class="r-per" data-per><label class="f">First night<input type="date" name="a" required min="${today()}" value="${a}"></label><label class="f">Leaves on<input type="date" name="z" required min="${addDays(today(), 1)}" value="${z}"></label><button type="button" class="btn small" data-a="lessper">Remove</button></div>`;
  const askRow = (x) => `<div class="row r-row"><span class="lead">${IC.away}</span><span class="g"><b>${x.from ? `${esc(x.from)} asks: can ${esc(x.friend)} have your room?` : `Can ${esc(x.friend)} have your room?`}</b><span class="sub">${esc(staySpan(x))} · ${nights(x.first_night, x.leaves_on)}</span>${x.about ? `<span class="sub">About ${esc(x.friend)}:</span><span class="r-about">${esc(x.about)}</span>` : ""}</span><span class="actions"><button type="button" class="btn small" data-a="answer" data-v="1" data-id="${esc(x.id)}">Yes</button><button type="button" class="btn small" data-a="answer" data-v="" data-id="${esc(x.id)}">No</button></span></div>`;
  // Nights of a period that no guest has. For another person's room: a question. For the own room: a link, with nobody else to ask.
  const nightsLeft = (d, x) => nightsN(x.first_day, x.last_day) - guestsOf(d, x).reduce((n, g) => n + nightsN(g.first_night, g.leaves_on), 0) > 0 && x.last_day > today();
  const stayDates = (x) => { const d0 = today(), a = x.first_day > d0 ? x.first_day : d0, m = addDays(a, 30), z = x.last_day < m ? x.last_day : m; return `<div class="st-two"><label class="f">First night<input type="date" name="a" required min="${a}" max="${addDays(x.last_day, -1)}" value="${a}"></label><label class="f">Leaves on<input type="date" name="z" required min="${addDays(a, 1)}" max="${x.last_day}" value="${z}"></label></div><span class="sub">Free ${esc(daySpan(x))}. A stay is 30 nights at most.</span>`; };
  const friendField = () => field("Friend's name", "friend", "", 'maxlength="80" autocomplete="off" placeholder="Quinn"'), linkBtns = (x) => `${x.url ? `<button type="button" class="btn small" data-a="copylink" data-v="${esc(x.url)}">Copy link</button>` : ""}<button type="button" class="btn small" data-a="stoplink" data-id="${esc(x.id)}">Stop</button>`;
  const MINE = { taken: "Room not free any more", asked: "Waits for the answer", open: "Yes", declined: "Not this time", stopped: "Stopped", ended: "Ended, not used", cancelled: "Cancelled" };
  const mineRow = (x) => `<div class="row r-row"><span class="g"><b>${esc(x.friend)}</b><span class="sub">${esc(x.room)} · ${esc(staySpan(x))} · ${nights(x.first_night, x.leaves_on)}${x.state === "open" ? ` · the link ends ${esc(when(x.ends_at))}` : x.state === "asked" ? ` · until ${esc(when(x.ends_at))}` : ""}</span>${x.about ? `<span class="r-about">${esc(x.about)}</span>` : ""}</span><span class="chip${x.state === "open" ? " ok" : ""}">${MINE[x.state]}</span>${["open", "asked", "taken"].includes(x.state) ? `<span class="actions">${linkBtns(x)}</span>` : ""}</div>`;
  let OF = null; // the link that was made a moment ago
  async function viewOffer() {
    const [d, pay] = await Promise.all([api(`/api/h/${HID}/away`), api(`/api/h/${HID}/pay`)]), owed = (d.guests || []).filter((g) => g.user_id === ME.user.id && g.price).sort((a, b) => b.first_night.localeCompare(a.first_night)); AWAY = d; const mine = d.away.filter((x) => x.user_id === ME.user.id && x.room_free && x.last_day >= today()); if (!d.may_mark) return empty("Not found", "Only the people who live in the house can offer their room.", `<a class="btn small" href="#/away">Back</a>`);
    const row = (x) => { const g = guestsOf(d, x), l = linksOf(d, x), a = asksOf(d, x); return `<div class="row r-row"><span class="g"><b>${esc(daySpan(x))}</b><span class="sub">${[nights(x.first_day, x.last_day), ...(g.length ? g.map((y) => `${y.name}, ${staySpan(y)}`) : l.length ? [l.length === 1 ? "One link is open" : `${l.length} links are open`] : a.length ? ["A question waits for you"] : [x.ask_first ? "Ask me first" : "The manager can book it"]), ...(x.price ? [`${usd(x.price)} a night`] : [])].map(esc).join(" · ")}</span></span>${roomChip(d, x)}<span class="actions">${nightsLeft(d, x) ? `<button type="button" class="btn small" data-a="panel" data-v="ownlink" data-id="${esc(x.id)}">Make a link</button>` : ""}${g.length ? "" : `<button type="button" class="btn small" data-a="takeback" data-id="${esc(x.id)}" data-n="${l.length + a.length}">Take back</button>`}</span></div>`; };
    const sent = (d.links || []).filter((x) => x.id), made = OF && sent.find((x) => x.id === OF && x.url), linkRow = (x) => `<div class="row r-row"><span class="g"><b>${esc(x.friend)}</b><span class="sub">${[staySpan(x), nights(x.first_night, x.leaves_on), x.from ? `${x.from} sends it` : "", x.taken ? "room not free any more" : `ends ${when(x.ends_at)}`].filter(Boolean).map(esc).join(" · ")}</span>${x.about ? `<span class="r-about">${esc(x.about)}</span>` : ""}</span><span class="actions">${linkBtns(x)}</span></div>`;
    return `${backAway}${head("Offer my room", `${esc(H.house.name)}${sampleTag()} · Say when your room is free for a guest of the house. Guests come by invitation only.`)}${made ? `<section class="tile r-made" role="status"><div class="sec-h"><h2>The link is ready</h2><span class="chip ok">Open</span></div><span class="sub">${esc(made.friend)} · ${esc(staySpan(made))} · ${nights(made.first_night, made.leaves_on)}</span><p class="n-link">${esc(bare(made.url))}</p><div class="actions"><button type="button" class="btn" data-a="copylink" data-v="${esc(made.url)}">Copy link</button></div><span class="sub">Send it to ${esc(made.friend)} yourself. It works for one booking and ends ${esc(when(made.ends_at))}. The page says that ${esc(ME.user.name || "you")} sent it.</span></section>` : ""}<div class="n-edit offer"><form data-f="offer" class="form tile"><h2>When is your room free?</h2><div data-pers class="r-pers">${period()}</div><div class="actions"><button type="button" class="btn small" data-a="moreper">Add a period</button></div>
      <label class="f">Note for the guest (optional)<textarea name="guest_note" maxlength="500" rows="3" placeholder="Clean sheets are in the closet."></textarea><span class="sub">The guest reads it on the invitation. The page shows your name only when you send the link yourself.</span></label>
      ${SIDE !== "my" && !SAMPLE ? `<span class="sub">To ask a price for a night, sign in on my. and offer it there.</span>` : pay.way ? priceField("") + `<span class="sub">Empty means free. Your guest pays you directly${pay.way.app === "other" ? "" : `, with ${esc(PAYAPP[pay.way.app])}`}. Only you, the owner and the admins see the price in the app.</span>` : `<span class="sub">This room is free of charge. To ask a price for a night, first say <a href="#/settings/pay">how you get paid</a>.</span>`}
      <fieldset class="n-pub"><legend class="lab">When the owner or an admin has a guest</legend>${[["", "The manager can book it", "The people who run the house can send a guest a link for these nights. You get a note."], ["1", "Ask me first", "They ask you before a link goes out."]].map(([v, l, s]) => `<label class="n-opt"><input type="radio" name="ask" value="${v}"${v ? "" : " checked"}><span><b>${l}</b><span class="sub">${s}</span></span></label>`).join("")}</fieldset>
      <span class="sub">A housemate with a friend always asks you first. Only you say yes or no.</span>
      <span class="sub">Who's home also shows you as away on these days.</span><div class="actions"><button class="btn primary">Offer my room</button><a class="btn" href="#/away">Cancel</a></div></form>
      <div class="n-col">${d.asks.length ? `<section class="sec"><h2>Needs your answer</h2><div class="tile list">${d.asks.map(askRow).join("")}</div></section>` : ""}<section class="sec"><div class="sec-h"><h2>My room</h2><span class="sub">${plural(mine.length, "period")}</span></div>${mine.length ? `<div class="tile list">${mine.map(row).join("")}</div>` : empty("Not offered yet", "Your periods show here.")}<span class="sub">You can take back a period at any time until a guest books it. After that, ask the people who run the house.</span></section>${sent.length ? `<section class="sec"><div class="sec-h"><h2>Links for my room</h2><span class="sub">${sent.length}</span></div><div class="tile list">${sent.map(linkRow).join("")}</div></section>` : ""}${owed.length ? `<section class="sec"><h2>Payments from guests</h2><div class="tile list">${owed.map((g) => `<div class="row r-row"><span class="g"><b>${esc(g.name || "A guest")}</b><span class="sub">${esc(staySpan(g))} · ${usd(g.price)} a night · ${usd(g.total)} in total</span></span><span class="actions">${paidBtn(g)}</span></div>`).join("")}</div><span class="sub">Tap Mark as paid when the money is there. The app moves no money.</span></section>` : ""}</div></div>`;
  }
  // The manager's page: which rooms are free on all the nights, a link for one room and one friend, and the lists of links.
  let RF = { a: "", z: "", free: null, room: "", made: null };
  const STAY = { open: "Open", asked: "Waits for the housemate", booked: "Booked", declined: "Housemate said no", stopped: "Stopped", cancelled: "Cancelled", ended: "Ended, not used", taken: "Room not free any more" }, priceLine = (x, n) => (x.price ? `${usd(x.price)} a night, ${usd(x.price * n)} in total` : "Free"), roomName = (x) => (x.kind === "room" ? `${x.who}'s room` : x.who), when = (iso) => new Date(iso).toLocaleString(undefined, { timeZone: zone(), weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  async function viewRooms() {
    const d0 = today(); let err = ""; if (RF.a && RF.z) { try { RF.free = await api(`/api/h/${HID}/stays/free?from=${encodeURIComponent(RF.a)}&to=${encodeURIComponent(RF.z)}`); } catch (e) { if (e.status !== 400) throw e; RF.free = null; err = e.message; } }
    const { stays } = await api(`/api/h/${HID}/stays`), f = RF.free, open = stays.filter((x) => x.state === "open" || x.state === "asked" || x.state === "taken"), guests = stays.filter((x) => x.state === "booked" && x.leaves_on >= d0), past = stays.filter((x) => !open.includes(x) && !guests.includes(x)), made = RF.made && stays.find((x) => x.id === RF.made);
    if (f && !f.free.some((x) => x.id === RF.room)) RF.room = f.free.length ? f.free[0].id : ""; const pick = f && f.free.find((x) => x.id === RF.room);
    const WHY = { guest: "A guest has the room on some of these nights.", part: (x) => `Offered only ${daySpan(x)}.`, not_offered: (x) => `Away ${daySpan(x)}, but the room is not offered.`, booked: "Booked on some of these nights." }, why = (x) => (typeof WHY[x.why] === "string" ? WHY[x.why] : WHY[x.why](x));
    const money = (x) => (x.price ? [`${usd(x.total)}, ${x.paid ? "paid" : "not paid yet"}`] : []);
    const line = (x, more, btn) => `<div class="row r-row"><span class="av" aria-hidden="true">${esc(initials(x.guest_name || x.friend))}</span><span class="g"><b>${esc(x.guest_name || x.friend)}</b><span class="sub">${[x.room, staySpan(x), x.via && x.via !== "run" ? `sent by ${x.maker || "a housemate"}` : "", ...more].filter(Boolean).map(esc).join(" · ")}</span></span>${btn}</div>`;
    return `${backAway}${head("Free rooms", `${esc(H.house.name)}${sampleTag()} · A room is booked by invitation only. There is no public list.`)}
      ${made ? `<section class="tile r-made" role="status"><div class="sec-h"><h2>${made.state === "open" ? "The link is ready" : "We asked the housemate"}</h2><span class="chip${made.state === "open" ? " ok" : ""}">${esc(STAY[made.state])}</span></div><span class="sub">${esc(made.friend)} · ${esc(made.room)} · ${esc(staySpan(made))} · ${nights(made.first_night, made.leaves_on)}${made.price ? ` · ${usd(made.total)} in total` : ""}</span>${made.url ? `<p class="n-link">${esc(bare(made.url))}</p><div class="actions"><button type="button" class="btn primary" data-a="copylink" data-v="${esc(made.url)}">Copy link</button>${SAMPLE ? `<a class="btn" href="${esc(made.url)}" target="_blank" rel="noopener">See the friend's page</a>` : ""}</div><span class="sub">Send it to ${esc(made.friend)} yourself. It works for one booking and ends ${esc(when(made.ends_at))}. The page shows the house name, the room, the nights, the note and the house rules. It does not show who lives here.</span>` : made.state === "asked" ? `<span class="sub">This person wants to say yes first. After the yes, the link is on the list below, and you get a note.</span>` : ""}</section>` : ""}
      <div class="n-edit"><div class="n-col"><form data-f="freedates" class="form tile"><h2>When does your friend stay?</h2><div class="r-per"><label class="f">First night<input type="date" name="a" required min="${d0}" value="${esc(RF.a)}"></label><label class="f">Leaves on<input type="date" name="z" required min="${addDays(d0, 1)}" value="${esc(RF.z)}"></label><button class="btn">Show free rooms</button></div>${err ? `<p class="err" role="alert">${esc(err)}</p>` : ""}</form>
        ${f ? `<section class="sec"><div class="sec-h"><h2>Free on ${f.nights === 1 ? "that night" : f.nights === 2 ? "both nights" : `all ${f.nights} nights`}</h2><span class="sub">${plural(f.free.length, "room")}</span></div>${f.free.length ? `<div class="r-opts">${f.free.map((x) => `<label class="n-opt r-opt"><input type="radio" name="room" form="staylink" value="${esc(x.id)}" data-room="${esc(roomName(x))}" data-price="${esc(priceLine(x, f.nights))}"${x.id === RF.room ? " checked" : ""}><span><b>${esc(roomName(x))}</b><span class="sub">${x.kind === "room" ? `Offered ${esc(daySpan(x))}.${x.ask_first ? " Ask first: the link comes after the yes." : ""}` : "Shared by the house. No booking on these nights."}${x.price ? ` ${usd(x.price)} a night.` : ""}</span></span></label>`).join("")}</div>` : empty("No room is free", "Try other nights.")}</section>
        ${f.not.length ? `<section class="sec"><h2>Not free</h2><div class="tile list">${f.not.map((x) => `<div class="row"><span class="g"><b>${esc(roomName(x))}</b><span class="sub">${esc(why(x))}</span></span></div>`).join("")}</div><span class="sub">A room is free only when its housemate offers it.</span></section>` : ""}` : ""}</div>
        ${f && f.free.length ? `<form data-f="staylink" id="staylink" class="form tile" novalidate><div class="sec-h"><h2>The invitation</h2><span class="sub">One room, one stay</span></div>${friendField()}<span class="sub">The owner and the admins see this name. A housemate who said "Ask me first" sees it too.</span><dl class="st-l"><div class="st-f"><dt>Room</dt><dd data-pick>${esc(roomName(pick))}</dd></div><div class="st-f"><dt>Nights</dt><dd>${esc(fmtDay(RF.a))} to ${esc(fmtDay(RF.z))}</dd></div><div class="st-f"><dt>Price</dt><dd data-price>${priceLine(pick, f.nights)}</dd></div><div class="st-f"><dt>Link ends</dt><dd>After 7 days, or on the arrival day</dd></div></dl><div class="actions"><button class="btn primary">Make a link</button></div><span class="sub">You send the link yourself. It holds nothing until your friend books.</span></form>` : ""}</div>
      ${guests.length ? `<section class="sec"><div class="sec-h"><h2>Guests</h2><span class="sub">${guests.length}</span></div><div class="tile list">${guests.map((x) => line(x, [nights(x.first_night, x.leaves_on), x.guest_email, ...money(x)], `<span class="actions">${x.house_room && x.price ? paidBtn(x) : ""}<button type="button" class="btn small" data-a="cancelstay" data-id="${esc(x.id)}">Cancel the stay</button></span>`)).join("")}</div></section>` : ""}
      <section class="sec"><div class="sec-h"><h2>Open links</h2><span class="sub">${open.length}</span></div>${open.length ? `<div class="tile list">${open.map((x) => line(x, [x.state === "taken" ? STAY.taken : `${x.state === "asked" ? STAY.asked + ", until" : "ends"} ${when(x.ends_at)}`], `<span class="actions">${x.url ? `<button type="button" class="btn small" data-a="copylink" data-v="${esc(x.url)}">Copy link</button>` : ""}<button type="button" class="btn small" data-a="stoplink" data-id="${esc(x.id)}">Stop</button></span>`)).join("")}</div>` : empty("No open links", "Pick the dates above to make one. It shows here until your friend books.")}</section>
      ${past.length ? `<section class="sec"><h2>Past links</h2><div class="tile list">${past.map((x) => line(x, x.state === "booked" ? (x.price && !x.paid ? [usd(x.total)] : money(x)) : [], `<span class="actions">${x.state === "booked" && x.house_room && x.price ? paidBtn(x) : ""}${x.state === "booked" && x.price && !x.paid ? `<span class="chip warn">Not paid</span>` : ""}<span class="chip">${esc(x.state === "booked" ? "Stayed" : STAY[x.state])}</span></span>`)).join("")}</div><span class="sub">We delete a guest's name and email 30 days after the stay.</span></section>` : ""}`;
  }
  // The shopping list. One tap on a basic puts it on the list; "Got it" takes a thing off and says who bought it.
  let SHOP = null;
  async function viewShopping() {
    const d = SHOP = await api(`/api/h/${HID}/shopping`), open = d.items.filter((x) => !x.bought_at), got = d.items.filter((x) => x.bought_at), on = new Set(open.map((x) => x.name.toLowerCase())), may = (who) => who === ME.user.id || isAdmin();
    return head("Shopping list", `No prices, only what to buy. ${SEES}`) + `<form data-f="buy" class="row-form tile"><label class="f grow">Add something<input name="name" maxlength="120" required placeholder="Dish soap" autocomplete="off"></label><button class="btn">Add</button></form>
      <section class="sec"><div class="sec-h"><h2>To buy</h2><span class="sub">${open.length}</span></div>${open.length ? `<div class="tile list">${open.map((x) => `<div class="row"><span class="g"><b>${esc(x.name)}</b><span class="sub">Asked by ${esc(x.asker || "a member")} · ${esc(fmtWhen(x.created_at))}</span></span><span class="actions">${may(x.asked_by) ? `<button type="button" class="btn small" data-a="delbuy" data-id="${esc(x.id)}">Remove</button>` : ""}<button type="button" class="btn small" data-a="got" data-id="${esc(x.id)}" data-v="1">Got it</button></span></div>`).join("")}</div>` : empty("Nothing to buy", d.basics.length ? "Add something, or tap a basic that runs low." : "Add the first thing above.")}</section>
      <section class="sec"><div class="sec-h"><h2>Basics</h2><button type="button" class="linkbtn" data-a="panel" data-v="basics">${d.basics.length ? "Change the basics" : "Add basics"}</button></div><div class="tile">${d.basics.length ? `<div class="basics">${d.basics.map((x) => { const is = on.has(x.name.toLowerCase()); return `<button type="button" class="btn small" data-a="need" data-id="${esc(x.id)}"${is ? " disabled" : ""}>${esc(x.name)}${is ? '<span class="sub">on the list</span>' : ""}</button>`; }).join("")}</div><p class="sub">Tap one when it runs low. It goes on the list.</p>` : `<p class="sub">Add the things that the house always buys, like coffee or trash bags. Then one tap puts them on the list.</p>`}</div></section>
      ${got.length ? `<section class="sec"><h2>Bought · last 14 days</h2><div class="tile list">${got.map((x) => `<div class="row"><span class="lead">✓</span><span class="g"><b>${esc(x.name)}</b><span class="sub">${esc(x.buyer || "A member")} got it · ${esc(fmtWhen(x.bought_at))}</span></span>${may(x.bought_by) ? `<button type="button" class="btn small" data-a="got" data-id="${esc(x.id)}" data-v="0">Put back</button>` : ""}</div>`).join("")}</div></section>` : ""}`;
  }
  // House news: the list, one story, the form (new or edit) and the public page. ST: the story in the form, with the photo that this device made smaller.
  let ST = null; const NEWS_TOP = 1600, NEWS_MAX = 400000;
  const storyDay = (iso) => new Date(iso).toLocaleDateString(undefined, { timeZone: zone(), weekday: "short", month: "short", day: "numeric" });
  const photoSrc = (x) => (SAMPLE ? x.photo : `/api/h/${HID}/news/${encodeURIComponent(x.id)}/photo?v=${encodeURIComponent(x.photo)}`);
  const storyPic = (x) => (x.photo ? `<img class="n-pic" src="${esc(photoSrc(x))}" alt="Photo for: ${esc(x.headline)}" loading="lazy">` : "");
  const storyMeta = (x) => `<span class="meta">${esc(x.name)} · ${esc(storyDay(x.created_at))}</span>`;
  const storyCard = (x) => `<a class="tile n-card" href="#/news/${esc(x.id)}">${storyPic(x)}<span class="t"><b>${esc(x.headline)}</b><span class="sub n-two">${esc(x.body)}</span>${storyMeta(x)}</span></a>`;
  const whoReads = (page) => `<span class="sub n-who">${IC.eye}<span>Who can read this: ${page ? "our house, and anyone with the link to the public page. There, only stories whose writers said yes." : "only our house. The public page is off."}</span></span>`;
  const backNews = (to = "#/news", l = "House news") => `<p class="back"><a class="linkbtn" href="${to}">‹ ${l}</a></p>`;
  async function viewNews(arg) {
    const see = SIDE === "app" && !looks();
    if (arg === "add" || arg.endsWith("-edit")) { const old = arg === "add" ? null : (await api(`/api/h/${HID}/news/${encodeURIComponent(arg.slice(0, -5))}`)).story; if (looks() || (old && old.author_id !== ME.user.id)) return empty("Not found", "Only the person who wrote a story can change it.", `<a class="btn small" href="#/news">Back</a>`); return storyForm(old); }
    if (arg && arg !== "page") { const { story: x } = await api(`/api/h/${HID}/news/${encodeURIComponent(arg)}`), mine = x.author_id === ME.user.id, may = mine || isAdmin();
      return `${backNews()}<article class="tile n-full">${storyPic(x)}<div class="t"><h1 class="h-dec">${esc(x.headline)}</h1>${storyMeta(x)}<p class="post-body">${esc(x.body)}</p><span class="sub">${x.account && x.account !== x.name ? `Written by ${esc(x.account)}. ` : ""}${x.public_ok ? "The writer said yes to the public page." : "Only people in the house read it."}</span>
        ${may ? `<div class="actions">${mine ? `<a class="btn small" href="#/news/${esc(x.id)}-edit">Edit</a>` : ""}${x.photo ? `<button type="button" class="btn small" data-a="delphoto" data-id="${esc(x.id)}">Take the photo down</button>` : ""}<button type="button" class="btn small" data-a="delstory" data-id="${esc(x.id)}">Take the story down</button></div>` : ""}</div></article>`; }
    const d = await api(`/api/h/${HID}/news`), l = d.stories;
    if (arg === "page") return see ? publicPage(d) : empty("Not found", "That page isn't here.", `<a class="btn small" href="#/news">Back</a>`);
    const top = l[0];
    return head("House news", `${esc(H.house.name)}${sampleTag()} · ${plural(l.length, "story", "stories")}`, `<div class="actions">${see ? `<a class="btn" href="#/news/page">Public page</a>` : ""}<a class="btn primary" href="#/news/add" data-write>Add a story</a></div>`) + whoReads(d.page) + (top ? `<a class="tile n-top${top.photo ? "" : " bare"}" href="#/news/${esc(top.id)}">${storyPic(top)}<span class="t">${storyMeta(top)}<span class="n-h">${esc(top.headline)}</span><span class="n-b">${esc(top.body)}${top.body.length === 240 ? "…" : ""}</span><b class="n-go">Read the story ${IC.chev}</b></span></a>` : empty("No stories yet", "Add the first one. A headline, a photo and a few lines are enough.")) +
      (l.length > 1 ? `<section class="sec"><div class="sec-h"><h2>More stories</h2><span class="sub">Newest first</span></div><div class="n-grid">${l.slice(1).map(storyCard).join("")}</div></section>` : "");
  }
  const showCard = () => { const f = $("form[data-f=story]", app); if (!f) return ""; const d = new FormData(f); return `<div class="tile n-card">${ST.src ? `<img class="n-pic" src="${esc(ST.src)}" alt="Your photo">` : ""}<span class="t"><b>${esc(String(d.get("headline")).trim() || "Headline")}</b><span class="sub n-two">${esc(String(d.get("body")).trim() || "A few lines")}</span><span class="meta">${esc(String(d.get("name")).trim() || "Name")} · ${ST.old ? esc(storyDay(ST.old.created_at)) : "today"}</span></span></div>`; };
  const photoField = () => `<div class="n-ph">${ST.src ? `<img class="n-pic" src="${esc(ST.src)}" alt="Your photo">` : ""}<label class="btn small">${ST.src ? "Change photo" : "Add a photo"}<input type="file" accept="image/jpeg,image/png,image/webp" data-story-photo class="vh"></label>${ST.src ? `<button type="button" class="btn small" data-a="nophoto">Remove</button>` : ""}<span class="sub">One photo for each story. Place and camera details are removed before it leaves your device.</span></div>`;
  function storyForm(old) {
    ST = { old, photo: undefined, src: old && old.photo ? photoSrc(old) : "" }; setTimeout(() => { const b = $("[data-show]", app); if (b) b.innerHTML = showCard(); });
    return `${old ? backNews("#/news/" + esc(old.id), "Back to the story") : backNews()}${head(old ? "Change the story" : "Add a story", `Everyone in ${esc(H.house.name)} can read it when you save it.`)}<div class="n-edit"><form data-f="story" class="form tile">${field("Headline", "headline", old ? old.headline : "", 'maxlength="120" required placeholder="The hallway piano is in tune" autocomplete="off"')}
      <div class="f"><span>Photo (optional)</span><div data-ph>${photoField()}</div></div><label class="f">Story<textarea name="body" maxlength="2000" rows="6" required>${esc(old ? old.body : "")}</textarea><span class="sub">A few lines are enough.</span></label>
      <label class="f">Name as shown<input name="name" maxlength="80" required value="${esc(old ? old.name : ME.user.name)}"><span class="sub">The story shows this name and the date. In the house, people also see your own name. The public page never shows it.</span></label>
      <fieldset class="n-pub"><legend class="lab">OK to make public?</legend>${[["", "No", "Only people in the house read it."], ["1", "Yes", "If the house turns on its public page, this story shows there, with its photo."]].map(([v, l, s]) => `<label class="n-opt"><input type="radio" name="public_ok" value="${v}"${(old && old.public_ok ? "1" : "") === v ? " checked" : ""}><span><b>${l}</b><span class="sub">${s}</span></span></label>`).join("")}</fieldset>
      <div class="actions"><button class="btn primary">Save the story</button><a class="btn" href="#/news${old ? "/" + esc(old.id) : ""}">Cancel</a></div></form>
      <section class="sec"><div class="sec-h"><h2>How it shows</h2><span class="sub">In House news</span></div><div data-show></div></section></div>`;
  }
  function publicPage(d) {
    const yes = d.stories.filter((x) => x.public_ok), rest = d.stories.length - yes.length, on = !!d.page, own = (H.staff.find((x) => x.id === ME.user.id) || {}).kw_role === "owner";
    const pub = (x, i) => `<div class="np-s${i ? "" : " first"}">${storyPic(x)}<p class="meta">${esc(x.name)} · ${esc(new Date(x.created_at).toLocaleDateString("en-US", { timeZone: zone(), weekday: "short", month: "short", day: "numeric", year: "numeric" }))}</p><h2>${esc(x.headline)}</h2><p class="post-body">${esc(x.body)}</p></div>`;
    return `${backNews()}${head("Public page", `A web page for ${esc(H.house.name)} that anyone with the link can read. ${on ? "It is on." : "It is off until the owner turns it on."}`)}<div class="n-edit two"><div class="n-col"><div class="tile"><div class="sec-h"><div><b>The public page is ${on ? "on" : "off"}</b><span class="sub">${on ? "Anyone with this link can read it. Search engines are told to leave it out." : "Nobody outside the house can read House news."}</span></div><span class="chip${on ? " ok" : ""}">${on ? "On" : "Off"}</span></div>
        ${on ? `<p class="n-link"><a href="${esc(d.page)}" target="_blank" rel="noopener">${esc(bare(d.page))}</a></p>` : ""}<div class="actions">${own ? (on ? `<button type="button" class="btn" data-a="copylink" data-v="${esc(d.page)}">Copy the link</button><button type="button" class="btn" data-a="pageoff">Turn off the public page</button>` : `<button type="button" class="btn primary" data-a="pageon">Turn on the public page</button>`) : `<span class="sub">Only the house owner can turn it on or off.</span>`}</div>${own ? `<span class="sub">You can turn it off at any time. Then the link stops working, and the next time there is a new link.</span>` : ""}</div>
        <section class="sec"><div class="sec-h"><h2>Stories on the public page</h2><span class="sub">${yes.length} of ${d.stories.length}</span></div>${d.stories.length ? `<div class="tile list">${d.stories.map((x) => `<a class="row" href="#/news/${esc(x.id)}">${x.photo ? `<img class="n-pic n-th" src="${esc(photoSrc(x))}" alt="">` : ""}<span class="g"><b>${esc(x.headline)}</b><span class="sub">${esc(x.name)} · ${esc(storyDay(x.created_at))}</span></span><span class="chip${x.public_ok ? " ok" : ""}">${x.public_ok ? (on ? "Shows" : "Will show") : "Writer said no"}</span></a>`).join("")}</div>` : empty("No stories yet", "Stories show here when people add them.")}<span class="sub">A story shows only if its writer said yes. The writer can change that on the story. When a writer leaves the house, their stories leave this page.</span></section></div>
      <section class="sec"><div class="sec-h"><h2>What strangers see</h2><span class="sub">This page, and nothing more</span></div><div class="tile np in"><header><h1>${esc(H.house.name)}</h1><p class="sub">News from our house</p></header>${yes.length ? `<div class="np-l">${yes.slice(0, 60).map(pub).join("")}</div>` : `<p class="sub">No stories yet.</p>`}<p class="np-by">Made with Keeps Community</p></div><span class="sub">Not on this page: ${rest ? `the ${rest === 1 ? "other story" : rest + " other stories"}, ` : ""}the street address, rooms, the member list and everything else in the app.</span></section></div>`;
  }
  // Made smaller here and drawn again, so that no place or camera data of the file is sent. The server takes such parts out once more.
  async function storyPhoto(file) {
    try {
      const img = await createImageBitmap(file); let k = Math.min(1, NEWS_TOP / Math.max(img.width, img.height)), data = "";
      for (let q = 0.85; ; ) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); data = c.toDataURL("image/jpeg", q); if (data.length <= NEWS_MAX) break; if (q > 0.6) q -= 0.1; else k *= 0.8; }
      ST.photo = data; ST.src = data; $("[data-ph]", app).innerHTML = photoField(); $("[data-show]", app).innerHTML = showCard();
    } catch { toast("That photo didn't open. Try another one."); }
  }
  function takenMap(t, bookings) { const m = new Map(); bookings.filter((b) => b.bookable_id === t.id).forEach((b) => { for (let x = Date.parse(b.start_at + ":00Z"); x < Date.parse(b.end_at + ":00Z"); x += t.slot_minutes * 60000) m.set(new Date(x).toISOString().slice(0, 16), b); }); return m; }
  const nowSlot = () => new Date().toLocaleString("sv", { timeZone: zone() }).slice(0, 16).replace(" ", "T");
  function slotTimes(t) { const out = []; for (let m = 6 * 60; m < 23 * 60; m += t.slot_minutes) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`); return out; }
  function pickSummary(t) { if (!BK.pick.length) return ""; const p = [...BK.pick].sort(), a = fmtSlot(p[0]), e = fmtSlot(new Date(Date.parse(p[p.length - 1] + ":00Z") + t.slot_minutes * 60000).toISOString().slice(0, 16)); return `${a.day}, ${a.time} to ${e.time}`; }
  const bookBar = (t) => `<p class="sub" data-write>Pick one slot, or several in a row. Crossed-out times are booked.</p><form data-f="book" class="inline bookbar${BK.pick.length ? " live" : ""}">${BK.pick.length ? `<span class="pick" role="status"><b>${esc(t.name)}</b> ${esc(pickSummary(t))}</span>` : ""}<input name="note" maxlength="200" placeholder="Note (optional)" aria-label="Note"><button class="btn primary"${BK.pick.length ? "" : " disabled"}>Book</button></form>`;
  function slotWeek(t, bookings) {
    const taken = takenMap(t, bookings), start = addDays(today(), BK.week * 7), days = [...Array(7)].map((_, i) => addDays(start, i)), now = nowSlot();
    return `<div class="weeknav"><button type="button" class="sq" data-a="week" data-v="-1" aria-label="Earlier week"${BK.week <= 0 ? " disabled" : ""}>‹</button><span class="sub">${esc(fmtDay(days[0]))} to ${esc(fmtDay(days[6]))}</span><button type="button" class="sq" data-a="week" data-v="1" aria-label="Later week">›</button></div>
      <div class="wgrid" role="grid" aria-label="${esc(t.name)} this week"><div class="wh"></div>${days.map((d) => `<div class="wh" role="columnheader">${esc(fmtDay(d))}</div>`).join("")}
      ${slotTimes(t).map((tm) => `<div class="wt">${esc(fmtSlot("2000-01-01T" + tm).time)}</div>${days.map((d) => { const s = `${d}T${tm}`, b = taken.get(s);
        return b ? `<div class="wc taken${b.user_id === ME.user.id ? " mine" : ""}" title="${esc(b.who || "")}">${esc(b.who || "Booked")}</div>` : `<button type="button" class="wc" data-a="slot" data-v="${s}" aria-pressed="${BK.pick.includes(s)}" aria-label="${esc(fmtDay(d))} ${esc(fmtSlot(s).time)}"${s < now ? " disabled" : ""}></button>`; }).join("")}`).join("")}</div>${bookBar(t)}`;
  }
  function slotDay(t, bookings) {
    const taken = takenMap(t, bookings), now = nowSlot();
    return `<div class="inline"><input type="date" data-a="day" value="${esc(BK.day)}" min="${today()}" aria-label="Day"></div>
      <div class="slots" role="group" aria-label="Times">${slotTimes(t).map((tm) => { const s = `${BK.day}T${tm}`, b = taken.get(s); return `<button type="button" data-a="slot" data-v="${s}" aria-pressed="${BK.pick.includes(s)}"${b || s < now ? " disabled" : ""}>${esc(fmtSlot(s).time)}${b ? `<small>${esc(b.who || "")}</small>` : ""}</button>`; }).join("")}</div>${bookBar(t)}`;
  }
  function nightWeek(t, bookings) {
    const start = addDays(today(), BK.week * 7), days = [...Array(7)].map((_, i) => addDays(start, i));
    const who = (d) => bookings.find((b) => b.bookable_id === t.id && b.start_at <= d && b.end_at > d);
    return `<div class="weeknav"><button type="button" class="sq" data-a="week" data-v="-1" aria-label="Earlier week"${BK.week <= 0 ? " disabled" : ""}>‹</button><span class="sub">${esc(fmtDay(days[0]))} to ${esc(fmtDay(days[6]))}</span><button type="button" class="sq" data-a="week" data-v="1" aria-label="Later week">›</button></div>
      <div class="nrow">${days.map((d) => { const b = who(d); return `<div class="nc${b ? " taken" + (b.user_id === ME.user.id ? " mine" : "") : ""}"><span class="sub">${esc(fmtDay(d))}</span>${b ? `<span class="bar">${esc(b.who || "Booked")}</span>` : `<button type="button" class="bar free" data-a="night" data-v="${d}" aria-label="Start on ${esc(fmtDay(d))}">Free</button>`}</div>`; }).join("")}</div>
      <form data-f="book" class="form"><div class="inline"><label class="f">First night<input type="date" name="start" min="${today()}" required></label><label class="f">Morning you leave<input type="date" name="end" min="${today()}" required></label></div>
      <label class="f">Who is visiting? (optional)<input name="note" maxlength="200"></label><div class="actions"><button class="btn primary">Book</button></div></form>`;
  }

  // Tags: who a person is to the house. Separate from the admin role. Only one changes access: Investor with no stay tag.
  const invOnly = (m) => (m.tags || []).length > 0 && m.tags.every((t) => t.tag === "investor");
  const accessLine = (stay, inv) => inv && !stay ? "Investor only: they see the posts shared with investors, and nothing else about the house." : "They see and use the whole house. Tags show beside the name.";
  const TAG_NAME = { owner: "Owner", tenant: "Long-term tenant", subletter: "Subletter", investor: "Investor" };
  function tagLabels(m) {
    return (m.tags || []).slice().sort((a, b) => (a.tag === "investor") - (b.tag === "investor")).map((t) => {
      const ended = t.tag === "subletter" && t.until && t.until < today();
      return `<span class="tag">${esc(TAG_NAME[t.tag] || t.tag)}${t.tag === "subletter" && t.until ? (ended && isAdmin() ? " · Ended" : ` · until ${esc(fmtDay(t.until))}`) : ""}</span>`; }).join("");
  }
  function tagFields(m) {
    const has = (t) => (m && m.tags || []).some((x) => x.tag === t), until = ((m && m.tags || []).find((x) => x.tag === "subletter") || {}).until || "";
    const stay = ["owner", "tenant", "subletter"].find(has) || "";
    return `<fieldset class="tags-f"><legend class="lab">Who they are to the house (optional)</legend>
      <div class="seg filter" role="radiogroup" aria-label="Living here">${[["", "None"], ["owner", "Owner"], ["tenant", "Long-term tenant"], ["subletter", "Subletter"]].map(([k, l]) => `<label class="segopt"><input type="radio" name="stay" value="${k}"${stay === k ? " checked" : ""}><span>${l}</span></label>`).join("")}</div>
      <label class="f">Subletter until (optional)<input type="date" name="until" value="${esc(until)}"></label>
      <label class="check"><input type="checkbox" name="investor" value="1"${has("investor") ? " checked" : ""}>Investor</label>
      <span class="sub" data-access role="status">${accessLine(stay, has("investor"))}</span></fieldset>`;
  }
  const readTags = (d) => ({ tags: [d.stay, d.investor ? "investor" : ""].filter(Boolean), until: d.stay === "subletter" ? (d.until || null) : null });
  const staffName = (m) => m.name || (m.email ? m.email.split("@")[0] : "House staff");
  const staffRole = (m) => SIDE !== "app" ? "House staff" : m.kw_role === "owner" ? "Owner" : m.kw_role === "viewer" ? "Look only" : m.role === "admin" ? "Admin" : "Staff";
  async function viewMembers() {
    const admin = isAdmin();
    const more = [["news", "House news", IC.news, "Stories from the house"], ["decisions", "Decisions", IC.vote, H._votes ? plural(H._votes, "vote") + " open for you" : "Proposals, votes and results"], ["shopping", "Shopping list", IC.cart, "What to buy, and the basics"], ["away", "Who's home", IC.away, "Who is home today, and who is away"]];
    return head("Members", `${esc(H.house.name)}${sampleTag()} · ${H.members.length}`, admin ? panelBtn("invite", "Invite someone") : "") + `<nav class="tile list more-m" aria-label="More of the house">${more.map(([k, l, ic, s]) => `<a class="row" href="#/${k}"><span class="lead">${ic}</span><span class="g"><b>${l}</b><span class="sub">${s}</span></span><span class="chev">${IC.chev}</span></a>`).join("")}</nav>` +
      (H.members.length ? `<div class="tile list">${H.members.map((m) => `<button type="button" class="row rowbtn" data-a="panel" data-v="member" data-id="${esc(m.id)}"><span class="av" aria-hidden="true">${esc(initials(m.name, m.email))}</span><span class="g"><span class="nm-line"><b>${esc(nameOf(m))}${m.id === ME.user.id ? " (you)" : ""}</b>${tagLabels(m)}</span></span><span class="chip">${invOnly(m) ? "Investor only" : "Member"}</span><span class="chev">${IC.chev}</span></button>`).join("")}</div>` : empty("Nobody lives here yet", "Invite the first person.")) + `
      ${admin && H.invites.length ? `<section class="sec"><h2>Invited</h2><div class="tile list">${H.invites.map((i) => `<div class="row"><span class="g"><b>${pv(i.email)}</b><span class="sub">Sent by ${esc(i.sender || "a person who left")} · ${esc(fmtWhen(i.created_at))} · works until ${esc(fmtDay(new Date(Date.parse(i.created_at) + 14 * 86400000).toISOString().slice(0, 10)))}</span></span><button type="button" class="btn small" data-a="uninvite" data-id="${esc(i.id)}">Cancel invite</button></div>`).join("")}</div></section>` : ""}
      ${H.staff.length ? `<section class="sec"><div class="sec-h"><h2>House staff</h2><span class="sub">${H.staff.length}</span></div><div class="tile list">${H.staff.map((m) => `<button type="button" class="row rowbtn" data-a="panel" data-v="staff" data-id="${esc(m.id)}"><span class="av" aria-hidden="true">${esc(initials(m.name, m.email))}</span><span class="g"><b>${esc(staffName(m))}${m.id === ME.user.id ? " (you)" : ""}</b></span><span class="chip${m.role === "admin" ? " ok" : ""}">${staffRole(m)}</span><span class="chev">${IC.chev}</span></button>`).join("")}</div></section>` : ""}
      ${H.house.rules ? `<section class="sec"><h2>House rules</h2><div class="tile"><p class="post-body">${esc(H.house.rules)}</p></div></section>` : ""}
      ${H.house.email || H.house.phone || H.house.address ? `<section class="sec"><h2>Contact the house</h2><div class="tile list">${[["Email", H.house.email], ["Phone", H.house.phone], ["Address", H.house.address]].filter((x) => x[1]).map(([l, x]) => `<div class="row"><span class="g"><span class="lab">${l}</span><b>${pv(x)}</b></span></div>`).join("")}</div></section>` : ""}`;
  }
  const roleName = (h) => h.suspended ? "Paused" : h.closed ? "Closed" : h.investor ? "Investor" : SIDE === "app" ? (h.role === "admin" ? "You run this house" : h.role === "viewer" ? "Look only" : "Staff") : "Member";
  // After Keeps Watch, a person with more than one house picks one. Also reachable later from Settings.
  function viewPick() {
    return head("Which house?", "Pick the house you want to open.") + `<div class="tile list">${ME.houses.map((h) => `<div class="row"><span class="g"><b>${esc(h.name)}</b><span class="sub">${roleName(h)}</span></span><button type="button" class="btn small" data-a="open" data-id="${esc(h.id)}">Open</button></div>`).join("")}</div>`;
  }
  // ---- Settings: a short list of rows with live values; each row opens its own page of cards (the Keeps House pattern). ----
  const APP_VERSION = "1.1", kwLink = () => esc(WATCH ? WATCH.api : "https://account.keepswatch.com");
  let SET = null; // the server's answer for an admin: { settings, owner, shared_posts, email }
  const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
  const card = (title, inner, note = "") => `<section class="tile set-card"><h2>${title}</h2>${inner}${note ? `<span class="sub">${note}</span>` : ""}</section>`;
  const saveBar = `<div class="actions set-save"><button class="btn">Save</button><span class="saved" role="status" data-saved></span></div>`;
  const themeName = () => ({ auto: "Auto", dark: "Dark" }[store.get("kc_theme")] || "Light");
  const zoneName = (z) => z.replace(/_/g, " ");
  const investors = () => H.members.filter((m) => (m.tags || []).some((t) => t.tag === "investor"));
  const slotName = (x) => x.mode === "night" ? "By the night" : x.slot_minutes === 60 ? "1-hour slots" : x.slot_minutes === 120 ? "2-hour slots" : `${x.slot_minutes}-minute slots`;
  const logoSrc = () => H && H.house.logo ? (SAMPLE ? H.house.logo : `/api/h/${HID}/logo?v=${encodeURIComponent(H.house.logo)}`) : "";
  // How a guest pays: the resident's own way on my., the house's way for the guest room on app. (the owner). PF is a change that waits for its code.
  let PAY = null, PF = null; const payTitle = () => (SIDE === "app" ? "How the house gets paid" : "How I get paid");
  function setPay() {
    const w = PAY.way, house = SIDE === "app";
    if (PF) return card("Check your email", `<form data-f="paycode" class="form"><label class="f">Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>${PF.demo ? `<span class="sub">Demo, no email: <b>${esc(PF.demo)}</b></span>` : ""}<div class="actions"><button class="btn primary">${PF.remove ? "Remove it" : "Save the change"}</button><button type="button" class="btn" data-a="paystop">Cancel</button></div></form>`, `We sent a 6-digit code to ${pv(ME.user.email)}. It works for 10 minutes. Nothing changes before you type it.`);
    return card(w ? "Now" : "Not set yet", `${w ? `<div class="list"><div class="row"><span class="g"><b>${esc(PAYAPP[w.app])}</b><span class="sub">${esc(w.name)}</span></span><button type="button" class="btn small" data-a="payremove">Remove</button></div></div>` : `<span class="sub">${house ? "Say how a guest pays for the guest room. Without it, the guest room has no price." : "Say how a guest pays you for your room. Without it, your room has no price."}</span>`}`, w ? "If you change it, guests who booked see the new way on their booking page. If you remove it, they are told to ask the person who sent the link." : "") +
      card(w ? "Change it" : "Set it", `<form data-f="pay" class="form"><label class="f">App<select name="app">${Object.entries(PAYAPP).map(([k, l]) => `<option value="${k}"${w && w.app === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>${field("Your name, phone or email there", "name", w ? w.name : "", 'maxlength="80" required autocomplete="off" placeholder="@name"')}<span class="sub">Your guest sees this after they book. Never type a card number or a bank account number here.</span><div class="actions"><button class="btn primary">Email me a code</button></div></form>`, `Every change needs a code from your email. ${house ? "The house gets the money directly." : "You get the money directly, and nobody else in the house sees this."} Keeps Community moves no money and takes no fee.`) +
      (house && PAY.rooms.length ? card("Price for a night", PAY.rooms.map((x) => `<form data-f="payprice" data-id="${esc(x.id)}" class="form">${priceField(x.price, esc(x.name))}<div class="actions"><button class="btn"${w ? "" : " disabled"}>Save</button></div></form>`).join(""), w ? "Empty means free. A new price counts for new links only." : "First say how the house gets paid.") : "");
  }
  async function viewSettings(arg) {
    const admin = isAdmin(); let things = [];
    if (arg !== "pay") PF = null; PAY = SIDE === "my" ? (investor() ? null : await api(`/api/h/${HID}/pay`)) : null;
    if (admin) { const [a, b] = await Promise.all([api(`/api/h/${HID}/settings`), api(`/api/h/${HID}/bookings`)]); SET = a; things = b.things; if (OWN && arg === "team") SET.team = await api(`/api/h/${HID}/team`); if (SET.owner) PAY = await api(`/api/h/${HID}/pay`); }
    const st = admin ? SET.settings : null;
    const rows = [...(admin && H.setup ? [["setup", "Set up your house", IC.home, `${GUIDE.filter(([k]) => H.setup.steps[k] === "open").length} of 3 steps open${H.setup.hidden ? ", hidden on Home" : ""}`]] : []), ["general", "General", IC.gear, admin ? H.house.name : themeName()],
      ...(admin ? [["communication", "Communication", IC.mail, SET.email.on ? `Email is on, from ${SET.email.name}` : "Email is off"],
        ["house", "House", IC.rooms, `${st.time_zone ? zoneName(st.time_zone) : "No time zone set"}, ${plural(H.rooms.length, "room")}`],
        ["rules", "House rules and bookings", IC.rules, `${st.rules ? "Rules written" : "No rules yet"}, ${plural(things.length, "thing")} to book`],
        ["investors", "Investors", IC.chart, `${plural(investors().length, "person", "people")}, ${plural(SET.shared_posts, "shared post")}`],
        ...(SET.plan && !OWN ? [["plan", "Plan", IC.rent, planName(SET.plan)]] : []),
        ["team", "Team", IC.people, plural(H.staff.length, "person", "people")]] : []),
      ...(PAY && PAY.may ? [["pay", payTitle(), IC.rent, PAY.way ? PAYAPP[PAY.way.app] : "Not set"]] : []),
      ["account", "Account", IC.user, ME.user.name || "Your name is not set"]];
    const now = rows.find((r) => r[0] === arg);
    if (!now) return head("Settings", "") + `<div class="tile list">${rows.map(([k, n, ic, v]) => `<a class="row" href="#/settings/${k}"><span class="lead">${ic}</span><span class="g"><b>${n}</b><span class="sub">${esc(v)}</span></span><span class="chev">${IC.chev}</span></a>`).join("")}</div>`;
    const page = { setup: guide, general: setGeneral, communication: setCommunication, house: setHouse, rules: () => setRules(things), investors: setInvestors, plan: setPlan, pay: setPay, team: setTeam, account: setAccount }[now[0]];
    return `<p class="back"><a class="linkbtn" href="#/settings">‹ Settings</a></p>${head(now[1], "")}${page()}`;
  }
  const field = (label, name, value, attrs = "") => `<label class="f">${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  function setGeneral() {
    const t = store.get("kc_theme") || "light", hide = HIDE() ? " pv-in" : "", s = isAdmin() ? SET.settings : null;
    return (s ? card("Your house", `<div class="cm-logo"><span class="logo-box">${logoSrc() ? `<img src="${esc(logoSrc())}" alt="Logo of ${esc(H.house.name)}">` : HOUSE}</span><div class="actions"><label class="btn small">${logoSrc() ? "Change logo" : "Add a logo"}<input type="file" accept="image/png,image/jpeg" data-logo class="vh"></label>${logoSrc() ? `<button type="button" class="btn small" data-a="dellogo">Remove</button>` : ""}</div></div><span class="sub">PNG or JPG. It shows beside the house name in the app.</span>
      <form data-f="set" class="form">${field("House name", "name", H.house.name, 'maxlength="80" required')}${field("Phone", "phone", s.phone, `type="tel" maxlength="40" autocomplete="off" class="${hide}"`)}${field("Public email", "email", s.email, `type="email" maxlength="200" autocomplete="off" class="${hide}"`)}${field("Mailing address", "address", s.address, `maxlength="200" autocomplete="off" class="${hide}"`)}${saveBar}</form>`,
      "House members see the email address. A guest who booked by a link gets the mailing address. Investors see none of this.") +
      (SET.addresses ? card("Addresses of your house", `<div class="list">${[["For the people who run it", SET.addresses.app], ["For the people who live in it", SET.addresses.my]].map(([l, u]) => `<div class="row"><span class="g"><span class="lab">${l}</span><b><a href="${esc(u)}">${esc(bare(u))}</a></b></span></div>`).join("")}</div>`, "The people who live in it can use my.keepscommunity.com too.") : "") +
      card("Show to residents", `<label class="sw-row"><span>Phone and mailing address</span><input type="checkbox" role="switch" class="sw" data-sw="contact_shown"${s.contact_shown ? " checked" : ""}${SET.owner ? "" : " disabled"}></label>`, SET.owner ? "When this is on, residents see the phone and the address on the Members page. Investors never see them." : "Only the house owner can change this.") : "") +
      card("Appearance", `<div class="seg filter" role="group" aria-label="Appearance">${[["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([k, l]) => `<button type="button" data-a="theme" data-v="${k}"${t === k ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"'}>${l}</button>`).join("")}</div>`, "Auto follows your device. Saved on this device.") +
      (SIDE === "app" ? card("Privacy", `<label class="sw-row"><span>Hide contact details on this screen</span><input type="checkbox" role="switch" class="sw" data-sw="hide"${HIDE() ? " checked" : ""}></label>`, "Shows dots in place of email addresses, phone numbers and the address. Press the dots to see one. Saved on this device.") : "");
  }
  function setCommunication() {
    const e = SET.email;
    return card("Email", `<div class="list"><div class="row"><span class="g"><b>Email from the app</b><span class="sub">${e.on ? `Sent by ${esc(e.name)}, ${esc(e.address)}` : OWN ? "Off. Add the secret RESEND_API_KEY and set MAIL_FROM to turn it on." : "Off. The Keeps team turns it on. Write to hello@keepscommunity.com."}</span></span><span class="chip${e.on ? " ok" : ""}">${e.on ? "On" : "Off"}</span></div></div>`) +
      card("What the app sends", `<div class="list"><div class="row"><span class="g"><b>Sign-in codes</b><span class="sub">${OWN ? "To everyone who signs in." : "To a resident or investor who signs in. Keeps Watch sends the codes for people who run the house."}</span></span></div><div class="row"><span class="g"><b>Invites</b><span class="sub">To a person that you invite.</span></span></div><div class="row"><span class="g"><b>Guest bookings</b><span class="sub">To a friend who books by a link: a code, the confirmation with the mailing address of the house and a link to the guest's own booking page, and a cancel. The app never sends the invitation itself.</span></span></div><div class="row"><span class="g"><b>How someone gets paid</b><span class="sub">To the person who changes it: a code before the change, and a notice after it.</span></span></div></div>`, "The app sends no other email.") +
      card("The words of an invite", `<div class="letter"><b>${esc(e.invite.subject)}</b><p class="post-body">${esc(e.invite.text)}</p></div>`, "You can read these words here, but not change them.");
  }
  function setHouse() {
    const z = SET.settings.time_zone; let zones = []; try { zones = Intl.supportedValuesOf("timeZone"); } catch { /* an older browser */ } const here = Intl.DateTimeFormat().resolvedOptions().timeZone; for (const x of [z, here]) if (x && !zones.includes(x)) zones.unshift(x);
    return card("Time zone", `<form data-f="set" class="form"><label class="f">Time zone of the house<select name="time_zone"><option value="">Each person's own device</option>${zones.map((x) => `<option value="${esc(x)}"${x === z ? " selected" : ""}>${esc(zoneName(x))}</option>`).join("")}</select></label>${saveBar}</form>`, `It decides what "today" is for tasks and bookings. This device is in ${esc(zoneName(here || "an unknown zone"))}.`) +
      card("Rooms", `${H.rooms.length ? `<div class="list">${H.rooms.map((r) => `<div class="row"><span class="g"><b>${esc(r.name)}</b></span><button type="button" class="btn small" data-a="delroom" data-id="${esc(r.id)}">Remove</button></div>`).join("")}</div>` : `<span class="sub">No rooms yet.</span>`}<form data-f="room" class="row-form set-add"><label class="f grow">Add a room<input name="name" maxlength="60" required placeholder="Kitchen, Room 2, Basement"></label><button class="btn">Add room</button></form>`);
  }
  function setRules(things) {
    return card("House rules", `<form data-f="set" class="form"><label class="f">Rules<textarea name="rules" maxlength="6000" rows="8" placeholder="Quiet hours, guests, the kitchen, the trash">${esc(SET.settings.rules)}</textarea></label>${saveBar}</form>`, "Residents and staff read them on the Members page. A friend with a booking link reads them before booking. Investors do not see them.") +
      card("How the house decides", `<form data-f="set" class="form"><label class="f">Rule for a vote<select name="vote_rule">${Object.entries(RULE).map(([k, x]) => `<option value="${k}"${k === SET.settings.vote_rule ? " selected" : ""}>${x[0]}</option>`).join("")}</select></label><ul class="rules-l">${Object.values(RULE).map((x) => `<li><b>${x[0]}.</b> ${x[1]}</li>`).join("")}</ul>${saveBar}</form>`, "It counts for new proposals. An open vote keeps the rule that it started with.") +
      card("Things to book", `${things.length ? `<div class="list">${things.map((x) => `<div class="row"><span class="g"><b>${esc(x.name)}</b><span class="sub">${slotName(x)}</span></span><button type="button" class="btn small" data-a="delthing" data-id="${esc(x.id)}">Remove</button></div>`).join("")}</div>` : `<span class="sub">Nothing to book yet.</span>`}<div class="actions"><button type="button" class="btn" data-a="panel" data-v="thing">Add something to book</button></div>`);
  }
  function setInvestors() {
    const list = investors();
    return card("Who has investor access", `${list.length ? `<div class="list">${list.map((m) => `<button type="button" class="row rowbtn" data-a="panel" data-v="member" data-id="${esc(m.id)}"><span class="av" aria-hidden="true">${esc(initials(m.name, m.email))}</span><span class="g"><b>${esc(nameOf(m))}</b><span class="sub">${invOnly(m) ? "Sees only the shared posts" : "Lives here too, and sees the whole house"}</span></span><span class="chev">${IC.chev}</span></button>`).join("")}</div>` : `<span class="sub">Nobody yet.</span>`}<div class="actions"><button type="button" class="btn" data-a="panel" data-v="invite" data-id="investor">Invite an investor</button></div>`) +
      card("Posts that investors see", `<div class="list"><div class="row"><span class="g"><b>${plural(SET.shared_posts, "shared post")}</b><span class="sub">The writer of a post shares it from the board.</span></span><a class="btn small" href="#/board">Open the board</a></div></div>`);
  }
  // The plan, for the owner only. The state comes from the server; paying, the card and the bills are all in Keeps Watch and Stripe.
  const planDay = (x) => new Date(x).toLocaleDateString(undefined, { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
  const planName = (p) => p.state === "active" ? "Active" : p.state === "failed" ? "The last payment didn't work" : p.state === "cancelled" ? `Ends on ${planDay(p.until)}` : "No bill";
  function setPlan() {
    const p = SET.plan, failed = p.state === "failed", ok = p.state === "active";
    if (p.state === "none") return card("Your plan", `<div class="list"><div class="row"><span class="g"><b>No bill</b><span class="sub">This house gets no bill. There is nothing to pay.</span></span></div></div>`);
    return card("Your plan", `<div class="list"><div class="row"><span class="g"><b>${esc(planName(p))}</b><span class="sub">${failed ? "Your house stays open while the card is tried again." : ok ? "Your house is paid." : "Your house stays open until then."}</span></span><span class="chip${ok ? " ok" : ""}">${failed ? "Payment failed" : ok ? "Active" : "Cancelled"}</span></div></div>${p.url ? `<div class="actions"><a class="btn${failed ? " primary" : ""}" href="${esc(p.url)}">${failed ? "Pay now" : "Card and bills"}</a></div>` : ""}`, "It opens Keeps Watch. The payment itself is at Stripe. We never see your card number.");
  }
  // The team of a house without Keeps Watch: the owners from the setting, and the people whom an owner or admin adds here.
  const TROLE = { admin: "Admin", staff: "Staff", viewer: "Look only" };
  function ownTeam() {
    const t = SET.team || { owners: [], team: [] }, boss = (H.staff.find((x) => x.id === ME.user.id) || {}).kw_role === "owner", opts = Object.keys(TROLE).filter((r) => boss || r !== "admin");
    return card("People who run this house", `<div class="list">${t.owners.map((e) => `<div class="row"><span class="g"><b>${pv(e)}</b></span><span class="chip ok">Owner</span></div>`).join("")}${t.team.map((x) => `<div class="row"><span class="g"><b>${esc(x.name) || pv(x.email)}</b><span class="sub">${x.name ? pv(x.email) : ""}${x.joined ? "" : `${x.name ? " · " : ""}Not signed in yet`}</span></span><span class="chip">${TROLE[x.role]}</span>${boss || x.role !== "admin" ? `<button type="button" class="btn small" data-a="offteam" data-id="${esc(x.email)}">Remove</button>` : ""}</div>`).join("")}</div>`, "They sign in at " + esc(bare(URLS.app)) + " with a code that we email to them. Owners are in the setting OWNER_EMAILS.") +
      card("Add a person, or change a role", `<form data-f="team" class="form"><label class="f">Email<input type="email" name="email" required placeholder="name@example.com"></label><label class="f">Role<select name="role">${opts.map((r) => `<option value="${r}"${r === "staff" ? " selected" : ""}>${TROLE[r]}</option>`).join("")}</select></label><div class="actions"><button class="btn primary">Save</button></div></form>`, "An admin runs the house with you. Staff use the board, tasks and bookings. Look only changes nothing. For a person who lives here, use Members.");
  }
  function setTeam() {
    if (OWN) return ownTeam();
    return card("People who run this house", `<div class="list">${H.staff.map((m) => `<button type="button" class="row rowbtn" data-a="panel" data-v="staff" data-id="${esc(m.id)}"><span class="av" aria-hidden="true">${esc(initials(m.name, m.email))}</span><span class="g"><b>${esc(staffName(m))}${m.id === ME.user.id ? " (you)" : ""}</b></span><span class="chip${m.role === "admin" ? " ok" : ""}">${staffRole(m)}</span><span class="chev">${IC.chev}</span></button>`).join("")}</div>`, "They stay signed in for up to 12 hours.") +
      card("Invite or remove", `<div class="actions"><a class="btn" href="${kwLink()}" target="_blank" rel="noopener">Open Keeps Watch</a></div>`, "The team comes from Keeps Watch. Add and remove people there. Here you can make a staff person an admin until they sign out.");
  }
  function setAccount() {
    const owner = SIDE === "app" && (H.staff.find((x) => x.id === ME.user.id) || {}).kw_role === "owner";
    return card("About you", `<form data-f="me" class="form">${field(investor() ? "Your name" : "Your name, as the house sees it", "name", ME.user.name, 'maxlength="80" autocomplete="name"')}${saveBar}</form><span class="sub">${pv(ME.user.email)}</span>`) +
      card("Sign-in", `<div class="actions">${SIDE === "app" && !OWN ? `<a class="btn" href="${kwLink()}" target="_blank" rel="noopener">Your devices in Keeps Watch</a>` : ""}<button type="button" class="btn" data-a="signout">Sign out</button></div>`, SIDE === "app" && !OWN ? "Signing out here also signs you out of Keeps Watch in this browser." : "You sign in with a code that we email to you.") +
      (owner ? card("Your house data", `<p>Download the people, open invites, rooms, board, tasks, coming bookings, decisions with the votes, days away, guests and booking links, the shopping list, House news with the photos, and these settings as tables for a spreadsheet.</p><div class="actions">${SAMPLE ? `<button type="button" class="btn" data-a="nodownload">Download house data</button>` : `<a class="btn" href="/api/h/${esc(HID)}/download" download>Download house data</a>`}</div>`, "Only you, the owner, can do this. The file holds names, email addresses and messages, so keep it safe.") : "") +
      (ME.houses.length > 1 ? card("Your houses", `<div class="list">${ME.houses.map((h) => `<div class="row"><span class="g"><b>${esc(h.name)}</b><span class="sub">${roleName(h)}${h.sample ? " · SAMPLE" : ""}</span></span>${h.id === HID ? '<span class="chip ok">Open</span>' : `<button type="button" class="btn small" data-a="open" data-id="${esc(h.id)}">Open</button>`}</div>`).join("")}</div>`) : "") +
      card("About this app", `<div class="list"><div class="row"><span class="g"><b>Keeps Community</b><span class="sub">Version ${APP_VERSION}</span></span></div></div><span class="sub">${legalLine()}</span>`) +
      (SIDE === "my" ? card("Leave", `<p>Your access to this house ends at once. Your posts stay, with your name.</p><div class="actions"><button type="button" class="btn" data-a="leave">Leave this house</button></div>`) : "");
  }
  // After a Save: the page again, with "Saved" beside the button that was pressed.
  async function saveSet(f, fn) {
    const n = [...app.querySelectorAll("form")].indexOf(f), b = f.querySelector(".set-save .btn"); b.disabled = true;
    try { await fn(); await loadHouse(); await render(); const s = (app.querySelectorAll("form")[n] || app).querySelector("[data-saved]"); if (s) { s.textContent = "Saved"; setTimeout(() => { s.textContent = ""; }, 4000); } }
    catch (e) { b.disabled = false; if (e.status === 401 || SHUT.includes(e.code)) return boot(); toast(e.message); }
  }
  // The picture is made smaller here and written again, so that no place or camera data in the file is sent.
  async function sendLogo(file) {
    if (!/^image\/(png|jpeg)$/.test(file.type)) return toast("Use a PNG or JPG picture.");
    try {
      const img = await createImageBitmap(file), k = Math.min(1, 512 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); const g = c.getContext("2d"); g.drawImage(img, 0, 0, c.width, c.height);
      let data = c.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.9); if (data.length > 270000) { g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); data = c.toDataURL("image/jpeg", 0.85); }
      await act(() => api(`/api/h/${HID}/logo`, "POST", { data }), "Logo saved.");
    } catch (e) { toast(e.status ? e.message : "That picture didn't open. Try another one."); }
  }
  // Panel contents.
  async function panelBody(kind, id) {
    if (kind === "post") return ["Write a post", `<form data-f="post" class="form"><label class="f">Post<textarea name="body" maxlength="4000" required placeholder="Write to the house"></textarea></label>${hasInvestors() ? `<label class="check"><input type="checkbox" name="investors" value="1">Share with investors too</label>` : ""}<span class="sub" data-sees role="status">${SEES}</span><div class="actions"><button class="btn primary">Post</button></div></form>`];
    if (kind === "task") {
      if (id) { const x = TASKS.find((y) => y.id === id); if (!x) return ["Task", empty("That task is gone", "")]; const may = x.created_by === ME.user.id || isAdmin();
        return [x.title, `<div class="tile list"><div class="row"><span class="g"><span class="lab">Owner</span><b>${x.owner_id ? esc(x.owner || "A member") : "No owner"}</b></span></div><div class="row"><span class="g"><span class="lab">Due</span><b>${x.due ? esc(fmtDay(x.due)) : "No date"}</b></span></div><div class="row"><span class="g"><span class="lab">Safety</span><b>${x.safety ? "Yes" : "No"}</b></span></div></div>
          <div class="actions">${!x.done_at && x.owner_id !== ME.user.id ? `<button type="button" class="btn" data-a="take" data-id="${esc(x.id)}">I'll do it</button>` : ""}<button type="button" class="btn" data-a="done" data-id="${esc(x.id)}" data-v="${x.done_at ? 0 : 1}">${x.done_at ? "Mark not done" : "Done"}</button>${may ? `<button type="button" class="btn" data-a="deltask" data-id="${esc(x.id)}">Delete</button>` : ""}</div>`]; }
      return ["Add a task", `<form data-f="task" class="form"><label class="f">Task<input name="title" maxlength="160" required placeholder="What needs doing"></label>
        <label class="f">Owner<select name="owner_id"><option value="">No owner</option>${H.members.filter((m) => !invOnly(m)).map((m) => `<option value="${esc(m.id)}">${esc(nameOf(m))}${m.id === ME.user.id ? " (you)" : ""}</option>`).join("")}${H.staff.filter((x) => x.kw_role !== "viewer" && !H.members.some((m) => m.id === x.id && !invOnly(m))).map((x) => `<option value="${esc(x.id)}">${esc(staffName(x))} (staff)${x.id === ME.user.id ? " (you)" : ""}</option>`).join("")}</select></label><label class="f">Due date (optional)<input type="date" name="due"></label>
        <label class="check"><input type="checkbox" name="safety" value="1">Safety task</label><span class="sub">Safety tasks stay at the top until someone takes them.</span><div class="actions"><button class="btn primary">Add task</button></div></form>`];
    }
    if (kind === "decision") { const x = id && DEC ? DEC.decisions.find((y) => y.id === id) : null, d0 = today();
      return [x ? "Edit the proposal" : "Make a proposal", `<form data-f="decision"${x ? ` data-id="${esc(x.id)}"` : ""} class="form"><label class="f">Title<input name="title" maxlength="160" required placeholder="Buy a new sofa" value="${esc(x ? x.title : "")}"></label><label class="f">What and why<textarea name="body" maxlength="4000" required placeholder="What you propose, what it costs, and why">${esc(x ? x.body : "")}</textarea></label>
        <label class="f">Last day to vote<input type="date" name="day" required min="${d0}" max="${addDays(d0, 89)}" value="${esc(x ? dayOf(x.closes_at) : addDays(d0, 3))}"></label><span class="sub">After the first vote, nobody can change the text. You can withdraw it until the end. ${SEES}</span><div class="actions"><button class="btn primary">${x ? "Save" : "Propose"}</button></div></form>`]; }
    if (kind === "ownlink" || kind === "askroom") { const x = AWAY && AWAY.away.find((y) => y.id === id), own = kind === "ownlink"; if (!x) return ["Not free any more", empty("Those days are gone", "")]; const me = ME.user.name || "Your name";
      return own ? ["Make a link", `<form data-f="ownlink" data-id="${esc(x.id)}" class="form" novalidate>${friendField()}${stayDates(x)}<div class="letter"><b>What your friend sees</b><p class="post-body">${esc(me)} sent you this page.</p>${x.price ? `<p class="post-body">${usd(x.price)} a night. You pay your host directly.</p>` : ""}</div><span class="sub">Your name shows on the page, because you send the link. It is for one friend and one stay, and it works once. Nobody else has to say yes. The owner and the admins see the guest after the booking.</span><div class="actions"><button class="btn primary">Make a link</button></div></form>`]
        : ["Ask for a friend's stay", `<form data-f="askroom" data-id="${esc(x.id)}" class="form" novalidate><span class="sub">${esc(x.who || "A housemate")}'s room. Only ${esc(x.who || "this person")} says yes or no.</span>${friendField()}${stayDates(x)}<label class="f">What should they know about your friend?<textarea name="about" maxlength="500" rows="4" placeholder="How you know them, and why they visit"></textarea></label><span class="sub">Only ${esc(x.who || "this person")} and you read this. After a yes, you get the link and send it. The page then says that ${esc(ME.user.name || "you")} sent it.</span><div class="actions"><button class="btn primary">Ask</button></div></form>`]; }
    if (kind === "away") { const x = id && AWAY ? AWAY.away.find((y) => y.id === id) : null, d0 = today();
      return [x ? "Change your days away" : "Mark days away", `<form data-f="away"${x ? ` data-id="${esc(x.id)}"` : ""} class="form"><label class="f">First day away<input type="date" name="first_day" required value="${esc(x ? x.first_day : d0)}"></label><label class="f">Last day away<input type="date" name="last_day" required min="${d0}" value="${esc(x ? x.last_day : d0)}"></label>
        <label class="f">Note (optional)<input name="note" maxlength="200" placeholder="Back late on Sunday" value="${esc(x ? x.note : "")}"></label><span class="sub">Only the house and its staff see this. We delete it 30 days after the last day. To let a guest use your room, press Offer my room.</span><div class="actions"><button class="btn primary">Save</button></div></form>`]; }
    if (kind === "basics") return ["Basics", `<span class="sub">What the house always buys.</span><form data-f="basic" class="row-form"><label class="f grow">Add a basic<input name="name" maxlength="120" required placeholder="Coffee" autocomplete="off"></label><button class="btn">Add</button></form>${SHOP && SHOP.basics.length ? `<div class="tile list">${SHOP.basics.map((x) => `<div class="row"><span class="g"><b>${esc(x.name)}</b></span>${x.added_by === ME.user.id || isAdmin() ? `<button type="button" class="btn small" data-a="delbasic" data-id="${esc(x.id)}">Remove</button>` : ""}</div>`).join("")}</div>` : ""}`];
    if (kind === "setrooms") return ["Add your rooms", `<form data-f="setrooms" class="form" novalidate><label class="f">Your rooms, one on each line<textarea name="rooms" rows="7" maxlength="2000" placeholder="Kitchen\nLiving room\nRoom 1\nRoom 2"></textarea></label>${H.rooms.length ? `<span class="sub">You have ${H.rooms.length} already: ${esc(H.rooms.map((r) => r.name).join(", "))}.</span>` : ""}
      <label class="check"><input type="checkbox" name="guest" value="1" checked>We have a guest room</label><span class="sub">People in the house can then book it by the night. You can change all of this later in Settings.</span><div class="actions"><button class="btn primary">Add</button></div></form>`];
    if (kind === "invite") return [id === "investor" ? "Invite an investor" : id === "me" ? "Invite yourself" : "Invite someone", `<form data-f="invite" class="form"><label class="f">Email<input type="email" name="email" required placeholder="name@example.com"${id === "me" ? ` value="${esc(ME.user.email)}"` : ""}></label>${id === "me" ? `<span class="sub">Only a person who lives in the house can vote or offer a room. You then have two ways in: here to run the house, and ${esc(bare(URLS.my))} to live in it.</span>` : ""}${tagFields(id === "investor" ? { tags: [{ tag: "investor" }] } : null)}${id === "me" ? "" : `<span class="sub">For a person who lives here, or an investor. They join at ${esc(bare(URLS.my))} with this email. ${OWN ? "Add people who run the house under Settings, Team." : "Invite people who run the house in Keeps Watch."}</span>`}<div class="actions"><button class="btn primary">Send invite</button></div></form>`];
    if (kind === "thing") return ["Add something to book", `<form data-f="thing" class="form"><label class="f">Name<input name="name" maxlength="60" required placeholder="Guest room, Workshop, Parking spot"></label><label class="f">How it is booked<select name="mode"><option value="night">By the night</option><option value="slot">By time slot</option></select></label>
      <label class="f">Slot length, for time slots only<select name="slot_minutes"><option value="30">30 minutes</option><option value="60" selected>1 hour</option><option value="90">90 minutes</option><option value="120">2 hours</option></select></label><div class="actions"><button class="btn primary">Add</button></div></form>`];
    if (kind === "member") { const m = H.members.find((x) => x.id === id); if (!m) return ["Member", empty("Not in the house", "")]; const admin = isAdmin();
      return [nameOf(m), `<div class="tile list"><div class="row"><span class="g"><span class="lab">Role</span><b>${invOnly(m) ? "Investor only" : "Member"}</b></span></div>${m.email ? `<div class="row"><span class="g"><span class="lab">Email</span><b>${pv(m.email)}</b></span></div>` : ""}<div class="row"><span class="g"><span class="lab">Joined</span><b>${esc(fmtDay(String(m.joined_at).slice(0, 10)))}</b></span></div></div>
        ${(m.tags || []).length ? `<div class="nm-line">${tagLabels(m)}</div>` : ""}
        ${admin ? `<form data-f="tags" data-id="${esc(m.id)}" class="form">${tagFields(m)}<div class="actions"><button class="btn">Save tags</button></div></form>` : ""}
        ${admin ? `<div class="actions"><button type="button" class="btn" data-a="remove" data-id="${esc(m.id)}" data-name="${esc(nameOf(m))}">Remove from the house</button></div>` : ""}`]; }
    if (kind === "staff") { const m = H.staff.find((x) => x.id === id); if (!m) return ["Staff", empty("Not on the staff", "")]; const mine = H.staff.find((x) => x.id === ME.user.id), may = SIDE === "app" && isAdmin() && mine && mine.kw_role !== "staff" && m.id !== ME.user.id && !OWN;
      return [staffName(m), `<div class="tile list"><div class="row"><span class="g"><span class="lab">Role</span><b>${staffRole(m)}</b></span></div>${m.email ? `<div class="row"><span class="g"><span class="lab">Email</span><b>${pv(m.email)}</b></span></div>` : ""}</div>${SIDE === "app" && OWN ? `<span class="sub">Add and remove staff under Settings, Team.</span>` : SIDE === "app" ? `<span class="sub">Add and remove staff in <a href="${esc(WATCH ? WATCH.api : "https://account.keepswatch.com")}" target="_blank" rel="noopener">Keeps Watch</a>.</span>` : ""}
        ${may ? `<div class="actions">${m.kw_role === "staff" ? `<button type="button" class="btn" data-a="role" data-id="${esc(m.id)}" data-v="${m.role === "admin" ? "member" : "admin"}">${m.role === "admin" ? "Make staff" : "Make admin"}</button>` : ""}<button type="button" class="btn" data-a="unstaff" data-id="${esc(m.id)}" data-name="${esc(staffName(m))}">Clear from this list</button></div>` : ""}`]; }
    return ["", ""];
  }
  // First sign-in: the name the house sees (asked once, before anything else).
  function viewName() {
    app.innerHTML = `<div class="col">${WM()}${head("What should the house call you?", esc(ME.user.email))}<form data-f="firstname" class="form tile"><label class="f">Your name<input name="name" maxlength="80" required autocomplete="name"></label><div class="actions"><button class="btn primary small">Continue</button></div></form></div>`;
    $("input", app).focus();
  }
  function viewNoHouse() {
    const inv = ME.invites || [];
    app.innerHTML = `<div class="col">${WM()}${head(`Welcome${ME.user.name ? ", " + esc(ME.user.name.split(/\s+/)[0]) : ""}`, esc(ME.user.email))}
      ${inv.length ? `<section class="sec"><h2>You're invited</h2><div class="tile list">${inv.map((i) => `<div class="row"><span class="g"><b>${esc(i.house)}</b><span class="sub">as ${i.investor ? "an investor" : "a member"}</span></span><button type="button" class="btn primary small" data-a="accept" data-id="${esc(i.id)}">Join</button></div>`).join("")}</div></section>` : ""}
      ${inv.length ? "" : `<div class="tile wait"><span class="fig">You're not in a house yet</span><span class="sub">${SIDE === "app" ? OWN ? "No house is open to you here. Ask the house owner to add you." : "No house is open to you here. Ask the house owner to add you in Keeps Watch." : "You can join when the people who run a house invite you."}</span></div><p class="sub">${otherSide()}</p>`}
      <div class="actions"><button type="button" class="btn small" data-a="signout">Sign out</button></div></div>`;
  }

  const SHUT = ["house_closed", "house_suspended"]; // the server stopped this house on app.: load again and show its page
  const others = (h) => { const more = ME.houses.filter((x) => x.id !== h.id); return more.length ? `<section class="sec"><h2>Your other houses</h2><div class="tile list">${more.map((x) => `<div class="row"><span class="g"><b>${esc(x.name)}</b>${x.suspended ? '<span class="sub">Paused</span>' : ""}</span><button type="button" class="btn small" data-a="open" data-id="${esc(x.id)}">Open</button></div>`).join("")}</div></section>` : ""; };
  const outBtn = `<div class="actions"><button type="button" class="btn small" data-a="signout">Sign out</button></div>`;
  // Keeps paused the account of the company. The note is written by a person, so it is text and nothing else.
  function viewSuspended(h) {
    H = null; const own = h.suspended === "owner";
    app.innerHTML = `<div class="col">${WM()}${head(own ? "Your account is paused" : "This house is paused", esc(h.name))}
      <div class="tile">${own ? `${h.note ? `<p class="post-body">${esc(h.note)}</p>` : ""}<p>Nothing is deleted. The people who live in the house can still use it.</p><p class="sub">Questions? Write to <a href="mailto:hello@keepswatch.com">hello@keepswatch.com</a>.</p><div class="actions"><a class="btn" href="/api/h/${esc(h.id)}/download" download>Download house data</a></div>` : `<p>Ask the owner of your company.</p>`}</div>
      ${others(h)}${outBtn}</div>`;
  }
  // The payment stopped. The owner can still save the house data; the people who live in the house keep my. as it is.
  function viewClosed(h) {
    H = null; const own = h.closed === "owner";
    app.innerHTML = `<div class="col">${WM()}${head(own ? "Your house is closed here" : "This house is closed here", esc(h.name))}
      <div class="tile"><p>${own ? `The payment for this house stopped, so this side is closed. Nothing is deleted${h.deletes ? " yet" : ""}. The people who live in the house can still use it.` : "The payment for this house stopped. Ask the house owner."}</p>
        ${own ? `${h.pay_url ? `<p class="sub">To open it again, pay for the house.</p>${h.deletes ? `<p><b>We delete this house's data on ${esc(planDay(h.deletes))}, unless you pay before that day.</b></p>` : ""}` : `<p class="sub">To open it again, write to <a href="mailto:hello@keepscommunity.com">hello@keepscommunity.com</a>.</p>`}<div class="actions">${h.pay_url ? `<a class="btn primary" href="${esc(h.pay_url)}">Pay now</a>` : ""}<a class="btn" href="/api/h/${esc(h.id)}/download" download>Download house data</a></div>` : ""}</div>
      ${others(h)}${outBtn}</div>`;
  }

  // ---- load and render ----
  async function loadHouse() {
    H = await api(`/api/h/${HID}`);
    if (investor()) { try { H._unread = (await api(`/api/h/${HID}/posts`)).posts.filter((x) => x.unread).length; } catch {} return; }
    try { const [p, t, dc] = await Promise.all([api(`/api/h/${HID}/posts`), api(`/api/h/${HID}/tasks`), api(`/api/h/${HID}/decisions`)]); H._votes = toVote(dc).length; const d0 = today();
      H._unread = p.posts.filter((x) => x.unread).length; const open = t.tasks.filter((x) => !x.done_at);
      H._late = open.filter((x) => x.due && x.due < d0).length; H._needs = open.filter((x) => x.owner_id === ME.user.id || !x.owner_id).length; } catch {}
  }
  async function render() {
    const r = route();
    if (investor() && r.name === "home") r.name = "board";
    if (!(investor() ? INV_ROUTES : ROUTES).includes(r.name)) { app.innerHTML = shell(empty("Not found", "That page isn't here.", `<a class="btn small" href="#/home">Go home</a>`), ""); return; }
    app.innerHTML = shell(loading(), r.name);
    const V = { home: viewHome, board: viewBoard, tasks: viewTasks, bookings: viewBookings, decisions: viewDecisions, away: viewAway, shopping: viewShopping, news: viewNews, members: viewMembers, settings: viewSettings, pick: viewPick };
    let html;
    try { html = await V[r.name](r.arg); }
    catch (e) { if (e.status === 401 || SHUT.includes(e.code)) return boot(); if (e.status === 403 && (e.code === "not_member" || (e.code === "investor" && !investor()))) { store.set("kc_house", ""); return boot(); } html = e.status === 404 ? empty("Not found", esc(e.message), `<a class="btn small" href="#/${r.name}">Back</a>`) : errorBox(e.message); }
    app.innerHTML = shell(lookHtml(html), r.name);
    await showPanel();
    const h1 = $(".col h1", app); if (h1 && document.activeElement === document.body) h1.setAttribute("tabindex", "-1");
  }
  let panelFrom = null;
  async function showPanel() {
    const old = $(".panel-host"); if (old) old.remove();
    if (!PANEL) return;
    const [title, body] = await panelBody(PANEL.kind, PANEL.id);
    const host = document.createElement("div"); host.className = "panel-host"; host.innerHTML = panelHtml(title, lookHtml(body)); app.appendChild(host);
    const f = host.querySelector("input, textarea, select, button.btn") || host.querySelector("[data-a=closepanel].sq"); if (f) f.focus();
  }
  function closePanel() { PANEL = null; const h = $(".panel-host"); if (h) h.remove(); if (panelFrom && panelFrom.isConnected) panelFrom.focus(); panelFrom = null; }
  async function readStatus() { try { const st = await api("/api/status"); SIDE = st.side; URLS = { app: st.app, my: st.my }; CLOSED = !st.signin_open; WATCH = st.keeps_watch && st.watch || null; HOP = !!st.hop; OWN = !!st.own; NEEDS = String(st.needs || ""); if (st.legal) LINKS = st.legal; } catch (x) {} }
  async function boot() {
    await readStatus();
    // Open from the Keeps Watch account page didn't work: show our sign-in page, also when someone is signed in here.
    const WHY = { signin: "That didn't open. Sign in here, or press Open again in Keeps Watch.", nohouse: "This account can't open a house here. Ask the house owner to add you in Keeps Watch.", notsetup: "Your house isn't set up yet. If you see Create account, choose it and pick your company. If not, write to hello@keepscommunity.com." }[route().name];
    if (WHY && SIDE === "app") { history.replaceState(null, "", "/"); SI.err = WHY; return signin(); }
    if (location.pathname === "/signin/email") { if (one()) return signin(); history.replaceState(null, "", "/"); }
    try { ME = await api("/api/me"); }
    catch (e) { if (e.status === 401) return signin(); app.innerHTML = `<div class="col">${errorBox(e.message)}</div>`; return; }
    if (!ME.user.name && !(ME.houses.length && ME.houses.every((x) => x.role === "viewer"))) return viewName(); // a look-only person changes nothing, not a name either
    const back = sess.get("kc_back"); if (back && route().name !== "pick") { sess.set("kc_back", ""); if (SIDE === "app" && !location.hash && BACK.test(back)) history.replaceState(null, "", "/" + back); }
    const pick = store.get("kc_house"), h = ME.houses.find((x) => x.id === pick) || ME.houses[0];
    if (!h) return viewNoHouse();
    HID = h.id; store.set("kc_house", HID);
    // Straight from the sign-in to the list of houses, also when the last one is paused or closed.
    if ((h.suspended || h.closed) && route().name === "pick" && ME.houses.length > 1) { H = null; app.innerHTML = `<div class="col">${WM()}${viewPick()}${outBtn}</div>`; return; }
    if (h.suspended) return viewSuspended(h);
    if (h.closed) return viewClosed(h);
    try { await loadHouse(); } catch (e) { if (e.code === "house_suspended") return viewSuspended({ ...h, suspended: "staff" }); if (e.code === "house_closed") return viewClosed({ ...h, closed: "staff" }); if (e.status === 403) { store.set("kc_house", ""); return boot(); } app.innerHTML = `<div class="col">${errorBox(e.message)}</div>`; return; }
    render();
  }
  window.addEventListener("hashchange", () => { if (H) render(); });

  // ---- actions (one listener; no inline handlers) ----
  const STALE = ["changed", "closed", "has_votes", "bought", "on_list", "not_free", "guest_booked"]; // the page was behind: say it, and show how it is now
  async function act(fn, ok) { try { await fn(); if (ok) toast(ok); PANEL = null; await loadHouse(); await render(); } catch (e) { if (e.status === 401 || SHUT.includes(e.code)) return boot(); toast(e.message); if (STALE.includes(e.code)) { PANEL = null; await loadHouse().catch(() => {}); await render(); } } }
  const inCard = (el) => !!el.closest("keeps-signin[app]");
  app.addEventListener("submit", async (ev) => {
    const f = ev.target; if (inCard(f)) return; // the Keeps Watch card runs its own forms and buttons
    ev.preventDefault();
    if (f.dataset.f === "email" || f.dataset.f === "code") return signinSubmit(f);
    const d = Object.fromEntries(new FormData(f)); const k = f.dataset.f;
    // Our own line under an empty box, not the browser's bubble.
    const need = (name, msg) => { const i = f.elements[name], l = i.closest("label"); l.querySelectorAll(".f-err").forEach((x) => x.remove()); i.removeAttribute("aria-invalid"); if (String(i.value).trim()) return true; l.insertAdjacentHTML("beforeend", `<span class="f-err" role="alert">${msg}</span>`); i.setAttribute("aria-invalid", "true"); i.focus(); return false; };
    if (k === "firstname") { if (!String(d.name || "").trim()) return toast("Enter your name."); try { await api("/api/me", "POST", d); return boot(); } catch (e) { return toast(e.message); } }
    if (k === "post") return act(() => api(`/api/h/${HID}/posts`, "POST", { body: d.body, investors: !!d.investors }), d.investors ? "Posted, and shared with investors." : "Posted.");
    if (k === "reply") return act(() => api(`/api/h/${HID}/posts/${f.dataset.id}/replies`, "POST", { body: d.body }), "Replied.");
    if (k === "task") return act(() => api(`/api/h/${HID}/tasks`, "POST", { title: d.title, owner_id: d.owner_id || null, due: d.due || null, safety: !!d.safety }), "Task added.");
    if (k === "decision") return act(() => api(`/api/h/${HID}/decisions${f.dataset.id ? "/" + f.dataset.id : ""}`, "POST", { title: d.title, body: d.body, closes_at: endOfDay(d.day) }), f.dataset.id ? "Saved." : "Proposed. The house can vote now.");
    if (k === "away") return act(() => api(`/api/h/${HID}/away${f.dataset.id ? "/" + f.dataset.id : ""}`, "POST", { first_day: d.first_day, last_day: d.last_day, note: d.note }), "Saved.");
    if (k === "offer") { const f2 = new FormData(f), z = f2.getAll("z"); return act(async () => api(`/api/h/${HID}/offers`, "POST", { price: cents(d.price), periods: f2.getAll("a").map((a, i) => ({ first_night: a, leaves_on: z[i] })), guest_note: d.guest_note, ask_first: d.ask === "1" }), "Your room is offered."); }
    if (k === "pay") return act(async () => { const j = await api(`/api/h/${HID}/pay`, "POST", { app: d.app, name: d.name }); PF = { cid: j.cid, bind: j.bind, demo: j.demo_code || "" }; }, "");
    if (k === "paycode") return act(async () => { await api(`/api/h/${HID}/pay`, "POST", { cid: PF.cid, bind: PF.bind, code: d.code }); PF = null; }, PF.remove ? "Removed." : "Saved.");
    if (k === "payprice") return act(async () => api(`/api/h/${HID}/pay/price`, "POST", { bookable_id: f.dataset.id, price: cents(d.price) }), "Saved.");
    if (k === "freedates") { Object.assign(RF, { a: d.a, z: d.z, free: null, made: null }); return render(); }
    if (k === "staylink" || k === "ownlink" || k === "askroom") { const a = k !== "askroom" || need("about", "Write what they should know about your friend."), b = k === "staylink" || (need("z", "Pick a day.") && need("a", "Pick a day.")); if (!need("friend", "Write your friend's name.") || !a || !b) return; }
    if (k === "ownlink") return act(async () => { OF = (await api(`/api/h/${HID}/stays/own`, "POST", { away_id: f.dataset.id, first_night: d.a, leaves_on: d.z, friend: d.friend })).id; window.scrollTo(0, 0); }, "");
    if (k === "askroom") return act(() => api(`/api/h/${HID}/stays/ask`, "POST", { away_id: f.dataset.id, first_night: d.a, leaves_on: d.z, friend: d.friend, about: d.about }), "Asked. The answer shows here.");
    if (k === "staylink") return act(async () => { const j = await api(`/api/h/${HID}/stays`, "POST", { room: d.room, first_night: RF.a, leaves_on: RF.z, friend: d.friend }); Object.assign(RF, { a: "", z: "", free: null, room: "", made: j.id }); window.scrollTo(0, 0); }, "");
    if (k === "buy") { await act(() => api(`/api/h/${HID}/shopping`, "POST", { name: d.name }), "It's on the list."); const i = $("form[data-f=buy] input", app); if (i) i.focus(); return; }
    if (k === "basic") { const keep = PANEL; await act(() => api(`/api/h/${HID}/shopping/basics`, "POST", { name: d.name }), "Added to the basics."); PANEL = keep; return showPanel(); }
    if (k === "story") { const b = f.querySelector("button.primary"); b.disabled = true;
      try { const j = await api(`/api/h/${HID}/news${ST.old ? "/" + ST.old.id : ""}`, "POST", { headline: d.headline, body: d.body, name: d.name, public_ok: d.public_ok === "1", photo: ST.photo }); toast("Saved. The house can read it now."); location.hash = "#/news/" + (ST.old ? ST.old.id : j.id); }
      catch (e) { b.disabled = false; if (e.status === 401 || SHUT.includes(e.code)) return boot(); toast(e.message); } return; }
    if (k === "setrooms") {
      const have = new Set(H.rooms.map((r) => r.name.toLowerCase())), list = [...new Map(String(d.rooms || "").split("\n").map((x) => x.trim().slice(0, 60)).filter((x) => x && !have.has(x.toLowerCase())).map((x) => [x.toLowerCase(), x])).values()];
      if (!list.length && !H.rooms.length && !need("rooms", "Write your first room.")) return; if (list.length > 60) return toast("Add 60 rooms at most at one time.");
      const btn = f.querySelector("button.primary"); btn.disabled = true; // one by one; what is written stays, and a second press adds only the rest
      return act(async () => { try { for (const name of list) await api(`/api/h/${HID}/rooms`, "POST", { name }); const { things } = await api(`/api/h/${HID}/bookings`); if (d.guest && !things.some((t) => t.mode === "night")) await api(`/api/h/${HID}/bookables`, "POST", { name: "Guest room", mode: "night" }); if (!d.guest && !things.some((t) => t.mode === "night")) await api(`/api/h/${HID}/setup`, "POST", { skip: "book" }); } catch (e) { btn.disabled = false; await loadHouse().catch(() => {}); throw e; } }, "Added."); }
    if (k === "thing") return act(() => api(`/api/h/${HID}/bookables`, "POST", d), "Added.");
    if (k === "team") return act(async () => { const j = await api(`/api/h/${HID}/team`, "POST", { email: d.email, role: d.role }); toast(j.sent === false ? `Added, but the email didn't go out. Tell ${d.email} to sign in at ${bare(URLS.app)}.` : "Saved."); });
    if (k === "invite") return act(async () => { const j = await api(`/api/h/${HID}/invites`, "POST", { email: d.email, ...readTags(d) }); toast(j.sent === false ? `The invite is ready, but the email didn't go out. Ask ${d.email} to sign in at ${bare(URLS.my)}.` : `Invite sent to ${d.email}.`); });
    if (k === "tags") return act(() => api(`/api/h/${HID}/members/${f.dataset.id}/tags`, "POST", readTags(d)), "Tags saved.");
    if (k === "room") return act(() => api(`/api/h/${HID}/rooms`, "POST", d), "Room added.");
    if (k === "set") return saveSet(f, () => api(`/api/h/${HID}/settings`, "POST", d));
    if (k === "me") return saveSet(f, async () => { await api("/api/me", "POST", d); ME.user.name = String(d.name).trim(); });
    if (k === "book") {
      const t = (await api(`/api/h/${HID}/bookings`)).things.find((x) => x.id === BK.thing); let start, end;
      if (t.mode === "night") { start = d.start; end = d.end; }
      else { const p = [...BK.pick].sort(); for (let i = 1; i < p.length; i++) if (Date.parse(p[i] + ":00Z") - Date.parse(p[i - 1] + ":00Z") !== t.slot_minutes * 60000) return toast("Pick one slot, or several in a row."); start = p[0]; end = new Date(Date.parse(p[p.length - 1] + ":00Z") + t.slot_minutes * 60000).toISOString().slice(0, 16); }
      return act(async () => { await api(`/api/h/${HID}/bookings`, "POST", { bookable_id: t.id, start, end, note: d.note }); BK.pick = []; }, "Booked.");
    }
  });
  app.addEventListener("input", (ev) => { const l = ev.target.closest("label"), er = l && l.querySelector(".f-err"); if (er) { er.remove(); ev.target.removeAttribute("aria-invalid"); } const f = ev.target.form, b = f && f.dataset.f === "story" && $("[data-show]", app); if (b) b.innerHTML = showCard(); });
  app.addEventListener("change", async (ev) => { const el = ev.target;
    if (el.dataset.storyPhoto !== undefined) { const file = el.files && el.files[0]; el.value = ""; return file && storyPhoto(file); }
    if (el.dataset.room !== undefined) { RF.room = el.value; const p = $("[data-pick]", app); if (p) p.textContent = el.dataset.room; const q = $("dd[data-price]", app); if (q) q.textContent = el.dataset.price; return; }
    if (el.dataset.logo !== undefined) { const file = el.files && el.files[0]; el.value = ""; return file && sendLogo(file); }
    if (el.dataset.sw === "hide") { store.set("kc_hide", el.checked ? "1" : ""); return render(); }
    if (el.dataset.sw) { const on = el.checked; el.disabled = true; return act(() => api(`/api/h/${HID}/settings`, "POST", { [el.dataset.sw]: on }), on ? "Residents see them now." : "Residents don't see them now.").then(() => { el.disabled = false; if (el.isConnected) el.checked = !on; }); }
    const line = el.form && el.form.querySelector("[data-access]"); if (line) { const d = new FormData(el.form); line.textContent = accessLine(d.get("stay"), d.get("investor")); } const sees = el.form && el.form.querySelector("[data-sees]"); if (sees) sees.textContent = new FormData(el.form).get("investors") ? SEES_INV : SEES; if (el.dataset.a === "day") { BK.day = el.value || today(); BK.pick = []; render(); } });
  app.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-a]"); if (!b || b.tagName === "INPUT" || inCard(b)) return;
    const a = b.dataset.a, idv = b.dataset.id, v = b.dataset.v;
    if (a === "change") { SI.view = "email"; SI.err = ""; return signin(); }
    if (a === "resend") { try { Object.assign(SI, await askCode()); toast("A new code is on its way."); } catch (e) { SI.err = e.message; } return signin(); }
    if (a === "goto") { app.querySelectorAll("[data-a=goto]").forEach((x) => (x.disabled = true)); return goTo(v); }
    if (a === "reload") return boot();
    if (a === "nodownload") return toast("This is the SAMPLE house. In your own house this saves a file.");
    if (a === "signout" && SAMPLE) return toast("This is the SAMPLE house. There is nothing to sign out of.");
    if (a === "signout") { await api("/api/signout", "POST").catch(() => ({})); return location.assign("/"); }
    if (a === "reveal") { const s = document.createElement("span"); s.textContent = b.dataset.t; b.replaceWith(s); return; }
    if (a === "theme") { store.set("kc_theme", v); applyTheme(); return render(); }
    if (a === "open") { const back = sess.get("kc_back"); sess.set("kc_back", ""); store.set("kc_house", idv); location.hash = SIDE === "app" && BACK.test(back || "") ? back : "#/home"; return boot(); }
    if (a === "accept") { try { const j = await api(`/api/invites/${idv}/accept`, "POST"); store.set("kc_house", j.id); location.hash = "#/home"; return boot(); } catch (e) { return toast(e.message); } }
    if (a === "seen") return act(() => api(`/api/h/${HID}/notes/${idv}/seen`, "POST"), "");
    if (a === "night") { const s = $("input[name=start]", app), e = $("input[name=end]", app); if (s) { s.value = v; if (e && (!e.value || e.value <= v)) { const n = new Date(v + "T12:00:00"); n.setDate(n.getDate() + 1); e.value = n.toLocaleDateString("en-CA"); } s.focus(); } return; }
    if (a === "panel") { panelFrom = b; PANEL = { kind: v, id: idv || "" }; return showPanel(); }
    if (a === "closepanel") return closePanel();
    if (a === "week") { BK.week = Math.max(0, BK.week + Number(v)); BK.pick = []; return render(); }
    if (a === "thing") { BK.thing = idv; BK.pick = []; return render(); }
    if (a === "slot") {
      // One slot, or several in a row on the same day: a slot on another day starts a new pick.
      if (BK.pick.includes(v)) BK.pick = BK.pick.filter((x) => x !== v);
      else BK.pick = BK.pick.length && BK.pick[0].slice(0, 10) === v.slice(0, 10) ? [...BK.pick, v].sort() : [v];
      const sc = window.scrollY; await render(); window.scrollTo(0, sc); return;
    }
    if (a === "take") return act(() => api(`/api/h/${HID}/tasks/${idv}/take`, "POST"), "It's yours.");
    if (a === "done") return act(() => api(`/api/h/${HID}/tasks/${idv}/done`, "POST", { done: v === "1" }), v === "1" ? "Done." : "Marked not done.");
    if (a === "moreper") { const l = $("[data-pers]", app); if (l.children.length < 12) { l.insertAdjacentHTML("beforeend", period()); l.lastElementChild.querySelector("input").focus(); } else toast("12 periods at most at one time."); return; }
    if (a === "lessper") { const l = $("[data-pers]", app), p = b.closest("[data-per]"); if (l.children.length > 1) p.remove(); else p.querySelectorAll("input").forEach((i) => { i.value = ""; }); return; }
    if (a === "answer") return act(() => api(`/api/h/${HID}/stays/${idv}/answer`, "POST", { yes: v === "1" }), v === "1" ? "You said yes. The person who asked can send the link now." : "You said no.");
    if (a === "paid") return act(() => api(`/api/h/${HID}/stays/${idv}/paid`, "POST", { paid: v === "1" }), v === "1" ? "Marked as paid." : "Marked as not paid.");
    if (a === "paystop") { PF = null; return render(); }
    if (a === "setupskip") return act(() => api(`/api/h/${HID}/setup`, "POST", { skip: v }), "Skipped.");
    if (a === "setuphide") return act(() => api(`/api/h/${HID}/setup`, "POST", { hide: v === "1" }), v === "1" ? "Hidden. You find it in Settings." : "It is on Home again.");
    if (a === "nophoto") { ST.photo = null; ST.src = ""; $("[data-ph]", app).innerHTML = photoField(); $("[data-show]", app).innerHTML = showCard(); return; }
    if (a === "copylink") { try { await navigator.clipboard.writeText(v); return toast("Copied."); } catch { return toast("Copy the link from the page."); } }
    if (a === "got") return act(() => api(`/api/h/${HID}/shopping/${idv}/got`, "POST", { got: v === "1" }), v === "1" ? "Thanks. It's off the list." : "It's back on the list.");
    if (a === "need") return act(() => api(`/api/h/${HID}/shopping/basics/${idv}/need`, "POST"), "It's on the list.");
    if (a === "vote") return act(() => api(`/api/h/${HID}/decisions/${idv}/vote`, "POST", { choice: v, edits: Number(b.dataset.n) }), "Your vote is in.");
    if (a === "pin") return act(() => api(`/api/h/${HID}/posts/${idv}/pin`, "POST", { pinned: v === "1" }), v === "1" ? "Pinned." : "Unpinned.");
    if (a === "share") return act(() => api(`/api/h/${HID}/posts/${idv}/investors`, "POST", { shared: v === "1" }), v === "1" ? "Shared with investors." : "No longer shared with investors.");
    // Deletes and removals confirm in place (no pop-ups).
    const confirms = { payremove: ["Remove it? We email you a code first.", "Email me a code", async () => { const j = await api(`/api/h/${HID}/pay`, "POST", { remove: true }); PF = { cid: j.cid, bind: j.bind, demo: j.demo_code || "", remove: true }; }, ""], delstory: ["Take this story down? It is gone at once, with its photo.", "Take down", () => api(`/api/h/${HID}/news/${idv}`, "DELETE").then(() => { location.hash = "#/news"; }), "The story is down."], delphoto: ["Take the photo down? It is gone at once.", "Take down", () => api(`/api/h/${HID}/news/${idv}/photo`, "DELETE"), "The photo is down."],
      pageon: ["Turn it on? Then anyone with the link can read the stories whose writers said yes.", "Turn on", () => api(`/api/h/${HID}/news/page`, "POST", { on: true }), "The public page is on."], pageoff: ["Turn it off? The link stops working at once.", "Turn off", () => api(`/api/h/${HID}/news/page`, "POST", { on: false }), "The public page is off."], delbuy: ["Remove it from the list?", "Remove", () => api(`/api/h/${HID}/shopping/${idv}`, "DELETE"), "Removed."], delbasic: ["Remove it from the basics?", "Remove", () => api(`/api/h/${HID}/shopping/basics/${idv}`, "DELETE"), "Removed."], takeback: [Number(b.dataset.n) ? "Take it back? The open link or question for your room ends too." : "Take this period back? Who's home then shows you as home.", "Take back", () => api(`/api/h/${HID}/away/${idv}`, "DELETE"), "Your room is not offered on those nights any more."], stoplink: ["Stop it? The link closes at once.", "Stop", () => api(`/api/h/${HID}/stays/${idv}/stop`, "POST"), "Stopped."], cancelstay: ["Cancel this stay? We email the guest, and the room is free again.", "Cancel the stay", () => api(`/api/h/${HID}/stays/${idv}/cancel`, "POST").then((j) => { if (j.told === false) setTimeout(() => toast("The email to the guest didn't go out. Tell them yourself."), 50); }), "The stay is cancelled."], delaway: ["Remove these days?", "Remove", () => api(`/api/h/${HID}/away/${idv}`, "DELETE"), "Removed."], withdraw: ["Withdraw this proposal? It can't be opened again.", "Withdraw", () => api(`/api/h/${HID}/decisions/${idv}/withdraw`, "POST"), "Withdrawn."], delpost: ["Delete this post?", "Delete", () => api(`/api/h/${HID}/posts/${idv}`, "DELETE").then(() => { location.hash = "#/board"; }), "Post deleted."],
      delreply: ["Delete this reply?", "Delete", () => api(`/api/h/${HID}/replies/${idv}`, "DELETE"), "Reply deleted."], deltask: ["Delete this task?", "Delete", () => api(`/api/h/${HID}/tasks/${idv}`, "DELETE"), "Task deleted."],
      cancelbk: [b.dataset.other ? `Cancel ${b.dataset.other}'s booking? They see your reason.` : "Cancel this booking?", "Cancel booking", () => api(`/api/h/${HID}/bookings/${idv}${b.dataset.other ? "?reason=" + encodeURIComponent(($("[data-reason]", host) || {}).value || "") : ""}`, "DELETE"), "Booking cancelled."], delthing: ["Remove this from bookings?", "Remove", () => api(`/api/h/${HID}/bookables/${idv}`, "DELETE"), "Removed."],
      delroom: ["Remove this room?", "Remove", () => api(`/api/h/${HID}/rooms/${idv}`, "DELETE"), "Room removed."], uninvite: ["Cancel this invite?", "Cancel invite", () => api(`/api/h/${HID}/invites/${idv}`, "DELETE"), "Invite cancelled."],
      offteam: [`Take ${idv} off the team? They are signed out at once.`, "Remove", () => api(`/api/h/${HID}/team`, "POST", { email: idv, remove: true }), "Removed."],
      dellogo: ["Remove the logo?", "Remove", () => api(`/api/h/${HID}/logo`, "DELETE"), "Logo removed."],
      remove: [`Remove ${b.dataset.name || "this person"} from the house?`, "Remove", () => api(`/api/h/${HID}/members/${idv}`, "DELETE"), "Removed. Their access to this house has ended."],
      role: [v === "admin" ? "Make this person an admin until they sign out? For good, change their role in Keeps Watch." : "Take the admin role away?", v === "admin" ? "Make admin" : "Make staff", () => api(`/api/h/${HID}/staff/${idv}`, "POST", { role: v }), "Saved."],
      unstaff: [`Clear ${b.dataset.name || "this person"} from this list? Remove them in Keeps Watch first.`, "Clear", () => api(`/api/h/${HID}/staff/${idv}`, "DELETE"), "Cleared."],
      leave: ["Leave this house?", "Leave", async () => { await api(`/api/h/${HID}/leave`, "POST"); store.set("kc_house", ""); }, "You left the house."] };
    if (confirms[a]) {
      const [q, label, go, done] = confirms[a], host = b.closest(".row, .actions, p") || b.parentElement;
      if (host.querySelector(".confirm-btns")) return;
      host.insertAdjacentHTML("beforeend", `<span class="confirm-btns" role="group" aria-label="${esc(q)}"><span class="sub">${esc(q)}</span>${a === "cancelbk" && b.dataset.other ? `<input data-reason maxlength="200" placeholder="Reason, e.g. the plumber needs the room" aria-label="Reason">` : ""}<button type="button" class="btn small" data-no>Keep</button><button type="button" class="btn small danger" data-yes>${esc(label)}</button></span>`);
      const box = host.querySelector(".confirm-btns"); b.hidden = true; (box.querySelector("[data-reason]") || box.querySelector("[data-yes]")).focus();
      box.querySelector("[data-no]").onclick = (e) => { e.stopPropagation(); box.remove(); b.hidden = false; b.focus(); };
      box.querySelector("[data-yes]").onclick = async (e) => { e.stopPropagation(); if (a === "leave") { try { await go(); toast(done); return boot(); } catch (x) { box.remove(); return toast(x.message); } } act(go, done); };
    }
  });
  document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("pv")) { e.preventDefault(); return e.target.click(); } if (e.key === "Escape") { const c = $(".confirm-btns"); if (c) { const t = c.parentElement.querySelector("[hidden][data-a]"); c.remove(); if (t) { t.hidden = false; t.focus(); } return; } if (PANEL) closePanel(); } });
  boot();
})();
