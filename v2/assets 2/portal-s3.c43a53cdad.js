(function() {
      const CRV_UI = {
        payload: null,
        pollTimer: null,
        running: false,
        setupInfo: null
      };

      function crvEsc_(s) {
        return String(s == null ? "" : s).replace(/[&<>"']/g, function(ch) {
          return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
        });
      }

      function crvTodayIso_() {
        const d = new Date();
        const kst = new Date(d.getTime() + (9 * 60 + d.getTimezoneOffset()) * 60000);
        return kst.getFullYear() + "-" + ("0" + (kst.getMonth() + 1)).slice(-2) + "-" + ("0" + kst.getDate()).slice(-2);
      }

      function crvUpdateWorkerPill_(w) {
        const pill = document.getElementById("crvWorkerPill");
        const txt = document.getElementById("crvWorkerPillText");
        if (!pill || !txt) return;
        if (w && w.online) {
          pill.className = w.erpLocked ? "crv-pill off" : "crv-pill on";
          const erpState = w.erpLocked
            ? "ERP 잠금됨 (Parallels에서 암호 해제 필요)"
            : (w.std9000Open ? "출석부 준비됨" : (w.erpOpen ? "ERP 실행중(출석부 탭 열기 필요)" : "ERP 미실행"));
          const verTag = w.version ? (" v" + w.version) : "";
          txt.textContent = (w.label || "Windows 워커") + verTag + " 온라인 · " + erpState;
        } else {
          pill.className = "crv-pill off";
          txt.textContent = "Windows 워커 절전/오프라인 (출석 저장 시 자동 기상)";
        }
      }

      let CRV_ALERT_FIRST_DATE = "";
      function crvSyncTopAlertPill_(st) {
        try {
          const btn = document.getElementById("cmsCrvAlertPill");
          const txt = document.getElementById("cmsCrvAlertPillTxt");
          if (!btn || !txt || !st) return;
          const failed = Array.isArray(st.failedDates) ? st.failedDates : [];
          const w = st.worker || {};
          const lg = st.lastAutoLog || null;
          const today = crvTodayIso_();
          const hasLock = Boolean(w.erpLocked) || failed.some(function(f) { return Boolean(f && f.erpLocked); }) || Boolean(lg && !lg.ok && lg.erpLocked && lg.date === today);
          const hasFail = failed.length > 0 || Boolean(lg && !lg.ok && lg.date === today);
          if (!hasLock && !hasFail) {
            btn.style.display = "none";
            CRV_ALERT_FIRST_DATE = "";
            return;
          }
          const targetDt = (failed[0] && failed[0].date) || (lg && lg.date) || today;
          CRV_ALERT_FIRST_DATE = targetDt;
          const shortDt = String(targetDt).slice(5).replace("-", "/");
          if (hasLock) {
            txt.textContent = "ERP 잠금 해제 필요 · " + shortDt;
            btn.title = "CREVERSE ERP가 장시간 미사용으로 잠겨 있습니다. Parallels에서 잠금을 풀면 5초 내 자동 복구됩니다.";
          } else {
            txt.textContent = "ERP 미반영 " + (failed.length > 1 ? (failed.length + "일") : shortDt);
            btn.title = (failed[0] && failed[0].message) || (lg && lg.message) || "CREVERSE ERP 자동 반영 확인 필요";
          }
          btn.style.display = "inline-flex";
        } catch (_) {}
      }

      function crvRenderFailedAlertBox_(st) {
        const box = document.getElementById("crvFailedAlertBox");
        if (!box) return;
        const failed = (st && Array.isArray(st.failedDates)) ? st.failedDates : [];
        const w = (st && st.worker) || {};
        if (!failed.length && !w.erpLocked) {
          box.style.display = "none";
          box.innerHTML = "";
          return;
        }
        const isLocked = Boolean(w.erpLocked) || failed.some(function(f) { return Boolean(f && f.erpLocked); });
        const datePills = failed.map(function(f) {
          return '<span style="display:inline-block; margin-right:6px; padding:1px 8px; border-radius:999px; background:#fff; border:1px solid rgba(220,38,38,0.35); color:#b91c1c; font-weight:600; font-size:11.5px;">' + crvEsc_(f.date) + ' (' + crvEsc_(f.at || "") + ')</span>';
        }).join("");
        const reason = (failed[0] && failed[0].message) || "CREVERSE ERP가 장시간 미사용으로 잠겨 있습니다.";
        box.style.display = "block";
        box.innerHTML =
          '<div style="display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex-wrap:wrap;">' +
            '<div style="flex:1; min-width:240px;">' +
              '<div style="font-weight:700; color:#b91c1c; margin-bottom:4px;">' + (isLocked ? "CREVERSE ERP 잠금 해제 필요 — 자동 복구 대기 중" : "CREVERSE ERP 미반영 출석 복구 대기 중") + '</div>' +
              '<div style="color:#7f1d1d; margin-bottom:4px;">' + crvEsc_(reason) + '</div>' +
              (datePills ? '<div style="margin-bottom:4px;">' + datePills + '</div>' : '') +
              '<div style="color:#475569; font-size:11.5px;">Parallels에서 ERP 잠금을 풀면 별도 클릭 없이 5초 이내에 밀린 출석이 자동 반영·저장됩니다.</div>' +
            '</div>' +
            '<button type="button" class="crv-btn primary" style="height:30px; font-size:12px; align-self:center;" onclick="crvRunJob_(\'fill_and_save\')">지금 즉시 복구 반영</button>' +
          '</div>';
      }

      window.cmsOpenCreverseAlertModal_ = function(ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        if (typeof window.openCreverseSyncModal === "function") {
          window.openCreverseSyncModal(CRV_ALERT_FIRST_DATE || crvTodayIso_(), "ALL");
        }
      };

      function crvSetBusy_(busy) {
        CRV_UI.running = busy;
        ["crvBtnPreview", "crvBtnFillOnly", "crvBtnFillSave"].forEach(function(id) {
          const el = document.getElementById(id);
          if (el) el.disabled = busy;
        });
      }

      window.openCreverseSyncModal = function(optDate, optTrack) {
        const bd = document.getElementById("crvSyncBackdrop");
        if (!bd) return;
        const dateEl = document.getElementById("crvDateInput");
        const trackEl = document.getElementById("crvTrackSelect");
        if (dateEl) dateEl.value = (optDate && /^\d{4}-\d{2}-\d{2}$/.test(optDate)) ? optDate : crvTodayIso_();
        if (trackEl && optTrack) trackEl.value = optTrack;
        const resBox = document.getElementById("crvResultBox");
        if (resBox) { resBox.classList.remove("show"); resBox.innerHTML = ""; }
        const progBox = document.getElementById("crvProgBox");
        if (progBox && !CRV_UI.running) progBox.classList.remove("show");
        bd.classList.add("open");
        window.crvLoadPayload_(false);
      };

      window.closeCreverseSyncModal = function() {
        const bd = document.getElementById("crvSyncBackdrop");
        if (bd) bd.classList.remove("open");
        if (CRV_UI.pollTimer) { clearInterval(CRV_UI.pollTimer); CRV_UI.pollTimer = null; }
      };

      window.crvToggleSetupPanel_ = function() {
        const p = document.getElementById("crvSetupPanel");
        if (!p) return;
        p.style.display = (p.style.display === "none" || !p.style.display) ? "block" : "none";
      };

      window.crvChangeAutoMode_ = function(mode) {
        google.script.run
          .withSuccessHandler(function(res) {
            if (!res || !res.success) {
              if (typeof toast === "function") toast("자동 연동 모드 변경 실패: " + ((res && res.message) || "관리자 로그인 필요"));
              return;
            }
            const labels = { fill_and_save: "자동 입력 + 자동 저장(무인)", fill_only: "자동 입력만(저장 안 함)", off: "꺼짐(수동만)" };
            if (typeof toast === "function") toast("✓ 전 교사 출석부 자동 연동 모드: " + (labels[res.autoSyncMode] || res.autoSyncMode));
          })
          .withFailureHandler(function(err) {
            if (typeof toast === "function") toast("변경 오류: " + (err && err.message ? err.message : String(err)));
          })
          .setCreverseAutoSyncMode({ mode: mode });
      };

      function crvCopyTextRobust_(txt) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).catch(function() {});
        }
        try {
          const ta = document.createElement("textarea");
          ta.value = txt;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        } catch (_) {}
      }

      function crvTriggerConfigDownload_(jsonText) {
        try {
          const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "creverse_worker_config.json";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function() { URL.revokeObjectURL(url); }, 1500);
        } catch (_) {}
      }

      window.crvLoadWorkerSetup_ = function(rotate, optAutoDownload, optPin) {
        const pre = document.getElementById("crvSetupJsonPre");
        if (pre) pre.textContent = "불러오는 중...";
        const savedPin = optPin || (window.CMS_ADMIN_UNLOCKED_PIN || "");
        google.script.run
          .withSuccessHandler(function(res) {
            if (!res || !res.success) {
              if (res && res.needPin && !optPin) {
                const entered = prompt("관리자 PIN을 입력해 주세요:");
                if (entered) {
                  window.crvLoadWorkerSetup_(rotate, optAutoDownload, entered);
                  return;
                }
              }
              if (pre) pre.textContent = "오류: " + ((res && res.message) || "관리자 인증이 필요합니다.");
              return;
            }
            CRV_UI.setupInfo = res;
            const cfg = {
              gas_url: res.gasUrl,
              worker_key: res.workerKey,
              label: "평촌 원장님 Parallels",
              exclude_keywords: ["[종강]", "[오류]", "과학"],
              auto_schedule_enabled: false,
              auto_schedule_times: ["18:10", "20:10", "22:05"],
              auto_schedule_mode: "fill_and_save"
            };
            const jsonText = JSON.stringify(cfg, null, 2);
            if (pre) pre.textContent = jsonText;
            crvCopyTextRobust_(jsonText);
            if (optAutoDownload) {
              crvTriggerConfigDownload_(jsonText);
              if (typeof toast === "function") toast("✓ 연결 파일 다운로드 + 클립보드 복사 완료! 2초 뒤 Windows 권한창이 뜹니다.");
            } else if (typeof toast === "function") {
              toast("✓ 워커 연결키 로드 및 클립보드 자동 복사 완료!");
            }
          })
          .withFailureHandler(function(err) {
            if (pre) pre.textContent = "오류: " + (err && err.message ? err.message : String(err));
          })
          .getCreverseWorkerSetupInfo({ rotate: Boolean(rotate), adminPin: savedPin || undefined });
      };

      window.crvOneClickDownloadSetup_ = function() {
        window.crvLoadWorkerSetup_(false, true);
      };

      window.crvCopyWorkerConfig_ = function() {
        const pre = document.getElementById("crvSetupJsonPre");
        if (!pre || !pre.textContent || pre.textContent.charAt(0) !== "{") {
          window.crvLoadWorkerSetup_(false, true);
          return;
        }
        crvCopyTextRobust_(pre.textContent);
        crvTriggerConfigDownload_(pre.textContent);
        if (typeof toast === "function") toast("✓ config.json 복사 + 다운로드 완료!");
      };

      window.crvLoadPayload_ = function(forceRefresh) {
        const dateVal = (document.getElementById("crvDateInput") || {}).value || crvTodayIso_();
        const trackVal = (document.getElementById("crvTrackSelect") || {}).value || "ALL";
        const tbody = document.getElementById("crvTableBody");
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:#64748b;">' + crvEsc_(dateVal) + ' 출석부 집계 중...</td></tr>';
        google.script.run
          .withSuccessHandler(function(res) {
            if (!res || !res.success) {
              if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:#dc2626;">' + crvEsc_((res && res.message) || "집계 실패") + '</td></tr>';
              return;
            }
            CRV_UI.payload = res;
            crvUpdateWorkerPill_(res.worker);
            crvSyncTopAlertPill_(res);
            crvRenderFailedAlertBox_(res);
            const autoSel = document.getElementById("crvAutoModeSelect");
            if (autoSel && res.autoSyncMode) autoSel.value = res.autoSyncMode;
            const autoTxt = document.getElementById("crvAutoLastText");
            if (autoTxt) {
              const lg = res.lastAutoLog;
              const waitCnt = (res.dirty && Array.isArray(res.dirty.ready) ? res.dirty.ready.length : 0) + (res.dirty && Array.isArray(res.dirty.waiting) ? res.dirty.waiting.length : 0);
              if (lg && lg.at) {
                autoTxt.textContent = "최근 자동반영 " + lg.at + " (" + lg.date + ") · " + (lg.ok ? ("매칭 " + lg.matchedCount + " / 반영 " + lg.updatedCount + (lg.saved ? " · 저장 완료" : "")) : ("오류: " + lg.message)) + (waitCnt ? " · 대기중 " + waitCnt + "일" : "");
              } else if (waitCnt) {
                autoTxt.textContent = "교사 출석 변경 감지됨 (" + waitCnt + "일 대기 · 즉시 CREVERSE ERP 반영 중)";
              }
            }
            const preBox = document.getElementById("crvPreAbsBox");
            if (preBox) {
              const preList = Array.isArray(res.preAbsenceRows) ? res.preAbsenceRows : [];
              if (preList.length) {
                preBox.style.display = "block";
                preBox.innerHTML = '<strong class="cms-ic-in" style="color:#b45309;">' + window.cmsIc_("megaphone", 13) + '<span>올림(Allim) 학부모 사전통보결석 (' + preList.length + '건):</span></strong> ' +
                  preList.slice(0, 12).map(function(p) {
                    return '<span style="display:inline-block; margin:2px 6px 0 0; padding:1px 7px; border-radius:999px; background:rgba(255,255,255,0.75); border:1px solid rgba(217,119,6,0.28); font-weight:700;">' +
                      crvEsc_(p.name || p.erpId) + ' (' + crvEsc_(p.preAbsReason) + ')</span>';
                  }).join("");
              } else {
                preBox.style.display = "none";
                preBox.innerHTML = "";
              }
            }
            const sm = res.summary || {};
            document.getElementById("crvKpiTotal").textContent = String(sm.total || 0) + "명";
            document.getElementById("crvKpiAtt").textContent = String(sm.attendance || 0) + "명";
            document.getElementById("crvKpiLate").textContent = String(sm.late || 0) + "명";
            document.getElementById("crvKpiAbs").textContent = String(sm.absence || 0) + "명";
            document.getElementById("crvKpiMisc").innerHTML =
              "조퇴 " + (sm.leaveEarly || 0) + " · 미체크 " + (sm.skippedUncheckedCount || 0) + "<br>내신미확정 " + (sm.skippedPendingNaesinCount || 0) + (sm.missingErpIdCount ? " · ID없음 " + sm.missingErpIdCount : "");
            window.crvRenderTable_();
          })
          .withFailureHandler(function(err) {
            if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:#dc2626;">통신 오류: ' + crvEsc_(err && err.message ? err.message : String(err)) + '</td></tr>';
          })
          .getCreverseAttendancePayload(dateVal, { track: trackVal, forceRefresh: Boolean(forceRefresh) });
      };

      window.crvRenderTable_ = function() {
        const tbody = document.getElementById("crvTableBody");
        if (!tbody) return;
        const items = (CRV_UI.payload && Array.isArray(CRV_UI.payload.items)) ? CRV_UI.payload.items : [];
        const q = String((document.getElementById("crvSearchInput") || {}).value || "").trim().toLowerCase();
        const filtered = q ? items.filter(function(it) {
          return (String(it.erpId || "") + " " + String(it.name || "") + " " + String(it.ban || "") + " " + String(it.source || "")).toLowerCase().indexOf(q) !== -1;
        }) : items;
        if (!filtered.length) {
          tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:#64748b;">표시할 출결 데이터가 없습니다.</td></tr>';
          return;
        }
        const tagCls = function(t) {
          if (t === "Attendance") return "att";
          if (t === "Late") return "late";
          if (t === "Absence") return "abs";
          return "early";
        };
        tbody.innerHTML = filtered.map(function(it) {
          return '<tr>' +
            '<td style="font-family:monospace; font-weight:700;">' + crvEsc_(it.erpId) + '</td>' +
            '<td style="font-weight:700;">' + crvEsc_(it.name) + '</td>' +
            '<td>' + crvEsc_(it.ban) + '</td>' +
            '<td>' + crvEsc_(it.source) + '</td>' +
            '<td>' + crvEsc_(it.rawAtt) + '</td>' +
            '<td><span class="crv-tag ' + tagCls(it.erpType) + '">' + crvEsc_(it.erpType) + '</span>' + (it.erpMemo ? ' <span style="font-size:11px; color:#0f766e; font-weight:700;">[' + crvEsc_(it.erpMemo) + ']</span>' : '') + '</td>' +
            '<td style="color:var(--text-3,#64748b);">' + crvEsc_(it.rawNote || "") + '</td>' +
          '</tr>';
        }).join("");
      };

      function crvRenderJobResult_(res) {
        const box = document.getElementById("crvResultBox");
        if (!box) return;
        box.classList.add("show");
        if (!res.ok) {
          box.innerHTML = '<div class="cms-ic-in" style="color:#dc2626; font-weight:700;">' + window.cmsIc_("alert", 14) + '<span>실행 오류: ' + crvEsc_(res.message || "알 수 없는 오류") + '</span></div>';
          return;
        }
        const r = res.result || {};
        const unmatchedP = Array.isArray(r.unmatchedPortal) ? r.unmatchedPortal : [];
        const failedRows = Array.isArray(r.failedRows) ? r.failedRows : [];
        let html = '<div class="cms-ic-in" style="font-weight:700; color:#047857;">' + window.cmsIc_("check", 14) + '<span>' + crvEsc_(res.message || "완료되었습니다.") + '</span></div>' +
          '<div style="display:flex; gap:12px; flex-wrap:wrap; font-weight:600;">' +
            '<span>ERP 전체행: ' + (r.totalErpRows || 0) + '</span>' +
            '<span>수학반 매칭: ' + (r.matchedCount || 0) + '</span>' +
            '<span style="color:#2563eb;">입력(예정/완료): ' + (r.updatedCount || 0) + '</span>' +
            '<span>이미 동일/보호 스킵: ' + (r.skippedAlreadySetCount || 0) + '</span>' +
            '<span>비수학(종강·오류·과학) 제외: ' + (r.skippedNonMathCount || 0) + '</span>' +
            (r.statusBarText ? '<span>상태바: <code>' + crvEsc_(r.statusBarText) + '</code></span>' : '') +
          '</div>';
        if (unmatchedP.length) {
          html += '<div style="color:#b45309;"><strong class="cms-ic-in">' + window.cmsIc_("alert", 13) + '<span>포털엔 있으나 오늘 ERP 수학반에 없는 학생 (' + unmatchedP.length + '명):</span></strong> ' +
            unmatchedP.slice(0, 20).map(function(x) { return crvEsc_(x.name + "(" + x.erpId + ")"); }).join(", ") +
            (unmatchedP.length > 20 ? " 외 " + (unmatchedP.length - 20) + "명" : "") + '</div>';
        }
        if (failedRows.length) {
          html += '<div style="color:#dc2626;"><strong class="cms-ic-in">' + window.cmsIc_("alert", 13) + '<span>입력 검증 실패 (' + failedRows.length + '건):</span></strong> ' +
            failedRows.slice(0, 10).map(function(x) { return crvEsc_(x.name + "(" + x.erpId + "): " + x.reason); }).join(" / ") + '</div>';
        }
        box.innerHTML = html;
      }

      window.crvRunJob_ = function(mode) {
        if (CRV_UI.running) return;
        const dateVal = (document.getElementById("crvDateInput") || {}).value || crvTodayIso_();
        const trackVal = (document.getElementById("crvTrackSelect") || {}).value || "ALL";
        const onlyUnfilled = Boolean((document.getElementById("crvOnlyUnfilledChk") || {}).checked);
        const items = (CRV_UI.payload && Array.isArray(CRV_UI.payload.items)) ? CRV_UI.payload.items : null;

        if (mode === "fill_and_save") {
          const cnt = items ? items.length : 0;
          if (!confirm(dateVal + " 출결(" + cnt + "명)을 CREVERSE ERP 출석부에 자동 입력하고 [저장]까지 실행할까요?")) return;
        }

        const progBox = document.getElementById("crvProgBox");
        const progTxt = document.getElementById("crvProgText");
        const progPct = document.getElementById("crvProgPct");
        const progFill = document.getElementById("crvProgFill");
        const resBox = document.getElementById("crvResultBox");
        if (resBox) { resBox.classList.remove("show"); resBox.innerHTML = ""; }
        if (progBox) progBox.classList.add("show");
        if (progTxt) progTxt.textContent = "작업 요청 전송 중...";
        if (progPct) progPct.textContent = "5%";
        if (progFill) progFill.style.width = "5%";
        crvSetBusy_(true);

        google.script.run
          .withSuccessHandler(function(enq) {
            if (!enq || !enq.success) {
              crvSetBusy_(false);
              if (progTxt) progTxt.textContent = "요청 실패: " + ((enq && enq.message) || "");
              return;
            }
            crvUpdateWorkerPill_(enq.worker);
            const jobId = enq.jobId;
            if (progTxt) progTxt.textContent = "Windows 워커 응답 대기 중... (" + jobId + ")";
            const startedAt = Date.now();
            if (CRV_UI.pollTimer) clearInterval(CRV_UI.pollTimer);
            CRV_UI.pollTimer = setInterval(function() {
              if (Date.now() - startedAt > 240000) {
                clearInterval(CRV_UI.pollTimer);
                CRV_UI.pollTimer = null;
                crvSetBusy_(false);
                if (progTxt) progTxt.textContent = "시간 초과: Windows 워커(start_worker_admin.bat)가 실행 중인지 확인해 주세요.";
                return;
              }
              google.script.run
                .withSuccessHandler(function(st) {
                  if (!st) return;
                  crvUpdateWorkerPill_(st.worker);
                  const pct = Number(st.progressPct || 15);
                  if (progTxt) progTxt.textContent = st.stage || st.status || "처리 중...";
                  if (progPct) progPct.textContent = pct + "%";
                  if (progFill) progFill.style.width = pct + "%";
                  if (st.status === "DONE" || st.status === "ERROR" || st.status === "EXPIRED") {
                    clearInterval(CRV_UI.pollTimer);
                    CRV_UI.pollTimer = null;
                    crvSetBusy_(false);
                    crvRenderJobResult_(st);
                    if (typeof window.cmsRefreshCreverseAlert_ === "function") window.cmsRefreshCreverseAlert_();
                    if (st.status === "DONE" && st.ok) {
                      crvRenderFailedAlertBox_({ failedDates: [], worker: st.worker || {} });
                    }
                  }
                })
                .pollCreverseAttendanceJob(jobId);
            }, 1800);
          })
          .withFailureHandler(function(err) {
            crvSetBusy_(false);
            if (progTxt) progTxt.textContent = "전송 오류: " + (err && err.message ? err.message : String(err));
          })
          .enqueueCreverseAttendanceJob({
            date: dateVal,
            mode: mode,
            track: trackVal,
            onlyUnfilled: onlyUnfilled,
            items: items,
            requester: (window.CMS_AUTH_USER && window.CMS_AUTH_USER.name) || "관리자"
          });
      };
      window.crvDownloadSmsImportXlsx_ = function() {
        const items = (CRV_UI.payload && Array.isArray(CRV_UI.payload.items)) ? CRV_UI.payload.items : [];
        if (!items.length) {
          if (typeof toast === "function") toast("내보낼 출결 대상자가 없습니다.", "warn");
          return;
        }
        const dateVal = (document.getElementById("crvDateInput") || {}).value || crvTodayIso_();
        const issueItems = items.filter(function(it) {
          return it.erpType === "Absence" || it.erpType === "Late" || it.erpType === "Leave Early";
        });
        const useItems = issueItems.length ? issueItems : items;
        const typeKr = { Attendance: "출석", Absence: "결석", Late: "지각", "Leave Early": "조퇴" };
        const seen = {};
        const rows = [];
        useItems.forEach(function(it) {
          const eid = String(it.erpId || "").replace(/\D/g, "").trim();
          if (!eid || seen[eid]) return;
          seen[eid] = true;
          rows.push({
            erpId: eid,
            name: it.name || "",
            col2: it.ban || "",
            col3: typeKr[it.erpType] || it.erpType || "",
            col4: it.rawNote || it.erpMemo || (dateVal + " 수업")
          });
        });
        const tag = (issueItems.length ? "결석지각_" : "출결_") + dateVal;
        if (typeof window.cmsDownloadCreverseSmsImportXlsx_ === "function") {
          window.cmsDownloadCreverseSmsImportXlsx_(rows, tag, "[CMS]{std_name} 학생 ({F2}) {F3} 안내드립니다. ({F4})");
        }
      };

      // ===== 홈페이지 출석 체크 ➔ CREVERSE ERP 실시간 자동 반영 확인 HUD + 상단 장애 감지 =====
      const CRV_LIVE_WATCH = { t1: null, t2: null, triggeredAt: 0, lastNotifiedTs: 0, bgTimer: null };
      window.cmsRefreshCreverseAlert_ = function() {
        try {
          if (typeof google === "undefined" || !google.script || !google.script.run) return;
          if (document.hidden) return;
          google.script.run
            .withSuccessHandler(function(st) {
              if (!st || !st.success) return;
              crvSyncTopAlertPill_(st);
            })
            .withFailureHandler(function() {})
            .getCreverseSyncStatus();
        } catch (_) {}
      };
      setTimeout(function() {
        window.cmsRefreshCreverseAlert_();
        if (!CRV_LIVE_WATCH.bgTimer) {
          CRV_LIVE_WATCH.bgTimer = setInterval(window.cmsRefreshCreverseAlert_, 90000);
        }
      }, 6500);

      window.cmsNotifyErpSyncPending_ = function(sourceLabel) {
        try {
          const now = Date.now();
          CRV_LIVE_WATCH.triggeredAt = now;
          if (CRV_LIVE_WATCH.t1) clearTimeout(CRV_LIVE_WATCH.t1);
          if (CRV_LIVE_WATCH.t2) clearTimeout(CRV_LIVE_WATCH.t2);
          const checkOnce_ = function(isFinal) {
            if (typeof google === "undefined" || !google.script || !google.script.run) return;
            google.script.run
              .withSuccessHandler(function(st) {
                if (!st || !st.success) return;
                crvSyncTopAlertPill_(st);
                if (st.autoSyncMode === "off") return;
                const lg = st.lastAutoLog;
                if (lg && Number(lg.ts || 0) >= CRV_LIVE_WATCH.triggeredAt - 1500 && Number(lg.ts || 0) > CRV_LIVE_WATCH.lastNotifiedTs) {
                  CRV_LIVE_WATCH.lastNotifiedTs = Number(lg.ts || 0);
                  if (CRV_LIVE_WATCH.t2) { clearTimeout(CRV_LIVE_WATCH.t2); CRV_LIVE_WATCH.t2 = null; }
                  if (typeof toast === "function") {
                    if (lg.ok) {
                      toast("CREVERSE ERP 즉시 반영 완료 (" + (lg.at || "") + " · 반영 " + Number(lg.updatedCount || 0) + "건" + (lg.saved ? " · 저장 완료" : "") + ")");
                    } else if (lg.erpLocked) {
                      toast("CREVERSE ERP 잠금 해제 필요 — Parallels에서 잠금을 풀면 5초 내 자동 복구됩니다.", "warn");
                    } else {
                      toast("CREVERSE ERP 자동반영 확인 필요: " + String(lg.message || "").slice(0, 70), "warn");
                    }
                  }
                } else if (isFinal && st.dirty && ((st.dirty.ready && st.dirty.ready.length) || (st.dirty.waiting && st.dirty.waiting.length))) {
                  setTimeout(function() { checkOnce_(false); }, 6500);
                }
              })
              .withFailureHandler(function() {})
              .getCreverseSyncStatus();
          };
          CRV_LIVE_WATCH.t1 = setTimeout(function() { checkOnce_(false); }, 5500);
          CRV_LIVE_WATCH.t2 = setTimeout(function() { checkOnce_(true); }, 14000);
        } catch (_) {}
      };
    })();
