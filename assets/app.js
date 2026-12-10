/* 我们家的旅行计划 —— 纯静态单页应用（无需构建） */
(function () {
  "use strict";

  const CFG = window.SITE_CONFIG || {};
  const app = document.getElementById("app");
  const topnav = document.getElementById("topnav");
  const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
  const MODES = {
    walk: ["🚶", "步行", "walking"], subway: ["🚇", "地铁", "transit"], jr: ["🚃", "JR", "transit"], train: ["🚆", "电车", "transit"],
    monorail: ["🚝", "单轨", "transit"], taxi: ["🚕", "打车", "driving"], bus: ["🚌", "巴士", "transit"], shuttle: ["🚐", "接驳车", "driving"]
  };
  const CAT = { shop: ["🛍️", "购物"], kids: ["🧸", "孩子"], sight: ["🌸", "景点"], food: ["🍙", "吃"] };
  const TABS = [["itinerary", "行程", "🗓️"], ["decisions", "决策", "⚖️"], ["todo", "预订", "🔖"], ["budget", "预算", "💴"], ["guide", "参考", "📖"], ["requests", "请求", "💬"]];
  const AREAS = [
    ["银座", 35.6717, 139.765, 1], ["东京站", 35.6812, 139.7671, 1], ["浅草", 35.7148, 139.7967, 1], ["晴空塔", 35.7101, 139.8107, 1],
    ["上野", 35.7138, 139.7773, 1], ["秋叶原", 35.6984, 139.7731, 1], ["新宿", 35.6896, 139.7006, 1], ["涩谷", 35.658, 139.7016, 1],
    ["原宿", 35.6702, 139.7027, 1], ["表参道", 35.6654, 139.7121, 2], ["池袋", 35.7295, 139.7109, 1], ["六本木", 35.6628, 139.7314, 2],
    ["东京塔", 35.6586, 139.7454, 2], ["台场", 35.627, 139.775, 2], ["品川", 35.6285, 139.7388, 2], ["中野", 35.7058, 139.6657, 1],
    ["吉祥寺", 35.7031, 139.5797, 1], ["三鹰", 35.7027, 139.5607, 2], ["羽田机场", 35.5494, 139.7798, 1], ["皇居", 35.6852, 139.7528, 1],
    ["河口湖", 35.508, 138.755, 1], ["山中湖", 35.415, 138.87, 1], ["本栖湖", 35.465, 138.59, 1], ["富士山", 35.3606, 138.7274, 1]
  ];
  const YAMANOTE = [[35.6812,139.7671],[35.6917,139.7709],[35.6984,139.7731],[35.7075,139.7748],[35.7138,139.7773],[35.7211,139.778],[35.7281,139.771],[35.732,139.7668],[35.7381,139.7608],[35.7365,139.747],[35.7334,139.7393],[35.7317,139.7287],[35.7295,139.7109],[35.7212,139.7066],[35.7128,139.7038],[35.7012,139.7],[35.6896,139.7006],[35.683,139.702],[35.6702,139.7027],[35.658,139.7016],[35.6467,139.7101],[35.6339,139.7157],[35.6262,139.7236],[35.6197,139.7286],[35.6285,139.7388],[35.6355,139.7407],[35.6457,139.7476],[35.6555,139.757],[35.6663,139.7583],[35.675,139.763],[35.6812,139.7671]];

  const NEAR_FIRST = 6;
  const cache = {};
  let map = null;
  let mapMode = localStorage.getItem("mapMode3") || "route";

  document.getElementById("site-title").textContent = CFG.siteTitle || "我们家的旅行计划";

  /* ---------- 离线 ---------- */
  const canOffline = "serviceWorker" in navigator && /^https?:$/.test(location.protocol);
  if (canOffline) navigator.serviceWorker.register("sw.js").catch((e) => console.warn("sw", e));
  const offTag = document.getElementById("offline-tag");
  const showNet = () => { if (offTag) offTag.hidden = navigator.onLine; };
  window.addEventListener("online", showNet); window.addEventListener("offline", showNet); showNet();

  /* ---------- helpers ---------- */
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  async function getJSON(url) {
    if (cache[url]) return cache[url];
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(url + " " + r.status);
    return (cache[url] = await r.json());
  }
  const jstDate = (s) => new Date(s + "T12:00:00+09:00");
  const wd = (dateStr) => jstDate(dateStr).getUTCDay();
  const md = (dateStr) => { const d = jstDate(dateStr); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
  const dayLabel = (dateStr) => `${md(dateStr)} 周${WEEK[wd(dateStr)]}`;
  const daysUntil = (iso) => Math.ceil((new Date(iso + (iso.length === 10 ? "T00:00:00+09:00" : "")).getTime() - Date.now()) / 86400000);
  const itemTime = (day, it) => new Date(`${day.date}T${it.time}:00+09:00`).getTime();
  function todayIndex(trip) {
    const now = Date.now();
    return trip.days.findIndex((d) => { const s = new Date(d.date + "T00:00:00+09:00").getTime(); return now >= s && now < s + 86400000; });
  }
  function nowItemIndex(day) { let idx = -1; day.items.forEach((it, i) => { if (itemTime(day, it) <= Date.now()) idx = i; }); return idx; }
  function distM(a, b) {
    const R = 6371000, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const walkMin = (m) => Math.max(1, Math.round((m * 1.3) / 80));
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m / 50) * 50} 米` : `${(m / 1000).toFixed(1)} 公里`);
  const yuan = (n) => Math.round(n).toLocaleString("zh-CN") + " 元";
  function withCny(trip, s) {
    const k = (trip.rate && trip.rate.jpyToCny) || 0.0417;
    return esc(s).replace(/¥\s?([\d,]+)/g, (m, n) => `${m}<span class="cny">≈${Math.round(parseInt(n.replace(/,/g, ""), 10) * k)}元</span>`);
  }
  function closedOn(hours, dateStr) {
    if (!hours) return false;
    const w = WEEK[wd(dateStr)];
    const m = String(hours).match(/((?:周[一二三四五六日][、/·]?)+)(?:闭馆|休馆|休园|休息|休市|休)/g);
    return !!(m && m.some((seg) => seg.includes("周" + w)));
  }
  const places = (items) => items.filter((x) => !x.hideMarker && x.lat != null);
  const dedupe = (pts) => pts.filter((p, i) => i === 0 || p.lat !== pts[i - 1].lat || p.lng !== pts[i - 1].lng);
  const gmap = (p) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  const amap = (p, name) => `https://maps.apple.com/?ll=${p.lat},${p.lng}&q=${encodeURIComponent(name || "")}`;
  const gdir = (a, b, mode) => `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&travelmode=${mode || "transit"}`;
  const gRouteUrl = (pts) => "https://www.google.com/maps/dir/" + dedupe(pts).map((p) => `${p.lat},${p.lng}`).join("/");
  const gPlaceEmbed = (p, name) => `https://maps.google.com/maps?output=embed&z=16&q=${p.lat},${p.lng}(${encodeURIComponent(name || "")})`;
  function gRouteEmbed(pts) {
    const d = dedupe(pts);
    if (d.length < 2) return d.length ? gPlaceEmbed(d[0], d[0].title) : "";
    return `https://maps.google.com/maps?output=embed&saddr=${d[0].lat},${d[0].lng}&daddr=` + d.slice(1).map((p) => `${p.lat},${p.lng}`).join("+to:");
  }
  const issueNewUrl = (title, body) =>
    `https://github.com/${CFG.owner}/${CFG.repo}/issues/new?template=request.yml` + (title ? `&title=${encodeURIComponent(title)}` : "") + (body ? `&detail=${encodeURIComponent(body)}` : "");
  const setRoute = (parts) => { location.hash = "#/" + parts.filter((p) => p !== undefined && p !== null && p !== "").join("/"); };
  const hotelOf = (trip, key) => (trip.hotels && key ? trip.hotels[key] : null);
  const short = (title) => title.split(" · ")[0].split("（")[0].split(" & ")[0];

  function computeNearby(trip, day) {
    const radius = (trip.spotRadiusKm || 2) * 1000;
    let centers = day.items.filter((x) => !x.hideMarker && !x.hotel && x.type !== "flight" && x.lat != null);
    if (!centers.length) centers = places(day.items);
    const out = [];
    (trip.spots || []).forEach((sp) => {
      let best = null;
      centers.forEach((c) => { const d = distM(c, sp); if (!best || d < best.d) best = { d, c }; });
      if (best && best.d <= radius && best.d > 40) out.push(Object.assign({}, sp, { dist: best.d, near: short(best.c.title), closed: closedOn(sp.hours, day.date) }));
    });
    return out.sort((a, b) => (a.closed - b.closed) || (a.dist - b.dist));
  }

  /* ---------- router ---------- */
  window.addEventListener("hashchange", route);
  route();
  async function route() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (map) { map.remove(); map._animatingZoom = false; map = null; } // 换页时旧地图可能还在缩放动画中，关掉以免 Leaflet 动画结束回调报错
    try {
      if (!parts.length) return await renderHome();
      await renderTrip(parts[0], parts[1] || "itinerary", parts[2]);
    } catch (e) {
      console.error(e);
      app.innerHTML = `<div class="empty">页面加载出错：${esc(e.message)}</div>`;
    }
  }

  /* ---------- home ---------- */
  async function renderHome() {
    document.body.classList.remove("in-trip");
    document.title = CFG.siteTitle || "我们家的旅行计划";
    topnav.innerHTML = `<a class="btn" href="${issueNewUrl("")}" target="_blank" rel="noopener">提交请求</a>`;
    const { trips } = await getJSON("trips/index.json");
    const years = [...new Set(trips.map((t) => t.year))].sort((a, b) => b - a);
    app.innerHTML = `
      <section class="home-head"><h1>我们家的旅行</h1><p class="muted">每一次家庭旅行的行程、地图、预订和预算都在这里。</p></section>
      ${years.map((y) => `
        <h2 class="year">${y}</h2>
        <div class="trip-list">
          ${trips.filter((t) => t.year === y).map((t) => {
            const cd = daysUntil(t.start.slice(0, 10));
            return `<a class="trip-row" href="#/${esc(t.id)}">
              <span class="trip-emoji">${esc(t.emoji)}</span>
              <span class="trip-main"><b>${esc(t.title)}</b><small>${esc(t.dates)} · ${esc(t.summary)}</small></span>
              <span class="trip-side">${cd > 0 ? `还有 ${cd} 天` : esc(t.status)}</span>
            </a>`;
          }).join("")}
        </div>`).join("")}
      <p class="muted"><a href="${issueNewUrl("新旅行想法：")}" target="_blank" rel="noopener">＋ 提一个新的旅行想法</a></p>`;
  }

  /* ---------- trip shell ---------- */
  async function renderTrip(id, tab, sub) {
    const trip = await getJSON(`trips/${encodeURIComponent(id)}.json`);
    // 酒店坐标统一取 hotels（换酒店时只改一处）
    trip.days.forEach((d) => d.items.forEach((it) => { const h = hotelOf(trip, it.hotel); if (h && h.lat != null) { it.lat = h.lat; it.lng = h.lng; } }));
    document.title = `${trip.title} · ${CFG.siteTitle || "旅行计划"}`;
    topnav.innerHTML = `<a class="btn ghost" href="#/">全部旅行</a><a class="btn" href="${issueNewUrl(`[${trip.title}] `)}" target="_blank" rel="noopener">提交请求</a>`;
    const cd = daysUntil(trip.start.slice(0, 10));
    const ti = todayIndex(trip);
    const openDec = (trip.decisions || []).filter((d) => d.status !== "decided").length;
    const todoState = JSON.parse(localStorage.getItem("todo:" + trip.id) || "{}");
    const soon = (trip.todo || []).filter((t, i) => !todoState[i] && t.due && daysUntil(t.due) <= 30).length;
    const total = (trip.budget || []).reduce((s, b) => s + b.cny, 0);
    const badge = { decisions: openDec, todo: soon };

    app.innerHTML = `
      <header class="trip-head ${tab === "itinerary" && (sub === "all" || (sub === undefined && ti < 0)) ? "" : "compact"}">
        <div>
          <h1>${esc(trip.emoji)} ${esc(trip.title)}</h1>
          <p class="muted">${esc(trip.subtitle)}${trip.travelers ? " · " + esc(trip.travelers) : ""}</p>
        </div>
        <div class="stats">
          <div class="stat"><b>${cd > 0 ? cd : ti >= 0 ? "第" + (ti + 1) : "—"}</b><span>${cd > 0 ? "天后出发" : ti >= 0 ? "天 · 旅行中" : "已结束"}</span></div>
          <a class="stat ${openDec ? "warn" : ""}" href="#/${esc(trip.id)}/decisions"><b>${openDec}</b><span>件待决定</span></a>
          <a class="stat ${soon ? "warn" : ""}" href="#/${esc(trip.id)}/todo"><b>${soon}</b><span>件近期要订</span></a>
          <a class="stat" href="#/${esc(trip.id)}/budget"><b>${total ? (total / 10000).toFixed(1) + "万" : "—"}</b><span>元预算</span></a>
        </div>
      </header>
      <nav class="tabs" aria-label="页面">${TABS.map(([k, l, ic]) => `<a class="tab ${k === tab ? "on" : ""}" href="#/${esc(trip.id)}/${k}"${k === tab ? ' aria-current="page"' : ""}><span class="tab-ic" aria-hidden="true">${ic}</span><span class="tab-l">${l}</span>${badge[k] ? `<i>${badge[k]}</i>` : ""}</a>`).join("")}</nav>
      <section id="body"></section>`;
    const body = document.getElementById("body");
    document.body.classList.add("in-trip");
    const R = { decisions: renderDecisions, todo: renderTodo, budget: renderBudget, guide: renderGuide, requests: renderRequests };
    if (R[tab]) return R[tab](trip, body, sub);
    let dayIdx = sub === undefined ? (ti >= 0 ? ti : "all") : sub === "all" ? "all" : parseInt(sub, 10);
    if (dayIdx !== "all" && !(dayIdx >= 0 && dayIdx < trip.days.length)) dayIdx = "all";
    renderItinerary(trip, body, dayIdx, ti);
  }

  /* ---------- itinerary ---------- */
  /* 每日竖向时间轴：算每段的出发/到达、游玩时长，并做合理性检查 */
  const toMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const durTxt = (m) => (m >= 60 ? `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分` : ""}` : `${m} 分`);
  const KIND = { sight: "play", shop: "play", walk: "play", kids: "play", food: "meal" };
  const KIND_L = { play: ["🎡", "游玩"], meal: ["🍙", "吃饭"], move: ["🚌", "路上"], wait: ["⏳", "候车 / 机动"], other: ["🧳", "手续 / 入住 / 休息"] };
  function analyzeDay(day) {
    const items = day.items, rows = [];
    let prevEnd = null;
    items.forEach((it) => {
      const start = toMin(it.time);
      const dur = it.duration != null ? it.duration : it.end ? toMin(it.end) - start : 0;
      const end = start + dur;
      const r = { start, end, dur, kind: KIND[it.type] || "other", warn: (it.warn || []).slice(), leg: null };
      if (it.leg) {
        const lg = it.leg, min = lg.min || 0;
        const dep = lg.dep ? toMin(lg.dep) : prevEnd != null ? prevEnd : start - min;
        const arr = dep + min;
        r.leg = { dep, arr, min, before: prevEnd != null ? dep - prevEnd : 0, after: start - arr, warn: lg.warn ? [].concat(lg.warn) : [] };
        if (r.leg.before < 0) r.leg.warn.push({ lv: "red", text: `上一项 ${hhmm(prevEnd)} 才结束，赶不上 ${hhmm(dep)} 出发` });
        if (r.leg.after < 0) r.leg.warn.push({ lv: "red", text: `路上要 ${min} 分，${hhmm(arr)} 才到，比计划晚 ${-r.leg.after} 分` });
      } else if (prevEnd != null && start < prevEnd) r.warn.push({ lv: "red", text: `和上一项重叠 ${prevEnd - start} 分` });
      if (it.open && start < toMin(it.open)) r.warn.push({ lv: "amber", text: `${it.open} 才开门，${it.time} 到要等` });
      if (it.last && start > toMin(it.last)) r.warn.push({ lv: "red", text: `最晚 ${it.last} 入场，${it.time} 到已经进不去` });
      if (it.close && end > toMin(it.close)) r.warn.push({ lv: "red", text: `${it.close} 关门，计划待到 ${hhmm(end)}` });
      if (it.hours && closedOn(it.hours, day.date)) r.warn.push({ lv: "red", text: `这天（周${WEEK[wd(day.date)]}）休息` });
      rows.push(r);
      prevEnd = end;
    });
    // 出门时间：离开前一晚住处 → 到达今晚住处
    let s = 0;
    while (s < items.length - 1 && (items[s].hotel || items[s].atHotel) && !items[s].leg) s++;
    const outStart = rows[s].leg ? rows[s].leg.dep : rows[s].start;
    let e = -1;
    for (let k = s + 1; k < items.length; k++) if (day.hotelRef && items[k].hotel === day.hotelRef) { e = k; break; }
    const outEnd = e >= 0 ? rows[e].start : Math.max(...rows.map((r) => r.end));
    const out = outEnd - outStart;
    const clip = (a, b) => Math.max(0, Math.min(b, outEnd) - Math.max(a, outStart));
    const T = { play: 0, meal: 0, move: 0, wait: 0, other: 0 };
    rows.forEach((r) => { T[r.kind] += clip(r.start, r.end); if (r.leg) T.move += clip(r.leg.dep, r.leg.arr); });
    T.wait = Math.max(0, out - T.play - T.meal - T.move - T.other);
    // 汇总提醒
    const warns = [];
    rows.forEach((r, i) => {
      if (r.leg) r.leg.warn.forEach((w) => warns.push(Object.assign({ where: `去「${short(items[i].title)}」的路上` }, w)));
      r.warn.forEach((w) => warns.push(Object.assign({ where: short(items[i].title) }, w)));
    });
    if (out > 600) warns.push({ lv: "amber", where: "全天", text: `出门约 ${durTxt(out)}，超过 10 小时，孩子可能会累` });
    const meals = rows.filter((r) => r.kind === "meal" && r.start < outEnd);
    let last = meals.length && meals[0].start < outStart ? null : outStart;
    meals.forEach((m) => {
      if (last != null && m.start - last > 300) warns.push({ lv: "amber", where: "吃饭", text: `${hhmm(last)}–${hhmm(m.start)} 之间 ${durTxt(m.start - last)} 没安排吃饭，带点零食` });
      last = m.end;
    });
    if (last != null && outEnd - last > 300) warns.push({ lv: "amber", where: "吃饭", text: `${hhmm(last)} 以后到回住处前 ${durTxt(outEnd - last)} 没安排吃饭` });
    warns.sort((a, b) => (a.lv === b.lv ? 0 : a.lv === "red" ? -1 : 1));
    return { rows, T, out, outStart, outEnd, warns };
  }
  const warnHtml = (ws) => ws.map((w) => `<div class="tl-warn ${w.lv === "red" ? "red" : "amber"}">${w.lv === "red" ? "⛔" : "⚠️"} ${esc(w.text)}</div>`).join("");
  const warnLv = (ws) => (ws.some((w) => w.lv === "red") ? " w-red" : ws.length ? " w-amber" : "");
  const gapRow = (m, label) => `<li class="gap"><span class="leg-ic">⏳</span><span class="gap-txt">${label} ${durTxt(m)}</span></li>`;
  function daySummary(day, A) {
    const ks = ["play", "meal", "move", "wait", "other"].filter((k) => A.T[k] > 0);
    return `<div class="tl-sum">
      <div class="tl-sum-h"><b>今天小结</b><span>出门 ${hhmm(A.outStart)}–${hhmm(A.outEnd)}，共 <b>${durTxt(A.out)}</b></span></div>
      <div class="tl-bar">${ks.map((k) => `<span class="b-${k}" style="flex:${A.T[k]}" title="${KIND_L[k][1]} ${durTxt(A.T[k])}"></span>`).join("")}</div>
      <div class="tl-nums">${ks.map((k) => `<span><i class="sw b-${k}"></i>${KIND_L[k][0]} ${KIND_L[k][1]} <b>${durTxt(A.T[k])}</b></span>`).join("")}</div>
      ${A.warns.length ? `<ul class="tl-flags">${A.warns.map((w) => `<li class="${w.lv === "red" ? "red" : "amber"}"><b>${w.lv === "red" ? "⛔" : "⚠️"} ${esc(w.where)}</b>：${esc(w.text)}</li>`).join("")}</ul>` : `<p class="tl-ok">✓ 每段衔接都留了余量，没有发现不合理的地方</p>`}
      ${day.notes && day.notes.length ? `<ul class="tl-notes">${day.notes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    </div>`;
  }

  function dayStrip(trip, dayIdx, ti) {
    return `<div class="strip">
      <a class="pill ${dayIdx === "all" ? "on" : ""}" href="#/${esc(trip.id)}/itinerary/all">一览</a>
      ${trip.days.map((d, i) => `<a class="pill ${i === dayIdx ? "on" : ""}" href="#/${esc(trip.id)}/itinerary/${i}" style="--c:${d.color}">
        <span class="dot"></span>${md(d.date)} ${WEEK[wd(d.date)]}<small>${esc(short(d.title).split(" → ")[0])}</small>${i === ti ? "<em>今天</em>" : ""}${d.pending ? "<em class='q'>待定</em>" : ""}
      </a>`).join("")}
    </div>`;
  }

  function renderItinerary(trip, body, dayIdx, ti) {
    if (dayIdx === "all") return renderOverview(trip, body, ti);
    const day = trip.days[dayIdx];
    const hotel = hotelOf(trip, day.hotelRef);
    const nearby = computeNearby(trip, day);
    const nowIdx = dayIdx === ti ? nowItemIndex(day) : -1;
    const pend = day.pending && (trip.decisions || []).find((d) => d.id === day.pending);
    let n = 0;
    const markerNo = day.items.map((it) => (it.hideMarker || it.hotel ? null : ++n));
    const prevPlace = (i) => { for (let j = i - 1; j >= 0; j--) if (!day.items[j].hideMarker) return day.items[j]; return null; };
    const A = analyzeDay(day);
    const bookCount = day.items.filter((x) => x.book).length;

    body.innerHTML = dayStrip(trip, dayIdx, ti) + `
      <div class="split day-split" style="--c:${day.color}">
          <div class="day-head">
            <div class="day-nav">
              ${dayIdx > 0 ? `<a href="#/${esc(trip.id)}/itinerary/${dayIdx - 1}" aria-label="前一天" title="前一天">‹</a>` : `<span></span>`}
              ${dayIdx < trip.days.length - 1 ? `<a href="#/${esc(trip.id)}/itinerary/${dayIdx + 1}" aria-label="后一天" title="后一天">›</a>` : `<span></span>`}
            </div>
            <div class="muted">第 ${dayIdx + 1} 天 · ${dayLabel(day.date)}${day.holiday ? ` · <span class="hol">${esc(day.holiday)}</span>` : ""}</div>
            <h2>${esc(day.title)}</h2>
            <div class="facts">
              ${hotel ? `<span>🏨 ${esc(hotel.name)}${hotel.provisional ? " <b class='prov'>拟定</b>" : ""}</span>` : ""}
              <span>📍 ${n} 站</span><span>🎡 玩 ${durTxt(A.T.play)} · 🚌 路上 ${durTxt(A.T.move)}</span>${A.warns.length ? `<span class="flagc">⚠️ ${A.warns.length} 处要注意</span>` : ""}${bookCount ? `<span>🔖 ${bookCount} 项要预订</span>` : ""}${nearby.length ? `<span>✨ 附近 ${nearby.filter((x) => !x.closed).length} 处</span>` : ""}
            </div>
            ${pend ? `<a class="banner" href="#/${esc(trip.id)}/decisions">这一天还没定：${esc(pend.title)}。下面是其中一个方案，点这里比较 →</a>` : ""}
          </div>
        <div class="col day-body">
          <ol class="tl">
            ${day.items.map((it, i) => {
              const prev = prevPlace(i), leg = it.leg, m = leg ? MODES[leg.mode] || ["➡️", "前往", "transit"] : null;
              const r = A.rows[i], L = r.leg;
              const legHtml = leg ? `
                ${i > 0 && L.before >= 10 ? gapRow(L.before, "候车 / 机动") : ""}
                <li class="leg${warnLv(L.warn)}">
                  <span class="leg-t">${hhmm(L.dep)}<small>${hhmm(L.arr)}</small></span>
                  <span class="leg-ic">${m[0]}</span>
                  <div class="leg-body">
                  <details><summary><b>${m[1]}</b><span class="mv">路上 ${durTxt(L.min)}</span>${leg.fare ? ` · ${withCny(trip, leg.fare)}` : ""}<span class="leg-sum">${esc(leg.text)}</span></summary>
                    <p>${esc(leg.text)}</p>
                    ${leg.steps ? `<ol class="steps">${leg.steps.map((x) => `<li><span>${(MODES[x.mode] || ["➡️"])[0]}</span>${esc(x.text)}${x.min ? `<b>${x.min} 分</b>` : ""}</li>`).join("")}</ol>` : ""}
                    ${leg.alt ? `<p class="muted">或者：${withCny(trip, leg.alt)}</p>` : ""}
                    ${prev && !it.hideMarker && (prev.lat !== it.lat || prev.lng !== it.lng) ? `<a href="${gdir(prev, it, m[2])}" target="_blank" rel="noopener">在 Google 地图导航 ↗</a>` : ""}
                  </details>
                  ${warnHtml(L.warn)}
                  </div>
                </li>
                ${L.after >= 10 ? gapRow(L.after, "机动 / 排队") : ""}` : (i > 0 && r.start - A.rows[i - 1].end >= 10 ? gapRow(r.start - A.rows[i - 1].end, "空档") : "");
              return legHtml + `
                <li class="stop k-${r.kind}${warnLv(r.warn)} ${i === nowIdx ? "now" : ""}" data-i="${i}">
                  <div class="t">${esc(it.time)}${r.dur ? `<small>${hhmm(r.end)}</small>` : ""}</div>
                  <div class="no">${markerNo[i] || (it.hotel ? "🏨" : "·")}</div>
                  <div class="box">
                    <div class="ttl">${esc(it.title)}${it.book ? `<span class="tag">预订</span>` : ""}</div>
                    ${r.dur ? `<div class="dur">${KIND_L[r.kind][0]} ${KIND_L[r.kind][1]} ${durTxt(r.dur)}</div>` : ""}
                    ${it.hours ? `<div class="sub">🕘 ${esc(it.hours)}</div>` : ""}
                    ${warnHtml(r.warn)}
                    <div class="more">
                      ${it.desc ? `<p>${esc(it.desc)}</p>` : ""}
                      ${it.tips && it.tips.length ? `<ul>${it.tips.map((x) => `<li>${withCny(trip, x)}</li>`).join("")}</ul>` : ""}
                      ${it.hideMarker ? "" : `<div class="links"><a href="${gmap(it)}" target="_blank" rel="noopener">Google 地图</a><a href="${amap(it, it.title)}" target="_blank" rel="noopener">苹果地图</a>${it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener">官网 / 订票</a>` : ""}</div>`}
                    </div>
                  </div>
                </li>`;
            }).join("")}
          </ol>
          ${daySummary(day, A)}
          <p class="note">点一站展开详情。${trip.fareNote ? esc(trip.fareNote) : ""}</p>
          ${nearby.length ? `
          <details class="near" open>
            <summary>附近 ${trip.spotRadiusKm || 2} 公里还值得逛的（${nearby.length}）</summary>
            <div class="near-list">
              ${nearby.map((nb, k) => `
                <button class="nb ${nb.closed ? "closed" : ""} ${k >= NEAR_FIRST ? "extra" : ""}" data-k="${k}">
                  <span class="nb-ic">${(CAT[nb.cat] || CAT.sight)[0]}</span>
                  <span class="nb-main"><b>${esc(nb.name)}</b><small>${nb.closed ? "<em>今天休息</em> · " : ""}🕘 ${esc(nb.hours)}</small><small class="muted">距「${esc(nb.near)}」${fmtDist(nb.dist)} · 步行约 ${walkMin(nb.dist)} 分</small></span>
                </button>`).join("")}
            </div>
            ${nearby.length > NEAR_FIRST ? `<button class="more-btn" type="button">再看 ${nearby.length - NEAR_FIRST} 个（更远一些）</button>` : ""}
            ${trip.hoursNote ? `<p class="note">${esc(trip.hoursNote)}</p>` : ""}
          </details>` : ""}
          <div class="row-btns">
            ${dayIdx > 0 ? `<a class="btn ghost" href="#/${esc(trip.id)}/itinerary/${dayIdx - 1}">← 前一天</a>` : ""}
            ${dayIdx < trip.days.length - 1 ? `<a class="btn ghost" href="#/${esc(trip.id)}/itinerary/${dayIdx + 1}">后一天 →</a>` : ""}
            <a class="btn ghost" href="${issueNewUrl(`[${trip.title}] 第${dayIdx + 1}天（${dayLabel(day.date)}）`)}" target="_blank" rel="noopener">对这一天提建议</a>
          </div>
        </div>
        <div class="col map-col">
          <div class="seg">
            <button data-mode="route" class="${mapMode === "route" ? "on" : ""}">简洁地图</button>
            <button data-mode="google" class="${mapMode === "google" ? "on" : ""}">Google 地图</button>
            <a href="${gRouteUrl(places(day.items))}" target="_blank" rel="noopener">全天路线 ↗</a>
          </div>
          <div class="map" id="map" style="${mapMode === "route" ? "" : "display:none"}"></div>
          <iframe class="map" id="gmap" loading="lazy" referrerpolicy="no-referrer-when-downgrade" style="${mapMode === "google" ? "" : "display:none"}" src="${mapMode === "google" ? gRouteEmbed(places(day.items)) : ""}"></iframe>
          <p class="note">数字 = 今天的顺序 · 小图标 = 附近好逛的（🛍️ 购物 🧸 孩子 🌸 景点）· 绿色环线 = JR 山手线</p>
        </div>
      </div>`;

    const gframe = document.getElementById("gmap");
    const moreBtn = body.querySelector(".more-btn");
    if (moreBtn) moreBtn.addEventListener("click", () => { body.querySelector(".near").classList.add("all"); moreBtn.remove(); });
    let mk = mapMode === "route" ? drawDayMap(trip, day, markerNo, nearby) : null;
    body.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
      mapMode = b.dataset.mode; localStorage.setItem("mapMode3", mapMode);
      body.querySelectorAll(".seg button").forEach((x) => x.classList.toggle("on", x === b));
      document.getElementById("map").style.display = mapMode === "route" ? "" : "none";
      gframe.style.display = mapMode === "google" ? "" : "none";
      if (mapMode === "google" && !gframe.getAttribute("src")) gframe.src = gRouteEmbed(places(day.items));
      if (mapMode === "route" && !map) mk = drawDayMap(trip, day, markerNo, nearby);
    }));
    body.querySelectorAll(".stop").forEach((li) => li.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const i = +li.dataset.i, open = !li.classList.contains("open");
      li.classList.toggle("open", open);
      if (!open) return;
      const it = day.items[i], pl = it.hideMarker ? places(day.items.slice(0, i)).pop() : it;
      if (!pl) return;
      if (mapMode === "google") gframe.src = gPlaceEmbed(pl, pl.title);
      else if (map && mk) {
        if (mk.circle) mk.circle.remove();
        mk.circle = L.circle([pl.lat, pl.lng], { radius: (trip.spotRadiusKm || 2) * 1000, color: day.color, weight: 1.5, dashArray: "5 6", fillOpacity: 0.04, interactive: false }).addTo(map);
        map.flyToBounds(mk.circle.getBounds(), { duration: 0.5 });
        const m = mk.stops[day.items.indexOf(pl)]; if (m) setTimeout(() => m.openPopup(), 550);
      }
    }));
    body.querySelectorAll(".nb").forEach((el) => el.addEventListener("click", () => {
      const nb = nearby[+el.dataset.k];
      if (mapMode === "google") gframe.src = gPlaceEmbed(nb, nb.name);
      else if (map && mk) { map.flyTo([nb.lat, nb.lng], 16, { duration: 0.5 }); const m = mk.spots[+el.dataset.k]; if (m) setTimeout(() => m.openPopup(), 550); }
      if (window.innerWidth <= 900) document.querySelector(".map-col").scrollIntoView({ behavior: "smooth", block: "start" });
    }));
    const act = body.querySelector(".pill.on"); if (act) act.scrollIntoView({ inline: "center", block: "nearest" });
    if (nowIdx >= 0) setTimeout(() => { const el = body.querySelector(".stop.now"); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, 300);
  }

  function renderOverview(trip, body, ti) {
    const decs = trip.decisions || [];
    const regs = regionsOf(trip);
    body.innerHTML = dayStrip(trip, "all", ti) + `
      <div class="split">
        <div class="col">
          <ol class="days">
            ${trip.days.map((d, i) => {
              const h = hotelOf(trip, d.hotelRef), pend = d.pending && decs.find((x) => x.id === d.pending);
              const books = d.items.filter((x) => x.book).length;
              return `<li><a class="day-card ${i === ti ? "today" : ""}" href="#/${esc(trip.id)}/itinerary/${i}" style="--c:${d.color}">
                <span class="dc-date"><b>${md(d.date)}</b><small>周${WEEK[wd(d.date)]}</small>${d.holiday ? `<small class="hol">${esc(d.holiday.split("（")[0])}</small>` : ""}</span>
                <span class="dc-main">
                  <span class="dc-title"><b>${esc(d.title)}</b>${i === ti ? ` <span class="tag hot">今天</span>` : ""}${pend ? ` <span class="tag warn">待定</span>` : ""}${books ? ` <span class="tag">${books} 项预订</span>` : ""}</span>
                  <small class="muted">${places(d.items).filter((x) => !x.hotel).map((x) => esc(short(x.title))).join(" → ")}</small>
                  ${h ? `<small class="dc-hotel">🏨 ${esc(h.short || h.name)}${h.provisional ? " <span class='prov'>拟定</span>" : ""}</small>` : ""}
                </span>
                <span class="dc-go" aria-hidden="true">›</span>
              </a></li>`;
            }).join("")}
          </ol>
          ${canOffline ? `<details class="near offline-card"><summary>📶 在日本没信号也能用</summary>
            <p>1. 把网站加到手机主屏幕：iPhone 用 Safari 打开 → 点「分享」→「添加到主屏幕」；安卓用 Chrome → 右上角菜单 →「添加到主屏幕」。</p>
            <p>2. 出发前连着 Wi-Fi 点下面的按钮，把每天的地图存到手机里（约 ${Math.round(offlineTileUrls(trip).length * 9 / 1024)} MB）。行程、决策、预订、预算这些文字内容打开过一次就会自动存下。</p>
            <div class="row-btns"><button class="btn" type="button" id="save-offline">存下全部地图</button><span class="note" id="offline-msg">${localStorage.getItem("offline:" + trip.id) ? "上次存于 " + localStorage.getItem("offline:" + trip.id) : ""}</span></div>
            <p class="note">Google 地图和“请求”页需要联网；“我的位置”离线也能用（靠手机 GPS）。</p>
          </details>` : ""}
          ${(trip.assumptions || []).length ? `<details class="near"><summary>规划时的前提</summary><ul class="plain">${trip.assumptions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></details>` : ""}
        </div>
        <div class="col map-col">
          ${regs.length > 1 ? `<div class="seg">${regs.map((r, k) => `<button data-r="${k}" class="${k === 0 ? "on" : ""}">${esc(r.name)}</button>`).join("")}<button data-r="all">全程</button></div>` : ""}
          <div class="map" id="map"></div><p class="note">每种颜色是一天 · 点左边的一天进入那一天</p>
        </div>
      </div>`;
    const fitTo = drawOverviewMap(trip, regs);
    const sv = document.getElementById("save-offline");
    if (sv) sv.addEventListener("click", () => saveOffline(trip, sv, document.getElementById("offline-msg")));
    body.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
      body.querySelectorAll(".seg button").forEach((x) => x.classList.toggle("on", x === b));
      fitTo(b.dataset.r === "all" ? null : regs[+b.dataset.r]);
    }));
  }
  // 地区（东京 / 富士山…）：trip.regions 给出名字和中心点，范围按 40 公里内的点自动算
  function regionsOf(trip) {
    const pts = [];
    trip.days.forEach((d) => places(d.items).forEach((x) => pts.push(x)));
    return (trip.regions || []).map((r) => {
      const inside = pts.filter((p) => distM(r, p) <= (r.radiusKm || 40) * 1000);
      return inside.length ? Object.assign({}, r, { bounds: L.latLngBounds(inside.map((p) => [p.lat, p.lng])) }) : null;
    }).filter(Boolean);
  }

  /* ---------- maps ---------- */
  const TILES = [
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}"
  ];
  // 出发前一键把每天要看的地图存到手机：全程 z9–11，每天的范围 z12–15，每一站周围 z16
  function offlineTileUrls(trip) {
    const tx = (lng, z) => Math.floor(((lng + 180) / 360) * 2 ** z);
    const ty = (lat, z) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
    const keys = new Set();
    const box = (s, w, n, e, z0, z1) => { for (let z = z0; z <= z1; z++) for (let x = tx(w, z); x <= tx(e, z); x++) for (let y = ty(n, z); y <= ty(s, z); y++) keys.add(`${z}/${y}/${x}`); };
    const all = [];
    trip.days.forEach((d) => {
      const pts = places(d.items);
      if (!pts.length) return;
      all.push(...pts);
      // 每天：以各站为单位，按 2 公里范围存（跨城市的那天不会把中间整段都存下来）
      pts.forEach((p) => { const dy = 0.02, dx = 0.025; box(p.lat - dy, p.lng - dx, p.lat + dy, p.lng + dx, 12, 15); box(p.lat - 0.004, p.lng - 0.005, p.lat + 0.004, p.lng + 0.005, 16, 16); });
    });
    if (all.length) { const la = all.map((p) => p.lat), ln = all.map((p) => p.lng); box(Math.min(...la), Math.min(...ln), Math.max(...la), Math.max(...ln), 9, 11); }
    const out = [];
    keys.forEach((k) => { const [z, y, x] = k.split("/"); TILES.forEach((t) => out.push(t.replace("{z}", z).replace("{y}", y).replace("{x}", x))); });
    return out;
  }
  async function saveOffline(trip, btn, msg) {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.active) { msg.textContent = "请刷新一次页面再试"; return; }
    const urls = offlineTileUrls(trip);
    btn.disabled = true;
    const ch = new MessageChannel();
    ch.port1.onmessage = ({ data }) => {
      msg.textContent = data.end ? (data.failed === data.total ? "没连上网，连上 Wi-Fi 再点一次" : data.failed ? `存好了，有 ${data.failed} 张没下载成功，可以连上网再点一次` : "全部存好了，没信号也能看每天的地图 ✓") : `正在存 ${data.done} / ${data.total}…`;
      if (data.end) { btn.disabled = false; localStorage.setItem("offline:" + trip.id, new Date().toISOString().slice(0, 10)); }
    };
    reg.active.postMessage({ type: "prefetch", urls }, [ch.port2]);
    // 行程数据也刷新一份
    caches.open("data").then((c) => c.addAll(["trips/index.json", `trips/${trip.id}.json`])).catch(() => {});
  }
  function newMap(trip) {
    map = L.map("map", { zoomControl: true, scrollWheelZoom: false }).setView([35.68, 139.76], 12);
    const clean = L.layerGroup([
      L.tileLayer(TILES[0], { maxNativeZoom: 16, maxZoom: 19, attribution: "Tiles &copy; Esri" }),
      L.tileLayer(TILES[1], { maxNativeZoom: 16, maxZoom: 19, opacity: 0.6 })
    ]);
    const street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    clean.addTo(map);
    const yam = L.layerGroup([L.polyline(YAMANOTE, { color: "#7cb342", weight: 4, opacity: 0.45, interactive: false })]);
    yam.addTo(map);
    const areas = L.layerGroup(AREAS.map(([nm, la, ln, lv]) => L.marker([la, ln], { icon: L.divIcon({ className: "", html: `<div class="area lv${lv}">${nm}</div>`, iconSize: null }), interactive: false, zIndexOffset: -500 })));
    areas.addTo(map);
    const hotels = L.layerGroup();
    Object.values(trip.hotels || {}).forEach((h) => {
      if (h.lat == null) return;
      L.marker([h.lat, h.lng], { icon: L.divIcon({ className: "", html: `<div class="hotel-mk">🏨 ${esc(h.short || "酒店")}${h.provisional ? "<small>拟定</small>" : ""}</div>`, iconSize: null }), zIndexOffset: 400 })
        .bindPopup(`<b>${esc(h.name)}</b>${h.provisional ? "（拟定）" : ""}<br>${esc(h.nights || "")}<br><small>${esc(h.note || "")}</small>`).addTo(hotels);
    });
    hotels.addTo(map);
    L.control.layers({ "简洁": clean, "详细街道": street }, { "中文地名": areas, "山手线（绿色环线）": yam, "酒店": hotels }, { position: "bottomright" }).addTo(map);
    map.on("click", () => map.scrollWheelZoom.enable());
    map.on("zoomend", () => map.getContainer().classList.toggle("z-far", map.getZoom() < 12));
    map.on("zoomend moveend overlayadd baselayerchange", () => requestAnimationFrame(declutter));
    addLocate();
    return map;
  }
  // 地图上的文字互相压住时，按重要性只留一个：站名 > 酒店 > 交通时间 > 地名
  function declutter() {
    if (!map) return;
    const root = map.getContainer(), kept = [];
    const hit = (r) => kept.some((k) => r.left - 2 < k.right && r.right + 2 > k.left && r.top - 1 < k.bottom && r.bottom + 1 > k.top);
    root.querySelectorAll(".num, .leaflet-control").forEach((el) => kept.push(el.getBoundingClientRect()));
    [".hotel-mk", ".leaflet-tooltip.lbl", ".leg-mk", ".spot", ".area.lv1", ".area.lv2"].forEach((sel) => {
      root.querySelectorAll(sel).forEach((el) => {
        el.style.visibility = "";
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        if (sel !== ".spot" && hit(r)) el.style.visibility = "hidden"; else kept.push(r);
      });
    });
  }
  function addLocate() {
    if (!navigator.geolocation) return;
    const ctl = L.control({ position: "topright" });
    ctl.onAdd = () => {
      const b = L.DomUtil.create("button", "locate");
      b.type = "button"; b.textContent = "📍 我的位置";
      L.DomEvent.disableClickPropagation(b);
      b.onclick = () => {
        b.textContent = "定位中…";
        navigator.geolocation.getCurrentPosition((pos) => {
          if (!map) return;
          const ll = [pos.coords.latitude, pos.coords.longitude];
          if (window._me) window._me.remove();
          window._me = L.circleMarker(ll, { radius: 8, color: "#fff", weight: 3, fillColor: "#1a73e8", fillOpacity: 1 }).bindPopup("你在这里").addTo(map);
          map.setView(ll, 15); window._me.openPopup(); b.textContent = "📍 我的位置";
        }, () => { b.textContent = "无法定位"; setTimeout(() => (b.textContent = "📍 我的位置"), 2000); }, { enableHighAccuracy: true, timeout: 10000 });
      };
      return b;
    };
    ctl.addTo(map);
  }
  const numIcon = (n, color) => L.divIcon({ className: "", html: `<div class="num" style="background:${color}">${n}</div>`, iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12] });

  function drawDayMap(trip, day, markerNo, nearby) {
    newMap(trip);
    const pts = [], stops = {}, spots = [];
    let last = null;
    day.items.forEach((it, i) => {
      if (it.hideMarker || it.lat == null) return;
      pts.push([it.lat, it.lng]);
      if (!it.hotel) {
        stops[i] = L.marker([it.lat, it.lng], { icon: numIcon(markerNo[i], day.color), zIndexOffset: 300 })
          .bindPopup(`<b>${esc(it.title)}</b><br>${esc(it.time)}${it.end ? "–" + esc(it.end) : ""}${it.hours ? "<br>🕘 " + esc(it.hours) : ""}`)
          .bindTooltip(esc(short(it.title)), { permanent: true, direction: "right", offset: [10, 0], className: "lbl" })
          .addTo(map);
      }
      if (last && it.leg && (last.lat !== it.lat || last.lng !== it.lng)) {
        const m = MODES[it.leg.mode] || ["➡️"];
        L.marker([(last.lat + it.lat) / 2, (last.lng + it.lng) / 2], { icon: L.divIcon({ className: "", html: `<div class="leg-mk">${m[0]}${it.leg.min ? it.leg.min + "分" : ""}</div>`, iconSize: null }), interactive: false }).addTo(map);
      }
      last = it;
    });
    if (pts.length > 1) L.polyline(pts, { color: day.color, weight: 3, opacity: 0.85, dashArray: "6 7" }).addTo(map);
    nearby.forEach((nb, k) => {
      if (nb.closed) { spots[k] = null; return; }
      spots[k] = L.marker([nb.lat, nb.lng], { icon: L.divIcon({ className: "", html: `<div class="spot">${(CAT[nb.cat] || CAT.sight)[0]}</div>`, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -10] }), zIndexOffset: -100 })
        .bindPopup(`<b>${esc(nb.name)}</b><br>🕘 ${esc(nb.hours)}<br>距「${esc(nb.near)}」${fmtDist(nb.dist)}<br><small>${esc(nb.text || "")}</small><br><a href="${gmap(nb)}" target="_blank" rel="noopener">Google 地图 ↗</a>`).addTo(map);
    });
    // 镜头对准当天要去的几站（不含酒店），否则酒店离得远时几站会挤成一团
    const stopPts = Object.values(stops).map((m) => m.getLatLng());
    const focus = stopPts.length >= 2 ? stopPts : pts;
    const fit = () => { if (!map) return; map.invalidateSize(); if (focus.length) map.fitBounds(L.latLngBounds(focus).pad(0.2), { maxZoom: 16 }); };
    fit(); setTimeout(fit, 150);
    return { stops, spots, circle: null };
  }
  function drawOverviewMap(trip, regs) {
    newMap(trip);
    const all = [];
    trip.days.forEach((d, di) => {
      const pts = places(d.items).map((x) => [x.lat, x.lng]);
      if (pts.length > 1) L.polyline(pts, { color: d.color, weight: 3, opacity: 0.8 }).addTo(map);
      places(d.items).forEach((it) => {
        all.push([it.lat, it.lng]);
        L.circleMarker([it.lat, it.lng], { radius: 6, color: "#fff", weight: 2, fillColor: d.color, fillOpacity: 1 })
          .bindPopup(`<b>${esc(it.title)}</b><br>${dayLabel(d.date)} ${esc(it.time)}<br><a href="#/${esc(trip.id)}/itinerary/${di}">看这一天 →</a>`).addTo(map);
      });
    });
    let cur = regs && regs.length > 1 ? regs[0] : null;
    const fit = () => { if (!map) return; map.invalidateSize(); if (cur) map.fitBounds(cur.bounds.pad(0.12), { maxZoom: 14 }); else if (all.length) map.fitBounds(L.latLngBounds(all).pad(0.08)); };
    fit(); setTimeout(fit, 150);
    return (r) => { cur = r; fit(); };
  }

  /* ---------- decisions ---------- */
  function renderDecisions(trip, body) {
    const decs = trip.decisions || [];
    body.innerHTML = `
      <p class="lead">还没定的事都在这里，每项列出了选项、价格和取舍，标<b>推荐</b>的是我的建议。选好后点“告诉 Claude 选哪个”，我会把行程、地图、预订和预算一起改好。</p>
      <ol class="dec-index">${decs.map((d) => {
        const rec = (d.options || []).find((o) => o.rec);
        return `<li class="${d.status === "decided" ? "done" : ""}"><a href="#${esc(d.id)}" data-jump="${esc(d.id)}"><b>${esc(d.title)}</b><small>${rec ? "推荐：" + esc(short(rec.name)) : ""}${rec && d.deadline ? " · " : ""}${d.deadline ? esc(d.deadline.split("；")[0]) : ""}</small></a><span class="tag ${d.status === "decided" ? "ok" : "warn"}">${d.status === "decided" ? "已定" : "待定"}</span></li>`;
      }).join("")}</ol>
      ${decs.map((d) => `
        <section class="card dec ${d.status === "decided" ? "done" : ""}" id="${esc(d.id)}">
          <div class="dec-head">
            <h3>${esc(d.title)}</h3>
            <span class="tag ${d.status === "decided" ? "ok" : "warn"}">${d.status === "decided" ? "已定" : "待定"}</span>
          </div>
          <p class="muted">${d.need ? "需要：" + esc(d.need) : ""}${d.need && d.deadline ? " · " : ""}${d.deadline ? "期限：" + esc(d.deadline) : ""}</p>
          <table class="tbl opts">
            <thead><tr><th>选项</th><th>价格</th><th>说明</th></tr></thead>
            <tbody>${d.options.map((o) => `
              <tr class="${o.rec ? "rec" : ""}">
                <td data-l="选项"><b>${esc(o.name)}</b>${o.rec ? ` <span class="tag ok">推荐</span>` : ""}${o.url ? `<br><a href="${esc(o.url)}" target="_blank" rel="noopener">查看 ↗</a>` : ""}</td>
                <td class="nowrap price" data-l="价格">${esc(o.price)}${o.priceKind ? `<br><small class="kind ${o.priceKind === "实价" ? "real" : ""}">${esc(o.priceKind)}</small>` : ""}</td>
                <td data-l="说明"><small>${esc(o.note)}</small></td>
              </tr>`).join("")}
            </tbody>
          </table>
          <div class="row-btns">
            <a class="btn" href="${issueNewUrl(`[决策] ${d.title}：选 `, "我们选：\n原因 / 补充：")}" target="_blank" rel="noopener">告诉 Claude 选哪个</a>
            ${d.after ? `<span class="note">${esc(d.after)}</span>` : ""}
          </div>
        </section>`).join("")}
      ${trip.rate ? `<p class="note">价格为人民币。${esc(trip.rate.text)}。实价 = 当天在 Booking.com / 官网查到的；估算 = 推算，订之前要现查。</p>` : ""}`;
    bindJumps(body);
  }
  function bindJumps(root) {
    root.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); const el = document.getElementById(a.dataset.jump); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }));
  }

  /* ---------- todo ---------- */
  function renderTodo(trip, body) {
    const key = "todo:" + trip.id;
    const state = JSON.parse(localStorage.getItem(key) || "{}");
    const CATN = { hotel: "住宿", ticket: "门票 / 车票", food: "餐厅", prep: "准备", check: "确认" };
    const list = (trip.todo || []).map((t, i) => Object.assign({ i }, t)).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
    const groups = {};
    list.forEach((t) => { const k = t.due ? t.due.slice(0, 7) : "其它"; (groups[k] = groups[k] || []).push(t); });
    const all = trip.todo || [];
    const doneN = () => all.filter((t, i) => state[i]).length;
    body.innerHTML = `
      <div class="todo-head">
        <p class="lead">按日期排好了，红色是 30 天内要办的。勾选只保存在这台设备上。</p>
        <div class="progress"><span><b id="todo-n">${doneN()}</b> / ${all.length} 已办</span><div><i id="todo-bar" style="width:${all.length ? (doneN() / all.length) * 100 : 0}%"></i></div></div>
      </div>
      ${Object.keys(groups).map((g) => `
        <h3 class="grp">${g === "其它" ? "其它" : `${g.slice(0, 4)} 年 ${parseInt(g.slice(5), 10)} 月`}</h3>
        <ul class="todo">
          ${groups[g].map((t) => {
            const dl = t.due ? daysUntil(t.due) : null;
            const cls = state[t.i] ? "done" : dl !== null && dl < 0 ? "late" : dl !== null && dl <= 30 ? "soon" : "";
            return `<li class="${cls}">
              <input type="checkbox" data-i="${t.i}" ${state[t.i] ? "checked" : ""} aria-label="完成">
              <div><div class="ttl">${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.text)} ↗</a>` : esc(t.text)}</div>
                <small class="muted">${t.cat ? `<span class="tag soft">${esc(CATN[t.cat] || t.cat)}</span> ` : ""}${esc(t.when)}</small></div>
              <div class="due">${t.due ? `${md(t.due)}<small>${dl < 0 ? "已过" : dl === 0 ? "今天" : `${dl} 天后`}</small>` : ""}</div>
            </li>`;
          }).join("")}
        </ul>`).join("")}`;
    body.querySelectorAll("input[type=checkbox]").forEach((cb) => cb.addEventListener("change", () => {
      state[cb.dataset.i] = cb.checked; localStorage.setItem(key, JSON.stringify(state));
      cb.closest("li").classList.toggle("done", cb.checked);
      document.getElementById("todo-n").textContent = doneN();
      document.getElementById("todo-bar").style.width = (doneN() / all.length) * 100 + "%";
    }));
  }

  /* ---------- budget ---------- */
  function renderBudget(trip, body) {
    const items = trip.budget || [];
    const cats = [...new Set(items.map((b) => b.cat))];
    const total = items.reduce((s, b) => s + b.cny, 0) || 1;
    const real = items.filter((b) => b.kind === "实价").reduce((s, b) => s + b.cny, 0);
    body.innerHTML = `
      <div class="budget-wrap"><div class="budget-side">
      <div class="kpis">
        <div class="kpi"><b>${yuan(total)}</b><span>预计总花费（不含机票、购物）</span></div>
        <div class="kpi"><b>${yuan(real)}</b><span>其中已查到实价</span></div>
        <div class="kpi"><b>${yuan(total / 3)}</b><span>人均</span></div>
      </div>
      <div class="bars">${cats.map((c) => { const s = items.filter((b) => b.cat === c).reduce((x, b) => x + b.cny, 0); return `<div class="bar"><span>${esc(c)}</span><div><i style="width:${(s / total) * 100}%"></i></div><b>${yuan(s)}</b></div>`; }).join("")}</div>
      ${trip.budgetNote ? `<p class="note">${esc(trip.budgetNote)}</p>` : ""}
      </div>
      <table class="tbl budget">
        <thead><tr><th>项目</th><th class="r">人民币</th><th>依据</th></tr></thead>
        ${cats.map((c) => `
          <tbody><tr class="cat"><td colspan="3">${esc(c)}</td></tr>
          ${items.filter((b) => b.cat === c).map((b) => `<tr><td>${esc(b.name)}${b.jpy ? `<br><small class="muted">${b.jpy.toLocaleString()} 日元</small>` : ""}</td><td class="r nowrap">${yuan(b.cny)}</td><td><small class="kind ${b.kind === "实价" ? "real" : ""}">${esc(b.kind)}</small></td></tr>`).join("")}
          </tbody>`).join("")}
        <tfoot><tr><td>合计</td><td class="r nowrap">${yuan(total)}</td><td></td></tr></tfoot>
      </table></div>`;
  }

  /* ---------- guide (reference) ---------- */
  function renderGuide(trip, body) {
    const s = trip.stay || {}, f = trip.food || {}, sh = trip.shopping || {}, ev = trip.events || {};
    const SECS = [["stay", "住宿"], ["food", "美食"], ["shopping", "购物"], ["events", "当地活动"], ["advice", "提醒"], ["alt", "备选"]];
    body.innerHTML = `
      <nav class="subnav">${SECS.map(([k, l]) => `<a href="#g-${k}" data-jump="g-${k}">${l}</a>`).join("")}</nav>
      <section class="card" id="g-stay"><h3>住宿</h3><p class="muted">${esc(s.intro || "")}</p>
        <div class="grid">${(s.options || []).map((o) => `<div class="tile"><small class="k">${esc(o.tag || "")}</small><b>${esc(o.name)}</b><p>${esc(o.text)}</p>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener">查看 ↗</a>` : ""}</div>`).join("")}</div>
        ${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}</section>
      <section class="card" id="g-food"><h3>美食</h3><p class="muted">${esc(f.intro || "")}</p>
        <div class="grid">${(f.items || []).map((x) => `<div class="tile"><b>${x.book ? "🔖 " : ""}${esc(x.name)}</b><p>${esc(x.text)}</p>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">预约 ↗</a>` : ""}</div>`).join("")}</div></section>
      <section class="card" id="g-shopping"><h3>购物</h3><p class="muted">${esc(sh.intro || "")}</p>
        <div class="grid">${(sh.groups || []).map((g) => `<div class="tile"><b>${esc(g.title)}</b><ul class="plain">${g.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul></div>`).join("")}</div></section>
      <section class="card" id="g-events"><h3>当地活动</h3><p class="muted">${esc(ev.intro || "")}</p>
        <div class="grid">${(ev.items || []).map((x) => `<div class="tile"><small class="k">${esc(x.date)}</small><b>${esc(x.name)}</b><p>${esc(x.text)}</p></div>`).join("")}</div></section>
      <section class="card" id="g-advice"><h3>提醒</h3>
        <div class="grid">${(trip.advice || []).map((a) => `<div class="tile"><b>${esc(a.icon)} ${esc(a.title)}</b><p>${esc(a.text)}</p></div>`).join("")}</div></section>
      <section class="card" id="g-alt"><h3>备选</h3>
        <div class="grid">${(trip.alternatives || []).map((a) => `<div class="tile"><b>${esc(a.title)}</b><p>${esc(a.text)}</p></div>`).join("")}</div></section>`;
    bindJumps(body);
  }

  /* ---------- requests (GitHub Issues, cached) ---------- */
  async function fetchIssues() {
    const ck = "issues:" + CFG.repo, hit = JSON.parse(localStorage.getItem(ck) || "null");
    if (hit && Date.now() - hit.t < 10 * 60 * 1000) return hit.d;
    const r = await fetch(`https://api.github.com/repos/${CFG.owner}/${CFG.repo}/issues?state=all&per_page=50`, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) { if (hit) return hit.d; throw new Error(r.status === 403 ? "GitHub 每小时的免费查询次数暂时用完了，过一会儿再试" : "GitHub " + r.status); }
    const d = (await r.json()).filter((i) => !i.pull_request).map((i) => ({ title: i.title, url: i.html_url, state: i.state, user: i.user && i.user.login, at: i.created_at, comments: i.comments }));
    localStorage.setItem(ck, JSON.stringify({ t: Date.now(), d }));
    return d;
  }
  async function renderRequests(trip, body) {
    const allUrl = `https://github.com/${CFG.owner}/${CFG.repo}/issues`;
    body.innerHTML = `
      <div class="card"><div class="dec-head"><h3>家人的规划请求</h3><a class="btn" href="${issueNewUrl(`[${trip.title}] `)}" target="_blank" rel="noopener">＋ 提交新请求</a></div>
        <p class="muted">想加景点、改时间、想吃什么都可以提（需要一个免费的 GitHub 账号）。处理后会标记为“已处理”，行程也会同步更新。</p></div>
      <div class="card" id="req"><p class="muted">正在读取…</p></div>`;
    const box = document.getElementById("req");
    try {
      const list = await fetchIssues();
      box.innerHTML = list.length ? `<ul class="reqs">${list.map((i) => `<li><span class="tag ${i.state === "open" ? "warn" : "ok"}">${i.state === "open" ? "待处理" : "已处理"}</span><a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.title)}</a><small class="muted">${esc(i.user)} · ${new Date(i.at).toLocaleDateString("zh-CN")} · ${i.comments} 条回复</small></li>`).join("")}</ul>`
        : `<p class="muted">还没有请求。</p><a href="${allUrl}" target="_blank" rel="noopener">在 GitHub 查看 ↗</a>`;
    } catch (e) {
      box.innerHTML = `<p class="muted">暂时读不到列表：${esc(e.message)}。</p><a href="${allUrl}" target="_blank" rel="noopener">直接在 GitHub 查看所有请求 ↗</a>`;
    }
  }
})();
