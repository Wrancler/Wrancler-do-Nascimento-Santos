// ============================================================
// APP — login, navegação (rotas por hash) e renderização das telas.
// ============================================================
import * as store from './store.js';
import { state } from './store.js';
import { DEMO_MODE, PEOPLE } from './config.js';
import { $, $$, esc, toast, preservarFoco } from './ui.js';
import { destruirGraficos } from './charts.js';
import { abrirLancamento, abrirMeta, excluirComConfirmacao } from './forms.js';

import * as dashboard from './views/dashboard.js';
import * as lancamentos from './views/lancamentos.js';
import * as contribuicoes from './views/contribuicoes.js';
import * as despesas from './views/despesas.js';
import * as metas from './views/metas.js';
import * as simulador from './views/simulador.js';
import * as relatorios from './views/relatorios.js';
import * as analises from './views/analises.js';
import * as historico from './views/historico.js';
import * as configuracoes from './views/configuracoes.js';

const I = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ROTAS = [
  { id: 'dashboard', nome: 'Início', view: dashboard, icon: I('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>') },
  { id: 'lancamentos', nome: 'Lançamentos', view: lancamentos, icon: I('<path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/>') },
  { id: 'contribuicoes', nome: 'Contribuições', view: contribuicoes, icon: I('<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5"/>') },
  { id: 'despesas', nome: 'Despesas', view: despesas, icon: I('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>') },
  { id: 'metas', nome: 'Metas', view: metas, icon: I('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.5"/>') },
  { id: 'simulador', nome: 'Simulador', view: simulador, icon: I('<path d="M4 19l5-6 4 3 7-9"/><path d="M15 7h5v5"/>') },
  { id: 'relatorios', nome: 'Relatórios', view: relatorios, icon: I('<path d="M6 3h9l4 4v14H6z"/><path d="M9 13h6M9 17h6M9 9h3"/>') },
  { id: 'analises', nome: 'Análises', view: analises, icon: I('<path d="M12 3a6 6 0 0 0-3.5 10.9V17h7v-3.1A6 6 0 0 0 12 3z"/><path d="M9.5 21h5"/>') },
  { id: 'historico', nome: 'Histórico', view: historico, icon: I('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>') },
  { id: 'configuracoes', nome: 'Configurações', view: configuracoes, icon: I('<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4.9a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.5a7 7 0 0 0-2 1.2l-2.4-.9-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-.9a7 7 0 0 0 2 1.2L10 21h4l.5-2.5a7 7 0 0 0 2-1.2l2.4.9 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>') },
];
const MOBILE = ['dashboard', 'lancamentos', 'metas', 'historico'];

const rotaAtual = () => ROTAS.find((r) => r.id === location.hash.replace('#/', '')) || ROTAS[0];
let agendado = false;

const ctx = {
  state,
  get me() { return store.usuarioAtual(); },
  go: (id) => { location.hash = '#/' + id; },
  abrirLancamento,
  rerender: () => render(),
};

function render() {
  const rota = rotaAtual();
  $$('[data-rota]').forEach((a) => a.setAttribute('aria-current', a.dataset.rota === rota.id ? 'page' : 'false'));
  document.title = `${rota.nome} · Nosso Cofre`;
  const root = $('#view');
  if (!state.ready) { root.innerHTML = '<div class="carregando" aria-busy="true"><span></span>Carregando o cofre…</div>'; return; }
  preservarFoco(() => {
    destruirGraficos();
    rota.view.render(root, ctx);
  });
}
function agendarRender() {
  if (agendado) return;
  agendado = true;
  requestAnimationFrame(() => { agendado = false; render(); });
}

