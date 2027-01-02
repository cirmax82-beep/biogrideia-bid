// 환경입찰정보망 — 메인 보드 동작
// 목록은 HTML 에 이미 있다(레이더는 최근 1개월만). 여기서는 D-day 다시 계산, 탭·필터,
// 레이더 지난 달 파일(radar/YYYY-MM.html) 불러오기, 더 보기, 광고 고르기(한 자리에 여러 개일 때)를 한다.
// 필터 상태는 주소의 # 뒤에 남겨, 링크를 공유하면 같은 화면이 열린다.
// '내 공고'(☆·상태·메모·기본 조건)는 이 브라우저의 localStorage 에만 둔다.
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  // 방문 통계(GA4 를 켠 경우에만, 2026-11-29): 메뉴·검색·공유·내 공고 담기 횟수. 메모 내용 같은 개인 기록은 보내지 않는다.
  const track = (name, params = {}) => { try { if (typeof window.gtag === "function") window.gtag("event", name, params); } catch (e) { /* 통계 실패는 무시 */ } };
  document.addEventListener("click", (e) => { if (e.target.closest?.("[data-report]")) track("report_click"); });

  // 광고(7단계, ads.toml): 한 자리에 여러 개면 하나를 골라 보이고, GA4 를 켠 경우에만 보인 것·누른 것을 센다
  // (보내는 값은 광고 id·자리뿐). 공고 목록 사이에는 광고를 넣지 않는다.
  for (const box of $$(".ad-box")) {
    const items = $$(".ad", box);
    if (items.length > 1) {
      const pick = Math.floor(Math.random() * items.length);
      items.forEach((a, i) => { a.hidden = i !== pick; });
    }
    const shown = items.find((a) => !a.hidden);
    if (!shown) continue;
    const params = { ad_id: shown.dataset.adId || "", ad_slot: box.dataset.adSlot || "" };
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => {
        if (es.some((x) => x.isIntersecting)) { track("ad_view", params); io.disconnect(); }
      }, { threshold: 0.5 });
      io.observe(shown);
    } else track("ad_view", params);
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.(".ad-box .ad");
    if (a) track("ad_click", { ad_id: a.dataset.adId || "", ad_slot: a.closest(".ad-box")?.dataset.adSlot || "" });
    const j = e.target.closest?.("[data-job-id]");
    if (j) track("job_click", { job_id: j.dataset.jobId });
  });
  const PAGE = 50; // 한 번에 50건씩 DOM 에 렌더링하고 '더 보기' (모바일·대량 목록 쾌적화, 2026-12-01)
  const DAY = 86400000;
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  // 가로 스크롤 가능 영역(.topnav, .tabs)에 좌·우 페이드 힌트 자동 동기화
  function syncScrollFade(el) {
    if (!el) return;
    el.classList.add("scroll-ready");
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 4;
    const right = max > 4 && el.scrollLeft < max - 4;
    el.classList.toggle("scroll-l", left && !right);
    el.classList.toggle("scroll-r", !left && right);
    el.classList.toggle("scroll-lr", left && right);
  }
  const scrollables = [...$$(".topnav"), ...$$(".tabs")];
  for (const sc of scrollables) {
    sc.addEventListener("scroll", () => syncScrollFade(sc), { passive: true });
    syncScrollFade(sc);
  }
  window.addEventListener("resize", () => scrollables.forEach(syncScrollFade), { passive: true });

  // 1) 페이지를 만든 뒤 시간이 흘렀을 수 있으니 D-day 를 지금 시각으로 다시 계산
  const now = new Date();
  function refreshBidDday(rows) {
    for (const row of rows) {
      const clse = new Date(row.dataset.clse);
      if (Number.isNaN(clse.getTime())) continue;
      const el = $(".dday", row);
      if (!el) continue;
      if (clse < now) {
        row.dataset.closed = "1";
        el.textContent = "마감";
        el.dataset.lvl = "closed";
        continue;
      }
      const n = Math.round((startOfDay(clse) - startOfDay(now)) / DAY);
      row.dataset.closed = "0";
      el.textContent = n === 0 ? "D-DAY" : `D-${n}`;
      el.dataset.lvl = n <= 1 ? "critical" : n <= 3 ? "serious" : "";
    }
  }
  refreshBidDday($$(".list-bids .row"));

  // 상세 페이지의 마감 D-day (<span class="dday" data-clse="…">)
  for (const el of $$(".dday[data-clse]")) {
    const clse = new Date(el.dataset.clse);
    if (Number.isNaN(clse.getTime())) continue;
    const n = Math.round((startOfDay(clse) - startOfDay(now)) / DAY);
    el.textContent = clse < now ? "마감" : n === 0 ? "D-DAY" : `D-${n}`;
    el.dataset.lvl = clse < now ? "closed" : n <= 1 ? "critical" : n <= 3 ? "serious" : "";
  }

  // 투찰가 계산기 (공고 상세): (예정가격 − A값) × 낙찰하한율 + A값, 원 미만 올림 + 사정률 구간 비교표
  for (const box of $$("[data-calc]")) {
    const inp = (k) => $(`[data-in="${k}"]`, box);
    const num = (el) => (el ? Number(String(el.value).replace(/[^0-9.]/g, "")) || 0 : 0);
    const won = (n) => `${Math.round(n).toLocaleString("ko-KR")}원`;
    const bidOf = (plan, lw, aval) => (aval > 0 && aval < plan ? Math.ceil((plan - aval) * lw / 100 + aval) : Math.ceil(plan * lw / 100));
    const tblBody = $("[data-calc-table] tbody", box);
    const RANGES = [98.5, 99.0, 99.5, 100.0, 100.5, 101.0, 101.5];
    const calc = () => {
      const base = num(inp("base")), rate = num(inp("rate")), lw = num(inp("lwlt")), aval = num(inp("aval"));
      const plan = Math.round(base * rate / 100);
      const bid = bidOf(plan, lw, aval);
      const ok = base > 0 && rate > 0 && lw > 0;
      $('[data-out="plan"]', box).textContent = ok ? won(plan) : "—";
      $('[data-out="bid"]', box).textContent = ok ? won(bid) : "—";
      $('[data-out="ratio"]', box).textContent = ok ? `${(bid / base * 100).toFixed(3)}%` : "—";
      const baseWarn = $("[data-base-warn]", box);
      if (baseWarn && box.dataset.hasBase === "0") {
        const bdgt = Number(box.dataset.bdgt || 0);
        if (base <= 0) {
          baseWarn.hidden = true;
        } else if (bdgt > 0 && base === bdgt) {
          baseWarn.hidden = false;
          baseWarn.textContent = "배정예산 적용 · 나라장터 기초금액 등록 전";
        } else {
          baseWarn.hidden = false;
          baseWarn.textContent = "입력 기초금액 적용";
        }
      }
      const lwWarn = $("[data-lwlt-warn]", box);
      if (lwWarn && box.dataset.hasLwlt === "0") {
        lwWarn.textContent = lw === 88 ? "예시 계산 · 하한율 88% 임시 적용" : `예시 계산 · 입력 하한율 ${lw}% 적용`;
      }
      for (const b of $$("[data-set-rate]", box)) b.setAttribute("aria-pressed", String(Number(b.dataset.setRate) === rate));
      for (const b of $$("[data-set-lwlt]", box)) b.setAttribute("aria-pressed", String(Number(b.dataset.setLwlt) === lw));
      if (tblBody) {
        tblBody.textContent = "";
        if (ok) {
          let bestDiff = Infinity, bestR = 100;
          for (const r of RANGES) { const d = Math.abs(r - rate); if (d < bestDiff) { bestDiff = d; bestR = r; } }
          for (const r of RANGES) {
            const p = Math.round(base * r / 100), b = bidOf(p, lw, aval);
            const tr = document.createElement("tr");
            if (r === bestR) tr.className = "win";
            for (const [cls, txt] of [["", `${r.toFixed(1)}%`], ["r", won(p)], ["r", won(b)], ["r", `${(b / base * 100).toFixed(3)}%`]]) {
              const td = document.createElement("td");
              if (cls) td.className = cls;
              td.textContent = txt;
              tr.append(td);
            }
            tblBody.append(tr);
          }
        }
      }
    };
    const bindMoney = (k) => {
      const el = inp(k);
      if (!el) return;
      el.addEventListener("input", () => {
        const v = String(el.value).replace(/[^0-9]/g, "");
        el.value = v ? Number(v).toLocaleString("ko-KR") : "";
        calc();
      });
    };
    bindMoney("base");
    bindMoney("aval");
    inp("rate").addEventListener("input", calc);
    inp("lwlt").addEventListener("input", calc);
    for (const b of $$("[data-set-rate]", box)) b.addEventListener("click", () => { inp("rate").value = b.dataset.setRate; calc(); });
    for (const b of $$("[data-set-lwlt]", box)) b.addEventListener("click", () => { inp("lwlt").value = b.dataset.setLwlt; calc(); });
    calc();

    // 최종 투찰금액 뽑기 (구간 랜덤 · 복수예가 15개 추첨 · 기관 분포 기반 · 여러 개 뽑아 조합)
    const gen = $("[data-bid-gen]", box);
    if (gen) {
      let dist = { label: "", hasData: false, mean: 100, p10: 98.5, p50: 100, p90: 101.5, bins: [] };
      try { dist = Object.assign(dist, JSON.parse(box.dataset.rateDist || "{}")); } catch { /* ignore */ }
      const unitEl = $("[data-gen-unit]", gen);
      const loEl = $("[data-gen-lo]", gen), hiEl = $("[data-gen-hi]", gen), distEl = $("[data-gen-dist]", gen);
      const spreadEl = $("[data-gen-spread]", gen), multiGrid = $("[data-multi-grid]", gen), pickStat = $("[data-gen-pick-stat]", gen);
      const cntEl = $("[data-gen-cnt]", gen), aggEl = $("[data-gen-agg]", gen), crangeEl = $("[data-gen-crange]", gen);
      const picksBox = $("[data-gen-picks]", gen), candsBox = $("[data-gen-cands]", gen), alertBox = $("[data-gen-alert]", gen);
      const resBox = $("[data-gen-result]", gen), metaEl = $("[data-gen-meta]", gen);
      const moneyEl = $("[data-gen-money]", gen), korEl = $("[data-gen-kor]", gen), msgEl = $("[data-gen-msg]", gen);
      const roundUp = (n, u) => (u > 1 ? Math.ceil(n / u) * u : Math.ceil(n));
      const toKoreanWon = (n) => {
        const v = Math.round(Number(n) || 0);
        if (!v) return "영원";
        const digits = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
        const small = ["", "십", "백", "천"];
        const big = ["", "만", "억", "조"];
        const parts = [];
        let rem = v, bi = 0;
        while (rem > 0 && bi < big.length) {
          const chunk = rem % 10000;
          rem = Math.floor(rem / 10000);
          if (chunk > 0) {
            let s = "";
            for (let i = 0; i < 4; i++) {
              const d = Math.floor(chunk / Math.pow(10, 3 - i)) % 10;
              if (d) s += (d === 1 && i < 3 ? "" : digits[d]) + small[3 - i];
            }
            parts.unshift(s + big[bi]);
          }
          bi++;
        }
        return `${parts.join(" ")}원`;
      };
      const randNormal = (mean, sd, lo, hi) => {
        for (let i = 0; i < 30; i++) {
          const u1 = Math.max(1e-7, Math.random()), u2 = Math.random();
          const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
          const x = mean + z * sd;
          if (x >= lo && x <= hi) return x;
        }
        return lo + Math.random() * (hi - lo);
      };
      const sampleRate = (lo, hi, mode) => {
        if (lo > hi) [lo, hi] = [hi, lo];
        if (mode === "normal") {
          const m = (dist.hasData && dist.mean >= lo && dist.mean <= hi) ? dist.mean : (lo + hi) / 2;
          return randNormal(m, Math.max(0.15, (hi - lo) / 4.2), lo, hi);
        }
        return lo + Math.random() * (hi - lo);
      };
      const sampleHist = () => {
        if (dist.hasData && Array.isArray(dist.bins) && dist.bins.length) {
          const total = dist.bins.reduce((s, b) => s + (b[2] || 0), 0);
          let r = Math.random() * total;
          for (const [blo, bhi, c] of dist.bins) {
            r -= c;
            if (r <= 0) return blo + Math.random() * (bhi - blo);
          }
        }
        return sampleRate(dist.p10 || 98.5, dist.p90 || 101.5, "normal");
      };
      const evalRate = (rVal) => {
        const base = num(inp("base")), lw = num(inp("lwlt")), aval = num(inp("aval"));
        const u = Number(unitEl?.value || 1) || 1;
        if (!(base > 0 && lw > 0)) return null;
        const rate = Math.round(rVal * 1000) / 1000;
        const plan = Math.round(base * rate / 100);
        const bid = roundUp(bidOf(plan, lw, aval), u);
        return { base, lw, aval, rate, plan, bid, ratio: bid / base * 100 };
      };
      let currentPick = null;
      const showMsg = (t) => { if (msgEl) { msgEl.textContent = t; clearTimeout(msgEl._t); msgEl._t = setTimeout(() => { msgEl.textContent = ""; }, 2600); } };
      const showAlert = (t, offerEst = false) => {
        if (!alertBox) return;
        if (!t) { alertBox.hidden = true; alertBox.textContent = ""; return; }
        alertBox.hidden = false;
        alertBox.textContent = "";
        const sp = document.createElement("span");
        sp.textContent = t;
        alertBox.append(sp);
        const est = Number(box.dataset.estBase || 0);
        if (offerEst && est > 0) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "chip small";
          const estLabel = box.dataset.estLabel || "추정가격 기준";
          btn.textContent = `${estLabel} 임시 채우기 (${est.toLocaleString("ko-KR")}원)`;
          btn.addEventListener("click", () => {
            const bEl = inp("base");
            if (bEl) { bEl.value = est.toLocaleString("ko-KR"); calc(); }
            showAlert("");
            if (multiRates.length) renderMulti();
          });
          alertBox.append(btn);
        }
        alertBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      const scrollVisible = (el) => {
        if (!el || el.hidden) return;
        const r = el.getBoundingClientRect();
        if (r.top < 16 || r.bottom > window.innerHeight - 16) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      };
      const showResult = (ev, how, doScroll = true) => {
        if (!ev) {
          resBox.hidden = true;
          const b = num(inp("base"));
          showAlert(b <= 0 ? "기초금액이 비어 있습니다. 위 기초금액을 먼저 입력하세요." : "낙찰하한율을 먼저 입력하세요.", b <= 0);
          return;
        }
        showAlert("");
        currentPick = { ...ev, how };
        resBox.hidden = false;
        const bdgt = Number(box.dataset.bdgt || 0);
        const bdgtTag = (box.dataset.hasBase === "0" && bdgt > 0 && ev.base === bdgt) ? " · 배정예산 기준" : "";
        metaEl.textContent = `${how} · 사정률 ${ev.rate.toFixed(3)}% · 예정가격 ${won(ev.plan)} · 기초 대비 ${ev.ratio.toFixed(3)}%${bdgtTag}`;
        moneyEl.textContent = won(ev.bid);
        korEl.textContent = `(${toKoreanWon(ev.bid)})`;
        if (doScroll) scrollVisible(resBox);
      };
      const showCands = (list, how) => {
        candsBox.textContent = "";
        const valid = list.filter(Boolean);
        if (!valid.length) { candsBox.hidden = true; showResult(null, how); return; }
        candsBox.hidden = false;
        valid.forEach((ev, idx) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "gen-cand" + (idx === 0 ? " active" : "");
          b.innerHTML = `<span class="gc-no">후보 ${idx + 1}</span><span class="gc-rate">${ev.rate.toFixed(3)}%</span><strong class="gc-bid">${won(ev.bid)}</strong><span class="gc-ratio">기초 ${ev.ratio.toFixed(3)}%</span>`;
          b.addEventListener("click", () => {
            for (const x of $$(".gen-cand", candsBox)) x.classList.toggle("active", x === b);
            showResult(ev, `${how} (후보 ${idx + 1})`);
          });
          candsBox.append(b);
        });
        showResult(valid[0], `${how} (후보 1)`);
      };

      // 복수예가 15개 상태
      let multiRates = [], multiSel = new Set();
      const buildMulti = () => {
        const sp = Number(spreadEl?.value || 2) || 2;
        const lo = 100 - sp, step = (sp * 2) / 15;
        const arr = [];
        for (let i = 0; i < 15; i++) arr.push(Math.round((lo + i * step + Math.random() * step) * 1000) / 1000);
        // 번호별 순서 섞기 (실제 복수예가 번호는 무작위 배치)
        for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
        multiRates = arr;
        multiSel = new Set();
        renderMulti();
      };
      const renderMulti = () => {
        if (!multiGrid) return;
        const base = num(inp("base"));
        multiGrid.textContent = "";
        multiRates.forEach((r, idx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "multi-cell" + (multiSel.has(idx) ? " picked" : "");
          const pTxt = base > 0 ? `${Math.round(base * r / 100 / 1e4).toLocaleString("ko-KR")}만` : "—";
          btn.innerHTML = `<span class="mc-no">${idx + 1}번</span><strong class="mc-rate">${r.toFixed(3)}%</strong><span class="mc-amt">${pTxt}</span>`;
          btn.addEventListener("click", () => {
            if (multiSel.has(idx)) multiSel.delete(idx);
            else if (multiSel.size < 4) multiSel.add(idx);
            else { showAlert("4개까지 고를 수 있습니다. 다른 번호를 누르려면 기존 번호를 해제하세요."); return; }
            renderMulti();
          });
          multiGrid.append(btn);
        });
        const picked = [...multiSel].sort((a, b) => a - b);
        if (pickStat) pickStat.textContent = picked.length === 4
          ? `선택 완료: ${picked.map((i) => `${i + 1}번`).join(" · ")} 평균 적용`
          : `번호 4개를 고르거나 자동 추첨을 누르세요 (${picked.length}/4)`;
        if (picked.length === 4) {
          const avg = picked.reduce((s, i) => s + multiRates[i], 0) / 4;
          candsBox.hidden = true;
          showResult(evalRate(avg), `복수예가 4개 평균 (${picked.map((i) => `${i + 1}번`).join(",")})`);
        }
      };

      // 탭 전환
      for (const tab of $$("[data-gen-tab]", gen)) {
        tab.addEventListener("click", () => {
          const k = tab.dataset.genTab;
          for (const t of $$("[data-gen-tab]", gen)) t.setAttribute("aria-selected", String(t === tab));
          for (const p of $$("[data-gen-pane]", gen)) p.hidden = p.dataset.genPane !== k;
          if (k === "multi" && !multiRates.length) buildMulti();
        });
      }
      // 범위 프리셋
      for (const b of $$("[data-gen-range]", gen)) {
        b.addEventListener("click", () => {
          const v = b.dataset.genRange;
          if (v === "dist") { loEl.value = (dist.p10 || 98.5).toFixed(2); hiEl.value = (dist.p90 || 101.5).toFixed(2); }
          else { const [a, c] = v.split(","); loEl.value = Number(a).toFixed(2); hiEl.value = Number(c).toFixed(2); }
        });
      }
      // 실행 버튼
      for (const btn of $$("[data-gen-run]", gen)) {
        btn.addEventListener("click", () => {
          const act = btn.dataset.genRun;
          const lo = Number(loEl?.value) || 98.5, hi = Number(hiEl?.value) || 101.5;
          const dm = distEl?.value || "normal";
          if (act === "random1") {
            candsBox.hidden = true;
            showResult(evalRate(sampleRate(lo, hi, dm)), `구간 랜덤 (${lo}~${hi}%, ${dm === "normal" ? "중심집중" : "균등"})`);
          } else if (act === "random5") {
            const list = Array.from({ length: 5 }, () => evalRate(sampleRate(lo, hi, dm)));
            showCands(list, `구간 랜덤 (${lo}~${hi}%)`);
          } else if (act === "multi-new") {
            buildMulti();
          } else if (act === "multi-pick4") {
            if (!multiRates.length) buildMulti();
            const pool = Array.from({ length: 15 }, (_, i) => i);
            multiSel = new Set();
            for (let k = 0; k < 4; k++) {
              const j = Math.floor(Math.random() * pool.length);
              multiSel.add(pool.splice(j, 1)[0]);
            }
            renderMulti();
          } else if (act === "hist5") {
            const list = Array.from({ length: 5 }, () => evalRate(sampleHist())).sort((a, b) => (a?.rate || 0) - (b?.rate || 0));
            showCands(list, `기관 분포 기반 (${dist.label})`);
          } else if (act === "combo") {
            const cnt = Number(cntEl?.value || 5) || 5;
            const agg = aggEl?.value || "trim";
            const cr = crangeEl?.value || "dist";
            const [clo, chi] = cr === "dist" ? [dist.p10 || 98.5, dist.p90 || 101.5] : cr.split(",").map(Number);
            const arr = Array.from({ length: cnt }, () => Math.round(sampleRate(clo, chi, "uniform") * 1000) / 1000);
            const sorted = [...arr].sort((a, b) => a - b);
            let finalR = sorted[Math.floor(sorted.length / 2)];
            let aggName = "중앙값";
            if (agg === "mean") { finalR = sorted.reduce((s, x) => s + x, 0) / sorted.length; aggName = "평균값"; }
            else if (agg === "trim") {
              const core = sorted.length >= 3 ? sorted.slice(1, -1) : sorted;
              finalR = core.reduce((s, x) => s + x, 0) / core.length;
              aggName = "절사평균";
            }
            if (picksBox) {
              picksBox.hidden = false;
              picksBox.textContent = `뽑힌 ${cnt}개: ${arr.map((x, i) => `#${i + 1} ${x.toFixed(3)}%`).join(" · ")}`;
            }
            candsBox.hidden = true;
            showResult(evalRate(finalR), `${cnt}개 뽑아 ${aggName}`);
          }
        });
      }
      if (spreadEl) spreadEl.addEventListener("change", buildMulti);
      if (unitEl) unitEl.addEventListener("change", () => {
        if (currentPick) showResult(evalRate(currentPick.rate), currentPick.how, false);
      });
      $("[data-gen-copy-raw]", gen)?.addEventListener("click", async () => {
        if (!currentPick) return;
        const txt = String(Math.round(currentPick.bid));
        try { await navigator.clipboard.writeText(txt); showMsg(`복사됨: ${txt}`); }
        catch {
          const ta = document.createElement("textarea"); ta.value = txt; document.body.append(ta);
          ta.select(); document.execCommand("copy"); ta.remove();
          showMsg(`복사됨: ${txt}`);
        }
      });
      $("[data-gen-apply]", gen)?.addEventListener("click", () => {
        if (!currentPick) return;
        inp("rate").value = currentPick.rate.toFixed(3);
        calc();
        showMsg(`위 계산기 사정률을 ${currentPick.rate.toFixed(3)}%로 반영했습니다.`);
      });
      $("[data-gen-save-memo]", gen)?.addEventListener("click", () => {
        if (!currentPick) return;
        const line = `[투찰가 ${won(currentPick.bid)} / ${currentPick.rate.toFixed(3)}% / ${currentPick.how}]`;
        window.dispatchEvent(new CustomEvent("radar:save-memo", { detail: { line } }));
        showMsg("내 공고 메모에 저장했습니다.");
      });
    }
  }

  // 발주기관·업체 목록 페이지의 이름 검색 + 50건 단위 '더 보기' 페이지네이션
  const dirInput = $("[data-dir-search]");
  const dirList = $("[data-dir-list]");
  if (dirInput && dirList) {
    // 업체 목록: 분야·공동수급 실적으로도 거른다 (협력업체 찾기, 6단계)
    const dirCat = $("[data-dir-cat]");
    const dirJoint = $("[data-dir-joint]");
    const dirCount = $("[data-dir-count]");
    const dirMore = $("[data-dir-more]");
    const dirItems = Array.from(dirList.children);
    let dirLimit = PAGE;
    const filterDir = (keepLimit = false) => {
      if (!keepLimit) dirLimit = PAGE;
      const q = dirInput.value.replace(/\s+/g, "").toLowerCase();
      const cat = dirCat?.value || "all";
      const joint = dirJoint?.checked;
      let matched = 0;
      for (const li of dirItems) {
        const ok = (!q || li.dataset.text.includes(q)) && (cat === "all" || (li.dataset.cats || "").split(" ").includes(cat))
          && (!joint || Number(li.dataset.joint || 0) > 0);
        if (ok) {
          matched++;
          li.hidden = matched > dirLimit;
        } else {
          li.hidden = true;
        }
      }
      if (dirCount) dirCount.textContent = matched.toLocaleString("ko-KR");
      if (dirMore) {
        dirMore.hidden = matched <= dirLimit;
        dirMore.textContent = `더 보기 (남은 ${Math.max(0, matched - dirLimit).toLocaleString("ko-KR")}곳)`;
      }
    };
    dirInput.addEventListener("input", () => filterDir(false));
    dirCat?.addEventListener("change", () => filterDir(false));
    dirJoint?.addEventListener("change", () => filterDir(false));
    dirMore?.addEventListener("click", () => { dirLimit += PAGE; filterDir(true); });
    filterDir(true);
  }

  // 공통 저장소: 우리 회사 맞춤 프로필(radar:profile:v1) · 관심 기관/업체 워치리스트(radar:watch:v1) · 테마(radar:theme)
  const THEME_KEY = "radar:theme";
  const currentTheme = () => {
    const t = document.documentElement.dataset.theme;
    if (t === "dark" || t === "light") return t;
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  };
  const syncThemeBtns = () => {
    const dark = currentTheme() === "dark";
    for (const b of $$("[data-theme-toggle]")) {
      b.textContent = dark ? "☀️" : "🌙";
      b.setAttribute("aria-label", dark ? "라이트 모드로 전환" : "다크 모드로 전환");
      b.title = dark ? "라이트 모드로 전환" : "다크 모드로 전환";
    }
  };
  for (const b of $$("[data-theme-toggle]")) {
    b.addEventListener("click", () => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* 무시 */ }
      syncThemeBtns();
    });
  }
  syncThemeBtns();

  // 가이드 페이지: RSS 주소 복사 버튼
  for (const b of $$("[data-copy-rss]")) {
    b.addEventListener("click", async () => {
      const u = b.dataset.copyRss || "";
      const msg = $("[data-rss-msg]");
      try {
        await navigator.clipboard.writeText(u);
      } catch (e) {
        const ta = Object.assign(document.createElement("textarea"), { value: u });
        ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove();
      }
      if (msg) { msg.textContent = `RSS 주소를 복사했습니다: ${u}`; }
    });
  }

  const PROF_KEY = "radar:profile:v1";
  const WATCH_KEY = "radar:watch:v1";
  let profile = { company: "", cats: [], lics: [], region: "", city: "", minAmt: 0, auto: false, hideInelig: false };
  let watch = { agencies: [], corps: [] };
  const hasProfile = () => Boolean(profile.company || profile.cats.length || profile.lics.length || profile.region || profile.city || profile.minAmt);
  const normCorp = (s) => String(s || "").replace(/\s|주식회사|\(주\)|㈜|\(유\)|유한회사|\(사\)|사단법인|\(재\)|재단법인/g, "").toLowerCase();
  const normCity = (s) => String(s || "").replace(/\s+/g, "").replace(/^(서울|부산|대구|인천|광주·전남|광주|전남|대전|울산|세종|경기|강원|충북|충남|전북|경북|경남|제주)(특별시|광역시|특별자치시|특별자치도|도)?/, "").replace(/(시|군|구)$/, "").toLowerCase();
  const matchCorpName = (target, myCo) => {
    if (!myCo || myCo.length < 2) return false;
    const t = normCorp(target);
    if (!t) return false;
    return t === myCo || (myCo.length >= 3 && (t.includes(myCo) || myCo.includes(t)));
  };
  const loadProfile = () => {
    try {
      const d = JSON.parse(localStorage.getItem(PROF_KEY) || "null");
      if (d && typeof d === "object") {
        profile = {
          company: typeof d.company === "string" ? d.company.trim().slice(0, 60) : "",
          cats: Array.isArray(d.cats) ? d.cats.filter((x) => typeof x === "string") : [],
          lics: Array.isArray(d.lics) ? d.lics.filter((x) => typeof x === "string") : [],
          region: typeof d.region === "string" ? d.region : "",
          city: typeof d.city === "string" ? d.city.trim().slice(0, 20) : "",
          minAmt: Number(d.minAmt) || 0,
          auto: Boolean(d.auto),
          hideInelig: Boolean(d.hideInelig),
        };
      }
    } catch (e) { /* 저장소 불가 시 무시 */ }
  };
  const saveProfile = () => { try { localStorage.setItem(PROF_KEY, JSON.stringify(profile)); } catch (e) { /* 무시 */ } };
  const loadWatch = () => {
    try {
      const d = JSON.parse(localStorage.getItem(WATCH_KEY) || "null");
      if (d && typeof d === "object") {
        const clean = (arr) => Array.isArray(arr) ? arr.filter((x) => x && typeof x.name === "string").slice(0, 50) : [];
        watch = { agencies: clean(d.agencies), corps: clean(d.corps) };
      }
    } catch (e) { /* 무시 */ }
  };
  const saveWatch = () => { try { localStorage.setItem(WATCH_KEY, JSON.stringify(watch)); } catch (e) { /* 무시 */ } };
  loadProfile();
  loadWatch();

  // 기관·업체 페이지의 '☆ 관심 기관/업체' 버튼
  for (const btn of $$("[data-watch-toggle]")) {
    const type = btn.dataset.watchType === "corp" ? "corps" : "agencies";
    const label = type === "corps" ? "관심 업체" : "관심 기관";
    const name = btn.dataset.watchName || "";
    const href = btn.dataset.watchHref || "";
    const syncBtn = () => {
      const on = watch[type].some((x) => x.name === name);
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = `${on ? "★" : "☆"} ${label}`;
    };
    btn.addEventListener("click", () => {
      const idx = watch[type].findIndex((x) => x.name === name);
      if (idx >= 0) watch[type].splice(idx, 1);
      else watch[type].push({ name, href });
      saveWatch();
      syncBtn();
    });
    syncBtn();
  }

  // 오늘의 브리핑: 링크 복사 · 요약 글 복사 · (휴대폰) 공유하기 + 분야(복수 선택)·지역 필터 연동
  let briefShareUrl = null;
  let briefShareText = null;
  for (const box of $$("[data-share]")) {
    const baseUrl = new URL(box.dataset.url, location.href).href;
    const msg = $("[data-share-msg]", box);
    const say = (t) => { msg.textContent = t; setTimeout(() => { if (msg.textContent === t) msg.textContent = ""; }, 4000); };
    const copy = async (text, done) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch (e) {   // 클립보드 권한이 없으면 예전 방식
        const ta = Object.assign(document.createElement("textarea"), { value: text });
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.append(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        if (!ok) { say("복사하지 못했습니다. 주소창의 주소를 복사해 주세요."); return; }
      }
      say(done);
    };
    const getUrl = () => (briefShareUrl ? briefShareUrl(baseUrl) : baseUrl);
    const getText = () => (briefShareText ? briefShareText(getUrl()) : $("[data-share-text]").value);
    $("[data-copy-link]", box)?.addEventListener("click", () => { track("share", { method: "copy_link" }); copy(getUrl(), "링크를 복사했습니다."); });
    $("[data-copy-text]", box)?.addEventListener("click", () => { track("share", { method: "copy_text" }); copy(getText(), "요약 글을 복사했습니다. 단톡방에 붙여 넣으세요."); });
    const native = $("[data-share-native]", box);
    if (native && navigator.share && matchMedia("(pointer: coarse)").matches) {
      native.hidden = false;
      native.addEventListener("click", () => { track("share", { method: "native" }); navigator.share({ title: box.dataset.title, url: getUrl() }).catch(() => {}); });
    }
  }

  // 브리핑 페이지: 분야(복수 선택)·지역 필터 + 관심 기관·업체 하이라이트
  const bfBox = $("[data-brief-filter]");
  if (bfBox) {
    const bfState = { cats: [], region: "all" };
    const bfRegion = $("[data-bf-region]", bfBox);
    const bfProfBtn = $("[data-bf-profile]", bfBox);
    if (bfProfBtn && hasProfile()) bfProfBtn.hidden = false;
    const readBfHash = () => {
      const p = new URLSearchParams(decodeURIComponent(location.hash.slice(1)).replace(/^\?/, ""));
      const c = p.get("cat") || "";
      bfState.cats = c && c !== "all" ? c.split(",").filter(Boolean) : [];
      bfState.region = p.get("region") || "all";
    };
    const bfHash = () => {
      const p = new URLSearchParams();
      if (bfState.cats.length) p.set("cat", bfState.cats.join(","));
      if (bfState.region !== "all") p.set("region", bfState.region);
      const qs = p.toString().replace(/%2C/g, ",");
      return qs ? `#${qs}` : "";
    };
    const matchBf = (li, secKey, ignoreCat = false) => {
      if (!ignoreCat && bfState.cats.length && !(li.dataset.cats || "").split(" ").some((c) => bfState.cats.includes(c))) return false;
      if (bfState.region !== "all") {
        if (secKey === "results") {
          const rg = li.dataset.region || "";
          if (bfState.region === "other" ? rg !== "" : rg !== bfState.region) return false;
        } else {
          const rgs = li.dataset.regions || "";
          if (bfState.region === "other") { if (rgs || li.dataset.regOk === "0") return false; }
          else if (rgs && !rgs.split("|").includes(bfState.region)) return false;
        }
      }
      return true;
    };
    const applyBrief = () => {
      const counts = { new: 0, closing: 0, results: 0 };
      const allLis = [];
      for (const sec of $$("[data-bsec]")) {
        const key = sec.dataset.bsec;
        const lis = $$(".brief-list .bi", sec);
        let n = 0;
        for (const li of lis) {
          allLis.push([li, key]);
          const ok = matchBf(li, key, false);
          li.hidden = !ok;
          if (ok) n++;
        }
        counts[key] = n;
        const nEl = $("[data-bsec-n]", sec);
        if (nEl) nEl.textContent = `${n}건`;
        const ul = $(".brief-list", sec);
        const emp = $("[data-bsec-empty]", sec);
        if (ul && emp) { ul.hidden = n === 0; emp.hidden = n !== 0; }
      }
      for (const [k, n] of Object.entries(counts)) {
        const st = $(`[data-bstat="${k}"]`);
        if (st) st.textContent = n.toLocaleString("ko-KR");
      }
      for (const chip of $$("[data-bf-cat]", bfBox)) {
        const cat = chip.dataset.bfCat;
        const n = allLis.filter(([li, k]) => matchBf(li, k, true) && (cat === "all" || (li.dataset.cats || "").split(" ").includes(cat))).length;
        const nSpan = $(".n", chip);
        if (nSpan) nSpan.textContent = n;
        chip.setAttribute("aria-pressed", String(cat === "all" ? bfState.cats.length === 0 : bfState.cats.includes(cat)));
      }
      if (bfRegion && bfRegion.value !== bfState.region) bfRegion.value = bfState.region;
      const h = bfHash();
      history.replaceState(null, "", h || location.pathname + location.search);
      // 다른 날 브리핑 이동 링크에도 현재 분야·지역 조건 유지
      for (const a of $$(".brief-pager a, .brief-archive a")) {
        const base = a.getAttribute("href").split("#")[0];
        a.setAttribute("href", base + h);
      }
    };
    briefShareUrl = (base) => base.split("#")[0] + bfHash();
    briefShareText = (shareUrl) => {
      if (!bfState.cats.length && bfState.region === "all") return $("[data-share-text]").value;
      const catNames = bfState.cats.map((k) => {
        const ch = $(`[data-bf-cat="${k}"]`, bfBox);
        return ch ? ch.textContent.replace(/\s*\d+\s*$/, "").trim() : k;
      });
      const cond = [catNames.join("·"), bfState.region !== "all" ? (bfState.region === "other" ? "전국·기타" : bfState.region) : ""].filter(Boolean).join(" · ");
      const day = bfBox.dataset.briefDay || "";
      const vis = (k) => $$(`[data-bsec="${k}"] .brief-list .bi:not([hidden])`);
      const news = vis("new"), clos = vis("closing"), ress = vis("results");
      const lines = [`[환경입찰정보망] ${day} 브리핑 (${cond})`,
        `새 공고 ${news.length}건 · 곧 마감 ${clos.length}건 · 낙찰·계약 ${ress.length}건`];
      const addBlk = (title, items, fmt) => {
        if (!items.length) return;
        lines.push("", `■ ${title}`);
        for (const li of items.slice(0, 5)) lines.push(`· ${li.dataset.title || ""} — ${fmt(li)}`);
        if (items.length > 5) lines.push(`  외 ${items.length - 5}건`);
      };
      addBlk("새 공고", news, (li) => [li.dataset.instt, li.dataset.prce ? `추정 ${li.dataset.prce}` : "", li.dataset.when ? `${li.dataset.when} 마감` : ""].filter(Boolean).join(", "));
      addBlk("곧 마감", clos, (li) => [li.dataset.instt, li.dataset.when ? `${li.dataset.when} 마감` : ""].filter(Boolean).join(", "));
      addBlk("낙찰·계약", ress, (li) => [li.dataset.kindLbl, li.dataset.corp, li.dataset.amt].filter(Boolean).join(" "));
      lines.push("", `전체 보기: ${shareUrl}`);
      return lines.join("\n");
    };
    for (const chip of $$("[data-bf-cat]", bfBox)) {
      chip.addEventListener("click", () => {
        const c = chip.dataset.bfCat;
        if (c === "all") bfState.cats = [];
        else {
          const s = new Set(bfState.cats);
          if (s.has(c)) s.delete(c); else s.add(c);
          bfState.cats = [...s];
        }
        applyBrief();
      });
    }
    bfRegion?.addEventListener("change", () => { bfState.region = bfRegion.value; applyBrief(); });
    bfProfBtn?.addEventListener("click", () => {
      bfState.cats = [...profile.cats];
      bfState.region = profile.region || "all";
      applyBrief();
    });
    readBfHash();
    applyBrief();

    // 브리핑 관심 기관·업체 하이라이트
    const wb = $("[data-watch-brief]");
    if (wb && (watch.agencies.length || watch.corps.length)) {
      const agSet = new Set(watch.agencies.map((x) => x.name));
      const coSet = new Set(watch.corps.map((x) => x.name));
      const hits = [];
      for (const li of $$(".brief-list .bi")) {
        const hitAg = agSet.has(li.dataset.instt || "");
        const hitCo = coSet.has(li.dataset.corp || "");
        if (hitAg || hitCo) {
          li.classList.add("is-watched");
          const a = $(".title", li);
          hits.push({ title: li.dataset.title || a?.textContent || "", href: a?.getAttribute("href") || "", who: hitAg ? li.dataset.instt : li.dataset.corp });
        }
      }
      if (hits.length) {
        wb.hidden = false;
        const h = document.createElement("div");
        h.className = "watch-brief-head";
        h.textContent = `★ 내 관심 기관·업체 오늘 소식 ${hits.length}건`;
        const ul = document.createElement("ul");
        for (const it of hits.slice(0, 6)) {
          const li = document.createElement("li");
          const tag = document.createElement("b");
          tag.textContent = `[${it.who}] `;
          li.append(tag);
          if (it.href) { const a = document.createElement("a"); a.href = it.href; a.textContent = it.title; li.append(a); }
          else li.append(document.createTextNode(it.title));
          ul.append(li);
        }
        wb.replaceChildren(h, ul);
      }
    }
  }

  // 2) 상태: #radar?cat=eia1&region=경남&period=365&q=하천
  const panels = Object.fromEntries($$("[data-panel]").map((p) => [p.dataset.panel, p]));
  // from·to: 기간 '직접 선택'(YYYY-MM-DD), view·day: 입찰 공고의 목록/마감 달력과 고른 날 (2026-11-30)
  // past: 입찰 공고 탭의 지난 공고(공고일 기간, '' = 진행 중만) (2026-11-30)
  const defaults = { cat: "all", region: "all", kind: "all", period: "", q: "", closed: "", sub: "all",
                     from: "", to: "", view: "list", day: "", past: "", sort: "default", qf: "", fit: "" };
  const state = { tab: "bids", ...defaults };
  const effPeriod = (tab = state.tab) => state.period || (tab === "pre" ? "all" : "31");
  let limit = PAGE;
  let calUserMoved = false;

  function readHash() {
    const [tab, query] = decodeURIComponent(location.hash.slice(1)).split("?");
    if (panels[tab]) state.tab = tab;
    const p = new URLSearchParams(query || "");
    for (const k of Object.keys(defaults)) state[k] = p.get(k) ?? defaults[k];
    if (!location.hash && my.prefs) for (const k of PREF_KEYS) if (typeof my.prefs[k] === "string") state[k] = my.prefs[k];
    if (!location.hash && profile.auto && hasProfile()) state.fit = "1";
    if (/^\d{4}-\d{2}-\d{2}$/.test(state.day)) { calMonth = state.day.slice(0, 7); calUserMoved = true; }
    else { state.day = ""; calUserMoved = false; }
  }
  function writeHash() {
    const p = new URLSearchParams();
    const isCustom = (state.tab === "bids" ? state.past : effPeriod()) === "custom";
    const defPeriod = state.tab === "pre" ? "all" : "31";
    for (const [k, v] of Object.entries(defaults)) {
      if ((k === "from" || k === "to") && !isCustom) continue;
      if (state.tab !== "bids" && (k === "view" || k === "day" || k === "past" || k === "closed" || k === "qf" || k === "fit")) continue;
      if (k === "period" && (!state.period || state.period === defPeriod)) continue;
      if (state[k] !== v) p.set(k, state[k]);
    }
    const qs = p.toString().replace(/%2C/g, ",");
    const hash = state.tab === "bids" && !qs ? "" : `#${state.tab}${qs ? "?" + qs : ""}`;
    history.replaceState(null, "", hash || location.pathname + location.search);
  }

  // 3) 메모리 풀(rowPool) + 보이는 행만 DOM 렌더링 (2026-12-01):
  // 3만 건+ 월별 조각을 DOM 에 통째로 붙이지 않고 오프스크린 <template> 로 파싱해 메모리 배열에만 보관한다.
  // 화면에는 현재 조건의 상위 PAGE(50)건씩만 렌더링해 필터·검색 속도를 수십 배 높이고,
  // 백그라운드 로딩 중 앞쪽 보이는 행을 DOM 에서 떼지 않아 링크 클릭이 씹히는 현상을 원천 차단한다.
  const cutoffCache = {};
  const cutoffOf = (days) => (cutoffCache[days] ??= ymd(new Date(now.getTime() - Number(days) * DAY)));
  const monthState = {};   // 탭 → { months, loaded, loading }
  const rowPool = {};      // 탭 → [<li>, ...] 전체 행(메모리 보관)
  let rowSeq = 0;
  function getPool(tab) {
    if (rowPool[tab]) return rowPool[tab];
    const list = panels[tab] ? $(".list", panels[tab]) : null;
    const rows = list ? $$(".row", list) : [];
    for (const r of rows) if (r._origIdx == null) r._origIdx = rowSeq++;
    rowPool[tab] = rows;
    return rows;
  }
  function parseHtmlRows(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const out = [];
    for (const el of tpl.content.children) {
      if (el.classList.contains("row")) {
        el._origIdx = rowSeq++;
        out.push(el);
      }
    }
    return out;
  }
  function renderList(list, visible) {
    const head = $(".list-head", list);
    const cur = [];
    for (const ch of list.children) if (ch.classList.contains("row")) cur.push(ch);
    // 이미 표시 중인 행과 완전히 같으면 DOM 을 건드리지 않는다 (로딩 중 클릭 유실 방지)
    if (cur.length === visible.length && cur.every((r, i) => r === visible[i])) return;
    // 앞쪽이 같고 뒤에만 추가된 경우 기존 노드를 유지한 채 뒤에만 붙인다
    if (cur.length < visible.length && cur.every((r, i) => r === visible[i])) {
      const added = visible.slice(cur.length);
      for (let i = 0; i < added.length; i++) {
        added[i].hidden = false;
        added[i].classList.toggle("is-first", cur.length === 0 && i === 0);
      }
      list.append(...added);
      return;
    }
    for (let i = 0; i < visible.length; i++) {
      visible[i].hidden = false;
      visible[i].classList.toggle("is-first", i === 0);
    }
    list.replaceChildren(...(head ? [head] : []), ...visible);
  }
  // 목록에 필요한 가장 이른 날: 발주 예정 '전체 예정'은 '0000-00-00', '최근 ○'은 오늘 앞, '직접 선택'은 시작일
  const sinceOf = () => {
    const p = effPeriod();
    if (p === "all") return "0000-00-00";
    if (p === "custom") return state.from || "0000-00-00";
    return state.tab === "pre" ? cutoffOf(31) : cutoffOf(p);
  };
  const pastSince = () => (state.past === "custom" ? (state.from || "0000-00-00") : cutoffOf(state.past));
  let calMonth = ymd(now).slice(0, 7);   // 마감 달력에 보이는 달

  const yieldFrame = () => new Promise((r) => setTimeout(r, 16));
  function loadMonths(tab, since) {
    const list = $(".list", panels[tab]);
    if (!list || (!list.dataset.months && !list.dataset.moreSrc)) return Promise.resolve();
    const pool = getPool(tab);
    const ms = (monthState[tab] ??= {
      months: JSON.parse(list.dataset.months || "[]"),
      loaded: new Set(),
      moreLoaded: !list.dataset.moreSrc,
      loading: Promise.resolve(),
      want: "9999-99",
    });
    const need = since.slice(0, 7);
    if (need < ms.want) ms.want = need;
    const todo = ms.months.filter((x) => x.m >= ms.want && !ms.loaded.has(x.m));
    if (!todo.length && ms.moreLoaded) return ms.loading;
    const flag = $("[data-loading]", panels[tab]);
    if (flag) { flag.textContent = " · 불러오는 중…"; flag.hidden = false; }
    ms.loading = ms.loading.then(async () => {
      // 첫 인라인 초과 최근 행(more.html)을 먼저 붙여 날짜·기본 순서를 유지한다
      if (!ms.moreLoaded && list.dataset.moreSrc) {
        try {
          const res = await fetch(list.dataset.moreSrc);
          if (!res.ok) throw new Error(res.status);
          const added = parseHtmlRows(await res.text());
          if (tab === "bids") refreshBidDday(added);
          pool.push(...added);
          ms.moreLoaded = true;
          markRows(added);
          if (tab === "bids") {
            markFitRows(added);
            renderWatchBar();
          } else {
            markMyCompanyRows(added);
          }
          if (state.tab === tab) apply();
          else if (tab === "bids") syncBidKpis();
          await yieldFrame();
        } catch (e) {
          console.warn("추가 목록을 불러오지 못했습니다:", tab, e);
        }
      }
      const BATCH = 3;
      let done = 0;
      const pending = () => ms.months.filter((x) => x.m >= ms.want && !ms.loaded.has(x.m));
      const total = pending().length;
      while (true) {
        const chunk = pending().slice(0, BATCH);
        if (!chunk.length) break;
        const jobs = chunk.map(({ m }) => [
          m,
          fetch(`${list.dataset.src}${m}.html`).then((res) => { if (!res.ok) throw new Error(res.status); return res.text(); }),
        ]);
        let failed = false;
        const batchAdded = [];
        for (const [m, p] of jobs) {
          try {
            const added = parseHtmlRows(await p);
            pool.push(...added);
            batchAdded.push(...added);
            ms.loaded.add(m);
            done += 1;
          } catch (e) {
            console.warn("지난 자료를 불러오지 못했습니다:", tab, m, e);
            failed = true;
            break;
          }
        }
        if (batchAdded.length) {
          markRows(batchAdded);
          if (tab === "bids") markFitRows(batchAdded);
          else markMyCompanyRows(batchAdded);
        }
        if (flag && total > BATCH) flag.textContent = ` · 불러오는 중… (${Math.min(done, total)}/${total}개월)`;
        if (state.tab === tab && (done <= BATCH || done % 6 === 0 || failed)) apply();
        if (failed) break;
        await yieldFrame();
      }
      if (flag) { flag.textContent = " · 불러오는 중…"; flag.hidden = true; }
    });
    return ms.loading;
  }

  // 목록 정렬: 메모리 배열에서 조건별 정렬 결과만 반환 (DOM 직접 이동 없음)
  function sortRows(rows) {
    const key = state.sort || "default";
    if (key === "default") return rows;
    return rows.slice().sort((a, b) => {
      if (key === "amt_desc") return (Number(b.dataset.amt) || 0) - (Number(a.dataset.amt) || 0) || a._origIdx - b._origIdx;
      if (key === "ntce_desc") return (b.dataset.ntce || "").localeCompare(a.dataset.ntce || "") || a._origIdx - b._origIdx;
      return a._origIdx - b._origIdx;
    });
  }

  const norm = (s) => (s || "").replace(/\s+/g, "").toLowerCase().replace(/룡뇽/g, "롱뇽");   // site._text 와 같게
  // 선택된 분야 목록 ('all' → [], 'eia1,eco2' → ['eia1', 'eco2']) — 복수 선택(누적)과 다시 눌러 해제 지원
  const selectedCats = () => (!state.cat || state.cat === "all" ? [] : state.cat.split(",").filter(Boolean));
  const selectedQfs = () => (!state.qf ? [] : state.qf.split(",").filter(Boolean));
  const evalProfile = (row) => {
    if (!hasProfile()) return { status: "none", reason: "", label: "" };
    const regUnknown = row.dataset.regOk === "0";
    const flags = (row.dataset.flags || "").split(" ").filter(Boolean);
    const method = row.dataset.method || "";
    const isNom = flags.includes("nom") || method.includes("지명");
    const isPq = flags.includes("pq") || flags.includes("pq_post");
    const rlics = (row.dataset.lics || "").split(",").filter(Boolean);
    const myCo = normCorp(profile.company);
    const noms = (row.dataset.nominees || "").split("|").filter(Boolean);

    // 1) 지명경쟁 + 회사명 입력 + 공고 지명업체 명단 확인됨 → 지명 여부 자동 확정 (2026-12-01)
    if (isNom && myCo.length >= 2 && noms.length) {
      const hit = noms.some((x) => x === myCo || (myCo.length >= 3 && (x.includes(myCo) || myCo.includes(x))));
      if (hit) return { status: "fit", reason: "지명 대상", label: "★ 지명 대상" };
      return { status: "inelig", reason: "미지명", label: "" };
    }

    // 2) 본사 소재지(시·도 + 시·군·구 관내) 정밀 판정
    let localMatched = false;
    let localCheck = "";
    const locals = (row.dataset.regLocals || "").split("|").filter(Boolean);
    const rg = row.dataset.regions || "";
    const myCity = normCity(profile.city);
    if (profile.region || myCity) {
      if (locals.length) {
        const broadMatch = profile.region && locals.some((l) => !l.includes(" ") && l === profile.region);
        const cityList = locals.filter((l) => l.includes(" ") && (!profile.region || l.startsWith(profile.region + " ")));
        if (!broadMatch) {
          if (cityList.length) {
            if (myCity) {
              const cityHit = cityList.some((l) => normCity(l.split(" ").slice(1).join("")) === myCity);
              if (cityHit) localMatched = true;
              else return { status: "inelig", reason: `관내 제한: ${cityList.slice(0, 2).join(", ")}`, label: "" };
            } else {
              localCheck = cityList.slice(0, 2).join(", ");
            }
          } else if (profile.region && rg && !rg.split("|").includes(profile.region)) {
            return { status: "inelig", reason: "지역 제한", label: "" };
          } else if (!profile.region && myCity) {
            // 시·도 없이 시·군·구만 입력한 경우: 광역 제한만 있는 공고는 통과
          }
        }
      } else if (profile.region && rg && !rg.split("|").includes(profile.region)) {
        return { status: "inelig", reason: "지역 제한", label: "" };
      }
    }

    if (profile.lics.length) {
      if (rlics.length && !rlics.some((x) => profile.lics.includes(x))) return { status: "inelig", reason: "면허 없음", label: "" };
    }
    if (profile.cats.length && !row.dataset.cats.split(" ").some((c) => profile.cats.includes(c))) return { status: "none", reason: "", label: "" };
    if (profile.minAmt && (Number(row.dataset.amt) || 0) < profile.minAmt) return { status: "none", reason: "", label: "" };
    // 2026-12-01 실무 검토 반영: 확인 범위를 벗어난 조건(지명경쟁·관내 미입력·API 미제공)에 '참가 가능' 오판정 금지
    if (isNom) return { status: "check", reason: "지명 여부 확인", label: "지명 여부 확인" };
    if (localCheck) return { status: "check", reason: "관내 확인", label: `관내 확인 (${localCheck})` };
    if ((profile.region || myCity) && regUnknown) return { status: "check", reason: "지역 원문확인", label: "자격 확인 (지역 원문확인)" };
    if (profile.lics.length && row.dataset.linked === "1" && !rlics.length) {
      return { status: "check", reason: "면허 원문확인", label: "자격 확인 (면허 원문확인)" };
    }
    const hasCriteria = Boolean(profile.cats.length || profile.lics.length || profile.region || myCity || profile.minAmt);
    if (!hasCriteria) return { status: "none", reason: "", label: "" };
    const licMatched = Boolean(profile.lics.length && rlics.length);
    const baseLabel = localMatched ? (licMatched ? "면허·관내 일치" : "관내 조건 충족")
      : licMatched && profile.region ? "면허·지역 일치"
      : licMatched ? "면허 조건 일치"
      : profile.region ? "지역 조건 충족"
      : "설정 조건 일치";
    return { status: "fit", reason: "", label: isPq ? `PQ 심사 · ${baseLabel}` : baseLabel };
  };
  // '우리 회사 맞춤만': 확정 일치(fit)뿐 아니라 관심 분야·금액이 맞고 원문 확인이 필요한 공고(check: LH 등 연계기관 면허 미제공·관내/지명 확인)도 놓치지 않고 포함
  const matchesProfile = (row) => {
    const st = evalProfile(row).status;
    return st === "fit" || st === "check";
  };
  const markFitRows = (target = null) => {
    const on = hasProfile();
    const list = Array.isArray(target) ? target : (panels.bids ? getPool("bids") : $$(".list-bids .row"));
    for (const row of list) {
      const ev = on ? evalProfile(row) : { status: "none", reason: "", label: "" };
      row.classList.toggle("ineligible", ev.status === "inelig");
      let b = $(".fit-badge", row);
      if (ev.status === "fit" || ev.status === "inelig" || ev.status === "check") {
        if (!b) {
          b = document.createElement("span");
          $(".c-main", row)?.prepend(b);
        }
        b.className = ev.status === "fit"
          ? (ev.reason === "지명 대상" ? "fit-badge nom-hit" : "fit-badge")
          : `fit-badge ${ev.status}`;
        b.textContent = ev.status === "fit" ? ev.label
          : ev.status === "check" ? (ev.label || `자격 확인 (${ev.reason})`)
          : `참가 불가 (${ev.reason})`;
        b.title = ev.status === "fit"
          ? (ev.reason === "지명 대상"
            ? `우리 회사(${profile.company})가 공고 지명업체 명단에 포함되어 있습니다`
            : `설정한 우리 회사 프로필 확인 결과: ${ev.label} (세부 실적·PQ·지명 조건은 공고 원문 확인)`)
          : ev.status === "check"
          ? (ev.reason === "지명 여부 확인"
            ? "지명경쟁 공고는 발주기관 지명 업체만 참가할 수 있습니다. 회사명을 입력하거나 공고 원문에서 확인하세요"
            : ev.reason === "관내 확인"
            ? "시·군·구 관내 제한 공고입니다. 우리 회사 설정에 시·군·구를 입력하면 자동 판정됩니다"
            : "연계기관 API에서 지역·면허 제한 정보를 제공하지 않아 공고 원문에서 직접 확인해야 합니다")
          : `설정한 우리 회사 프로필과 맞지 않음: ${ev.reason}`;
      } else if (b) {
        b.remove();
      }
    }
  };
  // 낙찰 공고·계약 현황·발주 예정에서 '우리 회사'(대표사·구성원) 행 자동 강조
  const markMyCompanyRows = (target = null) => {
    const myCo = normCorp(profile.company);
    const rows = Array.isArray(target)
      ? target
      : ["awards", "radar", "pre"].filter((t) => panels[t]).flatMap((t) => getPool(t));
    for (const row of rows) {
      const corp = row.dataset.corp || "";
      const members = (row.dataset.members || "").split("|").filter(Boolean);
      const hit = myCo.length >= 2 && (matchCorpName(corp, myCo) || members.some((m) => matchCorpName(m, myCo)));
      row.classList.toggle("is-my-co", hit);
      let b = $(".my-co-badge", row);
      if (hit) {
        if (!b) {
          b = document.createElement("span");
          b.className = "my-co-badge";
          b.textContent = "★ 우리 회사";
          $(".c-main", row)?.prepend(b);
        }
      } else if (b) {
        b.remove();
      }
    }
  };

  function matches(row, tab, ignoreCat, ignoreCal = false, ignoreKind = false) {
    const cats = selectedCats();
    if (!ignoreCat && cats.length && !row.dataset.cats.split(" ").some((c) => cats.includes(c))) return false;
    if (!ignoreCat && state.sub !== "all" && !(row.dataset.subs || "").split(" ").includes(state.sub)) return false;
    if (tab === "bids") {
      if (!state.closed && !state.past && row.dataset.closed === "1") return false;
      if (state.past) {   // 지난 공고: 공고일로 거른다(진행 중 공고도 같은 기준)
        const d = row.dataset.ntce || "";
        if (state.past === "custom") {
          if (state.from && d < state.from) return false;
          if (state.to && d > state.to) return false;
        } else if (d < cutoffOf(state.past)) return false;
      }
      if (my.hidePass && my.items[row.dataset.key]?.s === "pass") return false;
      if (profile.hideInelig && hasProfile() && evalProfile(row).status === "inelig") return false;
      if (state.fit === "1" && hasProfile() && !matchesProfile(row)) return false;
      const qfs = selectedQfs();
      if (qfs.length) {
        if (qfs.includes("soon")) {
          const lvl = $(".dday", row)?.dataset.lvl || "";
          if (row.dataset.closed === "1" || (lvl !== "critical" && lvl !== "serious")) return false;
        }
        if (qfs.includes("new")) {
          const baseDay = panels.bids?.dataset.baseDay || "";
          if (!baseDay || row.dataset.ntce !== baseDay) return false;
        }
        if (qfs.includes("min1e8") && (Number(row.dataset.amt) || 0) < 100000000) return false;
        if (qfs.includes("joint") && row.dataset.joint !== "1") return false;
        if (qfs.includes("nation") && (row.dataset.regions || row.dataset.regOk === "0")) return false;
        if (qfs.includes("linked") && row.dataset.linked !== "1") return false;
      }
      if (state.view === "cal" && !ignoreCal) {   // 마감 달력: 보이는 달(날짜를 고르면 그날) 마감만
        const d = (row.dataset.clse || "").slice(0, 10);
        if (!d || (state.day ? d !== state.day : d.slice(0, 7) !== calMonth)) return false;
      }
      if (state.region === "other") {
        if (row.dataset.regions || row.dataset.regOk === "0") return false; // 확인된 전국 공고만 (API 미제공 제외)
      } else if (state.region !== "all") {
        const rg = row.dataset.regions;
        if (rg && !rg.split("|").includes(state.region)) return false; // 빈 값 = 전국 또는 원문확인(배지로 구분)
      }
    } else {
      if (!ignoreKind && state.kind !== "all" && row.dataset.kind !== state.kind) return false;
      const p = effPeriod(tab);
      if (p === "custom") {
        if (state.from && row.dataset.date < state.from) return false;
        if (state.to && row.dataset.date > state.to) return false;
      } else if (tab === "pre") {
        if (p !== "all") {
          const until = ymd(new Date(now.getTime() + Number(p) * DAY));
          if (row.dataset.date < cutoffOf(31) || row.dataset.date > until) return false;
        }
      } else if (row.dataset.date < cutoffOf(p)) return false;
      if (state.region === "other" ? row.dataset.region !== "" : state.region !== "all" && row.dataset.region !== state.region) return false;
    }
    const q = norm(state.q);
    return !q || row.dataset.text.includes(q);
  }

  // 상단 KPI 요약 카드('진행 중 공고'·'마감 임박')와 '입찰 공고' 탭 숫자를 현재 시각 마감 기준으로 실시간 동기화
  function syncBidKpis() {
    if (!panels.bids) return;
    // bids/more.html 백그라운드 로딩 전에는 서버 초기 건수를 유지해 숫자 깜빡임을 막는다
    const bidsList = $(".list", panels.bids);
    if (bidsList?.dataset.moreSrc && !monthState.bids?.moreLoaded) return;
    const bidPool = getPool("bids");
    let soonN = 0;
    let openActive = 0;
    for (const r of bidPool) {
      if (r.dataset.closed === "1") continue;
      if (my.hidePass && my.items[r.dataset.key]?.s === "pass") continue;
      openActive += 1;
      const lvl = $(".dday", r)?.dataset.lvl || "";
      if (lvl === "critical" || lvl === "serious") soonN += 1;
    }
    const kpiOpen = $('[data-kpi-val="open"]');
    const kpiSoon = $('[data-kpi-val="soon"]');
    if (kpiOpen) kpiOpen.textContent = openActive.toLocaleString("ko-KR");
    if (kpiSoon) kpiSoon.textContent = soonN.toLocaleString("ko-KR");
    const tabN = $("#tab-bids .n");
    if (tabN) tabN.textContent = openActive.toLocaleString("ko-KR");
  }

  function apply() {
    syncBidKpis();
    for (const [tab, panel] of Object.entries(panels)) {
      const on = tab === state.tab;
      panel.hidden = !on;
      const btn = $(`[data-tab="${tab}"]`);
      btn.setAttribute("aria-selected", String(on));
      btn.tabIndex = on ? 0 : -1;
      if (!on) continue;
      // 탭 줄이 옆으로 밀리는 좁은 화면: 고른 탭이 보이게 + 스크롤 힌트 갱신
      const bar = btn.parentElement, br = btn.getBoundingClientRect(), tr = bar.getBoundingClientRect();
      if (br.right > tr.right || br.left < tr.left) bar.scrollLeft += br.left - tr.left - 8;
      syncScrollFade(bar);
      if (tab === "my") { renderMine(); continue; }

      document.body.classList.toggle("show-closed", Boolean(state.closed || state.past));   // 지난 공고를 고르면 마감 줄도 보이게
      const list = $(".list", panel);
      const rows = getPool(tab);
      // 마감 달력을 처음 열었을 때 현재 달에 진행 공고가 0건이면 마감일이 있는 가장 가까운 달로 자동 이동
      if (tab === "bids" && state.view === "cal" && !state.day && !calUserMoved) {
        const days = [];
        for (const r of rows) {
          if (!matches(r, "bids", false, true)) continue;
          const d = (r.dataset.clse || "").slice(0, 10);
          if (d) days.push(d);
        }
        if (days.length && !days.some((d) => d.slice(0, 7) === calMonth)) {
          const today = ymd(now);
          const upcoming = days.filter((d) => d >= today).sort();
          calMonth = (upcoming[0] || days.sort().pop()).slice(0, 7);
        }
      }
      const cap = limit;
      const matched = [];
      // 단일 패스 집계: 3만 건+ 메모리 배열에서 분야 16개·구분 칩 건수를 한 번에 계산
      const catCounts = { all: 0 };
      const kindCounts = { all: 0 };
      const hasKindChips = $$("[data-kind-chip]", panel).length > 0;
      const activeCats = selectedCats();
      for (const r of rows) {
        if (matches(r, tab, false)) matched.push(r);
        // 분야 칩 건수 (다른 조건은 그대로 두고 분류만 바꿨을 때)
        if (matches(r, tab, true, true)) {
          catCounts.all += 1;
          for (const c of (r.dataset.cats || "").split(" ")) {
            if (c) catCounts[c] = (catCounts[c] || 0) + 1;
          }
        }
        // 발주 예정/낙찰 공고 구분 칩 건수
        if (hasKindChips && matches(r, tab, false, true, true)) {
          kindCounts.all += 1;
          const kd = r.dataset.kind;
          if (kd) kindCounts[kd] = (kindCounts[kd] || 0) + 1;
        }
      }
      const shown = matched.length;
      const visible = sortRows(matched).slice(0, cap);
      renderList(list, visible);
      for (const chip of $$(".chips .chip", panel)) {
        const cat = chip.dataset.cat;
        $(".n", chip).textContent = (catCounts[cat] || 0).toLocaleString("ko-KR");
        chip.setAttribute("aria-pressed", String(cat === "all" ? activeCats.length === 0 : activeCats.includes(cat)));
      }
      for (const chip of $$("[data-kind-chip]", panel)) {
        const kd = chip.dataset.kindChip;
        $(".n", chip).textContent = (kindCounts[kd] || 0).toLocaleString("ko-KR");
        chip.setAttribute("aria-pressed", String(kd === state.kind));
      }
      // 빠른 조건 칩 및 우리 회사 맞춤 토글 상태
      if (tab === "bids") {
        const qfs = selectedQfs();
        for (const b of $$("[data-qfilter]", panel)) b.setAttribute("aria-pressed", String(qfs.includes(b.dataset.qfilter)));
        const fitBtn = $("[data-fit-toggle]", panel);
        if (fitBtn) {
          fitBtn.hidden = !hasProfile();
          fitBtn.setAttribute("aria-pressed", String(state.fit === "1"));
        }
        // #bids?fit=1 링크로 처음 들어왔는데 설정이 없으면 이유를 알리고 설정 패널을 자동으로 열어 준다 (2026-12-01)
        const fitEmpty = $("[data-fit-empty]", panel);
        const needPrompt = state.fit === "1" && !hasProfile();
        if (fitEmpty) fitEmpty.hidden = !needPrompt;
        if (needPrompt && profPanel && profPanel.hidden) {
          profPanel.hidden = false;
          profOpen?.setAttribute("aria-expanded", "true");
          syncProfileForm();
          loadCompanyDb();
        }
      }
      $("[data-count]", panel).textContent = shown.toLocaleString("ko-KR");
      const resetBtn = $("[data-reset-filters]", panel);
      if (resetBtn) {
        const hasFilter = state.cat !== "all" || state.region !== "all" || state.sub !== "all"
          || Boolean(state.q || state.qf || state.fit || state.past || state.day);
        resetBtn.hidden = !hasFilter;
      }
      list.hidden = shown === 0;
      $(".empty", panel).hidden = shown !== 0;
      const more = $("[data-more]", panel);
      if (more) {
        more.hidden = shown <= cap;
        more.textContent = `더 보기 (남은 ${(shown - cap).toLocaleString("ko-KR")}건)`;
      }

      if (tab === "bids") renderCal(panel, rows);
      for (const r of $$("[data-range]", panel)) r.hidden = (tab === "bids" ? state.past : effPeriod(tab)) !== "custom";
      const pastAll = $("[data-past-all]", panel);
      if (pastAll) pastAll.hidden = Boolean(state.past);

      // 모바일 분야 접기 토글 버튼 문구 동기화
      const catToggle = $("[data-cats-toggle]", panel);
      if (catToggle) {
        const opened = $(".chips", panel)?.classList.contains("open");
        const labels = activeCats.map((k) => {
          const c = $(`.chips .chip[data-cat="${k}"]`, panel);
          return c ? c.textContent.replace(/\s*\d+\s*$/, "").trim() : k;
        });
        const totalCats = $$(".chips .chip[data-cat]:not([data-cat='all'])", panel).length;
        const summary = !labels.length ? `전체 · ${totalCats}개`
          : labels.length === 1 ? labels[0]
          : `${labels[0]} 외 ${labels.length - 1}개`;
        catToggle.textContent = `분야 선택 (${summary}) ${opened ? "▴" : "▾"}`;
      }
      // 세부 분류: 고른 분류(들)의 묶음만 보이기
      for (const og of $$('select[data-filter="sub"] optgroup', panel)) og.hidden = activeCats.length > 0 && !activeCats.includes(og.dataset.cat);
      for (const el of $$("[data-filter]", panel)) {
        const k = el.dataset.filter;
        const val = k === "period" ? effPeriod(tab) : state[k];
        if (el.type === "checkbox") el.checked = Boolean(val);
        else if (el.value !== val) el.value = val;
      }
    }
    // 상단 KPI 요약 카드의 선택 상태(aria-pressed) 동기화
    const qfsNow = selectedQfs();
    for (const kpi of $$("[data-kpi]")) {
      const k = kpi.dataset.kpi;
      let pressed = false;
      if (k === "open") pressed = state.tab === "bids" && state.cat === "all" && !state.past && !state.qf && !state.fit && !state.q && state.region === "all";
      else if (k === "soon") pressed = state.tab === "bids" && qfsNow.includes("soon");
      else if (k === "new") pressed = state.tab === "bids" && qfsNow.includes("new");
      else if (k === "eia1_deals") pressed = (state.tab === "radar" || state.tab === "awards") && state.cat === "eia1" && state.period === "custom" && state.from === (kpi.dataset.weekFrom || "");
      kpi.setAttribute("aria-pressed", String(pressed));
    }
    syncPrefs();
    writeHash();
  }

  // 필터가 바뀔 때마다: 필요한 지난 달 자료를 먼저 불러온 뒤 적용
  function update({ keepLimit = false } = {}) {
    if (!keepLimit) limit = PAGE;
    apply();
    if (state.tab !== "bids" && state.tab !== "my") loadMonths(state.tab, sinceOf()).then(apply);
    if (state.tab === "bids" && state.past) loadMonths("bids", pastSince()).then(apply);
  }

  // 4-1) 마감 달력 (2026-11-30): 지금 조건(분류·지역·세부·검색·패스 숨기기)에 맞는 공고를 마감일별로 센다
  function renderCal(panel, rows) {
    const box = $("[data-cal]", panel);
    if (!box) return;
    box.hidden = state.view !== "cal";
    for (const b of $$("[data-view]", panel)) b.setAttribute("aria-pressed", String(b.dataset.view === state.view));
    if (box.hidden) return;
    const count = {}, mine = {}, dayCats = {};
    for (const r of rows) {
      if (!matches(r, "bids", false, true)) continue;
      const d = (r.dataset.clse || "").slice(0, 10);
      if (!d) continue;
      count[d] = (count[d] || 0) + 1;
      if (my.items[r.dataset.key]) mine[d] = true;
      const c0 = (r.dataset.cats || "").split(" ").find(Boolean) || "";
      if (c0) (dayCats[d] ??= []).push(c0);
    }
    const [y, m] = calMonth.split("-").map(Number);
    $("[data-cal-title]", box).textContent = `${y}년 ${m}월`;
    const today = ymd(now);
    const grid = $("[data-cal-grid]", box);
    grid.textContent = "";
    for (const w of "일월화수목금토") grid.append(el("span", "cal-wd", w));
    for (let i = new Date(y, m - 1, 1).getDay(); i > 0; i--) grid.append(el("span", "cal-blank"));
    let total = 0;
    for (let d = 1, last = new Date(y, m, 0).getDate(); d <= last; d++) {
      const key = `${calMonth}-${String(d).padStart(2, "0")}`;
      const n = count[key] || 0;
      total += n;
      const b = el("button", "cal-day");
      b.type = "button";
      b.dataset.day = key;
      b.classList.toggle("today", key === today);
      b.classList.toggle("past", key < today);
      b.disabled = !n;
      b.setAttribute("aria-pressed", String(key === state.day));
      b.setAttribute("aria-label", `${m}월 ${d}일 마감 ${n}건${mine[key] ? ", 내 공고 있음" : ""}`);
      b.append(el("span", "d", String(d)));
      if (n) {
        b.append(el("span", "n", `${n}건`));
        const cats = dayCats[key] || [];
        if (cats.length) {
          const dots = el("span", "cal-dots");
          for (const c of cats.slice(0, 6)) {
            const dot = el("i", "dot");
            dot.dataset.cat = c;
            dots.append(dot);
          }
          if (cats.length > 6) dots.append(el("span", "more-d", `+${cats.length - 6}`));
          b.append(dots);
        }
      }
      if (mine[key]) b.append(el("span", "star", "★"));
      grid.append(b);
    }
    $("[data-cal-sum]", box).textContent = state.day
      ? `${Number(state.day.slice(5, 7))}월 ${Number(state.day.slice(8))}일 마감 ${count[state.day] || 0}건 — 같은 날을 다시 누르면 이 달 전체`
      : `${m}월 마감 ${total}건 — 날짜를 누르면 그날 마감만 아래에 보입니다`;
  }

  // 5) 내 공고 관리 — 이 브라우저(localStorage)에만 저장. 서버로 보내지 않는다.
  //    { items: { "p/R26BK…": { s: 상태, m: 메모, t: 공고명, i: 기관, d: 마감(ISO), a: 담은 때, u: 고친 때 } },
  //      prefs: { cat, region, sub } | null, hidePass: true }
  const MY_KEY = "radar:my:v1";
  const ST = { plan: "참가예정", review: "검토중", done: "투찰완료", pass: "패스" };
  const ORDER = ["plan", "review", "done", "pass"];
  const PREF_KEYS = ["cat", "region", "sub"];
  const KEY_RE = /^[pc]\/[0-9A-Za-z_-]{3,60}$/;
  let my = { items: {}, prefs: null, hidePass: true };
  let storeOK = true;

  function myLoad() {
    let raw = null;
    try { raw = localStorage.getItem(MY_KEY); } catch (e) { storeOK = false; }
    let d = null;
    try { d = JSON.parse(raw || "null"); } catch (e) { d = null; }
    my = { items: {}, prefs: null, hidePass: true };
    if (d && typeof d === "object") {
      my.items = cleanItems(d.items);
      if (d.prefs && typeof d.prefs === "object") my.prefs = d.prefs;
      if (typeof d.hidePass === "boolean") my.hidePass = d.hidePass;
    }
  }
  function mySave() {
    try { localStorage.setItem(MY_KEY, JSON.stringify({ v: 1, ...my })); return true; }
    catch (e) { storeOK = false; return false; }
  }
  // 백업 파일·저장소에서 읽은 값은 모양을 확인하고 길이를 자른다 (화면에는 textContent 로만 넣는다)
  function cleanItems(items) {
    const out = {};
    if (!items || typeof items !== "object") return out;
    for (const [k, it] of Object.entries(items)) {
      if (!KEY_RE.test(k) || !it || typeof it !== "object" || !ST[it.s]) continue;
      const d = typeof it.d === "string" && !Number.isNaN(new Date(it.d).getTime()) ? it.d.slice(0, 30) : "";
      out[k] = { s: it.s, m: String(it.m ?? "").slice(0, 200), t: String(it.t ?? "").slice(0, 300),
                 i: String(it.i ?? "").slice(0, 100), d, a: Number(it.a) || 0, u: Number(it.u) || 0 };
    }
    return out;
  }
  function setMine(key, patch) {
    if (patch === null) delete my.items[key];
    else my.items[key] = { s: "review", m: "", t: "", i: "", d: "", a: Date.now(), ...(my.items[key] || {}), ...patch, u: Date.now() };
    mySave();
    refreshMine();
  }
  const ddayOf = (iso) => {
    const t = new Date(iso);
    if (!iso || Number.isNaN(t.getTime())) return { text: "", lvl: "" };
    if (t < now) return { text: "마감", lvl: "closed" };
    const n = Math.round((startOfDay(t) - startOfDay(now)) / DAY);
    return { text: n === 0 ? "D-DAY" : `D-${n}`, lvl: n <= 1 ? "critical" : n <= 3 ? "serious" : "" };
  };
  const WEEK = "일월화수목금토";
  const fmtDay = (iso) => {
    const t = new Date(iso);
    if (!iso || Number.isNaN(t.getTime())) return "";
    const hm = t.getHours() || t.getMinutes() ? ` ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}` : "";
    return `${t.getMonth() + 1}/${t.getDate()}(${WEEK[t.getDay()]})${hm}`;
  };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  // 보드 목록 행에 상태 표시 (☆/★, 상태 뱃지) — 메모리 풀·지난 달 조각을 포함해 갱신
  function markRows(target = null) {
    let rows;
    if (Array.isArray(target)) rows = target;
    else if (target) rows = $$(".list .row[data-key]", target);
    else if (Object.keys(panels).length) rows = Object.keys(panels).filter((t) => t !== "my").flatMap((t) => getPool(t));
    else rows = $$(".list .row[data-key]");
    for (const row of rows) {
      if (!row.dataset.key || row.closest?.("[data-mine-list]")) continue;
      const it = my.items[row.dataset.key];
      if (it) row.dataset.mine = it.s; else delete row.dataset.mine;
      let badge = $(".mine-badge", row);
      if (it && !badge) { badge = el("span", "mine-badge"); $(".c-main", row)?.prepend(badge); }
      if (badge) { if (it) { badge.textContent = ST[it.s]; badge.dataset.st = it.s; } else badge.remove(); }
      const btn = $("[data-mine-toggle]", row);
      if (btn) {
        btn.textContent = it ? "★" : "☆";
        btn.setAttribute("aria-pressed", String(Boolean(it)));
        const label = it ? `내 공고에서 빼기 (지금: ${ST[it.s]})` : "내 공고에 담기(검토중)";
        btn.title = label;
        btn.setAttribute("aria-label", label);
      }
    }
  }

  // 내 공고 탭: 목록 / 주간 마감 일정표
  let mineView = "list";
  function renderMine() {
    const panel = panels.my;
    if (!panel) return;
    const list = $("[data-mine-list]", panel);
    const tl = $("[data-mine-timeline]", panel);
    for (const b of $$("[data-mine-view]", panel)) b.setAttribute("aria-pressed", String(b.dataset.mineView === mineView));
    for (const n of $$(".row, .group", list)) n.remove();
    const f = $("[data-mine-filter]", panel).value;
    const due = (it) => { const t = new Date(it.d).getTime(); return Number.isNaN(t) ? Infinity : t; };
    const rows = Object.entries(my.items).filter(([, it]) => f === "all" || it.s === f)
      .sort(([, a], [, b]) => ORDER.indexOf(a.s) - ORDER.indexOf(b.s) || due(a) - due(b) || a.a - b.a);
    let last = null;
    for (const [key, it] of rows) {
      if (f === "all" && it.s !== last) {
        const n = rows.filter(([, x]) => x.s === it.s).length;
        const g = el("li", "group", `${ST[it.s]} ${n}`);
        g.dataset.st = it.s;
        list.append(g);
        last = it.s;
      }
      const li = el("li", "row");
      li.dataset.key = key;
      li.dataset.st = it.s;
      const st = el("div", "c-st");
      st.append(Object.assign(el("span", "mst", ST[it.s]), { title: "상태" }));
      st.firstChild.dataset.st = it.s;
      const main = el("div", "c-main");
      const a = el("a", "title", it.t || key);
      a.href = `${key}/`;
      main.append(a);
      if (it.i) { const meta = el("div", "meta"); meta.append(el("span", null, it.i)); main.append(meta); }
      const memo = el("input", "memo");
      Object.assign(memo, { type: "text", maxLength: 200, value: it.m || "", placeholder: "한 줄 메모" });
      memo.setAttribute("aria-label", `메모: ${it.t || key}`);
      memo.addEventListener("change", () => setMine(key, { m: memo.value.trim() }));
      main.append(memo);
      const ctl = el("div", "c-ctl");
      const sel = el("select");
      sel.setAttribute("aria-label", `상태 바꾸기: ${it.t || key}`);
      for (const s of ORDER) sel.append(Object.assign(el("option", null, ST[s]), { value: s, selected: s === it.s }));
      sel.append(Object.assign(el("option", null, "빼기"), { value: "" }));
      sel.addEventListener("change", () => {
        if (sel.value) setMine(key, { s: sel.value });
        else if (!it.m || confirm("내 공고에서 뺄까요? 메모도 함께 지워집니다.")) setMine(key, null);
        else sel.value = it.s;
      });
      ctl.append(sel);
      const dd = el("div", "c-due");
      const d = ddayOf(it.d);
      if (d.text) { const s = el("span", "dday", d.text); s.dataset.lvl = d.lvl; dd.append(s); }
      dd.append(el("span", "when", fmtDay(it.d)));
      li.append(st, main, ctl, dd);
      list.append(li);
    }
    if (tl) {
      tl.textContent = "";
      if (mineView === "timeline" && rows.length) {
        const active = rows.filter(([, it]) => f !== "all" || it.s !== "pass").sort(([, a], [, b]) => due(a) - due(b));
        const buckets = [
          ["이번 주 (7일 이내)", []],
          ["다음 주 (8~14일)", []],
          ["2주 이후", []],
          ["마감 지남", []],
          ["마감일 미정", []],
        ];
        const todayMs = startOfDay(now);
        for (const pair of active) {
          const t = new Date(pair[1].d);
          if (!pair[1].d || Number.isNaN(t.getTime())) buckets[4][1].push(pair);
          else if (t < now) buckets[3][1].push(pair);
          else {
            const diff = Math.round((startOfDay(t) - todayMs) / DAY);
            if (diff <= 7) buckets[0][1].push(pair);
            else if (diff <= 14) buckets[1][1].push(pair);
            else buckets[2][1].push(pair);
          }
        }
        for (const [title, items] of buckets) {
          if (!items.length) continue;
          const sec = el("div", "mt-group");
          sec.append(el("h3", "mt-head", `${title} · ${items.length}건`));
          const ul = el("ul", "mt-list");
          for (const [key, it] of items) {
            const li = el("li", "mt-item");
            const d = ddayOf(it.d);
            if (d.lvl === "critical") li.classList.add("urgent");
            const left = el("div", "mt-when");
            if (d.text) { const s = el("span", "dday", d.text); s.dataset.lvl = d.lvl; left.append(s); }
            left.append(el("span", "when", fmtDay(it.d) || "일정 미정"));
            const right = el("div", "mt-body");
            const badge = el("span", "mst", ST[it.s]);
            badge.dataset.st = it.s;
            const a = el("a", "title", it.t || key);
            a.href = `${key}/`;
            right.append(badge, " ", a);
            if (it.i || it.m) right.append(el("div", "meta", [it.i, it.m].filter(Boolean).join(" · ")));
            li.append(left, right);
            ul.append(li);
          }
          sec.append(ul);
          tl.append(sec);
        }
      }
      tl.hidden = mineView !== "timeline" || rows.length === 0;
    }
    $("[data-count]", panel).textContent = rows.length.toLocaleString("ko-KR");
    list.hidden = rows.length === 0 || mineView === "timeline";
    const empty = $(".empty", panel);
    empty.hidden = rows.length !== 0;
    if (!storeOK) empty.textContent = "이 브라우저에서는 저장소를 쓸 수 없어 내 공고를 저장하지 못합니다(사생활 보호 모드 등).";
    else if (f !== "all" && Object.keys(my.items).length) empty.textContent = `'${ST[f]}' 상태인 공고가 없습니다.`;
  }

  // 공고 상세의 '내 공고' 칸
  const mineBox = $("[data-mine]");
  function syncDetail() {
    if (!mineBox) return;
    const it = my.items[mineBox.dataset.key];
    for (const b of $$("[data-status]", mineBox)) {
      if (b.dataset.status) b.setAttribute("aria-pressed", String(it?.s === b.dataset.status));
      else b.hidden = !it;
    }
    const memo = $("[data-memo]", mineBox);
    if (document.activeElement !== memo) memo.value = it?.m || "";
  }
  if (mineBox) {
    const key = mineBox.dataset.key;
    const info = () => ({ t: mineBox.dataset.title, i: mineBox.dataset.instt, d: mineBox.dataset.due });
    for (const b of $$("[data-status]", mineBox)) {
      b.addEventListener("click", () => {
        const it = my.items[key];
        if (b.dataset.status) setMine(key, { ...info(), s: b.dataset.status });
        else if (it && (!it.m || confirm("내 공고에서 뺄까요? 메모도 함께 지워집니다."))) setMine(key, null);
      });
    }
    const memo = $("[data-memo]", mineBox);
    let mt;
    memo.addEventListener("input", () => {
      clearTimeout(mt);
      mt = setTimeout(() => {
        const v = memo.value.trim();
        if (my.items[key]) setMine(key, { m: v });
        else if (v) setMine(key, { ...info(), s: "review", m: v });   // 메모부터 쓰면 '검토중'으로 담는다
      }, 400);
    });
    window.addEventListener("radar:save-memo", (e) => {
      const line = (e.detail?.line || "").trim();
      if (!line) return;
      const cur = my.items[key];
      const prev = (cur?.m || "").replace(/\[투찰가 [^\]]*\]/g, "").trim();
      const next = (prev ? `${prev} ${line}` : line).slice(0, 200);
      setMine(key, { ...info(), s: cur?.s || "review", m: next });
      syncDetail();
    });
  }

  // 기본 조건(분류·지역·세부): 주소에 # 가 없을 때 쓴다
  const prefsSave = $("[data-prefs-save]");
  const prefsClear = $("[data-prefs-clear]");
  const hidePass = $("[data-hide-pass]");
  function syncPrefs() {
    if (!prefsSave) return;
    const base = my.prefs || defaults;
    prefsSave.hidden = !storeOK || PREF_KEYS.every((k) => (base[k] ?? defaults[k]) === state[k]);
    prefsClear.hidden = !storeOK || !my.prefs;
    if (hidePass) {
      hidePass.checked = my.hidePass;
      hidePass.closest("label").hidden = !Object.values(my.items).some((it) => it.s === "pass");
    }
  }
  prefsSave?.addEventListener("click", () => {
    my.prefs = Object.fromEntries(PREF_KEYS.map((k) => [k, state[k]]));
    mySave();
    syncPrefs();
    prefsClear.hidden = false;
    prefsClear.textContent = "기본 조건 저장됨 · 해제";
    setTimeout(() => { prefsClear.textContent = "기본 조건 해제"; }, 2500);
  });
  prefsClear?.addEventListener("click", () => { my.prefs = null; mySave(); syncPrefs(); });
  hidePass?.addEventListener("change", () => { my.hidePass = hidePass.checked; mySave(); apply(); });

  // 백업: 파일로 받기 / 불러오기(같은 공고는 나중에 고친 쪽을 남김)
  const say = (t) => { const m = $("[data-mine-msg]"); if (m) { m.textContent = t; setTimeout(() => { if (m.textContent === t) m.textContent = ""; }, 5000); } };
  $("[data-mine-export]")?.addEventListener("click", () => {
    const n = Object.keys(my.items).length;
    if (!n) { say("받을 내 공고가 없습니다."); return; }
    const blob = new Blob([JSON.stringify({ app: "bid-radar-my", v: 1, exported: new Date().toISOString(), items: my.items, prefs: my.prefs }, null, 1)],
                          { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `내공고-${ymd(new Date())}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    say(`${n}건을 파일로 받았습니다.`);
  });
  // 내보내기 (6단계): 마감 일정 캘린더(.ics, 하루 전 알림) · 엑셀(CSV, 한글이 깨지지 않게 BOM)
  const saveFile = (text, name, type) => {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const pageUrl = (key) => new URL(`${key}/`, location.href.replace(/[#?].*$/, "").replace(/[^/]*$/, "")).href;
  const myRows = () => Object.entries(my.items)
    .sort(([, a], [, b]) => ORDER.indexOf(a.s) - ORDER.indexOf(b.s) || (a.d || "~").localeCompare(b.d || "~"));
  $("[data-mine-ics]")?.addEventListener("click", () => {
    const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/[;,]/g, (c) => "\\" + c).replace(/\r?\n/g, "\\n");
    const stamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const enc = new TextEncoder();
    const fold = (line) => {   // 긴 줄 접기(RFC 5545: 75바이트 — 한글은 글자당 3바이트라 바이트로 센다)
      let out = "", cur = "", n = 0;
      for (const ch of line) {
        const b = enc.encode(ch).length;
        if (n + b > 73) { out += cur + "\r\n "; cur = ""; n = 1; }
        cur += ch;
        n += b;
      }
      return out + cur;
    };
    const ev = [];
    for (const [key, it] of myRows()) {
      const due = new Date(it.d || "");
      if (it.s === "pass" || Number.isNaN(due.getTime())) continue;
      const end = new Date(due.getTime() + 30 * 60000);
      ev.push(["BEGIN:VEVENT", `UID:${key.replace(/\W/g, "-")}@bid-radar`, `DTSTAMP:${stamp(new Date())}`,
        `DTSTART:${stamp(due)}`, `DTEND:${stamp(end)}`, fold(`SUMMARY:[마감] ${esc(it.t)} (${ST[it.s] || ""})`),
        fold(`DESCRIPTION:${esc([it.i, it.m, pageUrl(key)].filter(Boolean).join("\n"))}`), fold(`URL:${pageUrl(key)}`),
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:입찰 마감 하루 전", "TRIGGER:-P1D", "END:VALARM", "END:VEVENT"].join("\r\n"));
    }
    if (!ev.length) { say("마감일이 있는 내 공고가 없습니다(패스는 빼고 넣습니다)."); return; }
    const cal = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//bid-radar//my//KO", "CALSCALE:GREGORIAN",
      "X-WR-CALNAME:내 공고 마감", ...ev, "END:VCALENDAR"].join("\r\n") + "\r\n";
    saveFile(cal, `내공고-마감-${ymd(new Date())}.ics`, "text/calendar");
    say(`마감 일정 ${ev.length}건을 캘린더 파일로 받았습니다. 캘린더 앱에서 열거나 가져오세요.`);
  });
  $("[data-mine-csv]")?.addEventListener("click", () => {
    const rows = myRows();
    if (!rows.length) { say("받을 내 공고가 없습니다."); return; }
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["상태", "사업명", "발주기관", "마감", "메모", "주소"].map(cell).join(",")];
    for (const [key, it] of rows) {
      const due = new Date(it.d || "");
      lines.push([ST[it.s] || "", it.t, it.i, Number.isNaN(due.getTime()) ? "" : `${ymd(due)} ${String(due.getHours()).padStart(2, "0")}:${String(due.getMinutes()).padStart(2, "0")}`,
        it.m, pageUrl(key)].map(cell).join(","));
    }
    saveFile("\ufeff" + lines.join("\r\n") + "\r\n", `내공고-${ymd(new Date())}.csv`, "text/csv;charset=utf-8");
    say(`${rows.length}건을 엑셀 파일(CSV)로 받았습니다.`);
  });
  $("[data-mine-import]")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error("too big");
      const d = JSON.parse(await file.text());
      const got = cleanItems(d?.items);
      let added = 0;
      for (const [k, it] of Object.entries(got)) {
        if (!my.items[k] || (my.items[k].u || 0) < it.u) { my.items[k] = it; added += 1; }
      }
      if (!my.prefs && d?.prefs && typeof d.prefs === "object") my.prefs = d.prefs;
      mySave();
      refreshMine();
      say(Object.keys(got).length ? `${added}건을 불러왔습니다(파일 ${Object.keys(got).length}건).` : "불러올 공고가 없는 파일입니다.");
    } catch (err) {
      say("백업 파일을 읽지 못했습니다. '백업 받기'로 만든 파일인지 확인해 주세요.");
    }
  });
  $("[data-mine-import-btn]")?.addEventListener("click", () => $("[data-mine-import]")?.click());
  $("[data-mine-filter]")?.addEventListener("change", renderMine);

  function refreshMine() {
    markRows();
    syncDetail();
    for (const c of $$("[data-mine-count]")) c.textContent = Object.keys(my.items).length;
    if (Object.keys(panels).length) apply();
  }

  // 다른 창에서 고치면 여기에도
  window.addEventListener("storage", (e) => { if (e.key === MY_KEY) { myLoad(); refreshMine(); } });

  myLoad();
  try { localStorage.setItem("radar:probe", "1"); localStorage.removeItem("radar:probe"); } catch (e) { storeOK = false; }
  document.documentElement.classList.toggle("no-store", !storeOK);
  markRows();
  syncDetail();
  for (const c of $$("[data-mine-count]")) c.textContent = Object.keys(my.items).length;
  // 상세 페이지를 다시 열면 공고명·마감을 최신으로 (정정공고로 바뀌었을 수 있음)
  if (mineBox && my.items[mineBox.dataset.key]) {
    const it = my.items[mineBox.dataset.key];
    Object.assign(it, { t: mineBox.dataset.title || it.t, i: mineBox.dataset.instt || it.i, d: mineBox.dataset.due || it.d });
    mySave();
  }

  // 목록의 ☆: 담기(검토중) / 빼기
  document.addEventListener("click", (e) => {
    const btn = e.target.closest?.("[data-mine-toggle]");
    if (!btn) return;
    const row = btn.closest(".row");
    const key = row?.dataset.key;
    if (!key) return;
    const it = my.items[key];
    if (it) {
      if ((it.m || it.s !== "review") && !confirm(`내 공고에서 뺄까요? (지금: ${ST[it.s]}${it.m ? ", 메모 있음" : ""})`)) return;
      setMine(key, null);
    } else {
      setMine(key, { s: "review", t: $(".title", row)?.textContent.trim() || "", i: row.dataset.instt || "", d: row.dataset.clse || "" });
      track("add_to_mine");
    }
  });

  // 4) 이벤트
  for (const btn of $$("[data-tab]")) {
    // 탭을 바꿔도 고른 분류(1종 등)와 지역은 유지하고 나머지 조건만 초기화
    btn.addEventListener("click", () => {
      const { cat, region } = state;
      state.tab = btn.dataset.tab;
      Object.assign(state, defaults, { cat, region });
      update();
      track("select_tab", { tab: btn.dataset.tab });
    });
    btn.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const tabs = $$("[data-tab]");
      const next = tabs[(tabs.indexOf(btn) + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      next.click();
    });
  }
  for (const chip of $$("[data-panel] .chips .chip")) {   // 보드의 분류 칩만 (계산기 버튼 등은 제외)
    chip.addEventListener("click", () => {
      const clicked = chip.dataset.cat;
      if (clicked === "all") {
        state.cat = "all";
      } else {
        const set = new Set(selectedCats());
        if (set.has(clicked)) set.delete(clicked);   // 이미 선택된 분야를 한 번 더 누르면 해제
        else set.add(clicked);                        // 다른 분야를 누르면 누적 선택
        state.cat = set.size ? [...set].join(",") : "all";
      }
      const cats = selectedCats();
      if (state.sub !== "all" && cats.length && !cats.includes(state.sub.split(":")[0])) state.sub = "all";   // 해제된 분류의 세부는 풀기
      update();
      track("filter_category", { category: state.cat });
    });
  }
  let timer, searchTimer;
  for (const el of $$("[data-filter]")) {
    const k = el.dataset.filter;
    if (el.type === "checkbox") el.addEventListener("change", () => { state[k] = el.checked ? "1" : ""; update(); });
    else if (el.type === "search") el.addEventListener("input", () => {
      clearTimeout(timer); timer = setTimeout(() => { state[k] = el.value; update(); }, 150);
      // 검색어 통계: 입력을 멈추고 1.5초 뒤 한 번, 2글자 이상만, 40자까지
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { const q = el.value.trim(); if (q.length >= 2) track("search", { search_term: q.slice(0, 40) }); }, 1500);
    });
    else el.addEventListener("change", () => {
      state[k] = el.value;
      if (k === "sub" && el.value !== "all") {
        const sc = el.value.split(":")[0];
        if (!selectedCats().includes(sc)) state.cat = sc;   // 세부를 고르면 해당 분류가 선택돼 있게 맞춘다
      }
      // 기간 선택: '직접 선택'이면 기본 최근 1년을 채우고, 다른 옵션으로 돌아오면 from·to 잔류값을 비운다
      if (k === "period" || k === "past") {
        if (el.value === "custom") {
          if (!state.from && !state.to) { state.from = cutoffOf(365); state.to = ymd(now); }
        } else {
          state.from = "";
          state.to = "";
          if (k === "past" && !el.value) calUserMoved = false;
        }
      }
      update();
    });
  }
  // 진행 중 공고에서 못 찾으면: 모은 지난 공고 전체(가장 긴 기간)에서 다시 찾기
  for (const b of $$("[data-past-all]")) b.addEventListener("click", () => {
    const opts = $$('[data-filter="past"] option').map((o) => o.value).filter((v) => /^\d+$/.test(v));
    state.past = opts.length ? opts[opts.length - 1] : "1095";
    update();
    track("past_search");
  });
  // 목록 / 마감 달력, 달 넘기기, 날짜 고르기
  for (const b of $$("[data-view]")) b.addEventListener("click", () => {
    state.view = b.dataset.view;
    state.day = "";
    if (state.view === "cal") calUserMoved = false;
    update();
    track("view_switch", { view: state.view });
  });
  for (const b of $$("[data-cal-move]")) b.addEventListener("click", () => {
    const [y, m] = calMonth.split("-").map(Number);
    const d = new Date(y, m - 1 + Number(b.dataset.calMove), 1);
    calMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    state.day = "";
    calUserMoved = true;
    update();
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-cal-grid] .cal-day");
    if (!b || b.disabled) return;
    state.day = state.day === b.dataset.day ? "" : b.dataset.day;
    update();
  });
  for (const more of $$("[data-more]")) {
    more.addEventListener("click", () => { limit += PAGE; update({ keepLimit: true }); });
  }
  // 상단 요약 KPI 카드 클릭 → 해당 조건으로 즉시 필터링 후 목록으로 이동
  for (const kpi of $$("[data-kpi]")) {
    kpi.addEventListener("click", () => {
      const k = kpi.dataset.kpi;
      if (k === "open") {
        state.tab = "bids";
        Object.assign(state, defaults);
      } else if (k === "soon" || k === "new") {
        const already = state.tab === "bids" && state.qf === k && !state.past;
        state.tab = "bids";
        Object.assign(state, defaults, already ? {} : { qf: k });
      } else if (k === "eia1_deals") {
        const prefer = kpi.dataset.preferTab || "radar";
        state.tab = prefer;
        Object.assign(state, defaults, {
          cat: "eia1",
          period: "custom",
          from: kpi.dataset.weekFrom || cutoffOf(7),
          to: kpi.dataset.weekTo || ymd(now),
          ...(prefer === "awards" ? { kind: "award" } : {}),
        });
      }
      update();
      $(".tabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
      track("kpi_click", { kpi: k });
    });
  }
  // 발주 예정 구분 칩 클릭
  for (const chip of $$("[data-kind-chip]")) {
    chip.addEventListener("click", () => { state.kind = chip.dataset.kindChip; update(); });
  }
  // 원클릭 빠른 조건 칩 (마감 임박·신규 공고는 상호 배타 전환, 1억 이상·공동수급·전국·연계기관은 다중 조합)
  for (const b of $$("[data-qfilter]")) {
    b.addEventListener("click", () => {
      const k = b.dataset.qfilter;
      const s = new Set(selectedQfs());
      if (s.has(k)) {
        s.delete(k);
      } else {
        if (k === "soon") s.delete("new");
        else if (k === "new") s.delete("soon");
        s.add(k);
      }
      state.qf = [...s].join(",");
      update();
    });
  }
  // 필터 조건 1클릭 초기화 버튼
  for (const b of $$("[data-reset-filters]")) {
    b.addEventListener("click", () => {
      Object.assign(state, defaults);
      update();
    });
  }
  // 내 공고 보기 전환 (목록 / 주간 일정표)
  for (const b of $$("[data-mine-view]")) {
    b.addEventListener("click", () => { mineView = b.dataset.mineView; renderMine(); });
  }
  // 우리 회사 맞춤 프로필 패널 (+ 시·도별 시·군·구 연동 드롭다운 & 회사명 이력 자동 채우기)
  const profOpen = $("[data-profile-open]");
  const profPanel = $("[data-profile-panel]");
  const fitToggle = $("[data-fit-toggle]");
  const citiesMap = (() => {
    try { return JSON.parse(profPanel?.dataset.citiesMap || "{}"); } catch (e) { return {}; }
  })();
  let companyDb = null;
  let companyLoading = null;
  const loadCompanyDb = () => {
    if (companyDb) return Promise.resolve(companyDb);
    if (companyLoading) return companyLoading;
    companyLoading = fetch("assets/companies.json")
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => {
        companyDb = Array.isArray(list) ? list : [];
        const dl = $("#company-datalist", profPanel || document);
        if (dl && !dl.children.length) {
          const frag = document.createDocumentFragment();
          for (const it of companyDb) {
            const opt = document.createElement("option");
            opt.value = it.n;
            frag.append(opt);
          }
          dl.append(frag);
        }
        return companyDb;
      })
      .catch(() => { companyDb = []; return companyDb; });
    return companyLoading;
  };
  const populateCities = (sido, selectedCity = "") => {
    const sel = $("[data-p-city]", profPanel);
    if (!sel) return;
    sel.textContent = "";
    if (!sido) {
      sel.append(Object.assign(document.createElement("option"), { value: "", textContent: "시·도 먼저 선택" }));
      sel.disabled = true;
      return;
    }
    const list = citiesMap[sido] || [];
    if (!list.length) {
      sel.append(Object.assign(document.createElement("option"), { value: "", textContent: "해당 없음 (단일 시)" }));
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    sel.append(Object.assign(document.createElement("option"), { value: "", textContent: `${sido} 전체 (미지정)` }));
    for (const c of list) {
      sel.append(Object.assign(document.createElement("option"), { value: c, textContent: c }));
    }
    const target = normCity(selectedCity);
    const matched = target ? list.find((c) => normCity(c) === target) : "";
    sel.value = matched || "";
  };
  const setProfileHint = (msg) => {
    const h = $("[data-p-hint]", profPanel);
    if (!h) return;
    h.textContent = msg || "";
    h.hidden = !msg;
  };
  const applyCompanyAutofill = async (explicit = false) => {
    if (!profPanel) return;
    const raw = ($("[data-p-company]", profPanel)?.value || "").trim();
    const q = normCorp(raw);
    if (q.length < 2) {
      if (explicit) setProfileHint("회사명을 2글자 이상 입력한 뒤 눌러 주세요.");
      return;
    }
    const db = await loadCompanyDb();
    let hit = db.find((it) => normCorp(it.n) === q);
    if (!hit && explicit) hit = db.find((it) => normCorp(it.n).includes(q));
    if (!hit) {
      if (explicit) setProfileHint("최근 3년 입찰·계약 이력에서 일치하는 업체를 찾지 못했습니다. 회사명만 저장해도 지명경쟁 자동 매칭에 쓰입니다.");
      return;
    }
    const pc = $("[data-p-company]", profPanel);
    if (pc && explicit) pc.value = hit.n;
    const pr = $("[data-p-region]", profPanel);
    if (pr && hit.r) {
      pr.value = hit.r;
      populateCities(hit.r, hit.c || "");
    } else if (pr && explicit) {
      pr.value = "";
      populateCities("", "");
    }
    if (Array.isArray(hit.t) && hit.t.length) {
      for (const b of $$("[data-pcat]", profPanel)) b.setAttribute("aria-pressed", String(hit.t.includes(b.dataset.pcat)));
    }
    if (Array.isArray(hit.l) && hit.l.length) {
      for (const b of $$("[data-plic]", profPanel)) b.setAttribute("aria-pressed", String(hit.l.includes(b.dataset.plic)));
    }
    const parts = [];
    if (hit.r) parts.push(`본사: ${hit.r}${hit.c ? " " + hit.c : ""}`);
    if (hit.l?.length) parts.push(`면허 ${hit.l.length}개`);
    if (hit.t?.length) parts.push(`분야 ${hit.t.length}개`);
    const locNote = hit.r ? "" : " 본사 소재지는 직접 선택해 주세요.";
    setProfileHint(`✓ '${hit.n}' 과거 입찰·계약 이력으로 자동 채웠습니다 (${parts.join(" · ")}).${locNote} 실제와 다른 항목은 수정한 뒤 저장하세요.`);
  };
  const syncProfileForm = () => {
    if (!profPanel) return;
    for (const b of $$("[data-pcat]", profPanel)) b.setAttribute("aria-pressed", String(profile.cats.includes(b.dataset.pcat)));
    for (const b of $$("[data-plic]", profPanel)) b.setAttribute("aria-pressed", String(profile.lics.includes(b.dataset.plic)));
    const pc = $("[data-p-company]", profPanel); if (pc) pc.value = profile.company || "";
    const pr = $("[data-p-region]", profPanel); if (pr) pr.value = profile.region || "";
    populateCities(profile.region || "", profile.city || "");
    const pm = $("[data-p-min]", profPanel); if (pm) pm.value = String(profile.minAmt || 0);
    const pa = $("[data-p-auto]", profPanel); if (pa) pa.checked = Boolean(profile.auto);
    const ph = $("[data-p-hide-inelig]", profPanel); if (ph) ph.checked = Boolean(profile.hideInelig);
    setProfileHint("");
  };
  profOpen?.addEventListener("click", () => {
    if (!profPanel) return;
    profPanel.hidden = !profPanel.hidden;
    profOpen.setAttribute("aria-expanded", String(!profPanel.hidden));
    if (!profPanel.hidden) {
      syncProfileForm();
      loadCompanyDb();
    }
  });
  $("[data-p-region]", profPanel || document)?.addEventListener("change", (e) => {
    populateCities(e.target.value || "", "");
  });
  $("[data-p-company]", profPanel || document)?.addEventListener("change", () => applyCompanyAutofill(false));
  $("[data-p-autofill]", profPanel || document)?.addEventListener("click", () => applyCompanyAutofill(true));
  for (const b of $$("[data-pcat], [data-plic]", profPanel || document)) {
    b.addEventListener("click", () => b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")));
  }
  $("[data-p-save]", profPanel || document)?.addEventListener("click", () => {
    profile = {
      company: ($("[data-p-company]", profPanel)?.value || "").trim().slice(0, 60),
      cats: $$("[data-pcat][aria-pressed='true']", profPanel).map((b) => b.dataset.pcat),
      lics: $$("[data-plic][aria-pressed='true']", profPanel).map((b) => b.dataset.plic),
      region: $("[data-p-region]", profPanel)?.value || "",
      city: ($("[data-p-city]", profPanel)?.value || "").trim().slice(0, 20),
      minAmt: Number($("[data-p-min]", profPanel)?.value || 0),
      auto: Boolean($("[data-p-auto]", profPanel)?.checked),
      hideInelig: Boolean($("[data-p-hide-inelig]", profPanel)?.checked),
    };
    saveProfile();
    markFitRows();
    markMyCompanyRows();
    const hasFilterCriteria = Boolean(profile.cats.length || profile.lics.length || profile.region || profile.city || profile.minAmt);
    state.fit = hasFilterCriteria && !profile.hideInelig ? "1" : "";
    profPanel.hidden = true;
    profOpen?.setAttribute("aria-expanded", "false");
    update();
  });
  $("[data-p-clear]", profPanel || document)?.addEventListener("click", () => {
    profile = { company: "", cats: [], lics: [], region: "", city: "", minAmt: 0, auto: false, hideInelig: false };
    saveProfile();
    syncProfileForm();
    markFitRows();
    markMyCompanyRows();
    state.fit = "";
    update();
  });
  fitToggle?.addEventListener("click", () => { state.fit = state.fit === "1" ? "" : "1"; update(); });
  // 모바일 분야 칩 접기/펼치기 (데스크톱은 CSS로 항상 펼침)
  for (const btn of $$("[data-cats-toggle]")) {
    btn.addEventListener("click", () => {
      const chips = btn.nextElementSibling;
      if (!chips || !chips.classList.contains("chips")) return;
      const open = chips.classList.toggle("open");
      btn.setAttribute("aria-expanded", String(open));
      btn.textContent = btn.textContent.replace(/[▾▴]$/, open ? "▴" : "▾");
    });
  }

  // 첫 화면 관심 기관·업체 워치리스트 바
  const watchBar = $("[data-watch-bar]");
  function renderWatchBar() {
    if (!watchBar) return;
    const total = watch.agencies.length + watch.corps.length;
    watchBar.hidden = total === 0;
    if (!total) return;
    const bidRows = (panels.bids ? getPool("bids") : $$(".list-bids .row")).filter((r) => r.dataset.closed !== "1");
    const head = el("span", "wb-title", "★ 관심 기관·업체");
    const list = el("div", "wb-chips");
    const addChip = (type, item) => {
      const wrap = el("span", "wb-item");
      const btn = el("button", "chip small");
      btn.type = "button";
      const n = type === "agencies" ? bidRows.filter((r) => (r.dataset.instt || "") === item.name).length : null;
      btn.textContent = n != null ? `${item.name} (진행 ${n})` : item.name;
      btn.title = type === "agencies" ? "이 발주기관 공고 바로 검색" : "이 업체 낙찰·계약 바로 검색";
      btn.addEventListener("click", () => {
        state.tab = type === "agencies" ? "bids" : "awards";
        Object.assign(state, defaults, { q: item.name });
        update();
      });
      const rm = el("button", "wb-rm", "×");
      rm.type = "button";
      rm.setAttribute("aria-label", `${item.name} 관심 해제`);
      rm.addEventListener("click", () => {
        watch[type] = watch[type].filter((x) => x.name !== item.name);
        saveWatch();
        renderWatchBar();
      });
      wrap.append(btn, rm);
      list.append(wrap);
    };
    for (const x of watch.agencies) addChip("agencies", x);
    for (const x of watch.corps) addChip("corps", x);
    watchBar.replaceChildren(head, list);
  }

  if (!Object.keys(panels).length) return;   // 보드가 아닌 페이지(상세·기관·업체)는 주소의 # 를 건드리지 않는다
  window.addEventListener("hashchange", () => { readHash(); update(); });

  markFitRows();
  markMyCompanyRows();
  renderWatchBar();
  readHash();
  update();
  // 입찰 공고 추가분(bids/more.html)은 첫 화면을 가볍게 연 직후 백그라운드에서 바로 합친다 (2026-12-25)
  if (panels.bids && $(".list", panels.bids)?.dataset.moreSrc) loadMonths("bids", "9999-99");
})();
