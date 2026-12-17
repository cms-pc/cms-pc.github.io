// CMS 평촌 · 학부모·학생 전용 초고속 Edge API 직결 쉼 (build 20261217172011)
// 교사 전용 API/도메인/토큰 0바이트 물리 격리 · 평촌 학부모 11개 안전 메서드 화이트리스트 전용
(function () {
  "use strict";

  var EDGE_URL = "https://cms-edge-api.cms-edge-api.workers.dev";
  var BUILD_TAG = "20261217172011";
  var ALLOWED_PARENT_METHODS = {
    loginAndGetStudentReport: 1,
    resumeParentSession: 1,
    changeStudentKey: 1,
    getStudentReportData: 1,
    getStudentNaesinReportData: 1,
    getStudentNaesinBonus20: 1,
    getStudentMMockReportData: 1,
    getStudentNaesinAnswerSheet: 1,
    getStudentNaesinSolutionImages: 1,
    getStudentAnnotatedSheetKeys: 1,
    getAnnotatedSheetDetail: 1
  };
  var CACHEABLE_READ_METHODS = {
    getStudentReportData: 120000,
    getStudentNaesinReportData: 120000,
    getStudentNaesinBonus20: 180000,
    getStudentMMockReportData: 120000,
    getStudentNaesinAnswerSheet: 180000,
    getStudentNaesinSolutionImages: 300000,
    getStudentAnnotatedSheetKeys: 120000,
    getAnnotatedSheetDetail: 300000
  };
  var SS_PREFIX = "CMS_PMATH_RC_V1_";
  var ramCache = {};
  var inflightMap = {};

  function quickHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function clearReadCache() {
    ramCache = {};
    inflightMap = {};
    try {
      for (var i = sessionStorage.length - 1; i >= 0; i--) {
        var k = sessionStorage.key(i) || "";
        if (k.indexOf(SS_PREFIX) === 0) sessionStorage.removeItem(k);
      }
    } catch (_) {}
  }

  window.__CMS_PARENT_EDGE_STANDALONE__ = true;
  window.__CMS_PARENT_BUILD_TAG__ = BUILD_TAG;
  window.__CMS_MATH_STU_PROXY_INSTALLED__ = true;
  window.__CMS_PARENT_CLEAR_READ_CACHE__ = clearReadCache;
  if (typeof window.__CMS_MATH_STUDENT_TOKEN__ !== "string") {
    window.__CMS_MATH_STUDENT_TOKEN__ = "";
  }

  function postParentRpc(method, args, attempt) {
    if (!ALLOWED_PARENT_METHODS[method]) {
      return Promise.reject(new Error("허용되지 않은 학부모 포털 요청입니다."));
    }
    var safeArgs = Array.isArray(args) ? args : [];
    var stuTok = String(window.__CMS_MATH_STUDENT_TOKEN__ || "");
    var ttlMs = CACHEABLE_READ_METHODS[method] || 0;
    var cacheKey = "";
    if (ttlMs > 0 && stuTok) {
      cacheKey = stuTok.slice(-16) + "|" + method + "|" + JSON.stringify(safeArgs);
      var mem = ramCache[cacheKey];
      if (mem && (Date.now() - mem.ts) < ttlMs) {
        return Promise.resolve(mem.val);
      }
      try {
        var ssKey = SS_PREFIX + quickHash(cacheKey);
        var ssRaw = sessionStorage.getItem(ssKey);
        if (ssRaw) {
          var ssObj = JSON.parse(ssRaw);
          if (ssObj && ssObj.k === cacheKey && (Date.now() - Number(ssObj.ts || 0)) < ttlMs) {
            ramCache[cacheKey] = { ts: ssObj.ts, val: ssObj.val };
            return Promise.resolve(ssObj.val);
          }
        }
      } catch (_) {}
      if (inflightMap[cacheKey]) return inflightMap[cacheKey];
    }
    var payload = {
      action: "v2_parent_math_rpc",
      method: method,
      args: safeArgs,
      studentToken: stuTok
    };
    var prom = fetch(EDGE_URL, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    })
      .then(function (resp) {
        return resp.text().then(function (txt) {
          var data = null;
          try { data = txt ? JSON.parse(txt) : null; } catch (_) {}
          if (!resp.ok) {
            var msg = (data && data.message) ? data.message : ("서버 응답 오류 (HTTP " + resp.status + ")");
            throw new Error(msg);
          }
          if (!data || data.success === false) {
            throw new Error((data && data.message) ? data.message : "요청 처리에 실패했습니다.");
          }
          var resVal = data.result;
          if (method === "changeStudentKey" && resVal && resVal.success) {
            clearReadCache();
          } else if (ttlMs > 0 && cacheKey && resVal && resVal.success !== false && !resVal.__cmsAuthError) {
            var nowTs = Date.now();
            ramCache[cacheKey] = { ts: nowTs, val: resVal };
            try {
              var ser = JSON.stringify({ k: cacheKey, ts: nowTs, val: resVal });
              if (ser.length < 280000) sessionStorage.setItem(SS_PREFIX + quickHash(cacheKey), ser);
            } catch (_) {}
          }
          return resVal;
        });
      })
      .catch(function (err) {
        var canRetry = (attempt || 0) < 1 && method !== "changeStudentKey";
        if (canRetry && /Failed to fetch|NetworkError|Load failed|timeout|504/i.test(String((err && err.message) || err))) {
          return new Promise(function (resolve) { setTimeout(resolve, 350); }).then(function () {
            return postParentRpc(method, safeArgs, (attempt || 0) + 1);
          });
        }
        throw err;
      });
    if (cacheKey) {
      inflightMap[cacheKey] = prom.then(function (v) {
        delete inflightMap[cacheKey];
        return v;
      }, function (e) {
        delete inflightMap[cacheKey];
        throw e;
      });
      return inflightMap[cacheKey];
    }
    return prom;
  }

  function createRunner(onOk, onErr, userObj) {
    return new Proxy({}, {
      get: function (_t, prop) {
        if (prop === "withSuccessHandler") return function (fn) { return createRunner(fn, onErr, userObj); };
        if (prop === "withFailureHandler") return function (fn) { return createRunner(onOk, fn, userObj); };
        if (prop === "withUserObject") return function (obj) { return createRunner(onOk, onErr, obj); };
        if (typeof prop === "symbol" || prop === "then") return undefined;
        return function () {
          var args = Array.prototype.slice.call(arguments);
          var method = String(prop);
          postParentRpc(method, args, 0)
            .then(function (result) {
              if (typeof onOk === "function") {
                try { onOk(result, userObj); } catch (cbErr) { console.error("[CMS Parent] callback error:", cbErr); }
              }
            })
            .catch(function (err) {
              if (typeof onErr === "function") {
                try { onErr(err, userObj); } catch (cbErr) { console.error("[CMS Parent] err callback:", cbErr); }
              } else {
                console.error("[CMS Parent] RPC error:", method, err);
              }
            });
        };
      }
    });
  }

  window.google = {
    script: {
      run: createRunner(null, null, undefined),
      url: {
        getLocation: function (cb) {
          if (typeof cb === "function") {
            try { cb({ parameter: {}, parameters: {}, hash: String(window.location.hash || "").replace(/^#/, "") }); } catch (_) {}
          }
        }
      }
    }
  };
})();
