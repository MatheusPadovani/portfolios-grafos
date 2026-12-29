/* Pacotes A, B e C — Visualizações extras, UX, Simulador Global e Dados Científicos */
(function () {
  "use strict";

  let playTimer = null;

  function api() { return window.__PORTFOLIO_APP__; }

  function rLeft(px) {
    return window.innerWidth < 640 ? Math.min(110, px) : px;
  }

  function mean(arr) {
    const v = arr.filter((x) => x !== null && x !== undefined && !Number.isNaN(x));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
  }

  function std(arr) {
    if (arr.length < 2) return 0;
    const m = mean(arr);
    return Math.sqrt(arr.reduce((a, x) => a + (x - m) * (x - m), 0) / (arr.length - 1));
  }

  function findTopDrawdowns(dates, curve, topN = 5) {
    const episodes = [];
    let peakVal = curve[0] || 1;
    let peakIdx = 0;
    let inDD = false;
    let troughVal = peakVal;
    let troughIdx = 0;

    for (let i = 1; i < curve.length; i++) {
      const v = curve[i];
      if (v >= peakVal) {
        if (inDD && troughVal < peakVal) {
          const d0 = new Date(dates[peakIdx]), d1 = new Date(dates[i]);
          episodes.push({
            start: dates[peakIdx], trough: dates[troughIdx], end: dates[i],
            dd: (troughVal - peakVal) / peakVal,
            days: Math.round((d1 - d0) / 86400000),
          });
        }
        peakVal = v; peakIdx = i; inDD = false; troughVal = v; troughIdx = i;
      } else {
        inDD = true;
        if (v < troughVal) { troughVal = v; troughIdx = i; }
      }
    }
    if (inDD && troughVal < peakVal) {
      const d0 = new Date(dates[peakIdx]), d1 = new Date(dates[curve.length - 1]);
      episodes.push({
        start: dates[peakIdx], trough: dates[troughIdx], end: "Em aberto",
        dd: (troughVal - peakVal) / peakVal,
        days: Math.round((d1 - d0) / 86400000),
      });
    }
    return episodes.sort((a, b) => a.dd - b.dd).slice(0, topN);
  }

  function periodReturn(dates, curve, dStart, dEnd) {
    let i0 = -1, i1 = -1;
    for (let i = 0; i < dates.length; i++) {
      if (i0 === -1 && dates[i] >= dStart) i0 = i;
      if (dates[i] <= dEnd) i1 = i;
    }
    if (i0 === -1 || i1 <= i0 || !curve[i0]) return null;
    return (curve[i1] / curve[i0]) - 1;
  }

  // =========================================================================
  // PACOTE A — ABA 2: DISTRIBUIÇÃO, ROLLING SHARPE, CRISES E DRAWDOWNS
  // =========================================================================
  function onRenderPortfolio(port) {
    const A = api();
    if (!A || !port) return;
    const { STATE, $, fmtPct, fmtNum, plotThemeLayout, PLOT_CFG, getEffectiveCurve, getEffectiveMetrics } = A;

    // 1. Distribuição win_ret + VaR/CVaR + Skew/Kurt/HHI
    const m = getEffectiveMetrics(port);
    const estRow = (STATE.data.estatistica && STATE.data.estatistica.carteiras)
      ? STATE.data.estatistica.carteiras.find((r) => r.id === port.id)
      : null;

    const badges = [
      `VaR 95%: ${fmtPct(m.var_95, 2)}`,
      `CVaR 95%: ${fmtPct(m.cvar_95, 2)}`,
      m.hhi !== null && m.hhi !== undefined ? `HHI: ${fmtNum(m.hhi, 3)}` : null,
      m.best_win_ret !== null && m.best_win_ret !== undefined ? `Melhor Jan.: ${fmtPct(m.best_win_ret, 1)}` : null,
      m.worst_win_ret !== null && m.worst_win_ret !== undefined ? `Pior Jan.: ${fmtPct(m.worst_win_ret, 1)}` : null,
      estRow && estRow.skew !== null ? `Skew: ${fmtNum(estRow.skew, 2)}` : null,
      estRow && estRow.kurt !== null ? `Kurt: ${fmtNum(estRow.kurt, 2)}` : null,
    ].filter(Boolean);
    $("port-tail-badges").innerHTML = badges.map((b) => `<span class="badge">${b}</span>`).join("");

    if (port.win_ret && port.win_ret.length > 0) {
      const wrPct = port.win_ret.map((x) => x * 100);
      const sorted = wrPct.slice().sort((a, b) => a - b);
      const p05 = sorted[Math.floor(0.05 * (sorted.length - 1))];
      const cvar05 = mean(sorted.slice(0, Math.max(1, Math.floor(0.05 * sorted.length))));
      Plotly.newPlot("chart-port-dist", [{
        x: wrPct, type: "histogram", nbinsx: 24,
        marker: { color: "rgba(13,148,136,0.7)", line: { color: "#0d9488", width: 0.7 } },
        name: "Janelas (25 d)",
      }], plotThemeLayout({
        xaxis: { ...plotThemeLayout().xaxis, title: "Retorno por janela de 25 pregões (%)" },
        yaxis: { ...plotThemeLayout().yaxis, title: "Nº de janelas" },
        shapes: [
          { type: "line", x0: p05, x1: p05, y0: 0, y1: 1, yref: "paper", line: { color: "#d97706", width: 1.8, dash: "dash" } },
          { type: "line", x0: cvar05, x1: cvar05, y0: 0, y1: 1, yref: "paper", line: { color: "#dc2626", width: 2, dash: "dot" } },
        ],
        annotations: [
          { x: p05, y: 0.96, yref: "paper", text: `P5: ${p05.toFixed(1)}%`, showarrow: false, font: { size: 10, color: "#d97706" }, xanchor: "right" },
          { x: cvar05, y: 0.84, yref: "paper", text: `CVaR: ${cvar05.toFixed(1)}%`, showarrow: false, font: { size: 10, color: "#dc2626" }, xanchor: "right" },
        ],
      }), PLOT_CFG);
    } else {
      Plotly.purge("chart-port-dist");
    }

    // 2. Rolling Sharpe (~2 anos = 100 pontos de curve amostrada de 5 em 5 dias)
    const dates = STATE.data.dates;
    const cvP = getEffectiveCurve(port);
    const ind = STATE.portMap["INDICE"];
    const cvI = ind ? ind.curve : [];
    const winPts = Math.min(100, Math.floor(cvP.length / 4));
    const rx = [], ryP = [], ryI = [];
    const step = 2;
    const rP = [0], rI = [0];
    for (let i = 1; i < cvP.length; i++) {
      rP.push(cvP[i - 1] > 0 ? cvP[i] / cvP[i - 1] - 1 : 0);
      rI.push(cvI[i - 1] > 0 ? cvI[i] / cvI[i - 1] - 1 : 0);
    }
    const ptsPerYr = cvP.length / Math.max(0.5, (new Date(dates[dates.length - 1]) - new Date(dates[0])) / (365.25 * 86400000));
    for (let i = winPts; i < cvP.length; i += step) {
      const sP = rP.slice(i - winPts + 1, i + 1);
      const sI = rI.slice(i - winPts + 1, i + 1);
      const sdP = std(sP), sdI = std(sI);
      rx.push(dates[i]);
      ryP.push(sdP > 1e-12 ? (mean(sP) / sdP) * Math.sqrt(ptsPerYr) : 0);
      ryI.push(sdI > 1e-12 ? (mean(sI) / sdI) * Math.sqrt(ptsPerYr) : 0);
    }
    Plotly.newPlot("chart-port-rolling", [
      { x: rx, y: ryP, name: port.label, type: "scatter", mode: "lines", line: { color: "#0d9488", width: 2 } },
      { x: rx, y: ryI, name: "Índice", type: "scatter", mode: "lines", line: { color: "#d97706", width: 1.5, dash: "dot" } },
    ], plotThemeLayout({
      yaxis: { ...plotThemeLayout().yaxis, title: "Rolling Sharpe (~2 anos)" },
      shapes: [{ type: "line", x0: 0, x1: 1, xref: "paper", y0: 0, y1: 0, line: { color: "#64748b", width: 1, dash: "dash" } }],
    }), PLOT_CFG);

    // 3. Teste de Estresse em Crises Históricas
    const crises = [
      { lbl: "Crise EUR\n2011", d0: "2011-04-01", d1: "2011-12-30" },
      { lbl: "Recessão BR\n2014–16", d0: "2014-09-01", d1: "2016-01-31" },
      { lbl: "COVID-19\n2020", d0: "2020-02-01", d1: "2020-04-30" },
      { lbl: "Juros\n2022", d0: "2022-01-01", d1: "2022-12-30" },
      { lbl: "Rally\n2023–24", d0: "2023-01-01", d1: "2024-12-24" },
    ];
    const comp = STATE.data.portfolios.find((p) => p.model === "Completa");
    const cvC = comp ? comp.curve : [];
    Plotly.newPlot("chart-port-crises", [
      { x: crises.map((c) => c.lbl), y: crises.map((c) => { const v = periodReturn(dates, cvP, c.d0, c.d1); return v === null ? null : v * 100; }), name: port.label, type: "bar", marker: { color: "#0d9488" } },
      { x: crises.map((c) => c.lbl), y: crises.map((c) => { const v = periodReturn(dates, cvC, c.d0, c.d1); return v === null ? null : v * 100; }), name: "Completa (1/N)", type: "bar", marker: { color: "#2563eb" } },
      { x: crises.map((c) => c.lbl), y: crises.map((c) => { const v = periodReturn(dates, cvI, c.d0, c.d1); return v === null ? null : v * 100; }), name: "Índice", type: "bar", marker: { color: "#d97706" } },
    ], plotThemeLayout({
      barmode: "group",
      yaxis: { ...plotThemeLayout().yaxis, title: "Retorno no Episódio (%)" },
      shapes: [{ type: "line", x0: 0, x1: 1, xref: "paper", y0: 0, y1: 0, line: { color: "#64748b", width: 1 } }],
    }), PLOT_CFG);

    // 4. Top-5 Piores Drawdowns
    const eps = findTopDrawdowns(dates, cvP, 5);
    const ddBody = document.querySelector("#table-port-dd-episodes tbody");
    if (ddBody) {
      ddBody.innerHTML = eps.map((e) => `
        <tr>
          <td>${e.start}</td>
          <td>${e.trough}</td>
          <td>${e.end === "Em aberto" ? '<span class="badge badge-warn">Em aberto</span>' : e.end}</td>
          <td class="num neg"><strong>${fmtPct(e.dd, 1)}</strong></td>
          <td class="num">${e.days}</td>
        </tr>`).join("");
    }

    // 5. Pacote C — Composição Setorial ao Longo do Tempo
    renderPortfolioSectors(port);
  }

  function renderPortfolioSectors(port) {
    const A = api();
    const card = A.$("card-port-sectors");
    if (!card) return;
    const extra = window.__PORTFOLIO_EXTRA__;
    const mktExtra = extra && extra.markets ? extra.markets[A.STATE.mkt] : null;
    if (!mktExtra || !mktExtra.sectors || port.model === "Indice") {
      card.style.display = "none";
      return;
    }
    card.style.display = "block";
    const sColors = extra.sector_colors || {};
    const secOf = mktExtra.sectors;
    const nWin = A.STATE.data.meta.n_janelas;
    const datesW = A.STATE.data.windows.map((w) => w[1]);
    const countsBySec = {};

    for (let w = 0; w < nWin; w++) {
      const held = A.getHeldIndicesForWindow(port, w);
      const tot = Math.max(1, held.length);
      const local = {};
      held.forEach((idx) => {
        const s = secOf[idx] || "Outros";
        local[s] = (local[s] || 0) + 1;
      });
      Object.keys(local).forEach((s) => {
        if (!countsBySec[s]) countsBySec[s] = new Array(nWin).fill(0);
        countsBySec[s][w] = (local[s] / tot) * 100;
      });
    }

    const avgBySec = Object.entries(countsBySec)
      .map(([sec, arr]) => ({ sec, avg: mean(arr), arr }))
      .sort((a, b) => b.avg - a.avg);

    A.$("port-sector-badges").innerHTML = avgBySec.slice(0, 5).map((x) =>
      `<span class="badge"><span class="net-dot" style="background:${sColors[x.sec] || "#64748b"}"></span>${x.sec}: <strong>${x.avg.toFixed(1)}%</strong></span>`
    ).join("");

    Plotly.newPlot("chart-port-sectors", avgBySec.slice().reverse().map((x) => ({
      x: datesW,
      y: x.arr,
      name: x.sec,
      type: "scatter",
      mode: "lines",
      stackgroup: "one",
      line: { width: 0.4, color: sColors[x.sec] || "#64748b" },
      fillcolor: sColors[x.sec] || "#64748b",
      hovertemplate: `%{x}<br>${x.sec}: %{y:.1f}%<extra></extra>`,
    })), A.plotThemeLayout({
      yaxis: { ...A.plotThemeLayout().yaxis, title: "Exposição (%)", range: [0, 100] },
      legend: { orientation: "h", y: -0.26, font: { size: 10.5 } },
    }), A.PLOT_CFG);
  }

  // =========================================================================
  // PACOTE A — ABA 3: MAPA ESTRUTURAL DO MERCADO
  // =========================================================================
  function onRenderStock() {
    const A = api();
    const el = A.$("chart-stock-map");
    if (!el || !A.STATE.data) return;
    const modSel = A.$("stock-map-model");
    const mod = modSel ? modSel.value : A.STATE.data.meta.modelos[0];
    const stocks = A.STATE.data.stocks;
    const extra = window.__PORTFOLIO_EXTRA__;
    const mktExtra = extra && extra.markets ? extra.markets[A.STATE.mkt] : null;
    const sColors = (extra && extra.sector_colors) || {};

    const traces = [];
    if (mktExtra && mktExtra.sectors) {
      const bySec = {};
      stocks.forEach((st, i) => {
        const sec = mktExtra.sectors[i] || "Outros";
        bySec[sec] = bySec[sec] || [];
        bySec[sec].push(st);
      });
      Object.entries(bySec).forEach(([sec, arr]) => {
        traces.push({
          x: arr.map((s) => s.avg_ranks[mod] ?? null),
          y: arr.map((s) => (s.bh.cum_ret ?? 0) * 100),
          text: arr.map((s) => s.ticker),
          customdata: arr.map((s) => s.ticker),
          hovertext: arr.map((s) => `<b>${s.ticker}</b> (${sec})<br>Rank médio ${mod}: ${A.fmtNum(s.avg_ranks[mod], 1)}<br>B&amp;H Acum.: ${A.fmtPct(s.bh.cum_ret, 1)}<br>Aparições K=10: ${s.app_total_k10}`),
          hovertemplate: "%{hovertext}<extra></extra>",
          name: sec,
          type: "scatter",
          mode: "markers+text",
          textposition: "top center",
          textfont: { size: 8.5, color: A.isDark() ? "#cbd5e1" : "#334155" },
          marker: {
            size: arr.map((s) => Math.max(8, Math.min(20, 7 + Math.sqrt(s.app_total_k10 || 0) * 0.7))),
            color: sColors[sec] || "#64748b",
            opacity: 0.88,
            line: { width: 0.8, color: "#fff" },
          },
        });
      });
    } else {
      traces.push({
        x: stocks.map((s) => s.avg_ranks[mod] ?? null),
        y: stocks.map((s) => (s.bh.cum_ret ?? 0) * 100),
        text: stocks.map((s) => s.ticker),
        customdata: stocks.map((s) => s.ticker),
        name: mod,
        type: "scatter",
        mode: "markers+text",
        textposition: "top center",
        textfont: { size: 9 },
        marker: { size: 10, color: "#0d9488" },
      });
    }

    Plotly.newPlot(el, traces, A.plotThemeLayout({
      xaxis: { ...A.plotThemeLayout().xaxis, title: `Ranking Médio ${mod} (1 = Central • N = Periférica)` },
      yaxis: { ...A.plotThemeLayout().yaxis, type: "log", title: "Retorno Acumulado Buy & Hold (% — escala log)" },
      legend: { orientation: "h", y: -0.25, font: { size: 10.5 } },
    }), A.PLOT_CFG);
    el.on("plotly_click", (ev) => {
      const tk = ev.points[0].customdata;
      if (tk) A.openStock(tk);
    });
  }

  // =========================================================================
  // PACOTE A + C — ABA 5: OVERLAP, AUTOCORR, k*(t), ESPECTRAL E ADAPTATIVA
  // =========================================================================
  function onRenderRobustness() {
    const A = api();
    const rb = A.STATE.data.robustez;
    if (!rb || !rb.disponivel) return;
    const robTipo = A.$("rob-tipo") ? A.$("rob-tipo").value : "Perifericas_10";
    const tipoKey = robTipo === "Centrais_10" ? "Centrais" : "Perifericas";
    const mods = A.STATE.data.meta.modelos;

    if (A.$("rob-title-overlap")) {
      A.$("rob-title-overlap").textContent = `5b. Sobreposição de Carteiras — Jaccard (${tipoKey === "Centrais" ? "Centrais" : "Periféricas"} K=10)`;
    }

    // 5b. Overlap / Jaccard Heatmap
    if (rb.overlap_pares_k10) {
      const sub = rb.overlap_pares_k10.filter((r) => r.Tipo === tipoKey);
      const zMat = mods.map((a) => mods.map((b) => {
        if (a === b) return 1.0;
        const r = sub.find((x) => (x.Modelo_A === a && x.Modelo_B === b) || (x.Modelo_A === b && x.Modelo_B === a));
        return r ? r.Jaccard_Mean : null;
      }));
      Plotly.newPlot("chart-rob-overlap", [{
        x: mods, y: mods, z: zMat, type: "heatmap", colorscale: "Viridis", zmin: 0, zmax: 1,
        texttemplate: "%{z:.2f}",
      }], A.plotThemeLayout({ margin: { l: rLeft(96), r: 16, t: 16, b: 84 } }), A.PLOT_CFG);
    }

    // 4b. Autocorrelação temporal lag-1 do ranking
    if (rb.rank_autocorr) {
      Plotly.newPlot("chart-rob-autocorr", [
        { x: rb.rank_autocorr.map((r) => r.Modelo), y: rb.rank_autocorr.map((r) => r.Autocorr_Spearman_Mean), name: "Spearman lag-1", type: "bar", marker: { color: "#2563eb" } },
        { x: rb.rank_autocorr.map((r) => r.Modelo), y: rb.rank_autocorr.map((r) => r.Autocorr_Kendall_Mean), name: "Kendall lag-1", type: "bar", marker: { color: "#0d9488" } },
      ], A.plotThemeLayout({
        barmode: "group",
        margin: { l: 50, r: 16, t: 16, b: 84 },
        yaxis: { ...A.plotThemeLayout().yaxis, title: "Correlação lag-1", range: [0, 1.05] },
      }), A.PLOT_CFG);
    }

    // 1b. Série temporal k*(t)
    if (rb.dominant_serie) {
      Plotly.newPlot("chart-rob-dom-series", ["PMFG", "MST"].map((tp, i) => {
        const rows = rb.dominant_serie.filter((r) => r.Topologia === tp);
        return {
          x: rows.map((r) => r.data_portfolio_inicial),
          y: rows.map((r) => r.best_k),
          name: `${tp} (k*)`,
          type: "scatter",
          mode: "lines+markers",
          marker: { size: 4 },
          line: { width: 1.4, color: A.PALETTE[i] },
        };
      }), A.plotThemeLayout({
        yaxis: { ...A.plotThemeLayout().yaxis, title: "Camada dominante k* (0..9)", dtick: 1, range: [-0.3, 9.3] },
      }), A.PLOT_CFG);
    }

    // 8. Pacote C — Termômetro de Risco Sistêmico (lambda_max / N e rho_bar vs drawdown)
    const extra = window.__PORTFOLIO_EXTRA__;
    const mktExtra = extra && extra.markets ? extra.markets[A.STATE.mkt] : null;
    if (mktExtra && mktExtra.spectral) {
      A.$("card-rob-spectral").style.display = "block";
      const sp = mktExtra.spectral;
      Plotly.newPlot("chart-rob-spectral", [
        { x: sp.dates, y: sp.lam_norm, name: "λ_max(t) / N", type: "scatter", mode: "lines", line: { color: "#dc2626", width: 2.1 }, yaxis: "y" },
        { x: sp.dates, y: sp.mean_rho, name: "Correlação média ρ̄(t)", type: "scatter", mode: "lines", line: { color: "#2563eb", width: 1.6, dash: "dash" }, yaxis: "y" },
        { x: sp.dates, y: sp.ind_dd.map((v) => v * 100), name: "Drawdown Índice (%)", type: "scatter", mode: "lines", fill: "tozeroy", line: { color: "#d97706", width: 1.2 }, fillcolor: "rgba(217,119,6,0.14)", yaxis: "y2" },
      ], A.plotThemeLayout({
        yaxis: { ...A.plotThemeLayout().yaxis, title: "Risco Sistêmico (0–1)" },
        yaxis2: { title: "Drawdown (%)", overlaying: "y", side: "right", showgrid: false, tickfont: { color: "#d97706" } },
      }), A.PLOT_CFG);
    } else if (A.$("card-rob-spectral")) {
      A.$("card-rob-spectral").style.display = "none";
    }

    // 9. Pacote C — Laboratório Adaptativo por Regime
    if (mktExtra && mktExtra.adaptive && mktExtra.adaptive.length > 0) {
      A.$("card-rob-adaptive").style.display = "block";
      const ad = mktExtra.adaptive;
      const datesW = [A.STATE.data.dates[0], ...A.STATE.data.windows.map((w) => w[2])];
      const top = ad.slice().sort((a, b) => b.adapt_sharpe - a.adapt_sharpe)[0];
      Plotly.newPlot("chart-rob-adaptive", [
        { x: datesW, y: top.adapt_curve, name: `Adaptativa (${top.model})`, type: "scatter", mode: "lines", line: { color: "#7c3aed", width: 2.4 } },
        { x: datesW, y: top.perif_curve, name: `${top.model} Periféricas_10`, type: "scatter", mode: "lines", line: { color: "#0d9488", width: 1.6, dash: "dot" } },
        { x: datesW, y: top.cent_curve, name: `${top.model} Centrais_10`, type: "scatter", mode: "lines", line: { color: "#2563eb", width: 1.6, dash: "dash" } },
      ], A.plotThemeLayout({
        yaxis: { ...A.plotThemeLayout().yaxis, title: "Patrimônio Base 100 (janelas 25 d)" },
      }), A.PLOT_CFG);

      A.$("table-rob-adaptive").innerHTML = `
        <thead>
          <tr>
            <th>Modelo Base</th>
            <th class="num">% Tempo em Centrais</th>
            <th class="num">Sharpe Adapt.</th>
            <th class="num">Sharpe Perif.</th>
            <th class="num">Sharpe Cent.</th>
            <th class="num">Sharpe Híbr.</th>
            <th class="num">CAGR Adapt.</th>
            <th class="num">MaxDD Adapt.</th>
          </tr>
        </thead>
        <tbody>
          ${ad.map((r) => {
            const best = Math.max(r.adapt_sharpe, r.perif_sharpe, r.cent_sharpe);
            return `<tr>
              <td><strong>${r.model}</strong></td>
              <td class="num">${A.fmtPct(r.pct_centrais, 1)}</td>
              <td class="num ${r.adapt_sharpe >= best - 1e-4 ? "pos" : ""}"><strong>${A.fmtNum(r.adapt_sharpe, 3)}</strong></td>
              <td class="num">${A.fmtNum(r.perif_sharpe, 3)}</td>
              <td class="num">${A.fmtNum(r.cent_sharpe, 3)}</td>
              <td class="num">${r.hib_sharpe !== null ? A.fmtNum(r.hib_sharpe, 3) : "—"}</td>
              <td class="num">${A.fmtPct(r.adapt_cagr, 2)}</td>
              <td class="num neg">${A.fmtPct(r.adapt_maxdd, 1)}</td>
            </tr>`;
          }).join("")}
        </tbody>`;
    } else if (A.$("card-rob-adaptive")) {
      A.$("card-rob-adaptive").style.display = "none";
    }
  }

  // =========================================================================
  // PACOTE B — SIMULADOR GLOBAL (AME + BRA + EUR) & APORTE
  // =========================================================================
  let glPopulated = false;

  function populateGlobalSelectors() {
    const A = api();
    const mkts = ["AME", "BRA", "EUR"].filter((m) => A.STATE.allMarkets[m]);
    if (mkts.length < 2) return;
    mkts.forEach((m) => {
      const sel = A.$(`gl-port-${m.toLowerCase()}`);
      if (!sel) return;
      const ports = A.STATE.allMarkets[m].portfolios;
      sel.innerHTML = ports.map((p) => `<option value="${p.id}">${p.label} (SR ${A.fmtNum(p.metrics.sharpe, 3)})</option>`).join("");
      const def = ports.find((p) => p.tipo !== "Benchmark" && p.k === 10) || ports[0];
      sel.value = def.id;
    });
    const yrSel = A.$("gl-start-year");
    if (yrSel && A.STATE.allMarkets.AME) {
      const anos = A.STATE.allMarkets.AME.meta.anos.filter((y) => Number(y) <= 2023);
      yrSel.innerHTML = anos.map((y) => `<option value="${y}">${y}</option>`).join("");
      yrSel.value = anos[0];
    }
    glPopulated = true;
  }

  function renderMMGlobal() {
    const A = api();
    const mkts = ["AME", "BRA", "EUR"].filter((m) => A.STATE.allMarkets[m]);
    if (mkts.length < 3) return;
    if (!glPopulated) populateGlobalSelectors();

    const wRaw = {
      AME: Math.max(0, Number(A.$("gl-w-ame").value) || 0),
      BRA: Math.max(0, Number(A.$("gl-w-bra").value) || 0),
      EUR: Math.max(0, Number(A.$("gl-w-eur").value) || 0),
    };
    const wSum = wRaw.AME + wRaw.BRA + wRaw.EUR || 1;
    const w = { AME: wRaw.AME / wSum, BRA: wRaw.BRA / wSum, EUR: wRaw.EUR / wSum };
    A.$("gl-weight-note").textContent = `Pesos normalizados: AME ${(w.AME * 100).toFixed(0)}% • BRA ${(w.BRA * 100).toFixed(0)}% • EUR ${(w.EUR * 100).toFixed(0)}%`;

    const cap = Math.max(100, Number(A.$("gl-capital").value) || 10000);
    const startYear = String(A.$("gl-start-year").value || "2009");

    // Calendário comum usando datas de AME filtradas pelo ano de início
    const baseDates = A.STATE.allMarkets.AME.dates.filter((dt) => dt.slice(0, 4) >= startYear);
    if (baseDates.length < 10) return;

    const alignedVal = {};
    const alignedRet = {};
    const portsSel = {};
    mkts.forEach((m) => {
      const d = A.STATE.allMarkets[m];
      const pid = A.$(`gl-port-${m.toLowerCase()}`).value;
      const p = d.portfolios.find((x) => x.id === pid) || d.portfolios[0];
      portsSel[m] = p;
      const cv = A.getEffectiveCurve(p, A.STATE.txBps, d);
      // Mapa com last-known carry-forward
      const arr = [];
      let j = 0;
      for (let i = 0; i < baseDates.length; i++) {
        const dt = baseDates[i];
        while (j + 1 < d.dates.length && d.dates[j + 1] <= dt) j++;
        arr.push(cv[j]);
      }
      const v0 = arr[0] || 1;
      alignedVal[m] = arr.map((v) => v / v0);
      const rets = [];
      for (let i = 1; i < arr.length; i++) rets.push(arr[i - 1] > 0 ? arr[i] / arr[i - 1] - 1 : 0);
      alignedRet[m] = rets;
    });

    // Curva combinada com rebalanceamento implícito diário dos retornos ponderados
    const globCurve = [cap];
    const globRet = [];
    for (let i = 0; i < baseDates.length - 1; i++) {
      const r = w.AME * alignedRet.AME[i] + w.BRA * alignedRet.BRA[i] + w.EUR * alignedRet.EUR[i];
      globRet.push(r);
      globCurve.push(globCurve[i] * (1 + r));
    }

    const yrs = Math.max(0.5, (new Date(baseDates[baseDates.length - 1]) - new Date(baseDates[0])) / (365.25 * 86400000));
    const ptsPerYr = (baseDates.length - 1) / yrs;
    const statsOf = (rets, cv) => {
      const cum = cv[cv.length - 1] / cv[0] - 1;
      const cagr = Math.pow(Math.max(1e-6, 1 + cum), 1 / yrs) - 1;
      const vol = std(rets) * Math.sqrt(ptsPerYr);
      const sr = vol > 1e-12 ? cagr / vol : 0;
      const dd = A.computeDrawdown(cv);
      const maxdd = Math.min(...dd);
      return { final: cv[cv.length - 1], cum, cagr, vol, sr, maxdd };
    };

    const gSt = statsOf(globRet, globCurve);
    const mSt = {};
    mkts.forEach((m) => { mSt[m] = statsOf(alignedRet[m], alignedVal[m].map((x) => x * cap)); });
    const wAvgVol = w.AME * mSt.AME.vol + w.BRA * mSt.BRA.vol + w.EUR * mSt.EUR.vol;
    const divGain = wAvgVol - gSt.vol;

    A.$("gl-kpis").innerHTML = [
      { l: "Patrimônio Final Global", v: gSt.final.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 0 }), s: `Aporte: ${cap.toLocaleString("pt-BR")} • Acum. ${A.fmtPct(gSt.cum, 1)}`, c: A.clsSign(gSt.cum) },
      { l: "CAGR Global", v: A.fmtPct(gSt.cagr, 2), s: `${baseDates[0]} → ${baseDates[baseDates.length - 1]}`, c: A.clsSign(gSt.cagr) },
      { l: "Sharpe Global", v: A.fmtNum(gSt.sr, 3), s: `Custos: ${A.STATE.txBps} bps`, c: "pos" },
      { l: "Volatilidade Global", v: A.fmtPct(gSt.vol, 2), s: `Média isolada: ${A.fmtPct(wAvgVol, 2)}` },
      { l: "Redução de Risco (Diversif.)", v: A.fmtPct(divGain, 2), s: "Queda de vol via 3 mercados", c: divGain > 0 ? "pos" : "" },
      { l: "Max Drawdown Global", v: A.fmtPct(gSt.maxdd, 1), s: `AME ${A.fmtPct(mSt.AME.maxdd, 1)} • BRA ${A.fmtPct(mSt.BRA.maxdd, 1)}`, c: "neg" },
    ].map((x) => `
      <div class="kpi-card">
        <div class="kpi-label">${x.l}</div>
        <div class="kpi-val ${x.c || ""}">${x.v}</div>
        <div class="kpi-sub">${x.s}</div>
      </div>`).join("");

    Plotly.newPlot("chart-gl-curve", [
      { x: baseDates, y: globCurve, name: "Portfólio Global", type: "scatter", mode: "lines", line: { color: "#7c3aed", width: 2.8 } },
      ...mkts.map((m) => ({
        x: baseDates, y: alignedVal[m].map((v) => v * cap), name: `${m} (${portsSel[m].label})`,
        type: "scatter", mode: "lines", line: { color: A.MKT_COLORS[m], width: 1.5, dash: "dot" }, opacity: 0.85,
      })),
    ], A.plotThemeLayout({
      yaxis: { ...A.plotThemeLayout().yaxis, title: "Valor do Aporte" },
    }), A.PLOT_CFG);

    // Correlação 3×3
    const pearson = (a, b) => {
      const ma = mean(a), mb = mean(b);
      let num = 0, da = 0, db = 0;
      for (let i = 0; i < a.length; i++) {
        const xa = a[i] - ma, xb = b[i] - mb;
        num += xa * xb; da += xa * xa; db += xb * xb;
      }
      return (da > 0 && db > 0) ? num / Math.sqrt(da * db) : 0;
    };
    const corrMat = mkts.map((a) => mkts.map((b) => a === b ? 1 : pearson(alignedRet[a], alignedRet[b])));
    Plotly.newPlot("chart-gl-corr", [{
      x: mkts, y: mkts, z: corrMat, type: "heatmap", colorscale: "RdYlBu", reversescale: true, zmin: 0, zmax: 1,
      texttemplate: "%{z:.2f}",
    }], A.plotThemeLayout({ margin: { l: 56, r: 20, t: 20, b: 48 } }), A.PLOT_CFG);

    const rowHTML = (lbl, st, peso) => `
      <tr>
        <td><strong>${lbl}</strong></td>
        <td class="num">${peso}</td>
        <td class="num">${st.final.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="num ${A.clsSign(st.cum)}">${A.fmtPct(st.cum, 1)}</td>
        <td class="num ${A.clsSign(st.cagr)}">${A.fmtPct(st.cagr, 2)}</td>
        <td class="num">${A.fmtPct(st.vol, 2)}</td>
        <td class="num"><strong>${A.fmtNum(st.sr, 3)}</strong></td>
        <td class="num neg">${A.fmtPct(st.maxdd, 1)}</td>
      </tr>`;

    A.$("table-gl-summary").innerHTML = `
      <thead><tr><th>Carteira</th><th class="num">Peso</th><th class="num">Valor Final</th><th class="num">Acum.</th><th class="num">CAGR</th><th class="num">Volat.</th><th class="num">Sharpe</th><th class="num">MaxDD</th></tr></thead>
      <tbody>
        ${rowHTML("🌐 Portfólio Global", gSt, "100%")}
        ${mkts.map((m) => rowHTML(`${m} — ${portsSel[m].label}`, mSt[m], `${(w[m] * 100).toFixed(0)}%`)).join("")}
      </tbody>`;
  }

  // =========================================================================
  // PACOTE B — BUSCA RÁPIDA (CTRL+K) & COPIAR LINK
  // =========================================================================
  let cmdIndex = [];
  let cmdActiveIdx = 0;

  function buildCmdIndex() {
    const A = api();
    const items = [
      { kind: "Modo", title: "ALL — Comparativo Intermercado", sub: "AME × BRA × EUR", act: () => { A.$("market-select").value = "ALL"; A.selectMarket("ALL"); } },
      { kind: "Aba", title: "Simulador Global & Aporte", sub: "Combinar AME + BRA + EUR", act: () => { A.$("market-select").value = "ALL"; A.selectMarket("ALL", "mm-global"); } },
      { kind: "Aba", title: "Sobre a Pesquisa & Conceitos", sub: "Dissertação FT/UNICAMP (2025)", act: () => A.switchTab("research") },
    ];
    if (A.STATE.manifest && A.STATE.manifest.markets) {
      A.STATE.manifest.markets.forEach((m) => {
        items.push({ kind: "Mercado", title: `${m.mkt} — ${m.nome}`, sub: `${m.n_acoes} ações • ${m.n_carteiras} carteiras`, act: () => { A.$("market-select").value = m.mkt; A.selectMarket(m.mkt); } });
      });
    }
    if (A.STATE.data) {
      A.STATE.data.portfolios.forEach((p) => {
        items.push({ kind: "Carteira", title: p.label, sub: `${A.STATE.mkt} • Sharpe ${A.fmtNum(p.metrics.sharpe, 3)}`, act: () => A.openPortfolio(p.id) });
      });
      A.STATE.data.stocks.forEach((s) => {
        items.push({ kind: "Ação", title: s.ticker, sub: `${A.STATE.mkt} • ${s.app_total_k10} jan. (K=10)`, act: () => A.openStock(s.ticker) });
      });
    }
    return items;
  }

  function renderCmdResults() {
    const A = api();
    const q = (A.$("cmd-input").value || "").trim().toLowerCase();
    const res = cmdIndex.filter((it) => !q || it.title.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q) || it.kind.toLowerCase().includes(q)).slice(0, 20);
    cmdActiveIdx = Math.min(cmdActiveIdx, Math.max(0, res.length - 1));
    A.$("cmd-results").innerHTML = res.length
      ? res.map((it, i) => `
          <button type="button" class="cmd-item ${i === cmdActiveIdx ? "active" : ""}" data-cmd-idx="${i}">
            <span><strong>${it.title}</strong> <span class="cmd-item-sub">• ${it.sub}</span></span>
            <span class="badge">${it.kind}</span>
          </button>`).join("")
      : '<div style="padding:14px;color:var(--text-muted);font-size:13px;">Nenhum resultado encontrado.</div>';
    A.$("cmd-results").querySelectorAll("[data-cmd-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = res[Number(btn.dataset.cmdIdx)];
        closeCmd();
        if (it) it.act();
      });
    });
    return res;
  }

  function openCmd() {
    const A = api();
    cmdIndex = buildCmdIndex();
    cmdActiveIdx = 0;
    A.$("cmd-modal").style.display = "flex";
    A.$("cmd-input").value = "";
    renderCmdResults();
    setTimeout(() => A.$("cmd-input").focus(), 20);
  }

  function closeCmd() {
    api().$("cmd-modal").style.display = "none";
  }

  // =========================================================================
  // INICIALIZAÇÃO DE LISTENERS DOS PACOTES A, B E C
  // =========================================================================
  let enhInitialized = false;

  function init() {
    if (enhInitialized) return;
    const A = api();
    if (!A) return;
    enhInitialized = true;

    // A: custos globais no comparador e no modo ALL
    if (A.$("mm-tx-bps")) {
      A.$("mm-tx-bps").addEventListener("change", () => A.setTxBps(A.$("mm-tx-bps").value, true));
    }
    if (A.$("cmp-tx-badge")) {
      A.$("cmp-tx-badge").addEventListener("click", () => {
        const cycle = [0, 10, 20, 30];
        const idx = cycle.indexOf(A.STATE.txBps);
        A.setTxBps(cycle[(idx + 1) % cycle.length], true);
      });
    }
    if (A.$("stock-map-model")) {
      A.$("stock-map-model").addEventListener("change", onRenderStock);
    }

    // C: coloração por setor + animação do grafo
    if (A.$("net-color-mode")) {
      A.$("net-color-mode").addEventListener("change", () => A.renderNetworkGraph());
    }
    const playBtn = A.$("btn-net-play");
    if (playBtn) {
      playBtn.addEventListener("click", () => {
        if (playTimer) {
          clearInterval(playTimer);
          playTimer = null;
          playBtn.textContent = "▶ Animar";
          playBtn.classList.remove("playing");
        } else {
          playBtn.textContent = "⏸ Pausar";
          playBtn.classList.add("playing");
          playTimer = setInterval(() => {
            const sel = A.$("net-snap");
            if (!sel || !sel.options.length) return;
            sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length;
            A.renderNetworkGraph();
          }, 900);
        }
      });
    }

    // B: copiar link direto da visão atual
    const copyLinkBtn = A.$("btn-copy-link");
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener("click", () => {
        A.syncUrlHash();
        const url = window.location.href;
        const ok = () => {
          copyLinkBtn.textContent = "✓ Copiado!";
          copyLinkBtn.classList.add("btn-copy-ok");
          setTimeout(() => {
            copyLinkBtn.textContent = "🔗 Copiar link";
            copyLinkBtn.classList.remove("btn-copy-ok");
          }, 2000);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(ok).catch(ok);
        } else {
          const ta = document.createElement("textarea");
          ta.value = url; document.body.appendChild(ta); ta.select();
          try { document.execCommand("copy"); } catch (e) {}
          document.body.removeChild(ta); ok();
        }
      });
    }

    // B: Busca rápida Ctrl+K
    if (A.$("btn-open-cmd")) A.$("btn-open-cmd").addEventListener("click", openCmd);
    if (A.$("btn-close-cmd")) A.$("btn-close-cmd").addEventListener("click", closeCmd);
    if (A.$("cmd-modal")) {
      A.$("cmd-modal").addEventListener("click", (ev) => { if (ev.target === A.$("cmd-modal")) closeCmd(); });
    }
    if (A.$("cmd-input")) {
      A.$("cmd-input").addEventListener("input", () => { cmdActiveIdx = 0; renderCmdResults(); });
      A.$("cmd-input").addEventListener("keydown", (ev) => {
        const res = renderCmdResults();
        if (ev.key === "ArrowDown") { ev.preventDefault(); cmdActiveIdx = Math.min(res.length - 1, cmdActiveIdx + 1); renderCmdResults(); }
        else if (ev.key === "ArrowUp") { ev.preventDefault(); cmdActiveIdx = Math.max(0, cmdActiveIdx - 1); renderCmdResults(); }
        else if (ev.key === "Enter" && res[cmdActiveIdx]) { ev.preventDefault(); const it = res[cmdActiveIdx]; closeCmd(); it.act(); }
        else if (ev.key === "Escape") { closeCmd(); }
      });
    }
    document.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        openCmd();
      } else if (ev.key === "Escape" && A.$("cmd-modal") && A.$("cmd-modal").style.display !== "none") {
        closeCmd();
      }
    });

    // B: Simulador Global listeners
    ["gl-port-ame", "gl-port-bra", "gl-port-eur", "gl-w-ame", "gl-w-bra", "gl-w-eur", "gl-capital", "gl-start-year"].forEach((id) => {
      if (A.$(id)) A.$(id).addEventListener("change", renderMMGlobal);
    });
    document.querySelectorAll("[data-gl-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pr = btn.dataset.glPreset;
        if (pr === "eq") { A.$("gl-w-ame").value = 33; A.$("gl-w-bra").value = 33; A.$("gl-w-eur").value = 34; }
        else if (pr === "dev") { A.$("gl-w-ame").value = 45; A.$("gl-w-bra").value = 10; A.$("gl-w-eur").value = 45; }
        else if (pr === "champs") {
          if (A.STATE.allMarkets.AME) A.$("gl-port-ame").value = "MEAN_PMFG__Perifericas_10";
          if (A.STATE.allMarkets.BRA) A.$("gl-port-bra").value = "SAM_PMFG__Hibrida_10_10";
          if (A.STATE.allMarkets.EUR) A.$("gl-port-eur").value = "SAM_PMFG__Centrais_10";
          A.$("gl-w-ame").value = 40; A.$("gl-w-bra").value = 30; A.$("gl-w-eur").value = 30;
        } else if (pr === "indices") {
          ["ame", "bra", "eur"].forEach((m) => { A.$(`gl-port-${m}`).value = "INDICE"; });
        }
        renderMMGlobal();
      });
    });
  }

  window.__PORTFOLIO_ENH__ = {
    init,
    onRenderPortfolio,
    onRenderStock,
    onRenderRobustness,
    renderMMGlobal,
  };

  // Corrige condição de corrida com scripts defer: se app.js já executou init()
  // antes de enhancements.js carregar, inicializa imediatamente aqui.
  if (window.__PORTFOLIO_APP__) {
    init();
  }
})();
