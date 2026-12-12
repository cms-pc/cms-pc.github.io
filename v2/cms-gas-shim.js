/* =========================================================================
   CMS 평촌 초고속 직결 포털 런타임 브릿지 (cms-gas-shim.js)
   - 기존 교사공지포털 100% 동일 UI·기능을 Google 4중 iframe 밖에서 직접 구동
   - 지연 뷰 모듈 10종은 CDN(./partials/*.gz.b64)에서 0.02초 즉시 로드
   - 모든 서버 RPC(147종)는 HMAC-SHA256 30일 서명 토큰으로 기존 GAS 백엔드 직통 통신
   - 무중단 자동 업데이트 감시(version.json) + 미마운트 모듈 핫스왑 + 상태보존 자동적용
   ========================================================================= */
(function () {
  "use strict";

  var GAS_API_URL = "https://script.google.com/macros/s/AKfycbySbnvHNJoO18RIu8ZrRd7MQxJflIXaMgQNiKn0nEi9nB8NNo3NdlgaghYThL26MAbh/exec";
  var EDGE_API_URL = "https://cms-edge-api.cms-edge-api.workers.dev";
  var TOKEN_KEY = "CMS_V2_TOKEN_V1";
  var AUTH_KEY = "CMS_PORTAL_AUTH_V1";
  var PARTIAL_VERS = {"WeeklyTestView":"20261211_239","NaesinPrepView":"NP_20261211_V33","NaesinOmrView":"NO_20261211_V11","NaesinView":"NS_20261209_V14","NaesinGradeView":"NG_20261210_V1","SchoolVacationView":"SV_20261201_V3","GAttendanceView":"GA_20261211_V15","MAttendanceView":"MA_20261211_V13","StudentTimetableView":"ST_20261210_V8","PortalAdminView":"PA_20261210_V2","TeamChatView":"TC_20261209_V3","AiChatView":"AIC_20261210_V1","AbsenceBoardView":"AB_20261210_V1","AdmissionBoardView":"ADM_20261211_V12","AdmissionDocsView":"ADMD_20261209_V9","MMockView":"MM_20261209_V4","LectureNoteView":"MLN_20261210_V5"};
  var BUILD_TAG = "20261212091243";
  var INDEX_HASH = "9e92ba207c84";

  window.__CMS_STANDALONE_V2__ = true;
  window.__CMS_V2_BUILD__ = BUILD_TAG;
  window.__CMS_EDGE_API_URL__ = EDGE_API_URL;

  // ★ 로그아웃·세션 만료 시 브라우저 푸시 구독 즉시 해지 + 서버 D1 구독 삭제 (비로그인 기기 푸시 0건 보장)
  window.__CMS_PUSH_LOGOUT_CLEANUP__ = function (oldToken) {
    var tok = String(oldToken || "").trim();
    if (!tok) {
      try { tok = localStorage.getItem(TOKEN_KEY) || ""; } catch (_) {}
    }
    var sendLogoutBeacon = function (ep) {
      try {
        if (!EDGE_API_URL) return;
        fetch(EDGE_API_URL, {
          method: "POST",
          mode: "cors",
          keepalive: true,
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: JSON.stringify({ action: "v2_push_logout", endpoint: String(ep || ""), token: tok })
        }).catch(function () {});
      } catch (_) {}
    };
    try {
      if ("serviceWorker" in navigator && "PushManager" in window) {
        return navigator.serviceWorker.getRegistration("/v2/").then(function (r) {
          return r || navigator.serviceWorker.getRegistration();
        }).then(function (reg) {
          if (!reg || !reg.pushManager) {
            if (tok) sendLogoutBeacon("");
            return;
          }
          return reg.pushManager.getSubscription().then(function (sub) {
            var ep = sub && sub.endpoint ? String(sub.endpoint) : "";
            if (ep || tok) sendLogoutBeacon(ep);
            if (sub && typeof sub.unsubscribe === "function") {
              return sub.unsubscribe().catch(function () {});
            }
          });
        }).catch(function () {
          if (tok) sendLogoutBeacon("");
        });
      }
    } catch (_) {}
    if (tok) sendLogoutBeacon("");
    return Promise.resolve();
  };

  // 자동 업데이트용 캐시버스터 파라미터(?_v=...) 주소창에서 즉시 정리
  (function stripReloadBusterParam() {
    try {
      var sp = new URLSearchParams(window.location.search || "");
      if (!sp.has("_v")) return;
      sp.delete("_v");
      var qs = sp.toString();
      window.history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : "") + (window.location.hash || ""));
    } catch (_) {}
  })();

  // 1) 기존 포털 '⚡ 초고속 직결 열기' 버튼으로 넘어온 자동로그인 해시(#v2tok=...&v2ws=...) 즉시 처리
  (function consumeAutoLoginHash() {
    try {
      var h = String(window.location.hash || "").replace(/^#/, "");
      if (!h || h.indexOf("v2tok=") === -1 && h.indexOf("v2ws=") === -1) return;
      var p = new URLSearchParams(h);
      var tok = p.get("v2tok") || "";
      var usr = p.get("v2user") || "";
      var role = p.get("v2role") === "admin" ? "admin" : "teacher";
      var ws = p.get("v2ws") || "";
      if (tok) {
        localStorage.setItem(TOKEN_KEY, tok);
        if (usr || role === "admin") {
          var authObj = {
            role: role,
            teacher: usr || (role === "admin" ? "송예석" : ""),
            loggedInAt: new Date().toISOString().slice(0, 16).replace("T", " "),
            v: 1
          };
          localStorage.setItem(AUTH_KEY, JSON.stringify(authObj));
          if (authObj.teacher) {
            localStorage.setItem("CMS_MIN_TEACHER", authObj.teacher);
            localStorage.setItem("CMS_TC_AUTHOR_V1", authObj.teacher);
          }
        }
      }
      if (ws) window.__CMS_V2_INIT_WS__ = ws;
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch (_) {}
    } catch (_) {}
  })();

  function getToken() {
    try { return String(localStorage.getItem(TOKEN_KEY) || "").trim(); } catch (_) { return ""; }
  }

  function setToken(tok) {
    try {
      if (tok) localStorage.setItem(TOKEN_KEY, String(tok));
      else localStorage.removeItem(TOKEN_KEY);
    } catch (_) {}
  }

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function postSingleUrl(url, payload, timeoutMs) {
    var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
    var tm = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, timeoutMs || 35000) : null;
    var opts = {
      method: "POST",
      mode: "cors",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    };
    if (ctrl) opts.signal = ctrl.signal;
    return fetch(url, opts).then(function (resp) {
      if (tm) clearTimeout(tm);
      return resp.text().then(function (txt) {
        var json = null;
        try { json = JSON.parse(txt); } catch (_) {
          throw new Error("서버 응답 해석 실패 (HTTP " + resp.status + ")");
        }
        return json;
      });
    }, function (err) {
      if (tm) clearTimeout(tm);
      if (err && (err.name === "AbortError" || /aborted/i.test(String(err.message || "")))) {
        throw new Error("서버 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.");
      }
      throw err;
    });
  }

  var TEACHER_PUSH_EDGE_METHODS = {
    getTeacherPushCenter: 1, getTeacherPushUnreadCount: 1,
    registerTeacherPushSub: 1, unregisterTeacherPushSub: 1,
    saveTeacherPushPrefs: 1, sendMyTestPush: 1,
    publishTeacherPushNotice: 1, markTeacherNoticeRead: 1,
    remindUnreadTeacherNotice: 1, deleteTeacherPushNotice: 1,
    adminToggleTeacherPush: 1
  };

  function postGas(payload) {
    var isPushEdgeOnly = Boolean(payload && payload.action === "v2_rpc" && TEACHER_PUSH_EDGE_METHODS[payload.method]);
    var isReadOrAuth = !payload || payload.action !== "v2_rpc" || payload.method === "getTeamChatBundle" || Object.prototype.hasOwnProperty.call(PORTAL_READ_FORCE_IDX, payload.method);
    var isChunkUpload = Boolean(payload && payload.action === "v2_rpc" && (payload.method === "uploadGAttHandoutFileChunk" || payload.method === "uploadMAttHandoutFileChunk" || payload.method === "uploadTeamChatFileChunk"));
    if (EDGE_API_URL) {
      return postSingleUrl(EDGE_API_URL, payload, isChunkUpload ? 60000 : (isReadOrAuth ? 30000 : 45000)).catch(function (edgeErr) {
        // ★ 비멱등 쓰기(저장·삭제) 및 Edge 전용 푸시 RPC는 GAS 자동 재전송 차단
        if (!isReadOrAuth || isPushEdgeOnly) throw edgeErr;
        console.warn("[V2] Edge API fallback -> GAS:", edgeErr && edgeErr.message ? edgeErr.message : edgeErr);
        return postSingleUrl(GAS_API_URL, payload, 40000);
      });
    }
    return postSingleUrl(GAS_API_URL, payload, 40000);
  }

  function handleAuthExpired() {
    var prevTok = getToken();
    try { if (typeof window.__CMS_PUSH_LOGOUT_CLEANUP__ === "function") window.__CMS_PUSH_LOGOUT_CLEANUP__(prevTok); } catch (_) {}
    setToken("");
    clearPortalRpcMem();
    portalIdbClearAll();
    try { localStorage.removeItem(AUTH_KEY); } catch (_) {}
    try { sessionStorage.removeItem("CMS_CTC_MAP_SS_V1"); } catch (_) {}
    try { if (typeof window.__CMS_CLEAR_CONTACTS_CACHE__ === "function") window.__CMS_CLEAR_CONTACTS_CACHE__(); } catch (_) {}
    try {
      if (typeof window.applyPortalAuthToUI_ === "function") {
        window.applyPortalAuthToUI_();
      } else {
        var ov = document.getElementById("portalLoginOverlay");
        if (ov) ov.classList.add("open");
      }
    } catch (_) {}
  }

  var partialMemCache = {};
  var rpcInflight = {};
  var rpcMemCache = {};
  var PORTAL_MEM_TTL_MS = 20000;
  var PORTAL_IDB_NAME = "CMS_V2_PORTAL_SWR_V1";
  var PORTAL_IDB_STORE = "kv";
  var PORTAL_IDB_TTL_MS = 10 * 60 * 1000;
  var PORTAL_IDB_REVALIDATE_MS = 18000;
  var PORTAL_WRITE_SHIELD_KEY = "CMS_V2_PORTAL_WRITE_TS";
  var PORTAL_WRITE_SHIELD_MAP_KEY = "CMS_V2_PORTAL_WRITE_MAP_V1";
  var portalIdbProm = null;
  var portalPrefetchStarted = false;

  var PORTAL_READ_FORCE_IDX = {
    getPortalData: 0, getNaesinOmrBootData: 0, getNaesinData: 1, getNaesinGradeBootstrap: 1,
    getSchoolVacationData: 0, getGAttendanceBootData: 0, getGAttendanceData: 1,
    getGAttendanceExtraData: 0, getGAttTaskMeta: 0, getGAttTaskChecks: -1,
    getMAttendanceData: 0, getMMockBootstrap: 0, getWeeklyTestBootstrap: 0, getNaesinPrepBootData: 0,
    getStudentTimetableMeta: 0, getStudentContactsBundle: 0, getBridgeRelayStatus: 0,
    getNaesinPrepStudentsLite: 0, getNaesinPrepBoosterStudents: -1, getNaesinClinicBankLight: 0,
    getNaesinBoosterBriefingSummary: 1,
    getWeeklyTestDomainBank: 1, getNaesinOmrSubjQueue: 1, webAdminBootstrap: 1,
    checkGAttendanceRev: -1, checkMAttendanceRev: -1, getTeamGithubCollaborators: -1,
    getNaesinOmrPrepExamById: -1, getNaesinOmrWrongSetById: -1,
    getNaesinOmrWrongImages: -1, getWeeklyTestImages: -1,
    getGAttHandoutFile: -1, getMAttHandoutFile: -1, getTeamChatFile: -1,
    getAbsenceBoardData: 0, getAdmissionPredictionBoard: 0, getAdmissionDocsBootstrap: 0,
    listAdmissionPredictionSnapshots: -1, getKmoPredictionBoard: 0,
    listMathLectureNotes: 0, getMathLectureNoteDetail: -1,
    getPublishedMathLectureNotesIndex: 0, getPublishedMathLectureNoteForStudent: -1,
    searchMathLectureBankProblems: -1, fetchMathVideoTranscript: -1,
    getRemedialWorksheetById: -1,
    getTeacherPushCenter: -1, getTeacherPushUnreadCount: -1
  };

  // 브라우저 IndexedDB 영구 SWR 대상 (실시간 폴링·채팅·대용량 블롭 제외 -> 안전하게 0.01초 즉시 부팅!)
  var PORTAL_IDB_SWR_METHODS = {
    getPortalData: 1, getNaesinOmrBootData: 1, getNaesinData: 1, getNaesinGradeBootstrap: 1,
    getSchoolVacationData: 1, getGAttendanceBootData: 1, getGAttendanceExtraData: 1, getGAttTaskMeta: 1,
    getMAttendanceData: 1, getMMockBootstrap: 1, getNaesinPrepBootData: 1,
    getStudentTimetableMeta: 1, getStudentContactsBundle: 1,
    getNaesinPrepStudentsLite: 1, getNaesinPrepBoosterStudents: 1, getNaesinClinicBankLight: 1,
    getNaesinBoosterBriefingSummary: 1, webAdminBootstrap: 1,
    getAbsenceBoardData: 1, getAdmissionPredictionBoard: 1, getAdmissionDocsBootstrap: 1,
    listAdmissionPredictionSnapshots: 1, getKmoPredictionBoard: 1,
    listMathLectureNotes: 1, getPublishedMathLectureNotesIndex: 1
  };

  function openPortalIdb() {
    if (portalIdbProm) return portalIdbProm;
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    portalIdbProm = new Promise(function (resolve) {
      try {
        var req = indexedDB.open(PORTAL_IDB_NAME, 1);
        req.onupgradeneeded = function () {
          try { if (!req.result.objectStoreNames.contains(PORTAL_IDB_STORE)) req.result.createObjectStore(PORTAL_IDB_STORE); } catch (_) {}
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) { resolve(null); }
    });
    return portalIdbProm;
  }

  function portalIdbGet(key) {
    return openPortalIdb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(PORTAL_IDB_STORE, "readonly");
          var r = tx.objectStore(PORTAL_IDB_STORE).get(key);
          r.onsuccess = function () { resolve(r.result || null); };
          r.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
    });
  }

  function portalIdbSet(key, res) {
    return openPortalIdb().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(PORTAL_IDB_STORE, "readwrite");
        tx.objectStore(PORTAL_IDB_STORE).put({ ts: Date.now(), res: res }, key);
      } catch (_) {}
    });
  }

  function getPortalMethodGroup(method) {
    var m = String(method || "");
    if (m === "getPortalData" || m === "webAdminBootstrap" || m === "getStudentTimetableMeta") return "portal";
    if (m === "getAbsenceBoardData") return "absence";
    if (m === "getGAttendanceBootData" || m === "getGAttendanceData" || m === "getGAttendanceExtraData" || m === "getGAttTaskMeta" || m === "getGAttTaskChecks" || m === "checkGAttendanceRev") return "gatt";
    if (m === "getMAttendanceData" || m === "checkMAttendanceRev") return "matt";
    if (m === "getNaesinGradeBootstrap") return "naesin_grade";
    if (/^getNaesin/i.test(m)) return "naesin";
    if (/Admission/i.test(m)) return "admission";
    if (m === "getKmoPredictionBoard") return "kmo";
    if (m === "getMMockBootstrap") return "mmock";
    if (/WeeklyTest/i.test(m)) return "weekly";
    if (/TeamChat|TeamGithub/i.test(m)) return "teamchat";
    if (/MathLectureNote/i.test(m)) return "lecture";
    if (/Remedial/i.test(m)) return "remedial";
    if (m === "getStudentContactsBundle") return "contacts";
    if (m === "getSchoolVacationData") return "vacation";
    return "other";
  }

  function getWriteInvalidationGroups(method) {
    var m = String(method || "");
    if (/NaesinAttendance/i.test(m)) return ["naesin", "gatt", "matt", "absence"];
    if (/NaesinGrade/i.test(m)) return ["naesin_grade", "admission"];
    if (/Naesin/i.test(m)) return ["naesin"];
    if (/GAttTask/i.test(m)) return ["gatt"];
    if (/GAttendance|GAtt|VideoWeekBlock/i.test(m)) return ["gatt", "absence"];
    if (/MAttendance|MAtt/i.test(m)) return ["matt", "absence"];
    if (/Admission/i.test(m)) return ["admission"];
    if (/Kmo/i.test(m)) return ["kmo"];
    if (/MMock/i.test(m)) return ["mmock"];
    if (/TeamChat|TeamAiTicket|TeamTicket|TeamGithub|TeamKakao|MyLocalAi/i.test(m)) return ["teamchat"];
    if (/WeeklyTest|WtPhone|MasterBankSheet/i.test(m)) return ["weekly"];
    if (/MathLectureNote/i.test(m)) return ["lecture"];
    if (/Remedial/i.test(m)) return ["remedial"];
    if (/StudentContact/i.test(m)) return ["contacts"];
    if (/SchoolVacation|AcademicYear/i.test(m)) return ["vacation"];
    if (/webAdmin|admin|PortalShortUrl/i.test(m)) return ["portal"];
    return ["*"];
  }

  function portalIdbClearAll() {
    return openPortalIdb().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(PORTAL_IDB_STORE, "readwrite");
        tx.objectStore(PORTAL_IDB_STORE).clear();
      } catch (_) {}
    });
  }

  function portalIdbDeleteGroups(groups) {
    if (!groups || !groups.length || groups.indexOf("*") !== -1) return portalIdbClearAll();
    var gSet = {};
    for (var i = 0; i < groups.length; i++) gSet[groups[i]] = 1;
    return openPortalIdb().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(PORTAL_IDB_STORE, "readwrite");
        var store = tx.objectStore(PORTAL_IDB_STORE);
        if (typeof store.getAllKeys === "function") {
          var req = store.getAllKeys();
          req.onsuccess = function () {
            var keys = req.result || [];
            for (var k = 0; k < keys.length; k++) {
              var keyStr = String(keys[k] || "");
              var parts = keyStr.split("|");
              var mName = parts.length >= 2 ? parts[1] : "";
              if (gSet[getPortalMethodGroup(mName)]) {
                try { store.delete(keyStr); } catch (_) {}
              }
            }
          };
        } else {
          store.clear();
        }
      } catch (_) {}
    });
  }

  function hasRecentPortalWrite(method) {
    try {
      var now = Date.now();
      var globalTs = Number(localStorage.getItem(PORTAL_WRITE_SHIELD_KEY) || 0);
      if (globalTs > 0 && (now - globalTs) < 15000) return true;
      var raw = localStorage.getItem(PORTAL_WRITE_SHIELD_MAP_KEY);
      if (!raw) return false;
      var map = JSON.parse(raw);
      if (!map || typeof map !== "object") return false;
      var grp = getPortalMethodGroup(method);
      var gTs = Number(map[grp] || 0);
      return gTs > 0 && (now - gTs) < 15000;
    } catch (_) { return false; }
  }

  function markPortalWriteGroups(groups) {
    var now = Date.now();
    if (!groups || !groups.length || groups.indexOf("*") !== -1) {
      try { localStorage.setItem(PORTAL_WRITE_SHIELD_KEY, String(now)); } catch (_) {}
      return;
    }
    try {
      var map = {};
      try {
        var prev = JSON.parse(localStorage.getItem(PORTAL_WRITE_SHIELD_MAP_KEY) || "{}");
        if (prev && typeof prev === "object") {
          Object.keys(prev).forEach(function (k) {
            if (now - Number(prev[k] || 0) < 30000) map[k] = prev[k];
          });
        }
      } catch (_) {}
      for (var i = 0; i < groups.length; i++) map[groups[i]] = now;
      localStorage.setItem(PORTAL_WRITE_SHIELD_MAP_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function clearPortalRpcMem(groups) {
    if (!groups || !groups.length || groups.indexOf("*") !== -1) {
      rpcMemCache = {};
      return;
    }
    var gSet = {};
    for (var i = 0; i < groups.length; i++) gSet[groups[i]] = 1;
    Object.keys(rpcMemCache).forEach(function (k) {
      var mName = String(k || "").split("|")[0];
      if (gSet[getPortalMethodGroup(mName)]) delete rpcMemCache[k];
    });
  }
  window.__CMS_CLEAR_PORTAL_RPC_MEM__ = function () {
    clearPortalRpcMem(["*"]);
    portalIdbClearAll();
  };

  function isPortalForceArg(val) {
    if (val === true) return true;
    if (val && typeof val === "object") return Boolean(val.forceRefresh || val.force);
    return false;
  }

  function buildPortalCacheKey(method, args, forceIdx) {
    var normArgs = (args || []).slice();
    if (forceIdx >= 0) {
      var v = normArgs[forceIdx];
      if (method === "getAbsenceBoardData") {
        var o = (v && typeof v === "object") ? v : {};
        normArgs[forceIdx] = { date: String(o.date || ""), rangeMode: String(o.rangeMode || "day"), forceRefresh: false };
      } else if (method === "getAdmissionPredictionBoard") {
        normArgs[forceIdx] = false;
      } else if (v && typeof v === "object") {
        var cp = {};
        Object.keys(v).sort().forEach(function (k) { cp[k] = (k === "forceRefresh" || k === "force") ? false : v[k]; });
        normArgs[forceIdx] = cp;
      } else {
        normArgs[forceIdx] = false;
      }
    }
    return method + "|" + JSON.stringify(normArgs);
  }

  function fetchPortalRpcNetwork(tok, method, args, hasReadRule, forceIdx, cacheKey) {
    var p = postGas({
      action: "v2_rpc",
      token: tok,
      method: method,
      args: args
    }).then(function (res) {
      if (cacheKey) delete rpcInflight[cacheKey];
      if (hasReadRule && res && res.success && res.result && res.result.success !== false) {
        var normKey = buildPortalCacheKey(method, args, forceIdx);
        rpcMemCache[normKey] = { ts: Date.now(), res: res };
        if (PORTAL_IDB_SWR_METHODS[method]) {
          portalIdbSet("v2|" + normKey, res);
        }
      } else if (!hasReadRule && res && res.success && method !== "getTeamChatBundle" && method !== "revalidatePortalDataIfChanged" && method !== "v2Me" && method !== "issueParentHubPreviewTicket" && method !== "issueExtTeacherSessionToken" && method !== "getTeamTicketPrediction" && method !== "scanAdmissionSchoolGuideline" && method !== "pollBridgeRelayJob" && method !== "pollCreverseAttendanceJob" && method !== "submitBridgeRelayJob" && method !== "cancelBridgeRelayJob") {
        var invGroups = getWriteInvalidationGroups(method);
        clearPortalRpcMem(invGroups);
        portalIdbDeleteGroups(invGroups);
        markPortalWriteGroups(invGroups);
      }
      return res;
    }, function (err) {
      if (cacheKey) delete rpcInflight[cacheKey];
      throw err;
    });

    if (hasReadRule && cacheKey) {
      rpcInflight[cacheKey] = p;
    }
    return p;
  }

  function runPortalRpcPromise(tok, method, args) {
    var hasReadRule = Object.prototype.hasOwnProperty.call(PORTAL_READ_FORCE_IDX, method);
    var forceIdx = hasReadRule ? PORTAL_READ_FORCE_IDX[method] : -1;
    var isForce = hasReadRule && forceIdx >= 0 && isPortalForceArg(args && args[forceIdx]);
    var cacheKey = hasReadRule ? buildPortalCacheKey(method, args, forceIdx) : "";
    var recentWrite = hasRecentPortalWrite(method);

    if (hasReadRule && !isForce && !recentWrite) {
      var mem = rpcMemCache[cacheKey];
      if (mem && Date.now() - mem.ts < PORTAL_MEM_TTL_MS) {
        return Promise.resolve(mem.res);
      }
      if (rpcInflight[cacheKey]) {
        return rpcInflight[cacheKey];
      }
      if (PORTAL_IDB_SWR_METHODS[method]) {
        return portalIdbGet("v2|" + cacheKey).then(function (rec) {
          if (rec && rec.res && rec.res.success && Date.now() - (rec.ts || 0) < PORTAL_IDB_TTL_MS) {
            rpcMemCache[cacheKey] = { ts: Date.now(), res: rec.res };
            if (Date.now() - (rec.ts || 0) > PORTAL_IDB_REVALIDATE_MS && !rpcInflight[cacheKey]) {
              fetchPortalRpcNetwork(tok, method, args, hasReadRule, forceIdx, cacheKey).catch(function () {});
            }
            return rec.res;
          }
          return fetchPortalRpcNetwork(tok, method, args, hasReadRule, forceIdx, cacheKey);
        }, function () {
          return fetchPortalRpcNetwork(tok, method, args, hasReadRule, forceIdx, cacheKey);
        });
      }
    }

    return fetchPortalRpcNetwork(tok, method, args, hasReadRule, forceIdx, isForce ? "" : cacheKey);
  }

  // 2) HTML 파싱 시작 직후(<head> 4번째 줄) getPortalData 선제 예열 발사 (파싱과 네트워크 완전 병렬!)
  //    + 부팅 유휴시간에 2단계(Tier 1 경량 핫 탭 2.4초 -> Tier 2 대형 모듈 8.5초) 분할 사전 적재
  function scheduleIdlePortalPrefetch() {
    if (portalPrefetchStarted) return;
    var tok = getToken();
    if (!tok) return;
    try {
      var conn = navigator && navigator.connection;
      if (conn && (conn.saveData || /2g/i.test(String(conn.effectiveType || "")))) return;
    } catch (_) {}
    portalPrefetchStarted = true;

    function runPartialQueue(list, concurrency) {
      var idx = 0;
      var next = function () {
        if (idx >= list.length) return Promise.resolve();
        if (!getToken() || (document && document.visibilityState === "hidden")) return Promise.resolve();
        var name = list[idx++];
        return fetchCdnPartial(name).catch(function () {}).then(next);
      };
      var workers = [];
      for (var w = 0; w < (concurrency || 2); w++) workers.push(next());
      return Promise.all(workers);
    }

    function runRpcQueue(list, concurrency) {
      var idx = 0;
      var next = function () {
        if (idx >= list.length) return Promise.resolve();
        var curTok = getToken();
        if (!curTok || (document && document.visibilityState === "hidden")) return Promise.resolve();
        var job = list[idx++];
        var fIdx = PORTAL_READ_FORCE_IDX[job.m];
        var cKey = buildPortalCacheKey(job.m, job.a, fIdx);
        if (rpcMemCache[cKey] && Date.now() - rpcMemCache[cKey].ts < 120000) return next();
        if (hasRecentPortalWrite(job.m)) return next();
        return portalIdbGet("v2|" + cKey).then(function (rec) {
          if (rec && rec.res && rec.res.success && Date.now() - (rec.ts || 0) < 120000) {
            rpcMemCache[cKey] = { ts: rec.ts, res: rec.res };
            return null;
          }
          return fetchPortalRpcNetwork(curTok, job.m, job.a, true, fIdx, cKey).catch(function () {});
        }, function () { return null; }).then(function () {
          return new Promise(function (res) { setTimeout(res, 75); });
        }).then(next);
      };
      var workers = [];
      for (var w = 0; w < (concurrency || 2); w++) workers.push(next());
      return Promise.all(workers);
    }

    var runTier1 = function () {
      try {
        if (!getToken() || (document && document.visibilityState === "hidden")) return;
        var tier1Partials = [
          "GAttendanceView", "MAttendanceView", "AbsenceBoardView",
          "AdmissionBoardView", "LectureNoteView"
        ].filter(function (n) { return Object.prototype.hasOwnProperty.call(PARTIAL_VERS, n); });
        var tier1Rpcs = [
          { m: "getAbsenceBoardData", a: [{ date: "", rangeMode: "day", forceRefresh: false }] },
          { m: "getGAttendanceBootData", a: [false] },
          { m: "getMAttendanceData", a: [false] },
          { m: "getAdmissionPredictionBoard", a: [{ forceRefresh: false }] },
          { m: "getKmoPredictionBoard", a: [false] }
        ];
        runPartialQueue(tier1Partials, 2).then(function () {
          return runRpcQueue(tier1Rpcs, 2);
        });
      } catch (_) {}
    };

    var runTier2 = function () {
      try {
        if (!getToken() || (document && document.visibilityState === "hidden")) return;
        var tier2Partials = [
          "AdmissionDocsView", "NaesinView", "NaesinOmrView",
          "NaesinGradeView", "MMockView", "TeamChatView", "WeeklyTestView"
        ].filter(function (n) { return Object.prototype.hasOwnProperty.call(PARTIAL_VERS, n); });
        var tier2Rpcs = [
          { m: "getAdmissionDocsBootstrap", a: [false] },
          { m: "getNaesinData", a: ["2026_2_FINAL", false] },
          { m: "getMMockBootstrap", a: [false] },
          { m: "getNaesinGradeBootstrap", a: ["", false, "G"] }
        ];
        runPartialQueue(tier2Partials, 1).then(function () {
          return runRpcQueue(tier2Rpcs, 1);
        });
      } catch (_) {}
    };

    setTimeout(function () {
      if (typeof window.requestIdleCallback === "function") {
        try { window.requestIdleCallback(runTier1, { timeout: 3000 }); } catch (_) { runTier1(); }
      } else {
        runTier1();
      }
    }, 2400);

    setTimeout(function () {
      if (typeof window.requestIdleCallback === "function") {
        try { window.requestIdleCallback(runTier2, { timeout: 5000 }); } catch (_) { runTier2(); }
      } else {
        runTier2();
      }
    }, 8500);
  }

  (function speculativePortalBoot() {
    try {
      var t = getToken();
      if (t) {
        runPortalRpcPromise(t, "getPortalData", [false]).catch(function () {});
        scheduleIdlePortalPrefetch();
      }
    } catch (_) {}
  })();

  // 3) 초고속 로컬 캐시 서비스 워커 등록 (고정 ./sw.js + updateViaCache:"none"으로 구버전 고착 원천 차단!)
  try {
    if ("serviceWorker" in navigator && location.protocol === "https:") {
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        regs.forEach(function (r) {
          var u = (r.active && r.active.scriptURL) || (r.installing && r.installing.scriptURL) || "";
          if (u.indexOf("/v2/sw.js?") !== -1) r.unregister().catch(function () {});
        });
      }).catch(function () {});
      navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then(function (reg) {
        if (reg && typeof reg.update === "function") reg.update().catch(function () {});
      }).catch(function () {});
    }
  } catch (_) {}

  var partialInflight = {};

  function fetchCdnPartialLegacyB64(key, ver) {
    var url = "./partials/" + encodeURIComponent(key) + ".gz.b64?v=" + encodeURIComponent(ver);
    return fetch(url, { cache: "force-cache" }).then(function (resp) {
      if (!resp.ok) throw new Error("CDN 모듈 로드 실패 (" + key + ", HTTP " + resp.status + ")");
      return resp.text();
    }).then(function (b64) {
      var clean = String(b64 || "").trim();
      if (!clean) throw new Error("빈 뷰 모듈 응답: " + key);
      var entry = { htmlGzB64: clean };
      partialMemCache[key + "|" + ver] = entry;
      return { success: true, name: key, version: ver, htmlGzB64: clean };
    });
  }

  function fetchCdnPartial(name) {
    var key = String(name || "").trim();
    if (!key || !Object.prototype.hasOwnProperty.call(PARTIAL_VERS, key)) {
      return Promise.resolve({ success: false, message: "지원하지 않는 뷰 모듈입니다: " + key });
    }
    var ver = String(PARTIAL_VERS[key] || "1");
    var cacheKey = key + "|" + ver;
    var cached = partialMemCache[cacheKey];
    if (cached) {
      return Promise.resolve(cached.html
        ? { success: true, name: key, version: ver, html: cached.html }
        : { success: true, name: key, version: ver, htmlGzB64: cached.htmlGzB64 });
    }
    if (partialInflight[cacheKey]) return partialInflight[cacheKey];

    var p;
    if (typeof DecompressionStream === "function" && typeof Response === "function") {
      var gzUrl = "./partials/" + encodeURIComponent(key) + ".gz?v=" + encodeURIComponent(ver);
      p = fetch(gzUrl, { cache: "force-cache" }).then(function (resp) {
        if (!resp.ok || !resp.body) throw new Error("HTTP " + resp.status);
        return new Response(resp.body.pipeThrough(new DecompressionStream("gzip"))).text();
      }).then(function (rawHtml) {
        if (!rawHtml || rawHtml.length < 1000) throw new Error("empty stream");
        partialMemCache[cacheKey] = { html: rawHtml };
        return { success: true, name: key, version: ver, html: rawHtml };
      }).catch(function () {
        return fetchCdnPartialLegacyB64(key, ver);
      });
    } else {
      p = fetchCdnPartialLegacyB64(key, ver);
    }

    partialInflight[cacheKey] = p.then(function (res) {
      delete partialInflight[cacheKey];
      return res;
    }, function (err) {
      delete partialInflight[cacheKey];
      throw err;
    });
    return partialInflight[cacheKey];
  }

  function invokeMethod(method, args, onOk, onErr, userObj) {
    var succeed = function (val) {
      if (typeof onOk === "function") {
        try { onOk(val, userObj); } catch (e) { console.error("[V2] onSuccess error in " + method, e); }
      }
    };
    var fail = function (err) {
      var errObj = err instanceof Error ? err : new Error(String(err || "요청 실패"));
      if (typeof onErr === "function") {
        try { onErr(errObj, userObj); } catch (e) { console.error("[V2] onFailure error in " + method, e); }
      } else {
        console.error("[V2] Unhandled RPC error in " + method + ":", errObj);
      }
    };

    // A) 지연 뷰 모듈 10종 -> GitHub/Fastly CDN에서 0.02초 직통 로드!
    if (method === "getPortalDeferredPartial") {
      fetchCdnPartial(args[0]).then(succeed, fail);
      return;
    }

    // B) 기존 포털 로그인 -> v2_auth로 인증하고 30일 HMAC 토큰 저장!
    if (method === "loginPortalAccount") {
      var p = args[0] || {};
      postGas({
        action: "v2_auth",
        mode: p.mode || "teacher",
        teacherName: p.teacherName || "",
        password: p.password || ""
      }).then(function (res) {
        if (res && res.success && res.token) {
          setToken(res.token);
          portalPrefetchStarted = false;
          scheduleIdlePortalPrefetch();
        }
        succeed(res);
      }, fail);
      return;
    }

    var tok = getToken();

    // C) 최초 미로그인 상태에서 부팅 시 -> 선생님 이름 목록만 안전 조회해 로그인 창 즉시 표시
    if (!tok) {
      if (method === "getPortalData") {
        postGas({ action: "v2_boot_public" }).then(function (pub) {
          succeed({
            success: true,
            _v2PreLoginStub: true,
            updatedAt: "",
            today: todayIso(),
            sheetUrl: "",
            portalUrl: GAS_API_URL,
            adminUrl: GAS_API_URL + "?mode=admin",
            isStagingPreview: false,
            hasAdminPin: true,
            config: { title: "CMS 평촌 교사 포털", subtitle: "초고속 직결 모드" },
            links: [],
            folders: [],
            weeks: [],
            dates: [],
            groups: [],
            timetableBlocks: [],
            dailyNotices: [],
            schedules: [],
            duties: { video: [], examMaker: [], dps: [], examDist: [], dailyRoutine: [], rules: [] },
            teachers: (pub && Array.isArray(pub.teachers)) ? pub.teachers : [],
            naesinBrief: { success: false, byDate: {} }
          });
        }, fail);
        return;
      }
      if (method === "revalidatePortalDataIfChanged") {
        succeed({ success: true, changed: false });
        return;
      }
      if (method === "getBridgeRelayStatus") {
        succeed({ success: true, online: false, hostLabel: "", jobs: [] });
        return;
      }
      handleAuthExpired();
      fail(new Error("로그인이 필요합니다."));
      return;
    }

    // D) 모든 인증된 서버 RPC -> Cloudflare 엣지(선제 예열 + 중복 제거 + 20초 RAM 캐시) + 전역 로딩 HUD 자동 연동
    var rpcHudId = 0;
    try {
      if (typeof window.__CMS_RPC_HUD_START__ === "function") {
        rpcHudId = window.__CMS_RPC_HUD_START__(method, args);
      }
    } catch (_) {}
    var endRpcHud = function () {
      if (!rpcHudId) return;
      var idToEnd = rpcHudId;
      rpcHudId = 0;
      try {
        if (typeof window.__CMS_RPC_HUD_END__ === "function") window.__CMS_RPC_HUD_END__(idToEnd);
      } catch (_) {}
    };
    runPortalRpcPromise(tok, method, args).then(function (res) {
      endRpcHud();
      if (res && res.authExpired) {
        handleAuthExpired();
        fail(new Error(res.message || "로그인 세션이 만료되었습니다."));
        return;
      }
      if (!res || !res.success) {
        fail(new Error((res && res.message) || "서버 호출 실패 (" + method + ")"));
        return;
      }
      succeed(res.result);
    }, function (err) {
      endRpcHud();
      fail(err);
    });
  }

  function createRunner(onOk, onErr, userObj) {
    var base = {};
    return new Proxy(base, {
      get: function (_target, prop) {
        if (prop === "withSuccessHandler") {
          return function (fn) { return createRunner(fn, onErr, userObj); };
        }
        if (prop === "withFailureHandler") {
          return function (fn) { return createRunner(onOk, fn, userObj); };
        }
        if (prop === "withUserObject") {
          return function (obj) { return createRunner(onOk, onErr, obj); };
        }
        if (typeof prop === "symbol" || prop === "then") return undefined;
        return function () {
          var args = Array.prototype.slice.call(arguments);
          invokeMethod(String(prop), args, onOk, onErr, userObj);
        };
      }
    });
  }

  // google.script.url.getLocation 에뮬레이션
  function getUrlLocation(cb) {
    if (typeof cb !== "function") return;
    var params = {};
    var paramsArr = {};
    try {
      var sp = new URLSearchParams(window.location.search || "");
      sp.forEach(function (v, k) {
        if (!(k in params)) params[k] = v;
        if (!paramsArr[k]) paramsArr[k] = [];
        paramsArr[k].push(v);
      });
    } catch (_) {}
    cb({
      hash: String(window.location.hash || "").replace(/^#/, ""),
      parameter: params,
      parameters: paramsArr
    });
  }

  window.google = window.google || {};
  window.google.script = {
    run: createRunner(null, null, undefined),
    url: { getLocation: getUrlLocation },
    host: { close: function () {}, setHeight: function () {}, setWidth: function () {} }
  };

  // 포털 부팅 완료 후 전달된 초기 워크스페이스(v2ws) 자동 이동
  window.addEventListener("DOMContentLoaded", function () {
    var ws = window.__CMS_V2_INIT_WS__;
    if (!ws || ws === "portal") return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (typeof window.switchGlobalWorkspace === "function") {
        clearInterval(timer);
        try {
          if (ws === "naesin_today") window.switchGlobalWorkspace("naesin_today");
          else window.switchGlobalWorkspace(ws);
        } catch (_) {}
      } else if (tries > 50) {
        clearInterval(timer);
      }
    }, 120);
  });

  // =========================================================================
  // ★ 무중단 자동 업데이트 감시기 (새 배포 시 F5 새로고침 없이 자동 반영)
  //   - 미열람 지연 뷰만 변경 시 0-리로드 메모리 핫스왑
  //   - 활성 화면/핵심 코드 변경 시 작업 방해 없이 상태 보존 후 자동 반영
  // =========================================================================
  (function initZeroRefreshAutoUpdater() {
    var lastCheckMs = 0;
    var pendingBuildTag = "";
    var userDeferred = false;
    var countdownTimer = null;
    var applying = false;

    function isUserBusyNow() {
      try {
        var ae = document.activeElement;
        if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT" || ae.isContentEditable)) {
          return true;
        }
        if (typeof window.isPortalAdminDirty === "function" && window.isPortalAdminDirty()) return true;
        if (typeof window.NO_STATE !== "undefined" && window.NO_STATE) {
          if (window.NO_STATE.camStream || window.NO_STATE.quickDrawer || window.NO_STATE.wrongSlotModal) return true;
          if (window.NO_STATE.tab === "scan" && Array.isArray(window.NO_STATE.scanQueue) && window.NO_STATE.scanQueue.some(function (q) { return !q.saved; })) return true;
        }
        if (typeof window.NG_STATE !== "undefined" && window.NG_STATE && window.NG_STATE.dirtyCells && Object.keys(window.NG_STATE.dirtyCells).length > 0) return true;
        if (typeof window.GA_SYNC !== "undefined" && window.GA_SYNC && window.GA_SYNC.pendingMap && Object.keys(window.GA_SYNC.pendingMap).length > 0) return true;
        if (document.querySelector(".portal-auth-modal.open, .modal.open, .pa-modal-backdrop.open")) return true;
      } catch (_) {}
      return false;
    }

    function savePlaceBeforeReload() {
      try {
        var st = (typeof window.STATE !== "undefined" && window.STATE) ? window.STATE : null;
        if (!st) return;
        sessionStorage.setItem("CMS_AUTO_RELOAD_RESTORE_V1", JSON.stringify({
          workspace: st.workspace || "portal",
          view: st.view || "daily",
          selectedDate: st.selectedDate || "",
          selectedWeek: st.selectedWeek || "",
          calYear: st.calYear || 0,
          calMonth: st.calMonth || 0,
          ts: Date.now()
        }));
      } catch (_) {}
    }

    function purgeSwCachesAndReload(newTag) {
      if (applying) return;
      applying = true;
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
      savePlaceBeforeReload();
      var doNav = function () {
        try {
          var sp = new URLSearchParams(window.location.search || "");
          sp.set("_v", String(newTag || Date.now()));
          window.location.replace(window.location.pathname + "?" + sp.toString() + (window.location.hash || ""));
        } catch (_) {
          window.location.reload();
        }
      };
      try {
        if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: "CMS_PURGE_SW_CACHES" });
        }
        if ("caches" in window) {
          caches.keys().then(function (keys) {
            return Promise.all(keys.filter(function (k) { return k.indexOf("cms-v2-sw-") === 0; }).map(function (k) { return caches.delete(k); }));
          }).then(function () { setTimeout(doNav, 80); }, function () { setTimeout(doNav, 80); });
          return;
        }
      } catch (_) {}
      setTimeout(doNav, 80);
    }

    function ensureUpdateBannerEl() {
      var el = document.getElementById("cmsAutoUpdatePill");
      if (el) return el;
      el = document.createElement("div");
      el.id = "cmsAutoUpdatePill";
      el.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:99999;display:flex;align-items:center;gap:8px;padding:9px 13px;border-radius:12px;background:#0f172a;color:#ffffff;font-family:inherit;font-size:12.5px;font-weight:700;box-shadow:0 10px 28px rgba(15,23,42,0.28);border:1px solid rgba(148,163,184,0.28);";
      document.body.appendChild(el);
      return el;
    }

    function showUpdatePrompt(newTag, autoCountdown) {
      if (!document.body) return;
      var el = ensureUpdateBannerEl();
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
      if (autoCountdown && !userDeferred && !isUserBusyNow()) {
        var sec = 3;
        var renderCd = function () {
          el.innerHTML =
            '<span>새 업데이트 감지 · <strong>' + sec + '초</strong> 후 자동 반영</span>' +
            '<button type="button" id="cmsUpdNowBtn" style="border:none;background:#3b82f6;color:#fff;font-weight:700;font-size:11.5px;padding:4px 9px;border-radius:7px;cursor:pointer;">지금 반영</button>' +
            '<button type="button" id="cmsUpdLaterBtn" style="border:1px solid rgba(255,255,255,0.25);background:transparent;color:#cbd5e1;font-weight:600;font-size:11.5px;padding:4px 8px;border-radius:7px;cursor:pointer;">보류</button>';
          var nowB = document.getElementById("cmsUpdNowBtn");
          var latB = document.getElementById("cmsUpdLaterBtn");
          if (nowB) nowB.onclick = function () { purgeSwCachesAndReload(newTag); };
          if (latB) latB.onclick = function () {
            userDeferred = true;
            if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
            showUpdatePrompt(newTag, false);
          };
        };
        renderCd();
        countdownTimer = setInterval(function () {
          if (isUserBusyNow()) {
            clearInterval(countdownTimer);
            countdownTimer = null;
            showUpdatePrompt(newTag, false);
            return;
          }
          sec--;
          if (sec <= 0) {
            clearInterval(countdownTimer);
            countdownTimer = null;
            purgeSwCachesAndReload(newTag);
          } else {
            renderCd();
          }
        }, 1000);
      } else {
        el.innerHTML =
          '<span>새 업데이트 대기 중</span>' +
          '<button type="button" id="cmsUpdNowBtn" style="border:none;background:#3b82f6;color:#fff;font-weight:700;font-size:11.5px;padding:4px 10px;border-radius:7px;cursor:pointer;">지금 반영</button>';
        var nowB = document.getElementById("cmsUpdNowBtn");
        if (nowB) nowB.onclick = function () { purgeSwCachesAndReload(newTag); };
      }
    }

    function checkVersionNow(fromVisReturn) {
      if (applying) return;
      if (document.visibilityState === "hidden") return;
      var now = Date.now();
      if (!fromVisReturn && now - lastCheckMs < 38000) return;
      if (fromVisReturn && now - lastCheckMs < 10000) return;
      lastCheckMs = now;

      fetch("./version.json?_t=" + now, { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (info) {
          if (!info || !info.buildTag) return;
          if (info.buildTag === BUILD_TAG) return;

          // 1) index.html은 동일하고 아직 안 연 지연 뷰(partial)만 바뀐 경우 -> 0-리로드 무중단 핫스왑!
          if (INDEX_HASH && info.indexHash && info.indexHash === INDEX_HASH && info.partialVers) {
            var changedMounted = false;
            var metaMap = (typeof window.PORTAL_LAZY_META_ === "object" && window.PORTAL_LAZY_META_) ? window.PORTAL_LAZY_META_ : {};
            Object.keys(info.partialVers).forEach(function (k) {
              if (PARTIAL_VERS[k] !== info.partialVers[k]) {
                PARTIAL_VERS[k] = info.partialVers[k];
                if (window.PORTAL_PARTIAL_VERS) window.PORTAL_PARTIAL_VERS[k] = info.partialVers[k];
                if (metaMap[k] && typeof metaMap[k].isReady === "function" && metaMap[k].isReady()) {
                  changedMounted = true;
                }
              }
            });
            if (!changedMounted) {
              BUILD_TAG = info.buildTag;
              window.__CMS_V2_BUILD__ = BUILD_TAG;
              return;
            }
          }

          // 2) 활성 화면/핵심 코드 업데이트 -> 백그라운드 SW 갱신 + 상태 보존 자동 반영
          pendingBuildTag = info.buildTag;
          try {
            if ("serviceWorker" in navigator) {
              navigator.serviceWorker.getRegistration("./").then(function (reg) { if (reg) reg.update().catch(function () {}); }).catch(function () {});
            }
          } catch (_) {}

          if (fromVisReturn && !userDeferred && !isUserBusyNow()) {
            var el = ensureUpdateBannerEl();
            el.innerHTML = "<span>최신 버전 자동 반영 중...</span>";
            setTimeout(function () { purgeSwCachesAndReload(pendingBuildTag); }, 350);
          } else {
            showUpdatePrompt(pendingBuildTag, !userDeferred && !isUserBusyNow());
          }
        })
        .catch(function () {});
    }

    window.__CMS_CHECK_APP_UPDATE__ = checkVersionNow;
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") {
        if (pendingBuildTag && !userDeferred && !isUserBusyNow()) {
          purgeSwCachesAndReload(pendingBuildTag);
        } else {
          checkVersionNow(true);
        }
      }
    });
    window.addEventListener("focus", function () { checkVersionNow(true); });
    setTimeout(function () { checkVersionNow(false); }, 4500);
    setInterval(function () { checkVersionNow(false); }, 45000);
  })();
})();
