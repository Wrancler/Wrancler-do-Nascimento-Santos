// Metas + Reserva de emergência.
import { metasAtivas, progressoMeta, ritmoMeta, mesesParaAtingir, necessarioPorMes, porMes, reservaEmergencia, medias } from '../calc.js';
import { brl, pct, fmtDate, addMonths, currentMonth, monthLabel, monthKey, todayISO } from '../money.js';
import { TIPO_META, STATUS_META } from '../constants.js';
import { esc, barra, vazio, confirmar, toast } from '../ui.js';
import { abrirMeta } from '../forms.js';
import * as store from '../store.js';

export const titulo = 'Metas';

const mesesTxt = (n) => (n === 1 ? '1 mês' : `${n} meses`);

function previsao(g, p, state, meses) {
  if (p.atingida) return '<p class="previsao ok">Meta atingida. 🎉</p>';
  const rit = ritmoMeta(g, state.entries, meses);
  const n = mesesParaAtingir(p.falta, rit.valor);
  const nec = necessarioPorMes(p.falta, g.prazo);
  const linhas = [];
  if (Number.isFinite(n)) linhas.push(`Mantendo ${brl(rit.valor)}/mês (${rit.fonte}), chega lá em ~${mesesTxt(n)}, por volta de <b>${monthLabel(addMonths(currentMonth(), n))}</b>.`);
  else linhas.push('Ainda sem ritmo de economia para projetar. Vincule aportes a esta meta ou defina uma contribuição mensal.');
  if (g.prazo && g.prazo >= todayISO() && nec) linhas.push(`Para atingir até ${monthLabel(monthKey(g.prazo))}: cerca de <b>${brl(nec)}</b> por mês.`);
  if (g.prazo && g.prazo < todayISO()) linhas.push(`O prazo (${fmtDate(g.prazo)}) já passou.`);
  return `<p class="previsao">${linhas.join('<br>')}</p>`;
}

