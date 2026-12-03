// ============================================================
// CAMADA DE DADOS — mesma interface para Firebase e modo demonstração.
// Coleções: entries, goals, plans, settings, audit
// ============================================================
import { DEMO_MODE, PEOPLE } from './config.js';
import { brl, fmtDate } from './money.js';
import { catLabel } from './constants.js';

export const state = {
  entries: [], goals: [], plans: {}, settings: defaultSettings(), audit: [],
  ready: false,
};

function defaultSettings() {
  return {
    planoPadrao: { wrancler: 50000, jenifer: 50000 },
    divisaoPadrao: 'proporcional',
    metaPrincipalId: null,
  };
}

let backend = null;
let fb = null;
let me = null;
const listeners = new Set();
let errorHandler = () => {};

export const onChange = (fn) => listeners.add(fn);
export const onError = (fn) => { errorHandler = fn; };
export const usuarioAtual = () => me;
const emit = () => listeners.forEach((f) => f(state));

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const agora = () => new Date().toISOString();
const limpo = (o) => JSON.parse(JSON.stringify(o)); // remove undefined (Firestore não aceita)

/** Escreve sem travar a tela: o listener local atualiza na hora; erros viram aviso. */
function escrever(promise) {
  promise.catch((err) => { console.error(err); errorHandler(err); });
  return Promise.race([promise, new Promise((r) => setTimeout(r, 1200))]);
}

// ---------- Inicialização e login ----------
export async function iniciar(onUser) {
  if (DEMO_MODE) {
    const { localBackend } = await import('./demo.js');
    backend = localBackend();
    me = sessionStorage.getItem('cofre-user');
    onUser(me);
    return;
  }
  fb = await import('./firebase.js');
  backend = fb.backend;
  fb.onAuth((email) => {
    const pessoa = Object.values(PEOPLE).find((p) => p.email && email && p.email.toLowerCase() === email.toLowerCase());
    if (email && !pessoa) {
      fb.logout();
      onUser(null, 'Esta conta não faz parte do cofre. Use o e-mail do Wrancler ou da Jenifer.');
      return;
    }
    me = pessoa ? pessoa.id : null;
    onUser(me);
  });
}

export async function entrar(credencial, senha) {
  if (DEMO_MODE) {
    me = credencial;
    sessionStorage.setItem('cofre-user', me);
    return me;
  }
  await fb.login(credencial, senha);
  return null; // onAuth cuida do resto
}

export async function sair() {
  if (DEMO_MODE) { sessionStorage.removeItem('cofre-user'); me = null; location.reload(); return; }
  await fb.logout();
  location.reload();
}

export const resetSenha = (email) => fb.resetSenha(email);
export const resetarDemo = () => backend.reset?.();

let inscrito = false;
export function assinar() {
  if (inscrito) return;
  inscrito = true;
  const pronto = new Set();
  const marcar = (c) => { pronto.add(c); state.ready = pronto.size >= 4; emit(); };
  const erro = (err) => { console.error(err); errorHandler(err); };
  backend.subscribe('entries', (docs) => {
    state.entries = docs.sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || '').localeCompare(a.criadoEm || ''));
    marcar('entries');
  }, erro);
  backend.subscribe('goals', (docs) => {
    state.goals = docs.sort((a, b) => (a.criadoEm || '').localeCompare(b.criadoEm || ''));
    marcar('goals');
  }, erro);
  backend.subscribe('plans', (docs) => {
    state.plans = Object.fromEntries(docs.map((d) => [d.id, d]));
    marcar('plans');
  }, erro);
  backend.subscribe('settings', (docs) => {
    const main = docs.find((d) => d.id === 'main');
    state.settings = { ...defaultSettings(), ...(main || {}) };
    marcar('settings');
  }, erro);
  backend.subscribe('audit', (docs) => {
    state.audit = docs.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 300);
    emit();
  }, erro);
}

// ---------- Registro de alterações ----------
const resumoEntry = (e) => `${e.tipo === 'entrada' ? 'Entrada' : 'Saída'} ${brl(e.valor)} · ${catLabel(e.tipo, e.categoria)} · ${fmtDate(e.data)}${e.descricao ? ' · ' + e.descricao : ''}`;
const camposEntry = (e) => e && { valor: e.valor, data: e.data, categoria: e.categoria, pessoa: e.pessoa ?? null, descricao: e.descricao ?? '' };

