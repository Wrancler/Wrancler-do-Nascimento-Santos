import { totais, porMes, mesDe, planoDoMes, planoVsReal, metaPrincipal, metasAtivas, progressoMeta } from '../calc.js';
import { analisar } from '../insights.js';
import { brl, pct, currentMonth, addMonths, monthLabel, monthName } from '../money.js';
import { fioCasal, barra, itemInsight, saudacao, nomeDe, esc, vazio } from '../ui.js';
import { grafico, cor } from '../charts.js';
import { CAT_SAIDA, CAT_COR } from '../constants.js';

export const titulo = 'Início';

export function render(root, ctx) {
  const { state, me } = ctx;
  const t = totais(state.entries);
  const meses = porMes(state.entries);
  const cur = currentMonth();
  const mCur = mesDe(meses, cur);
  const prox = addMonths(cur, 1);
  const planoProx = planoDoMes(prox, state);
  const pvCur = planoVsReal(mCur, planoDoMes(cur, state));
  const meta = metaPrincipal(state);
  const pm = meta && progressoMeta(meta, state.entries);
  const ia = analisar(state);
  const mensagens = [...ia.alertas.filter((a) => a.nivel === 'atencao'), ...ia.destaques, ...ia.sugestoes].slice(0, 4);
  const tend = ia.stats.tendencia;
  const ultimos = meses.slice(-12);

  if (!state.entries.length) {
    root.innerHTML = `
      <header class="page-head"><div><p class="eyebrow">${saudacao()}, ${nomeDe(me)}</p><h1>Nosso cofre</h1></div></header>
      ${vazio('Ainda não há lançamentos. Comecem registrando a contribuição deste mês: o saldo, os gráficos e as análises aparecem a partir daí.',
    '<button class="btn primary" data-acao="novo-lancamento">Registrar primeira contribuição</button>')}`;
    return;
  }

  root.innerHTML = `
  <header class="page-head">
    <div><p class="eyebrow">${saudacao()}, ${nomeDe(me)}</p><h1>Quanto temos?</h1></div>
    <button class="btn primary so-desktop" data-acao="novo-lancamento">+ Novo lançamento</button>
  </header>

  <section class="hero card">
    <div class="hero-top">
      <div>
        <span class="rotulo">Saldo atual</span>
        <strong class="numero-hero ${t.saldo < 0 ? 'neg' : ''}">${brl(t.saldo)}</strong>
        <span class="sub">${brl(t.entradas)} entraram · ${brl(t.saidas)} saíram</span>
      </div>
      ${tend ? `<span class="tendencia ${tend}">${{ melhorando: '↗ Economia melhorando', piorando: '↘ Economia caindo', estavel: '→ Economia estável' }[tend]}</span>` : ''}
    </div>
    <h2 class="h-pergunta">Quanto cada um colocou?</h2>
    ${fioCasal(t.porPessoa, { alto: true })}
    ${t.doCasal ? `<p class="sub pequeno">+ ${brl(t.doCasal)} em rendimentos e entradas do casal.</p>` : ''}
  </section>

  <section class="cards-grid kpis-dash">
    <article class="card kpi"><span class="kpi-ico" aria-hidden="true">📈</span><span class="rotulo">Total acumulado</span><strong>${brl(t.entradas)}</strong><span class="sub">tudo o que já entrou no cofre</span></article>
    <article class="card kpi"><span class="kpi-ico" aria-hidden="true">📊</span><span class="rotulo">Gastos de ${monthName(cur)}</span><strong>${brl(mCur.saidas)}</strong><span class="sub">${brl(t.saidas)} no total</span></article>
    <article class="card kpi"><span class="kpi-ico" aria-hidden="true">🗓️</span><span class="rotulo">Este mês</span><strong>${brl(pvCur.realizado)}</strong>
      ${barra(pvCur.pct, pvCur.atingido ? 'ok' : '')}<span class="sub">${pvCur.planejado ? (pvCur.atingido ? 'planejado atingido' : `faltam ${brl(pvCur.falta)} de ${brl(pvCur.planejado)}`) : 'sem planejado definido'}</span></article>
    <article class="card kpi"><span class="kpi-ico" aria-hidden="true">📅</span><span class="rotulo">Previsto para ${monthName(prox)}</span><strong>${brl(planoProx.wrancler + planoProx.jenifer)}</strong><span class="sub"><span class="p-w">W ${brl(planoProx.wrancler)}</span> · <span class="p-j">J ${brl(planoProx.jenifer)}</span></span></article>
    ${meta ? `<a class="card kpi kpi-meta" href="#/metas"><span class="kpi-ico" aria-hidden="true">🎯</span><span class="rotulo">Meta principal · ${esc(meta.nome)}</span>
      <strong>${pct(pm.pct)}</strong>${barra(pm.pct, pm.atingida ? 'ok' : '')}<span class="sub">${brl(pm.atual)} de ${brl(meta.valorObjetivo)} · faltam ${brl(pm.falta)}</span></a>`
    : `<button class="card kpi kpi-vazio" data-acao="nova-meta"><span class="kpi-ico" aria-hidden="true">🎯</span><span class="rotulo">Meta principal</span><strong>Criar meta</strong><span class="sub">defina um objetivo para acompanhar</span></button>`}
  </section>

  <section class="card">
    <div class="card-head"><h2>O que os números dizem</h2><a href="#/analises" class="link">Ver análises</a></div>
    ${mensagens.length ? `<ul class="insights">${mensagens.map(itemInsight).join('')}</ul>` : '<p class="muted">Com mais um ou dois meses de histórico, as análises começam a aparecer aqui.</p>'}
  </section>

  <section class="grid-2">
    <article class="card"><h2>Estamos melhorando?</h2><p class="sub">Evolução do saldo acumulado mês a mês</p><div class="chart-box"><canvas id="g-patrimonio"></canvas></div></article>
    <article class="card"><h2>Wrancler × Jenifer</h2><p class="sub">Quanto cada um depositou por mês</p><div class="chart-box"><canvas id="g-pessoas"></canvas></div></article>
    <article class="card"><h2>Entradas × saídas</h2><p class="sub">Por mês</p><div class="chart-box"><canvas id="g-fluxo"></canvas></div></article>
    <article class="card"><h2>Para onde o dinheiro está indo?</h2><p class="sub">Gastos por categoria, todo o período</p><div class="chart-box"><canvas id="g-cats"></canvas></div></article>
  </section>

  <section class="card">
    <div class="card-head"><h2>Quanto falta para nossas metas?</h2><a href="#/metas" class="link">Ver metas</a></div>
    ${metasAtivas(state).filter((g) => g.status !== 'concluida').map((g) => {
    const p = progressoMeta(g, state.entries);
    return `<div class="meta-linha"><div class="meta-linha-top"><span>${esc(g.nome)}</span><span>${pct(p.pct)} · faltam ${brl(p.falta)}</span></div>${barra(p.pct, p.atingida ? 'ok' : '')}</div>`;
  }).join('') || '<p class="muted">Nenhuma meta ativa.</p>'}
  </section>`;

  const labels = ultimos.map((m) => monthLabel(m.key, true));
  grafico(root.querySelector('#g-patrimonio'), {
    type: 'line',
    data: { labels, datasets: [{ label: 'Saldo acumulado', data: ultimos.map((m) => m.acumulado), borderColor: cor('--ink'), backgroundColor: 'transparent', tension: 0.3, pointRadius: 3, borderWidth: 2 }] },
    options: { plugins: { legend: { display: false } } },
  });
  grafico(root.querySelector('#g-pessoas'), {
    type: 'bar',
    data: { labels, datasets: [
      { label: 'Wrancler', data: ultimos.map((m) => m.contrib.wrancler), backgroundColor: cor('--w'), borderRadius: 4 },
      { label: 'Jenifer', data: ultimos.map((m) => m.contrib.jenifer), backgroundColor: cor('--j'), borderRadius: 4 },
    ] },
  });
  grafico(root.querySelector('#g-fluxo'), {
    type: 'bar',
    data: { labels, datasets: [
      { label: 'Entradas', data: ultimos.map((m) => m.entradas), backgroundColor: cor('--pos'), borderRadius: 4 },
      { label: 'Saídas', data: ultimos.map((m) => m.saidas), backgroundColor: cor('--neg'), borderRadius: 4 },
    ] },
  });
  const cats = ia.stats.topCategorias;
  if (cats.length) {
    grafico(root.querySelector('#g-cats'), {
      type: 'doughnut',
      data: { labels: cats.map(([c]) => CAT_SAIDA[c] || c), datasets: [{ data: cats.map(([, v]) => v), backgroundColor: cats.map(([c]) => CAT_COR[c] || '#999'), borderWidth: 0 }] },
    });
  } else root.querySelector('#g-cats').parentElement.innerHTML = '<p class="muted">Nenhuma despesa registrada ainda.</p>';
}
