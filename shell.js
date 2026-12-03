// CMS 평촌 · 무배너 전체화면 앱 쉘 (Google Apps Script 상단 경고 배너 완전 제거)
// - 외부 호스팅(Cloudflare Pages / Vercel / Netlify)에서 XFrameOptionsMode.ALLOWALL 로 임베드하면
//   Google Apps Script 공식 정책에 따라 "이 애플리케이션은 Google Apps Script 사용자가 만들었습니다" 배너가 출력되지 않습니다.
(function () {
  var PORTAL  = "https://script.google.com/macros/s/AKfycbySbnvHNJoO18RIu8ZrRd7MQxJflIXaMgQNiKn0nEi9nB8NNo3NdlgaghYThL26MAbh/exec";
  var ERP     = "https://script.google.com/macros/s/AKfycbx7QEuEb8iB567wwockrJQSv4-XSJB2Dz09HwrPrtslfclueK8oj1_PPM43hwtZ9CaxCQ/exec";
  var MATH    = "https://script.google.com/macros/s/AKfycbwAl0BI3gBhr85Na-zaixCsEBhP2Xyb_rQNeVMMNls-0zTc-4mMQjRTI5Lm--I4rdd0/exec";
  var SCIENCE = "https://script.google.com/macros/s/AKfycbxyDBQfgcOKqV-NHoKqIY1NzweWWwl6Z6BZTd7Q_Gl978iutti10gN7aQVCm-T5kTv-EA/exec";

  var ROUTES = {
    "":          { title: "CMS 평촌 · 교사 브리핑 & 시간표",       url: PORTAL,                          v2: true, v2Mode: "" },
    "brief":     { title: "CMS 평촌 · 교사 브리핑 & 시간표",       url: PORTAL,                          v2: true, v2Mode: "" },
    "tt":        { title: "CMS 평촌 · 교사 브리핑 & 시간표",       url: PORTAL,                          v2: true, v2Mode: "" },
    "브리핑":    { title: "CMS 평촌 · 교사 브리핑 & 시간표",       url: PORTAL,                          v2: true, v2Mode: "" },
    "시간표":    { title: "CMS 평촌 · 교사 브리핑 & 시간표",       url: PORTAL,                          v2: true, v2Mode: "" },
    "naesin":    { title: "CMS 평촌 · 중등 내신대비 통합 관리",    url: PORTAL + "?mode=naesin",         v2: true, v2Mode: "naesin" },
    "내신":      { title: "CMS 평촌 · 중등 내신대비 통합 관리",    url: PORTAL + "?mode=naesin",         v2: true, v2Mode: "naesin" },
    "gatt":      { title: "CMS 평촌 · G반 통합 출석부",            url: PORTAL + "?mode=gatt",           v2: true, v2Mode: "gatt" },
    "g출석":     { title: "CMS 평촌 · G반 통합 출석부",            url: PORTAL + "?mode=gatt",           v2: true, v2Mode: "gatt" },
    "g반출석부": { title: "CMS 평촌 · G반 통합 출석부",            url: PORTAL + "?mode=gatt",           v2: true, v2Mode: "gatt" },
    "matt":      { title: "CMS 평촌 · M반 통합 출석부",            url: PORTAL + "?mode=matt",           v2: true, v2Mode: "matt" },
    "m출석":     { title: "CMS 평촌 · M반 통합 출석부",            url: PORTAL + "?mode=matt",           v2: true, v2Mode: "matt" },
    "m반출석부": { title: "CMS 평촌 · M반 통합 출석부",            url: PORTAL + "?mode=matt",           v2: true, v2Mode: "matt" },
    "wt":        { title: "CMS 평촌 · 주간테스트 스튜디오",        url: PORTAL + "?mode=weeklytest",     v2: true, v2Mode: "weeklytest" },
    "weeklytest":{ title: "CMS 평촌 · 주간테스트 스튜디오",        url: PORTAL + "?mode=weeklytest",     v2: true, v2Mode: "weeklytest" },
    "주간테스트":{ title: "CMS 평촌 · 주간테스트 스튜디오",        url: PORTAL + "?mode=weeklytest",     v2: true, v2Mode: "weeklytest" },
    "stutt":     { title: "CMS 평촌 · 학생별 시간표 & 보강영상",   url: PORTAL + "?mode=stutt",          v2: true, v2Mode: "stutt" },
    "학생별시간표":{ title: "CMS 평촌 · 학생별 시간표 & 보강영상", url: PORTAL + "?mode=stutt",          v2: true, v2Mode: "stutt" },
    "stu":       { title: "CMS 평촌 · 학생 시간표 조회",           url: PORTAL + "?mode=stutt&student=1" },
    "학생시간표":{ title: "CMS 평촌 · 학생 시간표 조회",           url: PORTAL + "?mode=stutt&student=1" },
    "admin":     { title: "CMS 평촌 · 포털 관리자 스튜디오",       url: PORTAL + "?mode=admin",          v2: true, v2Mode: "admin" },
    "관리자":    { title: "CMS 평촌 · 포털 관리자 스튜디오",       url: PORTAL + "?mode=admin",          v2: true, v2Mode: "admin" },
    "erp":       { title: "CMS 평촌 · 메인 학원ERP · 성적입력",    url: ERP },
    "input":     { title: "CMS 평촌 · 메인 학원ERP · 성적입력",    url: ERP },
    "성적입력":  { title: "CMS 평촌 · 메인 학원ERP · 성적입력",    url: ERP },
    "att":       { title: "CMS 평촌 · 출석 관리 시스템",           url: ERP + "?mode=attendance" },
    "attendance":{ title: "CMS 평촌 · 출석 관리 시스템",           url: ERP + "?mode=attendance" },
    "출석":      { title: "CMS 평촌 · 출석 관리 시스템",           url: ERP + "?mode=attendance" },
    "manage":    { title: "CMS 평촌 · 반 관리 시스템",             url: ERP + "?mode=manage" },
    "반관리":    { title: "CMS 평촌 · 반 관리 시스템",             url: ERP + "?mode=manage" },
    "score":     { title: "CMS 평촌 · 수학성적표",                 url: MATH },
    "report":    { title: "CMS 평촌 · 수학성적표",                 url: MATH },
    "성적표":    { title: "CMS 평촌 · 수학성적표",                 url: MATH },
    "teacher":   { title: "CMS 평촌 · 교사용 개별 성적조회",       url: MATH + "?mode=teacher" },
    "성적조회":  { title: "CMS 평촌 · 교사용 개별 성적조회",       url: MATH + "?mode=teacher" },
    "pivot":     { title: "CMS 평촌 · 반별 성적 피벗 & 반배정",    url: MATH + "?mode=pivot" },
    "피벗":      { title: "CMS 평촌 · 반별 성적 피벗 & 반배정",    url: MATH + "?mode=pivot" },
    "science":   { title: "CMS 평촌 · 과학성적표",                 url: SCIENCE },
    "sci":       { title: "CMS 평촌 · 과학성적표",                 url: SCIENCE },
    "과학":      { title: "CMS 평촌 · 과학성적표",                 url: SCIENCE },
    "과학성적표":{ title: "CMS 평촌 · 과학성적표",                 url: SCIENCE }
  };

  function resolveRoute(explicitKey) {
    var params = new URLSearchParams(window.location.search || "");
    var to = (params.get("to") || "").trim().toLowerCase();
    if (to === "hub" || to === "all" || to === "런처" || to === "전체") {
      window.location.replace("/hub/");
      return null;
    }

    var key = typeof explicitKey === "string" ? explicitKey.trim().toLowerCase() : "";
    if (!key && to && ROUTES[to]) {
      key = to;
      params.delete("to");
    }
    if (!key) {
      var rawPath = decodeURIComponent(window.location.pathname || "").replace(/^\/+|\/+$/g, "").toLowerCase();
      var seg = rawPath.split("/").pop() || "";
      if (seg === "index.html") seg = rawPath.split("/").slice(-2, -1)[0] || "";
      if (seg === "hub" || seg === "all" || seg === "런처" || seg === "전체") {
        window.location.replace("/hub/");
        return null;
      }
      key = ROUTES[seg] ? seg : "";
    }

    var entry = ROUTES[key] || ROUTES[""];
    var classic = params.get("classic") === "1" || params.get("gas") === "1";
    var direct = params.get("direct") === "1";
    var studentRo = params.get("student") === "1";
    var reqMode = String(params.get("mode") || "").trim().toLowerCase();

    // 교사 포털 경로는 기본값으로 iframe 없는 초고속 직결 모드(/v2/)로 즉시 진입!
    // (학생 자가조회 ?student=1, 모바일 촬영채점 ?mode=mscan, 비상 구버전 ?classic=1 은 기존 GAS 쉘 유지)
    if (entry.v2 && !classic && !direct && !studentRo && reqMode !== "mscan") {
      if (entry.v2Mode && !params.get("mode")) {
        params.set("mode", entry.v2Mode);
      }
      var v2Qs = params.toString();
      var v2Url = "/v2/" + (v2Qs ? "?" + v2Qs : "") + (window.location.hash || "");
      window.location.replace(v2Url);
      return null;
    }

    if (classic) { params.delete("classic"); params.delete("gas"); }
    if (direct) params.delete("direct");

    var dest = entry.url;
    if (dest.indexOf(SCIENCE) === 0) {
      params.set("inShell", "1");
    }
    var extraQs = params.toString();
    if (extraQs) {
      dest += (dest.indexOf("?") === -1 ? "?" : "&") + extraQs;
    }
    if (window.location.hash) {
      dest += window.location.hash;
    }
    return { title: entry.title, url: dest, direct: direct };
  }

  function injectPreconnects() {
    var head = document.head || document.documentElement;
    if (!head) return;
    [
      { rel: "preconnect", href: "https://script.google.com" },
      { rel: "preconnect", href: "https://script.googleusercontent.com" },
      { rel: "preconnect", href: "https://cdn.jsdelivr.net", cross: true },
      { rel: "dns-prefetch", href: "https://script.google.com" },
      { rel: "dns-prefetch", href: "https://script.googleusercontent.com" }
    ].forEach(function (it) {
      if (head.querySelector('link[rel="' + it.rel + '"][href="' + it.href + '"]')) return;
      var l = document.createElement("link");
      l.rel = it.rel;
      l.href = it.href;
      if (it.cross) l.crossOrigin = "anonymous";
      head.appendChild(l);
    });
  }

  function mountCmsShell(explicitKey) {
    injectPreconnects();
    var resolved = resolveRoute(explicitKey);
    if (!resolved) return;

    if (resolved.title) document.title = resolved.title;
    if (resolved.direct) {
      window.location.replace(resolved.url);
      return;
    }

    var isDark = false;
    try {
      var savedTheme = localStorage.getItem("CMS_MIN_THEME");
      isDark = savedTheme ? (savedTheme === "dark") : (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    } catch (_) {}
    var bgHex = isDark ? "#131722" : "#f6f7f9";
    var fgHex = isDark ? "#e2e8f0" : "#0f172a";
    var subHex = isDark ? "#8695ab" : "#64748b";
    var trackHex = isDark ? "rgba(255,255,255,0.10)" : "rgba(15,23,42,0.08)";

    var css = document.createElement("style");
    css.textContent = [
      "html, body { margin:0; padding:0; width:100%; height:100%; height:100dvh; overflow:hidden; -webkit-overflow-scrolling:touch; touch-action:pan-x pan-y; background:" + bgHex + "; font-family:-apple-system,BlinkMacSystemFont,'SF Pro Display','Pretendard',sans-serif; -webkit-font-smoothing:antialiased; }",
      "#cmsShellFrame { position:fixed; inset:0; width:100%; height:100%; border:0; display:block; background:" + bgHex + "; -webkit-overflow-scrolling:touch; }",
      "#cmsShellSplash { position:fixed; inset:0; z-index:20; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; padding:20px; background:" + bgHex + "; color:" + fgHex + "; transition:opacity .18s cubic-bezier(0.16,1,0.3,1); }",
      "#cmsShellSplash.hide { opacity:0; pointer-events:none; }",
      ".cms-sp-mark { width:46px; height:46px; border-radius:13px; background:" + (isDark ? "linear-gradient(145deg,#2563eb 0%,#1d4ed8 100%)" : "linear-gradient(145deg,#0f172a 0%,#334155 100%)") + "; color:#fff; font-size:15px; font-weight:800; letter-spacing:-0.04em; display:flex; align-items:center; justify-content:center; box-shadow:inset 0 1px 0 rgba(255,255,255,0.22), 0 10px 24px -6px rgba(15,23,42,0.28); }",
      ".cms-sp-hud { width:min(410px, calc(100vw - 32px)); padding:13px 16px 12px; border-radius:14px; background:linear-gradient(135deg, rgba(15,23,42,0.97) 0%, rgba(17,24,39,0.95) 100%); border:1px solid rgba(56,189,248,0.28); box-shadow:0 18px 40px -12px rgba(2,6,23,0.45), 0 0 0 1px rgba(255,255,255,0.05) inset; color:#f8fafc; }",
      ".cms-sp-hud-top { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:9px; }",
      ".cms-sp-hud-left { display:flex; align-items:center; gap:8px; min-width:0; flex:1; }",
      ".cms-sp-hud-ring { width:18px; height:18px; flex:0 0 18px; animation:cmsSpSpin 0.9s linear infinite; filter:drop-shadow(0 0 5px rgba(56,189,248,0.45)); }",
      "@keyframes cmsSpSpin { to { transform:rotate(360deg); } }",
      ".cms-sp-hud-badge { flex:0 0 auto; font-size:10.5px; font-weight:800; padding:2px 7px; border-radius:999px; background:linear-gradient(90deg,#0284c7,#059669); color:#fff; letter-spacing:-0.01em; }",
      ".cms-sp-hud-title { font-size:12.5px; font-weight:700; color:#f1f5f9; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }",
      ".cms-sp-hud-right { display:flex; align-items:center; gap:7px; flex:0 0 auto; }",
      ".cms-sp-hud-stage { font-size:10.5px; font-weight:700; color:#94a3b8; white-space:nowrap; }",
      ".cms-sp-hud-pct { font-size:14.5px; font-weight:900; color:#38bdf8; font-variant-numeric:tabular-nums; min-width:38px; text-align:right; letter-spacing:-0.02em; }",
      ".cms-sp-hud-track { width:100%; height:6px; border-radius:999px; background:rgba(148,163,184,0.22); overflow:hidden; }",
      ".cms-sp-hud-fill { width:8%; height:100%; border-radius:999px; background:linear-gradient(90deg,#38bdf8 0%,#06b6d4 52%,#10b981 100%); box-shadow:0 0 10px rgba(56,189,248,0.5); transition:width 0.08s linear; }",
      ".cms-sp-s { font-size:11.5px; color:" + subHex + "; letter-spacing:-0.01em; }"
    ].join("\n");
    (document.head || document.documentElement).appendChild(css);

    var render = function () {
      document.body.innerHTML = "";

      var splash = document.createElement("div");
      splash.id = "cmsShellSplash";
      splash.innerHTML =
        '<div class="cms-sp-mark">CMS</div>' +
        '<div class="cms-sp-hud">' +
          '<div class="cms-sp-hud-top">' +
            '<div class="cms-sp-hud-left">' +
              '<svg class="cms-sp-hud-ring" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
                '<circle cx="12" cy="12" r="9" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" stroke-dasharray="22 57" stroke-dashoffset="0"/>' +
                '<circle cx="12" cy="12" r="9" stroke="#06b6d4" stroke-width="3" stroke-linecap="round" stroke-dasharray="10 57" stroke-dashoffset="-14"/>' +
                '<circle cx="12" cy="12" r="9" stroke="#10b981" stroke-width="3" stroke-linecap="round" stroke-dasharray="19 57" stroke-dashoffset="-20"/>' +
              '</svg>' +
              '<span class="cms-sp-hud-badge">연결 중</span>' +
              '<span class="cms-sp-hud-title">' + resolved.title + '</span>' +
            '</div>' +
            '<div class="cms-sp-hud-right">' +
              '<span class="cms-sp-hud-stage" id="cmsSpStage">연결 준비</span>' +
              '<span class="cms-sp-hud-pct" id="cmsSpPct">8%</span>' +
            '</div>' +
          '</div>' +
          '<div class="cms-sp-hud-track"><div class="cms-sp-hud-fill" id="cmsSpFill"></div></div>' +
        '</div>' +
        '<div class="cms-sp-s">잠시만 기다려 주세요 · 화면을 불러오는 중입니다</div>';

      var spPct = 8;
      var spStart = Date.now();
      var spClosed = false;
      var applySpPct = function (v) {
        spPct = Math.max(spPct, Math.min(100, Math.round(v)));
        var pctEl = splash.querySelector("#cmsSpPct");
        var fillEl = splash.querySelector("#cmsSpFill");
        var stEl = splash.querySelector("#cmsSpStage");
        if (pctEl) pctEl.textContent = spPct + "%";
        if (fillEl) fillEl.style.width = spPct + "%";
        if (stEl) {
          stEl.textContent = spPct >= 100 ? "완료" : (spPct >= 82 ? "거의 완료" : (spPct >= 46 ? "화면 구성" : (spPct >= 18 ? "데이터 수신" : "연결 준비")));
        }
      };
      var spTimer = setInterval(function () {
        if (spClosed) return;
        var el = Date.now() - spStart;
        var next = 8 + 84 * (1 - Math.exp(-el / 1350));
        applySpPct(Math.min(92, next));
      }, 50);

      var iframe = document.createElement("iframe");
      iframe.id = "cmsShellFrame";
      iframe.title = resolved.title;
      iframe.src = resolved.url;
      iframe.setAttribute("allow", "camera; microphone; clipboard-read; clipboard-write; fullscreen; display-capture; autoplay");
      iframe.setAttribute("allowfullscreen", "true");
      iframe.setAttribute("referrerpolicy", "no-referrer-when-downgrade");

      var hideSplash = function () {
        if (spClosed) return;
        spClosed = true;
        clearInterval(spTimer);
        applySpPct(100);
        setTimeout(function () {
          if (splash.classList.contains("hide")) return;
          splash.classList.add("hide");
          setTimeout(function () { try { splash.remove(); } catch (_) {} }, 180);
        }, 90);
      };
      iframe.addEventListener("load", hideSplash);
      setTimeout(hideSplash, 4500);

      document.body.appendChild(iframe);
      document.body.appendChild(splash);

      // 내부 앱 초기 페인트 완료 신호(CMS_PORTAL_BOOT_PAINTED) 수신 시 iframe.onload 대기 없이 스플래시 즉시 제거!
      window.addEventListener("message", function (ev) {
        var d = ev && ev.data;
        if (!d || typeof d !== "object") return;
        if (d.type === "CMS_PORTAL_BOOT_PAINTED") {
          hideSplash();
          return;
        }
        if (d.source !== "CMS_SCI_SHELL_NAV") return;
        var q = String(d.query || "");
        var nextUrl = SCIENCE + q + (q.indexOf("?") === -1 ? "?inShell=1" : "&inShell=1");
        iframe.src = nextUrl;
      });
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", render, { once: true });
    } else {
      render();
    }
  }

  window.CMS_MOUNT_SHELL = mountCmsShell;
  window.CMS_SHELL_ROUTES = ROUTES;
})();
