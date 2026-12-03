// Gráficos (Chart.js via CDN). Se a biblioteca não carregar, a tela segue funcionando.
import { brl, brlCompact } from './money.js';

const ativos = [];
export function destruirGraficos() { ativos.splice(0).forEach((c) => { try { c.destroy(); } catch { /* ok */ } }); }

export const cor = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

function base(extra = {}) {
  const ink = cor('--muted'), line = cor('--line');
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 450 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: ink, boxWidth: 10, boxHeight: 10, usePointStyle: true, font: { family: "Figtree, system-ui, -apple-system, 'Segoe UI', sans-serif" } } },
      tooltip: { callbacks: { label: (c) => `${c.dataset.label ? c.dataset.label + ': ' : ''}${brl(c.raw)}` } },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: ink, font: { family: "Figtree, system-ui, -apple-system, 'Segoe UI', sans-serif" } }, border: { color: line } },
      y: { grid: { color: line }, border: { display: false }, ticks: { color: ink, font: { family: "Figtree, system-ui, -apple-system, 'Segoe UI', sans-serif" }, callback: (v) => brlCompact(v) } },
    },
    ...extra,
  };
}

export function grafico(canvas, config) {
  if (!canvas) return null;
  if (!window.Chart) {
    canvas.parentElement.innerHTML = '<p class="muted pequeno">Gráfico indisponível sem conexão.</p>';
    return null;
  }
  const opts = config.type === 'doughnut'
    ? { responsive: true, maintainAspectRatio: false, cutout: '64%',
      plugins: { legend: { position: 'right', labels: { color: cor('--muted'), usePointStyle: true, boxWidth: 8, font: { family: "Figtree, system-ui, -apple-system, 'Segoe UI', sans-serif" } } },
        tooltip: { callbacks: { label: (c) => `${c.label}: ${brl(c.raw)}` } } } }
    : base(config.options || {});
  if (config.stacked) { opts.scales.x.stacked = true; opts.scales.y.stacked = true; }
  const c = new window.Chart(canvas, { type: config.type, data: config.data, options: opts });
  ativos.push(c);
  return c;
}
