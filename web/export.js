// Standalone vector report for the selected comparison. No external resources.
function chartSVG() {
  const escape = value => String(value).replace(/[&<>]/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;"
  } [c]));
  const subtitle = ["pool", "year", "metric"].map(id => byId(id).selectedOptions[0].text).join("   /   ");
  const rows = currentRows;
  const zero = 580,
    halfWidth = 212;
  const scale = Math.max(.001, ...rows.map(row => Math.abs(row.percent)));
  const label = (x, y, value, size = 14, color = "#243656", weight = 400, anchor = "start") =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}">${escape(value)}</text>`;
  const end = (x, y, value, size, color, weight) => label(x, y, value, size, color, weight, "end");
  const parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="862" viewBox="0 0 960 862" font-family="Arial, PingFang SC, Microsoft YaHei, sans-serif">',
    '<rect width="960" height="862" fill="white"/><rect width="960" height="140" fill="#0a1932"/>',
    label(34, 34, "Volatility Benchmark", 16, "#82dbff", 700),
    end(926, 34, subtitle, 15, "#e1edff"),
    label(34, 76, byId("chartTitle").textContent, 26, "white", 700),
    label(34, 111, byId("sample").textContent, 14, "#bed2ed"),
    '<rect y="140" width="960" height="40" fill="#f0f4fa"/>',
    label(34, 165, "#"), label(86, 165, tx("Model", "模型")),
    end(324, 165, byId("metric").value.toUpperCase() + " (bp)"),
    label(zero, 165, tx("← Worse       0       Better →", "← 变差　　0　　改善 →"), 14, "#435379", 500, "middle"),
    end(926, 165, tx("Error reduction", "误差降幅"))
  ];
  rows.forEach((row, i) => {
    const y = 199 + i * 40;
    const color = row.percent < 0 ? "#be4625" : "#1b59d9";
    const size = halfWidth * Math.abs(row.percent) / scale;
    parts.push(`<g data-row="${i+1}">`,
      `<path d="M34 ${y+20}H926" stroke="#e6edf6"/>`,
      label(34, y + 5, String(i + 1).padStart(2, "0"), 14, "#5b6980"),
      label(86, y + 5, row.model, 15, "#162440", 600),
      end(324, y + 5, num(row.value), 15),
      `<rect x="${row.percent<0?zero-size:zero}" y="${y-7}" width="${size}" height="14" rx="2" fill="${color}"/>`,
      `<path d="M${zero} ${y-13}v26" stroke="#93a5bf"/>`,
      end(926, y + 5, signed(row.percent) + "%", 15, color, 600), "</g>");
  });
  parts.push(label(34, 810, byId("context").textContent, 14),
    label(34, 839, "camus512.github.io/volatility-benchmark", 13, "#2052ba"),
    end(926, 839, tx("Historical study · Daily basis points", "历史研究 · 日基点"), 13, "#4a6485"), "</svg>");
  return parts.join("\n");
}
byId("graphic").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([chartSVG()], {
    type: "image/svg+xml;charset=utf-8"
  }));
  link.download = "volatility-" + group.map(k => byId(k).value).join("-") + (state.ols ? "-ols" : "-feature") +
  ".svg";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
