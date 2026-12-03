// Despesas: por mês, por categoria e como foram divididas.
import { ativos, totais, parteDe, medias, porMes } from '../calc.js';
import { brl, pct, monthLabel, currentMonth, addMonths, monthKey } from '../money.js';
import { CAT_SAIDA, CAT_COR } from '../constants.js';
import { vazio } from '../ui.js';
import { linhaLancamento } from './lancamentos.js';

export const titulo = 'Despesas';
let mes = currentMonth();

export function render(root, ctx) {
  const { state } = ctx;
  const sai = ativos(state.entries).filter((e) => e.tipo === 'saida');
  const doMes = sai.filter((e) => monthKey(e.data) === mes);
  const total = doMes.reduce((a, e) => a + e.valor, 0);
  const cats = {};
  for (const e of doMes) cats[e.categoria] = (cats[e.categoria] || 0) + e.valor;
  const ordem = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  const maior = ordem[0]?.[1] || 1;
  const parte = { wrancler: 0, jenifer: 0 };
  for (const e of doMes) { parte.wrancler += parteDe(e, 'wrancler'); parte.jenifer += parteDe(e, 'jenifer'); }
  const t = totais(state.entries);
  const med = medias(porMes(state.entries), 3);

  root.innerHTML = `
  <header class="page-head">
    <div><p class="eyebrow">Quanto gastamos?</p><h1>Despesas</h1></div>
    <button class="btn primary" data-acao="novo-lancamento" data-preset='{"tipo":"saida","categoria":"alimentacao"}'>+ Registrar despesa</button>
  </header>

  <div class="seletor-mes">
    <button class="icon-btn" data-mes="-1" aria-label="Mês anterior">‹</button>
    <h2>${monthLabel(mes)}</h2>
    <button class="icon-btn" data-mes="1" aria-label="Próximo mês" ${mes >= currentMonth() ? 'disabled' : ''}>›</button>
  </div>

  <section class="cards-grid tres-col">
    <article class="card kpi"><span class="rotulo">Gasto no mês</span><strong>${brl(total)}</strong><span class="sub">${med.n ? `média mensal: ${brl(med.saidas)}` : `${doMes.length} despesas`}</span></article>
    <article class="card kpi"><span class="rotulo">Parte do Wrancler</span><strong class="p-w">${brl(parte.wrancler)}</strong><span class="sub">${brl(t.gastoPorPessoa.wrancler)} no total</span></article>
    <article class="card kpi"><span class="rotulo">Parte da Jenifer</span><strong class="p-j">${brl(parte.jenifer)}</strong><span class="sub">${brl(t.gastoPorPessoa.jenifer)} no total</span></article>
  </section>

  ${doMes.length ? `
  <section class="grid-2">
    <article class="card"><h2>Por categoria</h2>
      <ul class="cat-lista">${ordem.map(([c, v]) => `
        <li><div class="cat-top"><span><i class="dot" style="background:${CAT_COR[c]}"></i>${CAT_SAIDA[c] || c}</span><span>${brl(v)} <em>${pct(v / total)}</em></span></div>
        <div class="barra"><span style="width:${(v / maior) * 100}%;background:${CAT_COR[c]}"></span></div></li>`).join('')}
      </ul></article>
    <article class="card"><h2>Despesas do mês</h2><ul class="lista-lanc">${doMes.map((e) => linhaLancamento(e)).join('')}</ul></article>
  </section>` : vazio(`Nenhuma despesa em ${monthLabel(mes)}.`)}`;

  root.querySelectorAll('[data-mes]').forEach((b) => {
    b.onclick = () => { mes = addMonths(mes, Number(b.dataset.mes)); render(root, ctx); };
  });
}
