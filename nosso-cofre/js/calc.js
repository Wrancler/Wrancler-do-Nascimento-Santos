// ============================================================
// REGRAS DE NEGÓCIO — funções puras. Tudo é derivado dos lançamentos,
// então o saldo nunca fica "desatualizado" nem é somado duas vezes.
// ============================================================
import { monthKey, addMonths, currentMonth, monthsBetween, alocar, todayISO } from './money.js';
import { CAT_DEPOSITO } from './constants.js';

export const PESSOAS = ['wrancler', 'jenifer'];
export const ativos = (es) => es.filter((e) => !e.excluido);
const soma = (arr, f = (x) => x) => arr.reduce((a, x) => a + f(x), 0);

/** Totais gerais do casal. */
export function totais(entries) {
  const es = ativos(entries);
  const ent = es.filter((e) => e.tipo === 'entrada');
  const sai = es.filter((e) => e.tipo === 'saida');
  const entradas = soma(ent, (e) => e.valor);
  const saidas = soma(sai, (e) => e.valor);
  const porPessoa = {};
  const gastoPorPessoa = {};
  for (const p of PESSOAS) {
    porPessoa[p] = soma(ent.filter((e) => e.pessoa === p), (e) => e.valor);
    gastoPorPessoa[p] = soma(sai, (e) => parteDe(e, p));
  }
  const contribTotal = porPessoa.wrancler + porPessoa.jenifer;
  const share = contribTotal
    ? { wrancler: porPessoa.wrancler / contribTotal, jenifer: porPessoa.jenifer / contribTotal }
    : { wrancler: 0.5, jenifer: 0.5 };
  return {
    entradas, saidas, saldo: entradas - saidas,
    porPessoa, contribTotal, share, gastoPorPessoa,
    doCasal: entradas - contribTotal, // rendimentos etc. lançados como "Casal"
  };
}

/** Quanto de uma despesa cabe a cada pessoa. */
export function parteDe(e, p) {
  if (e.divisao && typeof e.divisao[p] === 'number') return e.divisao[p];
  const [w, j] = alocar(e.valor, [1, 1]);
  return p === 'wrancler' ? w : j;
}

function mesVazio(key) {
  return {
    key, entradas: 0, saidas: 0, economia: 0, acumulado: 0,
    contrib: { wrancler: 0, jenifer: 0 },
    depositos: { wrancler: 0, jenifer: 0 },
    cats: {}, qtd: 0,
  };
}

/** Lista de meses (sem buracos) do primeiro lançamento até o mês atual. */
export function porMes(entries) {
  const es = ativos(entries);
  const atual = currentMonth();
  if (!es.length) return [];
  const chaves = es.map((e) => monthKey(e.data)).sort();
  const fim = chaves.at(-1) > atual ? chaves.at(-1) : atual;
  const mapa = new Map();
  for (let k = chaves[0]; k <= fim; k = addMonths(k, 1)) mapa.set(k, mesVazio(k));
  for (const e of es) {
    const m = mapa.get(monthKey(e.data));
    m.qtd++;
    if (e.tipo === 'entrada') {
      m.entradas += e.valor;
      if (e.pessoa in m.contrib) {
        m.contrib[e.pessoa] += e.valor;
        if (CAT_DEPOSITO.includes(e.categoria)) m.depositos[e.pessoa] += e.valor;
      }
    } else {
      m.saidas += e.valor;
      m.cats[e.categoria] = (m.cats[e.categoria] || 0) + e.valor;
    }
  }
  let acc = 0;
  for (const m of mapa.values()) {
    m.economia = m.entradas - m.saidas;
    acc += m.economia;
    m.acumulado = acc;
  }
  return [...mapa.values()];
}

export const mesDe = (meses, key) => meses.find((m) => m.key === key) || mesVazio(key);

/** Meses completos (sem o mês corrente), do mais antigo ao mais recente. */
export const mesesFechados = (meses) => meses.filter((m) => m.key < currentMonth());

/** Médias dos últimos n meses fechados (ou de todos, se houver menos). */
export function medias(meses, n = 3) {
  const base = mesesFechados(meses).slice(-n);
  const q = base.length || 1;
  return {
    n: base.length,
    entradas: Math.round(soma(base, (m) => m.entradas) / q),
    saidas: Math.round(soma(base, (m) => m.saidas) / q),
    economia: Math.round(soma(base, (m) => m.economia) / q),
    contrib: Math.round(soma(base, (m) => m.contrib.wrancler + m.contrib.jenifer) / q),
  };
}

