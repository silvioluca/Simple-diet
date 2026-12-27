// Wrapper Chart.js: legge i colori dal foglio di stile e tiene traccia delle
// istanze così ogni cambio di view può distruggerle senza leak sul canvas.
import { formatDateShort, fmt } from './utils.js';
import { TOLERANCE } from './progress.js';

const instances = new Map();

function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function palette() {
  return {
    kcal: css('--accent'),
    kcalSoft: css('--accent-mid'),
    band: css('--band'),
    protein: css('--protein'),
    carbs: css('--carbs'),
    fat: css('--fat'),
    line: css('--line'),
    surface: css('--surface'),
    ink: css('--text'),
    text: css('--text-faint')
  };
}

function baseOptions(p) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    font: { family: getComputedStyle(document.body).fontFamily, size: 12 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        padding: 12,
        cornerRadius: 8,
        backgroundColor: p.ink,
        displayColors: true,
        usePointStyle: true,
        boxPadding: 6
      }
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: p.line },
        ticks: { color: p.text, maxRotation: 0, autoSkipPadding: 14 }
      },
      y: {
        beginAtZero: true,
        grid: { color: p.line },
        border: { display: false },
        ticks: { color: p.text, precision: 0, maxTicksLimit: 6 }
      }
    }
  };
}

/** Crea (o ricrea) un grafico dentro il canvas con quell'id. */
function mount(canvasId, config) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof window.Chart === 'undefined') return null;
  instances.get(canvasId)?.destroy();
  const chart = new window.Chart(canvas.getContext('2d'), config);
  instances.set(canvasId, chart);
  return chart;
}

export function destroyAllCharts() {
  instances.forEach((c) => c.destroy());
  instances.clear();
}

/** Fascia orizzontale dell'intervallo di riferimento, dietro ai dati. */
const bandPlugin = (from, to, color) => ({
  id: 'band',
  beforeDatasetsDraw({ ctx, chartArea: a, scales: { y } }) {
    const top = y.getPixelForValue(to);
    ctx.save();
    ctx.fillStyle = color;
    ctx.fillRect(a.left, top, a.right - a.left, y.getPixelForValue(from) - top);
    ctx.restore();
  }
});

/** Barre kcal per giorno; piene quelle dentro l'intervallo di riferimento. */
export function kcalHistoryChart(canvasId, days, values, target) {
  const p = palette();
  const lo = target * (1 - TOLERANCE);
  const hi = target * (1 + TOLERANCE);
  const opts = baseOptions(p);
  opts.scales.y.suggestedMax = hi * 1.05;
  opts.plugins.tooltip.callbacks = {
    label: (c) => (c.parsed.y ? `${fmt(c.parsed.y)} kcal` : 'Nessuna registrazione'),
    footer: () => `Intervallo ${fmt(lo)}–${fmt(hi)}`
  };
  return mount(canvasId, {
    type: 'bar',
    data: {
      labels: days.map(formatDateShort),
      datasets: [
        {
          label: 'Calorie',
          data: values,
          backgroundColor: values.map((v) => (v >= lo && v <= hi ? p.kcal : p.kcalSoft)),
          borderRadius: 4,
          maxBarThickness: 24
        }
      ]
    },
    options: opts,
    plugins: target ? [bandPlugin(lo, hi, p.band)] : []
  });
}

/** Grammi di proteine/carboidrati/grassi per giorno, barre impilate. */
export function macroHistoryChart(canvasId, days, series) {
  const p = palette();
  const opts = baseOptions(p);
  opts.scales.x.stacked = true;
  opts.scales.y.stacked = true;
  opts.scales.y.ticks.callback = (v) => `${v} g`;
  opts.plugins.tooltip.callbacks = { label: (c) => ` ${c.dataset.label}: ${fmt(c.parsed.y)} g` };
  const set = (label, key) => ({
    label,
    data: series[key],
    backgroundColor: p[key],
    borderColor: p.surface,
    borderWidth: { top: 2 },
    borderSkipped: false,
    borderRadius: 2,
    maxBarThickness: 24
  });
  return mount(canvasId, {
    type: 'bar',
    data: {
      labels: days.map(formatDateShort),
      datasets: [set('Proteine', 'protein'), set('Carboidrati', 'carbs'), set('Grassi', 'fat')]
    },
    options: opts
  });
}

/** Linee orizzontali delle tappe, con il valore scritto a destra. */
const stepsPlugin = (steps, p) => ({
  id: 'steps',
  beforeDatasetsDraw({ ctx, chartArea: a, scales: { y } }) {
    ctx.save();
    ctx.font = `500 12px ${getComputedStyle(document.body).fontFamily}`;
    ctx.textBaseline = 'middle';
    steps.forEach((s, i) => {
      const last = i === steps.length - 1;
      const py = y.getPixelForValue(s.value);
      ctx.strokeStyle = last || s.date ? p.kcal : p.kcalSoft;
      ctx.lineWidth = last ? 2 : 1;
      ctx.setLineDash(s.date || last ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(a.left, py);
      ctx.lineTo(a.right, py);
      ctx.stroke();
      ctx.fillStyle = last ? p.ink : p.text;
      ctx.fillText(`${fmt(s.value, 1)}`, a.right + 8, py);
    });
    ctx.restore();
  }
});

/**
 * Linea singola (peso, circonferenza…). `points` = [{x: isoDate, y: value}].
 * `steps` = tappe del percorso, disegnate come livelli dietro la linea.
 */
export function trendChart(canvasId, points, { label, unit = '', steps = null } = {}) {
  const p = palette();
  const opts = baseOptions(p);
  opts.scales.y.beginAtZero = false;
  opts.scales.y.grace = '8%';
  opts.scales.y.ticks.precision = undefined;
  opts.scales.y.ticks.callback = (v) => `${fmt(v, Number.isInteger(v) ? 0 : 1)}${unit ? ` ${unit}` : ''}`;
  opts.plugins.tooltip.callbacks = { label: (c) => ` ${label}: ${fmt(c.parsed.y, 1)} ${unit}` };
  if (steps?.length) {
    const levels = steps.map((s) => s.value);
    opts.layout = { padding: { right: 44 } };
    opts.scales.y.suggestedMin = Math.min(...levels);
    opts.scales.y.suggestedMax = Math.max(...levels);
    opts.scales.y.grid.display = false;
  }
  return mount(canvasId, {
    type: 'line',
    data: {
      labels: points.map((pt) => formatDateShort(pt.x)),
      datasets: [
        {
          label,
          data: points.map((pt) => pt.y),
          borderColor: steps?.length ? p.ink : p.kcal,
          borderWidth: 2,
          tension: 0.25,
          // Sempre visibile l'ultimo punto: è "dove sei adesso".
          pointRadius: points.map((_, i) => (i === points.length - 1 ? 5 : points.length > 40 ? 0 : 3)),
          pointBackgroundColor: steps?.length ? p.ink : p.kcal,
          pointBorderColor: p.surface,
          pointBorderWidth: 2,
          pointHoverRadius: 6,
          fill: false,
          spanGaps: true
        }
      ]
    },
    options: opts,
    plugins: steps?.length ? [stepsPlugin(steps, p)] : []
  });
}
