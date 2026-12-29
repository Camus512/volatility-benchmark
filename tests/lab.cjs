// Node 18+ with no dependencies.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
global.window = global;
require("../web/engine.js");
require("../web/challenge.js");
require("../web/research.js");
const html = fs.readFileSync(path.join(__dirname, "..", "docs", "lab.html"), "utf8");
const manifest = JSON.parse(html.match(/<script id="manifest" type="application\/json">([^<]+)<\/script>/)[
1]);
const csv = rows => "day,asset,actual,baseline,Candidate\n" + rows.map(r => r.join(",")).join("\n");
const dates = i => new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10);
const candidate = Challenge.example(manifest.recipes);
const scoreChallenge = text => VB.score(Challenge.join(text));

test("CSV parser supports BOM, escaped quotes and CRLF", () => {
  assert.deepEqual(VB.parse('\ufeffday,asset\r\n2024-02-29,"A,""B"""\r\n'), [
    ["day", "asset"],
    ["2024-02-29", 'A,"B"']
  ]);
  for (const s of ['"x', 'x"y', '"closed"open', '""junk']) assert.throws(() => VB.parse(s));
});
test("Invalid dates, missing predictions, duplicate keys and labels are rejected", () => {
  const good = [dates(0), "A", 1, 2, 3];
  for (const v of ["", "x", "-1", "0x2", "NaN", "Infinity", "1e309"]) {
    assert.throws(() => VB.score(csv([
      [dates(0), "A", 2, 1, v]
    ])));
  }
  for (const d of ["0000-01-01", "2025-02-29", "2025-11-31", "2024-02-00", "25-02-02"]) {
    assert.throws(() => VB.score(csv([
      [d, "A", 2, 3, 4]
    ])));
  }
  assert.throws(() => VB.score(csv([good, good])));
  assert.throws(() => VB.score(csv([good, [dates(0), " A ", 1, 2, 3]])));
  assert.throws(() => VB.score(csv([good]).replace("Candidate", "BASELINE")));
  assert.throws(() => VB.score(csv([good]).replace("Candidate", "=SUM(2)")));
  assert.throws(() => VB.score(csv([good]), 0));
  assert.throws(() => VB.score(csv([good]), 20.5));
});
test("Each date receives equal weight, RMSE takes one final square root", () => {
  const rows = [
    [dates(0), "A", 2, 0, 1],
    [dates(0), "B", 4, 0, 3],
    [dates(1), "A", 10, 2, 7]
  ];
  const result = VB.score(csv(rows));
  const [base, cand] = result.models;
  assert.equal(result.observations, 3);
  assert.equal(result.days, 2);
  assert.equal(base.mae, 5.5);
  assert.equal(base.rmse, Math.sqrt(37));
  assert.equal(cand.mae, 2);
  assert.equal(cand.rmse, Math.sqrt(5));
  assert.equal(cand.gain, 3.5);
  assert.ok(Math.abs(cand.pct - 350 / 5.5) < 1e-10);
  assert.equal(cand.ci, null);
  assert.deepEqual(result, VB.score(csv(rows.reverse())));
});
test("Common resamples preserve signs and the two-block cutoff", () => {
  const rows = Array.from({
    length: 40
  }, (_, i) => [dates(i), "A", 2, 3, 2]);
  const result = VB.score(csv(rows));
  assert.deepEqual(result.models[1].ci, [1, 1]);
  assert.equal(VB.score(csv(rows.slice(1))).models[1].ci, null);
  const opposite = rows.map(([d, a, v, b, c]) => [d, a, v, c, b]);
  const reversed = VB.score(csv(opposite));
  assert.deepEqual(reversed.models[1].ci, [-1, -1]);
  assert.equal(reversed.models[1].pct, null);
  assert.deepEqual(VB.score(csv(rows.map(([d, a, v, b]) => [d, a, v, b, b]))).models[1].ci, [0, 0]);
});
test("Pointwise bootstrap agrees with independently enumerated circular draws", () => {
  const input = Array.from({
    length: 73
  }, (_, i) => [dates(i), "A", 0, i % 7, i % 3]);
  let seed = 20231227;
  const draws = Array.from({
    length: 2000
  }, () => {
    let sum = 0,
      used = 0;
    while (used < 73) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const start = Math.floor(73 * seed / 4294967296);
      for (let j = 0; j < 20 && used < 73; j++, used++) {
        const r = input[(start + j) % 73];
        sum += r[3] - r[4];
      }
    }
    return sum / 73;
  }).sort((a, b) => a - b);
  const interval = VB.score(csv(input)).models[1].ci;
  assert.ok(Math.abs(interval[0] - (.025 * draws[49] + .975 * draws[50])) < 1e-10);
  assert.ok(Math.abs(interval[1] - (.975 * draws[1949] + .025 * draws[1950])) < 1e-10);
});
test("Synthetic scoring joins by asset and date, irrespective of order", () => {
  const features = VB.parse(Challenge.features());
  assert.deepEqual(features[0], ["day", "asset", "v5", "v20", "v60"]);
  assert.equal(features.length - 1, 640);
  const result = scoreChallenge(candidate);
  assert.equal(result.days, 160);
  assert.equal(result.observations, 640);
  const [head, ...lines] = candidate.trim().split("\n");
  assert.deepEqual(scoreChallenge([head, ...lines.reverse()].join("\n")), result);
  assert.throws(() => scoreChallenge([head, ...lines.slice(1)].join("\n")));
  assert.throws(() => scoreChallenge([head, lines[1], ...lines.slice(1)].join("\n")));
  assert.throws(() => scoreChallenge(candidate.replace("SYN1", "extra")));
  assert.throws(() => scoreChallenge(candidate.replace("Blend", "actual")));
  const tie = Challenge.example([{
    name: "Same",
    weights: [0, 100, 0]
  }]);
  assert.equal(scoreChallenge(tie).models[1].gain, 0);
});
test("Historical CSV matches pool-date controls, fails closed on tampering", () => {
  const raw = manifest.example,
    run = s => Research.compare(s, manifest);
  const report = run(raw);
  assert.equal(report.models.length, 16);
  assert.equal(report.observations, 1145933);
  assert.equal(report.models[15].mae.toFixed(4), "97.7605");
  assert.throws(() => run(raw.replaceAll("WeightedMeanY", "OLS")));
  const rows = raw.trim().split("\n");
  assert.throws(() => run(rows.slice(0, -1).join("\n")));
  assert.throws(() => run([rows[0], rows[2], ...rows.slice(2)].join("\n")));
  for (const [idx, v] of [
      [0, "2020-01-01"],
      [1, "invalid"],
      [3, 1],
      [4, 22],
      [5, "not_a_number"],
      [6, 0],
      [7, 99999],
      [10, -1]
    ]) {
    const row = rows[1].split(",");
    row[idx] = v;
    assert.throws(() => run([rows[0], row.join(","), ...rows.slice(2)].join("\n")));
  }
});

