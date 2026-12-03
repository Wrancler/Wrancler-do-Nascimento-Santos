// Simulador de cenários: "e se cada um guardar X por mês?"
import { totais, simular, planoDoMes, metaPrincipal, progressoMeta } from '../calc.js';
import { brl, toCents, centsToInput, monthLabel, currentMonth, addMonths } from '../money.js';
import { grafico, cor } from '../charts.js';

export const titulo = 'Simulador';
let valores = null; // mantém o cenário enquanto navega
let simChart = null;

export function render(root, ctx) {
  const { state } = ctx;
  const t = totais(state.entries);
  if (!valores) {
    const plano = planoDoMes(currentMonth(), state);
    const meta = metaPrincipal(state);
    valores = {
      meta: meta ? meta.valorObjetivo : 2000000,
      inicial: meta ? progressoMeta(meta, state.entries).atual : Math.max(0, t.saldo),
      w: plano.wrancler, j: plano.jenifer, reducao: 0,
    };
  }

  root.innerHTML = `
  <header class="page-head"><div><p class="eyebrow">E se…?</p><h1>Simulador</h1></div></header>
  <section class="grid-sim">
    <form class="card form" id="sim-form">
      <h2>Cenário</h2>
      <label class="campo"><span>Meta (R$)</span><input id="s-meta" name="meta" inputmode="decimal" value="${centsToInput(valores.meta)}"></label>
      <label class="campo"><span>Já guardado (R$)</span><input id="s-inicial" name="inicial" inputmode="decimal" value="${centsToInput(valores.inicial)}"></label>
      <div class="row2">
        <label class="campo"><span class="p-w">Wrancler por mês</span><input id="s-w" name="w" inputmode="decimal" value="${centsToInput(valores.w)}"></label>
        <label class="campo"><span class="p-j">Jenifer por mês</span><input id="s-j" name="j" inputmode="decimal" value="${centsToInput(valores.j)}"></label>
      </div>
      <label class="campo"><span>Cortar de gastos por mês (R$) <em>(opcional)</em></span><input id="s-red" name="reducao" inputmode="decimal" value="${valores.reducao ? centsToInput(valores.reducao) : ''}" placeholder="0,00"></label>
      <div class="atalhos">
        <button type="button" class="btn ghost pequeno" data-usar="saldo">Usar saldo atual (${brl(t.saldo)})</button>
        ${state.goals.filter((g) => !g.excluido).map((g) => `<button type="button" class="btn ghost pequeno" data-usar-meta="${g.id}">${g.nome}</button>`).join('')}
      </div>
    </form>
    <div class="card" id="sim-resultado" aria-live="polite"></div>
  </section>`;

  const form = root.querySelector('#sim-form');
  const out = root.querySelector('#sim-resultado');

  function calcular() {
    const ler = (n) => { const v = toCents(form[n].value || '0'); return Number.isFinite(v) && v >= 0 ? v : 0; };
    valores = { meta: ler('meta'), inicial: ler('inicial'), w: ler('w'), j: ler('j'), reducao: ler('reducao') };
    const mensal = valores.w + valores.j + valores.reducao;
    const r = simular({ saldoInicial: valores.inicial, mensal, meta: valores.meta });
    const semCorte = valores.reducao ? simular({ saldoInicial: valores.inicial, mensal: mensal - valores.reducao, meta: valores.meta }) : null;
    const tempo = r.meses === 0 ? 'A meta já está coberta pelo valor guardado.'
      : Number.isFinite(r.meses) ? `Vocês alcançam ${brl(valores.meta)} em <b>${r.meses} ${r.meses === 1 ? 'mês' : 'meses'}</b>, por volta de <b>${monthLabel(r.mesAlvo)}</b>.`
        : 'Com contribuição mensal zero, a meta não é alcançada.';
    out.innerHTML = `
      <h2>Resultado</h2>
      <p class="numero-grande">${brl(mensal)}<span> por mês</span></p>
      <p class="sub"><span class="p-w">Wrancler ${brl(valores.w)}</span> · <span class="p-j">Jenifer ${brl(valores.j)}</span>${valores.reducao ? ` · corte ${brl(valores.reducao)}` : ''}</p>
      <p class="destaque-sim">${tempo}</p>
      ${semCorte && Number.isFinite(semCorte.meses) && Number.isFinite(r.meses) && semCorte.meses > r.meses ? `<p class="insight-inline">Cortando ${brl(valores.reducao)} por mês, a meta chega <b>${semCorte.meses - r.meses} ${semCorte.meses - r.meses === 1 ? 'mês' : 'meses'} antes</b>.</p>` : ''}
      <ul class="sim-pontos">${r.pontos.map((p) => `<li><span>Em ${p.meses} meses</span><b>${brl(p.valor)}</b><em>${monthLabel(addMonths(currentMonth(), p.meses), true)}</em></li>`).join('')}</ul>
      <div class="chart-box"><canvas id="g-sim"></canvas></div>`;

    const horizonte = Math.min(36, Math.max(12, Number.isFinite(r.meses) ? r.meses + 2 : 12));
    const labels = Array.from({ length: horizonte + 1 }, (_, i) => monthLabel(addMonths(currentMonth(), i), true));
    try { simChart?.destroy(); } catch { /* já destruído */ }
    simChart = grafico(out.querySelector('#g-sim'), {
      type: 'line',
      data: { labels, datasets: [
        { label: 'Guardado', data: labels.map((_, i) => valores.inicial + mensal * i), borderColor: cor('--w'), backgroundColor: 'transparent', tension: 0, pointRadius: 0, borderWidth: 2 },
        { label: 'Meta', data: labels.map(() => valores.meta), borderColor: cor('--j'), borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5 },
      ] },
    });
  }

  form.addEventListener('input', calcular);
  form.querySelector('[data-usar="saldo"]').onclick = () => { form.inicial.value = centsToInput(Math.max(0, t.saldo)); calcular(); };
  form.querySelectorAll('[data-usar-meta]').forEach((b) => {
    b.onclick = () => {
      const g = state.goals.find((x) => x.id === b.dataset.usarMeta);
      form.meta.value = centsToInput(g.valorObjetivo);
      form.inicial.value = centsToInput(progressoMeta(g, state.entries).atual);
      calcular();
    };
  });
  calcular();
}
