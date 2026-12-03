// Contribuições: mês a mês, planejado x realizado, participação de cada um.
import { totais, porMes, planoDoMes, planoVsReal, medias } from '../calc.js';
import { brl, pct, monthLabel, currentMonth, addMonths } from '../money.js';
import { fioCasal, barra, vazio } from '../ui.js';
import { abrirPlano } from '../forms.js';

export const titulo = 'Contribuições';

export function render(root, ctx) {
  const { state } = ctx;
  const t = totais(state.entries);
  const meses = porMes(state.entries);
  const cur = currentMonth();
  // Mostra também o próximo mês, para já deixar o planejado definido
  const lista = [...meses.map((m) => m.key).filter((k) => k <= cur), addMonths(cur, 1)]
    .filter((k, i, a) => a.indexOf(k) === i).reverse();
  const med = medias(meses, 3);
  const vazioMes = (key) => ({ key, depositos: { wrancler: 0, jenifer: 0 }, contrib: { wrancler: 0, jenifer: 0 } });

  root.innerHTML = `
  <header class="page-head">
    <div><p class="eyebrow">Quanto cada um colocou?</p><h1>Contribuições</h1></div>
    <button class="btn primary" data-acao="novo-lancamento" data-preset='{"tipo":"entrada","categoria":"contribuicao"}'>+ Registrar contribuição</button>
  </header>

  <section class="card">
    <div class="tres">
      <div><span class="rotulo">Wrancler contribuiu</span><strong class="numero p-w">${brl(t.porPessoa.wrancler)}</strong><span class="sub">${pct(t.share.wrancler, 1)} do total</span></div>
      <div><span class="rotulo">Jenifer contribuiu</span><strong class="numero p-j">${brl(t.porPessoa.jenifer)}</strong><span class="sub">${pct(t.share.jenifer, 1)} do total</span></div>
      <div><span class="rotulo">Média por mês</span><strong class="numero">${brl(med.contrib)}</strong><span class="sub">${med.n ? `últimos ${med.n} meses fechados` : 'sem meses fechados ainda'}</span></div>
    </div>
    ${fioCasal(t.porPessoa, { rotulo: false, alto: true })}
  </section>

  ${lista.length ? `<section class="meses">${lista.map((key) => {
    const m = meses.find((x) => x.key === key) || vazioMes(key);
    const plano = planoDoMes(key, state);
    const pv = planoVsReal(m, plano);
    const futuro = key > cur;
    const status = futuro ? '<span class="badge">próximo mês</span>'
      : pv.planejado === 0 ? '<span class="badge">sem planejado</span>'
        : pv.atingido ? '<span class="badge ok">✓ planejado atingido</span>'
          : key === cur ? `<span class="badge">faltam ${brl(pv.falta)}</span>` : `<span class="badge atencao">ficou ${brl(pv.falta)} abaixo</span>`;
    const pessoa = (p, nome) => {
      const x = pv.pessoas[p];
      return `<div class="pessoa-linha">
        <span class="p-${p[0]}"><b>${nome}</b></span>
        <span class="valores">${brl(x.real)} <em>de ${brl(x.plano)}</em></span>
        ${barra(x.plano ? x.real / x.plano : (x.real ? 1 : 0), `cor-${p[0]}`)}
      </div>`;
    };
    const extrasW = m.contrib.wrancler - m.depositos.wrancler;
    const extrasJ = m.contrib.jenifer - m.depositos.jenifer;
    return `<article class="card mes-card ${key === cur ? 'atual' : ''}">
      <div class="card-head"><h2>${monthLabel(key)}</h2>${status}</div>
      ${pessoa('wrancler', 'Wrancler')}${pessoa('jenifer', 'Jenifer')}
      <div class="mes-total">
        <span>Planejado <b>${brl(pv.planejado)}</b></span>
        <span>Realizado <b>${brl(pv.realizado)}</b></span>
        <span>Falta <b>${brl(pv.falta)}</b></span>
        ${pv.realizado ? `<span>Divisão <b class="p-w">${pct(pv.pessoas.wrancler.real / pv.realizado)}</b> / <b class="p-j">${pct(pv.pessoas.jenifer.real / pv.realizado)}</b></span>` : ''}
      </div>
      ${extrasW + extrasJ > 0 ? `<p class="sub pequeno">Outras entradas no mês (presentes, reembolsos…): Wrancler ${brl(extrasW)} · Jenifer ${brl(extrasJ)}</p>` : ''}
      <button class="btn ghost pequeno" data-plano="${key}">${plano.personalizado ? 'Editar planejado' : 'Definir planejado'}</button>
    </article>`;
  }).join('')}</section>` : vazio('Nenhuma contribuição ainda.')}

  <p class="ajuda">O realizado considera “Contribuição mensal” e “Depósito extra”. Sem planejado específico, o mês usa o padrão de Configurações (${brl(state.settings.planoPadrao.wrancler + state.settings.planoPadrao.jenifer)}).</p>`;

  root.querySelectorAll('[data-plano]').forEach((b) => {
    b.onclick = () => abrirPlano(b.dataset.plano, planoDoMes(b.dataset.plano, state));
  });
}
