// =========================================================================
    // 전역 자동 로딩 HUD (백그라운드 프리페치·조회·자동동기화 완전 무소음 · 명시적 장시간 쓰기/연동 작업만 표시)
    // =========================================================================
    (function() {
      // ★ 화이트리스트 방식: 백그라운드 데이터 조회·예열·자동동기화·빠른 출석/채팅 저장은 절대 상단 로딩창을 띄우지 않음!
      //    오직 사용자가 명시적으로 실행한 무거운 연동·일괄저장 작업이 0.9초 이상 걸릴 때만 조용히 표시.
      const HEAVY_USER_RPC_LABELS = {
        enqueueCreverseContactSyncJob: "CREVERSE 연락처 자동 수집 요청 중...",
        enqueueCreverseAttendanceSync: "CREVERSE 출석 동기화 요청 중...",
        importStudentContactsRows: "엑셀 연락처를 보안 시트에 일괄 저장하는 중...",
        saveSingleStudentContact: "연락처를 보안 시트에 저장하는 중...",
        saveMMockResultBatch: "수능·모의·학평 채점 결과 저장 중...",
        uploadNaesinPrepSourcePdf: "기출·예상 시험지 PDF 업로드 중...",
        generateNaesinPrepPaper: "맞춤 예상 시험지 생성 중...",
        runNaesinSubjAiBatch: "서술형 AI 일괄 채점 처리 중..."
      };

      function heavyLabelForMethod_(method) {
        const m = String(method || "").trim();
        if (!m) return "";
        if (HEAVY_USER_RPC_LABELS[m]) return HEAVY_USER_RPC_LABELS[m];
        if (/^(import|upload|generate|build|aiGrade|runAi)/i.test(m)) return "요청한 작업을 처리하는 중...";
        return "";
      }

      const activeMap = {};
      let seq = 0;
      let delayTm = null;
      let hideTm = null;
      let tickTm = null;
      let shown = false;

      function getCurrentEntry_() {
        let latest = null;
        Object.keys(activeMap).forEach(function(k) {
          const it = activeMap[k];
          if (!latest || it.startedAt > latest.startedAt) latest = it;
        });
        return latest;
      }

      function isCoveredByBootOrBtn_() {
        try {
          const loader = document.getElementById("loader");
          if (loader && !loader.classList.contains("hide") && loader.style.display !== "none") return true;
          const bml = document.getElementById("cmsBtnMicroLoader");
          if (bml && bml.classList.contains("show")) {
            const mgrOpen = document.getElementById("cmsContactsMgrBackdrop") && document.getElementById("cmsContactsMgrBackdrop").classList.contains("open");
            const crdOpen = document.getElementById("cmsContactCardBackdrop") && document.getElementById("cmsContactCardBackdrop").classList.contains("open");
            if (!mgrOpen && !crdOpen) return true;
          }
        } catch (_) {}
        return false;
      }

      function paintHud_(force100) {
        const el = document.getElementById("cmsGlobalRpcHud");
        if (!el) return;
        const cur = getCurrentEntry_();
        const cnt = Object.keys(activeMap).length;
        const msgEl = document.getElementById("cmsGlobalRpcMsg");
        const secEl = document.getElementById("cmsGlobalRpcSec");
        const pctEl = document.getElementById("cmsGlobalRpcPct");
        const fillEl = document.getElementById("cmsGlobalRpcFill");
        if (force100) {
          if (pctEl) pctEl.textContent = "100%";
          if (fillEl) fillEl.style.width = "100%";
          return;
        }
        if (!cur) return;
        const elapsedMs = Math.max(0, Date.now() - cur.startedAt);
        const pct = Math.min(94, Math.max(10, Math.round(10 + 84 * (1 - Math.exp(-elapsedMs / 1800)))));
        if (msgEl) msgEl.textContent = cur.label + (cnt > 1 ? (" (+" + (cnt - 1) + ")") : "");
        if (secEl) secEl.textContent = (elapsedMs / 1000).toFixed(1) + "초";
        if (pctEl) pctEl.textContent = pct + "%";
        if (fillEl) fillEl.style.width = pct + "%";
      }

      function showHudNow_() {
        if (!getCurrentEntry_() || isCoveredByBootOrBtn_()) return;
        const el = document.getElementById("cmsGlobalRpcHud");
        if (!el) return;
        if (hideTm) { clearTimeout(hideTm); hideTm = null; }
        shown = true;
        el.setAttribute("aria-hidden", "false");
        el.classList.add("show");
        paintHud_(false);
        if (!tickTm) {
          tickTm = setInterval(function() {
            if (!getCurrentEntry_()) {
              clearInterval(tickTm); tickTm = null;
              return;
            }
            paintHud_(false);
          }, 120);
        }
      }

      function startTrack_(label, delayMs) {
        const id = ++seq;
        const waitMs = typeof delayMs === "number" ? delayMs : 900;
        activeMap[id] = { id: id, label: String(label || "서버 작업 처리 중..."), startedAt: Date.now() };
        if (hideTm) { clearTimeout(hideTm); hideTm = null; }
        if (shown) {
          paintHud_(false);
        } else if (waitMs <= 0) {
          if (delayTm) { clearTimeout(delayTm); delayTm = null; }
          showHudNow_();
        } else if (!delayTm) {
          delayTm = setTimeout(function() {
            delayTm = null;
            showHudNow_();
          }, waitMs);
        }
        return id;
      }

      function endTrack_(id) {
        if (!id || !activeMap[id]) return;
        delete activeMap[id];
        if (Object.keys(activeMap).length > 0) {
          if (shown) paintHud_(false);
          return;
        }
        if (delayTm) { clearTimeout(delayTm); delayTm = null; }
        if (tickTm) { clearInterval(tickTm); tickTm = null; }
        if (!shown) return;
        paintHud_(true);
        const el = document.getElementById("cmsGlobalRpcHud");
        hideTm = setTimeout(function() {
          hideTm = null;
          if (Object.keys(activeMap).length > 0) return;
          shown = false;
          if (el) {
            el.classList.remove("show");
            el.setAttribute("aria-hidden", "true");
          }
        }, 160);
      }

      window.__CMS_RPC_HUD_START__ = function(method) {
        const lbl = heavyLabelForMethod_(method);
        if (!lbl) return 0;
        return startTrack_(lbl, 900);
      };
      window.__CMS_RPC_HUD_END__ = function(id) {
        endTrack_(id);
      };
      window.cmsStartGlobalWorkHud = function(label) {
        return startTrack_(label || "작업 처리 중...", 450);
      };
      window.cmsEndGlobalWorkHud = function(id) {
        endTrack_(id);
      };
    })();

    (function() {
      const CTC_SS_KEY_ = "CMS_CTC_MAP_SS_V1";
      const CTC_SS_TTL_MS_ = 15 * 60 * 1000;
      const CTC_CARD_FRESH_MS_ = 3 * 60 * 1000;
      const CTC_MGR_FRESH_MS_ = 60 * 1000;
      const CTC = {
        loaded: false,
        loading: false,
        loadedAt: 0,
        contactsLoaded: false,
        contactsLoading: false,
        contactsLoadingForce: false,
        contactsLoadedAt: 0,
        loadingForce: false,
        fastPendingForce: false,
        fullPendingForce: false,
        fastCbs: [],
        fastForceCbs: [],
        fullCbs: [],
        fullForceCbs: [],
        busyAction: "",
        roster: [],
        byErp: {},
        stats: { totalRoster: 0, withContact: 0, missingCount: 0, lastSyncAt: "" },
        worker: { online: false },
        cardTarget: null,
        cardReveal: false,
        cardEditing: false,
        mgrTrack: "ALL",
        mgrBan: "",
        mgrQuery: "",
        mgrReveal: false,
        syncPollTm: null,
        syncTickTm: null,
        syncVisHandler: null,
        syncHideTm: null,
        sync: {
          active: false,
          jobId: "",
          scope: "mgr",
          stage: "",
          pct: 0,
          status: "",
          startedAt: 0,
          totalCount: 0
        }
      };

      function getCtcSessionScope_() {
        try {
          if (typeof INITIAL_STUDENT_READONLY !== "undefined" && INITIAL_STUDENT_READONLY) return "";
          const auth = (typeof getPortalAuthState === "function") ? getPortalAuthState() : null;
          if (!auth || (!auth.teacher && !auth.role)) return "";
          return String(auth.role || "") + "|" + String(auth.teacher || "");
        } catch (_) {
          return "";
        }
      }

      function hydrateContactsFromSession_() {
        if (CTC.contactsLoaded) return true;
        try {
          if (typeof sessionStorage === "undefined") return false;
          const scope = getCtcSessionScope_();
          if (!scope) return false;
          const raw = sessionStorage.getItem(CTC_SS_KEY_);
          if (!raw) return false;
          const obj = JSON.parse(raw);
          if (!obj || obj.scope !== scope || !obj.byErp || typeof obj.byErp !== "object") return false;
          const ts = Number(obj.ts || 0);
          if (!ts || (Date.now() - ts) > CTC_SS_TTL_MS_) {
            try { sessionStorage.removeItem(CTC_SS_KEY_); } catch (_) {}
            return false;
          }
          CTC.byErp = obj.byErp;
          CTC.contactsLoaded = true;
          CTC.contactsLoadedAt = ts;
          if (obj.lastSyncAt) CTC.stats.lastSyncAt = String(obj.lastSyncAt);
          return true;
        } catch (_) {
          return false;
        }
      }

      function saveContactsToSession_() {
        try {
          if (typeof sessionStorage === "undefined") return;
          const scope = getCtcSessionScope_();
          if (!scope || !CTC.byErp || typeof CTC.byErp !== "object") return;
          sessionStorage.setItem(CTC_SS_KEY_, JSON.stringify({
            scope: scope,
            ts: CTC.contactsLoadedAt || Date.now(),
            lastSyncAt: (CTC.stats && CTC.stats.lastSyncAt) || "",
            byErp: CTC.byErp
          }));
        } catch (_) {}
      }

      function mergeContactsMap_(incomingMap) {
        if (!incomingMap || typeof incomingMap !== "object") return;
        const nextMap = {};
        Object.keys(CTC.byErp || {}).forEach(function(k) {
          nextMap[k] = CTC.byErp[k];
        });
        Object.keys(incomingMap).forEach(function(k) {
          const inc = incomingMap[k];
          if (!inc || typeof inc !== "object") return;
          const prev = nextMap[k] || {};
          nextMap[k] = {
            erpId: inc.erpId || prev.erpId || k,
            name: inc.name || prev.name || "",
            track: inc.track || prev.track || "G",
            primaryBan: prev.primaryBan || inc.primaryBan || inc.ban || "",
            ban: inc.ban || prev.ban || prev.primaryBan || "",
            bans: (prev.bans && prev.bans.length) ? prev.bans : (inc.bans && inc.bans.length ? inc.bans : ((inc.ban || prev.primaryBan) ? [inc.ban || prev.primaryBan] : [])),
            school: inc.school || prev.school || "",
            grade: inc.grade || prev.grade || "",
            studentPhone: inc.studentPhone || "",
            parent1Name: inc.parent1Name || "",
            parent1Phone: inc.parent1Phone || "",
            parent2Name: inc.parent2Name || "",
            parent2Phone: inc.parent2Phone || "",
            homePhone: inc.homePhone || "",
            updatedAt: inc.updatedAt || "",
            source: inc.source || ""
          };
        });
        CTC.byErp = nextMap;
        if (Array.isArray(CTC.roster) && CTC.roster.length) {
          let withCnt = 0;
          CTC.roster.forEach(function(r) {
            const c = nextMap[r.erpId];
            if (c) {
              if (c.school && !r.school) r.school = c.school;
              if (c.grade) r.grade = c.grade;
              r.studentPhone = c.studentPhone || "";
              r.parent1Name = c.parent1Name || "";
              r.parent1Phone = c.parent1Phone || "";
              r.parent2Name = c.parent2Name || "";
              r.parent2Phone = c.parent2Phone || "";
              r.homePhone = c.homePhone || "";
              r.updatedAt = c.updatedAt || "";
              r.source = c.source || "";
            }
            if (r.parent1Phone || r.studentPhone || r.parent2Phone) withCnt++;
          });
          CTC.stats.totalRoster = CTC.roster.length;
          CTC.stats.withContact = withCnt;
          CTC.stats.missingCount = Math.max(0, CTC.roster.length - withCnt);
        }
      }

      window.__CMS_CLEAR_CONTACTS_CACHE__ = function() {
        CTC.loaded = false;
        CTC.loading = false;
        CTC.loadingForce = false;
        CTC.loadedAt = 0;
        CTC.contactsLoaded = false;
        CTC.contactsLoading = false;
        CTC.contactsLoadingForce = false;
        CTC.contactsLoadedAt = 0;
        CTC.fastPendingForce = false;
        CTC.fullPendingForce = false;
        CTC.fastCbs = [];
        CTC.fastForceCbs = [];
        CTC.fullCbs = [];
        CTC.fullForceCbs = [];
        CTC.roster = [];
        CTC.byErp = {};
        CTC.stats = { totalRoster: 0, withContact: 0, missingCount: 0, lastSyncAt: "" };
        try { if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(CTC_SS_KEY_); } catch (_) {}
      };

      function escCtc_(s) {
        return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
      }
      function maskPhone_(ph) {
        const s = String(ph || "").trim();
        if (!s) return "";
        const p = s.split("-");
        if (p.length === 3) return p[0] + "-****-" + p[2];
        if (s.length >= 7) return s.slice(0, 3) + "****" + s.slice(-4);
        return s;
      }
      function cleanTel_(ph) {
        return String(ph || "").replace(/[^0-9+]/g, "");
      }
      function fmtElapsedCtc_(startedAt) {
        if (!startedAt) return "";
        const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return m > 0 ? (m + "분 " + (s < 10 ? "0" : "") + s + "초") : (s + "초");
      }
      function buildInlineLoaderCtc_(msg, badge, expMs) {
        if (typeof cmsBuildInlineHudHtml === "function") {
          return '<div style="padding:18px 12px;">' + cmsBuildInlineHudHtml(msg, badge || "연락처 조회", expMs || 1500) + '</div>';
        }
        return '<div style="padding:36px; text-align:center; color:var(--text-3); font-weight:700; display:flex; align-items:center; justify-content:center; gap:8px;"><span class="cms-ctc-spin" style="color:#2563eb;"></span><span>' + escCtc_(msg) + '</span></div>';
      }
      function renderSyncProgHtml_(scope) {
        const st = CTC.sync;
        if (!st || !st.stage) return '<div id="' + (scope === "card" ? "ctcSingleSyncProg" : "ctcMgrSyncProg") + '" class="cms-ctc-prog"></div>';
        if (scope === "card" && st.scope !== "card") return '<div id="ctcSingleSyncProg" class="cms-ctc-prog"></div>';
        const isDone = st.status === "DONE";
        const isErr = st.status === "ERROR" || st.status === "EXPIRED";
        const cls = "cms-ctc-prog show" + (isDone ? " done" : (isErr ? " err" : ""));
        const iconHtml = st.active
          ? '<span class="cms-ctc-spin" style="color:#38bdf8;"></span><span class="cms-ctc-live-dot" title="실시간 동작 중"></span>'
          : (isDone ? ('<span style="color:#34d399; display:inline-flex;">' + window.cmsIc_("check", 14) + '</span>') : ('<span style="color:#fca5a5; display:inline-flex;">' + window.cmsIc_("alert", 14) + '</span>'));
        const elapsedTxt = st.active && st.startedAt ? ('경과 ' + fmtElapsedCtc_(st.startedAt)) : (isDone ? "완료" : (isErr ? "중단" : ""));
        const pctVal = Math.max(5, Math.min(100, Math.round(Number(st.pct || 0))));
        const idAttr = scope === "card" ? "ctcSingleSyncProg" : "ctcMgrSyncProg";
        const elapId = scope === "card" ? "ctcSyncElapsed_card" : "ctcSyncElapsed_mgr";
        return '<div id="' + idAttr + '" class="' + cls + '">' +
          '<div class="cms-ctc-prog-top">' +
            '<div class="cms-ctc-prog-left">' + iconHtml + '<span style="overflow:hidden; text-overflow:ellipsis;">' + escCtc_(st.stage) + '</span></div>' +
            '<div class="cms-ctc-prog-right">' +
              (elapsedTxt ? ('<span id="' + elapId + '" class="cms-ctc-prog-elapsed">' + escCtc_(elapsedTxt) + '</span>') : '') +
              '<span class="cms-ctc-prog-pct">' + pctVal + '%</span>' +
            '</div>' +
          '</div>' +
          '<div class="cms-ctc-prog-track"><div class="cms-ctc-prog-fill' + (st.active ? ' active' : '') + '" style="width:' + pctVal + '%;"></div></div>' +
        '</div>';
      }
      function updateSyncProgDom_() {
        ["mgr", "card"].forEach(function(sc) {
          const idAttr = sc === "card" ? "ctcSingleSyncProg" : "ctcMgrSyncProg";
          const cur = document.getElementById(idAttr);
          if (!cur) return;
          const wrap = document.createElement("div");
          wrap.innerHTML = renderSyncProgHtml_(sc);
          if (wrap.firstChild) cur.replaceWith(wrap.firstChild);
        });
      }
      function ensureSyncElapsedTick_() {
        if (CTC.syncTickTm) clearInterval(CTC.syncTickTm);
        if (!CTC.sync.active) { CTC.syncTickTm = null; return; }
        CTC.syncTickTm = setInterval(function() {
          if (!CTC.sync.active) { clearInterval(CTC.syncTickTm); CTC.syncTickTm = null; return; }
          const txt = "경과 " + fmtElapsedCtc_(CTC.sync.startedAt);
          ["ctcSyncElapsed_mgr", "ctcSyncElapsed_card"].forEach(function(id) {
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
          });
        }, 1000);
      }

      function drainCtcCallbacks_(list, ok) {
        const cbs = list.splice(0, list.length);
        cbs.forEach(function(fn) {
          try { if (typeof fn === "function") fn(ok); } catch (_) {}
        });
      }

      function fetchContactsFast_(force, cb, silent) {
        const wantForce = Boolean(force);
        if (!wantForce) hydrateContactsFromSession_();
        if (CTC.contactsLoaded && !wantForce) { if (cb) cb(true); return; }
        if (CTC.contactsLoading) {
          if (wantForce && !CTC.contactsLoadingForce) {
            if (typeof cb === "function") CTC.fastForceCbs.push(cb);
            CTC.fastPendingForce = true;
            return;
          }
          if (typeof cb === "function") CTC.fastCbs.push(cb);
          return;
        }
        if (typeof cb === "function") CTC.fastCbs.push(cb);
        CTC.contactsLoading = true;
        CTC.contactsLoadingForce = wantForce;
        google.script.run
          .withSuccessHandler(function(res) {
            CTC.contactsLoading = false;
            CTC.contactsLoadingForce = false;
            if (res && res.success) {
              const now = Date.now();
              mergeContactsMap_(res.contactsByErp || {});
              CTC.contactsLoaded = true;
              CTC.contactsLoadedAt = now;
              if (res.stats && res.stats.lastSyncAt) CTC.stats.lastSyncAt = res.stats.lastSyncAt;
              if (res.worker) CTC.worker = res.worker;
              saveContactsToSession_();
              if (res.activeJob && res.activeJob.jobId && !CTC.syncPollTm) {
                attachActiveContactJob_(res.activeJob);
              }
              drainCtcCallbacks_(CTC.fastCbs, true);
            } else {
              if (!silent && typeof toast === "function") toast((res && res.message) || "연락처 조회 실패 (로그인 상태를 확인해 주세요)", "warn");
              drainCtcCallbacks_(CTC.fastCbs, false);
            }
            if (CTC.fastPendingForce) {
              CTC.fastPendingForce = false;
              const pending = CTC.fastForceCbs.splice(0, CTC.fastForceCbs.length);
              fetchContactsFast_(true, function(ok) { drainCtcCallbacks_(pending, ok); }, false);
            }
          })
          .withFailureHandler(function(err) {
            CTC.contactsLoading = false;
            CTC.contactsLoadingForce = false;
            if (!silent && typeof toast === "function") toast("연락처 조회 오류: " + (err && err.message ? err.message : String(err)), "warn");
            drainCtcCallbacks_(CTC.fastCbs, false);
            if (CTC.fastPendingForce) {
              CTC.fastPendingForce = false;
              const pending = CTC.fastForceCbs.splice(0, CTC.fastForceCbs.length);
              fetchContactsFast_(true, function(ok) { drainCtcCallbacks_(pending, ok); }, false);
            }
          })
          .getStudentContactsBundle(wantForce, { contactsOnly: true });
      }

      function fetchContactsBundle_(force, cb, opts) {
        const wantForce = Boolean(force);
        if (CTC.loaded && !wantForce) { if (cb) cb(true); return; }
        const reqOpts = (opts && typeof opts === "object") ? opts : {};
        if (CTC.loading) {
          if (wantForce && !CTC.loadingForce) {
            if (typeof cb === "function") CTC.fullForceCbs.push(cb);
            CTC.fullPendingForce = true;
            return;
          }
          if (typeof cb === "function") CTC.fullCbs.push(cb);
          return;
        }
        if (typeof cb === "function") CTC.fullCbs.push(cb);
        CTC.loading = true;
        CTC.loadingForce = wantForce;
        google.script.run
          .withSuccessHandler(function(res) {
            CTC.loading = false;
            CTC.loadingForce = false;
            if (res && res.success) {
              const now = Date.now();
              CTC.loaded = true;
              CTC.loadedAt = now;
              CTC.contactsLoaded = true;
              CTC.contactsLoadedAt = now;
              CTC.roster = Array.isArray(res.roster) ? res.roster : [];
              CTC.byErp = res.contactsByErp || {};
              CTC.stats = res.stats || CTC.stats;
              CTC.worker = res.worker || { online: false };
              saveContactsToSession_();
              if (res.activeJob && res.activeJob.jobId && !CTC.syncPollTm) {
                attachActiveContactJob_(res.activeJob);
              }
              drainCtcCallbacks_(CTC.fullCbs, true);
            } else {
              if (typeof toast === "function") toast((res && res.message) || "연락처 조회 실패 (로그인 상태를 확인해 주세요)", "warn");
              drainCtcCallbacks_(CTC.fullCbs, false);
            }
            if (CTC.fullPendingForce) {
              CTC.fullPendingForce = false;
              const pending = CTC.fullForceCbs.splice(0, CTC.fullForceCbs.length);
              fetchContactsBundle_(true, function(ok) { drainCtcCallbacks_(pending, ok); }, reqOpts);
            }
          })
          .withFailureHandler(function(err) {
            CTC.loading = false;
            CTC.loadingForce = false;
            if (typeof toast === "function") toast("연락처 조회 오류: " + (err && err.message ? err.message : String(err)), "warn");
            drainCtcCallbacks_(CTC.fullCbs, false);
            if (CTC.fullPendingForce) {
              CTC.fullPendingForce = false;
              const pending = CTC.fullForceCbs.splice(0, CTC.fullForceCbs.length);
              fetchContactsBundle_(true, function(ok) { drainCtcCallbacks_(pending, ok); }, reqOpts);
            }
          })
          .getStudentContactsBundle(wantForce, reqOpts);
      }

      window.cmsWarmContactsCache_ = function() {
        try {
          if (typeof INITIAL_STUDENT_READONLY !== "undefined" && INITIAL_STUDENT_READONLY) return;
          if (!getCtcSessionScope_()) return;
          if (window.__CMS_STANDALONE_V2__ && !localStorage.getItem("CMS_V2_TOKEN_V1")) return;
          hydrateContactsFromSession_();
          const ageMs = Date.now() - (CTC.contactsLoadedAt || 0);
          if (!CTC.contactsLoaded || ageMs > CTC_CARD_FRESH_MS_) {
            fetchContactsFast_(false, null, true);
          }
        } catch (_) {}
      };

      // ===== 1. 출석부 학생 클릭 ➔ 연락처 카드 모달 =====
      function renderContactCard_() {
        const box = document.getElementById("cmsContactCardModal");
        if (!box || !CTC.cardTarget) return;
        const t = CTC.cardTarget;
        const eid = String(t.erpId || "").replace(/\D/g, "");
        const rec = (eid && CTC.byErp[eid]) || {};
        const name = t.name || rec.name || "학생";
        const banTxt = t.banName || rec.primaryBan || rec.ban || "";
        const schTxt = [rec.school, rec.grade].filter(Boolean).join(" · ");

        const rowHtml = function(label, subName, phone) {
          const has = Boolean(phone);
          const disp = has ? (CTC.cardReveal ? phone : maskPhone_(phone)) : "미등록 (ERP 자동 수집 또는 직접 입력)";
          const tel = cleanTel_(phone);
          return '<div class="cms-ctc-row">' +
            '<div style="min-width:0;">' +
              '<div class="cms-ctc-lbl">' + escCtc_(label) + (subName ? (' · <strong style="color:var(--text-1);">' + escCtc_(subName) + '</strong>') : '') + '</div>' +
              '<div class="cms-ctc-val' + (has ? '' : ' empty') + '">' + escCtc_(disp) + '</div>' +
            '</div>' +
            (has
              ? ('<div class="cms-ctc-acts">' +
                  '<button type="button" class="cms-ctc-btn sm cms-ic-in" onclick="cmsCopyContactVal_(\'' + escCtc_(phone) + '\', \'' + escCtc_(name + " " + label) + '\')">' + window.cmsIc_("clipboard", 12) + '<span>복사</span></button>' +
                  '<a class="cms-ctc-btn sm pri cms-ic-in" href="tel:' + escCtc_(tel) + '">' + window.cmsIc_("phone", 12) + '<span>전화</span></a>' +
                  '<a class="cms-ctc-btn sm em cms-ic-in" href="sms:' + escCtc_(tel) + '">' + window.cmsIc_("message", 12) + '<span>문자</span></a>' +
                '</div>')
              : '') +
          '</div>';
        };

        let bodyHtml = "";
        const hasLocalRec = Boolean(rec.parent1Phone || rec.studentPhone || rec.parent2Phone || rec.homePhone || rec.updatedAt);
        const cardBusy = Boolean(CTC.contactsLoading || CTC.loading);
        if (!CTC.contactsLoaded && !hasLocalRec && cardBusy) {
          bodyHtml = buildInlineLoaderCtc_("보안 연락처 빠르게 불러오는 중...", "연락처 조회", 600);
        } else if (CTC.cardEditing) {
          const isSaving = CTC.busyAction === "save";
          bodyHtml =
            '<div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">' +
              '<div style="grid-column:1/-1;"><label class="cms-ctc-lbl">학생 핸드폰</label><input id="ctcEdStuHp" class="cms-ctc-inp" placeholder="010-0000-0000" value="' + escCtc_(rec.studentPhone || "") + '"></div>' +
              '<div><label class="cms-ctc-lbl">학부모1 성함</label><input id="ctcEdP1Nm" class="cms-ctc-inp" placeholder="예: 김OO (모)" value="' + escCtc_(rec.parent1Name || "") + '"></div>' +
              '<div><label class="cms-ctc-lbl">학부모1 핸드폰</label><input id="ctcEdP1Hp" class="cms-ctc-inp" placeholder="010-0000-0000" value="' + escCtc_(rec.parent1Phone || "") + '"></div>' +
              '<div><label class="cms-ctc-lbl">학부모2 성함</label><input id="ctcEdP2Nm" class="cms-ctc-inp" placeholder="선택 입력" value="' + escCtc_(rec.parent2Name || "") + '"></div>' +
              '<div><label class="cms-ctc-lbl">학부모2 핸드폰</label><input id="ctcEdP2Hp" class="cms-ctc-inp" placeholder="010-0000-0000" value="' + escCtc_(rec.parent2Phone || "") + '"></div>' +
              '<div style="grid-column:1/-1;"><label class="cms-ctc-lbl">집 전화</label><input id="ctcEdHomeHp" class="cms-ctc-inp" placeholder="031-000-0000" value="' + escCtc_(rec.homePhone || "") + '"></div>' +
            '</div>' +
            '<div style="display:flex; justify-content:flex-end; gap:6px; margin-top:4px;">' +
              '<button type="button" class="cms-ctc-btn"' + (isSaving ? ' disabled' : '') + ' onclick="cmsToggleContactCardEdit_(false)">취소</button>' +
              '<button type="button" class="cms-ctc-btn pri cms-ic-in"' + (isSaving ? ' disabled' : '') + ' onclick="cmsSaveContactCardEdit_()">' + (isSaving ? '<span class="cms-ctc-spin"></span> 저장 중...' : (window.cmsIc_("save", 13) + '<span>보안 시트 저장</span>')) + '</button>' +
            '</div>';
        } else {
          const isSingleSync = Boolean(CTC.sync && CTC.sync.active);
          bodyHtml =
            (cardBusy
              ? '<div class="cms-ctc-load-strip"><span style="display:inline-flex; align-items:center; gap:7px;"><span class="cms-ctc-spin"></span> 최신 연락처 확인 중...</span></div>'
              : '') +
            '<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">' +
              '<span style="font-size:11.5px; color:var(--text-3); font-weight:600;">' +
                (rec.updatedAt ? ('최종 동기화: ' + escCtc_(rec.updatedAt) + ' (' + escCtc_(rec.source || "ERP") + ')') : '아직 ERP 연락처가 수집되지 않았습니다') +
              '</span>' +
              '<div style="display:inline-flex; align-items:center; gap:4px;">' +
                '<button type="button" class="cms-ctc-btn sm cms-ic-in" onclick="cmsToggleContactCardReveal_()">' + (CTC.cardReveal ? (window.cmsIc_("eyeOff", 12) + '<span>번호 가리기</span>') : (window.cmsIc_("eye", 12) + '<span>전체 번호 보기</span>')) + '</button>' +
                '<button type="button" class="cms-ctc-btn sm"' + (cardBusy ? ' disabled' : '') + ' onclick="cmsRefreshSingleContactCard_()" title="보안 시트에서 최신 연락처 다시 불러오기">' + (cardBusy ? '<span class="cms-ctc-spin"></span>' : '↻') + '</button>' +
              '</div>' +
            '</div>' +
            rowHtml("학부모1 연락처", rec.parent1Name || "", rec.parent1Phone || "") +
            rowHtml("학생 연락처", name, rec.studentPhone || "") +
            (rec.parent2Phone || rec.parent2Name ? rowHtml("학부모2 연락처", rec.parent2Name || "", rec.parent2Phone || "") : "") +
            (rec.homePhone ? rowHtml("집 전화", "", rec.homePhone || "") : "") +
            renderSyncProgHtml_("card") +
            '<div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; padding-top:4px; border-top:1px solid var(--line);">' +
              '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
                (eid ? '<button type="button" class="cms-ctc-btn sm pri cms-ic-in"' + (isSingleSync ? ' disabled' : '') + ' onclick="cmsSyncSingleContactErp_(\'' + escCtc_(eid) + '\')">' + (isSingleSync ? '<span class="cms-ctc-spin"></span> 수집 진행 중...' : (window.cmsIc_("refresh", 12) + '<span>이 학생 ERP 즉시 수집</span>')) + '</button>' : '') +
                '<button type="button" class="cms-ctc-btn sm cms-ic-in" onclick="cmsToggleContactCardEdit_(true)">' + window.cmsIc_("edit", 12) + '<span>직접 수정</span></button>' +
              '</div>' +
              '<button type="button" class="cms-ctc-btn sm cms-ic-in" onclick="closeStudentContactCard(); openStudentContactsManagerModal(\'' + escCtc_(t.track || "ALL") + '\', \'' + escCtc_(banTxt) + '\')">' + window.cmsIc_("addressBook", 12) + '<span>반별 엑셀 · 전체보기</span></button>' +
            '</div>';
        }

        box.innerHTML =
          '<div class="cms-ctc-hdr">' +
            '<div style="min-width:0;">' +
              '<div class="cms-ctc-title cms-ic-in">' + window.cmsIc_("phone", 15) + '<span>' + escCtc_(name) + (banTxt ? (' · ' + escCtc_(banTxt)) : '') + '</span></div>' +
              '<div class="cms-ctc-sub">' + (eid ? ('ERP ID: ' + escCtc_(eid)) : 'ERP ID 없음') + (schTxt ? (' · ' + escCtc_(schTxt)) : '') + '</div>' +
            '</div>' +
            '<button type="button" class="cms-ctc-close" onclick="closeStudentContactCard()" aria-label="닫기">✕</button>' +
          '</div>' +
          '<div class="cms-ctc-body">' + bodyHtml + '</div>';
      }

      window.openStudentContactCard = function(erpId, name, banName, track) {
        hydrateContactsFromSession_();
        CTC.cardTarget = { erpId: String(erpId || "").trim(), name: String(name || "").trim(), banName: String(banName || "").trim(), track: String(track || "G") };
        CTC.cardReveal = false;
        CTC.cardEditing = false;
        const bd = document.getElementById("cmsContactCardBackdrop");
        if (bd) bd.classList.add("open");
        const eid = String(erpId || "").replace(/\D/g, "");
        const rec = (eid && CTC.byErp[eid]) || {};
        const hasPh = Boolean(rec.parent1Phone || rec.studentPhone || rec.parent2Phone);
        const ageMs = Date.now() - (CTC.contactsLoadedAt || 0);
        if (!CTC.contactsLoaded) {
          fetchContactsFast_(false, function() { renderContactCard_(); });
        } else if (!hasPh && ageMs > 15000) {
          fetchContactsFast_(true, function() { renderContactCard_(); }, true);
        } else if (ageMs > CTC_CARD_FRESH_MS_) {
          fetchContactsFast_(false, function() { renderContactCard_(); }, true);
        }
        renderContactCard_();
      };
      window.cmsRefreshSingleContactCard_ = function() {
        fetchContactsFast_(true, function(ok) {
          renderContactCard_();
          if (ok && typeof toast === "function") toast("✓ 최신 연락처를 불러왔습니다.");
        });
        renderContactCard_();
      };
      window.closeStudentContactCard = function() {
        const bd = document.getElementById("cmsContactCardBackdrop");
        if (bd) bd.classList.remove("open");
      };
      window.cmsToggleContactCardReveal_ = function() {
        CTC.cardReveal = !CTC.cardReveal;
        renderContactCard_();
      };
      window.cmsToggleContactCardEdit_ = function(on) {
        CTC.cardEditing = Boolean(on);
        renderContactCard_();
      };
      window.cmsCopyContactVal_ = function(val, label) {
        if (typeof copyStr === "function") copyStr(val, label);
        else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(val);
          if (typeof toast === "function") toast("📋 복사됨: " + label);
        }
      };
      window.cmsSaveContactCardEdit_ = function() {
        if (!CTC.cardTarget || CTC.busyAction === "save") return;
        const eid = String(CTC.cardTarget.erpId || "").replace(/\D/g, "");
        if (!eid) { if (typeof toast === "function") toast("ERP ID가 없는 학생은 저장할 수 없습니다.", "warn"); return; }
        const g = function(id) { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
        const payload = {
          erpId: eid,
          name: CTC.cardTarget.name || "",
          track: CTC.cardTarget.track || "G",
          ban: CTC.cardTarget.banName || "",
          studentPhone: g("ctcEdStuHp"),
          parent1Name: g("ctcEdP1Nm"),
          parent1Phone: g("ctcEdP1Hp"),
          parent2Name: g("ctcEdP2Nm"),
          parent2Phone: g("ctcEdP2Hp"),
          homePhone: g("ctcEdHomeHp")
        };
        CTC.busyAction = "save";
        renderContactCard_();
        google.script.run
          .withSuccessHandler(function(res) {
            CTC.busyAction = "";
            if (res && res.success) {
              CTC.cardEditing = false;
              const patch = {};
              patch[eid] = Object.assign({}, CTC.byErp[eid] || {}, payload, {
                updatedAt: (res && res.updatedAt) || "",
                source: "수동수정"
              });
              mergeContactsMap_(patch);
              CTC.contactsLoaded = true;
              CTC.contactsLoadedAt = Date.now();
              saveContactsToSession_();
              renderContactCard_();
              if (typeof toast === "function") toast("✓ 연락처가 보안 시트에 저장되었습니다!");
              fetchContactsFast_(true, function() {
                renderContactCard_();
                const mgrOpen = document.getElementById("cmsContactsMgrBackdrop") && document.getElementById("cmsContactsMgrBackdrop").classList.contains("open");
                if (mgrOpen) renderContactsManager_();
              }, true);
            } else {
              renderContactCard_();
              if (typeof toast === "function") toast((res && res.message) || "저장 실패", "warn");
            }
          })
          .withFailureHandler(function(err) {
            CTC.busyAction = "";
            renderContactCard_();
            if (typeof toast === "function") toast("저장 오류: " + (err && err.message ? err.message : String(err)), "warn");
          })
          .saveSingleStudentContact(payload);
      };

      // ===== 2. 반별 연락처 관리 · 진짜 OOXML 엑셀(.xlsx) 다운로드 모달 =====
      function getFilteredContactRows_() {
        const q = String(CTC.mgrQuery || "").trim().toLowerCase();
        return (CTC.roster || []).filter(function(r) {
          if (CTC.mgrTrack !== "ALL" && r.track !== CTC.mgrTrack) return false;
          if (CTC.mgrBan) {
            const bans = r.bans || (r.primaryBan ? [r.primaryBan] : []);
            if (r.primaryBan !== CTC.mgrBan && bans.indexOf(CTC.mgrBan) === -1) return false;
          }
          if (q) {
            const hay = [r.name, r.erpId, r.primaryBan, (r.bans || []).join(" "), r.school, r.studentPhone, r.parent1Name, r.parent1Phone, r.parent2Name, r.parent2Phone].join(" ").toLowerCase();
            if (hay.indexOf(q) === -1) return false;
          }
          return true;
        });
      }

      function renderContactsManager_() {
        const box = document.getElementById("cmsContactsMgrModal");
        if (!box) return;
        const activeEl = document.activeElement;
        const keepSearchFocus = Boolean(activeEl && activeEl.id === "cmsCtcSearchInp");
        const selStart = keepSearchFocus ? activeEl.selectionStart : null;
        const selEnd = keepSearchFocus ? activeEl.selectionEnd : null;
        const prevTblWrap = box.querySelector(".cms-ctc-tbl-wrap");
        const prevScrollTop = prevTblWrap ? prevTblWrap.scrollTop : 0;

        const allForTrack = (CTC.roster || []).filter(function(r) {
          return CTC.mgrTrack === "ALL" || r.track === CTC.mgrTrack;
        });
        const banCounts = {};
        allForTrack.forEach(function(r) {
          const bans = (r.bans && r.bans.length) ? r.bans : (r.primaryBan ? [r.primaryBan] : ["미배정"]);
          bans.forEach(function(b) { banCounts[b] = (banCounts[b] || 0) + 1; });
        });
        const banList = Object.keys(banCounts).sort(function(a, b) { return a.localeCompare(b, "ko"); });
        if (CTC.mgrBan && !banCounts[CTC.mgrBan]) CTC.mgrBan = "";

        const rows = getFilteredContactRows_();
        const wk = CTC.worker || {};
        const wkBadge = wk.online
          ? '<span style="display:inline-flex; align-items:center; gap:6px; font-size:11.5px; font-weight:700; color:#047857; background:#ecfdf5; border:1px solid #a7f3d0; padding:3px 10px; border-radius:99px;"><span class="cms-live-pill-dot"></span><span>Parallels ERP 워커 온라인' + (wk.studentInfoOpen ? ' · [학생 정보] 열림' : '') + '</span></span>'
          : '<span style="display:inline-flex; align-items:center; gap:6px; font-size:11.5px; font-weight:600; color:#475569; background:var(--surface); border:1px solid var(--line-strong); padding:3px 10px; border-radius:99px;">' + window.cmsIc_("moon", 12) + '<span>Parallels 절전 대기 (동기화 클릭 시 자동 기상)</span></span>';

        const scopeLbl = (CTC.mgrTrack === "ALL" ? "전체" : (CTC.mgrTrack + "반")) + (CTC.mgrBan ? (" · " + CTC.mgrBan) : "");
        const syncOn = Boolean(CTC.sync && CTC.sync.active);
        const syncPctLbl = Math.max(5, Math.min(100, Math.round(Number((CTC.sync && CTC.sync.pct) || 0))));
        const isReloadBusy = CTC.loading || CTC.busyAction === "reload";
        const isImportBusy = CTC.busyAction === "import";
        const isXlsxBusy = CTC.busyAction === "xlsx";
        const isCsvBusy = CTC.busyAction === "csv";

        box.innerHTML =
          '<div class="cms-ctc-hdr">' +
            '<div>' +
              '<div class="cms-ctc-title cms-ic-in">' + window.cmsIc_("addressBook", 16) + '<span>학생 · 학부모 연락처 관리 & 반별 엑셀(.xlsx) 다운로드</span></div>' +
              '<div class="cms-ctc-sub">' +
                (CTC.loading && !CTC.loaded
                  ? '<span style="display:inline-flex; align-items:center; gap:6px; color:#2563eb;"><span class="cms-ctc-spin"></span> 비공개 보안 시트 연결 · 최신 연락처 불러오는 중...</span>'
                  : ('비공개 보안 시트 연동 · 수집 완료 <strong>' + Number(CTC.stats.withContact || 0) + '</strong> / ' + Number(CTC.stats.totalRoster || 0) + '명 (미수집 ' + Number(CTC.stats.missingCount || 0) + '명)' + (CTC.stats.lastSyncAt ? (' · 최근 동기화 ' + escCtc_(CTC.stats.lastSyncAt)) : ''))) +
              '</div>' +
            '</div>' +
            '<button type="button" class="cms-ctc-close" onclick="closeStudentContactsManagerModal()" aria-label="닫기">✕</button>' +
          '</div>' +
          '<div class="cms-ctc-body">' +
            (CTC.loading && CTC.loaded
              ? '<div class="cms-ctc-load-strip"><span style="display:inline-flex; align-items:center; gap:7px;"><span class="cms-ctc-spin"></span> 보안 시트에서 최신 연락처를 불러오는 중입니다...</span><span style="font-size:11px; opacity:0.85;">자동 갱신</span></div>'
              : '') +
            '<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; padding:10px 12px; border-radius:12px; background:var(--surface-sub); border:1px solid var(--line);">' +
              '<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">' + wkBadge + '</div>' +
              '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
                '<button type="button" class="cms-ctc-btn pri sm cms-ic-in"' + (syncOn ? ' disabled' : '') + ' onclick="cmsStartCreverseContactsSync_(\'missing_only\')" title="아직 연락처가 없는 미수집 재원생만 CREVERSE [학생 정보]에서 자동 수집합니다">' +
                  (syncOn ? ('<span class="cms-ctc-spin"></span> 수집 진행 중 (' + syncPctLbl + '%)') : (window.cmsIc_("bolt", 12) + '<span>미수집(' + Number(CTC.stats.missingCount || 0) + '명) 자동 수집</span>')) +
                '</button>' +
                '<button type="button" class="cms-ctc-btn sm cms-ic-in"' + (syncOn ? ' disabled' : '') + ' onclick="cmsStartCreverseContactsSync_(\'full\')" title="선택된 반 또는 전체 재원생 연락처를 CREVERSE ERP에서 최신 동기화합니다">' +
                  (syncOn ? '<span class="cms-ctc-spin"></span> 대기 중...' : (window.cmsIc_("refresh", 12) + '<span>' + escCtc_(scopeLbl) + ' 전체 동기화</span>')) +
                '</button>' +
                '<label class="cms-ctc-btn sm cms-ic-in" style="cursor:' + (isImportBusy ? 'wait; opacity:0.72; pointer-events:none;' : 'pointer;') + '" title="CREVERSE [학생 정보]에서 엑셀 버튼으로 저장한 CSV/TSV/XLS 파일을 직접 가져옵니다">' +
                  (isImportBusy ? '<span class="cms-ctc-spin"></span> 가져오는 중...' : (window.cmsIc_("download", 12) + '<span>엑셀 가져오기</span>')) +
                  '<input type="file" accept=".csv,.tsv,.txt,.xls,.html" style="display:none;" onchange="cmsImportContactsFile_(this.files, this)">' +
                '</label>' +
                '<button type="button" class="cms-ctc-btn sm"' + (isReloadBusy ? ' disabled' : '') + ' onclick="cmsReloadContactsBundle_()" title="보안 시트 최신 연락처 새로고침">' +
                  (isReloadBusy ? '<span class="cms-ctc-spin"></span>' : '↻') +
                '</button>' +
              '</div>' +
            '</div>' +
            renderSyncProgHtml_("mgr") +
            '<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">' +
              '<div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">' +
                '<button type="button" class="cms-ctc-chip' + (CTC.mgrTrack === "ALL" ? " active" : "") + '" onclick="cmsSetContactsMgrFilter_(\'ALL\', \'\')">전체 (' + (CTC.roster || []).length + ')</button>' +
                '<button type="button" class="cms-ctc-chip' + (CTC.mgrTrack === "G" ? " active" : "") + '" onclick="cmsSetContactsMgrFilter_(\'G\', \'\')">G반</button>' +
                '<button type="button" class="cms-ctc-chip' + (CTC.mgrTrack === "M" ? " active" : "") + '" onclick="cmsSetContactsMgrFilter_(\'M\', \'\')">M반</button>' +
                '<input id="cmsCtcSearchInp" type="search" class="cms-ctc-inp" style="width:210px; height:32px; font-size:12.5px;" placeholder="이름 · ERP ID · 학부모 · 번호 검색" value="' + escCtc_(CTC.mgrQuery) + '" oninput="cmsOnContactsMgrSearch_(this.value)">' +
              '</div>' +
              '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
                '<button type="button" class="cms-ctc-btn sm cms-ic-in" onclick="cmsToggleContactsMgrReveal_()">' + (CTC.mgrReveal ? (window.cmsIc_("eyeOff", 12) + '<span>마스킹</span>') : (window.cmsIc_("eye", 12) + '<span>전체 번호</span>')) + '</button>' +
                '<button type="button" class="cms-ctc-btn em sm cms-ic-in"' + (isXlsxBusy ? ' disabled' : '') + ' onclick="cmsDownloadFilteredContactsXlsx_()" title="현재 선택한 반·검색 결과 ' + rows.length + '명을 진짜 엑셀(.xlsx) 파일로 다운로드합니다">' +
                  (isXlsxBusy ? '<span class="cms-ctc-spin"></span> 엑셀 생성 중...' : (window.cmsIc_("chartBar", 12) + '<span>엑셀(.xlsx) 다운로드 (' + rows.length + '명)</span>')) +
                '</button>' +
                '<button type="button" class="cms-ctc-btn sm cms-ic-in" style="border-color:rgba(37,99,235,0.38); color:#1d4ed8;" onclick="cmsDownloadFilteredCreverseSmsImport_()" title="CREVERSE ERP [문자 발송 > Import] 공식 규격(헤더없음·A열 STD_ID) 엑셀을 다운로드합니다">' +
                  window.cmsIc_("mail", 12) + '<span>CREVERSE SMS Import (' + rows.length + '명)</span>' +
                '</button>' +
                '<button type="button" class="cms-ctc-btn sm"' + (isCsvBusy ? ' disabled' : '') + ' onclick="cmsDownloadFilteredContactsCsv_()" title="CSV 파일 다운로드">' +
                  (isCsvBusy ? '<span class="cms-ctc-spin"></span>' : 'CSV') +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div class="cms-ctc-chips">' +
              '<button type="button" class="cms-ctc-chip' + (!CTC.mgrBan ? " active" : "") + '" onclick="cmsSetContactsMgrFilter_(\'' + escCtc_(CTC.mgrTrack) + '\', \'\')">전체 반 (' + allForTrack.length + ')</button>' +
              banList.map(function(b) {
                return '<button type="button" class="cms-ctc-chip' + (CTC.mgrBan === b ? " active" : "") + '" onclick="cmsSetContactsMgrFilter_(\'' + escCtc_(CTC.mgrTrack) + '\', \'' + escCtc_(b) + '\')">' + escCtc_(b) + ' ' + banCounts[b] + '</button>';
              }).join("") +
            '</div>' +
            '<div class="cms-ctc-tbl-wrap">' +
              (CTC.loading && !CTC.loaded
                ? buildInlineLoaderCtc_("비공개 보안 시트에서 학생·학부모 연락처 DB 불러오는 중...", "연락처 조회", 1600)
                : ('<table class="cms-ctc-tbl"><thead><tr>' +
                    '<th>연번</th><th>반</th><th>학생명</th><th>ERP ID</th><th>학교·학년</th><th>학생 연락처</th><th>학부모1 성함</th><th>학부모1 연락처</th><th>학부모2</th><th>액션</th>' +
                  '</tr></thead><tbody>' +
                  (!rows.length
                    ? '<tr><td colspan="10" style="text-align:center; padding:28px; color:var(--text-3);">조건에 맞는 학생이 없습니다.</td></tr>'
                    : rows.map(function(r, idx) {
                        const fmt = function(v) { return v ? (CTC.mgrReveal ? v : maskPhone_(v)) : "-"; };
                        const banDisp = CTC.mgrBan || r.primaryBan || (r.bans || []).join(", ");
                        return '<tr>' +
                          '<td style="color:var(--text-3); font-weight:700;">' + (idx + 1) + '</td>' +
                          '<td><span style="font-weight:700; color:var(--blue);">' + escCtc_(banDisp || "-") + '</span></td>' +
                          '<td><strong>' + escCtc_(r.name) + '</strong></td>' +
                          '<td style="color:var(--text-3); font-variant-numeric:tabular-nums;">' + escCtc_(r.erpId) + '</td>' +
                          '<td style="color:var(--text-2);">' + escCtc_([r.school, r.grade].filter(Boolean).join(" ") || "-") + '</td>' +
                          '<td style="font-variant-numeric:tabular-nums;">' + escCtc_(fmt(r.studentPhone)) + '</td>' +
                          '<td>' + escCtc_(r.parent1Name || "-") + '</td>' +
                          '<td style="font-weight:700; font-variant-numeric:tabular-nums; color:' + (r.parent1Phone ? 'var(--text-1)' : 'var(--text-4)') + ';">' + escCtc_(fmt(r.parent1Phone)) + '</td>' +
                          '<td style="font-variant-numeric:tabular-nums; color:var(--text-3);">' + escCtc_(fmt(r.parent2Phone)) + '</td>' +
                          '<td><button type="button" class="cms-ctc-btn sm cms-ic-in" onclick="openStudentContactCard(\'' + escCtc_(r.erpId) + '\', \'' + escCtc_(r.name) + '\', \'' + escCtc_(banDisp) + '\', \'' + escCtc_(r.track) + '\')">' + window.cmsIc_("phone", 12) + '<span>상세</span></button></td>' +
                        '</tr>';
                      }).join("")) +
                  '</tbody></table>')) +
            '</div>' +
          '</div>';

        const nextWrap = box.querySelector(".cms-ctc-tbl-wrap");
        if (nextWrap && prevScrollTop) nextWrap.scrollTop = prevScrollTop;
        if (keepSearchFocus) {
          const inp = document.getElementById("cmsCtcSearchInp");
          if (inp) {
            inp.focus();
            try { if (selStart != null && selEnd != null) inp.setSelectionRange(selStart, selEnd); } catch (_) {}
          }
        }
      }

      window.openStudentContactsManagerModal = function(defaultTrack, defaultBan) {
        hydrateContactsFromSession_();
        CTC.mgrTrack = defaultTrack || "ALL";
        CTC.mgrBan = defaultBan || "";
        CTC.mgrQuery = "";
        const bd = document.getElementById("cmsContactsMgrBackdrop");
        if (bd) bd.classList.add("open");
        const hasZeroContacts = Number((CTC.stats && CTC.stats.withContact) || 0) === 0;
        if (!CTC.loaded) {
          fetchContactsBundle_(false, function() { renderContactsManager_(); });
        } else if (hasZeroContacts || (Date.now() - (CTC.loadedAt || 0)) > CTC_MGR_FRESH_MS_) {
          fetchContactsBundle_(hasZeroContacts, function() { renderContactsManager_(); });
        }
        renderContactsManager_();
      };
      window.closeStudentContactsManagerModal = function() {
        const bd = document.getElementById("cmsContactsMgrBackdrop");
        if (bd) bd.classList.remove("open");
      };
      window.cmsSetContactsMgrFilter_ = function(track, ban) {
        CTC.mgrTrack = track || "ALL";
        CTC.mgrBan = ban || "";
        renderContactsManager_();
      };
      window.cmsOnContactsMgrSearch_ = function(val) {
        CTC.mgrQuery = String(val || "");
        renderContactsManager_();
      };
      window.cmsToggleContactsMgrReveal_ = function() {
        CTC.mgrReveal = !CTC.mgrReveal;
        renderContactsManager_();
      };
      window.cmsReloadContactsBundle_ = function() {
        CTC.busyAction = "reload";
        fetchContactsBundle_(true, function() {
          CTC.busyAction = "";
          renderContactsManager_();
          if (typeof toast === "function") toast("✓ 연락처 목록을 새로고침했습니다.");
        });
        renderContactsManager_();
      };

      // ===== 3. CREVERSE ERP 자동 수집 요청 & 영속 실시간 진행률 폴링 (재열기 자동 재연결) =====
      function stopContactSyncPoll_() {
        if (CTC.syncPollTm) { clearInterval(CTC.syncPollTm); CTC.syncPollTm = null; }
        if (CTC.syncTickTm) { clearInterval(CTC.syncTickTm); CTC.syncTickTm = null; }
        if (CTC.syncVisHandler) {
          document.removeEventListener("visibilitychange", CTC.syncVisHandler);
          CTC.syncVisHandler = null;
        }
      }

      function startContactSyncPolling_(jobId, scope, startedAtMs, onDone) {
        stopContactSyncPoll_();
        const startedAt = Number(startedAtMs || Date.now());
        CTC.sync.active = true;
        CTC.sync.jobId = jobId;
        CTC.sync.scope = scope || "mgr";
        CTC.sync.startedAt = startedAt;
        if (CTC.syncHideTm) { clearTimeout(CTC.syncHideTm); CTC.syncHideTm = null; }
        ensureSyncElapsedTick_();

        let pollInFlight = false;
        let liveRefreshing = false;
        let lastLiveRefreshMs = Date.now() - 5000;

        const rerenderBoth = function() {
          if (onDone) onDone();
          const mgrOpen = document.getElementById("cmsContactsMgrBackdrop") && document.getElementById("cmsContactsMgrBackdrop").classList.contains("open");
          const crdOpen = document.getElementById("cmsContactCardBackdrop") && document.getElementById("cmsContactCardBackdrop").classList.contains("open");
          if (mgrOpen && onDone !== renderContactsManager_) renderContactsManager_();
          if (crdOpen && onDone !== renderContactCard_) renderContactCard_();
        };

        const refreshAfterSync = function(doneCb) {
          const mgrOpen = document.getElementById("cmsContactsMgrBackdrop") && document.getElementById("cmsContactsMgrBackdrop").classList.contains("open");
          if (scope === "card" && !mgrOpen) {
            fetchContactsFast_(true, doneCb, true);
          } else {
            fetchContactsBundle_(true, doneCb);
          }
        };

        const triggerLiveRefresh = function(forceNow) {
          const nowMs = Date.now();
          if (liveRefreshing) return;
          if (!forceNow && (Number(CTC.sync.pct || 0) < 14 || (nowMs - lastLiveRefreshMs) < 15000)) return;
          liveRefreshing = true;
          lastLiveRefreshMs = nowMs;
          refreshAfterSync(function() {
            liveRefreshing = false;
            rerenderBoth();
          });
        };

        const doPollOnce = function(forceRefreshAfter) {
          if (Date.now() - startedAt > 1800000) {
            stopContactSyncPoll_();
            CTC.sync.active = false;
            CTC.sync.status = "EXPIRED";
            CTC.sync.stage = "시간 초과(30분) — 현재까지 저장된 연락처를 자동으로 반영했습니다.";
            CTC.sync.pct = 100;
            refreshAfterSync(function() { rerenderBoth(); });
            return;
          }
          if (pollInFlight) return;
          pollInFlight = true;
          google.script.run
            .withSuccessHandler(function(st) {
              pollInFlight = false;
              if (!st) return;
              CTC.sync.stage = st.stage || st.status || "수집 중...";
              CTC.sync.pct = Number(st.progressPct || CTC.sync.pct || 20);
              CTC.sync.status = st.status || "RUNNING";
              if (st.status === "DONE" || st.status === "ERROR" || st.status === "EXPIRED") {
                stopContactSyncPoll_();
                CTC.sync.active = false;
                CTC.sync.pct = 100;
                if (st.status === "DONE") {
                  CTC.sync.stage = st.message || "ERP 연락처 자동 수집 완료!";
                  if (typeof toast === "function") toast("✓ " + CTC.sync.stage);
                  refreshAfterSync(function() {
                    rerenderBoth();
                    CTC.syncHideTm = setTimeout(function() {
                      if (!CTC.sync.active) {
                        CTC.sync.stage = "";
                        CTC.sync.status = "";
                        updateSyncProgDom_();
                      }
                    }, 5500);
                  });
                } else {
                  CTC.sync.stage = st.message || "수집 중 오류 발생";
                  refreshAfterSync(function() { rerenderBoth(); });
                }
                return;
              }
              updateSyncProgDom_();
              // 진행 버튼 퍼센트 텍스트도 실시간 동기화
              const priBtn = document.querySelector("#cmsContactsMgrModal .cms-ctc-btn.pri");
              if (priBtn && CTC.sync.active) {
                priBtn.innerHTML = '<span class="cms-ctc-spin"></span> 수집 진행 중 (' + Math.max(5, Math.min(99, Math.round(CTC.sync.pct))) + '%)';
              }
              triggerLiveRefresh(Boolean(forceRefreshAfter));
            })
            .withFailureHandler(function() {
              pollInFlight = false;
            })
            .pollCreverseAttendanceJob(jobId);
        };

        CTC.syncVisHandler = function() {
          if (document.visibilityState === "visible" && CTC.syncPollTm) {
            doPollOnce(true);
          }
        };
        document.addEventListener("visibilitychange", CTC.syncVisHandler);
        CTC.syncPollTm = setInterval(function() { doPollOnce(false); }, 2200);
        setTimeout(function() { if (CTC.syncPollTm) doPollOnce(false); }, 450);
      }

      function attachActiveContactJob_(aj) {
        if (!aj || !aj.jobId) return;
        CTC.sync = {
          active: true,
          jobId: aj.jobId,
          scope: "mgr",
          stage: aj.stage || "Parallels CREVERSE 연락처 자동 수집 진행 중...",
          pct: Number(aj.progressPct || 15),
          status: aj.status || "RUNNING",
          startedAt: Number(aj.createdAt || Date.now()),
          totalCount: Number(aj.totalCount || 0)
        };
        startContactSyncPolling_(aj.jobId, "mgr", CTC.sync.startedAt, renderContactsManager_);
      }

      function runContactSyncJob_(opts, scope, onDone) {
        if (CTC.sync && CTC.sync.active) {
          if (typeof toast === "function") toast("이미 CREVERSE 연락처 자동 수집이 진행 중입니다.");
          return;
        }
        if (CTC.syncHideTm) { clearTimeout(CTC.syncHideTm); CTC.syncHideTm = null; }
        CTC.sync = {
          active: true,
          jobId: "",
          scope: scope || "mgr",
          stage: "Parallels CREVERSE [학생 정보] 자동 수집 작업 등록 중...",
          pct: 6,
          status: "ENQUEUE",
          startedAt: Date.now(),
          totalCount: 0
        };
        ensureSyncElapsedTick_();
        if (onDone) onDone();

        google.script.run
          .withSuccessHandler(function(enq) {
            if (!enq || !enq.success) {
              stopContactSyncPoll_();
              CTC.sync.active = false;
              CTC.sync.status = "ERROR";
              CTC.sync.stage = "요청 실패: " + ((enq && enq.message) || "");
              CTC.sync.pct = 100;
              if (onDone) onDone();
              return;
            }
            if (enq.alreadySynced) {
              stopContactSyncPoll_();
              CTC.sync.active = false;
              CTC.sync.stage = "";
              CTC.sync.status = "";
              if (onDone) onDone();
              if (typeof toast === "function") toast(enq.message || "이미 모든 연락처가 동기화되어 있습니다!");
              return;
            }
            CTC.sync.jobId = enq.jobId;
            CTC.sync.totalCount = Number(enq.totalCount || 0);
            CTC.sync.stage = "Parallels Windows 워커 기상 · ERP [학생 정보] 연결 대기 중 (" + enq.totalCount + "명)...";
            CTC.sync.pct = 10;
            CTC.sync.status = "PENDING";
            if (onDone) onDone();
            startContactSyncPolling_(enq.jobId, scope, CTC.sync.startedAt, onDone);
          })
          .withFailureHandler(function(err) {
            stopContactSyncPoll_();
            CTC.sync.active = false;
            CTC.sync.status = "ERROR";
            CTC.sync.stage = "오류: " + (err && err.message ? err.message : String(err));
            CTC.sync.pct = 100;
            if (onDone) onDone();
          })
          .enqueueCreverseContactSyncJob(opts);
      }

      window.cmsStartCreverseContactsSync_ = function(mode) {
        const auth = typeof getPortalAuthState === "function" ? getPortalAuthState() : null;
        runContactSyncJob_({
          mode: mode || "missing_only",
          track: CTC.mgrTrack || "ALL",
          ban: CTC.mgrBan || "",
          requester: (auth && (auth.teacher || auth.role)) || "관리자"
        }, "mgr", renderContactsManager_);
      };

      window.cmsSyncSingleContactErp_ = function(erpId) {
        const t = CTC.cardTarget || {};
        runContactSyncJob_({
          mode: "single",
          erpIds: [erpId],
          name: t.name || "",
          track: t.track || "G",
          ban: t.banName || ""
        }, "card", renderContactCard_);
      };

      // ===== 4. CREVERSE 엑셀/CSV 수동 가져오기 (보조) =====
      window.cmsImportContactsFile_ = function(fileList, inpEl) {
        const f = fileList && fileList[0];
        if (inpEl) setTimeout(function() { try { inpEl.value = ""; } catch (_) {} }, 100);
        if (!f) return;
        const fr = new FileReader();
        fr.onload = function() {
          const text = String(fr.result || "");
          let matrix = [];
          if (/<table[\s>]/i.test(text)) {
            const doc = new DOMParser().parseFromString(text, "text/html");
            doc.querySelectorAll("tr").forEach(function(tr) {
              const cells = Array.prototype.map.call(tr.querySelectorAll("th,td"), function(td) { return td.textContent.trim(); });
              if (cells.length) matrix.push(cells);
            });
          } else {
            const sep = text.indexOf("\t") !== -1 ? "\t" : ",";
            text.split(/\r?\n/).forEach(function(line) {
              if (!line.trim()) return;
              const cols = sep === "\t" ? line.split("\t") : line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
              matrix.push(cols.map(function(c) { return c.replace(/^"|"$/g, "").replace(/""/g, '"').trim(); }));
            });
          }
          if (matrix.length < 2) { if (typeof toast === "function") toast("인식 가능한 표 데이터가 없습니다.", "warn"); return; }
          const hdr = matrix[0].map(function(h) { return h.replace(/\s+/g, "").toLowerCase(); });
          const findCol = function(kws) {
            return hdr.findIndex(function(h) { return kws.some(function(k) { return h.indexOf(k) !== -1; }); });
          };
          const iId = findCol(["erpid", "학생id", "id", "학번"]);
          const iNm = findCol(["학생명", "이름", "성명"]);
          const iSch = findCol(["학교"]);
          const iGrd = findCol(["학년"]);
          const iSHp = findCol(["학생핸드폰", "학생연락처", "학생휴대폰", "mobile", "핸드폰"]);
          const iP1N = findCol(["학부모1이름", "학부모1성함", "학부모명", "보호자명"]);
          const iP1H = findCol(["학부모1핸드폰", "학부모1연락처", "학부모연락처", "학부모핸드폰", "보호자연락처", "모핸드폰"]);
          const iP2N = findCol(["학부모2이름", "학부모2성함"]);
          const iP2H = findCol(["학부모2핸드폰", "학부모2연락처", "부핸드폰"]);
          const iHome = findCol(["집전화", "자택"]);
          if (iId < 0) { if (typeof toast === "function") toast("파일에서 ID(ERP_ID) 열을 찾지 못했습니다.", "warn"); return; }
          const parsedRows = [];
          for (let r = 1; r < matrix.length; r++) {
            const c = matrix[r];
            const id = String(c[iId] || "").replace(/\D/g, "");
            if (id.length < 4) continue;
            parsedRows.push({
              erpId: id,
              name: iNm >= 0 ? (c[iNm] || "") : "",
              school: iSch >= 0 ? (c[iSch] || "") : "",
              grade: iGrd >= 0 ? (c[iGrd] || "") : "",
              studentPhone: iSHp >= 0 ? (c[iSHp] || "") : "",
              parent1Name: iP1N >= 0 ? (c[iP1N] || "") : "",
              parent1Phone: iP1H >= 0 ? (c[iP1H] || "") : "",
              parent2Name: iP2N >= 0 ? (c[iP2N] || "") : "",
              parent2Phone: iP2H >= 0 ? (c[iP2H] || "") : "",
              homePhone: iHome >= 0 ? (c[iHome] || "") : ""
            });
          }
          if (!parsedRows.length) { if (typeof toast === "function") toast("가져올 유효 학생 행이 없습니다.", "warn"); return; }
          CTC.busyAction = "import";
          renderContactsManager_();
          google.script.run
            .withSuccessHandler(function(res) {
              CTC.busyAction = "";
              if (res && res.success) {
                fetchContactsBundle_(true, function() {
                  renderContactsManager_();
                  if (typeof toast === "function") toast("✓ 엑셀 연락처 " + res.savedCount + "명 가져오기 완료!");
                });
              } else {
                renderContactsManager_();
                if (typeof toast === "function") toast((res && res.message) || "가져오기 실패", "warn");
              }
            })
            .withFailureHandler(function(err) {
              CTC.busyAction = "";
              renderContactsManager_();
              if (typeof toast === "function") toast("가져오기 오류: " + (err && err.message ? err.message : String(err)), "warn");
            })
            .importStudentContactsRows(parsedRows, "엑셀가져오기");
        };
        fr.readAsText(f, "utf-8");
      };

      // ===== 5. 무의존 순수 JS 진짜 OOXML 엑셀(.xlsx) 생성기 (010 앞자리 0 보존 · 한글 100% 무깨짐 · CREVERSE SMS Import 무헤더 지원) =====
      function buildSimpleXlsxBlob_(sheetTitle, headers, dataRows, colWidths, opts) {
        const noHeader = Boolean(opts && opts.noHeader);
        const xmlEsc = function(s) {
          return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        };
        const colRef = function(idx) {
          let n = idx + 1, s = "";
          while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
          return s;
        };
        const colCnt = noHeader ? ((dataRows[0] && dataRows[0].length) || 4) : headers.length;
        const colsXml = '<cols>' + (colWidths || Array.from({ length: colCnt }, function() { return 16; })).map(function(w, i) {
          return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
        }).join("") + '</cols>';

        let rowsXml = "";
        if (!noHeader) {
          rowsXml += '<row r="1" ht="24" customHeight="1">' + headers.map(function(h, ci) {
            return '<c r="' + colRef(ci) + '1" t="inlineStr" s="1"><is><t>' + xmlEsc(h) + '</t></is></c>';
          }).join("") + '</row>';
        }
        const startRow = noHeader ? 1 : 2;
        for (let ri = 0; ri < dataRows.length; ri++) {
          const rNo = ri + startRow;
          rowsXml += '<row r="' + rNo + '" ht="20" customHeight="1">' + dataRows[ri].map(function(val, ci) {
            return '<c r="' + colRef(ci) + rNo + '" t="inlineStr" s="2"><is><t>' + xmlEsc(val) + '</t></is></c>';
          }).join("") + '</row>';
        }

        const safeTitle = String(sheetTitle || "연락처").replace(/[\\/*?:\[\]]/g, "_").slice(0, 31) || "연락처";
        const XML_HDR = "<" + '?xml version="1.0" encoding="UTF-8" standalone="yes"?' + ">";
        const files = [
          {
            name: "[Content_Types].xml",
            data: XML_HDR +
              '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
              '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
              '<Default Extension="xml" ContentType="application/xml"/>' +
              '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
              '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
              '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
              '</Types>'
          },
          {
            name: "_rels/.rels",
            data: XML_HDR +
              '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
              '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
              '</Relationships>'
          },
          {
            name: "xl/workbook.xml",
            data: XML_HDR +
              '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
              '<sheets><sheet name="' + xmlEsc(safeTitle) + '" sheetId="1" r:id="rId1"/></sheets>' +
              '</workbook>'
          },
          {
            name: "xl/_rels/workbook.xml.rels",
            data: XML_HDR +
              '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
              '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
              '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
              '</Relationships>'
          },
          {
            name: "xl/styles.xml",
            data: XML_HDR +
              '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
              '<fonts count="2">' +
                '<font><sz val="11"/><name val="맑은 고딕"/></font>' +
                '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font>' +
              '</fonts>' +
              '<fills count="3">' +
                '<fill><patternFill patternType="none"/></fill>' +
                '<fill><patternFill patternType="gray125"/></fill>' +
                '<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill>' +
              '</fills>' +
              '<borders count="2">' +
                '<border><left/><right/><top/><bottom/><diagonal/></border>' +
                '<border><left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom><diagonal/></border>' +
              '</borders>' +
              '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
              '<cellXfs count="3">' +
                '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
                '<xf numFmtId="49" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
                '<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
              '</cellXfs>' +
              '</styleSheet>'
          },
          {
            name: "xl/worksheets/sheet1.xml",
            data: XML_HDR +
              '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
              (noHeader ? '' : '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>') +
              colsXml + '<sheetData>' + rowsXml + '</sheetData></worksheet>'
          }
        ];

        // Standard ZIP (stored method 0) with exact IEEE 802.3 CRC-32
        const crcTable = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
          let c = i;
          for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
          crcTable[i] = c >>> 0;
        }
        const crc32 = function(bytes) {
          let c = 0xFFFFFFFF;
          for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
          return (c ^ 0xFFFFFFFF) >>> 0;
        };
        const enc = new TextEncoder();
        const localParts = [], centralParts = [];
        let offset = 0;
        const u16 = function(v) { return [v & 0xFF, (v >>> 8) & 0xFF]; };
        const u32 = function(v) { return [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF]; };

        files.forEach(function(f) {
          const nameB = enc.encode(f.name);
          const dataB = enc.encode(f.data);
          const crc = crc32(dataB);
          const lh = new Uint8Array([
            0x50, 0x4B, 0x03, 0x04, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0,
            ...u32(crc), ...u32(dataB.length), ...u32(dataB.length),
            ...u16(nameB.length), 0, 0
          ]);
          localParts.push(lh, nameB, dataB);
          const ch = new Uint8Array([
            0x50, 0x4B, 0x01, 0x02, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0,
            ...u32(crc), ...u32(dataB.length), ...u32(dataB.length),
            ...u16(nameB.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
            ...u32(offset)
          ]);
          centralParts.push(ch, nameB);
          offset += lh.length + nameB.length + dataB.length;
        });
        const cdSize = centralParts.reduce(function(acc, p) { return acc + p.length; }, 0);
        const eocd = new Uint8Array([
          0x50, 0x4B, 0x05, 0x06, 0, 0, 0, 0,
          ...u16(files.length), ...u16(files.length),
          ...u32(cdSize), ...u32(offset), 0, 0
        ]);
        return new Blob([...localParts, ...centralParts, eocd], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        });
      }

      function buildExportRows_() {
        const rows = getFilteredContactRows_();
        const headers = ["연번", "계열", "반", "학생명", "ERP_ID", "학교", "학년", "학생 연락처", "학부모1 성함", "학부모1 연락처", "학부모2 성함", "학부모2 연락처", "집 전화", "최종동기화"];
        const widths = [7, 7, 15, 11, 12, 16, 9, 16, 13, 16, 13, 16, 15, 18];
        const body = rows.map(function(r, idx) {
          return [
            String(idx + 1),
            (r.track || "G") + "반",
            CTC.mgrBan || r.primaryBan || (r.bans || []).join(", "),
            r.name || "",
            r.erpId || "",
            r.school || "",
            r.grade || "",
            r.studentPhone || "",
            r.parent1Name || "",
            r.parent1Phone || "",
            r.parent2Name || "",
            r.parent2Phone || "",
            r.homePhone || "",
            r.updatedAt || ""
          ];
        });
        const tag = CTC.mgrBan || (CTC.mgrTrack === "ALL" ? "전체" : (CTC.mgrTrack + "반"));
        const d = new Date();
        const ymd = d.getFullYear() + ("0" + (d.getMonth() + 1)).slice(-2) + ("0" + d.getDate()).slice(-2);
        return { headers: headers, widths: widths, body: body, tag: tag, ymd: ymd };
      }

      function ensureFreshContactsBeforeExport_(busyKey, doExport) {
        const needFresh = !CTC.loaded || Boolean(CTC.syncPollTm) || Number((CTC.stats && CTC.stats.withContact) || 0) === 0 || (Date.now() - (CTC.loadedAt || 0)) > 15000;
        if (!needFresh) { doExport(); return; }
        CTC.busyAction = busyKey || "xlsx";
        renderContactsManager_();
        fetchContactsBundle_(true, function() {
          CTC.busyAction = "";
          renderContactsManager_();
          doExport();
        });
      }

      window.cmsDownloadFilteredContactsXlsx_ = function() {
        ensureFreshContactsBeforeExport_("xlsx", function() {
          const exp = buildExportRows_();
          if (!exp.body.length) { if (typeof toast === "function") toast("다운로드할 학생이 없습니다.", "warn"); return; }
          const filledCnt = exp.body.filter(function(r) { return Boolean(r[7] || r[9] || r[11]); }).length;
          const blob = buildSimpleXlsxBlob_(exp.tag + " 연락처", exp.headers, exp.body, exp.widths);
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "CMS평촌_연락처_" + exp.tag.replace(/[\\/:*?"<>|]/g, "_") + "_" + exp.ymd + ".xlsx";
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function() { URL.revokeObjectURL(url); }, 2500);
          if (typeof toast === "function") toast("📊 엑셀(.xlsx) 다운로드 완료: " + exp.tag + " (" + exp.body.length + "명 중 연락처 " + filledCnt + "명)");
        });
      };

      // ===== 6. CREVERSE ERP [문자 발송 > Import] 공식 규격(.xlsx · 헤더없음 · A열=STD_ID) 원클릭 생성기 =====
      window.cmsDownloadCreverseSmsImportXlsx_ = function(rowObjs, tag, templateHint) {
        const list = Array.isArray(rowObjs) ? rowObjs : [];
        const dataRows = [];
        let skippedNoId = 0;
        const seen = {};
        list.forEach(function(it) {
          if (!it) return;
          const eid = String(it.erpId || "").replace(/\D/g, "").trim();
          if (!eid) { skippedNoId++; return; }
          if (seen[eid]) return;
          seen[eid] = true;
          dataRows.push([
            eid,
            String(it.col2 != null ? it.col2 : (it.ban || "")).trim(),
            String(it.col3 != null ? it.col3 : (it.school || "")).trim(),
            String(it.col4 != null ? it.col4 : (it.note || "")).trim()
          ]);
        });
        if (!dataRows.length) {
          if (typeof toast === "function") toast("CREVERSE STD_ID가 있는 발송 대상 학생이 없습니다.", "warn");
          return;
        }
        const d = new Date();
        const ymd = d.getFullYear() + ("0" + (d.getMonth() + 1)).slice(-2) + ("0" + d.getDate()).slice(-2);
        const safeTag = String(tag || "SMS").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 32);
        const blob = buildSimpleXlsxBlob_("SMS_Import", [], dataRows, [14, 18, 16, 28], { noHeader: true });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "CREVERSE_SMS_Import_" + safeTag + "_" + ymd + ".xlsx";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function() { URL.revokeObjectURL(url); }, 2500);
        if (templateHint && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(templateHint).catch(function() {});
        }
        if (typeof toast === "function") {
          toast("📨 CREVERSE SMS Import 엑셀(" + dataRows.length + "명 · 헤더없음 F1=STD_ID) 생성 완료!" + (skippedNoId ? " (ID없음 " + skippedNoId + "명 제외)" : "") + " · ERP [문자 발송→Import]에 바로 올리세요");
        }
      };

      window.cmsDownloadFilteredCreverseSmsImport_ = function() {
        const rows = getFilteredContactRows_();
        if (!rows.length) {
          if (typeof toast === "function") toast("다운로드할 학생이 없습니다.", "warn");
          return;
        }
        const tag = CTC.mgrBan || (CTC.mgrTrack === "ALL" ? "전체" : (CTC.mgrTrack + "반"));
        const smsRows = rows.map(function(r) {
          return {
            erpId: r.erpId || "",
            name: r.name || "",
            col2: CTC.mgrBan || r.primaryBan || (r.bans || []).join(", "),
            col3: r.school || "",
            col4: r.grade || ((r.track || "G") + "반")
          };
        });
        window.cmsDownloadCreverseSmsImportXlsx_(smsRows, tag, "[CMS]{std_name} 학생 ({F2}) 안내드립니다.");
      };

      window.cmsDownloadFilteredContactsCsv_ = function() {
        ensureFreshContactsBeforeExport_("csv", function() {
          const exp = buildExportRows_();
          if (!exp.body.length) { if (typeof toast === "function") toast("다운로드할 학생이 없습니다.", "warn"); return; }
          const filledCnt = exp.body.filter(function(r) { return Boolean(r[7] || r[9] || r[11]); }).length;
          const csvCell = function(v) { return '"' + String(v || "").replace(/"/g, '""') + '"'; };
          const csv = "\uFEFF" + [exp.headers.map(csvCell).join(",")].concat(exp.body.map(function(r) { return r.map(csvCell).join(","); })).join("\r\n");
          const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "CMS평촌_연락처_" + exp.tag.replace(/[\\/:*?"<>|]/g, "_") + "_" + exp.ymd + ".csv";
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function() { URL.revokeObjectURL(url); }, 2500);
          if (typeof toast === "function") toast("📄 CSV 다운로드 완료: " + exp.tag + " (" + exp.body.length + "명 중 연락처 " + filledCnt + "명)");
        });
      };
    })();
