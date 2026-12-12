// =========================================================================
    // 전역 상단 탑바 [📂 자동채점] 실시간 모니터 & 플로팅 진행 현황 창
    // =========================================================================
    (function() {
      const MON = window.CMS_WT_AUTO_MON = {
        online: false,
        watchDir: "",
        pendingCount: 0,
        activeJob: null,
        history: [],
        winOpen: false,
        winMini: false,
        lastActiveJobId: "",
        lastDoneBannerUntil: 0,
        lastDoneSummary: "",
        lastFetchedAt: 0,
        pollTimer: null,
        tickTimer: null
      };

      function fmtDur_(ms) {
        const s = Math.max(0, Math.floor(ms / 1000));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return m > 0 ? (m + "분 " + (r < 10 ? "0" : "") + r + "초") : (r + "초");
      }

      function escHtml_(v) {
        return String(v == null ? "" : v)
          .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
      }

      function queryStatusNow_() {
        try {
          window.postMessage({ source: "CMS_PORTAL_WEBAPP", type: "CMS_WT_WATCHER_STATUS_QUERY" }, "*");
        } catch (_) {}
      }
      window.cmsQueryWtAutoStatusNow_ = queryStatusNow_;

      function renderPill_() {
        const btn = document.getElementById("cmsWtAutoPillBtn");
        const txt = document.getElementById("cmsWtAutoPillTxt");
        if (!btn || !txt) return;
        btn.classList.remove("is-idle", "is-running", "is-done", "is-off");

        if (MON.activeJob) {
          const aj = MON.activeJob;
          const elapsed = aj.claimedAt ? fmtDur_(Date.now() - aj.claimedAt) : "";
          const pct = Number(aj.pct || 0);
          btn.classList.add("is-running");
          txt.textContent = "자동채점 중" + (pct > 0 ? (" " + pct + "%") : "") + (elapsed ? (" · " + elapsed) : "");
          btn.title = "진행 중: " + (aj.fileName || "") + " — " + (aj.stageText || "") + " (클릭하여 실시간 현황창 열기)";
          return;
        }
        if (MON.lastDoneBannerUntil > Date.now() && MON.lastDoneSummary) {
          btn.classList.add("is-done");
          txt.textContent = "✓ " + MON.lastDoneSummary;
          btn.title = "최근 자동채점 완료 (클릭하여 처리 이력 보기)";
          return;
        }
        if (MON.online) {
          btn.classList.add("is-idle");
          txt.textContent = MON.pendingCount > 0 ? ("자동채점 대기 " + MON.pendingCount + "건") : "자동채점 대기";
          btn.title = "주간테스트(스캔) 폴더 실시간 감시 중 (클릭하여 현황·이력 보기)";
        } else {
          btn.classList.add("is-off");
          txt.textContent = "자동채점";
          btn.title = "주간테스트(스캔) 폴더 자동감시 상태 확인";
        }
      }

      function renderLiveWin_() {
        const el = document.getElementById("cmsWtAutoLiveWin");
        if (!el) return;
        if (!MON.winOpen) {
          el.classList.remove("open", "is-mini");
          el.innerHTML = "";
          return;
        }
        el.classList.add("open");

        const aj = MON.activeJob;
        if (MON.winMini) {
          el.classList.add("is-mini");
          const dotCls = aj ? "is-blue" : (MON.online ? "is-done" : "is-err");
          const miniTxt = aj
            ? ("자동채점 중 (" + Number(aj.pct || 10) + "%) · " + (aj.stageText || aj.fileName || ""))
            : (MON.online ? "주간테스트 자동채점 대기 중" : "자동감시 오프라인");
          el.innerHTML =
            '<div class="cms-br-live-hd" onclick="cmsToggleWtAutoLiveWinMini_(event)">' +
              '<div class="cms-br-live-title">' +
                '<span class="cms-br-pulse-dot ' + dotCls + '"></span>' +
                '<span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:255px;">' + escHtml_(miniTxt) + '</span>' +
              '</div>' +
              '<div style="display:flex; align-items:center; gap:4px;">' +
                '<button type="button" class="cms-br-live-icobtn" title="펼치기" onclick="cmsToggleWtAutoLiveWinMini_(event)">▼</button>' +
                '<button type="button" class="cms-br-live-icobtn" title="닫기" onclick="cmsCloseWtAutoLiveWin_(event)">✕</button>' +
              '</div>' +
            '</div>';
          return;
        }

        el.classList.remove("is-mini");
        const hdDot = aj ? "is-blue" : (MON.online ? "is-done" : "is-err");
        const hdBadge = aj
          ? ('<span class="cms-br-badge blue">' + Number(aj.pct || 10) + '% · ' + (aj.claimedAt ? fmtDur_(Date.now() - aj.claimedAt) : "진행") + '</span>')
          : (MON.online ? '<span class="cms-br-badge ok">감시 ON</span>' : '<span class="cms-br-badge">오프라인</span>');

        let bodyHtml = "";
        if (aj) {
          const step = Number(aj.step || 1);
          const pct = Math.max(6, Math.min(99, Number(aj.pct || 10)));
          const elapsedTxt = aj.claimedAt ? fmtDur_(Date.now() - aj.claimedAt) : "0초";
          const sinceUpd = aj.updatedAt ? Math.max(0, Math.floor((Date.now() - aj.updatedAt) / 1000)) : 0;
          const sizeKb = aj.size ? ((aj.size / 1024).toFixed(0) + " KB") : "";
          const steps = ["1. 파일 감지", "2. QR·학생 판별", "3. AI 서술형 채점", "4. ERP 기록·이동"];
          const stepsHtml = '<div class="cms-br-steps">' + steps.map(function(lbl, idx) {
            const sNo = idx + 1;
            const cls = sNo < step ? " is-done" : (sNo === step ? " is-cur" : "");
            return '<div class="cms-br-step' + cls + '">' + escHtml_(lbl) + '</div>';
          }).join("") + '</div>';

          bodyHtml +=
            '<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">' +
              '<div class="cms-ic-in" style="font-size:12.5px; font-weight:700; color:var(--text-1); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:255px;" title="' + escHtml_(aj.fileName || "") + '">' + window.cmsIc_("file", 13) + '<span style="overflow:hidden; text-overflow:ellipsis;">' + escHtml_(aj.fileName || "scan.pdf") + '</span></div>' +
              '<span class="cms-ic-in" style="font-size:11px; font-weight:600; color:var(--text-3);">' + escHtml_(sizeKb) + ' · ' + window.cmsIc_("clock", 11) + '<span>' + escHtml_(elapsedTxt) + '</span></span>' +
            '</div>' +
            stepsHtml +
            '<div class="cms-wtauto-prog"><div class="cms-wtauto-prog-fill" style="width:' + pct + '%;"></div></div>' +
            '<div style="padding:8px 10px; border-radius:9px; background:var(--blue-soft); border:1px solid var(--blue-border); font-size:12px; font-weight:700; color:#1e40af; line-height:1.45;">' +
              '<span class="cms-ic-in">' + window.cmsIc_("bolt", 13) + '<span>' + escHtml_(aj.stageText || "시험지 QR 판별 및 분석 중...") + '</span></span>' +
              '<div style="font-size:11px; font-weight:500; color:' + (sinceUpd > 35 ? '#dc2626' : '#475569') + '; margin-top:4px;">' +
                (sinceUpd > 35
                  ? ('<span class="cms-ic-in">' + window.cmsIc_("alert", 12) + '<span>' + sinceUpd + '초 동안 진행 신호가 멈춰 있습니다. 아래 [재시도]를 눌러 즉시 다시 시작할 수 있습니다.</span></span>')
                  : ('<span class="cms-ic-in">' + window.cmsIc_("signal", 12) + '<span>실시간 신호 정상 (' + (sinceUpd <= 4 ? '방금 전 갱신' : (sinceUpd + '초 전 갱신')) + ')</span></span>')) +
              '</div>' +
            '</div>' +
            '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
              '<button type="button" class="cms-br-btn primary" style="flex:1;" onclick="openWeeklyTestEntry(\'exam\'); if(typeof openWtSubTab===\'function\') setTimeout(function(){ openWtSubTab(\'grade\'); }, 120);">주간테스트 채점 화면 →</button>' +
              '<button type="button" class="cms-br-btn cms-ic-in" onclick="cmsWtAutoForceRetry_(\'' + escHtml_(aj.jobId || "") + '\')" title="멈춰있는 작업을 대기열로 돌려 즉시 다시 채점합니다">' + window.cmsIc_("refresh", 12) + '<span>재시도</span></button>' +
              '<button type="button" class="cms-br-btn" onclick="try{window.postMessage({source:\'CMS_PORTAL_WEBAPP\',type:\'CMS_GEM_SHOW_TAB\'},\'*\');}catch(_){}">Gemini 창</button>' +
            '</div>';
        } else if (MON.online) {
          bodyHtml +=
            '<div style="padding:10px 12px; border-radius:10px; background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.28); font-size:12.5px; color:#047857; font-weight:600; line-height:1.52;">' +
              '<span class="cms-ic-in"><span class="cms-live-pill-dot"></span><strong>주간테스트(스캔)</strong><span>폴더 실시간 감시 중' + (MON.pendingCount > 0 ? (' · 대기 중 ' + MON.pendingCount + '건') : '') + '</span></span>' +
              '<div style="font-size:11.5px; font-weight:500; color:#475569; margin-top:4px;">스캔 PDF가 들어오면 QR 자동 판별 ➔ 하이드로젠·하이 서술형 채점 ➔ ERP 성적 기록 ➔ <code>채점완료/</code> 자동 이동까지 논스톱 처리됩니다.</div>' +
            '</div>';
        } else {
          bodyHtml +=
            '<div style="padding:10px 12px; border-radius:10px; background:var(--red-soft); border:1px solid rgba(225,29,72,0.28); font-size:12.5px; color:var(--red); font-weight:600; line-height:1.52;">' +
              '<span class="cms-ic-in"><span class="cms-live-pill-dot is-idle"></span><span>로컬 스캔 감시 데몬 또는 크롬 확장 브릿지가 연결되지 않았습니다.</span></span>' +
              '<div style="font-size:11.5px; font-weight:500; color:var(--text-2); margin-top:4px;">크롬 확장 프로그램(v2.2.4)이 켜져 있는지 확인 후 새로고침해 주세요.</div>' +
            '</div>';
        }

        // 최근 처리 이력
        const hist = Array.isArray(MON.history) ? MON.history.slice(0, 8) : [];
        bodyHtml +=
          '<div class="cms-br-jobs-box">' +
            '<div class="cms-br-jobs-hd">' +
              '<span class="cms-ic-in">' + window.cmsIc_("clipboard", 13) + '<span>최근 자동채점 처리 이력 (' + hist.length + '건)</span></span>' +
              '<button type="button" style="border:none; background:none; color:var(--blue); font-size:11px; font-weight:600; cursor:pointer; padding:0;" onclick="cmsQueryWtAutoStatusNow_()">새로고침</button>' +
            '</div>';
        if (!hist.length) {
          bodyHtml += '<div style="font-size:11.5px; color:var(--text-3); padding:4px 2px;">아직 자동채점 완료 이력이 없습니다.</div>';
        } else {
          hist.forEach(function(h) {
            const isOk = h.status === "graded";
            const isNon = h.status === "non_exam" || h.status === "duplicate_skipped";
            const badgeHtml = isOk
              ? ('<span style="color:#059669;" class="cms-ic-in">' + window.cmsIc_("check", 13) + '<span>채점완료</span></span>')
              : (isNon
                ? ('<span style="color:#475569;" class="cms-ic-in">' + window.cmsIc_("folder", 13) + '<span>이동</span></span>')
                : ('<span style="color:#dc2626;" class="cms-ic-in">' + window.cmsIc_("alert", 13) + '<span>오류</span></span>'));
            const tsShort = String(h.ts || "").replace(/^\d{4}-/, "").slice(0, 11);
            bodyHtml +=
              '<div class="cms-br-job-row' + (isOk ? '' : (isNon ? '' : ' is-err')) + '" style="flex-direction:column; align-items:stretch; gap:2px;">' +
                '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; font-weight:600;">' +
                  '<span class="cms-ic-in" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0;">' + badgeHtml + ' <span style="overflow:hidden; text-overflow:ellipsis;">' + escHtml_(h.finalName || h.fileName || "") + '</span></span>' +
                  '<span style="font-size:10px; color:var(--text-3); flex-shrink:0;">' + escHtml_(tsShort) + '</span>' +
                '</div>' +
                (h.summary ? ('<div style="font-size:10.5px; color:var(--text-3); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">' + escHtml_(h.summary) + '</div>') : '') +
              '</div>';
          });
        }
        bodyHtml += '</div>';

        el.innerHTML =
          '<div class="cms-br-live-hd">' +
            '<div class="cms-br-live-title">' +
              '<span class="cms-br-pulse-dot ' + hdDot + '"></span>' +
              '<span>주간테스트 자동채점 현황</span>' +
              hdBadge +
            '</div>' +
            '<div style="display:flex; align-items:center; gap:4px;">' +
              '<button type="button" class="cms-br-live-icobtn" title="최소화" onclick="cmsToggleWtAutoLiveWinMini_(event)">—</button>' +
              '<button type="button" class="cms-br-live-icobtn" title="닫기" onclick="cmsCloseWtAutoLiveWin_(event)">✕</button>' +
            '</div>' +
          '</div>' +
          '<div style="padding:11px 13px; overflow-y:auto; display:flex; flex-direction:column; gap:9px;">' +
            bodyHtml +
          '</div>' +
          '<div style="padding:8px 13px; border-top:1px solid var(--line); background:var(--surface-sub); display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:11px; color:var(--text-3);">' +
            '<span>' + (aj ? '실시간 2.5초마다 자동 갱신' : '5초마다 폴더 감시 동기화') + '</span>' +
            '<button type="button" class="cms-br-btn" style="height:25px; padding:0 9px; font-size:11px;" onclick="openWeeklyTestEntry(\'exam\'); if(typeof openWtSubTab===\'function\') setTimeout(function(){ openWtSubTab(\'grade\'); }, 120);">주간테스트 열기</button>' +
          '</div>';
      }

      window.cmsApplyWtAutoWatcherStatus_ = function(d) {
        if (!d || typeof d !== "object") return;
        const prevActiveId = MON.activeJob && MON.activeJob.jobId ? MON.activeJob.jobId : "";
        MON.online = Boolean(d.online);
        MON.watchDir = String(d.watchDir || MON.watchDir || "");
        MON.pendingCount = Number(d.pendingCount || 0);
        MON.activeJob = d.activeJob || null;
        if (Array.isArray(d.history)) MON.history = d.history;
        MON.lastFetchedAt = Date.now();

        const curActiveId = MON.activeJob && MON.activeJob.jobId ? MON.activeJob.jobId : "";
        // 새 자동채점이 시작되면 자동으로 실시간 현황창을 열어 사용자가 즉시 인지!
        if (curActiveId && curActiveId !== MON.lastActiveJobId) {
          MON.lastActiveJobId = curActiveId;
          MON.winOpen = true;
          MON.winMini = false;
          // AI 서버 창이 열려있으면 겹치지 않게 최소화
          if (typeof CMS_BRIDGE_RELAY !== "undefined" && CMS_BRIDGE_RELAY.liveWinOpen) {
            CMS_BRIDGE_RELAY.liveWinOpen = false;
            if (typeof cmsRenderBridgeLiveWin_ === "function") cmsRenderBridgeLiveWin_();
          }
        }
        // 방금 진행 중이던 작업이 끝났으면 상단에 30초 완료 배지 표시!
        if (prevActiveId && !curActiveId && MON.history.length) {
          const latest = MON.history[0];
          MON.lastDoneBannerUntil = Date.now() + 30000;
          MON.lastDoneSummary = latest.status === "graded"
            ? ("자동채점 완료" + (latest.erpSavedCount ? (" · " + latest.erpSavedCount + "명") : ""))
            : "스캔 분류 완료";
        }

        renderPill_();
        renderLiveWin_();
        if (typeof cmsRenderBridgeLiveWin_ === "function" && typeof CMS_BRIDGE_RELAY !== "undefined" && CMS_BRIDGE_RELAY.liveWinOpen) {
          cmsRenderBridgeLiveWin_();
        }
      };

      window.cmsOpenWtAutoLiveWin_ = function() {
        MON.winOpen = true;
        MON.winMini = false;
        if (typeof CMS_BRIDGE_RELAY !== "undefined" && CMS_BRIDGE_RELAY.liveWinOpen) {
          CMS_BRIDGE_RELAY.liveWinOpen = false;
          if (typeof cmsRenderBridgeLiveWin_ === "function") cmsRenderBridgeLiveWin_();
        }
        queryStatusNow_();
        renderLiveWin_();
      };

      window.cmsToggleWtAutoLiveWin_ = function(ev) {
        if (ev) ev.stopPropagation();
        if (MON.winOpen && !MON.winMini) {
          MON.winOpen = false;
          renderLiveWin_();
          return;
        }
        window.cmsOpenWtAutoLiveWin_();
      };

      window.cmsToggleWtAutoLiveWinMini_ = function(ev) {
        if (ev) ev.stopPropagation();
        MON.winMini = !MON.winMini;
        renderLiveWin_();
      };

      window.cmsCloseWtAutoLiveWin_ = function(ev) {
        if (ev) ev.stopPropagation();
        MON.winOpen = false;
        renderLiveWin_();
      };

      window.cmsWtAutoForceRetry_ = function(jobId) {
        try {
          window.postMessage({
            source: "CMS_PORTAL_WEBAPP",
            type: "CMS_WT_WATCHER_FORCE_RELEASE",
            jobId: jobId || ""
          }, "*");
          if (typeof toast === "function") toast("🔄 자동채점 작업을 재시작 요청했습니다. 3초 후 다시 시작됩니다.");
        } catch (_) {}
      };

      // 초기 조회 + 자동 폴링(진행 중/창 열림 시 2.5초, 평소 6초) + 1초 경과시계
      setTimeout(queryStatusNow_, 1400);
      setTimeout(queryStatusNow_, 3800);
      MON.pollTimer = setInterval(function() {
        const fast = Boolean(MON.activeJob || MON.winOpen);
        const gap = fast ? 2400 : 6000;
        if ((Date.now() - MON.lastFetchedAt) >= gap) queryStatusNow_();
      }, 1500);
      MON.tickTimer = setInterval(function() {
        if (MON.activeJob || (MON.lastDoneBannerUntil > 0 && Date.now() > MON.lastDoneBannerUntil)) {
          if (MON.lastDoneBannerUntil > 0 && Date.now() > MON.lastDoneBannerUntil) MON.lastDoneBannerUntil = 0;
          renderPill_();
          if (MON.winOpen) renderLiveWin_();
        }
      }, 1000);
    })();
