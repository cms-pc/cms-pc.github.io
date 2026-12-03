/* =========================================================================
   CMS 평촌 초고속 직결 포털 런타임 브릿지 (cms-gas-shim.js)
   - 기존 교사공지포털 100% 동일 UI·기능을 Google 4중 iframe 밖에서 직접 구동
   - 지연 뷰 모듈 10종은 CDN(./partials/*.gz.b64)에서 0.02초 즉시 로드
   - 모든 서버 RPC(147종)는 HMAC-SHA256 30일 서명 토큰으로 기존 GAS 백엔드 직통 통신
   ========================================================================= */
(function () {
  "use strict";

  var GAS_API_URL = "https://script.google.com/macros/s/AKfycbySbnvHNJoO18RIu8ZrRd7MQxJflIXaMgQNiKn0nEi9nB8NNo3NdlgaghYThL26MAbh/exec";
  var EDGE_API_URL = "https://cms-edge-api.cms-edge-api.workers.dev";
  var TOKEN_KEY = "CMS_V2_TOKEN_V1";
  var AUTH_KEY = "CMS_PORTAL_AUTH_V1";
  var PARTIAL_VERS = {"WeeklyTestView":"20261202_222","NaesinPrepView":"NP_20261202_V30","NaesinOmrView":"NO_20261203_V59","NaesinView":"NS_20261203_V10","NaesinGradeView":"NG_20261202_V5","SchoolVacationView":"SV_20261201_V3","GAttendanceView":"GA_20261203_V2","MAttendanceView":"MA_20261203_V4","StudentTimetableView":"ST_20261202_V5","PortalAdminView":"PA_20261130_V1","TeamChatView":"TC_20261203_V5"};
  var BUILD_TAG = "20261203132140";

  window.__CMS_STANDALONE_V2__ = true;
  window.__CMS_V2_BUILD__ = BUILD_TAG;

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

  function postSingleUrl(url, payload) {
    return fetch(url, {
      method: "POST",
      mode: "cors",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(function (resp) {
      return resp.text().then(function (txt) {
        var json = null;
        try { json = JSON.parse(txt); } catch (_) {
          throw new Error("서버 응답 해석 실패 (HTTP " + resp.status + ")");
        }
        return json;
      });
    });
  }

  function postGas(payload) {
    if (EDGE_API_URL) {
      return postSingleUrl(EDGE_API_URL, payload).catch(function (edgeErr) {
        console.warn("[V2] Edge API fallback -> GAS:", edgeErr && edgeErr.message ? edgeErr.message : edgeErr);
        return postSingleUrl(GAS_API_URL, payload);
      });
    }
    return postSingleUrl(GAS_API_URL, payload);
  }

  function handleAuthExpired() {
    setToken("");
    try { localStorage.removeItem(AUTH_KEY); } catch (_) {}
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
  var PORTAL_READ_FORCE_IDX = {
    getPortalData: 0, getNaesinOmrBootData: 0, getNaesinData: 1, getNaesinGradeBootstrap: 1,
    getSchoolVacationData: 0, getGAttendanceBootData: 0, getGAttendanceData: 1,
    getGAttendanceExtraData: 0, getMAttendanceData: 0, getWeeklyTestBootstrap: 0, getNaesinPrepBootData: 0,
    getStudentTimetableMeta: 0, getBridgeRelayStatus: 0,
    getNaesinPrepStudentsLite: 0, getNaesinPrepBoosterStudents: -1, getNaesinClinicBankLight: 0,
    getWeeklyTestDomainBank: 1, getNaesinOmrSubjQueue: 1, webAdminBootstrap: 1,
    checkGAttendanceRev: -1, checkMAttendanceRev: -1, getTeamGithubCollaborators: -1,
    getNaesinOmrPrepExamById: -1, getNaesinOmrWrongSetById: -1,
    getNaesinOmrWrongImages: -1, getWeeklyTestImages: -1, getGAttHandoutFile: -1
  };

  function clearPortalRpcMem() {
    rpcMemCache = {};
  }

  function runPortalRpcPromise(tok, method, args) {
    var hasReadRule = Object.prototype.hasOwnProperty.call(PORTAL_READ_FORCE_IDX, method);
    var forceIdx = hasReadRule ? PORTAL_READ_FORCE_IDX[method] : -1;
    var isForce = hasReadRule && forceIdx >= 0 && Boolean(args && args[forceIdx]);
    var cacheKey = hasReadRule ? (method + "|" + JSON.stringify(args || [])) : "";

    if (hasReadRule && !isForce) {
      var mem = rpcMemCache[cacheKey];
      if (mem && Date.now() - mem.ts < PORTAL_MEM_TTL_MS) {
        return Promise.resolve(mem.res);
      }
      if (rpcInflight[cacheKey]) {
        return rpcInflight[cacheKey];
      }
    }

    var p = postGas({
      action: "v2_rpc",
      token: tok,
      method: method,
      args: args
    }).then(function (res) {
      if (cacheKey) delete rpcInflight[cacheKey];
      if (hasReadRule && res && res.success && res.result && res.result.success !== false) {
        var normArgs = (args || []).slice();
        if (forceIdx >= 0) normArgs[forceIdx] = false;
        rpcMemCache[method + "|" + JSON.stringify(normArgs)] = { ts: Date.now(), res: res };
      } else if (!hasReadRule && res && res.success && method !== "revalidatePortalDataIfChanged" && method !== "v2Me" && method !== "issueParentHubPreviewTicket" && method !== "getTeamChatBundle" && method !== "getTeamChatFile" && method !== "getTeamTicketPrediction") {
        clearPortalRpcMem();
      }
      return res;
    }, function (err) {
      if (cacheKey) delete rpcInflight[cacheKey];
      throw err;
    });

    if (hasReadRule && !isForce) {
      rpcInflight[cacheKey] = p;
    }
    return p;
  }

  // 2) HTML 파싱 시작 직후(<head> 4번째 줄) getPortalData 선제 예열 발사 (파싱과 네트워크 완전 병렬!)
  (function speculativePortalBoot() {
    try {
      var t = getToken();
      if (t) runPortalRpcPromise(t, "getPortalData", [false]).catch(function () {});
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

  function fetchCdnPartial(name) {
    var key = String(name || "").trim();
    if (!key || !Object.prototype.hasOwnProperty.call(PARTIAL_VERS, key)) {
      return Promise.resolve({ success: false, message: "지원하지 않는 뷰 모듈입니다: " + key });
    }
    var ver = String(PARTIAL_VERS[key] || "1");
    if (partialMemCache[key + "|" + ver]) {
      return Promise.resolve({ success: true, name: key, version: ver, htmlGzB64: partialMemCache[key + "|" + ver] });
    }
    var url = "./partials/" + encodeURIComponent(key) + ".gz.b64?v=" + encodeURIComponent(ver);
    return fetch(url, { cache: "force-cache" }).then(function (resp) {
      if (!resp.ok) throw new Error("CDN 모듈 로드 실패 (" + key + ", HTTP " + resp.status + ")");
      return resp.text();
    }).then(function (b64) {
      var clean = String(b64 || "").trim();
      if (!clean) throw new Error("빈 뷰 모듈 응답: " + key);
      partialMemCache[key + "|" + ver] = clean;
      return { success: true, name: key, version: ver, htmlGzB64: clean };
    });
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

    // D) 모든 인증된 서버 RPC -> Cloudflare 엣지(선제 예열 + 중복 제거 + 20초 RAM 캐시)
    runPortalRpcPromise(tok, method, args).then(function (res) {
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
    }, fail);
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
})();
