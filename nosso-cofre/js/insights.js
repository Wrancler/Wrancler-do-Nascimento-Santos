// ============================================================
// INTELIGÊNCIA FINANCEIRA — lê o histórico e transforma em frases.
// Tudo determinístico e explicável: médias, comparações e projeções.
// Tom: informativo, sem julgamento.
// ============================================================
import {
  totais, porMes, mesDe, mesesFechados, medias, planoDoMes, planoVsReal, ativos,
  metasAtivas, progressoMeta, ritmoMeta, mesesParaAtingir, mesesAtePrazo, necessarioPorMes, metaPrincipal,
  reservaEmergencia,
} from './calc.js';
import { brl, pct, monthName, monthLabel, currentMonth, addMonths, monthKey, todayISO, fmtDate } from './money.js';
import { CAT_SAIDA, DISCRICIONARIAS } from './constants.js';
import { PEOPLE } from './config.js';

const nome = (p) => PEOPLE[p]?.nome || p;
const mesesTxt = (n) => (n === 1 ? '1 mês' : `${n} meses`);
const media = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

export function analisar(state) {
  const meses = porMes(state.entries);
  const fechados = mesesFechados(meses);
  const t = totais(state.entries);
  const cur = currentMonth();
  const mCur = mesDe(meses, cur);
  const med3 = medias(meses, 3);
  const out = { destaques: [], alertas: [], previsoes: [], sugestoes: [], stats: {} };
  const ult = fechados.at(-1);
  const pen = fechados.at(-2);

  // ---------- Destaques ----------
  if (ult && pen) {
    const diff = ult.economia - pen.economia;
    if (diff !== 0) {
      out.destaques.push({
        nivel: diff > 0 ? 'ok' : 'info',
        texto: `Em ${monthName(ult.key)} vocês economizaram ${brl(Math.abs(diff))} ${diff > 0 ? 'a mais' : 'a menos'} que em ${monthName(pen.key)}.`,
      });
    }
  }
  if (t.contribTotal > 0) {
    out.destaques.push({
      nivel: 'info',
      texto: `Wrancler contribuiu com ${pct(t.share.wrancler)} do total acumulado e Jenifer com ${pct(t.share.jenifer)}.`,
    });
  }
  const pvCur = planoVsReal(mCur, planoDoMes(cur, state));
  if (pvCur.planejado > 0) {
    out.destaques.push(pvCur.atingido
      ? { nivel: 'ok', texto: `O planejado de ${monthName(cur)} (${brl(pvCur.planejado)}) já foi atingido.` }
      : { nivel: 'info', texto: `Faltam ${brl(pvCur.falta)} para completar o planejado de ${monthName(cur)} (${brl(pvCur.realizado)} de ${brl(pvCur.planejado)}).` });
  }

  // ---------- Alertas ----------
  if (ult) {
    const pv = planoVsReal(ult, planoDoMes(ult.key, state));
    if (pv.planejado > 0 && !pv.atingido) {
      out.alertas.push({ nivel: 'atencao', titulo: 'Contribuição abaixo do planejado',
        texto: `Em ${monthName(ult.key)}, os depósitos ficaram ${brl(pv.falta)} abaixo do planejado (${brl(pv.realizado)} de ${brl(pv.planejado)}).` });
    }
    // Contribuições diferentes do combinado
    if (pv.planejado > 0 && pv.realizado > 0) {
      const planW = pv.pessoas.wrancler.plano / pv.planejado;
      const realW = pv.pessoas.wrancler.real / pv.realizado;
      if (Math.abs(planW - realW) >= 0.15) {
        const maior = realW > 0.5 ? 'wrancler' : 'jenifer';
        const real = maior === 'wrancler' ? realW : 1 - realW;
        const plan = maior === 'wrancler' ? planW : 1 - planW;
        out.alertas.push({ nivel: 'info', titulo: 'Divisão diferente do combinado',
          texto: `Em ${monthName(ult.key)}, ${nome(maior)} fez ${pct(real)} dos depósitos; o combinado era ${pct(plan)}.` });
      }
    }
  }

  // Categoria acima da média (mês atual e último mês fechado)
  const jaAvisadas = new Set();
  for (const alvo of [mCur, ult].filter(Boolean)) {
    const anteriores = mesesFechados(meses).filter((m) => m.key < alvo.key).slice(-3);
    if (anteriores.length < 2) continue;
    for (const [cat, valor] of Object.entries(alvo.cats)) {
      if (jaAvisadas.has(cat)) continue;
      const base = media(anteriores.map((m) => m.cats[cat] || 0));
      if (base > 0 && valor > base * 1.25 && valor - base >= 5000) {
        jaAvisadas.add(cat);
        const quando = alvo.key === cur ? 'neste mês' : `em ${monthName(alvo.key)}`;
        out.alertas.push({ nivel: 'atencao', titulo: 'Categoria acima da média',
          texto: `Os gastos com ${CAT_SAIDA[cat].toLowerCase()} ${quando} (${brl(valor)}) estão ${pct(valor / base - 1)} acima da média dos ${anteriores.length} meses anteriores (${brl(Math.round(base))}).` });
      }
    }
  }

  // Aumento geral de gastos
  if (ult && fechados.length >= 3) {
    const base = media(fechados.slice(-4, -1).map((m) => m.saidas));
    if (base > 0 && ult.saidas > base * 1.3 && ult.saidas - base >= 10000) {
      out.alertas.push({ nivel: 'atencao', titulo: 'Gastos acima do normal',
        texto: `As saídas de ${monthName(ult.key)} (${brl(ult.saidas)}) foram ${pct(ult.saidas / base - 1)} maiores que a média dos meses anteriores.` });
    }
  }

  // Meses no negativo
  for (const m of fechados.slice(-3)) {
    if (m.economia < 0) {
      out.alertas.push({ nivel: 'atencao', titulo: 'Mês com saldo negativo',
        texto: `Em ${monthName(m.key)}, as saídas superaram as entradas em ${brl(-m.economia)}.` });
    }
  }

  // Queda na capacidade de economia
  if (fechados.length >= 4) {
    const recente = media(fechados.slice(-3).map((m) => m.economia));
    const antes = media(fechados.slice(-6, -3).map((m) => m.economia));
    if (antes > 0 && recente < antes * 0.85) {
      out.alertas.push({ nivel: 'atencao', titulo: 'Economia caindo',
        texto: `A economia média dos últimos 3 meses (${brl(Math.round(recente))}) está ${pct(1 - recente / antes)} abaixo do período anterior (${brl(Math.round(antes))}).` });
    }
  }

  // Gastos recorrentes
  const recorrentes = detectarRecorrentes(state.entries);
  for (const r of recorrentes.slice(0, 3)) {
    out.alertas.push({ nivel: 'info', titulo: 'Gasto recorrente',
      texto: `“${r.descricao}” aparece em ${r.meses} meses, em média ${brl(r.media)} por mês (${CAT_SAIDA[r.categoria]?.toLowerCase() || r.categoria}).` });
  }

  // ---------- Metas: previsões e atrasos ----------
  for (const g of metasAtivas(state).filter((g) => g.status !== 'concluida')) {
    const p = progressoMeta(g, state.entries);
    if (p.atingida) {
      out.destaques.push({ nivel: 'ok', texto: `A meta “${g.nome}” foi atingida: ${brl(p.atual)} de ${brl(g.valorObjetivo)}.` });
      continue;
    }
    const rit = ritmoMeta(g, state.entries, meses);
    const n = mesesParaAtingir(p.falta, rit.valor);
    const prazoN = mesesAtePrazo(g.prazo);
    const prev = { metaId: g.id, nome: g.nome, falta: p.falta, ritmo: rit, meses: n, necessario: necessarioPorMes(p.falta, g.prazo) };
    out.previsoes.push(prev);

    if (g.prazo && g.prazo < todayISO()) {
      out.alertas.push({ nivel: 'atencao', titulo: 'Meta com prazo vencido',
        texto: `O prazo de “${g.nome}” era ${fmtDate(g.prazo)} e ainda faltam ${brl(p.falta)}. Vale definir um novo prazo.` });
    } else if (prazoN && Number.isFinite(n) && n > prazoN) {
      out.alertas.push({ nivel: 'atencao', titulo: 'Meta pode atrasar',
        texto: `No ritmo atual, “${g.nome}” fica pronta em ~${mesesTxt(n)}, depois do prazo (${monthLabel(monthKey(g.prazo))}). Para chegar a tempo: cerca de ${brl(prev.necessario)} por mês.` });
    }
  }

  // ---------- Sugestões ----------
  const principal = metaPrincipal(state);
  const prevPrincipal = principal && out.previsoes.find((p) => p.metaId === principal.id);
  if (prevPrincipal && fechados.length) {
    const ult3 = fechados.slice(-3);
    const cats = DISCRICIONARIAS
      .map((c) => ({ c, v: media(ult3.map((m) => m.cats[c] || 0)) }))
      .filter((x) => x.v >= 10000).sort((a, b) => b.v - a.v);
    if (cats.length) {
      const { c, v } = cats[0];
      const corte = Math.min(10000, Math.round((v * 0.5) / 1000) * 1000);
      const novo = mesesParaAtingir(prevPrincipal.falta, prevPrincipal.ritmo.valor + corte);
      const ganho = prevPrincipal.meses - novo;
      if (Number.isFinite(prevPrincipal.meses) && ganho >= 1) {
        out.sugestoes.push({ nivel: 'info', texto: `Se vocês reduzirem os gastos com ${CAT_SAIDA[c].toLowerCase()} em ${brl(corte)} por mês e guardarem na meta, “${principal.nome}” chega ${mesesTxt(ganho)} antes.` });
      } else if (!Number.isFinite(prevPrincipal.meses)) {
        out.sugestoes.push({ nivel: 'info', texto: `Reservar ${brl(corte)} por mês (por exemplo, de ${CAT_SAIDA[c].toLowerCase()}) levaria “${principal.nome}” à conclusão em ~${mesesTxt(novo)}.` });
      }
    }
  }
  const reserva = reservaEmergencia(state);
  if (reserva && med3.saidas > 0) {
    const atual = progressoMeta(reserva, state.entries).atual;
    const cobre = atual / med3.saidas;
    out.sugestoes.push({ nivel: 'info', texto: `A reserva de emergência cobre ~${cobre.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} meses dos gastos médios do cofre (${brl(med3.saidas)}/mês).` });
  }
  if (fechados.length >= 3) {
    const abaixo = fechados.slice(-3).filter((m) => {
      const pv = planoVsReal(m, planoDoMes(m.key, state));
      return pv.planejado > 0 && !pv.atingido;
    }).length;
    if (abaixo >= 2) {
      out.sugestoes.push({ nivel: 'info', texto: `O planejado não foi atingido em ${abaixo} dos últimos 3 meses. Ajustar o valor planejado para algo mais realista pode deixar as metas mais previsíveis.` });
    }
  }

  // ---------- Estatísticas para a tela de análises ----------
  const todosFech = fechados.length ? fechados : meses;
  const ordenados = [...todosFech].sort((a, b) => b.economia - a.economia);
  const catsTotais = {};
  for (const e of ativos(state.entries).filter((e) => e.tipo === 'saida')) catsTotais[e.categoria] = (catsTotais[e.categoria] || 0) + e.valor;
  const recente3 = fechados.slice(-3);
  const anterior3 = fechados.slice(-6, -3);
  const agrega = (ms) => ({
    entradas: Math.round(media(ms.map((m) => m.entradas))),
    saidas: Math.round(media(ms.map((m) => m.saidas))),
    economia: Math.round(media(ms.map((m) => m.economia))),
  });
  let tendencia = null;
  if (recente3.length >= 2 && anterior3.length >= 1) {
    const a = agrega(anterior3).economia, r = agrega(recente3).economia;
    const delta = a !== 0 ? (r - a) / Math.abs(a) : (r > 0 ? 1 : 0);
    tendencia = delta > 0.08 ? 'melhorando' : delta < -0.08 ? 'piorando' : 'estavel';
  }
  out.stats = {
    meses, fechados, totais: t,
    mediaGeral: medias(meses, 999), media3: med3,
    melhor: ordenados[0] || null, pior: ordenados.at(-1) || null,
    topCategorias: Object.entries(catsTotais).sort((a, b) => b[1] - a[1]),
    comparacao: recente3.length && anterior3.length ? { recente: agrega(recente3), anterior: agrega(anterior3), recenteKeys: recente3.map((m) => m.key), anteriorKeys: anterior3.map((m) => m.key) } : null,
    tendencia,
    saldoFuturo: [3, 6, 12].map((n) => ({ meses: n, mes: addMonths(cur, n), valor: t.saldo + med3.economia * n })),
    recorrentes,
  };
  return out;
}

/** Despesas com a mesma descrição e categoria em 3+ meses diferentes. */
export function detectarRecorrentes(entries) {
  const grupos = new Map();
  for (const e of ativos(entries).filter((e) => e.tipo === 'saida' && e.descricao)) {
    const chave = e.categoria + '|' + e.descricao.toLowerCase().replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
    if (!grupos.has(chave)) grupos.set(chave, { descricao: e.descricao, categoria: e.categoria, meses: new Set(), total: 0, qtd: 0 });
    const g = grupos.get(chave);
    g.meses.add(monthKey(e.data)); g.total += e.valor; g.qtd++;
  }
  return [...grupos.values()].filter((g) => g.meses.size >= 3)
    .map((g) => ({ descricao: g.descricao, categoria: g.categoria, meses: g.meses.size, media: Math.round(g.total / g.meses.size) }))
    .sort((a, b) => b.media - a.media);
}