function log(acao, alvo, alvoId, resumo, antes = null, depois = null) {
  const id = uid();
  return escrever(backend.set('audit', id, limpo({ ts: agora(), por: me, acao, alvo, alvoId, resumo, antes, depois })));
}

// ---------- Lançamentos ----------
export async function salvarLancamento(dados, id = null) {
  const semId = { ...dados }; delete semId.id;
  if (id) {
    const antes = state.entries.find((e) => e.id === id);
    const doc = limpo({ ...antes, ...semId, editadoPor: me, editadoEm: agora() });
    delete doc.id;
    await escrever(backend.set('entries', id, doc));
    log('editou', 'lançamento', id, resumoEntry(doc), camposEntry(antes), camposEntry(doc));
    return id;
  }
  const nid = uid();
  const doc = limpo({ ...semId, criadoPor: me, criadoEm: agora(), excluido: false });
  await escrever(backend.set('entries', nid, doc));
  log('criou', 'lançamento', nid, resumoEntry(doc), null, camposEntry(doc));
  return nid;
}

export async function excluirLancamento(id) {
  const e = state.entries.find((x) => x.id === id);
  const doc = { ...e, excluido: true, excluidoPor: me, excluidoEm: agora() }; delete doc.id;
  await escrever(backend.set('entries', id, limpo(doc)));
  log('moveu para a lixeira', 'lançamento', id, resumoEntry(e));
}

export async function restaurarLancamento(id) {
  const e = state.entries.find((x) => x.id === id);
  const doc = { ...e, excluido: false, restauradoPor: me, restauradoEm: agora() };
  delete doc.id; delete doc.excluidoPor; delete doc.excluidoEm;
  await escrever(backend.set('entries', id, limpo(doc)));
  log('restaurou', 'lançamento', id, resumoEntry(e));
}

export async function apagarDefinitivo(id) {
  const e = state.entries.find((x) => x.id === id);
  if (!e?.excluido) throw new Error('Só é possível apagar definitivamente itens da lixeira.');
  await escrever(backend.remove('entries', id));
  log('apagou definitivamente', 'lançamento', id, resumoEntry(e), camposEntry(e), null);
}

// ---------- Metas ----------
export async function salvarMeta(dados, id = null) {
  const semId = { ...dados }; delete semId.id;
  if (id) {
    const antes = state.goals.find((g) => g.id === id);
    const doc = limpo({ ...antes, ...semId, editadoPor: me, editadoEm: agora() }); delete doc.id;
    await escrever(backend.set('goals', id, doc));
    log('editou', 'meta', id, `${doc.nome} · objetivo ${brl(doc.valorObjetivo)}`,
      { valorObjetivo: antes.valorObjetivo, prazo: antes.prazo ?? null, status: antes.status },
      { valorObjetivo: doc.valorObjetivo, prazo: doc.prazo ?? null, status: doc.status });
    return id;
  }
  const nid = uid();
  const doc = limpo({ status: 'ativa', ...semId, criadoPor: me, criadoEm: agora(), excluido: false });
  await escrever(backend.set('goals', nid, doc));
  log('criou', 'meta', nid, `${doc.nome} · objetivo ${brl(doc.valorObjetivo)}`);
  return nid;
}

export async function excluirMeta(id, excluir = true) {
  const g = state.goals.find((x) => x.id === id);
  const doc = { ...g, excluido: excluir, editadoPor: me, editadoEm: agora() }; delete doc.id;
  await escrever(backend.set('goals', id, limpo(doc)));
  log(excluir ? 'moveu para a lixeira' : 'restaurou', 'meta', id, g.nome);
}

// ---------- Plano mensal e configurações ----------
export async function salvarPlano(mes, plano) {
  const antes = state.plans[mes];
  await escrever(backend.set('plans', mes, limpo({ wrancler: plano.wrancler, jenifer: plano.jenifer, por: me, em: agora() })));
  log('definiu o planejado', 'mês', mes, `${mes}: Wrancler ${brl(plano.wrancler)} · Jenifer ${brl(plano.jenifer)}`,
    antes ? { wrancler: antes.wrancler, jenifer: antes.jenifer } : null, plano);
}

export async function salvarConfig(parcial, descricao) {
  const doc = { ...state.settings, ...parcial, editadoPor: me, editadoEm: agora() };
  await escrever(backend.set('settings', 'main', limpo(doc)));
  log('alterou configurações', 'configurações', 'main', descricao || 'Configurações atualizadas');
}
