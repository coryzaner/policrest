import { esc } from "./ui.js";

// Hand-rolled SVG charts. Colors come from CSS custom properties so light/dark
// themes each use their own validated steps. Any element with data-tip gets a
// hover tooltip (wired once in app.js).
//
// Color semantics are the same on every page: green = healthy, amber = needs attention,
// red = critical/bad. Readiness percentages map to those tones by threshold.
export const readinessTone = (pct) => (pct >= 80 ? "good" : pct >= 50 ? "warn" : "bad");

/** Single-value ring (a hero number, not a comparison). */
export function ring(pct, { size = 132, stroke = 12, label = "", sub = "", unit = "%", tone = unit === "%" ? readinessTone(pct) : "" } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - pct / 100);
  return `<div class="ring${tone ? ` tone-${tone}` : ""}" data-tip="${esc(label)}: ${pct}${unit}">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(label)} ${pct}${unit ? " percent" : ""}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-track" stroke-width="${stroke}" fill="none"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-value" stroke-width="${stroke}" fill="none"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>
    <div class="ring-label"><strong>${pct}${unit}</strong>${sub ? `<span>${esc(sub)}</span>` : ""}</div>
  </div>`;
}

/** Area/line trend with crosshair + tooltip. points: [{label, value}] */
export function trend(points, { height = 210, suffix = "%", name = "Readiness" } = {}) {
  const W = 560, H = height, pad = { l: 34, r: 12, t: 12, b: 26 };
  const max = 100, min = 0;
  const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, points.length - 1);
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const area = `${line}L${x(points.length - 1).toFixed(1)},${y(min)}L${x(0).toFixed(1)},${y(min)}Z`;
  const grid = [0, 25, 50, 75, 100].map((v) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pad.l - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${v}</text>`).join("");
  const labels = points.map((p, i) => `<text x="${x(i)}" y="${H - 6}" class="axis" text-anchor="middle">${esc(p.label)}</text>`).join("");
  const last = points.at(-1);
  // Wide invisible hit columns, one per point.
  const colW = (W - pad.l - pad.r) / Math.max(1, points.length - 1);
  const hits = points.map((p, i) => `<g class="hit" data-tip="${esc(p.label)} · ${esc(name)} ${p.value}${suffix}">
      <rect x="${x(i) - colW / 2}" y="${pad.t}" width="${colW}" height="${H - pad.t - pad.b}" fill="transparent"/>
      <line x1="${x(i)}" x2="${x(i)}" y1="${pad.t}" y2="${y(min)}" class="crosshair"/>
      <circle cx="${x(i)}" cy="${y(p.value)}" r="5" class="dot"/></g>`).join("");
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(name)} trend, latest ${last.value}${suffix}">
    <defs><linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="stop-a"/><stop offset="1" class="stop-b"/></linearGradient></defs>
    ${grid}${labels}
    <path d="${area}" class="area"/><path d="${line}" class="line" fill="none" pathLength="1"/>
    <circle cx="${x(points.length - 1)}" cy="${y(last.value)}" r="4.5" class="dot-last"/>
    <text x="${x(points.length - 1) - 8}" y="${y(last.value) - 10}" class="value-label" text-anchor="end">${last.value}${suffix}</text>
    ${hits}
  </svg>`;
}

/** Part-to-whole stacked bar with legend. segments: [{label, value, tone}] */
export function stack(segments, { name = "" } = {}) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  return `<div class="stack" role="img" aria-label="${esc(name)}">${segments.filter((s) => s.value).map((s) =>
      `<span class="seg ${s.tone}" data-w="${(s.value / total) * 100}" data-tip="${esc(s.label)}: ${s.value} (${Math.round((s.value / total) * 100)}%)"></span>`).join("")}</div>
    <div class="legend">${segments.map((s) => `<span><i class="sw ${s.tone}"></i>${esc(s.label)} <b>${s.value}</b></span>`).join("")}</div>`;
}

/** 5x5 likelihood × impact grid; cells are clickable via data-cell="l,i". */
export function heatmap(risks, { selected = "" } = {}) {
  const level = (n) => (n >= 15 ? 4 : n >= 10 ? 3 : n >= 5 ? 2 : 1);
  const sev = (n) => ["", "Low", "Moderate", "High", "Critical"][level(n)];
  let html = `<div class="heat" role="grid" aria-label="Risk heatmap">`;
  for (let l = 5; l >= 1; l--) {
    html += `<div class="heat-axis">${l}</div>`;
    for (let i = 1; i <= 5; i++) {
      const here = risks.filter((r) => r.likelihood === l && r.impact === i);
      const key = `${l},${i}`;
      html += `<button type="button" class="heat-cell h${level(l * i)}${selected === key ? " sel" : ""}" data-cell="${key}"
        data-tip="${sev(l * i)} · score ${l * i} (likelihood ${l} × impact ${i})${here.length ? ` · ${here.map((r) => `${esc(r.id)} ${esc(r.title)}`).join("; ")}` : " · no risks"}"
        aria-label="${sev(l * i)} score ${l * i}, ${here.length} risk${here.length === 1 ? "" : "s"}">${here.length ? `<span>${here.length}</span>` : ""}</button>`;
    }
  }
  html += `<div></div>${[1, 2, 3, 4, 5].map((i) => `<div class="heat-axis">${i}</div>`).join("")}</div>
    <div class="heat-caption"><span>↑ Likelihood</span><span>Impact →</span></div>`;
  return html;
}

/** Horizontal bars for comparing a few magnitudes. rows: [{label, value, sub}] */
export function bars(rows, { suffix = "%", max = 100 } = {}) {
  return `<div class="hbars">${rows.map((r) => `<div class="hbar" data-tip="${esc(r.label)}: ${r.value}${suffix}">
      <span class="hbar-label">${esc(r.label)}</span>
      <span class="hbar-track"><span class="hbar-fill ${r.tone ?? (suffix === "%" ? readinessTone(r.value) : "")}" data-w="${(r.value / max) * 100}"></span></span>
      <span class="hbar-value">${r.value}${suffix}</span></div>`).join("")}</div>`;
}