function montarShell() {
  const link = (r) => `<a href="#/${r.id}" data-rota="${r.id}">${r.icon}<span>${r.nome}</span></a>`;
  $('#nav-lateral').innerHTML = ROTAS.map(link).join('');
  $('#nav-inferior').innerHTML = `
    ${ROTAS.filter((r) => MOBILE.includes(r.id)).slice(0, 2).map(link).join('')}
    <button class="fab" data-acao="novo-lancamento" aria-label="Novo lançamento">+</button>
    ${ROTAS.filter((r) => MOBILE.includes(r.id)).slice(2).map(link).join('')}
    <button data-acao="menu" aria-label="Mais opções">${I('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>')}<span>Mais</span></button>`;
  $('#usuario').innerHTML = `<span class="avatar avatar-${store.usuarioAtual()}">${esc(PEOPLE[store.usuarioAtual()].nome[0])}</span><span>${esc(PEOPLE[store.usuarioAtual()].nome)}</span>`;
  $('#login').hidden = true;
  $('#app').hidden = false;
  if (DEMO_MODE) $('#demo-aviso').hidden = false;
}

function abrirMenu() {
  const sheet = document.createElement('div');
  sheet.className = 'sheet-wrap';
  sheet.innerHTML = `<nav class="sheet" aria-label="Todas as áreas">${ROTAS.map((r) => `<a href="#/${r.id}">${r.icon}<span>${r.nome}</span></a>`).join('')}</nav>`;
  sheet.addEventListener('click', () => sheet.remove());
  document.body.appendChild(sheet);
}

// Ações globais (botões em qualquer tela)
document.addEventListener('click', (ev) => {
  const alvo = ev.target.closest('[data-acao],[data-editar],[data-excluir]');
  if (!alvo) return;
  if (alvo.dataset.editar) {
    const e = state.entries.find((x) => x.id === alvo.dataset.editar);
    if (e) abrirLancamento({ entry: e });
  } else if (alvo.dataset.excluir) {
    const e = state.entries.find((x) => x.id === alvo.dataset.excluir);
    if (e) excluirComConfirmacao(e);
  } else if (alvo.dataset.acao === 'novo-lancamento') {
    let preset = {};
    try { preset = JSON.parse(alvo.dataset.preset || '{}'); } catch { /* sem preset */ }
    abrirLancamento({ preset });
  } else if (alvo.dataset.acao === 'nova-meta') abrirMeta();
  else if (alvo.dataset.acao === 'menu') abrirMenu();
});

// ---------- Login ----------
function telaLogin(erro = '') {
  $('#app').hidden = true;
  const box = $('#login');
  box.hidden = false;
  box.querySelector('.login-corpo').innerHTML = DEMO_MODE
    ? `<p class="sub">Modo demonstração: escolha quem está usando. Os dados de exemplo ficam só neste navegador.</p>
       <div class="login-pessoas">
         <button class="btn pessoa-btn w" data-entrar="wrancler"><span class="avatar avatar-wrancler">W</span>Entrar como Wrancler</button>
         <button class="btn pessoa-btn j" data-entrar="jenifer"><span class="avatar avatar-jenifer">J</span>Entrar como Jenifer</button>
       </div>`
    : `<form class="form" id="login-form">
         <label class="campo"><span>E-mail</span><input name="email" type="email" autocomplete="username" required></label>
         <label class="campo"><span>Senha</span><input name="senha" type="password" autocomplete="current-password" required></label>
         <p class="erro" role="alert">${esc(erro)}</p>
         <button class="btn primary largo" type="submit">Entrar</button>
       </form>`;
  box.querySelectorAll('[data-entrar]').forEach((b) => { b.onclick = async () => { await store.entrar(b.dataset.entrar); entrarNoApp(); }; });
  const form = box.querySelector('#login-form');
  form?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector('button');
    btn.disabled = true;
    try { await store.entrar(form.email.value.trim(), form.senha.value); }
    catch { form.querySelector('.erro').textContent = 'E-mail ou senha incorretos.'; btn.disabled = false; }
  });
}

function entrarNoApp() {
  montarShell();
  store.assinar();
  render();
}

store.onChange(agendarRender);
store.onError((err) => toast(err?.code === 'permission-denied'
  ? 'Sem permissão para esta ação. Confira os e-mails nas regras do Firestore.'
  : 'Não foi possível sincronizar. Verifique a conexão.', 'erro'));
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

store.iniciar((pessoa, erro) => {
  if (pessoa) entrarNoApp();
  else telaLogin(erro);
});
