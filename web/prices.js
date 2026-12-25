const Prices = (() => {
  const BASE = "https://pubmarks.github.io/datasets/stocks/";
  const MAX = 6 * 1024 * 1024,
    TIMEOUT = 16000,
    CONCURRENCY = 3;
  async function read(symbol, signal) {
    if (!Watch.symbols.includes(symbol)) throw new Error("Invalid symbol");
    if (signal && signal.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort(new DOMException("Timeout", "TimeoutError"));
    }, TIMEOUT);
    const onAbort = () => ctrl.abort(signal.reason ?? new DOMException("Aborted", "AbortError"));
    if (signal) signal.addEventListener("abort", onAbort, {
      once: true
    });
    try {
      const res = await fetch(`${BASE}${symbol}/ohlcv.csv`, {
        method: "GET",
        signal: ctrl.signal,
        referrerPolicy: "no-referrer",
        credentials: "omit",
        redirect: "error",
        cache: "no-cache"
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const len = Number(res.headers.get("content-length"));
      if (Number.isFinite(len) && len > MAX) throw new Error("Response too large");
      if (!res.body) return await res.text();
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const {
          done,
          value
        } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX) {
          try {
            await reader.cancel();
          } catch {}
          throw new Error("Response too large");
        }
        chunks.push(value);
      }
      return new Blob(chunks).text();
    } catch (e) {
      if (timedOut) throw new DOMException("Timeout", "TimeoutError");
      throw e;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
  }

  async function batch(symbols, signal, job, notify) {
    if (!Array.isArray(symbols) || typeof job !== "function" || typeof notify !== "function")
      throw new TypeError("Invalid arguments");
    const work = symbols.slice();
    let index = 0;
    const cancelled = () => !!(signal && signal.aborted);
    async function worker() {
      while (true) {
        if (cancelled()) return;
        const i = index++;
        if (i >= work.length) return;
        const symbol = work[i];
        let result = null;
        try {
          result = await job(symbol, signal);
        } catch {
          result = null;
        }
        if (!cancelled()) notify(symbol, result);
      }
    }
    const n = Math.min(CONCURRENCY, work.length);
    const workers = [];
    for (let k = 0; k < n; k++) workers.push(worker());
    await Promise.all(workers);
  }

  return {
    read,
    batch
  };
})();
if (typeof module !== "undefined") module.exports = Prices;