export function render(root, ctx) {
  const { state } = ctx;
  const meses = porMes(state.entries);
  const reserva = reservaEmergencia(state);
  const outras = metasAtivas(state).filter((g) => g !== reserva);
  const principalId = state.settings.metaPrincipalId;

  const card = (g) => {
    const p = progressoMeta(g, state.entries);
    return `<article class="card meta-card status-${g.status}">
      <div class="card-head">
        <div><span class="eyebrow">${esc(TIPO_META[g.tipo] || 'Meta')}${g.id === principalId ? ' · principal' : ''}</span><h2>${esc(g.nome)}</h2></div>
        <span class="badge ${g.status === 'concluida' || p.atingida ? 'ok' : ''}">${p.atingida && g.status === 'ativa' ? 'Atingida' : STATUS_META[g.status]}</span>
      </div>
      <div class="meta-numeros">
        <div><span class="rotulo">Acumulado</span><strong>${brl(p.atual)}</strong></div>
        <div><span class="rotulo">Objetivo</span><strong>${brl(g.valorObjetivo)}</strong></div>
        <div><span class="rotulo">Falta</span><strong>${brl(p.falta)}</strong></div>
      </div>
      ${barra(p.pct, p.atingida ? 'ok' : '')}
      <div class="meta-rodape"><span><b>${pct(p.pct)}</b> concluído</span>${g.prazo ? `<span>Prazo ${fmtDate(g.prazo)}</span>` : ''}</div>
      ${g.status !== 'concluida' ? previsao(g, p, state, meses) : ''}
      ${g.descricao ? `<p class="sub">${esc(g.descricao)}</p>` : ''}
      <div class="meta-acoes">
        <button class="btn pequeno" data-aporte="${g.id}">+ Aporte</button>
        <button class="btn ghost pequeno" data-editar-meta="${g.id}">Editar</button>
        ${g.id !== principalId && g.tipo !== 'reserva' ? `<button class="btn ghost pequeno" data-principal="${g.id}">Tornar principal</button>` : ''}
        <button class="btn ghost pequeno perigo" data-excluir-meta="${g.id}">Excluir</button>
      </div>
    </article>`;
  };

  let blocoReserva;
  if (reserva) {
    const p = progressoMeta(reserva, state.entries);
    const med = medias(meses, 3);
    const cobre = med.saidas ? p.atual / med.saidas : null;
    blocoReserva = `
    <section class="card reserva">
      <div class="card-head"><div><span class="eyebrow">Proteção do casal</span><h2>Reserva de emergência</h2></div>
        <button class="btn ghost pequeno" data-editar-meta="${reserva.id}">Ajustar</button></div>
      <div class="meta-numeros quatro">
        <div><span class="rotulo">Reserva desejada</span><strong>${brl(reserva.valorObjetivo)}</strong></div>
        <div><span class="rotulo">Atual</span><strong>${brl(p.atual)}</strong></div>
        <div><span class="rotulo">Falta</span><strong>${brl(p.falta)}</strong></div>
        <div><span class="rotulo">Contribuição mensal</span><strong>${reserva.contribuicaoMensal ? brl(reserva.contribuicaoMensal) : '—'}</strong></div>
      </div>
      ${barra(p.pct, p.atingida ? 'ok' : 'reserva-barra')}
      <div class="meta-rodape"><span><b>${pct(p.pct)}</b> da reserva</span>${cobre !== null ? `<span>Cobre ~${cobre.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} meses de gastos médios</span>` : ''}</div>
      ${previsao(reserva, p, state, meses)}
      <button class="btn pequeno" data-aporte="${reserva.id}">+ Aporte na reserva</button>
    </section>`;
  } else {
    blocoReserva = `<section class="card reserva vazia"><div><span class="eyebrow">Proteção do casal</span><h2>Reserva de emergência</h2>
      <p class="sub">Um valor separado para imprevistos. Definam o valor desejado e quanto guardar por mês.</p></div>
      <button class="btn primary" data-criar-reserva>Criar reserva de emergência</button></section>`;
  }

  root.innerHTML = `
  <header class="page-head">
    <div><p class="eyebrow">Quanto falta? Quando chegaremos?</p><h1>Metas</h1></div>
    <button class="btn primary" data-acao="nova-meta">+ Nova meta</button>
  </header>
  ${blocoReserva}
  ${outras.length ? `<section class="metas-grid">${outras.map(card).join('')}</section>`
    : vazio('Nenhuma meta criada. Que tal começar pela próxima viagem ou por algo que vocês querem comprar juntos?', '<button class="btn primary" data-acao="nova-meta">Criar meta</button>')}`;

  const achar = (id) => state.goals.find((g) => g.id === id);
  root.querySelectorAll('[data-editar-meta]').forEach((b) => { b.onclick = () => abrirMeta(achar(b.dataset.editarMeta)); });
  root.querySelectorAll('[data-aporte]').forEach((b) => {
    b.onclick = () => ctx.abrirLancamento({ preset: { tipo: 'entrada', categoria: 'contribuicao', metaId: b.dataset.aporte, descricao: `Aporte: ${achar(b.dataset.aporte).nome}` } });
  });
  root.querySelectorAll('[data-principal]').forEach((b) => {
    b.onclick = async () => { await store.salvarConfig({ metaPrincipalId: b.dataset.principal }, `Meta principal: ${achar(b.dataset.principal).nome}`); toast('Meta principal atualizada'); };
  });
  root.querySelectorAll('[data-excluir-meta]').forEach((b) => {
    b.onclick = async () => {
      const g = achar(b.dataset.excluirMeta);
      if (await confirmar(`Mover a meta <b>${esc(g.nome)}</b> para a lixeira? Os lançamentos vinculados continuam no saldo.`, { ok: 'Mover para a lixeira', perigo: true, titulo: 'Excluir meta' })) {
        await store.excluirMeta(g.id); toast('Meta movida para a lixeira');
      }
    };
  });
  root.querySelector('[data-criar-reserva]')?.addEventListener('click', () => abrirMeta(null, { tipo: 'reserva', nome: 'Reserva de emergência' }));
}