test('paired wins', () => {
  const fixture = [
    { day: '2024-01-01', asset: 'A', actual: 0, baseline: 10, ModelA: 0 },
    { day: '2024-01-01', asset: 'B', actual: 0, baseline: 0, ModelA: 2 },
    { day: '2024-01-02', asset: 'A', actual: 0, baseline: 0, ModelA: 1 },
    { day: '2024-01-03', asset: 'A', actual: 0, baseline: 0, ModelA: 1 },
    { day: '2024-01-04', asset: 'A', actual: 0, baseline: 2, ModelA: 2 },
  ];
  const result = VB.score(['day,asset,actual,baseline,ModelA', ...fixture.map(row=>Object.values(row).join(','))].join('\n'), 20, 'en');
  const candidate = result.models[1];
  assert.deepEqual(candidate.paired, {
    wins: 1,
    losses: 2,
    ties: 1,
    meanWin: 4,
    meanLoss: 1,
  });
  assert.equal(candidate.gain, 0.5);
});

test('daily comparison retains ties and avoids invented margins',()=>{
  const same=VB.score("day,asset,actual,baseline,ModelA\n2024-01-01,A,1,0,2").models[1];
  assert.deepEqual(same.paired,{wins:0,losses:0,ties:1,meanWin:null,meanLoss:null});
});

test("Historical periods reconcile to the full ranking and ignore file order", () => {
  const report = Research.compare(manifest.example, manifest);
  const [header, ...lines] = manifest.example.trim().split("\n");
  const reversed = Research.compare([header, ...lines.reverse()].join("\n"), manifest);
  assert.equal(report.models.length, 16);
  for (const [i, m] of report.models.entries()) {
    const daily = report.daily(i);
    assert.equal(daily.length, 656);
    assert.equal(daily[0].day, report.start);
    assert.equal(daily.at(-1).day, report.end);
    assert.deepEqual(daily, reversed.daily(i));
    const mean = daily.reduce((s, d) => s + d.gain, 0) / daily.length;
    assert.ok(Math.abs(mean-m.gain) < 1e-8);
    const p = m.paired;
    assert.equal(p.wins + p.ties + p.losses, 656);
    if (m.name === "OLS") assert.equal(p.ties, 656);
  }
  const extra = report.models.findIndex(m=>m.name==="ExtraTrees");
  assert.equal(report.models[extra].paired.wins, 401);
  const {reviewPeriods} = require("../web/periods.js");
  const parts = reviewPeriods(report.daily(extra), 50, 31);
  assert.deepEqual(parts.filter(p=>p.flagged).map(p=>p.losses), [35,36,42]);
  assert.equal(parts.at(-1).flagged, null);
  assert.equal(parts.at(-1).days, 6);
  assert.equal(parts.at(-2).start, "2026-08-25");
});
