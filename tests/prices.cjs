const {
  test
} = require("node:test"), assert = require("node:assert/strict");
global.Watch = {
  symbols: ["NVDA"]
};
const Prices = require("../web/prices.js");

const realFetch = global.fetch;
const enc = () => new TextEncoder();
const streamOf = (chunks) => new ReadableStream({
  start(c) {
    for (const x of chunks) c.enqueue(enc().encode(x));
    c.close();
  }
});
let calls, resolver, origFetch;
test.beforeEach(() => {
  calls = [];
  resolver = null;
  origFetch = global.fetch;
});
test.afterEach(() => {
  global.fetch = origFetch;
});

function fakeFetch(handler) {
  global.fetch = (url, opts) => {
    calls.push({
      url,
      opts
    });
    return handler(url, opts);
  };
}

function ok(chunks) {
  return Promise.resolve(new Response(streamOf(chunks), {
    status: 200
  }));
}

test("read resolves string; allowlist only; no credentials", async () => {
  global.Watch.symbols = ["NVDA"];
  fakeFetch(() => ok(["hel", "lo", " \u20ac"]));
  const r = await Prices.read("NVDA");
  assert.equal(typeof r, "string");
  assert.equal(r, "hello \u20ac");
  assert.equal(calls.length, 1);
  const {
    url,
    opts
  } = calls[0];
  assert.ok(String(url).includes("NVDA"));
  assert.ok(!/password|token|auth/i.test(String(url)));
  const h = (opts && opts.headers) || {};
  for (const k of Object.keys(h)) assert.ok(!/authorization|cookie|credential/i.test(k));
  assert.ok(opts == null || opts.credentials === undefined || opts.credentials === "omit");
});

test("multi-chunk UTF-8 roundtrip across split code points", async () => {
  const bytes = enc().encode("🎉x😀y");
  const chunks = [bytes.slice(0, 2), bytes.slice(2, 4), bytes.slice(4)];
  global.fetch = () => Promise.resolve(new Response(new ReadableStream({
    start(c) {
      for (const b of chunks) c.enqueue(b);
      c.close();
    }
  }), {
    status: 200
  }));
  const r = await Prices.read("NVDA");
  assert.equal(r, "🎉x😀y");
});

test("unknown symbol rejects without fetch", async () => {
  global.Watch.symbols = ["NVDA"];
  fakeFetch(() => {
    throw new Error("should not fetch");
  });
  await assert.rejects(() => Prices.read("EVIL"));
  assert.equal(calls.length, 0);
});

test("redirect rejected", async () => {
  fakeFetch(() => Promise.resolve(new Response("", {
    status: 302,
    headers: {
      location: "https://evil.example/"
    }
  })));
  await assert.rejects(() => Prices.read("NVDA"));
});

test("parent cancellation rejects read", async () => {
  const ac = new AbortController();
  let captured;
  fakeFetch((u, o) => {
    captured = o && o.signal;
    return new Promise((res, rej) => {
      o.signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
    });
  });
  const p = Prices.read("NVDA", ac.signal);
  queueMicrotask(() => ac.abort());
  await assert.rejects(() => p);
});

test("batch job awaited per symbol, notify values/null, max 3 concurrent", async () => {
  global.Watch.symbols = ["A", "B", "C", "D", "E", "F", "G"];
  let active = 0,
    max = 0,
    order = [];
  const gates = {};
  const job = async (s) => {
    active++;
    max = Math.max(max, active);
    order.push(s);
    await new Promise(r => {
      gates[s] = r;
    });
    active--;
    if (s === "D") throw new Error("boom");
    return "v" + s;
  };
  const notes = [];
  const p = Prices.batch(["A", "B", "C", "D", "E", "F"], undefined, (s) => job(s), (s, v) => notes.push([s,
    v]));

  await new Promise(r => setTimeout(r, 0));
  assert.ok(max <= 3, "concurrency exceeded 3: " + max);
  // release sequentially until done
  const release = async s => {
    await new Promise(r => setImmediate(r));
    assert.ok(gates[s]);
    gates[s]();
  };
  for (const s of ["A", "B", "C", "D", "E", "F"]) {
    await release(s);
  }
  await p;
  assert.ok(max <= 3);
  assert.equal(notes.length, 6);
  const map = new Map(notes);
  for (const s of ["A", "B", "C", "E", "F"]) assert.equal(map.get(s), "v" + s);
  assert.equal(map.get("D"), null);
});

test("batch parent cancellation suppresses late callbacks", async () => {
  global.Watch.symbols = ["A", "B", "C"];
  const ac = new AbortController();
  let gates = {};
  const notes = [];
  const job = async (s) => {
    await new Promise(r => {
      gates[s] = r;
    });
    return "v" + s;
  };
  const p = Prices.batch(["A", "B", "C"], ac.signal, (s) => job(s), (s, v) => notes.push([s, v]));
  await new Promise(r => setTimeout(r, 0));
  ac.abort();

  for (const s of ["A", "B", "C"]) {
    if (gates[s]) gates[s]();
  }
  await p;
  assert.equal(notes.length, 0);
});
