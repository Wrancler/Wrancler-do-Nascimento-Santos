// Relatórios mensal, anual e comparação entre meses.
import { porMes, planoDoMes, planoVsReal } from '../calc.js';
import { brl, pct, monthLabel, currentMonth, monthName } from '../money.js';
import { CAT_SAIDA, CAT_COR } from '../constants.js';
import { vazio } from '../ui.js';
import { grafico, cor } from '../charts.js';

export const titulo = 'Relatórios';
let modo = 'mensal';
let mesSel = null;
let anoSel = null;
let comparar = [null, null];

const delta = (a, b, inverso = false) => {
  const d = a - b;
  if (!d) return '<span class="delta">=</span>';
  const bom = inverso ? d < 0 : d > 0;
  return `<span class="delta ${bom ? 'pos' : 'neg'}">${d > 0 ? '+' : '−'}${brl(Math.abs(d))}</span>`;
};

function relatorioMes(m, state) {
  const pv = planoVsReal(m, planoDoMes(m.key, state));
  const cats = Object.entries(m.cats).sort((a, b) => b[1] - a[1]);
  return `
  <div class="rel-numeros">
    <div><span class="rotulo">Entradas</span><strong class="pos">${brl(m.entradas)}</strong></div>
    <div><span class="rotulo">Saídas</span><strong class="neg">${brl(m.saidas)}</strong></div>
    <div><span class="rotulo">Economizado</span><strong class="${m.economia < 0 ? 'neg' : ''}">${brl(m.economia)}</strong></div>
    <div><span class="rotulo">Saldo ao fim do mês</span><strong>${brl(m.acumulado)}</strong></div>
  </div>
  <div class="grid-2 interno">
    <div>
      <h3>Contribuições</h3>
      <dl class="dl">
        <dt class="p-w">Wrancler</dt><dd>${brl(m.contrib.wrancler)}</dd>
        <dt class="p-j">Jenifer</dt><dd>${brl(m.contrib.jenifer)}</dd>
        <dt>Planejado</dt><dd>${brl(pv.planejado)}</dd>
        <dt>Depositado</dt><dd>${brl(pv.realizado)} ${pv.planejado ? (pv.atingido ? '<span class="badge ok">atingido</span>' : `<span class="badge atencao">faltou ${brl(pv.falta)}</span>`) : ''}</dd>
      </dl>
    </div>
    <div>
      <h3>Categorias de gastos</h3>
      ${cats.length ? `<dl class="dl">${cats.map(([c, v]) => `<dt><i class="dot" style="background:${CAT_COR[c]}"></i>${CAT_SAIDA[c] || c}</dt><dd>${brl(v)} <em>${pct(v / m.saidas)}</em></dd>`).join('')}</dl>` : '<p class="muted">Sem despesas.</p>'}
    </div>
  </div>`;
}

