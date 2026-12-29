# Portfólios baseados em Grafos de Correlação & Redes Supra-Evolutivas

Painel interativo desenvolvido como complemento à dissertação de mestrado em Tecnologia (**FT/UNICAMP, 2025**) para explorar carteiras de ações construídas via centralidade de autovetor em redes estáticas e temporais nos mercados **americano**, **brasileiro** e **europeu**.

> **Acesse o site interativo online:**  
> **[https://matheuspadovani.github.io/portfolios-grafos/](https://matheuspadovani.github.io/portfolios-grafos/)**

> **Dissertação de Mestrado Completa (Repositório da UNICAMP):**  
> *Redes Estáticas e Temporais na Otimização de Portfólios de Ações: Uma Análise entre Mercados Desenvolvidos e Emergentes*  
> **Autor:** Matheus Rosisca Padovani • **Orientador:** Prof. Dr. João Roberto Bertini Júnior • **Defesa:** 30/07/2025  
> **[https://repositorio.unicamp.br/acervo/detalhe/1518208](https://repositorio.unicamp.br/acervo/detalhe/1518208)**

---

## Mercados Analisados

| Código | Mercado | Benchmark Oficial | Período (out-of-sample) | Ativos | Carteiras |
|---|---|---|---|---:|---:|
| **`AME`** | Estados Unidos | S&P 100 | abr/2009 – dez/2024 | 88 | 82 |
| **`BRA`** | Brasil | Ibovespa (universo IBrA) | abr/2009 – jan/2025 | 81 | 82 |
| **`EUR`** | Europa | EURO STOXX 50 (universo STOXX) | abr/2009 – jan/2025 | 93 | 82 |
| **`ALL`** | **Comparativo Intermercado** | `AME × BRA × EUR` | Consolidado | — | Rankings & Fatorial |

---

## Funcionalidades do Painel

- **Ranking & Visão Geral:** gráfico Risco × Retorno clicável, curvas acumuladas dos Top 5 + benchmarks, filtros por topologia/modelo/tipo/tamanho (`K`) e **Simulador Interativo de Custos de Transação (`0` a `50 bps`)** com recálculo instantâneo de Sharpe, CAGR, Sortino, Calmar, Alpha e lucro líquido (sincronizado também no Comparador e no modo `ALL`).
- **Explorador de Carteira:** evolução patrimonial (bruta vs. líquida), *drawdown* (*underwater*), retornos anuais, **distribuição por janela (`win_ret`) com VaR/CVaR 95%, Skew, Kurt e HHI**, **Rolling Sharpe (~2 anos)**, **teste de estresse em 5 crises históricas**, **Top-5 piores drawdowns com tempo de recuperação**, **composição setorial ao longo do tempo**, atribuição exata por ação (Carino diário + risco marginal), inspetor de rebalanceamentos e **visualizador interativo da rede (`MST / AGM` vs. `PMFG / GPMF`) com 12 snapshots animados (`▶ Animar`) e coloração por Setor Econômico**.
- **Explorador de Ação:** em quais carteiras cada ticker apareceu mais vezes, quanto contribuiu, heatmap modelo × tipo, preço *Buy-and-Hold* com faixas sombreadas nos períodos em carteira, evolução do ranking de centralidade e **Mapa Estrutural do Mercado** (`Centralidade Média × Buy-and-Hold` colorido por setor).
- **Comparador de Carteiras:** comparação lado a lado de até 4 carteiras com custos `bps` ativos e decomposição das ações que explicam a diferença entre `A` e `B`.
- **Modo `ALL` (Comparativo entre Mercados + Simulador Global):** reproduz e expande as tabelas de **pontuação média de ranking intra-mercado** e **análise fatorial** da dissertação, radar multi-métrica, auditoria estatística comparada e **Simulador de Portfólio Global (`AME + BRA + EUR`) & Aporte** com matriz de correlação 3×3 e cálculo de redução de risco.
- **Robustez & Testes:** 7 testes pós-defesa + **sobreposição Jaccard**, **autocorrelação lag-1**, **linha do tempo de `k*(t)`**, **Termômetro de Risco Sistêmico (`λ_max(t)/N` e `ρ̄(t)`)** e **Laboratório Adaptativo por Regime (`λ_max Switcher` sem *look-ahead*)**.
- **Estatística & Significância:** PSR, Deflated Sharpe Ratio (DSR com `N_eff` espectral), MinTRL, Alpha/Beta Newey-West HAC, bootstrap estacionário em blocos de Ledoit-Wolf, Monte Carlo de 2.000 carteiras aleatórias, Benjamini-Hochberg FDR, White's Reality Check, Hansen's SPA e seletor de referência (`vs. Índice` vs. `vs. Completa 1/N & Acaso`).
- **Recursos de UX & Divulgação:** busca rápida **`Ctrl+K`**, botão **Copiar link** (*deep-linking* via `#mkt=...&tab=...`), tooltips **`?`** nas métricas técnicas, layout responsivo para celular (`< 640px`), indicadores de ordenação, tema claro/escuro, favicon/Open Graph e exportação em CSV (UTF-8).

---

## Terminologia (Dissertação ↔ Painel)

| Na Dissertação (PT) | No Painel (EN) | Descrição |
|---|---|---|
| **AGM** (Árvore Geradora Mínima) | `MST` | Grafo conexo acíclico com `N − 1` arestas (Mantegna, 1999) |
| **GPMF** (Grafo Planar Maximamente Filtrado) | `PMFG` | Grafo planar com `3(N − 2)` arestas que preserva *cliques* locais (Tumminello et al., 2005) |
| **MSA / MSAD** (Matriz Supra-Adjacente Diagonal) | `SAM` | Contribuição original da dissertação (`W = 0`) — *“O Especialista”* |
| **MSE** (Matriz Supra-Evolutiva) | `SEM` | Bloco-triangular inferior com acoplamento causal `W` — *“O Generalista Robusto”* |
| **Estático** (`E_AGM` / `E_GPMF`) | `SMST` / `SPMFG` | Rede única construída sobre os 325 pregões agregados do bloco |
| **Híbrida** *(trabalho futuro)* | `Hibrida` | Extensão pós-defesa combinando metade *Centrais* + metade *Periféricas* |
| **Média das Camadas** | `MEAN` | Baseline pós-defesa: média aritmética simples (1/10) dos autovetores das 10 janelas |
| **Última Janela** | `LAST` | Baseline pós-defesa míope usando apenas os últimos 100 pregões |

> **Nota de transparência científica:** o painel estende os dados da dissertação defendida até jan/2025, corrige a ordenação cronológica das janelas e usa acoplamento autorregressivo acelerado `AR(p, d=1)`, além de adicionar as extensões pós-defesa (`Híbridas`, `K ∈ {5, 10, 20}`, `MEAN`, `LAST`, testes de robustez, atribuição por ação e estatística pesada).

---

## Executar Localmente

O site é 100% estático (sem necessidade de build ou Node.js):

- Abra `index.html` diretamente no navegador (funciona offline via `file://`), **ou**
- Sirva localmente com Python:

```bash
python -m http.server 8000
```

e acesse `http://localhost:8000/`.

---

## Como Citar

```bibtex
@mastersthesis{padovani2025redes,
  author  = {Padovani, Matheus Rosisca},
  title   = {Redes Est{\'a}ticas e Temporais na Otimiza{\c{c}}{\~a}o de Portf{\'o}lios de A{\c{c}}{\~o}es: Uma An{\'a}lise entre Mercados Desenvolvidos e Emergentes},
  school  = {Faculdade de Tecnologia, Universidade Estadual de Campinas (UNICAMP)},
  address = {Limeira, SP, Brasil},
  year    = {2025},
  month   = {jul},
  type    = {Disserta{\c{c}}{\~a}o (Mestrado em Tecnologia)},
  note    = {Orientador: Prof. Dr. Jo{\~a}o Roberto Bertini J{\'u}nior. Defesa em 30/07/2025},
  url     = {https://repositorio.unicamp.br/acervo/detalhe/1518208}
}
```
