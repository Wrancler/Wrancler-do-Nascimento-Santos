// Histórico completo com filtros, busca e exportação CSV.
import { ativos } from '../calc.js';
import { brl, toCents, fmtDate } from '../money.js';
import { CAT_ENTRADA, CAT_SAIDA, catLabel } from '../constants.js';
import { esc, vazio, baixarArquivo, nomeDe } from '../ui.js';
import { linhaLancamento } from './lancamentos.js';

export const titulo = 'Histórico';
const f = { de: '', ate: '', pessoa: '', tipo: '', categoria: '', min: '', max: '', busca: '' };
let limite = 100;

function filtrar(entries) {
  const min = f.min ? toCents(f.min) : null;
  const max = f.max ? toCents(f.max) : null;
  const q = f.busca.trim().toLowerCase();
  return ativos(entries).filter((e) => {
    if (f.de && e.data < f.de) return false;
    if (f.ate && e.data > f.ate) return false;
    if (f.tipo && e.tipo !== f.tipo) return false;
    if (f.categoria && e.categoria !== f.categoria) return false;
    if (f.pessoa) {
      const envolve = e.tipo === 'entrada' ? e.pessoa === f.pessoa : (e.criadoPor === f.pessoa || (e.divisao?.[f.pessoa] || 0) > 0);
      if (!envolve) return false;
    }
    if (min !== null && Number.isFinite(min) && e.valor < min) return false;
    if (max !== null && Number.isFinite(max) && e.valor > max) return false;
    if (q && !`${e.descricao} ${e.observacao} ${catLabel(e.tipo, e.categoria)}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function render(root, ctx) {
  const lista = filtrar(ctx.state.entries);
  const ent = lista.filter((e) => e.tipo === 'entrada').reduce((a, e) => a + e.valor, 0);
  const sai = lista.filter((e) => e.tipo === 'saida').reduce((a, e) => a + e.valor, 0);
  const cats = f.tipo === 'entrada' ? CAT_ENTRADA : f.tipo === 'saida' ? CAT_SAIDA : { ...CAT_ENTRADA, ...CAT_SAIDA };
  const algumFiltro = Object.values(f).some(Boolean);

  root.innerHTML = `
  <header class="page-head"><div><p class="eyebrow">Tudo o que aconteceu</p><h1>Histórico</h1></div>
    <button class="btn ghost" id="h-csv" ${lista.length ? '' : 'disabled'}>Exportar CSV</button></header>

  <section class="card filtros">
    <label class="campo busca"><span>Pesquisar</span><input id="h-busca" type="search" placeholder="Descrição, observação ou categoria" value="${esc(f.busca)}"></label>
    <div class="filtros-grid">
      <label class="campo"><span>De</span><input id="h-de" type="date" value="${f.de}"></label>
      <label class="campo"><span>Até</span><input id="h-ate" type="date" value="${f.ate}"></label>
      <label class="campo"><span>Pessoa</span><select id="h-pessoa"><option value="">Todos</option>
        <option value="wrancler" ${f.pessoa === 'wrancler' ? 'selected' : ''}>Wrancler</option><option value="jenifer" ${f.pessoa === 'jenifer' ? 'selected' : ''}>Jenifer</option></select></label>
      <label class="campo"><span>Tipo</span><select id="h-tipo"><option value="">Entradas e saídas</option>
        <option value="entrada" ${f.tipo === 'entrada' ? 'selected' : ''}>Entradas</option><option value="saida" ${f.tipo === 'saida' ? 'selected' : ''}>Saídas</option></select></label>
      <label class="campo"><span>Categoria</span><select id="h-categoria"><option value="">Todas</option>
        ${Object.entries(cats).map(([v, l]) => `<option value="${v}" ${f.categoria === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="campo"><span>Valor mín.</span><input id="h-min" inputmode="decimal" placeholder="0,00" value="${esc(f.min)}"></label>
      <label class="campo"><span>Valor máx.</span><input id="h-max" inputmode="decimal" placeholder="0,00" value="${esc(f.max)}"></label>
    </div>
    ${algumFiltro ? '<button class="btn ghost pequeno" id="h-limpar">Limpar filtros</button>' : ''}
  </section>

  <section class="card">
    <div class="resumo-filtro"><span>${lista.length} lançamento${lista.length === 1 ? '' : 's'}</span>
      <span class="pos">+ ${brl(ent)}</span><span class="neg">− ${brl(sai)}</span><span>= <b>${brl(ent - sai)}</b></span></div>
    ${lista.length ? `<ul class="lista-lanc">${lista.slice(0, limite).map((e) => linhaLancamento(e)).join('')}</ul>
      ${lista.length > limite ? `<p class="centro"><button class="btn ghost" id="h-mais">Mostrar mais (${lista.length - limite})</button></p>` : ''}`
    : vazio('Nenhum lançamento encontrado com esses filtros.')}
  </section>`;

  const mapa = { busca: 'h-busca', de: 'h-de', ate: 'h-ate', pessoa: 'h-pessoa', tipo: 'h-tipo', categoria: 'h-categoria', min: 'h-min', max: 'h-max' };
  for (const [k, id] of Object.entries(mapa)) {
    const el = root.querySelector('#' + id);
    const evento = el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input';
    el.addEventListener(evento, () => {
      f[k] = el.value;
      if (k === 'tipo') f.categoria = '';
      limite = 100;
      ctx.rerender();
    });
  }
  root.querySelector('#h-limpar')?.addEventListener('click', () => { Object.keys(f).forEach((k) => { f[k] = ''; }); ctx.rerender(); });
  root.querySelector('#h-mais')?.addEventListener('click', () => { limite += 100; ctx.rerender(); });
  root.querySelector('#h-csv').onclick = () => {
    const linhas = [['Data', 'Tipo', 'Categoria', 'Descrição', 'Pessoa', 'Valor', 'Parte Wrancler', 'Parte Jenifer', 'Observação', 'Registrado por']];
    for (const e of lista) {
      linhas.push([fmtDate(e.data), e.tipo === 'entrada' ? 'Entrada' : 'Saída', catLabel(e.tipo, e.categoria), e.descricao || '',
        e.tipo === 'entrada' ? nomeDe(e.pessoa) : '', (e.valor / 100).toFixed(2).replace('.', ','),
        e.divisao ? (e.divisao.wrancler / 100).toFixed(2).replace('.', ',') : '', e.divisao ? (e.divisao.jenifer / 100).toFixed(2).replace('.', ',') : '',
        e.observacao || '', nomeDe(e.criadoPor)]);
    }
    const csv = '﻿' + linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    baixarArquivo('historico-nosso-cofre.csv', csv);
  };
}
