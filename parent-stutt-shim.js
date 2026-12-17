// CMS 평촌 · 학부모·학생 주간출석부·독서실 초고속 Edge 직결 쉼 (build 20261217141628)
// 교사 전용 API/도메인/데이터 0바이트 물리 격리 · 단일 학생 4개 안전 메서드 화이트리스트 전용
(function () {
  "use strict";

  var EDGE_URL = "https://cms-edge-api.cms-edge-api.workers.dev";
  var BUILD_TAG = "20261217141628";
  var ALLOWED_STUTT_METHODS = {
    getIsolatedStudentTimetableData: 1,
    submitParentStudyHallEarlyLeave: 1,
    getGAttHandoutFile: 1,
    getPublishedMathLectureNoteForStudent: 1
  };

  window.__CMS_PARENT_STUTT_STANDALONE__ = true;
  window.__CMS_PARENT_STUTT_BUILD_TAG__ = BUILD_TAG;
  if (typeof window.__CMS_ST_TOKEN__ !== "string") window.__CMS_ST_TOKEN__ = "";
  if (typeof window.__CMS_PARENT_STUTT_EDGE_TOKEN__ !== "string") window.__CMS_PARENT_STUTT_EDGE_TOKEN__ = "";

  function normalizeStuttRpcCall(method, rawArgs) {
    var a = Array.isArray(rawArgs) ? rawArgs : [];
    var stTok = String(window.__CMS_ST_TOKEN__ || "");
    if (method === "getIsolatedStudentTimetableData") {
      if (typeof a[0] === "string" && a[0]) stTok = a[0];
      return { stToken: stTok, args: [Boolean(a[1])] };
    }
    if (method === "submitParentStudyHallEarlyLeave") {
      if (typeof a[0] === "string" && a[0]) stTok = a[0];
      return { stToken: stTok, args: [a[1] && typeof a[1] === "object" ? a[1] : {}] };
    }
    if (method === "getPublishedMathLectureNoteForStudent") {
      if (typeof a[1] === "string" && a[1]) stTok = a[1];
      return { stToken: stTok, args: [String(a[0] || "")] };
    }
    if (method === "getGAttHandoutFile") {
      return { stToken: stTok, args: [String(a[0] || ""), a[1] != null ? a[1] : null] };
    }
    return { stToken: stTok, args: a };
  }

  function postParentStuttRpc(method, rawArgs, attempt) {
    if (!ALLOWED_STUTT_METHODS[method]) {
      return Promise.reject(new Error("허용되지 않은 학부모 주간출석부 요청입니다."));
    }
    var norm = normalizeStuttRpcCall(method, rawArgs);
    var payload = {
      action: "v2_parent_stutt_rpc",
      method: method,
      args: norm.args,
      stToken: norm.stToken,
      studentToken: String(window.__CMS_PARENT_STUTT_EDGE_TOKEN__ || "")
    };
    return fetch(EDGE_URL, {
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
          if (method === "submitParentStudyHallEarlyLeave" && data.result && data.result.success) {
            try {
              var erp = String((document.body && document.body.getAttribute("data-initial-erp")) || "").trim();
              if (erp) sessionStorage.removeItem("CMS_STUTT_SWR_V1_" + erp);
            } catch (_) {}
          }
          return data.result;
        });
      })
      .catch(function (err) {
        var canRetry = (attempt || 0) < 1 && method !== "submitParentStudyHallEarlyLeave";
        if (canRetry && /Failed to fetch|NetworkError|Load failed|timeout|504/i.test(String((err && err.message) || err))) {
          return new Promise(function (resolve) { setTimeout(resolve, 320); }).then(function () {
            return postParentStuttRpc(method, rawArgs, (attempt || 0) + 1);
          });
        }
        throw err;
      });
  }

  function createStuttRunner(onOk, onErr, userObj) {
    return new Proxy({}, {
      get: function (_t, prop) {
        if (prop === "withSuccessHandler") return function (fn) { return createStuttRunner(fn, onErr, userObj); };
        if (prop === "withFailureHandler") return function (fn) { return createStuttRunner(onOk, fn, userObj); };
        if (prop === "withUserObject") return function (obj) { return createStuttRunner(onOk, onErr, obj); };
        if (typeof prop === "symbol" || prop === "then") return undefined;
        return function () {
          var args = Array.prototype.slice.call(arguments);
          var method = String(prop);
          postParentStuttRpc(method, args, 0)
            .then(function (result) {
              if (typeof onOk === "function") {
                try { onOk(result, userObj); } catch (cbErr) { console.error("[CMS Stutt] callback error:", cbErr); }
              }
            })
            .catch(function (err) {
              if (typeof onErr === "function") {
                try { onErr(err, userObj); } catch (cbErr) { console.error("[CMS Stutt] err callback:", cbErr); }
              } else {
                console.error("[CMS Stutt] RPC error:", method, err);
              }
            });
        };
      }
    });
  }

  window.google = {
    script: {
      run: createStuttRunner(null, null, undefined),
      url: {
        getLocation: function (cb) {
          if (typeof cb === "function") {
            try { cb({ parameter: { mode: "stutt", student: "1" }, parameters: {}, hash: String(window.location.hash || "").replace(/^#/, "") }); } catch (_) {}
          }
        }
      }
    }
  };
})();
