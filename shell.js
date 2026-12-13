// CMS 평촌 · 학부모·학생 전용 무배너 앱 쉘 (교사 영역 100% 물리 분리)
(function () {
  "use strict";

  var PARENT_HUB = "https://script.google.com/macros/s/AKfycbwAl0BI3gBhr85Na-zaixCsEBhP2Xyb_rQNeVMMNls-0zTc-4mMQjRTI5Lm--I4rdd0/exec";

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

  function mountParentShell(customTitle) {
    injectPreconnects();
    var title = String(customTitle || "CMS 평촌 · 학부모·학생 포털");
    document.title = title;

    var bgHex = "#f4f2ec";
    var fgHex = "#181715";
    var subHex = "#524e46";

    var css = document.createElement("style");
    css.textContent = [
      "html, body { margin:0; padding:0; width:100%; height:100%; height:100dvh; overflow:hidden; -webkit-overflow-scrolling:touch; touch-action:pan-x pan-y; background:" + bgHex + "; font-family:'Pretendard Variable',Pretendard,-apple-system,BlinkMacSystemFont,'SF Pro Display',sans-serif; -webkit-font-smoothing:antialiased; }",
      "#cmsShellFrame { position:fixed; inset:0; width:100%; height:100%; border:0; display:block; background:" + bgHex + "; -webkit-overflow-scrolling:touch; }",
      "#cmsShellSplash { position:fixed; inset:0; z-index:20; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; padding:20px; background:linear-gradient(125deg, rgba(244,242,236,0.92) 0%, rgba(244,242,236,0.78) 54%, rgba(241,247,253,0.45) 100%), url('/art/parent-hero.webp') right center / cover no-repeat; color:" + fgHex + "; transition:opacity .18s cubic-bezier(0.16,1,0.3,1); }",
      "#cmsShellSplash.hide { opacity:0; pointer-events:none; }",
      ".cms-sp-mark { width:48px; height:48px; border-radius:14px; background:linear-gradient(145deg,#1b3d5c 0%,#12283d 100%); color:#fff; font-size:15px; font-weight:700; letter-spacing:-0.04em; display:flex; align-items:center; justify-content:center; box-shadow:inset 0 1px 0 rgba(255,255,255,0.22), 0 12px 26px -6px rgba(27,61,92,0.34); }",
      ".cms-sp-hud { width:min(410px, calc(100vw - 32px)); padding:13px 16px 12px; border-radius:14px; background:linear-gradient(135deg, rgba(15,23,42,0.97) 0%, rgba(17,24,39,0.95) 100%); border:1px solid rgba(56,189,248,0.28); box-shadow:0 18px 40px -12px rgba(2,6,23,0.45); color:#f8fafc; }",
      ".cms-sp-hud-top { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:9px; }",
      ".cms-sp-hud-left { display:flex; align-items:center; gap:8px; min-width:0; flex:1; }",
      ".cms-sp-hud-ring { width:18px; height:18px; flex:0 0 18px; animation:cmsSpSpin 0.9s linear infinite; }",
      "@keyframes cmsSpSpin { to { transform:rotate(360deg); } }",
      ".cms-sp-hud-badge { flex:0 0 auto; font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:999px; background:linear-gradient(90deg,#0284c7,#059669); color:#fff; }",
      ".cms-sp-hud-title { font-size:12.5px; font-weight:600; color:#f1f5f9; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }",
      ".cms-sp-hud-right { display:flex; align-items:center; gap:7px; flex:0 0 auto; }",
      ".cms-sp-hud-stage { font-size:10.5px; font-weight:600; color:#94a3b8; white-space:nowrap; }",
      ".cms-sp-hud-pct { font-size:14px; font-weight:700; color:#38bdf8; font-variant-numeric:tabular-nums lining-nums; min-width:38px; text-align:right; }",
      ".cms-sp-hud-track { width:100%; height:6px; border-radius:999px; background:rgba(148,163,184,0.22); overflow:hidden; }",
      ".cms-sp-hud-fill { width:8%; height:100%; border-radius:999px; background:linear-gradient(90deg,#38bdf8 0%,#06b6d4 52%,#10b981 100%); transition:width 0.08s linear; }",
      ".cms-sp-s { font-size:11.5px; color:" + subHex + "; letter-spacing:-0.01em; word-break:keep-all; }"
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
              '<span class="cms-sp-hud-title">' + title + '</span>' +
            '</div>' +
            '<div class="cms-sp-hud-right">' +
              '<span class="cms-sp-hud-stage" id="cmsSpStage">연결 준비</span>' +
              '<span class="cms-sp-hud-pct" id="cmsSpPct">8%</span>' +
            '</div>' +
          '</div>' +
          '<div class="cms-sp-hud-track"><div class="cms-sp-hud-fill" id="cmsSpFill"></div></div>' +
        '</div>' +
        '<div class="cms-sp-s">잠시만 기다려 주세요 · 학부모·학생 포털을 불러오는 중입니다</div>';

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

      // 모든 외부 쿼리 파라미터(?mode=teacher 등)를 차단하고 순수 학부모·학생 포털 기본 화면만 마운트
      var iframe = document.createElement("iframe");
      iframe.id = "cmsShellFrame";
      iframe.title = title;
      iframe.src = PARENT_HUB;
      iframe.setAttribute("allow", "clipboard-read; clipboard-write; fullscreen; autoplay");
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

      window.addEventListener("message", function (ev) {
        var d = ev && ev.data;
        if (d && typeof d === "object" && d.type === "CMS_PORTAL_BOOT_PAINTED") {
          hideSplash();
        }
      });
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", render, { once: true });
    } else {
      render();
    }
  }

  window.CMS_MOUNT_PARENT_SHELL = mountParentShell;
  window.CMS_MOUNT_SHELL = function () { mountParentShell("CMS 평촌 · 학부모·학생 포털"); };
})();
