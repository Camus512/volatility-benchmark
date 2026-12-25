// The mesh is an illustration. Readouts come from the unsmoothed bins.
(() => {
  const canvas = byId("surface"),
    marker = byId("point"),
    control = byId("inspect");
  const series = data.surface;
  const count = series.length,
    layers = series[0][2].length;
  const averages = series.map(([, , row]) => row.reduce((a, b) => a + b, 0) / layers);
  const peak = averages.indexOf(Math.max(...averages));
  control.max = count - 1;
  control.value = peak;
  const width = 740,
    height = 348,
    start = 24,
    span = 510,
    depth = 184;
  const smooth = (a, b, t) => a + (b - a) * t;
  const clamp = (x, max) => Math.max(0, Math.min(max, x));
  // Kernel smoothing rounds off sharp five-day transitions in the perspective view.
  const curves = Array.from({
      length: layers
    }, (_, j) =>
    series.map((_, i) => {
      let sum = 0,
        weight = 0;
      for (let k = -12; k <= 12; k++) {
        const w = Math.exp(-k * k / (15 + 22 * (j / (layers - 1))));
        sum += w * series[clamp(i + k, count - 1)][2][j];
        weight += w;
      }
      return Math.log(sum / weight);
    }));
  const lo = Math.min(...curves.flat()),
    hi = Math.max(...curves.flat());

  function at(x, z) {
    const f = x * (count - 1),
      i = Math.floor(f),
      d = z * (layers - 1),
      j = Math.floor(d);
    const v = row => {
      const a = row[Math.max(0, i - 1)],
        b = row[i],
        c = row[Math.min(count - 1, i + 1)],
        e = row[Math.min(count - 1, i + 2)],
        t = f - i;
      return b + t * .5 * ((c - a) + t * ((2 * a - 5 * b + 4 * c - e) + t * (3 * b - a - 3 * c + e)));
    };
    const value = smooth(v(curves[j]), v(curves[Math.min(j + 1, layers - 1)]), d - j);
    const h = (value - lo) / (hi - lo || 1);
    return [start + span * x + depth * z, 337 - 122 * z - 58 * x - h * (206 - 45 * z), h];
  }

  function drawField() {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = "round";
    const cols = 270,
      rows = 56;
    const points = Array.from({
        length: rows + 1
      }, (_, j) =>
      Array.from({
        length: cols + 1
      }, (_, i) => at(i / cols, j / rows)));
    const line = (a, b) => {
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    };
    // The projected floor and the crest share the same date and model axes.
    ctx.lineWidth = .7;
    ctx.strokeStyle = "#4f8af739";
    for (let i = -60; i <= 720; i += 37) line([i, 340 - i * .114], [i + 410, 54 - i * .114]);
    for (let j = 0; j < 13; j++) line([0, 135 + j * 18], [740, 51 + j * 18]);
    const gradient = ctx.createLinearGradient(0, 30, 0, 320);
    gradient.addColorStop(0, "#9afcff");
    gradient.addColorStop(.27, "#43e3ff");
    gradient.addColorStop(.6, "#368eff");
    gradient.addColorStop(1, "#6153ff");
    const fill = ctx.createLinearGradient(0, 36, 0, 345);
    fill.addColorStop(0, "#0b4e713d");
    fill.addColorStop(.47, "#092f732c");
    fill.addColorStop(1, "#09195615");

    function ridge(points) {
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (const p of points) ctx.lineTo(p[0], p[1]);
    }
    // Fill from rear to front to let the foreground obscure distant ridges.
    for (let j = rows; j >= 0; j--) {
      const path = points[j];
      ctx.globalAlpha = 1;
      ridge(path);
      ctx.lineTo(width + 15, height + 8);
      ctx.lineTo(-20, height + 8);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.globalAlpha = j % 4 === 0 ? .95 : .69;
      ctx.strokeStyle = gradient;
      ctx.lineWidth = j % 4 === 0 ? 1.35 : .92;
      ridge(path);
      ctx.stroke();
      if (j > 0) {
        ctx.strokeStyle = "#74cbff";
        ctx.lineWidth = .55;
        ctx.globalAlpha = .55;
        for (let i = 0; i <= cols; i += 3) line(path[i], points[j - 1][i]);
      }
    }
    // Mark samples along the original model layers.
    ctx.globalAlpha = 1;
    for (let j = 0; j <= rows; j += 4) {
      for (let i = 0; i <= cols; i += 9) {
        const [x, y, h] = points[j][i];
        if (j > 0 && points[j - 1][i + 1]?.[1] < y) continue;
        ctx.fillStyle = h > .54 ? "#b1faff" : "#7acaffbb";
        ctx.beginPath();
        ctx.arc(x, y, (i + j) % 13 === 0 ? 1.8 : .86, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function inspect() {
    const i = Number(control.value);
    const [a, b] = series[i], value = averages[i].toFixed(2) + " bp";
    const [x, y] = at(i / (count - 1), .65);
    const label = a === b ? a : a + " – " + b.slice(a.slice(0, 4) === b.slice(0, 4) ? 5 : 0);
    marker.style.left = (100 * x / width) + "%";
    marker.style.top = (100 * y / height) + "%";
    marker.classList.toggle("flip", x > width * .60);
    marker.querySelector("b").textContent = value;
    marker.querySelector("span").textContent = label;
    control.setAttribute("aria-valuetext", label + ", " + value);
  }
  control.addEventListener("input", inspect);
  control.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse" || e.buttons || control.matches(":focus-visible")) return;
    const bounds = control.getBoundingClientRect();
    const next = clamp(Math.round((count - 1) * (e.clientX - bounds.left) / bounds.width), count - 1);
    if (next === Number(control.value)) return;
    control.value = next;
    inspect();
  });
  drawField();
  inspect();
})();
