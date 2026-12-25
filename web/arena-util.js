async function githubPages(path) {
  const allowed = ['issues?state=all&sort=created&direction=asc', 'issues/events'];
  if (!allowed.includes(path)) throw new Error('Bad path');
  const base = 'https://api.github.com/repos/Camus512/volatility-benchmark/' + path;
  const seen = new Set(),
    out = [];
  for (let page = 1; page <= 6; page++) {
    const url = base + (path.includes("?") ? "&" : "?") + "per_page=100&page=" + page;
    const res = await fetch(url, {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(17000)
    });
    if (!res.ok) throw Error("GitHub " + res.status);
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length > 100) throw Error("Invalid list");
    for (const row of rows) {
      if (!Number.isSafeInteger(row.id) || seen.has(row.id)) throw Error("Inconsistent page");
      seen.add(row.id);
      out.push(row);
    }
    if (!/rel="next"/.test(res.headers.get("link") || "") && rows.length < 100) return out;
  }
  throw Error("Snapshot required");
}

function spark(xs, threshold) {
  const W = 320,
    H = 84,
    P = {
      t: 10,
      r: 6,
      b: 10,
      l: 6
    };
  const n = xs.length,
    iw = W - P.l - P.r,
    ih = H - P.t - P.b;
  const lo = Math.min(threshold, ...xs),
    hi = Math.max(threshold, ...xs);
  const span = hi - lo || 1;
  const X = i => P.l + (n > 1 ? iw * i / (n - 1) : iw / 2);
  const Y = v => P.t + ih * (1 - (v - lo) / span);
  const pts = xs.map((v, i) => `${X(i).toFixed(2)},${Y(v).toFixed(2)}`).join(' ');
  const base = (H - P.b).toFixed(2);
  const area = `${P.l},${base} ${pts} ${X(n - 1).toFixed(2)},${base}`;
  const g1 = Y(lo + span / 3).toFixed(2),
    g2 = Y(lo + 2 * span / 3).toFixed(2);
  const ty = Y(threshold).toFixed(2),
    lx = X(n - 1),
    ly = Y(xs[n - 1]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet" aria-hidden="true">` +
    `<line x1="${P.l}" x2="${W - P.r}" y1="${g1}" y2="${g1}" stroke="#e6eaf2" stroke-width="1"/>` +
    `<line x1="${P.l}" x2="${W - P.r}" y1="${g2}" y2="${g2}" stroke="#e6eaf2" stroke-width="1"/>` +
    `<polygon points="${area}" fill="#235be8" fill-opacity="0.10"/>` +
    `<polyline points="${pts}" fill="none" stroke="#235be8" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<line x1="${P.l}" x2="${W - P.r}" y1="${ty}" y2="${ty}" stroke="#ff8a1f" stroke-width="1.5" stroke-dasharray="4 3"/>` +
    `<line class="guide" x1="${lx}" x2="${lx}" y1="6" y2="79" stroke="#7496df" stroke-width="1" stroke-dasharray="2 3"/>` +
    `<circle cx="${lx.toFixed(2)}" cy="${ly.toFixed(2)}" r="3.2" fill="#235be8" stroke="#ffffff" stroke-width="1.5"/>` +
    `</svg>`;
}
