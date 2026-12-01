/* CMS 평촌 외부 별도 앱(ERP · 수학성적표 · 과학성적표) 초고속 Cloudflare 엣지 브릿지 */
(function () {
  "use strict";
  var curScript = document.currentScript;
  var APP_NAME = (curScript && curScript.getAttribute("data-ext-app")) || "";
  var EDGE_API_URL = "https://cms-edge-api.cms-edge-api.workers.dev";
  var TOKEN_KEY = "CMS_V2_TOKEN_V1";
  window.__CMS_STANDALONE_V2__ = true;
  window.__CMS_EXT_APP__ = APP_NAME;
  window.__CMS_V2_BUILD__ = "20261201080953";

  function getToken() {
    try { return String(localStorage.getItem(TOKEN_KEY) || "").trim(); } catch (_) { return ""; }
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
    fetch(EDGE_API_URL, {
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
        succeed(json.result);
      });
    }, fail);
  }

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
