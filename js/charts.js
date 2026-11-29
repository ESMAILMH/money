/**
 * charts.js — Thin wrapper around the locally bundled Chart.js (assets/vendor/chart.umd.min.js).
 * Handles RTL, theme colours, and instance cleanup between renders.
 */
import { fmt } from './state.js';
import { t, getLocale } from './i18n.js';

const instances = new Map();

function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function available() {
  return typeof window.Chart === 'function';
}

function baseOptions() {
  const text = css('--text-muted');
  const grid = css('--border');
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 350 },
    locale: getLocale(),
    plugins: {
      legend: {
        rtl: true,
        textDirection: 'rtl',
        position: 'bottom',
        labels: { color: text, font: { family: 'Cairo, system-ui, sans-serif', size: 12 }, boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 14 },
      },
      tooltip: {
        rtl: true,
        textDirection: 'rtl',
        titleFont: { family: 'Cairo, system-ui, sans-serif' },
        bodyFont: { family: 'Cairo, system-ui, sans-serif' },
        callbacks: {},
      },
    },
    _grid: grid,
    _text: text,
  };
}

export function destroyChart(id) {
  const c = instances.get(id);
  if (c) {
    c.destroy();
    instances.delete(id);
  }
}

/** Destroys charts whose canvas is no longer in the document (old views). */
export function destroyDetached() {
  for (const [id, c] of [...instances.entries()]) {
    if (!c.canvas || !c.canvas.isConnected) destroyChart(id);
  }
}

export function destroyAll() {
  for (const id of [...instances.keys()]) destroyChart(id);
}

function mount(id, canvas, config) {
  destroyChart(id);
  // Views render into a detached element; Chart.js sizes the chart once it is attached.
  if (!available() || !canvas) return null;
  const chart = new window.Chart(canvas.getContext('2d'), config);
  instances.set(id, chart);
  return chart;
}

/** Doughnut chart of { label, value(minor), color }. */
export function doughnut(id, canvas, items) {
  const o = baseOptions();
  o.cutout = '68%';
  o.plugins.legend.display = false;
  o.plugins.tooltip.callbacks.label = (ctx) => ` ${ctx.label}: ${fmt.money(ctx.raw)}`;
  return mount(id, canvas, {
    type: 'doughnut',
    data: {
      labels: items.map((i) => i.label),
      datasets: [{ data: items.map((i) => i.value), backgroundColor: items.map((i) => i.color), borderColor: css('--surface'), borderWidth: 2, hoverOffset: 6 }],
    },
    options: o,
  });
}

function moneyAxis(o) {
  return {
    grid: { color: o._grid },
    border: { display: false },
    ticks: { color: o._text, font: { family: 'Cairo, system-ui, sans-serif', size: 11 }, callback: (v) => fmt.money(v, { showSymbol: false }) },
    beginAtZero: true,
  };
}

/** Grouped bars: income vs expense per month. */
export function monthlyBars(id, canvas, months) {
  const o = baseOptions();
  o.scales = {
    x: { reverse: true, grid: { display: false }, ticks: { color: o._text, font: { family: 'Cairo, system-ui, sans-serif' } } },
    y: { ...moneyAxis(o), position: 'right' },
  };
  o.plugins.tooltip.callbacks.label = (ctx) => ` ${ctx.dataset.label}: ${fmt.money(ctx.raw)}`;
  return mount(id, canvas, {
    type: 'bar',
    data: {
      labels: months.map((m) => fmt.month(m.month, true)),
      datasets: [
        { label: t('chart.income'), data: months.map((m) => m.income), backgroundColor: css('--income'), borderRadius: 6, maxBarThickness: 26 },
        { label: t('chart.expense'), data: months.map((m) => m.expense), backgroundColor: css('--expense'), borderRadius: 6, maxBarThickness: 26 },
      ],
    },
    options: o,
  });
}

/** Cumulative spending line with optional budget reference line. */
export function trendLine(id, canvas, { daily, cumulative, budget = null }) {
  const o = baseOptions();
  o.interaction = { mode: 'index', intersect: false };
  o.scales = {
    x: { reverse: true, grid: { display: false }, ticks: { color: o._text, maxTicksLimit: 10, font: { family: 'Cairo, system-ui, sans-serif', size: 11 } } },
    y: { ...moneyAxis(o), position: 'right' },
  };
  o.plugins.tooltip.callbacks.title = (items) => t('chart.day', { day: fmt.number(Number(items[0].label), 0) });
  o.plugins.tooltip.callbacks.label = (ctx) => ` ${ctx.dataset.label}: ${fmt.money(ctx.raw)}`;
  const labels = daily.map((_, i) => String(i + 1));
  const primary = css('--primary');
  const datasets = [
    { type: 'line', label: t('chart.cumulative'), data: cumulative, borderColor: primary, backgroundColor: css('--primary-soft'), fill: true, tension: 0.3, pointRadius: 0, borderWidth: 2.5 },
    { type: 'bar', label: t('chart.daily'), data: daily, backgroundColor: css('--expense-soft-strong'), borderRadius: 4, maxBarThickness: 12 },
  ];
  if (budget) {
    datasets.push({ type: 'line', label: t('chart.budget'), data: labels.map(() => budget), borderColor: css('--warn'), borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0, fill: false });
  }
  return mount(id, canvas, { type: 'bar', data: { labels, datasets }, options: o });
}

export function chartsAvailable() {
  return available();
}
