// Dinheiro é SEMPRE guardado em centavos (inteiro). Nada de float no banco.
// Datas são guardadas como 'AAAA-MM-DD' e meses como 'AAAA-MM'.

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const pad = (n) => String(n).padStart(2, '0');

/** Converte "1.500,50", "1500,5", "1500.50" ou número em centavos (inteiro). */
export function toCents(v) {
  if (typeof v === 'number') return Math.round(v * 100);
  let s = String(v ?? '').trim().replace(/[R$\s]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl = (c) => fmtBRL.format((c || 0) / 100);
export const centsToInput = (c) => ((c || 0) / 100).toFixed(2).replace('.', ',');

export function brlCompact(c) {
  const v = (c || 0) / 100;
  if (Math.abs(v) >= 1000) return 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
  return 'R$ ' + Math.round(v).toLocaleString('pt-BR');
}

export const pct = (v, d = 0) =>
  new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: d }).format(Number.isFinite(v) ? v : 0);

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const monthKey = (iso) => String(iso).slice(0, 7);
export const currentMonth = () => monthKey(todayISO());

export function addMonths(key, n) {
  let [y, m] = key.split('-').map(Number);
  m += n;
  y += Math.floor((m - 1) / 12);
  m = (((m - 1) % 12) + 12) % 12 + 1;
  return `${y}-${pad(m)}`;
}
export function monthsBetween(a, b) {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}
export function monthLabel(key, short = false) {
  const [y, m] = key.split('-');
  const nome = MESES[Number(m) - 1];
  return short ? `${nome.slice(0, 3)}/${y.slice(2)}` : `${nome}/${y}`;
}
export const monthName = (key) => MESES[Number(key.split('-')[1]) - 1].toLowerCase();
export const fmtDate = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
export function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
export function daysInMonth(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** Divide um total em centavos por pesos, sem perder nem criar centavos (maior resto). */
export function alocar(total, pesos) {
  const soma = pesos.reduce((a, b) => a + b, 0) || 1;
  const bruto = pesos.map((p) => (total * p) / soma);
  const base = bruto.map(Math.floor);
  let resto = total - base.reduce((a, b) => a + b, 0);
  bruto.map((r, i) => [r - base[i], i]).sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => { if (resto > 0) { base[i]++; resto--; } });
  return base;
}
