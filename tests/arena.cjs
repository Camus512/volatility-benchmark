"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  round,
  settle,
  parseTitle,
  tickets,
  getOriginal,
  leaderboard,
  consensus,
  brier,
  vol,
  parseRates,
  CURRENCIES
} = require("../web/fx-core.js");

test("Published dates, non-overlapping entry periods and 21 price observations", () => {
  assert.equal(round(1).open, Date.UTC(2026, 11, 25));
  assert.equal(round(1).close, Date.UTC(2027, 0, 4));
  assert.equal(round(1).dates[20], "2027-02-01");
  assert.equal(round(8).dates[20], "2027-03-22");
  for (let i = 1; i <= 8; i++) {
    const item = round(i);
    if (i !== 1) assert.equal(item.open, round(i - 1).close);
    assert.equal(item.dates.length, 21);
    assert.equal(new Set(item.dates).size, 21);
    assert(item.dates.every(x => new Date(x + "T00:00:00Z").getUTCDay() % 6 !== 0));
  }
  assert.throws(() => round(9));
});

test('parseTitle: valid and malformed', () => {
  assert.deepEqual(parseTitle('VBFX1 R01 40 50 60'), {
    r: 1,
    pcts: [40, 50, 60]
  });
  assert.deepEqual(parseTitle('VBFX1 R08 0 100 37'), {
    r: 8,
    pcts: [0, 100, 37]
  });
  for (const bad of [
      'VBFX1 R00 40 50 60', 'VBFX1 R09 40 50 60', 'vbfx1 R01 40 50 60', 'VBFX1 R01 40 50',
      'VBFX1 R01 40 50 101', 'VBFX1 R01 40 50 -1', 'VBFX1 R01 40.5 50 60', 'VBFX1 R1 40 50 60',
      'VBFX1 R01 40 50 60 ', 'VBFX1 R01 40 50 60 extra', 'VBFX1 R01 40 50 60\n', null, undefined, 42,
    ]) assert.equal(parseTitle(bad), null, String(bad));
});


const issue = (number, time, id = 1, title = "VBFX1 R01 40 50 60") => ({
  number,
  created_at: new Date(time).toISOString(),
  user: {
    id,
    type: "User",
    login: "user" + id
  },
  title
});
const {
  open,
  close,
  dates,
  end
} = round(1);
test('First valid ticket per account per round', () => {
  const rows = [
    issue(6, open), issue(2, open), issue(7, open - 1, 2), issue(8, close, 3),
    issue(9, close - 1, 4), issue(10, close, 1, "VBFX1 R02 0 1 2"),
    issue(1, open, 7, "ordinary issue"), {
      ...issue(12, open, 8),
      pull_request: {}
    }, {
      ...issue(13, open, 9),
      user: {
        id: 9,
        type: "Bot",
        login: "bot"
      }
    }, {
      ...issue(14, open, 10),
      user: {
        id: 10,
        type: "User",
        login: "<bad>"
      }
    },
    null
  ];
  assert.deepEqual(tickets(rows).map(x => x.number), [2, 9, 10]);
});
test('Issue title changes are undone before eligibility checks', () => {
  const ren = (id, from, to) => ({
    event: "renamed",
    id,
    issue: {
      number: 1
    },
    rename: {
      from,
      to
    }
  });
  const events = [ren(12, "B", "C"), ren(11, "VBFX1 R01 80 30 0", "B")];
  const orig = issue(1, open, 2, "C");
  assert.deepEqual(tickets(getOriginal([orig], events))[0].pcts, [80, 30, 0]);
  assert.throws(() => getOriginal([{
    ...orig,
    title: 'wrong'
  }], events));
  assert.deepEqual(getOriginal([orig], [{
    event: "transferred",
    issue: {
      number: 1
    }
  }]), []);
  assert.equal(tickets(getOriginal([issue(1, open)], [ren(1, "old issue", "VBFX1 R01 40 50 60")])).length,
    0);
});
test('No votes never means a fake 50%', () => {
  assert.equal(consensus([]), null);
  assert.equal(consensus([20, 40, 90]), 50);
  assert.throws(() => consensus([1, 110]));
  assert.throws(() => brier(1.01, 1));
  assert.ok(Math.abs(brier(.8, 0) - .64) < 1e-12);
});
test("All 63 rates must arrive and the last publication day must end", () => {
  const q = new Map();
  for (const c of CURRENCIES) dates.forEach((d, i) => q.set(c + ":" + d, c === "USD" && i === 20 ? 1.05 :
    1));
  assert.equal(settle(1, q, end - 1), null);
  assert.deepEqual(settle(1, q, end).outcomes, [1, 0, 0]);
  assert.ok(Math.abs(vol([...Array(20).fill(1), 1.05]) - 500 * Math.sqrt(19) / 20) < 1e-10);
  q.set("USD:" + dates[20], 1 + 30 * 20 / (10000 * Math.sqrt(19)));
  assert.equal(settle(1, q, end).outcomes[0], 0);
  q.delete("GBP:" + dates[1]);
  assert.equal(settle(1, q, end), null);
  assert.throws(() => vol([1, 2]));
});
test("Reject duplicates and ambiguous ECB observations", () => {
  const header =
    'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE,OBS_STATUS,details\n';
  const line = 'EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2027-01-04,1.2,A,"x,y"\n';
  assert.equal(parseRates(header + line).get("USD:2027-01-04"), 1.2);
  assert.throws(() => parseRates(header + line + line));
  assert.equal(parseRates(header + line.replace(",1.2,", ",NaN,")).size, 0);
  assert.throws(() => parseRates('<html>error</html>'));
});

test('leaderboard omits accounts with no resolved forecasts', () => {
  const data = [{
    id: 1,
    login: 'a',
    r: 1,
    pcts: [50, 50, 50]
  }]
  assert.deepEqual(leaderboard(data, new Map()), [])
})

test('leaderboard scores missing resolved questions as 50% and sorts by mean brier then coverage', () => {
  const data = [{
    id: 1,
    login: 'a',
    r: 1,
    pcts: [100, 0, 0]
  }, {
    id: 2,
    login: 'b',
    r: 2,
    pcts: [50, 50, 50]
  }, ]
  const settled = new Map([
    [1, {
      outcomes: [1, 0, 0]
    }],
    [2, {
      outcomes: [1, 0, 0]
    }]
  ])
  const board = leaderboard(data, settled)
  const a = board.find(x => x.login === 'a'),
    b = board.find(x => x.login === 'b')
  assert.ok(a.mean_brier < b.mean_brier)
  assert.equal(board[0].login, 'a')
})


test('A login change does not count as a new account', () => {
  const results = new Map([
    [1, {
      outcomes: [1, 0, 0]
    }],
    [2, {
      outcomes: [1, 1, 1]
    }]
  ]);
  const data = [{
    id: 1,
    login: 'old',
    r: 1,
    pcts: [100, 0, 0]
  }, {
    id: 1,
    login: 'new',
    r: 2,
    pcts: [100, 100, 100]
  }];
  assert.equal(leaderboard(data, results).length, 1);
  assert.equal(leaderboard(data, results)[0].mean_brier, 0);
  assert.equal(leaderboard(data.slice(0, 1), results)[0].mean_brier, .125);
});
