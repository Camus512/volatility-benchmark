"""Exercise all 30 model specifications with synthetic inputs only."""

from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pandas as pd
from run import MODELS, SEED, fit


def run_smoke():
    rng = np.random.default_rng(SEED)
    x = rng.normal(size=(4500, 5))
    truth = np.exp(0.15 * x[:, 0] + 0.06 * x[:, 4] + rng.normal(0, 0.09, len(x)))
    with TemporaryDirectory() as d:
        folder = Path(d)
        np.savez(
            folder / "toy_2026.npz",
            X=x[:4000],
            T=x[4000:],
            y=truth[:4000],
            w=np.ones(4000),
            target=100 * truth[4000:],
            naive=np.full(500, 100.0),
            day=np.arange(5),
            n=np.full(5, 100),
        )
        for model in MODELS:
            fit((folder, folder, model, "toy", 2026, SEED))
            r = pd.read_csv(folder / (model + "_toy_2026.csv"))
            assert len(r) == 5 and np.isfinite(r[["full", "ablated"]].values).all()
        print("Synthetic smoke test passed, 15 models × 2 feature sets")


if __name__ == "__main__":
    run_smoke()
