// 환경입찰정보망 — 시장 동향 (6단계, 2026-11-30)
// stats/data.json 의 짧은 기록을 받아, 고른 기간·분야·지역으로 바로 다시 센다(서버 없음).
// 차트 규칙: 한 차트 = 한 축, 막대는 기준선에 붙고 끝만 둥글게, 막대 사이 2px, 값·이름은 글자색(계열색 아님),
//           마우스·손가락을 올리면 값, 모든 차트는 '표로 보기'로도. 분야 색은 사이트 분야 색(이름 글자와 함께).
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const root = $("[data-stats]");
  if (!root) return;
  const SVGNS = "http://www.w3.org/2000/svg";
  const fmtN = (n) => n.toLocaleString("ko-KR");
  const won = (n) => {
    if (!n) return "0원";
    if (n >= 1e8) {
      const v = n / 1e8;
      return `${n >= 1e10 ? fmtN(Math.round(v)) : v.toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}억`;
    }
    if (n >= 1e4) return `${fmtN(Math.round(n / 1e4))}만`;
    return `${fmtN(n)}원`;
  };
  const pct = (a, b) => (b ? `${a >= b ? "+" : ""}${Math.round((a / b - 1) * 100)}%` : "");
  const el = (tag, attrs = {}, text) => {
    const n = tag.startsWith("svg:") ? document.createElementNS(SVGNS, tag.slice(4)) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    return n;
  };
  const tip = el("div", { class: "chart-tip", role: "status", hidden: "" });
  document.body.append(tip);
  const showTip = (e, text) => {
    tip.textContent = text;
    tip.hidden = false;
    const x = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 12);
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${e.clientY + 14}px`;
  };
  const hideTip = () => { tip.hidden = true; };

  let D;
  const state = { period: "12", from: 0, to: 0, cat: "all", sido: "all" };

  // ---- 거르기 -----------------------------------------------------------------
  const catBit = () => (state.cat === "all" ? 0 : 1 << D.cats.findIndex((c) => c[0] === state.cat));
  const sidoI = () => (state.sido === "all" ? -1 : Number(state.sido));
  function range() {
    const last = D.months.length - 1;
    if (state.period === "custom") return [Math.min(state.from, state.to), Math.max(state.from, state.to)];
    return [Math.max(0, last - Number(state.period) + 1), last];
  }
  const keep = (r, lo, hi, { ignoreCat = false, ignoreSido = false, hasSido = true } = {}) =>
    r[0] >= lo && r[0] <= hi && (ignoreCat || !catBit() || (r[1] & catBit())) &&
    (ignoreSido || !hasSido || sidoI() < 0 || r[2] === sidoI());

  // ---- 차트 -------------------------------------------------------------------
  function vbars(box, labels, values, { unit, fmt = fmtN, label, missing = [], axisLabels = null, footnote = "" }) {
    box.replaceChildren();
    // 실제 폭으로 그려 글자가 줄어들지 않게 (휴대폰에서 눈금이 깨알만 해지던 것)
    const W = Math.max(280, Math.round(box.clientWidth || 640)), H = 190, L = 44, R = 10, T = 12, B = 26;
    const max = Math.max(1, ...values);
    const step = (W - L - R) / Math.max(1, labels.length);
    const bw = Math.max(2, step - 2);   // 막대 사이 2px
    const valStr = (i) => (missing[i] ? "수집 전" : `${fmt(values[i])}${unit}`);
    const svg = el("svg:svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img",
      "aria-label": `${label}: ${labels.map((l, i) => `${l} ${valStr(i)}`).join(", ")}` });
    const ticks = 3;
    for (let t = 0; t <= ticks; t++) {
      const v = (max * t) / ticks;
      const y = H - B - ((H - T - B) * t) / ticks;
      svg.append(el("svg:line", { x1: L, x2: W - R, y1: y, y2: y, class: t ? "grid" : "axis" }));
      svg.append(el("svg:text", { x: L - 6, y: y + 4, "text-anchor": "end", class: "tick" }, fmt(Math.round(v))));
    }
    const ticksText = axisLabels || labels;
    const every = Math.ceil(labels.length / Math.max(3, Math.floor((W - L - R) / 56)));   // 달 이름이 겹치지 않게
    const lastIdx = labels.length - 1;
    // 마지막 눈금과 직전 눈금이 너무 가까워 겹치지 않도록 최소 간격(약 48px) 확보
    const minTailGap = Math.max(1, Math.ceil(48 / Math.max(1, step)));
    labels.forEach((lab, i) => {
      const x = L + i * step + 1;
      const h = ((H - T - B) * values[i]) / max;
      const g = el("svg:g", { class: "bar" });
      const hit = el("svg:rect", { x: L + i * step, y: T, width: step, height: H - T - B, class: "hit" });
      // 기준선에 붙고 위쪽 끝만 둥근 막대 (반지름 4px)
      const r = Math.min(4, bw / 2, h);
      const y0 = H - B, y1 = H - B - h;
      const path = h > 0
        ? `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 + r} V${y0} Z` : "";
      g.append(hit, el("svg:path", { d: path, class: "fill" }));
      g.addEventListener("pointermove", (e) => showTip(e, `${lab} · ${valStr(i)}`));
      g.addEventListener("pointerleave", hideTip);
      svg.append(g);
      const isLast = i === lastIdx;
      const showTick = isLast || (i % every === 0 && lastIdx - i >= minTailGap);
      if (showTick) {
        const anchor = isLast ? "end" : (i === 0 ? "start" : "middle");
        const tx = isLast ? Math.min(W - 2, x + bw) : (i === 0 ? Math.max(L, x) : x + bw / 2);
        svg.append(el("svg:text", { x: tx, y: H - 8, "text-anchor": anchor, class: "tick" }, ticksText[i]));
      }
    });
    box.append(svg);
    if (footnote) box.append(el("p", { class: "muted", style: "font-size:12px;margin:2px 0 4px;" }, footnote));
    box.append(table([label, "값"], labels.map((l, i) => [l, valStr(i)])));
  }

  function hbars(box, rows, { unit, fmt = fmtN, label, colorBy }) {
    // rows: [{name, value, cat?, href?}]
    box.replaceChildren();
    const max = Math.max(1, ...rows.map((r) => r.value));
    const list = el("ol", { class: "hbars", "aria-label": label });
    for (const r of rows) {
      const li = el("li");
      const name = r.href ? el("a", { href: r.href }, r.name) : el("span", {}, r.name);
      name.classList.add("name");
      const track = el("span", { class: "track" });
      const bar = el("span", { class: "bar" + (colorBy ? " cat" : "") });
      if (colorBy && r.cat) bar.dataset.cat = r.cat;
      bar.style.width = `${(r.value / max) * 100}%`;
      track.append(bar);
      li.append(name, track, el("span", { class: "val" }, `${fmt(r.value)}${unit}`));
      li.addEventListener("pointermove", (e) => showTip(e, `${r.name} · ${fmt(r.value)}${unit}`));
      li.addEventListener("pointerleave", hideTip);
      list.append(li);
    }
    box.append(list);
  }

  function table(head, rows) {
    const d = el("details", { class: "as-table" });
    d.append(el("summary", {}, "표로 보기"));
    const t = el("table");
    const tr = el("tr");
    head.forEach((h) => tr.append(el("th", { scope: "col" }, h)));
    const thead = el("thead");
    thead.append(tr);
    t.append(thead);
    const tb = el("tbody");
    rows.forEach((r) => { const row = el("tr"); r.forEach((c) => row.append(el("td", {}, c))); tb.append(row); });
    t.append(tb);
    d.append(t);
    return d;
  }

  // ---- 그리기 -----------------------------------------------------------------
  function render() {
    const [lo, hi] = range();
    const months = D.months.slice(lo, hi + 1);
    const B = D.b.filter((r) => keep(r, lo, hi));
    const C = D.c.filter((r) => keep(r, lo, hi));
    const O = D.o.filter((r) => keep(r, lo, hi, { hasSido: false }));
    const len = hi - lo + 1;
    // 마지막 달이 현재 진행 중인 달(기준 시각과 같은 연월)이면 집계 중 표시하고,
    // 증감률 비교는 진행 중인 당월을 제외한 완료 월끼리 비교해 '-13%' 같은 오독을 막는다 (2026-12-01)
    const curYm = (D.coverage.updated || "").slice(0, 7);
    const isPartial = Boolean(curYm && months[months.length - 1] === curYm);
    const cmpHi = isPartial && len >= 2 ? hi - 1 : hi;
    const cmpLen = cmpHi - lo + 1;
    const plo = lo - cmpLen, phi = lo - 1;
    const prevOk = plo >= 0 && cmpLen > 0;
    const CB = prevOk ? D.b.filter((r) => keep(r, lo, cmpHi)) : B;
    const CC = prevOk ? D.c.filter((r) => keep(r, lo, cmpHi)) : C;
    const PB = prevOk ? D.b.filter((r) => keep(r, plo, phi)) : [];
    const PC = prevOk ? D.c.filter((r) => keep(r, plo, phi)) : [];
    const amt = C.reduce((s, r) => s + r[5], 0);
    const camt = CC.reduce((s, r) => s + r[5], 0);
    const pamt = PC.reduce((s, r) => s + r[5], 0);
    const avgP = O.length ? O.reduce((s, r) => s + r[2], 0) / O.length : 0;
    const suui = C.length ? C.reduce((s, r) => s + r[6], 0) / C.length : 0;
    const lastM = months[months.length - 1] || "-";
    $("[data-period-label]").textContent = `${months[0] || "-"} ~ ${lastM} (${len}개월${isPartial ? ` · ${Number(lastM.slice(5))}월 집계 중` : ""})`;
    const dB = prevOk ? pct(CB.length, PB.length) : "";
    const dC = prevOk ? pct(CC.length, PC.length) : "";
    const dA = prevOk ? pct(camt, pamt) : "";
    const prevRange = prevOk ? `${D.months[plo].slice(2)}~${D.months[phi].slice(2)}` : "";
    const cmpSub = (d, fallback) => (d ? `${prevRange} 대비 ${d}${isPartial && len >= 2 ? " (당월 제외)" : ""}` : fallback);
    const tiles = [
      ["공고", `${fmtN(B.length)}<small>건</small>`, cmpSub(dB, "앞 기간 자료 없음")],
      ["계약", `${fmtN(C.length)}<small>건</small>`, cmpSub(dC, "수의계약 포함")],
      ["계약금액", won(amt), cmpSub(dA, "사업마다 한 번만 셈")],
      ["평균 참가 업체", avgP ? `${avgP.toFixed(1)}<small>곳</small>` : "—", `개찰 ${fmtN(O.length)}건 기준`],
      ["수의계약 비중", C.length ? `${Math.round(suui * 100)}<small>%</small>` : "—", "계약 건수 기준"],
    ];
    $("[data-kpis]").innerHTML = tiles.map(([l, v, s]) =>
      `<div class="stat"><div class="label">${l}</div><div class="value">${v}</div><div class="sub">${s}</div></div>`).join("");

    const byM = (rows, f) => months.map((_, j) => rows.filter((r) => r[0] === lo + j).reduce((s, r) => s + f(r), 0));
    const short = months.map((m, j) => `${m.slice(2, 4)}.${m.slice(5)}${isPartial && j === months.length - 1 ? "(집계중)" : ""}`);
    const axisShort = months.map((m, j) => `${m.slice(2, 4)}.${m.slice(5)}${isPartial && j === months.length - 1 ? "*" : ""}`);
    const partNote = isPartial ? `* ${Number(lastM.slice(5))}월은 현재 집계 중` : "";
    const resYm = (D.coverage.results_from || "").slice(0, 7);
    const amtVals = byM(C, (r) => r[5]).map((v) => Math.round(v / 1e8));
    const amtMissing = months.map((m, i) => Boolean(resYm && m < resYm && !amtVals[i]));
    vbars($("[data-chart=bids]"), short, byM(B, () => 1),
      { unit: "건", label: "월별 공고 수", axisLabels: axisShort, footnote: partNote });
    vbars($("[data-chart=amount]"), short, amtVals,
      { unit: "억", label: "월별 계약금액", missing: amtMissing, axisLabels: axisShort, footnote: partNote });

    // 분야별(분야 거르기는 무시 — 분야를 비교하는 차트)
    const BC = D.b.filter((r) => keep(r, lo, hi, { ignoreCat: true }));
    hbars($("[data-chart=cats]"), D.cats.map(([k, s, lng], i) => ({
      name: lng, cat: k, value: BC.filter((r) => r[1] & (1 << i)).length, href: `../f/${encodeURIComponent(s)}/`,
    })), { unit: "건", label: "분야별 공고 수", colorBy: "cat" });
    // 지역별(지역 거르기는 무시)
    const BS = D.b.filter((r) => keep(r, lo, hi, { ignoreSido: true }));
    const sidoRows = D.sidos.map((n, i) => ({ name: n, value: BS.filter((r) => r[2] === i).length,
      href: i < D.sidos.length - 1 ? `../r/${encodeURIComponent(n)}/` : "" }))
      .filter((r) => r.value).sort((a, b) => b.value - a.value);
    hbars($("[data-chart=sidos]"), sidoRows, { unit: "건", label: "시·도별 공고 수" });

    // 상위 발주기관·업체
    const ag = new Map();
    for (const r of B) ag.set(r[3], (ag.get(r[3]) || 0) + 1);
    const agRows = [...ag].sort((a, b) => b[1] - a[1]).slice(0, 15)
      .map(([i, n]) => ({ name: D.agencies[i], value: n, href: D.ah[i] ? `../${D.ah[i]}` : "" }));
    hbars($("[data-chart=agencies]"), agRows, { unit: "건", label: "공고 많은 발주기관" });
    const co = new Map();
    for (const r of C) { const v = co.get(r[4]) || [0, 0]; v[0] += r[5]; v[1] += 1; co.set(r[4], v); }
    const coRows = [...co].sort((a, b) => b[1][0] - a[1][0]).slice(0, 15);
    const coBox = $("[data-chart=corps]");
    hbars(coBox, coRows.map(([i, [a]]) => ({ name: D.corps[i], value: Math.round(a / 1e6) / 100,
      href: D.ch[i] ? `../${D.ch[i]}` : "" })), { unit: "억", fmt: (v) => v.toLocaleString("ko-KR"), label: "계약금액 많은 업체" });
    coBox.append(table(["업체", "계약금액", "건수", "점유율"], coRows.map(([i, [a, n]]) =>
      [D.corps[i], won(a), `${n}건`, amt ? `${((a / amt) * 100).toFixed(1)}%` : "-"])));
    $("[data-empty]").hidden = B.length + C.length > 0;
  }

  function fillControls() {
    const sel = (name) => $(`[data-ctl=${name}]`);
    sel("cat").innerHTML = '<option value="all">분야 전체</option>' + D.groups.map(([g, ks]) =>
      `<optgroup label="${g}">${ks.map((k) => `<option value="${k}">${D.cats.find((c) => c[0] === k)[2]}</option>`).join("")}</optgroup>`).join("");
    sel("sido").innerHTML = '<option value="all">지역 전체</option>' +
      D.sidos.map((n, i) => `<option value="${i}">${n}</option>`).join("");
    const mopts = D.months.map((m, i) => `<option value="${i}">${m}</option>`).join("");
    sel("from").innerHTML = mopts;
    sel("to").innerHTML = mopts;
    state.from = 0;
    state.to = D.months.length - 1;
    sel("from").value = state.from;
    sel("to").value = state.to;
    // 자료가 있는 기간보다 긴 보기는 '자료가 있는 만큼'이라고 알린다
    for (const o of sel("period").options) {
      if (o.value !== "custom" && Number(o.value) > D.months.length) o.textContent += " (자료가 있는 만큼)";
    }
    const read = () => {
      state.period = sel("period").value;
      state.cat = sel("cat").value;
      state.sido = sel("sido").value;
      state.from = Number(sel("from").value);
      state.to = Number(sel("to").value);
      $("[data-custom]").hidden = state.period !== "custom";
      render();
    };
    root.querySelectorAll("[data-ctl]").forEach((s) => s.addEventListener("change", read));
    const cov = D.coverage;
    $("[data-coverage]").textContent = `자료 범위: 공고 ${cov.bids_from}부터 · 개찰·낙찰·계약 ${cov.results_from}부터 ` +
      `(지난 3~5년 자료는 매일 밤 채우는 중) · ${cov.updated} 기준`;
  }

  fetch("data.json").then((r) => r.json()).then((d) => {
    D = d;
    if (!D.months.length) { $("[data-empty]").hidden = false; return; }
    fillControls();
    render();
    let t, lastW = window.innerWidth;
    window.addEventListener("resize", () => {   // 폭이 바뀌면 다시 그린다(세로 스크롤로 인한 높이 변화는 무시)
      if (window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      clearTimeout(t);
      t = setTimeout(render, 150);
    });
  }).catch((e) => {
    console.error("시장 동향", e);
    $("[data-empty]").hidden = false;
    $("[data-empty]").textContent = "통계 자료를 불러오지 못했습니다.";
  });
})();
