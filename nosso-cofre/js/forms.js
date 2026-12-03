// Formulários: lançamento, meta e planejado do mês.
import * as store from './store.js';
import { state } from './store.js';
import { modal, esc, toast, confirmar } from './ui.js';
import { CAT_ENTRADA, CAT_SAIDA, DIVISAO, TIPO_META, STATUS_META } from './constants.js';
import { toCents, brl, centsToInput, todayISO, monthLabel, fmtDate } from './money.js';
import { totais, calcularDivisao, metasAtivas, ativos } from './calc.js';

const opcoes = (obj, sel) => Object.entries(obj).map(([v, l]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('');

// ---------------- Lançamento ----------------
export function abrirLancamento({ entry = null, preset = {} } = {}) {
  const me = store.usuarioAtual();
  const e = entry || { tipo: 'entrada', categoria: 'contribuicao', pessoa: me, data: todayISO(), ...preset };
  const editando = !!entry;
  const metas = metasAtivas(state).filter((g) => g.status !== 'concluida' || g.id === e.metaId);
  const div = e.divisao || { modo: state.settings.divisaoPadrao || 'proporcional', pctW: 50 };

  modal({
    titulo: editando ? 'Editar lançamento' : 'Novo lançamento',
    body: `
    <form class="form" novalidate>
      <div class="segmented" role="radiogroup" aria-label="Tipo">
        <label><input type="radio" name="tipo" value="entrada" ${e.tipo === 'entrada' ? 'checked' : ''}><span>Entrada</span></label>
        <label><input type="radio" name="tipo" value="saida" ${e.tipo === 'saida' ? 'checked' : ''}><span>Saída</span></label>
      </div>
      <div class="row2">
        <label class="campo"><span>Valor (R$)</span>
          <input id="f-valor" name="valor" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${e.valor ? centsToInput(e.valor) : ''}" required></label>
        <label class="campo"><span>Data</span>
          <input id="f-data" name="data" type="date" value="${esc(e.data)}" required></label>
      </div>
      <div class="row2">
        <label class="campo" data-so="entrada"><span>Pessoa responsável</span>
          <select name="pessoa">
            <option value="wrancler" ${e.pessoa === 'wrancler' ? 'selected' : ''}>Wrancler</option>
            <option value="jenifer" ${e.pessoa === 'jenifer' ? 'selected' : ''}>Jenifer</option>
            <option value="casal" ${e.pessoa === 'casal' ? 'selected' : ''}>Casal (ex.: rendimento)</option>
          </select></label>
        <label class="campo"><span>Categoria</span><select name="categoria"></select></label>
      </div>
      <label class="campo"><span>Descrição</span>
        <input name="descricao" maxlength="80" placeholder="Ex.: Mercado do mês" value="${esc(e.descricao)}"></label>

      <fieldset class="divisao" data-so="saida">
        <legend>Como dividir esta despesa</legend>
        <select name="divModo">${opcoes(DIVISAO, div.modo)}</select>
        <label class="campo campo-inline" data-custom><span>% do Wrancler</span>
          <input name="divPct" type="number" min="0" max="100" step="1" value="${div.pctW ?? 50}"></label>
        <p class="div-preview" aria-live="polite"></p>
      </fieldset>

      <label class="campo"><span>Vincular a uma meta <em>(opcional)</em></span>
        <select name="metaId"><option value="">Nenhuma</option>
          ${metas.map((g) => `<option value="${g.id}" ${g.id === e.metaId ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')}
        </select></label>
      <label class="campo"><span>Observação <em>(opcional)</em></span>
        <textarea name="observacao" rows="2" maxlength="300">${esc(e.observacao)}</textarea></label>
      <p class="erro" role="alert"></p>
      <div class="form-actions">
        <button type="button" class="btn ghost" data-cancelar>Cancelar</button>
        <button type="submit" class="btn primary">${editando ? 'Salvar alterações' : 'Adicionar lançamento'}</button>
      </div>
    </form>`,
    onMount(el, fechar) {
      const f = el.querySelector('form');
      const tipoAtual = () => f.tipo.value;
      const share = totais(state.entries).share;

      function atualizarTipo() {
        const t = tipoAtual();
        const cats = t === 'entrada' ? CAT_ENTRADA : CAT_SAIDA;
        const atual = f.categoria.value || e.categoria;
        f.categoria.innerHTML = opcoes(cats, atual in cats ? atual : Object.keys(cats)[0]);
        el.querySelectorAll('[data-so]').forEach((n) => { n.hidden = n.dataset.so !== t; });
        atualizarDivisao();
      }
      function atualizarDivisao() {
        el.querySelector('[data-custom]').hidden = f.divModo.value !== 'custom';
        const valor = toCents(f.valor.value);
        const p = el.querySelector('.div-preview');
        if (!(valor > 0)) { p.textContent = 'Digite o valor para ver a divisão.'; return; }
        const d = calcularDivisao(valor, f.divModo.value, share, Number(f.divPct.value));
        p.innerHTML = `<span class="p-w">Wrancler ${brl(d.wrancler)}</span> · <span class="p-j">Jenifer ${brl(d.jenifer)}</span>`;
      }
      f.querySelectorAll('[name=tipo]').forEach((r) => r.addEventListener('change', atualizarTipo));
      f.divModo.addEventListener('change', atualizarDivisao);
      f.divPct.addEventListener('input', atualizarDivisao);
      f.valor.addEventListener('input', atualizarDivisao);
      el.querySelector('[data-cancelar]').onclick = fechar;
      atualizarTipo();

      f.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const erro = el.querySelector('.erro');
        const valor = toCents(f.valor.value);
        if (!(valor > 0)) { erro.textContent = 'Informe um valor maior que zero. Ex.: 150,00'; f.valor.focus(); return; }
        if (!f.data.value) { erro.textContent = 'Escolha a data do lançamento.'; f.data.focus(); return; }
        const tipo = tipoAtual();
        const dados = {
          tipo, valor, data: f.data.value, categoria: f.categoria.value,
          descricao: f.descricao.value.trim(), observacao: f.observacao.value.trim(),
          metaId: f.metaId.value || null,
        };
        if (tipo === 'entrada') { dados.pessoa = f.pessoa.value; dados.divisao = null; }
        else { dados.pessoa = null; dados.divisao = calcularDivisao(valor, f.divModo.value, share, Number(f.divPct.value)); }

        // Evita lançamento duplicado sem querer (clique duplo, os dois lançando a mesma coisa)
        const duplicado = ativos(state.entries).find((x) => x.id !== entry?.id && x.tipo === tipo && x.valor === valor
          && x.data === dados.data && x.categoria === dados.categoria && (tipo === 'saida' || x.pessoa === dados.pessoa));
        if (duplicado) {
          const ok = await confirmar(`Já existe um lançamento igual em ${fmtDate(duplicado.data)}: <b>${brl(duplicado.valor)}</b>${duplicado.descricao ? ` (“${esc(duplicado.descricao)}”)` : ''}. Salvar mesmo assim?`, { ok: 'Salvar mesmo assim', titulo: 'Possível duplicado' });
          if (!ok) return;
        }
        const btn = f.querySelector('[type=submit]');
        btn.disabled = true;
        try {
          await store.salvarLancamento(dados, entry?.id);
          toast(editando ? 'Lançamento atualizado' : (tipo === 'entrada' ? 'Entrada adicionada' : 'Saída adicionada'));
          fechar();
        } catch (err) {
          erro.textContent = 'Não foi possível salvar. Verifique a conexão e tente de novo.';
          btn.disabled = false;
        }
      });
    },
  });
}

export async function excluirComConfirmacao(entry) {
  const ok = await confirmar(`Mover para a lixeira o lançamento de <b>${brl(entry.valor)}</b> em ${fmtDate(entry.data)}? O saldo é recalculado na hora e vocês podem restaurar depois em Configurações.`, { ok: 'Mover para a lixeira', perigo: true, titulo: 'Excluir lançamento' });
  if (!ok) return;
  await store.excluirLancamento(entry.id);
  toast('Lançamento movido para a lixeira');
}

// ---------------- Meta ----------------
export function abrirMeta(meta = null, preset = {}) {
  const g = meta || { tipo: 'viagem', status: 'ativa', ...preset };
  modal({
    titulo: meta ? 'Editar meta' : 'Nova meta',
    body: `
    <form class="form" novalidate>
      <label class="campo"><span>Nome</span><input name="nome" maxlength="60" required placeholder="Ex.: Viagem para Gramado" value="${esc(g.nome)}"></label>
      <div class="row2">
        <label class="campo"><span>Tipo</span><select name="tipo">${opcoes(TIPO_META, g.tipo)}</select></label>
        <label class="campo"><span>Status</span><select name="status">${opcoes(STATUS_META, g.status)}</select></label>
      </div>
      <div class="row2">
        <label class="campo"><span>Valor objetivo (R$)</span><input name="valorObjetivo" inputmode="decimal" placeholder="0,00" value="${g.valorObjetivo ? centsToInput(g.valorObjetivo) : ''}"></label>
        <label class="campo"><span>Prazo</span><input name="prazo" type="date" value="${esc(g.prazo || '')}"></label>
      </div>
      <div class="row2">
        <label class="campo"><span>Já guardado (R$)</span><input name="valorInicial" inputmode="decimal" placeholder="0,00" value="${g.valorInicial ? centsToInput(g.valorInicial) : ''}"></label>
        <label class="campo"><span>Contribuição mensal (R$) <em>(opcional)</em></span><input name="contribuicaoMensal" inputmode="decimal" placeholder="0,00" value="${g.contribuicaoMensal ? centsToInput(g.contribuicaoMensal) : ''}"></label>
      </div>
      <p class="ajuda">O valor atual da meta é o que já estava guardado + os lançamentos vinculados a ela.</p>
      <label class="campo"><span>Descrição <em>(opcional)</em></span><textarea name="descricao" rows="2" maxlength="300">${esc(g.descricao)}</textarea></label>
      <p class="erro" role="alert"></p>
      <div class="form-actions">
        <button type="button" class="btn ghost" data-cancelar>Cancelar</button>
        <button type="submit" class="btn primary">${meta ? 'Salvar meta' : 'Criar meta'}</button>
      </div>
    </form>`,
    onMount(el, fechar) {
      const f = el.querySelector('form');
      el.querySelector('[data-cancelar]').onclick = fechar;
      f.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const erro = el.querySelector('.erro');
        const valorObjetivo = toCents(f.valorObjetivo.value);
        const valorInicial = f.valorInicial.value ? toCents(f.valorInicial.value) : 0;
        const contribuicaoMensal = f.contribuicaoMensal.value ? toCents(f.contribuicaoMensal.value) : 0;
        if (!f.nome.value.trim()) { erro.textContent = 'Dê um nome para a meta.'; f.nome.focus(); return; }
        if (!(valorObjetivo > 0)) { erro.textContent = 'Informe o valor objetivo. Ex.: 5.000,00'; f.valorObjetivo.focus(); return; }
        if (Number.isNaN(valorInicial) || Number.isNaN(contribuicaoMensal)) { erro.textContent = 'Confira os valores: use o formato 1.500,00'; return; }
        f.querySelector('[type=submit]').disabled = true;
        await store.salvarMeta({
          nome: f.nome.value.trim(), tipo: f.tipo.value, status: f.status.value,
          valorObjetivo, valorInicial, contribuicaoMensal, prazo: f.prazo.value || null, descricao: f.descricao.value.trim(),
        }, meta?.id);
        toast(meta ? 'Meta atualizada' : 'Meta criada');
        fechar();
      });
    },
  });
}

// ---------------- Planejado do mês ----------------
export function abrirPlano(mes, plano) {
  modal({
    titulo: `Planejado de ${monthLabel(mes)}`,
    body: `
    <form class="form" novalidate>
      <div class="row2">
        <label class="campo"><span>Wrancler (R$)</span><input name="w" inputmode="decimal" value="${centsToInput(plano.wrancler)}"></label>
        <label class="campo"><span>Jenifer (R$)</span><input name="j" inputmode="decimal" value="${centsToInput(plano.jenifer)}"></label>
      </div>
      <label class="check"><input type="checkbox" name="padrao"> Usar também como padrão para os próximos meses</label>
      <p class="erro" role="alert"></p>
      <div class="form-actions">
        <button type="button" class="btn ghost" data-cancelar>Cancelar</button>
        <button type="submit" class="btn primary">Salvar planejado</button>
      </div>
    </form>`,
    onMount(el, fechar) {
      const f = el.querySelector('form');
      el.querySelector('[data-cancelar]').onclick = fechar;
      f.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const w = toCents(f.w.value || '0'), j = toCents(f.j.value || '0');
        if (!(w >= 0 && j >= 0)) { el.querySelector('.erro').textContent = 'Use o formato 500,00'; return; }
        await store.salvarPlano(mes, { wrancler: w, jenifer: j });
        if (f.padrao.checked) await store.salvarConfig({ planoPadrao: { wrancler: w, jenifer: j } }, `Planejado padrão: Wrancler ${brl(w)} · Jenifer ${brl(j)}`);
        toast('Planejado salvo');
        fechar();
      });
    },
  });
}
