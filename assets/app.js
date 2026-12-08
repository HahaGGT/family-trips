/* 我们家的旅行计划 —— 纯静态单页应用（无需构建） */
(function () {
  "use strict";

  const CFG = window.SITE_CONFIG || {};
  const app = document.getElementById("app");
  const topnav = document.getElementById("topnav");
  const WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const TYPE_ICON = { flight: "✈️", transit: "🚇", hotel: "🏨", sight: "📍", walk: "🚶", food: "🍜", shop: "🛍️", park: "🎢" };
  const TABS = [
    ["itinerary", "🗓️ 行程"],
    ["advice", "💡 建议"],
    ["stay", "🏨 住宿"],
    ["food", "🍣 美食"],
    ["shopping", "🛍️ 购物"],
    ["events", "🎏 当地活动"],
    ["todo", "✅ 预订清单"],
    ["requests", "💬 家人请求"],
    ["notes", "📝 说明"]
  ];

  const cache = {};
  let map = null;
  let reqCount = null;

  document.getElementById("site-title").textContent = CFG.siteTitle || "我们家的旅行计划";

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  async function getJSON(url) {
    if (cache[url]) return cache[url];
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(url + " " + r.status);
    return (cache[url] = await r.json());
  }
  function dayLabel(dateStr) {
    const d = new Date(dateStr + "T12:00:00+09:00");
    return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${WEEK[d.getUTCDay()]}`;
  }
  function itemTime(day, it) { return new Date(`${day.date}T${it.time}:00+09:00`).getTime(); }
  function todayIndex(trip) {
    const now = Date.now();
    return trip.days.findIndex((d) => {
      const s = new Date(d.date + "T00:00:00+09:00").getTime();
      return now >= s && now < s + 86400000;
    });
  }
  function nowItemIndex(day) {
    const now = Date.now();
    let idx = -1;
    day.items.forEach((it, i) => { if (itemTime(day, it) <= now) idx = i; });
    return idx;
  }
  function countdown(startIso) {
    const ms = new Date(startIso).getTime() - Date.now();
    if (ms <= 0) return null;
    return Math.ceil(ms / 86400000);
  }
  const gmap = (it) => `https://www.google.com/maps/search/?api=1&query=${it.lat},${it.lng}`;
  const amap = (it) => `https://maps.apple.com/?ll=${it.lat},${it.lng}&q=${encodeURIComponent(it.title)}`;
  const gdir = (a, b, mode) => `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&travelmode=${mode || "transit"}`;
  const MODES = {
    walk: ["🚶", "步行", "walking"], subway: ["🚇", "地铁", "transit"], jr: ["🚃", "JR 电车", "transit"],
    train: ["🚆", "电车", "transit"], monorail: ["🚝", "百合海鸥线", "transit"], taxi: ["🚕", "打车", "driving"], bus: ["🚌", "巴士", "transit"]
  };
  const modeOf = (leg) => MODES[leg.mode] || ["➡️", "前往", "transit"];
  const places = (items) => items.filter((x) => !x.hideMarker && x.lat != null);
  // 去掉连续重复的地点
  const dedupe = (pts) => pts.filter((p, i) => i === 0 || p.lat !== pts[i - 1].lat || p.lng !== pts[i - 1].lng);
  const gRouteUrl = (pts) => "https://www.google.com/maps/dir/" + dedupe(pts).map((p) => `${p.lat},${p.lng}`).join("/");
  const gRouteEmbed = (pts) => {
    const d = dedupe(pts);
    if (d.length < 2) return gPlaceEmbed(d[0]);
    return `https://maps.google.com/maps?output=embed&saddr=${d[0].lat},${d[0].lng}&daddr=` + d.slice(1).map((p) => `${p.lat},${p.lng}`).join("+to:");
  };
  const gPlaceEmbed = (p) => `https://maps.google.com/maps?output=embed&z=16&q=${p.lat},${p.lng}(${encodeURIComponent(p.title)})`;
  let mapMode = localStorage.getItem("mapMode2") || "route";
  const CAT = { shop: ["🛍️", "#d9822b"], kids: ["🧸", "#e0607a"], sight: ["🌸", "#3f8f6b"], food: ["🍙", "#c48a2c"] };
  let nearbyMarkers = [];
  let curTrip = null;
  function distM(a, b) {
    const R0 = 6371000, toR = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
    return 2 * R0 * Math.asin(Math.sqrt(h));
  }
  const walkMin = (m) => Math.max(1, Math.round((m * 1.3) / 80));
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m / 50) * 50} 米` : `${(m / 1000).toFixed(1)} 公里`);
  function computeNearby(trip, day) {
    const radius = (trip.spotRadiusKm || 2) * 1000;
    let centers = day.items.filter((x) => !x.hideMarker && !x.hotel && x.type !== "flight");
    if (!centers.length) centers = day.items.filter((x) => !x.hideMarker);
    const out = [];
    (trip.spots || []).forEach((sp) => {
      let best = null;
      centers.forEach((c) => { const d = distM(c, sp); if (!best || d < best.d) best = { d, c }; });
      if (best && best.d <= radius && best.d > 40) out.push(Object.assign({}, sp, { dist: best.d, near: best.c.title }));
    });
    return out.sort((a, b) => a.dist - b.dist);
  }
  const AREAS = [
    ["银座", 35.6717, 139.7650, 1], ["东京站", 35.6812, 139.7671, 1], ["日本桥", 35.6840, 139.7760, 2], ["筑地", 35.6655, 139.7700, 2],
    ["浅草", 35.7148, 139.7967, 1], ["晴空塔", 35.7101, 139.8107, 1], ["上野", 35.7138, 139.7773, 1], ["秋叶原", 35.6984, 139.7731, 1],
    ["新宿", 35.6896, 139.7006, 1], ["涩谷", 35.6580, 139.7016, 1], ["原宿", 35.6702, 139.7027, 1], ["表参道", 35.6654, 139.7121, 2],
    ["池袋", 35.7295, 139.7109, 1], ["六本木", 35.6628, 139.7314, 2], ["东京塔", 35.6586, 139.7454, 2], ["台场", 35.6270, 139.7750, 1],
    ["丰洲", 35.6530, 139.7960, 1], ["品川", 35.6285, 139.7388, 2], ["中野", 35.7058, 139.6657, 1], ["吉祥寺", 35.7031, 139.5797, 1],
    ["三鹰", 35.7027, 139.5607, 2], ["羽田机场", 35.5494, 139.7798, 1], ["皇居", 35.6852, 139.7528, 1]
  ];
  const YAMANOTE = [[35.6812,139.7671],[35.6917,139.7709],[35.6984,139.7731],[35.7075,139.7748],[35.7138,139.7773],[35.7211,139.7780],[35.7281,139.7710],[35.7320,139.7668],[35.7381,139.7608],[35.7365,139.7470],[35.7334,139.7393],[35.7317,139.7287],[35.7295,139.7109],[35.7212,139.7066],[35.7128,139.7038],[35.7012,139.7000],[35.6896,139.7006],[35.6830,139.7020],[35.6702,139.7027],[35.6580,139.7016],[35.6467,139.7101],[35.6339,139.7157],[35.6262,139.7236],[35.6197,139.7286],[35.6285,139.7388],[35.6355,139.7407],[35.6457,139.7476],[35.6555,139.7570],[35.6663,139.7583],[35.6750,139.7630],[35.6812,139.7671]];
  const issueNewUrl = (title) =>
    `https://github.com/${CFG.owner}/${CFG.repo}/issues/new?template=request.yml` + (title ? `&title=${encodeURIComponent(title)}` : "");

  function setRoute(parts) { location.hash = "#/" + parts.filter((p) => p !== undefined && p !== null && p !== "").join("/"); }

  /* ---------- router ---------- */
  window.addEventListener("hashchange", route);
  route();

  async function route() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (map) { map.remove(); map = null; }
    try {
      if (!parts.length) return renderHome();
      return renderTrip(parts[0], parts[1] || "itinerary", parts[2]);
    } catch (e) {
      console.error(e);
      app.innerHTML = `<div class="loading">页面加载出错：${esc(e.message)}</div>`;
    }
  }

  /* ---------- home ---------- */
  async function renderHome() {
    topnav.innerHTML = `<a class="btn primary" href="${issueNewUrl("")}" target="_blank" rel="noopener">💬 提交规划请求</a>`;
    const { trips } = await getJSON("trips/index.json");
    const byYear = {};
    trips.forEach((t) => (byYear[t.year] = byYear[t.year] || []).push(t));
    const years = Object.keys(byYear).sort((a, b) => b - a);
    app.innerHTML = `
      <section class="home-hero">
        <h1>一起去看世界 ✨</h1>
        <p>每一次家庭旅行都在这里：每天的安排、地图路线、要预订的东西，还有全家人的想法。</p>
      </section>
      ${years.map((y) => `
        <div class="year-label">${y}</div>
        <div class="trip-grid">
          ${byYear[y].map((t) => {
            const cd = countdown(t.start);
            return `
            <a class="trip-card" href="#/${esc(t.id)}">
              <div class="cover" style="background:${esc(t.cover)}">
                <span>${esc(t.emoji)}</span>
                <span class="pill">${cd ? `还有 ${cd} 天` : esc(t.status)}</span>
              </div>
              <div class="body">
                <h3>${esc(t.title)}</h3>
                <div class="meta">${esc(t.dates)} · ${esc(t.status)}</div>
                <div class="summary">${esc(t.summary)}</div>
              </div>
            </a>`;
          }).join("")}
        </div>`).join("")}
      <div class="year-label">下一次去哪？</div>
      <div class="trip-grid">
        <a class="trip-card new" href="${issueNewUrl("新旅行想法：")}" target="_blank" rel="noopener">
          <div><div style="font-size:34px">＋</div>提一个新的旅行想法</div>
        </a>
      </div>`;
    window.scrollTo(0, 0);
  }

  /* ---------- trip ---------- */
  async function renderTrip(id, tab, sub) {
    const trip = await getJSON(`trips/${encodeURIComponent(id)}.json`);
    curTrip = trip;
    document.title = `${trip.title} · ${CFG.siteTitle || "旅行计划"}`;
    topnav.innerHTML = `
      <a class="btn ghost" href="#/">全部旅行</a>
      <a class="btn primary" href="${issueNewUrl(`[${trip.title}] `)}" target="_blank" rel="noopener">💬 提交请求</a>`;
    const cd = countdown(trip.start);
    const ti = todayIndex(trip);

    app.innerHTML = `
      <section class="hero" style="background:${esc(trip.cover)}">
        <div class="emoji">${esc(trip.emoji)}</div>
        <h1>${esc(trip.title)}</h1>
        <div class="sub">${esc(trip.subtitle)}${trip.travelers ? " · " + esc(trip.travelers) : ""}</div>
        <div class="hero-chips">
          ${cd ? `<span class="chip count">⏳ 距离出发还有 ${cd} 天</span>` : ti >= 0 ? `<span class="chip count">🎒 旅行中 · 第 ${ti + 1} 天</span>` : ""}
          ${(trip.flights || []).map((f) => `<span class="chip">✈️ ${esc(f.label)}：${esc(f.text)}</span>`).join("")}
          <span class="chip">📋 ${esc(trip.status)}</span>
          ${trip.advice ? `<a class="chip" href="#/${esc(trip.id)}/advice">💡 ${trip.advice.length} 条规划建议 · ${(trip.questions || []).length} 个待确认问题 →</a>` : ""}
        </div>
      </section>
      <nav class="tabs" id="tabs">
        ${TABS.map(([k, label]) => `<button class="tab ${k === tab ? "active" : ""}" data-tab="${k}">${label}${k === "requests" && reqCount ? `<span class="badge">${reqCount}</span>` : ""}</button>`).join("")}
      </nav>
      <section id="tab-body"></section>`;

    app.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => setRoute([id, b.dataset.tab])));
    const body = document.getElementById("tab-body");

    if (tab === "itinerary") {
      let dayIdx = sub === undefined ? (ti >= 0 ? ti : "all") : sub === "all" ? "all" : parseInt(sub, 10);
      if (dayIdx !== "all" && !(dayIdx >= 0 && dayIdx < trip.days.length)) dayIdx = "all";
      renderItinerary(trip, body, dayIdx, ti);
    } else if (tab === "advice") renderAdvice(trip, body);
    else if (tab === "stay") renderStay(trip, body);
    else if (tab === "food") renderFood(trip, body);
    else if (tab === "shopping") renderShopping(trip, body);
    else if (tab === "events") renderEvents(trip, body);
    else if (tab === "todo") renderTodo(trip, body);
    else if (tab === "requests") renderRequests(trip, body);
    else renderNotes(trip, body);

    if (reqCount === null) loadRequests(trip).catch(() => {});
  }

  /* ---------- itinerary ---------- */
  function renderItinerary(trip, body, dayIdx, ti) {
    const chips = `
      <div class="days">
        <button class="day-chip ${dayIdx === "all" ? "active" : ""}" data-day="all" style="${dayIdx === "all" ? "background:var(--ink)" : ""}">
          <div class="d">全部 ${trip.days.length} 天</div><div class="t">🗺️ 总览</div>
        </button>
        ${trip.days.map((d, i) => `
          <button class="day-chip ${i === dayIdx ? "active" : ""}" data-day="${i}" style="${i === dayIdx ? `background:${d.color}` : ""}">
            ${i === ti ? `<span class="today">今天</span>` : ""}
            <div class="d">第${i + 1}天 · ${esc(dayLabel(d.date))}</div>
            <div class="t">${esc(d.emoji)} ${esc(d.title)}</div>
          </button>`).join("")}
      </div>`;

    if (dayIdx === "all") {
      body.innerHTML = chips + `
        <div class="overview">
          <div class="ov-list">
            ${trip.days.map((d, i) => `
              <div class="ov-day" data-day="${i}" style="--c:${d.color}">
                <div class="em">${esc(d.emoji)}</div>
                <div>
                  <div class="d">第${i + 1}天 · ${esc(dayLabel(d.date))}${d.holiday ? " · 🎌 " + esc(d.holiday) : ""}</div>
                  <h3>${esc(d.title)}</h3>
                  <div class="stops">${d.items.filter((x) => !x.hideMarker).map((x) => esc(x.title)).join(" → ")}</div>
                </div>
              </div>`).join("")}
          </div>
          <div class="map-wrap"><div class="map" id="map"></div>
            <div class="map-actions"><span class="note">每种颜色代表一天，点击图上的点查看详情</span></div>
          </div>
        </div>`;
      body.querySelectorAll(".ov-day").forEach((el) => el.addEventListener("click", () => setRoute([trip.id, "itinerary", el.dataset.day])));
      bindDayChips(trip, body);
      drawOverviewMap(trip);
      return;
    }

    const day = trip.days[dayIdx];
    day.nearby = computeNearby(trip, day);
    const hotel = day.hotelRef && trip.hotels ? trip.hotels[day.hotelRef] : null;
    const nowIdx = dayIdx === ti ? nowItemIndex(day) : -1;
    let n = 0;
    const markerNo = day.items.map((it) => (it.hideMarker ? null : ++n));
    const prevPlace = (i) => { for (let j = i - 1; j >= 0; j--) if (!day.items[j].hideMarker) return day.items[j]; return null; };

    body.innerHTML = chips + `
      <div class="day-layout" style="--c:${day.color}">
        <div>
          <div class="day-head">
            <div class="date">第${dayIdx + 1}天 · ${esc(dayLabel(day.date))}</div>
            <h2>${esc(day.emoji)} ${esc(day.title)}</h2>
            <div class="theme">${esc(day.theme || "")}</div>
            <div class="facts">
              ${day.holiday ? `<span class="fact hol">🎌 ${esc(day.holiday)}</span>` : ""}
              ${hotel ? `<span class="fact">🏨 住：${esc(hotel.name)}${hotel.provisional ? "（暂定）" : ""}</span>` : ""}
              ${day.nearby.length ? `<span class="fact">✨ 附近 ${trip.spotRadiusKm || 2} 公里内 ${day.nearby.length} 个好去处</span>` : ""}
              <span class="fact">📍 ${n} 个地点</span>
            </div>
          </div>
          <ol class="timeline">
            ${day.items.map((it, i) => {
              const prev = prevPlace(i);
              const leg = it.leg;
              const target = it.hideMarker ? null : it;
              const md = leg ? modeOf(leg) : null;
              const legHtml = leg ? `
              <li class="leg">
                <div></div><div class="leg-line"></div>
                <div class="leg-box">
                  <div class="leg-top"><span class="leg-mode">${md[0]} ${md[1]}</span>
                    ${leg.min ? `<span>⏱ 约 ${leg.min} 分钟</span>` : ""}
                    ${leg.fare ? `<span>💴 ${esc(leg.fare)}</span>` : ""}
                    ${prev && target && (prev.lat !== target.lat || prev.lng !== target.lng) ? `<a href="${gdir(prev, target, md[2])}" target="_blank" rel="noopener">🧭 导航</a>` : ""}
                  </div>
                  <div class="leg-text">${esc(leg.text)}</div>
                  ${leg.alt ? `<div class="leg-alt">或者：${esc(leg.alt)}</div>` : ""}
                </div>
              </li>` : "";
              return legHtml + `
              <li class="stop ${i === nowIdx ? "now" : ""}" data-i="${i}">
                <div class="time">${esc(it.time)}${it.end ? `<small>– ${esc(it.end)}</small>` : ""}</div>
                ${markerNo[i] ? `<div class="dot">${markerNo[i]}</div>` : `<div class="dot sm"></div>`}
                <div class="card">
                  <h3><span class="type">${TYPE_ICON[it.type] || "📍"}</span>${esc(it.title)}${it.book ? `<span class="tag book">需预订</span>` : ""}${it.hotel && trip.hotels && trip.hotels[it.hotel].provisional ? `<span class="tag prov">暂定酒店</span>` : ""}</h3>
                  ${it.hotel && trip.hotels ? `<div class="hours">🏨 ${esc(trip.hotels[it.hotel].name)}</div>` : ""}
                  ${it.hours ? `<div class="hours">🕘 ${esc(it.hours)}</div>` : ""}
                  ${it.desc ? `<p>${esc(it.desc)}</p>` : ""}
                  ${it.tips && it.tips.length ? `<ul class="tips">${it.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
                  ${it.hideMarker ? "" : `<div class="links">
                    <a href="${gmap(it)}" target="_blank" rel="noopener">Google 地图</a>
                    <a href="${amap(it)}" target="_blank" rel="noopener">苹果地图</a>${it.url ? `
                    <a href="${esc(it.url)}" target="_blank" rel="noopener">订票 →</a>` : ""}
                  </div>`}
                </div>
              </li>`;
            }).join("")}
          </ol>
          ${trip.fareNote ? `<p class="note">💴 ${esc(trip.fareNote)}</p>` : ""}
          ${day.nearby && day.nearby.length ? `
          <div class="panel nearby">
            <h2>✨ 今天行程 ${trip.spotRadiusKm || 2} 公里内还值得逛的</h2>
            <p class="intro">按离行程的远近排序，有空就顺路去。地图上用小图标标出来了，点一下看位置。</p>
            <div class="nb-list">
              ${day.nearby.map((nb, k) => `
                <div class="nb" data-k="${k}">
                  <span class="nb-ic" style="background:${(CAT[nb.cat] || CAT.sight)[1]}">${(CAT[nb.cat] || CAT.sight)[0]}</span>
                  <div><b>${esc(nb.name)}</b><div class="nb-d">距「${esc(nb.near)}」约 ${fmtDist(nb.dist)} · 步行约 ${walkMin(nb.dist)} 分钟</div><div class="nb-h">🕘 ${esc(nb.hours)}</div><div class="nb-t">${esc(nb.text)}</div></div>
                </div>`).join("")}
            </div>
            ${trip.hoursNote ? `<p class="note">⚠️ ${esc(trip.hoursNote)}</p>` : ""}
          </div>` : ""}
          <div class="map-actions">
            ${dayIdx > 0 ? `<button class="btn" data-go="${dayIdx - 1}">← 前一天</button>` : ""}
            ${dayIdx < trip.days.length - 1 ? `<button class="btn" data-go="${dayIdx + 1}">后一天 →</button>` : ""}
            <a class="btn" href="${issueNewUrl(`[${trip.title}] 第${dayIdx + 1}天（${dayLabel(day.date)}）`)}" target="_blank" rel="noopener">💬 对这一天提建议</a>
          </div>
        </div>
        <div class="map-wrap">
          <div class="map-switch">
            <button data-mode="route" class="${mapMode === "route" ? "on" : ""}">行程地图 + 附近好逛的</button>
            <button data-mode="google" class="${mapMode === "google" ? "on" : ""}">Google 地图</button>
          </div>
          <iframe class="map gmap" id="gmap" loading="lazy" referrerpolicy="no-referrer-when-downgrade" style="${mapMode === "google" ? "" : "display:none"}" src="${mapMode === "google" ? gRouteEmbed(places(day.items)) : ""}"></iframe>
          <div class="map" id="map" style="${mapMode === "route" ? "" : "display:none"}"></div>
          <div class="map-actions">
            <a class="btn primary" href="${gRouteUrl(places(day.items))}" target="_blank" rel="noopener">🧭 在 Google 地图打开全天路线</a>
            <span class="note">点左边任一地点，地图会跳过去并画出 2 公里范围</span>
          </div>
        </div>
      </div>`;

    bindDayChips(trip, body);
    body.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => { setRoute([trip.id, "itinerary", b.dataset.go]); }));
    const gframe = document.getElementById("gmap");
    let markers = {};
    if (mapMode === "route") markers = drawDayMap(day, markerNo);
    body.querySelectorAll(".map-switch button").forEach((b) => b.addEventListener("click", () => {
      mapMode = b.dataset.mode; localStorage.setItem("mapMode2", mapMode);
      body.querySelectorAll(".map-switch button").forEach((x) => x.classList.toggle("on", x === b));
      gframe.style.display = mapMode === "google" ? "" : "none";
      document.getElementById("map").style.display = mapMode === "route" ? "" : "none";
      if (mapMode === "google" && !gframe.getAttribute("src")) gframe.src = gRouteEmbed(places(day.items));
      if (mapMode === "route" && !map) markers = drawDayMap(day, markerNo);
    }));
    body.querySelectorAll(".stop").forEach((li) => {
      li.querySelector(".card").addEventListener("click", (e) => {
        if (e.target.closest("a")) return;
        const i = +li.dataset.i;
        body.querySelectorAll(".stop").forEach((x) => x.classList.toggle("focus", x === li));
        const m = markers[i] || markers[day.items.slice(0, i).map((_, j) => j).reverse().find((j) => markers[j])];
        if (mapMode === "google") {
          const it = day.items[i];
          const pl = it.hideMarker ? places(day.items.slice(0, i)).pop() : it;
          if (pl) gframe.src = gPlaceEmbed(pl);
        } else if (m && map) {
          if (window._circle) window._circle.remove();
          window._circle = L.circle(m.getLatLng(), { radius: (trip.spotRadiusKm || 2) * 1000, color: day.color, weight: 1.5, dashArray: "6 6", fillOpacity: 0.04, interactive: false }).addTo(map);
          map.flyToBounds(window._circle.getBounds(), { duration: 0.6 }); m.openPopup();
        }
        if (window.innerWidth <= 900) document.querySelector(".map-wrap").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
    body.querySelectorAll(".nb").forEach((el) => el.addEventListener("click", () => {
      const nb = day.nearby[+el.dataset.k];
      if (mapMode === "google") gframe.src = gPlaceEmbed({ lat: nb.lat, lng: nb.lng, title: nb.name });
      else if (map && nearbyMarkers[+el.dataset.k]) { map.flyTo([nb.lat, nb.lng], 16, { duration: 0.6 }); nearbyMarkers[+el.dataset.k].openPopup(); }
      document.querySelector(".map-wrap").scrollIntoView({ behavior: "smooth", block: "center" });
    }));
    if (nowIdx >= 0) setTimeout(() => body.querySelector(".stop.now").scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  }

  function bindDayChips(trip, body) {
    body.querySelectorAll(".day-chip").forEach((b) => b.addEventListener("click", () => setRoute([trip.id, "itinerary", b.dataset.day])));
    const act = body.querySelector(".day-chip.active");
    if (act) act.scrollIntoView({ inline: "center", block: "nearest" });
  }

  /* ---------- maps ---------- */
  function newMap(center) {
    map = L.map("map", { zoomControl: true, scrollWheelZoom: false }).setView(center || [35.68, 139.76], 12);
    const esriAttr = 'Tiles &copy; Esri';
    const clean = L.layerGroup([
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", { maxNativeZoom: 16, maxZoom: 19, attribution: esriAttr }),
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", { maxNativeZoom: 16, maxZoom: 19, opacity: 0.7 })
    ]);
    const street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    clean.addTo(map);
    // 山手线环线（帮助认路）
    const yam = L.layerGroup([L.polyline(YAMANOTE, { color: "#80c241", weight: 5, opacity: 0.55, interactive: false })]);
    YAMANOTE.slice(0, -1).forEach((p) => L.circleMarker(p, { radius: 3, color: "#80c241", weight: 2, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(yam));
    yam.addTo(map);
    // 中文区域名
    const areas = L.layerGroup(AREAS.map(([n, la, ln, lv]) => L.marker([la, ln], {
      icon: L.divIcon({ className: "", html: `<div class="area-label lv${lv}">${n}</div>`, iconSize: null }), interactive: false, zIndexOffset: -500
    })));
    areas.addTo(map);
    // 酒店
    const hotels = L.layerGroup();
    if (curTrip && curTrip.hotels) Object.values(curTrip.hotels).forEach((h) => {
      L.marker([h.lat, h.lng], {
        icon: L.divIcon({ className: "", html: `<div class="hotel-marker">🏨 ${esc(h.short || "酒店")}${h.provisional ? "<small>暂定</small>" : ""}</div>`, iconSize: null }),
        zIndexOffset: 500
      }).bindPopup(`<b>${esc(h.name)}</b>${h.provisional ? "（暂定）" : ""}<br>${esc(h.nights || "")}<br>${esc(h.note || "")}`).addTo(hotels);
    });
    hotels.addTo(map);
    L.control.layers({ "简洁地图": clean, "详细街道": street }, { "中文地名": areas, "山手线（绿色环线）": yam, "酒店": hotels }, { position: "bottomright", collapsed: true }).addTo(map);
    map.on("click", () => map.scrollWheelZoom.enable());
    const setZoomClass = () => { const c = map.getContainer(); c.classList.toggle("z-far", map.getZoom() < 12); c.classList.toggle("z-near", map.getZoom() >= 15); };
    map.on("zoomend", setZoomClass); setZoomClass();
    return map;
  }
  function numIcon(n, color) {
    return L.divIcon({ className: "", html: `<div class="num-marker" style="background:${color}">${n}</div>`, iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14] });
  }
  function drawDayMap(day, markerNo) {
    newMap();
    const pts = [];
    const markers = {};
    day.items.forEach((it, i) => {
      if (it.hideMarker || it.lat == null) return;
      const ll = [it.lat, it.lng];
      pts.push(ll);
      markers[i] = L.marker(ll, { icon: numIcon(markerNo[i], day.color) })

        .bindPopup(`<b>${esc(it.title)}</b><br>${esc(it.time)}${it.end ? " – " + esc(it.end) : ""}${it.hours ? "<br>🕘 " + esc(it.hours) : ""}<br><a href="${gmap(it)}" target="_blank" rel="noopener">在 Google 地图中打开</a>`)
        .addTo(map);
      if (!it.hotel) markers[i].bindTooltip(esc(it.title.split(" · ")[0].split("（")[0].split(" & ")[0]), { permanent: true, direction: "right", offset: [12, 0], className: "stop-label" });
    });
    let last = null;
    day.items.forEach((it) => {
      if (it.hideMarker || it.lat == null) return;
      if (last && it.leg && (last.lat !== it.lat || last.lng !== it.lng)) {
        const md = modeOf(it.leg);
        L.marker([(last.lat + it.lat) / 2, (last.lng + it.lng) / 2], {
          icon: L.divIcon({ className: "", html: `<div class="leg-marker">${md[0]}${it.leg.min ? " " + it.leg.min + "分" : ""}</div>`, iconSize: null }),
          interactive: false
        }).addTo(map);
      }
      last = it;
    });
    if (pts.length > 1) {
      L.polyline(pts, { color: "#fff", weight: 8, opacity: 0.9 }).addTo(map);
      L.polyline(pts, { color: day.color, weight: 4, opacity: 0.95, dashArray: "8 8" }).addTo(map);
    }
    nearbyMarkers = (day.nearby || []).map((nb) => {
      const c = CAT[nb.cat] || CAT.sight;
      return L.marker([nb.lat, nb.lng], {
        icon: L.divIcon({ className: "", html: `<div class="nb-marker" style="border-color:${c[1]}">${c[0]}</div>`, iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12] }),
        zIndexOffset: -100
      }).bindPopup(`<b>${esc(nb.name)}</b><br>距「${esc(nb.near)}」约 ${fmtDist(nb.dist)}<br>🕘 ${esc(nb.hours)}<br>${esc(nb.text)}<br><a href="${gmap({ lat: nb.lat, lng: nb.lng })}" target="_blank" rel="noopener">在 Google 地图中打开</a>`).addTo(map);
    });
    addLocate();
    const fit = () => { if (!map) return; map.invalidateSize(); const all = pts.concat((day.nearby || []).map((n) => [n.lat, n.lng])); if (all.length) map.fitBounds(L.latLngBounds(all).pad(0.12), { maxZoom: 15 }); };
    fit(); setTimeout(fit, 150);
    return markers;
  }
  function addLocate() {
    if (!navigator.geolocation) return;
    const ctl = L.control({ position: "topright" });
    ctl.onAdd = () => {
      const b = L.DomUtil.create("button", "locate-btn");
      b.type = "button"; b.textContent = "📍 我的位置";
      L.DomEvent.disableClickPropagation(b);
      b.onclick = () => {
        b.textContent = "定位中…";
        navigator.geolocation.getCurrentPosition((pos) => {
          if (!map) return;
          const ll = [pos.coords.latitude, pos.coords.longitude];
          if (window._me) window._me.remove();
          window._me = L.circleMarker(ll, { radius: 9, color: "#fff", weight: 3, fillColor: "#1a73e8", fillOpacity: 1 }).bindPopup("你在这里").addTo(map);
          map.setView(ll, 15); window._me.openPopup();
          b.textContent = "📍 我的位置";
        }, () => { b.textContent = "无法定位"; setTimeout(() => (b.textContent = "📍 我的位置"), 2000); }, { enableHighAccuracy: true, timeout: 10000 });
      };
      return b;
    };
    ctl.addTo(map);
  }
  function drawOverviewMap(trip) {
    newMap(trip.center);
    const all = [];
    trip.days.forEach((d, di) => {
      const pts = d.items.filter((x) => !x.hideMarker && x.lat != null).map((x) => [x.lat, x.lng]);
      if (pts.length > 1) L.polyline(pts, { color: d.color, weight: 4, opacity: 0.85 }).addTo(map);
      d.items.forEach((it) => {
        if (it.hideMarker || it.lat == null) return;
        all.push([it.lat, it.lng]);
        L.circleMarker([it.lat, it.lng], { radius: 7, color: "#fff", weight: 2, fillColor: d.color, fillOpacity: 1 })
          .bindPopup(`<b>${esc(it.title)}</b><br>第${di + 1}天 · ${esc(dayLabel(d.date))} ${esc(it.time)}<br><a href="#/${esc(trip.id)}/itinerary/${di}">查看这一天 →</a>`)
          .addTo(map);
      });
    });
    const legend = L.control({ position: "bottomleft" });
    legend.onAdd = () => {
      const div = L.DomUtil.create("div");
      div.style.cssText = "background:#fff;padding:8px 10px;border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,.15);font-size:12px;line-height:1.7";
      div.innerHTML = trip.days.map((d, i) => `<div><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${d.color};margin-right:6px"></span>第${i + 1}天 ${esc(d.title)}</div>`).join("");
      return div;
    };
    legend.addTo(map);
    // 聚焦东京市区（机场点很远，先看市区）
    const city = all.filter((p) => p[0] > 35.6);
    const fit = () => { if (!map) return; map.invalidateSize(); map.fitBounds(L.latLngBounds(city.length ? city : all).pad(0.15)); };
    fit(); setTimeout(fit, 150);
  }

  /* ---------- other tabs ---------- */
  function renderAdvice(trip, body) {
    body.innerHTML = `
      ${(trip.questions || []).length ? `<div class="panel">
        <h2>❓ 需要你们确认的</h2>
        <p class="intro">回答这些问题能让行程更准确，可以直接在“家人请求”里回复。</p>
        <ul class="steps">${trip.questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>
      </div>` : ""}
      <div class="panel">
        <h2>💡 规划建议</h2>
        <p class="intro">规划过程中我想到的提醒和优化，会持续更新。</p>
        <div class="grid">
          ${(trip.advice || []).map((a) => `<div class="tile"><h3>${esc(a.icon)} ${esc(a.title)}</h3><p>${esc(a.text)}</p></div>`).join("")}
        </div>
      </div>`;
  }
  function renderStay(trip, body) {
    const s = trip.stay || {};
    body.innerHTML = `
      <div class="panel">
        <h2>🏨 住在哪里</h2>
        <p class="intro">${esc(s.intro || "")}</p>
        <div class="grid">
          ${(s.options || []).map((o) => `
            <div class="tile">
              <div class="k">${esc(o.tag)}</div>
              <h3>${esc(o.name)}</h3>
              <p>${esc(o.text)}</p>
              <p><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.name)}" target="_blank" rel="noopener">在地图上查看 →</a></p>
              ${o.url ? `<p><a href="${esc(o.url)}" target="_blank" rel="noopener">订房 →</a></p>` : ""}
            </div>`).join("")}
        </div>
        ${s.note ? `<p class="note">⚠️ ${esc(s.note)}</p>` : ""}
      </div>
      <div class="panel">
        <h2>🛏️ 每晚住哪</h2>
        <div class="grid">
          ${trip.days.filter((d) => d.hotelRef).map((d) => { const h = trip.hotels[d.hotelRef]; return `<div class="tile"><div class="k">${esc(dayLabel(d.date))} 晚</div><p>${esc(h.name)}${h.provisional ? " <b>（暂定）</b>" : ""}</p></div>`; }).join("")}
        </div>
      </div>`;
  }
  function renderFood(trip, body) {
    const f = trip.food || {};
    body.innerHTML = `
      <div class="panel">
        <h2>🍣 吃什么</h2>
        <p class="intro">${esc(f.intro || "")}</p>
        <div class="grid">
          ${(f.items || []).map((x) => `
            <div class="tile">
              ${x.day ? `<div class="k"><a href="#/${esc(trip.id)}/itinerary/${x.day - 1}">第${x.day}天 · ${esc(dayLabel(trip.days[x.day - 1].date))}</a></div>` : `<div class="k">随时都可以</div>`}
              <h3>${x.book ? "🔖 " : ""}${esc(x.name)}</h3>
              <p>${esc(x.text)}</p>${x.url ? `<p><a href="${esc(x.url)}" target="_blank" rel="noopener">订票 →</a></p>` : ""}
            </div>`).join("")}
        </div>
      </div>`;
  }
  function renderShopping(trip, body) {
    const s = trip.shopping || {};
    body.innerHTML = `
      <div class="panel">
        <h2>🛍️ 买什么 · 去哪买</h2>
        <p class="intro">${esc(s.intro || "")}</p>
        <div class="grid">
          ${(s.groups || []).map((g) => `<div class="tile"><h3>${esc(g.title)}</h3><ul>${g.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul></div>`).join("")}
        </div>
      </div>`;
  }
  function renderEvents(trip, body) {
    const e = trip.events || {};
    body.innerHTML = `
      <div class="panel">
        <h2>🎏 那几天附近有什么活动</h2>
        <p class="intro">${esc(e.intro || "")}</p>
        <div class="grid">
          ${(e.items || []).map((x) => `<div class="tile"><div class="k">${esc(x.date)}</div><h3>${esc(x.name)}</h3><p>${esc(x.text)}</p></div>`).join("")}
        </div>
      </div>`;
  }
  function renderTodo(trip, body) {
    const key = "todo:" + trip.id;
    const state = JSON.parse(localStorage.getItem(key) || "{}");
    body.innerHTML = `
      <div class="panel">
        <h2>✅ 需要提前预订 / 准备</h2>
        <p class="intro">按时间提醒自己。勾选只保存在你自己的手机 / 电脑上。</p>
        <ul class="checklist">
          ${(trip.todo || []).map((t, i) => `
            <li class="${state[i] ? "done" : ""}">
              <input type="checkbox" data-i="${i}" ${state[i] ? "checked" : ""} aria-label="完成">
              <span>${esc(t.text)}<span class="when">⏰ ${esc(t.when)}</span>${t.url ? ` <a href="${esc(t.url)}" target="_blank" rel="noopener">订票 →</a>` : ""}</span>
            </li>`).join("")}
        </ul>
      </div>`;
    body.querySelectorAll("input[type=checkbox]").forEach((cb) => cb.addEventListener("change", () => {
      state[cb.dataset.i] = cb.checked;
      localStorage.setItem(key, JSON.stringify(state));
      cb.closest("li").classList.toggle("done", cb.checked);
    }));
  }
  function renderNotes(trip, body) {
    body.innerHTML = `
      <div class="panel">
        <h2>📝 规划时的假设</h2>
        <ul class="steps">${(trip.assumptions || []).map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
      </div>
      <div class="panel">
        <h2>🔁 备选方案</h2>
        <div class="grid">
          ${(trip.alternatives || []).map((a) => `<div class="tile"><h3>${esc(a.title)}</h3><p>${esc(a.text)}</p></div>`).join("")}
        </div>
      </div>`;
  }

  /* ---------- requests (GitHub Issues) ---------- */
  async function fetchIssues() {
    const url = `https://api.github.com/repos/${CFG.owner}/${CFG.repo}/issues?state=all&per_page=50`;
    const r = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error("GitHub " + r.status);
    return (await r.json()).filter((i) => !i.pull_request);
  }
  async function loadRequests(trip) {
    const issues = await fetchIssues();
    reqCount = issues.filter((i) => i.state === "open").length;
    const tab = document.querySelector('.tab[data-tab="requests"]');
    if (tab && reqCount) tab.insertAdjacentHTML("beforeend", `<span class="badge">${reqCount}</span>`);
    return issues;
  }
  async function renderRequests(trip, body) {
    body.innerHTML = `
      <div class="panel">
        <div class="req-hero">
          <div>
            <h2>💬 家人的规划请求</h2>
            <p class="intro" style="margin:0">想加一个景点、改一个时间、想吃什么，都可以在这里提。我会根据请求更新行程。</p>
          </div>
          <a class="btn primary" href="${issueNewUrl(`[${trip.title}] `)}" target="_blank" rel="noopener">＋ 提交新请求</a>
        </div>
        <ol class="steps">
          <li>点“提交新请求”，会打开 GitHub 的表单（第一次需要注册一个免费 GitHub 账号）。</li>
          <li>选旅行和日期，写下想法，点 Submit。</li>
          <li>处理后行程会更新，请求会标记为“已处理”。</li>
        </ol>
      </div>
      <div class="panel" id="req-list"><p class="intro">正在读取请求…</p></div>`;
    const box = document.getElementById("req-list");
    try {
      const issues = await fetchIssues();
      if (!issues.length) { box.innerHTML = `<h2>请求列表</h2><p class="intro">还没有请求，来提第一个吧 🙂</p>`; return; }
      box.innerHTML = `<h2>请求列表</h2>` + issues.map((i) => `
        <div class="req">
          <div class="t"><a href="${esc(i.html_url)}" target="_blank" rel="noopener">${esc(i.title)}</a>
            <span class="lbl">${i.state === "open" ? "🟡 待处理" : "✅ 已处理"}</span></div>
          <div class="m">${esc(i.user && i.user.login)} · ${new Date(i.created_at).toLocaleDateString("zh-CN")} · ${i.comments} 条回复</div>
        </div>`).join("");
    } catch (e) {
      box.innerHTML = `<h2>请求列表</h2><p class="intro">暂时读不到列表（${esc(e.message)}）。<a href="https://github.com/${CFG.owner}/${CFG.repo}/issues" target="_blank" rel="noopener">直接去 GitHub 查看 →</a></p>`;
    }
  }
})();
