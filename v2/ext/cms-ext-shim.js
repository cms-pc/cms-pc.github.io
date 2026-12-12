/* CMS 평촌 외부 별도 앱(ERP · 수학성적표 · 과학성적표) 초고속 Cloudflare 엣지 + IndexedDB SWR 브릿지 */
(function () {
  "use strict";
  var curScript = document.currentScript;
  var APP_NAME = (curScript && curScript.getAttribute("data-ext-app")) || "";
  var EDGE_API_URL = "https://cms-edge-api.cms-edge-api.workers.dev";
  var TOKEN_KEY = "CMS_V2_TOKEN_V1";
  var IDB_NAME = "CMS_V2_EXT_SWR_V1";
  var IDB_STORE = "kv";
  var IDB_TTL_MS = 20 * 60 * 1000;
  var RAM_TTL_MS = 25000;
  window.__CMS_STANDALONE_V2__ = true;
  window.__CMS_EXT_APP__ = APP_NAME;
  window.__CMS_V2_BUILD__ = "20261212092344";

  // 안전하게 IndexedDB SWR 캐시 가능한 읽기 전용 메서드 목록 (성적입력/출석부 시트 입력 직전 조회는 항상 최신 통신!)
  var SWR_METHODS = {
    erp: {
      getDropdownOptions: 1, getManageInitData: 1, getSubjectAdminData: 1,
      getCurriculumAdminData: 1, getCourseScheduleAdminData: 1, getCurriculumData: 1,
      getTimetableSubjects: 1, getLatestTimetableInfo: 1
    },
    math: {
      getTeacherHierarchy: 1, getTeacherDashboardOptions: 1, getTeacherPivotData: 1,
      getClassStudentsReportBatch: 1, getStudentReportData: 1, getStudentReportDataForTeacher: 1,
      getStudentNaesinReportData: 1, getStudentNaesinBonus20: 1, getStudentMMockReportData: 1,
      getStudentAdmissionPrediction: 1, getStudentExamEvidenceBundle: 1,
      getStudentRemedialMastery: 1, getRemedialWorksheetById: 1,
      getStudentAnnotatedSheetKeys: 1, getStudentAnnotatedSheetKeysForTeacher: 1, getAnnotatedSheetDetail: 1, getAnnotatedSheetDetailForTeacher: 1, getAnnotatedSheetDetailsBatch: 1,
      getClassAnnotatedSheetManifest: 1, getClassPlacementInitData: 1, getPlacementExtraSeriesData: 1
    },
    science: {
      getScienceTeacherBundle: 1, getScienceAttendanceBundle: 1, getScienceManageInit: 1,
      getScienceCustomBank: 1, getScienceParentPreviewForTeacher: 1
    }
  };
  var WRITE_RE = /^(save|add|delete|update|sync|change|clear|create|move|rename|reset|import|upload)/i;
  var ramCache = {};
  var inflightMap = {};
  var idbProm = null;

  function openExtDb() {
    if (idbProm) return idbProm;
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    idbProm = new Promise(function (resolve) {
      try {
        var req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          try { if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE); } catch (_) {}
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) { resolve(null); }
    });
    return idbProm;
  }

  function idbGet(key) {
    return openExtDb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, "readonly");
          var r = tx.objectStore(IDB_STORE).get(key);
          r.onsuccess = function () { resolve(r.result || null); };
          r.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
    });
  }

  function idbSet(key, val) {
    return openExtDb().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put({ ts: Date.now(), val: val }, key);
      } catch (_) {}
    });
  }

  function idbClearPrefixes(prefixes) {
    ramCache = {};
    return openExtDb().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(IDB_STORE, "readwrite");
        var store = tx.objectStore(IDB_STORE);
        var cr = store.openCursor();
        cr.onsuccess = function () {
          var cur = cr.result;
          if (!cur) return;
          var k = String(cur.key || "");
          for (var i = 0; i < prefixes.length; i++) {
            if (k.indexOf(prefixes[i]) === 0) { cur.delete(); break; }
          }
          cur.continue();
        };
      } catch (_) {}
    });
  }

  function getToken() {
    try { return String(localStorage.getItem(TOKEN_KEY) || "").trim(); } catch (_) { return ""; }
  }

  function canSwr(method, args) {
    if (!SWR_METHODS[APP_NAME] || !SWR_METHODS[APP_NAME][method]) return false;
    if (APP_NAME === "science" && (method === "getScienceTeacherBundle" || method === "getScienceAttendanceBundle") && args && args[1]) {
      return false;
    }
    if (APP_NAME === "math" && method === "getStudentAdmissionPrediction" && args && args[1]) {
      return false;
    }
    return true;
  }

  function fetchEdgeExt(tok, method, args, swrKey) {
    if (swrKey && inflightMap[swrKey]) return inflightMap[swrKey];
    var p = fetch(EDGE_API_URL, {
      method: "POST",
      mode: "cors",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "v2_ext_rpc",
        app: APP_NAME,
        token: tok,
        method: method,
        args: args
      })
    }).then(function (resp) {
      return resp.text().then(function (txt) {
        var json = null;
        try { json = JSON.parse(txt); } catch (_) { throw new Error("서버 응답 해석 실패 (HTTP " + resp.status + ")"); }
        if (!json || !json.success) {
          throw new Error((json && json.message) || "외부 앱 서버 호출 실패 (" + method + ")");
        }
        return json.result;
      });
    }).then(function (result) {
      if (swrKey) delete inflightMap[swrKey];
      if (swrKey && result !== undefined && !(result && result.success === false)) {
        ramCache[swrKey] = { ts: Date.now(), val: result };
        idbSet(swrKey, result);
      } else if (WRITE_RE.test(method)) {
        idbClearPrefixes(APP_NAME === "erp" ? ["erp|", "math|"] : [APP_NAME + "|"]);
      }
      return result;
    }, function (err) {
      if (swrKey) delete inflightMap[swrKey];
      throw err;
    });
    if (swrKey) inflightMap[swrKey] = p;
    return p;
  }

  function invokeExt(method, args, onOk, onErr, userObj) {
    var succeed = function (val) {
      if (typeof onOk === "function") {
        try { onOk(val, userObj); } catch (e) { console.error("[V2-EXT] onSuccess error in " + method, e); }
      }
    };
    var fail = function (err) {
      var errObj = err instanceof Error ? err : new Error(String(err || "요청 실패"));
      if (typeof onErr === "function") {
        try { onErr(errObj, userObj); } catch (e) { console.error("[V2-EXT] onFailure error in " + method, e); }
      } else {
        console.error("[V2-EXT] Unhandled error in " + APP_NAME + "." + method + ":", errObj);
      }
    };
    var tok = getToken();
    if (!tok) {
      fail(new Error("포털에 먼저 로그인해 주세요."));
      return;
    }

    var isSwr = canSwr(method, args);
    var swrKey = isSwr ? (APP_NAME + "|" + method + "|" + JSON.stringify(args || [])) : "";

    if (isSwr) {
      var rHit = ramCache[swrKey];
      if (rHit && Date.now() - rHit.ts < RAM_TTL_MS) {
        succeed(rHit.val);
        return;
      }
      idbGet(swrKey).then(function (rec) {
        if (rec && rec.val !== undefined && Date.now() - (rec.ts || 0) < IDB_TTL_MS) {
          ramCache[swrKey] = { ts: Date.now(), val: rec.val };
          succeed(rec.val);
          // 15초 이상 경과했으면 백그라운드 SWR 조용히 최신화
          if (Date.now() - (rec.ts || 0) > 15000) {
            fetchEdgeExt(tok, method, args, swrKey).catch(function () {});
          }
          return;
        }
        fetchEdgeExt(tok, method, args, swrKey).then(succeed, fail);
      }, function () {
        fetchEdgeExt(tok, method, args, swrKey).then(succeed, fail);
      });
      return;
    }

    fetchEdgeExt(tok, method, args, "").then(succeed, fail);
  }

  // <head> 최상단에서 페이지별 초기 데이터 선제 예열 발사 (HTML 파싱과 완전 병렬!)
  (function speculativeExtBoot() {
    try {
      var tok = getToken();
      if (!tok) return;
      var p = String(location.pathname || "").toLowerCase();
      var m = "";
      if (APP_NAME === "math") {
        if (p.indexOf("pivot.html") !== -1) m = "getTeacherDashboardOptions";
        else if (p.indexOf("teacher.html") !== -1) m = "getTeacherHierarchy";
      } else if (APP_NAME === "erp") {
        if (p.indexOf("manage.html") !== -1) m = "getManageInitData";
        else if (p.indexOf("index.html") !== -1 || p.indexOf("attendance.html") !== -1) m = "getDropdownOptions";
      }
      if (m) {
        var k = APP_NAME + "|" + m + "|[]";
        fetchEdgeExt(tok, m, [], k).catch(function () {});
      }
    } catch (_) {}
  })();

  // DOMContentLoaded 즉시 부모 포털 오버레이 해제 + window.onload 대기(폰트/차트/엑셀) 건너뛰고 즉시 부팅!
  document.addEventListener("DOMContentLoaded", function () {
    if (window.parent && window.parent !== window) {
      try { window.parent.postMessage({ type: "CMS_EXT_READY", app: APP_NAME }, "*"); } catch (_) {}
    }
    if (typeof window.onload === "function" && !window.__CMS_ONLOAD_FIRED__) {
      window.__CMS_ONLOAD_FIRED__ = true;
      var fn = window.onload;
      window.onload = null;
      setTimeout(function () {
        try { fn.call(window); } catch (e) { console.error("[V2-EXT] early boot error:", e); }
      }, 0);
    }
  }, { once: true });

  function createRunner(onOk, onErr, userObj) {
    return new Proxy({}, {
      get: function (_t, prop) {
        if (prop === "withSuccessHandler") return function (fn) { return createRunner(fn, onErr, userObj); };
        if (prop === "withFailureHandler") return function (fn) { return createRunner(onOk, fn, userObj); };
        if (prop === "withUserObject") return function (obj) { return createRunner(onOk, onErr, obj); };
        if (typeof prop === "symbol" || prop === "then") return undefined;
        return function () {
          invokeExt(String(prop), Array.prototype.slice.call(arguments), onOk, onErr, userObj);
        };
      }
    });
  }

  function getUrlLocation(cb) {
    if (typeof cb !== "function") return;
    var params = {}, paramsArr = {};
    try {
      new URLSearchParams(window.location.search || "").forEach(function (v, k) {
        if (!(k in params)) params[k] = v;
        if (!paramsArr[k]) paramsArr[k] = [];
        paramsArr[k].push(v);
      });
    } catch (_) {}
    cb({ hash: String(window.location.hash || "").replace(/^#/, ""), parameter: params, parameters: paramsArr });
  }

  window.google = window.google || {};
  window.google.script = {
    run: createRunner(null, null, undefined),
    url: { getLocation: getUrlLocation },
    host: { close: function () {}, setHeight: function () {}, setWidth: function () {} }
  };
})();