export function render(root, ctx) {
  const { state } = ctx;
  const meses = porMes(state.entries);
  if (!meses.length) {
    root.innerHTML = `<header class="page-head"><div><h1>Relatórios</h1></div></header>${vazio('Os relatórios aparecem assim que houver lançamentos.')}`;
    return;
  }
  const chaves = meses.map((m) => m.key);
  const anos = [...new Set(chaves.map((k) => k.slice(0, 4)))];
  mesSel = chaves.includes(mesSel) ? mesSel : (chaves.filter((k) => k < currentMonth()).at(-1) || chaves.at(-1));
  anoSel = anos.includes(anoSel) ? anoSel : anos.at(-1);
  if (!chaves.includes(comparar[0])) comparar[0] = chaves.at(-2) || chaves[0];
  if (!chaves.includes(comparar[1])) comparar[1] = chaves.at(-1);
  const optsMes = (sel) => [...chaves].reverse().map((k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${monthLabel(k)}</option>`).join('');
  const achar = (k) => meses.find((m) => m.key === k);

  let corpo = '';
  if (modo === 'mensal') {
    corpo = `<section class="card relatorio">
      <div class="card-head"><h2>Relatório de ${monthLabel(mesSel)}</h2><select id="r-mes" aria-label="Mês">${optsMes(mesSel)}</select></div>
      ${relatorioMes(achar(mesSel), state)}</section>`;
  } else if (modo === 'anual') {
    const doAno = meses.filter((m) => m.key.startsWith(anoSel));
    const s = (f) => doAno.reduce((a, m) => a + f(m), 0);
    const cats = {};
    doAno.forEach((m) => Object.entries(m.cats).forEach(([c, v]) => { cats[c] = (cats[c] || 0) + v; }));
    const melhor = [...doAno].sort((a, b) => b.economia - a.economia)[0];
    corpo = `<section class="card relatorio">
      <div class="card-head"><h2>Relatório de ${anoSel}</h2><select id="r-ano" aria-label="Ano">${anos.map((a) => `<option ${a === anoSel ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
      <div class="rel-numeros">
        <div><span class="rotulo">Entradas</span><strong class="pos">${brl(s((m) => m.entradas))}</strong></div>
        <div><span class="rotulo">Saídas</span><strong class="neg">${brl(s((m) => m.saidas))}</strong></div>
        <div><span class="rotulo">Economizado</span><strong>${brl(s((m) => m.economia))}</strong></div>
        <div><span class="rotulo">Melhor mês</span><strong>${melhor ? monthName(melhor.key) : '—'}</strong></div>
      </div>
      <div class="chart-box"><canvas id="g-ano"></canvas></div>
      <div class="tabela-wrap"><table class="tabela">
        <thead><tr><th>Mês</th><th>Wrancler</th><th>Jenifer</th><th>Entradas</th><th>Saídas</th><th>Economia</th></tr></thead>
        <tbody>${doAno.map((m) => `<tr><td>${monthLabel(m.key)}</td><td>${brl(m.contrib.wrancler)}</td><td>${brl(m.contrib.jenifer)}</td><td>${brl(m.entradas)}</td><td>${brl(m.saidas)}</td><td class="${m.economia < 0 ? 'neg' : ''}">${brl(m.economia)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Total</td><td>${brl(s((m) => m.contrib.wrancler))}</td><td>${brl(s((m) => m.contrib.jenifer))}</td><td>${brl(s((m) => m.entradas))}</td><td>${brl(s((m) => m.saidas))}</td><td>${brl(s((m) => m.economia))}</td></tr></tfoot>
      </table></div>
      <h3>Gastos por categoria no ano</h3>
      <dl class="dl">${Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<dt><i class="dot" style="background:${CAT_COR[c]}"></i>${CAT_SAIDA[c] || c}</dt><dd>${brl(v)}</dd>`).join('') || '<dd class="muted">Sem despesas.</dd>'}</dl>
    </section>`;
  } else {
    const [a, b] = comparar.map(achar);
    const linha = (rot, f, inverso) => `<tr><td>${rot}</td><td>${brl(f(a))}</td><td>${brl(f(b))}</td><td>${delta(f(b), f(a), inverso)}</td></tr>`;
    const cats = [...new Set([...Object.keys(a.cats), ...Object.keys(b.cats)])];
    corpo = `<section class="card relatorio">
      <div class="card-head"><h2>Comparar meses</h2>
        <div class="comparar-sel"><select id="r-a" aria-label="Primeiro mês">${optsMes(comparar[0])}</select><span>vs</span><select id="r-b" aria-label="Segundo mês">${optsMes(comparar[1])}</select></div></div>
      <div class="tabela-wrap"><table class="tabela">
        <thead><tr><th></th><th>${monthLabel(a.key)}</th><th>${monthLabel(b.key)}</th><th>Diferença</th></tr></thead>
        <tbody>
          ${linha('Entradas', (m) => m.entradas)}
          ${linha('Saídas', (m) => m.saidas, true)}
          ${linha('Economia', (m) => m.economia)}
          ${linha('Wrancler', (m) => m.contrib.wrancler)}
          ${linha('Jenifer', (m) => m.contrib.jenifer)}
          ${cats.map((c) => linha(CAT_SAIDA[c] || c, (m) => m.cats[c] || 0, true)).join('')}
        </tbody></table></div>
    </section>`;
  }

  root.innerHTML = `
  <header class="page-head"><div><p class="eyebrow">Quanto economizamos?</p><h1>Relatórios</h1></div>
    <button class="btn ghost so-desktop" onclick="window.print()">Imprimir / salvar PDF</button></header>
  <div class="tabs" role="tablist">
    ${[['mensal', 'Mensal'], ['anual', 'Anual'], ['comparar', 'Comparar meses']].map(([v, l]) => `<button role="tab" aria-selected="${modo === v}" data-modo="${v}">${l}</button>`).join('')}
  </div>
  ${corpo}`;

  root.querySelectorAll('[data-modo]').forEach((b) => { b.onclick = () => { modo = b.dataset.modo; render(root, ctx); }; });
  root.querySelector('#r-mes')?.addEventListener('change', (e) => { mesSel = e.target.value; render(root, ctx); });
  root.querySelector('#r-ano')?.addEventListener('change', (e) => { anoSel = e.target.value; render(root, ctx); });
  root.querySelector('#r-a')?.addEventListener('change', (e) => { comparar[0] = e.target.value; render(root, ctx); });
  root.querySelector('#r-b')?.addEventListener('change', (e) => { comparar[1] = e.target.value; render(root, ctx); });

  if (modo === 'anual') {
    const doAno = meses.filter((m) => m.key.startsWith(anoSel));
    grafico(root.querySelector('#g-ano'), {
      type: 'bar',
      data: { labels: doAno.map((m) => monthLabel(m.key, true)), datasets: [
        { label: 'Entradas', data: doAno.map((m) => m.entradas), backgroundColor: cor('--pos'), borderRadius: 4 },
        { label: 'Saídas', data: doAno.map((m) => m.saidas), backgroundColor: cor('--neg'), borderRadius: 4 },
      ] },
    });
  }
}
