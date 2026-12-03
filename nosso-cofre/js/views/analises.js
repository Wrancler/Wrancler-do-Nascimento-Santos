// Análises inteligentes: médias, tendências, previsões, alertas e sugestões.
import { analisar } from '../insights.js';
import { brl, pct, monthLabel, monthName } from '../money.js';
import { CAT_SAIDA, CAT_COR } from '../constants.js';
import { itemInsight, vazio, esc } from '../ui.js';
import { grafico, cor } from '../charts.js';

export const titulo = 'Análises';
const mesesTxt = (n) => (n === 1 ? '1 mês' : `${n} meses`);

export function render(root, ctx) {
  const ia = analisar(ctx.state);
  const s = ia.stats;
  if (!s.meses.length) {
    root.innerHTML = `<header class="page-head"><div><h1>Análises</h1></div></header>${vazio('As análises aparecem conforme vocês registram lançamentos. Com 2 ou 3 meses de histórico, as comparações ficam bem mais úteis.')}`;
    return;
  }
  const totalGastos = s.topCategorias.reduce((a, [, v]) => a + v, 0) || 1;
  const tendTxt = {
    melhorando: 'Estão melhorando: a economia média dos últimos 3 meses é maior que a do período anterior.',
    piorando: 'A economia média dos últimos 3 meses está menor que a do período anterior.',
    estavel: 'A capacidade de economia está estável nos últimos meses.',
  }[s.tendencia] || 'Ainda não há meses suficientes para medir a tendência (são necessários pelo menos 4 meses fechados).';

  root.innerHTML = `
  <header class="page-head"><div><p class="eyebrow">Estamos melhorando ou piorando?</p><h1>Análises inteligentes</h1></div></header>

  <section class="card tendencia-card ${s.tendencia || ''}"><h2>Tendência</h2><p>${tendTxt}</p></section>

  <section class="cards-grid">
    <article class="card kpi"><span class="rotulo">Contribuição média/mês</span><strong>${brl(s.mediaGeral.contrib)}</strong><span class="sub">${s.mediaGeral.n ? `${s.mediaGeral.n} meses fechados` : 'mês atual'}</span></article>
    <article class="card kpi"><span class="rotulo">Gasto médio/mês</span><strong>${brl(s.mediaGeral.saidas)}</strong><span class="sub">últimos 3: ${brl(s.media3.saidas)}</span></article>
    <article class="card kpi"><span class="rotulo">Economia média/mês</span><strong>${brl(s.mediaGeral.economia)}</strong><span class="sub">últimos 3: ${brl(s.media3.economia)}</span></article>
    <article class="card kpi"><span class="rotulo">Melhor mês</span><strong>${s.melhor ? monthLabel(s.melhor.key) : '—'}</strong><span class="sub">${s.melhor ? `economizaram ${brl(s.melhor.economia)}` : ''}</span></article>
    <article class="card kpi"><span class="rotulo">Mês mais difícil</span><strong>${s.pior ? monthLabel(s.pior.key) : '—'}</strong><span class="sub">${s.pior ? `economia de ${brl(s.pior.economia)}` : ''}</span></article>
  </section>

  <section class="grid-2">
    <article class="card"><h2>Alertas</h2>${ia.alertas.length ? `<ul class="insights">${ia.alertas.map(itemInsight).join('')}</ul>` : '<p class="muted">Nada fora do normal por enquanto.</p>'}</article>
    <article class="card"><h2>Destaques e sugestões</h2><ul class="insights">${[...ia.destaques, ...ia.sugestoes].map(itemInsight).join('') || '<li class="muted">Sem destaques ainda.</li>'}</ul></article>
  </section>

  <section class="grid-2">
    <article class="card"><h2>Capacidade de poupança</h2><p class="sub">Economia de cada mês e média móvel de 3 meses</p><div class="chart-box"><canvas id="g-poupanca"></canvas></div></article>
    <article class="card"><h2>Previsão de saldo</h2><p class="sub">Mantendo a economia média dos últimos 3 meses (${brl(s.media3.economia)}/mês)</p>
      <ul class="sim-pontos">${s.saldoFuturo.map((p) => `<li><span>Em ${p.meses} meses</span><b>${brl(p.valor)}</b><em>${monthLabel(p.mes, true)}</em></li>`).join('')}</ul></article>
  </section>

  <section class="card"><h2>Quando as metas serão alcançadas?</h2>
    ${ia.previsoes.length ? `<div class="tabela-wrap"><table class="tabela">
      <thead><tr><th>Meta</th><th>Falta</th><th>Ritmo considerado</th><th>Previsão</th><th>Necessário p/ prazo</th></tr></thead>
      <tbody>${ia.previsoes.map((p) => `<tr><td>${esc(p.nome)}</td><td>${brl(p.falta)}</td><td>${brl(p.ritmo.valor)}/mês <em class="muted">(${p.ritmo.fonte})</em></td>
        <td>${Number.isFinite(p.meses) ? `~${mesesTxt(p.meses)}` : 'sem ritmo'}</td><td>${p.necessario ? `${brl(p.necessario)}/mês` : '—'}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">Nenhuma meta ativa em andamento.</p>'}
  </section>

  <section class="grid-2">
    <article class="card"><h2>Categorias que mais consomem</h2>
      ${s.topCategorias.length ? `<ul class="cat-lista">${s.topCategorias.slice(0, 6).map(([c, v]) => `<li><div class="cat-top"><span><i class="dot" style="background:${CAT_COR[c]}"></i>${CAT_SAIDA[c] || c}</span><span>${brl(v)} <em>${pct(v / totalGastos)}</em></span></div>
        <div class="barra"><span style="width:${(v / s.topCategorias[0][1]) * 100}%;background:${CAT_COR[c]}"></span></div></li>`).join('')}</ul>` : '<p class="muted">Sem despesas.</p>'}
    </article>
    <article class="card"><h2>Comparação entre períodos</h2>
      ${s.comparacao ? `<p class="sub">Média mensal: ${s.comparacao.anteriorKeys.map((k) => monthName(k)).join(', ')} vs ${s.comparacao.recenteKeys.map((k) => monthName(k)).join(', ')}</p>
      <div class="tabela-wrap"><table class="tabela"><thead><tr><th></th><th>Antes</th><th>Recente</th></tr></thead><tbody>
        <tr><td>Entradas</td><td>${brl(s.comparacao.anterior.entradas)}</td><td>${brl(s.comparacao.recente.entradas)}</td></tr>
        <tr><td>Saídas</td><td>${brl(s.comparacao.anterior.saidas)}</td><td>${brl(s.comparacao.recente.saidas)}</td></tr>
        <tr><td>Economia</td><td>${brl(s.comparacao.anterior.economia)}</td><td>${brl(s.comparacao.recente.economia)}</td></tr>
      </tbody></table></div>` : '<p class="muted">São necessários pelo menos 4 meses fechados para comparar períodos.</p>'}
    </article>
  </section>`;

  const base = s.fechados.length ? s.fechados.slice(-12) : s.meses.slice(-12);
  const movel = base.map((_, i) => {
    const jan = base.slice(Math.max(0, i - 2), i + 1);
    return Math.round(jan.reduce((a, m) => a + m.economia, 0) / jan.length);
  });
  grafico(root.querySelector('#g-poupanca'), {
    type: 'bar',
    data: { labels: base.map((m) => monthLabel(m.key, true)), datasets: [
      { type: 'line', label: 'Média móvel', data: movel, borderColor: cor('--ink'), backgroundColor: 'transparent', pointRadius: 0, tension: 0.3, borderWidth: 2 },
      { label: 'Economia do mês', data: base.map((m) => m.economia), backgroundColor: base.map((m) => (m.economia < 0 ? cor('--neg') : cor('--w'))), borderRadius: 4 },
    ] },
  });
}
