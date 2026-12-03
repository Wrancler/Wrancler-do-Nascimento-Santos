// Modo demonstração: guarda tudo no localStorage deste navegador,
// com dados de exemplo para vocês testarem as telas antes do Firebase.
import { currentMonth, addMonths, daysInMonth, todayISO } from './money.js';

const KEY = 'nosso-cofre-demo-v1';

export function localBackend() {
  let db = null;
  try { db = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { db = null; }
  if (!db) { db = seed(); salvar(); }
  const subs = {};

  function salvar() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* sem storage */ } }
  const lista = (c) => Object.entries(db[c] || {}).map(([id, d]) => ({ id, ...structuredClone(d) }));
  const avisar = (c) => (subs[c] || []).forEach((cb) => cb(lista(c)));

  return {
    subscribe(c, cb) { (subs[c] ||= []).push(cb); queueMicrotask(() => cb(lista(c))); return () => {}; },
    async set(c, id, data) { (db[c] ||= {})[id] = structuredClone(data); salvar(); avisar(c); },
    async remove(c, id) { delete (db[c] || {})[id]; salvar(); avisar(c); },
    reset() { localStorage.removeItem(KEY); location.reload(); },
  };
}

function seed() {
  const cur = currentMonth();
  const hoje = todayISO();
  const m = (n) => addMonths(cur, n);
  const d = (mes, dia) => {
    const iso = `${mes}-${String(Math.min(dia, daysInMonth(mes))).padStart(2, '0')}`;
    return iso > hoje ? null : iso;
  };
  const entries = {};
  let n = 0;
  const ts = new Date(Date.now() - 86400000 * 150).toISOString();
  const add = (e) => {
    if (!e.data) return;
    entries[`demo-${++n}`] = { excluido: false, criadoEm: ts, observacao: '', ...e };
  };

  const contrib = [[-5, 50000, 40000], [-4, 60000, 50000], [-3, 50000, 50000], [-2, 70000, 30000], [-1, 50000, 35000], [0, 50000, 0]];
  for (const [i, w, j] of contrib) {
    add({ tipo: 'entrada', categoria: 'contribuicao', pessoa: 'wrancler', valor: w, data: d(m(i), 5), descricao: 'Contribuição do mês', criadoPor: 'wrancler' });
    if (j) add({ tipo: 'entrada', categoria: 'contribuicao', pessoa: 'jenifer', valor: j, data: d(m(i), 7), descricao: 'Contribuição do mês', criadoPor: 'jenifer' });
    if (i < 0) add({ tipo: 'entrada', categoria: 'rendimento', pessoa: 'casal', valor: 1800 + (i + 6) * 450, data: d(m(i), 28), descricao: 'Rendimento da conta', criadoPor: 'wrancler' });
  }
  add({ tipo: 'entrada', categoria: 'extra', pessoa: 'jenifer', valor: 20000, data: d(m(-3), 18), descricao: 'Freela', criadoPor: 'jenifer', metaId: 'meta-viagem' });
  add({ tipo: 'entrada', categoria: 'extra', pessoa: 'wrancler', valor: 30000, data: d(m(-2), 20), descricao: 'Projeto de site', criadoPor: 'wrancler', metaId: 'meta-viagem' });
  add({ tipo: 'entrada', categoria: 'presente', pessoa: 'jenifer', valor: 15000, data: d(m(-1), 12), descricao: 'Presente de aniversário', criadoPor: 'jenifer' });

  const desp = (i, dia, cat, valor, descricao, quem, modo = 'igual') => {
    const w = modo === 'igual' ? Math.ceil(valor / 2) : modo === 'wrancler' ? valor : Math.round(valor * 0.58);
    add({ tipo: 'saida', categoria: cat, valor, data: d(m(i), dia), descricao, criadoPor: quem, divisao: { modo, wrancler: w, jenifer: valor - w, pctW: Math.round((w / valor) * 1000) / 10 } });
  };
  for (const i of [-5, -4, -3, -2, -1, 0]) desp(i, 10, 'contas', 5590, 'Streaming', 'wrancler');
  desp(-5, 14, 'alimentacao', 12000, 'Mercado', 'jenifer');
  desp(-5, 22, 'lazer', 8000, 'Cinema e jantar', 'wrancler');
  desp(-4, 13, 'alimentacao', 13500, 'Mercado', 'jenifer');
  desp(-4, 25, 'transporte', 9000, 'Uber', 'wrancler', 'proporcional');
  desp(-3, 11, 'alimentacao', 11000, 'Mercado', 'jenifer');
  desp(-3, 19, 'lazer', 9500, 'Show', 'jenifer');
  desp(-3, 26, 'casa', 18000, 'Utensílios de cozinha', 'wrancler', 'proporcional');
  desp(-2, 12, 'alimentacao', 14000, 'Mercado', 'wrancler');
  desp(-2, 21, 'lazer', 7000, 'Passeio', 'jenifer');
  desp(-1, 9, 'alimentacao', 19500, 'Mercado + restaurante', 'jenifer');
  desp(-1, 17, 'lazer', 16000, 'Aniversário da Jenifer', 'wrancler', 'wrancler');
  desp(-1, 24, 'transporte', 6000, 'Gasolina', 'wrancler');
  desp(0, 2, 'alimentacao', 6500, 'Feira', 'jenifer');

  const goals = {
    'meta-viagem': { nome: 'Viagem para Gramado', tipo: 'viagem', valorObjetivo: 500000, valorInicial: 150000, prazo: `${m(7)}-15`, descricao: 'Viagem de fim de ano', status: 'ativa', contribuicaoMensal: 0, criadoPor: 'wrancler', criadoEm: ts, excluido: false },
    'meta-reserva': { nome: 'Reserva de emergência', tipo: 'reserva', valorObjetivo: 1000000, valorInicial: 250000, prazo: `${m(18)}-01`, descricao: 'Cobrir imprevistos', status: 'ativa', contribuicaoMensal: 30000, criadoPor: 'jenifer', criadoEm: ts, excluido: false },
    'meta-pc': { nome: 'Computador novo', tipo: 'computador', valorObjetivo: 450000, valorInicial: 60000, prazo: `${m(4)}-30`, descricao: 'Para os projetos da WN', status: 'ativa', contribuicaoMensal: 0, criadoPor: 'wrancler', criadoEm: ts, excluido: false },
  };
  for (const i of [-2, -1]) {
    add({ tipo: 'entrada', categoria: 'contribuicao', pessoa: 'jenifer', valor: 15000, data: d(m(i), 8), descricao: 'Aporte na reserva', criadoPor: 'jenifer', metaId: 'meta-reserva' });
    add({ tipo: 'entrada', categoria: 'contribuicao', pessoa: 'wrancler', valor: 15000, data: d(m(i), 6), descricao: 'Aporte na reserva', criadoPor: 'wrancler', metaId: 'meta-reserva' });
  }

  const plans = { [m(-1)]: { wrancler: 50000, jenifer: 50000 } };
  const settings = { main: { planoPadrao: { wrancler: 50000, jenifer: 50000 }, divisaoPadrao: 'proporcional', metaPrincipalId: 'meta-viagem' } };
  return { entries, goals, plans, settings, audit: {} };
}