// ---------- Planejado x realizado ----------
export function planoDoMes(key, state) {
  const p = state.plans[key] || state.settings.planoPadrao || { wrancler: 0, jenifer: 0 };
  return { wrancler: p.wrancler || 0, jenifer: p.jenifer || 0, personalizado: !!state.plans[key] };
}

export function planoVsReal(mes, plano) {
  const pessoas = {};
  for (const p of PESSOAS) {
    const real = mes.depositos[p];
    pessoas[p] = { plano: plano[p], real, falta: Math.max(0, plano[p] - real) };
  }
  const planejado = plano.wrancler + plano.jenifer;
  const realizado = mes.depositos.wrancler + mes.depositos.jenifer;
  return {
    planejado, realizado, pessoas,
    falta: Math.max(0, planejado - realizado),
    atingido: planejado > 0 && realizado >= planejado,
    pct: planejado ? realizado / planejado : 0,
  };
}

// ---------- Divisão de despesas ----------
export function calcularDivisao(valor, modo, share, pctW = 50) {
  const pesos = {
    igual: 0.5,
    proporcional: share.wrancler,
    wrancler: 1,
    jenifer: 0,
    custom: Math.min(100, Math.max(0, pctW)) / 100,
  };
  const w = pesos[modo] ?? 0.5;
  const [a, b] = alocar(valor, [w, 1 - w]);
  return { modo, wrancler: a, jenifer: b, pctW: Math.round(w * 1000) / 10 };
}

// ---------- Metas ----------
export const metasAtivas = (state) => state.goals.filter((g) => !g.excluido);

export function progressoMeta(meta, entries) {
  const ligados = ativos(entries).filter((e) => e.metaId === meta.id);
  const aportes = soma(ligados.filter((e) => e.tipo === 'entrada'), (e) => e.valor);
  const retiradas = soma(ligados.filter((e) => e.tipo === 'saida'), (e) => e.valor);
  const atual = (meta.valorInicial || 0) + aportes - retiradas;
  const falta = Math.max(0, meta.valorObjetivo - atual);
  return {
    atual, falta,
    pct: meta.valorObjetivo ? Math.min(1, Math.max(0, atual / meta.valorObjetivo)) : 0,
    atingida: meta.valorObjetivo > 0 && falta === 0,
  };
}

/** Ritmo mensal da meta: aportes vinculados (média 3 meses) → plano da meta → economia média. */
export function ritmoMeta(meta, entries, meses) {
  const ligados = ativos(entries).filter((e) => e.metaId === meta.id && e.tipo === 'entrada');
  const ultimos = mesesFechados(meses).slice(-3).map((m) => m.key);
  if (ligados.length && ultimos.length) {
    const v = soma(ligados.filter((e) => ultimos.includes(monthKey(e.data))), (e) => e.valor);
    if (v > 0) return { valor: Math.round(v / ultimos.length), fonte: 'aportes nesta meta' };
  }
  if (meta.contribuicaoMensal > 0) return { valor: meta.contribuicaoMensal, fonte: 'contribuição mensal planejada da meta' };
  const med = medias(meses);
  return { valor: Math.max(0, med.economia), fonte: 'economia média do casal' };
}

/** Meses que faltam até o prazo (contando o mês atual). */
export function mesesAtePrazo(prazo) {
  if (!prazo) return null;
  if (prazo < todayISO()) return 0;
  return monthsBetween(currentMonth(), monthKey(prazo)) + 1;
}
export const mesesParaAtingir = (falta, mensal) => (falta <= 0 ? 0 : mensal > 0 ? Math.ceil(falta / mensal) : Infinity);

export function necessarioPorMes(falta, prazo) {
  const n = mesesAtePrazo(prazo);
  if (n === null) return null;
  return n > 0 ? Math.ceil(falta / n) : falta;
}

export function metaPrincipal(state) {
  const ativas = metasAtivas(state).filter((g) => g.status !== 'concluida');
  return ativas.find((g) => g.id === state.settings.metaPrincipalId)
    || ativas.find((g) => g.tipo !== 'reserva') || ativas[0] || null;
}
export const reservaEmergencia = (state) => metasAtivas(state).find((g) => g.tipo === 'reserva') || null;

// ---------- Simulação ----------
export function simular({ saldoInicial = 0, mensal = 0, meta = 0 }) {
  const pontos = [3, 6, 12, 24].map((n) => ({ meses: n, valor: saldoInicial + mensal * n }));
  const meses = mesesParaAtingir(meta - saldoInicial, mensal);
  return { pontos, meses, mesAlvo: Number.isFinite(meses) ? addMonths(currentMonth(), meses) : null };
}
