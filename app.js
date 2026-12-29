/* Explorador Interativo de Carteiras e Atribuição por Ação (Multi-Mercado) */
(function () {
  "use strict";

  const STATE = {
    manifest: window.__PORTFOLIO_MANIFEST__ || null,
    mkt: null,
    data: null,
    allMarkets: {},
    isMultiMarket: false,
    portMap: {},
    stockMap: {},
    activeTab: "overview",
    selectedPortId: null,
    selectedTicker: null,
    txBps: 0,
    networks: window.__PORTFOLIO_NETWORKS__ || null,
    skipHashSync: false,
    sorts: {
      overview: { col: "sharpe", dir: -1 },
      portContrib: { col: "dV", dir: -1 },
      stockPorts: { col: "n_janelas", dir: -1 },
      allStocks: { col: "app_total_k10", dir: -1 },
      stats: { col: "dsr", dir: -1 },
      mmRanking: { col: "avg_rank", dir: 1 },
    },
    renderedTabs: {},
  };

  const MKT_COLORS = {
    AME: "#2563eb",
    BRA: "#0d9488",
    EUR: "#d97706",
  };

  const MM_METRICS = {
    sharpe: { key: "sharpe", label: "Sharpe Ratio", higherBetter: true, fmt: (v) => fmtNum(v, 3), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtNum(v, 3) },
    sortino: { key: "sortino", label: "Sortino Ratio", higherBetter: true, fmt: (v) => fmtNum(v, 3), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtNum(v, 3) },
    calmar: { key: "calmar", label: "Calmar Ratio", higherBetter: true, fmt: (v) => fmtNum(v, 3), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtNum(v, 3) },
    ann_ret: { key: "ann_ret", label: "CAGR", higherBetter: true, fmt: (v) => fmtPct(v, 2), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtPct(v, 2) },
    ann_vol: { key: "ann_vol", label: "Volatilidade Anual.", higherBetter: false, fmt: (v) => fmtPct(v, 2), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtPct(v, 2) },
    max_dd: { key: "max_dd", label: "Max Drawdown", higherBetter: true, fmt: (v) => fmtPct(v, 1), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtPct(v, 1) },
    cvar_95: { key: "cvar_95", label: "CVaR (95%)", higherBetter: true, fmt: (v) => fmtPct(v, 2), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtPct(v, 2) },
    alpha_ann: { key: "alpha_ann", label: "Alpha Anual.", higherBetter: true, fmt: (v) => fmtPct(v, 2), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtPct(v, 2) },
    ir: { key: "ir", label: "Information Ratio", higherBetter: true, fmt: (v) => fmtNum(v, 2), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtNum(v, 2) },
    turnover: { key: "turnover", label: "Turnover Mensal", higherBetter: false, fmt: (v) => fmtPct(v, 1), fmtDiff: (v) => (v >= 0 ? "+" : "") + fmtPct(v, 1) },
  };

  const PALETTE = [
    "#0f2b5b", "#0d9488", "#d97706", "#dc2626", "#7c3aed",
    "#2563eb", "#059669", "#ea580c", "#db2777", "#475569",
  ];

  // Notas contextuais derivadas da dissertação publicada (FT/UNICAMP, 2025)
  const THESIS_MARKET_NOTES = {
    AME: {
      tag: "Contexto da Dissertação • Estados Unidos (S&P 100)",
      text: "Na dissertação publicada (FT/UNICAMP, 2025), o mercado americano representa o cenário de <strong>mercado desenvolvido maduro</strong> (alta liquidez e volatilidade média &lt; 20% em ciclo estrutural de alta pós-2009). Nesse ambiente, a literatura e os resultados da pesquisa apontam vantagem estrutural para carteiras <strong>Periféricas</strong> (menor correlação sistêmica e maior diversificação) e consistência dos modelos dinâmicos com filtragem <strong>GPMF (PMFG)</strong> frente aos estáticos.",
    },
    BRA: {
      tag: "Contexto da Dissertação • Brasil (IBrA / Ibovespa)",
      text: "O mercado brasileiro é o eixo original de <strong>mercado emergente</strong> da dissertação (volatilidade mais elevada, ~21–24%, juros estruturalmente altos e concentração setorial em commodities e bancos). Na pesquisa publicada, o padrão dos mercados desenvolvidos se <strong>inverte</strong>: ações <strong>Centrais</strong> frequentemente atuam como âncoras defensivas de qualidade e liquidez, superando as periféricas em preservação de capital e eficiência.",
    },
    EUR: {
      tag: "Contexto da Dissertação • Europa (STOXX Europe / EURO STOXX 50)",
      text: "Na dissertação, a Europa funciona como segundo <strong>mercado desenvolvido</strong>, porém com tendência de índice bem menos acentuada que os EUA ao longo de 2009–2024 (períodos laterais e crises soberanas). Esse regime favorece estratégias capazes de filtrar ruído sistêmico e explorar a dualidade entre o <strong>MSE (SEM)</strong> — <em>“Generalista Robusto”</em> — e o <strong>MSA (SAM)</strong> — <em>“Especialista”</em>.",
    },
  };

  function renderOverviewThesisNote(mkt) {
    const el = $("ov-thesis-note");
    if (!el) return;
    const note = THESIS_MARKET_NOTES[mkt] || THESIS_MARKET_NOTES.AME;
    el.innerHTML = `
      <div class="thesis-callout-head">
        <span class="thesis-tag">${note.tag}</span>
        <button type="button" class="link-btn" data-jump-tab="research">Ver ficha da dissertação e 6 perguntas de pesquisa →</button>
      </div>
      <p>${note.text}</p>`;
  }

  function renderPortfolioThesisNote(port) {
    const el = $("port-thesis-note");
    if (!el || !port) return;
    let modelMsg = "";
    if (port.origem === "SEM") {
      modelMsg = "<strong>SEM (MSE — Matriz Supra-Evolutiva):</strong> classificado na dissertação como <em>“O Generalista Robusto”</em> por incorporar acoplamento temporal causal <code>W</code>, mantendo consistência entre carteiras centrais e periféricas.";
    } else if (port.origem === "SAM") {
      modelMsg = "<strong>SAM (MSA — Matriz Supra-Adjacente Diagonal):</strong> contribuição original da dissertação (<code>W = 0</code>), classificado como <em>“O Especialista”</em> — tende a brilhar em seleções centrais de sua camada dominante <code>k*</code>, podendo perder estabilidade na periferia.";
    } else if (port.origem === "Estatico") {
      modelMsg = "<strong>Estático (E_AGM / E_GPMF):</strong> agrega os 325 pregões em uma única rede sem evolução multicamadas. Na dissertação, atua como <em>baseline</em> estrutural sólido frente ao índice, mas ficou atrás dos modelos dinâmicos no ranking intermercado.";
    } else if (port.origem === "MEAN") {
      modelMsg = "<strong>MEAN (extensão pós-defesa):</strong> média aritmética simples (peso 1/10) dos autovetores das 10 janelas do bloco, sem acoplamento <code>W</code>. Testa diretamente se a propagação causal do <code>SEM (MSE)</code> supera uma agregação uniforme.";
    } else if (port.origem === "LAST") {
      modelMsg = "<strong>LAST (extensão pós-defesa):</strong> usa apenas a última janela (100 pregões), ignorando o histórico anterior do bloco. Mede o custo de ruído/turnover de uma estratégia míope de curto prazo.";
    } else {
      modelMsg = port.model === "Completa"
        ? "<strong>Carteira Completa (1/N):</strong> benchmark equiponderado usado na dissertação (respaldado por DeMiguel et al., 2007) para oferecer uma referência livre de viés de recomposição dos índices oficiais."
        : "<strong>Índice de Mercado:</strong> referência passiva oficial adotada na dissertação (S&amp;P 100 em <code>AME</code>, Ibovespa em <code>BRA</code> ou EURO STOXX 50 em <code>EUR</code>).";
    }

    let topoMsg = "";
    if (port.topo === "PMFG") {
      topoMsg = " Filtrada via <strong>GPMF (<code>PMFG</code>)</strong> (<em>3(N−2)</em> arestas), topologia vencedora na média intermercado da dissertação por preservar <em>cliques</em> locais.";
    } else if (port.topo === "MST") {
      topoMsg = " Filtrada via <strong>AGM (<code>MST</code>)</strong> (<em>N−1</em> arestas), integrada pela primeira vez em estruturas supra-temporais na dissertação.";
    }

    let tipoMsg = "";
    if (port.tipo === "Perifericas") {
      tipoMsg = " Foco <strong>Periférico (<code>-P</code>)</strong>: ativos de menor centralidade e menor correlação sistêmica (diversificação e potencial de retorno composto, sobretudo em mercados desenvolvidos).";
    } else if (port.tipo === "Centrais") {
      tipoMsg = " Foco <strong>Central (<code>-C</code>)</strong>: ativos de maior centralidade (mitigação de risco e volatilidade, destacando-se como âncoras defensivas no mercado emergente brasileiro).";
    } else if (port.tipo === "Hibrida") {
      tipoMsg = " Estratégia <strong>Híbrida (extensão pós-defesa)</strong>: recomendada explicitamente nas Conclusões da dissertação para combinar estabilidade central com diversificação periférica.";
    }

    const kMsg = port.tipo !== "Benchmark" && port.k !== 10
      ? ` Tamanho <strong>K = ${port.k}</strong> (extensão pós-defesa; o estudo principal da dissertação utilizou <code>K = 10</code>).`
      : "";

    el.innerHTML = `
      <div class="thesis-callout-head">
        <span class="thesis-tag">Leitura segundo a Dissertação • ${STATE.mkt || ""}</span>
        <button type="button" class="link-btn" data-jump-tab="research">Ver glossário De-Para →</button>
      </div>
      <p>${modelMsg}${topoMsg}${tipoMsg}${kMsg}</p>`;
  }

  // =========================================================================
  // UTILITÁRIOS DE FORMATAÇÃO E TEMA
  // =========================================================================
  const $ = (id) => document.getElementById(id);

  function fmtPct(v, d = 2) {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    return (v * 100).toFixed(d) + "%";
  }

  function fmtNum(v, d = 2) {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    return Number(v).toFixed(d);
  }

  function fmtMoney(v) {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    const sym = STATE.data ? STATE.data.meta.moeda : "$";
    const sign = v < 0 ? "-" : "";
    return `${sign}${sym} ${Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function clsSign(v) {
    if (v === null || v === undefined || Number.isNaN(v)) return "";
    return v > 0 ? "pos" : v < 0 ? "neg" : "";
  }

  function tipoPill(tipo) {
    if (tipo === "Perifericas") return '<span class="pill pill-perif">Periférica</span>';
    if (tipo === "Centrais") return '<span class="pill pill-cent">Central</span>';
    if (tipo === "Hibrida") return '<span class="pill pill-hib">Híbrida</span>';
    return '<span class="pill">Benchmark</span>';
  }

  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  function plotThemeLayout(extra = {}) {
    const dark = isDark();
    const grid = dark ? "rgba(148,163,184,0.16)" : "rgba(15,23,42,0.08)";
    const text = dark ? "#e2e8f0" : "#0f172a";
    const muted = dark ? "#94a3b8" : "#64748b";
    return Object.assign(
      {
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: { family: "Inter, sans-serif", size: 12, color: text },
        margin: { l: 56, r: 20, t: 24, b: 44 },
        xaxis: { gridcolor: grid, zerolinecolor: grid, tickfont: { color: muted } },
        yaxis: { gridcolor: grid, zerolinecolor: grid, tickfont: { color: muted } },
        legend: { orientation: "h", y: -0.2, font: { size: 11 } },
        hovermode: "closest",
      },
      extra
    );
  }

  const PLOT_CFG = { responsive: true, displaylogo: false };

  function computeDrawdown(curve) {
    let peak = curve[0] || 1;
    return curve.map((v) => {
      if (v > peak) peak = v;
      return (v - peak) / peak;
    });
  }

  function parseContribRow(arr) {
    const tk = STATE.data.tickers[arr[0]];
    const st = STATE.stockMap[tk];
    return {
      idx: arr[0],
      ticker: tk,
      n_janelas: arr[1],
      pct_janelas: arr[2],
      n_pregoes: arr[3],
      max_streak: arr[4],
      primeira_janela: arr[5],
      ultima_janela: arr[6],
      hit_rate: arr[7],
      ret_medio_janela: arr[8],
      c_log: arr[9],
      pct_ret_log: arr[10],
      dV: arr[11],
      pct_lucro: arr[12],
      risk_share: arr[13],
      eff_log_janela: arr[14],
      melhor_janela_ret: arr[15],
      pior_janela_ret: arr[16],
      ret_em_carteira: arr[17],
      ret_buy_hold: st ? st.bh.cum_ret : null,
    };
  }

  function getHeldIndicesForWindow(port, wIdx) {
    if (!port || port.model === "Indice") return [];
    if (port.model === "Completa") return Array.from({ length: STATE.data.meta.n_acoes }, (_, i) => i);
    const md = STATE.data.models[port.model];
    if (!md) return [];
    const c20 = md.cent20[wIdx];
    const p20 = md.perif20[wIdx];
    if (port.tipo === "Perifericas") return p20.slice(0, port.k);
    if (port.tipo === "Centrais") return c20.slice(0, port.k);
    if (port.tipo === "Hibrida") {
      const half = Math.floor(port.k / 2);
      return c20.slice(0, half).concat(p20.slice(0, half));
    }
    return [];
  }

  function sortRows(rows, col, dir) {
    return rows.slice().sort((a, b) => {
      const va = a[col];
      const vb = b[col];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === "string" || typeof vb === "string") {
        return String(va).localeCompare(String(vb)) * dir;
      }
      return (va - vb) * dir;
    });
  }

  function updateSortIndicators(tableId, stateKey) {
    const cur = STATE.sorts[stateKey];
    if (!cur) return;
    document.querySelectorAll(`#${tableId} thead th[data-sort]`).forEach((th) => {
      th.classList.remove("sort-asc", "sort-desc");
      if (th.dataset.sort === cur.col) {
        th.classList.add(cur.dir >= 0 ? "sort-asc" : "sort-desc");
      }
    });
  }

  function bindTableSort(tableId, stateKey, onSort) {
    const ths = document.querySelectorAll(`#${tableId} thead th[data-sort]`);
    ths.forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.sort;
        const cur = STATE.sorts[stateKey];
        if (cur.col === col) {
          cur.dir *= -1;
        } else {
          cur.col = col;
          cur.dir = typeof col === "string" && ["ticker", "label", "topo", "tipo", "top_port_freq", "top_port_contrib", "pos", "avg_rank"].includes(col) ? 1 : -1;
        }
        updateSortIndicators(tableId, stateKey);
        onSort();
      });
    });
    updateSortIndicators(tableId, stateKey);
  }

  function downloadCSV(filename, headers, rows) {
    const esc = (v) => {
      if (v === null || v === undefined) return "";
      const s = String(v);
      return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const csv = "\uFEFF" + [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // =========================================================================
  // SIMULADOR INTERATIVO DE CUSTOS DE TRANSAÇÃO (0..50 BPS) E DEEP-LINKING
  // =========================================================================
  function getMarketYears(data) {
    if (!data || !data.meta) return 15;
    const d0 = new Date(data.meta.data_inicio);
    const d1 = new Date(data.meta.data_fim);
    const yrs = (d1 - d0) / (365.25 * 86400000);
    return yrs > 0.5 ? yrs : 15;
  }

  function getEffectiveMetrics(port, bps = STATE.txBps, data = STATE.data) {
    if (!port) return null;
    if (!bps || bps <= 0 || port.tipo === "Benchmark") return port.metrics;
    const m = port.metrics;
    const nWin = data.meta.n_janelas;
    const yrs = getMarketYears(data);
    const turn = m.turnover || 0;
    const costPerWin = turn * (bps / 10000);
    const factor = Math.pow(Math.max(1e-6, 1 - costPerWin), nWin);
    const grossMult = 1 + (m.cum_ret || 0);
    const netMult = grossMult * factor;
    const netCum = netMult - 1;
    // Subtrai o arrasto anualizado exato diretamente de ann_ret para preservar a
    // convenção de anualização do pipeline (onde sharpe === ann_ret / ann_vol).
    const annDrag = (nWin / yrs) * (-Math.log(Math.max(1e-6, 1 - costPerWin)));
    const netAnn = (m.ann_ret || 0) - annDrag;
    const vol = m.ann_vol || 1e-6;
    const ratioSR = (m.ann_ret && Math.abs(m.ann_ret) > 1e-9) ? (netAnn / m.ann_ret) : 1;
    const v0 = data.meta.capital_inicial;
    const netFinal = v0 * netMult;
    return Object.assign({}, m, {
      cum_ret: netCum,
      ann_ret: netAnn,
      sharpe: netAnn / vol,
      sortino: m.sortino !== null && m.sortino !== undefined ? m.sortino * ratioSR : null,
      calmar: m.calmar !== null && m.calmar !== undefined ? m.calmar * ratioSR : null,
      alpha_ann: (m.alpha_ann !== null && m.alpha_ann !== undefined) ? (m.alpha_ann - annDrag) : null,
      final_val: netFinal,
      profit: netFinal - v0,
    });
  }

  function getEffectiveCurve(port, bps = STATE.txBps, data = STATE.data) {
    if (!port || !bps || bps <= 0 || port.tipo === "Benchmark") return port ? port.curve : [];
    const turn = port.metrics.turnover || 0;
    const costPerWin = turn * (bps / 10000);
    const nWin = data.meta.n_janelas;
    const L = Math.max(1, port.curve.length - 1);
    return port.curve.map((v, i) => v * Math.pow(Math.max(1e-6, 1 - costPerWin), nWin * (i / L)));
  }

  function setTxBps(bps, reRender = true) {
    const val = Math.max(0, Math.min(50, Math.round(Number(bps) || 0)));
    STATE.txBps = val;
    const slider = $("tx-bps");
    if (slider) slider.value = String(val);
    const badge = $("tx-bps-badge");
    if (badge) {
      badge.textContent = val === 0 ? "0 bps (Bruto)" : `${val} bps (Líquido)`;
      badge.className = val === 0 ? "badge badge-ok" : "badge badge-warn";
    }
    const pBadge = $("port-tx-badge");
    if (pBadge) pBadge.textContent = val === 0 ? "Custos: 0 bps" : `Custos: ${val} bps (líq.)`;
    const cBadge = $("cmp-tx-badge");
    if (cBadge) cBadge.textContent = val === 0 ? "Custos: 0 bps" : `Custos: ${val} bps (líq.)`;
    const mmSel = $("mm-tx-bps");
    if (mmSel && [0, 10, 20, 30, 50].includes(val)) mmSel.value = String(val);
    document.querySelectorAll("[data-tx-preset]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.txPreset) === val);
    });
    if (reRender) {
      STATE.renderedTabs.overview = false;
      STATE.renderedTabs.portfolio = false;
      STATE.renderedTabs.compare = false;
      STATE.renderedTabs["mm-ranking"] = false;
      STATE.renderedTabs["mm-factors"] = false;
      STATE.renderedTabs["mm-global"] = false;
      if (["overview", "portfolio", "compare", "mm-ranking", "mm-factors", "mm-global"].includes(STATE.activeTab)) {
        renderActiveTab(true);
      }
      syncUrlHash();
    }
  }

  function syncUrlHash() {
    if (STATE.skipHashSync || !STATE.mkt) return;
    try {
      const params = new URLSearchParams();
      params.set("mkt", STATE.mkt);
      params.set("tab", STATE.activeTab);
      if (!STATE.isMultiMarket && STATE.activeTab === "portfolio" && STATE.selectedPortId) {
        params.set("port", STATE.selectedPortId);
      }
      if (!STATE.isMultiMarket && STATE.activeTab === "stock" && STATE.selectedTicker) {
        params.set("ticker", STATE.selectedTicker);
      }
      if (STATE.txBps > 0) {
        params.set("bps", String(STATE.txBps));
      }
      history.replaceState(null, "", "#" + params.toString());
    } catch (e) { /* Ignora restrições de history em alguns ambientes file:// */ }
  }

  function parseInitialHash() {
    try {
      const h = (window.location.hash || "").replace(/^#/, "");
      if (!h) return {};
      const p = new URLSearchParams(h);
      return {
        mkt: p.get("mkt"),
        tab: p.get("tab"),
        port: p.get("port"),
        ticker: p.get("ticker"),
        bps: p.get("bps"),
      };
    } catch (e) {
      return {};
    }
  }

  // =========================================================================
  // CARREGAMENTO DINÂMICO DE MERCADOS (FUNCIONA EM file:// E https://)
  // =========================================================================
  function loadMarketScript(mkt, fileJs) {
    return new Promise((resolve, reject) => {
      window.__PORTFOLIO_MARKETS__ = window.__PORTFOLIO_MARKETS__ || {};
      if (window.__PORTFOLIO_MARKETS__[mkt]) {
        resolve(window.__PORTFOLIO_MARKETS__[mkt]);
        return;
      }
      const s = document.createElement("script");
      s.src = fileJs;
      s.onload = () => resolve(window.__PORTFOLIO_MARKETS__[mkt]);
      s.onerror = () => reject(new Error(`Falha ao carregar ${fileJs}`));
      document.head.appendChild(s);
    });
  }

  async function selectAllMarkets() {
    const banner = $("loading-banner");
    banner.style.display = "block";
    banner.textContent = "Carregando os 3 mercados para comparação intermercado...";

    const entries = STATE.manifest.markets;
    const loaded = await Promise.all(entries.map((item) => loadMarketScript(item.mkt, item.file_js)));
    entries.forEach((item, idx) => { STATE.allMarkets[item.mkt] = loaded[idx]; });

    STATE.mkt = "ALL";
    STATE.isMultiMarket = true;
    STATE.renderedTabs = {};
    document.body.setAttribute("data-mode", "multi");

    const names = entries.map((e) => e.mkt).join(" × ");
    const totalPorts = loaded.reduce((acc, d) => acc + d.portfolios.length, 0);
    $("header-subtitle").textContent = `Comparativo Intermercado (${names}) • ${totalPorts} carteiras • Metodologia de Rankings da Dissertação`;
    $("footer-meta").textContent = `Modo Intermercado • ${entries.length} mercados carregados (${names})`;

    banner.style.display = "none";
    const validMultiTabs = ["mm-ranking", "mm-factors", "mm-stats", "mm-global", "research"];
    if (!validMultiTabs.includes(STATE.activeTab)) {
      switchTab("mm-ranking");
    } else {
      updateMMControlsVisibility(STATE.activeTab);
      renderActiveTab(true);
      syncUrlHash();
    }
  }

  function updateMMControlsVisibility(tabName) {
    const el = $("mm-controls");
    if (!el) return;
    el.style.display = (STATE.isMultiMarket && (tabName === "mm-ranking" || tabName === "mm-factors")) ? "flex" : "none";
  }

  async function selectMarket(mkt, targetTabAfterLoad) {
    if (mkt === "ALL") {
      await selectAllMarkets();
      return;
    }
    const banner = $("loading-banner");
    banner.style.display = "block";
    banner.textContent = `Carregando dados de ${mkt}...`;
    const item = STATE.manifest.markets.find((m) => m.mkt === mkt);
    if (!item) return;

    const data = await loadMarketScript(mkt, item.file_js);
    STATE.allMarkets[mkt] = data;
    STATE.mkt = mkt;
    STATE.data = data;
    STATE.isMultiMarket = false;
    document.body.setAttribute("data-mode", "single");
    updateMMControlsVisibility("overview");
    STATE.portMap = {};
    STATE.stockMap = {};
    data.portfolios.forEach((p) => { STATE.portMap[p.id] = p; });
    data.stocks.forEach((st) => { STATE.stockMap[st.ticker] = st; });
    STATE.renderedTabs = {};

    const m = data.meta;
    $("header-subtitle").textContent = `${m.nome} • ${m.n_acoes} ações • ${m.n_janelas} janelas out-of-sample • ${m.data_inicio} → ${m.data_fim}`;
    $("footer-meta").textContent = `Gerado em ${m.gerado_em} • Capital inicial: ${m.moeda} ${m.capital_inicial.toLocaleString("pt-BR")}`;

    populateSelectors();
    banner.style.display = "none";

    if (targetTabAfterLoad) {
      switchTab(targetTabAfterLoad);
    } else if (STATE.activeTab.startsWith("mm-")) {
      switchTab("overview");
    } else {
      renderActiveTab(true);
      syncUrlHash();
    }
  }

  function getFilteredPortfolioSelect() {
    const topo = $("pf-topo").value;
    const orig = $("pf-origem").value;
    const tipo = $("pf-tipo").value;
    const k = $("pf-k").value;
    const q = $("pf-search").value.trim().toLowerCase();

    return STATE.data.portfolios.filter((p) => {
      if (topo !== "ALL" && p.topo !== topo) return false;
      if (orig !== "ALL" && p.origem !== orig) return false;
      if (tipo !== "ALL" && p.tipo !== tipo) return false;
      if (k !== "ALL" && p.tipo !== "Benchmark" && String(p.k) !== k) return false;
      if (q && !p.label.toLowerCase().includes(q) && !p.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function refreshPortfolioSelect(keepCurrentIfValid = true) {
    const list = getFilteredPortfolioSelect();
    $("pf-count").textContent = `${list.length} ${list.length === 1 ? "opção" : "opções"}`;
    const sel = $("port-select");
    if (list.length === 0) {
      sel.innerHTML = '<option value="">Nenhuma carteira corresponde aos filtros</option>';
      return null;
    }
    sel.innerHTML = list.map((p) => `<option value="${p.id}">${p.label} (Sharpe ${fmtNum(p.metrics.sharpe, 3)})</option>`).join("");
    if (keepCurrentIfValid && STATE.selectedPortId && list.some((p) => p.id === STATE.selectedPortId)) {
      sel.value = STATE.selectedPortId;
    } else {
      STATE.selectedPortId = list[0].id;
      sel.value = STATE.selectedPortId;
    }
    return STATE.selectedPortId;
  }

  function populateSelectors() {
    const ports = STATE.data.portfolios;
    const optsPorts = ports.map((p) => `<option value="${p.id}">${p.label} (Sharpe ${fmtNum(p.metrics.sharpe, 3)})</option>`).join("");
    $("stock-overlay-port").innerHTML = ports.filter((p) => p.model !== "Indice" && p.model !== "Completa").map((p) => `<option value="${p.id}">${p.label}</option>`).join("");
    $("cmp-a").innerHTML = optsPorts;
    $("cmp-b").innerHTML = optsPorts;
    $("cmp-c").innerHTML = '<option value="">(Nenhuma)</option>' + optsPorts;
    $("cmp-d").innerHTML = '<option value="">(Nenhuma)</option>' + optsPorts;

    const bestNonBench = ports.find((p) => p.tipo === "Perifericas" && p.k === 10) || ports[0];
    const semPmfg = ports.find((p) => p.id === "SEM_PMFG__Perifericas_10") || ports[1] || bestNonBench;
    const semMst = ports.find((p) => p.id === "SEM_MST__Perifericas_10") || bestNonBench;
    const ind = ports.find((p) => p.id === "INDICE");

    STATE.selectedPortId = bestNonBench.id;
    refreshPortfolioSelect(true);
    $("stock-overlay-port").value = semMst ? semMst.id : bestNonBench.id;
    $("cmp-a").value = bestNonBench.id;
    $("cmp-b").value = semPmfg.id;
    if (ind) $("cmp-c").value = ind.id;
    if (ports.find((p) => p.id === "COMPLETA__N" + STATE.data.meta.n_acoes)) {
      $("cmp-d").value = "COMPLETA__N" + STATE.data.meta.n_acoes;
    }

    const stocksSorted = STATE.data.stocks.slice().sort((a, b) => a.ticker.localeCompare(b.ticker));
    $("stock-select").innerHTML = stocksSorted.map((s) => `<option value="${s.ticker}">${s.ticker} (${s.app_total_k10} jan. em K=10)</option>`).join("");
    const topFreqStock = STATE.data.stocks.slice().sort((a, b) => b.sum_contrib_k10 - a.sum_contrib_k10)[0];
    STATE.selectedTicker = topFreqStock ? topFreqStock.ticker : stocksSorted[0].ticker;
    $("stock-select").value = STATE.selectedTicker;

    $("reb-slider").max = STATE.data.meta.n_janelas;
    $("reb-slider").value = 1;

    // Popular snapshots do visualizador de rede para o mercado atual
    const netSnapSel = $("net-snap");
    if (netSnapSel && STATE.networks && STATE.networks[STATE.mkt]) {
      const snaps = STATE.networks[STATE.mkt].snapshots;
      netSnapSel.innerHTML = snaps.map((sn, idx) => `<option value="${idx}">${sn.label}</option>`).join("");
      netSnapSel.value = String(snaps.length - 1);
    }
  }

  // =========================================================================
  // NAVEGAÇÃO ENTRE ABAS
  // =========================================================================
  function switchTab(tabName) {
    STATE.activeTab = tabName;
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
    updateMMControlsVisibility(tabName);
    renderActiveTab(false);
    syncUrlHash();
  }

  function openPortfolio(pid) {
    const p = STATE.portMap[pid];
    if (!p) return;
    $("pf-topo").value = p.topo;
    $("pf-origem").value = p.origem;
    $("pf-tipo").value = p.tipo;
    $("pf-k").value = p.tipo === "Benchmark" ? "ALL" : String(p.k);
    $("pf-search").value = "";
    STATE.selectedPortId = pid;
    refreshPortfolioSelect(true);
    STATE.renderedTabs.portfolio = false;
    switchTab("portfolio");
  }

  function openStock(ticker) {
    if (!STATE.stockMap[ticker]) return;
    STATE.selectedTicker = ticker;
    $("stock-select").value = ticker;
    STATE.renderedTabs.stock = false;
    switchTab("stock");
  }

  function renderActiveTab(force) {
    if (!STATE.isMultiMarket && !STATE.data) return;
    if (STATE.isMultiMarket && Object.keys(STATE.allMarkets).length === 0) return;
    const t = STATE.activeTab;
    if (!force && STATE.renderedTabs[t]) {
      setTimeout(() => {
        document.querySelectorAll(`#tab-${t} .plot-box`).forEach((el) => {
          if (el.data) Plotly.Plots.resize(el);
        });
      }, 40);
      return;
    }
    if (t === "overview") renderOverview();
    else if (t === "portfolio") renderPortfolio();
    else if (t === "stock") renderStock();
    else if (t === "compare") renderCompare();
    else if (t === "robustness") renderRobustness();
    else if (t === "stats") renderStats();
    else if (t === "mm-ranking") renderMMRanking();
    else if (t === "mm-factors") renderMMFactors();
    else if (t === "mm-stats") renderMMStats();
    else if (t === "mm-global") { if (window.__PORTFOLIO_ENH__ && window.__PORTFOLIO_ENH__.renderMMGlobal) window.__PORTFOLIO_ENH__.renderMMGlobal(); }
    else if (t === "research") { /* Aba estática de conceitos e ficha da dissertação */ }
    STATE.renderedTabs[t] = true;
  }

  // =========================================================================
  // ABA 1: RANKING & VISÃO GERAL
  // =========================================================================
  function getFilteredOverview() {
    const topo = $("ov-topo").value;
    const orig = $("ov-origem").value;
    const tipo = $("ov-tipo").value;
    const k = $("ov-k").value;
    const q = $("ov-search").value.trim().toLowerCase();

    return STATE.data.portfolios.filter((p) => {
      if (topo !== "ALL" && p.topo !== topo) return false;
      if (orig !== "ALL" && p.origem !== orig) return false;
      if (tipo !== "ALL" && p.tipo !== tipo) return false;
      if (k !== "ALL" && p.tipo !== "Benchmark" && String(p.k) !== k) return false;
      if (q && !p.label.toLowerCase().includes(q) && !p.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function renderOverview() {
    const ports = STATE.data.portfolios;
    const effById = {};
    ports.forEach((p) => { effById[p.id] = getEffectiveMetrics(p); });
    const sortedByEff = ports.slice().sort((a, b) => (effById[b.id].sharpe ?? -1e9) - (effById[a.id].sharpe ?? -1e9));
    const best = sortedByEff[0];
    const bestK10 = sortedByEff.find((p) => p.tipo !== "Benchmark" && p.k === 10) || best;
    const ind = STATE.portMap["INDICE"];
    const comp = ports.find((p) => p.model === "Completa");
    const topContribStock = STATE.data.stocks.slice().sort((a, b) => b.sum_contrib_k10 - a.sum_contrib_k10)[0];
    const topFreqStock = STATE.data.stocks.slice().sort((a, b) => b.app_total_k10 - a.app_total_k10)[0];
    const txTag = STATE.txBps > 0 ? ` (${STATE.txBps} bps)` : "";

    $("overview-kpis").innerHTML = [
      { l: `Melhor Sharpe (Geral)${txTag}`, v: fmtNum(effById[best.id].sharpe, 3), s: best.label, c: "pos" },
      { l: `Melhor Sharpe (K=10)${txTag}`, v: fmtNum(effById[bestK10.id].sharpe, 3), s: `${bestK10.label} • CAGR ${fmtPct(effById[bestK10.id].ann_ret)}` },
      { l: "Índice Benchmark", v: fmtNum(ind.metrics.sharpe, 3), s: `CAGR ${fmtPct(ind.metrics.ann_ret)} • MaxDD ${fmtPct(ind.metrics.max_dd)}` },
      { l: "Carteira Completa", v: fmtNum(comp.metrics.sharpe, 3), s: `${STATE.data.meta.n_acoes} ações equal-weight` },
      { l: "Ação Mais Frequente (K=10)", v: topFreqStock.ticker, s: `${topFreqStock.app_total_k10} aparições somadas`, click: `stock:${topFreqStock.ticker}` },
      { l: "Maior Contribuição (K=10)", v: topContribStock.ticker, s: fmtMoney(topContribStock.sum_contrib_k10), c: clsSign(topContribStock.sum_contrib_k10), click: `stock:${topContribStock.ticker}` },
    ].map((x) => `
      <div class="kpi-card">
        <div class="kpi-label">${x.l}</div>
        <div class="kpi-val ${x.c || ""}">${x.click ? `<button class="link-btn" data-open-stock="${x.click.split(':')[1]}">${x.v}</button>` : x.v}</div>
        <div class="kpi-sub">${x.s}</div>
      </div>`).join("");

    document.querySelectorAll("#overview-kpis [data-open-stock]").forEach((btn) => {
      btn.addEventListener("click", () => openStock(btn.dataset.openStock));
    });

    renderOverviewThesisNote(STATE.mkt);

    const filtered = getFilteredOverview();
    $("ov-table-count").textContent = `${filtered.length} carteiras`;

    // Scatter Risco x Retorno
    const byTipo = {};
    filtered.forEach((p) => {
      byTipo[p.tipo] = byTipo[p.tipo] || [];
      byTipo[p.tipo].push(p);
    });
    const colorTipo = { Perifericas: "#0d9488", Centrais: "#2563eb", Hibrida: "#7c3aed", Benchmark: "#d97706" };
    const tracesSc = Object.entries(byTipo).map(([tipo, arr]) => ({
      x: arr.map((p) => effById[p.id].ann_vol * 100),
      y: arr.map((p) => effById[p.id].ann_ret * 100),
      text: arr.map((p) => {
        const em = effById[p.id];
        return `${p.label}<br>Sharpe${txTag}: ${fmtNum(em.sharpe, 3)}<br>CAGR${txTag}: ${fmtPct(em.ann_ret)}<br>MaxDD: ${fmtPct(em.max_dd)}<br>Turnover: ${fmtPct(em.turnover, 1)}`;
      }),
      customdata: arr.map((p) => p.id),
      name: tipo === "Perifericas" ? "Periféricas" : tipo,
      mode: "markers",
      type: "scatter",
      marker: {
        size: arr.map((p) => Math.max(9, Math.min(20, (effById[p.id].sharpe || 0) * 24))),
        color: colorTipo[tipo] || "#64748b",
        line: { width: 1, color: "#fff" },
        opacity: 0.9,
      },
      hovertemplate: "%{text}<extra></extra>",
    }));

    const scEl = $("chart-ov-scatter");
    Plotly.newPlot(scEl, tracesSc, plotThemeLayout({
      xaxis: { ...plotThemeLayout().xaxis, title: "Volatilidade Anualizada (%)" },
      yaxis: { ...plotThemeLayout().yaxis, title: `Retorno Anualizado${txTag} (%)` },
    }), PLOT_CFG);
    scEl.on("plotly_click", (ev) => {
      const pid = ev.points[0].customdata;
      if (pid) openPortfolio(pid);
    });

    // Curvas Top 5 filtradas + Índice + Completa
    const top5 = filtered
      .filter((p) => p.tipo !== "Benchmark")
      .sort((a, b) => (effById[b.id].sharpe ?? -1e9) - (effById[a.id].sharpe ?? -1e9))
      .slice(0, 5);
    const curvesList = [...top5];
    if (comp && !curvesList.includes(comp)) curvesList.push(comp);
    if (ind && !curvesList.includes(ind)) curvesList.push(ind);
    const tracesCv = curvesList.map((p, i) => {
      const cv = getEffectiveCurve(p);
      return {
        x: STATE.data.dates,
        y: cv.map((v) => (v / cv[0] - 1) * 100),
        name: p.model === "Indice" ? "Índice" : p.model === "Completa" ? "Completa" : p.label,
        type: "scatter",
        mode: "lines",
        line: {
          width: p.tipo === "Benchmark" ? 1.8 : 2.0,
          dash: p.model === "Indice" ? "dot" : p.model === "Completa" ? "dash" : "solid",
          color: p.model === "Indice" ? "#d97706" : p.model === "Completa" ? "#16a34a" : PALETTE[i % PALETTE.length],
        },
        hovertemplate: "%{x}<br>%{fullData.name}: %{y:.1f}%<extra></extra>",
      };
    });
    Plotly.newPlot("chart-ov-curves", tracesCv, plotThemeLayout({
      yaxis: { ...plotThemeLayout().yaxis, title: `Retorno Acumulado${txTag} (%)` },
    }), PLOT_CFG);

    renderOverviewTable(filtered);
  }

  function renderOverviewTable(filtered) {
    const rowsFlat = filtered.map((p) => ({
      id: p.id, label: p.label, topo: p.topo, tipo: p.tipo, k: p.k, ...getEffectiveMetrics(p),
    }));
    const s = STATE.sorts.overview;
    const sorted = sortRows(rowsFlat, s.col, s.dir);
    updateSortIndicators("table-overview", "overview");
    const tbody = document.querySelector("#table-overview tbody");
    tbody.innerHTML = sorted.map((r) => `
      <tr>
        <td><button class="link-btn" data-pid="${r.id}">${r.label}</button></td>
        <td>${r.topo}</td>
        <td>${tipoPill(r.tipo)}</td>
        <td class="num">${r.k}</td>
        <td class="num"><strong>${fmtNum(r.sharpe, 3)}</strong></td>
        <td class="num">${fmtNum(r.sortino, 3)}</td>
        <td class="num">${fmtNum(r.calmar, 3)}</td>
        <td class="num ${clsSign(r.ann_ret)}">${fmtPct(r.ann_ret)}</td>
        <td class="num">${fmtPct(r.ann_vol)}</td>
        <td class="num neg">${fmtPct(r.max_dd)}</td>
        <td class="num ${clsSign(r.alpha_ann)}">${fmtPct(r.alpha_ann)}</td>
        <td class="num">${fmtNum(r.beta, 2)}</td>
        <td class="num">${fmtNum(r.ir, 2)}</td>
        <td class="num">${fmtPct(r.turnover, 1)}</td>
        <td class="num">${fmtPct(r.win_rate, 1)}</td>
        <td class="num">${fmtPct(r.top5_share, 1)}</td>
      </tr>`).join("");
    tbody.querySelectorAll("[data-pid]").forEach((b) => b.addEventListener("click", () => openPortfolio(b.dataset.pid)));
  }

  // =========================================================================
  // ABA 2: EXPLORADOR DE CARTEIRA
  // =========================================================================
  function renderNetworkGraph() {
    const card = $("card-network-viewer");
    if (!card) return;
    if (!STATE.networks || !STATE.networks[STATE.mkt]) {
      card.style.display = "none";
      return;
    }
    card.style.display = "block";

    const netData = STATE.networks[STATE.mkt];
    const snapIdx = Math.max(0, Math.min(netData.snapshots.length - 1, Number($("net-snap").value) || 0));
    const snap = netData.snapshots[snapIdx];
    const topo = $("net-topo").value === "MST" ? "MST" : "PMFG";
    const g = snap[topo];
    const origem = $("net-model").value;
    const kVal = Number($("net-k").value) || 10;

    // Resolver nome do modelo correspondente à topologia + origem
    let mname = "";
    if (origem === "Estatico") mname = topo === "MST" ? "SMST" : "SPMFG";
    else mname = `${origem}_${topo}`;
    if (!STATE.data.models[mname]) {
      mname = STATE.data.meta.modelos.find((x) => x.endsWith(topo)) || STATE.data.meta.modelos[0];
    }

    const md = STATE.data.models[mname];
    const wIdx = snap.w;
    const ranks = md && md.ranks && md.ranks[wIdx] ? md.ranks[wIdx] : STATE.data.tickers.map((_, i) => i + 1);
    const centSet = new Set(md && md.cent20 && md.cent20[wIdx] ? md.cent20[wIdx].slice(0, kVal) : []);
    const perifSet = new Set(md && md.perif20 && md.perif20[wIdx] ? md.perif20[wIdx].slice(0, kVal) : []);

    $("net-meta-badge").textContent = `${topo} • ${mname} • ${netData.n_acoes} nós • ${g.n_edges} arestas`;

    // Trace de arestas em vetor único com null separando segmentos
    const ex = [], ey = [];
    for (let i = 0; i < g.edges.length; i++) {
      const [u, v] = g.edges[i];
      ex.push(g.x[u], g.x[v], null);
      ey.push(g.y[u], g.y[v], null);
    }
    const edgeColor = isDark() ? "rgba(148,163,184,0.22)" : "rgba(100,116,139,0.25)";

    const groups = {
      other: { name: "Demais ações", color: "#94a3b8", text: false, idx: [] },
      perif: { name: `Top-${kVal} Periféricas`, color: "#0d9488", text: true, idx: [] },
      cent: { name: `Top-${kVal} Centrais`, color: "#2563eb", text: true, idx: [] },
    };
    for (let i = 0; i < netData.n_acoes; i++) {
      if (centSet.has(i)) groups.cent.idx.push(i);
      else if (perifSet.has(i)) groups.perif.idx.push(i);
      else groups.other.idx.push(i);
    }

    const traces = [{
      x: ex, y: ey, mode: "lines", type: "scatter", hoverinfo: "skip", showlegend: false,
      line: { width: topo === "MST" ? 1.3 : 0.8, color: edgeColor },
    }];

    const colorMode = $("net-color-mode") ? $("net-color-mode").value : "centrality";
    const extraMkt = (window.__PORTFOLIO_EXTRA__ && window.__PORTFOLIO_EXTRA__.markets) ? window.__PORTFOLIO_EXTRA__.markets[STATE.mkt] : null;
    if (colorMode === "sector" && extraMkt && extraMkt.sectors) {
      const sColors = window.__PORTFOLIO_EXTRA__.sector_colors || {};
      const bySec = {};
      for (let i = 0; i < netData.n_acoes; i++) {
        const sec = extraMkt.sectors[i] || "Outros";
        bySec[sec] = bySec[sec] || [];
        bySec[sec].push(i);
      }
      Object.entries(bySec).sort((a, b) => b[1].length - a[1].length).forEach(([sec, idxs]) => {
        traces.push({
          x: idxs.map((i) => g.x[i]),
          y: idxs.map((i) => g.y[i]),
          text: idxs.map((i) => STATE.data.tickers[i]),
          customdata: idxs.map((i) => STATE.data.tickers[i]),
          hovertext: idxs.map((i) => `<b>${STATE.data.tickers[i]}</b><br>Setor: ${sec}<br>Rank ${mname}: ${ranks[i]}º / ${netData.n_acoes}<br>Grau (${topo}): ${g.deg[i]}`),
          hovertemplate: "%{hovertext}<extra></extra>",
          name: `${sec} (${idxs.length})`,
          type: "scatter",
          mode: "markers",
          marker: {
            size: idxs.map((i) => Math.min(18, 8 + g.deg[i] * 0.55)),
            color: sColors[sec] || "#64748b",
            line: { width: 0.9, color: isDark() ? "#0b1120" : "#ffffff" },
            opacity: 0.92,
          },
        });
      });
    } else {
      ["other", "perif", "cent"].forEach((key) => {
        const grp = groups[key];
        if (!grp.idx.length) return;
        traces.push({
          x: grp.idx.map((i) => g.x[i]),
          y: grp.idx.map((i) => g.y[i]),
          text: grp.idx.map((i) => STATE.data.tickers[i]),
          customdata: grp.idx.map((i) => STATE.data.tickers[i]),
          hovertext: grp.idx.map((i) => `<b>${STATE.data.tickers[i]}</b><br>Grupo: ${grp.name}<br>Rank ${mname}: ${ranks[i]}º / ${netData.n_acoes}<br>Grau na rede (${topo}): ${g.deg[i]}`),
          hovertemplate: "%{hovertext}<extra></extra>",
          name: grp.name,
          type: "scatter",
          mode: grp.text ? "markers+text" : "markers",
          textposition: "top center",
          textfont: { size: 9.5, color: isDark() ? "#e2e8f0" : "#0f172a" },
          marker: {
            size: grp.idx.map((i) => key === "cent" ? Math.min(20, 10 + g.deg[i] * 0.6) : key === "perif" ? 11 : 7),
            color: grp.color,
            line: { width: key === "other" ? 0.5 : 1.2, color: isDark() ? "#0b1120" : "#ffffff" },
            opacity: key === "other" ? 0.65 : 0.96,
          },
        });
      });
    }

    const el = $("chart-network");
    Plotly.newPlot(el, traces, plotThemeLayout({
      margin: { l: 10, r: 10, t: 10, b: 36 },
      xaxis: { visible: false, showgrid: false, zeroline: false },
      yaxis: { visible: false, showgrid: false, zeroline: false, scaleanchor: "x" },
      legend: { orientation: "h", y: -0.02, font: { size: 11 } },
    }), PLOT_CFG);
    el.on("plotly_click", (ev) => {
      const tk = ev.points[0].customdata;
      if (tk && STATE.stockMap[tk]) openStock(tk);
    });
  }

  function renderPortfolio() {
    const port = STATE.portMap[STATE.selectedPortId] || STATE.data.portfolios[0];
    if (!port) return;
    STATE.selectedPortId = port.id;
    $("port-select").value = port.id;
    const m = getEffectiveMetrics(port);
    const ind = STATE.portMap["INDICE"];
    const comp = STATE.data.portfolios.find((p) => p.model === "Completa");
    const txTag = (STATE.txBps > 0 && port.tipo !== "Benchmark") ? ` (${STATE.txBps} bps)` : "";

    $("port-kpis").innerHTML = [
      { l: `Sharpe / Sortino${txTag}`, v: fmtNum(m.sharpe, 3), s: `Sortino ${fmtNum(m.sortino, 3)} • Calmar ${fmtNum(m.calmar, 3)}` },
      { l: `CAGR / Acumulado${txTag}`, v: fmtPct(m.ann_ret), s: `Acum.: ${fmtPct(m.cum_ret, 1)}`, c: clsSign(m.ann_ret) },
      { l: `Valor Final / Lucro${txTag}`, v: fmtMoney(m.final_val), s: `Lucro: ${fmtMoney(m.profit)}`, c: clsSign(m.profit) },
      { l: "Volatilidade / Max DD", v: fmtPct(m.ann_vol), s: `Max DD: ${fmtPct(m.max_dd)}`, c: "neg" },
      { l: "Alpha / Beta vs Índice", v: fmtPct(m.alpha_ann), s: `Beta ${fmtNum(m.beta, 2)} • IR ${fmtNum(m.ir, 2)}`, c: clsSign(m.alpha_ann) },
      { l: "Turnover / Concentração", v: fmtPct(m.turnover, 1), s: `${m.unicos} ações • Top-5: ${fmtPct(m.top5_share, 1)}` },
    ].map((x) => `
      <div class="kpi-card">
        <div class="kpi-label">${x.l}</div>
        <div class="kpi-val ${x.c || ""}">${x.v}</div>
        <div class="kpi-sub">${x.s}</div>
      </div>`).join("");

    renderPortfolioThesisNote(port);

    // Curva patrimonial vs benchmarks (mostra Bruta vs Líquida se txBps > 0)
    const netCurve = getEffectiveCurve(port);
    const tracesC = [{
      x: STATE.data.dates, y: netCurve, name: port.label + txTag, type: "scatter", mode: "lines", line: { width: 2.4, color: "#0d9488" },
    }];
    if (STATE.txBps > 0 && port.tipo !== "Benchmark") {
      tracesC.push({ x: STATE.data.dates, y: port.curve, name: `${port.label} (Bruta)`, type: "scatter", mode: "lines", line: { width: 1.4, dash: "dot", color: "#64748b" } });
    }
    if (comp && comp.id !== port.id) {
      tracesC.push({ x: STATE.data.dates, y: comp.curve, name: "Carteira Completa", type: "scatter", mode: "lines", line: { width: 1.5, dash: "dash", color: "#2563eb" } });
    }
    if (ind && ind.id !== port.id) {
      tracesC.push({ x: STATE.data.dates, y: ind.curve, name: "Índice", type: "scatter", mode: "lines", line: { width: 1.6, dash: "dot", color: "#d97706" } });
    }
    Plotly.newPlot("chart-port-curve", tracesC, plotThemeLayout({
      yaxis: { ...plotThemeLayout().yaxis, title: `Patrimônio (${STATE.data.meta.moeda})` },
    }), PLOT_CFG);

    // Underwater Drawdown
    const ddP = computeDrawdown(netCurve).map((v) => v * 100);
    const ddI = computeDrawdown(ind.curve).map((v) => v * 100);
    Plotly.newPlot("chart-port-dd", [
      { x: STATE.data.dates, y: ddP, name: port.label + txTag, type: "scatter", mode: "lines", fill: "tozeroy", line: { color: "#dc2626", width: 1.6 }, fillcolor: "rgba(220,38,38,0.14)" },
      { x: STATE.data.dates, y: ddI, name: "Índice", type: "scatter", mode: "lines", line: { color: "#d97706", width: 1.3, dash: "dot" } },
    ], plotThemeLayout({
      yaxis: { ...plotThemeLayout().yaxis, title: "Drawdown (%)" },
    }), PLOT_CFG);

    // Retornos anuais
    const anos = STATE.data.meta.anos;
    Plotly.newPlot("chart-port-annual", [
      { x: anos, y: anos.map((y) => (port.annual_rets[y] || 0) * 100), name: port.label, type: "bar", marker: { color: "#0d9488" } },
      { x: anos, y: anos.map((y) => (ind.annual_rets[y] || 0) * 100), name: "Índice", type: "bar", marker: { color: "#d97706", opacity: 0.78 } },
    ], plotThemeLayout({
      barmode: "group",
      yaxis: { ...plotThemeLayout().yaxis, title: "Retorno no Ano (%)" },
    }), PLOT_CFG);

    // Sincronizar controles do visualizador de rede quando uma carteira de modelo é aberta
    if (port.topo === "MST" || port.topo === "PMFG") {
      $("net-topo").value = port.topo;
    }
    if (["SEM", "SAM", "Estatico", "MEAN", "LAST"].includes(port.origem)) {
      $("net-model").value = port.origem;
    }
    if ([5, 10, 20].includes(port.k)) {
      $("net-k").value = String(port.k);
    }

    renderPortfolioContrib(port);
    renderNetworkGraph();
    renderRebalanceInspector(port);
    if (window.__PORTFOLIO_ENH__ && window.__PORTFOLIO_ENH__.onRenderPortfolio) {
      window.__PORTFOLIO_ENH__.onRenderPortfolio(port);
    }
    syncUrlHash();
  }

  function renderPortfolioContrib(port) {
    if (!port.contrib || port.contrib.length === 0) {
      Plotly.purge("chart-port-contrib");
      $("port-contrib-check").textContent = "Benchmark sem composição individual";
      document.querySelector("#table-port-contrib tbody").innerHTML = '<tr><td colspan="13">Selecione uma carteira composta por ações para ver a atribuição.</td></tr>';
      return;
    }

    const metric = $("port-contrib-metric").value;
    const parsed = port.contrib.map(parseContribRow);
    const sumDV = parsed.reduce((acc, r) => acc + r.dV, 0);
    const sumRisk = parsed.reduce((acc, r) => acc + r.risk_share, 0);
    $("port-contrib-check").textContent = `Soma exata: ${fmtMoney(sumDV)} | Risco: ${fmtPct(sumRisk, 1)}`;

    // Top 12 + Bottom 8 (ou top 20 para frequência)
    const byM = parsed.slice().sort((a, b) => b[metric] - a[metric]);
    let chosen;
    if (metric === "n_janelas") {
      chosen = byM.slice(0, 20).reverse();
    } else {
      const top = byM.slice(0, 12);
      const bot = byM.slice(-8).filter((x) => !top.includes(x) && x[metric] < 0);
      chosen = [...top, ...bot].sort((a, b) => a[metric] - b[metric]);
    }
    const mult = metric === "pct_ret_log" || metric === "risk_share" ? 100 : 1;
    const xTitle = metric === "dV" ? `Contribuição (${STATE.data.meta.moeda})` : metric === "n_janelas" ? "Nº de Janelas" : "Participação (%)";

    const chartEl = $("chart-port-contrib");
    Plotly.newPlot(chartEl, [{
      y: chosen.map((r) => r.ticker),
      x: chosen.map((r) => r[metric] * mult),
      customdata: chosen.map((r) => r.ticker),
      type: "bar",
      orientation: "h",
      marker: { color: chosen.map((r) => (r[metric] >= 0 ? "#0d9488" : "#dc2626")) },
      hovertemplate: "<b>%{y}</b>: %{x:.2f}<extra></extra>",
    }], plotThemeLayout({
      margin: { l: 64, r: 20, t: 16, b: 42 },
      xaxis: { ...plotThemeLayout().xaxis, title: xTitle },
      yaxis: { ...plotThemeLayout().yaxis, type: "category" },
    }), PLOT_CFG);
    chartEl.on("plotly_click", (ev) => openStock(ev.points[0].customdata));

    const q = $("port-contrib-search").value.trim().toLowerCase();
    const s = STATE.sorts.portContrib;
    const filtered = parsed.filter((r) => !q || r.ticker.toLowerCase().includes(q));
    const sorted = sortRows(filtered, s.col, s.dir);
    const tbody = document.querySelector("#table-port-contrib tbody");
    tbody.innerHTML = sorted.map((r) => `
      <tr>
        <td><button class="link-btn" data-tk="${r.ticker}">${r.ticker}</button></td>
        <td class="num">${r.n_janelas}</td>
        <td class="num">${fmtPct(r.pct_janelas, 1)}</td>
        <td class="num">${r.max_streak}</td>
        <td class="num ${clsSign(r.dV)}">${fmtMoney(r.dV)}</td>
        <td class="num ${clsSign(r.pct_lucro)}">${fmtPct(r.pct_lucro, 2)}</td>
        <td class="num ${clsSign(r.pct_ret_log)}">${fmtPct(r.pct_ret_log, 2)}</td>
        <td class="num">${fmtPct(r.risk_share, 2)}</td>
        <td class="num">${fmtPct(r.hit_rate, 1)}</td>
        <td class="num ${clsSign(r.ret_medio_janela)}">${fmtPct(r.ret_medio_janela, 2)}</td>
        <td class="num ${clsSign(r.eff_log_janela)}">${fmtPct(r.eff_log_janela, 3)}</td>
        <td class="num ${clsSign(r.ret_em_carteira)}">${fmtPct(r.ret_em_carteira, 1)}</td>
        <td class="num ${clsSign(r.ret_buy_hold)}">${fmtPct(r.ret_buy_hold, 1)}</td>
      </tr>`).join("");
    tbody.querySelectorAll("[data-tk]").forEach((b) => b.addEventListener("click", () => openStock(b.dataset.tk)));
  }

  function renderRebalanceInspector(port) {
    const card = $("port-rebalance-card");
    if (port.model === "Indice") {
      card.style.display = "none";
      return;
    }
    card.style.display = "block";
    const wIdx = Math.max(0, Math.min(STATE.data.meta.n_janelas - 1, Number($("reb-slider").value) - 1));
    const wMeta = STATE.data.windows[wIdx];
    const portRetW = port.win_ret[wIdx];
    $("reb-window-label").textContent = `Janela ${wMeta[0]} / ${STATE.data.meta.n_janelas}`;
    $("reb-meta").textContent = `Treino: ${wMeta[3]} → ${wMeta[4]}  |  Portfólio ativo: ${wMeta[1]} → ${wMeta[2]}  |  Retorno da carteira na janela: ${fmtPct(portRetW, 2)}`;

    const held = getHeldIndicesForWindow(port, wIdx);
    const md = STATE.data.models[port.model];
    const rows = held.map((idx) => {
      const tk = STATE.data.tickers[idx];
      const ret = STATE.data.window_stock_ret[wIdx][idx];
      let grp = port.tipo;
      if (port.tipo === "Hibrida" && md) {
        const half = Math.floor(port.k / 2);
        grp = md.cent20[wIdx].slice(0, half).includes(idx) ? "Central" : "Periférica";
      }
      const rk = md ? md.ranks[wIdx][idx] : "-";
      return { tk, grp, rk, ret, contrib: ret / held.length };
    }).sort((a, b) => b.ret - a.ret);

    const tbody = document.querySelector("#table-rebalance tbody");
    tbody.innerHTML = rows.slice(0, 40).map((r) => `
      <tr>
        <td><button class="link-btn" data-tk="${r.tk}">${r.tk}</button></td>
        <td>${r.grp}</td>
        <td class="num">${r.rk}</td>
        <td class="num ${clsSign(r.ret)}">${fmtPct(r.ret, 2)}</td>
        <td class="num ${clsSign(r.contrib)}">${fmtPct(r.contrib, 3)}</td>
      </tr>`).join("") + (rows.length > 40 ? `<tr><td colspan="5" class="hint">Mostrando top 40 de ${rows.length} ações.</td></tr>` : "");
    tbody.querySelectorAll("[data-tk]").forEach((b) => b.addEventListener("click", () => openStock(b.dataset.tk)));
  }

  // =========================================================================
  // ABA 3: EXPLORADOR DE AÇÃO
  // =========================================================================
  function collectStockEntries(ticker, kFilter) {
    const stIdx = STATE.data.tickers.indexOf(ticker);
    if (stIdx < 0) return [];
    const entries = [];
    STATE.data.portfolios.forEach((p) => {
      if (p.tipo === "Benchmark") return;
      if (kFilter !== "ALL" && String(p.k) !== kFilter) return;
      const arr = p.contrib.find((row) => row[0] === stIdx);
      if (arr) {
        const r = parseContribRow(arr);
        entries.push({
          pid: p.id, label: p.label, model: p.model, origem: p.origem, topo: p.topo, tipo: p.tipo, k: p.k, ...r,
        });
      }
    });
    return entries;
  }

  function renderStock() {
    const tk = STATE.selectedTicker || STATE.data.tickers[0];
    const st = STATE.stockMap[tk];
    if (!st) return;
    $("stock-select").value = tk;
    $("stock-table-ticker").textContent = tk;
    const kFilter = $("stock-k-filter").value;
    const entries = collectStockEntries(tk, kFilter);
    const totalFreq = entries.reduce((a, b) => a + b.n_janelas, 0);
    const totalDV = entries.reduce((a, b) => a + b.dV, 0);
    const bestFreq = entries.slice().sort((a, b) => b.n_janelas - a.n_janelas)[0];
    const bestContrib = entries.slice().sort((a, b) => b.dV - a.dV)[0];

    $("stock-kpis").innerHTML = [
      { l: "Buy & Hold Acumulado", v: fmtPct(st.bh.cum_ret, 1), s: `CAGR ${fmtPct(st.bh.ann_ret)} • Vol ${fmtPct(st.bh.ann_vol)}`, c: clsSign(st.bh.cum_ret) },
      { l: "Sharpe B&H / Max DD", v: fmtNum(st.bh.sharpe, 3), s: `Max DD: ${fmtPct(st.bh.max_dd)}` },
      { l: "Carteiras com Presença", v: `${entries.length}`, s: `${totalFreq} janelas somadas (filtro K=${kFilter})` },
      { l: "Mais Frequente", v: bestFreq ? bestFreq.n_janelas + " jan." : "0", s: bestFreq ? bestFreq.label : "—" },
      { l: "Maior Contribuição", v: bestContrib ? fmtMoney(bestContrib.dV) : "—", s: bestContrib ? bestContrib.label : "—", c: bestContrib ? clsSign(bestContrib.dV) : "" },
      { l: "Soma Contrib. (Filtro K)", v: fmtMoney(totalDV), s: `Rank méd. SEM_PMFG: ${st.avg_ranks.SEM_PMFG || "—"}`, c: clsSign(totalDV) },
    ].map((x) => `
      <div class="kpi-card">
        <div class="kpi-label">${x.l}</div>
        <div class="kpi-val ${x.c || ""}">${x.v}</div>
        <div class="kpi-sub">${x.s}</div>
      </div>`).join("");

    // Top carteiras onde apareceu mais vezes (clique destaca no gráfico de preço ao lado)
    const activeOverlayPid = $("stock-overlay-port").value;
    const topF = entries.slice().sort((a, b) => b.n_janelas - a.n_janelas).slice(0, 18).reverse();
    const fEl = $("chart-stock-freq");
    Plotly.newPlot(fEl, [{
      y: topF.map((r) => r.label),
      x: topF.map((r) => r.n_janelas),
      customdata: topF.map((r) => r.pid),
      type: "bar",
      orientation: "h",
      marker: {
        color: topF.map((r) => (r.tipo === "Perifericas" ? "#0d9488" : r.tipo === "Centrais" ? "#2563eb" : "#7c3aed")),
        opacity: topF.map((r) => (r.pid === activeOverlayPid ? 1 : 0.72)),
        line: {
          color: topF.map((r) => (r.pid === activeOverlayPid ? (isDark() ? "#fbbf24" : "#0f172a") : "rgba(0,0,0,0)")),
          width: topF.map((r) => (r.pid === activeOverlayPid ? 2.5 : 0)),
        },
      },
      hovertemplate: "<b>%{y}</b><br>%{x} janelas<br><i>Clique para destacar no preço ao lado</i><extra></extra>",
    }], plotThemeLayout({
      margin: { l: 170, r: 20, t: 16, b: 40 },
      xaxis: { ...plotThemeLayout().xaxis, title: "Nº de Janelas" },
      yaxis: { ...plotThemeLayout().yaxis, type: "category" },
    }), PLOT_CFG);
    const selectOverlayFromStockChart = (pid, scrollToPrice) => {
      if (!pid) return;
      $("stock-overlay-port").value = pid;
      renderStockPriceOverlay(tk);
      if (fEl && fEl.data && fEl.data[0]) {
        Plotly.restyle(fEl, {
          "marker.opacity": [topF.map((r) => (r.pid === pid ? 1 : 0.72))],
          "marker.line.color": [topF.map((r) => (r.pid === pid ? (isDark() ? "#fbbf24" : "#0f172a") : "rgba(0,0,0,0)"))],
          "marker.line.width": [topF.map((r) => (r.pid === pid ? 2.5 : 0))],
        });
      }
      if (scrollToPrice) {
        $("chart-stock-price").scrollIntoView({ behavior: "smooth", block: "center" });
      }
    };

    const bindClickableYAxisLabels = (plotEl, scrollToPrice) => {
      plotEl.classList.add("clickable-yticks");
      const attach = () => {
        if (!plotEl.data || !plotEl.data[0]) return;
        const yLabels = plotEl.data[0].y || [];
        const pids = plotEl.data[0].customdata || [];
        plotEl.querySelectorAll(".ytick text").forEach((tEl) => {
          tEl.style.pointerEvents = "all";
          tEl.style.cursor = "pointer";
          tEl.onclick = (ev) => {
            ev.stopPropagation();
            const txt = (tEl.textContent || "").trim();
            const idx = yLabels.findIndex((lbl) => String(lbl).trim() === txt);
            if (idx >= 0 && pids[idx]) {
              selectOverlayFromStockChart(pids[idx], scrollToPrice);
            }
          };
        });
      };
      attach();
      plotEl.on("plotly_afterplot", attach);
    };

    fEl.on("plotly_click", (ev) => {
      selectOverlayFromStockChart(ev.points[0].customdata, false);
    });
    bindClickableYAxisLabels(fEl, false);

    // Contribuição em cada carteira (clique também atualiza destaque no preço)
    const cMetric = $("stock-contrib-metric").value;
    const byC = entries.slice().sort((a, b) => b[cMetric] - a[cMetric]);
    const showC = [...byC.slice(0, 10), ...byC.slice(-8).filter((x) => x[cMetric] < 0)].sort((a, b) => a[cMetric] - b[cMetric]);
    const mult = cMetric === "dV" ? 1 : 100;
    const cEl = $("chart-stock-contrib");
    Plotly.newPlot(cEl, [{
      y: showC.map((r) => r.label),
      x: showC.map((r) => r[cMetric] * mult),
      customdata: showC.map((r) => r.pid),
      type: "bar",
      orientation: "h",
      marker: { color: showC.map((r) => (r[cMetric] >= 0 ? "#0d9488" : "#dc2626")) },
      hovertemplate: "<b>%{y}</b>: %{x:.2f}<br><i>Clique para destacar no preço</i><extra></extra>",
    }], plotThemeLayout({
      margin: { l: 170, r: 20, t: 16, b: 40 },
      xaxis: { ...plotThemeLayout().xaxis, title: cMetric === "dV" ? `Contribuição (${STATE.data.meta.moeda})` : "Participação (%)" },
      yaxis: { ...plotThemeLayout().yaxis, type: "category" },
    }), PLOT_CFG);
    cEl.on("plotly_click", (ev) => {
      selectOverlayFromStockChart(ev.points[0].customdata, true);
    });
    bindClickableYAxisLabels(cEl, true);

    // Heatmap Modelo x Tipo (K=10 se ALL)
    const hk = kFilter === "ALL" ? 10 : Number(kFilter);
    const modelos = STATE.data.meta.modelos;
    const tipos = ["Perifericas", "Centrais", "Hibrida"];
    const zMat = modelos.map((mname) =>
      tipos.map((tp) => {
        const pid = tp === "Hibrida" ? `${mname}__Hibrida_${hk}_${hk}` : `${mname}__${tp}_${hk}`;
        const port = STATE.portMap[pid];
        if (!port) return 0;
        const idx = STATE.data.tickers.indexOf(tk);
        const row = port.contrib.find((r) => r[0] === idx);
        return row ? row[1] : 0;
      })
    );
    Plotly.newPlot("chart-stock-heatmap", [{
      x: ["Periféricas", "Centrais", "Híbrida"],
      y: modelos,
      z: zMat,
      type: "heatmap",
      colorscale: "YlGnBu",
      text: zMat.map((row) => row.map((v) => `${v} jan.`)),
      texttemplate: "%{z}",
      hovertemplate: "%{y} — %{x}: %{z} janelas<extra></extra>",
    }], plotThemeLayout({
      margin: { l: 100, r: 20, t: 16, b: 42 },
    }), PLOT_CFG);

    renderStockPriceOverlay(tk);
    renderStockRanks(tk);
    renderStockPortsTable(entries);
    renderAllStocksTable();
    if (window.__PORTFOLIO_ENH__ && window.__PORTFOLIO_ENH__.onRenderStock) {
      window.__PORTFOLIO_ENH__.onRenderStock(tk);
    }
  }

  function renderStockPriceOverlay(tk) {
    const st = STATE.stockMap[tk];
    const stIdx = STATE.data.tickers.indexOf(tk);
    const overlayPid = $("stock-overlay-port").value;
    const port = STATE.portMap[overlayPid];
    const shapes = [];
    let heldCount = 0;
    if (port && port.model !== "Indice") {
      let activeStart = null;
      for (let w = 0; w < STATE.data.meta.n_janelas; w++) {
        const held = getHeldIndicesForWindow(port, w).includes(stIdx);
        if (held) heldCount++;
        if (held && activeStart === null) activeStart = STATE.data.windows[w][1];
        if (!held && activeStart !== null) {
          shapes.push({ type: "rect", xref: "x", yref: "paper", x0: activeStart, x1: STATE.data.windows[w - 1][2], y0: 0, y1: 1, fillcolor: "rgba(13,148,136,0.22)", line: { width: 0 } });
          activeStart = null;
        }
      }
      if (activeStart !== null) {
        shapes.push({ type: "rect", xref: "x", yref: "paper", x0: activeStart, x1: STATE.data.windows[STATE.data.meta.n_janelas - 1][2], y0: 0, y1: 1, fillcolor: "rgba(13,148,136,0.22)", line: { width: 0 } });
      }
    }
    const ovBadge = $("stock-overlay-badge");
    if (ovBadge) {
      ovBadge.textContent = port ? `${port.label} • ${heldCount}/${STATE.data.meta.n_janelas} jan.` : "Nenhuma carteira selecionada";
    }
    Plotly.newPlot("chart-stock-price", [{
      x: STATE.data.dates,
      y: st.curve,
      name: `${tk} (base 100)`,
      type: "scatter",
      mode: "lines",
      line: { color: isDark() ? "#60a5fa" : "#0f2b5b", width: 2 },
    }], plotThemeLayout({
      shapes,
      yaxis: { ...plotThemeLayout().yaxis, type: "log", title: "Preço Base 100 (escala log)" },
    }), PLOT_CFG);
  }

  function renderStockRanks(tk) {
    const topo = $("stock-rank-topo").value;
    const stIdx = STATE.data.tickers.indexOf(tk);
    const datesW = STATE.data.windows.map((w) => w[1]);
    const mods = STATE.data.meta.modelos.filter((m) => STATE.data.models[m].topo === topo);
    const traces = mods.map((mname, i) => ({
      x: datesW,
      y: STATE.data.models[mname].ranks.map((rk) => rk[stIdx]),
      name: mname,
      type: "scatter",
      mode: "lines",
      line: { width: 1.7, color: PALETTE[i % PALETTE.length] },
    }));
    Plotly.newPlot("chart-stock-ranks", traces, plotThemeLayout({
      yaxis: { ...plotThemeLayout().yaxis, autorange: "reversed", title: `Ranking (1=Central, ${STATE.data.meta.n_acoes}=Periférica)` },
    }), PLOT_CFG);
  }

  function renderStockPortsTable(entries) {
    const s = STATE.sorts.stockPorts;
    const sorted = sortRows(entries, s.col, s.dir);
    const tbody = document.querySelector("#table-stock-ports tbody");
    tbody.innerHTML = sorted.map((r) => `
      <tr>
        <td><button class="link-btn" data-pid="${r.pid}">${r.label}</button></td>
        <td>${r.topo}</td>
        <td>${tipoPill(r.tipo)}</td>
        <td class="num">${r.k}</td>
        <td class="num">${r.n_janelas}</td>
        <td class="num">${fmtPct(r.pct_janelas, 1)}</td>
        <td class="num">${r.max_streak}</td>
        <td class="num ${clsSign(r.dV)}">${fmtMoney(r.dV)}</td>
        <td class="num ${clsSign(r.pct_lucro)}">${fmtPct(r.pct_lucro, 2)}</td>
        <td class="num ${clsSign(r.pct_ret_log)}">${fmtPct(r.pct_ret_log, 2)}</td>
        <td class="num">${fmtPct(r.risk_share, 2)}</td>
        <td class="num">${fmtPct(r.hit_rate, 1)}</td>
      </tr>`).join("");
    tbody.querySelectorAll("[data-pid]").forEach((b) => b.addEventListener("click", () => openPortfolio(b.dataset.pid)));
  }

  function renderAllStocksTable() {
    const q = $("all-stocks-search").value.trim().toLowerCase();
    const flat = STATE.data.stocks.map((st) => ({
      ticker: st.ticker,
      app_total_k10: st.app_total_k10,
      app_perif_k10: st.app_perif_k10,
      app_cent_k10: st.app_cent_k10,
      sum_contrib_k10: st.sum_contrib_k10,
      top_port_freq: st.top_port_freq ? st.top_port_freq.replace("__", " ") : "—",
      top_port_contrib: st.top_port_contrib ? st.top_port_contrib.replace("__", " ") : "—",
      bh_cum_ret: st.bh.cum_ret,
      bh_sharpe: st.bh.sharpe,
    })).filter((r) => !q || r.ticker.toLowerCase().includes(q));
    const s = STATE.sorts.allStocks;
    const sorted = sortRows(flat, s.col, s.dir);
    const tbody = document.querySelector("#table-all-stocks tbody");
    tbody.innerHTML = sorted.map((r) => `
      <tr>
        <td><button class="link-btn" data-tk="${r.ticker}">${r.ticker}</button></td>
        <td class="num">${r.app_total_k10}</td>
        <td class="num">${r.app_perif_k10}</td>
        <td class="num">${r.app_cent_k10}</td>
        <td class="num ${clsSign(r.sum_contrib_k10)}">${fmtMoney(r.sum_contrib_k10)}</td>
        <td>${r.top_port_freq}</td>
        <td>${r.top_port_contrib}</td>
        <td class="num ${clsSign(r.bh_cum_ret)}">${fmtPct(r.bh_cum_ret, 1)}</td>
        <td class="num">${fmtNum(r.bh_sharpe, 2)}</td>
      </tr>`).join("");
    tbody.querySelectorAll("[data-tk]").forEach((b) => b.addEventListener("click", () => openStock(b.dataset.tk)));
  }

  // =========================================================================
  // ABA 4: COMPARADOR
  // =========================================================================
  function renderCompare() {
    const ids = [$("cmp-a").value, $("cmp-b").value, $("cmp-c").value, $("cmp-d").value].filter(Boolean);
    const ports = ids.map((id) => STATE.portMap[id]).filter(Boolean);
    if (ports.length === 0) return;
    const txTag = STATE.txBps > 0 ? ` (${STATE.txBps} bps)` : "";

    Plotly.newPlot("chart-cmp-curves", ports.map((p, i) => {
      const cv = getEffectiveCurve(p);
      return {
        x: STATE.data.dates,
        y: cv.map((v) => (v / cv[0] - 1) * 100),
        name: p.label + (p.tipo !== "Benchmark" ? txTag : ""),
        type: "scatter",
        mode: "lines",
        line: { width: 2.1, color: PALETTE[i % PALETTE.length] },
      };
    }), plotThemeLayout({ yaxis: { ...plotThemeLayout().yaxis, title: `Retorno Acumulado${txTag} (%)` } }), PLOT_CFG);

    Plotly.newPlot("chart-cmp-dd", ports.map((p, i) => {
      const cv = getEffectiveCurve(p);
      return {
        x: STATE.data.dates,
        y: computeDrawdown(cv).map((v) => v * 100),
        name: p.label + (p.tipo !== "Benchmark" ? txTag : ""),
        type: "scatter",
        mode: "lines",
        line: { width: 1.8, color: PALETTE[i % PALETTE.length] },
      };
    }), plotThemeLayout({ yaxis: { ...plotThemeLayout().yaxis, title: "Drawdown (%)" } }), PLOT_CFG);

    const rowsDef = [
      ["Sharpe Ratio" + txTag, (m) => fmtNum(m.sharpe, 3)],
      ["Sortino Ratio" + txTag, (m) => fmtNum(m.sortino, 3)],
      ["Calmar Ratio" + txTag, (m) => fmtNum(m.calmar, 3)],
      ["Retorno Acumulado" + txTag, (m) => fmtPct(m.cum_ret, 1)],
      ["Retorno Anualizado (CAGR)" + txTag, (m) => fmtPct(m.ann_ret)],
      ["Volatilidade Anualizada", (m) => fmtPct(m.ann_vol)],
      ["Max Drawdown", (m) => fmtPct(m.max_dd)],
      ["VaR (95%) / CVaR (95%)", (m) => `${fmtPct(m.var_95)} / ${fmtPct(m.cvar_95)}`],
      ["Alpha Anualizado" + txTag, (m) => fmtPct(m.alpha_ann)],
      ["Beta vs Índice", (m) => fmtNum(m.beta, 2)],
      ["Information Ratio", (m) => fmtNum(m.ir, 2)],
      ["Turnover Mensal Médio", (m) => fmtPct(m.turnover, 1)],
      ["Win Rate (Janelas)", (m) => fmtPct(m.win_rate, 1)],
      ["Ativos Únicos / Top-5 Lucro", (m) => `${m.unicos} / ${fmtPct(m.top5_share, 1)}`],
      ["Melhor Ano", (m) => `${m.best_year} (${fmtPct(m.best_year_ret, 1)})`],
      ["Pior Ano", (m) => `${m.worst_year} (${fmtPct(m.worst_year_ret, 1)})`],
      ["Lucro Total" + txTag, (m) => fmtMoney(m.profit)],
    ];
    $("table-cmp-metrics").innerHTML = `
      <thead><tr><th>Métrica</th>${ports.map((p) => `<th class="num">${p.label}</th>`).join("")}</tr></thead>
      <tbody>${rowsDef.map(([lbl, fn]) => `<tr><td><strong>${lbl}</strong></td>${ports.map((p) => `<td class="num">${fn(getEffectiveMetrics(p))}</td>`).join("")}</tr>`).join("")}</tbody>
    `;

    // Diferença de contribuição A - B
    const pA = ports[0], pB = ports[1];
    if (pA && pB && pA.contrib.length > 0 && pB.contrib.length > 0) {
      const mapA = {}, mapB = {};
      pA.contrib.forEach((r) => { mapA[r[0]] = r[11]; });
      pB.contrib.forEach((r) => { mapB[r[0]] = r[11]; });
      const allIdx = new Set([...Object.keys(mapA), ...Object.keys(mapB)].map(Number));
      const diffs = Array.from(allIdx).map((i) => ({
        tk: STATE.data.tickers[i], diff: (mapA[i] || 0) - (mapB[i] || 0),
      })).sort((a, b) => b.diff - a.diff);
      const show = [...diffs.slice(0, 10), ...diffs.slice(-10)].sort((a, b) => a.diff - b.diff);
      const dEl = $("chart-cmp-diff");
      Plotly.newPlot(dEl, [{
        y: show.map((d) => d.tk),
        x: show.map((d) => d.diff),
        customdata: show.map((d) => d.tk),
        type: "bar",
        orientation: "h",
        marker: { color: show.map((d) => (d.diff >= 0 ? "#0d9488" : "#dc2626")) },
        hovertemplate: "<b>%{y}</b>: %{x:,.2f}<extra></extra>",
      }], plotThemeLayout({
        margin: { l: 64, r: 20, t: 16, b: 42 },
        xaxis: { ...plotThemeLayout().xaxis, title: `Diferença de Contribuição A − B (${STATE.data.meta.moeda})` },
        yaxis: { ...plotThemeLayout().yaxis, type: "category" },
      }), PLOT_CFG);
      dEl.on("plotly_click", (ev) => openStock(ev.points[0].customdata));
    } else {
      Plotly.purge("chart-cmp-diff");
    }
  }

  // =========================================================================
  // ABA 5: ROBUSTEZ & SENSIBILIDADE
  // =========================================================================
  function renderRobustness() {
    const rb = STATE.data.robustez;
    if (!rb || !rb.disponivel) {
      $("rob-empty").style.display = "block";
      $("rob-content").style.display = "none";
      return;
    }
    $("rob-empty").style.display = "none";
    $("rob-content").style.display = "block";

    // 1. Camada Dominante & Massa
    if (rb.dominant_pesos) {
      const topos = [...new Set(rb.dominant_pesos.map((r) => r.Topologia))];
      Plotly.newPlot("chart-rob-domk", topos.map((tp, i) => {
        const rows = rb.dominant_pesos.filter((r) => r.Topologia === tp);
        return { x: rows.map((r) => r.Camada_Relativa_tau), y: rows.map((r) => r.Freq_Relativa_Dominante * 100), name: tp, type: "bar", marker: { color: PALETTE[i] } };
      }), plotThemeLayout({ barmode: "group", xaxis: { ...plotThemeLayout().xaxis, title: "Camada k*" }, yaxis: { ...plotThemeLayout().yaxis, title: "Frequência (%)" } }), PLOT_CFG);

      Plotly.newPlot("chart-rob-eta", topos.map((tp, i) => {
        const rows = rb.dominant_pesos.filter((r) => r.Topologia === tp);
        return { x: rows.map((r) => r.Camada_Relativa_tau), y: rows.map((r) => r.Peso_Medio_SEM_eta * 100), name: tp, type: "bar", marker: { color: PALETTE[i + 1] } };
      }), plotThemeLayout({ barmode: "group", xaxis: { ...plotThemeLayout().xaxis, title: "Camada relativa τ" }, yaxis: { ...plotThemeLayout().yaxis, title: "Massa média no SEM (%)" } }), PLOT_CFG);
    }

    // 4. Heatmap Rank Agreement (Spearman)
    if (rb.rank_pares) {
      const mods = STATE.data.meta.modelos;
      const mat = mods.map((a) => mods.map((b) => {
        if (a === b) return 1.0;
        const r = rb.rank_pares.find((x) => (x.Modelo_A === a && x.Modelo_B === b) || (x.Modelo_A === b && x.Modelo_B === a));
        return r ? r.Spearman_Mean : null;
      }));
      Plotly.newPlot("chart-rob-rank", [{
        x: mods, y: mods, z: mat, type: "heatmap", colorscale: "RdYlBu", reversescale: true, zmin: 0.4, zmax: 1.0,
        texttemplate: "%{z:.2f}",
      }], plotThemeLayout({ margin: { l: 96, r: 20, t: 16, b: 84 } }), PLOT_CFG);
    }

    // 5. Turnover K=10
    if (rb.turnover_k10) {
      const mods = STATE.data.meta.modelos;
      const tP = mods.map((m) => (rb.turnover_k10.find((r) => r.Modelo === m && r.Tipo === "Perifericas") || {}).Turnover_Mean * 100);
      const tC = mods.map((m) => (rb.turnover_k10.find((r) => r.Modelo === m && r.Tipo === "Centrais") || {}).Turnover_Mean * 100);
      Plotly.newPlot("chart-rob-turnover", [
        { x: mods, y: tP, name: "Periféricas 10", type: "bar", marker: { color: "#0d9488" } },
        { x: mods, y: tC, name: "Centrais 10", type: "bar", marker: { color: "#2563eb" } },
      ], plotThemeLayout({ barmode: "group", margin: { l: 56, r: 20, t: 16, b: 84 }, yaxis: { ...plotThemeLayout().yaxis, title: "Turnover Mensal (%)" } }), PLOT_CFG);
    }

    // 6. Sensibilidade Gamma, Max_P e Modo W (Periféricas_10 ou Centrais_10)
    const robTipo = $("rob-tipo") ? $("rob-tipo").value : "Perifericas_10";
    const isCent = robTipo === "Centrais_10";
    const colSharpe = isCent ? "Centrais_Sharpe" : "Perifericas_Sharpe";
    const histKey = isCent ? "cent_sharpe" : "perif_sharpe";
    const lblTipo = isCent ? "Centrais K=10" : "Periféricas K=10";
    const lblShort = isCent ? "Cent. 10" : "Perif. 10";

    if ($("rob-title-gamma")) $("rob-title-gamma").textContent = `6. Sensibilidade à Intensidade γ (${lblTipo})`;
    if ($("rob-title-maxp")) $("rob-title-maxp").innerHTML = `6. Sensibilidade à Ordem p<sub>max</sub> (${lblTipo})`;
    if ($("rob-title-modow")) $("rob-title-modow").textContent = `6. Especificação Funcional de W (${lblTipo})`;
    if ($("rob-title-perm-mst")) $("rob-title-perm-mst").textContent = `7. Permutação Temporal — MST (${lblTipo})`;
    if ($("rob-title-perm-pmfg")) $("rob-title-perm-pmfg").textContent = `7. Permutação Temporal — PMFG (${lblTipo})`;

    if (rb.sens_gamma) {
      Plotly.newPlot("chart-rob-gamma", ["PMFG", "MST"].map((tp, i) => {
        const rows = rb.sens_gamma.filter((r) => r.Topologia === tp);
        return { x: rows.map((r) => r.Gamma), y: rows.map((r) => r[colSharpe]), name: `${tp} ${lblShort}`, type: "scatter", mode: "lines+markers", line: { color: PALETTE[i], width: 2.2 } };
      }), plotThemeLayout({ xaxis: { ...plotThemeLayout().xaxis, title: "γ (0 = SAM, 1 = SEM)" }, yaxis: { ...plotThemeLayout().yaxis, title: "Sharpe Ratio" } }), PLOT_CFG);
    }
    if (rb.sens_max_p) {
      Plotly.newPlot("chart-rob-maxp", ["PMFG", "MST"].map((tp, i) => {
        const rows = rb.sens_max_p.filter((r) => r.Topologia === tp);
        return { x: rows.map((r) => r.Max_P), y: rows.map((r) => r[colSharpe]), name: `${tp} ${lblShort}`, type: "scatter", mode: "lines+markers", line: { color: PALETTE[i], width: 2.2 } };
      }), plotThemeLayout({ xaxis: { ...plotThemeLayout().xaxis, title: "Ordem máxima p_max" }, yaxis: { ...plotThemeLayout().yaxis, title: "Sharpe Ratio" } }), PLOT_CFG);
    }
    if (rb.sens_modo_w) {
      const modos = [...new Set(rb.sens_modo_w.map((r) => r.Modo_W))];
      Plotly.newPlot("chart-rob-modow", ["PMFG", "MST"].map((tp, i) => ({
        x: modos,
        y: modos.map((md) => (rb.sens_modo_w.find((r) => r.Topologia === tp && r.Modo_W === md) || {})[colSharpe]),
        name: `${tp} ${lblShort}`,
        type: "bar",
        marker: { color: PALETTE[i] },
      })), plotThemeLayout({ barmode: "group", yaxis: { ...plotThemeLayout().yaxis, title: "Sharpe Ratio" } }), PLOT_CFG);
    }

    // 7. Permutação Temporal
    if (rb.perm_hist && rb.perm_resumo) {
      [["MST", "chart-rob-perm-mst"], ["PMFG", "chart-rob-perm-pmfg"]].forEach(([tp, elId]) => {
        const h1 = rb.perm_hist.find((h) => h.topologia === tp && h.protocolo === "Permutacao_Camadas");
        const h2 = rb.perm_hist.find((h) => h.topologia === tp && h.protocolo === "Permutacao_Transversal_W");
        const rr = rb.perm_resumo.find((r) => r.Topologia === tp && r.Protocolo === "Permutacao_Camadas" && r.Carteira === robTipo);
        if (!h1 || !rr) return;
        Plotly.newPlot(elId, [
          { x: h1[histKey], name: "Perm. Camadas", type: "histogram", opacity: 0.65, marker: { color: "#2563eb" } },
          { x: h2[histKey], name: "Perm. Transversal W", type: "histogram", opacity: 0.55, marker: { color: "#0d9488" } },
        ], plotThemeLayout({
          barmode: "overlay",
          xaxis: { ...plotThemeLayout().xaxis, title: `Sharpe Ratio (${lblTipo})` },
          yaxis: { ...plotThemeLayout().yaxis, title: "Frequência" },
          shapes: [
            { type: "line", x0: rr.Sharpe_SEM_Real, x1: rr.Sharpe_SEM_Real, y0: 0, y1: 1, yref: "paper", line: { color: "#dc2626", width: 2.4 } },
            { type: "line", x0: rr.Sharpe_SEM_Reverso, x1: rr.Sharpe_SEM_Reverso, y0: 0, y1: 1, yref: "paper", line: { color: "#7c3aed", width: 2, dash: "dash" } },
          ],
          annotations: [
            { x: rr.Sharpe_SEM_Real, y: 0.96, yref: "paper", text: `SEM Real (${fmtNum(rr.Sharpe_SEM_Real, 3)})`, showarrow: true, arrowcolor: "#dc2626", font: { size: 11, color: "#dc2626" } },
          ],
        }), PLOT_CFG);
      });
    }
    if (window.__PORTFOLIO_ENH__ && window.__PORTFOLIO_ENH__.onRenderRobustness) {
      window.__PORTFOLIO_ENH__.onRenderRobustness();
    }
  }

  // =========================================================================
  // ABA 6: ESTATÍSTICA PESADA & SIGNIFICÂNCIA
  // =========================================================================
  function getEffectiveVeredito(r) {
    const ref = $("st-bench-ref") ? $("st-bench-ref").value : "indice";
    if (ref === "completa") {
      const sigComp = (r.lw_comp_q !== null && r.lw_comp_q < 0.05 && r.lw_comp_dsr > 0) || (r.rand_q !== null && r.rand_q < 0.05);
      if (r.dsr >= 0.95 && sigComp) return "Significativo";
      const modComp = (r.lw_comp_p !== null && r.lw_comp_p < 0.10 && r.lw_comp_dsr > 0) || (r.rand_p !== null && r.rand_p < 0.10);
      if (modComp) return "Evidencia Moderada";
      return "Indistinguivel do Acaso";
    }
    return r.veredito;
  }

  function getFilteredStatsRows() {
    const est = STATE.data.estatistica;
    if (!est || !est.disponivel) return [];
    const topo = $("st-topo").value;
    const orig = $("st-origem").value;
    const tipo = $("st-tipo").value;
    const k = $("st-k").value;
    const ver = $("st-veredito").value;
    return est.carteiras.filter((r) => {
      if (topo !== "ALL" && r.topo !== topo) return false;
      if (orig !== "ALL" && r.origem !== orig) return false;
      if (tipo !== "ALL" && r.tipo !== tipo) return false;
      if (k !== "ALL" && String(r.k) !== k) return false;
      if (ver !== "ALL" && getEffectiveVeredito(r) !== ver) return false;
      return true;
    });
  }

  function vereditoBadge(v) {
    if (v === "Significativo") return '<span class="badge badge-ok">Significativo</span>';
    if (v === "Evidencia Moderada") return '<span class="badge badge-warn">Evid. Moderada</span>';
    return '<span class="badge badge-muted">Acaso / Fraco</span>';
  }

  function renderStats() {
    const est = STATE.data.estatistica;
    if (!est || !est.disponivel) {
      $("stats-empty").style.display = "block";
      $("stats-content").style.display = "none";
      return;
    }
    $("stats-empty").style.display = "none";
    $("stats-content").style.display = "block";

    const rg = est.resumo_global;
    const refMode = $("st-bench-ref") ? $("st-bench-ref").value : "indice";
    const sigCount = est.carteiras.filter((r) => getEffectiveVeredito(r) === "Significativo").length;
    const spaCls = rg.spa_ind_p_cons < 0.05 ? "pos" : rg.spa_ind_p_cons < 0.15 ? "" : "neg";
    $("stats-global-kpis").innerHTML = [
      { l: "Hansen SPA vs Índice (p)", v: fmtNum(rg.spa_ind_p_cons, 3), s: `Limites: [${fmtNum(rg.spa_ind_p_low, 3)}, ${fmtNum(rg.spa_ind_p_upp, 3)}] • RC p=${fmtNum(rg.rc_ind_p, 3)}`, c: spaCls },
      { l: "Hansen SPA vs Completa (p)", v: fmtNum(rg.spa_comp_p_cons, 3), s: `White RC p=${fmtNum(rg.rc_comp_p, 3)}`, c: rg.spa_comp_p_cons < 0.05 ? "pos" : "" },
      { l: "N efetivo (Múltiplos Testes)", v: fmtNum(rg.n_efetivo, 1), s: `de ${rg.n_estrategias} carteiras • SR₀=${fmtNum(rg.sr0_dsr_ann, 3)}` },
      { l: refMode === "completa" ? "Signif. vs Completa/Acaso" : "Sobrevivem FDR < 5%", v: refMode === "completa" ? `${sigCount} / ${rg.n_estrategias}` : `${rg.n_fdr_5pct} / ${rg.n_estrategias}`, s: `Significativas (ref. ${refMode === "completa" ? "1/N" : "Índice"}): ${sigCount}`, c: sigCount > 0 ? "pos" : "" },
      { l: "Acima do P95 Aleatório", v: `${rg.n_rand_p95} / ${rg.n_estrategias}`, s: `Monte Carlo M=${rg.n_random.toLocaleString("pt-BR")}/K` },
      { l: "Maior DSR", v: fmtNum(rg.best_dsr_val, 3), s: rg.best_dsr_label, c: rg.best_dsr_val >= 0.95 ? "pos" : "" },
    ].map((x) => `
      <div class="kpi-card">
        <div class="kpi-label">${x.l}</div>
        <div class="kpi-val ${x.c || ""}">${x.v}</div>
        <div class="kpi-sub">${x.s}</div>
      </div>`).join("");

    const filtered = getFilteredStatsRows();
    $("st-table-count").textContent = `${filtered.length} carteiras`;

    // 1. Monte Carlo Random Portfolios
    const rk = $("st-rand-k").value;
    const rd = est.random_dist[rk];
    if (rd) {
      const realK = est.carteiras.filter((r) => String(r.k) === rk).sort((a, b) => b.sharpe - a.sharpe);
      const bestK = realK[0];
      const ind = STATE.portMap["INDICE"];
      const comp = STATE.data.portfolios.find((p) => p.model === "Completa");
      const shapes = [
        { type: "line", x0: rd.p95, x1: rd.p95, y0: 0, y1: 1, yref: "paper", line: { color: "#64748b", width: 1.5, dash: "dot" } },
      ];
      const annotations = [
        { x: rd.p95, y: 0.97, yref: "paper", text: `P95 Acaso (${fmtNum(rd.p95, 2)})`, showarrow: false, font: { size: 10, color: "#64748b" }, yanchor: "bottom" },
      ];
      if (bestK) {
        shapes.push({ type: "line", x0: bestK.sharpe, x1: bestK.sharpe, y0: 0, y1: 1, yref: "paper", line: { color: "#0d9488", width: 2.4 } });
        annotations.push({ x: bestK.sharpe, y: 0.85, yref: "paper", text: `Melhor Real: ${bestK.label} (${fmtNum(bestK.sharpe, 2)})`, showarrow: true, arrowcolor: "#0d9488", font: { size: 10, color: "#0d9488" } });
      }
      if (ind) {
        shapes.push({ type: "line", x0: ind.metrics.sharpe, x1: ind.metrics.sharpe, y0: 0, y1: 1, yref: "paper", line: { color: "#d97706", width: 1.8, dash: "dash" } });
        annotations.push({ x: ind.metrics.sharpe, y: 0.72, yref: "paper", text: `Índice (${fmtNum(ind.metrics.sharpe, 2)})`, showarrow: false, font: { size: 10, color: "#d97706" } });
      }
      if (comp) {
        shapes.push({ type: "line", x0: comp.metrics.sharpe, x1: comp.metrics.sharpe, y0: 0, y1: 1, yref: "paper", line: { color: "#2563eb", width: 1.5, dash: "dashdot" } });
      }
      Plotly.newPlot("chart-st-random", [{
        x: rd.samples,
        type: "histogram",
        name: `Aleatórias K=${rk}`,
        marker: { color: "rgba(100,116,139,0.55)", line: { color: "rgba(100,116,139,0.8)", width: 0.5 } },
      }], plotThemeLayout({
        shapes,
        annotations,
        xaxis: { ...plotThemeLayout().xaxis, title: `Sharpe Ratio (Média acaso: ${fmtNum(rd.mean, 3)})` },
        yaxis: { ...plotThemeLayout().yaxis, title: "Frequência" },
      }), PLOT_CFG);
    }

    // 2. PSR (>Ind) vs DSR
    const topDsr = filtered.slice().sort((a, b) => b.sharpe - a.sharpe).slice(0, 14).reverse();
    Plotly.newPlot("chart-st-dsr", [
      { y: topDsr.map((r) => r.label), x: topDsr.map((r) => r.psr_ind * 100), name: "PSR (> Índice)", type: "bar", orientation: "h", marker: { color: "#2563eb" } },
      { y: topDsr.map((r) => r.label), x: topDsr.map((r) => r.dsr * 100), name: "DSR (Deflated)", type: "bar", orientation: "h", marker: { color: "#0d9488" } },
    ], plotThemeLayout({
      barmode: "group",
      margin: { l: 175, r: 20, t: 16, b: 42 },
      xaxis: { ...plotThemeLayout().xaxis, title: "Probabilidade (%)", range: [0, 105] },
      yaxis: { ...plotThemeLayout().yaxis, type: "category" },
      shapes: [{ type: "line", x0: 95, x1: 95, y0: 0, y1: 1, yref: "paper", line: { color: "#dc2626", width: 1.5, dash: "dash" } }],
    }), PLOT_CFG);

    // 3. Forest Plot com IC 95%
    const fmode = $("st-forest-mode").value;
    const fRows = filtered.slice().sort((a, b) => b[fmode === "alpha" ? "alpha" : fmode + "_dsr"] - a[fmode === "alpha" ? "alpha" : fmode + "_dsr"]).slice(0, 16).reverse();
    const fMult = fmode === "alpha" ? 100 : 1;
    const fVal = (r) => (fmode === "alpha" ? r.alpha : r[fmode + "_dsr"]) * fMult;
    const fLo = (r) => (fmode === "alpha" ? r.alpha_lo : r[fmode + "_lo"]) * fMult;
    const fHi = (r) => (fmode === "alpha" ? r.alpha_hi : r[fmode + "_hi"]) * fMult;
    const fEl = $("chart-st-forest");
    Plotly.newPlot(fEl, [{
      y: fRows.map((r) => r.label),
      x: fRows.map(fVal),
      customdata: fRows.map((r) => r.id),
      type: "scatter",
      mode: "markers",
      marker: {
        size: 9,
        color: fRows.map((r) => (fLo(r) > 0 ? "#0d9488" : fVal(r) > 0 ? "#2563eb" : "#dc2626")),
      },
      error_x: {
        type: "data",
        symmetric: false,
        array: fRows.map((r) => Math.max(0, fHi(r) - fVal(r))),
        arrayminus: fRows.map((r) => Math.max(0, fVal(r) - fLo(r))),
        thickness: 1.8,
        width: 4,
      },
      hovertemplate: "<b>%{y}</b>: %{x:.3f}<extra></extra>",
    }], plotThemeLayout({
      margin: { l: 175, r: 20, t: 16, b: 42 },
      xaxis: { ...plotThemeLayout().xaxis, title: fmode === "alpha" ? "Alpha Anualizado HAC (%)" : "Δ Sharpe (IC 95% bootstrap)" },
      yaxis: { ...plotThemeLayout().yaxis, type: "category" },
      shapes: [{ type: "line", x0: 0, x1: 0, y0: 0, y1: 1, yref: "paper", line: { color: "#dc2626", width: 1.6, dash: "dash" } }],
    }), PLOT_CFG);
    fEl.on("plotly_click", (ev) => openPortfolio(ev.points[0].customdata));

    // 4. Estabilidade por Regime
    const regLabels = rg.regimes_labels;
    const regTop = filtered.slice().sort((a, b) => b.sharpe - a.sharpe).slice(0, 6);
    const tracesReg = regLabels.map((rl, i) => ({
      x: [...regTop.map((r) => r.label.replace(" — ", "<br>")), "Índice"],
      y: [...regTop.map((r) => (r.regimes[rl] || {}).sharpe), (rg.regimes_indice[rl] || {}).sharpe],
      name: rl,
      type: "bar",
      marker: { color: PALETTE[i % PALETTE.length] },
    }));
    Plotly.newPlot("chart-st-regimes", tracesReg, plotThemeLayout({
      barmode: "group",
      margin: { l: 52, r: 16, t: 16, b: 84 },
      yaxis: { ...plotThemeLayout().yaxis, title: "Sharpe Ratio no Subperíodo" },
    }), PLOT_CFG);

    // 5. Efeito Perifericas vs Centrais (Ledoit-Wolf pareado)
    const pvc = est.perif_vs_cent || [];
    if (pvc.length > 0) {
      Plotly.newPlot("chart-st-pvc", [{
        x: pvc.map((r) => r.Modelo),
        y: pvc.map((r) => r.dSR_Perif_minus_Cent),
        type: "bar",
        marker: { color: pvc.map((r) => (r.dSR_Perif_minus_Cent >= 0 ? "#0d9488" : "#dc2626")) },
        error_y: {
          type: "data",
          symmetric: false,
          array: pvc.map((r) => Math.max(0, r.CI95_Hi - r.dSR_Perif_minus_Cent)),
          arrayminus: pvc.map((r) => Math.max(0, r.dSR_Perif_minus_Cent - r.CI95_Lo)),
          thickness: 1.8,
          width: 6,
        },
        text: pvc.map((r) => `p=${fmtNum(r.p_Two, 3)}`),
        textposition: "outside",
      }], plotThemeLayout({
        yaxis: { ...plotThemeLayout().yaxis, title: "Δ Sharpe (Periféricas 10 − Centrais 10)" },
        shapes: [{ type: "line", x0: 0, x1: 1, xref: "paper", y0: 0, y1: 0, line: { color: "#64748b", width: 1.3, dash: "dash" } }],
      }), PLOT_CFG);
    }

    // Tabela completa
    renderStatsTable(filtered);
  }

  function renderStatsTable(rows) {
    const s = STATE.sorts.stats;
    const sorted = sortRows(rows, s.col, s.dir);
    updateSortIndicators("table-stats", "stats");
    const tbody = document.querySelector("#table-stats tbody");
    tbody.innerHTML = sorted.map((r) => `
      <tr>
        <td><button class="link-btn" data-pid="${r.id}">${r.label}</button></td>
        <td class="num"><strong>${fmtNum(r.sharpe, 3)}</strong></td>
        <td class="num">${fmtPct(r.psr0, 1)}</td>
        <td class="num">${fmtPct(r.psr_ind, 1)}</td>
        <td class="num ${r.dsr >= 0.95 ? "pos" : ""}">${fmtPct(r.dsr, 1)}</td>
        <td class="num">${r.mintrl_ind === null ? "∞" : fmtNum(r.mintrl_ind, 1)}</td>
        <td class="num ${clsSign(r.alpha)}">${fmtPct(r.alpha, 2)}</td>
        <td class="num ${r.alpha_p < 0.05 ? "pos" : ""}">${fmtNum(r.alpha_p, 3)}</td>
        <td class="num ${r.alpha_q < 0.05 ? "pos" : ""}">${fmtNum(r.alpha_q, 3)}</td>
        <td class="num ${clsSign(r.lw_ind_dsr)}">${fmtNum(r.lw_ind_dsr, 3)}</td>
        <td class="num ${r.lw_ind_p < 0.05 ? "pos" : ""}">${fmtNum(r.lw_ind_p, 3)}</td>
        <td class="num ${r.lw_comp_p < 0.05 && r.lw_comp_dsr > 0 ? "pos" : ""}">${fmtNum(r.lw_comp_p, 3)}</td>
        <td class="num">${fmtPct(r.rand_pct, 1)}</td>
        <td class="num ${r.rand_p < 0.05 ? "pos" : ""}">${fmtNum(r.rand_p, 3)}</td>
        <td class="num">${fmtNum(r.wilc_p, 3)}</td>
        <td class="num">${r.regimes_ok} / 3</td>
        <td>${vereditoBadge(getEffectiveVeredito(r))}</td>
      </tr>`).join("");
    tbody.querySelectorAll("[data-pid]").forEach((b) => b.addEventListener("click", () => openPortfolio(b.dataset.pid)));
  }

  // =========================================================================
  // MODO MULTI-MERCADO (ALL): COMPARATIVO ENTRE AME × BRA × EUR
  // =========================================================================
  function getMMMarketList() {
    return STATE.manifest.markets.map((m) => m.mkt).filter((m) => STATE.allMarkets[m]);
  }

  function assignAverageRanks(items, valKey, higherBetter) {
    const valid = items.filter((it) => it[valKey] !== null && it[valKey] !== undefined && !Number.isNaN(it[valKey]));
    valid.sort((a, b) => higherBetter ? (b[valKey] - a[valKey]) : (a[valKey] - b[valKey]));
    const rankMap = {};
    let i = 0;
    while (i < valid.length) {
      let j = i;
      while (j + 1 < valid.length && Math.abs(valid[j + 1][valKey] - valid[i][valKey]) < 1e-12) j++;
      const avgR = (i + j) / 2 + 1;
      for (let t = i; t <= j; t++) rankMap[valid[t].id] = avgR;
      i = j + 1;
    }
    return rankMap;
  }

  function mmMean(arr) {
    const v = arr.filter((x) => x !== null && x !== undefined && !Number.isNaN(x));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }

  function mmRedeLabel(origem) {
    if (origem === "SEM" || origem === "SAM") return "Dinâmica";
    if (origem === "Estatico") return "Estática";
    return "Baseline (MEAN/LAST)";
  }

  function mmMktBadge(mkt) {
    return `<span class="mkt-badge mkt-badge-${mkt.toLowerCase()}">${mkt}</span>`;
  }

  function mmRankPill(r, total) {
    if (r === null || r === undefined) return "—";
    const cls = r <= 3 ? "rank-pill rank-top" : (total >= 8 && r >= total - 2) ? "rank-pill rank-bot" : "rank-pill";
    const txt = Number.isInteger(r) ? `#${r}` : `#${r.toFixed(1)}`;
    return `<span class="${cls}">${txt}</span>`;
  }

  function computeMMDataset() {
    const metricKey = $("mm-metric").value;
    const meta = MM_METRICS[metricKey] || MM_METRICS.sharpe;
    const kVal = $("mm-k").value;
    const scope = $("mm-scope").value;
    const mkts = getMMMarketList();

    const perMkt = {};
    const rankMaps = {};
    const benchVals = {};
    const idSets = [];

    mkts.forEach((mkt) => {
      const d = STATE.allMarkets[mkt];
      const ind = d.portfolios.find((p) => p.id === "INDICE");
      const comp = d.portfolios.find((p) => p.model === "Completa");
      benchVals[mkt] = {
        ind: ind ? ind.metrics[metricKey] : null,
        comp: comp ? comp.metrics[metricKey] : null,
      };
      const filtered = d.portfolios.filter((p) => {
        if (p.tipo === "Benchmark") return false;
        if (kVal !== "ALL" && String(p.k) !== kVal) return false;
        if (scope === "dissertacao") {
          return ["SEM", "SAM", "Estatico"].includes(p.origem) && ["Perifericas", "Centrais"].includes(p.tipo);
        }
        return true;
      });
      const mapP = {};
      const items = [];
      filtered.forEach((p) => {
        mapP[p.id] = p;
        const em = getEffectiveMetrics(p, STATE.txBps, d);
        items.push({ id: p.id, val: em[metricKey] });
      });
      perMkt[mkt] = mapP;
      rankMaps[mkt] = assignAverageRanks(items, "val", meta.higherBetter);
      idSets.push(new Set(filtered.map((p) => p.id)));
    });

    const commonIds = idSets.length
      ? Array.from(idSets[0]).filter((id) => idSets.every((s) => s.has(id)))
      : [];

    const rows = commonIds.map((id) => {
      const ref = perMkt[mkts[0]][id];
      const row = {
        id,
        label: ref.label,
        model: ref.model,
        origem: ref.origem,
        topo: ref.topo,
        tipo: ref.tipo,
        k: ref.k,
        rede: mmRedeLabel(ref.origem),
      };
      const ranks = [], vals = [], diffs = [], turns = [], vols = [], rets = [];
      mkts.forEach((mkt) => {
        const d = STATE.allMarkets[mkt];
        const p = perMkt[mkt][id];
        const em = getEffectiveMetrics(p, STATE.txBps, d);
        const v = em[metricKey];
        const r = rankMaps[mkt][id] !== undefined ? rankMaps[mkt][id] : null;
        row[`r_${mkt}`] = r;
        row[`v_${mkt}`] = v;
        if (r !== null) ranks.push(r);
        if (v !== null && v !== undefined && !Number.isNaN(v)) vals.push(v);
        if (v !== null && v !== undefined && benchVals[mkt].ind !== null && benchVals[mkt].ind !== undefined) {
          diffs.push(v - benchVals[mkt].ind);
        }
        turns.push(em.turnover);
        vols.push(em.ann_vol);
        rets.push(em.ann_ret);
      });
      row.avg_rank = mmMean(ranks);
      row.avg_val = mmMean(vals);
      row.avg_diff_ind = mmMean(diffs);
      row.avg_turn = mmMean(turns);
      row.avg_vol = mmMean(vols);
      row.avg_ret = mmMean(rets);
      return row;
    });

    rows.sort((a, b) => {
      const dr = (a.avg_rank ?? 999) - (b.avg_rank ?? 999);
      if (Math.abs(dr) > 1e-9) return dr;
      if (a.avg_val === null) return 1;
      if (b.avg_val === null) return -1;
      return meta.higherBetter ? (b.avg_val - a.avg_val) : (a.avg_val - b.avg_val);
    });
    rows.forEach((r, i) => { r.pos = i + 1; });

    return { mkts, metricKey, meta, kVal, scope, rows, perMkt, benchVals };
  }

  function openPortfolioInMarket(mkt, pid) {
    const ms = $("market-select");
    if (ms) ms.value = mkt;
    selectMarket(mkt, "portfolio").then(() => {
      openPortfolio(pid);
    });
  }

  function renderMMRanking() {
    const ds = computeMMDataset();
    const { mkts, metricKey, meta, kVal, scope, rows, perMkt, benchVals } = ds;
    const dirTxt = meta.higherBetter ? "maior é melhor" : "menor é melhor";

    $("mm-ranking-note").innerHTML = `
      <div class="thesis-callout-head">
        <span class="thesis-tag">Metodologia Intermercado da Dissertação • ${meta.label} (${dirTxt})</span>
        <button type="button" class="link-btn" data-jump-tab="research">Ver ficha da dissertação →</button>
      </div>
      <p>Cada estratégia é ranqueada <strong>dentro de cada mercado</strong> (<code>#1</code> = melhor em ${meta.label} naquele mercado). A <strong>Pontuação Média</strong> é a média aritmética das posições em <code>${mkts.join(", ")}</code> — assim como nas Tabelas agregadas da dissertação, <strong>quanto menor a pontuação média, mais consistente é a estratégia entre mercados desenvolvidos e emergentes</strong>. Escopo atual: <strong>${scope === "dissertacao" ? "Dissertação (SEM, SAM, Estático)" : "Expandido (+ MEAN, LAST, Híbridas)"}</strong> • <code>K = ${kVal}</code> (${rows.length} estratégias pareadas).</p>`;

    $("mm-bench-hint").textContent = `${meta.label} (${dirTxt})`;

    const bestOverall = rows[0];
    const perMktBest = {};
    mkts.forEach((mkt) => {
      const sortedM = rows.slice().filter((r) => r[`v_${mkt}`] !== null).sort((a, b) => meta.higherBetter ? (b[`v_${mkt}`] - a[`v_${mkt}`]) : (a[`v_${mkt}`] - b[`v_${mkt}`]));
      perMktBest[mkt] = sortedM[0] || null;
    });

    const kpiItems = [];
    if (bestOverall) {
      kpiItems.push({
        l: "Campeã Intermercado (Pont. Média)",
        v: fmtNum(bestOverall.avg_rank, 2),
        s: `${bestOverall.label} • Média ${meta.fmt(bestOverall.avg_val)}`,
        c: "pos",
      });
    }
    mkts.forEach((mkt) => {
      const b = perMktBest[mkt];
      if (!b) return;
      const d = STATE.allMarkets[mkt];
      kpiItems.push({
        l: `Top-1 em ${mkt} (${meta.label})`,
        v: meta.fmt(b[`v_${mkt}`]),
        s: `${b.label} • Índice ${meta.fmt(benchVals[mkt].ind)}`,
        c: "",
      });
    });
    const avgTurnBest = bestOverall ? bestOverall.avg_turn : null;
    const avgBeatInd = rows.filter((r) => r.avg_diff_ind !== null && (meta.higherBetter ? r.avg_diff_ind > 0 : r.avg_diff_ind < 0)).length;
    kpiItems.push({
      l: "Estratégias > Índice (Média 3 Mkts)",
      v: `${avgBeatInd} / ${rows.length}`,
      s: `${bestOverall ? `Turnover da Top-1: ${fmtPct(avgTurnBest, 1)}` : ""}`,
      c: avgBeatInd > rows.length / 2 ? "pos" : "",
    });
    kpiItems.push({
      l: "Amplitude Média (Top-1 − Pior)",
      v: rows.length >= 2 ? meta.fmtDiff(rows[0].avg_val - rows[rows.length - 1].avg_val) : "—",
      s: `Entre #1 e #${rows.length} no escopo atual`,
      c: "",
    });
    $("mm-kpis").innerHTML = kpiItems.map((x) => `
      <div class="kpi-card">
        <div class="kpi-label">${x.l}</div>
        <div class="kpi-val ${x.c}">${x.v}</div>
        <div class="kpi-sub">${x.s}</div>
      </div>`).join("");

    // 1. Benchmarks × Tipos × Top-1 por Mercado
    const scalePct = ["ann_ret", "ann_vol", "max_dd", "cvar_95", "alpha_ann", "turnover"].includes(metricKey) ? 100 : 1;
    const yTitle = scalePct === 100 ? `${meta.label} (%)` : meta.label;
    const seriesDefs = [
      { name: "Top-1 Estratégia", color: "#0f2b5b", get: (m) => perMktBest[m] ? perMktBest[m][`v_${m}`] : null },
      { name: "Periféricas (méd.)", color: "#0d9488", get: (m) => mmMean(rows.filter((r) => r.tipo === "Perifericas").map((r) => r[`v_${m}`])) },
      { name: "Centrais (méd.)", color: "#2563eb", get: (m) => mmMean(rows.filter((r) => r.tipo === "Centrais").map((r) => r[`v_${m}`])) },
    ];
    if (rows.some((r) => r.tipo === "Hibrida")) {
      seriesDefs.push({ name: "Híbridas (méd.)", color: "#7c3aed", get: (m) => mmMean(rows.filter((r) => r.tipo === "Hibrida").map((r) => r[`v_${m}`])) });
    }
    seriesDefs.push({ name: "Completa (1/N)", color: "#16a34a", get: (m) => benchVals[m].comp });
    seriesDefs.push({ name: "Índice Oficial", color: "#d97706", get: (m) => benchVals[m].ind });

    Plotly.newPlot("chart-mm-bench", seriesDefs.map((s) => ({
      x: mkts,
      y: mkts.map((m) => { const v = s.get(m); return v === null || v === undefined ? null : v * scalePct; }),
      name: s.name,
      type: "bar",
      marker: { color: s.color },
      hovertemplate: `%{x} • ${s.name}: %{y:.2f}${scalePct === 100 ? "%" : ""}<extra></extra>`,
    })), plotThemeLayout({
      barmode: "group",
      yaxis: { ...plotThemeLayout().yaxis, title: yTitle },
    }), PLOT_CFG);

    // 2. Curvas Base 100: Top-1 vs Índice em cada mercado
    const tracesCurves = [];
    mkts.forEach((mkt) => {
      const d = STATE.allMarkets[mkt];
      const top = perMktBest[mkt];
      const ind = d.portfolios.find((p) => p.id === "INDICE");
      const col = MKT_COLORS[mkt] || "#475569";
      if (top) {
        const pTop = perMkt[mkt][top.id];
        tracesCurves.push({
          x: d.dates,
          y: pTop.curve.map((v) => (v / pTop.curve[0]) * 100),
          name: `${mkt} Top-1 (${top.model})`,
          type: "scatter",
          mode: "lines",
          line: { width: 2.2, color: col },
          hovertemplate: `%{x}<br>${mkt} Top-1 (${top.label}): %{y:.1f}<extra></extra>`,
        });
      }
      if (ind) {
        tracesCurves.push({
          x: d.dates,
          y: ind.curve.map((v) => (v / ind.curve[0]) * 100),
          name: `${mkt} Índice`,
          type: "scatter",
          mode: "lines",
          line: { width: 1.5, dash: "dot", color: col },
          opacity: 0.72,
          hovertemplate: `%{x}<br>${mkt} Índice: %{y:.1f}<extra></extra>`,
        });
      }
    });
    Plotly.newPlot("chart-mm-curves", tracesCurves, plotThemeLayout({
      yaxis: { ...plotThemeLayout().yaxis, title: "Índice Base 100" },
    }), PLOT_CFG);

    // 3. Heatmap Ranking Intra-Mercado (Estratégia × Mercado)
    const hmRows = rows.slice(0, Math.min(rows.length, 30)).reverse();
    Plotly.newPlot("chart-mm-heatmap", [{
      x: [...mkts, "Média"],
      y: hmRows.map((r) => r.label),
      z: hmRows.map((r) => [...mkts.map((m) => r[`r_${m}`]), r.avg_rank]),
      type: "heatmap",
      colorscale: "Tealrose",
      zmin: 1,
      zmax: Math.max(2, rows.length),
      texttemplate: "%{z:.1f}",
      hovertemplate: "<b>%{y}</b><br>%{x}: Rank %{z:.2f}<extra></extra>",
    }], plotThemeLayout({
      margin: { l: 175, r: 20, t: 16, b: 44 },
      xaxis: { ...plotThemeLayout().xaxis, side: "top" },
    }), PLOT_CFG);

    // 4. Scatter Risco × Retorno Multi-Mercado
    const scTraces = mkts.map((mkt) => {
      const d = STATE.allMarkets[mkt];
      const pts = rows.map((r) => perMkt[mkt][r.id]).filter(Boolean);
      return {
        x: pts.map((p) => p.metrics.ann_vol * 100),
        y: pts.map((p) => p.metrics.ann_ret * 100),
        text: pts.map((p) => `<b>${mkt}</b> • ${p.label}<br>${meta.label}: ${meta.fmt(p.metrics[metricKey])}<br>CAGR: ${fmtPct(p.metrics.ann_ret)} | Vol: ${fmtPct(p.metrics.ann_vol)}`),
        customdata: pts.map((p) => `${mkt}||${p.id}`),
        name: `${mkt} — ${d.meta.nome.split(" (")[0]}`,
        mode: "markers",
        type: "scatter",
        marker: {
          size: pts.map((p) => Math.max(8, Math.min(18, (p.metrics.sharpe || 0) * 26))),
          color: MKT_COLORS[mkt] || "#64748b",
          symbol: pts.map((p) => p.tipo === "Centrais" ? "diamond" : p.tipo === "Hibrida" ? "square" : "circle"),
          line: { width: 1, color: "#fff" },
          opacity: 0.88,
        },
        hovertemplate: "%{text}<extra></extra>",
      };
    });
    // Adiciona marcadores de Índice
    scTraces.push({
      x: mkts.map((m) => STATE.allMarkets[m].portfolios.find((p) => p.id === "INDICE").metrics.ann_vol * 100),
      y: mkts.map((m) => STATE.allMarkets[m].portfolios.find((p) => p.id === "INDICE").metrics.ann_ret * 100),
      text: mkts.map((m) => { const p = STATE.allMarkets[m].portfolios.find((x) => x.id === "INDICE"); return `<b>${m} Índice</b><br>SR: ${fmtNum(p.metrics.sharpe, 3)} | CAGR: ${fmtPct(p.metrics.ann_ret)} | Vol: ${fmtPct(p.metrics.ann_vol)}`; }),
      customdata: mkts.map((m) => `${m}||INDICE`),
      name: "Índices Oficiais",
      mode: "markers+text",
      textposition: "top center",
      textfont: { size: 10 },
      type: "scatter",
      marker: { size: 13, symbol: "star", color: "#0f172a", line: { width: 1.5, color: "#fbbf24" } },
      hovertemplate: "%{text}<extra></extra>",
    });
    const scEl = $("chart-mm-scatter");
    Plotly.newPlot(scEl, scTraces, plotThemeLayout({
      xaxis: { ...plotThemeLayout().xaxis, title: "Volatilidade Anualizada (%)" },
      yaxis: { ...plotThemeLayout().yaxis, title: "Retorno Anualizado (%)" },
    }), PLOT_CFG);
    scEl.on("plotly_click", (ev) => {
      const cd = ev.points[0].customdata;
      if (cd && cd.includes("||")) {
        const [mkt, pid] = cd.split("||");
        openPortfolioInMarket(mkt, pid);
      }
    });

    // 5. Tabela Ordenável
    renderMMRankingTable(ds);
  }

  function renderMMRankingTable(ds) {
    if (!ds) ds = computeMMDataset();
    const { rows, meta } = ds;
    const q = ($("mm-search").value || "").trim().toLowerCase();
    const filtered = rows.filter((r) => !q || r.label.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || r.origem.toLowerCase().includes(q) || r.tipo.toLowerCase().includes(q));
    $("mm-table-count").textContent = `${filtered.length} estratégias`;

    const s = STATE.sorts.mmRanking;
    const sorted = sortRows(filtered, s.col, s.dir);
    const total = rows.length;
    const tbody = document.querySelector("#table-mm-ranking tbody");
    tbody.innerHTML = sorted.map((r) => {
      const diffCls = r.avg_diff_ind === null ? "" : (meta.higherBetter ? clsSign(r.avg_diff_ind) : clsSign(-r.avg_diff_ind));
      return `
        <tr>
          <td class="num"><strong>${r.pos}º</strong></td>
          <td><button type="button" class="link-btn" data-jump-mkt="BRA" data-jump-pid="${r.id}" title="Abrir esta carteira no Brasil (ou clique nos valores AME/BRA/EUR)">${r.label}</button></td>
          <td>${r.origem}</td>
          <td>${r.topo}</td>
          <td>${tipoPill(r.tipo)}</td>
          <td class="num"><strong>${fmtNum(r.avg_rank, 2)}</strong></td>
          <td class="num">${mmRankPill(r.r_AME, total)}</td>
          <td class="num"><button type="button" class="link-btn" data-jump-mkt="AME" data-jump-pid="${r.id}">${meta.fmt(r.v_AME)}</button></td>
          <td class="num">${mmRankPill(r.r_BRA, total)}</td>
          <td class="num"><button type="button" class="link-btn" data-jump-mkt="BRA" data-jump-pid="${r.id}">${meta.fmt(r.v_BRA)}</button></td>
          <td class="num">${mmRankPill(r.r_EUR, total)}</td>
          <td class="num"><button type="button" class="link-btn" data-jump-mkt="EUR" data-jump-pid="${r.id}">${meta.fmt(r.v_EUR)}</button></td>
          <td class="num"><strong>${meta.fmt(r.avg_val)}</strong></td>
          <td class="num ${diffCls}">${r.avg_diff_ind !== null ? meta.fmtDiff(r.avg_diff_ind) : "—"}</td>
          <td class="num">${fmtPct(r.avg_turn, 1)}</td>
        </tr>`;
    }).join("");
  }

  function buildFactorGroups(rows, keyFn, mkts, metricKey, meta) {
    const groups = {};
    rows.forEach((r) => {
      const g = keyFn(r);
      if (!groups[g]) groups[g] = [];
      groups[g].push(r);
    });
    const out = Object.entries(groups).map(([grp, arr]) => {
      const obj = { grp, n: arr.length, avg_rank: mmMean(arr.map((x) => x.avg_rank)), avg_val: mmMean(arr.map((x) => x.avg_val)) };
      mkts.forEach((m) => { obj[`v_${m}`] = mmMean(arr.map((x) => x[`v_${m}`])); });
      return obj;
    });
    out.sort((a, b) => (a.avg_rank ?? 999) - (b.avg_rank ?? 999));
    return out;
  }

  function renderMMFactors() {
    const ds = computeMMDataset();
    const { mkts, metricKey, meta, rows } = ds;
    const scalePct = ["ann_ret", "ann_vol", "max_dd", "cvar_95", "alpha_ann", "turnover"].includes(metricKey) ? 100 : 1;
    const yTitle = scalePct === 100 ? `${meta.label} (%)` : meta.label;

    const gTipo = buildFactorGroups(rows, (r) => r.tipo === "Perifericas" ? "Periféricas" : r.tipo === "Hibrida" ? "Híbridas" : "Centrais", mkts, metricKey, meta);
    const gRede = buildFactorGroups(rows, (r) => r.rede, mkts, metricKey, meta);
    const gMod = buildFactorGroups(rows, (r) => r.origem, mkts, metricKey, meta);
    const gTopo = buildFactorGroups(rows, (r) => r.topo === "PMFG" ? "GPMF (PMFG)" : "AGM (MST)", mkts, metricKey, meta);
    const gCross = buildFactorGroups(rows, (r) => `${r.origem} • ${r.tipo === "Perifericas" ? "Perif." : r.tipo === "Hibrida" ? "Híbr." : "Cent."}`, mkts, metricKey, meta);

    // 1. Tipo de Carteira por Mercado
    Plotly.newPlot("chart-mm-tipo", mkts.map((m) => ({
      x: gTipo.map((g) => g.grp),
      y: gTipo.map((g) => g[`v_${m}`] * scalePct),
      name: m,
      type: "bar",
      marker: { color: MKT_COLORS[m] },
      hovertemplate: `${m} • %{x}: %{y:.2f}${scalePct === 100 ? "%" : ""}<extra></extra>`,
    })), plotThemeLayout({ barmode: "group", yaxis: { ...plotThemeLayout().yaxis, title: yTitle } }), PLOT_CFG);

    // 2. Modelo Agregado por Mercado
    Plotly.newPlot("chart-mm-modelo", mkts.map((m) => ({
      x: gMod.map((g) => g.grp),
      y: gMod.map((g) => g[`v_${m}`] * scalePct),
      name: m,
      type: "bar",
      marker: { color: MKT_COLORS[m] },
      hovertemplate: `${m} • %{x}: %{y:.2f}${scalePct === 100 ? "%" : ""}<extra></extra>`,
    })), plotThemeLayout({ barmode: "group", yaxis: { ...plotThemeLayout().yaxis, title: yTitle } }), PLOT_CFG);

    // 3. Filtragem + Dinâmica vs Estática
    const tdGroups = [...gTopo, ...gRede];
    Plotly.newPlot("chart-mm-topo-dyn", mkts.map((m) => ({
      x: tdGroups.map((g) => g.grp),
      y: tdGroups.map((g) => g[`v_${m}`] * scalePct),
      name: m,
      type: "bar",
      marker: { color: MKT_COLORS[m] },
      hovertemplate: `${m} • %{x}: %{y:.2f}${scalePct === 100 ? "%" : ""}<extra></extra>`,
    })), plotThemeLayout({
      barmode: "group",
      margin: { l: 56, r: 20, t: 16, b: 64 },
      yaxis: { ...plotThemeLayout().yaxis, title: yTitle },
    }), PLOT_CFG);

    // 4. Análise Cruzada Modelo × Tipo (Pontuação Média)
    const crossSorted = gCross.slice().sort((a, b) => b.avg_rank - a.avg_rank);
    Plotly.newPlot("chart-mm-cross", [{
      y: crossSorted.map((g) => g.grp),
      x: crossSorted.map((g) => g.avg_rank),
      type: "bar",
      orientation: "h",
      marker: {
        color: crossSorted.map((g) => g.avg_rank <= (rows.length * 0.45) ? "#0d9488" : g.avg_rank >= (rows.length * 0.65) ? "#dc2626" : "#2563eb"),
      },
      text: crossSorted.map((g) => `${fmtNum(g.avg_rank, 2)} (${meta.fmt(g.avg_val)})`),
      textposition: "outside",
      hovertemplate: "<b>%{y}</b><br>Pontuação Média: %{x:.2f}<extra></extra>",
    }], plotThemeLayout({
      margin: { l: 120, r: 80, t: 16, b: 42 },
      xaxis: { ...plotThemeLayout().xaxis, title: "Pontuação Média de Ranking (menor = melhor)" },
      yaxis: { ...plotThemeLayout().yaxis, type: "category" },
    }), PLOT_CFG);

    // 5. Radar Normalizado dos 3 Mercados (6 dimensões)
    const radarAxes = [
      { label: "Sharpe Médio", raw: (m) => mmMean(rows.map((r) => STATE.allMarkets[m].portfolios.find((p) => p.id === r.id).metrics.sharpe)), higher: true },
      { label: "CAGR Médio", raw: (m) => mmMean(rows.map((r) => STATE.allMarkets[m].portfolios.find((p) => p.id === r.id).metrics.ann_ret)), higher: true },
      { label: "Estabilidade (Baixa Vol)", raw: (m) => mmMean(rows.map((r) => STATE.allMarkets[m].portfolios.find((p) => p.id === r.id).metrics.ann_vol)), higher: false },
      { label: "Proteção Drawdown", raw: (m) => mmMean(rows.map((r) => STATE.allMarkets[m].portfolios.find((p) => p.id === r.id).metrics.max_dd)), higher: true },
      { label: "Baixo Turnover", raw: (m) => mmMean(rows.map((r) => STATE.allMarkets[m].portfolios.find((p) => p.id === r.id).metrics.turnover)), higher: false },
      { label: "% > P95 Aleatório", raw: (m) => { const est = STATE.allMarkets[m].estatistica; return est && est.disponivel ? (est.resumo_global.n_rand_p95 / est.resumo_global.n_estrategias) : 0; }, higher: true },
    ];
    const axisRaws = radarAxes.map((ax) => mkts.map((m) => ax.raw(m)));
    const normScore = (axIdx, mktIdx) => {
      const vals = axisRaws[axIdx];
      const lo = Math.min(...vals), hi = Math.max(...vals);
      if (hi - lo < 1e-12) return 60;
      const frac = radarAxes[axIdx].higher ? (vals[mktIdx] - lo) / (hi - lo) : (hi - vals[mktIdx]) / (hi - lo);
      return 20 + frac * 80;
    };
    const thetaClosed = [...radarAxes.map((a) => a.label), radarAxes[0].label];
    Plotly.newPlot("chart-mm-radar", mkts.map((m, mi) => {
      const rs = radarAxes.map((_, ai) => normScore(ai, mi));
      return {
        type: "scatterpolar",
        r: [...rs, rs[0]],
        theta: thetaClosed,
        fill: "toself",
        name: m,
        line: { color: MKT_COLORS[m], width: 2.2 },
        opacity: 0.72,
      };
    }), plotThemeLayout({
      polar: {
        bgcolor: "rgba(0,0,0,0)",
        radialaxis: { visible: true, range: [0, 105], showticklabels: false, gridcolor: isDark() ? "rgba(148,163,184,0.22)" : "rgba(15,23,42,0.12)" },
        angularaxis: { gridcolor: isDark() ? "rgba(148,163,184,0.22)" : "rgba(15,23,42,0.12)" },
      },
      margin: { l: 40, r: 40, t: 30, b: 40 },
    }), PLOT_CFG);

    // 6. As 5 mini-tabelas estilo dissertação
    const renderMiniTable = (title, groups) => `
      <div class="factor-box">
        <h4>${title}</h4>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Grupo</th><th class="num">Pont. Méd.</th><th class="num">Méd. ${meta.label.split(" ")[0]}</th>${mkts.map((m) => `<th class="num">${m}</th>`).join("")}</tr>
            </thead>
            <tbody>
              ${groups.map((g, idx) => `
                <tr>
                  <td><strong>${idx + 1}.</strong> ${g.grp} <span class="mm-sub">(${g.n} estr.)</span></td>
                  <td class="num"><strong>${fmtNum(g.avg_rank, 2)}</strong></td>
                  <td class="num">${meta.fmt(g.avg_val)}</td>
                  ${mkts.map((m) => `<td class="num">${meta.fmt(g[`v_${m}`])}</td>`).join("")}
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>`;

    $("mm-factor-tables").innerHTML = [
      renderMiniTable("Tipo de Carteira (tab. Tipo)", gTipo),
      renderMiniTable("Tipo de Rede (Dinâmica vs Estática)", gRede),
      renderMiniTable("Modelo Agregado", gMod),
      renderMiniTable("Método de Filtragem (GPMF vs AGM)", gTopo),
      renderMiniTable("Cruzado: Modelo × Tipo", gCross),
    ].join("");
  }

  function renderMMStats() {
    const mkts = getMMMarketList();

    // 1. Tabela consolidada
    const rowsHtml = mkts.map((m) => {
      const d = STATE.allMarkets[m];
      const est = d.estatistica;
      const ind = d.portfolios.find((p) => p.id === "INDICE");
      const comp = d.portfolios.find((p) => p.model === "Completa");
      if (!est || !est.disponivel) {
        return `<tr><td>${mmMktBadge(m)}</td><td colspan="12">Estatística pesada não disponível para ${m}.</td></tr>`;
      }
      const rg = est.resumo_global;
      return `
        <tr>
          <td>${mmMktBadge(m)} <span class="mm-sub">${d.meta.data_inicio} → ${d.meta.data_fim}</span></td>
          <td class="num">${d.meta.n_acoes}</td>
          <td class="num">${fmtNum(ind.metrics.sharpe, 3)}</td>
          <td class="num">${fmtNum(comp.metrics.sharpe, 3)}</td>
          <td class="num">${fmtNum(rg.n_efetivo, 2)}</td>
          <td class="num ${rg.rc_ind_p < 0.05 ? "pos" : ""}">${fmtNum(rg.rc_ind_p, 4)}</td>
          <td class="num ${rg.spa_ind_p_cons < 0.05 ? "pos" : ""}">${fmtNum(rg.spa_ind_p_cons, 4)}</td>
          <td class="num ${rg.rc_comp_p < 0.05 ? "pos" : ""}">${fmtNum(rg.rc_comp_p, 4)}</td>
          <td class="num ${rg.spa_comp_p_cons < 0.05 ? "pos" : ""}">${fmtNum(rg.spa_comp_p_cons, 4)}</td>
          <td class="num"><strong>${rg.n_significativo}</strong> / ${rg.n_moderada} / ${rg.n_acaso}</td>
          <td class="num">${rg.n_fdr_5pct}</td>
          <td class="num ${rg.n_rand_p95 > 0 ? "pos" : ""}">${rg.n_rand_p95}</td>
          <td><button type="button" class="link-btn" data-jump-mkt="${m}" data-jump-pid="${rg.best_dsr_id}">${rg.best_dsr_label}</button> <span class="mm-sub">DSR ${fmtNum(rg.best_dsr_val, 4)}</span></td>
        </tr>`;
    }).join("");

    $("table-mm-stats-summary").innerHTML = `
      <thead>
        <tr>
          <th>Mercado</th>
          <th class="num">N</th>
          <th class="num">Índ. SR</th>
          <th class="num">Comp. SR</th>
          <th class="num">N<sub>eff</sub></th>
          <th class="num">RC Índ.</th>
          <th class="num">SPA Índ.</th>
          <th class="num">RC Comp.</th>
          <th class="num">SPA Comp.</th>
          <th class="num">Sig/Mod/Acaso</th>
          <th class="num">FDR&lt;5%</th>
          <th class="num">≥P95 Rand</th>
          <th>Melhor DSR</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>`;

    // 2. Gráfico p-valores globais White RC & Hansen SPA
    const statLabels = ["RC vs Índice", "SPA vs Índice", "RC vs Completa", "SPA vs Completa"];
    Plotly.newPlot("chart-mm-spa", mkts.filter((m) => STATE.allMarkets[m].estatistica && STATE.allMarkets[m].estatistica.disponivel).map((m) => {
      const rg = STATE.allMarkets[m].estatistica.resumo_global;
      return {
        x: statLabels,
        y: [rg.rc_ind_p, rg.spa_ind_p_cons, rg.rc_comp_p, rg.spa_comp_p_cons],
        name: m,
        type: "bar",
        marker: { color: MKT_COLORS[m] },
        text: [rg.rc_ind_p, rg.spa_ind_p_cons, rg.rc_comp_p, rg.spa_comp_p_cons].map((v) => fmtNum(v, 3)),
        textposition: "outside",
      };
    }), plotThemeLayout({
      barmode: "group",
      yaxis: { ...plotThemeLayout().yaxis, title: "p-valor (menor = mais significativo)", range: [0, 0.72] },
      shapes: [{ type: "line", x0: 0, x1: 1, xref: "paper", y0: 0.05, y1: 0.05, line: { color: "#dc2626", width: 1.6, dash: "dash" } }],
      annotations: [{ x: 0.99, xref: "paper", y: 0.055, text: "p = 0,05", showarrow: false, font: { size: 10, color: "#dc2626" }, xanchor: "right", yanchor: "bottom" }],
    }), PLOT_CFG);

    // 3. Efeito Pareado Perifericas_10 - Centrais_10
    const allModelsSet = new Set();
    mkts.forEach((m) => {
      const pvc = (STATE.allMarkets[m].estatistica || {}).perif_vs_cent || [];
      pvc.forEach((r) => allModelsSet.add(r.Modelo));
    });
    const modList = Array.from(allModelsSet).sort();
    Plotly.newPlot("chart-mm-pvc", mkts.map((m) => {
      const pvc = (STATE.allMarkets[m].estatistica || {}).perif_vs_cent || [];
      return {
        x: modList,
        y: modList.map((mod) => { const r = pvc.find((x) => x.Modelo === mod); return r ? r.dSR_Perif_minus_Cent : null; }),
        name: m,
        type: "bar",
        marker: { color: MKT_COLORS[m] },
        hovertemplate: `${m} • %{x}: ΔSR = %{y:.3f}<extra></extra>`,
      };
    }), plotThemeLayout({
      barmode: "group",
      margin: { l: 56, r: 20, t: 16, b: 84 },
      yaxis: { ...plotThemeLayout().yaxis, title: "Δ Sharpe (Periféricas 10 − Centrais 10)" },
      shapes: [{ type: "line", x0: 0, x1: 1, xref: "paper", y0: 0, y1: 0, line: { color: "#64748b", width: 1.3, dash: "dash" } }],
    }), PLOT_CFG);

    // 4. Turnover × Sharpe por Modelo (K=10)
    const origs = ["SEM", "SAM", "Estatico", "MEAN", "LAST"];
    Plotly.newPlot("chart-mm-turn-sr", mkts.map((m) => {
      const k10 = STATE.allMarkets[m].portfolios.filter((p) => p.tipo !== "Benchmark" && p.k === 10);
      const pts = origs.map((o) => {
        const arr = k10.filter((p) => p.origem === o);
        return {
          o,
          t: mmMean(arr.map((p) => p.metrics.turnover)) * 100,
          s: mmMean(arr.map((p) => p.metrics.sharpe)),
        };
      });
      return {
        x: pts.map((p) => p.t),
        y: pts.map((p) => p.s),
        text: pts.map((p) => p.o),
        name: m,
        mode: "markers+text",
        textposition: "top center",
        textfont: { size: 10 },
        type: "scatter",
        marker: { size: 12, color: MKT_COLORS[m], line: { width: 1, color: "#fff" } },
        hovertemplate: `<b>${m} • %{text}</b><br>Turnover Médio: %{x:.1f}%<br>Sharpe Médio (K=10): %{y:.3f}<extra></extra>`,
      };
    }), plotThemeLayout({
      xaxis: { ...plotThemeLayout().xaxis, title: "Turnover Mensal Médio (%)" },
      yaxis: { ...plotThemeLayout().yaxis, title: "Sharpe Ratio Médio (K = 10)" },
    }), PLOT_CFG);

    // 5. Robustez Intermercado: Massa eta_9 e Z-score de Permutação Temporal
    const robTraces = [];
    const robCats = [];
    mkts.forEach((m) => {
      const rb = STATE.allMarkets[m].robustez;
      if (!rb || !rb.disponivel) return;
      const pr = (rb.perm_resumo || []).filter((r) => r.Protocolo === "Permutacao_Camadas" && ["Perifericas_10", "Centrais_10"].includes(r.Carteira));
      const xs = pr.map((r) => `${r.Topologia} ${r.Carteira === "Perifericas_10" ? "Perif." : "Cent."}`);
      xs.forEach((x) => { if (!robCats.includes(x)) robCats.push(x); });
      robTraces.push({
        x: xs,
        y: pr.map((r) => r.Z_Score_Sharpe),
        name: m,
        type: "bar",
        marker: { color: MKT_COLORS[m] },
        text: pr.map((r) => `Z=${fmtNum(r.Z_Score_Sharpe, 2)}`),
        textposition: "outside",
        hovertemplate: `${m} • %{x}<br>Z-Score Permutação: %{y:.2f}<extra></extra>`,
      });
    });
    const etaSummary = mkts.map((m) => {
      const rb = STATE.allMarkets[m].robustez;
      if (!rb || !rb.disponivel || !rb.dominant_pesos) return "";
      const mst9 = rb.dominant_pesos.find((r) => r.Topologia === "MST" && r.Camada_Relativa_tau === 9);
      const pmfg9 = rb.dominant_pesos.find((r) => r.Topologia === "PMFG" && r.Camada_Relativa_tau === 9);
      return `${m}: η₉ MST=${mst9 ? fmtPct(mst9.Peso_Medio_SEM_eta, 1) : "—"} / PMFG=${pmfg9 ? fmtPct(pmfg9.Peso_Medio_SEM_eta, 1) : "—"}`;
    }).filter(Boolean).join(" • ");
    Plotly.newPlot("chart-mm-rob", robTraces, plotThemeLayout({
      barmode: "group",
      yaxis: { ...plotThemeLayout().yaxis, title: "Z-Score (Permutação Camadas SEM)" },
      shapes: [
        { type: "line", x0: 0, x1: 1, xref: "paper", y0: 1.96, y1: 1.96, line: { color: "#0d9488", width: 1.2, dash: "dot" } },
        { type: "line", x0: 0, x1: 1, xref: "paper", y0: 0, y1: 0, line: { color: "#64748b", width: 1.1 } },
        { type: "line", x0: 0, x1: 1, xref: "paper", y0: -1.96, y1: -1.96, line: { color: "#dc2626", width: 1.2, dash: "dot" } },
      ],
      annotations: [{ x: 0.5, xref: "paper", y: -0.26, yref: "paper", text: etaSummary, showarrow: false, font: { size: 10.5, color: isDark() ? "#94a3b8" : "#64748b" } }],
      margin: { l: 56, r: 20, t: 16, b: 84 },
    }), PLOT_CFG);
  }

  // =========================================================================
  // INICIALIZAÇÃO E LISTENERS
  // =========================================================================
  function init() {
    if (!STATE.manifest || !STATE.manifest.markets || STATE.manifest.markets.length === 0) {
      $("loading-banner").textContent = "Nenhum dado encontrado em docs/data/. Execute: python gerar_metricas_site.py";
      return;
    }

    const ms = $("market-select");
    ms.innerHTML =
      STATE.manifest.markets.map((m) => `<option value="${m.mkt}">${m.mkt} — ${m.nome}</option>`).join("") +
      (STATE.manifest.markets.length > 1
        ? `<option value="ALL">🌐 TODOS — Comparativo entre Mercados (${STATE.manifest.markets.map((m) => m.mkt).join(" × ")})</option>`
        : "");
    ms.value = STATE.manifest.default_market || STATE.manifest.markets[0].mkt;
    ms.addEventListener("change", () => selectMarket(ms.value));

    $("theme-toggle").addEventListener("click", () => {
      const next = isDark() ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      $("theme-icon").textContent = next === "dark" ? "☀" : "☾";
      renderActiveTab(true);
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Atalhos internos para trocar de aba ou abrir carteira específica de outro mercado
    document.body.addEventListener("click", (ev) => {
      const mktBtn = ev.target.closest("[data-jump-mkt][data-jump-pid]");
      if (mktBtn) {
        openPortfolioInMarket(mktBtn.dataset.jumpMkt, mktBtn.dataset.jumpPid);
        return;
      }
      const btn = ev.target.closest("[data-jump-tab]");
      if (!btn) return;
      const targetTab = btn.dataset.jumpTab;
      if (targetTab) {
        switchTab(targetTab);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

    // Copiar BibTeX (com fallback compatível com file://)
    const copyBibBtn = $("btn-copy-bibtex");
    if (copyBibBtn) {
      let bibTimer = null;
      copyBibBtn.addEventListener("click", () => {
        const codeEl = $("bibtex-code");
        const fb = $("bibtex-feedback");
        const text = codeEl ? codeEl.textContent : "";
        const showOk = () => {
          if (!fb) return;
          fb.textContent = "✓ BibTeX copiado!";
          clearTimeout(bibTimer);
          bibTimer = setTimeout(() => { fb.textContent = ""; }, 2500);
        };
        const fallbackCopy = () => {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          try {
            document.execCommand("copy");
            showOk();
          } catch (e) {
            if (fb) fb.textContent = "Não foi possível copiar automaticamente — abra o bloco abaixo.";
          }
          document.body.removeChild(ta);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(showOk).catch(fallbackCopy);
        } else {
          fallbackCopy();
        }
      });
    }

    // Simulador de custos de transação (0..50 bps)
    $("tx-bps").addEventListener("input", () => setTxBps($("tx-bps").value, true));
    document.querySelectorAll("[data-tx-preset]").forEach((btn) => {
      btn.addEventListener("click", () => setTxBps(btn.dataset.txPreset, true));
    });
    $("port-tx-badge").addEventListener("click", () => {
      const cycle = [0, 10, 20, 30];
      const idx = cycle.indexOf(STATE.txBps);
      setTxBps(cycle[(idx + 1) % cycle.length], true);
    });

    // Overview filters & reset
    ["ov-topo", "ov-origem", "ov-tipo", "ov-k"].forEach((id) => $(id).addEventListener("change", () => renderOverview()));
    $("ov-search").addEventListener("input", () => renderOverviewTable(getFilteredOverview()));
    $("btn-reset-ov").addEventListener("click", () => {
      $("ov-topo").value = "ALL";
      $("ov-origem").value = "ALL";
      $("ov-tipo").value = "ALL";
      $("ov-k").value = "10";
      $("ov-search").value = "";
      renderOverview();
    });

    // Portfolio filters (bloco estruturado + seletor reduzido)
    ["pf-topo", "pf-origem", "pf-tipo", "pf-k"].forEach((id) => $(id).addEventListener("change", () => {
      refreshPortfolioSelect(true);
      if (STATE.selectedPortId && STATE.portMap[STATE.selectedPortId]) renderPortfolio();
    }));
    $("pf-search").addEventListener("input", () => {
      refreshPortfolioSelect(true);
      if (STATE.selectedPortId && STATE.portMap[STATE.selectedPortId]) renderPortfolio();
    });
    $("btn-reset-pf").addEventListener("click", () => {
      $("pf-topo").value = "ALL";
      $("pf-origem").value = "ALL";
      $("pf-tipo").value = "ALL";
      $("pf-k").value = "10";
      $("pf-search").value = "";
      refreshPortfolioSelect(true);
      if (STATE.selectedPortId && STATE.portMap[STATE.selectedPortId]) renderPortfolio();
    });
    $("port-select").addEventListener("change", () => {
      if ($("port-select").value) {
        STATE.selectedPortId = $("port-select").value;
        renderPortfolio();
      }
    });
    $("port-contrib-metric").addEventListener("change", () => renderPortfolioContrib(STATE.portMap[STATE.selectedPortId]));
    $("port-contrib-search").addEventListener("input", () => renderPortfolioContrib(STATE.portMap[STATE.selectedPortId]));
    ["net-topo", "net-model", "net-snap", "net-k"].forEach((id) => $(id).addEventListener("change", () => renderNetworkGraph()));
    $("reb-slider").addEventListener("input", () => renderRebalanceInspector(STATE.portMap[STATE.selectedPortId]));
    $("reb-prev").addEventListener("click", () => { $("reb-slider").value = Math.max(1, Number($("reb-slider").value) - 1); renderRebalanceInspector(STATE.portMap[STATE.selectedPortId]); });
    $("reb-next").addEventListener("click", () => { $("reb-slider").value = Math.min(STATE.data.meta.n_janelas, Number($("reb-slider").value) + 1); renderRebalanceInspector(STATE.portMap[STATE.selectedPortId]); });

    // Robustness tipo selector
    $("rob-tipo").addEventListener("change", () => renderRobustness());

    // Stats filters & reset
    ["st-topo", "st-origem", "st-tipo", "st-k", "st-veredito", "st-bench-ref", "st-rand-k", "st-forest-mode"].forEach((id) => $(id).addEventListener("change", () => renderStats()));
    $("btn-reset-st").addEventListener("click", () => {
      $("st-topo").value = "ALL";
      $("st-origem").value = "ALL";
      $("st-tipo").value = "ALL";
      $("st-k").value = "10";
      $("st-veredito").value = "ALL";
      $("st-bench-ref").value = "indice";
      renderStats();
    });

    // Stock filters
    $("stock-select").addEventListener("change", () => { STATE.selectedTicker = $("stock-select").value; renderStock(); syncUrlHash(); });
    $("stock-k-filter").addEventListener("change", () => renderStock());
    $("stock-contrib-metric").addEventListener("change", () => renderStock());
    $("stock-overlay-port").addEventListener("change", () => {
      const pid = $("stock-overlay-port").value;
      renderStockPriceOverlay(STATE.selectedTicker);
      const fEl = $("chart-stock-freq");
      if (fEl && fEl.data && fEl.data[0] && fEl.data[0].customdata) {
        const ids = fEl.data[0].customdata;
        Plotly.restyle(fEl, {
          "marker.opacity": [ids.map((id) => (id === pid ? 1 : 0.72))],
          "marker.line.color": [ids.map((id) => (id === pid ? (isDark() ? "#fbbf24" : "#0f172a") : "rgba(0,0,0,0)"))],
          "marker.line.width": [ids.map((id) => (id === pid ? 2.5 : 0))],
        });
      }
    });
    $("stock-rank-topo").addEventListener("change", () => renderStockRanks(STATE.selectedTicker));
    $("all-stocks-search").addEventListener("input", () => renderAllStocksTable());

    // Compare filters
    ["cmp-a", "cmp-b", "cmp-c", "cmp-d"].forEach((id) => $(id).addEventListener("change", () => renderCompare()));

    // Multi-market filters & reset
    ["mm-metric", "mm-k", "mm-scope"].forEach((id) => $(id).addEventListener("change", () => {
      STATE.renderedTabs["mm-ranking"] = false;
      STATE.renderedTabs["mm-factors"] = false;
      if (STATE.isMultiMarket) renderActiveTab(true);
    }));
    $("mm-search").addEventListener("input", () => {
      if (STATE.isMultiMarket && STATE.activeTab === "mm-ranking") renderMMRankingTable();
    });
    $("btn-reset-mm").addEventListener("click", () => {
      $("mm-metric").value = "sharpe";
      $("mm-k").value = "10";
      $("mm-scope").value = "dissertacao";
      $("mm-search").value = "";
      STATE.renderedTabs["mm-ranking"] = false;
      STATE.renderedTabs["mm-factors"] = false;
      if (STATE.isMultiMarket) renderActiveTab(true);
    });

    // Exportar CSV
    $("btn-export-overview").addEventListener("click", () => {
      const rows = getFilteredOverview().map((p) => {
        const m = getEffectiveMetrics(p);
        return [p.id, p.label, p.topo, p.tipo, p.k, m.sharpe, m.sortino, m.calmar, m.ann_ret, m.ann_vol, m.max_dd, m.alpha_ann, m.beta, m.ir, m.turnover, m.win_rate, m.top5_share];
      });
      downloadCSV(`ranking_${STATE.mkt}_${STATE.txBps}bps.csv`, ["ID", "Carteira", "Topo", "Tipo", "K", "Sharpe", "Sortino", "Calmar", "CAGR", "Vol", "MaxDD", "Alpha", "Beta", "IR", "Turnover", "WinRate", "Top5Share"], rows);
    });
    $("btn-export-port-contrib").addEventListener("click", () => {
      const port = STATE.portMap[STATE.selectedPortId];
      if (!port || !port.contrib.length) return;
      const rows = port.contrib.map(parseContribRow).map((r) => [r.ticker, r.n_janelas, r.pct_janelas, r.max_streak, r.dV, r.pct_lucro, r.pct_ret_log, r.risk_share, r.hit_rate, r.ret_medio_janela, r.eff_log_janela, r.ret_em_carteira, r.ret_buy_hold]);
      downloadCSV(`atribuicao_${STATE.mkt}_${port.id}.csv`, ["Ticker", "Janelas", "PctTempo", "MaxStreak", "ContribMonetaria", "PctLucro", "PctRetLog", "PctRisco", "HitRate", "RetMedJan", "EficLogJan", "RetEmCarteira", "BuyHold"], rows);
    });
    $("btn-export-all-stocks").addEventListener("click", () => {
      const rows = STATE.data.stocks.map((st) => [st.ticker, st.app_total_k10, st.app_perif_k10, st.app_cent_k10, st.sum_contrib_k10, st.top_port_freq, st.top_port_contrib, st.bh.cum_ret, st.bh.sharpe]);
      downloadCSV(`acoes_${STATE.mkt}.csv`, ["Ticker", "Aparicoes_K10", "Perif_K10", "Cent_K10", "SomaContrib_K10", "TopCarteiraFreq", "TopCarteiraContrib", "BH_CumRet", "BH_Sharpe"], rows);
    });
    $("btn-export-stats").addEventListener("click", () => {
      const rows = getFilteredStatsRows().map((r) => [r.id, r.label, r.sharpe, r.psr0, r.psr_ind, r.dsr, r.mintrl_ind, r.alpha, r.alpha_p, r.alpha_q, r.lw_ind_dsr, r.lw_ind_p, r.lw_comp_dsr, r.lw_comp_p, r.rand_pct, r.rand_p, r.wilc_p, r.regimes_ok, getEffectiveVeredito(r)]);
      downloadCSV(`estatistica_${STATE.mkt}_${$("st-bench-ref").value}.csv`, ["ID", "Carteira", "Sharpe", "PSR0", "PSR_Ind", "DSR", "MinTRL_Ind", "AlphaHAC", "p_Alpha", "q_FDR", "LW_Ind_dSR", "p_LW_Ind", "LW_Comp_dSR", "p_LW_Comp", "Pct_Aleat", "p_Rand", "p_Wilc", "Regimes_OK", "Veredito"], rows);
    });
    $("btn-export-mm-ranking").addEventListener("click", () => {
      const ds = computeMMDataset();
      const rows = ds.rows.map((r) => [r.pos, r.id, r.label, r.origem, r.topo, r.tipo, r.avg_rank, r.r_AME, r.v_AME, r.r_BRA, r.v_BRA, r.r_EUR, r.v_EUR, r.avg_val, r.avg_diff_ind, r.avg_turn]);
      downloadCSV(`intermercado_${ds.metricKey}_${ds.scope}_K${ds.kVal}.csv`, ["Pos", "ID", "Estrategia", "Modelo", "Topo", "Tipo", "PontMedia", "Rank_AME", "Val_AME", "Rank_BRA", "Val_BRA", "Rank_EUR", "Val_EUR", "Media3Mkts", "DeltaVsIndice", "TurnoverMedio"], rows);
    });

    // Table sorting
    bindTableSort("table-overview", "overview", () => renderOverviewTable(getFilteredOverview()));
    bindTableSort("table-port-contrib", "portContrib", () => renderPortfolioContrib(STATE.portMap[STATE.selectedPortId]));
    bindTableSort("table-stock-ports", "stockPorts", () => renderStockPortsTable(collectStockEntries(STATE.selectedTicker, $("stock-k-filter").value)));
    bindTableSort("table-all-stocks", "allStocks", () => renderAllStocksTable());
    bindTableSort("table-stats", "stats", () => renderStatsTable(getFilteredStatsRows()));
    bindTableSort("table-mm-ranking", "mmRanking", () => renderMMRankingTable());

    // Expor API interna compartilhada para enhancements.js (Pacotes A, B e C)
    window.__PORTFOLIO_APP__ = {
      STATE, $, fmtPct, fmtNum, fmtMoney, clsSign, plotThemeLayout, PLOT_CFG,
      PALETTE, MKT_COLORS, isDark, getEffectiveMetrics, getEffectiveCurve,
      setTxBps, computeDrawdown, getHeldIndicesForWindow, openPortfolio,
      openStock, selectMarket, switchTab, syncUrlHash, renderNetworkGraph,
    };

    // Recolher guia rápido automaticamente em telas menores (mobile)
    if (window.innerWidth < 768) {
      const mg = document.querySelector(".model-guide");
      if (mg) mg.removeAttribute("open");
    }

    if (window.__PORTFOLIO_ENH__ && window.__PORTFOLIO_ENH__.init) {
      window.__PORTFOLIO_ENH__.init();
    }

    // Aplicar deep-link inicial via hash (#mkt=...&tab=...&port=...&ticker=...&bps=...)
    const initH = parseInitialHash();
    STATE.skipHashSync = true;
    if (initH.bps) setTxBps(initH.bps, false);
    const validMkts = STATE.manifest.markets.map((m) => m.mkt);
    const startMkt = (initH.mkt === "ALL" || validMkts.includes(initH.mkt)) ? initH.mkt : ms.value;
    ms.value = startMkt;

    selectMarket(startMkt, initH.tab || null).then(() => {
      STATE.skipHashSync = false;
      if (startMkt !== "ALL" && initH.tab === "portfolio" && initH.port && STATE.portMap[initH.port]) {
        openPortfolio(initH.port);
      } else if (startMkt !== "ALL" && initH.tab === "stock" && initH.ticker && STATE.stockMap[initH.ticker]) {
        openStock(initH.ticker);
      }
      syncUrlHash();
    }).catch((err) => {
      STATE.skipHashSync = false;
      $("loading-banner").textContent = "Erro ao carregar mercado: " + err.message;
      console.error(err);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
