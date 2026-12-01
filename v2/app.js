/* =========================================================================
   CMS 평촌 초고속 네이티브 포털 V2 (Standalone SPA · Local-First IndexedDB)
   - iframe 0개 · 0.15초 부팅 · 0.01초 탭 전환 · 0ms 낙관적 UI 저장
   - 기존 Google Apps Script 고정 배포 백엔드와 HMAC-SHA256 서명 토큰 RPC 통신
   ========================================================================= */
(function () {
  "use strict";

  const GAS_API_URL =
    "https://script.google.com/macros/s/AKfycbySbnvHNJoO18RIu8ZrRd7MQxJflIXaMgQNiKn0nEi9nB8NNo3NdlgaghYThL26MAbh/exec";
  const AUTH_KEY = "CMS_V2_SESSION_V1";
  const THEME_KEY = "CMS_V2_THEME";
  const IDB_NAME = "cms_portal_v2_db";
  const IDB_STORE = "snapshots";
  const SWR_FRESH_MS = 45 * 1000;

  const VIEW_META = {
    today: { cat: "중등 내신", title: "오늘 수업 · 출결·진도" },
    briefing: { cat: "브리핑 · 시간표", title: "오늘 브리핑 · 시간표" },
    schedule: { cat: "중등 내신", title: "일정 · 분반 · 배부" },
    grades: { cat: "중등 내신", title: "학교 시험 성적" }
  };

  // =========================================================================
  // 1. Utilities
  // =========================================================================
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function todayMmDd() {
    const d = new Date();
    return String(d.getMonth() + 1).padStart(2, "0") + "/" + String(d.getDate()).padStart(2, "0");
  }

  function formatShortDate(iso) {
    if (!iso || iso.length < 10) return iso || "";
    const parts = iso.split("-");
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const dow = ["일", "월", "화", "수", "목", "금", "토"][d.getDay()] || "";
    return Number(parts[1]) + "/" + Number(parts[2]) + "(" + dow + ")";
  }

  function dDayLabel(iso) {
    if (!iso || iso.length < 10) return "";
    const t = todayIso();
    const a = new Date(t + "T00:00:00");
    const b = new Date(iso + "T00:00:00");
    const diff = Math.round((b - a) / 86400000);
    if (diff === 0) return "D-Day";
    if (diff > 0) return "D-" + diff;
    return "D+" + Math.abs(diff);
  }

  function nowHhMm() {
    const d = new Date();
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  let toastTimer = null;
  function toast(msg, kind) {
    const el = document.getElementById("v2Toast");
    if (!el) return;
    el.textContent = msg;
    el.className = "v2-toast show" + (kind ? " " + kind : "");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("show");
    }, 2800);
  }

  function setSyncPill(text, mode) {
    const el = document.getElementById("v2SyncPill");
    if (!el) return;
    el.textContent = text;
    el.className = "v2-sync-pill " + (mode || "is-idle");
  }

  function updateQueueBadge() {
    const el = document.getElementById("v2QueueBadge");
    if (!el) return;
    const pendingCnt = Object.keys(STATE.attQueue.pending).length + (STATE.attQueue.running ? 1 : 0) + STATE.savingOps;
    if (pendingCnt > 0) {
      el.style.display = "inline-flex";
      el.textContent = "💾 저장 동기화 중 (" + pendingCnt + ")";
    } else {
      el.style.display = "none";
    }
  }

  // =========================================================================
  // 2. Local-First IndexedDB Snapshot Store
  // =========================================================================
  let idbPromise = null;
  function openIdb() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (resolve) {
      if (typeof indexedDB === "undefined") { resolve(null); return; }
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function (ev) {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) {
        resolve(null);
      }
    });
    return idbPromise;
  }

  async function idbGet(key) {
    const db = await openIdb();
    if (!db) return null;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(IDB_STORE, "readonly");
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function idbPut(key, data) {
    const db = await openIdb();
    if (!db) return;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put({ ts: Date.now(), data: data }, key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      } catch (_) {
        resolve();
      }
    });
  }

  // =========================================================================
  // 3. Global Application State
  // =========================================================================
  const STATE = {
    session: null, // { token, teacherName, role, exp }
    loginMode: "teacher",
    publicTeachers: [],
    view: "today",
    savingOps: 0,
    inflight: {},

    // Cached datasets + timestamps
    data: {
      omr: null,
      portal: null,
      naesin: null,
      vacation: null,
      grades: null
    },
    ts: {
      omr: 0,
      portal: 0,
      naesin: 0,
      vacation: 0,
      grades: 0
    },

    // View 1: Today Class (Attendance + Progress Matrix + Quick Drawer)
    today: {
      date: "", // "" = 전체, or YYYY-MM-DD
      ban: "", // "" = 전체
      search: "",
      subView: "book", // "book" | "prep"
      drawer: null
    },

    // View 2: Briefing & Timetable
    briefing: {
      date: todayIso(),
      teacher: "",
      mode: "daily" // "daily" | "weekly"
    },

    // View 3: Schedule / Sections / Distribution / Vacation
    schedule: {
      tab: "schools", // "schools" | "sections" | "dist" | "vacation"
      date: "",
      search: "",
      vacYear: "2026"
    },

    // View 4: School Grades
    grades: {
      sheetName: "",
      school: "",
      ban: "",
      search: "",
      dirty: {} // key: `${rowNumber}|${col}` -> { rowNumber, name, school, col, val }
    },

    // Optimistic batched attendance queue
    attQueue: {
      pending: {},
      timer: null,
      running: false
    }
  };

  // =========================================================================
  // 4. Secure RPC Transport (CORS simple POST -> GAS doPost)
  // =========================================================================
  async function gasPost(payload) {
    const resp = await fetch(GAS_API_URL, {
      method: "POST",
      mode: "cors",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const txt = await resp.text();
    let json = null;
    try {
      json = JSON.parse(txt);
    } catch (_) {
      throw new Error("서버 응답을 해석할 수 없습니다 (HTTP " + resp.status + ")");
    }
    return json;
  }

  async function rpc(method, args) {
    if (!STATE.session || !STATE.session.token) {
      showLoginGate("로그인해 주세요.");
      throw new Error("로그인이 필요합니다.");
    }
    const res = await gasPost({
      action: "v2_rpc",
      token: STATE.session.token,
      method: method,
      args: Array.isArray(args) ? args : []
    });
    if (res && res.authExpired) {
      clearSession();
      showLoginGate("로그인 세션이 만료되었습니다. 다시 로그인해 주세요.");
      throw new Error("세션 만료");
    }
    if (!res || !res.success) {
      throw new Error((res && res.message) || "서버 호출 실패");
    }
    return res.result;
  }

  // =========================================================================
  // 5. Session & Auth Management
  // =========================================================================
  function loadSession() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || !obj.token) return null;
      if (obj.exp && Date.now() > Number(obj.exp)) {
        localStorage.removeItem(AUTH_KEY);
        return null;
      }
      return obj;
    } catch (_) {
      return null;
    }
  }

  function saveSession(sess) {
    STATE.session = sess;
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(sess)); } catch (_) {}
    applySessionUI();
  }

  function clearSession() {
    STATE.session = null;
    try { localStorage.removeItem(AUTH_KEY); } catch (_) {}
    applySessionUI();
  }

  function applySessionUI() {
    const uLbl = document.getElementById("v2UserLabel");
    const fUser = document.getElementById("v2FootUser");
    if (STATE.session) {
      const roleTag = STATE.session.role === "admin" ? "관리자 · " : "";
      if (uLbl) uLbl.textContent = roleTag + (STATE.session.teacherName || "선생님");
      if (fUser) fUser.textContent = (STATE.session.teacherName || "선생님") + (STATE.session.role === "admin" ? " (관리자)" : " 선생님");
      if (!STATE.briefing.teacher && STATE.session.teacherName) {
        STATE.briefing.teacher = STATE.session.teacherName;
      }
    } else {
      if (uLbl) uLbl.textContent = "로그인";
      if (fUser) fUser.textContent = "로그인 필요";
    }
  }

  function parseUrlHash() {
    const out = {};
    const h = String(window.location.hash || "").replace(/^#/, "");
    if (!h) return out;
    h.split("&").forEach(function (pair) {
      const idx = pair.indexOf("=");
      if (idx > 0) {
        const k = decodeURIComponent(pair.slice(0, idx));
        const v = decodeURIComponent(pair.slice(idx + 1));
        out[k] = v;
      }
    });
    return out;
  }

  function decodeJwtLikePayload(tok) {
    try {
      const dot = tok.indexOf(".");
      if (dot <= 0) return null;
      let b64 = tok.slice(0, dot).replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const str = new TextDecoder("utf-8").decode(bytes);
      return JSON.parse(str);
    } catch (_) {
      return null;
    }
  }

  async function showLoginGate(optErr) {
    const gate = document.getElementById("v2LoginGate");
    if (!gate) return;
    gate.style.display = "flex";
    const errEl = document.getElementById("v2LoginErr");
    if (errEl) {
      errEl.textContent = optErr || "";
      errEl.style.display = optErr ? "block" : "none";
    }
    if (!STATE.publicTeachers.length) {
      try {
        const res = await gasPost({ action: "v2_boot_public" });
        if (res && res.success && Array.isArray(res.teachers)) {
          STATE.publicTeachers = res.teachers;
        }
      } catch (_) {}
    }
    const sel = document.getElementById("v2TeacherSel");
    const customInp = document.getElementById("v2TeacherCustom");
    if (sel) {
      if (STATE.publicTeachers.length) {
        const prev = localStorage.getItem("CMS_V2_LAST_TEACHER") || "";
        sel.innerHTML =
          '<option value="">선생님을 선택하세요</option>' +
          STATE.publicTeachers
            .map(function (t) {
              return '<option value="' + esc(t) + '"' + (t === prev ? " selected" : "") + ">" + esc(t) + " 선생님</option>";
            })
            .join("") +
          '<option value="__custom__">직접 입력...</option>';
        sel.onchange = function () {
          if (customInp) customInp.style.display = sel.value === "__custom__" ? "block" : "none";
        };
      } else {
        sel.innerHTML = '<option value="__custom__">선생님 성함 직접 입력</option>';
        if (customInp) customInp.style.display = "block";
      }
    }
  }

  function hideLoginGate() {
    const gate = document.getElementById("v2LoginGate");
    if (gate) gate.style.display = "none";
  }

  // =========================================================================
  // 6. Local-First Data Loader + Parallel Background SWR Prefetch
  // =========================================================================
  async function hydrateFromIdb(key) {
    if (STATE.data[key]) return true;
    const snap = await idbGet("v2_" + key);
    if (snap && snap.data) {
      STATE.data[key] = snap.data;
      STATE.ts[key] = snap.ts || 0;
      return true;
    }
    return false;
  }

  async function fetchDataset(key, force, optParam) {
    const inflightKey = key + "|" + (optParam || "");
    if (STATE.inflight[inflightKey] && !force) return STATE.inflight[inflightKey];

    const isStale = force || !STATE.data[key] || Date.now() - (STATE.ts[key] || 0) > SWR_FRESH_MS;
    if (!isStale && !optParam) return STATE.data[key];

    const job = (async function () {
      try {
        if (isCurrentViewUsing(key)) setSyncPill("🔄 시트 동기화 중...", "is-sync");
        let res = null;
        if (key === "omr") {
          res = await rpc("getNaesinOmrBootData", [Boolean(force)]);
        } else if (key === "portal") {
          res = await rpc("getPortalData", [Boolean(force)]);
        } else if (key === "naesin") {
          res = await rpc("getNaesinData", ["", Boolean(force)]);
        } else if (key === "vacation") {
          res = await rpc("getSchoolVacationData", [Boolean(force), optParam || STATE.schedule.vacYear]);
        } else if (key === "grades") {
          res = await rpc("getNaesinGradeBootstrap", [optParam || STATE.grades.sheetName || "", Boolean(force)]);
        }
        if (res && res.success) {
          STATE.data[key] = res;
          STATE.ts[key] = Date.now();
          idbPut("v2_" + key, res);
          if (key === "omr") initDefaultTodayDate();
          if (key === "naesin") initDefaultScheduleDate();
          if (key === "grades" && res.activeSheet) STATE.grades.sheetName = res.activeSheet;
          if (isCurrentViewUsing(key)) {
            renderActiveView(true);
            setSyncPill("✓ " + nowHhMm() + " 동기화", "is-fast");
          }
        }
        return res;
      } catch (err) {
        if (isCurrentViewUsing(key)) {
          setSyncPill("⚠ 오프라인/오류", "is-err");
          toast("데이터 로드 실패: " + (err.message || err), "err");
        }
        return null;
      } finally {
        delete STATE.inflight[inflightKey];
      }
    })();

    STATE.inflight[inflightKey] = job;
    return job;
  }

  function isCurrentViewUsing(key) {
    if (STATE.view === "today" && key === "omr") return true;
    if (STATE.view === "briefing" && key === "portal") return true;
    if (STATE.view === "schedule" && (key === "naesin" || key === "vacation")) return true;
    if (STATE.view === "grades" && key === "grades") return true;
    return false;
  }

  function scheduleParallelPrefetch() {
    setTimeout(function () {
      ["omr", "portal", "naesin", "grades"].forEach(async function (k) {
        await hydrateFromIdb(k);
        if (!STATE.data[k] || Date.now() - (STATE.ts[k] || 0) > SWR_FRESH_MS) {
          fetchDataset(k, false);
        }
      });
    }, 350);
  }

  // =========================================================================
  // 7. Grading & Answer Matching Helpers (1:1 Parity with GAS Engine)
  // =========================================================================
  function normAns(raw, qType) {
    const s = String(raw == null ? "" : raw).trim().toUpperCase();
    if (!s) return "";
    if (qType === "subj") {
      if (s === "O" || s === "○" || s === "정답") return "O";
      if (s === "△" || s === "▲" || s === "부분") return "△";
      if (s === "X" || s === "✕" || s === "오답") return "X";
      return String(raw == null ? "" : raw).trim();
    }
    if (s === "X" || s === "✕" || s === "미풀이" || s === "오답") return "X";
    const circled = { "①": "1", "②": "2", "③": "3", "④": "4", "⑤": "5" };
    const norm = s.replace(/[①②③④⑤]/g, function (c) { return circled[c] || c; });
    const digits = norm.match(/[1-5]/g);
    if (!digits || !digits.length) return "";
    const uniq = [];
    digits.forEach(function (d) { if (uniq.indexOf(d) === -1) uniq.push(d); });
    uniq.sort();
    return uniq.join(",");
  }

  function matchSubjShort(stuRaw, corRaw) {
    const clean = function (str) {
      return String(str == null ? "" : str)
        .replace(/\s+/g, "")
        .replace(/[°º℃]/g, "")
        .replace(/cm²|cm2|cm|m|원|명|개|도|번/gi, "")
        .replace(/−|–|—/g, "-")
        .toLowerCase();
    };
    const s = clean(stuRaw);
    const c = clean(corRaw);
    if (!s || !c) return false;
    if (s === c) return true;
    const ns = Number(s), nc = Number(c);
    if (Number.isFinite(ns) && Number.isFinite(nc)) return Math.abs(ns - nc) < 1e-6;
    const parts = String(corRaw || "").split(/또는|\bor\b|,|;/i).map(clean).filter(Boolean);
    if (parts.length > 1 && parts.indexOf(s) !== -1) return true;
    return false;
  }

  function gradeSectionLocal(secKey, answers, fromNo, toNo) {
    const omr = STATE.data.omr;
    const items = (omr && omr.itemsBySec && omr.itemsBySec[secKey]) || [];
    let rangeCount = 0, solved = 0, correct = 0, wrong = 0;
    const wrongNos = [];
    const perItem = [];
    items.forEach(function (it) {
      if (it.n < fromNo || it.n > toNo) return;
      rangeCount++;
      const raw = answers[String(it.n)];
      const txt = answers["t_" + it.n] || "";
      let st = normAns(raw, it.t);
      if (it.t === "subj" && !st && txt) {
        st = matchSubjShort(txt, it.d || it.a) ? "O" : "X";
      }
      const cor = it.t === "subj" ? "O" : normAns(it.a, it.t);
      let status = "empty";
      if (st) {
        solved++;
        const isOk = it.t === "subj" ? st === "O" : (cor && st === cor);
        if (isOk) {
          correct++;
          status = "ok";
        } else {
          wrong++;
          wrongNos.push(it.n);
          status = "ng";
        }
      }
      perItem.push({ n: it.n, t: it.t, a: it.a, d: it.d || it.a, u: it.u, st: st, txt: txt, status: status });
    });
    const pct = solved > 0 ? Math.round((correct / solved) * 100) : 0;
    return { rangeCount: rangeCount, solved: solved, correct: correct, wrong: wrong, pct: pct, wrongNos: wrongNos, perItem: perItem };
  }

  // =========================================================================
  // 8. VIEW 1: 오늘 수업 · 출결·진도 (Unified Matrix + 1-tap Att + Slide Drawer)
  // =========================================================================
  function initDefaultTodayDate() {
    const omr = STATE.data.omr;
    if (!omr || !Array.isArray(omr.naesinDates) || !omr.naesinDates.length) return;
    if (STATE.today.date !== "" && omr.naesinDates.indexOf(STATE.today.date) !== -1) return;
    const td = todayIso();
    if (omr.naesinDates.indexOf(td) !== -1) {
      STATE.today.date = td;
    } else {
      // Pick closest upcoming or latest date
      const upcoming = omr.naesinDates.find(function (d) { return d >= td; });
      STATE.today.date = upcoming || omr.naesinDates[omr.naesinDates.length - 1];
    }
  }

  function getStudentAtt(dateStr, erpId) {
    const omr = STATE.data.omr;
    if (!omr || !dateStr || !omr.dayRosters || !omr.dayRosters[dateStr]) return "예정";
    const dr = omr.dayRosters[dateStr];
    const keys = Object.keys(dr);
    for (let i = 0; i < keys.length; i++) {
      const box = dr[keys[i]];
      if (box && box.statuses && Object.prototype.hasOwnProperty.call(box.statuses, erpId)) {
        return String(box.statuses[erpId] || "예정").trim() || "예정";
      }
    }
    return "예정";
  }

  function setStudentAttLocal(dateStr, erpId, stVal) {
    const omr = STATE.data.omr;
    if (omr && omr.dayRosters && omr.dayRosters[dateStr]) {
      const dr = omr.dayRosters[dateStr];
      Object.keys(dr).forEach(function (k) {
        const box = dr[k];
        if (!box) return;
        if (
          (box.statuses && Object.prototype.hasOwnProperty.call(box.statuses, erpId)) ||
          (Array.isArray(box.studentIds) && box.studentIds.indexOf(erpId) !== -1)
        ) {
          if (!box.statuses) box.statuses = {};
          box.statuses[erpId] = stVal;
        }
      });
      idbPut("v2_omr", omr);
    }
    // Also mirror into naesin dataset if loaded
    const ns = STATE.data.naesin;
    if (ns && Array.isArray(ns.sections)) {
      let touched = false;
      ns.sections.forEach(function (r) {
        if (r && r.date === dateStr && r.erpId === erpId) {
          r.status = stVal;
          touched = true;
        }
      });
      if (touched) idbPut("v2_naesin", ns);
    }
  }

  function flushAttQueue() {
    if (STATE.attQueue.timer) {
      clearTimeout(STATE.attQueue.timer);
      STATE.attQueue.timer = null;
    }
    if (STATE.attQueue.running) return;
    const keys = Object.keys(STATE.attQueue.pending);
    if (!keys.length) { updateQueueBadge(); return; }
    const batch = keys.map(function (k) {
      const it = STATE.attQueue.pending[k];
      delete STATE.attQueue.pending[k];
      return it;
    });
    STATE.attQueue.running = true;
    updateQueueBadge();

    const scode = (STATE.data.omr && STATE.data.omr.seasonCode) || (STATE.data.naesin && STATE.data.naesin.activeSeasonCode) || "2026_2_FINAL";

    const sendTry = async function (attempt) {
      try {
        const res = await rpc("saveNaesinAttendance", [{ items: batch, seasonCode: scode }]);
        STATE.attQueue.running = false;
        if (res && res.success) {
          setSyncPill("✓ 출결 저장 (" + batch.length + "명)", "is-fast");
          if (Object.keys(STATE.attQueue.pending).length) flushAttQueue();
          else updateQueueBadge();
        } else {
          const msg = (res && res.message) || "출결 저장 실패";
          if (attempt < 3 && /잠금|lock|초과|timeout/i.test(msg)) {
            STATE.attQueue.running = true;
            setTimeout(function () { sendTry(attempt + 1); }, 850 * attempt);
          } else {
            toast("출결 저장 실패: " + msg, "err");
            updateQueueBadge();
          }
        }
      } catch (err) {
        STATE.attQueue.running = false;
        if (attempt < 3) {
          STATE.attQueue.running = true;
          setTimeout(function () { sendTry(attempt + 1); }, 850 * attempt);
        } else {
          toast("출결 저장 오류: " + (err.message || err), "err");
          updateQueueBadge();
        }
      }
    };
    sendTry(1);
  }

  function getTodayFilteredStudents() {
    const omr = STATE.data.omr;
    if (!omr) return [];
    const dt = STATE.today.date;
    const ban = STATE.today.ban;
    const q = STATE.today.search.trim().toLowerCase();
    let list = (omr.students || []).slice();

    if (dt && omr.dayRosters && omr.dayRosters[dt]) {
      const dr = omr.dayRosters[dt];
      const allowedSet = {};
      const banByStu = {};
      Object.keys(dr).forEach(function (secNm) {
        if (ban && secNm !== ban) return;
        const box = dr[secNm];
        (box.studentIds || []).forEach(function (eid) {
          allowedSet[eid] = true;
          banByStu[eid] = secNm;
        });
      });
      list = list
        .filter(function (s) { return Boolean(allowedSet[s.erpId]); })
        .map(function (s) {
          return Object.assign({}, s, { _todayBan: banByStu[s.erpId] || s.naesinBan });
        });
    } else if (ban) {
      list = list.filter(function (s) { return s.naesinBan === ban; });
    }

    list.sort(function (a, b) {
      return (
        String(a._todayBan || a.naesinBan || "").localeCompare(String(b._todayBan || b.naesinBan || ""), "ko") ||
        String(a.name || "").localeCompare(String(b.name || ""), "ko")
      );
    });
    return list;
  }

  function buildBookColumns(omr) {
    const cols = [];
    const secs = omr.sections || [];
    const wrongs = omr.wrongSlots || [];
    const wrongAfter = {};
    wrongs.forEach(function (w) {
      if (w.afterSec) wrongAfter[w.afterSec] = w;
    });
    secs.forEach(function (s) {
      cols.push({ kind: "sec", key: s.key, step: s.step, grp: s.grp, label: s.shortLbl || s.title, title: s.title, count: s.count });
      if (wrongAfter[s.key]) {
        const w = wrongAfter[s.key];
        cols.push({ kind: "wrong", key: w.key, step: "오답", grp: w.grp, label: w.shortLbl, title: w.title });
      }
    });
    return cols;
  }

  function buildResultMap(omr) {
    const map = {};
    (omr.results || []).forEach(function (r) {
      map[r.erpId + "|" + r.secKey] = r;
    });
    return map;
  }

  function buildWrongByStudentSlot(omr) {
    const map = {};
    const ws = omr.wrongSets || {};
    Object.keys(ws).forEach(function (sid) {
      const it = ws[sid];
      if (!it || !it.erpId || !it.roundKey) return;
      const k = it.erpId + "|" + it.roundKey;
      if (!map[k] || String(it.updatedAt || it.createdAt || "") > String(map[k].updatedAt || map[k].createdAt || "")) {
        map[k] = it;
      }
    });
    return map;
  }

  function renderTodayView(stage, preserveScroll) {
    const omr = STATE.data.omr;
    if (!omr) {
      stage.innerHTML = renderLoadingSkeleton("오늘 수업 · 출결·진도표 불러오는 중...");
      return;
    }

    const prevWrap = preserveScroll ? stage.querySelector(".v2-matrix-wrap") : null;
    const prevL = prevWrap ? prevWrap.scrollLeft : 0;
    const prevT = prevWrap ? prevWrap.scrollTop : 0;

    const dt = STATE.today.date;
    const td = todayIso();
    const dates = omr.naesinDates || [];
    const drToday = (dt && omr.dayRosters && omr.dayRosters[dt]) || null;

    // Available bans for selected date or all
    let bans = [];
    if (drToday) {
      bans = Object.keys(drToday).sort(function (a, b) { return a.localeCompare(b, "ko"); });
    } else {
      const bSet = {};
      (omr.students || []).forEach(function (s) { if (s.naesinBan) bSet[s.naesinBan] = true; });
      bans = Object.keys(bSet).sort(function (a, b) { return a.localeCompare(b, "ko"); });
    }
    if (STATE.today.ban && bans.indexOf(STATE.today.ban) === -1) {
      STATE.today.ban = "";
    }

    const stuList = getTodayFilteredStudents();
    const rmap = buildResultMap(omr);
    const wmap = buildWrongByStudentSlot(omr);

    // Attendance & accuracy stats
    let cAtt = 0, cAbs = 0, cMk = 0, cWait = 0, pctSum = 0, pctCnt = 0;
    stuList.forEach(function (s) {
      if (dt) {
        const st = getStudentAtt(dt, s.erpId);
        if (st === "출석") cAtt++;
        else if (st === "결석") cAbs++;
        else if (st === "보강") cMk++;
        else cWait++;
      }
      (omr.sections || []).forEach(function (sec) {
        const rec = rmap[s.erpId + "|" + sec.key];
        if (rec && rec.solvedCount > 0) {
          pctSum += Number(rec.accuracyPct || 0);
          pctCnt++;
        }
      });
    });
    const avgPct = pctCnt ? Math.round(pctSum / pctCnt) : 0;

    // Columns
    const isPrep = STATE.today.subView === "prep";
    const cols = isPrep
      ? (omr.prepOrigExams || []).map(function (ex) {
          return {
            kind: "sec",
            key: ex.secKey || ex.key,
            step: "기출",
            grp: ex.school || "기출원본",
            label: ex.shortLbl || ex.title,
            title: ex.title,
            count: ex.count || 0
          };
        })
      : buildBookColumns(omr);

    // Group spans for thead row 1
    const groupSpans = [];
    cols.forEach(function (c, idx) {
      const gKey = c.step + "|" + c.grp;
      const last = groupSpans[groupSpans.length - 1];
      if (last && last.gKey === gKey) {
        last.span++;
      } else {
        groupSpans.push({ gKey: gKey, step: c.step, grp: c.grp, span: 1, firstColIdx: idx });
      }
    });

    // Build date chips
    const dateChipsHtml =
      '<button type="button" class="v2-chip' + (!dt ? " active" : "") + '" onclick="V2.setTodayDate(\'\')">전체 명단</button>' +
      dates
        .map(function (d) {
          const cnt = omr.dayRosters && omr.dayRosters[d]
            ? Object.values(omr.dayRosters[d]).reduce(function (a, b) { return a + (b.studentIds ? b.studentIds.length : 0); }, 0)
            : 0;
          return (
            '<button type="button" class="v2-chip' +
            (dt === d ? " active" : "") +
            (d === td ? " is-today" : "") +
            '" onclick="V2.setTodayDate(\'' + esc(d) + "')\">" +
            (d === td ? "● " : "") +
            esc(formatShortDate(d)) +
            (cnt ? " <small>(" + cnt + ")</small>" : "") +
            "</button>"
          );
        })
        .join("");

    // Ban chips
    const banChipsHtml =
      '<button type="button" class="v2-chip sm' + (!STATE.today.ban ? " active" : "") + '" onclick="V2.setTodayBan(\'\')">전체 반</button>' +
      bans
        .map(function (b) {
          const box = drToday && drToday[b];
          const extra = box && box.teacher ? " · " + box.teacher : "";
          return (
            '<button type="button" class="v2-chip sm' +
            (STATE.today.ban === b ? " active" : "") +
            '" onclick="V2.setTodayBan(\'' + esc(b) + "')\">" +
            esc(b + extra) +
            "</button>"
          );
        })
        .join("");

    // Group horizontal jump chips (only in book mode)
    const jumpTargets = [
      { lbl: "1S 1회", colKey: "1s_1_1" },
      { lbl: "1S 2회", colKey: "1s_2_1" },
      { lbl: "1S 3회", colKey: "1s_3_1" },
      { lbl: "1S 4회", colKey: "1s_4_1" },
      { lbl: "2S 모의", colKey: "2s_m_1" },
      { lbl: "2S 심화", colKey: "2s_u_1" }
    ];

    const toolbarHtml =
      '<div class="v2-toolbar">' +
        '<div class="v2-row-between">' +
          '<div class="v2-hscroll" style="flex:1; min-width:0;">' + dateChipsHtml + "</div>" +
          '<div class="v2-seg">' +
            '<button type="button" class="v2-seg-btn' + (!isPrep ? " active" : "") + '" onclick="V2.setTodaySubView(\'book\')">1·2STEP + 오답</button>' +
            '<button type="button" class="v2-seg-btn' + (isPrep ? " active" : "") + '" onclick="V2.setTodaySubView(\'prep\')">기출 원본</button>' +
          "</div>" +
        "</div>" +
        '<div class="v2-row-between">' +
          '<div class="v2-hscroll" style="flex:1; min-width:0;">' + banChipsHtml + "</div>" +
          '<div class="v2-row">' +
            '<input type="search" class="v2-inp sm" style="width:155px;" placeholder="학생 · 학교 검색..." value="' + esc(STATE.today.search) + '" oninput="V2.setTodaySearch(this.value)">' +
            (!isPrep
              ? '<div class="v2-hscroll">' +
                  jumpTargets
                    .map(function (jt) {
                      return '<button type="button" class="v2-chip sm" onclick="V2.jumpMatrixCol(\'' + jt.colKey + "')\">" + jt.lbl + "</button>";
                    })
                    .join("") +
                "</div>"
              : "") +
          "</div>" +
        "</div>" +
        '<div class="v2-stat-strip">' +
          '<span class="v2-stat-item">대상 <span class="v2-stat-num">' + stuList.length + "명</span></span>" +
          (dt
            ? '<span class="v2-stat-item">출석 <span class="v2-stat-num em">' + cAtt + "</span></span>" +
              '<span class="v2-stat-item">결석 <span class="v2-stat-num rose">' + cAbs + "</span></span>" +
              '<span class="v2-stat-item">보강 <span class="v2-stat-num amber">' + cMk + "</span></span>" +
              '<span class="v2-stat-item">예정 <span class="v2-stat-num">' + cWait + "</span></span>"
            : "") +
          '<span class="v2-stat-item">평균 정답률 <span class="v2-stat-num blue">' + avgPct + "%</span></span>" +
          '<span style="margin-left:auto; font-size:11px; color:var(--muted);">💡 출석 버튼 1탭 즉시 변경 · 진도 칸 클릭 시 우측 채점 드로어</span>' +
        "</div>" +
      "</div>";

    // Build Table
    let tableHtml = "";
    if (!stuList.length) {
      tableHtml = '<div class="v2-empty">조건에 맞는 학생이 없습니다. 날짜나 반 필터를 확인해 주세요.</div>';
    } else if (!cols.length) {
      tableHtml = '<div class="v2-empty">표시할 교재/기출 항목이 없습니다.</div>';
    } else {
      const grpThs = groupSpans
        .map(function (g) {
          const cls = g.step === "1STEP" ? "v2-th-step1" : g.step === "2STEP" ? "v2-th-step2" : g.step === "오답" ? "v2-th-wrong" : "";
          return '<th colspan="' + g.span + '" class="' + cls + '">' + esc(g.step + " · " + g.grp) + "</th>";
        })
        .join("");

      const colThs = cols
        .map(function (c) {
          const cls = c.kind === "wrong" ? "v2-th-wrong" : "";
          return '<th class="' + cls + '" data-col-key="' + esc(c.key) + '" title="' + esc(c.title) + '">' + esc(c.label) + "</th>";
        })
        .join("");

      const bodyRows = stuList
        .map(function (stu) {
          const attSt = dt ? getStudentAtt(dt, stu.erpId) : "";
          let doneSec = 0;
          const totalSec = cols.filter(function (c) { return c.kind === "sec"; }).length;

          const cellsHtml = cols
            .map(function (c) {
              if (c.kind === "wrong") {
                const ws = wmap[stu.erpId + "|" + c.key];
                const progVal = (omr.progressMap && omr.progressMap[stu.erpId] && omr.progressMap[stu.erpId].state && omr.progressMap[stu.erpId].state[c.key]) || "";
                if (ws && ws.progCellVal) {
                  const isDone = ws.stillWrongCount === 0 && ws.answeredCount >= (ws.items ? ws.items.length : 1);
                  return (
                    '<td><span class="v2-cell-btn ' + (isDone ? "c-perfect" : "c-part") + '" style="cursor:default;" title="' + esc(c.title) + '">' +
                    esc(ws.progCellVal) +
                    "</span></td>"
                  );
                }
                if (progVal) {
                  return '<td><span class="v2-cell-btn c-part" style="cursor:default;">' + esc(progVal) + "</span></td>";
                }
                return '<td><span style="color:var(--border-strong);">·</span></td>';
              }

              const rec = rmap[stu.erpId + "|" + c.key];
              const progVal = (omr.progressMap && omr.progressMap[stu.erpId] && omr.progressMap[stu.erpId].state && omr.progressMap[stu.erpId].state[c.key]) || "";
              let cls = "";
              let mainTxt = "-";
              let subTxt = "";

              if (rec && rec.solvedCount > 0) {
                const isPartial = rec.totalCount > 0 && rec.solvedCount < rec.totalCount;
                if (!isPartial) doneSec++;
                const pct = Number(rec.accuracyPct || 0);
                if (isPartial) {
                  cls = "c-part";
                  mainTxt = rec.solvedCount + "/" + rec.totalCount;
                  subTxt = pct + "%";
                } else if (rec.wrongCount === 0) {
                  cls = "c-perfect";
                  mainTxt = "100%";
                  subTxt = "완료";
                } else if (pct >= 80) {
                  cls = "c-good";
                  mainTxt = pct + "%";
                  subTxt = "오" + rec.wrongCount;
                } else if (pct >= 60) {
                  cls = "c-warn";
                  mainTxt = pct + "%";
                  subTxt = "오" + rec.wrongCount;
                } else {
                  cls = "c-low";
                  mainTxt = pct + "%";
                  subTxt = "오" + rec.wrongCount;
                }
              } else if (progVal) {
                cls = "c-part";
                mainTxt = progVal;
              }

              return (
                "<td>" +
                  '<button type="button" class="v2-cell-btn ' + cls + '" onclick="V2.openDrawer(\'' + esc(stu.erpId) + "','" + esc(c.key) + "')\" title=\"" + esc(stu.name + " · " + c.title) + '">' +
                    "<span>" + esc(mainTxt) + "</span>" +
                    (subTxt ? '<span class="v2-cell-sub">' + esc(subTxt) + "</span>" : "") +
                  "</button>" +
                "</td>"
              );
            })
            .join("");

          const attCell = dt
            ? '<td class="col-att"><button type="button" class="v2-att-btn st-' + esc(attSt) + '" onclick="V2.cycleAtt(\'' + esc(dt) + "','" + esc(stu.erpId) + "','" + esc(stu.name) + "')\">" + esc(attSt) + "</button></td>"
            : "";

          const searchHay = ((stu.name || "") + " " + (stu.school || "") + " " + (stu._todayBan || stu.naesinBan || "") + " " + (stu.regBan || "")).toLowerCase();
          const hideRow = STATE.today.search.trim() && searchHay.indexOf(STATE.today.search.trim().toLowerCase()) === -1;
          return (
            '<tr data-v2-filter="' + esc(searchHay) + '"' + (hideRow ? ' style="display:none;"' : "") + ">" +
              '<td class="col-stu">' +
                '<div class="v2-stu-nm">' + esc(stu.name) + "</div>" +
                '<div class="v2-stu-meta">' + esc((stu.school || "") + " · " + (stu._todayBan || stu.naesinBan || "")) + "</div>" +
              "</td>" +
              attCell +
              '<td class="col-sum"><strong>' + doneSec + "</strong><span style=\"color:var(--muted);\">/" + totalSec + "</span></td>" +
              cellsHtml +
            "</tr>"
          );
        })
        .join("");

      tableHtml =
        '<div class="v2-table-card"><div class="v2-matrix-wrap"><table class="v2-matrix">' +
          "<thead>" +
            '<tr class="v2-grp-row">' +
              '<th rowspan="2" class="col-stu">학생 (학교 · 반)</th>' +
              (dt ? '<th rowspan="2" class="col-att">출결</th>' : "") +
              '<th rowspan="2" class="col-sum">완료</th>' +
              grpThs +
            "</tr>" +
            '<tr class="v2-col-row">' + colThs + "</tr>" +
          "</thead>" +
          "<tbody>" + bodyRows + "</tbody>" +
        "</table></div></div>";
    }

    stage.innerHTML = toolbarHtml + tableHtml;

    if (preserveScroll) {
      const nextWrap = stage.querySelector(".v2-matrix-wrap");
      if (nextWrap) {
        nextWrap.scrollLeft = prevL;
        nextWrap.scrollTop = prevT;
      }
    }
  }

  // =========================================================================
  // 8-B. Slide-Over Quick Grading Drawer (Zero Scroll Loss · Optimistic Save)
  // =========================================================================
  function renderDrawer(preserveScroll) {
    const root = document.getElementById("v2DrawerRoot");
    if (!root) return;
    const d = STATE.today.drawer;
    if (!d) {
      root.innerHTML = "";
      return;
    }

    const prevBody = preserveScroll ? root.querySelector(".v2-drawer-body") : null;
    const prevTop = prevBody ? prevBody.scrollTop : 0;

    const omr = STATE.data.omr;
    const items = (omr && omr.itemsBySec && omr.itemsBySec[d.secKey]) || [];
    const maxN = items.length || 20;
    const g = gradeSectionLocal(d.secKey, d.answers, d.fromNo, d.toNo);

    // Range presets (chunks of 20 if > 25 items)
    const rangeChips = [];
    rangeChips.push({ lbl: "전체 (1~" + maxN + ")", f: 1, t: maxN });
    if (maxN > 24) {
      for (let s = 1; s <= maxN; s += 20) {
        const e = Math.min(maxN, s + 19);
        rangeChips.push({ lbl: s + "~" + e, f: s, t: e });
      }
    }

    const rowsHtml = g.perItem
      .filter(function (pi) { return !d.subjOnly || pi.t === "subj"; })
      .map(function (pi) {
        const rowCls = pi.status === "ok" ? "is-ok" : pi.status === "ng" ? "is-ng" : "";
        let ctrlHtml = "";
        if (pi.t === "subj") {
          const opts = ["O", "△", "X"];
          ctrlHtml =
            '<div class="v2-q-bubbles">' +
              opts
                .map(function (opt) {
                  const active = pi.st === opt;
                  const bCls = active ? (opt === "O" ? "sel-ok" : opt === "△" ? "sel-mid" : "sel-ng") : "";
                  return '<button type="button" class="v2-bub ' + bCls + '" onclick="V2.drawerToggleAns(' + pi.n + ",'" + opt + "','subj')\">" + opt + "</button>";
                })
                .join("") +
              '<input type="text" class="v2-inp sm" style="width:110px;" placeholder="단답 입력..." value="' + esc(pi.txt || "") + '" onchange="V2.drawerSetSubjTxt(' + pi.n + ',this.value)">' +
            "</div>";
        } else {
          const opts = ["1", "2", "3", "4", "5", "X"];
          const selected = String(pi.st || "").split(",").filter(Boolean);
          const corNorm = normAns(pi.a, pi.t);
          ctrlHtml =
            '<div class="v2-q-bubbles">' +
              opts
                .map(function (opt) {
                  const active = selected.indexOf(opt) !== -1;
                  let bCls = "";
                  if (active) {
                    if (opt === "X") bCls = "sel-ng";
                    else bCls = pi.status === "ok" ? "sel-ok" : "sel-ng";
                  }
                  return '<button type="button" class="v2-bub ' + bCls + '" onclick="V2.drawerToggleAns(' + pi.n + ",'" + opt + "','" + esc(pi.t) + "')\">" + opt + "</button>";
                })
                .join("") +
            "</div>";
        }
        return (
          '<div class="v2-q-row ' + rowCls + '">' +
            '<span class="v2-q-no">' + pi.n + "</span>" +
            ctrlHtml +
            '<span class="v2-q-ans" title="정답: ' + esc(pi.d) + '">정답 ' + esc(pi.d || "-") + "</span>" +
          "</div>"
        );
      })
      .join("");

    root.innerHTML =
      '<div class="v2-drawer-bg" onclick="if(event.target===this) V2.closeDrawer(false)">' +
        '<div class="v2-drawer" role="dialog" aria-modal="true">' +
          '<div class="v2-drawer-head">' +
            "<div>" +
              '<div class="v2-drawer-title">' + esc(d.name) + " · " + esc(d.secTitle) + "</div>" +
              '<div class="v2-drawer-sub">' + esc(d.school + " · " + d.naesinBan) + " · 채점 " + g.solved + "/" + g.rangeCount + " · 정답 " + g.correct + " · 오답 " + g.wrong + " (" + g.pct + "%)</div>" +
            "</div>" +
            '<button type="button" class="v2-icon-btn" onclick="V2.closeDrawer(false)" aria-label="닫기">✕</button>' +
          "</div>" +
          '<div class="v2-drawer-bar">' +
            '<div class="v2-hscroll">' +
              rangeChips
                .map(function (rc) {
                  const act = d.fromNo === rc.f && d.toNo === rc.t;
                  return '<button type="button" class="v2-chip sm' + (act ? " active" : "") + '" onclick="V2.drawerSetRange(' + rc.f + "," + rc.t + ')">' + esc(rc.lbl) + "</button>";
                })
                .join("") +
            "</div>" +
            '<div class="v2-row">' +
              '<button type="button" class="v2-btn sm' + (d.subjOnly ? " v2-btn-pri" : "") + '" onclick="V2.drawerToggleSubjOnly()">서술형만 보기</button>' +
              '<button type="button" class="v2-btn sm" onclick="V2.drawerMarkAllO()">✓ 범위 전체 정답</button>' +
              '<button type="button" class="v2-btn sm" onclick="V2.drawerClearRange()">↺ 범위 초기화</button>' +
            "</div>" +
          "</div>" +
          '<div class="v2-drawer-body">' + (rowsHtml || '<div class="v2-empty">표시할 문항이 없습니다.</div>') + "</div>" +
          '<div class="v2-drawer-foot">' +
            "<div>" +
              (d.hasPrev ? '<button type="button" class="v2-btn v2-btn-rose sm" onclick="V2.drawerDelete()">🗑 기록 삭제</button>' : "") +
            "</div>" +
            '<div class="v2-row">' +
              '<button type="button" class="v2-btn sm" onclick="V2.closeDrawer(false)">닫기</button>' +
              '<button type="button" class="v2-btn v2-btn-pri" onclick="V2.saveDrawer()">💾 저장하고 닫기</button>' +
            "</div>" +
          "</div>" +
        "</div>" +
      "</div>";

    if (preserveScroll) {
      const nextBody = root.querySelector(".v2-drawer-body");
      if (nextBody) nextBody.scrollTop = prevTop;
    }
  }

  // =========================================================================
  // 9. VIEW 2: 오늘 브리핑 · 주간 시간표
  // =========================================================================
  function renderBriefingView(stage) {
    const p = STATE.data.portal;
    if (!p) {
      stage.innerHTML = renderLoadingSkeleton("오늘 브리핑 · 시간표 불러오는 중...");
      return;
    }

    const dates = p.dates || [];
    let dt = STATE.briefing.date || p.today || todayIso();
    if (dates.length && dates.indexOf(dt) === -1 && STATE.briefing.mode === "daily") {
      const nextMatch = dates.find(function (d) { return d >= dt; });
      if (nextMatch) dt = nextMatch;
    }
    const selTch = STATE.briefing.teacher || "";
    const teachers = p.teachers || [];

    const topBar =
      '<div class="v2-toolbar">' +
        '<div class="v2-row-between">' +
          '<div class="v2-row">' +
            '<div class="v2-seg">' +
              '<button type="button" class="v2-seg-btn' + (STATE.briefing.mode === "daily" ? " active" : "") + '" onclick="V2.setBriefMode(\'daily\')">📅 일별 브리핑</button>' +
              '<button type="button" class="v2-seg-btn' + (STATE.briefing.mode === "weekly" ? " active" : "") + '" onclick="V2.setBriefMode(\'weekly\')">🗓 주간 전체 시간표</button>' +
            "</div>" +
            (STATE.briefing.mode === "daily"
              ? '<button type="button" class="v2-btn sm" onclick="V2.stepBriefDate(-1)">◀ 이전</button>' +
                '<input type="date" class="v2-inp sm" value="' + esc(dt) + '" onchange="V2.setBriefDate(this.value)">' +
                '<button type="button" class="v2-btn sm" onclick="V2.stepBriefDate(1)">다음 ▶</button>' +
                '<button type="button" class="v2-btn sm v2-btn-pri" onclick="V2.setBriefDate(\'' + esc(p.today || todayIso()) + "')\">오늘</button>"
              : "") +
          "</div>" +
          '<div class="v2-row">' +
            '<select class="v2-inp sm" onchange="V2.setBriefTeacher(this.value)">' +
              '<option value="">전체 선생님 강조 해제</option>' +
              teachers
                .map(function (t) {
                  return '<option value="' + esc(t) + '"' + (t === selTch ? " selected" : "") + ">" + esc(t) + " 선생님 강조</option>";
                })
                .join("") +
            "</select>" +
          "</div>" +
        "</div>" +
      "</div>";

    const renderBlock = function (blk) {
      const thCols = (blk.columns || [])
        .map(function (c) {
          return "<th>" + esc(c.name || c.oldName || "-") + "</th>";
        })
        .join("");
      const trs = (blk.periods || [])
        .map(function (per) {
          const tds = (per.cells || [])
            .map(function (cell) {
              const hit = selTch && String(cell.teacher || "").indexOf(selTch) !== -1;
              return (
                '<td class="' + (hit ? "v2-tt-hit" : "") + '">' +
                  (cell.subject ? '<div class="v2-tt-sub">' + esc(cell.subject) + "</div>" : "") +
                  (cell.teacher ? '<div class="v2-tt-tch">' + esc(cell.teacher) + "</div>" : "") +
                  (!cell.subject && !cell.teacher ? '<span style="color:var(--border-strong);">-</span>' : "") +
                "</td>"
              );
            })
            .join("");
          return '<tr><td class="v2-tt-time">' + esc(per.time || (per.isHomeroom ? "담임" : "")) + "</td>" + tds + "</tr>";
        })
        .join("");

      return (
        '<div class="v2-card">' +
          '<div class="v2-card-head">' +
            '<div class="v2-card-title">' + esc(blk.group) + (blk.session ? " · " + esc(blk.session) : "") + "</div>" +
            '<div class="v2-row">' +
              (blk.hall ? '<span class="v2-pill-tag blue">' + esc(blk.hall) + "</span>" : "") +
              '<span class="v2-pill-tag">' + esc(formatShortDate(blk.date)) + "</span>" +
            "</div>" +
          "</div>" +
          '<div style="overflow-x:auto;"><table class="v2-tt-table"><thead><tr><th class="v2-tt-time">시간</th>' + thCols + "</tr></thead><tbody>" + trs + "</tbody></table></div>" +
        "</div>"
      );
    };

    if (STATE.briefing.mode === "weekly") {
      const weeks = p.weeks || [];
      const curBlk = (p.timetableBlocks || []).find(function (b) { return b.date >= (p.today || todayIso()); }) || (p.timetableBlocks || [])[0];
      const activeWeek = (curBlk && curBlk.week) || weeks[weeks.length - 1] || "";
      const weekBlocks = (p.timetableBlocks || []).filter(function (b) { return !activeWeek || b.week === activeWeek; });
      stage.innerHTML =
        topBar +
        '<div style="margin-bottom:8px; font-weight:800; font-size:13px; color:var(--text-2);">📌 ' + esc(activeWeek || "주간 전체 시간표") + " (" + weekBlocks.length + "개 블록)</div>" +
        '<div class="v2-grid-2">' + (weekBlocks.length ? weekBlocks.map(renderBlock).join("") : '<div class="v2-empty">표시할 주간 시간표가 없습니다.</div>') + "</div>";
      return;
    }

    // Daily mode: notices + today's blocks
    const notices = (p.dailyNotices || []).filter(function (n) {
      if (!n.startDate) return true;
      return n.startDate <= dt && (!n.endDate || n.endDate >= dt);
    });
    const scheds = (p.schedules || []).filter(function (s) {
      return s.startDate && s.startDate <= dt && (!s.endDate || s.endDate >= dt);
    });
    const dayBlocks = (p.timetableBlocks || []).filter(function (b) { return b.date === dt; });

    let noticeHtml = "";
    if (notices.length || scheds.length) {
      noticeHtml =
        '<div class="v2-card" style="margin-bottom:10px;">' +
          '<div class="v2-card-head"><div class="v2-card-title">📣 ' + esc(formatShortDate(dt)) + ' 공지 · 학사일정</div><span class="v2-pill-tag blue">' + (notices.length + scheds.length) + "건</span></div>" +
          '<div style="display:flex; flex-direction:column; gap:6px;">' +
            notices
              .map(function (n) {
                return (
                  '<div style="padding:7px 10px; border-radius:8px; background:' + (n.important ? "var(--amber-soft)" : "var(--surface-2)") + "; border:1px solid " + (n.important ? "var(--amber-border)" : "var(--border)") + ';">' +
                    '<div style="font-weight:800; font-size:12.5px;">' + (n.important ? "⭐ " : "") + "[" + esc(n.target || "전체") + "] " + esc(n.title) + "</div>" +
                    (n.content ? '<div style="font-size:12px; color:var(--text-2); margin-top:2px; white-space:pre-line;">' + esc(n.content) + "</div>" : "") +
                  "</div>"
                );
              })
              .join("") +
            scheds
              .map(function (s) {
                return (
                  '<div style="padding:6px 10px; border-radius:8px; background:var(--blue-soft); border:1px solid var(--blue-border); font-size:12px;">' +
                    "<strong>[" + esc(s.category) + "] " + esc(s.title) + "</strong>" +
                    (s.detail ? " — " + esc(s.detail) : "") +
                  "</div>"
                );
              })
              .join("") +
          "</div>" +
        "</div>";
    }

    stage.innerHTML =
      topBar +
      noticeHtml +
      '<div class="v2-grid-2">' +
        (dayBlocks.length
          ? dayBlocks.map(renderBlock).join("")
          : '<div class="v2-empty" style="grid-column:1/-1;">' + esc(formatShortDate(dt)) + "에 등록된 정규 시간표 블록이 없습니다. 상단 날짜 버튼으로 다른 수업일을 확인해 보세요.</div>") +
      "</div>";
  }

  // =========================================================================
  // 10. VIEW 3: 일정 · 분반 · 배부 · 학사방학
  // =========================================================================
  function initDefaultScheduleDate() {
    const ns = STATE.data.naesin;
    if (!ns || !Array.isArray(ns.sections) || !ns.sections.length) return;
    if (STATE.schedule.date) return;
    const dSet = {};
    ns.sections.forEach(function (s) { if (s.date) dSet[s.date] = true; });
    const dates = Object.keys(dSet).sort();
    const td = todayIso();
    STATE.schedule.date = dates.find(function (d) { return d >= td; }) || dates[dates.length - 1] || "";
  }

  function renderScheduleView(stage) {
    const tab = STATE.schedule.tab;
    const ns = STATE.data.naesin;
    const vac = STATE.data.vacation;

    const tabsHtml =
      '<div class="v2-toolbar">' +
        '<div class="v2-row-between">' +
          '<div class="v2-seg">' +
            '<button type="button" class="v2-seg-btn' + (tab === "schools" ? " active" : "") + '" onclick="V2.setSchedTab(\'schools\')">🏫 학교별 시험일정</button>' +
            '<button type="button" class="v2-seg-btn' + (tab === "sections" ? " active" : "") + '" onclick="V2.setSchedTab(\'sections\')">👥 일별 분반·출결</button>' +
            '<button type="button" class="v2-seg-btn' + (tab === "dist" ? " active" : "") + '" onclick="V2.setSchedTab(\'dist\')">📦 교재·정답지 배부</button>' +
            '<button type="button" class="v2-seg-btn' + (tab === "vacation" ? " active" : "") + '" onclick="V2.setSchedTab(\'vacation\')">🌴 학교 학사·방학</button>' +
          "</div>" +
          '<input type="search" class="v2-inp sm" style="width:180px;" placeholder="학교 · 학생 검색..." value="' + esc(STATE.schedule.search) + '" oninput="V2.setSchedSearch(this.value)">' +
        "</div>" +
      "</div>";

    const q = STATE.schedule.search.trim().toLowerCase();

    if (tab === "vacation") {
      if (!vac) {
        stage.innerHTML = tabsHtml + renderLoadingSkeleton("학교 학사·방학 일정 불러오는 중...");
        fetchDataset("vacation", false, STATE.schedule.vacYear);
        return;
      }
      const rows = vac.schools || [];
      const yrChips = (vac.availableYears || ["2026", "2027"])
        .map(function (y) {
          return '<button type="button" class="v2-chip sm' + (STATE.schedule.vacYear === y ? " active" : "") + '" onclick="V2.setVacYear(\'' + y + "')\">" + y + "학년도</button>";
        })
        .join("");
      stage.innerHTML =
        tabsHtml +
        '<div class="v2-row" style="margin-bottom:8px;">' + yrChips + '<span style="font-size:12px; color:var(--muted); font-weight:700;">총 ' + rows.length + "개 학교</span></div>" +
        '<div class="v2-table-card" style="overflow-x:auto;"><table class="v2-data-table">' +
          "<thead><tr><th>학교</th><th>재원</th><th>2학기 기말</th><th>겨울방학</th><th>2월 개학</th><th>봄방학</th><th>신학기</th><th>구분</th></tr></thead>" +
          "<tbody>" +
            rows
              .map(function (s) {
                const hay = ((s.schoolName || "") + " " + (s.region || "")).toLowerCase();
                const hide = q && hay.indexOf(q) === -1;
                return (
                  '<tr data-v2-filter="' + esc(hay) + '"' + (hide ? ' style="display:none;"' : "") + ">" +
                    "<td><strong>" + esc(s.schoolName) + '</strong> <small style="color:var(--muted);">' + esc(s.region) + "</small></td>" +
                    "<td>" + (s.studentCount || 0) + "명</td>" +
                    "<td>" + esc(s.term2Final || "-") + "</td>" +
                    "<td>" + esc((s.winterStart || "") + (s.winterEnd ? " ~ " + s.winterEnd : "") || "-") + "</td>" +
                    "<td>" + esc(s.febSchoolPeriod || "-") + "</td>" +
                    "<td>" + esc(s.springBreakPeriod || "-") + "</td>" +
                    "<td>" + esc(s.newSemesterDate || "-") + "</td>" +
                    '<td><span class="v2-pill-tag">' + esc(s.vacationType || "-") + "</span></td>" +
                  "</tr>"
                );
              })
              .join("") +
          "</tbody></table></div>";
      return;
    }

    if (!ns) {
      stage.innerHTML = tabsHtml + renderLoadingSkeleton("내신 일정 · 분반 · 배부 불러오는 중...");
      return;
    }

    if (tab === "schools") {
      const stuCountBySchool = {};
      (ns.students || []).forEach(function (st) {
        stuCountBySchool[st.school] = (stuCountBySchool[st.school] || 0) + 1;
      });
      const schools = ns.schools || [];
      stage.innerHTML =
        tabsHtml +
        '<div class="v2-grid-auto">' +
          schools
            .map(function (s) {
              const dd = dDayLabel(s.examStart);
              const ddCls = dd === "D-Day" || /^D-[1-7]$/.test(dd) ? "rose" : /^D-\d+$/.test(dd) ? "blue" : "";
              const hay = ((s.school || "") + " " + (s.mathScope || "") + " " + (s.group || "")).toLowerCase();
              const hide = q && hay.indexOf(q) === -1;
              return (
                '<div class="v2-card" data-v2-filter="' + esc(hay) + '"' + (hide ? ' style="display:none;"' : "") + ">" +
                  '<div class="v2-card-head">' +
                    '<div class="v2-card-title">' + esc(s.school) + ' <small style="color:var(--muted);">(' + (stuCountBySchool[s.school] || 0) + "명)</small></div>" +
                    '<div class="v2-row">' +
                      '<span class="v2-pill-tag">' + esc(s.group) + "조</span>" +
                      (dd ? '<span class="v2-pill-tag ' + ddCls + '">' + esc(dd) + "</span>" : "") +
                    "</div>" +
                  "</div>" +
                  '<div style="font-size:12.5px; display:flex; flex-direction:column; gap:4px;">' +
                    "<div><strong>시험기간:</strong> " + esc(s.examStart || "미정") + (s.examEnd ? " ~ " + esc(s.examEnd) : "") + "</div>" +
                    (s.mathScope ? "<div><strong>수학범위:</strong> " + esc(s.mathScope) + "</div>" : "") +
                    (s.memo ? '<div style="color:var(--muted); font-size:12px;">메모: ' + esc(s.memo) + "</div>" : "") +
                  "</div>" +
                "</div>"
              );
            })
            .join("") +
        "</div>";
      return;
    }

    if (tab === "sections") {
      const dSet = {};
      (ns.sections || []).forEach(function (r) { if (r.date) dSet[r.date] = true; });
      const dates = Object.keys(dSet).sort();
      const dt = STATE.schedule.date || dates[0] || "";
      const dayRows = (ns.sections || []).filter(function (r) {
        return !dt || r.date === dt;
      });
      const bySec = {};
      dayRows.forEach(function (r) {
        if (!bySec[r.section]) bySec[r.section] = { section: r.section, teacher: r.teacher, room: r.room, rows: [] };
        bySec[r.section].rows.push(r);
      });
      const secCards = Object.keys(bySec)
        .sort(function (a, b) { return a.localeCompare(b, "ko"); })
        .map(function (sk) {
          const box = bySec[sk];
          return (
            '<div class="v2-card">' +
              '<div class="v2-card-head">' +
                '<div class="v2-card-title">' + esc(box.section) + " (" + box.rows.length + "명)</div>" +
                '<span class="v2-pill-tag blue">' + esc((box.teacher || "미배정") + (box.room ? " · " + box.room : "")) + "</span>" +
              "</div>" +
              '<div style="display:flex; flex-direction:column; gap:5px;">' +
                box.rows
                  .map(function (r) {
                    const hay = ((r.name || "") + " " + (r.school || "") + " " + (r.regBan || "") + " " + (r.section || "")).toLowerCase();
                    const hide = q && hay.indexOf(q) === -1;
                    return (
                      '<div data-v2-filter="' + esc(hay) + '" data-v2-disp="flex" style="' + (hide ? "display:none;" : "display:flex;") + ' align-items:center; justify-content:space-between; gap:8px; padding:4px 0; border-bottom:1px dashed var(--border);">' +
                        "<div><strong>" + esc(r.name) + '</strong> <small style="color:var(--muted);">' + esc(r.school + " · " + r.regBan) + "</small></div>" +
                        '<button type="button" class="v2-att-btn st-' + esc(r.status || "예정") + '" onclick="V2.cycleAtt(\'' + esc(r.date) + "','" + esc(r.erpId) + "','" + esc(r.name) + "')\">" + esc(r.status || "예정") + "</button>" +
                      "</div>"
                    );
                  })
                  .join("") +
              "</div>" +
            "</div>"
          );
        })
        .join("");

      stage.innerHTML =
        tabsHtml +
        '<div class="v2-hscroll" style="margin-bottom:10px;">' +
          dates
            .map(function (d) {
              return '<button type="button" class="v2-chip sm' + (dt === d ? " active" : "") + '" onclick="V2.setSchedDate(\'' + esc(d) + "')\">" + esc(formatShortDate(d)) + "</button>";
            })
            .join("") +
        "</div>" +
        '<div class="v2-grid-auto">' + (secCards || '<div class="v2-empty">해당 날짜의 분반 배정 정보가 없습니다.</div>') + "</div>";
      return;
    }

    // Tab 3: Distribution (bookDistDate & ansDistDate)
    const students = ns.students || [];
    stage.innerHTML =
      tabsHtml +
      '<div class="v2-table-card" style="overflow-x:auto;"><table class="v2-data-table">' +
        "<thead><tr><th>학생</th><th>학교</th><th>정규반</th><th>신청</th><th>마등 / 첫등</th><th>교재 배부</th><th>정답지 배부</th><th>비고</th></tr></thead>" +
        "<tbody>" +
          students
            .map(function (s) {
              const hay = ((s.name || "") + " " + (s.school || "") + " " + (s.regBan || "")).toLowerCase();
              const hide = q && hay.indexOf(q) === -1;
              return (
                '<tr data-v2-filter="' + esc(hay) + '"' + (hide ? ' style="display:none;"' : "") + ">" +
                  "<td><strong>" + esc(s.name) + "</strong></td>" +
                  "<td>" + esc(s.school) + "</td>" +
                  "<td>" + esc(s.regBan) + "</td>" +
                  '<td><span class="v2-pill-tag">' + esc(s.applyType || "-") + "</span></td>" +
                  '<td style="font-size:11.5px; color:var(--muted);">' + esc((s.madeung || "-") + " / " + (s.cheotdeung || "-")) + "</td>" +
                  '<td><button type="button" class="v2-btn sm' + (s.bookDistDate ? " v2-btn-em" : "") + '" onclick="V2.toggleDist(\'' + esc(s.erpId) + "','bookDistDate')\">" + (s.bookDistDate ? "✓ " + esc(s.bookDistDate) : "미배부") + "</button></td>" +
                  '<td><button type="button" class="v2-btn sm' + (s.ansDistDate ? " v2-btn-em" : "") + '" onclick="V2.toggleDist(\'' + esc(s.erpId) + "','ansDistDate')\">" + (s.ansDistDate ? "✓ " + esc(s.ansDistDate) : "미배부") + "</button></td>" +
                  '<td style="font-size:11.5px; color:var(--muted);">' + esc(s.notes || "") + "</td>" +
                "</tr>"
              );
            })
            .join("") +
        "</tbody></table></div>";
  }

  // =========================================================================
  // 11. VIEW 4: 학교 시험 성적 (Quick Editable Score Table)
  // =========================================================================
  function renderGradesView(stage) {
    const g = STATE.data.grades;
    if (!g) {
      stage.innerHTML = renderLoadingSkeleton("학교 시험 성적표 불러오는 중...");
      return;
    }
    const sheets = (g.sheets || []).filter(function (s) { return s.hasData; });
    const subjects = g.subjects || [];
    const q = STATE.grades.search.trim().toLowerCase();
    const schFilter = STATE.grades.school;
    const schools = [];
    const schSet = {};
    (g.students || []).forEach(function (st) {
      if (st.school && !schSet[st.school]) { schSet[st.school] = true; schools.push(st.school); }
    });
    schools.sort(function (a, b) { return a.localeCompare(b, "ko"); });

    const rows = (g.students || []).filter(function (st) {
      if (schFilter && st.school !== schFilter) return false;
      return true;
    });

    // Math subject average
    const mathSub = subjects.find(function (s) { return String(s.label || s.key || "").indexOf("수학") !== -1; }) || subjects[0];
    let mathSum = 0, mathCnt = 0, math90 = 0;
    if (mathSub) {
      rows.forEach(function (st) {
        const sc = st.scores && st.scores[mathSub.key] && st.scores[mathSub.key].score;
        const n = Number(sc);
        if (sc !== "" && sc != null && Number.isFinite(n)) {
          mathSum += n;
          mathCnt++;
          if (n >= 90) math90++;
        }
      });
    }
    const dirtyCnt = Object.keys(STATE.grades.dirty).length;

    const toolbar =
      '<div class="v2-toolbar">' +
        '<div class="v2-row-between">' +
          '<div class="v2-hscroll">' +
            sheets
              .map(function (sh) {
                return '<button type="button" class="v2-chip sm' + (g.activeSheet === sh.name ? " active" : "") + '" onclick="V2.setGradeSheet(\'' + esc(sh.name) + "')\">" + esc(sh.name) + "</button>";
              })
              .join("") +
          "</div>" +
          '<div id="v2GradeSaveHost" class="v2-row">' +
            (dirtyCnt
              ? '<button type="button" class="v2-btn sm v2-btn-pri" onclick="V2.saveGradeDirty()">💾 변경 저장 (' + dirtyCnt + "셀)</button>"
              : "") +
          "</div>" +
        "</div>" +
        '<div class="v2-row-between">' +
          '<div class="v2-row">' +
            '<select class="v2-inp sm" onchange="V2.setGradeSchool(this.value)">' +
              '<option value="">전체 학교 (' + schools.length + ")</option>" +
              schools.map(function (s) { return '<option value="' + esc(s) + '"' + (s === schFilter ? " selected" : "") + ">" + esc(s) + "</option>"; }).join("") +
            "</select>" +
            '<input type="search" class="v2-inp sm" style="width:160px;" placeholder="학생 · 반 검색..." value="' + esc(STATE.grades.search) + '" oninput="V2.setGradeSearch(this.value)">' +
          "</div>" +
          '<div class="v2-stat-strip" style="border-top:none; padding-top:0;">' +
            '<span class="v2-stat-item">학생 <span class="v2-stat-num">' + rows.length + "명</span></span>" +
            (mathSub
              ? '<span class="v2-stat-item">' + esc(mathSub.label || "수학") + ' 평균 <span class="v2-stat-num blue">' + (mathCnt ? (mathSum / mathCnt).toFixed(1) : "-") + "점</span></span>" +
                '<span class="v2-stat-item">90점↑ <span class="v2-stat-num em">' + math90 + "/" + mathCnt + "명</span></span>"
              : "") +
          "</div>" +
        "</div>" +
      "</div>";

    const subThs = subjects
      .map(function (s) {
        return '<th style="text-align:center;">' + esc(s.label || s.key) + "</th>";
      })
      .join("");

    const bodyHtml = rows
      .map(function (st) {
        const subTds = subjects
          .map(function (s) {
            const cur = (st.scores && st.scores[s.key]) || { score: "", grade: "" };
            const kSc = st.rowNumber + "|" + s.scoreCol;
            const dSc = STATE.grades.dirty[kSc];
            const valSc = dSc ? dSc.val : cur.score;
            return (
              '<td style="text-align:center;">' +
                '<input type="text" class="v2-grade-inp' + (dSc ? " dirty" : "") + '" value="' + esc(valSc) + '" ' +
                  'onchange="V2.editGradeCell(' + st.rowNumber + ",'" + esc(st.name) + "','" + esc(st.school) + "'," + s.scoreCol + ",'" + esc(s.key) + "',this.value,this)\">" +
              "</td>"
            );
          })
          .join("");
        const gHay = ((st.name || "") + " " + (st.school || "") + " " + (st.mathBan || "") + " " + (st.sciBan || "")).toLowerCase();
        const hideRow = q && gHay.indexOf(q) === -1;
        return (
          '<tr data-v2-filter="' + esc(gHay) + '"' + (hideRow ? ' style="display:none;"' : "") + ">" +
            "<td><strong>" + esc(st.name) + "</strong></td>" +
            "<td>" + esc(st.school) + "</td>" +
            '<td style="color:var(--muted); font-size:12px;">' + esc(st.mathBan || "") + "</td>" +
            subTds +
          "</tr>"
        );
      })
      .join("");

    stage.innerHTML =
      toolbar +
      '<div class="v2-table-card" style="overflow:auto; max-height:calc(100dvh - 205px);"><table class="v2-data-table">' +
        "<thead><tr><th>학생</th><th>학교</th><th>" + esc(g.banColLabel || "반") + "</th>" + subThs + "</tr></thead>" +
        "<tbody>" + (bodyHtml || '<tr><td colspan="' + (subjects.length + 3) + '" style="text-align:center; padding:30px; color:var(--muted);">표시할 학생이 없습니다.</td></tr>') + "</tbody>" +
      "</table></div>";
  }

  function renderLoadingSkeleton(msg) {
    return (
      '<div class="v2-card" style="padding:26px 18px;">' +
        '<div style="font-weight:800; color:var(--blue); margin-bottom:12px;">⚡ ' + esc(msg) + "</div>" +
        '<div style="display:flex; flex-direction:column; gap:10px;">' +
          '<div class="v2-skel" style="width:65%;"></div>' +
          '<div class="v2-skel" style="width:92%;"></div>' +
          '<div class="v2-skel" style="width:84%;"></div>' +
          '<div class="v2-skel" style="width:76%;"></div>' +
        "</div>" +
      "</div>"
    );
  }

  // =========================================================================
  // 12. View Switcher & Renderer
  // =========================================================================
  function renderActiveView(preserveScroll) {
    const stage = document.getElementById("v2Stage");
    if (!stage) return;
    if (STATE.view === "today") renderTodayView(stage, preserveScroll);
    else if (STATE.view === "briefing") renderBriefingView(stage);
    else if (STATE.view === "schedule") renderScheduleView(stage);
    else if (STATE.view === "grades") renderGradesView(stage);
  }

  async function switchView(viewName) {
    if (!VIEW_META[viewName]) viewName = "today";
    STATE.view = viewName;
    closeMobileMenu();

    // Update sidebar active state & breadcrumb
    document.querySelectorAll(".v2-nav-btn[data-view]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-view") === viewName);
    });
    const meta = VIEW_META[viewName];
    const catEl = document.getElementById("v2CrumbCat");
    const curEl = document.getElementById("v2CrumbCur");
    if (catEl) catEl.textContent = meta.cat;
    if (curEl) curEl.textContent = meta.title;

    const key = viewName === "today" ? "omr" : viewName === "briefing" ? "portal" : viewName === "schedule" ? "naesin" : "grades";

    // Step 1: 0.01s Instant Hydrate from Memory / IndexedDB!
    const hadLocal = await hydrateFromIdb(key);
    if (key === "omr" && STATE.data.omr) initDefaultTodayDate();
    if (key === "naesin" && STATE.data.naesin) initDefaultScheduleDate();
    renderActiveView(false);

    if (hadLocal) {
      const ageSec = Math.round((Date.now() - (STATE.ts[key] || 0)) / 1000);
      setSyncPill(ageSec < 45 ? "⚡ 로컬 즉시 로드" : "⚡ 캐시 표시 · 갱신 중", "is-fast");
    }

    // Step 2: Background SWR Refresh if stale
    if (STATE.session) {
      fetchDataset(key, false);
    }
  }

  function openMobileMenu() {
    const sb = document.getElementById("v2Sidebar");
    const bg = document.getElementById("v2SbBackdrop");
    if (sb) sb.classList.add("open");
    if (bg) bg.classList.add("open");
  }

  function closeMobileMenu() {
    const sb = document.getElementById("v2Sidebar");
    const bg = document.getElementById("v2SbBackdrop");
    if (sb) sb.classList.remove("open");
    if (bg) bg.classList.remove("open");
  }

  // =========================================================================
  // 13. Public Action Namespace (window.V2)
  // =========================================================================
  window.V2 = {
    switchView: switchView,
    openMobileMenu: openMobileMenu,
    closeMobileMenu: closeMobileMenu,

    toggleTheme: function () {
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      const next = isDark ? "light" : "dark";
      if (next === "dark") document.documentElement.setAttribute("data-theme", "dark");
      else document.documentElement.removeAttribute("data-theme");
      try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
      const btn = document.getElementById("v2ThemeBtn");
      if (btn) btn.textContent = next === "dark" ? "☀" : "☾";
    },

    setLoginMode: function (mode) {
      STATE.loginMode = mode === "admin" ? "admin" : "teacher";
      document.getElementById("v2TabTeacher").classList.toggle("active", STATE.loginMode === "teacher");
      document.getElementById("v2TabAdmin").classList.toggle("active", STATE.loginMode === "admin");
      document.getElementById("v2TeacherField").style.display = STATE.loginMode === "teacher" ? "block" : "none";
      const pinLbl = document.getElementById("v2PinLbl");
      const pinInp = document.getElementById("v2PinInp");
      if (pinLbl) pinLbl.textContent = STATE.loginMode === "admin" ? "관리자 비밀번호" : "선생님 비밀번호";
      if (pinInp) pinInp.placeholder = STATE.loginMode === "admin" ? "관리자 비밀번호 입력" : "초기 비밀번호: 1111";
    },

    submitLogin: async function (ev) {
      if (ev) ev.preventDefault();
      const errEl = document.getElementById("v2LoginErr");
      const btn = document.getElementById("v2LoginSubmit");
      const pinInp = document.getElementById("v2PinInp");
      const sel = document.getElementById("v2TeacherSel");
      const customInp = document.getElementById("v2TeacherCustom");
      const teacherName =
        STATE.loginMode === "admin"
          ? "송예석"
          : sel && sel.value === "__custom__"
          ? (customInp ? customInp.value.trim() : "")
          : sel
          ? sel.value.trim()
          : "";
      const password = pinInp ? pinInp.value.trim() : "";

      if (STATE.loginMode === "teacher" && !teacherName) {
        errEl.textContent = "선생님을 선택하거나 성함을 입력해 주세요.";
        errEl.style.display = "block";
        return;
      }
      if (!password) {
        errEl.textContent = "비밀번호를 입력해 주세요.";
        errEl.style.display = "block";
        return;
      }

      errEl.style.display = "none";
      btn.disabled = true;
      btn.textContent = "안전 인증 중...";
      try {
        const res = await gasPost({
          action: "v2_auth",
          mode: STATE.loginMode,
          teacherName: teacherName,
          password: password
        });
        if (!res || !res.success || !res.token) {
          errEl.textContent = (res && res.message) || "로그인에 실패했습니다.";
          errEl.style.display = "block";
          if (pinInp) { pinInp.focus(); pinInp.select(); }
          return;
        }
        try { localStorage.setItem("CMS_V2_LAST_TEACHER", res.teacherName || teacherName); } catch (_) {}
        saveSession({
          token: res.token,
          role: res.role,
          teacherName: res.teacherName,
          exp: res.exp
        });
        if (pinInp) pinInp.value = "";
        hideLoginGate();
        toast("⚡ " + res.teacherName + " 선생님, 초고속 V2에 오신 것을 환영합니다!", "ok");
        switchView(STATE.view);
        scheduleParallelPrefetch();
      } catch (err) {
        errEl.textContent = "네트워크 오류: " + (err.message || err);
        errEl.style.display = "block";
      } finally {
        btn.disabled = false;
        btn.textContent = "⚡ 초고속 V2 시작하기";
      }
    },

    logout: function () {
      if (!window.confirm("현재 기기에서 로그아웃할까요?")) return;
      clearSession();
      showLoginGate("");
    },

    openProfileMenu: function () {
      if (!STATE.session) {
        showLoginGate("");
        return;
      }
      toast((STATE.session.role === "admin" ? "🔐 관리자: " : "👤 ") + STATE.session.teacherName + " 로그인 유지 중 (30일)");
    },

    refreshActiveView: function (force) {
      const key =
        STATE.view === "today"
          ? "omr"
          : STATE.view === "briefing"
          ? "portal"
          : STATE.view === "schedule"
          ? (STATE.schedule.tab === "vacation" ? "vacation" : "naesin")
          : "grades";
      fetchDataset(key, Boolean(force));
    },

    // --- 1-click Direct OMR Scanner Launcher ---
    openDirectOmrScanner: async function (btnEl) {
      const win = window.open("about:blank", "_blank");
      if (btnEl) btnEl.disabled = true;
      try {
        const res = await rpc("issueNaesinOmrScannerToken", []);
        const url = res && res.success && res.token
          ? "https://cms-pc.github.io/omr/#api=" + encodeURIComponent(res.apiUrl || GAS_API_URL) + "&tok=" + encodeURIComponent(res.token)
          : "https://cms-pc.github.io/omr/";
        if (win && !win.closed) win.location.href = url;
        else window.open(url, "_blank");
      } catch (err) {
        if (win && !win.closed) win.close();
        toast("OMR 스캐너 연결 실패: " + (err.message || err), "err");
      } finally {
        if (btnEl) btnEl.disabled = false;
      }
    },

    // --- Today View Controls ---
    setTodayDate: function (d) {
      STATE.today.date = d;
      STATE.today.ban = "";
      renderActiveView(false);
    },
    setTodayBan: function (b) {
      STATE.today.ban = b;
      renderActiveView(false);
    },
    setTodaySearch: function (val) {
      STATE.today.search = val;
      const q = String(val || "").trim().toLowerCase();
      const rows = document.querySelectorAll("#v2Stage tr[data-v2-filter]");
      if (rows.length) {
        rows.forEach(function (tr) {
          const hay = tr.getAttribute("data-v2-filter") || "";
          tr.style.display = (!q || hay.indexOf(q) !== -1) ? "" : "none";
        });
      } else {
        renderActiveView(false);
      }
    },
    setTodaySubView: function (sv) {
      STATE.today.subView = sv;
      renderActiveView(false);
    },
    jumpMatrixCol: function (colKey) {
      const wrap = document.querySelector(".v2-matrix-wrap");
      const th = document.querySelector('th[data-col-key="' + colKey + '"]');
      if (wrap && th) {
        const left = Math.max(0, th.offsetLeft - 220);
        wrap.scrollTo({ left: left, behavior: "smooth" });
      }
    },

    // --- 1-Tap Optimistic Attendance Cycle ---
    cycleAtt: function (dateStr, erpId, stuName) {
      if (!dateStr || !erpId) return;
      const order = ["예정", "출석", "결석", "보강"];
      const cur = getStudentAtt(dateStr, erpId) || "예정";
      const next = order[(order.indexOf(cur) + 1) % order.length];
      setStudentAttLocal(dateStr, erpId, next);
      renderActiveView(true);

      STATE.attQueue.pending[dateStr + "|" + erpId] = {
        date: dateStr,
        erpId: erpId,
        name: stuName || "",
        status: next
      };
      updateQueueBadge();
      if (STATE.attQueue.timer) clearTimeout(STATE.attQueue.timer);
      STATE.attQueue.timer = setTimeout(flushAttQueue, 420);
    },

    // --- Quick Grading Drawer Controls ---
    openDrawer: function (erpId, secKey) {
      const omr = STATE.data.omr;
      if (!omr) return;
      const stu = (omr.students || []).find(function (s) { return s.erpId === erpId; });
      const sec =
        (omr.sections || []).find(function (x) { return x.key === secKey; }) ||
        (omr.prepOrigExams || []).find(function (x) { return (x.secKey || x.key) === secKey; });
      if (!stu || !sec) return;
      const items = (omr.itemsBySec && omr.itemsBySec[secKey]) || [];
      const maxN = items.length || 20;
      const prev = (omr.results || []).find(function (r) { return r.erpId === erpId && r.secKey === secKey; });
      STATE.today.drawer = {
        erpId: stu.erpId,
        name: stu.name,
        school: stu.school || "",
        naesinBan: stu.naesinBan || "",
        secKey: secKey,
        secTitle: sec.title || sec.shortLbl || secKey,
        fromNo: 1,
        toNo: maxN,
        answers: prev && prev.answers ? Object.assign({}, prev.answers) : {},
        hasPrev: Boolean(prev),
        subjOnly: false,
        dirty: false
      };
      renderDrawer(false);
    },

    closeDrawer: function (force) {
      const d = STATE.today.drawer;
      if (!d) return;
      if (!force && d.dirty && !window.confirm("저장하지 않은 채점 변경 사항이 있습니다. 닫을까요?")) return;
      STATE.today.drawer = null;
      renderDrawer(false);
    },

    drawerToggleAns: function (qno, opt, qType) {
      const d = STATE.today.drawer;
      if (!d) return;
      const k = String(qno);
      if (qType === "subj" || opt === "O" || opt === "△" || opt === "X") {
        d.answers[k] = d.answers[k] === opt ? "" : opt;
      } else if (qType === "multi") {
        const cur = String(d.answers[k] || "").split(",").filter(Boolean).filter(function (x) { return x !== "X"; });
        const idx = cur.indexOf(opt);
        if (idx >= 0) cur.splice(idx, 1);
        else cur.push(opt);
        cur.sort(function (a, b) { return Number(a) - Number(b); });
        d.answers[k] = cur.join(",");
      } else {
        d.answers[k] = d.answers[k] === opt ? "" : opt;
      }
      d.dirty = true;
      renderDrawer(true);
    },

    drawerSetSubjTxt: function (qno, rawTxt) {
      const d = STATE.today.drawer;
      if (!d) return;
      const txt = String(rawTxt == null ? "" : rawTxt).trim().slice(0, 80);
      d.answers["t_" + qno] = txt;
      const items = (STATE.data.omr && STATE.data.omr.itemsBySec && STATE.data.omr.itemsBySec[d.secKey]) || [];
      const it = items.find(function (x) { return Number(x.n) === Number(qno); });
      if (txt && it) {
        d.answers[String(qno)] = matchSubjShort(txt, it.d || it.a) ? "O" : "X";
      }
      d.dirty = true;
      renderDrawer(true);
    },

    drawerSetRange: function (f, t) {
      const d = STATE.today.drawer;
      if (!d) return;
      d.fromNo = f;
      d.toNo = t;
      renderDrawer(true);
    },

    drawerToggleSubjOnly: function () {
      const d = STATE.today.drawer;
      if (!d) return;
      d.subjOnly = !d.subjOnly;
      renderDrawer(true);
    },

    drawerMarkAllO: function () {
      const d = STATE.today.drawer;
      if (!d) return;
      const g = gradeSectionLocal(d.secKey, d.answers, d.fromNo, d.toNo);
      g.perItem.forEach(function (pi) {
        if (d.subjOnly && pi.t !== "subj") return;
        d.answers[String(pi.n)] = pi.t === "subj" ? "O" : normAns(pi.a, pi.t);
      });
      d.dirty = true;
      renderDrawer(true);
    },

    drawerClearRange: function () {
      const d = STATE.today.drawer;
      if (!d) return;
      for (let n = d.fromNo; n <= d.toNo; n++) {
        delete d.answers[String(n)];
        delete d.answers["t_" + n];
      }
      d.dirty = true;
      renderDrawer(true);
    },

    saveDrawer: async function () {
      const d = STATE.today.drawer;
      const omr = STATE.data.omr;
      if (!d || !omr) return;

      const items = (omr.itemsBySec && omr.itemsBySec[d.secKey]) || [];
      const totalCnt = items.length || 0;
      const scoped = {};
      for (let n = d.fromNo; n <= d.toNo; n++) {
        const k = String(n);
        if (d.answers[k]) scoped[k] = d.answers[k];
        if (d.answers["t_" + n]) scoped["t_" + n] = d.answers["t_" + n];
      }

      const fullGrade = gradeSectionLocal(d.secKey, d.answers, 1, totalCnt || 200);

      // 1) Optimistic UI Update (0ms!)
      const existingIdx = (omr.results || []).findIndex(function (r) {
        return r.erpId === d.erpId && r.secKey === d.secKey;
      });
      const optimisticRec = {
        id: existingIdx >= 0 ? omr.results[existingIdx].id : "opt_" + Date.now(),
        seasonCode: omr.seasonCode,
        erpId: d.erpId,
        name: d.name,
        school: d.school,
        naesinBan: d.naesinBan,
        secKey: d.secKey,
        secTitle: d.secTitle,
        totalCount: totalCnt,
        solvedCount: fullGrade.solved,
        correctCount: fullGrade.correct,
        wrongCount: fullGrade.wrong,
        accuracyPct: fullGrade.pct,
        wrongNos: fullGrade.wrongNos,
        answers: Object.assign({}, d.answers),
        method: "V2드로어"
      };
      if (existingIdx >= 0) omr.results[existingIdx] = optimisticRec;
      else omr.results.push(optimisticRec);
      idbPut("v2_omr", omr);

      const entry = {
        erpId: d.erpId,
        name: d.name,
        school: d.school,
        naesinBan: d.naesinBan,
        secKey: d.secKey,
        answers: scoped,
        mergeMode: true,
        replaceRanges: [[d.fromNo, d.toNo]],
        method: d.hasPrev ? "V2수정" : "V2채점"
      };
      const snapName = d.name + " · " + d.secTitle;
      STATE.today.drawer = null;
      renderDrawer(false);
      renderActiveView(true);
      toast("⚡ " + snapName + " 즉시 반영 · 시트 저장 중...");

      // 2) Persist to GAS in background
      STATE.savingOps++;
      updateQueueBadge();
      try {
        const res = await rpc("saveNaesinOmrBatch", [
          { seasonCode: omr.seasonCode, teacher: (STATE.session && STATE.session.teacherName) || "V2", entries: [entry] }
        ]);
        if (res && res.success) {
          if (Array.isArray(res.savedResults)) {
            res.savedResults.forEach(function (sr) {
              const i = omr.results.findIndex(function (r) { return r.erpId === sr.erpId && r.secKey === sr.secKey; });
              if (i >= 0) omr.results[i] = sr;
              else omr.results.push(sr);
            });
          }
          if (res.updatedProgressMap) {
            Object.keys(res.updatedProgressMap).forEach(function (eid) {
              omr.progressMap[eid] = res.updatedProgressMap[eid];
            });
          }
          idbPut("v2_omr", omr);
          renderActiveView(true);
          toast("✓ " + snapName + " 시트 저장 완료", "ok");
        } else {
          toast("저장 실패: " + ((res && res.message) || "오류"), "err");
        }
      } catch (err) {
        toast("저장 오류: " + (err.message || err), "err");
      } finally {
        STATE.savingOps = Math.max(0, STATE.savingOps - 1);
        updateQueueBadge();
      }
    },

    drawerDelete: async function () {
      const d = STATE.today.drawer;
      const omr = STATE.data.omr;
      if (!d || !omr) return;
      if (!window.confirm(d.name + " 학생의 [" + d.secTitle + "] 채점 기록을 삭제할까요?")) return;

      omr.results = (omr.results || []).filter(function (r) {
        return !(r.erpId === d.erpId && r.secKey === d.secKey);
      });
      if (omr.progressMap && omr.progressMap[d.erpId] && omr.progressMap[d.erpId].state) {
        delete omr.progressMap[d.erpId].state[d.secKey];
      }
      idbPut("v2_omr", omr);
      const delPayload = { erpId: d.erpId, secKey: d.secKey, seasonCode: omr.seasonCode, clearProgress: true };
      STATE.today.drawer = null;
      renderDrawer(false);
      renderActiveView(true);

      STATE.savingOps++;
      updateQueueBadge();
      try {
        const res = await rpc("deleteNaesinOmrResult", [delPayload]);
        if (res && res.success) toast("🗑 채점 기록을 삭제했습니다.", "ok");
        else toast("삭제 실패: " + ((res && res.message) || ""), "err");
      } catch (err) {
        toast("삭제 오류: " + (err.message || err), "err");
      } finally {
        STATE.savingOps = Math.max(0, STATE.savingOps - 1);
        updateQueueBadge();
      }
    },

    // --- Briefing Controls ---
    setBriefMode: function (m) {
      STATE.briefing.mode = m;
      renderActiveView(false);
    },
    setBriefDate: function (d) {
      if (!d) return;
      STATE.briefing.date = d;
      renderActiveView(false);
    },
    stepBriefDate: function (delta) {
      const p = STATE.data.portal;
      const dates = (p && p.dates) || [];
      if (!dates.length) return;
      const cur = STATE.briefing.date || p.today || dates[0];
      let idx = dates.indexOf(cur);
      if (idx === -1) {
        idx = dates.findIndex(function (d) { return d >= cur; });
        if (idx === -1) idx = dates.length - 1;
      } else {
        idx = Math.max(0, Math.min(dates.length - 1, idx + delta));
      }
      STATE.briefing.date = dates[idx];
      renderActiveView(false);
    },
    setBriefTeacher: function (t) {
      STATE.briefing.teacher = t;
      renderActiveView(false);
    },

    // --- Schedule Controls ---
    setSchedTab: function (t) {
      STATE.schedule.tab = t;
      renderActiveView(false);
      if (t === "vacation" && !STATE.data.vacation) {
        hydrateFromIdb("vacation").then(function (ok) {
          if (ok) renderActiveView(false);
          fetchDataset("vacation", false, STATE.schedule.vacYear);
        });
      }
    },
    setSchedDate: function (d) {
      STATE.schedule.date = d;
      renderActiveView(false);
    },
    setSchedSearch: function (val) {
      STATE.schedule.search = val;
      const q = String(val || "").trim().toLowerCase();
      const items = document.querySelectorAll("#v2Stage [data-v2-filter]");
      if (items.length) {
        items.forEach(function (el) {
          const hay = el.getAttribute("data-v2-filter") || "";
          const showDisp = el.getAttribute("data-v2-disp") || "";
          el.style.display = (!q || hay.indexOf(q) !== -1) ? showDisp : "none";
        });
      } else {
        renderActiveView(false);
      }
    },
    setVacYear: function (y) {
      STATE.schedule.vacYear = y;
      fetchDataset("vacation", true, y);
    },
    toggleDist: async function (erpId, field) {
      const ns = STATE.data.naesin;
      if (!ns) return;
      const stu = (ns.students || []).find(function (s) { return s.erpId === erpId; });
      if (!stu) return;
      const nextVal = stu[field] ? "" : todayMmDd();
      stu[field] = nextVal;
      idbPut("v2_naesin", ns);
      renderActiveView(false);

      const patch = { erpId: stu.erpId, name: stu.name };
      patch[field] = nextVal;
      STATE.savingOps++;
      updateQueueBadge();
      try {
        const res = await rpc("saveNaesinStudentUpdate", [
          { seasonCode: ns.activeSeasonCode, actor: (STATE.session && STATE.session.teacherName) || "V2", updates: [patch] }
        ]);
        if (res && res.success) toast("✓ " + stu.name + " 배부 상태 저장 완료", "ok");
        else toast("배부 저장 실패: " + ((res && res.message) || ""), "err");
      } catch (err) {
        toast("배부 저장 오류: " + (err.message || err), "err");
      } finally {
        STATE.savingOps = Math.max(0, STATE.savingOps - 1);
        updateQueueBadge();
      }
    },

    // --- Grades Controls ---
    setGradeSheet: function (sheetName) {
      if (Object.keys(STATE.grades.dirty).length && !window.confirm("저장하지 않은 성적 변경 사항이 있습니다. 시트를 전환할까요?")) return;
      STATE.grades.dirty = {};
      STATE.grades.sheetName = sheetName;
      fetchDataset("grades", true, sheetName);
    },
    setGradeSchool: function (sch) {
      STATE.grades.school = sch;
      renderActiveView(false);
    },
    setGradeSearch: function (val) {
      STATE.grades.search = val;
      const q = String(val || "").trim().toLowerCase();
      const rows = document.querySelectorAll("#v2Stage tr[data-v2-filter]");
      if (rows.length) {
        rows.forEach(function (tr) {
          const hay = tr.getAttribute("data-v2-filter") || "";
          tr.style.display = (!q || hay.indexOf(q) !== -1) ? "" : "none";
        });
      } else {
        renderActiveView(false);
      }
    },
    editGradeCell: function (rowNumber, name, school, col, subKey, val, inpEl) {
      const k = rowNumber + "|" + col;
      STATE.grades.dirty[k] = { rowNumber: rowNumber, name: name, school: school, col: col, subKey: subKey, val: String(val == null ? "" : val).trim() };
      if (inpEl) inpEl.classList.add("dirty");
      const host = document.getElementById("v2GradeSaveHost");
      const cnt = Object.keys(STATE.grades.dirty).length;
      if (host) {
        host.innerHTML = cnt
          ? '<button type="button" class="v2-btn sm v2-btn-pri" onclick="V2.saveGradeDirty()">💾 변경 저장 (' + cnt + "셀)</button>"
          : "";
      }
    },
    saveGradeDirty: async function () {
      const g = STATE.data.grades;
      const keys = Object.keys(STATE.grades.dirty);
      if (!g || !keys.length) return;
      const byRow = {};
      keys.forEach(function (k) {
        const it = STATE.grades.dirty[k];
        if (!byRow[it.rowNumber]) byRow[it.rowNumber] = { rowNumber: it.rowNumber, name: it.name, school: it.school, cells: [] };
        byRow[it.rowNumber].cells.push({ col: it.col, val: it.val });
        const st = (g.students || []).find(function (x) { return x.rowNumber === it.rowNumber; });
        if (st) {
          if (!st.scores) st.scores = {};
          if (!st.scores[it.subKey]) st.scores[it.subKey] = { score: "", grade: "" };
          st.scores[it.subKey].score = it.val;
        }
      });
      const updates = Object.values(byRow);
      STATE.grades.dirty = {};
      idbPut("v2_grades", g);
      renderActiveView(false);

      STATE.savingOps++;
      updateQueueBadge();
      try {
        const res = await rpc("saveNaesinGradeCells", [g.activeSheet, updates]);
        if (res && res.success) toast("✓ 성적 " + keys.length + "셀 시트 저장 완료", "ok");
        else toast("성적 저장 실패: " + ((res && res.message) || ""), "err");
      } catch (err) {
        toast("성적 저장 오류: " + (err.message || err), "err");
      } finally {
        STATE.savingOps = Math.max(0, STATE.savingOps - 1);
        updateQueueBadge();
      }
    }
  };

  // Global ESC Shortcut
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") {
      if (STATE.today.drawer) window.V2.closeDrawer(false);
      else closeMobileMenu();
    }
  });

  // =========================================================================
  // 14. Boot Sequence (< 150ms CDN Boot + 0.01s Local-First First Paint)
  // =========================================================================
  async function boot() {
    // Sync theme icon
    const themeBtn = document.getElementById("v2ThemeBtn");
    if (themeBtn && document.documentElement.getAttribute("data-theme") === "dark") {
      themeBtn.textContent = "☀";
    }

    // Check URL hash for 1-click auto-login token (#t=...&v=...)
    const h = parseUrlHash();
    if (h.v && VIEW_META[h.v]) {
      STATE.view = h.v;
    }
    if (h.t) {
      const payload = decodeJwtLikePayload(h.t);
      saveSession({
        token: h.t,
        role: payload && payload.role === "admin" ? "admin" : "teacher",
        teacherName: (payload && payload.name) || "선생님",
        exp: (payload && payload.exp) || Date.now() + 30 * 86400 * 1000
      });
      // Immediately strip token from address bar for security
      try {
        window.history.replaceState(null, "", window.location.pathname + (h.v ? "#v=" + encodeURIComponent(h.v) : ""));
      } catch (_) {}
    } else {
      STATE.session = loadSession();
      applySessionUI();
    }

    if (!STATE.session) {
      await switchView(STATE.view);
      showLoginGate("");
      return;
    }

    hideLoginGate();
    await switchView(STATE.view);
    scheduleParallelPrefetch();
  }

  boot();
})();
