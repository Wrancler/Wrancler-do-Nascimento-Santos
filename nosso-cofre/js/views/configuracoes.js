// Configurações: perfil, padrões, lixeira e registro de alterações.
import * as store from '../store.js';
import { DEMO_MODE, PEOPLE } from '../config.js';
import { brl, toCents, centsToInput, fmtDate, fmtDateTime } from '../money.js';
import { DIVISAO, catLabel } from '../constants.js';
import { esc, nomeDe, confirmar, toast, chip } from '../ui.js';

export const titulo = 'Configurações';

export function render(root, ctx) {
  const { state, me } = ctx;
  const s = state.settings;
  const lixeira = state.entries.filter((e) => e.excluido);
  const metasLixeira = state.goals.filter((g) => g.excluido);
  const metas = state.goals.filter((g) => !g.excluido && g.tipo !== 'reserva');

  root.innerHTML = `
  <header class="page-head"><div><p class="eyebrow">Ajustes do cofre</p><h1>Configurações</h1></div></header>

  <section class="card">
    <h2>Perfil</h2>
    <p>Conectado como ${chip(me)} ${DEMO_MODE ? '<span class="badge atencao">modo demonstração</span>' : `<span class="muted">${esc(PEOPLE[me]?.email)}</span>`}</p>
    <div class="acoes-linha">
      <button class="btn ghost" id="c-sair">Sair</button>
      ${DEMO_MODE ? '<button class="btn ghost perigo" id="c-reset">Recomeçar dados de exemplo</button>' : '<button class="btn ghost" id="c-senha">Enviar e-mail para trocar senha</button>'}
    </div>
    ${DEMO_MODE ? '<p class="ajuda">No modo demonstração os dados ficam só neste navegador. Para usar de verdade, configure o Firebase (veja o README).</p>' : ''}
  </section>

  <section class="card">
    <h2>Padrões</h2>
    <form class="form" id="c-form">
      <p class="sub">Contribuição planejada padrão (usada nos meses sem planejado próprio)</p>
      <div class="row2">
        <label class="campo"><span class="p-w">Wrancler (R$)</span><input name="w" inputmode="decimal" value="${centsToInput(s.planoPadrao.wrancler)}"></label>
        <label class="campo"><span class="p-j">Jenifer (R$)</span><input name="j" inputmode="decimal" value="${centsToInput(s.planoPadrao.jenifer)}"></label>
      </div>
      <div class="row2">
        <label class="campo"><span>Divisão padrão das despesas</span><select name="divisao">
          ${Object.entries(DIVISAO).map(([v, l]) => `<option value="${v}" ${s.divisaoPadrao === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="campo"><span>Meta principal</span><select name="meta"><option value="">Automática</option>
          ${metas.map((g) => `<option value="${g.id}" ${s.metaPrincipalId === g.id ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')}</select></label>
      </div>
      <div class="form-actions"><button class="btn primary" type="submit">Salvar padrões</button></div>
    </form>
  </section>

  <section class="card">
    <h2>Lixeira</h2>
    <p class="sub">Itens excluídos não entram nos cálculos. Restaurar recalcula tudo na hora. Apagar definitivamente pede confirmação e fica registrado.</p>
    ${lixeira.length || metasLixeira.length ? `<ul class="lista-lanc">
      ${lixeira.map((e) => `<li class="lanc ${e.tipo}"><div class="lanc-main"><span class="lanc-desc">${esc(e.descricao || catLabel(e.tipo, e.categoria))}</span>
        <span class="lanc-meta">${fmtDate(e.data)} · ${esc(catLabel(e.tipo, e.categoria))} · excluído por ${esc(nomeDe(e.excluidoPor))} em ${fmtDateTime(e.excluidoEm)}</span></div>
        <span class="lanc-valor">${e.tipo === 'entrada' ? '+' : '−'} ${brl(e.valor)}</span>
        <div class="lanc-acoes"><button class="btn ghost pequeno" data-restaurar="${e.id}">Restaurar</button><button class="btn ghost pequeno perigo" data-apagar="${e.id}">Apagar</button></div></li>`).join('')}
      ${metasLixeira.map((g) => `<li class="lanc"><div class="lanc-main"><span class="lanc-desc">Meta: ${esc(g.nome)}</span><span class="lanc-meta">objetivo ${brl(g.valorObjetivo)}</span></div>
        <div class="lanc-acoes"><button class="btn ghost pequeno" data-restaurar-meta="${g.id}">Restaurar</button></div></li>`).join('')}
    </ul>` : '<p class="muted">A lixeira está vazia.</p>'}
  </section>

  <section class="card">
    <h2>Registro de alterações</h2>
    <p class="sub">Toda criação, edição, exclusão e mudança de configuração fica registrada aqui. Ninguém pode apagar este registro.</p>
    ${state.audit.length ? `<ul class="audit">${state.audit.slice(0, 60).map((a) => `
      <li><span class="audit-quando">${fmtDateTime(a.ts)}</span>
        <span>${chip(a.por)} ${esc(a.acao)} ${esc(a.alvo)}</span>
        <span class="audit-resumo">${esc(a.resumo)}</span>
        ${a.antes && a.depois && a.antes.valor !== undefined && a.antes.valor !== a.depois.valor ? `<span class="audit-resumo">valor: ${brl(a.antes.valor)} → ${brl(a.depois.valor)}</span>` : ''}
      </li>`).join('')}</ul>` : '<p class="muted">Nenhuma alteração registrada ainda.</p>'}
  </section>`;

  root.querySelector('#c-sair').onclick = () => store.sair();
  root.querySelector('#c-reset')?.addEventListener('click', async () => {
    if (await confirmar('Apagar todos os dados deste navegador e recarregar os dados de exemplo?', { ok: 'Recomeçar', perigo: true })) store.resetarDemo();
  });
  root.querySelector('#c-senha')?.addEventListener('click', async () => {
    await store.resetSenha(PEOPLE[me].email);
    toast('E-mail de troca de senha enviado');
  });
  root.querySelector('#c-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fm = ev.target;
    const w = toCents(fm.w.value || '0'), j = toCents(fm.j.value || '0');
    if (!(w >= 0 && j >= 0)) { toast('Confira os valores planejados (ex.: 500,00)', 'erro'); return; }
    await store.salvarConfig({ planoPadrao: { wrancler: w, jenifer: j }, divisaoPadrao: fm.divisao.value, metaPrincipalId: fm.meta.value || null },
      `Padrões: planejado W ${brl(w)} / J ${brl(j)} · divisão ${DIVISAO[fm.divisao.value]}`);
    toast('Padrões salvos');
  });
  root.querySelectorAll('[data-restaurar]').forEach((b) => { b.onclick = async () => { await store.restaurarLancamento(b.dataset.restaurar); toast('Lançamento restaurado'); }; });
  root.querySelectorAll('[data-restaurar-meta]').forEach((b) => { b.onclick = async () => { await store.excluirMeta(b.dataset.restaurarMeta, false); toast('Meta restaurada'); }; });
  root.querySelectorAll('[data-apagar]').forEach((b) => {
    b.onclick = async () => {
      const e = state.entries.find((x) => x.id === b.dataset.apagar);
      const ok = await confirmar(`Apagar <b>definitivamente</b> o lançamento de ${brl(e.valor)} (${fmtDate(e.data)})? Esta ação não pode ser desfeita.`, { ok: 'Apagar definitivamente', perigo: true, titulo: 'Apagar definitivamente' });
      if (ok) { await store.apagarDefinitivo(e.id); toast('Lançamento apagado definitivamente'); }
    };
  });
}
