(function () {
      "use strict";

      const DEFAULT_VAPID_PUBLIC_KEY_ = "BFW5slvaX6yTRVpCLxfcM20TKXUTOtAVohVmQkTFlYDc4MJH16Hqjam--eEY1ndCyA0Spe7bDJn9z9J5zcM1tHY";

      const PS = {
        open: false,
        loading: false,
        busy: false,
        tab: "inbox", // 'inbox' | 'compose' | 'admin'
        vapidPublicKey: DEFAULT_VAPID_PUBLIC_KEY_,
        swReg: null,
        lastErr: "",
        me: { teacherName: "", role: "teacher" },
        prefs: { enabled: true, prefNotice: true, prefTeamchat: true, prefMention: true },
        myDevices: [],
        currentDevice: { subscribed: false, enabled: false, deviceLabel: "" },
        currentEndpoint: "",
        unreadCount: 0,
        notices: [],
        adminDevices: null,
        highlightNoticeId: "",
        expandedReads: {},
        compose: {
          priority: "normal",
          targetMode: "all",
          selectedTeachers: {},
          title: "",
          body: "",
          sendPush: true,
          includeSelfPush: false
        },
        initedForKey: "",
        pollTimer: null
      };

      function psIsIos_() {
        try {
          const ua = navigator.userAgent || "";
          return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        } catch (_) {
          return false;
        }
      }

      function psIsStandalone_() {
        try {
          return Boolean(
            (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
            window.navigator.standalone === true
          );
        } catch (_) {
          return false;
        }
      }

      function psIsIosNonSafari_() {
        try {
          if (!psIsIos_()) return false;
          const ua = navigator.userAgent || "";
          return /CriOS|FxiOS|EdgiOS|KAKAOTALK|NAVER|Line\/|Instagram|FBAN|FBAV/i.test(ua);
        } catch (_) {
          return false;
        }
      }

      async function psEnsureSwReg_() {
        if (PS.swReg && PS.swReg.pushManager) return PS.swReg;
        if (!("serviceWorker" in navigator)) return null;
        try {
          let reg = await navigator.serviceWorker.getRegistration("/v2/");
          if (!reg) reg = await navigator.serviceWorker.getRegistration();
          if (!reg) reg = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
          if (reg && !reg.active) {
            try {
              const readyReg = await Promise.race([
                navigator.serviceWorker.ready,
                new Promise(function (res) { setTimeout(function () { res(reg); }, 2500); })
              ]);
              if (readyReg) reg = readyReg;
            } catch (_) {}
          }
          if (reg) PS.swReg = reg;
          return reg;
        } catch (_) {
          return null;
        }
      }

      window.cmsCopyPortalUrlForIos_ = function () {
        const u = "https://cms-pc.github.io/v2/";
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(u).then(function () {
              if (typeof toast === "function") toast("포털 주소가 복사되었습니다. Safari 주소창에 붙여넣어 열어주세요.");
            }).catch(function () {
              prompt("아래 주소를 복사해 Safari에서 열어주세요.", u);
            });
            return;
          }
        } catch (_) {}
        prompt("아래 주소를 복사해 Safari에서 열어주세요.", u);
      };

      function psEsc_(s) {
        return String(s == null ? "" : s)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      function psAuth_() {
        try {
          if (typeof window.getPortalAuthState === "function") return window.getPortalAuthState();
        } catch (_) {}
        return { loggedIn: false, role: "", teacher: "" };
      }

      function psIsPushSupported_() {
        return Boolean(
          window.__CMS_STANDALONE_V2__ &&
          "serviceWorker" in navigator &&
          "PushManager" in window &&
          "Notification" in window &&
          (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")
        );
      }

      function psIsIosSafariNotStandalone_() {
        return psIsIos_() && !psIsStandalone_();
      }

      function psDetectDeviceLabel_() {
        try {
          const ua = navigator.userAgent || "";
          let os = "PC";
          if (/iPhone/i.test(ua)) os = "iPhone";
          else if (/iPad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) os = "iPad";
          else if (/Android/i.test(ua)) os = "Android";
          else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
          else if (/Windows/i.test(ua)) os = "Windows";

          let br = "브라우저";
          if (/Edg\//i.test(ua)) br = "Edge";
          else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) br = "Chrome";
          else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) br = "Safari";
          else if (/Firefox\//i.test(ua)) br = "Firefox";

          const isStandalone = Boolean((window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone);
          return os + " · " + (isStandalone ? "PWA 앱" : br);
        } catch (_) {
          return "웹 브라우저";
        }
      }

      function psUrlB64ToUint8_(b64u) {
        const clean = String(b64u || "").trim().replace(/-/g, "+").replace(/_/g, "/");
        const pad = clean.length % 4 ? "=".repeat(4 - (clean.length % 4)) : "";
        const raw = atob(clean + pad);
        const out = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
        return out;
      }

      function psArrayBufToB64u_(buf) {
        if (!buf) return "";
        const bytes = new Uint8Array(buf);
        let bin = "";
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
      }

      async function psGetCurrentSub_() {
        if (!psIsPushSupported_()) return null;
        try {
          const reg = await psEnsureSwReg_();
          if (!reg || !reg.pushManager) return null;
          const sub = await reg.pushManager.getSubscription();
          PS.currentEndpoint = sub && sub.endpoint ? String(sub.endpoint) : "";
          return sub;
        } catch (_) {
          return null;
        }
      }

      function psRpc_(method, payload) {
        return new Promise(function (resolve, reject) {
          if (typeof google === "undefined" || !google.script || !google.script.run) {
            reject(new Error("서버 연결 모듈을 찾을 수 없습니다."));
            return;
          }
          google.script.run
            .withSuccessHandler(function (res) { resolve(res); })
            .withFailureHandler(function (err) { reject(err); })
            [method](payload);
        });
      }

      function psUpdateNavBadge_() {
        const btn = document.getElementById("cmsPushNavBtn");
        const dot = document.getElementById("cmsPushNavDot");
        const badge = document.getElementById("cmsPushNavBadge");
        const ico = document.getElementById("cmsPushNavIco");
        const auth = psAuth_();
        if (!btn) return;
        if (!auth.loggedIn) {
          btn.style.display = "none";
          return;
        }
        btn.style.display = "inline-flex";
        btn.classList.toggle("is-open", PS.open);

        const perm = ("Notification" in window) ? Notification.permission : "default";
        const isDeviceOn = Boolean(PS.currentDevice && PS.currentDevice.subscribed && PS.currentDevice.enabled && PS.prefs.enabled && perm === "granted");
        if (dot) {
          dot.classList.toggle("is-on", isDeviceOn);
          dot.classList.toggle("is-blocked", perm === "denied");
          dot.title = isDeviceOn ? "이 기기 앱 푸시 켜짐" : (perm === "denied" ? "브라우저 알림 차단됨" : "이 기기 앱 푸시 꺼짐");
        }
        if (ico && typeof window.cmsIc_ === "function") {
          ico.innerHTML = window.cmsIc_(isDeviceOn ? "bell" : "bellOff", 14);
        }
        if (badge) {
          const n = Math.max(0, Number(PS.unreadCount) || 0);
          badge.textContent = n > 99 ? "99+" : String(n);
          badge.classList.toggle("show", n > 0);
        }
      }

      function psGetTeacherList_() {
        const list = (typeof PORTAL !== "undefined" && PORTAL && Array.isArray(PORTAL.teachers))
          ? PORTAL.teachers.slice()
          : [];
        return list.filter(Boolean);
      }

      function psRenderMasterBar_() {
        const host = document.getElementById("cmsPushMasterHost");
        if (!host) return;
        const auth = psAuth_();
        const name = (PS.me && PS.me.teacherName) || auth.teacher || "선생님";
        const perm = ("Notification" in window) ? Notification.permission : "unsupported";
        const supported = psIsPushSupported_();
        const isOn = Boolean(PS.currentDevice && PS.currentDevice.subscribed && PS.currentDevice.enabled && perm === "granted");

        let statusText = "꺼짐 · 스위치를 켜면 로그인된 이 기기로 실시간 앱 푸시가 도착합니다.";
        if (!window.__CMS_STANDALONE_V2__) {
          statusText = "앱 푸시 알림은 초고속 직결 포털(cms-pc.github.io/v2/)에서 사용할 수 있습니다.";
        } else if (psIsIosNonSafari_()) {
          statusText = "아이폰 Chrome·카톡 내 브라우저에서는 앱 푸시가 제한됩니다. Safari로 열어 '홈 화면에 추가' 후 켜주세요.";
        } else if (psIsIosSafariNotStandalone_()) {
          statusText = "아이폰은 Safari 하단 공유 버튼 → '홈 화면에 추가' 후 홈 화면 아이콘으로 열어야 알림을 켤 수 있습니다.";
        } else if (!supported) {
          statusText = psIsIos_()
            ? "아이폰 iOS 16.4 이상 · 홈 화면 앱에서만 웹 푸시를 지원합니다. (홈 화면 아이콘 삭제 후 다시 추가해 보세요)"
            : "현재 브라우저는 웹 푸시 알림을 지원하지 않습니다. (Chrome · Edge · Safari 권장)";
        } else if (perm === "denied") {
          statusText = psIsIos_()
            ? "아이폰 설정 → 알림 → 'CMS 포털'에서 알림 허용을 켜신 뒤 다시 시도해 주세요."
            : "브라우저에서 알림이 차단되어 있습니다. 주소창 자물쇠 아이콘 → 알림 '허용' 후 다시 켜주세요.";
        } else if (isOn) {
          statusText = "켜짐 · " + name + " 선생님 명의로 공지·팀소통 앱 알림 수신 중 (로그아웃 시 자동 해제)";
        } else if (PS.currentDevice && PS.currentDevice.subscribed && !PS.currentDevice.enabled) {
          statusText = "일시 중지됨 · 스위치를 켜면 즉시 알림 수신이 재개됩니다.";
        }

        const envDiag = psDetectDeviceLabel_() + (psIsIos_() ? (psIsStandalone_() ? " (홈화면 앱)" : " (일반 브라우저)") : "");

        host.innerHTML =
          '<div class="cms-push-master">' +
            '<div class="cms-push-master-info">' +
              '<div class="cms-push-master-title">' +
                (typeof window.cmsIc_ === "function" ? window.cmsIc_(isOn ? "bell" : "bellOff", 15) : "") +
                '<span>이 기기 앱 푸시 알림</span>' +
                '<span class="cms-push-pill ' + (isOn ? "ok" : "") + '">' + (isOn ? "ON" : "OFF") + '</span>' +
              '</div>' +
              '<div class="cms-push-master-desc">' + psEsc_(statusText) + '</div>' +
              '<div style="font-size:10.5px; color:var(--text-4, #94a3b8); margin-top:3px;">현재 환경: ' + psEsc_(envDiag) + '</div>' +
              (PS.lastErr ? '<div style="font-size:11px; color:#dc2626; font-weight:600; margin-top:4px;">' + psEsc_(PS.lastErr) + '</div>' : '') +
            '</div>' +
            '<button type="button" id="cmsPushMasterToggleBtn" class="cms-push-switch ' + (isOn ? "on" : "") + '" ' +
              (PS.busy ? "disabled " : "") +
              'role="switch" aria-checked="' + (isOn ? "true" : "false") + '" aria-label="이 기기 앱 푸시 켜기 또는 끄기" ' +
              'onclick="cmsToggleMyDevicePush_()">' +
              '<span class="cms-push-switch-knob"></span>' +
            '</button>' +
          '</div>';
      }

      function psRenderTabs_() {
        const host = document.getElementById("cmsPushTabsHost");
        if (!host) return;
        const isAdmin = (PS.me && PS.me.role === "admin") || psAuth_().role === "admin";
        const tabs = [
          { id: "inbox", label: "공지함 · 내 설정", cnt: PS.unreadCount },
          { id: "compose", label: "선생님 공지 보내기", cnt: 0 }
        ];
        if (isAdmin) tabs.push({ id: "admin", label: "선생님 알림 관리", cnt: 0 });
        host.innerHTML = tabs.map(function (t) {
          return '<button type="button" class="cms-push-tab' + (PS.tab === t.id ? " active" : "") + '" onclick="cmsSwitchPushTab_(\'' + t.id + '\')">' +
            '<span>' + psEsc_(t.label) + '</span>' +
            (t.cnt > 0 ? '<span class="cms-push-tab-cnt">' + (t.cnt > 99 ? "99+" : t.cnt) + '</span>' : "") +
          '</button>';
        }).join("");
      }

      function psRenderInboxTab_() {
        const pr = PS.prefs || { enabled: true, prefNotice: true, prefTeamchat: true, prefMention: true };
        const isV2 = Boolean(window.__CMS_STANDALONE_V2__);
        const parts = [];

        if (!isV2) {
          parts.push(
            '<div class="cms-push-banner info">' +
              '<strong>초고속 직결 포털 전용 기능</strong><br>' +
              '앱 푸시 알림과 선생님 공지함은 <code>cms-pc.github.io/v2/</code>에서 무료로 동작합니다.' +
              '<div style="margin-top:8px;"><button type="button" class="cms-push-btn blue sm" onclick="if(typeof openCmsV2FastPortal_===\'function\') openCmsV2FastPortal_(this);">초고속 직결 포털 열기</button></div>' +
            '</div>'
          );
          return parts.join("");
        }

        if (psIsIosSafariNotStandalone_()) {
          const isNonSafari = psIsIosNonSafari_();
          parts.push(
            '<div class="cms-push-banner warn">' +
              '<strong>아이폰(iOS) 앱 알림 켜는 방법 (30초 · 1회만 설정)</strong><br>' +
              (isNonSafari
                ? '현재 <strong>Safari가 아닌 앱(Chrome · 카톡 등)</strong>으로 열려 있습니다.<br>1) 아래 버튼으로 포털 주소를 복사해 <strong>Safari</strong>에서 열기<br>2) Safari 하단 <strong>공유 버튼(□↑) → 홈 화면에 추가</strong><br>3) 홈 화면에 생긴 <strong>CMS 포털</strong> 아이콘을 눌러 로그인 후 알림 스위치 ON'
                : 'Apple iOS 정책상 일반 Safari 탭에서는 웹 푸시가 비활성화되어 있습니다.<br>1) Safari 하단 <strong>공유 버튼(□↑)</strong> 누르기<br>2) 아래로 내려 <strong>홈 화면에 추가</strong> 선택<br>3) 홈 화면에 생긴 <strong>CMS 포털</strong> 아이콘으로 열어서 알림 스위치 ON') +
              '<div style="margin-top:8px; display:flex; gap:6px; flex-wrap:wrap;">' +
                '<button type="button" class="cms-push-btn sm" onclick="cmsCopyPortalUrlForIos_()">포털 주소 복사 (Safari용)</button>' +
              '</div>' +
            '</div>'
          );
        }

        // 1) 개별 선생님 세부 알림 설정 카드
        parts.push(
          '<div class="cms-push-card">' +
            '<div class="cms-push-sec-hd">' +
              '<span class="cms-ic-in">' + (window.cmsIc_ ? window.cmsIc_("settings", 14) : "") + '<span>내 알림 수신 설정 (' + psEsc_(PS.me.teacherName || psAuth_().teacher) + ' 선생님)</span></span>' +
              '<button type="button" class="cms-push-btn sm" ' + (PS.busy ? "disabled " : "") + 'onclick="cmsSendMyTestPush_()">테스트 알림</button>' +
            '</div>' +
            '<div class="cms-push-pref-row">' +
              '<div><div class="cms-push-pref-lbl">선생님 전용 공지 알림</div><div class="cms-push-pref-sub">원장님·선생님이 보낸 긴급/일반 공지 수신</div></div>' +
              '<button type="button" class="cms-push-switch sm ' + (pr.prefNotice ? "on" : "") + '" ' + (PS.busy ? "disabled " : "") + 'role="switch" aria-checked="' + (pr.prefNotice ? "true" : "false") + '" onclick="cmsTogglePushPref_(\'prefNotice\')"><span class="cms-push-switch-knob"></span></button>' +
            '</div>' +
            '<div class="cms-push-pref-row">' +
              '<div><div class="cms-push-pref-lbl">팀소통 전체 새 글 알림</div><div class="cms-push-pref-sub">다른 선생님이 팀소통에 새 글을 올리면 즉시 알림</div></div>' +
              '<button type="button" class="cms-push-switch sm ' + (pr.prefTeamchat ? "on" : "") + '" ' + (PS.busy ? "disabled " : "") + 'role="switch" aria-checked="' + (pr.prefTeamchat ? "true" : "false") + '" onclick="cmsTogglePushPref_(\'prefTeamchat\')"><span class="cms-push-switch-knob"></span></button>' +
            '</div>' +
            '<div class="cms-push-pref-row">' +
              '<div><div class="cms-push-pref-lbl">팀소통 @내이름 멘션 알림</div><div class="cms-push-pref-sub">전체 글 알림을 꺼도 @' + psEsc_(PS.me.teacherName || psAuth_().teacher) + ' 호출 시 알림</div></div>' +
              '<button type="button" class="cms-push-switch sm ' + (pr.prefMention ? "on" : "") + '" ' + (PS.busy ? "disabled " : "") + 'role="switch" aria-checked="' + (pr.prefMention ? "true" : "false") + '" onclick="cmsTogglePushPref_(\'prefMention\')"><span class="cms-push-switch-knob"></span></button>' +
            '</div>' +
            (PS.myDevices && PS.myDevices.length
              ? ('<div style="margin-top:10px; padding-top:9px; border-top:1px solid var(--line, #e2e8f0);">' +
                  '<div style="font-size:11.5px; font-weight:700; color:var(--text-2, #475569); margin-bottom:4px;">로그인 연결된 내 기기 (' + PS.myDevices.length + '대)</div>' +
                  PS.myDevices.map(function (d) {
                    return '<div class="cms-push-dev-row">' +
                      '<div style="min-width:0;">' +
                        '<div style="font-weight:600; color:var(--text-1, #0f172a);">' + psEsc_(d.deviceLabel) +
                          (d.isCurrent ? ' <span class="cms-push-pill blue">현재 기기</span>' : "") +
                          ' <span class="cms-push-pill ' + (d.enabled ? "ok" : "") + '">' + (d.enabled ? "ON" : "OFF") + '</span>' +
                        '</div>' +
                        '<div style="font-size:10.5px; color:var(--text-3, #64748b); margin-top:2px;">갱신 ' + psEsc_(d.updatedAt || "-") + (d.lastPushedAt ? (" · 최근 수신 " + psEsc_(d.lastPushedAt)) : "") + '</div>' +
                      '</div>' +
                      '<button type="button" class="cms-push-btn sm danger" onclick="cmsDisconnectMyDevice_(\'' + psEsc_(d.endpointHash) + '\',' + (d.isCurrent ? "true" : "false") + ')">해제</button>' +
                    '</div>';
                  }).join("") +
                '</div>')
              : "") +
          '</div>'
        );

        // 2) 선생님 전용 공지 목록
        parts.push(
          '<div style="display:flex; align-items:center; justify-content:space-between; margin-top:2px;">' +
            '<div style="font-size:13px; font-weight:700; color:var(--text-1, #0f172a);">선생님 전용 공지함 (' + (PS.notices ? PS.notices.length : 0) + '건)</div>' +
            '<button type="button" class="cms-push-btn primary sm" onclick="cmsSwitchPushTab_(\'compose\')">공지 보내기</button>' +
          '</div>'
        );

        if (PS.loading && (!PS.notices || !PS.notices.length)) {
          parts.push('<div class="cms-push-card" style="text-align:center; padding:26px; color:var(--text-3, #64748b); font-size:12.5px;">공지함을 불러오는 중입니다...</div>');
        } else if (!PS.notices || !PS.notices.length) {
          parts.push('<div class="cms-push-card" style="text-align:center; padding:26px; color:var(--text-3, #64748b); font-size:12.5px;">아직 등록된 선생님 전용 공지가 없습니다.<br>우측 상단 <strong>공지 보내기</strong>로 첫 알림을 보내보세요.</div>');
        } else {
          const allTeachers = psGetTeacherList_();
          PS.notices.forEach(function (n) {
            const isUnread = Boolean(n.isTargetedToMe && !n.isReadByMe);
            const isUrgent = n.priority === "urgent";
            const isHi = PS.highlightNoticeId && PS.highlightNoticeId === n.noticeId;
            const targetLabel = n.targetMode === "selected"
              ? ("지정 " + (n.targetTeachers ? n.targetTeachers.length : 0) + "명")
              : "전체 선생님";
            const readList = Array.isArray(n.readTeachers) ? n.readTeachers : [];
            const readNameSet = {};
            readList.forEach(function (r) { readNameSet[r.teacherName] = r.readAt; });
            const expectedList = n.targetMode === "selected" ? (n.targetTeachers || []) : allTeachers;
            const unreadNames = expectedList.filter(function (t) { return !readNameSet[t]; });
            const showReads = Boolean(PS.expandedReads[n.noticeId]);

            parts.push(
              '<div class="cms-push-card' + (isUrgent ? " urgent" : "") + (isUnread ? " unread" : "") + '"' +
                (isHi ? ' style="box-shadow:0 0 0 2px #2563eb;"' : "") + '>' +
                '<div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px;">' +
                  '<div style="min-width:0; flex:1;">' +
                    '<div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-bottom:4px;">' +
                      (isUrgent ? '<span class="cms-push-pill urgent">긴급</span>' : '<span class="cms-push-pill">공지</span>') +
                      '<span class="cms-push-pill blue">' + psEsc_(targetLabel) + '</span>' +
                      (isUnread ? '<span class="cms-push-pill urgent">미확인</span>' : (n.isTargetedToMe ? '<span class="cms-push-pill ok">확인 완료</span>' : "")) +
                    '</div>' +
                    '<div style="font-size:13.5px; font-weight:700; color:var(--text-1, #0f172a); line-height:1.4;">' + psEsc_(n.title) + '</div>' +
                  '</div>' +
                  '<div style="text-align:right; font-size:11px; color:var(--text-3, #64748b); white-space:nowrap;">' +
                    '<div style="font-weight:600; color:var(--text-2, #475569);">' + psEsc_(n.senderName) + '</div>' +
                    '<div>' + psEsc_(n.createdAt) + '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="cms-push-notice-body">' + psEsc_(n.body) + '</div>' +
                '<div class="cms-push-notice-foot">' +
                  '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
                    (isUnread
                      ? '<button type="button" class="cms-push-btn blue sm" onclick="cmsMarkNoticeRead_(\'' + psEsc_(n.noticeId) + '\')">읽음 확인</button>'
                      : (n.readAtByMe ? '<span style="font-size:11px; color:var(--text-3, #64748b);">확인 ' + psEsc_(n.readAtByMe) + '</span>' : "")) +
                    (n.canManage
                      ? '<button type="button" class="cms-push-btn sm" onclick="cmsToggleReadList_(\'' + psEsc_(n.noticeId) + '\')">읽음 ' + n.readCount + '명' + (expectedList.length ? (" / " + expectedList.length) : "") + (showReads ? " 접기" : " 보기") + '</button>'
                      : '<span style="font-size:11px; color:var(--text-3, #64748b);">읽음 ' + n.readCount + '명</span>') +
                  '</div>' +
                  (n.canManage
                    ? ('<div style="display:flex; align-items:center; gap:5px;">' +
                        '<button type="button" class="cms-push-btn sm" onclick="cmsRemindUnreadNotice_(\'' + psEsc_(n.noticeId) + '\')">미확인 재알림</button>' +
                        '<button type="button" class="cms-push-btn sm danger" onclick="cmsDeletePushNotice_(\'' + psEsc_(n.noticeId) + '\')">삭제</button>' +
                      '</div>')
                    : "") +
                '</div>' +
                (n.canManage && showReads
                  ? ('<div style="margin-top:8px; padding:9px 10px; border-radius:8px; background:var(--surface-sub, #f8fafc); border:1px solid var(--line, #e2e8f0); font-size:11.5px; line-height:1.6;">' +
                      '<div><strong style="color:#15803d;">확인 완료 (' + readList.length + '명):</strong> ' +
                        (readList.length ? readList.map(function (r) { return psEsc_(r.teacherName); }).join(", ") : "없음") +
                      '</div>' +
                      (unreadNames.length
                        ? '<div style="margin-top:4px;"><strong style="color:#be123c;">미확인 (' + unreadNames.length + '명):</strong> ' + unreadNames.map(psEsc_).join(", ") + '</div>'
                        : '<div style="margin-top:4px; color:#15803d; font-weight:600;">대상 선생님 전원 확인 완료</div>') +
                      (n.pushDeviceCount > 0 ? '<div style="margin-top:4px; font-size:10.5px; color:var(--text-3, #64748b);">발송 당시 푸시 전송: ' + n.pushSentCount + '명 (' + n.pushDeviceCount + '대 기기)</div>' : "") +
                    '</div>')
                  : "") +
              '</div>'
            );
          });
        }
        return parts.join("");
      }

      function psRenderComposeTab_() {
        const c = PS.compose;
        const teachers = psGetTeacherList_();
        const selCount = Object.keys(c.selectedTeachers).filter(function (k) { return c.selectedTeachers[k]; }).length;
        return (
          '<div class="cms-push-card">' +
            '<div class="cms-push-sec-hd">' +
              '<span class="cms-ic-in">' + (window.cmsIc_ ? window.cmsIc_("megaphone", 14) : "") + '<span>선생님 전용 공지 작성 · 앱 푸시 발송</span></span>' +
            '</div>' +
            '<div style="display:flex; gap:6px; margin-bottom:10px;">' +
              '<button type="button" class="cms-push-btn sm ' + (c.priority === "normal" ? "primary" : "") + '" onclick="cmsSetComposeField_(\'priority\',\'normal\')">일반 공지</button>' +
              '<button type="button" class="cms-push-btn sm ' + (c.priority === "urgent" ? "danger" : "") + '" style="' + (c.priority === "urgent" ? "background:#e11d48;color:#fff;border-color:#e11d48;" : "") + '" onclick="cmsSetComposeField_(\'priority\',\'urgent\')">긴급 공지</button>' +
            '</div>' +
            '<div style="margin-bottom:10px;">' +
              '<div style="font-size:12px; font-weight:600; color:var(--text-2, #334155); margin-bottom:5px;">수신 대상 (로그인된 선생님만 수신)</div>' +
              '<div style="display:flex; gap:6px;">' +
                '<button type="button" class="cms-push-btn sm ' + (c.targetMode === "all" ? "primary" : "") + '" onclick="cmsSetComposeField_(\'targetMode\',\'all\')">전체 선생님</button>' +
                '<button type="button" class="cms-push-btn sm ' + (c.targetMode === "selected" ? "primary" : "") + '" onclick="cmsSetComposeField_(\'targetMode\',\'selected\')">특정 선생님 선택' + (selCount ? (" (" + selCount + "명)") : "") + '</button>' +
              '</div>' +
              (c.targetMode === "selected"
                ? ('<div class="cms-push-tchip-grid">' +
                    teachers.map(function (t) {
                      const on = Boolean(c.selectedTeachers[t]);
                      return '<button type="button" class="cms-push-tchip' + (on ? " sel" : "") + '" onclick="cmsToggleComposeTeacher_(\'' + psEsc_(t) + '\')">' + psEsc_(t) + '</button>';
                    }).join("") +
                  '</div>')
                : "") +
            '</div>' +
            '<div style="margin-bottom:9px;">' +
              '<label for="cmsPushTitleInp" style="display:block; font-size:12px; font-weight:600; color:var(--text-2, #334155); margin-bottom:4px;">제목</label>' +
              '<input id="cmsPushTitleInp" class="cms-push-inp" maxlength="120" placeholder="예: 오늘 오후 5시 30분 G반 교실 변경 안내" value="' + psEsc_(c.title) + '" oninput="cmsUpdateComposeText_(\'title\', this.value)">' +
            '</div>' +
            '<div style="margin-bottom:10px;">' +
              '<label for="cmsPushBodyInp" style="display:block; font-size:12px; font-weight:600; color:var(--text-2, #334155); margin-bottom:4px;">내용</label>' +
              '<textarea id="cmsPushBodyInp" class="cms-push-ta" maxlength="1500" placeholder="선생님들께 전달할 공지 내용을 입력해 주세요." oninput="cmsUpdateComposeText_(\'body\', this.value)">' + psEsc_(c.body) + '</textarea>' +
            '</div>' +
            '<label style="display:flex; align-items:center; gap:7px; font-size:12px; color:var(--text-2, #334155); margin-bottom:6px; cursor:pointer;">' +
              '<input type="checkbox" ' + (c.sendPush ? "checked " : "") + 'onchange="cmsSetComposeField_(\'sendPush\', this.checked)">' +
              '<span>로그인 · 알림 ON 상태인 선생님 기기로 즉시 앱 푸시 발송</span>' +
            '</label>' +
            '<label style="display:flex; align-items:center; gap:7px; font-size:11.5px; color:var(--text-3, #64748b); margin-bottom:12px; cursor:pointer;">' +
              '<input type="checkbox" ' + (c.includeSelfPush ? "checked " : "") + 'onchange="cmsSetComposeField_(\'includeSelfPush\', this.checked)">' +
              '<span>작성자인 내 기기에도 테스트로 함께 발송</span>' +
            '</label>' +
            '<button type="button" class="cms-push-btn blue" style="width:100%; height:36px; justify-content:center; font-size:13px;" ' + (PS.busy ? "disabled " : "") + 'onclick="cmsPublishTeacherNotice_()">' +
              (window.cmsIc_ ? window.cmsIc_("send", 14) : "") +
              '<span>' + (PS.busy ? "발송 중..." : "선생님 전용 공지 발송") + '</span>' +
            '</button>' +
          '</div>'
        );
      }

      function psRenderAdminTab_() {
        const devs = Array.isArray(PS.adminDevices) ? PS.adminDevices : [];
        const allTeachers = psGetTeacherList_();
        const byTeacher = {};
        devs.forEach(function (d) {
          if (!byTeacher[d.teacherName]) byTeacher[d.teacherName] = [];
          byTeacher[d.teacherName].push(d);
        });
        const onTeacherCount = Object.keys(byTeacher).filter(function (t) {
          return byTeacher[t].some(function (d) { return d.enabled; });
        }).length;
        const unconnected = allTeachers.filter(function (t) { return !byTeacher[t] || !byTeacher[t].length; });

        const parts = [];
        parts.push(
          '<div class="cms-push-banner info">' +
            '<strong>전체 선생님 앱 푸시 연결 현황</strong><br>' +
            '알림 수신 ON: <strong>' + onTeacherCount + '명</strong> · 연결 기기: <strong>' + devs.length + '대</strong> · 미연결: <strong>' + unconnected.length + '명</strong><br>' +
            '<span style="font-size:11px;">로그인된 선생님 기기만 목록에 나타나며, 로그아웃 시 즉시 목록에서 삭제됩니다.</span>' +
          '</div>'
        );

        const teacherKeys = Object.keys(byTeacher).sort();
        if (!teacherKeys.length) {
          parts.push('<div class="cms-push-card" style="text-align:center; padding:24px; color:var(--text-3, #64748b); font-size:12.5px;">아직 앱 푸시를 켠 로그인 선생님이 없습니다.<br>상단 스위치로 먼저 켜보시면 여기에 실시간 표시됩니다.</div>');
        } else {
          teacherKeys.forEach(function (tName) {
            const list = byTeacher[tName];
            const anyOn = list.some(function (d) { return d.enabled; });
            parts.push(
              '<div class="cms-push-card">' +
                '<div class="cms-push-sec-hd" style="margin-bottom:6px;">' +
                  '<span>' + psEsc_(tName) + ' 선생님 <span class="cms-push-pill ' + (anyOn ? "ok" : "") + '">' + (anyOn ? "수신 ON" : "일시중지") + '</span></span>' +
                  '<button type="button" class="cms-push-switch sm ' + (anyOn ? "on" : "") + '" ' + (PS.busy ? "disabled " : "") +
                    'title="관리자 원격 ON/OFF" onclick="cmsAdminToggleTeacher_(\'' + psEsc_(tName) + '\',' + (anyOn ? "false" : "true") + ')">' +
                    '<span class="cms-push-switch-knob"></span>' +
                  '</button>' +
                '</div>' +
                list.map(function (d) {
                  return '<div class="cms-push-dev-row">' +
                    '<div style="min-width:0;">' +
                      '<div style="font-weight:600; color:var(--text-1, #0f172a);">' + psEsc_(d.deviceLabel) +
                        ' <span class="cms-push-pill ' + (d.enabled ? "ok" : "") + '">' + (d.enabled ? "ON" : "OFF") + '</span>' +
                      '</div>' +
                      '<div style="font-size:10.5px; color:var(--text-3, #64748b); margin-top:2px;">' +
                        '공지:' + (d.prefNotice ? "ON" : "OFF") + ' · 팀소통:' + (d.prefTeamchat ? "ON" : "OFF") + ' · 멘션:' + (d.prefMention ? "ON" : "OFF") +
                        ' · 갱신 ' + psEsc_(d.updatedAt || "-") +
                      '</div>' +
                    '</div>' +
                    '<button type="button" class="cms-push-btn sm danger" onclick="cmsAdminRemoveDevice_(\'' + psEsc_(d.endpointHash) + '\')">해제</button>' +
                  '</div>';
                }).join("") +
              '</div>'
            );
          });
        }

        if (unconnected.length) {
          parts.push(
            '<div class="cms-push-card">' +
              '<div class="cms-push-sec-hd" style="margin-bottom:6px;"><span>아직 앱 푸시 미연결 선생님 (' + unconnected.length + '명)</span></div>' +
              '<div style="font-size:12px; color:var(--text-3, #64748b); line-height:1.6;">' + unconnected.map(psEsc_).join(", ") + '</div>' +
            '</div>'
          );
        }
        return parts.join("");
      }

      function psRenderAll_() {
        psUpdateNavBadge_();
        if (!PS.open) return;
        const auth = psAuth_();
        const subEl = document.getElementById("cmsPushHeadSub");
        if (subEl) {
          subEl.textContent = (auth.teacher || "선생님") + " 선생님 로그인 중 · 로그아웃 시 알림 자동 해제";
        }
        psRenderMasterBar_();
        psRenderTabs_();
        const bodyHost = document.getElementById("cmsPushBodyHost");
        if (!bodyHost) return;
        if (PS.tab === "compose") bodyHost.innerHTML = psRenderComposeTab_();
        else if (PS.tab === "admin") bodyHost.innerHTML = psRenderAdminTab_();
        else bodyHost.innerHTML = psRenderInboxTab_();
      }

      async function psSyncExistingBrowserSubOnLogin_() {
        if (!psIsPushSupported_()) return;
        const auth = psAuth_();
        if (!auth.loggedIn) return;
        const sub = await psGetCurrentSub_();
        if (!sub || !sub.endpoint) return;
        try {
          const p256dh = psArrayBufToB64u_(sub.getKey && sub.getKey("p256dh"));
          const authKey = psArrayBufToB64u_(sub.getKey && sub.getKey("auth"));
          if (!p256dh || !authKey) return;
          // 기존 구독이 남아 있으면 현재 로그인된 선생님 실명·세션으로 안전 재결합 (본인 OFF 설정은 서버 기존 prefs 유지)
          const st = await psRpc_("getTeacherPushUnreadCount", { endpoint: sub.endpoint });
          if (st && st.success) {
            PS.vapidPublicKey = st.vapidPublicKey || PS.vapidPublicKey;
            PS.unreadCount = Number(st.unreadCount || 0);
            PS.prefs.enabled = st.pushEnabled !== false;
            PS.currentDevice = {
              subscribed: Boolean(st.deviceSubscribed),
              enabled: Boolean(st.deviceEnabled),
              deviceLabel: psDetectDeviceLabel_()
            };
            if (!st.deviceSubscribed && Notification.permission === "granted" && st.pushEnabled !== false) {
              const r = await psRpc_("registerTeacherPushSub", {
                endpoint: sub.endpoint,
                p256dh: p256dh,
                auth: authKey,
                deviceLabel: psDetectDeviceLabel_(),
                enabled: st.pushEnabled !== false
              });
              if (r && r.success) {
                PS.currentDevice = { subscribed: true, enabled: Boolean(r.enabled), deviceLabel: psDetectDeviceLabel_() };
              }
            }
            psUpdateNavBadge_();
          }
        } catch (_) {}
      }

      window.cmsReloadPushCenter_ = async function (showToast) {
        const auth = psAuth_();
        if (!auth.loggedIn || !window.__CMS_STANDALONE_V2__) {
          psRenderAll_();
          return;
        }
        PS.loading = true;
        psRenderAll_();
        try {
          await psGetCurrentSub_();
          const res = await psRpc_("getTeacherPushCenter", { endpoint: PS.currentEndpoint });
          if (res && res.success) {
            PS.vapidPublicKey = res.vapidPublicKey || PS.vapidPublicKey;
            PS.me = res.me || PS.me;
            PS.prefs = res.prefs || PS.prefs;
            PS.myDevices = res.myDevices || [];
            PS.currentDevice = res.currentDevice || { subscribed: false, enabled: false, deviceLabel: "" };
            PS.unreadCount = Number(res.unreadCount || 0);
            PS.notices = res.notices || [];
            PS.adminDevices = res.adminDevices || null;
            if (showToast && typeof toast === "function") toast("공지·알림 현황을 새로고침했습니다.");
          }
        } catch (err) {
          if (showToast && typeof toast === "function") toast("알림함 로드 실패: " + (err && err.message ? err.message : String(err)), "warn");
        } finally {
          PS.loading = false;
          psRenderAll_();
        }
      };

      window.openCmsPushCenter = function (tabName, highlightNoticeId) {
        const auth = psAuth_();
        if (!auth.loggedIn) {
          if (typeof toast === "function") toast("로그인된 선생님만 공지·알림을 이용할 수 있습니다.", "warn");
          return;
        }
        if (tabName === "compose" || tabName === "admin" || tabName === "inbox") PS.tab = tabName;
        PS.highlightNoticeId = String(highlightNoticeId || "");
        PS.open = true;
        const bd = document.getElementById("cmsPushBackdrop");
        const dr = document.getElementById("cmsPushDrawer");
        if (bd) bd.classList.add("open");
        if (dr) dr.classList.add("open");
        psRenderAll_();
        if (window.__CMS_STANDALONE_V2__) window.cmsReloadPushCenter_(false);
      };

      window.closeCmsPushCenter = function () {
        PS.open = false;
        const bd = document.getElementById("cmsPushBackdrop");
        const dr = document.getElementById("cmsPushDrawer");
        if (bd) bd.classList.remove("open");
        if (dr) dr.classList.remove("open");
        psUpdateNavBadge_();
      };

      window.cmsSwitchPushTab_ = function (tabId) {
        PS.tab = tabId || "inbox";
        psRenderAll_();
      };

      window.cmsToggleMyDevicePush_ = async function () {
        const auth = psAuth_();
        PS.lastErr = "";
        if (!auth.loggedIn) {
          if (typeof toast === "function") toast("로그인 후 이용해 주세요.", "warn");
          return;
        }
        if (!window.__CMS_STANDALONE_V2__) {
          if (typeof toast === "function") toast("초고속 직결 포털(cms-pc.github.io/v2/)에서 알림을 켤 수 있습니다.", "warn");
          return;
        }
        if (psIsIosNonSafari_()) {
          PS.lastErr = "아이폰 Chrome·카톡 등에서는 웹 푸시가 차단됩니다. 아래 '포털 주소 복사'로 Safari에서 연 뒤 '홈 화면에 추가'해 주세요.";
          psRenderMasterBar_();
          if (typeof toast === "function") toast("Safari에서 열어 '홈 화면에 추가' 후 켜주세요.", "warn");
          return;
        }
        if (psIsIosSafariNotStandalone_()) {
          PS.lastErr = "Safari 일반 창에서는 아이폰 알림이 켜지지 않습니다. Safari 하단 공유(□↑) → '홈 화면에 추가' → 홈화면 아이콘으로 열어서 켜주세요.";
          psRenderMasterBar_();
          if (typeof toast === "function") toast("Safari 하단 공유(□↑) → '홈 화면에 추가' 후 홈화면 아이콘에서 켜주세요.", "warn");
          return;
        }
        if (!psIsPushSupported_()) {
          PS.lastErr = psIsIos_()
            ? "iOS 16.4 이상 홈 화면 앱에서만 지원됩니다. 기존 홈화면 아이콘을 지우고 Safari에서 다시 '홈 화면에 추가'해 주세요."
            : "현재 브라우저는 웹 푸시(PushManager)를 지원하지 않습니다.";
          psRenderMasterBar_();
          if (typeof toast === "function") toast(PS.lastErr, "warn");
          return;
        }

        const perm = Notification.permission;
        const currentlyOn = Boolean(PS.currentDevice && PS.currentDevice.subscribed && PS.currentDevice.enabled && perm === "granted");

        // ★ iOS Safari 핵심: DOM을 다시 그리기 전에 클릭 제스처 동기 스택에서 Notification.requestPermission()을 가장 먼저 호출!
        let nextPerm = perm;
        if (!currentlyOn) {
          if (perm === "denied") {
            PS.lastErr = psIsIos_()
              ? "아이폰 설정 → 알림 → 'CMS 포털'에서 알림을 허용해 주세요."
              : "브라우저 주소창 자물쇠 아이콘에서 알림을 '허용'으로 변경해 주세요.";
            psRenderMasterBar_();
            if (typeof toast === "function") toast(PS.lastErr, "warn");
            return;
          }
          if (perm !== "granted") {
            try {
              nextPerm = await Promise.resolve(Notification.requestPermission());
            } catch (permErr) {
              PS.lastErr = "알림 권한 요청 오류: " + (permErr && permErr.message ? permErr.message : String(permErr));
              psRenderMasterBar_();
              if (typeof toast === "function") toast(PS.lastErr, "warn");
              return;
            }
            if (nextPerm !== "granted") {
              PS.lastErr = "알림 권한이 허용되지 않았습니다. (상태: " + nextPerm + ")";
              psRenderMasterBar_();
              if (typeof toast === "function") toast("알림 권한을 허용해야 앱 푸시를 켤 수 있습니다.", "warn");
              return;
            }
          }
        }

        PS.busy = true;
        psRenderMasterBar_();
        try {
          if (currentlyOn) {
            await psGetCurrentSub_();
            const res = await psRpc_("saveTeacherPushPrefs", {
              enabled: false,
              scope: "device",
              endpoint: PS.currentEndpoint
            });
            if (res && res.success) {
              PS.currentDevice.enabled = false;
              if (typeof toast === "function") toast("이 기기의 앱 푸시 알림을 껐습니다.");
            }
          } else {
            const vapidKey = PS.vapidPublicKey || DEFAULT_VAPID_PUBLIC_KEY_;
            const targetReg = await psEnsureSwReg_();
            if (!targetReg || !targetReg.pushManager) {
              throw new Error("서비스 워커가 아직 준비되지 않았습니다. 앱을 한 번 닫았다가 다시 열어주세요.");
            }
            let sub = await targetReg.pushManager.getSubscription();
            if (!sub) {
              sub = await targetReg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: psUrlB64ToUint8_(vapidKey)
              });
            }
            const p256dh = psArrayBufToB64u_(sub.getKey("p256dh"));
            const authKey = psArrayBufToB64u_(sub.getKey("auth"));
            if (!p256dh || !authKey) {
              throw new Error("기기 암호화 키 생성에 실패했습니다. 다시 시도해 주세요.");
            }
            const regRes = await psRpc_("registerTeacherPushSub", {
              endpoint: sub.endpoint,
              p256dh: p256dh,
              auth: authKey,
              deviceLabel: psDetectDeviceLabel_(),
              enabled: true
            });
            if (regRes && regRes.success) {
              PS.currentEndpoint = sub.endpoint;
              PS.currentDevice = { subscribed: true, enabled: true, deviceLabel: psDetectDeviceLabel_() };
              PS.prefs.enabled = true;
              PS.lastErr = "";
              if (typeof toast === "function") toast(regRes.message || "이 기기의 앱 푸시 알림이 켜졌습니다.");
            } else {
              PS.lastErr = (regRes && regRes.message) || "푸시 등록에 실패했습니다.";
              if (typeof toast === "function") toast(PS.lastErr, "warn");
            }
          }
          await window.cmsReloadPushCenter_(false);
        } catch (err) {
          PS.lastErr = "알림 설정 오류: " + (err && err.message ? err.message : String(err));
          if (typeof toast === "function") toast(PS.lastErr, "warn");
        } finally {
          PS.busy = false;
          psRenderAll_();
        }
      };

      window.cmsTogglePushPref_ = async function (field) {
        if (PS.busy) return;
        const nextVal = !Boolean(PS.prefs[field]);
        PS.prefs[field] = nextVal;
        PS.busy = true;
        psRenderAll_();
        try {
          const payload = { scope: "account" };
          payload[field] = nextVal;
          const res = await psRpc_("saveTeacherPushPrefs", payload);
          if (res && res.success && res.prefs) {
            PS.prefs = res.prefs;
            if (typeof toast === "function") toast("알림 수신 항목이 저장되었습니다.");
          }
        } catch (err) {
          PS.prefs[field] = !nextVal;
          if (typeof toast === "function") toast("저장 실패: " + (err && err.message ? err.message : String(err)), "warn");
        } finally {
          PS.busy = false;
          psRenderAll_();
        }
      };

      window.cmsDisconnectMyDevice_ = async function (endpointHash, isCurrent) {
        if (!confirm("이 기기의 앱 푸시 연결을 완전히 해제할까요?")) return;
        PS.busy = true;
        psRenderAll_();
        try {
          if (isCurrent) {
            const sub = await psGetCurrentSub_();
            if (sub && sub.unsubscribe) await sub.unsubscribe().catch(function () {});
          }
          await psRpc_("unregisterTeacherPushSub", { endpointHash: endpointHash, endpoint: isCurrent ? PS.currentEndpoint : "" });
          if (isCurrent) {
            PS.currentEndpoint = "";
            PS.currentDevice = { subscribed: false, enabled: false, deviceLabel: "" };
          }
          if (typeof toast === "function") toast("기기 앱 푸시 연결을 해제했습니다.");
          await window.cmsReloadPushCenter_(false);
        } catch (err) {
          if (typeof toast === "function") toast("해제 실패: " + (err && err.message ? err.message : String(err)), "warn");
        } finally {
          PS.busy = false;
          psRenderAll_();
        }
      };

      window.cmsSendMyTestPush_ = async function () {
        if (PS.busy) return;
        PS.busy = true;
        psRenderAll_();
        try {
          await psGetCurrentSub_();
          const res = await psRpc_("sendMyTestPush", { endpoint: PS.currentEndpoint });
          if (res && res.success) {
            if (typeof toast === "function") toast(res.message || "테스트 알림을 발송했습니다.");
          } else {
            if (typeof toast === "function") toast((res && res.message) || "테스트 알림 발송에 실패했습니다.", "warn");
          }
        } catch (err) {
          if (typeof toast === "function") toast("테스트 알림 오류: " + (err && err.message ? err.message : String(err)), "warn");
        } finally {
          PS.busy = false;
          psRenderAll_();
        }
      };

      window.cmsSetComposeField_ = function (key, val) {
        PS.compose[key] = val;
        psRenderAll_();
      };
      window.cmsUpdateComposeText_ = function (key, val) {
        PS.compose[key] = String(val || "");
      };
      window.cmsToggleComposeTeacher_ = function (name) {
        PS.compose.selectedTeachers[name] = !PS.compose.selectedTeachers[name];
        psRenderAll_();
      };

      window.cmsPublishTeacherNotice_ = async function () {
        const c = PS.compose;
        const title = String(c.title || "").trim();
        const body = String(c.body || "").trim();
        const targets = Object.keys(c.selectedTeachers).filter(function (k) { return c.selectedTeachers[k]; });
        if (!title) { if (typeof toast === "function") toast("공지 제목을 입력해 주세요.", "warn"); return; }
        if (!body) { if (typeof toast === "function") toast("공지 내용을 입력해 주세요.", "warn"); return; }
        if (c.targetMode === "selected" && !targets.length) {
          if (typeof toast === "function") toast("수신할 선생님을 1명 이상 선택해 주세요.", "warn");
          return;
        }
        PS.busy = true;
        psRenderAll_();
        try {
          const res = await psRpc_("publishTeacherPushNotice", {
            title: title,
            body: body,
            priority: c.priority,
            targetMode: c.targetMode,
            targetTeachers: targets,
            sendPush: c.sendPush,
            includeSelfPush: c.includeSelfPush
          });
          if (res && res.success) {
            PS.compose.title = "";
            PS.compose.body = "";
            PS.compose.priority = "normal";
            PS.tab = "inbox";
            PS.highlightNoticeId = res.noticeId || "";
            if (typeof toast === "function") toast(res.message || "선생님 전용 공지를 발송했습니다.");
            await window.cmsReloadPushCenter_(false);
          } else {
            if (typeof toast === "function") toast((res && res.message) || "공지 발송에 실패했습니다.", "warn");
          }
        } catch (err) {
          if (typeof toast === "function") toast("공지 발송 오류: " + (err && err.message ? err.message : String(err)), "warn");
        } finally {
          PS.busy = false;
          psRenderAll_();
        }
      };

      window.cmsMarkNoticeRead_ = async function (noticeId) {
        try {
          const res = await psRpc_("markTeacherNoticeRead", { noticeId: noticeId });
          if (res && res.success) {
            PS.notices.forEach(function (n) {
              if (n.noticeId === noticeId && !n.isReadByMe) {
                n.isReadByMe = true;
                n.readAtByMe = res.readAt || "";
                n.readCount = (n.readCount || 0) + 1;
                if (Array.isArray(n.readTeachers)) {
                  n.readTeachers.unshift({ teacherName: res.teacherName || psAuth_().teacher, readAt: res.readAt || "" });
                }
                PS.unreadCount = Math.max(0, (PS.unreadCount || 1) - 1);
              }
            });
            psRenderAll_();
            if (typeof toast === "function") toast("공지 읽음 확인이 기록되었습니다.");
          }
        } catch (_) {}
      };

      window.cmsToggleReadList_ = function (noticeId) {
        PS.expandedReads[noticeId] = !PS.expandedReads[noticeId];
        psRenderAll_();
      };

      window.cmsRemindUnreadNotice_ = async function (noticeId) {
        if (PS.busy) return;
        PS.busy = true;
        psRenderAll_();
        try {
          const res = await psRpc_("remindUnreadTeacherNotice", { noticeId: noticeId });
          if (typeof toast === "function") toast((res && res.message) || "미확인 선생님에게 재알림을 보냈습니다.", (res && res.success) ? undefined : "warn");
        } catch (err) {
          if (typeof toast === "function") toast("재알림 오류: " + (err && err.message ? err.message : String(err)), "warn");
        } finally {
          PS.busy = false;
          psRenderAll_();
        }
      };

      window.cmsDeletePushNotice_ = async function (noticeId) {
        if (!confirm("이 공지를 삭제할까요?")) return;
        try {
          const res = await psRpc_("deleteTeacherPushNotice", { noticeId: noticeId });
          if (res && res.success) {
            if (typeof toast === "function") toast("공지를 삭제했습니다.");
            await window.cmsReloadPushCenter_(false);
          } else {
            if (typeof toast === "function") toast((res && res.message) || "삭제 실패", "warn");
          }
        } catch (_) {}
      };

      window.cmsAdminToggleTeacher_ = async function (teacherName, nextEnabled) {
        if (PS.busy) return;
        PS.busy = true;
        psRenderAll_();
        try {
          const res = await psRpc_("adminToggleTeacherPush", {
            mode: "toggle_teacher",
            teacherName: teacherName,
            enabled: Boolean(nextEnabled)
          });
          if (typeof toast === "function") toast((res && res.message) || "변경되었습니다.");
          await window.cmsReloadPushCenter_(false);
        } catch (_) {
        } finally {
          PS.busy = false;
          psRenderAll_();
        }
      };

      window.cmsAdminRemoveDevice_ = async function (endpointHash) {
        if (!confirm("이 기기의 앱 푸시 연결을 강제 해제할까요?")) return;
        PS.busy = true;
        psRenderAll_();
        try {
          const res = await psRpc_("adminToggleTeacherPush", {
            mode: "remove_device",
            endpointHash: endpointHash
          });
          if (typeof toast === "function") toast((res && res.message) || "기기 연결을 해제했습니다.");
          await window.cmsReloadPushCenter_(false);
        } catch (_) {
        } finally {
          PS.busy = false;
          psRenderAll_();
        }
      };

      function psHandleDeepLinkPayload_(nd) {
        const auth = psAuth_();
        if (!auth.loggedIn || !nd) return;
        if (nd.open === "teamchat") {
          if (typeof window.toggleTeamChatDrawer === "function") {
            window.toggleTeamChatDrawer(true);
            if (nd.roomId) {
              setTimeout(function () {
                if (typeof window.setTeamChatRoom === "function") window.setTeamChatRoom(nd.roomId);
              }, 350);
            }
          }
        } else if (nd.open === "push_notice") {
          window.openCmsPushCenter("inbox", nd.noticeId || "");
        }
      }

      function psCheckUrlHashOpen_() {
        try {
          const h = String(location.hash || "").replace(/^#/, "");
          if (!h || h.indexOf("open=") === -1) return;
          const sp = new URLSearchParams(h);
          const open = sp.get("open") || "";
          const roomId = sp.get("room") || "";
          const noticeId = sp.get("nid") || "";
          if (open === "push_notice" || open === "teamchat") {
            try { history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
            setTimeout(function () { psHandleDeepLinkPayload_({ open: open, roomId: roomId, noticeId: noticeId }); }, 250);
          }
        } catch (_) {}
      }

      async function psPollUnreadLight_() {
        const auth = psAuth_();
        if (!auth.loggedIn || !window.__CMS_STANDALONE_V2__ || document.hidden) return;
        try {
          await psGetCurrentSub_();
          const st = await psRpc_("getTeacherPushUnreadCount", { endpoint: PS.currentEndpoint });
          if (st && st.success) {
            PS.vapidPublicKey = st.vapidPublicKey || PS.vapidPublicKey;
            PS.unreadCount = Number(st.unreadCount || 0);
            PS.prefs.enabled = st.pushEnabled !== false;
            PS.currentDevice = {
              subscribed: Boolean(st.deviceSubscribed),
              enabled: Boolean(st.deviceEnabled),
              deviceLabel: psDetectDeviceLabel_()
            };
            psUpdateNavBadge_();
          }
        } catch (_) {}
      }

      window.cmsOnPortalAuthReady_ = function (auth) {
        if (!auth || !auth.loggedIn) return;
        psUpdateNavBadge_();
        if (!window.__CMS_STANDALONE_V2__) return;
        const key = (auth.role || "") + ":" + (auth.teacher || "");
        if (PS.initedForKey === key) return;
        PS.initedForKey = key;
        psEnsureSwReg_().then(function () {
          return psSyncExistingBrowserSubOnLogin_();
        }).then(function () {
          psPollUnreadLight_();
          psCheckUrlHashOpen_();
        });
        if (!PS.pollTimer) {
          PS.pollTimer = setInterval(psPollUnreadLight_, 90000);
        }
      };

      window.cmsResetPushOnLogout_ = function () {
        PS.initedForKey = "";
        PS.unreadCount = 0;
        PS.notices = [];
        PS.myDevices = [];
        PS.adminDevices = null;
        PS.currentEndpoint = "";
        PS.currentDevice = { subscribed: false, enabled: false, deviceLabel: "" };
        if (PS.pollTimer) { clearInterval(PS.pollTimer); PS.pollTimer = null; }
        window.closeCmsPushCenter();
      };

      // Service Worker에서 실시간 푸시 수신/클릭 메시지 수신 (로그인 상태일 때만 동작!)
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.addEventListener("message", function (ev) {
          const msg = ev && ev.data;
          if (!msg || !psAuth_().loggedIn) return;
          if (msg.type === "CMS_PUSH_RECEIVED") {
            psPollUnreadLight_();
            if (PS.open) window.cmsReloadPushCenter_(false);
          } else if (msg.type === "CMS_PUSH_OPEN" && msg.payload) {
            psHandleDeepLinkPayload_(msg.payload);
          } else if (msg.type === "CMS_PUSH_SUB_CHANGED") {
            psSyncExistingBrowserSubOnLogin_();
          }
        });
      }

      document.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape" && PS.open) window.closeCmsPushCenter();
      });
    })();
