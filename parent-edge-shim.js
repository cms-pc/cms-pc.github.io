// CMS 평촌 · 학부모·학생 전용 초고속 Edge API 직결 쉼 (build 20261216155502)
// 교사 전용 API/도메인/토큰 0바이트 물리 격리 · 평촌 학부모 11개 안전 메서드 화이트리스트 전용
(function () {
  "use strict";

  var EDGE_URL = "https://cms-edge-api.cms-edge-api.workers.dev";
  var BUILD_TAG = "20261216155502";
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

  window.__CMS_PARENT_EDGE_STANDALONE__ = true;
  window.__CMS_PARENT_BUILD_TAG__ = BUILD_TAG;
  window.__CMS_MATH_STU_PROXY_INSTALLED__ = true;
  if (typeof window.__CMS_MATH_STUDENT_TOKEN__ !== "string") {
    window.__CMS_MATH_STUDENT_TOKEN__ = "";
  }

  function postParentRpc(method, args, attempt) {
    if (!ALLOWED_PARENT_METHODS[method]) {
      return Promise.reject(new Error("허용되지 않은 학부모 포털 요청입니다."));
    }
    var payload = {
      action: "v2_parent_math_rpc",
      method: method,
      args: Array.isArray(args) ? args : [],
      studentToken: String(window.__CMS_MATH_STUDENT_TOKEN__ || "")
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
          return data.result;
        });
      })
      .catch(function (err) {
        var canRetry = (attempt || 0) < 1 && method !== "changeStudentKey";
        if (canRetry && /Failed to fetch|NetworkError|Load failed|timeout|504/i.test(String((err && err.message) || err))) {
          return new Promise(function (resolve) { setTimeout(resolve, 350); }).then(function () {
            return postParentRpc(method, args, (attempt || 0) + 1);
          });
        }
        throw err;
      });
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
