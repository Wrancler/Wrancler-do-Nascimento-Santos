// Lançamentos: lista recente + calendário financeiro.
import { ativos, metasAtivas } from '../calc.js';
import { brl, fmtDate, currentMonth, addMonths, monthLabel, daysInMonth, todayISO, monthKey } from '../money.js';
import { catLabel } from '../constants.js';
import { esc, chip, vazio, nomeDe } from '../ui.js';

export const titulo = 'Lançamentos';
let aba = 'lista';
let mesCal = currentMonth();
let diaSel = null;

export function linhaLancamento(e, { acoes = true } = {}) {
  const sinal = e.tipo === 'entrada' ? '+' : '−';
  const quem = e.tipo === 'entrada' ? chip(e.pessoa) : `<span class="chip chip-casal">registrado por ${esc(nomeDe(e.criadoPor))}</span>`;
  const div = e.tipo === 'saida' && e.divisao ? `<span class="div-mini"><span class="p-w">W ${brl(e.divisao.wrancler)}</span> · <span class="p-j">J ${brl(e.divisao.jenifer)}</span></span>` : '';
  return `
  <li class="lanc ${e.tipo}">
    <div class="lanc-main">
      <span class="lanc-desc">${esc(e.descricao || catLabel(e.tipo, e.categoria))}</span>
      <span class="lanc-meta">${fmtDate(e.data)} · ${esc(catLabel(e.tipo, e.categoria))} ${quem} ${div}</span>
      ${e.observacao ? `<span class="lanc-obs">${esc(e.observacao)}</span>` : ''}
    </div>
    <span class="lanc-valor">${sinal} ${brl(e.valor)}</span>
    ${acoes ? `<div class="lanc-acoes">
      <button class="icon-btn" data-editar="${e.id}" aria-label="Editar">✎</button>
      <button class="icon-btn" data-excluir="${e.id}" aria-label="Excluir">🗑</button></div>` : ''}
  </li>`;
}

export function render(root, ctx) {
  const { state } = ctx;
  const es = ativos(state.entries);
  root.innerHTML = `
  <header class="page-head">
    <div><p class="eyebrow">Entradas e saídas</p><h1>Lançamentos</h1></div>
    <div class="acoes-head">
      <button class="btn" data-acao="novo-lancamento" data-preset='{"tipo":"saida","categoria":"alimentacao"}'>− Saída</button>
      <button class="btn primary" data-acao="novo-lancamento">+ Entrada</button>
    </div>
  </header>
  <div class="tabs" role="tablist">
    <button role="tab" aria-selected="${aba === 'lista'}" data-aba="lista">Lista</button>
    <button role="tab" aria-selected="${aba === 'calendario'}" data-aba="calendario">Calendário</button>
  </div>
  <div id="aba-conteudo"></div>`;

  root.querySelectorAll('[data-aba]').forEach((b) => { b.onclick = () => { aba = b.dataset.aba; render(root, ctx); }; });
  const box = root.querySelector('#aba-conteudo');

  if (aba === 'lista') {
    const recentes = es.slice(0, 40);
    box.innerHTML = recentes.length
      ? `<section class="card"><ul class="lista-lanc">${recentes.map((e) => linhaLancamento(e)).join('')}</ul>
         ${es.length > 40 ? '<p class="centro"><a class="link" href="#/historico">Ver histórico completo</a></p>' : ''}</section>`
      : vazio('Nenhum lançamento ainda. Use os botões acima para registrar a primeira entrada ou saída.');
    return;
  }

  // ----- Calendário -----
  const [y, m] = mesCal.split('-').map(Number);
  const primeiroDia = new Date(y, m - 1, 1).getDay();
  const nDias = daysInMonth(mesCal);
  const doMes = es.filter((e) => monthKey(e.data) === mesCal);
  const prazos = metasAtivas(state).filter((g) => g.prazo && monthKey(g.prazo) === mesCal);
  const porDia = {};
  for (const e of doMes) {
    const d = Number(e.data.slice(8, 10));
    porDia[d] ||= { ent: 0, sai: 0, itens: [] };
    porDia[d][e.tipo === 'entrada' ? 'ent' : 'sai'] += e.valor;
    porDia[d].itens.push(e);
  }
  const hoje = todayISO();
  let cels = '';
  for (let i = 0; i < primeiroDia; i++) cels += '<div class="cal-cel fora"></div>';
  for (let d = 1; d <= nDias; d++) {
    const iso = `${mesCal}-${String(d).padStart(2, '0')}`;
    const info = porDia[d];
    const temMeta = prazos.some((g) => g.prazo === iso);
    cels += `<button class="cal-cel ${iso === hoje ? 'hoje' : ''} ${diaSel === iso ? 'sel' : ''}" data-dia="${iso}" aria-label="${fmtDate(iso)}">
      <span class="cal-num">${d}</span>
      ${info?.ent ? `<span class="cal-v pos">+${brl(info.ent).replace('R$', '').trim()}</span>` : ''}
      ${info?.sai ? `<span class="cal-v neg">−${brl(info.sai).replace('R$', '').trim()}</span>` : ''}
      ${temMeta ? '<span class="cal-meta" title="Prazo de meta">🎯</span>' : ''}
    </button>`;
  }
  const itensDia = diaSel && monthKey(diaSel) === mesCal ? es.filter((e) => e.data === diaSel) : [];
  const metasDia = diaSel ? prazos.filter((g) => g.prazo === diaSel) : [];

  box.innerHTML = `
  <section class="card">
    <div class="cal-head">
      <button class="icon-btn" data-mes="-1" aria-label="Mês anterior">‹</button>
      <h2>${monthLabel(mesCal)}</h2>
      <button class="icon-btn" data-mes="1" aria-label="Próximo mês">›</button>
    </div>
    <div class="cal-semana">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((s) => `<span>${s}</span>`).join('')}</div>
    <div class="cal-grid">${cels}</div>
    <p class="legenda"><span class="pos">● entrada</span> <span class="neg">● saída</span> <span>🎯 prazo de meta</span></p>
  </section>
  ${diaSel ? `<section class="card"><h2>${fmtDate(diaSel)}</h2>
    ${metasDia.map((g) => `<p class="insight-inline">🎯 Prazo da meta <b>${esc(g.nome)}</b></p>`).join('')}
    ${itensDia.length ? `<ul class="lista-lanc">${itensDia.map((e) => linhaLancamento(e)).join('')}</ul>` : (metasDia.length ? '' : '<p class="muted">Nada neste dia.</p>')}
    <button class="btn" data-acao="novo-lancamento" data-preset='${JSON.stringify({ data: diaSel })}'>+ Lançar neste dia</button></section>` : ''}`;

  box.querySelectorAll('[data-mes]').forEach((b) => { b.onclick = () => { mesCal = addMonths(mesCal, Number(b.dataset.mes)); diaSel = null; render(root, ctx); }; });
  box.querySelectorAll('[data-dia]').forEach((b) => { b.onclick = () => { diaSel = b.dataset.dia; render(root, ctx); }; });
}
