// Componentes de interface reutilizáveis (HTML em string + helpers).
import { PEOPLE } from './config.js';
import { brl, pct } from './money.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const nomeDe = (id) => PEOPLE[id]?.nome || 'Casal';

export function toast(msg, tipo = 'ok') {
  const root = $('#toast-root');
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  el.setAttribute('role', 'status');
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.classList.add('saindo'), 2600);
  setTimeout(() => el.remove(), 3000);
}

/** Abre um modal. body é HTML; onMount recebe o elemento e a função close. */
export function modal({ titulo, body, onMount, onClose, largo = false }) {
  const root = $('#modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `
    <div class="modal ${largo ? 'largo' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
      <header class="modal-head"><h2>${esc(titulo)}</h2>
        <button class="icon-btn" data-fechar aria-label="Fechar">✕</button></header>
      <div class="modal-body">${body}</div>
    </div>`;
  const anterior = document.activeElement;
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); anterior?.focus?.(); onClose?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  wrap.querySelector('[data-fechar]').onclick = close;
  document.addEventListener('keydown', onKey);
  root.appendChild(wrap);
  onMount?.(wrap.querySelector('.modal'), close);
  setTimeout(() => wrap.querySelector('input,select,textarea,button:not([data-fechar])')?.focus(), 30);
  return { el: wrap, close };
}

export function confirmar(mensagem, { ok = 'Confirmar', perigo = false, titulo = 'Confirmar' } = {}) {
  return new Promise((resolve) => {
    let resposta = false;
    modal({
      titulo,
      body: `<p class="confirm-text">${mensagem}</p>
        <div class="form-actions"><button class="btn ghost" data-nao>Cancelar</button>
        <button class="btn ${perigo ? 'danger' : 'primary'}" data-sim>${esc(ok)}</button></div>`,
      onMount(el, fechar) {
        el.querySelector('[data-nao]').onclick = fechar;
        el.querySelector('[data-sim]').onclick = () => { resposta = true; fechar(); };
      },
      onClose: () => resolve(resposta),
    });
  });
}

/** Assinatura visual: o "fio do casal" — quanto cada um colocou, lado a lado. */
export function fioCasal(valores, { rotulo = true, alto = false } = {}) {
  const total = (valores.wrancler || 0) + (valores.jenifer || 0);
  const w = total ? valores.wrancler / total : 0.5;
  return `
  <div class="fio ${alto ? 'alto' : ''}" role="img" aria-label="Wrancler ${pct(w)}, Jenifer ${pct(1 - w)}">
    ${rotulo ? `<div class="fio-legenda">
      <span class="p-w"><b>Wrancler</b> ${brl(valores.wrancler)} <em>${total ? pct(w) : '—'}</em></span>
      <span class="p-j"><em>${total ? pct(1 - w) : '—'}</em> ${brl(valores.jenifer)} <b>Jenifer</b></span>
    </div>` : ''}
    <div class="fio-barra ${total ? '' : 'vazio'}">
      <span class="fio-w" style="flex:${total ? w : 1}"></span>
      <span class="fio-j" style="flex:${total ? 1 - w : 1}"></span>
    </div>
  </div>`;
}

export function barra(fracao, classe = '') {
  const f = Math.max(0, Math.min(1, fracao || 0));
  return `<div class="barra ${classe}" role="progressbar" aria-valuenow="${Math.round(f * 100)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${(f * 100).toFixed(1)}%"></span></div>`;
}

export const chip = (pessoa) => `<span class="chip chip-${esc(pessoa || 'casal')}">${esc(nomeDe(pessoa))}</span>`;

export function vazio(texto, acaoHtml = '') {
  return `<div class="vazio"><p>${texto}</p>${acaoHtml}</div>`;
}

export const nivelIcone = { ok: '✓', info: 'i', atencao: '!' };
export function itemInsight(i) {
  return `<li class="insight ${i.nivel}"><span class="insight-ico" aria-hidden="true">${nivelIcone[i.nivel] || 'i'}</span>
    <div>${i.titulo ? `<strong>${esc(i.titulo)}</strong>` : ''}<p>${esc(i.texto)}</p></div></li>`;
}

export function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

/** Mantém o foco num campo após re-render (quando o outro usuário salva algo). */
export function preservarFoco(fn) {
  const a = document.activeElement;
  const id = a?.id;
  const pos = a && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
  fn();
  if (id) {
    const novo = document.getElementById(id);
    if (novo && novo !== document.activeElement) {
      novo.focus();
      try { if (pos) novo.setSelectionRange(...pos); } catch { /* campos sem seleção */ }
    }
  }
}

export function baixarArquivo(nome, conteudo, tipo = 'text/csv;charset=utf-8') {
  const blob = new Blob([conteudo], { type: tipo });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
