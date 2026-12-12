window.__SSR_BOOT__ = null;
    async function cmsUnpackGzipTextB64_(b64) {
      if (!b64 || typeof DecompressionStream === "undefined" || typeof Response === "undefined") return "";
      try {
        let bytes;
        if (String(b64).indexOf("S85:") === 0) {
          const s85 = String(b64).slice(4);
          const alpha = "!#$%()*+,-./0123456789:;=?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_`abcdefghijklmnopqrstuvwxyz{";
          const lut = new Int8Array(128).fill(-1);
          for (let i = 0; i < 85; i++) lut[alpha.charCodeAt(i)] = i;
          const colon = s85.indexOf(":");
          const origLen = parseInt(s85.slice(0, colon), 10) || 0;
          bytes = new Uint8Array(origLen);
          let wp = 0;
          for (let p = colon + 1; p + 5 <= s85.length && wp < origLen; p += 5) {
            const v = ((((lut[s85.charCodeAt(p)] * 85 + lut[s85.charCodeAt(p + 1)]) * 85 + lut[s85.charCodeAt(p + 2)]) * 85 + lut[s85.charCodeAt(p + 3)]) * 85 + lut[s85.charCodeAt(p + 4)]);
            if (wp < origLen) bytes[wp++] = (v >>> 24) & 0xFF;
            if (wp < origLen) bytes[wp++] = (v >>> 16) & 0xFF;
            if (wp < origLen) bytes[wp++] = (v >>> 8) & 0xFF;
            if (wp < origLen) bytes[wp++] = v & 0xFF;
          }
        } else {
          const bin = atob(b64);
          const len = bin.length;
          bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        }
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        return await new Response(stream).text();
      } catch (e) {
        return "";
      }
    }
    async function cmsUnpackGzipB64_(b64) {
      const txt = await cmsUnpackGzipTextB64_(b64);
      if (!txt) return null;
      try { return JSON.parse(txt); } catch (e) { return null; }
    }

    // 초고속 브라우저 영구 IndexedDB 캐시 (주간테스트 뷰 1.5MB · 문제은행 9,138문항 · 도형 이미지 재다운로드 제로화)
    let __CMS_IDB_PROMISE__ = null;
    function cmsOpenIdb_() {
      if (__CMS_IDB_PROMISE__) return __CMS_IDB_PROMISE__;
      __CMS_IDB_PROMISE__ = new Promise(function(resolve) {
        try {
          if (typeof indexedDB === "undefined") { resolve(null); return; }
          const req = indexedDB.open("cms_portal_cache_v1", 1);
          req.onupgradeneeded = function(ev) {
            try {
              const db = ev.target.result;
              if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
            } catch (_) {}
          };
          req.onsuccess = function() { resolve(req.result); };
          req.onerror = function() { resolve(null); };
        } catch (_) { resolve(null); }
      });
      return __CMS_IDB_PROMISE__;
    }
    window.cmsIdbGet_ = async function(key) {
      try {
        const db = await cmsOpenIdb_();
        if (!db) return null;
        return await new Promise(function(resolve) {
          try {
            const tx = db.transaction("kv", "readonly");
            const r = tx.objectStore("kv").get(String(key));
            r.onsuccess = function() { resolve(r.result !== undefined ? r.result : null); };
            r.onerror = function() { resolve(null); };
          } catch (_) { resolve(null); }
        });
      } catch (_) { return null; }
    };
    window.cmsIdbSet_ = async function(key, val) {
      try {
        const db = await cmsOpenIdb_();
        if (!db) return false;
        return await new Promise(function(resolve) {
          try {
            const tx = db.transaction("kv", "readwrite");
            tx.objectStore("kv").put(val, String(key));
            tx.oncomplete = function() { resolve(true); };
            tx.onerror = function() { resolve(false); };
          } catch (_) { resolve(false); }
        });
      } catch (_) { return false; }
    };

    // =========================================================================
    // 초고속 SWR 데이터 스냅샷 캐시 + 비차단 동기화 칩 + 유휴/호버 스마트 프리페치
    // (클릭 시 0.02초 즉시 화면 복원 ➔ 백그라운드 시트 최신화)
    // =========================================================================
    const __CMS_SNAP_MEM__ = {};
    window.cmsSnapRead_ = async function(key, maxAgeMs) {
      const k = "cms_snap_" + String(key);
      const limit = Number(maxAgeMs || 0);
      if (__CMS_SNAP_MEM__[k]) {
        const m = __CMS_SNAP_MEM__[k];
        if (!limit || (Date.now() - (m.savedAt || 0)) <= limit) return m;
      }
      const rec = await window.cmsIdbGet_(k);
      if (rec && rec.data && (!limit || (Date.now() - (rec.savedAt || 0)) <= limit)) {
        __CMS_SNAP_MEM__[k] = rec;
        return rec;
      }
      return null;
    };
    window.cmsSnapWrite_ = function(key, data) {
      if (!data) return;
      const k = "cms_snap_" + String(key);
      const rec = { savedAt: Date.now(), data: data };
      __CMS_SNAP_MEM__[k] = rec;
      window.cmsIdbSet_(k, rec).catch(function() {});
    };

    let __CMS_SWR_ACTIVE_CNT__ = 0;
    window.cmsSwrBadge_ = function(active, label) {
      // 백그라운드 SWR 최신화는 화면 방해 없이 완전 무소음으로 처리 (짧은 로딩칩 미표시)
      const el = document.getElementById("cmsSwrSyncChip");
      if (active) __CMS_SWR_ACTIVE_CNT__++;
      else __CMS_SWR_ACTIVE_CNT__ = Math.max(0, __CMS_SWR_ACTIVE_CNT__ - 1);
      if (el) el.style.display = "none";
    };

    const __CMS_WARMED_WS__ = {};
    window.cmsWarmWorkspace_ = function(wsKey) {
      if (!wsKey || INITIAL_STUDENT_READONLY || __CMS_WARMED_WS__[wsKey]) return;
      if (window.__CMS_STANDALONE_V2__ && !localStorage.getItem("CMS_V2_TOKEN_V1")) return;
      __CMS_WARMED_WS__[wsKey] = true;
      try {
        if (wsKey === "naesin_today" || wsKey === "naesinomr") {
          __CMS_WARMED_WS__.naesin_today = true;
          __CMS_WARMED_WS__.naesinomr = true;
          if (typeof ensureNaesinOmrModuleMounted_ === "function") {
            ensureNaesinOmrModuleMounted_(function() {
              if (typeof ensureNaesinOmrLoaded === "function") ensureNaesinOmrLoaded(false, null, true);
            });
          }
        } else if (wsKey === "naesin") {
          if (typeof ensurePortalLazyPartial_ === "function") {
            ensurePortalLazyPartial_("NaesinView", function(ok) {
              if (ok && typeof prefetchNaesinSilently === "function") prefetchNaesinSilently();
            }, { silent: true });
          }
        } else if (wsKey === "schoolvac") {
          if (typeof ensurePortalLazyPartial_ === "function") {
            ensurePortalLazyPartial_("SchoolVacationView", function(ok) {
              if (ok && typeof fetchSchoolVacationData === "function") fetchSchoolVacationData(false, null, null, true);
            }, { silent: true });
          }
        } else if (wsKey === "naesinprep") {
          if (typeof ensureNaesinPrepModuleMounted_ === "function") {
            ensureNaesinPrepModuleMounted_(function() {
              if (typeof ensureNaesinPrepLoaded === "function") ensureNaesinPrepLoaded(false, true);
            });
          }
        } else if (wsKey === "naesingrade") {
          if (typeof ensurePortalLazyPartial_ === "function") {
            ensurePortalLazyPartial_("NaesinGradeView", function(ok) {
              if (ok && typeof ensureNaesinGradeLoaded === "function") ensureNaesinGradeLoaded(null, "", false, true);
            }, { silent: true });
          }
        } else if (wsKey === "gatt") {
          if (typeof ensurePortalLazyPartial_ === "function") {
            ensurePortalLazyPartial_("GAttendanceView", function(ok) {
              if (ok && typeof prefetchGAttendanceSilently === "function") prefetchGAttendanceSilently();
            }, { silent: true });
          }
        } else if (wsKey === "matt") {
          if (typeof ensurePortalLazyPartial_ === "function") {
            ensurePortalLazyPartial_("MAttendanceView", function(ok) {
              if (ok && typeof prefetchMAttendanceSilently === "function") prefetchMAttendanceSilently();
            }, { silent: true });
          }
        } else if (wsKey === "absence_board") {
          if (typeof ensurePortalLazyPartial_ === "function") {
            ensurePortalLazyPartial_("AbsenceBoardView", null, { silent: true });
          }
        } else if (wsKey === "admission_board") {
          if (typeof ensurePortalLazyPartial_ === "function") {
            ensurePortalLazyPartial_("AdmissionBoardView", null, { silent: true });
          }
        } else if (wsKey === "admission_docs") {
          if (typeof ensurePortalLazyPartial_ === "function") {
            ensurePortalLazyPartial_("AdmissionDocsView", null, { silent: true });
          }
        } else if (wsKey === "mmock") {
          if (typeof ensurePortalLazyPartial_ === "function") {
            ensurePortalLazyPartial_("MMockView", null, { silent: true });
          }
        } else if (wsKey === "weeklytest") {
          if (typeof ensureWeeklyTestModuleMounted_ === "function") {
            ensureWeeklyTestModuleMounted_(function() {
              if (typeof fetchWeeklyTestBootstrap === "function") fetchWeeklyTestBootstrap(false, null, false, true);
            });
          }
        }
      } catch (_) {}
    };

    function cmsScheduleSmartIdlePrefetch_() {
      if (INITIAL_STUDENT_READONLY || window.__CMS_IDLE_PREFETCH_STARTED__) return;
      if (window.__CMS_STANDALONE_V2__ && !localStorage.getItem("CMS_V2_TOKEN_V1")) return;
      window.__CMS_IDLE_PREFETCH_STARTED__ = true;
      // ★ Wave 1 속도 최적화: 부팅 직후 4.2MB 동시 컴파일 스파이크 제거
      //   - 초대형 모듈(WeeklyTestView 2.23MB 등)은 호버/클릭 온디맨드 유지
      //   - 핵심 경량 모듈만 브라우저 완전 유휴(requestIdleCallback) 상태에서 저강도 순차 워밍
      const queue = ["naesin_today", "gatt", "matt"];
      const stepDelay = window.__CMS_STANDALONE_V2__ ? 1200 : 2200;
      const startDelay = window.__CMS_STANDALONE_V2__ ? 1800 : 2600;
      let idx = 0;
      const runStep_ = function() {
        if (idx >= queue.length) return;
        const k = queue[idx++];
        window.cmsWarmWorkspace_(k);
        if (idx < queue.length) {
          setTimeout(scheduleIdleStep_, stepDelay);
        }
      };
      const scheduleIdleStep_ = function() {
        if (typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(runStep_, { timeout: 3000 });
        } else {
          setTimeout(runStep_, 200);
        }
      };
      setTimeout(scheduleIdleStep_, startDelay);
      // ★ 연락처 경량 사전 예열: 인증된 교사 세션에서만 비공개 보안 시트 연락처 맵(~25KB)을 백그라운드 1회 로드 -> 📞 클릭 시 0ms 즉시 표시
      setTimeout(function() {
        try {
          if (typeof window.cmsWarmContactsCache_ === "function") window.cmsWarmContactsCache_();
        } catch (_) {}
      }, window.__CMS_STANDALONE_V2__ ? 900 : 1800);
    }

    // 공용 워크스페이스 전역 상태(지연 로드 모듈 간 마운트 순서 무관 참조 보장)
    var NAESIN = null;
    var GATT = null;
    var STUTT_META = null;
    var NS_ADMIN_SESSION_VERIFIED = false;

    // 내신·OMR 공통 ⋯ 도구 팝오버 & 관리자 PIN 조회 경량 공용 헬퍼 (지연 모듈 미마운트 상태에서도 즉시 동작)
    if (typeof window.closeAllNhubPops_ !== "function") {
      window.closeAllNhubPops_ = function(exceptId) {
        document.querySelectorAll(".nhub-pop.open").forEach(function(el) {
          if (!exceptId || el.id !== exceptId) el.classList.remove("open");
        });
      };
    }
    if (typeof window.toggleNhubPop_ !== "function") {
      window.toggleNhubPop_ = function(popId, ev) {
        if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
        const el = document.getElementById(popId);
        if (!el) return;
        const willOpen = !el.classList.contains("open");
        window.closeAllNhubPops_(willOpen ? popId : "");
        el.classList.toggle("open", willOpen);
      };
    }
    if (!window._cmsNhubPopBound) {
      window._cmsNhubPopBound = true;
      document.addEventListener("click", function() { if (typeof closeAllNhubPops_ === "function") closeAllNhubPops_(""); });
      document.addEventListener("keydown", function(ev) {
        if (ev && ev.key === "Escape" && typeof closeAllNhubPops_ === "function") closeAllNhubPops_("");
      });
    }
    if (typeof window.getStoredPortalAdminPin_ !== "function") {
      window.getStoredPortalAdminPin_ = function() {
        try {
          const sPin = (typeof sessionStorage !== "undefined" && sessionStorage.getItem("CMS_PORTAL_ADMIN_PIN")) || "";
          if (sPin) return sPin;
          return (typeof localStorage !== "undefined" && localStorage.getItem("CMS_PORTAL_ADMIN_PIN")) || "";
        } catch (e) {
          return "";
        }
      };
    }

    // =========================================================================
    // CMS 통합 커스텀 듀오톤 SVG 아이콘 시스템 (전 워크스페이스 공용 · AI 이모지 대체)
    // =========================================================================
    window.CMS_ICONS_ = {
      trophy: '<path d="M8 21h8M12 17v4"/><path d="M6 4h12v5a6 6 0 0 1-12 0V4z" fill="currentColor" fill-opacity="0.14"/><path d="M6 6H4a2 2 0 0 0 0 4h2M18 6h2a2 2 0 0 1 0 4h-2"/>',
      user: '<circle cx="12" cy="8" r="4" fill="currentColor" fill-opacity="0.13"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
      users: '<circle cx="9" cy="8" r="3.5" fill="currentColor" fill-opacity="0.13"/><path d="M2.5 19.5a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.8"/><path d="M17 14.2a5.2 5.2 0 0 1 4.8 5.3"/>',
      lock: '<rect x="4" y="11" width="16" height="10" rx="2.5" fill="currentColor" fill-opacity="0.12"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
      key: '<circle cx="8" cy="15" r="4" fill="currentColor" fill-opacity="0.14"/><path d="m11 12 8.5-8.5M17 6l2.5 2.5M14.5 8.5 17 11"/>',
      logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
      folder: '<path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h4l2 2.5h7A2.5 2.5 0 0 1 21 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5V6.5z" fill="currentColor" fill-opacity="0.12"/>',
      file: '<path d="M14 3H6.5A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V9l-6-6z" fill="currentColor" fill-opacity="0.11"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
      clipboard: '<rect x="8" y="3" width="8" height="4" rx="1.2" fill="currentColor" fill-opacity="0.15"/><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" fill="currentColor" fill-opacity="0.08"/><path d="M9 12h6M9 16h4"/>',
      check: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.13"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/>',
      alert: '<path d="M12 3.4 21 19a1.2 1.2 0 0 1-1 1.8H4a1.2 1.2 0 0 1-1-1.8L12 3.4z" fill="currentColor" fill-opacity="0.13"/><path d="M12 9.5v4.5"/><circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none"/>',
      info: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.12"/><path d="M12 16v-4.5"/><circle cx="12" cy="8" r="0.9" fill="currentColor" stroke="none"/>',
      bolt: '<path d="M13 2 4.5 13.2h6.8L10.5 22 19.5 10.8h-6.8L13 2z" fill="currentColor" fill-opacity="0.15"/>',
      refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
      search: '<circle cx="11" cy="11" r="7" fill="currentColor" fill-opacity="0.10"/><path d="m20 20-3.8-3.8"/>',
      edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" fill="currentColor" fill-opacity="0.12"/>',
      save: '<path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4z" fill="currentColor" fill-opacity="0.10"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
      phone: '<path d="M5.4 4h3.2l1.6 4.2-2 1.5a11.5 11.5 0 0 0 6.1 6.1l1.5-2L20 15.4v3.2a1.8 1.8 0 0 1-2 1.8A16.5 16.5 0 0 1 3.6 6 1.8 1.8 0 0 1 5.4 4z" fill="currentColor" fill-opacity="0.12"/>',
      message: '<path d="M21 14a3 3 0 0 1-3 3H8l-5 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3z" fill="currentColor" fill-opacity="0.12"/>',
      eye: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12z" fill="currentColor" fill-opacity="0.10"/><circle cx="12" cy="12" r="2.8"/>',
      eyeOff: '<path d="m3 3 18 18M10.6 10.6a2.5 2.5 0 0 0 3.5 3.5M9.9 5.2A10 10 0 0 1 12 5c6 0 9.5 7 9.5 7a16.8 16.8 0 0 1-3.2 4.1M6.3 6.3A16.3 16.3 0 0 0 2.5 12s3.5 7 9.5 7a9.7 9.7 0 0 0 3.6-.7"/>',
      addressBook: '<rect x="5" y="3" width="15" height="18" rx="2.5" fill="currentColor" fill-opacity="0.10"/><path d="M3 8h2M3 12h2M3 16h2"/><circle cx="12.5" cy="10" r="2.2"/><path d="M9 16.5a3.8 3.8 0 0 1 7 0"/>',
      download: '<path d="M12 4v11m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
      chartBar: '<rect x="4" y="12" width="4" height="8" rx="1" fill="currentColor" fill-opacity="0.14"/><rect x="10" y="8" width="4" height="12" rx="1" fill="currentColor" fill-opacity="0.14"/><rect x="16" y="4" width="4" height="16" rx="1" fill="currentColor" fill-opacity="0.14"/>',
      mail: '<rect x="3" y="5" width="18" height="14" rx="2.5" fill="currentColor" fill-opacity="0.10"/><path d="m4 7 8 6 8-6"/>',
      rocket: '<path d="M12 3c3.5 1.8 5.2 5.4 5.2 9.5L14 15.7h-4L6.8 12.5C6.8 8.4 8.5 4.8 12 3z" fill="currentColor" fill-opacity="0.12"/><circle cx="12" cy="9.5" r="1.4" fill="currentColor" stroke="none"/><path d="m8 15.7-1.8 2.6M16 15.7l1.8 2.6M12 15.7v4.3"/>',
      settings: '<circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.14"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
      target: '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.10"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
      flame: '<path d="M12 2.5c2.2 3.2 6 5.6 6 10.2a6 6 0 1 1-12 0c0-2.1 1-4.1 2.3-5.6.3 1.5 1.1 2.4 2.1 2.6-.4-2.4.2-5 1.6-7.2z" fill="currentColor" fill-opacity="0.18"/>',
      pin: '<path d="M12 21s-6-5.3-6-10.2a6 6 0 1 1 12 0C18 15.7 12 21 12 21z" fill="currentColor" fill-opacity="0.12"/><circle cx="12" cy="10.6" r="2.2"/>',
      bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6.5 6.5 0 0 0-3.8 11.8c.6.5 1 1.2 1.1 2h5.4c.1-.8.5-1.5 1.1-2A6.5 6.5 0 0 0 12 3z" fill="currentColor" fill-opacity="0.12"/>',
      sun: '<circle cx="12" cy="12" r="4" fill="currentColor" fill-opacity="0.15"/><path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
      moon: '<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.8 6.8 0 0 0 11 11z" fill="currentColor" fill-opacity="0.14"/>',
      camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6H8l1.6-2h4.8L16 6h1.5A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-9z" fill="currentColor" fill-opacity="0.12"/><circle cx="12" cy="13" r="3.2"/>',
      spark: '<path d="M12 2.8 14.3 9.7 21.2 12 14.3 14.3 12 21.2 9.7 14.3 2.8 12 9.7 9.7 12 2.8z" fill="currentColor" fill-opacity="0.15"/>',
      shield: '<path d="M12 3 4.5 6.2V12c0 4.6 3.2 7.8 7.5 9 4.3-1.2 7.5-4.4 7.5-9V6.2L12 3z" fill="currentColor" fill-opacity="0.12"/><path d="m9.2 12.2 2 2 3.8-4"/>',
      qr: '<rect x="3" y="3" width="7" height="7" rx="1.2" fill="currentColor" fill-opacity="0.12"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><path d="M14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z"/>',
      monitor: '<rect x="3" y="4" width="18" height="12" rx="2" fill="currentColor" fill-opacity="0.11"/><path d="M8 20h8M12 16v4"/>',
      signal: '<path d="M12 12h.01"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13"/>',
      clock: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.10"/><path d="M12 7v5l3.5 2"/>',
      video: '<rect x="3" y="6" width="13" height="12" rx="2.2" fill="currentColor" fill-opacity="0.12"/><path d="m16 10 5-2.8v9.6L16 14"/>',
      megaphone: '<path d="m3 11 14-5v12L3 13v-2z" fill="currentColor" fill-opacity="0.12"/><path d="M7 14v4.5a1.5 1.5 0 0 0 3 0V15"/>',
      typeSize: '<path d="M4 19 8.5 6 13 19M5.8 14.5h5.4M16 19v-8M13.5 13.5 16 11l2.5 2.5"/>',
      bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" fill="currentColor" fill-opacity="0.13"/><path d="M10.3 21a2 2 0 0 0 3.4 0"/>',
      bellOff: '<path d="M13.7 21a2 2 0 0 1-3.4 0"/><path d="M18.6 13A17.9 17.9 0 0 1 18 8a6 6 0 0 0-9.3-5M6.3 6.3A5.9 5.9 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="m2 2 20 20"/>',
      send: '<path d="m22 2-7 20-4-9-9-4 20-7z" fill="currentColor" fill-opacity="0.13"/><path d="M22 2 11 13"/>',
      smartphone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5" fill="currentColor" fill-opacity="0.10"/><path d="M11 18h2"/>',
      trash: '<path d="M3 6h18M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6"/><path d="M6.5 6l1 14a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-14" fill="currentColor" fill-opacity="0.10"/>'
    };
    window.cmsIc_ = function(name, size, cls) {
      const p = window.CMS_ICONS_[name] || "";
      if (!p) return "";
      const s = Number(size) || 14;
      return '<svg class="cms-ic' + (cls ? (' ' + cls) : '') + '" style="width:' + s + 'px;height:' + s + 'px;" viewBox="0 0 24 24" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
    };

    const PORTAL_PARTIAL_VERS = {"WeeklyTestView":"20261211_239","NaesinPrepView":"NP_20261211_V33","NaesinOmrView":"NO_20261211_V11","NaesinView":"NS_20261209_V14","NaesinGradeView":"NG_20261210_V1","SchoolVacationView":"SV_20261201_V3","GAttendanceView":"GA_20261211_V15","MAttendanceView":"MA_20261211_V13","StudentTimetableView":"ST_20261210_V8","PortalAdminView":"PA_20261210_V2","TeamChatView":"TC_20261209_V3","AiChatView":"AIC_20261210_V1","AbsenceBoardView":"AB_20261210_V1","AdmissionBoardView":"ADM_20261211_V12","AdmissionDocsView":"ADMD_20261209_V9","MMockView":"MM_20261209_V4","LectureNoteView":"MLN_20261210_V5"};
    const WT_VIEW_ASSET_VER = (PORTAL_PARTIAL_VERS && PORTAL_PARTIAL_VERS.WeeklyTestView) || (document.body && document.body.getAttribute ? document.body.getAttribute("data-wt-view-ver") : "") || "1";

    // =========================================================================
    // 통합 지연 뷰 모듈 로더 (Gzip + IndexedDB 영구 캐시 · 의존 모듈 병렬 로드)
    // =========================================================================
    const PORTAL_LAZY_META_ = {
      NaesinView: {
        hostId: "lazyHost_NaesinView",
        wrapId: "naesinWorkspaceWrap",
        wsKeys: ["naesin"],
        label: "G내신대비 운영 · 출결 스튜디오 불러오는 중...",
        isReady: function() { return typeof ensureNaesinLoaded === "function"; },
        deps: []
      },
      NaesinGradeView: {
        hostId: "lazyHost_NaesinGradeView",
        wrapId: "naesinGradeWorkspaceWrap",
        wsKeys: ["naesingrade"],
        label: "내신 성적 분석 스튜디오 불러오는 중...",
        isReady: function() { return typeof ensureNaesinGradeLoaded === "function"; },
        deps: []
      },
      SchoolVacationView: {
        hostId: "lazyHost_SchoolVacationView",
        wrapId: "schoolVacWorkspaceWrap",
        wsKeys: ["schoolvac"],
        label: "학사 · 방학 캘린더 불러오는 중...",
        isReady: function() { return typeof ensureSchoolVacationLoaded === "function"; },
        deps: []
      },
      GAttendanceView: {
        hostId: "lazyHost_GAttendanceView",
        wrapId: "gattWorkspaceWrap",
        wsKeys: ["gatt"],
        label: "G반 통합 출석부 불러오는 중...",
        isReady: function() { return typeof ensureGAttendanceLoaded === "function"; },
        deps: []
      },
      MAttendanceView: {
        hostId: "lazyHost_MAttendanceView",
        wrapId: "mattWorkspaceWrap",
        wsKeys: ["matt"],
        label: "M반 통합 출석부 불러오는 중...",
        isReady: function() { return typeof ensureMAttendanceLoaded === "function"; },
        deps: []
      },
      AbsenceBoardView: {
        hostId: "lazyHost_AbsenceBoardView",
        wrapId: "absenceBoardWorkspaceWrap",
        wsKeys: ["absence_board"],
        label: "총 결석 현황 전광판 불러오는 중...",
        isReady: function() { return typeof ensureAbsenceBoardLoaded === "function"; },
        deps: []
      },
      AdmissionBoardView: {
        hostId: "lazyHost_AdmissionBoardView",
        wrapId: "admissionBoardWorkspaceWrap",
        wsKeys: ["admission_board"],
        label: "영재·과고 합격예측 전광판 불러오는 중...",
        isReady: function() { return typeof ensureAdmissionBoardLoaded === "function"; },
        deps: []
      },
      AdmissionDocsView: {
        hostId: "lazyHost_AdmissionDocsView",
        wrapId: "admissionDocsWorkspaceWrap",
        wsKeys: ["admission_docs"],
        label: "입시서류 · 자소서 · 요강 스튜디오 불러오는 중...",
        isReady: function() { return typeof ensureAdmissionDocsLoaded === "function"; },
        deps: []
      },
      MMockView: {
        hostId: "lazyHost_MMockView",
        wrapId: "mmockWorkspaceWrap",
        wsKeys: ["mmock"],
        label: "수능·모의·학평 OMR 스튜디오 불러오는 중...",
        isReady: function() { return typeof ensureMMockLoaded === "function"; },
        deps: []
      },
      StudentTimetableView: {
        hostId: "lazyHost_StudentTimetableView",
        wrapId: "stuttWorkspaceWrap",
        wsKeys: ["stutt", "parenthub_stutt"],
        label: "학생별 시간표 · 보강영상 모듈 불러오는 중...",
        isReady: function() { return typeof ensureStudentTimetableLoaded === "function"; },
        deps: ["GAttendanceView"]
      },
      PortalAdminView: {
        hostId: "lazyHost_PortalAdminView",
        wrapId: "portalAdminWorkspaceWrap",
        wsKeys: ["portal_admin"],
        label: "포털 관리자 스튜디오 불러오는 중...",
        isReady: function() { return typeof window.openInAppPortalAdmin === "function" && !window.openInAppPortalAdmin.__cmsLazyStub; },
        deps: ["NaesinView"]
      },
      TeamChatView: {
        hostId: "lazyHost_TeamChatView",
        wrapId: "",
        wsKeys: [],
        label: "팀소통 · AI 메신저 불러오는 중...",
        isReady: function() { return typeof window.toggleTeamChatDrawer === "function" && !window.toggleTeamChatDrawer.__cmsLazyStub; },
        deps: []
      },
      AiChatView: {
        hostId: "lazyHost_AiChatView",
        wrapId: "",
        wsKeys: [],
        label: "CMS AI 채팅 스튜디오 불러오는 중...",
        isReady: function() { return typeof window.toggleAiChatDrawer === "function" && !window.toggleAiChatDrawer.__cmsLazyStub; },
        deps: []
      },
      LectureNoteView: {
        hostId: "lazyHost_LectureNoteView",
        wrapId: "",
        wsKeys: [],
        label: "수학 강의노트 · 교안 스튜디오 불러오는 중...",
        isReady: function() { return typeof window.mountMathLectureStudio_ === "function"; },
        deps: []
      }
    };
    window.ensureMathLectureNoteStudioLoaded_ = function(cb) {
      if (typeof window.mountMathLectureStudio_ === "function") {
        if (typeof cb === "function") cb(true);
        return;
      }
      if (typeof ensurePortalLazyPartial_ === "function") {
        ensurePortalLazyPartial_("LectureNoteView", function(ok) {
          if (typeof cb === "function") cb(Boolean(ok));
        });
      } else if (typeof cb === "function") {
        cb(false);
      }
    };
    window.PORTAL_LAZY_META_ = PORTAL_LAZY_META_;
    if (typeof PORTAL_PARTIAL_VERS === "object" && PORTAL_PARTIAL_VERS) {
      window.PORTAL_PARTIAL_VERS = PORTAL_PARTIAL_VERS;
    }

    const __PORTAL_LAZY_LOADING__ = {};
    const __PORTAL_LAZY_WAITERS__ = {};
    const __PORTAL_RAW_PROMISES__ = {};

    function cmsFetchPartialRawHtml_(name) {
      if (__PORTAL_RAW_PROMISES__[name]) return __PORTAL_RAW_PROMISES__[name];
      const ver = (PORTAL_PARTIAL_VERS && PORTAL_PARTIAL_VERS[name]) || "1";
      const idbKey = "portal_partial_v1_" + name + "_" + ver;
      const p = window.cmsIdbGet_(idbKey).then(function(cached) {
        if (cached && typeof cached === "string" && cached.length > 4000) return cached;
        return new Promise(function(resolve) {
          if (typeof google === "undefined" || !google.script || !google.script.run) {
            resolve("");
            return;
          }
          google.script.run
            .withSuccessHandler(async function(res) {
              if (!res || !res.success || (!res.html && !res.htmlGzB64)) {
                resolve("");
                return;
              }
              const raw = res.html ? String(res.html) : await cmsUnpackGzipTextB64_(res.htmlGzB64);
              if (raw && raw.length > 4000) {
                window.cmsIdbSet_(idbKey, raw);
                resolve(raw);
              } else {
                resolve("");
              }
            })
            .withFailureHandler(function() { resolve(""); })
            .getPortalDeferredPartial(name);
        });
      }).then(function(raw) {
        if (!raw) delete __PORTAL_RAW_PROMISES__[name];
        return raw;
      }).catch(function() {
        delete __PORTAL_RAW_PROMISES__[name];
        return "";
      });
      __PORTAL_RAW_PROMISES__[name] = p;
      return p;
    }

    function cmsMountGenericPartialHtml_(name, rawHtml) {
      const meta = PORTAL_LAZY_META_[name];
      if (!meta) return false;
      if (meta.isReady()) return true;
      if (!rawHtml) return false;

      const ST_OPEN = "<" + "style>";
      const ST_CLOSE = "</" + "style>";
      const SC_OPEN = "<" + "script>";
      const SC_CLOSE = "</" + "script>";
      const s1 = rawHtml.indexOf(ST_OPEN);
      const s2 = rawHtml.indexOf(ST_CLOSE, s1 >= 0 ? s1 : 0);
      const j1 = rawHtml.indexOf(SC_OPEN, s2 >= 0 ? s2 : 0);
      const j2 = rawHtml.lastIndexOf(SC_CLOSE);
      if (s1 < 0 || s2 < 0 || j1 < 0 || j2 < 0) return false;

      const cssTxt = rawHtml.slice(s1 + ST_OPEN.length, s2);
      const htmlTxt = rawHtml.slice(s2 + ST_CLOSE.length, j1);
      const jsTxt = rawHtml.slice(j1 + SC_OPEN.length, j2);

      if (!document.querySelector('style[data-cms-partial="' + name + '"]')) {
        const st = document.createElement("style");
        st.setAttribute("data-cms-partial", name);
        st.textContent = cssTxt;
        document.head.appendChild(st);
      }

      const host = document.getElementById(meta.hostId);
      if (host) {
        host.innerHTML = htmlTxt;
      } else {
        const div = document.createElement("div");
        div.id = meta.hostId;
        div.innerHTML = htmlTxt;
        document.body.appendChild(div);
      }

      const sc = document.createElement("script");
      sc.setAttribute("data-cms-partial", name);
      sc.textContent = jsTxt;
      document.body.appendChild(sc);

      // 마운트 직후 상태 동기화 (학생 URL 고정 · 팀소통 계정 동기화 등)
      try {
        if (name === "StudentTimetableView" && typeof ST_STATE !== "undefined") {
          if (INITIAL_STUDENT_ERP && !ST_STATE.urlLockedErp) {
            ST_STATE.urlLockedErp = INITIAL_STUDENT_ERP;
            ST_STATE.selectedKey = "ID:" + INITIAL_STUDENT_ERP;
          }
          if (INITIAL_STUDENT_NAME && !ST_STATE.urlLockedName) {
            ST_STATE.urlLockedName = INITIAL_STUDENT_NAME;
          }
        } else if (name === "TeamChatView" && typeof tcSyncAuthIdentity_ === "function") {
          tcSyncAuthIdentity_();
        }
      } catch (_) {}

      return meta.isReady();
    }

    function cmsEnsurePortalLazyPartialPromise_(name, opts) {
      return new Promise(function(resolve) {
        window.ensurePortalLazyPartial_(name, function(ok) { resolve(Boolean(ok)); }, opts);
      });
    }

    window.ensurePortalLazyPartial_ = function(name, onReady, opts) {
      const meta = PORTAL_LAZY_META_[name];
      if (!meta) {
        if (typeof onReady === "function") onReady(false);
        return;
      }
      if (meta.isReady()) {
        if (typeof onReady === "function") onReady(true);
        return;
      }
      const silent = Boolean(opts && opts.silent);
      if (!silent && meta.wrapId && meta.wsKeys.indexOf(STATE.workspace) !== -1) {
        const ph = document.getElementById(meta.wrapId);
        if (ph && ph.getAttribute("data-lazy-placeholder") === "1") {
          ph.style.display = "block";
          if (!ph.innerHTML.trim()) {
            ph.innerHTML = typeof cmsBuildInlineHudHtml === "function"
              ? cmsBuildInlineHudHtml(meta.label, "고속 로딩", 750)
              : '<div style="padding:48px; text-align:center; color:#64748b; font-weight:700;">' + meta.label + '</div>';
          }
        }
      }

      if (!__PORTAL_LAZY_WAITERS__[name]) __PORTAL_LAZY_WAITERS__[name] = [];
      if (typeof onReady === "function") __PORTAL_LAZY_WAITERS__[name].push(onReady);
      if (__PORTAL_LAZY_LOADING__[name]) return;
      __PORTAL_LAZY_LOADING__[name] = true;

      const finish_ = function(ok) {
        __PORTAL_LAZY_LOADING__[name] = false;
        if (ok && meta.wrapId && meta.wsKeys.indexOf(STATE.workspace) !== -1) {
          const w = document.getElementById(meta.wrapId);
          if (w) {
            w.classList.add("active");
            w.style.display = "";
          }
        } else if (!ok && !silent && meta.wrapId && meta.wsKeys.indexOf(STATE.workspace) !== -1) {
          const w = document.getElementById(meta.wrapId);
          if (w) {
            w.innerHTML = '<div style="padding:40px; text-align:center; color:#e11d48; font-weight:800;">모듈 로드에 실패했습니다. 잠시 후 다시 시도하거나 페이지를 새로고침해 주세요.</div>';
          }
        }
        const cbs = (__PORTAL_LAZY_WAITERS__[name] || []).slice();
        __PORTAL_LAZY_WAITERS__[name] = [];
        cbs.forEach(function(fn) {
          try { fn(ok); } catch (e) { console.error("Lazy partial cb error (" + name + "):", e); }
        });
      };

      // 의존 모듈과 본 모듈 raw HTML을 동시에 병렬 확보한 뒤 의존 순서대로 마운트
      const depList = (meta.deps || []).filter(function(d) {
        return PORTAL_LAZY_META_[d] && !PORTAL_LAZY_META_[d].isReady();
      });
      const rawPromise = cmsFetchPartialRawHtml_(name);
      const depPromises = depList.map(function(d) {
        return cmsEnsurePortalLazyPartialPromise_(d, { silent: true });
      });

      Promise.all([Promise.all(depPromises), rawPromise]).then(function(pair) {
        const depsOk = pair[0].every(Boolean);
        const rawHtml = pair[1];
        if (!depsOk || !rawHtml) {
          finish_(false);
          return;
        }
        const ok = cmsMountGenericPartialHtml_(name, rawHtml);
        finish_(ok);
      }).catch(function(err) {
        console.error("ensurePortalLazyPartial_ error (" + name + "):", err);
        finish_(false);
      });
    };

    // 미마운트 모듈 진입점 투명 자동 마운트 스텁 (실제 모듈 마운트 시 원본 함수로 자동 덮어쓰기)
    function cmsRegisterLazyEntryStub_(fnName, partialName, btnHint) {
      if (typeof window[fnName] === "function") return;
      const stub = function() {
        const args = Array.prototype.slice.call(arguments);
        const anchor = btnHint && typeof btnHint === "function" ? btnHint(args) : btnHint;
        const tok = (anchor && typeof cmsStartBtnLoader === "function")
          ? cmsStartBtnLoader(anchor, "모듈 준비 중...")
          : 0;
        window.ensurePortalLazyPartial_(partialName, function(ok) {
          if (tok && typeof cmsStopBtnLoader === "function") cmsStopBtnLoader(tok, true);
          if (ok && typeof window[fnName] === "function" && !window[fnName].__cmsLazyStub) {
            window[fnName].apply(window, args);
          } else if (!ok && typeof toast === "function") {
            toast("⚠️ 화면 모듈을 불러오지 못했습니다. 다시 시도해 주세요.");
          }
        }, { silent: !anchor && partialName === "PortalAdminView" });
      };
      stub.__cmsLazyStub = true;
      window[fnName] = stub;
    }

    cmsRegisterLazyEntryStub_("openInAppPortalAdmin", "PortalAdminView", function(args) { return args[0] ? "" : (args[1] || "adminNavBtn"); });
    cmsRegisterLazyEntryStub_("openInAppPortalAdminToTab", "PortalAdminView", function(args) { return args[1] || "adminNavBtn"; });
    cmsRegisterLazyEntryStub_("openInAppPortalAdminContext", "PortalAdminView", function(args) { return args[1] || "adminNavBtn"; });
    cmsRegisterLazyEntryStub_("paEnsureRosterStudioMounted", "PortalAdminView", "");
    cmsRegisterLazyEntryStub_("openUnifiedAdminPinModal", "NaesinView", "");
    cmsRegisterLazyEntryStub_("lockAllPortalAdminModes", "NaesinView", "");
    cmsRegisterLazyEntryStub_("requestNaesinAdminMode", "NaesinView", function(args) { return args[0] ? "" : (args[1] || "qlBtn_naesin"); });
    cmsRegisterLazyEntryStub_("openStudentTimetableFor", "StudentTimetableView", "qlBtn_stutt");
    cmsRegisterLazyEntryStub_("openSvGenNaesinModal", "SchoolVacationView", "");
    cmsRegisterLazyEntryStub_("toggleTeamChatDrawer", "TeamChatView", "tcNavOpenBtn");
    cmsRegisterLazyEntryStub_("openTeamChatDrawer", "TeamChatView", "tcNavOpenBtn");
    cmsRegisterLazyEntryStub_("toggleAiChatDrawer", "AiChatView", "cmsAiChatNavBtn");
    cmsRegisterLazyEntryStub_("openAiChatDrawer", "AiChatView", "cmsAiChatNavBtn");

    let __WT_VIEW_LOADING__ = false;
    let __WT_VIEW_WAITERS__ = [];
    function mountWeeklyTestPartialHtml_(rawHtml) {
      if (!rawHtml || typeof openWeeklyTestSection === "function") return true;
      const ST_OPEN_TAG = "<" + "style>";
      const ST_CLOSE_TAG = "</" + "style>";
      const SC_OPEN_TAG = "<" + "script>";
      const SC_CLOSE_TAG = "</" + "script>";
      const stOpen = rawHtml.indexOf(ST_OPEN_TAG);
      const stClose = rawHtml.indexOf(ST_CLOSE_TAG, stOpen >= 0 ? stOpen : 0);
      const scOpen = rawHtml.indexOf(SC_OPEN_TAG, stClose >= 0 ? stClose : 0);
      const scClose = rawHtml.lastIndexOf(SC_CLOSE_TAG);
      if (stOpen === -1 || stClose === -1 || scOpen === -1 || scClose === -1) return false;

      const cssTxt = rawHtml.slice(stOpen + ST_OPEN_TAG.length, stClose);
      const htmlTxt = rawHtml.slice(stClose + ST_CLOSE_TAG.length, scOpen);
      const jsTxt = rawHtml.slice(scOpen + SC_OPEN_TAG.length, scClose);

      const styleEl = document.createElement("style");
      styleEl.setAttribute("data-cms-partial", "WeeklyTestView");
      styleEl.textContent = cssTxt;
      document.head.appendChild(styleEl);

      const host = document.getElementById("wtLazyMountHost");
      if (host) {
        host.innerHTML = htmlTxt;
      } else {
        const div = document.createElement("div");
        div.id = "wtLazyMountHost";
        div.innerHTML = htmlTxt;
        document.body.appendChild(div);
      }

      const scriptEl = document.createElement("script");
      scriptEl.setAttribute("data-cms-partial", "WeeklyTestView");
      scriptEl.textContent = jsTxt;
      document.body.appendChild(scriptEl);
      return typeof openWeeklyTestSection === "function";
    }

    window.ensureWeeklyTestModuleMounted_ = function(onReady) {
      // 주간테스트 시간표 기준 인쇄/채점 연동 헬퍼 확보를 위해 GAttendanceView를 백그라운드 병렬 마운트
      if (typeof ensurePortalLazyPartial_ === "function" && PORTAL_LAZY_META_.GAttendanceView && !PORTAL_LAZY_META_.GAttendanceView.isReady()) {
        ensurePortalLazyPartial_("GAttendanceView", null, { silent: true });
      }
      if (typeof openWeeklyTestSection === "function") {
        if (typeof onReady === "function") onReady();
        return;
      }
      if (typeof onReady === "function") __WT_VIEW_WAITERS__.push(onReady);
      if (__WT_VIEW_LOADING__) return;
      __WT_VIEW_LOADING__ = true;

      const ph = document.getElementById("weeklyTestWorkspaceWrap");
      if (ph && STATE.workspace === "weeklytest") {
        ph.style.display = "block";
        ph.innerHTML = typeof cmsBuildInlineHudHtml === "function"
          ? cmsBuildInlineHudHtml("주간테스트 · 수학 문제은행 스튜디오 모듈 불러오는 중...", "고속 로딩", 900)
          : '<div style="padding:48px; text-align:center; color:#64748b; font-weight:700;">주간테스트 스튜디오를 불러오는 중입니다...</div>';
      }

      const finishAll_ = function(ok) {
        __WT_VIEW_LOADING__ = false;
        const wrap = document.getElementById("weeklyTestWorkspaceWrap");
        if (ok && wrap) {
          if (STATE.workspace === "weeklytest") {
            wrap.classList.add("active");
            wrap.style.display = "";
          } else {
            wrap.classList.remove("active");
            wrap.style.display = "";
          }
        }
        const cbs = __WT_VIEW_WAITERS__.slice();
        __WT_VIEW_WAITERS__ = [];
        if (ok) {
          cbs.forEach(function(fn) { try { fn(); } catch (e) { console.error(e); } });
        } else {
          if (wrap) wrap.innerHTML = '<div style="padding:40px; text-align:center; color:#e11d48; font-weight:800;">주간테스트 모듈 로드에 실패했습니다. 페이지를 새로고침해 주세요.</div>';
        }
      };

      const idbKey = "wt_partial_html_v_" + WT_VIEW_ASSET_VER;
      window.cmsIdbGet_(idbKey).then(function(cachedHtml) {
        if (cachedHtml && typeof cachedHtml === "string" && cachedHtml.length > 50000) {
          if (mountWeeklyTestPartialHtml_(cachedHtml)) {
            finishAll_(true);
            return;
          }
        }
        google.script.run
          .withSuccessHandler(async function(res) {
            if (!res || !res.success || (!res.html && !res.htmlGzB64)) {
              finishAll_(false);
              return;
            }
            const rawHtml = res.html ? String(res.html) : await cmsUnpackGzipTextB64_(res.htmlGzB64);
            if (rawHtml && mountWeeklyTestPartialHtml_(rawHtml)) {
              window.cmsIdbSet_(idbKey, rawHtml);
              finishAll_(true);
            } else {
              finishAll_(false);
            }
          })
          .withFailureHandler(function(err) {
            toast("주간테스트 로드 오류: " + (err && err.message ? err.message : String(err)));
            finishAll_(false);
          })
          .getPortalDeferredPartial("WeeklyTestView");
      });
    };

    window.openWeeklyTestEntry = function(kind, examId, clsKey, opt) {
      closeAllQlDropdowns();
      const targetSec = kind === "bank" ? "bank" : "exam";
      const spaSub = kind === "mscan" ? "mscan" : targetSec;
      const alreadyInWt = (STATE.workspace === "weeklytest");
      const alreadySameSub = alreadyInWt && typeof WT_STATE !== "undefined" && (
        (kind === "mscan" && Boolean(WT_STATE.mobileScanMode)) ||
        (kind !== "mscan" && !WT_STATE.mobileScanMode && WT_STATE.section === targetSec)
      );
      if (!alreadyInWt || alreadySameSub) {
        switchGlobalWorkspace("weeklytest", Object.assign({ spaSub: spaSub }, opt || {}));
      } else if (!(opt && opt.fromHistory) && typeof cmsRecordSpaHistory_ === "function") {
        cmsRecordSpaHistory_(opt && opt.replaceHistory ? "replace" : "push", { ws: "weeklytest", sub: spaSub });
      }
      window.ensureWeeklyTestModuleMounted_(function() {
        if (STATE.workspace !== "weeklytest") return;
        if (kind === "mscan") {
          if (typeof openWeeklyTestMobileScan === "function") openWeeklyTestMobileScan(examId || "", clsKey || "");
        } else {
          if (typeof exitWtMobilePocketMode_ === "function" && typeof WT_STATE !== "undefined" && WT_STATE.mobileScanMode) {
            exitWtMobilePocketMode_(true);
          }
          if (typeof openWeeklyTestSection === "function") openWeeklyTestSection(targetSec);
        }
        if (typeof ensureWeeklyTestLoaded === "function") ensureWeeklyTestLoaded("qlBtn_weeklytest");
      });
    };

    let __NP_LD__ = false;
    const __NP_W__ = [];
    window.ensureNaesinPrepModuleMounted_ = function(cb) {
      if (typeof ensureNaesinPrepLoaded === "function") { if (cb) cb(); return; }
      if (cb) __NP_W__.push(cb);
      if (__NP_LD__) return;
      __NP_LD__ = true;
      const mount_ = function(raw) {
        const s1 = raw.indexOf("<" + "style>"), s2 = raw.indexOf("</" + "style>", s1), j1 = raw.indexOf("<" + "script>", s2), j2 = raw.lastIndexOf("</" + "script>");
        if (s1 < 0 || s2 < 0 || j1 < 0 || j2 < 0) return false;
        const st = document.createElement("style"); st.textContent = raw.slice(s1 + 7, s2); document.head.appendChild(st);
        const host = document.getElementById("npLazyMountHost") || document.body; host.innerHTML = raw.slice(s2 + 8, j1);
        const sc = document.createElement("script"); sc.textContent = raw.slice(j1 + 8, j2); document.body.appendChild(sc);
        return typeof ensureNaesinPrepLoaded === "function";
      };
      const done_ = function(ok) {
        __NP_LD__ = false;
        const w = document.getElementById("naesinPrepWorkspaceWrap");
        if (ok && w) {
          if (STATE.workspace === "naesinprep") { w.classList.add("active"); w.style.display = ""; }
          else { w.classList.remove("active"); w.style.display = "none"; }
        }
        __NP_W__.splice(0).forEach(function(fn) { if (ok) try { fn(); } catch (e) {} });
      };
      const npVer = (PORTAL_PARTIAL_VERS && PORTAL_PARTIAL_VERS.NaesinPrepView) || "NP_20261130_V20";
      const k = "np_html_" + npVer;
      window.cmsIdbGet_(k).then(function(c) {
        if (c && c.length > 8000 && mount_(c)) { done_(true); return; }
        google.script.run.withSuccessHandler(async function(res) {
          const raw = res && res.success ? (res.html ? String(res.html) : (res.htmlGzB64 ? await cmsUnpackGzipTextB64_(res.htmlGzB64) : "")) : "";
          if (raw && mount_(raw)) { window.cmsIdbSet_(k, raw); done_(true); } else done_(false);
        }).withFailureHandler(function() { done_(false); }).getPortalDeferredPartial("NaesinPrepView");
      });
    };

    let __NO_LD__ = false;
    const __NO_W__ = [];
    window.ensureNaesinOmrModuleMounted_ = function(cb) {
      if (typeof ensureNaesinOmrLoaded === "function") { if (cb) cb(); return; }
      if (cb) __NO_W__.push(cb);
      if (__NO_LD__) return;
      __NO_LD__ = true;
      let noHudTimer_ = setTimeout(function() {
        if (!__NO_LD__) return;
        const preWrap = document.getElementById("naesinOmrWorkspaceWrap");
        if (preWrap && !preWrap.innerHTML.trim() && typeof cmsBuildInlineHudHtml === "function") {
          preWrap.innerHTML = cmsBuildInlineHudHtml("CMS내신교재 채점 · OMR 스튜디오 불러오는 중...", "연결 중", 1500);
        }
      }, 180);
      const mount_ = function(raw) {
        clearTimeout(noHudTimer_);
        const s1 = raw.indexOf("<" + "style>"), s2 = raw.indexOf("</" + "style>", s1), j1 = raw.indexOf("<" + "script>", s2), j2 = raw.lastIndexOf("</" + "script>");
        if (s1 < 0 || s2 < 0 || j1 < 0 || j2 < 0) return false;
        const st = document.createElement("style"); st.textContent = raw.slice(s1 + 7, s2); document.head.appendChild(st);
        const host = document.getElementById("noLazyMountHost") || document.body; host.innerHTML = raw.slice(s2 + 8, j1);
        const sc = document.createElement("script"); sc.textContent = raw.slice(j1 + 8, j2); document.body.appendChild(sc);
        return typeof ensureNaesinOmrLoaded === "function";
      };
      const done_ = function(ok) {
        clearTimeout(noHudTimer_);
        __NO_LD__ = false;
        const w = document.getElementById("naesinOmrWorkspaceWrap");
        if (ok && w) {
          if (STATE.workspace === "naesinomr" || STATE.workspace === "naesin_today") { w.classList.add("active"); w.style.display = ""; }
          else { w.classList.remove("active"); w.style.display = "none"; }
        }
        __NO_W__.splice(0).forEach(function(fn) { if (ok) try { fn(); } catch (e) {} });
      };
      const noVer = (PORTAL_PARTIAL_VERS && PORTAL_PARTIAL_VERS.NaesinOmrView) || "NO_20261201_V43";
      const k = "no_html_" + noVer;
      window.cmsIdbGet_(k).then(function(c) {
        if (c && c.length > 8000 && mount_(c)) { done_(true); return; }
        google.script.run.withSuccessHandler(async function(res) {
          const raw = res && res.success ? (res.html ? String(res.html) : (res.htmlGzB64 ? await cmsUnpackGzipTextB64_(res.htmlGzB64) : "")) : "";
          if (raw && mount_(raw)) { window.cmsIdbSet_(k, raw); done_(true); } else done_(false);
        }).withFailureHandler(function() { done_(false); }).getPortalDeferredPartial("NaesinOmrView");
      });
    };
    const SNAP_STORAGE_KEY = "CMS_PORTAL_SNAP_V5";
    const INITIAL_PORTAL_MODE = (document.body && document.body.getAttribute ? document.body.getAttribute("data-initial-mode") : "") || "";
    const INITIAL_STUDENT_READONLY = (document.body && document.body.getAttribute ? document.body.getAttribute("data-initial-student") : "") === "1";
    const INITIAL_STUDENT_ERP = (document.body && document.body.getAttribute ? document.body.getAttribute("data-initial-erp") : "") || "";
    const INITIAL_STUDENT_NAME = (document.body && document.body.getAttribute ? document.body.getAttribute("data-initial-name") : "") || "";
    const INITIAL_WT_EXAM_ID = (document.body && document.body.getAttribute ? document.body.getAttribute("data-initial-wt-exam") : "") || "";
    const INITIAL_WT_CLASS_KEY = (document.body && document.body.getAttribute ? document.body.getAttribute("data-initial-wt-cls") : "") || "";
    const PARENT_HUB_BASE_URL = "https://script.google.com/macros/s/AKfycbwAl0BI3gBhr85Na-zaixCsEBhP2Xyb_rQNeVMMNls-0zTc-4mMQjRTI5Lm--I4rdd0/exec";
    const PARENT_HUB_EMBED_URL = window.__CMS_STANDALONE_V2__
      ? "./ext/math/hub.html?mode=hub&inportal=1"
      : (PARENT_HUB_BASE_URL + "?mode=hub&inportal=1");
    let PARENT_HUB_SOURCE_WIN = null;
    let PARENT_HUB_PREVIEW_STU = { erpId: "", name: "" };
    const IS_TOUCH_DEVICE = ("ontouchstart" in window) || (navigator.maxTouchPoints > 0) || /iPad|iPhone|Android|Surface Duo/i.test(navigator.userAgent);

    // =========================================================================
    // 실시간 기기 폼팩터 · 폴더블(서피스 듀오 펼침/접힘 · 갤럭시 폴드 · 스마트폰 · PC) 자동 감지 엔진
    // =========================================================================
    window.CMS_POSTURE = { mode: "desktop", dualHinge: false, vw: 1280, vh: 800, hingeGap: 22 };

    function evaluateCmsDevicePosture_(silent) {
      const vv = window.visualViewport;
      const vw = Math.round((vv && vv.width) || window.innerWidth || document.documentElement.clientWidth || 1280);
      const vh = Math.round((vv && vv.height) || window.innerHeight || document.documentElement.clientHeight || 800);
      const mm = function(q) { try { return window.matchMedia ? window.matchMedia(q).matches : false; } catch (_) { return false; } };

      const hasHorizSegs = mm("(horizontal-viewport-segments: 2)") || mm("(screen-spanning: single-fold-vertical)") ||
        Boolean(vv && Array.isArray(vv.segments) && vv.segments.length >= 2 && vv.segments[1] && vv.segments[1].left > vv.segments[0].left);
      const isCoarseOnly = mm("(pointer: coarse)") && !mm("(hover: hover) and (pointer: fine)");
      const isMobileOrFoldUA = /Surface Duo|Android|iPhone|iPad|iPod|SM-F9|Fold|Pixel Fold/i.test(navigator.userAgent || "");
      const isTouchPrimary = isCoarseOnly || isMobileOrFoldUA || (navigator.maxTouchPoints >= 2 && vw <= 1180);

      let hingeGap = 22;
      if (vv && Array.isArray(vv.segments) && vv.segments.length >= 2 && vv.segments[1].left > vv.segments[0].left) {
        const physicalGap = Math.max(0, vv.segments[1].left - (vv.segments[0].left + vv.segments[0].width));
        hingeGap = Math.max(20, Math.min(64, physicalGap + 18));
      }

      let mode = "desktop";
      if (hasHorizSegs) {
        mode = "unfolded";
      } else if (vw <= 640 || (isTouchPrimary && vw <= 820 && vh <= 460)) {
        mode = "folded";
      } else if (vw <= 1180 && (isTouchPrimary || vw <= 980)) {
        mode = "unfolded";
      } else {
        mode = "desktop";
      }

      const prevMode = window.CMS_POSTURE.mode;
      const prevHinge = window.CMS_POSTURE.dualHinge;
      window.CMS_POSTURE = { mode: mode, dualHinge: hasHorizSegs, vw: vw, vh: vh, hingeGap: hingeGap };

      const root = document.documentElement;
      if (root) {
        root.setAttribute("data-posture", mode);
        root.setAttribute("data-dual-hinge", hasHorizSegs ? "1" : "0");
        root.style.setProperty("--cms-hinge-gap", hingeGap + "px");
      }

      if (!silent && (prevMode !== mode || prevHinge !== hasHorizSegs)) {
        if (typeof window.onCmsPostureChanged === "function") {
          window.onCmsPostureChanged(mode, window.CMS_POSTURE);
        }
      }
      return window.CMS_POSTURE;
    }

    evaluateCmsDevicePosture_(true);
    (function bindCmsPostureListeners_() {
      let rafId = 0;
      const scheduleEval_ = function() {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(function() {
          rafId = 0;
          evaluateCmsDevicePosture_(false);
        });
      };
      window.addEventListener("resize", scheduleEval_, { passive: true });
      window.addEventListener("orientationchange", function() { setTimeout(scheduleEval_, 80); }, { passive: true });
      if (window.visualViewport && window.visualViewport.addEventListener) {
        window.visualViewport.addEventListener("resize", scheduleEval_, { passive: true });
      }
      if (window.matchMedia) {
        ["(horizontal-viewport-segments: 2)", "(screen-spanning: single-fold-vertical)"].forEach(function(q) {
          try {
            const mql = window.matchMedia(q);
            if (mql && mql.addEventListener) mql.addEventListener("change", scheduleEval_);
          } catch (_) {}
        });
      }
    })();
    function cmsSafeLsGet_(k, fb) {
      try {
        const v = localStorage.getItem(k);
        return (v !== null && v !== undefined) ? v : (fb !== undefined ? fb : "");
      } catch (_) {
        return fb !== undefined ? fb : "";
      }
    }
    let PORTAL = null;
    let PREWARM_STARTED = false;
    let STATE = {
      workspace: "portal",
      validLinks: [],
      frameLoaded: {},
      // 기본값은 원본 구글 시트 전체 기능(행·열 고정, 툴바, 메뉴바 100% 동일)을 그대로 쓰는 'full' 모드로 설정
      sheetMode: cmsSafeLsGet_("CMS_SHEET_RENDER_MODE_V2", "full") || "full",
      view: "daily",
      selectedDate: "",
      selectedWeek: "",
      _userPickedDate: false,
      _userPickedWeek: false,
      weeklyGroup: "ALL",
      weeklyLayout: cmsSafeLsGet_("CMS_MIN_WK_LAYOUT", "board_track") || "board_track",
      calYear: 2026,
      calMonth: 11,
      teacher: cmsSafeLsGet_("CMS_MIN_TEACHER", ""),
      focus: cmsSafeLsGet_("CMS_MIN_FOCUS", "") === "true",
      query: "",
      meetingTab: "ALL",
      admissionYear: "",
      admissionOpenByCat: {},
      admissionShowAll: false,
      refDrawer: "",
      showUpcomingExams: false,
      expandedNotices: {},
      expandAllNotices: false,
      qrTarget: "portal",
      qrIncludeTeacher: true,
      theme: INITIAL_STUDENT_READONLY ? "light" : (cmsSafeLsGet_("CMS_MIN_THEME", "light") || "light"),
      textScale: (function() {
        try {
          const v = parseFloat(localStorage.getItem("CMS_TEXT_SCALE_V1") || "1");
          return (isFinite(v) && v >= 0.85 && v <= 1.5) ? v : 1;
        } catch (_) { return 1; }
      })()
    };

    function getCmsTextScalePresets_() {
      return [
        { v: 0.92, lbl: "작게",    pct: "92%" },
        { v: 1.0,  lbl: "보통",    pct: "100%" },
        { v: 1.1,  lbl: "약간크게", pct: "110%" },
        { v: 1.2,  lbl: "크게",    pct: "120%" },
        { v: 1.3,  lbl: "최대",    pct: "130%" }
      ];
    }

    applyTheme(STATE.theme);
    applyTextScale(STATE.textScale, true);

    window.addEventListener("DOMContentLoaded", function() {
      if (INITIAL_STUDENT_READONLY && document.body && document.body.classList) {
        document.body.classList.add("st-student-readonly");
        try {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage({ type: "CMS_STUTT_BOOTED" }, "*");
          }
        } catch (e) {}
      }
      if (INITIAL_STUDENT_ERP && typeof ST_STATE !== "undefined") {
        ST_STATE.urlLockedErp = INITIAL_STUDENT_ERP;
        ST_STATE.selectedKey = "ID:" + INITIAL_STUDENT_ERP;
      }
      if (INITIAL_STUDENT_NAME && typeof ST_STATE !== "undefined") {
        ST_STATE.urlLockedName = INITIAL_STUDENT_NAME;
      }
      cmsEnsureHudTicker_();
      cmsInitMobileExperience_();
      if (typeof cmsRecordSpaHistory_ === "function") cmsRecordSpaHistory_("init");

      window.applyInitialPortalMode_ = function() {
        if (!INITIAL_PORTAL_MODE) return;
        const initOpt = { replaceHistory: true };
        if (INITIAL_PORTAL_MODE === "naesin" || INITIAL_PORTAL_MODE === "naesin_admin") {
          switchGlobalWorkspace("naesin", initOpt);
          if (INITIAL_PORTAL_MODE === "naesin_admin" && typeof requestNaesinAdminMode === "function") {
            setTimeout(function() { requestNaesinAdminMode(true); }, 60);
          }
        } else if (INITIAL_PORTAL_MODE === "gatt") {
          switchGlobalWorkspace("gatt", initOpt);
        } else if (INITIAL_PORTAL_MODE === "matt") {
          switchGlobalWorkspace("matt", initOpt);
        } else if (INITIAL_PORTAL_MODE === "absence_board" || INITIAL_PORTAL_MODE === "absence") {
          switchGlobalWorkspace("absence_board", initOpt);
        } else if (INITIAL_PORTAL_MODE === "admission_board" || INITIAL_PORTAL_MODE === "admission_pred") {
          switchGlobalWorkspace("admission_board", initOpt);
        } else if (INITIAL_PORTAL_MODE === "admission_docs" || INITIAL_PORTAL_MODE === "admission_essay") {
          switchGlobalWorkspace("admission_docs", initOpt);
        } else if (INITIAL_PORTAL_MODE === "mmock") {
          switchGlobalWorkspace("mmock", initOpt);
        } else if (INITIAL_PORTAL_MODE === "schoolvac" || INITIAL_PORTAL_MODE === "vacation") {
          switchGlobalWorkspace("schoolvac", initOpt);
        } else if (INITIAL_PORTAL_MODE === "naesin_today" || INITIAL_PORTAL_MODE === "naesin_att") {
          openNaesinOmrEntry("today", "", initOpt);
        } else if (INITIAL_PORTAL_MODE === "naesinprep") {
          switchGlobalWorkspace("naesinprep", initOpt);
        } else if (INITIAL_PORTAL_MODE === "naesinomr") {
          openNaesinOmrEntry("omr", "", initOpt);
        } else if (INITIAL_PORTAL_MODE === "stutt") {
          switchGlobalWorkspace("stutt", initOpt);
        } else if (INITIAL_PORTAL_MODE === "weeklytest" || INITIAL_PORTAL_MODE === "wt_exam") {
          openWeeklyTestEntry("exam", "", "", initOpt);
        } else if (INITIAL_PORTAL_MODE === "wt_bank") {
          openWeeklyTestEntry("bank", "", "", initOpt);
        } else if (INITIAL_PORTAL_MODE === "mscan") {
          openWeeklyTestEntry("mscan", INITIAL_WT_EXAM_ID, INITIAL_WT_CLASS_KEY, initOpt);
        } else if (INITIAL_PORTAL_MODE === "parenthub" || INITIAL_PORTAL_MODE === "parent_hub") {
          switchGlobalWorkspace("parenthub", initOpt);
        } else if (INITIAL_PORTAL_MODE === "admin") {
          setTimeout(function() {
            if (typeof CMS_SPA_HIST !== "undefined") CMS_SPA_HIST.forceReplaceOnce = true;
            if (typeof openInAppPortalAdmin === "function") openInAppPortalAdmin(true);
          }, 60);
        }
      };

      const finishBootInit_ = function() {
        applyPortalAuthToUI_();
        fetchData(false);
        const needV2LoginFirst = Boolean(
          window.__CMS_STANDALONE_V2__ &&
          !localStorage.getItem("CMS_V2_TOKEN_V1") &&
          typeof isPortalLoginBypassed_ === "function" &&
          !isPortalLoginBypassed_()
        );
        if (needV2LoginFirst && INITIAL_PORTAL_MODE) {
          window.__CMS_V2_DEFER_INIT_MODE__ = true;
        } else {
          window.applyInitialPortalMode_();
        }
        syncUrlParameters();
        if (typeof cmsRecordSpaHistory_ === "function") cmsRecordSpaHistory_("replace");
        cmsScheduleSmartIdlePrefetch_();
        setTimeout(function() { hidePortalLoader_(true); }, 8000);
      };

      // Gzip+Base64 초경량 SSR 페이로드 병렬 복원 (~4ms 내 메모리 즉시 탑재 · 추가 네트워크 왕복 0회)
      const ssrRaw = window.__SSR_BOOT__;
      window.__SSR_BOOT_STALE__ = Boolean(ssrRaw && ssrRaw.portalStale);
      window.__SSR_BOOT_DIGEST__ = (ssrRaw && ssrRaw.portalDigest) || "";
      if (ssrRaw && (ssrRaw.portalGz || ssrRaw.gattGz || ssrRaw.naesinGz || ssrRaw.stuttGz || ssrRaw.mattGz || ssrRaw.naesinMGz) && typeof DecompressionStream !== "undefined") {
        Promise.all([
          cmsUnpackGzipB64_(ssrRaw.portalGz),
          cmsUnpackGzipB64_(ssrRaw.gattGz),
          cmsUnpackGzipB64_(ssrRaw.naesinGz),
          cmsUnpackGzipB64_(ssrRaw.stuttGz),
          cmsUnpackGzipB64_(ssrRaw.mattGz),
          cmsUnpackGzipB64_(ssrRaw.naesinMGz)
        ]).then(function(arr) {
          if (arr[0] && arr[0].success) {
            window.__SSR_BOOT__.portal = arr[0];
          }
          if (arr[1] && arr[1].success && !GATT) {
            GATT = arr[1];
            if (!Array.isArray(GATT.studyHalls)) { GATT.studyHalls = []; GATT.partialBoot = true; }
            if (!GATT.roster) GATT.roster = { gid: 0, items: [] };
          }
          if (arr[2] && arr[2].success && !NAESIN) {
            NAESIN = arr[2];
          }
          if (arr[3] && arr[3].success && !STUTT_META) {
            STUTT_META = arr[3];
          }
          if (arr[4] && arr[4].success && !window.MATT) {
            window.MATT = arr[4];
          }
          if (arr[5] && arr[5].success && !window.MA_NAESIN_M) {
            window.MA_NAESIN_M = arr[5];
          }
          finishBootInit_();
        }).catch(function() {
          finishBootInit_();
        });
      } else {
        if (ssrRaw) {
          if (ssrRaw.gatt && !GATT) {
            GATT = ssrRaw.gatt;
            if (!Array.isArray(GATT.studyHalls)) { GATT.studyHalls = []; GATT.partialBoot = true; }
            if (!GATT.roster) GATT.roster = { gid: 0, items: [] };
          }
          if (ssrRaw.naesin && !NAESIN) NAESIN = ssrRaw.naesin;
          if (ssrRaw.stutt && !STUTT_META) STUTT_META = ssrRaw.stutt;
        }
        finishBootInit_();
      }
      initClock();
      try {
        if (localStorage.getItem("CMS_SIDEBAR_COLLAPSED_V1") === "1" && document.body && document.body.classList) {
          document.body.classList.add("cms-sb-collapsed");
        }
      } catch (_) {}
      document.addEventListener("click", function() {
        const lp = document.getElementById("linksPopover");
        if (lp) lp.classList.remove("open");
        const fp = document.getElementById("cmsFolderPopWrap");
        if (fp) fp.classList.remove("open");
        const bp = document.getElementById("cmsBridgePopWrap");
        if (bp) bp.classList.remove("open");
        const gaMenu = document.getElementById("gaMoreMenu");
        if (gaMenu) gaMenu.classList.remove("open");
        if (typeof closeStSuggestMenu === "function") closeStSuggestMenu();
        if (typeof closeStMoreMenu === "function") closeStMoreMenu();
      });
      if (!INITIAL_STUDENT_READONLY && typeof initCmsBridgeRelay_ === "function") {
        initCmsBridgeRelay_();
      }
      document.addEventListener("keydown", function(ev) {
        if ((ev.metaKey || ev.ctrlKey) && (ev.key === "k" || ev.key === "K")) {
          if (!INITIAL_STUDENT_READONLY) {
            ev.preventDefault();
            toggleCmsCmdPalette();
            return;
          }
        }
        if ((ev.metaKey || ev.ctrlKey) && (ev.key === "j" || ev.key === "J")) {
          if (!INITIAL_STUDENT_READONLY && typeof toggleAiChatDrawer === "function") {
            ev.preventDefault();
            toggleAiChatDrawer();
            return;
          }
        }
        if (ev.key === "Escape" && !INITIAL_STUDENT_READONLY && typeof closeAiChatDrawer === "function") {
          const dr = document.getElementById("cmsAiChatDrawer");
          if (dr && dr.classList.contains("open")) {
            closeAiChatDrawer();
            return;
          }
        }
        if ((ev.metaKey || ev.ctrlKey) && (ev.key === "b" || ev.key === "B")) {
          const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
          if (tag !== "input" && tag !== "textarea" && !ev.target.isContentEditable && !INITIAL_STUDENT_READONLY) {
            ev.preventDefault();
            toggleCmsSidebarCollapsed();
            return;
          }
        }
        if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && (ev.key === "z" || ev.key === "Z" || ev.key === "y" || ev.key === "Y")) {
          const tgt = ev.target;
          const tag = tgt && tgt.tagName ? tgt.tagName.toLowerCase() : "";
          const inpType = tag === "input" ? String(tgt.type || "text").toLowerCase() : "";
          const isTextInput = (tag === "textarea") ||
            (tgt && tgt.isContentEditable) ||
            (tag === "input" && ["text", "search", "password", "number", "email", "url", "tel"].indexOf(inpType) !== -1);
          if (!isTextInput && !INITIAL_STUDENT_READONLY && window.CMS_UNDO) {
            const isRedo = (ev.key === "y" || ev.key === "Y") || (ev.shiftKey && (ev.key === "z" || ev.key === "Z"));
            if (isRedo) {
              if (window.CMS_UNDO.canRedo()) {
                ev.preventDefault();
                window.CMS_UNDO.redo();
                return;
              }
            } else {
              if (window.CMS_UNDO.canUndo()) {
                ev.preventDefault();
                window.CMS_UNDO.undo();
                return;
              }
            }
          }
        }
        if (ev.key === "Escape") {
          closeCmsCmdPalette();
          closeCmsMobileSidebar();
          closeQrAccessModal();
          if (typeof closeNaesinDrawer === "function") closeNaesinDrawer();
          if (typeof closeNaesinAdminPinModal === "function") closeNaesinAdminPinModal();
          if (typeof paCloseSmartPicker === "function") paCloseSmartPicker();
          if (typeof closeGaSmsModal === "function") closeGaSmsModal();
          if (typeof closeGaAddDateModal === "function") closeGaAddDateModal();
          if (typeof closeGaAdminDrawer === "function") closeGaAdminDrawer();
          if (typeof closeWtMutateModal === "function") closeWtMutateModal();
          if (typeof closeStSuggestMenu === "function") closeStSuggestMenu();
          if (typeof closeStMoreMenu === "function") closeStMoreMenu();
        }
      });
    });

    function syncUrlParameters() {
      if (INITIAL_STUDENT_READONLY) return;
      if (typeof google !== "undefined" && google.script && google.script.url && typeof google.script.url.getLocation === "function") {
        google.script.url.getLocation(function(loc) {
          if (!loc || !loc.parameter) return;
          const urlMode = String(loc.parameter.mode || "").trim().toLowerCase();
          const urlErp = String(loc.parameter.erp || "").trim();
          const urlName = String(loc.parameter.name || "").trim();
          const urlStudentOnly = String(loc.parameter.student || "").trim() === "1";
          if (urlStudentOnly && document.body && document.body.classList) {
            document.body.classList.add("st-student-readonly");
          }
          if (urlErp && typeof ST_STATE !== "undefined") {
            ST_STATE.urlLockedErp = urlErp;
            ST_STATE.selectedKey = "ID:" + urlErp;
          }
          if (urlName && typeof ST_STATE !== "undefined") {
            ST_STATE.urlLockedName = urlName;
          }
          const urlOpt = { replaceHistory: true };
          if ((urlMode === "naesin" || urlMode === "naesin_admin") && STATE.workspace !== "naesin") {
            switchGlobalWorkspace("naesin", urlOpt);
          }
          if ((urlMode === "gatt" || urlMode === "g_attendance") && STATE.workspace !== "gatt") {
            switchGlobalWorkspace("gatt", urlOpt);
          }
          if ((urlMode === "matt" || urlMode === "m_attendance") && STATE.workspace !== "matt") {
            switchGlobalWorkspace("matt", urlOpt);
          }
          if ((urlMode === "absence_board" || urlMode === "absence") && STATE.workspace !== "absence_board") {
            switchGlobalWorkspace("absence_board", urlOpt);
          }
          if ((urlMode === "admission_board" || urlMode === "admission_pred") && STATE.workspace !== "admission_board") {
            switchGlobalWorkspace("admission_board", urlOpt);
          }
          if ((urlMode === "admission_docs" || urlMode === "admission_essay") && STATE.workspace !== "admission_docs") {
            switchGlobalWorkspace("admission_docs", urlOpt);
          }
          if (urlMode === "mmock" && STATE.workspace !== "mmock") {
            switchGlobalWorkspace("mmock", urlOpt);
          }
          if ((urlMode === "parenthub" || urlMode === "parent_hub") && STATE.workspace !== "parenthub") {
            switchGlobalWorkspace("parenthub", urlOpt);
          }
          if ((urlMode === "weeklytest" || urlMode === "wt") && STATE.workspace !== "weeklytest") {
            switchGlobalWorkspace("weeklytest", urlOpt);
          }
          if ((urlMode === "stutt" || urlMode === "stu_tt" || urlMode === "student_tt" || urlErp) && STATE.workspace !== "stutt") {
            switchGlobalWorkspace("stutt", urlOpt);
          } else if (STATE.workspace === "stutt" && typeof renderStudentTimetableWorkspace === "function") {
            renderStudentTimetableWorkspace();
          }
          if (urlMode === "naesin_admin" && typeof requestNaesinAdminMode === "function") {
            requestNaesinAdminMode(true);
          }
          if ((urlMode === "admin" || urlMode === "manage") && STATE.workspace !== "portal_admin") {
            if (typeof CMS_SPA_HIST !== "undefined") CMS_SPA_HIST.forceReplaceOnce = true;
            if (typeof openInAppPortalAdmin === "function") openInAppPortalAdmin(true);
          }
          const urlTch = String(loc.parameter.teacher || "").trim();
          const curAuth = typeof getPortalAuthState === "function" ? getPortalAuthState() : null;
          if (urlTch && (!curAuth || !curAuth.loggedIn || curAuth.role === "admin")) {
            STATE.teacher = urlTch;
            localStorage.setItem("CMS_MIN_TEACHER", urlTch);
            if (PORTAL) {
              const tSel = document.getElementById("teacherSelect");
              if (tSel && (PORTAL.teachers || []).indexOf(urlTch) !== -1) {
                tSel.value = urlTch;
                syncTeacherUI();
                render();
              }
            }
          }
          if (String(loc.parameter.qr || "") === "1") {
            openQrAccessModal();
          }
        });
      }
    }

    function esc(s) {
      return String(s == null ? "" : s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    const CMS_TOAST_STATE = {
      hovered: false,
      stickyLoading: false,
      pendingMs: 0
    };

    function cmsToastScheduleHide_(ms) {
      const el = document.getElementById("toast");
      if (!el) return;
      clearTimeout(el._t);
      CMS_TOAST_STATE.pendingMs = ms || 0;
      if (!ms || ms <= 0) return;
      el._t = setTimeout(function() {
        if (CMS_TOAST_STATE.hovered) return;
        if (CMS_TOAST_STATE.stickyLoading) return;
        el.classList.remove("show");
      }, ms);
    }

    function cmsToastPauseHide_(paused) {
      CMS_TOAST_STATE.hovered = Boolean(paused);
      const el = document.getElementById("toast");
      if (!el) return;
      if (paused) {
        clearTimeout(el._t);
      } else if (!CMS_TOAST_STATE.stickyLoading && el.classList.contains("show")) {
        cmsToastScheduleHide_(Math.max(1800, Math.min(3200, CMS_TOAST_STATE.pendingMs || 2400)));
      }
    }

    function cmsTopProgressHide() {
      const el = document.getElementById("toast");
      CMS_TOAST_STATE.stickyLoading = false;
      CMS_TOAST_STATE.pendingMs = 0;
      if (!el) return;
      clearTimeout(el._t);
      el.classList.remove("show");
    }

    function cmsRenderTopToast_(msg, opts) {
      const el = document.getElementById("toast");
      if (!el) return;
      const text = String(msg || "").trim();
      if (!text) return;
      const o = opts || {};
      const iconEl = document.getElementById("toastIcon");
      const badgeEl = document.getElementById("toastBadge");
      const msgEl = document.getElementById("toastMsg");
      const pctEl = document.getElementById("toastPct");
      const undoBtnEl = document.getElementById("toastUndoBtn");
      const barFillEl = document.getElementById("toastBarFill");

      let tone = o.tone || "";
      if (!tone) {
        if (/^(⚠️|❌)|실패|오류/.test(text)) tone = "warn";
        else if (/(중\.\.\.|진행 중|변환 중|전송 중|수신 중|불러오는 중|준비 중|판독 중|채점 중|저장 중|연동 중|기록 중|동기화 중|^⏳)/.test(text) && !/완료|성공/.test(text)) tone = "loading";
        else if (/^(✓|✅|🎉)|완료|저장되었|반영되었|전송 완료|연동 완료|기록 완료/.test(text)) tone = "success";
        else tone = "info";
      }

      el.classList.remove("is-info", "is-success", "is-warn", "is-loading", "has-bar", "is-indeterminate");
      el.classList.add("is-" + tone);

      const cleanText = text.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\uFE0F]+\s*/gu, "");
      if (msgEl) msgEl.textContent = cleanText || text;
      else el.textContent = cleanText || text;

      const hasPct = typeof o.pct === "number" && !isNaN(o.pct);
      const clampedPct = hasPct ? Math.max(0, Math.min(100, Math.round(o.pct))) : null;

      if (iconEl) {
        if (tone === "loading") iconEl.innerHTML = CMS_HUD_RING_SVG;
        else if (tone === "success") iconEl.innerHTML = window.cmsIc_("check", 14);
        else if (tone === "warn") iconEl.innerHTML = window.cmsIc_("alert", 14);
        else iconEl.innerHTML = window.cmsIc_("info", 14);
      }
      if (badgeEl) {
        const badgeTxt = o.badge || (tone === "loading" ? cmsInferHudBadge_(text) : (tone === "success" ? "완료" : (tone === "warn" ? "확인" : "")));
        if (badgeTxt) {
          badgeEl.textContent = badgeTxt;
          badgeEl.style.display = "inline-flex";
        } else {
          badgeEl.style.display = "none";
        }
      }
      if (pctEl) {
        if (clampedPct !== null) {
          pctEl.textContent = clampedPct + "%";
          pctEl.style.display = "inline";
        } else {
          pctEl.style.display = "none";
        }
      }
      if (undoBtnEl) {
        const showUndo = Boolean(o.undoable) && tone !== "loading" && window.CMS_UNDO && window.CMS_UNDO.canUndo();
        undoBtnEl.style.display = showUndo ? "inline-flex" : "none";
      }
      if (barFillEl) {
        if (tone === "loading") {
          el.classList.add("has-bar");
          if (clampedPct !== null) {
            barFillEl.style.width = clampedPct + "%";
          } else {
            el.classList.add("is-indeterminate");
            barFillEl.style.width = "42%";
          }
        } else if (tone === "success" && o.showFullBar) {
          el.classList.add("has-bar");
          barFillEl.style.width = "100%";
        } else {
          barFillEl.style.width = "0%";
        }
      }

      el.classList.add("show");
      CMS_TOAST_STATE.stickyLoading = (tone === "loading");

      if (tone === "loading") {
        // 진행 중 알림은 사라지지 않고 유지 (최대 90초 안전 해제)
        clearTimeout(el._t);
        el._t = setTimeout(function() {
          if (CMS_TOAST_STATE.stickyLoading) {
            CMS_TOAST_STATE.stickyLoading = false;
            el.classList.remove("show");
          }
        }, 90000);
      } else {
        const autoMs = typeof o.durationMs === "number"
          ? o.durationMs
          : (tone === "warn" ? 6500 : (tone === "success" ? (text.length >= 28 ? 6000 : 4200) : (text.length >= 28 ? 4800 : 3400)));
        cmsToastScheduleHide_(autoMs);
      }
    }

    function cmsTopProgressStart(msg, badge, pct) {
      cmsRenderTopToast_(msg || "작업 진행 중...", {
        tone: "loading",
        badge: badge || cmsInferHudBadge_(msg),
        pct: typeof pct === "number" ? pct : 8
      });
    }

    function cmsTopProgressUpdate(msg, pct, badge) {
      cmsRenderTopToast_(msg || "작업 진행 중...", {
        tone: "loading",
        badge: badge || cmsInferHudBadge_(msg),
        pct: typeof pct === "number" ? pct : undefined
      });
    }

    function cmsTopProgressDone(msg, durationMs) {
      cmsRenderTopToast_(msg || "✓ 작업이 완료되었습니다!", {
        tone: "success",
        badge: "완료",
        pct: 100,
        showFullBar: true,
        durationMs: typeof durationMs === "number" ? durationMs : 6500
      });
    }

    function toast(msg, opts) {
      cmsRenderTopToast_(msg, opts);
    }

    // =========================================================================
    // 포털 전역 실행 취소 / 다시 실행 엔진 (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y)
    // - 내신 운영·엑셀 달력표·분반·교재·출석부 · G반 통합 출석부 · 내신 성적 등 전 메뉴 통합
    // =========================================================================
    window.CMS_UNDO = (function() {
      const MAX_STACK = 60;
      const undoStack = [];
      const redoStack = [];
      let replaying = false;
      const listeners = [];

      function syncUI() {
        const uBtn = document.getElementById("cmsGlobalUndoBtn");
        const rBtn = document.getElementById("cmsGlobalRedoBtn");
        const uCnt = document.getElementById("cmsGlobalUndoCnt");
        const topUndo = undoStack.length ? undoStack[undoStack.length - 1] : null;
        const topRedo = redoStack.length ? redoStack[redoStack.length - 1] : null;
        if (uBtn) {
          uBtn.disabled = !topUndo;
          uBtn.classList.toggle("has-items", Boolean(topUndo));
          uBtn.title = topUndo ? ("되돌리기: " + topUndo.label + " (Ctrl+Z)") : "되돌릴 기록이 없습니다 (Ctrl+Z)";
        }
        if (uCnt) {
          uCnt.textContent = String(undoStack.length);
          uCnt.style.display = undoStack.length ? "inline-flex" : "none";
        }
        if (rBtn) {
          rBtn.disabled = !topRedo;
          rBtn.classList.toggle("has-items", Boolean(topRedo));
          rBtn.title = topRedo ? ("다시 실행: " + topRedo.label + " (Ctrl+Shift+Z)") : "다시 실행할 기록이 없습니다 (Ctrl+Shift+Z)";
        }
        listeners.forEach(function(fn) {
          try { fn({ undoCount: undoStack.length, redoCount: redoStack.length, topUndo: topUndo, topRedo: topRedo }); } catch (_) {}
        });
      }

      return {
        isReplaying: function() { return replaying; },
        canUndo: function() { return undoStack.length > 0; },
        canRedo: function() { return redoStack.length > 0; },
        peekUndo: function() { return undoStack.length ? undoStack[undoStack.length - 1] : null; },
        peekRedo: function() { return redoStack.length ? redoStack[redoStack.length - 1] : null; },
        onChange: function(fn) { if (typeof fn === "function") listeners.push(fn); },
        push: function(cmd) {
          if (replaying || !cmd || typeof cmd.undo !== "function" || typeof cmd.redo !== "function") return;
          undoStack.push({
            scope: String(cmd.scope || "portal"),
            label: String(cmd.label || "작업"),
            undo: cmd.undo,
            redo: cmd.redo,
            at: Date.now()
          });
          if (undoStack.length > MAX_STACK) undoStack.shift();
          redoStack.length = 0;
          syncUI();
        },
        undo: function() {
          if (replaying) return false;
          if (!undoStack.length) {
            toast("되돌릴 최근 작업이 없습니다");
            return false;
          }
          const cmd = undoStack.pop();
          replaying = true;
          try {
            cmd.undo();
            redoStack.push(cmd);
          } catch (err) {
            toast("⚠️ 되돌리기 중 오류: " + (err && err.message ? err.message : String(err)), { tone: "warn" });
          } finally {
            replaying = false;
            syncUI();
          }
          toast("↩ 되돌림: " + cmd.label + " (Ctrl+Shift+Z로 다시 실행)", { tone: "info", durationMs: 3600 });
          return true;
        },
        redo: function() {
          if (replaying) return false;
          if (!redoStack.length) {
            toast("다시 실행할 작업이 없습니다");
            return false;
          }
          const cmd = redoStack.pop();
          replaying = true;
          try {
            cmd.redo();
            undoStack.push(cmd);
          } catch (err) {
            toast("⚠️ 다시 실행 중 오류: " + (err && err.message ? err.message : String(err)), { tone: "warn" });
          } finally {
            replaying = false;
            syncUI();
          }
          toast("↪ 다시 실행: " + cmd.label, { tone: "info", durationMs: 3000 });
          return true;
        },
        clear: function() {
          undoStack.length = 0;
          redoStack.length = 0;
          syncUI();
        },
        syncUI: syncUI
      };
    })();

    const CMS_HUD_RING_SVG =
      '<svg class="cms-hud-ring" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="9" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" stroke-dasharray="22 57" stroke-dashoffset="0"/>' +
        '<circle cx="12" cy="12" r="9" stroke="#06b6d4" stroke-width="3" stroke-linecap="round" stroke-dasharray="10 57" stroke-dashoffset="-14"/>' +
        '<circle cx="12" cy="12" r="9" stroke="#10b981" stroke-width="3" stroke-linecap="round" stroke-dasharray="19 57" stroke-dashoffset="-20"/>' +
      '</svg>';

    function cmsInferHudBadge_(msg) {
      const s = String(msg || "");
      if (/저장|등록|반영|생성|제외|삭제|업데이트/.test(s)) return "저장 중";
      if (/분석|피벗|시뮬레이터|계산|집계|대조/.test(s)) return "분석 중";
      if (/인증|로그인|잠금|암호|비밀번호/.test(s)) return "인증 중";
      if (/동기화|새로고침|최신/.test(s)) return "동기화 중";
      if (/연결|초기화|준비/.test(s)) return "연결 중";
      return "불러오는 중";
    }

    function cmsStageLabelFromPct_(pct, msg) {
      const n = Math.round(Number(pct) || 0);
      const s = String(msg || "");
      if (n >= 100) return "완료";
      if (n >= 84) return "거의 완료";
      if (n >= 52) {
        if (/분석|피벗|계산|집계|대조/.test(s)) return "지표 계산";
        if (/저장|등록|반영|생성/.test(s)) return "시트 반영";
        return "화면 구성";
      }
      if (n >= 18) {
        if (/저장|등록|반영|생성/.test(s)) return "데이터 전송";
        return "데이터 수신";
      }
      return "연결 준비";
    }

    function cmsComputeHudPct_(elapsedMs, expectedMs) {
      const exp = Math.max(400, Number(expectedMs) || 1400);
      if (elapsedMs <= 0) return 4;
      if (elapsedMs <= exp) {
        const u = elapsedMs / exp;
        return 4 + 72 * (1.35 * u - 0.35 * u * u);
      }
      const over = elapsedMs - exp;
      return 76 + 18 * (1 - Math.exp(-over / 3200));
    }

    function cmsApplyHudBoxPct_(box, pctVal, instantReset) {
      if (!box || !box.querySelector) return;
      const clamped = Math.max(0, Math.min(100, Math.round(pctVal)));
      box._hudPct = clamped;
      const titleEl = box.querySelector('[data-hud-role="title"]');
      const stageEl = box.querySelector('[data-hud-role="stage"]');
      const pctEl = box.querySelector('[data-hud-role="pct"]');
      const fillEl = box.querySelector('[data-hud-role="fill"]');
      const msg = titleEl ? (titleEl.textContent || "") : "";
      if (stageEl) stageEl.textContent = cmsStageLabelFromPct_(clamped, msg);
      if (pctEl) pctEl.textContent = clamped + "%";
      if (fillEl && fillEl.style) {
        if (instantReset) {
          fillEl.style.transition = "none";
          fillEl.style.width = clamped + "%";
          void fillEl.offsetWidth;
          fillEl.style.transition = "width 0.08s linear";
        } else {
          fillEl.style.width = clamped + "%";
        }
      }
    }

    let CMS_HUD_BOX_TICKER = null;

    function cmsIsHudBoxActive_(box) {
      if (!box) return false;
      if (box._hudClosing) return false;
      if (box.classList) {
        if (box.classList.contains("is-hidden") || box.classList.contains("hidden")) return false;
        if (box.id === "extLoadingOverlay" && !box.classList.contains("show")) return false;
      }
      if (box.style && box.style.display === "none") return false;
      return true;
    }

    function cmsTickHudBoxes_() {
      let anyActive = false;
      if (document && typeof document.querySelectorAll === "function") {
        const boxes = document.querySelectorAll("[data-cms-hud-box]");
        const now = Date.now();
        for (let i = 0; i < boxes.length; i++) {
          const box = boxes[i];
          if (!cmsIsHudBoxActive_(box)) continue;
          anyActive = true;
          if (!box._hudStart) box._hudStart = now;
          const exp = Number(box.getAttribute && box.getAttribute("data-hud-exp")) || 1450;
          const target = cmsComputeHudPct_(now - box._hudStart, exp);
          const next = Math.max(box._hudPct || 4, Math.min(94, Math.round(target)));
          cmsApplyHudBoxPct_(box, next, false);
        }
      }
      if (CMS_BTN_LOADER_STATE.activeToken && !CMS_BTN_LOADER_STATE.closing) {
        anyActive = true;
        const elapsed = Date.now() - (CMS_BTN_LOADER_STATE.startedAt || Date.now());
        const target = cmsComputeHudPct_(elapsed, CMS_BTN_LOADER_STATE.expectedMs || 1150);
        const next = Math.max(CMS_BTN_LOADER_STATE.pct || 4, Math.min(94, Math.round(target)));
        cmsApplyBtnLoaderVisual_(next, false);
      }
      if (!anyActive && CMS_HUD_BOX_TICKER) {
        clearInterval(CMS_HUD_BOX_TICKER);
        CMS_HUD_BOX_TICKER = null;
      }
    }

    function cmsEnsureHudTicker_() {
      if (CMS_HUD_BOX_TICKER) return;
      cmsTickHudBoxes_();
      CMS_HUD_BOX_TICKER = setInterval(cmsTickHudBoxes_, 50);
    }

    function cmsStartHudBox(boxOrId, msg, expectedMs, badgeOverride) {
      const box = typeof boxOrId === "string" ? document.getElementById(boxOrId) : boxOrId;
      if (!box) return;
      if (box._hudHideTimer) {
        clearTimeout(box._hudHideTimer);
        box._hudHideTimer = null;
      }
      box._hudClosing = false;
      box._hudStart = Date.now();
      box._hudPct = 4;
      if (expectedMs && box.setAttribute) box.setAttribute("data-hud-exp", String(expectedMs));
      if (box.querySelector) {
        const titleEl = box.querySelector('[data-hud-role="title"]');
        const badgeEl = box.querySelector('[data-hud-role="badge"]');
        if (titleEl && msg) titleEl.textContent = msg;
        if (badgeEl) badgeEl.textContent = badgeOverride || cmsInferHudBadge_(msg || (titleEl ? titleEl.textContent : ""));
      }
      cmsApplyHudBoxPct_(box, 4, true);
      cmsEnsureHudTicker_();
    }

    function cmsFinishHudBox(boxOrId, onHiddenFn, instant) {
      const box = typeof boxOrId === "string" ? document.getElementById(boxOrId) : boxOrId;
      if (!box) {
        if (typeof onHiddenFn === "function") onHiddenFn();
        return;
      }
      if (box._hudHideTimer) {
        clearTimeout(box._hudHideTimer);
        box._hudHideTimer = null;
      }
      if (instant) {
        box._hudClosing = false;
        if (typeof onHiddenFn === "function") onHiddenFn();
        return;
      }
      box._hudClosing = true;
      cmsApplyHudBoxPct_(box, 100, false);
      box._hudHideTimer = setTimeout(function() {
        box._hudHideTimer = null;
        box._hudClosing = false;
        if (typeof onHiddenFn === "function") onHiddenFn();
      }, 115);
    }

    function cmsBuildInlineHudHtml(msg, badgeOverride, expectedMs) {
      const text = msg || "데이터를 불러오는 중입니다...";
      const badge = badgeOverride || cmsInferHudBadge_(text);
      const exp = Math.max(500, Number(expectedMs) || 1450);
      setTimeout(cmsEnsureHudTicker_, 20);
      return '<div class="cms-hud-inline-wrap" data-cms-hud-box="inline" data-hud-exp="' + exp + '">' +
        '<div class="cms-hud-card">' +
          '<div class="cms-hud-top">' +
            '<div class="cms-hud-left">' +
              CMS_HUD_RING_SVG +
              '<span class="cms-hud-badge" data-hud-role="badge">' + esc(badge) + '</span>' +
              '<span class="cms-hud-title" data-hud-role="title">' + esc(text) + '</span>' +
            '</div>' +
            '<div class="cms-hud-right">' +
              '<span class="cms-hud-stage" data-hud-role="stage">연결 준비</span>' +
              '<span class="cms-hud-pct" data-hud-role="pct">8%</span>' +
            '</div>' +
          '</div>' +
          '<div class="cms-hud-track">' +
            '<div class="cms-hud-fill" data-hud-role="fill" style="width:8%;"></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    // =========================================================================
    // 버튼 하단 진행률 HUD 엔진 (지연 구간에 시각적 진행률 & 단계 표시)
    // =========================================================================
    const CMS_BTN_LOADER_STATE = {
      seq: 0,
      activeToken: 0,
      anchorEl: null,
      startedAt: 0,
      expectedMs: 1150,
      pct: 0,
      closing: false,
      label: "",
      showDelayTimer: null,
      hideTimer: null,
      safetyTimer: null
    };

    function cmsApplyBtnLoaderVisual_(pctVal, instantReset) {
      const clamped = Math.max(0, Math.min(100, Math.round(pctVal)));
      CMS_BTN_LOADER_STATE.pct = clamped;
      const stageEl = document.getElementById("cmsBtnMicroLoaderStage");
      const pctEl = document.getElementById("cmsBtnMicroLoaderPct");
      const fillEl = document.getElementById("cmsBtnMicroLoaderFill");
      if (stageEl) stageEl.textContent = cmsStageLabelFromPct_(clamped, CMS_BTN_LOADER_STATE.label);
      if (pctEl) pctEl.textContent = clamped + "%";
      if (fillEl && fillEl.style) {
        if (instantReset) {
          fillEl.style.transition = "none";
          fillEl.style.width = clamped + "%";
          void fillEl.offsetWidth;
          fillEl.style.transition = "width 0.08s linear";
        } else {
          fillEl.style.width = clamped + "%";
        }
      }
    }

    function cmsResolveBtnEl_(btnOrId) {
      if (!btnOrId) return null;
      const el = (typeof btnOrId === "string") ? document.getElementById(btnOrId) : btnOrId;
      if (el && typeof el.closest === "function") {
        const grp = el.closest(".ql-nav-group");
        if (grp) {
          const r = typeof el.getBoundingClientRect === "function" ? el.getBoundingClientRect() : null;
          if (!r || r.width <= 0) {
            return grp.querySelector(".ql-cat-btn") || el;
          }
        }
      }
      return el;
    }

    function cmsRepositionBtnLoader_() {
      const box = document.getElementById("cmsBtnMicroLoader");
      const anchor = CMS_BTN_LOADER_STATE.anchorEl;
      if (!box || !anchor) return false;
      if (typeof anchor.getBoundingClientRect !== "function") return false;
      const rect = anchor.getBoundingClientRect();
      if (!rect || (rect.width <= 0 && rect.height <= 0)) return false;

      const vw = (typeof window !== "undefined" && window.innerWidth) ? window.innerWidth : 1280;
      const vh = (typeof window !== "undefined" && window.innerHeight) ? window.innerHeight : 800;
      const boxW = Math.max(box.offsetWidth || 344, 240);
      const boxH = Math.max(box.offsetHeight || 62, 54);

      const centerX = rect.left + (rect.width / 2);
      const clampedLeft = Math.max(8, Math.min(vw - boxW - 8, Math.round(centerX - (boxW / 2))));
      const arrowX = Math.max(16, Math.min(boxW - 16, Math.round(centerX - clampedLeft)));

      let top = Math.round(rect.bottom + 7);
      let placeAbove = false;
      if (top + boxH > vh - 8 && rect.top - boxH - 7 >= 8) {
        top = Math.round(rect.top - boxH - 7);
        placeAbove = true;
      }

      if (box.classList) box.classList.toggle("above", placeAbove);
      if (box.style) {
        box.style.left = clampedLeft + "px";
        box.style.top = top + "px";
        if (typeof box.style.setProperty === "function") {
          box.style.setProperty("--ml-arrow-x", arrowX + "px");
        }
      }
      return true;
    }

    function cmsClearBtnLoaderDom_() {
      if (CMS_BTN_LOADER_STATE.showDelayTimer) {
        clearTimeout(CMS_BTN_LOADER_STATE.showDelayTimer);
        CMS_BTN_LOADER_STATE.showDelayTimer = null;
      }
      if (CMS_BTN_LOADER_STATE.hideTimer) {
        clearTimeout(CMS_BTN_LOADER_STATE.hideTimer);
        CMS_BTN_LOADER_STATE.hideTimer = null;
      }
      if (CMS_BTN_LOADER_STATE.safetyTimer) {
        clearTimeout(CMS_BTN_LOADER_STATE.safetyTimer);
        CMS_BTN_LOADER_STATE.safetyTimer = null;
      }
      if (CMS_BTN_LOADER_STATE.anchorEl && CMS_BTN_LOADER_STATE.anchorEl.classList) {
        CMS_BTN_LOADER_STATE.anchorEl.classList.remove("cms-btn-busy");
      }
      CMS_BTN_LOADER_STATE.anchorEl = null;
      CMS_BTN_LOADER_STATE.activeToken = 0;
      CMS_BTN_LOADER_STATE.closing = false;
      const box = document.getElementById("cmsBtnMicroLoader");
      if (box && box.classList) {
        box.classList.remove("show");
        box.classList.remove("above");
      }
      if (document.body && document.body.classList) {
        document.body.classList.remove("cms-btn-hud-active");
      }
    }

    function cmsStartBtnLoader(btnOrId, label) {
      const el = cmsResolveBtnEl_(btnOrId);
      if (!el) return 0;
      cmsClearBtnLoaderDom_();

      const token = ++CMS_BTN_LOADER_STATE.seq;
      const text = label || "불러오는 중...";
      CMS_BTN_LOADER_STATE.activeToken = token;
      CMS_BTN_LOADER_STATE.anchorEl = el;
      CMS_BTN_LOADER_STATE.startedAt = Date.now();
      CMS_BTN_LOADER_STATE.expectedMs = /저장|동기화|최신/.test(text) ? 1450 : 1050;
      CMS_BTN_LOADER_STATE.closing = false;
      CMS_BTN_LOADER_STATE.label = text;

      if (el.classList) el.classList.add("cms-btn-busy");
      const txt = document.getElementById("cmsBtnMicroLoaderText");
      if (txt) txt.textContent = text;
      const bdg = document.getElementById("cmsBtnMicroLoaderBadge");
      if (bdg) bdg.textContent = cmsInferHudBadge_(text);
      cmsApplyBtnLoaderVisual_(6, true);

      // 480ms 이내에 끝나는 짧은 작업은 플로팅 로딩창을 띄우지 않아 화면 깜빡임·오류 오인 방지
      CMS_BTN_LOADER_STATE.showDelayTimer = setTimeout(function() {
        CMS_BTN_LOADER_STATE.showDelayTimer = null;
        if (CMS_BTN_LOADER_STATE.activeToken !== token || CMS_BTN_LOADER_STATE.closing) return;
        const box = document.getElementById("cmsBtnMicroLoader");
        if (box && box.classList) {
          cmsRepositionBtnLoader_();
          box.classList.add("show");
          cmsRepositionBtnLoader_();
        }
        if (document.body && document.body.classList) {
          document.body.classList.add("cms-btn-hud-active");
        }
        cmsEnsureHudTicker_();
      }, 480);

      CMS_BTN_LOADER_STATE.safetyTimer = setTimeout(function() {
        if (CMS_BTN_LOADER_STATE.activeToken === token) {
          cmsClearBtnLoaderDom_();
        }
      }, 90000);

      return token;
    }

    function cmsUpdateBtnLoaderText(token, label) {
      if (!token || CMS_BTN_LOADER_STATE.activeToken !== token) return;
      const txt = document.getElementById("cmsBtnMicroLoaderText");
      if (label) {
        CMS_BTN_LOADER_STATE.label = label;
        if (txt) txt.textContent = label;
        const bdg = document.getElementById("cmsBtnMicroLoaderBadge");
        if (bdg) bdg.textContent = cmsInferHudBadge_(label);
      }
      cmsRepositionBtnLoader_();
    }

    function cmsStopBtnLoader(token, immediate) {
      if (token && CMS_BTN_LOADER_STATE.activeToken !== token) return;
      if (!CMS_BTN_LOADER_STATE.activeToken) return;

      const anchor = CMS_BTN_LOADER_STATE.anchorEl;
      if (anchor && anchor.classList) anchor.classList.remove("cms-btn-busy");

      const stillVisibleAnchor = cmsRepositionBtnLoader_();
      if (immediate || !stillVisibleAnchor || Boolean(CMS_BTN_LOADER_STATE.showDelayTimer) || window.__CMS_STANDALONE_V2__) {
        cmsClearBtnLoaderDom_();
        return;
      }

      CMS_BTN_LOADER_STATE.closing = true;
      cmsApplyBtnLoaderVisual_(100, false);

      const elapsed = Date.now() - (CMS_BTN_LOADER_STATE.startedAt || 0);
      const waitMs = Math.max(40, 90 - elapsed);
      const closingToken = CMS_BTN_LOADER_STATE.activeToken;
      if (CMS_BTN_LOADER_STATE.hideTimer) clearTimeout(CMS_BTN_LOADER_STATE.hideTimer);
      CMS_BTN_LOADER_STATE.hideTimer = setTimeout(function() {
        if (CMS_BTN_LOADER_STATE.activeToken === closingToken) {
          cmsClearBtnLoaderDom_();
        }
      }, waitMs);
    }

    function cmsPaintThenRun(btnOrId, label, workFn) {
      const tok = cmsStartBtnLoader(btnOrId, label);
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(function() {
          requestAnimationFrame(function() {
            try {
              workFn(tok);
            } finally {
              cmsStopBtnLoader(tok);
            }
          });
        });
      } else {
        try {
          workFn(tok);
        } finally {
          cmsStopBtnLoader(tok, true);
        }
      }
    }

    window.addEventListener("scroll", function() {
      if (CMS_BTN_LOADER_STATE.activeToken) cmsRepositionBtnLoader_();
    }, true);

    // =========================================================================
    // ★ 대용량 교안(15MB 초과 PDF · 이미지 · HWPX 등) 자동 압축 · 변환 공용 엔진
    // - 15MB(M반 5.5MB) 이하 파일은 원본 무손실 그대로 통과 (0ms)
    // - 초과 PDF: pdf.js 페이지별 적응형 DPI·품질 최적화 → 표준 PDF 1.4(/DCTDecode) 자동 재조립
    // - 초과 이미지: 해상도·JPEG 품질 적응형 축소(.jpg 전환)
    // - 초과 HWPX: 내부 BinData 대용량 이미지 리사이즈 + DEFLATE 최대 압축 (원본 .hwpx 구조 보존)
    // =========================================================================
    (function initCmsHandoutAutoCompressor_() {
      const SCRIPT_PROMISES_ = {};

      function fmtMb_(bytes) {
        return (Math.max(0, Number(bytes) || 0) / (1024 * 1024)).toFixed(1) + "MB";
      }

      function loadScriptFromUrls_(urls, checkFn) {
        if (checkFn()) return Promise.resolve(urls[0]);
        const key = urls[0];
        if (SCRIPT_PROMISES_[key]) return SCRIPT_PROMISES_[key];
        SCRIPT_PROMISES_[key] = (async function() {
          for (let i = 0; i < urls.length; i++) {
            const url = urls[i];
            try {
              await new Promise(function(resolve, reject) {
                const s = document.createElement("script");
                s.src = url;
                s.async = true;
                s.onload = function() { resolve(); };
                s.onerror = function() { reject(new Error("load failed: " + url)); };
                document.head.appendChild(s);
              });
              if (checkFn()) return url;
            } catch (_) {}
          }
          delete SCRIPT_PROMISES_[key];
          throw new Error("필요한 압축 라이브러리를 불러오지 못했습니다. 네트워크 상태를 확인해 주세요.");
        })();
        return SCRIPT_PROMISES_[key];
      }

      async function ensurePdfJsLoaded_() {
        const primary = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
        const fallback = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
        const loadedUrl = await loadScriptFromUrls_([primary, fallback], function() {
          return Boolean(window.pdfjsLib && typeof window.pdfjsLib.getDocument === "function");
        });
        if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = loadedUrl.indexOf("cdnjs") !== -1
            ? "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"
            : "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
        }
        return window.pdfjsLib;
      }

      async function ensureJsZipLoaded_() {
        await loadScriptFromUrls_([
          "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
          "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"
        ], function() {
          return Boolean(window.JSZip);
        });
        return window.JSZip;
      }

      function canvasToBlob_(canvas, mime, quality) {
        return new Promise(function(resolve, reject) {
          if (typeof canvas.toBlob === "function") {
            canvas.toBlob(function(blob) {
              if (blob) resolve(blob);
              else reject(new Error("이미지 인코딩에 실패했습니다."));
            }, mime, quality);
          } else {
            try {
              const dataUrl = canvas.toDataURL(mime, quality);
              const b64 = dataUrl.split(",")[1] || "";
              const bin = atob(b64);
              const u8 = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
              resolve(new Blob([u8], { type: mime }));
            } catch (err) {
              reject(err);
            }
          }
        });
      }

      async function canvasToBytes_(canvas, mime, quality) {
        const blob = await canvasToBlob_(canvas, mime, quality);
        const ab = await blob.arrayBuffer();
        return new Uint8Array(ab);
      }

      // 순수 바이너리 PDF 1.4 조립기 (외부 PDF 작성 라이브러리 0개 · 정확한 바이트 오프셋 xref 생성)
      function buildPdfFromJpegPages_(pages) {
        if (!Array.isArray(pages) || !pages.length) {
          throw new Error("변환할 PDF 페이지가 없습니다.");
        }
        const enc = new TextEncoder();
        const chunks = [];
        let totalLen = 0;
        function pushBytes_(u8) {
          chunks.push(u8);
          totalLen += u8.length;
        }
        function pushStr_(s) {
          pushBytes_(enc.encode(s));
        }

        // PDF 헤더 + 바이너리 힌트 주석
        pushStr_("%PDF-1.4\n");
        pushBytes_(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

        const pageCount = pages.length;
        const totalObjs = 2 + pageCount * 3;
        const offsets = new Array(totalObjs + 1);

        // 1: Catalog
        offsets[1] = totalLen;
        pushStr_("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

        // 2: Pages
        const kidRefs = [];
        for (let i = 0; i < pageCount; i++) {
          kidRefs.push((3 + i * 3) + " 0 R");
        }
        offsets[2] = totalLen;
        pushStr_("2 0 obj\n<< /Type /Pages /Kids [" + kidRefs.join(" ") + "] /Count " + pageCount + " >>\nendobj\n");

        for (let i = 0; i < pageCount; i++) {
          const pg = pages[i];
          const pageObjId = 3 + i * 3;
          const contentObjId = 4 + i * 3;
          const imgObjId = 5 + i * 3;
          const wPt = Number(pg.widthPt || 595.28).toFixed(2);
          const hPt = Number(pg.heightPt || 841.89).toFixed(2);
          const pxW = Math.max(1, Math.round(pg.pixelW || 1));
          const pxH = Math.max(1, Math.round(pg.pixelH || 1));
          const jpgBytes = pg.jpegBytes;

          // Page object
          offsets[pageObjId] = totalLen;
          pushStr_(
            pageObjId + " 0 obj\n" +
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + wPt + " " + hPt + "] " +
            "/Resources << /XObject << /Im0 " + imgObjId + " 0 R >> >> " +
            "/Contents " + contentObjId + " 0 R >>\nendobj\n"
          );

          // Content stream
          const contentStr = "q\n" + wPt + " 0 0 " + hPt + " 0 0 cm\n/Im0 Do\nQ\n";
          const contentBytes = enc.encode(contentStr);
          offsets[contentObjId] = totalLen;
          pushStr_(contentObjId + " 0 obj\n<< /Length " + contentBytes.length + " >>\nstream\n");
          pushBytes_(contentBytes);
          pushStr_("endstream\nendobj\n");

          // Image XObject (Baseline JPEG /DCTDecode)
          offsets[imgObjId] = totalLen;
          pushStr_(
            imgObjId + " 0 obj\n" +
            "<< /Type /XObject /Subtype /Image /Width " + pxW + " /Height " + pxH +
            " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpgBytes.length + " >>\nstream\n"
          );
          pushBytes_(jpgBytes);
          pushStr_("\nendstream\nendobj\n");
        }

        // Cross-reference table
        const xrefOffset = totalLen;
        let xref = "xref\n0 " + (totalObjs + 1) + "\n0000000000 65535 f \n";
        for (let id = 1; id <= totalObjs; id++) {
          xref += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
        }
        xref += "trailer\n<< /Size " + (totalObjs + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF\n";
        pushStr_(xref);

        const out = new Uint8Array(totalLen);
        let pos = 0;
        for (let c = 0; c < chunks.length; c++) {
          out.set(chunks[c], pos);
          pos += chunks[c].length;
        }
        return out;
      }
      window.cmsBuildPdfFromJpegPages_ = buildPdfFromJpegPages_;

      async function downscaleCanvas_(srcCanvas, factor) {
        const w = Math.max(320, Math.round(srcCanvas.width * factor));
        const h = Math.max(320, Math.round(srcCanvas.height * factor));
        const tmp = document.createElement("canvas");
        tmp.width = w;
        tmp.height = h;
        const ctx = tmp.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(srcCanvas, 0, 0, w, h);
        return tmp;
      }

      async function compressPdfFile_(file, maxBytes, targetBytes, onProgress) {
        if (onProgress) onProgress("압축 엔진 불러오는 중...");
        const pdfjsLib = await ensurePdfJsLoaded_();
        const origBuf = await file.arrayBuffer();

        let pdfDoc = null;
        try {
          pdfDoc = await pdfjsLib.getDocument({ data: origBuf.slice(0) }).promise;
        } catch (errWorker) {
          // 워커 차단 환경 폴백
          pdfDoc = await pdfjsLib.getDocument({ data: origBuf.slice(0), disableWorker: true }).promise;
        }

        try {
          const numPages = pdfDoc.numPages || 0;
          if (!numPages) throw new Error("PDF 페이지를 읽을 수 없습니다.");

          const budgetPerPage = Math.floor((targetBytes * 0.92) / numPages);
          let initLongEdge = 1900;
          let initQuality = 0.82;
          if (budgetPerPage < 120000) {
            initLongEdge = 1150;
            initQuality = 0.56;
          } else if (budgetPerPage < 220000) {
            initLongEdge = 1350;
            initQuality = 0.66;
          } else if (budgetPerPage < 420000) {
            initLongEdge = 1600;
            initQuality = 0.74;
          }

          const passProfiles = [
            { maxLongEdge: initLongEdge, quality: initQuality, label: "자동 압축 중" },
            { maxLongEdge: Math.max(960, Math.round(initLongEdge * 0.78)), quality: Math.max(0.45, Number((initQuality * 0.80).toFixed(2))), label: "추가 압축 중" },
            { maxLongEdge: 860, quality: 0.40, label: "고압축 변환 중" }
          ];

          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d", { alpha: false });
          let bestBytes = null;

          for (let passIdx = 0; passIdx < passProfiles.length; passIdx++) {
            const prof = passProfiles[passIdx];
            const encodedPages = [];
            let accBytes = 0;

            for (let p = 1; p <= numPages; p++) {
              if (onProgress) {
                onProgress(prof.label + " (" + p + "/" + numPages + "쪽)...");
              }
              const page = await pdfDoc.getPage(p);
              try {
                const vp1 = page.getViewport({ scale: 1 });
                const longestPt = Math.max(vp1.width || 595.28, vp1.height || 841.89);
                const scale = Math.min(2.2, Math.max(0.65, prof.maxLongEdge / longestPt));
                const vp = page.getViewport({ scale: scale });

                canvas.width = Math.max(1, Math.round(vp.width));
                canvas.height = Math.max(1, Math.round(vp.height));
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);

                await page.render({ canvasContext: ctx, viewport: vp, background: "#ffffff" }).promise;

                // 남은 페이지 예산 기준으로 과도하게 큰 스캔 페이지만 즉시 동적 재압축
                const remPages = numPages - p + 1;
                const remBudget = Math.max(38000, Math.floor(targetBytes * 0.93) - accBytes);
                const pageCap = Math.max(42000, Math.floor((remBudget / remPages) * 1.45));

                let curCanvas = canvas;
                let jpgBytes = await canvasToBytes_(curCanvas, "image/jpeg", prof.quality);

                if (jpgBytes.length > pageCap) {
                  const q2 = Math.max(0.42, Number((prof.quality - 0.16).toFixed(2)));
                  const try2 = await canvasToBytes_(curCanvas, "image/jpeg", q2);
                  if (try2.length < jpgBytes.length) jpgBytes = try2;
                }
                if (jpgBytes.length > pageCap * 1.15) {
                  const scaledCanvas = await downscaleCanvas_(curCanvas, 0.78);
                  const try3 = await canvasToBytes_(scaledCanvas, "image/jpeg", Math.max(0.42, Number((prof.quality - 0.18).toFixed(2))));
                  if (try3.length < jpgBytes.length) {
                    curCanvas = scaledCanvas;
                    jpgBytes = try3;
                  }
                }

                accBytes += jpgBytes.length;
                encodedPages.push({
                  widthPt: vp1.width || 595.28,
                  heightPt: vp1.height || 841.89,
                  pixelW: curCanvas.width,
                  pixelH: curCanvas.height,
                  jpegBytes: jpgBytes
                });
              } finally {
                try { page.cleanup(); } catch (_) {}
              }
              if (p % 3 === 0) {
                await new Promise(function(r) { setTimeout(r, 0); });
              }
            }

            if (onProgress) onProgress("압축 PDF 생성 중...");
            const pdfBytes = buildPdfFromJpegPages_(encodedPages);
            if (!bestBytes || pdfBytes.byteLength < bestBytes.byteLength) {
              bestBytes = pdfBytes;
            }
            if (pdfBytes.byteLength <= maxBytes) {
              const outName = /\.pdf$/i.test(file.name) ? file.name : (file.name.replace(/\.[^.]+$/, "") + ".pdf");
              const outFile = new File([pdfBytes], outName, { type: "application/pdf", lastModified: Date.now() });
              return {
                compressed: true,
                file: outFile,
                arrayBuffer: pdfBytes.buffer,
                fileName: outName,
                mimeType: "application/pdf",
                byteSize: pdfBytes.byteLength,
                origSize: file.size,
                summary: fmtMb_(file.size) + " → " + fmtMb_(pdfBytes.byteLength) + " (" + numPages + "쪽 PDF 자동 압축)"
              };
            }
          }

          throw new Error(
            "PDF를 최대로 압축했으나 " + fmtMb_(bestBytes ? bestBytes.byteLength : file.size) +
            "로 " + fmtMb_(maxBytes) + " 한도를 초과합니다. 구글 드라이브 링크로 등록하거나 파일을 나누어 올려주세요."
          );
        } finally {
          try { if (pdfDoc) await pdfDoc.destroy(); } catch (_) {}
        }
      }

      async function decodeImageSource_(file) {
        if (typeof createImageBitmap === "function") {
          try {
            const bmp = await createImageBitmap(file);
            return {
              src: bmp,
              width: bmp.width,
              height: bmp.height,
              cleanup: function() { try { bmp.close(); } catch (_) {} }
            };
          } catch (_) {}
        }
        const url = URL.createObjectURL(file);
        return await new Promise(function(resolve, reject) {
          const img = new Image();
          img.onload = function() {
            resolve({
              src: img,
              width: img.naturalWidth || img.width,
              height: img.naturalHeight || img.height,
              cleanup: function() { try { URL.revokeObjectURL(url); } catch (_) {} }
            });
          };
          img.onerror = function() {
            try { URL.revokeObjectURL(url); } catch (_) {}
            reject(new Error("이미지 파일을 디코딩할 수 없습니다."));
          };
          img.src = url;
        });
      }

      async function compressImageFile_(file, maxBytes, targetBytes, onProgress) {
        if (onProgress) onProgress("이미지 자동 압축 변환 중...");
        const dec = await decodeImageSource_(file);
        try {
          const ladder = [
            { maxDim: 3200, q: 0.88 },
            { maxDim: 2400, q: 0.82 },
            { maxDim: 1920, q: 0.76 },
            { maxDim: 1600, q: 0.68 },
            { maxDim: 1280, q: 0.58 },
            { maxDim: 1024, q: 0.48 }
          ];
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d", { alpha: false });
          let bestBytes = null;

          for (let i = 0; i < ladder.length; i++) {
            const step = ladder[i];
            const longSide = Math.max(dec.width || 1, dec.height || 1);
            const ratio = Math.min(1, step.maxDim / longSide);
            canvas.width = Math.max(1, Math.round(dec.width * ratio));
            canvas.height = Math.max(1, Math.round(dec.height * ratio));
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(dec.src, 0, 0, canvas.width, canvas.height);

            const bytes = await canvasToBytes_(canvas, "image/jpeg", step.q);
            if (!bestBytes || bytes.byteLength < bestBytes.byteLength) {
              bestBytes = bytes;
            }
            if (bytes.byteLength <= targetBytes) break;
          }

          if (!bestBytes || bestBytes.byteLength > maxBytes) {
            throw new Error("이미지 압축 후에도 " + fmtMb_(maxBytes) + "를 초과합니다. 해상도를 줄이거나 링크로 등록해 주세요.");
          }
          const outName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
          const outFile = new File([bestBytes], outName, { type: "image/jpeg", lastModified: Date.now() });
          return {
            compressed: true,
            file: outFile,
            arrayBuffer: bestBytes.buffer,
            fileName: outName,
            mimeType: "image/jpeg",
            byteSize: bestBytes.byteLength,
            origSize: file.size,
            summary: fmtMb_(file.size) + " → " + fmtMb_(bestBytes.byteLength) + " (이미지 자동 압축)"
          };
        } finally {
          dec.cleanup();
        }
      }

      async function compressHwpxOrBinaryFile_(file, maxBytes, targetBytes, onProgress) {
        if (onProgress) onProgress("문서 파일 압축 준비 중...");
        const JSZipLib = await ensureJsZipLoaded_();
        const isHwpx = /\.hwpx$/i.test(file.name);

        if (isHwpx) {
          try {
            const zip = await JSZipLib.loadAsync(await file.arrayBuffer());
            const imgNames = Object.keys(zip.files).filter(function(n) {
              return !zip.files[n].dir && /^BinData\/.+\.(jpe?g|png|webp)$/i.test(n);
            });
            for (let i = 0; i < imgNames.length; i++) {
              const name = imgNames[i];
              if (onProgress) onProgress("HWPX 내부 이미지 압축 (" + (i + 1) + "/" + imgNames.length + ")...");
              const rawU8 = await zip.files[name].async("uint8array");
              if (rawU8.byteLength < 250 * 1024) continue;
              const isPng = /\.png$/i.test(name);
              const blob = new Blob([rawU8], { type: isPng ? "image/png" : "image/jpeg" });
              try {
                const dec = await decodeImageSource_(blob);
                try {
                  const longSide = Math.max(dec.width || 1, dec.height || 1);
                  const ratio = Math.min(1, 1600 / longSide);
                  const c = document.createElement("canvas");
                  c.width = Math.max(1, Math.round(dec.width * ratio));
                  c.height = Math.max(1, Math.round(dec.height * ratio));
                  const ctx = c.getContext("2d");
                  if (!isPng) {
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(0, 0, c.width, c.height);
                  }
                  ctx.drawImage(dec.src, 0, 0, c.width, c.height);
                  const nextU8 = await canvasToBytes_(c, isPng ? "image/png" : "image/jpeg", isPng ? undefined : 0.72);
                  if (nextU8.byteLength < rawU8.byteLength * 0.92) {
                    zip.file(name, nextU8);
                  }
                } finally {
                  dec.cleanup();
                }
              } catch (_) {}
            }
            if (onProgress) onProgress("HWPX 재압축 중...");
            const outU8 = await zip.generateAsync({
              type: "uint8array",
              compression: "DEFLATE",
              compressionOptions: { level: 9 }
            });
            if (outU8.byteLength <= maxBytes) {
              const outFile = new File([outU8], file.name, { type: file.type || "application/haansofthwpx", lastModified: Date.now() });
              return {
                compressed: true,
                file: outFile,
                arrayBuffer: outU8.buffer,
                fileName: file.name,
                mimeType: outFile.type,
                byteSize: outU8.byteLength,
                origSize: file.size,
                summary: fmtMb_(file.size) + " → " + fmtMb_(outU8.byteLength) + " (HWPX 자동 압축)"
              };
            }
          } catch (_) {}
        }

        // HWP 등 기타 문서: 표준 ZIP 최대 압축 시도
        if (onProgress) onProgress("ZIP 자동 압축 중...");
        const zipOut = new JSZipLib();
        zipOut.file(file.name, await file.arrayBuffer());
        const zipU8 = await zipOut.generateAsync({
          type: "uint8array",
          compression: "DEFLATE",
          compressionOptions: { level: 9 }
        });
        if (zipU8.byteLength <= maxBytes) {
          const zipName = file.name.replace(/\.zip$/i, "") + ".zip";
          const outFile = new File([zipU8], zipName, { type: "application/zip", lastModified: Date.now() });
          return {
            compressed: true,
            file: outFile,
            arrayBuffer: zipU8.buffer,
            fileName: zipName,
            mimeType: "application/zip",
            byteSize: zipU8.byteLength,
            origSize: file.size,
            summary: fmtMb_(file.size) + " → " + fmtMb_(zipU8.byteLength) + " (ZIP 자동 압축)"
          };
        }

        throw new Error(
          "자동 압축 후에도 " + fmtMb_(zipU8.byteLength) + "로 " + fmtMb_(maxBytes) +
          " 한도를 초과합니다. PDF로 저장 후 올리시거나 구글 드라이브 링크로 등록해 주세요."
        );
      }

      window.cmsCompressHandoutFile_ = async function(file, opts) {
        if (!file) throw new Error("선택된 파일이 없습니다.");
        const o = opts || {};
        const maxBytes = Number(o.maxBytes) > 0 ? Number(o.maxBytes) : (15 * 1024 * 1024);
        const targetBytes = Number(o.targetBytes) > 0 ? Math.min(Number(o.targetBytes), maxBytes) : Math.floor(maxBytes * 0.84);
        const onProgress = typeof o.onProgress === "function" ? o.onProgress : null;
        const mime = file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : "application/octet-stream");

        if (file.size <= maxBytes) {
          return {
            compressed: false,
            file: file,
            arrayBuffer: null,
            fileName: file.name,
            mimeType: mime,
            byteSize: file.size,
            origSize: file.size,
            summary: ""
          };
        }

        const isPdf = mime === "application/pdf" || /\.pdf$/i.test(file.name);
        const isImg = mime.indexOf("image/") === 0 || /\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name);

        if (isPdf) {
          return await compressPdfFile_(file, maxBytes, targetBytes, onProgress);
        }
        if (isImg) {
          return await compressImageFile_(file, maxBytes, targetBytes, onProgress);
        }
        return await compressHwpxOrBinaryFile_(file, maxBytes, targetBytes, onProgress);
      };
    })();

    function copyStr(txt, name) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function() {
          toast((name || "경로") + " 복사 완료");
        });
      } else {
        const ta = document.createElement("textarea");
        ta.value = txt;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        toast((name || "경로") + " 복사 완료");
      }
      document.getElementById("linksPopover").classList.remove("open");
    }

    function broadcastThemeToExtFrames_(t) {
      const theme = (t === "dark") ? "dark" : "light";
      try {
        document.querySelectorAll("#extWorkspaceWrap iframe.ext-iframe").forEach(function(fr) {
          if (fr && fr.contentWindow) {
            try { fr.contentWindow.postMessage({ type: "CMS_THEME_SYNC", theme: theme }, "*"); } catch (_) {}
          }
        });
      } catch (_) {}
    }

    function applyTheme(t) {
      STATE.theme = t;
      document.documentElement.setAttribute("data-theme", t);
      localStorage.setItem("CMS_MIN_THEME", t);
      broadcastThemeToExtFrames_(t);
    }

    function toggleTheme() {
      applyTheme(STATE.theme === "dark" ? "light" : "dark");
    }

    // =========================================================================
    // 전역 글씨 · 화면 크기 조절 엔진 (작게 90% · 보통 100% · 크게 112% · 더 크게 125% · 매우 크게 140%)
    // =========================================================================
    function broadcastTextScaleToExtFrames_(scale) {
      try {
        document.querySelectorAll("#extWorkspaceWrap iframe.ext-iframe").forEach(function(fr) {
          if (fr && fr.contentWindow) {
            try { fr.contentWindow.postMessage({ type: "CMS_TEXT_SCALE_SYNC", scale: scale }, "*"); } catch (_) {}
          }
        });
      } catch (_) {}
    }

    function renderTextScalePop_() {
      const pop = document.getElementById("cmsTextScalePop");
      if (!pop) return;
      const presets = getCmsTextScalePresets_();
      const cur = Number(STATE.textScale || 1);
      const curPct = Math.round(cur * 100);
      const curItem = presets.find(function(x) { return Math.abs(x.v - cur) < 0.015; });
      const canDec = cur > 0.905;
      const canInc = cur < 1.315;

      // 슬라이더 드래그 중에는 DOM을 재파괴하지 않고 숫자·활성 칩만 부드럽게 갱신
      const existingSlider = pop.querySelector("#cmsTsRangeSlider");
      if (existingSlider && document.activeElement === existingSlider) {
        const curEl = pop.querySelector(".cms-ts-cur");
        if (curEl) curEl.textContent = curPct + "%" + (curItem ? (" · " + curItem.lbl) : "");
        pop.querySelectorAll(".cms-ts-preset").forEach(function(b) {
          const pv = parseFloat(b.getAttribute("data-ts-v") || "1");
          b.classList.toggle("active", Math.abs(pv - cur) < 0.015);
        });
        return;
      }

      pop.innerHTML =
        '<div class="cms-ts-head">' +
          '<span class="cms-ts-title cms-ic-in">' + window.cmsIc_("typeSize", 14) + '<span>글씨 크기 유연 조절</span></span>' +
          '<button type="button" class="cms-ts-reset" onclick="applyTextScale(1)">기본값(100%)</button>' +
        '</div>' +
        '<div class="cms-ts-stepper">' +
          '<button type="button" class="cms-ts-step-btn" ' + (canDec ? '' : 'disabled') + ' onclick="stepTextScale(-1)" title="글씨 작게">가-</button>' +
          '<span class="cms-ts-cur">' + curPct + '%' + (curItem ? (' · ' + curItem.lbl) : '') + '</span>' +
          '<button type="button" class="cms-ts-step-btn" ' + (canInc ? '' : 'disabled') + ' onclick="stepTextScale(1)" title="글씨 크게">가+</button>' +
        '</div>' +
        '<div class="cms-ts-slider-row" title="드래그하여 2% 단위로 부드럽게 조절">' +
          '<span class="cms-ts-slider-lbl" style="font-size:10px;">가</span>' +
          '<input id="cmsTsRangeSlider" class="cms-ts-slider" type="range" min="90" max="132" step="2" value="' + curPct + '" oninput="applyTextScale(Number(this.value)/100, true)" />' +
          '<span class="cms-ts-slider-lbl" style="font-size:15px;">가</span>' +
        '</div>' +
        '<div class="cms-ts-presets">' +
          presets.map(function(p) {
            const on = Math.abs(p.v - cur) < 0.015;
            return '<button type="button" class="cms-ts-preset' + (on ? ' active' : '') + '" data-ts-v="' + p.v + '" onclick="applyTextScale(' + p.v + ')">' +
              '<div>' + p.lbl + '</div><div style="font-size:9.5px; opacity:0.85;">' + p.pct + '</div>' +
            '</button>';
          }).join("") +
        '</div>' +
        '<div class="cms-ts-hint">상단바·사이드바는 고정 유지하고<br>화면 폭에 맞춰 레이아웃을 자동 재배치합니다</div>';
    }

    function syncTextScaleBtnUi_() {
      const cur = Number(STATE.textScale || 1);
      const curPct = Math.round(cur * 100);
      const btn = document.getElementById("textScaleBtn");
      const lbl = document.getElementById("textScaleBtnLbl");
      if (btn) btn.classList.toggle("is-scaled", curPct !== 100);
      if (lbl) lbl.textContent = (curPct === 100) ? "가" : ("가 " + curPct + "%");
      renderTextScalePop_();
    }

    function isMobileOrTabletViewport_() {
      const w = (typeof window !== "undefined" && window.innerWidth) ? window.innerWidth : 1280;
      return w <= 1024;
    }

    function computeCmsAdaptiveScaleMetrics_(rawScale) {
      let s = parseFloat(rawScale);
      if (!isFinite(s)) s = 1;
      s = Math.max(0.9, Math.min(1.32, Math.round(s * 100) / 100));
      const vw = (typeof window !== "undefined" && window.innerWidth) ? window.innerWidth : 1280;
      const isDesk = vw >= 1024 && !INITIAL_STUDENT_READONLY;
      const collapsed = Boolean(document.body && document.body.classList && document.body.classList.contains("cms-sb-collapsed"));

      // 사이드바는 폭 폭주 금지: 확대 시에도 최대 238px까지만 절제 성장
      const sbFluidW = s > 1 ? Math.min(238, Math.round(226 + (s - 1) * 40)) : 226;
      const sbFs = s > 1 ? Math.min(14.2, +(12.6 * (1 + (s - 1) * 0.42)).toFixed(2)) : 12.6;
      const sbItemH = s > 1 ? Math.min(35, Math.round(30 + (s - 1) * 16)) : 30;
      const sbW = isDesk ? (collapsed ? 58 : sbFluidW) : 0;

      // 협소 화면(스마트폰) 안전 하한(326px): 레이아웃이 붕괴될 정도로 과도한 줌 자동 완충
      let appliedZoom = s;
      if (vw <= 768 && s > 1) {
        const safeCap = Math.max(1.0, Math.floor((vw / 326) * 100) / 100);
        appliedZoom = Math.min(s, Math.max(1.06, safeCap));
      }
      const effW = Math.round(Math.max(280, (vw - sbW) / (appliedZoom || 1)));
      let band = "wide";
      if (effW < 600) band = "compact";
      else if (effW < 840) band = "narrow";
      else if (effW < 1100) band = "medium";

      return { s: s, appliedZoom: appliedZoom, effW: effW, band: band, sbFluidW: sbFluidW, sbFs: sbFs, sbItemH: sbItemH };
    }

    function applyTextScale(rawScale, silent) {
      const m = computeCmsAdaptiveScaleMetrics_(rawScale);
      const s = m.s;
      STATE.textScale = s;
      const pct = Math.round(s * 100);
      const rootEl = document.documentElement;

      // ★ 핵심: html{zoom} 절대 미사용 → 탑바·사이드바·하단탭바·모달·외부프레임 1:1 보호!
      rootEl.style.zoom = "";
      const mainWrap = document.getElementById("portalMainWrap");
      if (mainWrap && mainWrap.style.zoom) mainWrap.style.zoom = "";

      if (pct === 100) {
        rootEl.removeAttribute("data-cms-content-scaled");
        rootEl.style.removeProperty("--cms-content-zoom");
      } else {
        rootEl.setAttribute("data-cms-content-scaled", "1");
        rootEl.style.setProperty("--cms-content-zoom", String(m.appliedZoom));
      }
      if (pct > 100) {
        rootEl.setAttribute("data-text-scale-up", "1");
        rootEl.style.setProperty("--cms-sb-fluid-w", m.sbFluidW + "px");
        rootEl.style.setProperty("--cms-sb-fs", m.sbFs + "px");
        rootEl.style.setProperty("--cms-sb-item-h", m.sbItemH + "px");
      } else {
        rootEl.removeAttribute("data-text-scale-up");
        rootEl.style.removeProperty("--cms-sb-fluid-w");
        rootEl.style.removeProperty("--cms-sb-fs");
        rootEl.style.removeProperty("--cms-sb-item-h");
      }

      rootEl.style.setProperty("--cms-zoom", String(m.appliedZoom));
      rootEl.setAttribute("data-text-scale", String(pct));
      rootEl.setAttribute("data-eff-band", m.band);

      try { localStorage.setItem("CMS_TEXT_SCALE_V1", String(s)); } catch (_) {}
      syncTextScaleBtnUi_();
      broadcastTextScaleToExtFrames_(s);
      if (typeof syncExtWorkspaceBounds === "function") {
        requestAnimationFrame(syncExtWorkspaceBounds);
      }
      if (typeof cmsSyncTopNavDensity_ === "function") {
        requestAnimationFrame(cmsSyncTopNavDensity_);
      }
      const sh = document.getElementById("cmsMobileToolsSheet");
      if (sh && sh.classList && sh.classList.contains("open") && typeof renderCmsMobileToolsSheet_ === "function") {
        renderCmsMobileToolsSheet_();
      }
      if (!silent && typeof toast === "function") {
        const hit = getCmsTextScalePresets_().find(function(x) { return Math.abs(x.v - s) < 0.015; });
        toast("🔤 글씨 크기: " + pct + "%" + (hit ? (" (" + hit.lbl + ")") : ""));
      }
    }

    function stepTextScale(delta) {
      const presets = getCmsTextScalePresets_();
      const cur = Number(STATE.textScale || 1);
      if (delta > 0) {
        const next = presets.find(function(x) { return x.v > cur + 0.015; });
        applyTextScale(next ? next.v : 1.32);
      } else {
        let prev = null;
        for (let i = presets.length - 1; i >= 0; i--) {
          if (presets[i].v < cur - 0.015) { prev = presets[i]; break; }
        }
        applyTextScale(prev ? prev.v : 0.9);
      }
    }

    function toggleTextScalePopover(ev) {
      if (ev) ev.stopPropagation();
      const pop = document.getElementById("cmsTextScalePop");
      if (!pop) return;
      const opening = !pop.classList.contains("open");
      if (typeof closePortalAccountMenu_ === "function") closePortalAccountMenu_();
      const brMenu = document.getElementById("cmsBridgePopMenu");
      if (brMenu) brMenu.classList.remove("open");
      if (opening) {
        renderTextScalePop_();
        pop.classList.add("open");
      } else {
        pop.classList.remove("open");
      }
    }

    document.addEventListener("click", function() {
      const pop = document.getElementById("cmsTextScalePop");
      if (pop) pop.classList.remove("open");
    });
    document.addEventListener("keydown", function(ev) {
      if (ev.key === "Escape") {
        const pop = document.getElementById("cmsTextScalePop");
        if (pop) pop.classList.remove("open");
      }
    });
    window.addEventListener("message", function(ev) {
      const d = ev && ev.data;
      if (d && d.type === "CMS_TEXT_SCALE_SYNC" && d.scale != null) {
        applyTextScale(d.scale, true);
      }
    });

    function togglePopover(e) {
      e.stopPropagation();
      document.getElementById("linksPopover").classList.toggle("open");
    }

    function initClock() {
      function update() {
        const now = new Date();
        const dw = ["일", "월", "화", "수", "목", "금", "토"][now.getDay()];
        const hh = ("0" + now.getHours()).slice(-2);
        const mm = ("0" + now.getMinutes()).slice(-2);
        const el = document.getElementById("liveClock");
        if (el) el.textContent = (now.getMonth()+1) + "." + now.getDate() + "(" + dw + ") " + hh + ":" + mm;
      }
      update();
      setInterval(update, 20000);
    }

    // =========================================================================
    // 데이터 로드 (로컬 스냅샷 0초 즉시 부팅 + 백그라운드 최신화)
    // =========================================================================
    function hidePortalLoader_(instant) {
      try {
        if (!window.__CMS_SHELL_PAINT_NOTIFIED__ && window.parent && window.parent !== window) {
          window.__CMS_SHELL_PAINT_NOTIFIED__ = true;
          window.parent.postMessage({ type: "CMS_PORTAL_BOOT_PAINTED" }, "*");
          if (window.top && window.top !== window && window.top !== window.parent) {
            window.top.postMessage({ type: "CMS_PORTAL_BOOT_PAINTED" }, "*");
          }
        }
      } catch (_) {}
      const ldr = document.getElementById("loader");
      if (!ldr) return;
      if (ldr.classList && ldr.classList.contains("is-hidden")) return;
      if (instant) {
        ldr.classList.add("is-hidden");
        ldr.style.display = "none";
        return;
      }
      cmsFinishHudBox(ldr, function() {
        ldr.classList.add("is-hidden");
        ldr.style.display = "none";
      }, false);
    }

    let __PORTAL_SWR_DONE__ = false;
    function triggerPortalSwrRevalidate_() {
      if (__PORTAL_SWR_DONE__ || !window.__SSR_BOOT_STALE__ || !PORTAL) return;
      __PORTAL_SWR_DONE__ = true;
      window.__SSR_BOOT_STALE__ = false;
      setTimeout(function() {
        cmsRevalidatePortalSilently_(false);
      }, 1100);
    }

    // =========================================================================
    // ★ 무중단 실시간 데이터 자동 동기화 엔진 (새로고침 없이 변동사항 자동 반영)
    //   - 탭 복귀(visibilitychange/focus) 및 35초 주기 경량 변경 감지
    //   - 포털(오늘 브리핑·주간 시간표·월간 일정·입시실적) / M반 출석부 / 내신 OMR 지원
    //   - 입력·편집·카메라 스캔 중에는 방해 없이 자동 일시 유예
    // =========================================================================
    let __CMS_LIVE_SYNC_STARTED__ = false;
    let __CMS_LIVE_SYNC_LAST_MS__ = 0;
    let __CMS_LIVE_SYNC_INFLIGHT__ = false;
    let __CMS_NO_LAST_SYNC_MS__ = 0;

    function cmsIsUserEditingActive_() {
      try {
        const ae = document.activeElement;
        if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT" || ae.isContentEditable)) {
          return true;
        }
        if (typeof isPortalAdminDirty === "function" && isPortalAdminDirty()) return true;
        if (typeof NO_STATE !== "undefined" && NO_STATE) {
          if (NO_STATE.camStream || NO_STATE.quickDrawer || NO_STATE.wrongSlotModal) return true;
          if (NO_STATE.tab === "scan" && Array.isArray(NO_STATE.scanQueue) && NO_STATE.scanQueue.some(function(q) { return !q.saved; })) return true;
        }
        if (typeof MA_STATE !== "undefined" && MA_STATE && MA_STATE.saveState === "saving") return true;
      } catch (_) {}
      return false;
    }

    function cmsRevalidatePortalSilently_(showNoticeToast) {
      if (__CMS_LIVE_SYNC_INFLIGHT__ || !PORTAL || PORTAL._v2PreLoginStub) return;
      if (typeof google === "undefined" || !google.script || !google.script.run) return;
      if (typeof window.getPortalAuthState === "function" && !window.getPortalAuthState().loggedIn && !(typeof isPortalLoginBypassed_ === "function" && isPortalLoginBypassed_())) return;
      __CMS_LIVE_SYNC_INFLIGHT__ = true;
      google.script.run
        .withSuccessHandler(function(res) {
          __CMS_LIVE_SYNC_INFLIGHT__ = false;
          if (!res || !res.success) return;
          if (res.digest) window.__SSR_BOOT_DIGEST__ = res.digest;
          if (!res.changed || !res.data || !res.data.success) return;
          PORTAL = res.data;
          try { localStorage.setItem(SNAP_STORAGE_KEY, JSON.stringify(PORTAL)); } catch (_) {}
          try {
            setupInitialState();
            render();
            if ((STATE.workspace === "stutt" || STATE.workspace === "parenthub_stutt") && typeof renderStudentTimetableWorkspace === "function") {
              renderStudentTimetableWorkspace();
            }
            if (showNoticeToast && STATE.workspace === "portal" && typeof toast === "function") {
              toast("🔄 최신 변동사항이 자동 반영되었습니다");
            }
          } catch (swrErr) {
            console.error("Live portal refresh error:", swrErr);
          }
        })
        .withFailureHandler(function() {
          __CMS_LIVE_SYNC_INFLIGHT__ = false;
        })
        .revalidatePortalDataIfChanged((PORTAL && PORTAL.updatedAt) || "", window.__SSR_BOOT_DIGEST__ || "");
    }

    function cmsRunLiveDataSyncNow_(fromTabReturn) {
      if (INITIAL_STUDENT_READONLY) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (cmsIsUserEditingActive_()) return;
      const now = Date.now();
      const minGap = fromTabReturn ? 8000 : 30000;
      if (now - __CMS_LIVE_SYNC_LAST_MS__ < minGap) return;
      __CMS_LIVE_SYNC_LAST_MS__ = now;

      const ws = STATE.workspace || "portal";
      if (ws === "portal" || ws === "stutt") {
        cmsRevalidatePortalSilently_(true);
      } else if (ws === "matt") {
        if (typeof MATT !== "undefined" && MATT && typeof fetchMAttendanceData === "function" && !(typeof MA_LOADING !== "undefined" && MA_LOADING)) {
          if (typeof google !== "undefined" && google.script && google.script.run) {
            google.script.run
              .withSuccessHandler(function(info) {
                if (!info || !info.success || !MATT) return;
                if ((info.rev && info.rev !== MATT.rev) || !info.cacheFresh || info.sheetEdited) {
                  fetchMAttendanceData(Boolean(info.sheetEdited), null, true);
                }
              })
              .withFailureHandler(function() {})
              .checkMAttendanceRev();
          }
        }
      } else if (ws === "absence_board") {
        if (typeof window.refreshAbsenceBoardSilently_ === "function") window.refreshAbsenceBoardSilently_();
      } else if (ws === "mmock") {
        if (typeof window.refreshMMockSilently_ === "function") window.refreshMMockSilently_();
      } else if (ws === "naesinomr" || ws === "naesin_today") {
        if (typeof window.ensureNaesinOmrLoaded === "function" && typeof NO_STATE !== "undefined" && NO_STATE && NO_STATE.loaded && !NO_STATE.loading) {
          if (now - __CMS_NO_LAST_SYNC_MS__ >= 45000) {
            __CMS_NO_LAST_SYNC_MS__ = now;
            window.ensureNaesinOmrLoaded(false, null, true, NO_STATE.seasonCode || "");
          }
        }
      }
    }

    function cmsTryRestoreAutoReloadPlace_() {
      try {
        const raw = sessionStorage.getItem("CMS_AUTO_RELOAD_RESTORE_V1");
        if (!raw) return;
        sessionStorage.removeItem("CMS_AUTO_RELOAD_RESTORE_V1");
        const st = JSON.parse(raw);
        if (!st || !st.ts || (Date.now() - Number(st.ts)) > 25000) return;
        if (st.selectedDate) { STATE.selectedDate = st.selectedDate; STATE._userPickedDate = true; }
        if (st.selectedWeek) { STATE.selectedWeek = st.selectedWeek; STATE._userPickedWeek = true; }
        if (st.calYear && st.calMonth) {
          STATE.calYear = Number(st.calYear);
          STATE.calMonth = Number(st.calMonth);
        }
        if (st.view && st.view !== STATE.view && typeof switchView === "function") {
          switchView(st.view, { replaceHistory: true });
        } else if (typeof render === "function") {
          render();
        }
        if (st.workspace && st.workspace !== "portal" && typeof switchGlobalWorkspace === "function") {
          setTimeout(function() { switchGlobalWorkspace(st.workspace, { replaceHistory: true }); }, 40);
        }
        if (typeof toast === "function") {
          setTimeout(function() { toast("✅ 최신 버전이 자동 적용되었습니다"); }, 350);
        }
      } catch (_) {}
    }

    function cmsStartLiveDataSync_() {
      if (__CMS_LIVE_SYNC_STARTED__ || INITIAL_STUDENT_READONLY) return;
      __CMS_LIVE_SYNC_STARTED__ = true;
      cmsTryRestoreAutoReloadPlace_();
      document.addEventListener("visibilitychange", function() {
        if (document.visibilityState === "visible") {
          cmsRunLiveDataSyncNow_(true);
        }
      });
      window.addEventListener("focus", function() {
        cmsRunLiveDataSyncNow_(true);
      });
      setInterval(function() {
        cmsRunLiveDataSyncNow_(false);
      }, 35000);
    }

    function triggerPostBootIdleWarmup_() {
      if (INITIAL_STUDENT_READONLY) return;
      cmsStartLiveDataSync_();
      setTimeout(function() {
        if (STATE.workspace === "portal") {
          if (typeof prefetchGAttendanceSilently === "function") prefetchGAttendanceSilently();
          if (typeof prefetchStudentTimetableSilently === "function") prefetchStudentTimetableSilently();
        }
      }, 650);
      // 팀소통 안읽음 배지 자동 감지를 위해 초기 렌더 완료 4.2초 뒤 백그라운드 무중단 마운트 (초기 로딩 영향 0ms)
      setTimeout(function() {
        if (typeof ensurePortalLazyPartial_ === "function" && PORTAL_LAZY_META_.TeamChatView && !PORTAL_LAZY_META_.TeamChatView.isReady()) {
          ensurePortalLazyPartial_("TeamChatView", null, { silent: true });
        }
      }, 4200);
      scheduleIdlePrewarm();
    }

    function fetchData(force, triggerBtn) {
      if (!force && !PORTAL && window.__SSR_BOOT__ && window.__SSR_BOOT__.portal && window.__SSR_BOOT__.portal.success) {
        PORTAL = window.__SSR_BOOT__.portal;
        window.__SSR_BOOT__.portal = null;
        hidePortalLoader_(true);
        try { localStorage.setItem(SNAP_STORAGE_KEY, JSON.stringify(PORTAL)); } catch (e) {}
        try {
          setupInitialState();
          render();
          if ((STATE.workspace === "stutt" || STATE.workspace === "parenthub_stutt") && typeof renderStudentTimetableWorkspace === "function") {
            renderStudentTimetableWorkspace();
          }
        } catch (ssrErr) {
          console.error("SSR portal render error:", ssrErr);
        }
        triggerPortalSwrRevalidate_();
        triggerPostBootIdleWarmup_();
        return;
      }

      if (!force && !PORTAL) {
        try {
          const cachedRaw = localStorage.getItem(SNAP_STORAGE_KEY);
          if (cachedRaw) {
            const cachedObj = JSON.parse(cachedRaw);
            if (cachedObj && cachedObj.success && cachedObj.config) {
              PORTAL = cachedObj;
              hidePortalLoader_(true);
              setupInitialState();
              render();
            }
          }
        } catch (e) {
          PORTAL = null;
          try { localStorage.removeItem(SNAP_STORAGE_KEY); } catch (_) {}
        }
      }

      const syncTok = force ? cmsStartBtnLoader(triggerBtn || "portalSyncBtn", "시트 동기화 중...") : 0;
      if (force) toast("시트 데이터 동기화 중...");
      google.script.run
        .withSuccessHandler(function(res) {
          cmsStopBtnLoader(syncTok);
          hidePortalLoader_(false);
          if (!res || !res.success) {
            if (!PORTAL) alert((res && res.message) || "데이터를 불러오지 못했습니다.");
            return;
          }
          PORTAL = res;
          if (!res._v2PreLoginStub) {
            try {
              localStorage.setItem(SNAP_STORAGE_KEY, JSON.stringify(res));
            } catch (e) {}
          }
          try {
            setupInitialState();
            render();
            if ((STATE.workspace === "stutt" || STATE.workspace === "parenthub_stutt") && typeof renderStudentTimetableWorkspace === "function") {
              renderStudentTimetableWorkspace();
            }
          } catch (renderErr) {
            console.error("Portal render error:", renderErr);
          }
          if (force) toast("최신 데이터 반영 완료");
          if (!force && !res._v2PreLoginStub) {
            triggerPostBootIdleWarmup_();
            cmsScheduleSmartIdlePrefetch_();
          }
        })
        .withFailureHandler(function(err) {
          cmsStopBtnLoader(syncTok, true);
          hidePortalLoader_(true);
          if (!PORTAL) alert("통신 오류: " + (err && err.message ? err.message : String(err)));
        })
        .getPortalData(Boolean(force));
    }

    function refreshData(btn) { fetchData(true, btn); }

    function setupInitialState() {
      const btEl = document.getElementById("brandTitle");
      if (btEl && PORTAL.config.title) btEl.textContent = PORTAL.config.title;
      const bsEl = document.getElementById("brandSubtitle");
      if (bsEl && PORTAL.config.subtitle) bsEl.textContent = PORTAL.config.subtitle;
      const topAl = document.getElementById("topAlertCaption");
      if (topAl) topAl.textContent = PORTAL.config.topBanner || "";

      syncAdminModeButtonsUI();

      // 바로가기 팝오버 구성
      let popHtml = '<div class="pop-sec-label">간편 접속 · 포털 관리</div>';
      popHtml += '<button class="pop-item" onclick="switchGlobalWorkspace(\'naesin\'); document.getElementById(\'linksPopover\').classList.remove(\'open\');"><span>G내신대비 통합 현황 (선생님 화면)</span><span class="sub">열기</span></button>';
      popHtml += '<button class="pop-item" onclick="switchGlobalWorkspace(\'gatt\'); document.getElementById(\'linksPopover\').classList.remove(\'open\');"><span>G반 통합 출석부 (수업·영상·독서실)</span><span class="sub">열기</span></button>';
      popHtml += '<button class="pop-item" onclick="switchGlobalWorkspace(\'stutt\'); document.getElementById(\'linksPopover\').classList.remove(\'open\');"><span>학생별 시간표 · 보강영상 조회</span><span class="sub">열기</span></button>';
      popHtml += '<button class="pop-item" onclick="switchGlobalWorkspace(\'naesin\'); if(typeof requestNaesinAdminMode===\'function\') requestNaesinAdminMode(false); document.getElementById(\'linksPopover\').classList.remove(\'open\');"><span>G내신대비 관리자 스튜디오</span><span class="sub">관리</span></button>';
      popHtml += '<button class="pop-item" onclick="openInAppPortalAdmin(false); document.getElementById(\'linksPopover\').classList.remove(\'open\');"><span>시간표·공지 관리자 스튜디오</span><span class="sub">관리</span></button>';
      popHtml += '<button class="pop-item" onclick="jumpQlGattSub(\'promote\'); document.getElementById(\'linksPopover\').classList.remove(\'open\');"><span>반배정 · 승급 관리 스튜디오 (출석부 통합)</span><span class="sub">관리</span></button>';
      if (window.CMS_AUTH_USER && window.CMS_AUTH_USER.role === "admin") {
        popHtml += '<button class="pop-item" onclick="if(typeof openCreverseSyncModal===\'function\') openCreverseSyncModal(); document.getElementById(\'linksPopover\').classList.remove(\'open\');"><span>CREVERSE ERP 자동 출석 연동</span><span class="sub">관리</span></button>';
      }
      popHtml += '<button class="pop-item" onclick="openQrAccessModal(); document.getElementById(\'linksPopover\').classList.remove(\'open\');"><span>QR코드 · 다른 기기 짧은 접속주소</span><span class="sub">열기</span></button>';
      popHtml += '<a class="pop-item" href="' + esc(PORTAL.sheetUrl) + '" target="_blank" rel="noopener"><span>구글 시트 DB 원본 보기</span><span class="sub">열기 ↗</span></a>';

      if ((PORTAL.links || []).length > 0) {
        popHtml += '<div class="pop-divider"></div><div class="pop-sec-label">연동 시스템</div>';
        PORTAL.links.forEach(function(lk) {
          popHtml += '<a class="pop-item" href="' + esc(lk.url) + '" target="_blank" rel="noopener"><span>' + esc(lk.name) + '</span><span class="sub">열기 ↗</span></a>';
        });
      }
      if ((PORTAL.folders || []).length > 0) {
        popHtml += '<div class="pop-divider"></div><div class="pop-sec-label">네트워크 폴더 경로 복사</div>';
        PORTAL.folders.forEach(function(fd) {
          popHtml += '<button class="pop-item" onclick="copyStr(' + JSON.stringify(fd.path).replace(/"/g, '&quot;') + ', ' + JSON.stringify(fd.name).replace(/"/g, '&quot;') + ')"><span>' + esc(fd.name) + '</span><span class="sub">복사</span></button>';
        });
      }
      document.getElementById("popoverBody").innerHTML = popHtml;

      // 최상단 고정 빠른 이동 바 구성 (G반 출석부는 인앱 네이티브 워크스페이스로 승격하여 중복 시트 iframe 제외)
      STATE.validLinks = (PORTAL.links || []).filter(function(lk) {
        if (!lk || !lk.url) return false;
        const nm = String(lk.name || "");
        const u = String(lk.url || "");
        if (nm === "선생님용 웹 포털" || nm.indexOf("출석체크") !== -1 || nm.indexOf("출석관리") !== -1) return false;
        if (nm.indexOf("G반 출석부") !== -1 || u.indexOf("1TRTu55ozYQP9xZRIHN4VROXlGiwXMLdzjcvNTST1ijE") !== -1) return false;
        return true;
      });
      if (!STATE.validLinks.some(function(lk) { return String(lk.name || "").indexOf("피벗") !== -1 || String(lk.url || "").indexOf("mode=pivot") !== -1; })) {
        STATE.validLinks.push({
          name: "반별 성적 피벗",
          url: PARENT_HUB_BASE_URL + "?mode=pivot",
          desc: "전체반 · 반별 성적 피벗 분석"
        });
      }
      renderQuickLaunchBar();

      // 선생님 선택 셀렉트
      const tSel = document.getElementById("teacherSelect");
      tSel.innerHTML = '<option value="">선생님 선택</option>' + (PORTAL.teachers || []).map(function(t) {
        return '<option value="' + esc(t) + '"' + (t === STATE.teacher ? ' selected' : '') + '>' + esc(t) + '</option>';
      }).join("");
      if (STATE.teacher && PORTAL.teachers.indexOf(STATE.teacher) === -1) STATE.teacher = "";
      if (typeof applyPortalAuthToUI_ === "function") applyPortalAuthToUI_();
      syncTeacherUI();

      // 클라이언트 메모리 인덱싱 (날짜/주차 전환 및 실시간 검색 O(1) 고속화)
      PORTAL._byDate = {};
      PORTAL._byWeek = {};
      (PORTAL.timetableBlocks || []).forEach(function(b) {
        if (b.date) {
          if (!PORTAL._byDate[b.date]) PORTAL._byDate[b.date] = [];
          PORTAL._byDate[b.date].push(b);
        }
        if (b.week) {
          if (!PORTAL._byWeek[b.week]) PORTAL._byWeek[b.week] = [];
          PORTAL._byWeek[b.week].push(b);
        }
        const parts = [b.group, b.hall, b.session, b.date, b.day];
        (b.columns || []).forEach(function(c) {
          if (c.name) parts.push(c.name);
          if (c.oldName) parts.push(c.oldName);
        });
        (b.periods || []).forEach(function(p) {
          if (p.time) parts.push(p.time);
          (p.cells || []).forEach(function(cell) {
            if (cell.subject) parts.push(cell.subject);
            if (cell.teacher) parts.push(cell.teacher);
            if (cell.subBadges && cell.subBadges.length) parts.push(cell.subBadges.join(" "));
            if (cell.tchBadges && cell.tchBadges.length) parts.push(cell.tchBadges.join(" "));
          });
        });
        b._searchStr = parts.join(" ").toLowerCase();
      });

      // 기본 주차 및 날짜 자동 매칭 ('자동'이면 오늘 날짜 기준 주차 자동 선택, 특정 주차 고정 시 해당 주차 우선)
      const weeks = PORTAL.weeks || [];
      const td = (typeof formatDailyIso_ === "function" ? formatDailyIso_(new Date()) : "") || PORTAL.today || "";
      const cfgWeek = String(PORTAL.config.defaultWeek || "").trim();
      const isPinnedWeek = Boolean(cfgWeek && cfgWeek !== "자동" && weeks.indexOf(cfgWeek) !== -1);

      const weekBounds = {};
      (PORTAL.timetableBlocks || []).forEach(function(b) {
        if (!b.week || !b.date) return;
        if (!weekBounds[b.week]) weekBounds[b.week] = { min: b.date, max: b.date, dates: [] };
        if (b.date < weekBounds[b.week].min) weekBounds[b.week].min = b.date;
        if (b.date > weekBounds[b.week].max) weekBounds[b.week].max = b.date;
        if (weekBounds[b.week].dates.indexOf(b.date) === -1) weekBounds[b.week].dates.push(b.date);
      });

      if (!STATE._userPickedWeek || !STATE.selectedWeek || weeks.indexOf(STATE.selectedWeek) === -1) {
        if (isPinnedWeek) {
          STATE.selectedWeek = cfgWeek;
        } else {
          let autoWeek = "";
          for (let i = 0; i < weeks.length; i++) {
            const wb = weekBounds[weeks[i]];
            if (wb && td >= wb.min && td <= wb.max) { autoWeek = weeks[i]; break; }
          }
          if (!autoWeek) {
            for (let i = 0; i < weeks.length; i++) {
              const wb = weekBounds[weeks[i]];
              if (wb && wb.min >= td) { autoWeek = weeks[i]; break; }
            }
          }
          STATE.selectedWeek = autoWeek || weeks[weeks.length - 1] || "";
        }
      }
      document.getElementById("weeklySelect").innerHTML = weeks.map(function(w) {
        return '<option value="' + esc(w) + '"' + (w === STATE.selectedWeek ? ' selected' : '') + '>' + esc(w) + '</option>';
      }).join("");
      syncWeeklyStepperUI();

      // 기본 날짜
      if (!STATE._userPickedDate || !STATE.selectedDate) {
        const wb = weekBounds[STATE.selectedWeek];
        if (isPinnedWeek && wb && wb.dates.length) {
          wb.dates.sort();
          STATE.selectedDate = wb.dates.indexOf(td) !== -1 ? td : wb.dates[0];
        } else {
          const dates = PORTAL.dates || [];
          if (dates.indexOf(td) !== -1) STATE.selectedDate = td;
          else {
            const next = dates.find(function(d) { return d >= td; });
            STATE.selectedDate = next || dates[dates.length - 1] || td;
          }
        }
      }
      if (STATE.selectedDate) {
        const p = STATE.selectedDate.split("-").map(Number);
        STATE.calYear = p[0];
        STATE.calMonth = p[1];
      }
    }

    // =========================================================================
    // 최상단 빠른 이동 바 & 초고속 워크스페이스 전환 엔진
    // =========================================================================
    function isGoogleSheetsUrl(url) {
      return String(url || "").indexOf("docs.google.com/spreadsheets") !== -1;
    }

    function getGoogleSheetsAppUrl(url) {
      const raw = String(url || "").trim();
      if (!isGoogleSheetsUrl(raw)) return raw;
      return raw.replace(/^https?:\/\//i, "googlesheets://");
    }

    function mapExternalUrlToV2Static_(rawUrl) {
      if (!window.__CMS_STANDALONE_V2__ || !rawUrl) return rawUrl;
      try {
        const u = new URL(rawUrl, window.location.href);
        const mode = String(u.searchParams.get("mode") || "").trim().toLowerCase();
        const qs = u.search || "";
        // Project A: 메인 학원ERP (성적입력 · 출석부 · 반관리 · 시간표)
        if (rawUrl.indexOf("AKfycbx7QEuEb8iB567wwockrJQSv4-XSJB2Dz09HwrPrtslfclueK8oj1_PPM43hwtZ9CaxCQ") !== -1) {
          if (mode === "attendance") return "./ext/erp/attendance.html" + qs;
          if (mode === "manage") return "./ext/erp/manage.html" + (qs ? qs + "&inportal=1" : "?inportal=1");
          if (mode === "timetable") return "./ext/erp/timetable.html" + qs;
          if (mode === "stu_tt") return "./ext/erp/stu_timetable.html" + qs;
          return "./ext/erp/index.html" + qs;
        }
        // Project B: CMS수학성적표 (교사용 리포트 · 교사용 피벗 · 학부모 포털)
        if (rawUrl.indexOf("AKfycbwAl0BI3gBhr85Na-zaixCsEBhP2Xyb_rQNeVMMNls-0zTc-4mMQjRTI5Lm--I4rdd0") !== -1) {
          if (mode === "teacher") return "./ext/math/teacher.html" + qs;
          if (mode === "pivot") return "./ext/math/pivot.html" + qs;
          if (mode === "hub") return "./ext/math/hub.html" + (qs ? qs + "&inportal=1" : "?inportal=1");
          return "./ext/math/index.html" + qs;
        }
        // Project D: 과학성적표 (교사 · 피벗 · 출석부 · 반관리 · 성적입력 · 문제은행)
        if (rawUrl.indexOf("AKfycbxyDBQfgcOKqV-NHoKqIY1NzweWWwl6Z6BZTd7Q_Gl978iutti10gN7aQVCm-T5kTv-EA") !== -1 ||
            rawUrl.indexOf("cholonglim.github.io") !== -1) {
          const pth = String(u.pathname || "").toLowerCase();
          if (mode === "teacher" || pth.indexOf("/teacher") === 0) return "./ext/science/teacher.html" + qs;
          if (mode === "pivot" || pth.indexOf("/pivot") === 0) return "./ext/science/pivot.html" + qs;
          if (mode === "attendance" || pth.indexOf("/att") === 0) return "./ext/science/attendance.html" + qs;
          if (mode === "manage" || pth.indexOf("/manage") === 0) return "./ext/science/manage.html" + qs;
          if (mode === "input" || pth.indexOf("/input") === 0) return "./ext/science/input.html" + qs;
          if (mode === "testbank" || pth.indexOf("/bank") === 0) return "./ext/science/testbank.html" + qs;
          return "./ext/science/teacher.html" + qs;
        }
      } catch (_) {}
      return rawUrl;
    }

    function getEffectiveExtUrl(lk) {
      if (!lk || !lk.url) return "";
      const rawUrl = String(lk.url).trim();
      if (window.__CMS_STANDALONE_V2__) {
        const mapped = mapExternalUrlToV2Static_(rawUrl);
        if (mapped !== rawUrl) return mapped;
      }
      // 구글 시트(G반 출석부) 임베드 시 모드별 최적화:
      // - minimal (아이패드 기본): 상단 툴바/메뉴바를 모두 생략하고 본문 표 + 하단 시트탭만 렌더링하여 터치 프레임 드랍 최소화
      // - demo (PC 기본): 상단 드라이브 제목 헤더만 생략하고 서식 툴바 + 수식창 + 하단 시트탭 유지
      // - full: 전체 메뉴바 표시
      if (isGoogleSheetsUrl(rawUrl) && STATE.sheetMode !== "full") {
        if (rawUrl.indexOf("rm=") === -1) {
          const hashParts = rawUrl.split("#");
          const base = hashParts[0];
          const hash = hashParts[1] ? "#" + hashParts[1] : "";
          const sep = base.indexOf("?") !== -1 ? "&" : "?";
          const rmVal = STATE.sheetMode === "minimal" ? "minimal" : "demo";
          return base + sep + "rm=" + rmVal + hash;
        }
      }
      return rawUrl;
    }

    function cycleSheetRenderMode() {
      const order = ["full", "demo", "minimal"];
      const curIdx = order.indexOf(STATE.sheetMode);
      STATE.sheetMode = order[(curIdx + 1) % order.length];
      localStorage.setItem("CMS_SHEET_RENDER_MODE_V2", STATE.sheetMode);
      syncQuickLaunchActiveUI();
      reloadActiveExtFrame();
    }

    function syncStudioAtmosphereUI() {
      const isPortalStudio = STATE.workspace === "portal_admin";
      const isNaesinStudio = STATE.workspace === "naesin" && (typeof NS_STATE !== "undefined" && Boolean(NS_STATE.isAdmin));
      const isGattStudio = STATE.workspace === "gatt" && (typeof GA_STATE !== "undefined" && Boolean(GA_STATE.isAdmin));
      const isStudio = isPortalStudio || isNaesinStudio || isGattStudio;
      if (typeof document !== "undefined" && document.body && document.body.classList) {
        document.body.classList.toggle("studio-mode-active", isStudio);
      }
      const pAdmSb = document.getElementById("qlBtn_portal_admin");
      if (pAdmSb && pAdmSb.classList) pAdmSb.classList.toggle("studio-active", isPortalStudio);
      const nsSb = document.getElementById("qlBtn_naesin");
      if (nsSb && nsSb.classList) nsSb.classList.toggle("studio-active", isNaesinStudio);
      const gaSb = document.getElementById("qlBtn_gatt");
      if (gaSb && gaSb.classList) gaSb.classList.toggle("studio-active", isGattStudio);
    }

    function openContextPortalEditor_(mode, triggerBtn) {
      let ctx = { source: mode || "daily", tab: "tt" };
      if (mode === "monthly") {
        const y = STATE.calYear || new Date().getFullYear();
        const m = STATE.calMonth || (new Date().getMonth() + 1);
        ctx = {
          source: "monthly",
          tab: "notices",
          yearMonth: y + "-" + ("0" + m).slice(-2),
          monthLabel: y + "년 " + m + "월"
        };
      } else if (mode === "weekly") {
        ctx = {
          source: "weekly",
          tab: "tt",
          week: STATE.selectedWeek || "",
          dayFilter: "ALL"
        };
      } else {
        const d = STATE.selectedDate || (PORTAL && PORTAL.today) || "";
        const wk = (typeof findPortalWeekForDate_ === "function" ? findPortalWeekForDate_(d) : "") || STATE.selectedWeek || "";
        const mon = (typeof getDailyMondayIso_ === "function" && d) ? getDailyMondayIso_(d) : "";
        const lbl = (typeof heroDateLabel === "function" && d) ? heroDateLabel(d) : d;
        ctx = {
          source: "daily",
          tab: "tt",
          week: wk,
          mondayIso: mon,
          dayFilter: d || "ALL",
          dateStr: d,
          dateLabel: lbl
        };
      }
      if (typeof openInAppPortalAdminContext === "function") {
        openInAppPortalAdminContext(ctx, triggerBtn);
      } else if (typeof openInAppPortalAdminToTab === "function") {
        openInAppPortalAdminToTab(ctx.tab, triggerBtn);
      }
    }

    function syncAdminModeButtonsUI() {
      const verified = (typeof NS_ADMIN_SESSION_VERIFIED !== "undefined" && Boolean(NS_ADMIN_SESSION_VERIFIED));
      const pAdm = document.getElementById("adminNavBtn");
      if (pAdm && pAdm.classList) pAdm.classList.toggle("is-unlocked", verified);
      ["dailyEditTabBtn", "weeklyEditTabBtn", "monthlyEditTabBtn"].forEach(function(id) {
        const el = document.getElementById(id);
        if (el && el.classList) el.classList.toggle("is-unlocked", verified);
      });
      const nAdm = document.getElementById("nsAdminModeBtn");
      if (nAdm && nAdm.classList) nAdm.classList.toggle("is-unlocked", verified && !(typeof NS_STATE !== "undefined" && NS_STATE.isAdmin));
      const gAdm = document.getElementById("gaAdminModeBtn");
      if (gAdm && gAdm.classList) gAdm.classList.toggle("is-unlocked", verified && !(typeof GA_STATE !== "undefined" && GA_STATE.isAdmin));
    }

    function openCmsMobileSidebar() {
      const wrap = document.getElementById("quickLaunchWrap");
      const bd = document.getElementById("cmsSbBackdrop");
      if (wrap && wrap.classList) wrap.classList.add("mobile-open");
      if (bd && bd.classList) bd.classList.add("open");
    }

    function closeCmsMobileSidebar() {
      const wrap = document.getElementById("quickLaunchWrap");
      const bd = document.getElementById("cmsSbBackdrop");
      if (wrap && wrap.classList) wrap.classList.remove("mobile-open");
      if (bd && bd.classList) bd.classList.remove("open");
    }

    function toggleCmsSidebarCollapsed() {
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        closeCmsMobileSidebar();
        return;
      }
      if (!document.body || !document.body.classList) return;
      const collapsed = document.body.classList.toggle("cms-sb-collapsed");
      try { localStorage.setItem("CMS_SIDEBAR_COLLAPSED_V1", collapsed ? "1" : "0"); } catch (_) {}
      if (typeof applyTextScale === "function") applyTextScale(STATE.textScale, true);
      setTimeout(syncExtWorkspaceBounds, 40);
      setTimeout(syncExtWorkspaceBounds, 210);
    }

    function toggleCmsFolderPopover(ev) {
      if (ev) ev.stopPropagation();
      const wrap = document.getElementById("cmsFolderPopWrap");
      if (wrap && wrap.classList) wrap.classList.toggle("open");
    }

    function closeAllQlDropdowns() {
      closeCmsMobileSidebar();
      const fp = document.getElementById("cmsFolderPopWrap");
      if (fp && fp.classList) fp.classList.remove("open");
      const bp = document.getElementById("cmsBridgePopWrap");
      if (bp && bp.classList) bp.classList.remove("open");
    }

    function jumpQlPortalSub(viewKey) {
      closeAllQlDropdowns();
      if (viewKey === "stutt") {
        switchGlobalWorkspace("stutt");
        return;
      }
      if (STATE.workspace === "portal_admin" && typeof exitInAppPortalAdmin === "function") {
        exitInAppPortalAdmin(false);
      } else if (STATE.workspace !== "portal") {
        switchGlobalWorkspace("portal", { spaView: viewKey || STATE.view || "daily" });
      }
      if (viewKey && typeof switchView === "function") {
        switchView(viewKey);
      }
      syncQuickLaunchActiveUI();
    }

    function jumpQlGattSub(gaTabKey) {
      closeAllQlDropdowns();
      const targetTab = gaTabKey || "class";
      const applyGaTab_ = function() {
        if (typeof window.gaResetToTodayAndRefresh_ === "function") {
          window.gaResetToTodayAndRefresh_(false);
        }
        if (gaTabKey && typeof setGaMainTab === "function") {
          setGaMainTab(gaTabKey);
        }
        syncQuickLaunchActiveUI();
      };
      if (STATE.workspace !== "gatt") {
        if (gaTabKey && gaTabKey !== "promote" && typeof GA_STATE !== "undefined") {
          GA_STATE.mainTab = gaTabKey;
        }
        if (typeof window.gaResetToTodayAndRefresh_ === "function") {
          window.gaResetToTodayAndRefresh_(false);
        }
        switchGlobalWorkspace("gatt", { spaSub: targetTab });
        if (typeof setGaMainTab === "function") {
          applyGaTab_();
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("GAttendanceView", function(ok) {
            if (ok && STATE.workspace === "gatt") applyGaTab_();
          });
        }
      } else {
        if (typeof cmsRecordSpaHistory_ === "function") cmsRecordSpaHistory_("push", { ws: "gatt", sub: targetTab });
        if (typeof setGaMainTab === "function") applyGaTab_();
        else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("GAttendanceView", function(ok) {
            if (ok && STATE.workspace === "gatt") applyGaTab_();
          });
        }
      }
      syncQuickLaunchActiveUI();
    }

    function jumpQlMattSub(maViewKey) {
      closeAllQlDropdowns();
      const targetView = maViewKey || "class";
      const applyMaView_ = function() {
        if (typeof window.maResetToTodayAndRefresh_ === "function") {
          window.maResetToTodayAndRefresh_(false);
        }
        if (maViewKey && typeof maSetView_ === "function") maSetView_(maViewKey);
        syncQuickLaunchActiveUI();
      };
      if (STATE.workspace !== "matt") {
        if (maViewKey && typeof MA_STATE !== "undefined") MA_STATE.view = maViewKey;
        if (typeof window.maResetToTodayAndRefresh_ === "function") {
          window.maResetToTodayAndRefresh_(false);
        }
        switchGlobalWorkspace("matt", { spaSub: targetView });
        if (typeof maSetView_ === "function") applyMaView_();
        else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("MAttendanceView", function(ok) {
            if (ok && STATE.workspace === "matt") applyMaView_();
          });
        }
      } else {
        if (typeof cmsRecordSpaHistory_ === "function") cmsRecordSpaHistory_("push", { ws: "matt", sub: targetView });
        if (typeof maSetView_ === "function") applyMaView_();
        else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("MAttendanceView", function(ok) {
            if (ok && STATE.workspace === "matt") applyMaView_();
          });
        }
      }
      syncQuickLaunchActiveUI();
    }

    // 중등 내신 듀얼 트랙 전역 관리자: G반(중2 · 2026_2_FINAL) ↔ M반(중1 · 2026_2_FINAL_M)
    window.CMS_NAESIN_TRACK = (function() {
      try {
        const saved = localStorage.getItem("cms_naesin_track_v1");
        if (saved === "M" || saved === "G") return saved;
      } catch (_) {}
      return "G";
    })();
    window.cmsGetNaesinTrack_ = function() {
      return window.CMS_NAESIN_TRACK === "M" ? "M" : "G";
    };
    window.cmsGetNaesinSeasonCode_ = function() {
      return window.CMS_NAESIN_TRACK === "M" ? "2026_2_FINAL_M" : "2026_2_FINAL";
    };
    window.cmsSyncNaesinTrackUI_ = function() {
      const trk = window.cmsGetNaesinTrack_();
      document.querySelectorAll(".cms-ns-track-btn[data-track]").forEach(function(b) {
        b.classList.toggle("active", b.getAttribute("data-track") === trk);
      });
      const nsGrp = document.querySelector('#quickLaunchBar .cms-sb-group[data-sec="naesin"]');
      if (nsGrp) nsGrp.setAttribute("data-ns-trk", trk);
      if (typeof syncQuickLaunchActiveUI === "function") syncQuickLaunchActiveUI();
    };
    window.cmsSetNaesinTrack_ = function(nextTrack, silent) {
      const trk = String(nextTrack || "G").toUpperCase() === "M" ? "M" : "G";
      const prev = window.CMS_NAESIN_TRACK;
      window.CMS_NAESIN_TRACK = trk;
      try { localStorage.setItem("cms_naesin_track_v1", trk); } catch (_) {}
      window.cmsSyncNaesinTrackUI_();
      const sc = window.cmsGetNaesinSeasonCode_();
      if (!silent && prev !== trk && typeof toast === "function") {
        toast(trk === "M" ? "🎯 중등 내신 전환: M반 (중1 · 2026년 M반)" : "🎯 중등 내신 전환: G반 (중2 · 영재입시)");
      }
      if (typeof window.noSwitchSeasonTrack_ === "function") {
        const isOmrVis = typeof STATE !== "undefined" && (STATE.workspace === "naesinomr" || STATE.workspace === "naesin_today");
        window.noSwitchSeasonTrack_(sc, !isOmrVis);
      }
      if (typeof NS_STATE !== "undefined" && (NS_STATE.seasonCode !== sc || (typeof NAESIN !== "undefined" && !NAESIN))) {
        if (typeof window.onNaesinSeasonChange === "function" && typeof STATE !== "undefined" && STATE.workspace === "naesin") {
          window.onNaesinSeasonChange(sc, null, true);
        } else {
          NS_STATE.seasonCode = sc;
          if (typeof NAESIN !== "undefined") NAESIN = null;
        }
      }
      if (typeof window.npOnTrackChanged_ === "function") {
        window.npOnTrackChanged_(trk, sc);
      }
      if (typeof window.ngOnTrackChanged_ === "function") {
        window.ngOnTrackChanged_(trk);
      }
    };

    window.openNaesinOmrEntry = function(mode, optTab, opt) {
      closeAllQlDropdowns();
      const m = (mode === "today") ? "today" : "omr";
      const targetWs = (m === "today") ? "naesin_today" : "naesinomr";
      window.__PENDING_NO_MODE__ = m;
      window.__PENDING_NO_TAB__ = optTab || "";
      if (STATE.workspace === targetWs && typeof noApplyWorkspaceMode_ === "function") {
        noApplyWorkspaceMode_(m, optTab || "");
        syncQuickLaunchActiveUI();
        return;
      }
      switchGlobalWorkspace(targetWs, opt);
      if (typeof noApplyWorkspaceMode_ === "function") {
        noApplyWorkspaceMode_(m, optTab || "");
      }
      syncQuickLaunchActiveUI();
    };

    window.openNaesinBoosterFromBrief_ = function(trackKey) {
      const trk = (String(trackKey || "").toUpperCase() === "M") ? "M" : "G";
      if (typeof window.cmsSetNaesinTrack_ === "function" && typeof window.cmsGetNaesinTrack_ === "function" && window.cmsGetNaesinTrack_() !== trk) {
        window.cmsSetNaesinTrack_(trk);
      }
      if (typeof window.openNaesinOmrEntry === "function") {
        window.openNaesinOmrEntry("today", "booster");
      }
    };

    window.cmsRefreshBoosterBriefAlert_ = function() {
      if (typeof google === "undefined" || !google.script || !google.script.run) return;
      google.script.run
        .withSuccessHandler(function(res) {
          if (res && typeof PORTAL !== "undefined" && PORTAL) {
            if (!PORTAL.naesinBrief) PORTAL.naesinBrief = { byDate: {} };
            PORTAL.naesinBrief.boosterAlert = res;
            if (typeof STATE !== "undefined" && STATE && STATE.workspace === "portal" && STATE.view === "daily" && typeof renderDailyView === "function") {
              renderDailyView();
            }
          }
        })
        .getNaesinBoosterBriefingSummary(true);
    };

    function jumpQlNaesinSub(nsTabKey) {
      closeAllQlDropdowns();
      if (nsTabKey === "attendance") {
        openNaesinOmrEntry("today");
        return;
      }
      if (nsTabKey === "schoolvac") {
        switchGlobalWorkspace("schoolvac");
        return;
      }
      const applyNsTab_ = function() {
        if (nsTabKey && typeof switchNaesinTab === "function") {
          switchNaesinTab(nsTabKey);
        }
        syncQuickLaunchActiveUI();
      };
      if (STATE.workspace !== "naesin") {
        if (nsTabKey && typeof NS_STATE !== "undefined") {
          NS_STATE.tab = nsTabKey;
        }
        switchGlobalWorkspace("naesin", { spaSub: nsTabKey || "timeline" });
        if (typeof switchNaesinTab === "function") {
          applyNsTab_();
        } else if (nsTabKey && typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("NaesinView", function(ok) {
            if (ok && STATE.workspace === "naesin") applyNsTab_();
          });
        }
      } else if (typeof switchNaesinTab === "function") {
        if (typeof cmsRecordSpaHistory_ === "function") cmsRecordSpaHistory_("push", { ws: "naesin", sub: nsTabKey || "timeline" });
        applyNsTab_();
      } else if (nsTabKey && typeof ensurePortalLazyPartial_ === "function") {
        if (typeof cmsRecordSpaHistory_ === "function") cmsRecordSpaHistory_("push", { ws: "naesin", sub: nsTabKey || "timeline" });
        ensurePortalLazyPartial_("NaesinView", function(ok) {
          if (ok && STATE.workspace === "naesin") applyNsTab_();
        });
      }
      syncQuickLaunchActiveUI();
    }

    function jumpQlExtLink(extKey) {
      closeAllQlDropdowns();
      switchGlobalWorkspace(extKey);
    }

    function jumpQlParentHub() {
      closeAllQlDropdowns();
      switchGlobalWorkspace("parenthub");
    }

    function onClickQuickLaunchPortal() {
      closeAllQlDropdowns();
      if (STATE.workspace === "portal_admin" && typeof exitInAppPortalAdmin === "function") {
        exitInAppPortalAdmin(false);
        return;
      }
      switchGlobalWorkspace("portal");
      if (typeof switchView === "function") switchView("daily");
    }

    function cmsSbSvg_(paths) {
      return '<svg class="cms-sb-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
    }

    function renderQuickLaunchBar() {
      const validLinks = STATE.validLinks || [];
      const qlWrap = document.getElementById("quickLaunchWrap");
      const qlBar = document.getElementById("quickLaunchBar");
      if (!qlWrap || !qlBar) return;

      qlWrap.style.display = "flex";
      const brandName = (PORTAL && PORTAL.config && PORTAL.config.title) ? PORTAL.config.title : "CMS 평촌";
      const brandSub = (PORTAL && PORTAL.config && PORTAL.config.subtitle) ? PORTAL.config.subtitle : "교사 통합 포털";

      const icSun = cmsSbSvg_('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>');
      const icGrid = cmsSbSvg_('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M9 9.5v10.5M15 9.5v10.5"/>');
      const icCal = cmsSbSvg_('<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M8 2.8v3.4M16 2.8v3.4M3 10h18"/>');
      const icBook = cmsSbSvg_('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>');
      const icUserClock = cmsSbSvg_('<circle cx="9" cy="7" r="3.5"/><path d="M3 20v-1.5a4.5 4.5 0 0 1 9 0V20"/><circle cx="17.5" cy="15.5" r="3.5"/><path d="M17.5 14v1.6l1.1.8"/>');
      const icCheck = cmsSbSvg_('<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>');
      const icSwap = cmsSbSvg_('<path d="M17 3l4 4-4 4"/><path d="M3 7h18"/><path d="M7 21l-4-4 4-4"/><path d="M21 17H3"/>');
      const icSchool = cmsSbSvg_('<path d="M3 10l9-6 9 6"/><path d="M5 10v9h14v-9"/><path d="M9 19v-5h6v5"/>');
      const icClipboard = cmsSbSvg_('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5h6V4"/><path d="M9 10h6M9 14h6"/>');
      const icScan = cmsSbSvg_('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M4 16v3a1 1 0 0 0 1 1h3M16 20h3a1 1 0 0 0 1-1v-3"/><circle cx="12" cy="12" r="2.6"/>');
      const icSpark = cmsSbSvg_('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15l2 2 4-4"/>');
      const icChart = cmsSbSvg_('<path d="M3 20h18"/><rect x="6" y="12" width="3" height="5" rx="0.5"/><rect x="11" y="8" width="3" height="9" rx="0.5"/><rect x="16" y="5" width="3" height="12" rx="0.5"/>');
      const icPen = cmsSbSvg_('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>');
      const icLayers = cmsSbSvg_('<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/>');
      const icExt = cmsSbSvg_('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 14l3-3 3 2.5L17 9"/>');
      const icParent = cmsSbSvg_('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>');
      const icShield = cmsSbSvg_('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>');
      const icTrophy = cmsSbSvg_('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>');
      const icBoard = cmsSbSvg_('<rect x="2.5" y="4" width="19" height="13.5" rx="2.5"/><path d="M8.5 20.5h7M12 17.5v3"/><path d="M6 11h2.4l1.5-3 2.2 5.6 1.6-2.6H18"/>');
      const icVideo = cmsSbSvg_('<rect x="2.5" y="5.5" width="13.5" height="13" rx="2.2"/><polygon points="8 9.8 12.2 12 8 14.2 8 9.8" fill="currentColor" stroke="none"/><path d="M16 10.2l5.5-3.2v10L16 13.8"/>');
      const icTarget = cmsSbSvg_('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>');
      const icGradCap = cmsSbSvg_('<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12.5v5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-5"/>');
      const icGridEdit = cmsSbSvg_('<rect x="3" y="4" width="14" height="16" rx="2"/><path d="M3 9h14M8 9v11"/><path d="M15.5 14.5l4.2-4.2 1.8 1.8-4.2 4.2-2.2.4.4-2.2z"/>');
      const icUserReport = cmsSbSvg_('<circle cx="9" cy="7.5" r="3.2"/><path d="M3 20v-1.4a4.5 4.5 0 0 1 9 0V20"/><path d="M15 9h6M15 13h6M15 17h4"/>');
      const icPivot = cmsSbSvg_('<rect x="3" y="3.5" width="18" height="17" rx="2"/><path d="M3 9h18M9.5 9v11.5M15.5 9v11.5M9.5 14.5h11.5"/>');
      const icChev = '<svg class="cms-sb-sec-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
      const icMonoG = '<span class="cms-sb-mono is-g" aria-hidden="true">G</span>';
      const icMonoM = '<span class="cms-sb-mono is-m" aria-hidden="true">M</span>';

      // 사용자 접힘 상태 복원 (기본값: 5대 구역 모두 펼침)
      let foldedMap = {};
      try {
        const rawFold = localStorage.getItem("cms_sb_folded_secs_v1");
        if (rawFold) foldedMap = JSON.parse(rawFold) || {};
      } catch (_) {}
      function sbGroupOpen_(secKey, label, count, extraAttr) {
        const isF = Boolean(foldedMap[secKey]);
        return '<div class="cms-sb-group' + (isF ? ' is-folded' : '') + '" data-sec="' + secKey + '"' + (extraAttr || '') + '>' +
          '<button type="button" class="cms-sb-sec-hdr" onclick="toggleCmsSbSection_(\'' + secKey + '\')" aria-expanded="' + (!isF ? 'true' : 'false') + '" title="' + esc(label) + ' 구역 접기/펼치기">' +
            '<span class="cms-sb-sec-hdr-l"><span class="cms-sb-sec-bar" aria-hidden="true"></span><span>' + esc(label) + '</span></span>' +
            '<span class="cms-sb-sec-hdr-r"><span class="cms-sb-sec-cnt">' + count + '</span>' + icChev + '</span>' +
          '</button>' +
          '<div class="cms-sb-group-body">';
      }

      let html = '';

      // 1. 사이드바 브랜드 헤더 + 접기 버튼
      html += '<div class="cms-sb-head">' +
        '<button type="button" class="cms-sb-brand" onclick="onClickQuickLaunchPortal()" title="오늘 브리핑 홈으로 이동">' +
          '<span class="cms-sb-logo">C</span>' +
          '<span class="cms-sb-brand-txt">' +
            '<span class="cms-sb-brand-name" id="brandTitle">' + esc(brandName) + '</span>' +
            '<span class="cms-sb-brand-sub" id="brandSubtitle">' + esc(brandSub) + '</span>' +
          '</span>' +
        '</button>' +
        '<button type="button" class="cms-sb-toggle-btn" onclick="toggleCmsSidebarCollapsed()" title="사이드바 접기/펼치기 (⌘B)" aria-label="사이드바 접기/펼치기">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M9 3v18"/></svg>' +
        '</button>' +
      '</div>';

      // 2. ⌘K 빠른 이동 버튼
      html += '<div class="cms-sb-search-wrap">' +
        '<button type="button" class="cms-sb-cmd-btn" onclick="openCmsCmdPalette()" title="메뉴 · 기능 · 폴더 빠른 검색 (⌘K)">' +
          '<span class="cms-sb-cmd-left">' +
            '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>' +
            '<span class="cms-sb-cmd-text">빠른 이동</span>' +
          '</span>' +
          '<span class="cms-sb-kbd">⌘K</span>' +
        '</button>' +
      '</div>';

      // 3. 5대 업무 도메인 카드 (직관적 컬러 구분 · 클릭 접기/펼치기 · 고유 아이콘)
      html += '<nav class="cms-sb-scroll" aria-label="주요 워크스페이스">';

      // 그룹 1: 브리핑 · 일정 (인디고)
      html += sbGroupOpen_("briefing", "브리핑 · 일정", 4) +
        '<button type="button" id="qlBtn_portal" class="cms-sb-item" data-ql-item="portal_daily" title="오늘 브리핑" onclick="jumpQlPortalSub(\'daily\')">' +
          '<span class="cms-sb-item-main">' + icSun + '<span class="cms-sb-label">오늘 브리핑</span></span>' +
          '<span class="cms-sb-badge" id="vtBadgeDaily" style="display:none;"></span>' +
        '</button>' +
        '<button type="button" class="cms-sb-item" data-ql-item="portal_weekly" title="주간 시간표" onclick="jumpQlPortalSub(\'weekly\')">' +
          '<span class="cms-sb-item-main">' + icGrid + '<span class="cms-sb-label">주간 시간표</span></span>' +
        '</button>' +
        '<button type="button" class="cms-sb-item" data-ql-item="portal_monthly" title="월간 일정" onclick="jumpQlPortalSub(\'monthly\')">' +
          '<span class="cms-sb-item-main">' + icCal + '<span class="cms-sb-label">월간 일정</span></span>' +
          '<span class="cms-sb-badge" id="vtBadgeMonthly" style="display:none;"></span>' +
        '</button>' +
        '<button type="button" class="cms-sb-item" data-ql-item="portal_meeting" title="회의 · 규정" onclick="jumpQlPortalSub(\'meeting\')">' +
          '<span class="cms-sb-item-main">' + icBook + '<span class="cms-sb-label">회의 · 규정</span></span>' +
          '<span class="cms-sb-badge" id="vtBadgeMeeting" style="display:none;"></span>' +
        '</button>' +
      '</div></div>';

      // 그룹 2: 입시전략 (바이올렛)
      html += sbGroupOpen_("admission", "입시전략", 4) +
        '<button type="button" id="qlBtn_admission_board" class="cms-sb-item" data-ql-item="admission_board" title="영재학교·과학고 실시간 합격예측 전광판 (26·27 실증 239명 + 내신 B/C 연동 · 교사 전용)" onmouseenter="cmsWarmWorkspace_(\'admission_board\')" onclick="closeAllQlDropdowns(); switchGlobalWorkspace(\'admission_board\');">' +
          '<span class="cms-sb-item-main">' + icTarget + '<span class="cms-sb-label">합격예측 전광판</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_admission_docs" class="cms-sb-item" data-ql-item="admission_docs" title="학생별 생기부·추천서·11개교 공식 자소서 글자수 자동체크 · 네온 엑스트라 하이 AI 전략 저장" onmouseenter="cmsWarmWorkspace_(\'admission_docs\')" onclick="closeAllQlDropdowns(); switchGlobalWorkspace(\'admission_docs\');">' +
          '<span class="cms-sb-item-main">' + icClipboard + '<span class="cms-sb-label">입시서류 · 자소서</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_naesingrade" class="cms-sb-item" data-ql-item="naesingrade" title="실제 학교 중간·기말고사 점수 입력 · 학교별 통계 · 입시 내신 연동" onmouseenter="cmsWarmWorkspace_(\'naesingrade\')" onclick="closeAllQlDropdowns(); switchGlobalWorkspace(\'naesingrade\');">' +
          '<span class="cms-sb-item-main">' + icChart + '<span class="cms-sb-label">학교 시험 성적</span></span>' +
        '</button>' +
        '<button type="button" class="cms-sb-item" data-ql-item="portal_admission" title="영재학교 · 과학고 역대 입시실적" onclick="jumpQlPortalSub(\'admission\')">' +
          '<span class="cms-sb-item-main">' + icTrophy + '<span class="cms-sb-label">영재·과고 입시실적</span></span>' +
          '<span class="cms-sb-badge" id="vtBadgeAdmission" style="display:none;"></span>' +
        '</button>' +
      '</div></div>';

      // 그룹 3: 출석 · 학생 (에메랄드)
      html += sbGroupOpen_("attendance", "출석 · 학생", 6) +
        '<button type="button" id="qlBtn_absence_board" class="cms-sb-item" data-ql-item="absence_board" title="실시간 총 결석 현황 전광판 (G반·M반·내신 통합 · 전광판 풀스크린)" onmouseenter="cmsWarmWorkspace_(\'absence_board\')" onclick="closeAllQlDropdowns(); switchGlobalWorkspace(\'absence_board\'); if(typeof window.abResetToTodayAndRefresh_===\'function\') window.abResetToTodayAndRefresh_();">' +
          '<span class="cms-sb-item-main">' + icBoard + '<span class="cms-sb-label">총 결석 전광판</span></span>' +
          '<span class="cms-sb-badge" id="vtBadgeAbsenceBoard" style="display:none;"></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_gatt_video" class="cms-sb-item" data-ql-item="gatt_video" title="결석 학생 보강 영상링크(YouTube) · 수업 교안(PDF) 등록 및 안내문자 관리 (G반 ↔ M반 전환 지원)" onmouseenter="if(typeof prefetchGAttendanceSilently===\'function\') prefetchGAttendanceSilently()" onclick="jumpQlGattSub(\'video\')">' +
          '<span class="cms-sb-item-main">' + icVideo + '<span class="cms-sb-label">영상링크 · 교안</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_gatt" class="cms-sb-item" data-ql-item="gatt_main" title="G반 통합 출석부 (수업·영상·독서실·연명부)" onmouseenter="if(typeof prefetchGAttendanceSilently===\'function\') prefetchGAttendanceSilently()" onclick="jumpQlGattSub(\'class\')">' +
          '<span class="cms-sb-item-main">' + icMonoG + '<span class="cms-sb-label">G반 통합 출석부</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_matt" class="cms-sb-item" data-ql-item="matt_main" title="M반 통합 출석부 (출결·과제 A~M·오답 2~0·M내신 연동)" onmouseenter="cmsWarmWorkspace_(\'matt\')" onclick="jumpQlMattSub(\'class\')">' +
          '<span class="cms-sb-item-main">' + icMonoM + '<span class="cms-sb-label">M반 통합 출석부</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_stutt" class="cms-sb-item" data-ql-item="stutt" title="학생별 시간표 · 보강영상 (G반·M반)" onmouseenter="if(typeof prefetchStudentTimetableSilently===\'function\') prefetchStudentTimetableSilently()" onclick="jumpQlPortalSub(\'stutt\')">' +
          '<span class="cms-sb-item-main">' + icUserClock + '<span class="cms-sb-label">학생별 시간표</span></span>' +
        '</button>' +
        '<button type="button" class="cms-sb-item" data-ql-item="gatt_promote" title="반배정 · 다음 STEP 승급 관리" onclick="jumpQlGattSub(\'promote\')">' +
          '<span class="cms-sb-item-main">' + icSwap + '<span class="cms-sb-label">반배정 · 승급</span></span>' +
        '</button>' +
      '</div></div>';

      // 그룹 4: 중등 내신 (블루[G반] ↔ 에메랄드[M반] 동적 액센트 + G/M 1클릭 전환)
      const curNsTrk = typeof window.cmsGetNaesinTrack_ === "function" ? window.cmsGetNaesinTrack_() : "G";
      html += sbGroupOpen_("naesin", "중등 내신", 4, ' data-ns-trk="' + curNsTrk + '"') +
        '<div class="cms-ns-track-seg" role="group" aria-label="중등 내신 계열 전환">' +
          '<button type="button" class="cms-ns-track-btn is-g' + (curNsTrk === "G" ? ' active' : '') + '" data-track="G" onclick="cmsSetNaesinTrack_(\'G\')" title="영재입시 G반 · 중2 내신대비 (2026_2_FINAL)">G반<span class="trk-sub"> (중2)</span></button>' +
          '<button type="button" class="cms-ns-track-btn is-m' + (curNsTrk === "M" ? ' active' : '') + '" data-track="M" onclick="cmsSetNaesinTrack_(\'M\')" title="경시반 2026년 M반 · 중1 내신대비 (2026_2_FINAL_M)">M반<span class="trk-sub"> (중1)</span></button>' +
        '</div>' +
        '<button type="button" id="qlBtn_naesin_today" class="cms-sb-item" data-ql-item="naesin_today" title="오늘 수업 통합 출석부 · 1·2STEP/오답 진도표 · 즉시 채점" onmouseenter="cmsWarmWorkspace_(\'naesin_today\')" onclick="openNaesinOmrEntry(\'today\')">' +
          '<span class="cms-sb-item-main">' + icCheck + '<span class="cms-sb-label">오늘 수업 · 출결·진도</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_naesinomr" class="cms-sb-item" data-ql-item="naesinomr" title="OMR · 서술형 채점 · 인쇄 · 맞춤 오답노트 · 학원 학습 리포트" onmouseenter="cmsWarmWorkspace_(\'naesinomr\')" onclick="openNaesinOmrEntry(\'omr\')">' +
          '<span class="cms-sb-item-main">' + icScan + '<span class="cms-sb-label">채점 · OMR · 오답</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_naesinprep" class="cms-sb-item" data-ql-item="naesinprep" title="학교별 시험범위 · 기출은행 · 예상시험지 · 직전보강" onmouseenter="cmsWarmWorkspace_(\'naesinprep\')" onclick="closeAllQlDropdowns(); switchGlobalWorkspace(\'naesinprep\');">' +
          '<span class="cms-sb-item-main">' + icSpark + '<span class="cms-sb-label">기출 · 예상문제</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_naesin" class="cms-sb-item" data-ql-item="naesin" title="마등첫등 · 시험일정 · 등원분반표 · 교재배부 · 학교 학사·방학" onmouseenter="cmsWarmWorkspace_(\'naesin\')" onclick="jumpQlNaesinSub(\'timeline\')">' +
          '<span class="cms-sb-item-main">' + icSchool + '<span class="cms-sb-label">일정 · 분반 · 배부</span></span>' +
        '</button>' +
      '</div></div>';

      // 그룹 5: 성적 · 출제 (앰버)
      html += sbGroupOpen_("grade", "성적 · 출제", 3 + validLinks.length) +
        '<button type="button" id="qlBtn_mmock" class="cms-sb-item" data-ql-item="mmock" title="수능·모의·학평 수학 전범위 OMR 인쇄 · 자동채점 · 성적분석 (M·G반 전원)" onmouseenter="cmsWarmWorkspace_(\'mmock\')" onclick="closeAllQlDropdowns(); switchGlobalWorkspace(\'mmock\');">' +
          '<span class="cms-sb-item-main">' + icGradCap + '<span class="cms-sb-label">수능·모의·학평</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_weeklytest" class="cms-sb-item" data-ql-item="wt_exam" title="주간테스트 출제 · 인쇄 · 채점" onmouseenter="cmsWarmWorkspace_(\'weeklytest\')" onclick="openWeeklyTestEntry(\'exam\')">' +
          '<span class="cms-sb-item-main">' + icPen + '<span class="cms-sb-label">주간테스트</span></span>' +
        '</button>' +
        '<button type="button" id="qlBtn_wtbank" class="cms-sb-item" data-ql-item="wt_bank" title="교재 관리 · 수학 문제은행" onmouseenter="cmsWarmWorkspace_(\'weeklytest\')" onclick="openWeeklyTestEntry(\'bank\')">' +
          '<span class="cms-sb-item-main">' + icLayers + '<span class="cms-sb-label">교재 · 문제은행</span></span>' +
        '</button>';
      validLinks.forEach(function(lk, idx) {
        const key = "ext_" + idx;
        const shortName = String(lk.name || "").replace(/\s*시스템$/, "");
        const extIco = /입력/.test(shortName) ? icGridEdit : (/피벗/.test(shortName) ? icPivot : (/학생/.test(shortName) ? icUserReport : icExt));
        html += '<button type="button" id="qlBtn_' + key + '" class="cms-sb-item" data-ql-item="' + key + '" title="' + esc(lk.name) + '" onmouseenter="warmExtFrame(' + idx + ')" onmouseleave="cancelWarmExtFrame()" onclick="jumpQlExtLink(\'' + key + '\')">' +
          '<span class="cms-sb-item-main">' + extIco + '<span class="cms-sb-label">' + esc(shortName) + '</span></span>' +
        '</button>';
      });
      html += '</div></div>';
      html += '</nav>';

      // 4. 사이드바 푸터 (초고속 직결 마이크로 상태 · 학부모 포털 · 관리자 스튜디오 · 모바일 촬영채점)
      const isV2Direct = Boolean(window.__CMS_STANDALONE_V2__);
      html += '<div class="cms-sb-foot">' +
        (isV2Direct
          ? '<div class="cms-sb-v2-micro" title="구글 iframe 없는 초고속 CDN + Cloudflare 엣지 직결 모드(기본값)로 실행 중입니다">' +
              '<span class="cms-sb-v2-stat"><span class="cms-sb-v2-dot" aria-hidden="true"></span><span>초고속 V2</span></span>' +
              '<a class="cms-sb-v2-legacy" href="/?classic=1" title="비상용 구버전(구글 iframe)으로 열기">구버전</a>' +
            '</div>'
          : '<button type="button" id="qlBtn_v2_fast" class="cms-sb-item" onclick="openCmsV2FastPortal_(this)" title="iframe 없는 초고속 직결 포털(100% 동일 UI)로 바로 열기" style="background:linear-gradient(135deg,rgba(37,99,235,0.10),rgba(14,165,233,0.08)); border:1px solid rgba(37,99,235,0.22); color:#1d4ed8; font-weight:700; margin-bottom:2px;"><span class="cms-sb-item-main">' + window.cmsIc_("bolt", 14) + '<span class="cms-sb-label">초고속 직결 열기</span></span></button>') +
        '<button type="button" class="ql-mscan-btn cms-ic-in" style="justify-content:center;" onclick="openWeeklyTestEntry(\'mscan\',\'\',\'\')" title="모바일 시험지 촬영채점">' + window.cmsIc_("camera", 14) + '<span>촬영채점</span></button>' +
        '<div class="cms-sb-item-row" data-ql-row="parenthub" onmouseenter="warmParentHubFrame()" onmouseleave="cancelWarmExtFrame()">' +
          '<button type="button" id="qlBtn_parenthub" class="cms-sb-item" data-ql-item="parenthub" title="학부모 · 학생 통합 포털 미리보기" onclick="jumpQlParentHub()">' +
            '<span class="cms-sb-item-main">' + icParent + '<span class="cms-sb-label">학부모 포털</span></span>' +
          '</button>' +
          '<span class="cms-sb-micro-acts">' +
            '<button type="button" class="cms-sb-micro-btn" onclick="copyStr(PARENT_HUB_BASE_URL, \'학부모·학생 포털 접속 주소\')" title="접속 주소 복사">⧉</button>' +
            '<a class="cms-sb-micro-btn" href="' + esc(PARENT_HUB_BASE_URL) + '" target="_blank" rel="noopener" title="새 창으로 열기">↗</a>' +
          '</span>' +
        '</div>' +
        '<button type="button" id="qlBtn_portal_admin" class="cms-sb-item" data-ql-item="portal_admin" title="시간표 · 공지 · 기준정보 관리자 스튜디오" onclick="closeAllQlDropdowns(); openInAppPortalAdmin(false, this);">' +
          '<span class="cms-sb-item-main">' + icShield + '<span class="cms-sb-label">포털 관리자</span></span>' +
        '</button>' +
      '</div>';

      qlBar.innerHTML = html;

      // 상단 바 업무 폴더 팝오버 갱신
      const folders = (PORTAL && PORTAL.folders) || [];
      const fWrap = document.getElementById("cmsFolderPopWrap");
      const fMenu = document.getElementById("cmsFolderPopMenu");
      if (fWrap && fMenu) {
        if (folders.length > 0) {
          fWrap.style.display = "inline-flex";
          let fmHtml = '<div class="cms-fp-sec">네트워크 업무 폴더 · 클릭 시 경로 복사</div>';
          folders.forEach(function(fd) {
            fmHtml += '<button type="button" class="cms-fp-item" onclick="closeAllQlDropdowns(); copyStr(' + JSON.stringify(fd.path).replace(/"/g, '&quot;') + ', ' + JSON.stringify(fd.name).replace(/"/g, '&quot;') + ')" title="' + esc(fd.path) + '">' +
              '<span><span class="cms-fp-title">' + esc(fd.name) + '</span><span class="cms-fp-path">' + esc(fd.path) + '</span></span>' +
              '<span class="cms-fp-tag">복사</span>' +
            '</button>';
          });
          fMenu.innerHTML = fmHtml;
        } else {
          fWrap.style.display = "none";
        }
      }

      if (typeof updateViewTabBadges_ === "function") updateViewTabBadges_();
      syncQuickLaunchActiveUI();
      syncExtWorkspaceBounds();
    }

    window.toggleCmsSbSection_ = function(secKey) {
      if (!secKey) return;
      const grp = document.querySelector('#quickLaunchBar .cms-sb-group[data-sec="' + secKey + '"]');
      if (!grp) return;
      const nextFolded = !grp.classList.contains("is-folded");
      grp.classList.toggle("is-folded", nextFolded);
      const hdr = grp.querySelector(".cms-sb-sec-hdr");
      if (hdr) hdr.setAttribute("aria-expanded", nextFolded ? "false" : "true");
      try {
        const map = JSON.parse(localStorage.getItem("cms_sb_folded_secs_v1") || "{}") || {};
        if (nextFolded) map[secKey] = 1;
        else delete map[secKey];
        localStorage.setItem("cms_sb_folded_secs_v1", JSON.stringify(map));
      } catch (_) {}
    };

    function getExtLinkMeta_(wsOrIdx) {
      const s = String(wsOrIdx === undefined || wsOrIdx === null ? "" : wsOrIdx);
      if (s === "parenthub") {
        return {
          key: "parenthub",
          frameId: "extFrame_parenthub",
          btnId: "qlBtn_parenthub",
          name: "학부모·학생 포털",
          url: PARENT_HUB_BASE_URL,
          embedUrl: PARENT_HUB_EMBED_URL
        };
      }
      const idx = Number(s.replace("ext_", ""));
      if (!isFinite(idx) || idx < 0) return null;
      const lk = (STATE.validLinks || [])[idx];
      if (!lk || !lk.url) return null;
      return {
        key: String(idx),
        frameId: "extFrame_" + idx,
        btnId: "qlBtn_ext_" + idx,
        name: lk.name,
        url: lk.url,
        embedUrl: getEffectiveExtUrl(lk)
      };
    }

    function syncQuickLaunchActiveUI() {
      const isPortal = STATE.workspace === "portal";
      const isPortalAdmin = STATE.workspace === "portal_admin";
      const isPortalFamily = isPortal || isPortalAdmin;
      const isNaesin = STATE.workspace === "naesin";
      const isNaesinGrade = STATE.workspace === "naesingrade";
      const isSchoolVac = STATE.workspace === "schoolvac";
      const isNaesinPrep = STATE.workspace === "naesinprep";
      const isNaesinToday = STATE.workspace === "naesin_today";
      const isNaesinOmr = STATE.workspace === "naesinomr";
      const isGatt = STATE.workspace === "gatt";
      const isMatt = STATE.workspace === "matt";
      const isAbsenceBoard = STATE.workspace === "absence_board";
      const isAdmissionBoard = STATE.workspace === "admission_board";
      const isAdmissionDocs = STATE.workspace === "admission_docs";
      const isStutt = STATE.workspace === "stutt";
      const isParentHubFamily = STATE.workspace === "parenthub" || STATE.workspace === "parenthub_stutt";
      const isExtGrade = String(STATE.workspace || "").indexOf("ext_") === 0;
      const isWeeklyTest = STATE.workspace === "weeklytest";
      const isMMock = STATE.workspace === "mmock";

      if (typeof document !== "undefined" && document.body && document.body.classList) {
        document.body.classList.toggle("cms-ws-portal", isPortal);
      }

      // 사이드바 활성 항목 결정 & 상단 브레드크럼 동기화
      let activeItemKey = "";
      let crumbCat = "브리핑 · 일정";
      let crumbCur = "오늘 브리핑";

      if (isStutt) {
        activeItemKey = "stutt";
        crumbCat = "출석 · 학생";
        crumbCur = "학생별 시간표";
      } else if (isPortalAdmin) {
        activeItemKey = "portal_admin";
        crumbCat = "관리";
        crumbCur = "포털 관리자 스튜디오";
      } else if (isPortal) {
        activeItemKey = "portal_" + (STATE.view || "daily");
        const vMap = { daily: "오늘 브리핑", weekly: "주간 시간표", monthly: "월간 일정", meeting: "회의 · 규정", admission: "영재·과고 입시실적" };
        crumbCat = STATE.view === "admission" ? "입시전략" : "브리핑 · 일정";
        crumbCur = vMap[STATE.view] || "오늘 브리핑";
      } else if (isGatt) {
        const gaTab = (typeof GA_STATE !== "undefined" && GA_STATE.mainTab) ? GA_STATE.mainTab : "class";
        const gMap = { class: "수업 출석부", video: "영상링크 · 교안", study: "독서실 관리", roster: "통합 연명부", promote: "반배정 · 승급" };
        activeItemKey = gaTab === "promote" ? "gatt_promote" : (gaTab === "video" ? "gatt_video" : "gatt_main");
        crumbCat = "출석 · 학생";
        crumbCur = gMap[gaTab] || "G반 통합 출석부";
      } else if (isMatt) {
        const maView = (typeof MA_STATE !== "undefined" && MA_STATE.view) ? MA_STATE.view : "class";
        const mMap = { class: "M반 출석·과제·오답", naesin: "M내신 출결 연동", media: "M반 영상 · 교안", summary: "M반 주간 요약" };
        activeItemKey = maView === "media" ? "gatt_video" : "matt_main";
        crumbCat = "출석 · 학생";
        crumbCur = mMap[maView] || "M반 통합 출석부";
      } else if (isAbsenceBoard) {
        activeItemKey = "absence_board";
        crumbCat = "출석 · 학생";
        crumbCur = "총 결석 현황 전광판";
      } else if (isAdmissionBoard) {
        activeItemKey = "admission_board";
        crumbCat = "입시전략";
        crumbCur = "합격예측 전광판";
      } else if (isAdmissionDocs) {
        activeItemKey = "admission_docs";
        crumbCat = "입시전략";
        crumbCur = "입시서류 · 자소서";
      } else if (isNaesinToday) {
        activeItemKey = "naesin_today";
        crumbCat = (typeof window.cmsGetNaesinTrack_ === "function" && window.cmsGetNaesinTrack_() === "M") ? "중등 내신 · M반(중1)" : "중등 내신 · G반(중2)";
        crumbCur = "오늘 수업 · 출결·진도";
      } else if (isNaesinOmr) {
        activeItemKey = "naesinomr";
        crumbCat = (typeof window.cmsGetNaesinTrack_ === "function" && window.cmsGetNaesinTrack_() === "M") ? "중등 내신 · M반(중1)" : "중등 내신 · G반(중2)";
        crumbCur = "채점 · OMR · 오답";
      } else if (isNaesinPrep) {
        activeItemKey = "naesinprep";
        crumbCat = (typeof window.cmsGetNaesinTrack_ === "function" && window.cmsGetNaesinTrack_() === "M") ? "중등 내신 · M반(중1)" : "중등 내신 · G반(중2)";
        crumbCur = "기출 · 예상문제";
      } else if (isSchoolVac) {
        activeItemKey = "naesin";
        crumbCat = (typeof window.cmsGetNaesinTrack_ === "function" && window.cmsGetNaesinTrack_() === "M") ? "중등 내신 · M반(중1)" : "중등 내신 · G반(중2)";
        crumbCur = "일정 · 분반 · 배부 · 학사·방학";
      } else if (isNaesin) {
        activeItemKey = "naesin";
        crumbCat = (typeof window.cmsGetNaesinTrack_ === "function" && window.cmsGetNaesinTrack_() === "M") ? "중등 내신 · M반(중1)" : "중등 내신 · G반(중2)";
        crumbCur = "일정 · 분반 · 배부";
      } else if (isNaesinGrade) {
        activeItemKey = "naesingrade";
        crumbCat = (typeof window.cmsGetNaesinTrack_ === "function" && window.cmsGetNaesinTrack_() === "M") ? "입시전략 · M반(중1)" : "입시전략 · G반(중2)";
        crumbCur = "학교 시험 성적";
      } else if (isWeeklyTest) {
        const isBank = typeof WT_STATE !== "undefined" && WT_STATE.section === "bank";
        activeItemKey = isBank ? "wt_bank" : "wt_exam";
        crumbCat = "성적 · 출제";
        crumbCur = isBank ? "교재 · 문제은행" : "주간테스트";
      } else if (isMMock) {
        activeItemKey = "mmock";
        crumbCat = "성적 · 출제";
        crumbCur = "수능·모의·학평";
      } else if (isExtGrade) {
        activeItemKey = STATE.workspace;
        const m = getExtLinkMeta_(STATE.workspace);
        crumbCat = "성적 · 출제";
        crumbCur = m ? m.name : "성적 리포트";
      } else if (isParentHubFamily) {
        activeItemKey = "parenthub";
        crumbCat = "학부모 서비스";
        crumbCur = "학부모 · 학생 포털";
      }

      const catEl = document.getElementById("cmsTopCrumbCat");
      const curEl = document.getElementById("cmsTopCrumbCur");
      if (catEl) catEl.textContent = crumbCat;
      if (curEl) curEl.textContent = crumbCur;
      const topSeg = document.getElementById("cmsTopNaesinTrackSeg");
      const isAnyNaesinWs = Boolean(isNaesinToday || isNaesinOmr || isNaesinPrep || isSchoolVac || isNaesin || isNaesinGrade);
      if (topSeg) {
        topSeg.style.display = isAnyNaesinWs ? "inline-flex" : "none";
        const trk = (typeof window.cmsGetNaesinTrack_ === "function") ? window.cmsGetNaesinTrack_() : "G";
        topSeg.querySelectorAll(".cms-ns-track-btn[data-track]").forEach(function(b) {
          b.classList.toggle("active", b.getAttribute("data-track") === trk);
        });
      }
      const pinchTitleEl = document.getElementById("cmsPinchNavTitle");
      if (pinchTitleEl) pinchTitleEl.textContent = crumbCur;

      // 모바일 하단 플로팅 탭바 활성 상태 동기화
      const directTabs = { portal_daily: 1, portal_weekly: 1, portal_monthly: 1, naesinomr: 1 };
      const mobileTabTarget = directTabs[activeItemKey]
        ? activeItemKey
        : ((activeItemKey === "naesin_today" || activeItemKey === "naesin" || activeItemKey === "naesinprep" || activeItemKey === "naesingrade") ? "naesinomr" : "menu");
      document.querySelectorAll("#cmsMobileTabbar .cms-mtab-btn[data-mtab]").forEach(function(b) {
        b.classList.toggle("active", b.getAttribute("data-mtab") === mobileTabTarget);
      });

      let activeGrpEl = null;
      document.querySelectorAll("#quickLaunchBar .cms-sb-item[data-ql-item]").forEach(function(itemEl) {
        const isOn = itemEl.getAttribute("data-ql-item") === activeItemKey;
        itemEl.classList.toggle("active", isOn);
        if (isOn) activeGrpEl = itemEl.closest(".cms-sb-group");
      });
      document.querySelectorAll("#quickLaunchBar .cms-sb-group").forEach(function(grpEl) {
        const hasAct = Boolean(activeGrpEl && grpEl === activeGrpEl);
        grpEl.classList.toggle("has-active", hasAct);
        if (hasAct && grpEl.classList.contains("is-folded")) {
          grpEl.classList.remove("is-folded");
          const hdr = grpEl.querySelector(".cms-sb-sec-hdr");
          if (hdr) hdr.setAttribute("aria-expanded", "true");
        }
      });
      const phRow = document.querySelector('#quickLaunchBar .cms-sb-item-row[data-ql-row="parenthub"]');
      if (phRow) phRow.classList.toggle("active", activeItemKey === "parenthub");

      // 관리자 메뉴 노출 제어 (일반 선생님 로그인 시 사이드바 포털 관리자 숨김)
      const auth = typeof getPortalAuthState === "function" ? getPortalAuthState() : null;
      const isTeacherOnly = Boolean(auth && auth.loggedIn && auth.role === "teacher");
      const sbAdminBtn = document.getElementById("qlBtn_portal_admin");
      if (sbAdminBtn) sbAdminBtn.style.display = isTeacherOnly ? "none" : "";

      syncStudioAtmosphereUI();

      const host = document.getElementById("qlExtActionsHost");
      if (!host) return;
      if (isPortalFamily || isNaesin || isNaesinGrade || isSchoolVac || isNaesinPrep || isNaesinToday || isNaesinOmr || isGatt || isMatt || isAbsenceBoard || isStutt || isWeeklyTest || isMMock) {
        host.innerHTML = "";
        return;
      }
      if (isParentHubFamily) {
        let phHtml = '<div class="ql-ext-actions">';
        phHtml += '<button type="button" class="ql-ext-btn" onclick="copyStr(PARENT_HUB_BASE_URL, \'학부모·학생 포털 접속 주소\')" title="학부모 접속 주소 복사">주소 복사</button>';
        if (STATE.workspace === "parenthub") {
          phHtml += '<button type="button" class="ql-ext-btn" onclick="reloadActiveExtFrame()" title="새로고침">새로고침</button>';
        }
        phHtml += '<a class="ql-ext-btn" href="' + esc(PARENT_HUB_BASE_URL) + '" target="_blank" rel="noopener" title="새 창으로 열기">새 창 ↗</a>';
        phHtml += '</div>';
        host.innerHTML = phHtml;
        return;
      }
      const activeMeta = getExtLinkMeta_(STATE.workspace);
      if (!activeMeta || !activeMeta.url) {
        host.innerHTML = "";
        return;
      }
      let actHtml = '<div class="ql-ext-actions">';
      if (isGoogleSheetsUrl(activeMeta.url)) {
        const modeLabel = STATE.sheetMode === "full"
          ? "전체 메뉴"
          : (STATE.sheetMode === "demo" ? "제목 숨김" : "경량 시트");
        actHtml += '<button type="button" class="ql-ext-btn" onclick="cycleSheetRenderMode()">' + modeLabel + '</button>';
        actHtml += '<a class="ql-ext-btn" href="' + esc(getGoogleSheetsAppUrl(activeMeta.url)) + '">시트 앱</a>';
      }
      const safeExtUrl = /^https?:\/\//i.test(String(activeMeta.url || "").trim()) ? String(activeMeta.url).trim() : "#";
      actHtml += '<button type="button" class="ql-ext-btn" onclick="reloadActiveExtFrame()" title="현재 화면 새로고침">새로고침</button>';
      actHtml += '<a class="ql-ext-btn" href="' + esc(safeExtUrl) + '" target="_blank" rel="noopener noreferrer" title="새 탭으로 열기">새 창 ↗</a>';
      actHtml += '</div>';
      host.innerHTML = actHtml;
    }

    function syncExtWorkspaceBounds() {
      const extWrap = document.getElementById("extWorkspaceWrap");
      if (!extWrap) return;
      const topNav = document.getElementById("portalTopNav");
      const qlWrap = document.getElementById("quickLaunchWrap");
      const vw = (typeof window !== "undefined" && window.innerWidth) ? window.innerWidth : 1280;
      const isDesk = vw >= 1024 && !INITIAL_STUDENT_READONLY && !(document.body && document.body.classList && document.body.classList.contains("wt-pocket-scan-active"));
      const sbW = isDesk ? (qlWrap && qlWrap.offsetWidth ? qlWrap.offsetWidth : (document.body && document.body.classList && document.body.classList.contains("cms-sb-collapsed") ? 58 : 226)) : 0;
      const topH = (topNav && topNav.offsetHeight) ? topNav.offsetHeight : 46;
      const tabBar = document.getElementById("cmsMobileTabbar");
      const hasMobTab = vw <= 768 && tabBar && !INITIAL_STUDENT_READONLY && !(document.body && document.body.classList && (document.body.classList.contains("wt-pocket-scan-active") || document.body.classList.contains("cms-kb-open") || document.body.classList.contains("cms-pinch-zoomed")));
      extWrap.style.top = topH + "px";
      extWrap.style.bottom = hasMobTab ? "calc(76px + env(safe-area-inset-bottom, 0px))" : "0px";
      extWrap.style.height = "auto";
      if (extWrap.classList && extWrap.classList.contains("active")) {
        extWrap.style.left = sbW + "px";
        extWrap.style.right = "0px";
        extWrap.style.width = "auto";
      } else {
        extWrap.style.left = "";
        extWrap.style.right = "";
        extWrap.style.width = "";
      }
    }

    // =========================================================================
    // CMS Mobile & iPad Precision Engine 5.0
    // (Priority+ 탑바 보호 · Pinch-Zoom Dynamic Island · iOS Action Sheet · 스와이프 드로어)
    // =========================================================================
    function cmsTapHeaderScrollTop_() {
      if (typeof window === "undefined") return;
      if (window.innerWidth <= 1023) {
        try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (_) { window.scrollTo(0, 0); }
      }
    }

    function cmsSyncTopNavDensity_() {
      const nav = document.getElementById("portalTopNav");
      const inner = nav ? nav.querySelector(".top-nav-inner") : null;
      if (!nav || !inner) return;
      const vw = (typeof window !== "undefined" && window.innerWidth) ? window.innerWidth : 1280;
      if (vw <= 1023) {
        nav.classList.remove("cms-nav-tight", "cms-nav-compact");
        return;
      }
      // 상단바는 1:1 고정 보호 — 실제 탑바 내부 폭 기준으로만 협소 창 Priority+ 압축
      const effW = inner.clientWidth || vw;
      nav.classList.remove("cms-nav-tight", "cms-nav-compact");
      if (effW < 1180 || inner.scrollWidth > inner.clientWidth + 4) {
        nav.classList.add("cms-nav-tight");
      }
      if (effW < 920 || inner.scrollWidth > inner.clientWidth + 4) {
        nav.classList.add("cms-nav-compact");
      }
    }

    function cmsResetPinchZoom_() {
      const meta = document.querySelector('meta[name="viewport"]');
      if (meta) {
        const orig = meta.getAttribute("content") || "width=device-width, initial-scale=1, viewport-fit=cover";
        meta.setAttribute("content", "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover");
        setTimeout(function() {
          meta.setAttribute("content", orig);
          if (typeof cmsUpdateVisualViewportBar_ === "function") cmsUpdateVisualViewportBar_();
        }, 120);
      }
      try { window.scrollTo({ left: 0, top: window.scrollY || 0, behavior: "smooth" }); } catch (_) {}
      if (typeof toast === "function") toast("🔍 화면 배율을 기본(100%)으로 복원했습니다");
    }

    function cmsUpdateVisualViewportBar_() {
      const pill = document.getElementById("cmsPinchNavPill");
      const scaleEl = document.getElementById("cmsPinchNavScale");
      if (!pill || typeof window === "undefined") return;
      const vv = window.visualViewport;
      if (!vv) {
        pill.classList.remove("show");
        if (document.body && document.body.classList) document.body.classList.remove("cms-pinch-zoomed", "cms-kb-open");
        return;
      }
      const scale = Number(vv.scale || 1);
      const isZoomed = scale > 1.05 && !INITIAL_STUDENT_READONLY && !(document.body && document.body.classList && document.body.classList.contains("wt-pocket-scan-active"));
      const isKbOpen = !isZoomed && window.innerWidth <= 1023 && (window.innerHeight - vv.height > 140);
      if (document.body && document.body.classList) {
        document.body.classList.toggle("cms-pinch-zoomed", isZoomed);
        document.body.classList.toggle("cms-kb-open", isKbOpen);
      }
      if (!isZoomed) {
        pill.classList.remove("show");
        return;
      }
      const cx = vv.offsetLeft + vv.width / 2;
      const cy = vv.offsetTop + Math.max(8, 10 / scale);
      pill.style.left = Math.round(cx) + "px";
      pill.style.top = Math.round(cy) + "px";
      pill.style.transform = "translate3d(-50%, 0, 0) scale(" + (1 / scale).toFixed(4) + ")";
      if (scaleEl) scaleEl.textContent = "×" + scale.toFixed(1);
      pill.classList.add("show");
    }

    function renderCmsMobileToolsSheet_() {
      const sheet = document.getElementById("cmsMobileToolsSheet");
      if (!sheet) return;
      const auth = typeof getPortalAuthState === "function" ? getPortalAuthState() : null;
      const isTeacher = Boolean(auth && auth.loggedIn && auth.role === "teacher");
      const isAdmin = Boolean(auth && auth.loggedIn && auth.role === "admin");
      const acctName = isAdmin ? "관리자 계정" : (isTeacher ? (auth.teacher + " 선생님") : (STATE.teacher ? (STATE.teacher + " 선택됨") : "선생님 미선택"));
      const isDark = STATE.theme === "dark";
      const tsPct = Math.round(Number(STATE.textScale || 1) * 100);
      const qVal = String(STATE.query || "");
      const wtBtn = document.getElementById("cmsWtAutoPillTxt");
      const wtTxt = wtBtn ? wtBtn.textContent : "자동채점";
      const brBtn = document.getElementById("cmsBridgePillTxt");
      const brTxt = brBtn ? brBtn.textContent : "AI 서버";
      const isPortal = STATE.workspace === "portal";
      const undoCntEl = document.getElementById("cmsGlobalUndoCnt");
      const undoCnt = undoCntEl ? Number(undoCntEl.textContent || 0) : 0;

      let teacherOptHtml = "";
      if (!isTeacher) {
        const sel = document.getElementById("teacherSelect");
        const opts = sel ? Array.prototype.slice.call(sel.options || []) : [];
        if (opts.length > 1) {
          teacherOptHtml = '<select class="cms-msheet-search-inp" style="flex:0 0 auto; max-width:140px; height:34px; padding:0 8px; border-radius:9px; border:1px solid var(--line-strong); background:var(--surface); font-weight:700; font-size:13px !important;" onchange="onTeacherChange(this.value); renderCmsMobileToolsSheet_();">' +
            opts.map(function(o) { return '<option value="' + esc(o.value) + '"' + (o.value === STATE.teacher ? ' selected' : '') + '>' + esc(o.textContent) + '</option>'; }).join("") +
          '</select>';
        }
      }

      sheet.innerHTML =
        '<div class="cms-msheet-handle"></div>' +
        '<div class="cms-msheet-hdr">' +
          '<span class="cms-msheet-title">빠른 도구 및 설정</span>' +
          '<button type="button" class="cms-msheet-close" onclick="closeCmsMobileToolsSheet()" aria-label="닫기">✕</button>' +
        '</div>' +
        (isPortal
          ? ('<div class="cms-msheet-search">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-3); flex-shrink:0;"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>' +
              '<input type="search" id="cmsMsheetSearchInp" class="cms-msheet-search-inp" value="' + esc(qVal) + '" placeholder="브리핑 · 시간표 · 선생님 검색" oninput="var si=document.getElementById(\'searchInput\'); if(si) si.value=this.value; onSearch(this.value);">' +
              (qVal ? '<button type="button" style="border:none; background:transparent; color:var(--text-3); font-weight:800; padding:4px 6px; cursor:pointer;" onclick="clearSearch(); renderCmsMobileToolsSheet_();">✕</button>' : '') +
            '</div>')
          : '') +
        '<div class="cms-msheet-acct">' +
          '<div style="min-width:0;">' +
            '<div style="font-size:11px; color:var(--text-3); font-weight:600;">현재 계정 · 스포트라이트</div>' +
            '<div style="font-size:14px; font-weight:800; color:var(--text-1); margin-top:1px;">' + esc(acctName) + '</div>' +
          '</div>' +
          '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
            teacherOptHtml +
            (isPortal && STATE.teacher ? ('<button type="button" class="step-btn" style="height:34px; padding:0 11px; font-size:12px;' + (STATE.focus ? ' background:var(--blue); color:#fff; border-color:var(--blue);' : '') + '" onclick="toggleFocus(); renderCmsMobileToolsSheet_();">' + (STATE.focus ? '✓ 내 수업 집중' : '내 수업 집중') + '</button>') : '') +
            '<button type="button" class="step-btn" style="height:34px; padding:0 11px; font-size:12px;" onclick="closeCmsMobileToolsSheet(); togglePortalAccountMenu(event);">계정 ▾</button>' +
          '</div>' +
        '</div>' +
        '<div class="cms-msheet-grid">' +
          '<button type="button" class="cms-msheet-tile accent" onclick="closeCmsMobileToolsSheet(); openCmsCmdPalette();">' +
            '<span class="cms-msheet-tile-ico">⌘</span>' +
            '<span>빠른 메뉴 점프<span class="cms-msheet-tile-sub">전체 메뉴·기능 검색</span></span>' +
          '</button>' +
          (auth && auth.loggedIn
            ? ('<button type="button" class="cms-msheet-tile" onclick="closeCmsMobileToolsSheet(); if(typeof openCmsPushCenter===\'function\') openCmsPushCenter();">' +
                '<span class="cms-msheet-tile-ico">' + window.cmsIc_("bell", 18) + '</span>' +
                '<span>공지 · 앱 푸시 알림<span class="cms-msheet-tile-sub">교사 공지함 · 개별 ON/OFF</span></span>' +
              '</button>')
            : '') +
          '<button type="button" class="cms-msheet-tile" onclick="closeCmsMobileToolsSheet(); refreshData(document.getElementById(\'portalSyncBtn\'));">' +
            '<span class="cms-msheet-tile-ico">↻</span>' +
            '<span>최신 동기화<span class="cms-msheet-tile-sub">시트 데이터 새로고침</span></span>' +
          '</button>' +
          '<button type="button" class="cms-msheet-tile" onclick="stepTextScale(1); renderCmsMobileToolsSheet_();">' +
            '<span class="cms-msheet-tile-ico">가</span>' +
            '<span>글씨 크기 · ' + tsPct + '%<span class="cms-msheet-tile-sub">누르면 한 단계 확대</span></span>' +
          '</button>' +
          '<button type="button" class="cms-msheet-tile" onclick="toggleTheme(); renderCmsMobileToolsSheet_();">' +
            '<span class="cms-msheet-tile-ico">' + window.cmsIc_(isDark ? "sun" : "moon", 18) + '</span>' +
            '<span>' + (isDark ? '라이트 모드' : '다크 모드') + '<span class="cms-msheet-tile-sub">화면 테마 전환</span></span>' +
          '</button>' +
          '<button type="button" class="cms-msheet-tile" onclick="closeCmsMobileToolsSheet(); cmsToggleWtAutoLiveWin_(event);">' +
            '<span class="cms-msheet-tile-ico">' + window.cmsIc_("bolt", 18) + '</span>' +
            '<span>' + esc(wtTxt) + '<span class="cms-msheet-tile-sub">스캔폴더 자동채점</span></span>' +
          '</button>' +
          '<button type="button" class="cms-msheet-tile" onclick="closeCmsMobileToolsSheet(); toggleCmsBridgePopover(event);">' +
            '<span class="cms-msheet-tile-ico">' + window.cmsIc_("spark", 18) + '</span>' +
            '<span>' + esc(brTxt) + '<span class="cms-msheet-tile-sub">AI 브릿지 연결 상태</span></span>' +
          '</button>' +
          '<button type="button" class="cms-msheet-tile" onclick="closeCmsMobileToolsSheet(); openQrAccessModal();">' +
            '<span class="cms-msheet-tile-ico">' + window.cmsIc_("qr", 18) + '</span>' +
            '<span>QR 간편 접속<span class="cms-msheet-tile-sub">짧은 주소 · QR 공유</span></span>' +
          '</button>' +
          '<button type="button" class="cms-msheet-tile" onclick="closeCmsMobileToolsSheet(); if(window.CMS_UNDO) window.CMS_UNDO.undo();">' +
            '<span class="cms-msheet-tile-ico">↶</span>' +
            '<span>되돌리기' + (undoCnt ? (' (' + undoCnt + ')') : '') + '<span class="cms-msheet-tile-sub">방금 변경 실행취소</span></span>' +
          '</button>' +
          (!isTeacher
            ? ('<button type="button" class="cms-msheet-tile" style="grid-column:1 / -1;" onclick="closeCmsMobileToolsSheet(); openInAppPortalAdmin(false, this);">' +
                '<span class="cms-msheet-tile-ico">' + window.cmsIc_("shield", 18) + '</span>' +
                '<span>포털 관리자 스튜디오<span class="cms-msheet-tile-sub">시간표 · 월간 일정 · 공지 바로 편집</span></span>' +
              '</button>')
            : '') +
        '</div>';
    }

    function openCmsMobileToolsSheet(ev) {
      if (ev) ev.stopPropagation();
      const pop = document.getElementById("cmsTextScalePop");
      if (pop) pop.classList.remove("open");
      if (typeof closePortalAccountMenu_ === "function") closePortalAccountMenu_();
      renderCmsMobileToolsSheet_();
      const bd = document.getElementById("cmsMobileSheetBackdrop");
      const sh = document.getElementById("cmsMobileToolsSheet");
      if (bd) bd.classList.add("open");
      if (sh) sh.classList.add("open");
    }

    function closeCmsMobileToolsSheet() {
      const bd = document.getElementById("cmsMobileSheetBackdrop");
      const sh = document.getElementById("cmsMobileToolsSheet");
      if (bd) bd.classList.remove("open");
      if (sh) sh.classList.remove("open");
    }

    function cmsInitMobileExperience_() {
      if (typeof window === "undefined" || window.__CMS_MOBILE_UX_INIT__) return;
      window.__CMS_MOBILE_UX_INIT__ = true;

      // 1) visualViewport 핀치 줌 & 키보드 자동 추적
      if (window.visualViewport) {
        let vvRaf = 0;
        const schedVv_ = function() {
          if (vvRaf) return;
          vvRaf = requestAnimationFrame(function() {
            vvRaf = 0;
            cmsUpdateVisualViewportBar_();
            syncExtWorkspaceBounds();
          });
        };
        window.visualViewport.addEventListener("resize", schedVv_);
        window.visualViewport.addEventListener("scroll", schedVv_);
        cmsUpdateVisualViewportBar_();
      }

      // 2) 화면 회전/리사이즈 시 데스크톱 ↔ 아이패드·모바일 줌 타겟 & Priority+ 탑바 자동 재정렬
      let lastMobMode = isMobileOrTabletViewport_();
      let rszTm = 0;
      window.addEventListener("resize", function() {
        clearTimeout(rszTm);
        rszTm = setTimeout(function() {
          lastMobMode = isMobileOrTabletViewport_();
          applyTextScale(STATE.textScale, true);
          cmsSyncTopNavDensity_();
          syncExtWorkspaceBounds();
        }, 90);
      });
      if (typeof ResizeObserver === "function") {
        const navEl = document.getElementById("portalTopNav");
        if (navEl) {
          try {
            const ro = new ResizeObserver(function() { cmsSyncTopNavDensity_(); });
            ro.observe(navEl);
          } catch (_) {}
        }
      }
      requestAnimationFrame(cmsSyncTopNavDensity_);

      // 3) iOS/iPadOS 좌측 엣지 스와이프로 사이드바 드로어 열기/닫기
      let swX = 0, swY = 0, swMode = "";
      document.addEventListener("touchstart", function(e) {
        if (window.innerWidth > 1023 || !e.touches || e.touches.length !== 1) { swMode = ""; return; }
        const t = e.touches[0];
        swX = t.clientX; swY = t.clientY;
        const sb = document.getElementById("quickLaunchWrap");
        const isOpen = sb && sb.classList && sb.classList.contains("mobile-open");
        if (!isOpen && swX <= 24) swMode = "open";
        else if (isOpen) swMode = "close";
        else swMode = "";
      }, { passive: true });
      document.addEventListener("touchend", function(e) {
        if (!swMode || !e.changedTouches || !e.changedTouches.length) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - swX, dy = Math.abs(t.clientY - swY);
        if (dy < 64) {
          if (swMode === "open" && dx > 56) openCmsMobileSidebar();
          else if (swMode === "close" && dx < -56) closeCmsMobileSidebar();
        }
        swMode = "";
      }, { passive: true });

      document.addEventListener("keydown", function(e) {
        if (e.key === "Escape") closeCmsMobileToolsSheet();
      });
    }

    // =========================================================================
    // ⌘K 커맨드 팔레트 엔진 (모든 메뉴 · 세부 탭 · 업무 폴더 · 빠른 실행 O(1) 점프)
    // =========================================================================
    let CMS_CMD_FILTERED_ = [];
    let CMS_CMD_IDX_ = 0;

    function buildCmsCmdCatalog_() {
      const items = [
        { cat: "브리핑 · 일정", title: "오늘 브리핑", desc: "일별 정규시간표 · 공지 · 운영체크", kw: "홈 브리핑 오늘 공지 정규", run: function() { jumpQlPortalSub("daily"); } },
        { cat: "브리핑 · 일정", title: "주간 시간표", desc: "전 반 요일별 정규 수업 시간표", kw: "주간 시간표 트랙 요일", run: function() { jumpQlPortalSub("weekly"); } },
        { cat: "브리핑 · 일정", title: "월간 일정", desc: "월별 학사 · 시험 · 행사 캘린더", kw: "월간 캘린더 달력 학사", run: function() { jumpQlPortalSub("monthly"); } },
        { cat: "브리핑 · 일정", title: "회의 · 규정", desc: "주간 회의자료 및 학원 운영 규정", kw: "회의 규정 매뉴얼 설명회", run: function() { jumpQlPortalSub("meeting"); } },

        { cat: "입시전략", title: "합격예측 전광판", desc: "역대 26·27 실증 합격생 + 재원생 성적·내신 비교 · 실력 한계 기반 1·2·3순위 추천 전광판", kw: "입시전략 영재학교 과학고 합격예측 전광판 진학 서울 경기 한과영 대전 세종 인천 대구 경기북 부천 분당중앙 내신", run: function() { closeAllQlDropdowns(); switchGlobalWorkspace("admission_board"); } },
        { cat: "입시전략", title: "입시서류 · 자소서 스튜디오", desc: "학생별 생기부·추천서·11개교 공식 2027 입시요강 자소서 글자수 자동체크 · 네온 엑스트라 하이 AI 전략 수립·저장", kw: "입시전략 입시서류 자소서 자기소개서 생기부 생활기록부 추천서 입시요강 글자수 네온 엑스트라 하이 전략", run: function() { closeAllQlDropdowns(); switchGlobalWorkspace("admission_docs"); } },
        { cat: "입시전략", title: "학교 시험 성적", desc: "시험 후 실제 학교 중간·기말 성적 입력 · 반별/학교별 통계 · 입시 내신 연동", kw: "입시전략 학교 시험 성적 분석 점수 추이 중간 기말 내신", run: function() { switchGlobalWorkspace("naesingrade"); } },
        { cat: "입시전략", title: "영재·과고 입시실적", desc: "CMS 평촌 역대 영재학교·과학고 합격 실적 현황", kw: "입시전략 영재학교 과학고 입시실적 합격 실적", run: function() { jumpQlPortalSub("admission"); } },

        { cat: "출석 · 학생", title: "총 결석 현황 전광판", desc: "G반·M반·G내신·M내신 실시간 결석·지각·조퇴 전광판 · TV 풀스크린", kw: "결석 지각 조퇴 전광판 현황 출석률 실시간 보드 g반 m반 내신", run: function() { closeAllQlDropdowns(); switchGlobalWorkspace("absence_board"); } },
        { cat: "출석 · 학생", title: "G반 수업 출석부", desc: "반별 출결 · 교시별 영상제공 체크", kw: "출석부 g반 출결", run: function() { jumpQlGattSub("class"); } },
        { cat: "출석 · 학생", title: "M반 통합 출석부", desc: "M반 출결 · 과제(A~M) · 오답(2~0) · M내신 연동", kw: "출석부 m반 과제 오답 출결 경시", run: function() { jumpQlMattSub("class"); } },
        { cat: "출석 · 학생", title: "학생별 시간표 조회", desc: "G반·M반 개인 주간시간표 · 출결 · 보강영상", kw: "학생 시간표 보강 영상 결석 m반 g반", run: function() { jumpQlPortalSub("stutt"); } },
        { cat: "출석 · 학생", title: "M내신 출결 연동", desc: "M반 내신 일별 분반 출결 ⇄ M반 출석부 실시간 동기화", kw: "m내신 m반 내신 출결 연동", run: function() { jumpQlMattSub("naesin"); } },
        { cat: "출석 · 학생", title: "G반 영상링크 · 교안 · 결석문자", desc: "주차별 수업 영상 URL · 교안 PDF 첨부 · 결석 안내문자", kw: "영상 교안 pdf 문자 링크 보강 결석 유튜브 g반", run: function() { jumpQlGattSub("video"); } },
        { cat: "출석 · 학생", title: "M반 영상링크 · 교안 등록", desc: "M반 수업 영상 링크 · 교안 PDF 첨부 · 학부모 주간출석부 연동", kw: "m반 영상 교안 pdf 링크 보강 결석", run: function() { jumpQlMattSub("media"); } },
        { cat: "출석 · 학생", title: "독서실 관리", desc: "자습 · 독서실 입퇴실 및 귀가확인", kw: "독서실 자습 입퇴실 귀가", run: function() { jumpQlGattSub("study"); } },
        { cat: "출석 · 학생", title: "통합 연명부", desc: "전 재원생 과정별 반 배정 명부", kw: "연명부 명단 학생명부", run: function() { jumpQlGattSub("roster"); } },
        { cat: "출석 · 학생", title: "반배정 · 승급 관리", desc: "반이동 · 다음 STEP 승급 · 출석부 자동정렬", kw: "반배정 승급 반이동 진급 step", run: function() { jumpQlGattSub("promote"); } },

        { cat: "중등 내신", title: "오늘 수업 · 출결·진도", desc: "통합 출석 1탭 · 1·2STEP/오답 진도표 · 우측 슬라이드 즉시 채점", kw: "오늘 수업 내신 출석부 출결 진도 현황 매트릭스", run: function() { openNaesinOmrEntry("today"); } },
        { cat: "중등 내신", title: "직전보강 대상자 선정 · 근거 분석", desc: "5대 객관 지표(모의·정답률·미해결오답·풀이량·직전시험) 기반 자동 선정 · 확정 · 학부모 안내문자", kw: "직전보강 대상자 선정 근거 보강 소집 문자 내신", run: function() { openNaesinOmrEntry("today", "booster"); } },
        { cat: "중등 내신", title: "채점 · OMR · 오답", desc: "OMR·서술형 AI 채점 · 답안지 인쇄 · 맞춤 오답노트 · 학원 학습 리포트", kw: "omr 채점 오답 서술형 리포트 성적표 스캔 인쇄", run: function() { openNaesinOmrEntry("omr"); } },
        { cat: "중등 내신", title: "기출 · 예상문제 스튜디오", desc: "학교별 시험범위 · 기출은행 · 예상시험지 HWPX/PDF · 직전보강", kw: "기출 예상 변형 hwpx pdf 직전보강 범위", run: function() { switchGlobalWorkspace("naesinprep"); } },
        { cat: "중등 내신", title: "일정 · 분반 · 배부 (마등첫등)", desc: "학교별 시험일정 · 마등/첫등 · 잔류인원표", kw: "내신 일정 마등 첫등 잔류 운영", run: function() { jumpQlNaesinSub("timeline"); } },
        { cat: "중등 내신", title: "등원명단 · 분반표", desc: "일자별 내신 분반 편성 및 등원 인원", kw: "분반 등원 칸반 내신", run: function() { jumpQlNaesinSub("sections"); } },
        { cat: "중등 내신", title: "교재 · 해설지 배부", desc: "내신 교재 수령 및 배부 체크", kw: "교재 해설지 배부 내신", run: function() { jumpQlNaesinSub("materials"); } },
        { cat: "중등 내신", title: "학교 학사 · 방학 캘린더", desc: "학교별 연간 시험·방학 · 다음 내신 시즌 생성", kw: "학사 방학 겨울방학 나이스 시험일정", run: function() { switchGlobalWorkspace("schoolvac"); } },

        { cat: "성적 · 출제", title: "주간테스트 출제 · 채점", desc: "시험지 출제 · QR 인쇄 · 답안 스캔 자동채점", kw: "주간테스트 출제 인쇄 채점 qr", run: function() { openWeeklyTestEntry("exam"); } },
        { cat: "성적 · 출제", title: "교재 관리 · 수학 문제은행", desc: "수학 문제은행 탐색/수정 · 기출 · 교재 개정", kw: "문제은행 교재 db 기출", run: function() { openWeeklyTestEntry("bank"); } },
        { cat: "성적 · 출제", title: "모바일 시험지 촬영채점", desc: "스마트폰·태블릿 전용 카메라 채점 모드", kw: "촬영 카메라 스캔 모바일", run: function() { openWeeklyTestEntry("mscan", "", ""); } }
      ];

      (STATE.validLinks || []).forEach(function(lk, idx) {
        const key = "ext_" + idx;
        items.push({
          cat: "성적 · 출제",
          title: lk.name,
          desc: lk.desc || "외부 연동 성적 시스템 열기",
          kw: lk.name + " 성적 입력 피벗 리포트 erp",
          run: function() { jumpQlExtLink(key); }
        });
      });

      items.push({ cat: "성적 · 출제", title: "수능·모의·학평 (수학 전범위 OMR · 자동채점 · 성적분석)", desc: "M·G반 현 재원생 전원 · 2018~2028학년도 수능·모평·학평 전범위 OMR 인쇄·자동채점", kw: "수능 모의 학평 모의고사 omr 채점 m반 g반 미적분 확통 기하 고1 고2 고3 12.4 12.11", run: function() { closeAllQlDropdowns(); switchGlobalWorkspace("mmock"); } });
      items.push({ cat: "학부모 서비스", title: "학부모 · 학생 포털 미리보기", desc: "주간출석부·보강영상 + 성적표 통합 홈", kw: "학부모 학생 포털 허브", run: function() { jumpQlParentHub(); } });
      items.push({ cat: "학부모 서비스", title: "학부모 포털 접속 주소 복사", desc: "안내문자 첨부용 통합 링크 복사", kw: "학부모 링크 복사 주소", run: function() { copyStr(PARENT_HUB_BASE_URL, "학부모·학생 포털 접속 주소"); } });

      ((PORTAL && PORTAL.folders) || []).forEach(function(fd) {
        items.push({
          cat: "업무 폴더",
          title: fd.name + " 경로 복사",
          desc: fd.path,
          kw: "폴더 경로 복사 " + fd.name + " " + fd.path,
          run: function() { copyStr(fd.path, fd.name); }
        });
      });

      items.push({ cat: "도구", title: "CMS AI 채팅 열기 (⌘J · 백그라운드 무과금 직결)", desc: "추가 API 과금 없이 현재 화면 연동 · 멀티턴 스트리밍 AI 채팅", kw: "ai 채팅 챗봇 gemini 제미나이 질문 첨삭 대화 ⌘j", run: function() { if (typeof toggleAiChatDrawer === "function") toggleAiChatDrawer(); } });
      items.push({ cat: "도구", title: "관리자 PC AI 브릿지 서버 상태 · 제어", desc: "원격 서술형 채점·AI 작업 서버 연결 확인 및 켜기/끄기", kw: "ai 서버 브릿지 관리자 서술형 원격", run: function() { toggleCmsBridgePopover(); } });
      items.push({ cat: "도구", title: "팀소통 · AI 메신저 열기 (카톡방 연동)", desc: "선생님 팀 채팅 · 카톡방 1:1 연결 및 공동개발 보드", kw: "채팅 메신저 팀소통 팀채팅 카톡 카카오톡 대화방 연동 ai", run: function() { if (typeof toggleTeamChatDrawer === "function") toggleTeamChatDrawer(); } });
      items.push({ cat: "브리핑 · 일정", title: "영재학교 · 과학고 입시실적", desc: "학교별 최종·단계별 합격 실적 전용 화면", kw: "입시실적 영재학교 과학고 합격 실적 입결", run: function() { jumpQlPortalSub("admission"); } });
      items.push({ cat: "도구", title: "QR 코드 · 간편 접속 주소", desc: "스마트폰/아이패드 QR 스캔 접속", kw: "qr 접속 주소 모바일", run: function() { openQrAccessModal(); } });
      items.push({ cat: "출석 · 학생", title: "학생 · 학부모 연락처 · 반별 엑셀 다운로드", desc: "CREVERSE ERP 자동 동기화 · 반별 .xlsx 다운로드 · 전화/문자", kw: "연락처 전화 학부모 번호 엑셀 xlsx 다운로드 erp", run: function() { if (typeof openStudentContactsManagerModal === "function") openStudentContactsManagerModal("ALL", ""); } });
      items.push({ cat: "도구", title: "글씨 크기 크게 보기 (112% · 125% · 140%)", desc: "앱 전체 글씨·화면을 한 단계 크게 확대", kw: "글씨 크기 크게 확대 폰트 보기 zoom", run: function() { stepTextScale(1); } });
      items.push({ cat: "도구", title: "글씨 크기 기본값(100%) 복원", desc: "글씨 크기를 원래 100%로 되돌리기", kw: "글씨 크기 기본 보통 원래 100%", run: function() { applyTextScale(1); } });
      items.push({ cat: "도구", title: "라이트 / 다크 테마 전환", desc: "화면 밝기 테마 즉시 전환", kw: "다크 라이트 테마 야간", run: function() { toggleTheme(); } });
      items.push({ cat: "도구", title: "사이드바 접기 / 펼치기 (⌘B)", desc: "작업 영역 넓히기 · 아이콘 레일 전환", kw: "사이드바 접기 펼치기 넓게", run: function() { toggleCmsSidebarCollapsed(); } });
      items.push({ cat: "도구", title: "시트 최신 데이터 새로고침", desc: "구글 시트 실시간 동기화", kw: "새로고침 동기화 시트", run: function() { refreshData(); } });

      const auth = typeof getPortalAuthState === "function" ? getPortalAuthState() : null;
      if (!auth || !auth.loggedIn || auth.role !== "teacher") {
        items.push({ cat: "관리", title: "포털 관리자 스튜디오", desc: "시간표 · 공지 · 담당 · 기준정보 편집", kw: "관리자 스튜디오 시간표 편집 공지", run: function() { openInAppPortalAdmin(false); } });
      }
      return items;
    }

    function openCmsCmdPalette() {
      closeCmsMobileSidebar();
      const bd = document.getElementById("cmsCmdPalette");
      const inp = document.getElementById("cmsCmdInput");
      if (!bd) return;
      bd.classList.add("open");
      if (inp) {
        inp.value = "";
        setTimeout(function() { inp.focus(); }, 20);
      }
      CMS_CMD_IDX_ = 0;
      renderCmsCmdResults();
    }

    function closeCmsCmdPalette() {
      const bd = document.getElementById("cmsCmdPalette");
      if (bd) bd.classList.remove("open");
    }

    function toggleCmsCmdPalette() {
      const bd = document.getElementById("cmsCmdPalette");
      if (bd && bd.classList.contains("open")) closeCmsCmdPalette();
      else openCmsCmdPalette();
    }

    function renderCmsCmdResults() {
      const listEl = document.getElementById("cmsCmdList");
      const inp = document.getElementById("cmsCmdInput");
      if (!listEl) return;
      const q = String(inp ? inp.value : "").trim().toLowerCase();
      const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
      const catalog = buildCmsCmdCatalog_();
      CMS_CMD_FILTERED_ = tokens.length === 0 ? catalog : catalog.filter(function(it) {
        const hay = (it.cat + " " + it.title + " " + it.desc + " " + it.kw).toLowerCase();
        return tokens.every(function(tk) { return hay.indexOf(tk) !== -1; });
      });
      if (CMS_CMD_IDX_ >= CMS_CMD_FILTERED_.length) CMS_CMD_IDX_ = 0;

      if (!CMS_CMD_FILTERED_.length) {
        listEl.innerHTML = '<div style="padding:28px 16px; text-align:center; color:var(--text-3); font-size:12.5px;">일치하는 메뉴나 기능이 없습니다.</div>';
        return;
      }

      let html = "";
      let lastCat = "";
      CMS_CMD_FILTERED_.forEach(function(it, i) {
        if (it.cat !== lastCat) {
          lastCat = it.cat;
          html += '<div class="cms-cmd-group-lbl">' + esc(it.cat) + '</div>';
        }
        html += '<button type="button" class="cms-cmd-row' + (i === CMS_CMD_IDX_ ? ' selected' : '') + '" data-cmd-idx="' + i + '" onmouseenter="CMS_CMD_IDX_=' + i + '; highlightCmsCmdRow_()" onclick="runCmsCmdItem(' + i + ')">' +
          '<div class="cms-cmd-row-left">' +
            '<div style="min-width:0;">' +
              '<div class="cms-cmd-row-title">' + esc(it.title) + '</div>' +
              '<div class="cms-cmd-row-sub">' + esc(it.desc) + '</div>' +
            '</div>' +
          '</div>' +
          '<span class="cms-cmd-row-cat">' + esc(it.cat) + '</span>' +
        '</button>';
      });
      listEl.innerHTML = html;
    }

    function highlightCmsCmdRow_() {
      const rows = document.querySelectorAll("#cmsCmdList .cms-cmd-row");
      rows.forEach(function(el, i) {
        const on = i === CMS_CMD_IDX_;
        el.classList.toggle("selected", on);
        if (on && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
      });
    }

    function onCmsCmdKeyDown(ev) {
      if (!CMS_CMD_FILTERED_.length) return;
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        CMS_CMD_IDX_ = (CMS_CMD_IDX_ + 1) % CMS_CMD_FILTERED_.length;
        highlightCmsCmdRow_();
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        CMS_CMD_IDX_ = (CMS_CMD_IDX_ - 1 + CMS_CMD_FILTERED_.length) % CMS_CMD_FILTERED_.length;
        highlightCmsCmdRow_();
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        runCmsCmdItem(CMS_CMD_IDX_);
      }
    }

    function runCmsCmdItem(idx) {
      const it = CMS_CMD_FILTERED_[idx];
      closeCmsCmdPalette();
      if (it && typeof it.run === "function") it.run();
    }

    function nudgeIframeLayout(frame) {
      if (!frame) return;
      frame.style.height = "calc(100% - 1px)";
      void frame.offsetHeight;
      requestAnimationFrame(function() {
        frame.style.height = "100%";
      });
    }

    function updateExtLoadingOverlay() {
      const ov = document.getElementById("extLoadingOverlay");
      if (!ov) return;
      if (ov._hudDelayTimer) { clearTimeout(ov._hudDelayTimer); ov._hudDelayTimer = null; }
      if (STATE.workspace === "portal" || STATE.workspace === "portal_admin" || STATE.workspace === "naesin" || STATE.workspace === "naesingrade" || STATE.workspace === "schoolvac" || STATE.workspace === "naesinprep" || STATE.workspace === "naesinomr" || STATE.workspace === "naesin_today" || STATE.workspace === "gatt" || STATE.workspace === "matt" || STATE.workspace === "absence_board" || STATE.workspace === "admission_board" || STATE.workspace === "admission_docs" || STATE.workspace === "mmock" || STATE.workspace === "stutt" || STATE.workspace === "parenthub_stutt" || STATE.workspace === "weeklytest") {
        if (ov._hudHideTimer) { clearTimeout(ov._hudHideTimer); ov._hudHideTimer = null; }
        ov._hudClosing = false;
        ov._hudMetaKey = "";
        ov.classList.remove("show");
        return;
      }
      const meta = getExtLinkMeta_(STATE.workspace);
      const isLoaded = meta ? Boolean(STATE.frameLoaded[meta.key]) : true;
      const isLocalV2Ext = Boolean(window.__CMS_STANDALONE_V2__ && meta && String(meta.embedUrl || "").indexOf("./ext/") === 0);
      if (!isLoaded && meta) {
        const wasSame = ov.classList.contains("show") && ov._hudMetaKey === meta.key && !ov._hudClosing;
        ov._hudMetaKey = meta.key;
        const showNow_ = function() {
          if (STATE.frameLoaded[meta.key]) return;
          const curMeta = getExtLinkMeta_(STATE.workspace);
          if (!curMeta || curMeta.key !== meta.key) return;
          ov.classList.add("show");
          if (!wasSame) {
            cmsStartHudBox(ov, meta.name + " 화면 연결 및 데이터 불러오는 중...", isLocalV2Ext ? 650 : 1850, "연결 중");
          }
        };
        if (isLocalV2Ext && !wasSame) {
          ov._hudDelayTimer = setTimeout(function() {
            ov._hudDelayTimer = null;
            showNow_();
          }, 220);
        } else {
          showNow_();
        }
      } else if (ov.classList.contains("show")) {
        cmsFinishHudBox(ov, function() {
          ov._hudMetaKey = "";
          ov.classList.remove("show");
        }, Boolean(window.__CMS_STANDALONE_V2__));
      }
    }

    function markExtFrameReady_(frame, meta) {
      if (!frame || !meta) return;
      STATE.frameLoaded[meta.key] = true;
      if (frame._cmsAnchorBtnId) {
        const bEl = document.getElementById(frame._cmsAnchorBtnId);
        if (bEl && bEl.classList) bEl.classList.remove("cms-btn-busy");
      }
      updateExtLoadingOverlay();
      if (frame && frame.contentWindow) {
        try { frame.contentWindow.postMessage({ type: "CMS_THEME_SYNC", theme: STATE.theme || "light" }, "*"); } catch (_) {}
        try { frame.contentWindow.postMessage({ type: "CMS_TEXT_SCALE_SYNC", scale: STATE.textScale || 1 }, "*"); } catch (_) {}
      }
      if (typeof frame._cmsOnReadyCb === "function") {
        const cb = frame._cmsOnReadyCb;
        frame._cmsOnReadyCb = null;
        try { cb(); } catch (_) {}
      }
    }

    function cmsIsExtFrameBlank_(frame) {
      if (!frame) return true;
      try {
        if (!frame.getAttribute("src")) return true;
        const cw = frame.contentWindow;
        if (cw && cw.location) {
          const href = String(cw.location.href || "");
          if (!href || href === "about:blank") return true;
        }
      } catch (_) {
        // Cross-origin frame: loaded external origin (not about:blank)
        return false;
      }
      return false;
    }

    function cmsHealExtFrameIfBlank_(frame, meta, wsOrIdx) {
      if (!frame || !meta || !cmsIsExtFrameBlank_(frame)) return frame;
      try {
        if (frame.parentNode) frame.parentNode.removeChild(frame);
      } catch (_) {}
      STATE.frameLoaded[meta.key] = false;
      const keyArg = wsOrIdx !== undefined ? wsOrIdx : (meta.key === "parenthub" ? "parenthub" : ("ext_" + meta.key));
      return ensureExtFrame(keyArg, true);
    }

    function ensureExtFrame(wsOrIdx, makeActive) {
      const meta = getExtLinkMeta_(wsOrIdx);
      const extWrap = document.getElementById("extWorkspaceWrap");
      if (!meta || !meta.url || !extWrap) return null;

      syncExtWorkspaceBounds();
      let frame = document.getElementById(meta.frameId);
      const anchorBtn = meta.btnId ? document.getElementById(meta.btnId) : null;
      if (makeActive && !STATE.frameLoaded[meta.key] && anchorBtn && anchorBtn.classList) {
        anchorBtn.classList.add("cms-btn-busy");
      }
      if (!frame) {
        STATE.frameLoaded[meta.key] = false;
        const targetUrl = meta.embedUrl || meta.url;
        frame = document.createElement("iframe");
        frame.id = meta.frameId;
        frame.className = "ext-iframe" + (makeActive ? " active" : "");
        frame.setAttribute("allow", "accelerometer; autoplay; clipboard-read; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen");
        frame.setAttribute("allowfullscreen", "true");
        frame._cmsAnchorBtnId = meta.btnId || "";
        frame._cmsExtMeta = meta;
        frame.onload = function() {
          if (cmsIsExtFrameBlank_(frame)) {
            STATE.frameLoaded[meta.key] = false;
            return;
          }
          markExtFrameReady_(frame, meta);
          if (isGoogleSheetsUrl(meta.url)) {
            nudgeIframeLayout(frame);
            setTimeout(function() { nudgeIframeLayout(frame); }, 450);
          } else {
            if (typeof deliverExtTeacherAuth_ === "function" && frame.contentWindow) {
              setTimeout(function() { deliverExtTeacherAuth_(frame.contentWindow); }, window.__CMS_STANDALONE_V2__ ? 80 : 350);
            }
            if (meta.key === findErpScoreExtKey_()) {
              setTimeout(function() {
                if (PENDING_ERP_ATT_OPEN) {
                  postToErpScoreFrame_(PENDING_ERP_ATT_OPEN);
                } else {
                  syncErpAttendanceCatalogNow_();
                }
              }, window.__CMS_STANDALONE_V2__ ? 120 : 450);
            }
          }
        };
        // ★ 핵심: 반드시 DOM 삽입(appendChild) 전에 src를 지정해 about:blank -> targetUrl 브라우저 뒤로가기 히스토리 오염 원천 차단
        frame.src = targetUrl;
        extWrap.appendChild(frame);
      } else if (makeActive) {
        if (cmsIsExtFrameBlank_(frame)) {
          return cmsHealExtFrameIfBlank_(frame, meta, wsOrIdx);
        }
        if (!STATE.frameLoaded[meta.key]) {
          frame._cmsAnchorBtnId = meta.btnId || "";
        }
        frame.classList.add("active");
      }
      return frame;
    }

    let WARM_HOVER_TIMER = null;

    function cancelWarmExtFrame() {
      if (WARM_HOVER_TIMER) {
        clearTimeout(WARM_HOVER_TIMER);
        WARM_HOVER_TIMER = null;
      }
    }

    function warmExtFrame(idx) {
      if (IS_TOUCH_DEVICE) return;
      cancelWarmExtFrame();
      const lk = (STATE.validLinks || [])[idx];
      // 구글 스프레드시트(무거운 에디터·포커스 점유)는 명시적 클릭 시에만 마운트하고,
      // 일반 웹앱도 주소창에서 마우스를 내릴 때 스쳐 지나가며 다중 iframe이 동시 부팅되지 않도록 350ms 의도적 호버 시에만 단일 프리워밍 수행
      if (!lk || !lk.url || isGoogleSheetsUrl(lk.url)) return;
      if (document.getElementById("extFrame_" + idx)) return;
      WARM_HOVER_TIMER = setTimeout(function() {
        WARM_HOVER_TIMER = null;
        if (document.getElementById("extFrame_" + idx)) return;
        const anyStillLoading = Object.keys(STATE.frameLoaded || {}).some(function(k) {
          return STATE.frameLoaded[k] === false;
        });
        if (anyStillLoading) return;
        ensureExtFrame(idx, false);
      }, 90);
    }

    function warmParentHubFrame() {
      if (IS_TOUCH_DEVICE) return;
      cancelWarmExtFrame();
      if (document.getElementById("extFrame_parenthub")) return;
      WARM_HOVER_TIMER = setTimeout(function() {
        WARM_HOVER_TIMER = null;
        if (document.getElementById("extFrame_parenthub")) return;
        const anyStillLoading = Object.keys(STATE.frameLoaded || {}).some(function(k) {
          return STATE.frameLoaded[k] === false;
        });
        if (anyStillLoading) return;
        ensureExtFrame("parenthub", false);
        if (typeof prefetchGAttendanceSilently === "function") prefetchGAttendanceSilently();
        if (typeof prefetchStudentTimetableSilently === "function") prefetchStudentTimetableSilently();
      }, 350);
    }

    function scheduleIdlePrewarm() {
      // 데스크톱 유휴 시간에 한해 일반 웹앱 탭(성적입력·학생별 성적조회·반별 성적 피벗)을
      // 반드시 1개씩 순차적(Sequential)으로만 백그라운드 마운트하여 메인 스레드 점유 없이 탭 전환 0.00초 달성
      if (PREWARM_STARTED || IS_TOUCH_DEVICE || INITIAL_STUDENT_READONLY) return;
      try {
        const conn = navigator && navigator.connection;
        if (conn && (conn.saveData || /2g/i.test(String(conn.effectiveType || "")))) return;
      } catch (_) {}
      PREWARM_STARTED = true;

      function stepNextIdleFrame_(cursor) {
        const links = STATE.validLinks || [];
        if (cursor >= links.length) return;
        const lk = links[cursor];
        if (!lk || !lk.url || isGoogleSheetsUrl(lk.url) || document.getElementById("extFrame_" + cursor)) {
          stepNextIdleFrame_(cursor + 1);
          return;
        }
        // 다른 외부 프레임이 로딩 중이면 잠시 대기 후 재시도
        const anyLoading = Object.keys(STATE.frameLoaded || {}).some(function(k) {
          return STATE.frameLoaded[k] === false;
        });
        if (anyLoading) {
          setTimeout(function() { stepNextIdleFrame_(cursor); }, 1100);
          return;
        }
        const fr = ensureExtFrame(cursor, false);
        if (!fr) {
          stepNextIdleFrame_(cursor + 1);
          return;
        }
        let advanced = false;
        const nextOnce = function() {
          if (advanced) return;
          advanced = true;
          setTimeout(function() { stepNextIdleFrame_(cursor + 1); }, window.__CMS_STANDALONE_V2__ ? 480 : 650);
        };
        fr._cmsOnReadyCb = nextOnce;
        fr.addEventListener("load", nextOnce, { once: true });
        setTimeout(nextOnce, window.__CMS_STANDALONE_V2__ ? 2400 : 4200);
      }

      const startIdlePrewarm_ = function() {
        if (typeof window.requestIdleCallback === "function") {
          try { window.requestIdleCallback(function() { stepNextIdleFrame_(0); }, { timeout: 5000 }); return; } catch (_) {}
        }
        stepNextIdleFrame_(0);
      };
      setTimeout(startIdlePrewarm_, window.__CMS_STANDALONE_V2__ ? 3200 : 1800);
    }

    window.addEventListener("resize", function() {
      syncExtWorkspaceBounds();
      if (CMS_BTN_LOADER_STATE.activeToken) cmsRepositionBtnLoader_();
      if (STATE.workspace !== "portal" && STATE.workspace !== "portal_admin" && STATE.workspace !== "naesin" && STATE.workspace !== "naesingrade" && STATE.workspace !== "schoolvac" && STATE.workspace !== "naesinprep" && STATE.workspace !== "naesinomr" && STATE.workspace !== "naesin_today" && STATE.workspace !== "gatt" && STATE.workspace !== "matt" && STATE.workspace !== "absence_board" && STATE.workspace !== "admission_board" && STATE.workspace !== "admission_docs" && STATE.workspace !== "mmock" && STATE.workspace !== "stutt" && STATE.workspace !== "parenthub_stutt" && STATE.workspace !== "weeklytest") {
        const meta = getExtLinkMeta_(STATE.workspace);
        const frame = meta ? document.getElementById(meta.frameId) : null;
        if (frame && meta && isGoogleSheetsUrl(meta.url)) {
          nudgeIframeLayout(frame);
        }
      }
    });

    function clearParentHubStuttPreview_() {
      if (document.body && document.body.classList && document.body.classList.contains("st-parenthub-preview")) {
        document.body.classList.remove("st-parenthub-preview");
        if (typeof ST_STATE !== "undefined") {
          ST_STATE.urlLockedErp = INITIAL_STUDENT_ERP || "";
          ST_STATE.urlLockedName = INITIAL_STUDENT_NAME || "";
        }
      }
    }

    function postMessageToFrameTree_(win, payload, depth) {
      if (!win || (depth || 0) > 4) return;
      try { win.postMessage(payload, "*"); } catch (e) {}
      try {
        const len = win.frames ? win.frames.length : 0;
        for (let i = 0; i < len; i++) {
          postMessageToFrameTree_(win.frames[i], payload, (depth || 0) + 1);
        }
      } catch (e) {}
    }

    function returnToParentHubFromStutt(target) {
      const navTarget = target || "home";
      switchGlobalWorkspace("parenthub");
      const msg = { type: "CMS_PARENTHUB_NAV", target: navTarget };
      if (PARENT_HUB_SOURCE_WIN) {
        try { PARENT_HUB_SOURCE_WIN.postMessage(msg, "*"); } catch (e) {}
      }
      const fr = document.getElementById("extFrame_parenthub");
      if (fr && fr.contentWindow) {
        postMessageToFrameTree_(fr.contentWindow, msg, 0);
      }
    }

    let ERP_SCORE_SOURCE_WIN = null;
    let PENDING_ERP_ATT_OPEN = null;
    let PARENT_HUB_PREVIEW_TICKET_MEM = null; // { ticket, teacherName, role, ts }
    let PENDING_PARENTHUB_TARGET_STU = null;  // { erpId, name }

    function postToParentHubFrame_(payload) {
      if (PARENT_HUB_SOURCE_WIN) {
        try { PARENT_HUB_SOURCE_WIN.postMessage(payload, "*"); } catch (_) {}
      }
      const fr = document.getElementById("extFrame_parenthub");
      if (fr && fr.contentWindow) {
        postMessageToFrameTree_(fr.contentWindow, payload, 0);
      }
    }

    function deliverParentHubTeacherPreview_(optTargetStu) {
      try {
        if (typeof isPortalLoginBypassed_ === "function" && isPortalLoginBypassed_()) return;
        const auth = (typeof window.getPortalAuthState === "function") ? window.getPortalAuthState() : { loggedIn: false };
        if (!auth || !auth.loggedIn) return;

        const targetStu = optTargetStu || PENDING_PARENTHUB_TARGET_STU || null;
        const sendPayload = function(tk, tName, tRole) {
          if (!tk) return;
          const msg = {
            type: "CMS_PORTAL_TEACHER_PREVIEW",
            ticket: tk,
            teacherName: tName || auth.teacher || "선생님",
            role: tRole || auth.role || "teacher",
            targetErp: (targetStu && targetStu.erpId) ? targetStu.erpId : "",
            targetName: (targetStu && targetStu.name) ? targetStu.name : ""
          };
          postToParentHubFrame_(msg);
          if (targetStu && targetStu.erpId) PENDING_PARENTHUB_TARGET_STU = null;
        };

        // 1) 메모리 캐시 (4시간)
        if (PARENT_HUB_PREVIEW_TICKET_MEM && PARENT_HUB_PREVIEW_TICKET_MEM.ticket && (Date.now() - PARENT_HUB_PREVIEW_TICKET_MEM.ts) < 4 * 3600 * 1000) {
          sendPayload(PARENT_HUB_PREVIEW_TICKET_MEM.ticket, PARENT_HUB_PREVIEW_TICKET_MEM.teacherName, PARENT_HUB_PREVIEW_TICKET_MEM.role);
          return;
        }
        // 2) GAS 로그인 시 저장된 previewTicket (10시간 이내)
        try {
          const rawAuth = localStorage.getItem("CMS_PORTAL_AUTH_V1");
          if (rawAuth) {
            const parsed = JSON.parse(rawAuth);
            if (parsed && parsed.previewTicket && parsed.previewTicketTs && (Date.now() - Number(parsed.previewTicketTs)) < 10 * 3600 * 1000) {
              PARENT_HUB_PREVIEW_TICKET_MEM = {
                ticket: parsed.previewTicket,
                teacherName: parsed.teacher || auth.teacher,
                role: parsed.role || auth.role,
                ts: Number(parsed.previewTicketTs)
              };
              sendPayload(parsed.previewTicket, parsed.teacher, parsed.role);
              return;
            }
          }
        } catch (_) {}

        // 3) 서버 발급 (V2: 세션토큰 자동검증 / GAS: 관리자암호·v2Token 검증)
        if (typeof google === "undefined" || !google.script || !google.script.run) return;
        const v2Tok = (function() { try { return localStorage.getItem("CMS_V2_TOKEN_V1") || ""; } catch (_) { return ""; } })();
        const aPin = (auth.role === "admin")
          ? (function() { try { return sessionStorage.getItem("CMS_PORTAL_ADMIN_PIN") || localStorage.getItem("CMS_PORTAL_ADMIN_PIN") || ""; } catch (_) { return ""; } })()
          : "";
        google.script.run
          .withSuccessHandler(function(res) {
            if (res && res.success && res.ticket) {
              PARENT_HUB_PREVIEW_TICKET_MEM = {
                ticket: res.ticket,
                teacherName: res.teacherName || auth.teacher,
                role: res.role || auth.role,
                ts: Date.now()
              };
              sendPayload(res.ticket, res.teacherName, res.role);
            }
          })
          .withFailureHandler(function() {})
          .issueParentHubPreviewTicket({
            teacherName: auth.teacher || "",
            role: auth.role || "teacher",
            v2Token: v2Tok,
            adminPin: aPin
          });
      } catch (_) {}
    }

    function findErpScoreExtKey_() {
      const links = STATE.validLinks || [];
      for (let i = 0; i < links.length; i++) {
        const lk = links[i];
        if (!lk || !lk.url) continue;
        const nm = String(lk.name || "");
        const u = String(lk.url || "");
        if (nm.indexOf("성적입력") !== -1) return "ext_" + i;
        if (u.indexOf("AKfycbx7QEuEb8iB567wwockrJQSv4-XSJB2Dz09HwrPrtslfclueK8oj1_PPM43hwtZ9CaxCQ") !== -1 && u.indexOf("mode=") === -1) {
          return "ext_" + i;
        }
      }
      return "";
    }

    function postToErpScoreFrame_(msg) {
      if (!msg) return;
      if (ERP_SCORE_SOURCE_WIN) {
        try { ERP_SCORE_SOURCE_WIN.postMessage(msg, "*"); } catch (e) {}
      }
      const key = findErpScoreExtKey_();
      const meta = key ? getExtLinkMeta_(key) : null;
      const fr = meta ? document.getElementById(meta.frameId) : null;
      if (fr && fr.contentWindow) {
        postMessageToFrameTree_(fr.contentWindow, msg, 0);
      }
    }

    function syncErpAttendanceCatalogNow_() {
      const key = findErpScoreExtKey_();
      if (!key) return;
      if (typeof buildGaErpAttendanceCatalog_ !== "function") {
        if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("GAttendanceView", function(ok) {
            if (ok) syncErpAttendanceCatalogNow_();
          }, { silent: true });
        }
        return;
      }
      if (!GATT || !Array.isArray(GATT.classes)) {
        if (typeof prefetchGAttendanceSilently === "function") prefetchGAttendanceSilently();
        return;
      }
      const catalog = buildGaErpAttendanceCatalog_();
      if (catalog && Array.isArray(catalog.dates) && catalog.dates.length) {
        postToErpScoreFrame_({ type: "CMS_ERP_ATT_CATALOG", catalog: catalog });
      }
    }

    let ERP_ATT_RETRY_TIMER = null;

    function openErpScoreWithAttendance_(payload) {
      const key = findErpScoreExtKey_();
      if (!key) {
        toast("성적입력 시스템 링크를 찾을 수 없습니다");
        return;
      }
      const reqId = "ATT_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
      const msg = Object.assign({ type: "CMS_ERP_OPEN_ATT_GROUP", reqId: reqId }, payload || {});
      PENDING_ERP_ATT_OPEN = msg;
      switchGlobalWorkspace(key);

      // ACK 수신 전까지 중첩 GAS iframe 준비 타이밍에 맞춰 안전하게 재전송 (ACK 수신 시 즉시 중단)
      if (ERP_ATT_RETRY_TIMER) { clearInterval(ERP_ATT_RETRY_TIMER); ERP_ATT_RETRY_TIMER = null; }
      let attempts = 0;
      const trySend_ = function() {
        if (!PENDING_ERP_ATT_OPEN || PENDING_ERP_ATT_OPEN.reqId !== reqId) {
          if (ERP_ATT_RETRY_TIMER) { clearInterval(ERP_ATT_RETRY_TIMER); ERP_ATT_RETRY_TIMER = null; }
          return;
        }
        postToErpScoreFrame_(PENDING_ERP_ATT_OPEN);
        attempts++;
        if (attempts >= 18) {
          if (ERP_ATT_RETRY_TIMER) { clearInterval(ERP_ATT_RETRY_TIMER); ERP_ATT_RETRY_TIMER = null; }
        }
      };
      setTimeout(trySend_, 80);
      ERP_ATT_RETRY_TIMER = setInterval(trySend_, 550);
    }

    let EXT_TEACHER_TOKEN_MEM = null;
    function deliverExtTeacherAuth_(targetWin) {
      try {
        if (typeof isPortalLoginBypassed_ === "function" && isPortalLoginBypassed_()) return;
        const auth = (typeof window.getPortalAuthState === "function") ? window.getPortalAuthState() : { loggedIn: false };
        if (!auth || !auth.loggedIn) return;
        const sendTok = function(tok, tName, tRole) {
          if (!tok) return;
          const msg = {
            type: "CMS_EXT_TEACHER_AUTH",
            token: tok,
            teacherName: tName || auth.teacher || "선생님",
            role: tRole || auth.role || "teacher"
          };
          if (targetWin) {
            postMessageToFrameTree_(targetWin, msg, 0);
          } else {
            document.querySelectorAll("#extWorkspaceWrap iframe.ext-iframe").forEach(function(fr) {
              if (fr && fr.id !== "extFrame_parenthub" && fr.contentWindow) {
                postMessageToFrameTree_(fr.contentWindow, msg, 0);
              }
            });
          }
        };
        if (EXT_TEACHER_TOKEN_MEM && EXT_TEACHER_TOKEN_MEM.token && (Date.now() - EXT_TEACHER_TOKEN_MEM.ts) < 4 * 3600 * 1000) {
          sendTok(EXT_TEACHER_TOKEN_MEM.token, EXT_TEACHER_TOKEN_MEM.teacherName, EXT_TEACHER_TOKEN_MEM.role);
          return;
        }
        try {
          const rawAuth = localStorage.getItem("CMS_PORTAL_AUTH_V1");
          if (rawAuth) {
            const parsed = JSON.parse(rawAuth);
            if (parsed && parsed.extTeacherToken && parsed.extTeacherTokenTs && (Date.now() - Number(parsed.extTeacherTokenTs)) < 10 * 3600 * 1000) {
              EXT_TEACHER_TOKEN_MEM = {
                token: parsed.extTeacherToken,
                teacherName: parsed.teacher || auth.teacher,
                role: parsed.role || auth.role,
                ts: Number(parsed.extTeacherTokenTs)
              };
              sendTok(parsed.extTeacherToken, parsed.teacher, parsed.role);
              return;
            }
          }
        } catch (_) {}
        if (typeof google === "undefined" || !google.script || !google.script.run) return;
        const v2Tok = (function() { try { return localStorage.getItem("CMS_V2_TOKEN_V1") || ""; } catch (_) { return ""; } })();
        const aPin = (auth.role === "admin")
          ? (function() { try { return sessionStorage.getItem("CMS_PORTAL_ADMIN_PIN") || ""; } catch (_) { return ""; } })()
          : "";
        google.script.run
          .withSuccessHandler(function(res) {
            if (res && res.success && res.token) {
              EXT_TEACHER_TOKEN_MEM = {
                token: res.token,
                teacherName: res.teacherName || auth.teacher,
                role: res.role || auth.role,
                ts: Date.now()
              };
              sendTok(res.token, res.teacherName, res.role);
            }
          })
          .withFailureHandler(function() {})
          .issueExtTeacherSessionToken({
            teacherName: auth.teacher || "",
            role: auth.role || "teacher",
            v2Token: v2Tok,
            adminPin: aPin
          });
      } catch (_) {}
    }

    function cmsIsTrustedFrameOrigin_(origin) {
      const o = String(origin || "").toLowerCase();
      if (!o) return false;
      return o === "https://cms-pc.github.io"
        || o === "https://cholonglim.github.io"
        || o === "https://script.google.com"
        || /^https:\/\/[a-z0-9-]+\.googleusercontent\.com$/.test(o);
    }

    window.addEventListener("message", function(ev) {
      const d = ev && ev.data;
      if (!d || typeof d !== "object") return;
      if (!cmsIsTrustedFrameOrigin_(ev.origin)) return;
      if (d.type === "CMS_EXT_READY" && ev.source) {
        const frames = document.querySelectorAll("#extWorkspaceWrap iframe.ext-iframe");
        for (let i = 0; i < frames.length; i++) {
          if (frames[i].contentWindow === ev.source && frames[i]._cmsExtMeta) {
            markExtFrameReady_(frames[i], frames[i]._cmsExtMeta);
            break;
          }
        }
        return;
      }
      if (d.type === "CMS_ERP_ATT_ACK") {
        if (ev.source) ERP_SCORE_SOURCE_WIN = ev.source;
        if (PENDING_ERP_ATT_OPEN && (!d.reqId || PENDING_ERP_ATT_OPEN.reqId === d.reqId)) {
          PENDING_ERP_ATT_OPEN = null;
          if (ERP_ATT_RETRY_TIMER) { clearInterval(ERP_ATT_RETRY_TIMER); ERP_ATT_RETRY_TIMER = null; }
        }
        return;
      }
      if (d.type === "CMS_EXT_NEED_AUTH") {
        deliverExtTeacherAuth_(ev.source || null);
        return;
      }
      if (d.type === "CMS_ERP_SCORE_READY") {
        if (ev.source) ERP_SCORE_SOURCE_WIN = ev.source;
        deliverExtTeacherAuth_(ev.source || null);
        if (PENDING_ERP_ATT_OPEN) {
          try { if (ev.source) ev.source.postMessage(PENDING_ERP_ATT_OPEN, "*"); } catch (e) {}
          postToErpScoreFrame_(PENDING_ERP_ATT_OPEN);
        } else {
          syncErpAttendanceCatalogNow_();
        }
        return;
      }
      if (d.type === "CMS_PARENTHUB_READY") {
        if (ev.source) PARENT_HUB_SOURCE_WIN = ev.source;
        if (typeof deliverParentHubTeacherPreview_ === "function") {
          deliverParentHubTeacherPreview_(PENDING_PARENTHUB_TARGET_STU);
        }
        return;
      }
      if (d.type === "CMS_OPEN_PARENTHUB_STUDENT") {
        const tErp = String(d.erpId || "").trim();
        const tName = String(d.name || "").trim();
        PENDING_PARENTHUB_TARGET_STU = tErp ? { erpId: tErp, name: tName } : null;
        switchGlobalWorkspace("parenthub");
        if (typeof deliverParentHubTeacherPreview_ === "function") {
          setTimeout(function() { deliverParentHubTeacherPreview_(PENDING_PARENTHUB_TARGET_STU); }, 80);
        }
        return;
      }
      if (d.type === "CMS_PARENTHUB_OPEN_STUTT") {
        if (ev.source) PARENT_HUB_SOURCE_WIN = ev.source;
        PARENT_HUB_PREVIEW_STU = {
          erpId: String(d.erpId || "").trim(),
          name: String(d.name || "").trim()
        };
        switchGlobalWorkspace("parenthub_stutt");
      }
    });

    // =========================================================================
    // SPA 브라우저 뒤로가기/앞으로가기(popstate · bfcache) 무결성 엔진
    // =========================================================================
    const CMS_SPA_HIST = {
      inited: false,
      inPopstate: false,
      forceReplaceOnce: false,
      seq: 0,
      lastSig: "",
      lastPushMs: 0
    };

    function cmsCaptureSpaState_(overrides) {
      const ov = overrides || {};
      const ws = ov.ws || STATE.workspace || "portal";
      const view = ov.view || STATE.view || "daily";
      let sub = "";
      if (ov.sub !== undefined && ov.sub !== null) {
        sub = String(ov.sub);
      } else if (ws === "gatt") {
        sub = (typeof GA_STATE !== "undefined" && GA_STATE && GA_STATE.mainTab) ? String(GA_STATE.mainTab) : "class";
      } else if (ws === "matt") {
        sub = (typeof MA_STATE !== "undefined" && MA_STATE && MA_STATE.view) ? String(MA_STATE.view) : "class";
      } else if (ws === "naesin") {
        sub = (typeof NS_STATE !== "undefined" && NS_STATE && NS_STATE.tab) ? String(NS_STATE.tab) : "timeline";
      } else if (ws === "weeklytest") {
        if (typeof WT_STATE !== "undefined" && WT_STATE) {
          sub = WT_STATE.mobileScanMode ? "mscan" : (WT_STATE.section === "bank" ? "bank" : "exam");
        } else {
          sub = "exam";
        }
      }
      const sig = ws + "|" + (ws === "portal" ? view : sub);
      return { __cmsSpa: 1, ws: ws, view: view, sub: sub, sig: sig, seq: CMS_SPA_HIST.seq, ts: Date.now() };
    }

    function cmsRecordSpaHistory_(mode, overrides) {
      if (INITIAL_STUDENT_READONLY || CMS_SPA_HIST.inPopstate) return;
      if (typeof window === "undefined" || !window.history || typeof window.history.replaceState !== "function") return;
      try {
        const snap = cmsCaptureSpaState_(overrides);
        const cleanUrl = window.location.pathname + window.location.search;
        if (mode === "init" || !CMS_SPA_HIST.inited) {
          CMS_SPA_HIST.inited = true;
          CMS_SPA_HIST.lastSig = snap.sig;
          snap.seq = CMS_SPA_HIST.seq;
          window.history.replaceState(snap, "", cleanUrl);
          return;
        }
        const forceRep = CMS_SPA_HIST.forceReplaceOnce;
        CMS_SPA_HIST.forceReplaceOnce = false;
        if (mode === "replace" || forceRep) {
          CMS_SPA_HIST.lastSig = snap.sig;
          snap.seq = CMS_SPA_HIST.seq;
          window.history.replaceState(snap, "", cleanUrl);
          return;
        }
        if (snap.sig === CMS_SPA_HIST.lastSig) return;
        const now = Date.now();
        // 1클릭 연쇄 호출(예: portal 전환 + weekly 뷰 전환)은 1개의 뒤로가기 스텝으로 합침
        if (CMS_SPA_HIST.lastPushMs > 0 && (now - CMS_SPA_HIST.lastPushMs) < 120) {
          CMS_SPA_HIST.lastSig = snap.sig;
          snap.seq = CMS_SPA_HIST.seq;
          window.history.replaceState(snap, "", cleanUrl);
          return;
        }
        CMS_SPA_HIST.seq += 1;
        CMS_SPA_HIST.lastSig = snap.sig;
        CMS_SPA_HIST.lastPushMs = now;
        snap.seq = CMS_SPA_HIST.seq;
        window.history.pushState(snap, "", cleanUrl);
      } catch (_) {}
    }
    window.cmsRecordSpaHistory_ = cmsRecordSpaHistory_;

    function cmsCloseTransientOverlaysOnNav_() {
      try { closeAllQlDropdowns(); } catch (_) {}
      try { closeCmsCmdPalette(); } catch (_) {}
      try { closeCmsMobileToolsSheet(); } catch (_) {}
      try { closeQrAccessModal(); } catch (_) {}
      ["linksPopover", "cmsTextScalePop", "gaMoreMenu"].forEach(function(id) {
        const el = document.getElementById(id);
        if (el && el.classList) el.classList.remove("open");
      });
      if (typeof closePortalAccountMenu_ === "function") try { closePortalAccountMenu_(); } catch (_) {}
      if (typeof window.closeTeamChatDrawer === "function") try { window.closeTeamChatDrawer(); } catch (_) {}
      if (typeof closeAiChatDrawer === "function") try { closeAiChatDrawer(); } catch (_) {}
      if (typeof closeNaesinDrawer === "function") try { closeNaesinDrawer(); } catch (_) {}
      if (typeof closeNaesinAdminPinModal === "function") try { closeNaesinAdminPinModal(); } catch (_) {}
      if (typeof paCloseSmartPicker === "function") try { paCloseSmartPicker(); } catch (_) {}
      if (typeof closeGaSmsModal === "function") try { closeGaSmsModal(); } catch (_) {}
      if (typeof closeGaAddDateModal === "function") try { closeGaAddDateModal(); } catch (_) {}
      if (typeof closeGaAdminDrawer === "function") try { closeGaAdminDrawer(); } catch (_) {}
      if (typeof closeGaHandoutModal === "function") try { closeGaHandoutModal(); } catch (_) {}
      if (typeof closeWtMutateModal === "function") try { closeWtMutateModal(); } catch (_) {}
      if (typeof closeStSuggestMenu === "function") try { closeStSuggestMenu(); } catch (_) {}
      if (typeof closeStMoreMenu === "function") try { closeStMoreMenu(); } catch (_) {}
      if (typeof closeStPublishedLectureNote_ === "function") try { closeStPublishedLectureNote_(); } catch (_) {}
      if (typeof window.closeAbsenceBoardWallboardIfActive_ === "function") try { window.closeAbsenceBoardWallboardIfActive_(); } catch (_) {}
      if (typeof window.closeAdmissionBoardWallboardIfActive_ === "function") try { window.closeAdmissionBoardWallboardIfActive_(); } catch (_) {}
      if (typeof window.mmCloseCameraModal === "function") try { window.mmCloseCameraModal(); } catch (_) {}
      if (typeof closeNaesinOmrCameraIfActive === "function") try { closeNaesinOmrCameraIfActive(); } catch (_) {}
    }

    function cmsApplySpaStateFromHistory_(st) {
      if (INITIAL_STUDENT_READONLY) return;
      const targetWs = (st && st.ws) ? String(st.ws) : (STATE.workspace || "portal");
      const targetView = (st && st.view) ? String(st.view) : (STATE.view || "daily");
      const targetSub = (st && st.sub) ? String(st.sub) : "";

      CMS_SPA_HIST.inPopstate = true;
      try {
        cmsCloseTransientOverlaysOnNav_();
        if (targetWs === "gatt" && targetSub && targetSub !== "promote" && typeof GA_STATE !== "undefined") {
          GA_STATE.mainTab = targetSub;
        } else if (targetWs === "matt" && targetSub && typeof MA_STATE !== "undefined") {
          MA_STATE.view = targetSub;
        } else if (targetWs === "naesin" && targetSub && typeof NS_STATE !== "undefined") {
          NS_STATE.tab = targetSub;
        }

        switchGlobalWorkspace(targetWs, { fromHistory: true, spaView: targetView, spaSub: targetSub });

        if (targetWs === "portal") {
          switchView(targetView, { fromHistory: true });
        } else if (targetWs === "gatt" && targetSub) {
          if (typeof setGaMainTab === "function") setGaMainTab(targetSub);
        } else if (targetWs === "matt" && targetSub) {
          if (typeof maSetView_ === "function") maSetView_(targetSub);
        } else if (targetWs === "naesin" && targetSub) {
          if (typeof switchNaesinTab === "function") switchNaesinTab(targetSub);
        } else if (targetWs === "weeklytest" && targetSub) {
          if (targetSub === "mscan") {
            if (typeof openWeeklyTestMobileScan === "function") openWeeklyTestMobileScan("", "");
          } else {
            if (typeof exitWtMobilePocketMode_ === "function" && typeof WT_STATE !== "undefined" && WT_STATE.mobileScanMode) {
              exitWtMobilePocketMode_(true);
            }
            if (typeof openWeeklyTestSection === "function") openWeeklyTestSection(targetSub);
          }
        } else if (targetWs === "parenthub" || String(targetWs).indexOf("ext_") === 0) {
          const meta = getExtLinkMeta_(targetWs);
          const fr = meta ? document.getElementById(meta.frameId) : null;
          if (fr && meta) cmsHealExtFrameIfBlank_(fr, meta, targetWs);
        }

        CMS_SPA_HIST.lastSig = cmsCaptureSpaState_({ ws: targetWs, view: targetView, sub: targetSub }).sig;
        syncQuickLaunchActiveUI();
        syncExtWorkspaceBounds();
        updateExtLoadingOverlay();
        if (typeof cmsSyncTopNavDensity_ === "function") cmsSyncTopNavDensity_();
      } finally {
        CMS_SPA_HIST.inPopstate = false;
      }
    }

    window.addEventListener("popstate", function(ev) {
      if (INITIAL_STUDENT_READONLY) return;
      const st = ev && ev.state;
      if (st && st.__cmsSpa === 1) {
        cmsApplySpaStateFromHistory_(st);
      } else {
        // 기존/외부 히스토리 엔트리로 이동된 경우에도 현재 화면 무결성 및 빈 iframe 자가 복구
        cmsApplySpaStateFromHistory_(cmsCaptureSpaState_());
        cmsRecordSpaHistory_("replace");
      }
    });

    window.addEventListener("pageshow", function(ev) {
      if (INITIAL_STUDENT_READONLY) return;
      if (ev && ev.persisted) {
        try { hidePortalLoader_(true); } catch (_) {}
        try { cmsTopProgressHide(); } catch (_) {}
        cmsApplySpaStateFromHistory_(cmsCaptureSpaState_());
        if (typeof applyTextScale === "function") applyTextScale(STATE.textScale, true);
      }
    });

    function switchGlobalWorkspace(targetKey, opt) {
      const nextKey = targetKey || "portal";
      const fromHistory = Boolean(opt && opt.fromHistory);
      const replaceHistory = Boolean(opt && opt.replaceHistory);
      // 학생별 시간표조회에서 다른 탭으로 전환 시 재생 중인 인라인 보강영상이 있으면 자동 정지
      if ((STATE.workspace === "stutt" || STATE.workspace === "parenthub_stutt") && nextKey !== "stutt" && nextKey !== "parenthub_stutt" && typeof closeStInlineVideo === "function") {
        closeStInlineVideo(true);
      }
      // 탭 전환 직전 출석부 대기 중인 패치가 있으면 유실 없이 즉시 플러시
      if ((STATE.workspace === "gatt" || STATE.workspace === "stutt" || STATE.workspace === "parenthub_stutt") && nextKey !== "gatt" && nextKey !== "stutt" && nextKey !== "parenthub_stutt" && typeof gaFlushPatchesNow === "function") {
        gaFlushPatchesNow();
      }
      if (STATE.workspace === "matt" && nextKey !== "matt" && typeof maFlushPatchesNow === "function") {
        maFlushPatchesNow();
      }
      // 이미 열려 있는 외부/내신/출석부/학생시간표 탭 버튼을 한 번 더 누르면 즉시 새로고침 (히스토리 복원 시에는 새로고침 건너뜀)
      if (!fromHistory && nextKey !== "portal" && nextKey !== "portal_admin" && STATE.workspace === nextKey) {
        if (nextKey === "naesin_today" || nextKey === "naesinomr") {
          if (typeof ensureNaesinOmrLoaded === "function") ensureNaesinOmrLoaded(true);
          return;
        }
        if (nextKey === "naesin") {
          if (typeof fetchNaesinData === "function") fetchNaesinData(true, "qlBtn_naesin");
          return;
        }
        if (nextKey === "schoolvac") {
          if (typeof fetchSchoolVacationData === "function") fetchSchoolVacationData(true, "qlBtn_schoolvac");
          return;
        }
        if (nextKey === "gatt") {
          if (typeof fetchGAttendanceData === "function") fetchGAttendanceData(true, "qlBtn_gatt");
          return;
        }
        if (nextKey === "matt") {
          if (typeof fetchMAttendanceData === "function") fetchMAttendanceData(true, "qlBtn_matt");
          return;
        }
        if (nextKey === "stutt" || nextKey === "parenthub_stutt") {
          if (typeof refreshStudentTimetableWorkspace === "function") refreshStudentTimetableWorkspace("qlBtn_stutt");
          return;
        }
        if (nextKey === "weeklytest") {
          if (typeof fetchWeeklyTestBootstrap === "function") fetchWeeklyTestBootstrap(true, "qlBtn_weeklytest");
          return;
        }
        reloadActiveExtFrame();
        return;
      }

      if (typeof paCloseSmartPicker === "function") paCloseSmartPicker();
      if (nextKey !== "parenthub_stutt") {
        clearParentHubStuttPreview_();
      }

      STATE.workspace = nextKey;
      const topNav = document.getElementById("portalTopNav");
      const mainWrap = document.getElementById("portalMainWrap");
      const extWrap = document.getElementById("extWorkspaceWrap");
      const naesinWrap = document.getElementById("naesinWorkspaceWrap");
      const naesinGradeWrap = document.getElementById("naesinGradeWorkspaceWrap");
      const schoolVacWrap = document.getElementById("schoolVacWorkspaceWrap");
      const naesinPrepWrap = document.getElementById("naesinPrepWorkspaceWrap");
      const naesinOmrWrap = document.getElementById("naesinOmrWorkspaceWrap");
      const gattWrap = document.getElementById("gattWorkspaceWrap");
      const mattWrap = document.getElementById("mattWorkspaceWrap");
      const absenceBoardWrap = document.getElementById("absenceBoardWorkspaceWrap");
      const admissionBoardWrap = document.getElementById("admissionBoardWorkspaceWrap");
      const admissionDocsWrap = document.getElementById("admissionDocsWorkspaceWrap");
      const mmockWrap = document.getElementById("mmockWorkspaceWrap");
      const stuttWrap = document.getElementById("stuttWorkspaceWrap");
      const portalAdminWrap = document.getElementById("portalAdminWorkspaceWrap");
      const wtWrap = document.getElementById("weeklyTestWorkspaceWrap");
      const hideLazyWrap_ = function(w) {
        if (!w) return;
        w.classList.remove("active");
        w.style.display = (w.getAttribute && w.getAttribute("data-lazy-placeholder") === "1") ? "none" : "";
      };
      if (naesinWrap && STATE.workspace !== "naesin") hideLazyWrap_(naesinWrap);
      if (naesinGradeWrap && STATE.workspace !== "naesingrade") hideLazyWrap_(naesinGradeWrap);
      if (schoolVacWrap && STATE.workspace !== "schoolvac") hideLazyWrap_(schoolVacWrap);
      if (gattWrap && STATE.workspace !== "gatt") hideLazyWrap_(gattWrap);
      if (mattWrap && STATE.workspace !== "matt") hideLazyWrap_(mattWrap);
      if (absenceBoardWrap && STATE.workspace !== "absence_board") hideLazyWrap_(absenceBoardWrap);
      if (STATE.workspace !== "absence_board" && typeof window.closeAbsenceBoardWallboardIfActive_ === "function") window.closeAbsenceBoardWallboardIfActive_();
      if (admissionBoardWrap && STATE.workspace !== "admission_board") hideLazyWrap_(admissionBoardWrap);
      if (STATE.workspace !== "admission_board" && typeof window.closeAdmissionBoardWallboardIfActive_ === "function") window.closeAdmissionBoardWallboardIfActive_();
      if (admissionDocsWrap && STATE.workspace !== "admission_docs") hideLazyWrap_(admissionDocsWrap);
      if (mmockWrap && STATE.workspace !== "mmock") hideLazyWrap_(mmockWrap);
      if (STATE.workspace !== "mmock" && typeof window.mmCloseCameraModal === "function") window.mmCloseCameraModal();
      if (stuttWrap && STATE.workspace !== "stutt" && STATE.workspace !== "parenthub_stutt") hideLazyWrap_(stuttWrap);
      if (portalAdminWrap && STATE.workspace !== "portal_admin") hideLazyWrap_(portalAdminWrap);
      if (naesinPrepWrap && STATE.workspace !== "naesinprep") {
        naesinPrepWrap.classList.remove("active");
        naesinPrepWrap.style.display = "none";
      }
      const isOmrFamily = (STATE.workspace === "naesinomr" || STATE.workspace === "naesin_today");
      if (naesinOmrWrap && !isOmrFamily) {
        naesinOmrWrap.classList.remove("active");
        naesinOmrWrap.style.display = "none";
      }
      if (!isOmrFamily && typeof closeNaesinOmrCameraIfActive === "function") {
        closeNaesinOmrCameraIfActive();
      }
      if (wtWrap && STATE.workspace !== "weeklytest") {
        wtWrap.classList.remove("active");
        wtWrap.style.display = (typeof openWeeklyTestSection === "function") ? "" : "none";
        if (document.body && document.body.classList) document.body.classList.remove("wt-pocket-scan-active");
      }
      if (STATE.workspace !== "weeklytest" && typeof closeWtCameraScanner === "function" && typeof WT_CAM_STREAM !== "undefined" && WT_CAM_STREAM) {
        closeWtCameraScanner();
      }

      closeCmsMobileSidebar();
      if (topNav) {
        topNav.style.display = "";
        topNav.style.visibility = "visible";
        topNav.style.pointerEvents = "auto";
      }

      syncQuickLaunchActiveUI();
      syncExtWorkspaceBounds();

      const hideMainWrap_ = function() {
        if (mainWrap) {
          mainWrap.style.display = "none";
          mainWrap.style.visibility = "hidden";
          mainWrap.style.pointerEvents = "none";
        }
      };
      const showMainWrap_ = function() {
        if (mainWrap) {
          mainWrap.style.display = "";
          mainWrap.style.visibility = "visible";
          mainWrap.style.pointerEvents = "auto";
        }
      };
      const hideExtWrap_ = function() {
        if (extWrap) {
          extWrap.classList.remove("active");
          extWrap.style.left = "";
          Array.prototype.forEach.call(extWrap.querySelectorAll(".ext-iframe"), function(fr) {
            fr.classList.remove("active");
          });
        }
      };

      if (STATE.workspace === "weeklytest") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (wtWrap) {
          wtWrap.classList.add("active");
          wtWrap.style.display = (typeof openWeeklyTestSection !== "function") ? "block" : "";
        }
        if (typeof syncWtPostureChrome_ === "function") syncWtPostureChrome_();
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureWeeklyTestLoaded === "function") {
          ensureWeeklyTestLoaded("qlBtn_weeklytest");
        } else if (typeof ensureWeeklyTestModuleMounted_ === "function") {
          ensureWeeklyTestModuleMounted_(function() {
            if (typeof syncWtPostureChrome_ === "function") syncWtPostureChrome_();
            if (typeof ensureWeeklyTestLoaded === "function") ensureWeeklyTestLoaded("qlBtn_weeklytest");
          });
        }
      } else if (STATE.workspace === "portal") {
        hideExtWrap_();
        showMainWrap_();
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
      } else if (STATE.workspace === "portal_admin") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (portalAdminWrap) {
          portalAdminWrap.classList.add("active");
          if (portalAdminWrap.getAttribute("data-lazy-placeholder") === "1") portalAdminWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensurePortalLazyPartial_ === "function" && !PORTAL_LAZY_META_.PortalAdminView.isReady()) {
          ensurePortalLazyPartial_("PortalAdminView", function(ok) {
            if (!ok || STATE.workspace !== "portal_admin") return;
            const w = document.getElementById("portalAdminWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
          });
        }
      } else if (STATE.workspace === "naesin") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (naesinWrap) {
          naesinWrap.classList.add("active");
          if (naesinWrap.getAttribute("data-lazy-placeholder") === "1") naesinWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureNaesinLoaded === "function") {
          ensureNaesinLoaded("qlBtn_naesin");
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("NaesinView", function(ok) {
            if (!ok || STATE.workspace !== "naesin") return;
            const w = document.getElementById("naesinWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureNaesinLoaded === "function") ensureNaesinLoaded("qlBtn_naesin");
          });
        }
      } else if (STATE.workspace === "naesingrade") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (naesinGradeWrap) {
          naesinGradeWrap.classList.add("active");
          if (naesinGradeWrap.getAttribute("data-lazy-placeholder") === "1") naesinGradeWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureNaesinGradeLoaded === "function") {
          ensureNaesinGradeLoaded("qlBtn_naesingrade");
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("NaesinGradeView", function(ok) {
            if (!ok || STATE.workspace !== "naesingrade") return;
            const w = document.getElementById("naesinGradeWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureNaesinGradeLoaded === "function") ensureNaesinGradeLoaded("qlBtn_naesingrade");
          });
        }
      } else if (STATE.workspace === "schoolvac") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (schoolVacWrap) {
          schoolVacWrap.classList.add("active");
          if (schoolVacWrap.getAttribute("data-lazy-placeholder") === "1") schoolVacWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureSchoolVacationLoaded === "function") {
          ensureSchoolVacationLoaded("qlBtn_schoolvac");
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("SchoolVacationView", function(ok) {
            if (!ok || STATE.workspace !== "schoolvac") return;
            const w = document.getElementById("schoolVacWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureSchoolVacationLoaded === "function") ensureSchoolVacationLoaded("qlBtn_schoolvac");
          });
        }
      } else if (STATE.workspace === "naesinprep") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (naesinPrepWrap) { naesinPrepWrap.style.display = ""; naesinPrepWrap.classList.add("active"); }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureNaesinPrepModuleMounted_ === "function") {
          ensureNaesinPrepModuleMounted_(function() {
            const nw = document.getElementById("naesinPrepWorkspaceWrap");
            if (nw && STATE.workspace === "naesinprep") { nw.style.display = ""; nw.classList.add("active"); }
            if (typeof ensureNaesinPrepLoaded === "function") ensureNaesinPrepLoaded(false);
          });
        }
      } else if (STATE.workspace === "naesinomr" || STATE.workspace === "naesin_today") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        const targetMode = (STATE.workspace === "naesin_today") ? "today" : "omr";
        window.__PENDING_NO_MODE__ = targetMode;
        if (naesinOmrWrap) { naesinOmrWrap.style.display = ""; naesinOmrWrap.classList.add("active"); }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureNaesinOmrModuleMounted_ === "function") {
          ensureNaesinOmrModuleMounted_(function() {
            const nw = document.getElementById("naesinOmrWorkspaceWrap");
            const curIsOmr = (STATE.workspace === "naesinomr" || STATE.workspace === "naesin_today");
            if (nw && curIsOmr) { nw.style.display = ""; nw.classList.add("active"); }
            if (typeof noApplyWorkspaceMode_ === "function") {
              noApplyWorkspaceMode_(STATE.workspace === "naesin_today" ? "today" : "omr", window.__PENDING_NO_TAB__ || "");
            }
            if (typeof ensureNaesinOmrLoaded === "function") ensureNaesinOmrLoaded(false);
          });
        }
      } else if (STATE.workspace === "gatt") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (gattWrap) {
          gattWrap.classList.add("active");
          if (gattWrap.getAttribute("data-lazy-placeholder") === "1") gattWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureGAttendanceLoaded === "function") {
          ensureGAttendanceLoaded("qlBtn_gatt");
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("GAttendanceView", function(ok) {
            if (!ok || STATE.workspace !== "gatt") return;
            const w = document.getElementById("gattWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureGAttendanceLoaded === "function") ensureGAttendanceLoaded("qlBtn_gatt");
          });
        }
      } else if (STATE.workspace === "matt") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (mattWrap) {
          mattWrap.classList.add("active");
          if (mattWrap.getAttribute("data-lazy-placeholder") === "1") mattWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureMAttendanceLoaded === "function") {
          ensureMAttendanceLoaded("qlBtn_matt");
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("MAttendanceView", function(ok) {
            if (!ok || STATE.workspace !== "matt") return;
            const w = document.getElementById("mattWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureMAttendanceLoaded === "function") ensureMAttendanceLoaded("qlBtn_matt");
          });
        }
      } else if (STATE.workspace === "absence_board") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (absenceBoardWrap) {
          absenceBoardWrap.classList.add("active");
          if (absenceBoardWrap.getAttribute("data-lazy-placeholder") === "1") absenceBoardWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureAbsenceBoardLoaded === "function") {
          ensureAbsenceBoardLoaded("qlBtn_absence_board");
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("AbsenceBoardView", function(ok) {
            if (!ok || STATE.workspace !== "absence_board") return;
            const w = document.getElementById("absenceBoardWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureAbsenceBoardLoaded === "function") ensureAbsenceBoardLoaded("qlBtn_absence_board");
          });
        }
      } else if (STATE.workspace === "admission_board") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (admissionBoardWrap) {
          admissionBoardWrap.classList.add("active");
          if (admissionBoardWrap.getAttribute("data-lazy-placeholder") === "1") admissionBoardWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureAdmissionBoardLoaded === "function") {
          ensureAdmissionBoardLoaded("qlBtn_admission_board");
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("AdmissionBoardView", function(ok) {
            if (!ok || STATE.workspace !== "admission_board") return;
            const w = document.getElementById("admissionBoardWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureAdmissionBoardLoaded === "function") ensureAdmissionBoardLoaded("qlBtn_admission_board");
          });
        }
      } else if (STATE.workspace === "admission_docs") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (admissionDocsWrap) {
          admissionDocsWrap.classList.add("active");
          if (admissionDocsWrap.getAttribute("data-lazy-placeholder") === "1") admissionDocsWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureAdmissionDocsLoaded === "function") {
          ensureAdmissionDocsLoaded("qlBtn_admission_docs");
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("AdmissionDocsView", function(ok) {
            if (!ok || STATE.workspace !== "admission_docs") return;
            const w = document.getElementById("admissionDocsWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureAdmissionDocsLoaded === "function") ensureAdmissionDocsLoaded("qlBtn_admission_docs");
          });
        }
      } else if (STATE.workspace === "mmock") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (mmockWrap) {
          mmockWrap.classList.add("active");
          if (mmockWrap.getAttribute("data-lazy-placeholder") === "1") mmockWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureMMockLoaded === "function") {
          ensureMMockLoaded(false);
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("MMockView", function(ok) {
            if (!ok || STATE.workspace !== "mmock") return;
            const w = document.getElementById("mmockWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureMMockLoaded === "function") ensureMMockLoaded(false);
          });
        }
      } else if (STATE.workspace === "stutt") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (stuttWrap) {
          stuttWrap.classList.add("active");
          if (stuttWrap.getAttribute("data-lazy-placeholder") === "1") stuttWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureStudentTimetableLoaded === "function") {
          ensureStudentTimetableLoaded("qlBtn_stutt");
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("StudentTimetableView", function(ok) {
            if (!ok || STATE.workspace !== "stutt") return;
            const w = document.getElementById("stuttWorkspaceWrap");
            if (w) { w.style.display = ""; w.classList.add("active"); }
            if (typeof ensureStudentTimetableLoaded === "function") ensureStudentTimetableLoaded("qlBtn_stutt");
          });
        }
      } else if (STATE.workspace === "parenthub_stutt") {
        hidePortalLoader_();
        hideExtWrap_();
        hideMainWrap_();
        if (document.body && document.body.classList) {
          document.body.classList.add("st-parenthub-preview");
        }
        const applyParentHubStutt_ = function() {
          const phLbl = document.getElementById("stPhStuLabel");
          if (phLbl) {
            const nm = PARENT_HUB_PREVIEW_STU.name || "-";
            const erp = PARENT_HUB_PREVIEW_STU.erpId || "";
            phLbl.textContent = nm + " 학생" + (erp ? " (" + erp + ")" : "");
          }
          if (typeof ST_STATE !== "undefined") {
            ST_STATE.urlLockedErp = PARENT_HUB_PREVIEW_STU.erpId || "";
            ST_STATE.urlLockedName = PARENT_HUB_PREVIEW_STU.name || "";
            if (ST_STATE.urlLockedErp) {
              ST_STATE.selectedKey = "ID:" + ST_STATE.urlLockedErp;
            }
            ST_STATE.banFilter = "ALL";
            ST_STATE.absentOnly = false;
            ST_STATE.query = "";
          }
          const w = document.getElementById("stuttWorkspaceWrap");
          if (w) { w.style.display = ""; w.classList.add("active"); }
          if (typeof ensureStudentTimetableLoaded === "function") ensureStudentTimetableLoaded("qlBtn_parenthub");
        };
        if (stuttWrap) {
          stuttWrap.classList.add("active");
          if (stuttWrap.getAttribute("data-lazy-placeholder") === "1") stuttWrap.style.display = "block";
        }
        if (document.body && document.body.style) document.body.style.overflow = "";
        updateExtLoadingOverlay();
        if (typeof ensureStudentTimetableLoaded === "function") {
          applyParentHubStutt_();
        } else if (typeof ensurePortalLazyPartial_ === "function") {
          ensurePortalLazyPartial_("StudentTimetableView", function(ok) {
            if (!ok || STATE.workspace !== "parenthub_stutt") return;
            applyParentHubStutt_();
          });
        }
      } else {
        const meta = getExtLinkMeta_(STATE.workspace);
        if (!meta || !meta.url) {
          STATE.workspace = "portal";
          hideExtWrap_();
          showMainWrap_();
          if (document.body && document.body.style) document.body.style.overflow = "";
          syncQuickLaunchActiveUI();
          updateExtLoadingOverlay();
          if (typeof paSyncFloatingSaveBarVisibility === "function") paSyncFloatingSaveBarVisibility();
          syncStudioAtmosphereUI();
          syncAdminModeButtonsUI();
          return;
        }
        hideMainWrap_();
        if (document.body && document.body.style) document.body.style.overflow = "hidden";

        if (extWrap) {
          extWrap.classList.add("active");
          syncExtWorkspaceBounds();
          Array.prototype.forEach.call(extWrap.querySelectorAll(".ext-iframe"), function(fr) {
            if (fr.id !== meta.frameId) fr.classList.remove("active");
          });
          ensureExtFrame(STATE.workspace, true);
          updateExtLoadingOverlay();
          if (STATE.workspace === "parenthub" && typeof deliverParentHubTeacherPreview_ === "function") {
            setTimeout(function() { deliverParentHubTeacherPreview_(PENDING_PARENTHUB_TARGET_STU); }, 140);
          }
          if (STATE.workspace === findErpScoreExtKey_() && !PENDING_ERP_ATT_OPEN) {
            setTimeout(syncErpAttendanceCatalogNow_, 120);
          }
        }
      }

      if (typeof paSyncFloatingSaveBarVisibility === "function") paSyncFloatingSaveBarVisibility();
      syncStudioAtmosphereUI();
      syncAdminModeButtonsUI();
      if (!fromHistory) {
        cmsRecordSpaHistory_(replaceHistory ? "replace" : "push", {
          ws: STATE.workspace,
          view: (opt && opt.spaView) ? opt.spaView : undefined,
          sub: (opt && opt.spaSub !== undefined) ? opt.spaSub : undefined
        });
      }
    }

    function openNaesinFromBrief(dateStr, targetTab, subMode) {
      const applyBriefJump_ = function() {
        if (typeof NS_STATE !== "undefined") {
          if (dateStr) {
            NS_STATE.rosterDate = dateStr;
            if (NAESIN && NAESIN.season && (NAESIN.season.naesinDates || []).indexOf(dateStr) !== -1) {
              NS_STATE.selectedNaesinDate = dateStr;
              NS_STATE.attDate = dateStr;
            }
          }
          if (targetTab) NS_STATE.tab = targetTab;
          if (subMode === "dailyRoster") NS_STATE.secMode = "dailyRoster";
          else if (subMode === "kanban") NS_STATE.secMode = "kanban";
        }
      };
      if (typeof NS_STATE !== "undefined") {
        applyBriefJump_();
        switchGlobalWorkspace("naesin");
        return;
      }
      switchGlobalWorkspace("naesin");
      if (typeof ensurePortalLazyPartial_ === "function") {
        ensurePortalLazyPartial_("NaesinView", function(ok) {
          if (!ok || STATE.workspace !== "naesin") return;
          applyBriefJump_();
          if (typeof renderNaesinAll === "function" && NAESIN) renderNaesinAll();
          if (typeof ensureNaesinLoaded === "function") ensureNaesinLoaded("qlBtn_naesin");
        });
      }
    }

    function reloadActiveExtFrame() {
      if (STATE.workspace === "portal" || STATE.workspace === "portal_admin" || STATE.workspace === "naesin" || STATE.workspace === "gatt" || STATE.workspace === "stutt" || STATE.workspace === "parenthub_stutt" || STATE.workspace === "weeklytest") return;
      const meta = getExtLinkMeta_(STATE.workspace);
      if (!meta) return;
      if (meta.key === "parenthub") {
        PARENT_HUB_SOURCE_WIN = null;
      }
      const oldFrame = document.getElementById(meta.frameId);
      if (oldFrame && oldFrame.parentNode) {
        oldFrame.parentNode.removeChild(oldFrame);
      }
      STATE.frameLoaded[meta.key] = false;
      if (meta.url) {
        ensureExtFrame(STATE.workspace, true);
        updateExtLoadingOverlay();
        toast(meta.name + " 화면 다시 불러오는 중...");
      }
    }

    // =========================================================================
    // 상태 변경 핸들러
    // =========================================================================
    function switchView(v, opt) {
      const fromHistory = Boolean(opt && opt.fromHistory);
      const replaceHistory = Boolean(opt && opt.replaceHistory);
      STATE.view = v;
      document.querySelectorAll("#primaryViewDock .view-tab[data-view], .segmented .seg-btn[data-view]").forEach(function(b) {
        b.classList.toggle("active", b.getAttribute("data-view") === v);
      });
      document.querySelectorAll(".view-pane").forEach(function(p) {
        p.classList.toggle("active", p.id === "view-" + v);
      });
      syncQuickLaunchActiveUI();
      render();
      if (!fromHistory && STATE.workspace === "portal" && typeof cmsRecordSpaHistory_ === "function") {
        cmsRecordSpaHistory_(replaceHistory ? "replace" : "push", { ws: "portal", view: v });
      }
    }

    function onTeacherChange(val) {
      const auth = typeof getPortalAuthState === "function" ? getPortalAuthState() : null;
      if (auth && auth.loggedIn && auth.role === "teacher" && auth.teacher) {
        val = auth.teacher;
      }
      STATE.teacher = val;
      localStorage.setItem("CMS_MIN_TEACHER", val);
      syncTeacherUI();
      if (typeof syncGaTeacherDropdown_ === "function") syncGaTeacherDropdown_();
      if (typeof tcSyncAuthIdentity_ === "function") tcSyncAuthIdentity_();
      render();
    }

    function toggleFocus() {
      STATE.focus = !STATE.focus;
      localStorage.setItem("CMS_MIN_FOCUS", String(STATE.focus));
      syncTeacherUI();
      render();
    }

    function syncTeacherUI() {
      const box = document.getElementById("teacherBox");
      const btn = document.getElementById("focusBtn");
      const sel = document.getElementById("teacherSelect");
      if (sel.value !== STATE.teacher) sel.value = STATE.teacher;
      box.classList.toggle("active-spotlight", Boolean(STATE.teacher));
      btn.classList.toggle("on", Boolean(STATE.teacher && STATE.focus));
    }

    function onSearch(q) {
      STATE.query = String(q || "").trim();
      document.getElementById("searchClear").style.display = STATE.query ? "block" : "none";
      render();
    }

    function clearSearch() {
      document.getElementById("searchInput").value = "";
      onSearch("");
    }

    function parseDailyIso_(ds) {
      if (!ds) return null;
      const p = String(ds).split("-").map(Number);
      if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return null;
      return new Date(p[0], p[1] - 1, p[2], 12, 0, 0);
    }

    function formatDailyIso_(dt) {
      if (!dt || isNaN(dt.getTime())) return "";
      return dt.getFullYear() + "-" + ("0" + (dt.getMonth() + 1)).slice(-2) + "-" + ("0" + dt.getDate()).slice(-2);
    }

    function addDailyDaysIso_(ds, delta) {
      const dt = parseDailyIso_(ds);
      if (!dt) return "";
      dt.setDate(dt.getDate() + Number(delta || 0));
      return formatDailyIso_(dt);
    }

    function getDailyMondayIso_(ds) {
      const dt = parseDailyIso_(ds);
      if (!dt) return "";
      const dow = dt.getDay();
      const diff = dow === 0 ? -6 : 1 - dow;
      dt.setDate(dt.getDate() + diff);
      return formatDailyIso_(dt);
    }

    function formatDailyWeekFromMonday_(monIso) {
      const dt = parseDailyIso_(monIso);
      if (!dt) return "";
      const thu = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 3, 12, 0, 0);
      return thu.getFullYear() + "년 " + (thu.getMonth() + 1) + "월 " + Math.ceil(thu.getDate() / 7) + "주차";
    }

    function getSavedWeekMondayIso_(wkName) {
      if (!PORTAL || !wkName) return "";
      const blks = (PORTAL._byWeek && PORTAL._byWeek[wkName])
        || (PORTAL.timetableBlocks || []).filter(function(b) { return b.week === wkName; });
      let minD = "";
      blks.forEach(function(b) {
        if (b.date && (!minD || b.date < minD)) minD = b.date;
      });
      return minD ? getDailyMondayIso_(minD) : "";
    }

    function findPortalWeekForDate_(d) {
      if (!PORTAL || !d) return "";
      const byD = (PORTAL._byDate && PORTAL._byDate[d]) || [];
      const blk = byD[0] || (PORTAL.timetableBlocks || []).find(function(b) { return b.date === d; });
      if (blk && blk.week) return blk.week;
      const dMon = getDailyMondayIso_(d);
      if (!dMon) return "";
      const weeks = PORTAL.weeks || [];
      for (let i = 0; i < weeks.length; i++) {
        if (getSavedWeekMondayIso_(weeks[i]) === dMon) return weeks[i];
      }
      return "";
    }

    function resolveTodayBriefDate_() {
      if (!PORTAL) return "";
      const td = (typeof formatDailyIso_ === "function" ? formatDailyIso_(new Date()) : "") || PORTAL.today || "";
      const dates = PORTAL.dates || [];
      if (dates.indexOf(td) !== -1) return td;
      const next = dates.find(function(d) { return d >= td; });
      return next || td;
    }

    function getAdjacentStepDate_(curDate, dir) {
      const dates = (PORTAL && Array.isArray(PORTAL.dates)) ? PORTAL.dates : [];
      if (dir < 0) {
        for (let i = dates.length - 1; i >= 0; i--) {
          if (dates[i] < curDate) return dates[i];
        }
        return addDailyDaysIso_(curDate, -1);
      }
      for (let i = 0; i < dates.length; i++) {
        if (dates[i] > curDate) return dates[i];
      }
      return addDailyDaysIso_(curDate, 1);
    }

    function shortStepBtnLabel_(ds) {
      if (!ds) return "";
      const p = String(ds).split("-").map(Number);
      if (p.length !== 3) return ds;
      return p[1] + "/" + p[2] + "(" + getDayChar(ds) + ")";
    }

    function selectDate(d) {
      if (!d) return;
      STATE._userPickedDate = true;
      STATE.selectedDate = d;
      const matchedWeek = findPortalWeekForDate_(d);
      if (matchedWeek) {
        STATE._userPickedWeek = true;
        STATE.selectedWeek = matchedWeek;
        const wkSel = document.getElementById("weeklySelect");
        if (wkSel) wkSel.value = matchedWeek;
        syncWeeklyStepperUI();
      }
      render();
    }

    function jumpToToday() {
      if (!PORTAL) return;
      const target = resolveTodayBriefDate_();
      if (target) selectDate(target);
      toast("오늘 기준 브리핑으로 이동했습니다");
    }

    function stepDate(dir) {
      const nextDate = getAdjacentStepDate_(STATE.selectedDate, dir < 0 ? -1 : 1);
      if (nextDate) selectDate(nextDate);
    }

    function resolveDailyWeekStepTarget_(dir) {
      if (!PORTAL) return null;
      const weeks = PORTAL.weeks || [];
      if (!weeks.length) return null;
      const curDate = STATE.selectedDate || "";
      const curMatchedWk = findPortalWeekForDate_(curDate);
      let targetWk = "";

      if (curMatchedWk) {
        const idx = weeks.indexOf(curMatchedWk);
        const nextIdx = idx + (dir < 0 ? -1 : 1);
        if (idx !== -1 && nextIdx >= 0 && nextIdx < weeks.length) {
          targetWk = weeks[nextIdx];
        }
      } else {
        const curMon = getDailyMondayIso_(curDate);
        if (dir < 0) {
          for (let i = weeks.length - 1; i >= 0; i--) {
            const wMon = getSavedWeekMondayIso_(weeks[i]);
            if (wMon && wMon < curMon) { targetWk = weeks[i]; break; }
          }
        } else {
          for (let i = 0; i < weeks.length; i++) {
            const wMon = getSavedWeekMondayIso_(weeks[i]);
            if (wMon && wMon > curMon) { targetWk = weeks[i]; break; }
          }
        }
      }
      if (!targetWk) return null;

      const wkDates = [];
      (PORTAL.timetableBlocks || []).forEach(function(b) {
        if (b.week === targetWk && wkDates.indexOf(b.date) === -1) wkDates.push(b.date);
      });
      wkDates.sort();
      if (!wkDates.length) return null;

      const curDayChar = getDayChar(curDate);
      const sameDow = wkDates.find(function(wd) { return getDayChar(wd) === curDayChar; });
      const pickedDate = sameDow || (dir > 0 ? wkDates[0] : wkDates[wkDates.length - 1]);
      return { week: targetWk, date: pickedDate };
    }

    function stepDailyWeek(dir) {
      const target = resolveDailyWeekStepTarget_(dir < 0 ? -1 : 1);
      if (!target || !target.date) return;
      selectDate(target.date);
    }

    function syncWeeklyStepperUI() {
      const weeks = (PORTAL && Array.isArray(PORTAL.weeks)) ? PORTAL.weeks : [];
      const sel = document.getElementById("weeklySelect");
      const prevBtn = document.getElementById("weeklyPrevBtn");
      const nextBtn = document.getElementById("weeklyNextBtn");
      if (sel && STATE.selectedWeek && sel.value !== STATE.selectedWeek && weeks.indexOf(STATE.selectedWeek) !== -1) {
        sel.value = STATE.selectedWeek;
      }
      const idx = weeks.indexOf(STATE.selectedWeek);
      const hasPrev = idx > 0;
      const hasNext = idx !== -1 && idx < weeks.length - 1;
      if (prevBtn) {
        prevBtn.disabled = !hasPrev;
        prevBtn.title = hasPrev ? ("이전 주차: " + weeks[idx - 1]) : "이전 주차 없음";
      }
      if (nextBtn) {
        nextBtn.disabled = !hasNext;
        nextBtn.title = hasNext ? ("다음 주차: " + weeks[idx + 1]) : "다음 주차 없음";
      }
    }

    function stepWeek(dir) {
      if (!PORTAL) return;
      const weeks = PORTAL.weeks || [];
      if (!weeks.length) return;
      let idx = weeks.indexOf(STATE.selectedWeek);
      if (idx === -1) idx = 0;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= weeks.length) return;
      onWeekSelect(weeks[nextIdx]);
    }

    function onWeekSelect(w) {
      STATE._userPickedWeek = true;
      STATE.selectedWeek = w;
      syncWeeklyStepperUI();
      renderWeekly();
    }

    function setWeeklyGroup(g) {
      STATE.weeklyGroup = g;
      renderWeekly();
    }

    function syncWeeklyLayoutButtons() {
      if (STATE.weeklyLayout === "board") STATE.weeklyLayout = "board_track";
      const m = STATE.weeklyLayout;
      const b1 = document.getElementById("layoutTrackBtn");
      const b2 = document.getElementById("layoutChronoBtn");
      const b3 = document.getElementById("layoutDayBtn");
      if (b1) b1.classList.toggle("active", m === "board_track");
      if (b2) b2.classList.toggle("active", m === "board_chrono");
      if (b3) b3.classList.toggle("active", m === "day");
    }

    function setWeeklyLayout(mode) {
      STATE.weeklyLayout = mode;
      localStorage.setItem("CMS_MIN_WK_LAYOUT", mode);
      syncWeeklyLayoutButtons();
      renderWeekly();
    }

    function stepMonth(dir) {
      let m = STATE.calMonth + dir, y = STATE.calYear;
      if (m < 1) { m = 12; y--; }
      if (m > 12) { m = 1; y++; }
      STATE.calYear = y;
      STATE.calMonth = m;
      renderMonthly();
    }

    function jumpToCurrentMonth() {
      const td = (PORTAL && PORTAL.today) ? PORTAL.today : formatDailyIso_(new Date());
      const p = String(td).split("-").map(Number);
      if (p.length === 3 && p[0] && p[1]) {
        STATE.calYear = p[0];
        STATE.calMonth = p[1];
        renderMonthly();
      }
    }

    function setMeetingTab(tab, btn) {
      STATE.meetingTab = tab;
      document.querySelectorAll("#meetingFilterStrip .day-chip").forEach(function(b) { b.classList.remove("active"); });
      if (btn) btn.classList.add("active");
      renderMeeting();
    }

    // =========================================================================
    // 공통 포맷 & 매칭
    // =========================================================================
    function heroDateLabel(ds) {
      if (!ds) return "";
      const p = ds.split("-").map(Number);
      const dw = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"][new Date(p[0], p[1]-1, p[2]).getDay()];
      return p[1] + "월 " + p[2] + "일 " + dw;
    }

    function shortDayLabel(ds) {
      if (!ds) return "";
      const p = ds.split("-").map(Number);
      const dw = ["일", "월", "화", "수", "목", "금", "토"][new Date(p[0], p[1]-1, p[2]).getDay()];
      return dw + " " + p[2];
    }

    function shortMdDay(ds) {
      if (!ds) return "";
      const p = ds.split("-").map(Number);
      const dw = ["일", "월", "화", "수", "목", "금", "토"][new Date(p[0], p[1]-1, p[2]).getDay()];
      return p[1] + "/" + p[2] + " (" + dw + ")";
    }

    function getDayChar(ds) {
      if (!ds) return "";
      const p = ds.split("-").map(Number);
      return ["일", "월", "화", "수", "목", "금", "토"][new Date(p[0], p[1]-1, p[2]).getDay()];
    }

    function isMyTch(val) {
      return Boolean(STATE.teacher && val && String(val).indexOf(STATE.teacher) !== -1);
    }

    function isHit(str) {
      return Boolean(STATE.query && String(str || "").toLowerCase().indexOf(STATE.query.toLowerCase()) !== -1);
    }

    // =========================================================================
    // 메인 렌더 라우터 & 상단 4대 뷰 탭 실시간 건수 배지 동기화
    // =========================================================================
    function updateViewTabBadges_() {
      if (!PORTAL) return;
      const d = STATE.selectedDate || PORTAL.today || "";
      const dailyNoticesCnt = (PORTAL.dailyNotices || []).filter(function(n) {
        if (n.category === "내신특이사항") {
          return Boolean(n.startDate && d >= n.startDate && d <= (n.endDate || n.startDate));
        }
        return !n.startDate || (d >= n.startDate && d <= (n.endDate || n.startDate));
      }).length;
      const dailySchedCnt = (PORTAL.schedules || []).filter(function(s) {
        return s.startDate === d || s.endDate === d;
      }).length;
      const dailyTotal = dailyNoticesCnt + dailySchedCnt;

      const ym = (STATE.calYear || new Date().getFullYear()) + "-" + ("0" + (STATE.calMonth || (new Date().getMonth() + 1))).slice(-2);
      const monthlyTotal = (PORTAL.schedules || []).filter(function(s) {
        if (!s.startDate) return false;
        return ym >= s.startDate.slice(0, 7) && ym <= (s.endDate || s.startDate).slice(0, 7);
      }).length;

      const meetingSchedCnt = (PORTAL.schedules || []).filter(function(s) {
        const c = String(s.category || "");
        return c === "학사일정" || c === "개강·설명회" || c === "개강_설명회" || c.indexOf("과고") !== -1 || c.indexOf("KMO") !== -1;
      }).length;
      const meetingNaesinCnt = (PORTAL.dailyNotices || []).filter(function(n) {
        return n.category === "내신특이사항";
      }).length;
      const meetingTotal = meetingSchedCnt + meetingNaesinCnt;

      function setBadge(id, cnt) {
        const el = document.getElementById(id);
        if (!el) return;
        if (cnt > 0) {
          el.textContent = String(cnt);
          el.style.display = "inline-flex";
        } else {
          el.style.display = "none";
        }
      }
      const admRows = (PORTAL && Array.isArray(PORTAL.admissionResults)) ? PORTAL.admissionResults : [];
      const admLatestYr = admRows.length ? admRows[0].year : "";
      const admGiftedCnt = admRows
        .filter(function(r) { return r.year === admLatestYr && r.category === "영재학교"; })
        .reduce(function(acc, r) { return acc + (Number(r.count) || 0); }, 0);
      const admSciCnt = admRows
        .filter(function(r) { return r.year === admLatestYr && r.category === "과학고"; })
        .reduce(function(acc, r) { return acc + (Number(r.count) || 0); }, 0);
      const admTotalCnt = admGiftedCnt + admSciCnt;
      setBadge("vtBadgeDaily", dailyTotal);
      setBadge("vtBadgeMonthly", monthlyTotal);
      setBadge("vtBadgeMeeting", meetingTotal);
      setBadge("vtBadgeAdmission", admTotalCnt);
      const admBadgeEl = document.getElementById("vtBadgeAdmission");
      if (admBadgeEl && admTotalCnt > 0) {
        admBadgeEl.title = (admLatestYr ? admLatestYr + " " : "") + "영재학교 " + admGiftedCnt + "명 + 과학고 " + admSciCnt + "명 = 총 " + admTotalCnt + "명";
      }
    }

    function render() {
      if (!PORTAL) return;
      updateViewTabBadges_();
      renderSpotlight();
      if (STATE.view === "daily") renderDaily();
      else if (STATE.view === "weekly") renderWeekly();
      else if (STATE.view === "monthly") renderMonthly();
      else if (STATE.view === "meeting") renderMeeting();
      else if (STATE.view === "admission") renderAdmissionView();
    }

    function renderSpotlight() {
      const card = document.getElementById("spotlightCard");
      if (STATE.view === "admission") {
        if (card) card.classList.remove("visible");
        return;
      }
      const activePane = document.getElementById("view-" + STATE.view);
      if (card && activePane) {
        const heroBar = activePane.querySelector(".hero-bar");
        if (heroBar && heroBar.nextSibling !== card) {
          activePane.insertBefore(card, heroBar.nextSibling);
        }
      }
      const t = STATE.teacher;
      if (!t) {
        card.classList.remove("visible");
        return;
      }
      card.classList.add("visible");
      const dateTag = shortMdDay(STATE.selectedDate);
      document.getElementById("spTitle").textContent = t + " 선생님 · " + dateTag;

      const dayBlocks = (PORTAL.timetableBlocks || []).filter(function(b) { return b.date === STATE.selectedDate; });
      const classes = [];
      const homerooms = [];

      dayBlocks.forEach(function(blk) {
        const loc = [blk.hall, blk.session].filter(Boolean).join("·");
        const locSuffix = loc ? " (" + loc + ")" : "";
        blk.periods.forEach(function(p) {
          p.cells.forEach(function(c, i) {
            if (isMyTch(c.teacher)) {
              const ban = (blk.columns[i] && blk.columns[i].name) || ("반" + (i+1));
              if (p.isHomeroom || c.subject === "담임") {
                homerooms.push(p.time + " " + blk.group + " " + ban + locSuffix);
              } else {
                classes.push(p.time + " " + blk.group + " " + ban + " · " + c.subject + locSuffix);
              }
            }
          });
        });
      });

      const vids = (PORTAL.duties.video || []).filter(function(v) { return isMyTch(v.teacher); });
      const exams = (PORTAL.duties.examMaker || []).filter(function(e) { return isMyTch(e.teacher); });

      let html = "";
      html += '<div class="sp-col-item"><div class="sp-col-label">당일 수업</div><div class="sp-tags">' +
        (classes.length ? classes.map(function(x) { return '<span class="sp-tag primary">' + esc(x) + '</span>'; }).join("") : '<span style="color:var(--text-4); font-size:12px;">배정 수업 없음</span>') +
        '</div></div>';

      html += '<div class="sp-col-item"><div class="sp-col-label">당일 담임 · 출결</div><div class="sp-inline-list">' +
        (homerooms.length ? homerooms.map(function(x) { return esc(x); }).join('<br>') : '<span style="color:var(--text-4); font-size:12px;">해당 없음</span>') +
        '</div></div>';

      html += '<div class="sp-col-item"><div class="sp-col-label" style="display:flex;align-items:center;justify-content:space-between;gap:6px;"><span>영상촬영 · 교안 담당</span><button type="button" onclick="jumpQlGattSub(\'video\')" style="border:none;background:var(--blue-soft,#eff6ff);color:var(--blue,#2563eb);font-family:inherit;font-size:11px;font-weight:800;padding:2px 7px;border-radius:6px;cursor:pointer;white-space:nowrap;" title="결석 학생 영상링크·교안 정리 화면으로 바로 이동">영상·교안 등록 →</button></div><div class="sp-inline-list">' +
        (vids.length ? esc(vids.map(function(v) { return v.group + " " + v.subject; }).join("  ·  ")) : '<span style="color:var(--text-4); font-size:12px;">해당 없음</span>') +
        '</div></div>';

      html += '<div class="sp-col-item"><div class="sp-col-label">주간테스트 출제 담당</div><div class="sp-inline-list">' +
        (exams.length ? esc(exams.map(function(e) { return e.group + " " + e.subject; }).join("  ·  ")) : '<span style="color:var(--text-4); font-size:12px;">해당 없음</span>') +
        '</div></div>';

      document.getElementById("spGrid").innerHTML = html;
    }

    function blockHasOldBan(blk) {
      return Boolean(blk && blk.columns && blk.columns.some(function(c) { return Boolean(c.oldName); }));
    }

    function isBlockVisibleByQuery(blk) {
      if (!blk) return false;
      if (!STATE.query) return true;
      const hay = blk._searchStr != null ? blk._searchStr : JSON.stringify(blk).toLowerCase();
      return hay.indexOf(STATE.query.toLowerCase()) !== -1;
    }

    function getPortalColMergedBans_(col) {
      if (!col) return [];
      if (Array.isArray(col.mergedBans) && col.mergedBans.length > 1) return col.mergedBans;
      const raw = String(col.name || "").replace(/\[[^\]]*\]/g, "").trim();
      if (!raw) return [];
      const out = [];
      const pushU = function(v) { const cl = String(v || "").trim(); if (cl && out.indexOf(cl) === -1) out.push(cl); };
      raw.split(/\s*[,\/·+&]\s*/).filter(Boolean).forEach(function(tok) {
        const mG = tok.match(/^(G[12])([PQRS]{2,})(\([^)]+\))?$/i);
        if (mG) {
          mG[2].toUpperCase().split("").forEach(function(ch) { pushU(mG[1].toUpperCase() + ch + (mG[3] || "")); });
          return;
        }
        const mCs = tok.match(/^(창수|창의수학)([PQRS]{2,})(\([^)]+\))?$/i);
        if (mCs) {
          mCs[2].toUpperCase().split("").forEach(function(ch) { pushU("창수" + ch + (mCs[3] || "")); });
          return;
        }
        pushU(tok);
      });
      return out.length > 1 ? out : [];
    }

    function calcBlockGridWeight(blk) {
      const cols = (blk && blk.columns) ? blk.columns : [];
      if (!cols.length) return 1.95;
      let colUnits = 0;
      cols.forEach(function(c) {
        const mb = getPortalColMergedBans_(c);
        const sp = Math.max(Number(c && c.colSpan) || 1, mb.length > 1 ? 1.35 : 1);
        colUnits += Math.min(2, sp > 1 ? 1.35 : 1);
      });
      // 좌측 시간열(0.85) + 반 개수(합반 가중 포함) 비례 배분
      return Number(Math.max(1.95, 0.85 + colUnits).toFixed(2));
    }

    function computeTtGridSpec(rowBlocks) {
      const vis = (rowBlocks || []).filter(isBlockVisibleByQuery);
      if (!vis.length) return { colsCss: "", manyCards: false };
      const weights = vis.map(calcBlockGridWeight);
      let sumW = 0;
      weights.forEach(function(w) { sumW += w; });
      const tracks = weights.map(function(w) { return "minmax(0, " + w + "fr)"; });
      // 카드가 1~2개뿐이라 총 반 수가 적을 때 한 카드가 화면 끝까지 과도하게 늘어나는 현상 방지
      if (sumW < 9.5) {
        tracks.push("minmax(0, " + Number((9.5 - sumW).toFixed(2)) + "fr)");
      }
      return {
        colsCss: tracks.join(" "),
        manyCards: vis.length >= 4
      };
    }

    // =========================================================================
    // 공통 미니멀 시간표 카드 빌더
    // =========================================================================
    function renderTimetableCard(blk, showDate, rowOpts) {
      if (!isBlockVisibleByQuery(blk)) {
        return "";
      }
      const dk = blk.baseGroup.indexOf("M") === 0 ? "M" : (blk.baseGroup.indexOf("G") === 0 ? "G" : (blk.baseGroup.indexOf("K") === 0 ? "K" : "etc"));
      const nCols = Math.max(1, (blk.columns || []).length);
      const wideCls = nCols >= 6 ? " is-wide-card" : "";
      const minTablePx = 80 + nCols * 60;

      let html = '<div class="tt-card' + wideCls + '"><div class="tt-head"><div class="tt-head-left">';
      html += '<span class="dept-dot ' + dk + '"></span>';
      html += '<span class="tt-group-name">' + esc(blk.group) + '</span>';
      if (showDate && blk.date) {
        const dc = blk.day || getDayChar(blk.date);
        const p = blk.date.split("-").map(Number);
        const mdStr = (p.length === 3) ? (p[1] + "/" + p[2]) : blk.date;
        const dayCls = (dc === "월" || dc === "수" || dc === "금")
          ? "day-mwf"
          : ((dc === "화" || dc === "목") ? "day-tth" : "day-wknd");
        html += '<span class="tt-day-pill ' + dayCls + '">' + esc(dc ? dc + "요일" : "") + '</span>';
        html += '<span class="tt-date-tag">' + esc(mdStr) + '</span>';
      }
      html += '</div><div class="tt-head-right">';
      if (blk.hall) html += '<span class="tt-hall-pill">' + esc(blk.hall) + '</span>';
      if (blk.session) html += '<span class="tt-session-pill">' + esc(blk.session) + '</span>';
      html += '</div></div>';

      html += '<div class="tt-scroll"><table class="tt-table" style="min-width:' + minTablePx + 'px;">';
      if (blk.columns && blk.columns.length > 0) {
        const colWeights = blk.columns.map(function(c) {
          const mb = getPortalColMergedBans_(c);
          return (mb.length > 1 || (Number(c.colSpan) || 1) > 1) ? 1.32 : 1;
        });
        let totalW = 0;
        colWeights.forEach(function(w) { totalW += w; });
        html += '<colgroup><col style="width:76px;">' + colWeights.map(function(w) {
          return '<col style="width:' + ((w / Math.max(1, totalW)) * 100).toFixed(2) + '%;">';
        }).join("") + '</colgroup>';
      }
      html += '<thead>';

      const hasOld = blockHasOldBan(blk);
      const syncDual = Boolean(rowOpts && rowOpts.syncDualHeader && !hasOld);

      if (hasOld) {
        html += '<tr class="tt-old-row"><th class="tt-time">' + esc(blk.oldBanLabel || "이전") + '</th>';
        blk.columns.forEach(function(c) {
          const tc = c.oldTone ? " tone-" + c.oldTone : "";
          const hc = isHit(c.oldName) ? " is-hit" : "";
          html += '<th class="' + tc + hc + '">' + esc(c.oldName) + '</th>';
        });
        html += '</tr>';
      }

      html += '<tr class="tt-ban-row' + (syncDual ? ' synced-single-head' : '') + '"><th class="tt-time">' + esc(blk.banLabel || "반명") + '</th>';
      blk.columns.forEach(function(c) {
        const tc = c.tone ? " tone-" + c.tone : "";
        const hc = isHit(c.name) ? " is-hit" : "";
        const mb = getPortalColMergedBans_(c);
        const mCls = (!c.tone && mb.length > 1) ? " is-merged-col" : "";
        const mbBadge = mb.length > 1 ? ' <span class="c-badge merged" title="합반 대상: ' + esc(mb.join(' · ')) + '">합반</span>' : '';
        const bHtml = (c.badges || []).map(function(b) { return ' <span class="c-badge">' + esc(b) + '</span>'; }).join("");
        html += '<th class="' + tc + mCls + hc + '">' + esc(c.name) + mbBadge + bHtml + '</th>';
      });
      html += '</tr></thead><tbody>';

      blk.periods.forEach(function(p) {
        html += '<tr class="' + (p.isHomeroom ? 'tt-hr-row' : '') + '"><td class="tt-time"><div>' + esc(p.time) + '</div>' +
          (p.isHomeroom ? '<div class="tt-hr-sub">ERP 출결담당</div>' : '') + '</td>';
        p.cells.forEach(function(cell) {
          const mine = isMyTch(cell.teacher);
          const dim = STATE.teacher && STATE.focus && !mine && (cell.subject || cell.teacher);
          const tone = (!mine && (cell.tchTone || cell.subTone)) ? " tone-" + (cell.tchTone || cell.subTone) : "";
          const hit = (isHit(cell.subject) || isHit(cell.teacher) || isHit((cell.subBadges||[]).join(" ")) || isHit((cell.tchBadges||[]).join(" "))) ? " is-hit" : "";

          html += '<td class="tt-cell' + tone + (mine ? " is-mine" : "") + (dim ? " is-dimmed" : "") + hit + '">';
          const sBadges = cell.subBadges || [];
          if (cell.subject || sBadges.length) {
            html += '<div class="c-sub-line">';
            if (cell.subject) html += '<span class="c-sub">' + esc(cell.subject) + '</span>';
            sBadges.forEach(function(b) { html += '<span class="c-badge">' + esc(b) + '</span>'; });
            html += '</div>';
          }
          const tBadges = cell.tchBadges || [];
          if (cell.teacher || tBadges.length) {
            html += '<div class="c-tch-line">';
            if (cell.teacher) html += '<span class="c-tch">' + esc(cell.teacher) + '</span>';
            tBadges.forEach(function(b) { html += '<span class="c-badge">' + esc(b) + '</span>'; });
            html += '</div>';
          }
          html += '</td>';
        });
        html += '</tr>';
      });

      html += '</tbody></table></div></div>';
      return html;
    }

    function renderDutyMatrix(list) {
      const grouped = {}, order = [];
      list.forEach(function(it) {
        if (STATE.query && !isHit(it.group) && !isHit(it.subject) && !isHit(it.teacher)) return;
        if (!grouped[it.group]) { grouped[it.group] = []; order.push(it.group); }
        grouped[it.group].push(it);
      });
      if (!order.length) return '<div class="empty-msg">해당 항목 없음</div>';

      let html = '<div class="duty-matrix">';
      order.forEach(function(g) {
        html += '<div class="dm-card"><div class="dm-title">' + esc(g) + '</div>';
        grouped[g].forEach(function(r) {
          const mine = isMyTch(r.teacher);
          const dim = STATE.teacher && STATE.focus && !mine ? ' style="opacity:0.25;"' : '';
          html += '<div class="dm-row' + (mine ? ' mine' : '') + '"' + dim + '>';
          html += '<span style="color:var(--text-2);">' + esc(r.subject) + '</span>';
          html += '<span style="font-weight:600;">' + esc(r.teacher) + '</span>';
          html += '</div>';
        });
        html += '</div>';
      });
      html += '</div>';
      return html;
    }

    function toggleUpcomingExams() {
      STATE.showUpcomingExams = !STATE.showUpcomingExams;
      renderDaily();
    }

    function toggleBriefNotice_(noticeKey) {
      if (!STATE.expandedNotices) STATE.expandedNotices = {};
      const cur = STATE.expandAllNotices ? (STATE.expandedNotices[noticeKey] !== false) : Boolean(STATE.expandedNotices[noticeKey]);
      STATE.expandedNotices[noticeKey] = !cur;
      renderDaily();
    }

    function toggleAllBriefNotices_() {
      STATE.expandAllNotices = !STATE.expandAllNotices;
      STATE.expandedNotices = {};
      renderDaily();
    }

    function cmsFmtNoticeInline_(rawText, teacherName) {
      let s = esc(String(rawText || ""));
      // [파일명.pdf] 또는 대괄호 긴 파일명 칩 강조
      s = s.replace(/\[([^\]]{5,})\]/g, function(_, inner) {
        return '<span class="nc-file-chip">' + inner + '</span>';
      });
      // ★ 강조 메모 하이라이트
      s = s.replace(/(★[^·\n<]+)/g, function(m) {
        return '<span class="nc-star-note">' + m.trim() + '</span>';
      });
      // 현재 선택된 선생님 이름 자동 하이라이트
      const tch = String(teacherName || "").trim();
      if (tch && tch.length >= 2) {
        const safeTch = esc(tch).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        s = s.replace(new RegExp(safeTch, "g"), '<mark class="nc-me">' + esc(tch) + '</mark>');
      }
      return s;
    }

    function cmsComputeDueBadge_(tagText, baseDateStr) {
      const m = String(tagText || "").match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
      if (!m) return { text: tagText, urgent: false };
      const mm = parseInt(m[1], 10);
      const dd = parseInt(m[2], 10);
      const base = baseDateStr ? new Date(baseDateStr + "T00:00:00") : new Date();
      if (isNaN(base.getTime()) || mm < 1 || mm > 12 || dd < 1 || dd > 31) {
        return { text: tagText, urgent: false };
      }
      let yr = base.getFullYear();
      let tgt = new Date(yr, mm - 1, dd);
      const diffCheck = Math.round((tgt.getTime() - base.getTime()) / 86400000);
      if (diffCheck < -120) {
        tgt = new Date(yr + 1, mm - 1, dd);
      }
      const diff = Math.round((tgt.getTime() - base.getTime()) / 86400000);
      if (diff === 0) return { text: "오늘 마감 (" + mm + "/" + dd + ")", urgent: true };
      if (diff > 0 && diff <= 30) return { text: "마감 " + mm + "/" + dd + " · D-" + diff, urgent: diff <= 3 };
      if (diff < 0 && diff >= -7) return { text: "마감 경과 (" + mm + "/" + dd + ")", urgent: true };
      return { text: tagText, urgent: false };
    }

    function cmsParseNoticeCard_(n, idx, baseDateStr, teacherName) {
      let cleanTitle = String(n.title || "").trim();
      // 중복 [필독] 접두어 자동 정리
      if (n.important) {
        cleanTitle = cleanTitle.replace(/^\s*\[?\s*필독\s*\]?\s*/i, "").trim();
      }
      // 제목 앞 [교재작업 마감 12/21] 등 대괄호 메타 태그 분리
      let dueBadge = null;
      const tagM = cleanTitle.match(/^\[([^\]]{2,24})\]\s*/);
      if (tagM) {
        const inner = tagM[1].trim();
        if (/마감|기한|까지|\d{1,2}\/\d{1,2}/.test(inner)) {
          dueBadge = cmsComputeDueBadge_(inner, baseDateStr);
          cleanTitle = cleanTitle.slice(tagM[0].length).trim();
        }
      }

      const rawLines = String(n.content || "").split(/\r?\n/).map(function(ln) { return ln.trim(); }).filter(Boolean);
      const leads = [];
      const callouts = [];
      const rows = [];
      const paths = [];
      const circledMap = { "①": "1", "②": "2", "③": "3", "④": "4", "⑤": "5", "⑥": "6", "⑦": "7", "⑧": "8", "⑨": "9" };
      const tch = String(teacherName || "").trim();
      const myTasks = [];

      rawLines.forEach(function(ln) {
        // UNC 네트워크 경로(\\server\...) 별도 추출 → 1클릭 복사 칩
        const uncM = ln.match(/(\\\\[^\s()]+(?:\\[^\s()]+)*)/);
        if (uncM && /(?:경로|폴더|위치|제출)/.test(ln)) {
          let fullPath = uncM[1].trim();
          // 경로 뒤에 공백+한글 폴더명이 이어지는 경우(예: 2027 G수학\# G 교재\2027년 1월 (메모)) 정밀 추출
          const afterColon = ln.replace(/^[•·\-*]\s*/, "").split(/:\s*/);
          const lbl = afterColon.length > 1 ? afterColon[0].trim() : "경로";
          let rest = afterColon.length > 1 ? afterColon.slice(1).join(": ").trim() : ln;
          let note = "";
          const parenNote = rest.match(/\s*\(([^)]+)\)\s*$/);
          if (parenNote && !/^\d{4}년/.test(parenNote[1])) {
            note = parenNote[1].trim();
            rest = rest.slice(0, rest.length - parenNote[0].length).trim();
          }
          if (rest.indexOf("\\\\") === 0) fullPath = rest;
          paths.push({ label: lbl || "경로", path: fullPath, note: note });
          return;
        }

        // 번호 항목 (①②③... 또는 1. 2.)
        const cHead = ln.charAt(0);
        if (circledMap[cHead] || /^\d+[.)]\s+/.test(ln)) {
          const mk = circledMap[cHead] || ln.match(/^(\d+)/)[1];
          const body = circledMap[cHead] ? ln.slice(1).trim() : ln.replace(/^\d+[.)]\s+/, "").trim();
          const sepIdx = body.indexOf(":");
          const lbl = sepIdx > 0 && sepIdx < 48 ? body.slice(0, sepIdx).trim() : "";
          const val = sepIdx > 0 && sepIdx < 48 ? body.slice(sepIdx + 1).trim() : body;
          const isMe = Boolean(tch && body.indexOf(tch) !== -1);
          rows.push({ mk: mk, label: lbl, value: val, isStar: body.indexOf("★") !== -1 && !isMe, isMe: isMe });
          if (isMe) {
            const shortLbl = (lbl || body).replace(/\([^)]*\)/g, "").trim();
            const parts = val.split(/\s+·\s+/).filter(function(p) { return p.indexOf(tch) !== -1; });
            const taskDetail = parts.map(function(p) {
              return p.replace(tch, "").replace(/★.*$/, "").trim();
            }).filter(Boolean).join(", ");
            myTasks.push((circledMap[cHead] ? cHead : (mk + ".")) + " " + shortLbl + (taskDetail ? (" · " + taskDetail) : ""));
          }
          return;
        }

        // 불릿 항목 (•, ·, -, *)
        if (/^[•·\-*]\s*/.test(ln)) {
          const body = ln.replace(/^[•·\-*]\s*/, "").trim();
          const isStar = body.indexOf("★") === 0;
          const cleanBody = isStar ? body.replace(/^★\s*/, "").trim() : body;
          const sepIdx = cleanBody.indexOf(":");
          const lbl = sepIdx > 0 && sepIdx < 36 ? cleanBody.slice(0, sepIdx).trim() : "";
          const val = sepIdx > 0 && sepIdx < 36 ? cleanBody.slice(sepIdx + 1).trim() : cleanBody;
          const isMe = Boolean(tch && cleanBody.indexOf(tch) !== -1);
          rows.push({ mk: isStar ? "★" : "•", label: lbl, value: val, isStar: isStar, isMe: isMe });
          if (isMe) {
            myTasks.push((lbl || cleanBody).slice(0, 26));
          }
          return;
        }

        // 기한/마감/주의 메타 라인
        if (/^(작업기한|제출기한|마감|기한|일시|대상|유의)\s*:/.test(ln)) {
          callouts.push(ln);
          if (!dueBadge) {
            const dMatch = ln.match(/(\d{1,2}\/\d{1,2})/);
            if (dMatch) dueBadge = cmsComputeDueBadge_("마감 " + dMatch[1], baseDateStr);
          }
          return;
        }

        leads.push(ln);
      });

      // 접힘 상태 요약 1줄 선택: 기한 콜아웃 > ★ 핵심항목 > 첫 문장
      let gistHtml = "";
      if (callouts.length) {
        gistHtml = cmsFmtNoticeInline_(callouts[0], tch);
      } else {
        const starRow = rows.find(function(r) { return r.isStar; });
        if (starRow) {
          gistHtml = (starRow.label ? ('<strong style="color:var(--text-1);">★ ' + esc(starRow.label) + ':</strong> ') : '★ ') + cmsFmtNoticeInline_(starRow.value, tch);
        } else if (leads.length) {
          gistHtml = cmsFmtNoticeInline_(leads[0], tch);
        } else if (rows.length) {
          const r0 = rows[0];
          gistHtml = (r0.label ? ('<strong style="color:var(--text-1);">' + esc(r0.label) + ':</strong> ') : '') + cmsFmtNoticeInline_(r0.value, tch);
        }
      }

      const detailCount = leads.length + callouts.length + rows.length;
      const isSimple = detailCount <= 1 && paths.length === 0 && String(n.content || "").length <= 75;

      return {
        key: "nt_" + idx + "_" + String(n.title || "").slice(0, 18),
        cleanTitle: cleanTitle || n.title || "",
        dueBadge: dueBadge,
        leads: leads,
        callouts: callouts,
        rows: rows,
        paths: paths,
        myTasks: myTasks,
        gistHtml: gistHtml,
        detailCount: detailCount,
        isSimple: isSimple
      };
    }

    function toggleRefDrawer(key) {
      STATE.refDrawer = (!key || STATE.refDrawer === key) ? "" : key;
      syncRefDrawerUI();
    }

    function syncRefDrawerUI() {
      ["video", "exam", "rules", "admission"].forEach(function(k) {
        const btn = document.getElementById("refBtn_" + k);
        const pnl = document.getElementById("refPanel_" + k);
        const isOpen = STATE.refDrawer === k;
        if (btn) btn.classList.toggle("active", isOpen);
        if (pnl) pnl.classList.toggle("open", isOpen);
      });
    }

    function rerenderAdmissionWidgets_() {
      const dailyBox = document.getElementById("dailyAdmissionBox");
      if (dailyBox) dailyBox.innerHTML = renderAdmissionResultsHtml_();
      if (STATE.view === "meeting") renderMeeting();
      if (STATE.view === "admission") {
        const bodyEl = document.getElementById("admissionViewBody");
        if (bodyEl) bodyEl.innerHTML = renderAdmissionResultsHtml_();
      }
    }

    function setAdmissionYear(yr) {
      STATE.admissionYear = String(yr || "");
      STATE.admissionOpenByCat = {};
      rerenderAdmissionWidgets_();
    }

    function toggleAdmSchoolRoster(cat, school) {
      if (!STATE.admissionOpenByCat || typeof STATE.admissionOpenByCat !== "object") {
        STATE.admissionOpenByCat = {};
      }
      STATE.admissionShowAll = false;
      const cur = STATE.admissionOpenByCat[cat] || "";
      STATE.admissionOpenByCat[cat] = (cur === school) ? "" : school;
      rerenderAdmissionWidgets_();
    }

    function toggleAdmAllRosters() {
      STATE.admissionShowAll = !STATE.admissionShowAll;
      if (STATE.admissionShowAll) STATE.admissionOpenByCat = {};
      rerenderAdmissionWidgets_();
    }

    function renderAdmissionView() {
      const bodyEl = document.getElementById("admissionViewBody");
      if (bodyEl) bodyEl.innerHTML = renderAdmissionResultsHtml_();
      const metaEl = document.getElementById("admissionViewMeta");
      const rows = (PORTAL && Array.isArray(PORTAL.admissionResults)) ? PORTAL.admissionResults : [];
      if (metaEl) {
        const years = [];
        rows.forEach(function(r) { if (r.year && years.indexOf(r.year) === -1) years.push(r.year); });
        metaEl.textContent = years.length
          ? ("구글 시트 [입시실적] 실시간 연동 · " + years.join(", "))
          : "구글 시트 [입시실적] 탭 실시간 연동";
      }

      const schedCard = document.getElementById("admissionScheduleCard");
      const schedBody = document.getElementById("admissionScheduleBody");
      const schedMeta = document.getElementById("admissionScheduleMeta");
      if (schedCard && schedBody) {
        const todayIso = (PORTAL && PORTAL.today) ? PORTAL.today : formatDailyIso_(new Date());
        const list = (PORTAL.schedules || []).filter(function(s) {
          const c = String(s.category || "");
          return (c.indexOf("과고") !== -1 || c.indexOf("영재") !== -1) &&
            (!STATE.query || isHit(s.title) || isHit(s.detail));
        });
        if (list.length > 0 && typeof mtgPartitionTimeline_ === "function" && typeof mtgRenderTimelineBody_ === "function") {
          const parts = mtgPartitionTimeline_(list, todayIso);
          if (schedMeta) schedMeta.textContent = mtgFormatHeaderMeta_(parts);
          schedBody.innerHTML = mtgRenderTimelineBody_(parts, { detailKey: "detail", pastLabel: "입시 일정" });
          schedCard.style.display = "";
        } else {
          schedCard.style.display = "none";
        }
      }
    }

    function renderAdmissionResultsHtml_() {
      const rows = (PORTAL && Array.isArray(PORTAL.admissionResults)) ? PORTAL.admissionResults : [];
      if (!rows.length) {
        return '<div class="empty-msg">등록된 입시실적이 없습니다. 관리시트 [입시실적] 탭에 실적을 입력하면 자동으로 표시됩니다.</div>';
      }
      const years = [];
      rows.forEach(function(r) {
        if (r.year && years.indexOf(r.year) === -1) years.push(r.year);
      });
      const activeYear = (STATE.admissionYear && years.indexOf(STATE.admissionYear) !== -1) ? STATE.admissionYear : years[0];
      const yRows = rows.filter(function(r) { return r.year === activeYear; });

      const giftedRows = yRows.filter(function(r) { return r.category === "영재학교"; });
      const giftedMeta = yRows.find(function(r) { return r.category === "영재학교_요약"; });
      const sciRows = yRows.filter(function(r) { return r.category === "과학고"; });
      const sciMeta = yRows.find(function(r) { return r.category === "과학고_요약"; });

      const giftedSum = giftedRows.reduce(function(acc, r) { return acc + (Number(r.count) || 0); }, 0);
      const sciSum = sciRows.reduce(function(acc, r) { return acc + (Number(r.count) || 0); }, 0);

      let html = '';
      const hasAnyRoster = yRows.some(function(r) { return Array.isArray(r.students) && r.students.length > 0; });
      if (years.length > 0) {
        html += '<div class="adm-year-bar">' +
          '<div class="adm-year-chips">' +
            years.map(function(yr) {
              return '<button type="button" class="day-chip' + (yr === activeYear ? ' active' : '') + '" onclick="setAdmissionYear(' + JSON.stringify(yr).replace(/"/g, '&quot;') + ')">' + esc(yr) + '</button>';
            }).join("") +
          '</div>' +
          '<div style="display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
            (hasAnyRoster
              ? '<button type="button" class="step-btn" style="height:26px; font-size:11.5px; padding:0 10px;" onclick="toggleAdmAllRosters()">' + (STATE.admissionShowAll ? '전체 명단 접기 ▲' : '전체 명단 펼치기 ▼') + '</button>'
              : '') +
            '<span style="font-size:11px; color:var(--text-3);">학교 카드를 누르면 합격자 명단이 표시됩니다</span>' +
          '</div>' +
        '</div>';
      }

      const renderAdmStuChip_ = function(rawEntry, idx) {
        const s = String(rawEntry || "").trim();
        const m = s.match(/^(.+?)\s*\(([^)]+)\)$/);
        if (m) {
          return '<span class="adm-stu-chip"><span class="adm-stu-idx">' + (idx + 1) + '</span><span>' + esc(m[1].trim()) + '</span><span class="adm-stu-ms">' + esc(m[2].trim()) + '</span></span>';
        }
        return '<span class="adm-stu-chip"><span class="adm-stu-idx">' + (idx + 1) + '</span><span>' + esc(s) + '</span></span>';
      };

      const openMap = (STATE.admissionOpenByCat && typeof STATE.admissionOpenByCat === "object") ? STATE.admissionOpenByCat : {};
      const renderGroupCard_ = function(catKey, title, pillTxt, pillCls, items, metaRow) {
        const openSch = STATE.admissionShowAll ? "" : String(openMap[catKey] || "");
        let out = '<div class="adm-box">' +
          '<div class="adm-box-head">' +
            '<span class="adm-box-title">' + esc(title) + '</span>' +
            '<span class="adm-total-pill' + (pillCls ? ' ' + pillCls : '') + '">' + esc(pillTxt) + '</span>' +
          '</div>';
        if (items.length) {
          out += '<div class="adm-school-grid">' +
            items.map(function(it) {
              const stus = Array.isArray(it.students) ? it.students : [];
              const hasStu = stus.length > 0;
              const isOpen = hasStu && openSch === it.school;
              const clickAttr = hasStu
                ? ' onclick="toggleAdmSchoolRoster(' + JSON.stringify(catKey).replace(/"/g, '&quot;') + ', ' + JSON.stringify(it.school).replace(/"/g, '&quot;') + ')" title="클릭하여 ' + esc(it.school) + ' 합격자 명단 보기"'
                : '';
              return '<button type="button" class="adm-school-item' + (hasStu ? ' is-clickable' : '') + (isOpen ? ' is-open' : '') + '"' + clickAttr + '>' +
                '<div class="adm-school-top">' +
                  '<span class="adm-school-name">' + esc(it.school) + '</span>' +
                  '<span class="adm-school-cnt">' + esc((it.count || 0) + '명') + '</span>' +
                '</div>' +
                '<div class="adm-school-sub">' + esc(it.stage || "") + (it.note && it.note !== "27학년도 최종 합격" ? ' · ' + esc(it.note) : '') + '</div>' +
                (hasStu ? '<div class="adm-school-hint">' + (isOpen ? '명단 닫기 ▲' : '명단 보기 ▾') + '</div>' : '') +
              '</button>';
            }).join("") +
          '</div>';

          if (STATE.admissionShowAll) {
            const withStus = items.filter(function(it) { return Array.isArray(it.students) && it.students.length > 0; });
            if (withStus.length) {
              out += '<div class="adm-roster-all-block">' +
                withStus.map(function(it) {
                  return '<div class="adm-roster-all-row">' +
                    '<span class="adm-roster-all-sch">' + esc(it.school) + ' (' + it.students.length + ')</span>' +
                    '<div class="adm-roster-chips">' +
                      it.students.map(function(nm, idx) { return renderAdmStuChip_(nm, idx); }).join("") +
                    '</div>' +
                  '</div>';
                }).join("") +
              '</div>';
            }
          } else if (openSch) {
            const sel = items.find(function(it) { return it.school === openSch; });
            const stus = (sel && Array.isArray(sel.students)) ? sel.students : [];
            if (sel && stus.length) {
              out += '<div class="adm-roster-panel">' +
                '<div class="adm-roster-head">' +
                  '<span class="adm-roster-title">' + esc(sel.school) + ' 합격자 명단 <span class="subtle-pill blue">' + stus.length + '명 · ' + esc(sel.stage || "합격") + '</span></span>' +
                  '<button type="button" class="step-btn" style="height:24px; font-size:11px; padding:0 8px;" onclick="toggleAdmSchoolRoster(' + JSON.stringify(catKey).replace(/"/g, '&quot;') + ', ' + JSON.stringify(sel.school).replace(/"/g, '&quot;') + ')">닫기</button>' +
                '</div>' +
                '<div class="adm-roster-chips">' +
                  stus.map(function(nm, idx) { return renderAdmStuChip_(nm, idx); }).join("") +
                '</div>' +
              '</div>';
            }
          }
        } else {
          out += '<div class="empty-msg" style="padding:14px 8px;">등록된 학교별 실적이 없습니다</div>';
        }
        if (metaRow && metaRow.note) {
          out += '<div class="adm-summary-note">' + esc(metaRow.note) + '</div>';
        }
        out += '</div>';
        return out;
      };

      html += '<div class="adm-grid">';
      if (giftedRows.length || giftedMeta) {
        const gPill = giftedMeta && giftedMeta.stage ? giftedMeta.stage : ('최종 ' + giftedSum + '명');
        html += renderGroupCard_("영재학교", "영재학교 합격 실적", gPill, "", giftedRows, giftedMeta);
      }
      if (sciRows.length || sciMeta) {
        const sPill = sciMeta && sciMeta.stage ? sciMeta.stage : ('합격 ' + sciSum + '명');
        html += renderGroupCard_("과학고", "과학고 합격 실적", sPill, "emerald", sciRows, sciMeta);
      }
      html += '</div>';
      return html;
    }

    // =========================================================================
    // 1. 오늘 브리핑 렌더링 (시간표 주인공형 + 슬림 브리핑 + 접이식 참고 도크)
    // =========================================================================
    function renderDaily() {
      const d = STATE.selectedDate;
      const dayChar = getDayChar(d);
      const matchedPortalWk = findPortalWeekForDate_(d);
      const dMon = getDailyMondayIso_(d);
      const displayWkTitle = matchedPortalWk || formatDailyWeekFromMonday_(dMon) || STATE.selectedWeek || "Daily Briefing";
      document.getElementById("dailyWeekKicker").textContent = displayWkTitle;
      document.getElementById("dailyHeroDate").textContent = heroDateLabel(d);
      document.getElementById("dailyDateInput").value = d;

      // 일자 스테퍼 (‹ 11/13(금) | 2026-11-15 | 11/16(월) ›) 및 [오늘] 버튼 상태 동기화
      const prevStepDate = getAdjacentStepDate_(d, -1);
      const nextStepDate = getAdjacentStepDate_(d, 1);
      const prevLblEl = document.getElementById("dailyPrevDateLbl");
      const nextLblEl = document.getElementById("dailyNextDateLbl");
      const prevBtnEl = document.getElementById("dailyPrevDateBtn");
      const nextBtnEl = document.getElementById("dailyNextDateBtn");
      if (prevLblEl) prevLblEl.textContent = shortStepBtnLabel_(prevStepDate) || "이전일";
      if (nextLblEl) nextLblEl.textContent = shortStepBtnLabel_(nextStepDate) || "다음일";
      if (prevBtnEl && prevStepDate) prevBtnEl.title = "이전 수업일 브리핑으로 이동: " + heroDateLabel(prevStepDate) + " (" + prevStepDate + ")";
      if (nextBtnEl && nextStepDate) nextBtnEl.title = "다음 수업일 브리핑으로 이동: " + heroDateLabel(nextStepDate) + " (" + nextStepDate + ")";

      const todayBtnEl = document.getElementById("dailyTodayBtn");
      if (todayBtnEl) {
        const todayRef = resolveTodayBriefDate_();
        const onToday = Boolean(d === PORTAL.today || (todayRef && d === todayRef));
        todayBtnEl.classList.toggle("is-today", onToday);
        todayBtnEl.classList.toggle("away", !onToday);
        todayBtnEl.title = onToday
          ? ("현재 오늘 기준 브리핑(" + d + ")을 보고 있습니다")
          : ("오늘 기준 브리핑(" + (todayRef || PORTAL.today || "") + ")으로 바로 복귀");
      }

      // 주간 요일 스트립 및 [‹ 지난주] / [다음주 ›] 버튼 상태 동기화
      const prevWkTarget = resolveDailyWeekStepTarget_(-1);
      const nextWkTarget = resolveDailyWeekStepTarget_(1);
      const prevWkBtn = document.getElementById("dailyPrevWeekBtn");
      const nextWkBtn = document.getElementById("dailyNextWeekBtn");
      if (prevWkBtn) {
        prevWkBtn.disabled = !prevWkTarget;
        prevWkBtn.title = prevWkTarget
          ? ("지난주 시간표로 이동: " + prevWkTarget.week + " (" + shortStepBtnLabel_(prevWkTarget.date) + ")")
          : "이전 주차 시간표 없음";
      }
      if (nextWkBtn) {
        nextWkBtn.disabled = !nextWkTarget;
        nextWkBtn.title = nextWkTarget
          ? ("다음주 시간표로 이동: " + nextWkTarget.week + " (" + shortStepBtnLabel_(nextWkTarget.date) + ")")
          : "다음 주차 시간표 없음";
      }

      const todayDps = (PORTAL.duties.dps || []).filter(function(x) { return x.day === dayChar; });
      const todayDist = (PORTAL.duties.examDist || []).find(function(x) { return x.examDay === dayChar; });

      const capParts = ["담임 = ERP 출결담당"];
      if (todayDps.length && PORTAL.config.dpsOrder) {
        capParts.push("SG반 DPS 순서 · " + PORTAL.config.dpsOrder);
      }
      document.getElementById("dailyDpsOrderCaption").textContent = capParts.join("  ·  ");

      // 주간 날짜 스트립 (등록된 주차면 수업일 칩 표시, 미등록 날짜 선택 시 해당 주간 월~일 표시)
      const wkDates = [];
      if (matchedPortalWk) {
        (PORTAL.timetableBlocks || []).forEach(function(b) {
          if (b.week === matchedPortalWk && wkDates.indexOf(b.date) === -1) wkDates.push(b.date);
        });
        if (d && wkDates.indexOf(d) === -1) wkDates.push(d);
        wkDates.sort();
      } else if (dMon) {
        for (let k = 0; k < 7; k++) {
          const cand = addDailyDaysIso_(dMon, k);
          if (k !== 5 || cand === d) wkDates.push(cand); // 기본 월·화·수·목·금·일 표시 (토요일 직접 선택 시 포함)
        }
      }
      document.getElementById("dailyDayStrip").innerHTML = wkDates.map(function(wd) {
        return '<button class="day-chip' + (wd === d ? ' active' : '') + '" onclick="selectDate(\'' + wd + '\')">' + esc(shortDayLabel(wd)) + '</button>';
      }).join("");

      // 1) 상단 슬림 핵심 브리핑 스트립 (당일 공지 + 당일 해당 내신만 기본 노출, 미래 내신은 접기)
      const notices = (PORTAL.dailyNotices || []).filter(function(n) {
        if (n.category === "내신특이사항") return false;
        const inDate = !n.startDate || (d >= n.startDate && d <= (n.endDate || n.startDate));
        const inSearch = !STATE.query || isHit(n.title) || isHit(n.content);
        return inDate && inSearch;
      });
      const todayScheds = (PORTAL.schedules || []).filter(function(s) {
        return (s.startDate === d || s.endDate === d) && (!STATE.query || isHit(s.title) || isHit(s.detail));
      });

      const allValidExams = (PORTAL.dailyNotices || []).filter(function(n) {
        if (n.category !== "내신특이사항") return false;
        if (STATE.query) return isHit(n.title) || isHit(n.content);
        return !n.endDate || d <= n.endDate;
      });
      const activeTodayExams = [];
      const upcomingExams = [];
      allValidExams.forEach(function(n) {
        const isTodayActive = n.startDate && d >= n.startDate && d <= (n.endDate || n.startDate);
        if (isTodayActive) activeTodayExams.push(n);
        else upcomingExams.push(n);
      });

      const dayBlocks = (PORTAL._byDate && PORTAL._byDate[d]) || (PORTAL.timetableBlocks || []).filter(function(b) { return b.date === d; });
      const visDayBlocks = dayBlocks.filter(isBlockVisibleByQuery);

      const showUp = STATE.showUpcomingExams || (Boolean(STATE.query) && upcomingExams.length > 0);
      const totalTodayEvents = todayScheds.length + activeTodayExams.length;

      // 단일 평면 3단 아키텍처 브리핑 (중첩 박스·상단 중복 칩·이모지 제거 → 즉각적 스캔)
      let briefHtml = '<div class="brief-bento-grid">';

      // (1) 교사 공지사항 (스마트 구조화 · 중복 [필독] 제거 · 내 담당 추출 · 경로 1클릭 복사 · 접기/펼치기)
      const parsedNotices = notices.map(function(n, idx) {
        return { raw: n, parsed: cmsParseNoticeCard_(n, idx, d, STATE.teacher) };
      });
      const hasExpandableNotices = parsedNotices.some(function(x) { return !x.parsed.isSimple; });
      briefHtml += '<div class="bento-col"><div class="bento-head"><span class="bento-title">교사 공지사항</span>' +
        '<span style="display:inline-flex; align-items:center; gap:6px;">' +
        '<span class="bento-count' + (notices.length ? ' has-items' : '') + '">' + notices.length + '건</span>' +
        (hasExpandableNotices ? '<button type="button" class="brief-toggle-btn' + (STATE.expandAllNotices ? ' open' : '') + '" onclick="toggleAllBriefNotices_()">' + (STATE.expandAllNotices ? '모두 접기' : '전체 펼치기') + '</button>' : '') +
        '</span></div><div class="bento-list">';
      if (parsedNotices.length) {
        parsedNotices.forEach(function(item) {
          const n = item.raw;
          const p = item.parsed;
          const expMap = STATE.expandedNotices || {};
          const isOpen = p.isSimple ? true : (Boolean(STATE.query) || (STATE.expandAllNotices ? (expMap[p.key] !== false) : Boolean(expMap[p.key])));
          const keyAttr = esc(p.key).replace(/'/g, "\\'");

          briefHtml += '<div class="nc-card' + (n.important ? ' imp' : '') + '">';
          briefHtml += '<div class="nc-head"' + (!p.isSimple ? (' onclick="toggleBriefNotice_(\'' + keyAttr + '\')"') : '') + '>' +
            '<div class="nc-head-main">' +
              '<div class="nc-badges">' +
                (n.important ? '<span class="pill-imp">필독</span>' : '') +
                (n.target && n.target !== "전체" ? '<span class="subtle-pill">' + esc(n.target) + '</span>' : '') +
                (p.dueBadge ? '<span class="nc-due-pill' + (p.dueBadge.urgent ? ' urgent' : '') + '">' + esc(p.dueBadge.text) + '</span>' : '') +
              '</div>' +
              '<div class="nc-title">' + esc(p.cleanTitle) + '</div>' +
            '</div>' +
          '</div>';

          if (!isOpen && p.gistHtml) {
            briefHtml += '<div class="nc-gist">' + p.gistHtml + '</div>';
          }

          if (!isOpen && p.myTasks.length) {
            briefHtml += '<div class="nc-my-strip">' +
              '<span class="nc-my-tag cms-ic-in">' + window.cmsIc_("user", 12) + '<span>' + esc(STATE.teacher) + ' 담당</span></span>' +
              '<span class="nc-my-items">' + p.myTasks.map(function(t) { return '<span class="nc-my-chip">' + esc(t) + '</span>'; }).join("") + '</span>' +
            '</div>';
          }

          if (isOpen && !p.isSimple) {
            briefHtml += '<div class="nc-detail">';
            p.callouts.forEach(function(co) {
              briefHtml += '<div class="nc-meta-callout">' + cmsFmtNoticeInline_(co, STATE.teacher) + '</div>';
            });
            p.leads.forEach(function(ld) {
              briefHtml += '<div class="nc-lead">' + cmsFmtNoticeInline_(ld, STATE.teacher) + '</div>';
            });
            if (p.rows.length) {
              briefHtml += '<div class="nc-rows">';
              p.rows.forEach(function(r) {
                briefHtml += '<div class="nc-row' + (r.isMe ? ' is-me' : (r.isStar ? ' is-star' : '')) + '">' +
                  '<span class="nc-row-mk">' + esc(r.mk) + '</span>' +
                  '<div class="nc-row-body">' +
                    (r.label ? ('<span class="nc-row-lbl">' + esc(r.label) + '</span>: ') : '') +
                    cmsFmtNoticeInline_(r.value, STATE.teacher) +
                  '</div>' +
                '</div>';
              });
              briefHtml += '</div>';
            }
            p.paths.forEach(function(pt) {
              const pArg = JSON.stringify(pt.path).replace(/"/g, "&quot;");
              const lArg = JSON.stringify(pt.label).replace(/"/g, "&quot;");
              briefHtml += '<div class="nc-path-bar">' +
                '<span class="nc-path-code cms-ic-in" title="' + esc(pt.path) + '">' + window.cmsIc_("folder", 12) + '<span>' + esc(pt.path) + (pt.note ? (' (' + esc(pt.note) + ')') : '') + '</span></span>' +
                '<button type="button" class="nc-path-btn" onclick="event.stopPropagation(); copyStr(' + pArg + ', ' + lArg + ')">복사</button>' +
              '</div>';
            });
            briefHtml += '</div>';
          } else if (p.isSimple && n.content) {
            briefHtml += '<div class="nc-lead" style="margin-top:4px;">' + cmsFmtNoticeInline_(n.content, STATE.teacher) + '</div>';
          }

          if (!p.isSimple) {
            briefHtml += '<div class="nc-foot"><div class="nc-acts">';
            if (!isOpen) {
              p.paths.forEach(function(pt) {
                const pArg = JSON.stringify(pt.path).replace(/"/g, "&quot;");
                const lArg = JSON.stringify(pt.label).replace(/"/g, "&quot;");
                briefHtml += '<button type="button" class="nc-path-btn cms-ic-in" title="' + esc(pt.path + (pt.note ? (' · ' + pt.note) : '')) + '" onclick="event.stopPropagation(); copyStr(' + pArg + ', ' + lArg + ')">' + window.cmsIc_("folder", 12) + '<span>' + esc(pt.label) + ' 복사' + (pt.note ? (' <span class="nc-path-note">· ' + esc(pt.note) + '</span>') : '') + '</span></button>';
              });
            }
            briefHtml += '</div>' +
              '<button type="button" class="nc-exp-btn' + (isOpen ? ' open' : '') + '" onclick="event.stopPropagation(); toggleBriefNotice_(\'' + keyAttr + '\')">' +
                (isOpen ? '접기 ▴' : ('상세 보기 (' + p.detailCount + ') ▾')) +
              '</button>' +
            '</div>';
          }

          briefHtml += '</div>';
        });
      } else {
        briefHtml += '<div class="bento-empty">오늘 등록된 별도 교사 공지사항이 없습니다.</div>';
      }
      briefHtml += '</div></div>';

      // (2) 당일 학사 · 내신 일정 (예정 내신 토글을 해당 컬럼 헤더에 직결)
      briefHtml += '<div class="bento-col"><div class="bento-head"><span class="bento-title">학사 · 내신 일정</span>' +
        '<span style="display:inline-flex; align-items:center; gap:6px;">' +
        '<span class="bento-count' + (totalTodayEvents ? ' has-items' : '') + '">' + totalTodayEvents + '건</span>' +
        (upcomingExams.length > 0 ? '<button class="brief-toggle-btn' + (showUp ? ' open' : '') + '" onclick="toggleUpcomingExams()">예정 ' + upcomingExams.length + '건 ' + (showUp ? '접기' : '보기') + '</button>' : '') +
        '</span></div><div class="bento-list">';
      if (totalTodayEvents > 0) {
        todayScheds.forEach(function(s) {
          briefHtml += '<div class="bento-item">' +
            '<span class="subtle-pill" style="margin-right:5px;">' + esc(s.category) + '</span>' +
            '<strong style="color:var(--text-1); font-weight:600;">' + esc(s.title) + '</strong>' +
            (s.detail ? '<div style="color:var(--text-2); font-size:12px; margin-top:2px;">' + esc(s.detail) + '</div>' : '') +
          '</div>';
        });
        activeTodayExams.forEach(function(n) {
          briefHtml += '<div class="bento-item">' +
            '<span class="subtle-pill" style="margin-right:5px;">당일 내신</span>' +
            '<strong style="color:var(--text-1); font-weight:600;">' + esc(n.title) + '</strong>' +
            (n.content ? '<div style="color:var(--text-2); font-size:12px; margin-top:2px;">' + esc(n.content) + '</div>' : '') +
          '</div>';
        });
      } else {
        briefHtml += '<div class="bento-empty">오늘 해당하는 학사 일정 및 내신 특이사항이 없습니다.</div>';
      }
      briefHtml += '</div></div>';

      // (3) 수업 운영 체크포인트 (Key-Value 정렬 그리드)
      briefHtml += '<div class="bento-col"><div class="bento-head"><span class="bento-title">수업 운영 체크</span><span class="bento-count">' + esc(dayChar ? dayChar + '요일' : '') + '</span></div><div class="bento-list">';
      if (todayDps.length) {
        const dpsSummary = todayDps.map(function(r) { return r.subject + " (" + r.time + ")"; }).join(" · ");
        briefHtml += '<div class="ops-kv-row"><span class="ops-kv-key">SG반 DPS</span><div class="ops-kv-val"><strong style="font-weight:600;">' + esc(dpsSummary) + '</strong>' +
          (PORTAL.config.dpsOrder ? '<div style="font-size:11.5px; color:var(--text-3); margin-top:2px;">순서: ' + esc(PORTAL.config.dpsOrder) + '</div>' : '') + '</div></div>';
      } else {
        briefHtml += '<div class="ops-kv-row"><span class="ops-kv-key">SG반 DPS</span><div class="ops-kv-val" style="color:var(--text-4);">오늘 배정된 DPS 없음</div></div>';
      }
      if (todayDist) {
        briefHtml += '<div class="ops-kv-row"><span class="ops-kv-key">시험지 배부</span><div class="ops-kv-val"><strong style="font-weight:600;">' + esc(todayDist.distDay) + '요일 시험지 배부 (' + esc(todayDist.target) + ')</strong></div></div>';
      } else {
        briefHtml += '<div class="ops-kv-row"><span class="ops-kv-key">시험지 배부</span><div class="ops-kv-val" style="color:var(--text-4);">별도 배부 일정 없음</div></div>';
      }
      briefHtml += '</div></div></div>';

      if (showUp && upcomingExams.length > 0) {
        briefHtml += '<div class="brief-upcoming-box">';
        upcomingExams.forEach(function(n) {
          briefHtml += '<div class="brief-row">' +
            '<span class="brief-dot muted"></span>' +
            '<div class="brief-row-body"><span class="subtle-pill" style="margin-right:6px;">' + esc(n.dateLabel) + '</span>' +
            '<span class="brief-row-title">' + esc(n.title) + '</span>' +
            (n.content ? '<span class="brief-row-desc">' + esc(n.content) + '</span>' : '') +
            '</div></div>';
        });
        briefHtml += '</div>';
      }

      // G내신대비 당일 자동 연동 요약 바 (오늘 마등 · 오늘 첫등 복귀 · 당일 G내신 수업 · 지필고사 학교)
      const nbDay = PORTAL.naesinBrief && PORTAL.naesinBrief.byDate && PORTAL.naesinBrief.byDate[d];
      if (nbDay && ((nbDay.naesinSections && nbDay.naesinSections.length) || (nbDay.madeung && nbDay.madeung.length) || (nbDay.cheotdeung && nbDay.cheotdeung.length) || (nbDay.examSchools && nbDay.examSchools.length))) {
        const previewTags = function(arr, lim) {
          if (!arr || !arr.length) return "";
          const shown = arr.slice(0, lim).join(", ");
          return arr.length > lim ? (shown + " 외 " + (arr.length - lim) + "명") : shown;
        };
        briefHtml += '<div class="brief-naesin-bar"><div class="brief-naesin-items">' +
          '<span class="brief-ns-tag">G내신대비 현황</span>';
        if (nbDay.naesinSections && nbDay.naesinSections.length) {
          const secSummary = nbDay.naesinSections.map(function(sc) {
            return sc.section + " " + sc.count + "명" + (sc.schoolSummary ? "(" + sc.schoolSummary + ")" : "");
          }).join(" · ");
          briefHtml += '<span class="brief-ns-chip" style="cursor:pointer;" onclick="openNaesinFromBrief(\'' + esc(d) + '\', \'sections\', \'kanban\')" title="클릭하여 당일 내신 분반 편성표 열기">' +
            '<span class="brief-ns-lbl cls">당일 수업</span><strong>' + esc(secSummary) + '</strong></span>';
        }
        if (nbDay.madeung && nbDay.madeung.length) {
          briefHtml += '<span class="brief-ns-chip" style="cursor:pointer;" onclick="openNaesinFromBrief(\'' + esc(d) + '\', \'sections\', \'dailyRoster\')" title="' + esc(nbDay.madeung.join(", ")) + '">' +
            '<span class="brief-ns-lbl ma">오늘 마등 ' + nbDay.madeung.length + '명</span><span>' + esc(previewTags(nbDay.madeung, 5)) + '</span></span>';
        }
        if (nbDay.cheotdeung && nbDay.cheotdeung.length) {
          briefHtml += '<span class="brief-ns-chip" style="cursor:pointer;" onclick="openNaesinFromBrief(\'' + esc(d) + '\', \'sections\', \'dailyRoster\')" title="' + esc(nbDay.cheotdeung.join(", ")) + '">' +
            '<span class="brief-ns-lbl ch">오늘 첫등 복귀 ' + nbDay.cheotdeung.length + '명</span><span>' + esc(previewTags(nbDay.cheotdeung, 5)) + '</span></span>';
        }
        if (nbDay.examSchools && nbDay.examSchools.length) {
          const schText = nbDay.examSchools.length > 6
            ? nbDay.examSchools.slice(0, 6).join("·") + " 외 " + (nbDay.examSchools.length - 6) + "개교"
            : nbDay.examSchools.join("·");
          briefHtml += '<span class="brief-ns-chip" title="' + esc(nbDay.examSchools.join(", ")) + '">' +
            '<span class="brief-ns-lbl ex">지필고사 ' + nbDay.examSchools.length + '개교</span><span style="color:var(--text-2);">' + esc(schText) + '</span></span>';
        }
        briefHtml += '</div>' +
          '<button type="button" class="brief-toggle-btn" onclick="openNaesinFromBrief(\'' + esc(d) + '\')">G내신대비 관리 열기 →</button>' +
        '</div>';
      }

      // ★ 시험 임박(D-0~D-10) 직전보강 대상자 자동 알림 배너 (시험 직전 주간에만 자동 노출)
      const bstAlert = PORTAL.naesinBrief && PORTAL.naesinBrief.boosterAlert;
      if (bstAlert && bstAlert.active) {
        const gB = bstAlert.G;
        const mB = bstAlert.M;
        briefHtml += '<div class="brief-naesin-bar" style="margin-top:6px; border-color:rgba(220,38,38,0.28); background:linear-gradient(90deg, rgba(254,242,242,0.82) 0%, rgba(255,251,235,0.68) 100%);">' +
          '<div class="brief-naesin-items">' +
            '<span class="brief-ns-tag cms-ic-in" style="background:#dc2626; color:#fff;">' + window.cmsIc_("flame", 12) + '<span>직전보강 선정</span></span>' +
            (bstAlert.windowLabel ? ('<span class="brief-ns-chip"><span class="brief-ns-lbl ex">임박 시험</span><strong>' + esc(bstAlert.windowLabel) + '</strong></span>') : '') +
            (gB && (gB.confirmedCount > 0 || gB.mustCount > 0 || gB.recCount > 0)
              ? ('<span class="brief-ns-chip" style="cursor:pointer;" onclick="openNaesinBoosterFromBrief_(\'G\')" title="클릭하여 G반(중2) 직전보강 대상자·근거 보드 열기">' +
                  '<span class="brief-ns-lbl cls">G반(중2)</span>' +
                  (gB.confirmedCount > 0
                    ? ('<strong style="color:#047857;">확정 ' + gB.confirmedCount + '명</strong>' + (gB.sessionSummary ? (' <span style="color:var(--text-2); font-size:11px;">(' + esc(gB.sessionSummary) + ')</span>') : '') + (gB.unconfirmedMust > 0 ? (' · <span style="color:#dc2626; font-weight:800;">추가검토 ' + gB.unconfirmedMust + '</span>') : ''))
                    : ('<strong>필수 ' + gB.mustCount + '명</strong>' + (gB.unconfirmedMust > 0 ? (' <span style="color:#dc2626; font-weight:800;">(미확정 ' + gB.unconfirmedMust + ')</span>') : ' <span style="color:#059669; font-weight:800;">(전원확정)</span>'))) +
                '</span>')
              : '') +
            (mB && (mB.confirmedCount > 0 || mB.mustCount > 0 || mB.recCount > 0)
              ? ('<span class="brief-ns-chip" style="cursor:pointer;" onclick="openNaesinBoosterFromBrief_(\'M\')" title="클릭하여 M반(중1) 직전보강 대상자·근거 보드 열기">' +
                  '<span class="brief-ns-lbl ma">M반(중1)</span>' +
                  (mB.confirmedCount > 0
                    ? ('<strong style="color:#047857;">확정 ' + mB.confirmedCount + '명</strong>' + (mB.sessionSummary ? (' <span style="color:var(--text-2); font-size:11px;">(' + esc(mB.sessionSummary) + ')</span>') : '') + (mB.unconfirmedMust > 0 ? (' · <span style="color:#dc2626; font-weight:800;">추가검토 ' + mB.unconfirmedMust + '</span>') : ''))
                    : ('<strong>필수 ' + mB.mustCount + '명</strong>' + (mB.unconfirmedMust > 0 ? (' <span style="color:#dc2626; font-weight:800;">(미확정 ' + mB.unconfirmedMust + ')</span>') : ' <span style="color:#059669; font-weight:800;">(전원확정)</span>'))) +
                '</span>')
              : '') +
          '</div>' +
          '<div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">' +
            (gB ? '<button type="button" class="brief-toggle-btn cms-ic-in" style="color:#b91c1c; border-color:rgba(220,38,38,0.35); font-weight:700;" onclick="openNaesinBoosterFromBrief_(\'G\')">' + window.cmsIc_("target", 12) + '<span>G반 대상자 →</span></button>' : '') +
            (mB ? '<button type="button" class="brief-toggle-btn cms-ic-in" style="color:#1d4ed8; border-color:rgba(37,99,235,0.32); font-weight:700;" onclick="openNaesinBoosterFromBrief_(\'M\')">' + window.cmsIc_("target", 12) + '<span>M반 대상자 →</span></button>' : '') +
          '</div>' +
        '</div>';
      }

      document.getElementById("dailyBriefStrip").innerHTML = briefHtml;

      // 2) 최상단 주인공: 정규 시간표 (반 개수 비례 가로 폭 + 동일 행 위아래 폭 동기화)
      const dailyHasOld = visDayBlocks.some(blockHasOldBan);
      const dailySpec = computeTtGridSpec(visDayBlocks);
      const dailyGridEl = document.getElementById("dailyTtGrid");
      dailyGridEl.classList.toggle("tt-many-cards", dailySpec.manyCards);
      if (dailySpec.colsCss) dailyGridEl.style.setProperty("--tt-cols", dailySpec.colsCss);
      else dailyGridEl.style.removeProperty("--tt-cols");

      const ttHtml = visDayBlocks.map(function(b) { return renderTimetableCard(b, false, { syncDualHeader: dailyHasOld }); }).join("");
      dailyGridEl.innerHTML = ttHtml || '<div class="surface-card empty-msg" style="grid-column:1/-1;">선택한 날짜(' + esc(d) + ')에 편성된 시간표 블록이 없습니다</div>';

      // 3) 하단 접이식 상시 참고자료 도크 렌더링
      document.getElementById("dailyVideoMatrix").innerHTML = renderDutyMatrix(PORTAL.duties.video || []);
      let exMat = renderDutyMatrix(PORTAL.duties.examMaker || []);
      const f0 = (PORTAL.folders || [])[0];
      if (f0) {
        exMat += '<div class="path-bar"><span class="path-code">' + esc(f0.path) + '</span><button class="step-btn" style="height:28px;" onclick="copyStr(' + JSON.stringify(f0.path).replace(/"/g, '&quot;') + ', \'주간테스트 폴더 경로\')">경로 복사</button></div>';
        document.getElementById("refQuickFolderWrap").innerHTML =
          '<button class="brief-toggle-btn" onclick="copyStr(' + JSON.stringify(f0.path).replace(/"/g, '&quot;') + ', \'주간테스트 폴더 경로\')" title="' + esc(f0.path) + '">주간테스트 폴더 경로 복사</button>';
      } else {
        document.getElementById("refQuickFolderWrap").innerHTML = "";
      }
      document.getElementById("dailyExamMatrix").innerHTML = exMat;

      document.getElementById("dailyRulesList").innerHTML = (PORTAL.duties.rules || []).map(function(rl) {
        return '<div class="clean-item"><span class="ci-dot ' + (rl.important ? 'alert' : '') + '"></span><div class="ci-content"><div class="ci-title-row"><span class="ci-title">' + esc(rl.title) + '</span><span class="subtle-pill">' + esc(rl.section) + '</span></div><div class="ci-sub">' + esc(rl.content) + '</div></div></div>';
      }).join("");

      const admBox = document.getElementById("dailyAdmissionBox");
      if (admBox) admBox.innerHTML = renderAdmissionResultsHtml_();
      const admBadge = document.getElementById("refBadgeAdmission");
      if (admBadge) {
        const admRows = (PORTAL && Array.isArray(PORTAL.admissionResults)) ? PORTAL.admissionResults : [];
        const latestYr = admRows.length ? admRows[0].year : "";
        const gTot = admRows.filter(function(r) { return r.year === latestYr && r.category === "영재학교"; }).reduce(function(a, b) { return a + (Number(b.count) || 0); }, 0);
        const sTot = admRows.filter(function(r) { return r.year === latestYr && r.category === "과학고"; }).reduce(function(a, b) { return a + (Number(b.count) || 0); }, 0);
        const parts = [];
        if (gTot > 0) parts.push("영재 " + gTot);
        if (sTot > 0) parts.push("과고 " + sTot);
        if (parts.length) {
          admBadge.textContent = parts.join(" · ");
          admBadge.style.display = "inline-flex";
        } else {
          admBadge.style.display = "none";
        }
      }

      syncRefDrawerUI();
    }

    // =========================================================================
    // 2. 주간 시간표 렌더링
    // =========================================================================
    function renderWeekly() {
      syncWeeklyLayoutButtons();
      syncWeeklyStepperUI();
      const wk = STATE.selectedWeek;
      document.getElementById("weeklyHeroTitle").textContent = wk || "주간 전체 시간표";

      const grps = ["ALL"].concat(PORTAL.groups || []);
      document.getElementById("weeklyGroupStrip").innerHTML = grps.map(function(g) {
        return '<button class="day-chip' + (STATE.weeklyGroup === g ? ' active' : '') + '" onclick="setWeeklyGroup(\'' + esc(g) + '\')">' + esc(g === "ALL" ? "전체" : g) + '</button>';
      }).join("");

      const blocks = (PORTAL.timetableBlocks || []).filter(function(b) {
        return (!wk || b.week === wk) && (STATE.weeklyGroup === "ALL" || b.baseGroup === STATE.weeklyGroup);
      });

      const el = document.getElementById("weeklyContent");
      if (!blocks.length) {
        el.innerHTML = '<div class="surface-card empty-msg">표시할 주간 시간표가 없습니다</div>';
        return;
      }

      const isBoardMode = (STATE.weeklyLayout === "board_track" || STATE.weeklyLayout === "board_chrono") && STATE.weeklyGroup === "ALL";
      if (isBoardMode) {
        const isTrackMode = STATE.weeklyLayout === "board_track";
        const trackPrio = { "월": 1, "수": 2, "금": 3, "화": 4, "목": 5, "토": 6, "일": 7 };
        const chronoPrio = { "월": 1, "화": 2, "수": 3, "목": 4, "금": 5, "토": 6, "일": 7 };
        const cols = (PORTAL.groups && PORTAL.groups.length >= 3) ? PORTAL.groups : ["M반", "G반", "K반"];

        // 각 계열 컬럼의 최대 반 개수에 비례해 보드 가로 비율 자동 산출
        const boardTracks = cols.map(function(cg) {
          let maxC = 1;
          blocks.forEach(function(b) {
            if (b.baseGroup === cg && b.columns && b.columns.length > maxC) maxC = b.columns.length;
          });
          const w = Number(Math.max(2.1, 0.85 + maxC).toFixed(2));
          return "minmax(0, " + w + "fr)";
        }).join(" ");
        const customColsStyle = ' style="--board-cols: ' + boardTracks + ';"';

        const dateSet = {};
        const dateDay = {};
        blocks.forEach(function(b) {
          if (b.date) {
            dateSet[b.date] = true;
            if (!dateDay[b.date] && b.day) dateDay[b.date] = b.day;
          }
        });
        const sortedDates = Object.keys(dateSet).sort(function(dA, dB) {
          if (!isTrackMode) {
            if (dA !== dB) return dA.localeCompare(dB);
            return (chronoPrio[dateDay[dA] || getDayChar(dA)] || 9) - (chronoPrio[dateDay[dB] || getDayChar(dB)] || 9);
          }
          const pA = trackPrio[dateDay[dA] || getDayChar(dA)] || 9;
          const pB = trackPrio[dateDay[dB] || getDayChar(dB)] || 9;
          return pA !== pB ? pA - pB : dA.localeCompare(dB);
        });

        let html = '<div class="weekly-board-3"' + customColsStyle + '>';
        cols.forEach(function(cg) {
          const cnt = blocks.filter(function(b) { return b.baseGroup === cg; }).length;
          html += '<div class="board-col-title"><span>' + esc(cg) + '</span><span style="font-size:11.5px; color:var(--text-3); font-weight:500;">' + cnt + '개 블록</span></div>';
        });

        function getTrackKey(dt) {
          const dc = dateDay[dt] || getDayChar(dt);
          return (dc === "월" || dc === "수" || dc === "금") ? "MWF" : "TTS";
        }

        const trackDatesMap = { MWF: [], TTS: [] };
        sortedDates.forEach(function(dt) {
          trackDatesMap[getTrackKey(dt)].push(shortMdDay(dt));
        });

        let prevTrackKey = "";
        sortedDates.forEach(function(dt) {
          const colSlots = cols.map(function(cg) {
            return blocks.filter(function(b) { return b.date === dt && b.baseGroup === cg; });
          });
          let maxSlots = 0;
          colSlots.forEach(function(arr) { if (arr.length > maxSlots) maxSlots = arr.length; });

          const dateRowsHtml = [];
          for (let s = 0; s < maxSlots; s++) {
            const rowBlocks = colSlots.map(function(arr) { return arr[s] || null; });
            const rowHasOld = rowBlocks.some(function(b) { return b && blockHasOldBan(b); });
            const renderedCells = rowBlocks.map(function(b) {
              return b ? renderTimetableCard(b, true, { syncDualHeader: rowHasOld }) : "";
            });
            if (STATE.query && renderedCells.every(function(c) { return !c; })) continue;

            let rowHtml = "";
            renderedCells.forEach(function(cellHtml) {
              rowHtml += cellHtml || '<div class="tt-board-spacer"></div>';
            });
            dateRowsHtml.push(rowHtml);
          }

          if (!dateRowsHtml.length) return;

          // 트랙별 모드일 때 '월·수·금 트랙'과 '화·목·일 트랙' 경계에 명확한 섹션 구분 배너 표시
          if (isTrackMode) {
            const curTrackKey = getTrackKey(dt);
            if (curTrackKey !== prevTrackKey) {
              const isSecond = prevTrackKey !== "";
              if (curTrackKey === "MWF") {
                html += '<div class="board-track-divider' + (isSecond ? ' is-second-track' : '') + '">' +
                  '<div class="track-div-left"><span class="track-badge mwf">월 · 수 · 금 트랙</span>' +
                  '<span class="track-div-title">월요일 · 수요일 · 금요일 정규반</span></div>' +
                  '<span class="track-div-dates">' + esc(trackDatesMap.MWF.join("  ·  ")) + '</span></div>';
              } else {
                html += '<div class="board-track-divider' + (isSecond ? ' is-second-track' : '') + '">' +
                  '<div class="track-div-left"><span class="track-badge tts">화 · 목 · 주말 트랙</span>' +
                  '<span class="track-div-title">화요일 · 목요일 · 일요일 정규 및 전략반</span></div>' +
                  '<span class="track-div-dates">' + esc(trackDatesMap.TTS.join("  ·  ")) + '</span></div>';
              }
              prevTrackKey = curTrackKey;
            }
          }

          html += dateRowsHtml.join("");
        });

        html += '</div>';
        el.innerHTML = html;
      } else {
        const byDate = {}, order = [];
        blocks.forEach(function(b) {
          if (!byDate[b.date]) { byDate[b.date] = []; order.push(b.date); }
          byDate[b.date].push(b);
        });
        order.sort();
        const daySections = order.map(function(dt) {
          const visList = byDate[dt].filter(isBlockVisibleByQuery);
          if (!visList.length) return "";
          const rowHasOld = visList.some(blockHasOldBan);
          const spec = computeTtGridSpec(visList);
          const cls = "tt-grid" + (spec.manyCards ? " tt-many-cards" : "");
          const st = spec.colsCss ? ' style="--tt-cols: ' + spec.colsCss + ';"' : '';
          return '<div style="margin-bottom:26px;">' +
            '<div class="section-heading"><h2>' + esc(heroDateLabel(dt)) + '</h2>' +
            '<button class="step-btn" style="height:28px;" onclick="selectDate(\'' + dt + '\'); switchView(\'daily\');">브리핑 보기 →</button></div>' +
            '<div class="' + cls + '"' + st + '>' + visList.map(function(b) { return renderTimetableCard(b, false, { syncDualHeader: rowHasOld }); }).join("") + '</div></div>';
        }).join("");
        el.innerHTML = daySections || '<div class="surface-card empty-msg">검색 조건에 맞는 시간표가 없습니다</div>';
      }
    }

    // =========================================================================
    // 3. 월간 일정 렌더링
    // =========================================================================
    function toggleMonthlyWideLayout() {
      const wrap = document.getElementById("monthlyCalWrap");
      const btn = document.getElementById("monthlyWideToggleBtn");
      if (!wrap) return;
      const isWide = wrap.classList.toggle("wide-cal");
      if (btn) {
        btn.textContent = isWide ? "우측 목록 함께 보기 ⇥" : "달력 넓게 보기 ↔";
      }
    }

    function renderMonthly() {
      const y = STATE.calYear, m = STATE.calMonth;
      document.getElementById("monthlyHeroTitle").textContent = y + "년 " + m + "월";
      const prevM = m === 1 ? 12 : (m - 1);
      const nextM = m === 12 ? 1 : (m + 1);
      const prevMLbl = document.getElementById("monthlyPrevLbl");
      const nextMLbl = document.getElementById("monthlyNextLbl");
      if (prevMLbl) prevMLbl.textContent = (m === 1 ? ((y - 1) + "년 ") : "") + prevM + "월";
      if (nextMLbl) nextMLbl.textContent = (m === 12 ? ((y + 1) + "년 ") : "") + nextM + "월";

      const firstDow = new Date(y, m - 1, 1).getDay();
      const lastDate = new Date(y, m, 0).getDate();
      const prevLast = new Date(y, m - 1, 0).getDate();
      const ym = y + "-" + ("0" + m).slice(-2);

      let html = ["일", "월", "화", "수", "목", "금", "토"].map(function(w) {
        return '<div class="cal-head-cell">' + w + '</div>';
      }).join("");

      const cells = Math.ceil((firstDow + lastDate) / 7) * 7;
      for (let i = 0; i < cells; i++) {
        let cy = y, cm = m, cd = 0, muted = false;
        if (i < firstDow) {
          cd = prevLast - firstDow + i + 1; cm--; if (cm < 1) { cm = 12; cy--; } muted = true;
        } else if (i >= firstDow + lastDate) {
          cd = i - (firstDow + lastDate) + 1; cm++; if (cm > 12) { cm = 1; cy++; } muted = true;
        } else {
          cd = i - firstDow + 1;
        }
        const ds = cy + "-" + ("0"+cm).slice(-2) + "-" + ("0"+cd).slice(-2);
        const isToday = ds === PORTAL.today;
        const dayBlocks = (PORTAL.timetableBlocks || []).filter(function(b) { return b.date === ds; });
        const evs = (PORTAL.schedules || []).filter(function(s) {
          return s.startDate && ds >= s.startDate && ds <= (s.endDate || s.startDate) && (s.startDate === s.endDate || s.startDate === ds || i % 7 === 1);
        });
        const dns = (PORTAL.dailyNotices || []).filter(function(n) { return n.startDate === ds; });

        html += '<div class="cal-day' + (muted ? ' muted' : '') + (isToday ? ' today' : '') + '" onclick="selectDate(\'' + ds + '\'); switchView(\'daily\');">';
        html += '<div class="cal-num-row"><span class="cal-num">' + cd + '</span></div>';
        if (dayBlocks.length) {
          const clsTxt = dayBlocks.map(function(b) { return b.baseGroup; }).join(" · ") + " 수업";
          html += '<div class="cal-pill" title="' + esc(clsTxt) + '">' + esc(clsTxt) + '</div>';
        }
        evs.slice(0, 2).forEach(function(e) {
          html += '<div class="cal-pill' + (e.important ? ' imp' : '') + '" title="' + esc(e.title) + '">' + esc(e.title) + '</div>';
        });
        dns.slice(0, 1).forEach(function(n) {
          html += '<div class="cal-pill imp" title="' + esc(n.title) + '">' + esc(n.title) + '</div>';
        });
        const extraCnt = Math.max(0, evs.length - 2) + Math.max(0, dns.length - 1);
        if (extraCnt > 0) {
          html += '<div class="cal-more">+' + extraCnt + '건 더보기</div>';
        }
        html += '</div>';
      }
      document.getElementById("calBoard").innerHTML = html;

      // 우측 월간 리스트
      const mList = (PORTAL.schedules || []).filter(function(s) {
        if (!s.startDate) return false;
        return ym >= s.startDate.slice(0, 7) && ym <= (s.endDate || s.startDate).slice(0, 7);
      });
      document.getElementById("monthlyListCount").textContent = mList.length + "건";
      updateViewTabBadges_();
      document.getElementById("monthlyScheduleList").innerHTML = mList.map(function(s) {
        return '<div class="clean-item"><span class="ci-dot ' + (s.important ? 'imp' : '') + '"></span><div class="ci-content">' +
          '<div class="ci-title-row"><span class="ci-title">' + esc(s.title) + '</span><span class="subtle-pill' + (s.status !== "완료" ? ' blue' : '') + '">' + esc(s.status) + '</span></div>' +
          '<div class="ci-sub">' + esc(s.dateLabel) + (s.detail ? ' · ' + esc(s.detail) : '') + '</div>' +
          '</div></div>';
      }).join("") || '<div class="empty-msg">이달에 등록된 주요 일정이 없습니다</div>';
    }

    // =========================================================================
    // 4. 회의 · 규정 렌더링 (오늘·진행중 우선 + 다가오는 날짜순 + 종료 접기 + 일과표 균등 2열)
    // =========================================================================
    function mtgDiffDaysFromToday_(isoA, isoB) {
      if (!isoA || !isoB) return null;
      const pa = String(isoA).split("-").map(Number);
      const pb = String(isoB).split("-").map(Number);
      if (pa.length !== 3 || pb.length !== 3) return null;
      const ta = Date.UTC(pa[0], pa[1] - 1, pa[2]);
      const tb = Date.UTC(pb[0], pb[1] - 1, pb[2]);
      return Math.round((ta - tb) / 86400000);
    }

    function mtgPartitionTimeline_(items, todayIso) {
      const active = [];
      const upcoming = [];
      const past = [];
      (items || []).forEach(function(it) {
        const sD = String(it.startDate || "").trim();
        const eD = String(it.endDate || sD || "").trim();
        const st = String(it.status || "").trim();
        let bucket = "upcoming";
        let dDay = sD ? mtgDiffDaysFromToday_(sD, todayIso) : null;

        if (st === "완료" || (eD && eD < todayIso)) {
          bucket = "past";
        } else if (sD && sD === todayIso && (!eD || eD === todayIso)) {
          bucket = "today";
        } else if (sD && sD <= todayIso && (!eD || eD >= todayIso)) {
          bucket = "active";
        } else {
          bucket = "upcoming";
        }

        const wrapped = { item: it, bucket: bucket, startDate: sD, endDate: eD, dDay: dDay };
        if (bucket === "today" || bucket === "active") active.push(wrapped);
        else if (bucket === "upcoming") upcoming.push(wrapped);
        else past.push(wrapped);
      });

      // 오늘 항목 최상단 → 진행중(종료일 빠른 순)
      active.sort(function(a, b) {
        if (a.bucket !== b.bucket) return a.bucket === "today" ? -1 : 1;
        return (a.endDate || a.startDate || "").localeCompare(b.endDate || b.startDate || "");
      });
      // 다가오는 일정: 시작일 오름차순 (가까운 일정부터!)
      upcoming.sort(function(a, b) {
        return (a.startDate || "9999-99-99").localeCompare(b.startDate || "9999-99-99");
      });
      // 종료된 일정: 최근 종료된 순
      past.sort(function(a, b) {
        return (b.endDate || b.startDate || "").localeCompare(a.endDate || a.startDate || "");
      });

      return { active: active, upcoming: upcoming, past: past };
    }

    function mtgRenderTimelineBody_(parts, opts) {
      const o = opts || {};
      const detailKey = o.detailKey || "detail";
      const hasQuery = Boolean(STATE.query);
      const totalAll = parts.active.length + parts.upcoming.length + parts.past.length;
      if (totalAll === 0) return '<div class="empty-msg">등록된 항목이 없습니다</div>';

      const renderRow_ = function(w) {
        const it = w.item;
        const subTxt = it[detailKey] || "";
        const isToday = w.bucket === "today";
        const isAct = w.bucket === "active";
        const isPast = w.bucket === "past";

        let badgeHtml = "";
        if (isToday) {
          badgeHtml = '<span class="subtle-pill rose">오늘</span>';
        } else if (isAct) {
          badgeHtml = '<span class="subtle-pill green">진행중</span>';
        } else if (!isPast && w.dDay !== null && w.dDay > 0) {
          const cls = w.dDay <= 3 ? " amber" : " blue";
          badgeHtml = '<span class="subtle-pill' + cls + '">D-' + w.dDay + '</span>';
        } else if (isPast) {
          badgeHtml = '<span class="subtle-pill">종료</span>';
        }

        const rowCls = isToday ? " is-today-urgent" : (isAct ? " is-active-now" : "");
        const dotCls = isToday ? " alert" : ((isAct || it.important) && !isPast ? " imp" : "");
        const datePill = it.dateLabel ? '<span class="subtle-pill">' + esc(it.dateLabel) + '</span>' : '';

        return '<div class="clean-item' + rowCls + '">' +
          '<span class="ci-dot' + dotCls + '"></span>' +
          '<div class="ci-content">' +
            '<div class="ci-title-row">' +
              badgeHtml +
              '<span class="ci-title">' + esc(it.title) + '</span>' +
              datePill +
            '</div>' +
            (subTxt ? '<div class="ci-sub">' + esc(subTxt) + '</div>' : '') +
          '</div>' +
        '</div>';
      };

      let out = "";
      if (parts.active.length > 0) {
        const hasToday = parts.active.some(function(w) { return w.bucket === "today"; });
        out += '<div class="mtg-sec-head' + (hasToday ? ' urgent' : '') + '">' +
          '<span class="cms-ic-in">' + (hasToday ? (window.cmsIc_("pin", 12) + '<span>오늘 · 진행중</span>') : '<span>진행중</span>') + '</span>' +
          '<span>' + parts.active.length + '건</span>' +
        '</div>' +
        '<div class="clean-list">' + parts.active.map(renderRow_).join("") + '</div>';
      }

      if (parts.upcoming.length > 0) {
        out += '<div class="mtg-sec-head">' +
          '<span>다가오는 일정</span>' +
          '<span>' + parts.upcoming.length + '건</span>' +
        '</div>' +
        '<div class="clean-list">' + parts.upcoming.map(renderRow_).join("") + '</div>';
      }

      if (parts.active.length === 0 && parts.upcoming.length === 0 && parts.past.length > 0) {
        out += '<div class="empty-msg" style="padding:14px 0 6px;">현재 진행 중이거나 예정된 항목이 없습니다.</div>';
      }

      if (parts.past.length > 0) {
        out += '<details class="mtg-past-details"' + (hasQuery ? ' open' : '') + '>' +
          '<summary><span>종료된 ' + esc(o.pastLabel || '일정') + ' ' + parts.past.length + '건 보기</span><span style="font-size:10px;">▾</span></summary>' +
          '<div class="clean-list">' + parts.past.map(renderRow_).join("") + '</div>' +
        '</details>';
      }
      return out;
    }

    function mtgFormatHeaderMeta_(parts) {
      const segs = [];
      if (parts.active.length > 0) segs.push("진행 " + parts.active.length);
      if (parts.upcoming.length > 0) segs.push("예정 " + parts.upcoming.length);
      if (parts.past.length > 0) segs.push("종료 " + parts.past.length);
      return segs.join(" · ") || "0건";
    }

    function renderMeeting() {
      const t = STATE.meetingTab;
      const todayIso = (PORTAL && PORTAL.today) ? PORTAL.today : formatDailyIso_(new Date());
      let html = '<div class="' + (t === "ALL" ? 'grid-2' : 'grid-1') + '">';

      if (t === "ALL" || t === "학사") {
        const list = (PORTAL.schedules || []).filter(function(s) {
          return (s.category === "학사일정" || s.category === "개강·설명회" || s.category === "개강_설명회") &&
            (!STATE.query || isHit(s.title) || isHit(s.detail));
        });
        const parts = mtgPartitionTimeline_(list, todayIso);
        html += '<div class="surface-card">' +
          '<div class="sc-header"><span class="sc-title">학사일정 & 개강·설명회</span><span class="sc-meta">' + esc(mtgFormatHeaderMeta_(parts)) + '</span></div>' +
          mtgRenderTimelineBody_(parts, { detailKey: "detail", pastLabel: "학사일정" }) +
        '</div>';
      }

      if (t === "ALL" || t === "입시") {
        const admRows = (PORTAL && Array.isArray(PORTAL.admissionResults)) ? PORTAL.admissionResults : [];
        if (admRows.length > 0) {
          html += '<div class="surface-card" style="' + (t === "ALL" ? 'grid-column:1 / -1;' : '') + '">' +
            '<div class="sc-header"><span class="sc-title cms-ic-in">' + window.cmsIc_("trophy", 14) + '<span>영재학교 · 과학고 입시실적</span></span><span class="sc-meta">시트 [입시실적] 실시간 연동</span></div>' +
            renderAdmissionResultsHtml_() +
          '</div>';
        }
        const list = (PORTAL.schedules || []).filter(function(s) {
          return (s.category.indexOf("과고") !== -1 || s.category.indexOf("KMO") !== -1) &&
            (!STATE.query || isHit(s.title) || isHit(s.detail));
        });
        const parts = mtgPartitionTimeline_(list, todayIso);
        html += '<div class="surface-card">' +
          '<div class="sc-header"><span class="sc-title">과학고 입시 & KMO 2차 일정</span><span class="sc-meta">' + esc(mtgFormatHeaderMeta_(parts)) + '</span></div>' +
          mtgRenderTimelineBody_(parts, { detailKey: "detail", pastLabel: "입시 일정" }) +
        '</div>';
      }

      if (t === "ALL" || t === "내신") {
        const list = (PORTAL.dailyNotices || []).filter(function(n) {
          return n.category === "내신특이사항" && (!STATE.query || isHit(n.title) || isHit(n.content));
        });
        const parts = mtgPartitionTimeline_(list, todayIso);
        const f1 = (PORTAL.folders || [])[1];
        html += '<div class="surface-card">' +
          '<div class="sc-header"><span class="sc-title">내신기간 학생별 특이사항</span><span class="sc-meta">' + esc(mtgFormatHeaderMeta_(parts)) + '</span></div>';
        if (f1) {
          html += '<div class="path-bar" style="margin-top:0; margin-bottom:12px;"><span class="path-code">' + esc(f1.path) + '</span><button class="step-btn" style="height:28px;" onclick="copyStr(' + JSON.stringify(f1.path).replace(/"/g, '&quot;') + ', \'내신대비 폴더 경로\')">복사</button></div>';
        }
        html += mtgRenderTimelineBody_(parts, { detailKey: "content", pastLabel: "특이사항" }) +
        '</div>';
      }

      if (t === "ALL" || t === "일과") {
        const tracks = {};
        const trackOrder = [];
        (PORTAL.duties.dailyRoutine || []).forEach(function(r) {
          if (!tracks[r.track]) {
            tracks[r.track] = [];
            trackOrder.push(r.track);
          }
          tracks[r.track].push(r);
        });
        const distList = PORTAL.duties.examDist || [];
        const allRules = (PORTAL.duties.rules || []).filter(function(rl) {
          return !STATE.query || isHit(rl.section) || isHit(rl.title) || isHit(rl.content);
        });
        const impRules = allRules.filter(function(rl) { return Boolean(rl.important); });
        const normRules = allRules.filter(function(rl) { return !rl.important; });

        html += '<div class="surface-card">' +
          '<div class="sc-header"><span class="sc-title">영재고반 표준 하루 일과표 · 운영 규정</span><span class="sc-meta">' + esc(trackOrder.join(" · ") || "표준 일과") + '</span></div>';

        // 1) 균등 2열 표준 하루 일과표 (글자 겹침·우측 공백 해소)
        html += '<div class="routine-grid">';
        trackOrder.forEach(function(tk) {
          const rows = tracks[tk] || [];
          html += '<div class="rt-card">' +
            '<div class="rt-head"><span class="rt-title">' + esc(tk) + '</span><span class="rt-cnt">' + rows.length + '구간</span></div>' +
            '<div class="rt-list">';
          rows.forEach(function(r) {
            const lbl = String(r.label || "");
            const isTest = /담임|TEST|테스트/i.test(lbl);
            const isClass = /교시|수업/i.test(lbl) && !isTest;
            const dotCls = isTest ? " test" : (isClass ? " cls" : " study");
            html += '<div class="rt-row' + (isTest ? ' is-key' : '') + '">' +
              '<span class="rt-time">' + esc(r.time) + '</span>' +
              '<span class="rt-label" title="' + esc(lbl) + '"><span class="rt-dot' + dotCls + '"></span><span>' + esc(lbl) + '</span></span>' +
            '</div>';
          });
          html += '</div></div>';
        });
        html += '</div>';

        // 2) 주간테스트 시험지 배부 기준 (컴팩트 1줄 칩)
        if (distList.length > 0) {
          html += '<div class="mtg-subblock">' +
            '<div class="mtg-subblock-head"><span>주간테스트 시험지 배부 기준</span><span style="font-size:11px; font-weight:500; color:var(--text-3);">배부일 ➔ 시험일</span></div>' +
            '<div class="dist-grid">' +
              distList.map(function(d) {
                return '<div class="dist-chip"><strong>' + esc(d.examDay) + ' ➔ ' + esc(d.distDay) + '</strong><span>' + esc(d.target || '') + '</span></div>';
              }).join("") +
            '</div>' +
          '</div>';
        }

        // 3) 핵심 학사 운영 규정 (중요 규정 상단 노출 + 일반 수칙 접힘으로 좌우 카드 높이 밸런스 최적화)
        if (allRules.length > 0) {
          const renderRuleItem_ = function(rl) {
            return '<div class="clean-item">' +
              '<span class="ci-dot' + (rl.important ? ' alert' : ' imp') + '"></span>' +
              '<div class="ci-content">' +
                '<div class="ci-title-row">' +
                  '<span class="ci-title">' + esc(rl.title) + '</span>' +
                  '<span class="subtle-pill' + (rl.important ? ' rose' : '') + '">' + esc(rl.section) + '</span>' +
                '</div>' +
                (rl.content ? '<div class="ci-sub">' + esc(rl.content) + '</div>' : '') +
              '</div>' +
            '</div>';
          };
          html += '<div class="mtg-subblock">' +
            '<div class="mtg-subblock-head"><span>핵심 학사 운영 규정</span><span style="font-size:11px; font-weight:500; color:var(--text-3);">' + allRules.length + '건</span></div>';
          if (impRules.length > 0) {
            html += '<div class="clean-list">' + impRules.map(renderRuleItem_).join("") + '</div>';
          }
          if (normRules.length > 0) {
            html += '<details class="mtg-past-details"' + ((STATE.query || t === "일과") ? ' open' : '') + '>' +
              '<summary><span>일반 운영 수칙 ' + normRules.length + '건 보기</span><span style="font-size:10px;">▾</span></summary>' +
              '<div class="clean-list">' + normRules.map(renderRuleItem_).join("") + '</div>' +
            '</details>';
          }
          html += '</div>';
        }

        html += '</div>';
      }

      html += '</div>';
      document.getElementById("meetingContent").innerHTML = html;
    }

    // =========================================================================
    // QR 코드 & 다른 기기 간편접속 안내 모달
    // =========================================================================
    const QR_DESTINATIONS = {
      portal: {
        label: "시간표 · 브리핑",
        subPath: "",
        url: "https://script.google.com/macros/s/AKfycbySbnvHNJoO18RIu8ZrRd7MQxJflIXaMgQNiKn0nEi9nB8NNo3NdlgaghYThL26MAbh/exec"
      },
      naesin: {
        label: "G내신대비 관리",
        subPath: "/naesin",
        url: "https://script.google.com/macros/s/AKfycbySbnvHNJoO18RIu8ZrRd7MQxJflIXaMgQNiKn0nEi9nB8NNo3NdlgaghYThL26MAbh/exec?mode=naesin"
      },
      gatt: {
        label: "G반 통합 출석부",
        subPath: "/gatt",
        url: "https://script.google.com/macros/s/AKfycbySbnvHNJoO18RIu8ZrRd7MQxJflIXaMgQNiKn0nEi9nB8NNo3NdlgaghYThL26MAbh/exec?mode=gatt"
      },
      stutt: {
        label: "학생별 시간표조회",
        subPath: "/stutt",
        url: "https://script.google.com/macros/s/AKfycbySbnvHNJoO18RIu8ZrRd7MQxJflIXaMgQNiKn0nEi9nB8NNo3NdlgaghYThL26MAbh/exec?mode=stutt"
      },
      weeklytest: {
        label: "주간테스트 출제 · 채점",
        subPath: "/weeklytest",
        url: "https://script.google.com/macros/s/AKfycbySbnvHNJoO18RIu8ZrRd7MQxJflIXaMgQNiKn0nEi9nB8NNo3NdlgaghYThL26MAbh/exec?mode=weeklytest"
      },
      parenthub: {
        label: "학부모·학생 포털 (성적표 · 보강영상)",
        subPath: "/parent",
        url: "https://script.google.com/macros/s/AKfycbwAl0BI3gBhr85Na-zaixCsEBhP2Xyb_rQNeVMMNls-0zTc-4mMQjRTI5Lm--I4rdd0/exec"
      },
      pivot: {
        label: "반별 성적 피벗",
        subPath: "/pivot",
        url: "https://script.google.com/macros/s/AKfycbwAl0BI3gBhr85Na-zaixCsEBhP2Xyb_rQNeVMMNls-0zTc-4mMQjRTI5Lm--I4rdd0/exec?mode=pivot"
      },
      att: {
        label: "출석 관리",
        subPath: "/att",
        url: "https://script.google.com/macros/s/AKfycbx7QEuEb8iB567wwockrJQSv4-XSJB2Dz09HwrPrtslfclueK8oj1_PPM43hwtZ9CaxCQ/exec?mode=attendance"
      },
      erp: {
        label: "성적입력 ERP",
        subPath: "/erp",
        url: "https://script.google.com/macros/s/AKfycbx7QEuEb8iB567wwockrJQSv4-XSJB2Dz09HwrPrtslfclueK8oj1_PPM43hwtZ9CaxCQ/exec"
      }
    };

    function openQrAccessModal() {
      const modal = document.getElementById("qrAccessModal");
      if (!modal) return;
      // 현재 내신·출석부 또는 외부 워크스페이스가 열려 있다면 해당 탭에 맞춰 초기 타겟 자동 매칭
      if (STATE.workspace === "naesin") {
        STATE.qrTarget = "naesin";
      } else if (STATE.workspace === "gatt") {
        STATE.qrTarget = "gatt";
      } else if (STATE.workspace === "stutt") {
        STATE.qrTarget = "stutt";
      } else if (STATE.workspace === "weeklytest") {
        STATE.qrTarget = "weeklytest";
      } else if (STATE.workspace === "parenthub" || STATE.workspace === "parenthub_stutt") {
        STATE.qrTarget = "parenthub";
      } else if (STATE.workspace && STATE.workspace.indexOf("ext_") === 0) {
        const idx = Number(STATE.workspace.replace("ext_", ""));
        const lk = (STATE.validLinks || [])[idx];
        const nm = (lk && lk.name) ? String(lk.name) : "";
        if (nm.indexOf("피벗") !== -1) STATE.qrTarget = "pivot";
        else if (nm.indexOf("성적입력") !== -1) STATE.qrTarget = "erp";
        else STATE.qrTarget = "portal";
      } else {
        STATE.qrTarget = "portal";
      }
      const curShort = (PORTAL && PORTAL.config && PORTAL.config.shortUrl) ? String(PORTAL.config.shortUrl).trim() : "cms-pc.github.io";
      const inp = document.getElementById("qrShortUrlInput");
      if (inp) inp.value = curShort;
      const pinInp = document.getElementById("qrAdminPinInput");
      if (pinInp) {
        pinInp.style.display = (PORTAL && PORTAL.hasAdminPin) ? "block" : "none";
      }
      renderQrAccessModal();
      modal.classList.add("open");
    }

    function closeQrAccessModal() {
      const modal = document.getElementById("qrAccessModal");
      if (modal) modal.classList.remove("open");
      const drawer = document.getElementById("qrCfgDrawer");
      if (drawer) drawer.classList.remove("open");
    }

    function setQrTarget(key) {
      if (!QR_DESTINATIONS[key]) return;
      STATE.qrTarget = key;
      renderQrAccessModal();
    }

    function toggleQrIncludeTeacher(checked) {
      STATE.qrIncludeTeacher = Boolean(checked);
      renderQrAccessModal();
    }

    function buildQrCodeMarkup_(targetUrl) {
      if (typeof qrcode === "function") {
        try {
          const qr = qrcode(0, "M");
          qr.addData(targetUrl);
          qr.make();
          return qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
        } catch (e) {}
      }
      return '<img alt="QR" src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=6&data=' + encodeURIComponent(targetUrl) + '">';
    }

    function renderQrAccessModal() {
      const key = QR_DESTINATIONS[STATE.qrTarget] ? STATE.qrTarget : "portal";
      const dest = QR_DESTINATIONS[key];

      document.querySelectorAll("#qrTargetSeg .qr-seg-btn").forEach(function(btn) {
        btn.classList.toggle("active", btn.getAttribute("data-qr") === key);
      });

      const tchWrap = document.getElementById("qrTeacherOptWrap");
      const tchLbl = document.getElementById("qrTeacherOptLabel");
      const tchChk = document.getElementById("qrIncludeTeacherChk");
      let directUrl = (key === "portal" && PORTAL && PORTAL.portalUrl) ? PORTAL.portalUrl : dest.url;

      if (key === "portal" && STATE.teacher) {
        tchWrap.style.display = "inline-flex";
        tchChk.checked = STATE.qrIncludeTeacher;
        tchLbl.textContent = "선택한 '" + STATE.teacher + "' 선생님 설정 함께 전달";
        if (STATE.qrIncludeTeacher) {
          directUrl += (directUrl.indexOf("?") === -1 ? "?" : "&") + "teacher=" + encodeURIComponent(STATE.teacher);
        }
      } else {
        tchWrap.style.display = "none";
      }

      const rawShort = ((PORTAL && PORTAL.config && PORTAL.config.shortUrl) ? String(PORTAL.config.shortUrl).trim() : "cms-pc.github.io")
        .replace(/^https?:\/\//i, "").replace(/\/+$/, "");
      const isRootDomain = Boolean(rawShort && rawShort.indexOf("/") === -1);

      let displayShort = "";
      let fullShortHref = "";
      if (rawShort) {
        if (isRootDomain) {
          displayShort = rawShort + dest.subPath;
          fullShortHref = "https://" + displayShort;
          if (key === "portal" && STATE.teacher && STATE.qrIncludeTeacher) {
            fullShortHref += "?teacher=" + encodeURIComponent(STATE.teacher);
          }
        } else if (key === "portal") {
          displayShort = rawShort;
          fullShortHref = "https://" + rawShort;
        }
      }

      // QR 스캔 대상은 단축 도메인이 루트 도메인이면 짧은 주소(리다이렉트 속도 + 주소창 깔끔), 아니면 즉시 직결 URL 사용
      const qrScanUrl = fullShortHref || directUrl;
      document.getElementById("qrSvgPad").innerHTML = buildQrCodeMarkup_(qrScanUrl);
      document.getElementById("qrStageCaption").textContent = dest.label + " · 카메라 스캔 시 즉시 열림";

      const shortBox = document.getElementById("qrShortBox");
      if (displayShort) {
        shortBox.innerHTML =
          '<div class="qr-short-label"><span>새 PC · 태블릿 주소창에 입력할 짧은 주소</span><span>' + esc(dest.label) + '</span></div>' +
          '<div class="qr-short-row"><span class="qr-short-url">' + esc(displayShort) + '</span></div>' +
          '<div class="qr-btn-row">' +
            '<button type="button" class="qr-act-btn primary" onclick="copyStr(' + JSON.stringify(fullShortHref).replace(/"/g, '&quot;') + ', \'단축 접속 주소\')">짧은 주소 복사</button>' +
            '<button type="button" class="qr-act-btn" onclick="copyStr(' + JSON.stringify(directUrl).replace(/"/g, '&quot;') + ', \'원본 접속 주소\')">원본 주소 복사</button>' +
          '</div>';
      } else {
        shortBox.innerHTML =
          '<div class="qr-short-label"><span>접속 주소 복사 · 단축 도메인 안내</span><span>' + esc(dest.label) + '</span></div>' +
          '<div class="qr-short-empty">스마트폰·태블릿은 위 QR 코드로 바로 접속되며, 새 PC용 짧은 주소(예: <strong>cmspc.pages.dev</strong>)를 개설 후 아래 <em>[단축주소 설정]</em>에 등록하면 여기에 크게 안내됩니다.</div>' +
          '<div class="qr-btn-row">' +
            '<button type="button" class="qr-act-btn primary" onclick="copyStr(' + JSON.stringify(directUrl).replace(/"/g, '&quot;') + ', \'' + esc(dest.label) + ' 주소\')">현재 접속 주소 복사</button>' +
          '</div>';
      }
    }

    function toggleQrShortUrlConfig() {
      const drawer = document.getElementById("qrCfgDrawer");
      if (!drawer) return;
      drawer.classList.toggle("open");
      if (drawer.classList.contains("open")) {
        const inp = document.getElementById("qrShortUrlInput");
        if (inp) inp.focus();
      }
    }

    function submitQrShortUrlConfig() {
      const inp = document.getElementById("qrShortUrlInput");
      const pinInp = document.getElementById("qrAdminPinInput");
      const btn = document.getElementById("qrSaveShortBtn");
      if (!inp) return;

      const val = String(inp.value || "").trim();
      const pin = pinInp ? String(pinInp.value || "").trim() : "";

      if (btn) btn.disabled = true;
      const qrSaveTok = cmsStartBtnLoader(btn || "qrSaveShortBtn", "단축주소 저장 중...");
      toast("단축 접속 주소 저장 중...");

      google.script.run
        .withSuccessHandler(function(res) {
          cmsStopBtnLoader(qrSaveTok);
          if (btn) btn.disabled = false;
          if (!res || !res.success) {
            if (res && res.needPin && pinInp) {
              pinInp.style.display = "block";
              pinInp.focus();
            }
            alert((res && res.message) || "저장에 실패했습니다.");
            return;
          }
          if (PORTAL && PORTAL.config) {
            PORTAL.config.shortUrl = res.shortUrl || "";
            try { localStorage.setItem(SNAP_STORAGE_KEY, JSON.stringify(PORTAL)); } catch (e) {}
          }
          const drawer = document.getElementById("qrCfgDrawer");
          if (drawer) drawer.classList.remove("open");
          renderQrAccessModal();
          toast(res.shortUrl ? "단축 주소가 등록되었습니다" : "단축 주소가 초기화되었습니다");
        })
        .withFailureHandler(function(err) {
          cmsStopBtnLoader(qrSaveTok, true);
          if (btn) btn.disabled = false;
          alert("통신 오류: " + err.message);
        })
        .savePortalShortUrl(val, pin);
    }

    // =========================================================================
    // 선생님별 로그인 · 로그인 자동 유지 · 관리자 전체 선택 유지 / 교사 본인 고정
    // =========================================================================
    const PORTAL_AUTH_STORAGE_KEY_ = "CMS_PORTAL_AUTH_V1";
    let PORTAL_LOGIN_MODE_ = "teacher"; // "teacher" | "admin"

    function isPortalLoginBypassed_() {
      // ★ 보안 격리: ?student=1 및 페어링 채널 없는 bare ?mode=mscan 로그인 우회 원천 차단
      const m = String(typeof INITIAL_PORTAL_MODE !== "undefined" ? INITIAL_PORTAL_MODE : "").toLowerCase();
      const pchan = (document.body && document.body.getAttribute ? String(document.body.getAttribute("data-initial-wt-pchan") || "").trim() : "");
      if (m === "mscan" && pchan.length >= 4) return true;
      return false;
    }

    window.getPortalAuthState = function() {
      try {
        if (window.__CMS_STANDALONE_V2__ && !localStorage.getItem("CMS_V2_TOKEN_V1")) {
          return { loggedIn: false, role: "", teacher: "", loggedInAt: "" };
        }
        const raw = localStorage.getItem(PORTAL_AUTH_STORAGE_KEY_);
        if (!raw) return { loggedIn: false, role: "", teacher: "", loggedInAt: "" };
        const obj = JSON.parse(raw);
        if (!obj || !obj.role || (obj.role !== "admin" && !obj.teacher)) {
          return { loggedIn: false, role: "", teacher: "", loggedInAt: "" };
        }
        return {
          loggedIn: true,
          role: obj.role === "admin" ? "admin" : "teacher",
          teacher: String(obj.teacher || ""),
          loggedInAt: String(obj.loggedInAt || "")
        };
      } catch (_) {
        return { loggedIn: false, role: "", teacher: "", loggedInAt: "" };
      }
    };

    window.openCmsV2FastPortal_ = function(btnEl) {
      const V2_URL = "https://cms-pc.github.io/v2/";
      const auth = (typeof window.getPortalAuthState === "function") ? window.getPortalAuthState() : { loggedIn: false, role: "teacher", teacher: "" };
      const curTeacher = String(auth.teacher || (typeof selectedTeacher !== "undefined" ? selectedTeacher : "") || "").trim();
      const adminPin = (auth.role === "admin")
        ? (sessionStorage.getItem("CMS_PORTAL_ADMIN_PIN") || localStorage.getItem("CMS_PORTAL_ADMIN_PIN") || "")
        : "";
      const curWs = String((typeof STATE !== "undefined" && STATE && STATE.workspace) || "portal");

      const win = window.open("about:blank", "_blank");
      if (win) {
        try {
          win.document.title = "CMS 평촌 초고속 포털 연결 중...";
          win.document.body.innerHTML = '<div style="font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;background:#f8fafc;color:#0f172a;font-weight:700;font-size:15px;">⚡ CMS 평촌 초고속 직결 포털 안전 로그인 중...</div>';
        } catch (_) {}
      }
      if (btnEl) btnEl.disabled = true;
      if (typeof google !== "undefined" && google.script && google.script.run) {
        google.script.run
          .withSuccessHandler(function(res) {
            if (btnEl) btnEl.disabled = false;
            const target = (res && res.success && res.token)
              ? (V2_URL + "#v2tok=" + encodeURIComponent(res.token) + "&v2user=" + encodeURIComponent(res.teacherName || curTeacher) + "&v2role=" + encodeURIComponent(res.role || auth.role || "teacher") + "&v2ws=" + encodeURIComponent(curWs))
              : (V2_URL + "#v2ws=" + encodeURIComponent(curWs));
            if (win && !win.closed) win.location.href = target;
            else window.open(target, "_blank");
          })
          .withFailureHandler(function() {
            if (btnEl) btnEl.disabled = false;
            const target = V2_URL + "#v2ws=" + encodeURIComponent(curWs);
            if (win && !win.closed) win.location.href = target;
            else window.open(target, "_blank");
          })
          .issueV2SessionToken({
            teacherName: curTeacher,
            role: auth.role || "teacher",
            v2Token: (function() { try { return localStorage.getItem("CMS_V2_TOKEN_V1") || ""; } catch (_) { return ""; } })(),
            adminPin: adminPin
          });
      } else {
        if (btnEl) btnEl.disabled = false;
        const target = V2_URL + "#v2ws=" + encodeURIComponent(curWs);
        if (win && !win.closed) win.location.href = target;
        else window.open(target, "_blank");
      }
    };

    function populatePortalLoginTeachers_() {
      const sel = document.getElementById("portalLoginTeacherSel");
      if (!sel) return;
      const prevVal = sel.value || localStorage.getItem("CMS_MIN_TEACHER") || "";
      const list = (PORTAL && Array.isArray(PORTAL.teachers) && PORTAL.teachers.length)
        ? PORTAL.teachers.slice()
        : [];
      if (!list.length) {
        sel.innerHTML = '<option value="">선생님 목록 불러오는 중...</option>';
        return;
      }
      const targetVal = list.indexOf(prevVal) >= 0 ? prevVal : "";
      sel.innerHTML = '<option value="">선생님을 선택하세요</option>' + list.map(function(t) {
        return '<option value="' + esc(t) + '"' + (t === targetVal ? ' selected' : '') + '>' + esc(t) + ' 선생님</option>';
      }).join("");
    }

    function applyPortalAuthToUI_() {
      const overlay = document.getElementById("portalLoginOverlay");
      const tSel = document.getElementById("teacherSelect");
      const lockedChip = document.getElementById("teacherLockedChip");
      const adminAcctBtn = document.getElementById("portalAdminAcctBtn");
      const adminNavBtn = document.getElementById("adminNavBtn");

      populatePortalLoginTeachers_();

      if (isPortalLoginBypassed_()) {
        if (overlay) overlay.classList.remove("open");
        return;
      }

      const auth = getPortalAuthState();
      const pushNavBtn = document.getElementById("cmsPushNavBtn");
      if (!auth.loggedIn) {
        if (overlay) overlay.classList.add("open");
        if (lockedChip) lockedChip.style.display = "none";
        if (adminAcctBtn) adminAcctBtn.style.display = "none";
        if (pushNavBtn) pushNavBtn.style.display = "none";
        if (tSel) tSel.style.display = "";
        if (typeof window.cmsResetPushOnLogout_ === "function") window.cmsResetPushOnLogout_();
        return;
      }

      if (overlay) overlay.classList.remove("open");
      if (pushNavBtn) pushNavBtn.style.display = "inline-flex";

      if (auth.role === "admin") {
        if (tSel) tSel.style.display = "";
        if (lockedChip) lockedChip.style.display = "none";
        if (adminAcctBtn) adminAcctBtn.style.display = "inline-flex";
        if (adminNavBtn) adminNavBtn.style.display = "";
        if (!STATE.teacher && auth.teacher && (!PORTAL || !PORTAL.teachers || PORTAL.teachers.indexOf(auth.teacher) >= 0)) {
          STATE.teacher = auth.teacher;
          try { localStorage.setItem("CMS_MIN_TEACHER", auth.teacher); } catch (_) {}
        }
      } else {
        // 일반 선생님: 본인 이름으로 완전 고정 (다른 선생님 선택 불가)
        STATE.teacher = auth.teacher;
        try { localStorage.setItem("CMS_MIN_TEACHER", auth.teacher); } catch (_) {}
        try { localStorage.removeItem("CMS_PORTAL_ADMIN_PIN"); } catch (_) {}
        try { sessionStorage.removeItem("CMS_PORTAL_ADMIN_PIN"); } catch (_) {}
        if (tSel) {
          tSel.value = auth.teacher;
          tSel.style.display = "none";
        }
        if (lockedChip) {
          lockedChip.innerHTML = window.cmsIc_("user", 13) + '<span>' + esc(auth.teacher) + ' ▾</span>';
          lockedChip.style.display = "inline-flex";
        }
        if (adminAcctBtn) adminAcctBtn.style.display = "none";
        if (adminNavBtn) adminNavBtn.style.display = "none";
      }

      syncTeacherUI();
      if (typeof syncQuickLaunchActiveUI === "function") syncQuickLaunchActiveUI();
      if (typeof syncGaTeacherDropdown_ === "function") syncGaTeacherDropdown_();
      if (typeof tcSyncAuthIdentity_ === "function") tcSyncAuthIdentity_();
      if (typeof window.cmsOnPortalAuthReady_ === "function") window.cmsOnPortalAuthReady_(auth);
    }

    function switchPortalLoginTab(mode) {
      PORTAL_LOGIN_MODE_ = (mode === "admin") ? "admin" : "teacher";
      const tTab = document.getElementById("portalLoginTabTeacher");
      const aTab = document.getElementById("portalLoginTabAdmin");
      const tField = document.getElementById("portalLoginTeacherField");
      const pinLbl = document.getElementById("portalLoginPinLabel");
      const pinInp = document.getElementById("portalLoginPinInp");
      const hintEl = document.getElementById("portalLoginHint");
      const errEl = document.getElementById("portalLoginErr");

      if (tTab) tTab.classList.toggle("active", PORTAL_LOGIN_MODE_ === "teacher");
      if (aTab) aTab.classList.toggle("active", PORTAL_LOGIN_MODE_ === "admin");
      if (tField) tField.style.display = PORTAL_LOGIN_MODE_ === "teacher" ? "flex" : "none";
      if (errEl) errEl.style.display = "none";

      if (PORTAL_LOGIN_MODE_ === "admin") {
        if (pinLbl) pinLbl.textContent = "관리자 비밀번호";
        if (pinInp) { pinInp.value = ""; pinInp.placeholder = "관리자 비밀번호 입력"; pinInp.focus(); }
        if (hintEl) hintEl.innerHTML = '<span class="cms-ic-in">' + window.cmsIc_("lock", 13) + '<span><strong>관리자 로그인</strong> 시 기존처럼 모든 선생님을 자유롭게 전환할 수 있으며, 포털 관리 · AI 승인 기능도 바로 활성화됩니다.</span></span>';
      } else {
        if (pinLbl) pinLbl.textContent = "비밀번호";
        if (pinInp) { pinInp.value = ""; pinInp.placeholder = "비밀번호 입력"; }
        if (hintEl) hintEl.innerHTML = '최초 로그인 비밀번호는 관리자에게 문의해 주세요.<br>로그인 후 상단 본인 이름 메뉴에서 개인 비밀번호로 언제든 변경할 수 있습니다.';
      }
    }

    function showPortalLoginErr_(msg) {
      const errEl = document.getElementById("portalLoginErr");
      if (!errEl) return;
      if (!msg) { errEl.style.display = "none"; return; }
      errEl.textContent = msg;
      errEl.style.display = "block";
    }

    function submitPortalLogin() {
      const sel = document.getElementById("portalLoginTeacherSel");
      const pinInp = document.getElementById("portalLoginPinInp");
      const btn = document.getElementById("portalLoginSubmitBtn");
      const teacherName = sel ? String(sel.value || "").trim() : "";
      const password = pinInp ? String(pinInp.value || "").trim() : "";

      if (PORTAL_LOGIN_MODE_ === "teacher" && !teacherName) {
        showPortalLoginErr_("먼저 로그인할 선생님을 선택해 주세요.");
        if (sel) sel.focus();
        return;
      }
      if (!password) {
        showPortalLoginErr_("비밀번호를 입력해 주세요.");
        if (pinInp) pinInp.focus();
        return;
      }

      showPortalLoginErr_("");
      if (btn) { btn.disabled = true; btn.textContent = "로그인 확인 중..."; }

      google.script.run
        .withSuccessHandler(function(res) {
          if (btn) { btn.disabled = false; btn.textContent = "로그인하고 포털 열기"; }
          if (!res || !res.success) {
            showPortalLoginErr_((res && res.message) || "로그인에 실패했습니다.");
            if (pinInp) { pinInp.focus(); pinInp.select(); }
            return;
          }
          const authObj = {
            role: res.role === "admin" ? "admin" : "teacher",
            teacher: String(res.teacherName || teacherName || "송예석"),
            loggedInAt: String(res.loggedInAt || ""),
            previewTicket: String(res.previewTicket || ""),
            previewTicketTs: res.previewTicket ? Date.now() : 0,
            extTeacherToken: String(res.extTeacherToken || ""),
            extTeacherTokenTs: res.extTeacherToken ? Date.now() : 0,
            v: 1
          };
          if (res.extTeacherToken) {
            EXT_TEACHER_TOKEN_MEM = {
              token: res.extTeacherToken,
              teacherName: authObj.teacher,
              role: authObj.role,
              ts: Date.now()
            };
          } else {
            EXT_TEACHER_TOKEN_MEM = null;
          }
          if (res.previewTicket) {
            PARENT_HUB_PREVIEW_TICKET_MEM = {
              ticket: res.previewTicket,
              teacherName: authObj.teacher,
              role: authObj.role,
              ts: Date.now()
            };
          } else {
            PARENT_HUB_PREVIEW_TICKET_MEM = null;
          }
          try { localStorage.setItem(PORTAL_AUTH_STORAGE_KEY_, JSON.stringify(authObj)); } catch (_) {}
          try { if (res.v2Token) localStorage.setItem("CMS_V2_TOKEN_V1", String(res.v2Token)); } catch (_) {}
          try { localStorage.setItem("CMS_MIN_TEACHER", authObj.teacher); } catch (_) {}
          try { localStorage.setItem("CMS_TC_AUTHOR_V1", authObj.teacher); } catch (_) {}

          // ★ 보안 강화: 관리자 비밀번호는 영구 localStorage에 절대 저장하지 않고 현재 탭 sessionStorage에만 유지
          try { localStorage.removeItem("CMS_PORTAL_ADMIN_PIN"); } catch (_) {}
          if (authObj.role === "admin") {
            const aPin = String(password || "");
            if (aPin) {
              try { sessionStorage.setItem("CMS_PORTAL_ADMIN_PIN", aPin); } catch (_) {}
            }
          } else {
            try { sessionStorage.removeItem("CMS_PORTAL_ADMIN_PIN"); } catch (_) {}
          }

          if (pinInp) pinInp.value = "";
          applyPortalAuthToUI_();
          if (window.__CMS_STANDALONE_V2__ && (!PORTAL || PORTAL._v2PreLoginStub)) {
            fetchData(false);
          } else if (PORTAL) {
            render();
          }
          if (window.__CMS_V2_DEFER_INIT_MODE__) {
            window.__CMS_V2_DEFER_INIT_MODE__ = false;
            if (typeof window.applyInitialPortalMode_ === "function") {
              setTimeout(function() { window.applyInitialPortalMode_(); }, 40);
            }
          }
          if (window.__CMS_STANDALONE_V2__) {
            cmsScheduleSmartIdlePrefetch_();
          }

          if (typeof toast === "function") {
            if (authObj.role === "admin") {
              toast("🔐 관리자로 로그인되었습니다 (모든 선생님 자유 선택 가능)");
            } else if (res.isDefaultPin) {
              toast("👋 " + authObj.teacher + " 선생님 환영합니다! 보안을 위해 상단 이름 메뉴에서 개인 비밀번호로 변경해 주세요.");
            } else {
              toast("👋 " + authObj.teacher + " 선생님 로그인 완료!");
            }
          }
        })
        .withFailureHandler(function(err) {
          if (btn) { btn.disabled = false; btn.textContent = "로그인하고 포털 열기"; }
          showPortalLoginErr_("통신 오류: " + (err && err.message ? err.message : String(err)));
        })
        .loginPortalAccount({
          mode: PORTAL_LOGIN_MODE_,
          teacherName: PORTAL_LOGIN_MODE_ === "admin" ? "송예석" : teacherName,
          password: password
        });
    }

    function closePortalAccountMenu_() {
      const m = document.getElementById("portalAcctMenu");
      if (m) m.classList.remove("open");
    }

    function togglePortalAccountMenu(ev) {
      if (ev) ev.stopPropagation();
      const menu = document.getElementById("portalAcctMenu");
      if (!menu) return;
      if (menu.classList.contains("open")) {
        menu.classList.remove("open");
        return;
      }
      const auth = getPortalAuthState();
      if (!auth.loggedIn) return;
      let html = '';
      if (auth.role === "admin") {
        html += '<div class="cms-ic-in" style="padding:7px 11px 6px; font-size:11.5px; font-weight:700; color:#1d4ed8; border-bottom:1px solid #e2e8f0; margin-bottom:3px; width:100%;">' + window.cmsIc_("lock", 13) + '<span>관리자 계정 로그인 중</span></div>' +
          '<button type="button" class="portal-acct-item cms-ic-in" onclick="closePortalAccountMenu_(); openPortalAdminAccountsModal();">' + window.cmsIc_("users", 13) + '<span>선생님 로그인 현황 · 비번 초기화</span></button>' +
          '<button type="button" class="portal-acct-item danger cms-ic-in" onclick="closePortalAccountMenu_(); portalLogoutNow();">' + window.cmsIc_("logout", 13) + '<span>로그아웃</span></button>';
      } else {
        html += '<div class="cms-ic-in" style="padding:7px 11px 6px; font-size:11.5px; font-weight:700; color:#475569; border-bottom:1px solid #e2e8f0; margin-bottom:3px; width:100%;">' + window.cmsIc_("user", 13) + '<span>' + esc(auth.teacher) + ' 선생님 로그인 중</span></div>' +
          '<button type="button" class="portal-acct-item cms-ic-in" onclick="closePortalAccountMenu_(); openPortalChangePinModal();">' + window.cmsIc_("key", 13) + '<span>비밀번호 변경</span></button>' +
          '<button type="button" class="portal-acct-item danger cms-ic-in" onclick="closePortalAccountMenu_(); portalLogoutNow();">' + window.cmsIc_("logout", 13) + '<span>로그아웃</span></button>';
      }
      menu.innerHTML = html;

      const anchor = (ev && ev.currentTarget) ? ev.currentTarget : document.getElementById("teacherBox");
      if (anchor && anchor.getBoundingClientRect) {
        const rect = anchor.getBoundingClientRect();
        const top = Math.min(window.innerHeight - 150, rect.bottom + 8);
        const left = Math.max(10, Math.min(window.innerWidth - 230, rect.right - 210));
        menu.style.top = top + "px";
        menu.style.left = left + "px";
      }
      menu.classList.add("open");
    }

    document.addEventListener("click", function() { closePortalAccountMenu_(); });

    function portalLogoutNow() {
      if (!confirm("로그아웃하고 로그인 화면으로 돌아갈까요?")) return;
      let prevV2Tok = "";
      try { prevV2Tok = localStorage.getItem("CMS_V2_TOKEN_V1") || ""; } catch (_) {}
      // ★ 보안: 로그아웃 즉시 브라우저 푸시 구독 해지 + 서버 D1 구독 삭제 (로그아웃 기기 푸시 0건 보장)
      try { if (typeof window.__CMS_PUSH_LOGOUT_CLEANUP__ === "function") window.__CMS_PUSH_LOGOUT_CLEANUP__(prevV2Tok); } catch (_) {}
      try { if (typeof window.cmsResetPushOnLogout_ === "function") window.cmsResetPushOnLogout_(); } catch (_) {}
      try { localStorage.removeItem(PORTAL_AUTH_STORAGE_KEY_); } catch (_) {}
      try { localStorage.removeItem("CMS_V2_TOKEN_V1"); } catch (_) {}
      try { localStorage.removeItem("CMS_PORTAL_ADMIN_PIN"); } catch (_) {}
      try { sessionStorage.removeItem("CMS_PORTAL_ADMIN_PIN"); } catch (_) {}
      try { sessionStorage.removeItem("CMS_CTC_MAP_SS_V1"); } catch (_) {}
      try { if (typeof window.__CMS_CLEAR_CONTACTS_CACHE__ === "function") window.__CMS_CLEAR_CONTACTS_CACHE__(); } catch (_) {}
      try { localStorage.removeItem("CMS_TC_AUTHOR_V1"); } catch (_) {}
      // ★ 공용 PC 보안 강화: 로그아웃 시 로컬 캐시된 학생·출결·내신·팀채팅 스냅샷 일괄 삭제
      try {
        const keepKeys = { CMS_MIN_THEME: 1, CMS_TEXT_SCALE_V1: 1, CMS_SIDEBAR_COLLAPSED_V1: 1, CMS_MIN_WK_LAYOUT: 1, CMS_SHEET_RENDER_MODE_V2: 1 };
        const toDel = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.indexOf("CMS_") === 0 && !keepKeys[k]) toDel.push(k);
        }
        toDel.forEach(function(k) { try { localStorage.removeItem(k); } catch (_) {} });
      } catch (_) {}
      PARENT_HUB_PREVIEW_TICKET_MEM = null;
      EXT_TEACHER_TOKEN_MEM = null;
      PENDING_PARENTHUB_TARGET_STU = null;
      switchPortalLoginTab("teacher");
      applyPortalAuthToUI_();
      if (typeof toast === "function") toast("로그아웃되었습니다. 공용 기기 캐시 데이터도 안전하게 정리되었습니다.");
    }

    function openPortalChangePinModal() {
      const m = document.getElementById("portalChangePinModal");
      if (!m) return;
      ["portalCurPinInp", "portalNewPinInp", "portalNewPinChkInp"].forEach(function(id) {
        const el = document.getElementById(id);
        if (el) el.value = "";
      });
      const err = document.getElementById("portalChangePinErr");
      if (err) err.style.display = "none";
      m.classList.add("open");
      setTimeout(function() {
        const cur = document.getElementById("portalCurPinInp");
        if (cur) cur.focus();
      }, 40);
    }

    function closePortalChangePinModal() {
      const m = document.getElementById("portalChangePinModal");
      if (m) m.classList.remove("open");
    }

    function submitPortalChangePin() {
      const auth = getPortalAuthState();
      if (!auth.loggedIn || !auth.teacher) return;
      const curPin = String((document.getElementById("portalCurPinInp") || {}).value || "").trim();
      const newPin = String((document.getElementById("portalNewPinInp") || {}).value || "").trim();
      const chkPin = String((document.getElementById("portalNewPinChkInp") || {}).value || "").trim();
      const errEl = document.getElementById("portalChangePinErr");
      const btn = document.getElementById("portalChangePinBtn");
      const showErr = function(msg) {
        if (!errEl) return;
        errEl.textContent = msg;
        errEl.style.display = msg ? "block" : "none";
      };

      if (!curPin) { showErr("현재 비밀번호를 입력해 주세요."); return; }
      if (newPin.length < 4) { showErr("새 비밀번호는 4자리 이상으로 입력해 주세요."); return; }
      if (newPin !== chkPin) { showErr("새 비밀번호 확인이 일치하지 않습니다."); return; }
      showErr("");
      if (btn) { btn.disabled = true; btn.textContent = "저장 중..."; }

      google.script.run
        .withSuccessHandler(function(res) {
          if (btn) { btn.disabled = false; btn.textContent = "비밀번호 저장"; }
          if (!res || !res.success) {
            showErr((res && res.message) || "비밀번호 변경 실패");
            return;
          }
          closePortalChangePinModal();
          if (typeof toast === "function") toast("✅ " + (res.message || "비밀번호가 변경되었습니다."));
        })
        .withFailureHandler(function(err) {
          if (btn) { btn.disabled = false; btn.textContent = "비밀번호 저장"; }
          showErr("통신 오류: " + (err && err.message ? err.message : String(err)));
        })
        .changeTeacherLoginPin({ teacherName: auth.teacher, currentPin: curPin, newPin: newPin });
    }

    function openPortalAdminAccountsModal() {
      const m = document.getElementById("portalAdminAcctsModal");
      const body = document.getElementById("portalAdminAcctsBody");
      if (!m || !body) return;
      const adminPin = (sessionStorage.getItem("CMS_PORTAL_ADMIN_PIN") || localStorage.getItem("CMS_PORTAL_ADMIN_PIN") || "").trim();
      body.innerHTML = '<div style="padding:26px; text-align:center; color:#64748b; font-size:12.5px; font-weight:700;">⏳ 선생님 로그인 현황을 불러오는 중...</div>';
      m.classList.add("open");

      google.script.run
        .withSuccessHandler(function(res) {
          if (!res || !res.success) {
            body.innerHTML = '<div style="padding:16px; color:#b91c1c; font-size:12.5px; font-weight:700;">⚠️ ' + esc((res && res.message) || "조회 실패") + '</div>';
            return;
          }
          const byName = {};
          (res.accounts || []).forEach(function(a) { if (a && a.teacherName) byName[a.teacherName] = a; });
          const names = (PORTAL && Array.isArray(PORTAL.teachers) ? PORTAL.teachers.slice() : []);
          Object.keys(byName).forEach(function(nm) { if (names.indexOf(nm) === -1) names.push(nm); });

          if (!names.length) {
            body.innerHTML = '<div style="padding:20px; text-align:center; color:#64748b;">등록된 선생님 목록이 없습니다.</div>';
            return;
          }
          let html = '<div style="display:flex; flex-direction:column; gap:7px;">';
          names.forEach(function(nm) {
            const info = byName[nm] || null;
            const lastStr = (info && info.lastLoginAt) ? info.lastLoginAt : "아직 미접속";
            const pinBadge = (!info || info.isDefaultPin)
              ? '<span style="font-size:10.5px; font-weight:800; padding:2px 7px; border-radius:999px; background:#fef3c7; color:#b45309;">초기비번(1111)</span>'
              : '<span style="font-size:10.5px; font-weight:800; padding:2px 7px; border-radius:999px; background:#dcfce7; color:#166534;">개인비번 설정됨</span>';
            html += '<div style="background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:9px 12px; display:flex; align-items:center; justify-content:space-between; gap:8px;">' +
              '<div style="display:flex; flex-direction:column; gap:2px;">' +
                '<div style="display:flex; align-items:center; gap:7px;"><strong style="font-size:13px;">' + esc(nm) + '</strong>' + pinBadge + '</div>' +
                '<span style="font-size:11px; color:#64748b;">최근 로그인: ' + esc(lastStr) + '</span>' +
              '</div>' +
              '<button type="button" class="pill-control" style="cursor:pointer; font-size:11.5px; font-weight:800; padding:0 10px; height:29px;" onclick="resetTeacherPinNow(\'' + esc(nm) + '\')">1111 초기화</button>' +
            '</div>';
          });
          html += '</div>';
          body.innerHTML = html;
        })
        .withFailureHandler(function(err) {
          body.innerHTML = '<div style="padding:16px; color:#b91c1c; font-size:12.5px;">오류: ' + esc(err && err.message ? err.message : String(err)) + '</div>';
        })
        .getTeacherAccountsForAdmin(adminPin);
    }

    function closePortalAdminAccountsModal() {
      const m = document.getElementById("portalAdminAcctsModal");
      if (m) m.classList.remove("open");
    }

    function resetTeacherPinNow(teacherName) {
      if (!confirm(teacherName + " 선생님의 로그인 비밀번호를 초기값(1111)으로 초기화할까요?")) return;
      const adminPin = (sessionStorage.getItem("CMS_PORTAL_ADMIN_PIN") || localStorage.getItem("CMS_PORTAL_ADMIN_PIN") || "").trim();
      google.script.run
        .withSuccessHandler(function(res) {
          if (!res || !res.success) {
            alert((res && res.message) || "초기화 실패");
            return;
          }
          if (typeof toast === "function") toast("✓ " + res.message);
          openPortalAdminAccountsModal();
        })
        .withFailureHandler(function(err) {
          alert("초기화 오류: " + (err && err.message ? err.message : String(err)));
        })
        .resetTeacherLoginPinByAdmin({ adminPin: adminPin, teacherName: teacherName });
    }

    // =========================================================================
    // 관리자 PC AI 브릿지 서버 글로벌 투명 라우터 (CMS_BRIDGE_RELAY v2.1)
    // - 관리자 PC가 켜져 있으면 포털의 모든 AI 브릿지 작업(서술형 AI 채점함 ·
    //   주간테스트 채점/출제/교재추출 · 내신 기출·예상문제)을 관리자 PC 서버로
    //   자동 라우팅하고, 관리자 PC 본인에서는 0ms 로컬 직결 + 서버 백그라운드 구동!
    // - GAS 3중 iframe 전 프레임에 경로(remote/local)를 동기화해 중복 실행/누락 0% 보장!
    // =========================================================================
    const CMS_BRIDGE_RELAY = {
      initialized: false,
      localExtConnected: false,
      localExtVersion: "",
      localIsHost: false,
      localHostId: "",
      localActiveRemote: 0,
      localLastPollAt: 0,
      localLastPollOk: false,
      localLastPollErr: "",
      localHasKey: false,
      remoteOnline: false,
      remoteHostId: "",
      remoteHostLabel: "관리자 PC",
      remoteVersion: "",
      remoteActiveCount: 0,
      remoteMaxConcurrency: 2,
      remoteQueueLen: 0,
      remoteLastSeenAgoSec: -1,
      recentServerJobs: [],
      routeMode: "none", // "local_host" | "remote" | "local" | "none"
      lastBroadcastRoute: "",
      activeRemoteJobs: {},
      lastFinishedRemote: null,
      seenRemoteReqIds: {},
      lastStatusFetchAt: 0,
      statusTimer: null,
      liveWinOpen: false,
      liveWinMinimized: false,
      liveWinPinnedByUser: false,
      liveWinAutoCloseTimer: null,
      liveWinTickTimer: null,
      liveWinPollTimer: null,
      prefModelTier: (function() {
        try {
          const v = String(localStorage.getItem("cms_ai_model_tier_v2") || "").toLowerCase();
          return (["hydrogen", "argon", "neon", "carbon", "auto"].indexOf(v) !== -1) ? v : "hydrogen";
        } catch (_) { return "hydrogen"; }
      })(),
      prefThinkingLevel: (function() {
        try {
          const v = String(localStorage.getItem("cms_ai_thinking_lvl_v2") || "").toLowerCase();
          return (["medium", "low", "high", "xhigh", "auto"].indexOf(v) !== -1) ? v : "medium";
        } catch (_) { return "medium"; }
      })()
    };
    window.CMS_BRIDGE_RELAY = CMS_BRIDGE_RELAY;

    window.cmsGetPreferredAiModelTier_ = function() {
      const v = String(CMS_BRIDGE_RELAY.prefModelTier || "hydrogen").toLowerCase();
      return (["hydrogen", "argon", "neon", "carbon", "auto"].indexOf(v) !== -1) ? v : "hydrogen";
    };

    window.cmsGetPreferredAiThinkingLevel_ = function() {
      const v = String(CMS_BRIDGE_RELAY.prefThinkingLevel || "medium").toLowerCase();
      return (["medium", "low", "high", "xhigh", "auto"].indexOf(v) !== -1) ? v : "medium";
    };

    function cmsBridgeModelBadge_(tier, think) {
      const mMap = { hydrogen: "하이드로젠", argon: "아르곤", neon: "네온", carbon: "카본", auto: "자동" };
      const tMap = { medium: "미디움", low: "로우", high: "하이", xhigh: "엑스트라", auto: "기본" };
      const m = mMap[String(tier || "hydrogen").toLowerCase()] || "하이드로젠";
      const t = tMap[String(think || "medium").toLowerCase()] || "미디움";
      return m + " · " + t;
    }

    window.cmsSetPreferredAiModel_ = function(nextTier, nextThink, skipChildSync) {
      const validM = ["hydrogen", "argon", "neon", "carbon", "auto"];
      const validT = ["medium", "low", "high", "xhigh", "auto"];
      if (nextTier !== undefined && nextTier !== null) {
        const tm = String(nextTier).toLowerCase();
        CMS_BRIDGE_RELAY.prefModelTier = validM.indexOf(tm) !== -1 ? tm : "hydrogen";
        try { localStorage.setItem("cms_ai_model_tier_v2", CMS_BRIDGE_RELAY.prefModelTier); } catch (_) {}
      }
      if (nextThink !== undefined && nextThink !== null) {
        const tt = String(nextThink).toLowerCase();
        CMS_BRIDGE_RELAY.prefThinkingLevel = validT.indexOf(tt) !== -1 ? tt : "medium";
        try { localStorage.setItem("cms_ai_thinking_lvl_v2", CMS_BRIDGE_RELAY.prefThinkingLevel); } catch (_) {}
      }
      if (!skipChildSync) {
        try {
          if (typeof WT_STATE !== "undefined" && WT_STATE) {
            WT_STATE.gemModelTier = CMS_BRIDGE_RELAY.prefModelTier;
            WT_STATE.gemThinkingLevel = CMS_BRIDGE_RELAY.prefThinkingLevel;
            if (CMS_BRIDGE_RELAY.prefModelTier !== "auto") WT_STATE.hwpxGemModelTier = CMS_BRIDGE_RELAY.prefModelTier;
            if (CMS_BRIDGE_RELAY.prefThinkingLevel !== "auto") WT_STATE.hwpxGemThinking = CMS_BRIDGE_RELAY.prefThinkingLevel;
            if (typeof renderWeeklyTestStudio === "function" && STATE && STATE.workspace === "weeklytest") {
              renderWeeklyTestStudio();
            }
          }
        } catch (_) {}
        try {
          if (typeof window.npSyncGlobalAiPref_ === "function") {
            window.npSyncGlobalAiPref_(CMS_BRIDGE_RELAY.prefModelTier, CMS_BRIDGE_RELAY.prefThinkingLevel);
          }
        } catch (_) {}
        if (typeof toast === "function") {
          toast("✓ AI 실행 엔진 변경: " + cmsBridgeModelBadge_(CMS_BRIDGE_RELAY.prefModelTier, CMS_BRIDGE_RELAY.prefThinkingLevel));
        }
      }
      cmsRenderBridgeRelayUi_();
    };

    function cmsBridgeModeLabel_(mode) {
      const m = String(mode || "").toLowerCase();
      if (!m) return "AI 분석";
      if (m === "ai_chat") return "AI 채팅";
      if (m.indexOf("remedial_grade") !== -1) return "약점극복 자동채점";
      if (m.indexOf("remedial") !== -1) return "약점극복 학습지";
      if (m.indexOf("twin") !== -1) return "쌍둥이 변형";
      if (m.indexOf("legacy_grade") !== -1) return "구양식 AI 채점";
      if (m.indexOf("grade") !== -1) return "서술형 AI 채점";
      if (m.indexOf("classify") !== -1 || m.indexOf("type") !== -1) return "문항 유형 분류";
      if (m.indexOf("hwpx") !== -1) return "HWPX 문서 변환";
      if (m.indexOf("reconstruct") !== -1) return "시험지 AI 복기";
      if (m.indexOf("scope") !== -1) return "시험범위·일정 추출";
      if (m.indexOf("naesin_") !== -1 || m.indexOf("prep") !== -1) return "내신 기출·예상 AI";
      if (m.indexOf("solve") !== -1 || m.indexOf("resolve") !== -1) return "풀이·정답 검산";
      if (m.indexOf("extract") !== -1 || m.indexOf("pdf") !== -1) return "교재·문항 추출";
      return m.slice(0, 18);
    }

    function cmsBridgeStageText_(status, stage, chars, queuePos) {
      const st = String(status || "").toUpperCase();
      const sg = String(stage || "").toLowerCase();
      if (st === "DONE" || sg === "done") return "완료" + (chars > 0 ? (" " + Number(chars).toLocaleString() + "자") : "");
      if (st === "ERROR" || sg === "error") return "오류";
      if (st === "CANCELED") return "취소됨";
      if (st === "PENDING" || sg === "queued") return queuePos > 1 ? ("대기 " + queuePos + "번") : "서버 대기열 접수";
      if (sg === "thinking") return "AI 추론 중" + (chars > 0 ? (" · " + Number(chars).toLocaleString() + "자") : "");
      if (sg === "streaming" || chars > 0) return "응답 작성 중 " + Number(chars || 0).toLocaleString() + "자";
      if (st === "CLAIMED" || sg === "launched" || sg === "injecting") return "Gemini 구동 중";
      return "처리 중";
    }

    function cmsBridgeFmtAgo_(sec) {
      const s = Math.max(0, Number(sec || 0));
      if (s < 5) return "방금";
      if (s < 60) return s + "초 전";
      const m = Math.floor(s / 60);
      return m + "분 전";
    }

    function cmsRenderBridgeServerJobsHtml_(maxItems) {
      const jobs = Array.isArray(CMS_BRIDGE_RELAY.recentServerJobs) ? CMS_BRIDGE_RELAY.recentServerJobs : [];
      if (!jobs.length) {
        return '<div class="cms-br-desc" style="padding:4px 2px;">최근 15분 내 처리·대기 중인 원격 AI 작업이 없습니다.</div>';
      }
      return jobs.slice(0, maxItems || 5).map(function(j) {
        const st = String(j.status || "").toUpperCase();
        const isAct = (st === "PENDING" || st === "CLAIMED" || st === "RUNNING");
        const isErr = (st === "ERROR");
        const dotCls = isAct
          ? (st === "PENDING" ? " is-amber" : " is-blue")
          : (isErr ? " is-err" : " is-done");
        const modeLbl = cmsBridgeModeLabel_(j.mode);
        const engShort = j.modelTier ? (" · " + cmsBridgeModelBadge_(j.modelTier, j.thinkingLevel).replace(/^[^가-힣A-Za-z0-9]+/, "")) : "";
        const stTxt = cmsBridgeStageText_(st, j.stage, j.chars, j.queuePos);
        const rightTxt = isAct
          ? (Math.max(1, Number(j.elapsedSec || 0)) + "초")
          : cmsBridgeFmtAgo_(j.agoSec);
        return '<div class="cms-br-job-row' + (isAct ? ' is-active' : (isErr ? ' is-err' : '')) + '">' +
          '<div style="display:flex; align-items:center; gap:6px; min-width:0; flex:1;">' +
            '<span class="cms-br-pulse-dot' + dotCls + '" style="width:6.5px; height:6.5px;"></span>' +
            '<span style="font-weight:800; color:var(--text-1); flex-shrink:0;">' + esc(j.requester || "선생님") + '</span>' +
            '<span style="color:var(--text-3); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="' + esc(modeLbl + engShort) + '">' + esc(modeLbl + engShort) + '</span>' +
          '</div>' +
          '<div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">' +
            '<span style="font-weight:750; font-size:10.5px; color:' + (isAct ? 'var(--blue)' : (isErr ? 'var(--red)' : 'var(--text-2)')) + ';">' + esc(stTxt) + '</span>' +
            '<span style="font-size:10px; color:var(--text-3);">' + esc(rightTxt) + '</span>' +
          '</div>' +
        '</div>';
      }).join("");
    }

    function cmsEnsureBridgeLiveTimers_() {
      const wrap = document.getElementById("cmsBridgePopWrap");
      const popOpen = Boolean(wrap && wrap.classList && wrap.classList.contains("open"));
      const winOpen = Boolean(CMS_BRIDGE_RELAY.liveWinOpen);
      const hasMyRemote = Object.keys(CMS_BRIDGE_RELAY.activeRemoteJobs || {}).length > 0;

      if (winOpen && hasMyRemote) {
        if (!CMS_BRIDGE_RELAY.liveWinTickTimer) {
          CMS_BRIDGE_RELAY.liveWinTickTimer = setInterval(function() {
            if (!CMS_BRIDGE_RELAY.liveWinOpen || Object.keys(CMS_BRIDGE_RELAY.activeRemoteJobs || {}).length === 0) {
              clearInterval(CMS_BRIDGE_RELAY.liveWinTickTimer);
              CMS_BRIDGE_RELAY.liveWinTickTimer = null;
              return;
            }
            cmsRenderBridgeLiveWin_();
          }, 1000);
        }
      } else if (CMS_BRIDGE_RELAY.liveWinTickTimer) {
        clearInterval(CMS_BRIDGE_RELAY.liveWinTickTimer);
        CMS_BRIDGE_RELAY.liveWinTickTimer = null;
      }

      if (winOpen || popOpen) {
        if (!CMS_BRIDGE_RELAY.liveWinPollTimer) {
          CMS_BRIDGE_RELAY.liveWinPollTimer = setInterval(function() {
            const w2 = document.getElementById("cmsBridgePopWrap");
            const p2 = Boolean(w2 && w2.classList && w2.classList.contains("open"));
            if (!CMS_BRIDGE_RELAY.liveWinOpen && !p2) {
              clearInterval(CMS_BRIDGE_RELAY.liveWinPollTimer);
              CMS_BRIDGE_RELAY.liveWinPollTimer = null;
              return;
            }
            if (document.hidden) return;
            cmsRefreshBridgeRelayStatus_(false, false);
          }, 4500);
        }
      } else if (CMS_BRIDGE_RELAY.liveWinPollTimer) {
        clearInterval(CMS_BRIDGE_RELAY.liveWinPollTimer);
        CMS_BRIDGE_RELAY.liveWinPollTimer = null;
      }
    }

    function cmsOpenBridgeLiveWin_(pinnedByUser) {
      if (CMS_BRIDGE_RELAY.liveWinAutoCloseTimer) {
        clearTimeout(CMS_BRIDGE_RELAY.liveWinAutoCloseTimer);
        CMS_BRIDGE_RELAY.liveWinAutoCloseTimer = null;
      }
      if (jobMode !== "ai_chat") {
        CMS_BRIDGE_RELAY.liveWinOpen = true;
        CMS_BRIDGE_RELAY.liveWinMinimized = false;
      }
      if (pinnedByUser) {
        CMS_BRIDGE_RELAY.liveWinPinnedByUser = true;
        const bp = document.getElementById("cmsBridgePopWrap");
        if (bp && bp.classList) bp.classList.remove("open");
      }
      cmsRenderBridgeLiveWin_();
      cmsEnsureBridgeLiveTimers_();
      cmsRefreshBridgeRelayStatus_(false, false);
    }

    function cmsToggleBridgeLiveWinMini_(ev) {
      if (ev) ev.stopPropagation();
      CMS_BRIDGE_RELAY.liveWinMinimized = !CMS_BRIDGE_RELAY.liveWinMinimized;
      cmsRenderBridgeLiveWin_();
    }

    function cmsCloseBridgeLiveWin_(ev) {
      if (ev) ev.stopPropagation();
      if (CMS_BRIDGE_RELAY.liveWinAutoCloseTimer) {
        clearTimeout(CMS_BRIDGE_RELAY.liveWinAutoCloseTimer);
        CMS_BRIDGE_RELAY.liveWinAutoCloseTimer = null;
      }
      CMS_BRIDGE_RELAY.liveWinOpen = false;
      CMS_BRIDGE_RELAY.liveWinMinimized = false;
      CMS_BRIDGE_RELAY.liveWinPinnedByUser = false;
      cmsRenderBridgeLiveWin_();
      cmsEnsureBridgeLiveTimers_();
    }

    function cmsScheduleLiveWinAutoClose_() {
      if (CMS_BRIDGE_RELAY.liveWinAutoCloseTimer) clearTimeout(CMS_BRIDGE_RELAY.liveWinAutoCloseTimer);
      if (CMS_BRIDGE_RELAY.liveWinPinnedByUser) return;
      if (Object.keys(CMS_BRIDGE_RELAY.activeRemoteJobs || {}).length > 0) return;
      CMS_BRIDGE_RELAY.liveWinAutoCloseTimer = setTimeout(function() {
        CMS_BRIDGE_RELAY.liveWinAutoCloseTimer = null;
        if (!CMS_BRIDGE_RELAY.liveWinPinnedByUser && Object.keys(CMS_BRIDGE_RELAY.activeRemoteJobs || {}).length === 0) {
          CMS_BRIDGE_RELAY.liveWinOpen = false;
          cmsRenderBridgeLiveWin_();
          cmsEnsureBridgeLiveTimers_();
        }
      }, 7500);
    }

    function cmsRenderBridgeLiveWin_() {
      const el = document.getElementById("cmsBridgeLiveWin");
      if (!el) return;
      if (!CMS_BRIDGE_RELAY.liveWinOpen) {
        el.classList.remove("open", "is-mini");
        return;
      }
      el.classList.add("open");
      const activeIds = Object.keys(CMS_BRIDGE_RELAY.activeRemoteJobs || {});
      const curJob = activeIds.length ? CMS_BRIDGE_RELAY.activeRemoteJobs[activeIds[activeIds.length - 1]] : null;
      const finJob = !curJob ? CMS_BRIDGE_RELAY.lastFinishedRemote : null;
      const hostLbl = CMS_BRIDGE_RELAY.remoteHostLabel || "관리자 PC";
      const srvJobs = Array.isArray(CMS_BRIDGE_RELAY.recentServerJobs) ? CMS_BRIDGE_RELAY.recentServerJobs : [];
      const srvActiveCnt = srvJobs.filter(function(j) {
        return j.status === "PENDING" || j.status === "CLAIMED" || j.status === "RUNNING";
      }).length;

      // 최소화(1줄 컴팩트 미니 알약) 모드
      if (CMS_BRIDGE_RELAY.liveWinMinimized) {
        el.classList.add("is-mini");
        let miniDot = "is-done";
        let miniTxt = "AI 서버 대기 중";
        if (curJob) {
          const sec = Math.max(1, Math.round((Date.now() - curJob.startedAt) / 1000));
          miniDot = curJob.status === "PENDING" ? "is-amber" : "is-blue";
          miniTxt = cmsBridgeModeLabel_(curJob.mode) + " · " + cmsBridgeStageText_(curJob.status, curJob.stage, curJob.chars, curJob.queuePos) + " (" + sec + "초)";
        } else if (finJob) {
          miniDot = finJob.status === "ERROR" ? "is-err" : "is-done";
          miniTxt = (finJob.status === "ERROR" ? "AI 작업 오류" : ("AI 완료 " + Number(finJob.chars || 0).toLocaleString() + "자"));
        } else if (srvActiveCnt > 0) {
          miniDot = "is-blue";
          miniTxt = "AI 서버 " + srvActiveCnt + "건 실시간 처리 중";
        }
        el.innerHTML =
          '<div class="cms-br-live-hd" onclick="cmsToggleBridgeLiveWinMini_(event)">' +
            '<div class="cms-br-live-title">' +
              '<span class="cms-br-pulse-dot ' + miniDot + '"></span>' +
              '<span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:250px;">' + esc(miniTxt) + '</span>' +
            '</div>' +
            '<div style="display:flex; align-items:center; gap:4px;">' +
              '<button type="button" class="cms-br-live-icobtn" title="펼치기" onclick="cmsToggleBridgeLiveWinMini_(event)">▼</button>' +
              '<button type="button" class="cms-br-live-icobtn" title="닫기" onclick="cmsCloseBridgeLiveWin_(event)">✕</button>' +
            '</div>' +
          '</div>';
        return;
      }

      el.classList.remove("is-mini");
      let hdDot = CMS_BRIDGE_RELAY.remoteOnline || CMS_BRIDGE_RELAY.routeMode === "local_host" ? "is-done" : "is-err";
      let hdTitle = "AI 서버 실시간 작업 현황";
      let hdBadge = "";
      if (curJob) {
        const liveSec = Math.max(1, Math.round((Date.now() - curJob.startedAt) / 1000));
        hdDot = curJob.status === "PENDING" ? "is-amber" : "is-blue";
        hdTitle = hostLbl + " AI 작동 중";
        hdBadge = '<span class="cms-br-badge blue">' + liveSec + '초 경과</span>';
      } else if (finJob) {
        hdDot = finJob.status === "ERROR" ? "is-err" : "is-done";
        hdTitle = finJob.status === "ERROR" ? "AI 서버 작업 중단" : "AI 서버 응답 완료";
        hdBadge = '<span class="cms-br-badge' + (finJob.status === "ERROR" ? '' : ' ok') + '">' + (finJob.elapsedSec || 1) + '초</span>';
      } else if (srvActiveCnt > 0) {
        hdDot = "is-blue";
        hdTitle = hostLbl + " AI 서버 " + srvActiveCnt + "건 가동 중";
        hdBadge = '<span class="cms-br-badge ok">실시간</span>';
      } else if (CMS_BRIDGE_RELAY.remoteOnline || CMS_BRIDGE_RELAY.routeMode === "local_host") {
        hdBadge = '<span class="cms-br-badge ok">온라인</span>';
      } else {
        hdBadge = '<span class="cms-br-badge">오프라인</span>';
      }

      let bodyHtml = "";

      // (0) 로컬 주간테스트 폴더 자동채점이 실행 중이면 AI 서버 현황창에서도 즉시 노출!
      if (typeof CMS_WT_AUTO_MON !== "undefined" && CMS_WT_AUTO_MON && CMS_WT_AUTO_MON.activeJob) {
        const aj = CMS_WT_AUTO_MON.activeJob;
        const aSec = aj.claimedAt ? Math.max(1, Math.round((Date.now() - aj.claimedAt) / 1000)) : 0;
        const aPct = Number(aj.pct || 12);
        bodyHtml +=
          '<div style="padding:8px 10px; border-radius:9px; background:var(--blue-soft); border:1px solid var(--blue-border); display:flex; flex-direction:column; gap:5px; margin-bottom:4px;">' +
            '<div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">' +
              '<span style="font-size:11.5px; font-weight:700; color:#1d4ed8; display:inline-flex; align-items:center; gap:6px;"><span class="cms-br-pulse-dot is-blue"></span>' + window.cmsIc_("folder", 13) + '<span>주간테스트 자동채점 중 (' + aPct + '%)</span></span>' +
              '<button type="button" class="cms-br-btn" style="height:22px; padding:0 8px; font-size:10.5px;" onclick="cmsOpenWtAutoLiveWin_()">상세 현황 →</button>' +
            '</div>' +
            '<div style="font-size:11px; color:var(--text-1); font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">' + esc(aj.fileName || "") + ' · ' + esc(aj.stageText || "진행 중...") + ' (' + aSec + '초)</div>' +
            '<div class="cms-wtauto-prog"><div class="cms-wtauto-prog-fill" style="width:' + aPct + '%;"></div></div>' +
          '</div>';
      }

      // (1) 내가 실행 중인 원격 AI 작업 상세 스트림 모니터
      if (curJob) {
        const st = String(curJob.status || "PENDING").toUpperCase();
        const sg = String(curJob.stage || "").toLowerCase();
        const chars = Number(curJob.chars || 0);
        const stepIdx = (sg === "streaming" || sg === "thinking" || chars > 0)
          ? 2
          : ((st === "CLAIMED" || st === "RUNNING" || sg === "injecting") ? 1 : 0);
        const steps = ["1. 서버 접수", "2. Gemini 구동", "3. 추론·작성", "4. 완료"];
        const stepsHtml = '<div class="cms-br-steps">' + steps.map(function(lbl, idx) {
          const cls = idx < stepIdx ? " is-done" : (idx === stepIdx ? " is-cur" : "");
          return '<div class="cms-br-step' + cls + '">' + esc(lbl) + '</div>';
        }).join("") + '</div>';

        const pollAgo = curJob.lastTickAt ? Math.max(0, Math.round((Date.now() - curJob.lastTickAt) / 1000)) : 0;
        bodyHtml +=
          '<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">' +
            '<div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; font-size:12px; font-weight:800; color:var(--text-1);">' +
              '<span>' + esc(cmsBridgeModeLabel_(curJob.mode)) + '</span>' +
              '<span class="cms-br-badge">' + esc(cmsBridgeModelBadge_(curJob.modelTier, curJob.thinkingLevel)) + '</span>' +
              (activeIds.length > 1 ? (' <span class="cms-br-badge blue">+' + (activeIds.length - 1) + '건</span>') : '') +
            '</div>' +
            '<span style="font-size:11px; font-weight:750; color:var(--blue);">' +
              esc(cmsBridgeStageText_(st, sg, chars, curJob.queuePos)) +
            '</span>' +
          '</div>' +
          stepsHtml +
          '<div class="cms-br-desc" style="color:var(--text-2); background:var(--blue-soft); border:1px solid var(--blue-border); border-radius:8px; padding:7px 9px;">' +
            esc(curJob.message || (hostLbl + " AI 서버에서 처리 중입니다...")) +
            (curJob.stallSec >= 15 ? (' <span style="color:#b45309; font-weight:700;">(고난도 분석 ' + curJob.stallSec + '초째)</span>') : '') +
          '</div>';

        if (curJob.thoughtText) {
          bodyHtml +=
            '<div class="cms-br-stream-card">' +
              '<div class="cms-br-stream-lbl"><span class="cms-ic-in">' + window.cmsIc_("spark", 12) + '<span>AI 실시간 추론 과정</span></span><span>' + (pollAgo <= 3 ? '수신 중' : (pollAgo + '초 전 갱신')) + '</span></div>' +
              '<div class="cms-br-stream-txt" data-br-autoscroll="1">' + esc(curJob.thoughtText) + '</div>' +
            '</div>';
        }
        if (curJob.preview) {
          bodyHtml +=
            '<div class="cms-br-stream-card">' +
              '<div class="cms-br-stream-lbl"><span class="cms-ic-in">' + window.cmsIc_("edit", 12) + '<span>실시간 응답 미리보기</span></span><strong style="color:var(--blue);">' + chars.toLocaleString() + '자 생성됨</strong></div>' +
              '<div class="cms-br-stream-txt" data-br-autoscroll="1">' + esc(curJob.preview) + '</div>' +
            '</div>';
        } else if (!curJob.thoughtText) {
          bodyHtml +=
            '<div class="cms-br-stream-card">' +
              '<div class="cms-br-stream-lbl"><span class="cms-ic-in">' + window.cmsIc_("signal", 12) + '<span>서버 실시간 신호</span></span><span>' + (pollAgo <= 3 ? '연결 정상' : (pollAgo + '초 전 확인')) + '</span></div>' +
              '<div class="cms-br-desc">' +
                (st === "PENDING"
                  ? "관리자 PC 서버가 작업을 수령할 차례를 기다리는 중입니다. 순서가 되면 자동으로 Gemini가 실행됩니다."
                  : "관리자 PC 백그라운드 Gemini 창에서 문제를 읽고 답변 생성을 시작하고 있습니다. 글자가 생성되면 이 창에 실시간으로 표시됩니다.") +
              '</div>' +
            '</div>';
        }
      } else if (finJob) {
        const isErr = finJob.status === "ERROR";
        const steps = ["1. 서버 접수", "2. Gemini 구동", "3. 추론·작성", isErr ? "4. 중단" : "4. 완료"];
        bodyHtml +=
          '<div class="cms-br-steps">' + steps.map(function(lbl, idx) {
            const cls = isErr ? (idx === 3 ? " is-err" : " is-done") : " is-done";
            return '<div class="cms-br-step' + cls + '">' + esc(lbl) + '</div>';
          }).join("") + '</div>' +
          '<div class="cms-br-desc" style="padding:8px 10px; border-radius:8px; border:1px solid ' + (isErr ? 'rgba(225,29,72,0.3)' : 'rgba(16,185,129,0.35)') + '; background:' + (isErr ? 'var(--red-soft)' : 'rgba(16,185,129,0.08)') + '; color:' + (isErr ? 'var(--red)' : '#047857') + '; font-weight:600;">' +
            '<span class="cms-ic-in">' + window.cmsIc_(isErr ? "alert" : "check", 14) + '<span>' + esc(finJob.message || (isErr ? "AI 작업 중 오류가 발생했습니다." : (cmsBridgeModeLabel_(finJob.mode) + " 완료 (" + Number(finJob.chars || 0).toLocaleString() + "자 · " + (finJob.elapsedSec || 1) + "초)"))) + '</span></span>' +
          '</div>';
      }

      // (2) 서버 전체 실시간 작업 현황 (관리자·타 선생님 모두 확인 가능)
      const actCnt = CMS_BRIDGE_RELAY.routeMode === "local_host"
        ? CMS_BRIDGE_RELAY.localActiveRemote
        : CMS_BRIDGE_RELAY.remoteActiveCount;
      const maxC = CMS_BRIDGE_RELAY.remoteMaxConcurrency || 2;
      const qLen = CMS_BRIDGE_RELAY.remoteQueueLen || 0;
      bodyHtml +=
        '<div class="cms-br-jobs-box" style="' + ((!curJob && !finJob) ? 'border-top:none; padding-top:0;' : '') + '">' +
          '<div class="cms-br-jobs-hd">' +
            '<span class="cms-ic-in">' + window.cmsIc_("monitor", 13) + '<span>' + esc(hostLbl) + ' 전체 처리 현황 (' + actCnt + '/' + maxC + (qLen > 0 ? (' · 대기 ' + qLen) : '') + ')</span></span>' +
            '<button type="button" style="border:none; background:none; color:var(--blue); font-size:10.5px; font-weight:700; cursor:pointer; padding:0;" onclick="cmsRefreshBridgeRelayStatus_(false, false)">새로고침</button>' +
          '</div>' +
          cmsRenderBridgeServerJobsHtml_(6) +
        '</div>';

      const footLeft = curJob
        ? ('<span>관리자 PC에서 자동 처리 중</span>')
        : ('<span>4초마다 자동 갱신</span>');
      const footRight = curJob
        ? ('<button type="button" class="cms-br-btn danger" style="flex:none; height:26px; font-size:11px; padding:0 10px;" onclick="cmsCancelRemoteBridgeJob_(\'' + esc(curJob.reqId) + '\')">작업 중단</button>')
        : (CMS_BRIDGE_RELAY.routeMode === "local_host"
          ? '<button type="button" class="cms-br-btn" style="flex:none; height:26px; font-size:11px; padding:0 10px;" onclick="cmsOpenRemoteHostWindow_()">크롬 Gemini 창 열기</button>'
          : '<button type="button" class="cms-br-btn" style="flex:none; height:26px; font-size:11px; padding:0 10px;" onclick="cmsCloseBridgeLiveWin_(event)">닫기</button>');

      el.innerHTML =
        '<div class="cms-br-live-hd">' +
          '<div class="cms-br-live-title">' +
            '<span class="cms-br-pulse-dot ' + hdDot + '"></span>' +
            '<span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">' + esc(hdTitle) + '</span>' +
            hdBadge +
          '</div>' +
          '<div style="display:flex; align-items:center; gap:4px;">' +
            '<button type="button" class="cms-br-live-icobtn" title="최소화" onclick="cmsToggleBridgeLiveWinMini_(event)">—</button>' +
            '<button type="button" class="cms-br-live-icobtn" title="닫기" onclick="cmsCloseBridgeLiveWin_(event)">✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="cms-br-live-body">' + bodyHtml + '</div>' +
        '<div class="cms-br-live-foot">' + footLeft + footRight + '</div>';

      // 실시간 프리뷰 박스 자동 하단 스크롤
      const scrollBoxes = el.querySelectorAll("[data-br-autoscroll='1']");
      for (let i = 0; i < scrollBoxes.length; i++) {
        scrollBoxes[i].scrollTop = scrollBoxes[i].scrollHeight;
      }
    }

    function cmsPostToBridgeExt_(msg) {
      const safeOrigin = (typeof window !== "undefined" && window.location && window.location.origin && window.location.origin !== "null")
        ? window.location.origin
        : "*";
      try { window.postMessage(msg, safeOrigin); } catch (_) {}
      // ★ 보안 강화(P0-8): hostKey가 포함된 호스트 설정 메시지는 절대 상위 외부 프레임(parent/top)으로 브로드캐스트하지 않음
      if (msg && (msg.type === "CMS_BRIDGE_HOST_CONFIG" || msg.hostKey)) return;
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(msg, "*");
        }
      } catch (_) {}
      try {
        if (window.top && window.top !== window && window.top !== window.parent) {
          window.top.postMessage(msg, "*");
        }
      } catch (_) {}
    }

    function cmsEmitBridgeExtEvent_(payload) {
      const msg = Object.assign({ source: "CMS_GEMINI_BRIDGE_EXT" }, payload || {});
      try { window.postMessage(msg, "*"); } catch (_) {}
    }

    function cmsIsLocalExtV2Plus_() {
      if (!CMS_BRIDGE_RELAY.localExtConnected) return false;
      const major = parseFloat(String(CMS_BRIDGE_RELAY.localExtVersion || "0"));
      return isFinite(major) && major >= 2.0;
    }

    function cmsIsLocalExtLatest_() {
      if (!CMS_BRIDGE_RELAY.localExtConnected) return false;
      const parts = String(CMS_BRIDGE_RELAY.localExtVersion || "0.0.0").split(".").map(function(n) { return parseInt(n, 10) || 0; });
      const major = parts[0] || 0, minor = parts[1] || 0, patch = parts[2] || 0;
      if (major > 2) return true;
      if (major < 2) return false;
      if (minor > 1) return true;
      if (minor < 1) return false;
      return patch >= 1;
    }

    function cmsGetSavedLocalHostId_() {
      try {
        return String(localStorage.getItem("CMS_BRIDGE_LOCAL_HOST_ID_V1") || "").trim();
      } catch (_) {
        return "";
      }
    }

    function cmsRecomputeBridgeRoute_(forceSyncRoute) {
      const prevMode = CMS_BRIDGE_RELAY.routeMode;
      const root = document.documentElement;
      const savedLocalHid = cmsGetSavedLocalHostId_();
      const matchedSelfHost = Boolean(
        CMS_BRIDGE_RELAY.localExtConnected &&
        CMS_BRIDGE_RELAY.remoteOnline &&
        CMS_BRIDGE_RELAY.remoteHostId &&
        ((CMS_BRIDGE_RELAY.localHostId && CMS_BRIDGE_RELAY.localHostId === CMS_BRIDGE_RELAY.remoteHostId) ||
          (savedLocalHid && savedLocalHid === CMS_BRIDGE_RELAY.remoteHostId))
      );

      let nextMode = "none";
      if (CMS_BRIDGE_RELAY.localIsHost || matchedSelfHost) {
        nextMode = "local_host";
      } else if (CMS_BRIDGE_RELAY.remoteOnline) {
        // 다른 PC에 구버전(v1.6.x) 확장이 깔려 있으면 중복 실행 방지를 위해 로컬 유지,
        // 미설치 기기(폰·태블릿·PC) 및 v2.0+ 확장 설치 기기는 무조건 관리자 PC 서버 우선!
        if (CMS_BRIDGE_RELAY.localExtConnected && !cmsIsLocalExtV2Plus_()) {
          nextMode = "local";
        } else {
          nextMode = "remote";
        }
      } else if (CMS_BRIDGE_RELAY.localExtConnected) {
        nextMode = "local";
      }

      CMS_BRIDGE_RELAY.routeMode = nextMode;

      if (root) {
        if (nextMode === "remote") {
          root.setAttribute("data-cms-bridge-route", "remote");
          root.setAttribute("data-cms-gemini-ext", "REMOTE_HOST_" + (CMS_BRIDGE_RELAY.remoteVersion || "2.1.0"));
        } else if (nextMode === "local_host" || nextMode === "local") {
          root.setAttribute("data-cms-bridge-route", "local");
          if (CMS_BRIDGE_RELAY.localExtVersion) {
            root.setAttribute("data-cms-gemini-ext", CMS_BRIDGE_RELAY.localExtVersion);
          }
        } else {
          root.setAttribute("data-cms-bridge-route", "none");
          const curExt = root.getAttribute("data-cms-gemini-ext") || "";
          if (curExt.indexOf("REMOTE_HOST_") === 0) {
            root.removeAttribute("data-cms-gemini-ext");
          }
        }
      }

      // 전 GAS 프레임 + Service Worker 에 현재 라우팅 모드를 즉시 동기화 (중복 실행 원천 차단!)
      if (forceSyncRoute || nextMode !== CMS_BRIDGE_RELAY.lastBroadcastRoute) {
        CMS_BRIDGE_RELAY.lastBroadcastRoute = nextMode;
        cmsPostToBridgeExt_({
          source: "CMS_PORTAL_WEBAPP",
          type: "CMS_BRIDGE_SET_TAB_ROUTE",
          route: nextMode
        });
      }

      if (nextMode === "remote" && prevMode !== "remote") {
        cmsEmitBridgeExtEvent_({
          type: "CMS_GEM_EXT_READY",
          version: "REMOTE_HOST_" + (CMS_BRIDGE_RELAY.remoteVersion || "2.1.0"),
          remoteHost: true,
          hostLabel: CMS_BRIDGE_RELAY.remoteHostLabel || "관리자 PC"
        });
      } else if ((nextMode === "local" || nextMode === "local_host") && prevMode === "none") {
        cmsEmitBridgeExtEvent_({
          type: "CMS_GEM_EXT_READY",
          version: CMS_BRIDGE_RELAY.localExtVersion || "2.1.0",
          localExt: true,
          synthetic: true,
          isHostEnabled: nextMode === "local_host",
          hostId: CMS_BRIDGE_RELAY.localHostId || ""
        });
      }
      cmsRenderBridgeRelayUi_();
    }

    function cmsRenderBridgeRelayUi_() {
      const pill = document.getElementById("cmsBridgePillBtn");
      const txt = document.getElementById("cmsBridgePillTxt");
      if (pill && txt) {
        pill.classList.remove("is-online", "is-remote");
        const m = CMS_BRIDGE_RELAY.routeMode;
        const activeRem = Object.keys(CMS_BRIDGE_RELAY.activeRemoteJobs).length;
        if (m === "local_host") {
          pill.classList.add("is-online");
          txt.textContent = CMS_BRIDGE_RELAY.localActiveRemote > 0
            ? ("AI 서버 " + CMS_BRIDGE_RELAY.localActiveRemote + "건 처리중")
            : "AI 서버 (이 PC)";
          pill.title = "이 PC가 학원 공용 AI 브릿지 서버로 가동 중입니다";
        } else if (m === "remote") {
          pill.classList.add("is-remote");
          if (activeRem > 0) {
            const ids = Object.keys(CMS_BRIDGE_RELAY.activeRemoteJobs);
            const lastJ = CMS_BRIDGE_RELAY.activeRemoteJobs[ids[ids.length - 1]];
            const ch = lastJ && Number(lastJ.chars || 0);
            txt.textContent = ch > 0 ? ("AI 실행중 · " + ch.toLocaleString() + "자") : "AI 서버 실행중";
          } else if (CMS_BRIDGE_RELAY.remoteActiveCount > 0) {
            txt.textContent = "AI 서버 가동 (" + CMS_BRIDGE_RELAY.remoteActiveCount + "건)";
          } else {
            txt.textContent = "AI 서버 연결";
          }
          pill.title = (CMS_BRIDGE_RELAY.remoteHostLabel || "관리자 PC") + " AI 서버 자동 연결됨 — 클릭해 실시간 작업 현황 확인";
        } else if (m === "local") {
          pill.classList.add("is-online");
          txt.textContent = "로컬 브릿지";
          pill.title = "로컬 크롬 확장 브릿지 연결됨 (관리자 PC 오프라인 시 자동 폴백)";
        } else {
          txt.textContent = "AI 대기";
          pill.title = "관리자 PC AI 서버 오프라인 · 클릭해 상태 확인";
        }
      }
      const wrap = document.getElementById("cmsBridgePopWrap");
      if (wrap && wrap.classList && wrap.classList.contains("open")) {
        cmsRenderBridgePopoverBody_();
      }
      if (CMS_BRIDGE_RELAY.liveWinOpen) {
        cmsRenderBridgeLiveWin_();
      }
    }

    function cmsRenderBridgePopoverBody_() {
      const menu = document.getElementById("cmsBridgePopMenu");
      if (!menu) return;
      const m = CMS_BRIDGE_RELAY.routeMode;
      const auth = typeof getPortalAuthState === "function" ? getPortalAuthState() : { loggedIn: false, role: "" };
      const isAdminRole = Boolean(auth && auth.loggedIn && auth.role === "admin");
      const label = CMS_BRIDGE_RELAY.remoteHostLabel || "관리자 PC";

      let badgeHtml = '<span class="cms-br-badge">오프라인</span>';
      let descHtml = "현재 연결된 AI 서버가 없습니다. 관리자 PC가 켜지면 자동으로 연결됩니다.";
      if (m === "local_host") {
        badgeHtml = '<span class="cms-br-badge ok">서버 가동 중</span>';
        descHtml = "이 PC가 학원 공용 AI 브릿지 서버로 작동 중입니다. 포털을 닫아도 크롬이 켜져 있으면 다른 기기의 서술형 채점·출제·기출 작업을 백그라운드에서 자동 처리합니다.";
      } else if (m === "remote") {
        badgeHtml = '<span class="cms-br-badge blue">원격 자동 연결</span>';
        descHtml = "<strong>" + esc(label) + "</strong> AI 서버가 온라인입니다. 이 기기의 모든 브릿지 AI 작업(서술형 채점·주간테스트·내신기출)이 자동으로 관리자 PC에서 처리됩니다.";
      } else if (m === "local") {
        badgeHtml = '<span class="cms-br-badge ok">로컬 연결</span>';
        descHtml = CMS_BRIDGE_RELAY.remoteOnline && !cmsIsLocalExtV2Plus_()
          ? "관리자 PC 서버가 온라인이지만, 이 PC의 브릿지 확장이 구버전(v" + esc(CMS_BRIDGE_RELAY.localExtVersion) + ")이어서 로컬로 동작 중입니다. 확장을 v2.1로 새로고침하면 관리자 PC로 자동 연결됩니다."
          : "관리자 PC 서버가 꺼져 있어 이 PC의 로컬 크롬 브릿지로 자동 동작 중입니다.";
      }

      const routeLabelMap = {
        local_host: "이 PC 로컬 직결 (0ms) + 타 기기 서버",
        remote: label + " 백그라운드 서버 우선",
        local: "이 PC 로컬 크롬 확장 (자동 폴백)",
        none: "미연결 (오프라인 OCR / 수동 복사)"
      };

      const extVerLabel = CMS_BRIDGE_RELAY.localExtConnected
        ? ("v" + (CMS_BRIDGE_RELAY.localExtVersion || "?") + (cmsIsLocalExtLatest_() ? " (최신)" : " (업데이트 권장)"))
        : "미설치";

      const baseSlot = Number(CMS_BRIDGE_RELAY.localMaxConcurrency || CMS_BRIDGE_RELAY.remoteMaxConcurrency || 4);
      const effSlot = Number(CMS_BRIDGE_RELAY.localEffectiveConcurrency || baseSlot);
      const burstCeil = Number(CMS_BRIDGE_RELAY.localBurstMaxConcurrency || 6);
      const autoScaleTxt = CMS_BRIDGE_RELAY.localAutoScaleBurst === false
        ? (baseSlot + "슬롯 고정")
        : (effSlot > baseSlot
            ? ("기본 " + baseSlot + " ➔ 현재 " + effSlot + " 확장중 (최대 " + burstCeil + ")")
            : ("기본 " + baseSlot + " ➔ 피크 최대 " + burstCeil + " 자동확장"));

      let html = '<div class="cms-br-head">' +
        '<div class="cms-br-title"><span>AI 브릿지 서버</span></div>' +
        badgeHtml +
      '</div>' +
      '<div class="cms-br-desc">' + descHtml + '</div>' +
      '<div class="cms-br-kv"><span>현재 실행 경로</span><strong>' + esc(routeLabelMap[m] || "-") + '</strong></div>' +
      '<div class="cms-br-kv"><span>이 PC 크롬 확장</span><strong>' + esc(extVerLabel) + '</strong></div>' +
      '<div class="cms-br-kv"><span>동시 병렬 처리</span><strong>' + esc(autoScaleTxt) + '</strong></div>';

      const prefM = window.cmsGetPreferredAiModelTier_();
      const prefT = window.cmsGetPreferredAiThinkingLevel_();
      html += '<div class="cms-br-jobs-box">' +
        '<div class="cms-br-jobs-hd"><span>내 AI 실행 엔진 (전 메뉴 공통)</span><span>기본: 하이드로젠·미디움</span></div>' +
        '<div style="display:flex; gap:6px;">' +
          '<select style="flex:1; min-width:0; height:29px; padding:0 6px; border-radius:7px; border:1px solid var(--line-strong); background:var(--surface); color:var(--text-1); font-size:11.5px; font-weight:700; font-family:inherit; cursor:pointer;" onchange="window.cmsSetPreferredAiModel_(this.value, null)" title="AI 모델 선택">' +
            '<option value="hydrogen"' + (prefM === "hydrogen" ? ' selected' : '') + '>하이드로젠 (고속·기본)</option>' +
            '<option value="argon"' + (prefM === "argon" ? ' selected' : '') + '>아르곤 (균형)</option>' +
            '<option value="neon"' + (prefM === "neon" ? ' selected' : '') + '>네온 (최상위·느림)</option>' +
            '<option value="carbon"' + (prefM === "carbon" ? ' selected' : '') + '>카본 (심층)</option>' +
            '<option value="auto"' + (prefM === "auto" ? ' selected' : '') + '>현재모델 유지</option>' +
          '</select>' +
          '<select style="width:108px; height:29px; padding:0 6px; border-radius:7px; border:1px solid var(--line-strong); background:var(--surface); color:var(--text-1); font-size:11.5px; font-weight:600; font-family:inherit; cursor:pointer;" onchange="window.cmsSetPreferredAiModel_(null, this.value)" title="AI 사고 수준 선택">' +
            '<option value="medium"' + (prefT === "medium" ? ' selected' : '') + '>미디움 (기본)</option>' +
            '<option value="low"' + (prefT === "low" ? ' selected' : '') + '>로우 (초고속)</option>' +
            '<option value="high"' + (prefT === "high" ? ' selected' : '') + '>하이 (정밀)</option>' +
            '<option value="xhigh"' + (prefT === "xhigh" ? ' selected' : '') + '>엑스트라 (심층)</option>' +
            '<option value="auto"' + (prefT === "auto" ? ' selected' : '') + '>수준 유지</option>' +
          '</select>' +
        '</div>' +
      '</div>';

      if (CMS_BRIDGE_RELAY.remoteOnline || m === "local_host") {
        const actCnt = m === "local_host" ? CMS_BRIDGE_RELAY.localActiveRemote : CMS_BRIDGE_RELAY.remoteActiveCount;
        const maxC = CMS_BRIDGE_RELAY.remoteMaxConcurrency || 2;
        const qLen = CMS_BRIDGE_RELAY.remoteQueueLen || 0;
        html += '<div class="cms-br-kv"><span>서버 처리 현황</span><strong>진행 ' + actCnt + '/' + maxC + (qLen > 0 ? (' · 대기 ' + qLen) : ' · 여유') + '</strong></div>';
        html += '<div class="cms-br-jobs-box">' +
          '<div class="cms-br-jobs-hd"><span>실시간 원격 작업 현황</span><span>최근 15분</span></div>' +
          cmsRenderBridgeServerJobsHtml_(4) +
        '</div>';
      }
      if (CMS_BRIDGE_RELAY.localIsHost && CMS_BRIDGE_RELAY.localLastPollErr) {
        html += '<div class="cms-br-desc cms-ic-in" style="color:#b45309; background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:6px 8px;">' + window.cmsIc_("alert", 13) + '<span>서버 통신 주의: ' + esc(CMS_BRIDGE_RELAY.localLastPollErr) + '</span></div>';
      }
      if (CMS_BRIDGE_RELAY.localExtConnected && !cmsIsLocalExtLatest_()) {
        html += '<div class="cms-br-desc cms-ic-in" style="color:#1d4ed8; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:6px 8px;">' + window.cmsIc_("refresh", 13) + '<span><code>chrome://extensions</code> 에서 브릿지 확장의 <strong>새로고침</strong>을 눌러 v2.1.1로 반영해 주세요.</span></div>';
      }

      if (isAdminRole) {
        html += '<div class="cms-br-acts">';
        if (CMS_BRIDGE_RELAY.localIsHost) {
          html += '<button type="button" class="cms-br-btn primary" onclick="cmsOpenBridgeLiveWin_(true)">실시간 현황창</button>' +
            '<button type="button" class="cms-br-btn" onclick="cmsOpenRemoteHostWindow_()">Gemini 창</button>' +
            '<button type="button" class="cms-br-btn" onclick="cmsRunBridgeDiagnostics_()">진단</button>' +
            '<button type="button" class="cms-br-btn danger" onclick="cmsToggleThisPcBridgeHost_(false)">서버 끄기</button>';
        } else {
          html += '<button type="button" class="cms-br-btn primary" onclick="cmsToggleThisPcBridgeHost_(true)">이 PC를 AI 서버로 켜기</button>' +
            '<button type="button" class="cms-br-btn" onclick="cmsOpenBridgeLiveWin_(true)">실시간 현황창</button>' +
            (CMS_BRIDGE_RELAY.localExtConnected ? '<button type="button" class="cms-br-btn" onclick="cmsOpenLocalGeminiTab_()">Gemini 탭</button>' : '') +
            '<button type="button" class="cms-br-btn" onclick="cmsRunBridgeDiagnostics_()">진단</button>';
        }
        html += '</div>';
        if (CMS_BRIDGE_RELAY.localIsHost) {
          const isMacOs = /Mac|Macintosh/i.test(navigator.platform || navigator.userAgent || "");
          const autoStartFile = isMacOs
            ? "관리자PC_맥미니_AI서버_자동시작_등록.command"
            : "관리자PC_AI서버_부팅자동시작_등록.bat";
          html += '<div class="cms-br-desc" style="font-size:11px;">부팅 시 자동 대기하려면 <code>Gemini자동브릿지_크롬확장/' + autoStartFile + '</code>을 1회 실행하세요.' +
            (isMacOs ? ' (맥미니 절전방지 + App Nap 해제 포함)' : '') + '</div>';
        }
      } else {
        html += '<div class="cms-br-acts">' +
          '<button type="button" class="cms-br-btn primary" onclick="cmsOpenBridgeLiveWin_(true)">실시간 작업창</button>' +
          '<button type="button" class="cms-br-btn" onclick="cmsRunBridgeDiagnostics_()">연결 진단</button>' +
          (m === "local" ? '<button type="button" class="cms-br-btn" onclick="cmsOpenLocalGeminiTab_()">Gemini 탭</button>' : '') +
        '</div>';
      }

      menu.innerHTML = html;
    }

    function toggleCmsBridgePopover(ev) {
      if (ev) ev.stopPropagation();
      const wrap = document.getElementById("cmsBridgePopWrap");
      if (!wrap || !wrap.classList) return;
      const willOpen = !wrap.classList.contains("open");
      const fp = document.getElementById("cmsFolderPopWrap");
      if (fp && fp.classList) fp.classList.remove("open");
      wrap.classList.toggle("open", willOpen);
      if (willOpen) {
        cmsPostToBridgeExt_({ source: "CMS_PORTAL_WEBAPP", type: "CMS_GEM_PING", internalPing: true });
        cmsRenderBridgePopoverBody_();
        cmsRefreshBridgeRelayStatus_(false, false);
      }
      cmsEnsureBridgeLiveTimers_();
    }

    function cmsOpenRemoteHostWindow_() {
      cmsPostToBridgeExt_({ source: "CMS_PORTAL_WEBAPP", type: "CMS_BRIDGE_SHOW_REMOTE_WIN" });
      if (typeof toast === "function") toast("🖥️ 관리자 PC 백그라운드 Gemini 작업창을 열었습니다.");
    }

    function cmsOpenLocalGeminiTab_() {
      cmsPostToBridgeExt_({ source: "CMS_PORTAL_WEBAPP", type: "CMS_GEM_SHOW_TAB" });
      if (typeof toast === "function") toast("🪟 로컬 백그라운드 Gemini 탭을 열었습니다. 구글 로그인 상태를 확인해 주세요.");
    }

    function cmsRunBridgeDiagnostics_() {
      const diagNonce = "DIAG_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
      CMS_BRIDGE_RELAY._pendingDiagNonce = diagNonce;
      cmsPostToBridgeExt_({ source: "CMS_PORTAL_WEBAPP", type: "CMS_GEM_PING", internalPing: true });
      cmsPostToBridgeExt_({ source: "CMS_PORTAL_WEBAPP", type: "CMS_BRIDGE_DIAG_PING", diagNonce: diagNonce });
      cmsRefreshBridgeRelayStatus_(true, false);
      setTimeout(function() {
        if (CMS_BRIDGE_RELAY._pendingDiagNonce === diagNonce) {
          CMS_BRIDGE_RELAY._pendingDiagNonce = "";
          if (typeof toast === "function") {
            toast(CMS_BRIDGE_RELAY.routeMode === "remote"
              ? ("🟢 " + (CMS_BRIDGE_RELAY.remoteHostLabel || "관리자 PC") + " 원격 AI 서버 연결 정상!")
              : "⚠️ 크롬 확장 백그라운드 응답이 없습니다. chrome://extensions 새로고침(🔄) 후 포털을 다시 열어주세요.");
          }
        }
      }, 1800);
    }

    function cmsToggleThisPcBridgeHost_(enable) {
      const auth = typeof getPortalAuthState === "function" ? getPortalAuthState() : { loggedIn: false, role: "" };
      if (!auth || !auth.loggedIn || auth.role !== "admin") {
        alert("관리자 계정으로 로그인한 컴퓨터에서만 AI 브릿지 서버를 켜거나 끌 수 있습니다.");
        return;
      }
      if (enable) {
        if (!CMS_BRIDGE_RELAY.localExtConnected) {
          alert("이 PC에 [CMS 평촌 Gemini 자동화 브릿지 v2.1] 크롬 확장이 설치되어 있지 않습니다.\n\nchrome://extensions 에서 학원ERP/Gemini자동브릿지_크롬확장 폴더를 먼저 로드해 주세요.");
          return;
        }
        if (!cmsIsLocalExtV2Plus_()) {
          alert("현재 설치된 브릿지 확장이 구버전(v" + (CMS_BRIDGE_RELAY.localExtVersion || "1.x") + ")입니다.\n\nchrome://extensions 에서 해당 확장의 [새로고침(🔄)] 버튼을 눌러 v2.1으로 업데이트한 뒤 다시 눌러주세요.");
          return;
        }
      }
      let pin = "";
      try {
        pin = (sessionStorage.getItem("CMS_PORTAL_ADMIN_PIN") || localStorage.getItem("CMS_PORTAL_ADMIN_PIN") || "").trim();
      } catch (_) {}
      if (!pin) {
        const entered = prompt("관리자 비밀번호를 입력하세요:");
        if (entered === null) return;
        pin = String(entered || "").trim();
      }

      let hostId = CMS_BRIDGE_RELAY.localHostId || "";
      if (!hostId) {
        try {
          hostId = localStorage.getItem("CMS_BRIDGE_LOCAL_HOST_ID_V1") || "";
          if (!hostId) {
            hostId = "HOST_" + Date.now().toString(36).toUpperCase() + "_" + Math.random().toString(36).slice(2, 6).toUpperCase();
            localStorage.setItem("CMS_BRIDGE_LOCAL_HOST_ID_V1", hostId);
          }
        } catch (_) {
          hostId = "HOST_ADMIN_PC";
        }
      }

      const isMacHost = /Mac|Macintosh/i.test(navigator.platform || navigator.userAgent || "");
      const defaultHostLabel = isMacHost ? "관리자 맥미니" : "관리자 PC";
      const cfgNonce = "CFG_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);

      if (enable) {
        google.script.run
          .withSuccessHandler(function(res) {
            if (!res || !res.success) {
              alert((res && res.message) || "AI 서버 활성화에 실패했습니다.");
              return;
            }
            CMS_BRIDGE_RELAY.localIsHost = true;
            CMS_BRIDGE_RELAY.localHostId = res.hostId || hostId;
            CMS_BRIDGE_RELAY.remoteOnline = true;
            CMS_BRIDGE_RELAY.remoteHostId = res.hostId || hostId;
            CMS_BRIDGE_RELAY.remoteHostLabel = res.hostLabel || defaultHostLabel;
            try { localStorage.setItem("CMS_BRIDGE_LOCAL_HOST_ID_V1", CMS_BRIDGE_RELAY.localHostId); } catch (_) {}
            cmsPostToBridgeExt_({
              source: "CMS_PORTAL_WEBAPP",
              type: "CMS_BRIDGE_HOST_CONFIG",
              cfgNonce: cfgNonce,
              enabled: true,
              endpointUrl: res.endpointUrl,
              hostKey: res.hostKey,
              hostId: res.hostId,
              hostLabel: res.hostLabel || defaultHostLabel,
              maxConcurrency: 2
            });
            cmsRecomputeBridgeRoute_(true);
            if (typeof toast === "function") toast("🟢 " + (res.hostLabel || defaultHostLabel) + "가 학원 공용 AI 브릿지 서버로 켜졌습니다!");
          })
          .withFailureHandler(function(err) {
            alert("서버 등록 오류: " + (err && err.message ? err.message : String(err)));
          })
          .enableBridgeRelayHost(pin, hostId, defaultHostLabel);
      } else {
        cmsPostToBridgeExt_({
          source: "CMS_PORTAL_WEBAPP",
          type: "CMS_BRIDGE_HOST_CONFIG",
          cfgNonce: cfgNonce,
          enabled: false
        });
        CMS_BRIDGE_RELAY.localIsHost = false;
        google.script.run
          .withSuccessHandler(function() {
            CMS_BRIDGE_RELAY.remoteOnline = false;
            cmsRecomputeBridgeRoute_(true);
            if (typeof toast === "function") toast("⏹ 이 PC의 AI 브릿지 서버를 중지했습니다.");
          })
          .withFailureHandler(function() {
            cmsRecomputeBridgeRoute_(true);
          })
          .disableBridgeRelayHost(pin);
      }
    }

    function cmsRefreshBridgeRelayStatus_(boost, showFeedback) {
      if (INITIAL_STUDENT_READONLY) return;
      if (typeof google === "undefined" || !google.script || !google.script.run || typeof google.script.run.getBridgeRelayStatus !== "function") {
        return;
      }
      const now = Date.now();
      const minGap = CMS_BRIDGE_RELAY.liveWinOpen ? 2800 : 4000;
      if (!showFeedback && !boost && (now - CMS_BRIDGE_RELAY.lastStatusFetchAt) < minGap) return;
      CMS_BRIDGE_RELAY.lastStatusFetchAt = now;
      google.script.run
        .withSuccessHandler(function(res) {
          if (!res || !res.success) return;
          CMS_BRIDGE_RELAY.remoteOnline = Boolean(res.online);
          CMS_BRIDGE_RELAY.remoteHostId = String(res.hostId || "");
          CMS_BRIDGE_RELAY.remoteHostLabel = String(res.hostLabel || "관리자 PC");
          CMS_BRIDGE_RELAY.remoteVersion = String(res.version || "2.0.0");
          CMS_BRIDGE_RELAY.remoteActiveCount = Number(res.activeCount || 0);
          CMS_BRIDGE_RELAY.remoteMaxConcurrency = Number(res.maxConcurrency || 2);
          CMS_BRIDGE_RELAY.remoteQueueLen = Number(res.queueLen || 0);
          CMS_BRIDGE_RELAY.remoteLastSeenAgoSec = Number(res.lastSeenAgoSec || 0);
          if (Array.isArray(res.recentJobs)) {
            CMS_BRIDGE_RELAY.recentServerJobs = res.recentJobs;
          }
          cmsRecomputeBridgeRoute_();
          if (showFeedback && typeof toast === "function") {
            toast(res.online ? ("🟢 " + CMS_BRIDGE_RELAY.remoteHostLabel + " AI 서버 연결됨!") : "⚪ 현재 관리자 PC AI 서버가 오프라인입니다.");
          }
        })
        .withFailureHandler(function() {})
        .getBridgeRelayStatus(Boolean(boost));
    }

    function cmsStopRemoteJobPoller_(reqId) {
      const rec = CMS_BRIDGE_RELAY.activeRemoteJobs[reqId];
      if (!rec) return;
      if (rec.timer) clearTimeout(rec.timer);
      delete CMS_BRIDGE_RELAY.activeRemoteJobs[reqId];
      cmsRenderBridgeRelayUi_();
      cmsEnsureBridgeLiveTimers_();
    }

    function cmsCancelRemoteBridgeJob_(reqId) {
      const rec = CMS_BRIDGE_RELAY.activeRemoteJobs[reqId];
      if (rec) {
        rec.canceled = true;
        CMS_BRIDGE_RELAY.lastFinishedRemote = {
          reqId: reqId,
          mode: rec.mode || "grade",
          requester: rec.requester || "선생님",
          status: "ERROR",
          chars: Number(rec.chars || 0),
          elapsedSec: Math.max(1, Math.round((Date.now() - rec.startedAt) / 1000)),
          message: "⏹ 사용자가 원격 AI 작업을 중단했습니다.",
          doneAt: Date.now()
        };
      }
      cmsStopRemoteJobPoller_(reqId);
      cmsEmitBridgeExtEvent_({
        type: "CMS_GEM_STATUS",
        reqId: reqId,
        stage: "error",
        message: "⏹ 사용자가 원격 AI 작업을 중단했습니다."
      });
      try {
        if (typeof google !== "undefined" && google.script && google.script.run && typeof google.script.run.cancelBridgeRelayJob === "function") {
          google.script.run.cancelBridgeRelayJob(reqId);
        }
      } catch (_) {}
      cmsScheduleLiveWinAutoClose_();
    }

    function cmsScheduleRemoteJobPoll_(reqId, delayMs) {
      const rec = CMS_BRIDGE_RELAY.activeRemoteJobs[reqId];
      if (!rec || rec.canceled) return;
      rec.timer = setTimeout(function() {
        const cur = CMS_BRIDGE_RELAY.activeRemoteJobs[reqId];
        if (!cur || cur.canceled) return;
        google.script.run
          .withSuccessHandler(function(res) {
            const live = CMS_BRIDGE_RELAY.activeRemoteJobs[reqId];
            if (!live || live.canceled) return;
            if (!res || !res.success) {
              cmsScheduleRemoteJobPoll_(reqId, 2500);
              return;
            }
            if (res.status === "DONE") {
              const finChars = String(res.rawText || "").length;
              const finSec = Math.max(1, Math.round((Date.now() - live.startedAt) / 1000));
              CMS_BRIDGE_RELAY.lastFinishedRemote = {
                reqId: reqId,
                mode: live.mode || "grade",
                requester: live.requester || "선생님",
                status: "DONE",
                chars: finChars,
                elapsedSec: finSec,
                message: res.message || ("✅ " + cmsBridgeModeLabel_(live.mode) + " 완료 (" + finChars.toLocaleString() + "자 · " + finSec + "초)"),
                doneAt: Date.now()
              };
              cmsStopRemoteJobPoller_(reqId);
              cmsScheduleLiveWinAutoClose_();
              cmsEmitBridgeExtEvent_({
                type: "CMS_GEM_RESULT",
                reqId: reqId,
                stage: "done",
                rawText: String(res.rawText || ""),
                message: res.message || "✅ 관리자 PC AI 서버 응답 완료!"
              });
              return;
            }
            if (res.status === "ERROR" || res.status === "CANCELED") {
              const errSec = Math.max(1, Math.round((Date.now() - live.startedAt) / 1000));
              CMS_BRIDGE_RELAY.lastFinishedRemote = {
                reqId: reqId,
                mode: live.mode || "grade",
                requester: live.requester || "선생님",
                status: "ERROR",
                chars: Number(live.chars || 0),
                elapsedSec: errSec,
                message: res.message || "⚠️ 관리자 PC AI 서버 실행 중 오류가 발생했습니다.",
                doneAt: Date.now()
              };
              cmsStopRemoteJobPoller_(reqId);
              if (res.code === "HOST_OFFLINE") {
                CMS_BRIDGE_RELAY.remoteOnline = false;
                cmsRecomputeBridgeRoute_();
              }
              cmsEmitBridgeExtEvent_({
                type: "CMS_GEM_STATUS",
                reqId: reqId,
                stage: "error",
                message: res.message || "⚠️ 관리자 PC AI 서버 실행 중 오류가 발생했습니다."
              });
              return;
            }
            const elapsedSec = Math.max(1, Math.round((Date.now() - live.startedAt) / 1000));
            live.status = String(res.status || "RUNNING");
            live.stage = String(res.stage || (res.status === "PENDING" ? "queued" : "streaming"));
            live.chars = Number(res.chars || 0);
            live.elapsedSec = Number(res.elapsedSec || elapsedSec);
            live.stallSec = Number(res.stallSec || 0);
            live.queuePos = Number(res.queuePos || 0);
            live.thoughtText = String(res.thoughtText || "");
            live.preview = String(res.preview || "");
            live.message = res.message || ("🖥️ " + (CMS_BRIDGE_RELAY.remoteHostLabel || "관리자 PC") + " AI 서버 처리 중... (" + elapsedSec + "초)");
            live.lastTickAt = Date.now();
            cmsRenderBridgeRelayUi_();
            cmsEmitBridgeExtEvent_({
              type: "CMS_GEM_STATUS",
              reqId: reqId,
              stage: res.stage || (res.status === "PENDING" ? "launched" : "streaming"),
              chars: Number(res.chars || 0),
              elapsedSec: Number(res.elapsedSec || elapsedSec),
              stallSec: Number(res.stallSec || 0),
              thoughtText: String(res.thoughtText || ""),
              preview: String(res.preview || ""),
              streamText: live.mode === "ai_chat" ? String(res.preview || "") : "",
              message: live.message
            });
            cmsScheduleRemoteJobPoll_(reqId, live.mode === "ai_chat" ? 1100 : 1800);
          })
          .withFailureHandler(function() {
            const live = CMS_BRIDGE_RELAY.activeRemoteJobs[reqId];
            if (!live || live.canceled) return;
            live.failCount = (live.failCount || 0) + 1;
            if (live.failCount >= 5) {
              CMS_BRIDGE_RELAY.lastFinishedRemote = {
                reqId: reqId,
                mode: live.mode || "grade",
                requester: live.requester || "선생님",
                status: "ERROR",
                chars: Number(live.chars || 0),
                elapsedSec: Math.max(1, Math.round((Date.now() - live.startedAt) / 1000)),
                message: "⚠️ 원격 AI 서버 상태 조회 통신 오류가 반복되어 중단되었습니다.",
                doneAt: Date.now()
              };
              cmsStopRemoteJobPoller_(reqId);
              cmsEmitBridgeExtEvent_({
                type: "CMS_GEM_STATUS",
                reqId: reqId,
                stage: "error",
                message: "⚠️ 원격 AI 서버 상태 조회 통신 오류가 반복되어 중단되었습니다."
              });
            } else {
              cmsScheduleRemoteJobPoll_(reqId, 2600);
            }
          })
          .pollBridgeRelayJob(reqId);
      }, delayMs || 1800);
    }

    function cmsDispatchRemoteBridgeJob_(msg) {
      const reqId = String(msg.reqId || ("RJOB_" + Date.now()));
      if (CMS_BRIDGE_RELAY.seenRemoteReqIds[reqId]) return;
      CMS_BRIDGE_RELAY.seenRemoteReqIds[reqId] = true;
      const keys = Object.keys(CMS_BRIDGE_RELAY.seenRemoteReqIds);
      if (keys.length > 120) delete CMS_BRIDGE_RELAY.seenRemoteReqIds[keys[0]];

      const auth = typeof getPortalAuthState === "function" ? getPortalAuthState() : null;
      const requester = (auth && auth.teacher) || STATE.teacher || "선생님";
      const hostLabel = CMS_BRIDGE_RELAY.remoteHostLabel || "관리자 PC";
      const jobMode = String(msg.mode || "grade");
      const effModelTier = String(msg.modelTier || window.cmsGetPreferredAiModelTier_() || "hydrogen").toLowerCase();
      const effThinkLevel = String(msg.thinkingLevel || window.cmsGetPreferredAiThinkingLevel_() || "medium").toLowerCase();

      CMS_BRIDGE_RELAY.lastFinishedRemote = null;
      CMS_BRIDGE_RELAY.activeRemoteJobs[reqId] = {
        reqId: reqId,
        mode: jobMode,
        modelTier: effModelTier,
        thinkingLevel: effThinkLevel,
        requester: requester,
        timer: null,
        canceled: false,
        startedAt: Date.now(),
        lastTickAt: Date.now(),
        failCount: 0,
        status: "PENDING",
        stage: "launched",
        chars: 0,
        elapsedSec: 0,
        stallSec: 0,
        queuePos: 0,
        thoughtText: "",
        preview: "",
        message: "🖥️ " + hostLabel + " AI 서버로 작업 전송 중..."
      };
      // 다른 선생님 기기에서 원격 AI 작업 시작 시 실시간 확인 플로팅 창 자동 오픈!
      if (CMS_BRIDGE_RELAY.liveWinAutoCloseTimer) {
        clearTimeout(CMS_BRIDGE_RELAY.liveWinAutoCloseTimer);
        CMS_BRIDGE_RELAY.liveWinAutoCloseTimer = null;
      }
      if (jobMode !== "ai_chat") {
        CMS_BRIDGE_RELAY.liveWinOpen = true;
        CMS_BRIDGE_RELAY.liveWinMinimized = false;
      }
      cmsRenderBridgeRelayUi_();
      cmsEnsureBridgeLiveTimers_();

      cmsEmitBridgeExtEvent_({
        type: "CMS_GEM_STATUS",
        reqId: reqId,
        stage: "launched",
        chars: 0,
        message: "🖥️ " + hostLabel + " AI 서버로 작업 전송 중..."
      });

      google.script.run
        .withSuccessHandler(function(res) {
          const live = CMS_BRIDGE_RELAY.activeRemoteJobs[reqId];
          if (!live || live.canceled) return;
          if (!res || !res.success) {
            CMS_BRIDGE_RELAY.lastFinishedRemote = {
              reqId: reqId,
              mode: live.mode || "grade",
              requester: live.requester || "선생님",
              status: "ERROR",
              chars: 0,
              elapsedSec: Math.max(1, Math.round((Date.now() - live.startedAt) / 1000)),
              message: "⚠️ " + ((res && res.message) || "관리자 PC AI 서버 연결에 실패했습니다."),
              doneAt: Date.now()
            };
            cmsStopRemoteJobPoller_(reqId);
            if (res && res.code === "HOST_OFFLINE") {
              CMS_BRIDGE_RELAY.remoteOnline = false;
              cmsRecomputeBridgeRoute_();
            }
            cmsEmitBridgeExtEvent_({
              type: "CMS_GEM_STATUS",
              reqId: reqId,
              stage: "error",
              message: "⚠️ " + ((res && res.message) || "관리자 PC AI 서버 연결에 실패했습니다.")
            });
            return;
          }
          live.status = "PENDING";
          live.stage = "queued";
          live.queuePos = Number(res.queuePos || 1);
          live.message = "🖥️ " + (res.hostLabel || hostLabel) + " AI 서버 대기열 접수 완료" + (res.queuePos > 1 ? (" (대기 " + res.queuePos + "번)") : " — 곧 백그라운드 Gemini 실행...");
          live.lastTickAt = Date.now();
          cmsRenderBridgeRelayUi_();
          cmsEmitBridgeExtEvent_({
            type: "CMS_GEM_STATUS",
            reqId: reqId,
            stage: "injecting",
            chars: 0,
            message: live.message
          });
          cmsScheduleRemoteJobPoll_(reqId, 1600);
        })
        .withFailureHandler(function(err) {
          const live = CMS_BRIDGE_RELAY.activeRemoteJobs[reqId];
          CMS_BRIDGE_RELAY.lastFinishedRemote = {
            reqId: reqId,
            mode: (live && live.mode) || "grade",
            requester: (live && live.requester) || "선생님",
            status: "ERROR",
            chars: 0,
            elapsedSec: live ? Math.max(1, Math.round((Date.now() - live.startedAt) / 1000)) : 1,
            message: "⚠️ 원격 AI 작업 전송 오류: " + (err && err.message ? err.message : String(err)),
            doneAt: Date.now()
          };
          cmsStopRemoteJobPoller_(reqId);
          cmsEmitBridgeExtEvent_({
            type: "CMS_GEM_STATUS",
            reqId: reqId,
            stage: "error",
            message: "⚠️ 원격 AI 작업 전송 오류: " + (err && err.message ? err.message : String(err))
          });
        })
        .submitBridgeRelayJob({
          reqId: reqId,
          mode: msg.mode || "grade",
          modelTier: effModelTier,
          thinkingLevel: effThinkLevel,
          freshSession: msg.freshSession !== false,
          forceRecreateTab: Boolean(msg.forceRecreateTab),
          chatMode: Boolean(msg.chatMode),
          streamFullText: Boolean(msg.streamFullText || msg.chatMode),
          requester: requester,
          prompt: msg.prompt || "",
          attachments: Array.isArray(msg.attachments) ? msg.attachments : []
        });
    }

    function initCmsBridgeRelay_() {
      if (CMS_BRIDGE_RELAY.initialized) return;
      CMS_BRIDGE_RELAY.initialized = true;

      // 0) 이 프레임이 실제 CMS 포털 앱임을 표시 + DOMContentLoaded 이전 확장 속성 즉시 회수
      try {
        const root = document.documentElement;
        if (root) {
          root.setAttribute("data-cms-portal-app", "1");
          const domLocalVer = root.getAttribute("data-cms-gemini-ext-local") || "";
          const domLegacyVer = root.getAttribute("data-cms-gemini-ext") || "";
          const pickedVer = domLocalVer || (domLegacyVer && domLegacyVer.indexOf("REMOTE_HOST_") !== 0 ? domLegacyVer : "");
          if (pickedVer) {
            CMS_BRIDGE_RELAY.localExtConnected = true;
            CMS_BRIDGE_RELAY.localExtVersion = String(pickedVer);
          }
          if (root.getAttribute("data-cms-gemini-host") === "1") {
            CMS_BRIDGE_RELAY.localIsHost = true;
          }
        }
      } catch (_) {}

      // 교사공지포털 부팅 완료 시 크롬 확장에 주간테스트 자동감시 수신 가능 탭으로 등록 (단축주소 iframe 포함)
      if (!INITIAL_STUDENT_READONLY) {
        const announceWtReady_ = function() {
          try { window.postMessage({ source: "CMS_PORTAL_WEBAPP", type: "CMS_WT_WATCHER_PORTAL_READY" }, "*"); } catch (_) {}
        };
        setTimeout(announceWtReady_, 1200);
        setTimeout(announceWtReady_, 4000);
      }

      window.addEventListener("message", function(ev) {
        const d = ev && ev.data;
        if (!d || typeof d !== "object") return;

        // 1) 로컬 크롬 확장 상태 감지 (+ 외부 성적표 iframe 브릿지 중계 반환)
        if (d.source === "CMS_GEMINI_BRIDGE_EXT") {
          if (d.reqId && CMS_BRIDGE_RELAY.iframeListeners && CMS_BRIDGE_RELAY.iframeListeners[d.reqId]) {
            const ifr = CMS_BRIDGE_RELAY.iframeListeners[d.reqId];
            try {
              if (ifr && ifr.win && !ifr.win.closed) {
                ifr.win.postMessage(d, ifr.origin && ifr.origin !== "null" ? ifr.origin : "*");
              }
            } catch (_) {}
            if (d.type === "CMS_GEM_RESULT" || d.type === "CMS_GEM_ERROR" || d.type === "CMS_GEM_CANCELLED") {
              delete CMS_BRIDGE_RELAY.iframeListeners[d.reqId];
            }
          }
          if (d.type === "CMS_GEM_EXT_READY" && !d.remoteHost && !d.synthetic) {
            CMS_BRIDGE_RELAY.localExtConnected = true;
            if (d.version) CMS_BRIDGE_RELAY.localExtVersion = String(d.version);
            if (typeof d.isHostEnabled === "boolean") CMS_BRIDGE_RELAY.localIsHost = d.isHostEnabled;
            if (d.hostId) CMS_BRIDGE_RELAY.localHostId = String(d.hostId);
            if (typeof d.activeRemote === "number") CMS_BRIDGE_RELAY.localActiveRemote = d.activeRemote;
            if (typeof d.lastPollAt === "number") CMS_BRIDGE_RELAY.localLastPollAt = d.lastPollAt;
            if (typeof d.lastPollOk === "boolean") CMS_BRIDGE_RELAY.localLastPollOk = d.lastPollOk;
            if (typeof d.lastPollErr === "string") CMS_BRIDGE_RELAY.localLastPollErr = d.lastPollErr;
            if (typeof d.hasKey === "boolean") CMS_BRIDGE_RELAY.localHasKey = d.hasKey;
            if (typeof d.maxConcurrency === "number") CMS_BRIDGE_RELAY.localMaxConcurrency = d.maxConcurrency;
            if (typeof d.effectiveConcurrency === "number") CMS_BRIDGE_RELAY.localEffectiveConcurrency = d.effectiveConcurrency;
            if (typeof d.burstMaxConcurrency === "number") CMS_BRIDGE_RELAY.localBurstMaxConcurrency = d.burstMaxConcurrency;
            if (typeof d.autoScaleBurst === "boolean") CMS_BRIDGE_RELAY.localAutoScaleBurst = d.autoScaleBurst;
            cmsRecomputeBridgeRoute_(false);
          } else if (d.type === "CMS_BRIDGE_HOST_STATE") {
            CMS_BRIDGE_RELAY.localExtConnected = true;
            if (d.version) CMS_BRIDGE_RELAY.localExtVersion = String(d.version);
            if (typeof d.enabled === "boolean") CMS_BRIDGE_RELAY.localIsHost = d.enabled;
            if (d.hostId) CMS_BRIDGE_RELAY.localHostId = String(d.hostId);
            if (typeof d.activeRemote === "number") CMS_BRIDGE_RELAY.localActiveRemote = d.activeRemote;
            if (typeof d.lastPollAt === "number") CMS_BRIDGE_RELAY.localLastPollAt = d.lastPollAt;
            if (typeof d.lastPollOk === "boolean") CMS_BRIDGE_RELAY.localLastPollOk = d.lastPollOk;
            if (typeof d.lastPollErr === "string") CMS_BRIDGE_RELAY.localLastPollErr = d.lastPollErr;
            if (typeof d.hasKey === "boolean") CMS_BRIDGE_RELAY.localHasKey = d.hasKey;
            if (typeof d.maxConcurrency === "number") CMS_BRIDGE_RELAY.localMaxConcurrency = d.maxConcurrency;
            if (typeof d.effectiveConcurrency === "number") CMS_BRIDGE_RELAY.localEffectiveConcurrency = d.effectiveConcurrency;
            if (typeof d.burstMaxConcurrency === "number") CMS_BRIDGE_RELAY.localBurstMaxConcurrency = d.burstMaxConcurrency;
            if (typeof d.autoScaleBurst === "boolean") CMS_BRIDGE_RELAY.localAutoScaleBurst = d.autoScaleBurst;
            cmsRecomputeBridgeRoute_(false);
          } else if (d.type === "CMS_BRIDGE_DIAG_PONG") {
            if (d.diagNonce && CMS_BRIDGE_RELAY._seenDiagNonce === d.diagNonce) return;
            if (d.diagNonce) CMS_BRIDGE_RELAY._seenDiagNonce = d.diagNonce;
            if (CMS_BRIDGE_RELAY._pendingDiagNonce && (!d.diagNonce || CMS_BRIDGE_RELAY._pendingDiagNonce === d.diagNonce)) {
              CMS_BRIDGE_RELAY._pendingDiagNonce = "";
            }
            const h = d.host || {};
            const verStr = "v" + (d.version || h.version || "?");
            const gemCnt = Number(d.geminiTabCount || 0);
            const routeLbl = CMS_BRIDGE_RELAY.routeMode === "local_host"
              ? "이 PC 서버+로컬직결"
              : (CMS_BRIDGE_RELAY.routeMode === "remote" ? "관리자 PC 원격서버" : "이 PC 로컬 브릿지");
            const extraErr = h.lastPollErr ? (" · 주의: " + h.lastPollErr) : "";
            if (typeof toast === "function") {
              toast("🩺 브릿지 정상 (" + verStr + " · 경로: " + routeLbl + " · Gemini 탭 " + gemCnt + "개" + extraErr + ")");
            }
          } else if (d.type === "CMS_WT_WATCHER_STATUS") {
            if (typeof cmsApplyWtAutoWatcherStatus_ === "function") {
              cmsApplyWtAutoWatcherStatus_(d);
            }
          } else if (d.type === "CMS_WT_WATCHER_FORCE_RESET") {
            if (typeof window.wtForceResetFolderWatcherJob_ === "function") {
              window.wtForceResetFolderWatcherJob_(d.jobId || "");
            }
          } else if (d.type === "CMS_WT_WATCHER_JOB" && d.job && d.job.jobId) {
            // 즉시 ACK/Heartbeat 회신 (모듈 지연 마운트 중에도 크롬 확장 워치독에 수락 통보!)
            try {
              window.postMessage({
                source: "CMS_PORTAL_WEBAPP",
                type: "CMS_WT_WATCHER_HEARTBEAT",
                jobId: d.job.jobId,
                stageText: "주간테스트 자동채점 모듈 준비 중..."
              }, "*");
            } catch (_) {}
            // 주간테스트(스캔) 폴더 감시 파일 도착 시 주간테스트 뷰가 아직 미마운트면 조용히 마운트 후 자동 전달!
            if (typeof window.wtOnFolderWatcherJob_ === "function") {
              window.wtOnFolderWatcherJob_(d.job);
            } else if (typeof window.ensureWeeklyTestModuleMounted_ === "function") {
              window.ensureWeeklyTestModuleMounted_(function() {
                if (typeof window.wtOnFolderWatcherJob_ === "function") {
                  window.wtOnFolderWatcherJob_(d.job);
                }
              });
            }
          }
          return;
        }

        // 2) 포털 각 모듈(서술형 OMR · 주간테스트 · 내신기출)의 브릿지 요청 투명 가로채기
        if (d.source === "CMS_PORTAL_WEBAPP") {
          if (d.type === "CMS_GEM_PING") {
            if (d.internalPing) return;
            if (CMS_BRIDGE_RELAY.routeMode === "remote") {
              cmsEmitBridgeExtEvent_({
                type: "CMS_GEM_EXT_READY",
                version: "REMOTE_HOST_" + (CMS_BRIDGE_RELAY.remoteVersion || "2.1.0"),
                remoteHost: true,
                hostLabel: CMS_BRIDGE_RELAY.remoteHostLabel || "관리자 PC"
              });
            } else if (CMS_BRIDGE_RELAY.routeMode === "local" || CMS_BRIDGE_RELAY.routeMode === "local_host") {
              cmsEmitBridgeExtEvent_({
                type: "CMS_GEM_EXT_READY",
                version: CMS_BRIDGE_RELAY.localExtVersion || "2.1.0",
                localExt: true,
                synthetic: true,
                isHostEnabled: CMS_BRIDGE_RELAY.routeMode === "local_host",
                hostId: CMS_BRIDGE_RELAY.localHostId || ""
              });
            }
            // AI 기능 화면 진입 시 관리자 PC 서버를 2.5초 고속 폴링으로 사전 워밍업!
            cmsRefreshBridgeRelayStatus_(true, false);
            return;
          }
          if (d.type === "CMS_GEM_RUN_AUTO" && CMS_BRIDGE_RELAY.routeMode === "remote") {
            cmsDispatchRemoteBridgeJob_(d);
            return;
          }
          if (d.type === "CMS_GEM_CANCEL_AUTO" && d.reqId && CMS_BRIDGE_RELAY.activeRemoteJobs[d.reqId]) {
            cmsCancelRemoteBridgeJob_(d.reqId);
            return;
          }
          if (d.type === "CMS_GEM_SHOW_TAB" && CMS_BRIDGE_RELAY.routeMode === "remote") {
            cmsOpenBridgeLiveWin_(true);
          }
          return;
        }

        // 3) 동일 오리진 외부 앱 iframe(학생별 성적조회 등) → 포털 통합 AI 브릿지(로컬/원격 자동 라우팅) 중계
        if (d.source === "CMS_EXT_IFRAME_BRIDGE") {
          const okOrigin = !ev.origin || ev.origin === window.location.origin || /^https:\/\/(cms-pc\.github\.io|cholonglim\.github\.io|script\.google\.com|[\w-]+\.googleusercontent\.com)$/i.test(ev.origin);
          if (!okOrigin) return;
          if (!CMS_BRIDGE_RELAY.iframeListeners) CMS_BRIDGE_RELAY.iframeListeners = {};
          if (d.type === "CMS_GEM_PING") {
            cmsRefreshBridgeRelayStatus_(false, false);
            const routeMode = CMS_BRIDGE_RELAY.routeMode || "offline";
            const ready = routeMode === "local" || routeMode === "local_host" || routeMode === "remote";
            try {
              if (ev.source && !ev.source.closed) {
                ev.source.postMessage({
                  source: "CMS_GEMINI_BRIDGE_EXT",
                  type: "CMS_GEM_EXT_READY",
                  ready: ready,
                  routeMode: routeMode,
                  remoteHost: routeMode === "remote",
                  hostLabel: CMS_BRIDGE_RELAY.remoteHostLabel || "관리자 PC",
                  version: CMS_BRIDGE_RELAY.localExtVersion || CMS_BRIDGE_RELAY.remoteVersion || "2.1.0"
                }, ev.origin && ev.origin !== "null" ? ev.origin : "*");
              }
            } catch (_) {}
            return;
          }
          if (d.type === "CMS_GEM_RUN_AUTO" && d.reqId) {
            CMS_BRIDGE_RELAY.iframeListeners[d.reqId] = { win: ev.source, origin: ev.origin };
            const fwd = Object.assign({}, d, { source: "CMS_PORTAL_WEBAPP" });
            if (CMS_BRIDGE_RELAY.routeMode === "remote") {
              cmsDispatchRemoteBridgeJob_(fwd);
            } else if (CMS_BRIDGE_RELAY.routeMode === "local" || CMS_BRIDGE_RELAY.routeMode === "local_host") {
              try { window.postMessage(fwd, "*"); } catch (_) {}
            } else {
              // 오프라인으로 보일 때도 즉시 1회 상태 갱신 후 원격 제출 시도
              cmsDispatchRemoteBridgeJob_(fwd);
            }
            return;
          }
          if (d.type === "CMS_GEM_CANCEL_AUTO" && d.reqId) {
            if (CMS_BRIDGE_RELAY.activeRemoteJobs[d.reqId]) {
              cmsCancelRemoteBridgeJob_(d.reqId);
            } else {
              try { window.postMessage({ source: "CMS_PORTAL_WEBAPP", type: "CMS_GEM_CANCEL_AUTO", reqId: d.reqId }, "*"); } catch (_) {}
            }
            delete CMS_BRIDGE_RELAY.iframeListeners[d.reqId];
            return;
          }
        }
      });

      // 초기 상태 즉시 동기화: 로컬 확장 핸드셰이크 + 서버 상태 조회
      cmsRecomputeBridgeRoute_(true);
      cmsPostToBridgeExt_({ source: "CMS_PORTAL_WEBAPP", type: "CMS_GEM_PING", internalPing: true });
      setTimeout(function() {
        cmsPostToBridgeExt_({ source: "CMS_PORTAL_WEBAPP", type: "CMS_GEM_PING", internalPing: true });
        cmsRecomputeBridgeRoute_(true);
      }, 450);
      setTimeout(function() {
        if (!CMS_BRIDGE_RELAY.localExtConnected) {
          cmsPostToBridgeExt_({ source: "CMS_PORTAL_WEBAPP", type: "CMS_GEM_PING", internalPing: true });
        }
      }, 1600);
      cmsRefreshBridgeRelayStatus_(false, false);
      if (CMS_BRIDGE_RELAY.statusTimer) clearInterval(CMS_BRIDGE_RELAY.statusTimer);
      CMS_BRIDGE_RELAY.statusTimer = setInterval(function() {
        if (document.hidden) return;
        cmsRefreshBridgeRelayStatus_(false, false);
      }, 28000);
    }
