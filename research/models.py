"""Fixed model specifications. Column order is V, V², R, |R|, D."""

import numpy as np
from sklearn.ensemble import (
    ExtraTreesRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import (
    ElasticNet,
    GammaRegressor,
    HuberRegressor,
    LinearRegression,
    Ridge,
)
from sklearn.neural_network import MLPRegressor
from sklearn.svm import LinearSVR
from sklearn.tree import DecisionTreeRegressor

SEED = 20231227
MODELS = (
    "OLS",
    "Ridge",
    "ElasticNet",
    "Huber",
    "GammaGLM",
    "LinearSVR",
    "RBF-Ridge",
    "MLP",
    "CART",
    "RandomForest",
    "ExtraTrees",
    "HistGB",
    "LightGBM",
    "XGBoost",
    "CatBoost",
)


def rff_predict(X, y, w, T, seed):
    # Accumulate weighted sufficient statistics in batches. Unpenalized intercept.
    gen = np.random.default_rng(seed)
    freq = gen.normal(0, np.sqrt(0.4), (5, 64))
    phase = gen.uniform(0, 2 * np.pi, 64)

    def phi(x):
        return np.column_stack(
            [np.ones(len(x)), np.sqrt(2 / 64) * np.cos(x @ freq + phase)]
        )

    gram = np.diag(np.r_[0.0, np.ones(64) * (0.001 * w.sum())])
    rhs = np.zeros(65)
    for i in range(0, len(X), 8192):
        ix = slice(i, i + 8192)
        z = phi(X[ix])
        left = z.T * w[ix]
        gram += left @ z
        rhs += left @ y[ix]
    beta = np.linalg.solve(gram, rhs)
    return np.concatenate([phi(T[i : i + 8192]) @ beta for i in range(0, len(T), 8192)])


def model(key, n, seed):
    if key == "OLS":
        return LinearRegression()
    if key == "Ridge":
        return Ridge(alpha=0.005 * n, solver="cholesky")
    if key == "ElasticNet":
        return ElasticNet(alpha=0.005, l1_ratio=0.5, max_iter=3000, tol=1e-7)
    if key == "Huber":
        return HuberRegressor(epsilon=1.35, alpha=0.0001, max_iter=500, tol=1e-7)
    if key == "GammaGLM":
        return GammaRegressor(alpha=0.005, max_iter=500, tol=1e-7)
    if key == "LinearSVR":
        return LinearSVR(
            epsilon=0.05,
            C=1 / (0.002 * n),
            dual=False,
            loss="squared_epsilon_insensitive",
            random_state=seed,
            tol=1e-6,
            max_iter=1500,
            intercept_scaling=10,
        )
    if key == "MLP":
        return MLPRegressor(
            hidden_layer_sizes=(24, 12),
            activation="relu",
            batch_size=2048,
            solver="adam",
            learning_rate_init=0.002,
            random_state=np.random.RandomState(seed),
            alpha=0.001,
            early_stopping=False,
            n_iter_no_change=1000,
        )
    if key == "CART":
        return DecisionTreeRegressor(
            max_depth=7, min_samples_leaf=160, random_state=seed
        )
    if key == "RandomForest":
        return RandomForestRegressor(
            n_estimators=32,
            max_depth=8,
            min_samples_leaf=100,
            max_features=1.0,
            bootstrap=True,
            max_samples=0.35,
            n_jobs=1,
            random_state=seed,
        )
    if key == "ExtraTrees":
        return ExtraTreesRegressor(
            n_estimators=48,
            max_depth=10,
            min_samples_leaf=100,
            max_features=1.0,
            bootstrap=False,
            n_jobs=1,
            random_state=seed,
        )
    if key == "HistGB":
        return HistGradientBoostingRegressor(
            max_iter=96,
            learning_rate=0.05,
            max_leaf_nodes=24,
            min_samples_leaf=160,
            early_stopping=False,
            l2_regularization=1.0,
            random_state=seed,
        )
    if key == "LightGBM":
        from lightgbm import LGBMRegressor

        return LGBMRegressor(
            n_estimators=96,
            num_leaves=24,
            min_child_samples=160,
            learning_rate=0.05,
            verbosity=-1,
            reg_lambda=1.0,
            random_state=seed,
            n_jobs=1,
            force_col_wise=True,
            deterministic=True,
        )
    if key == "XGBoost":
        from xgboost import XGBRegressor

        return XGBRegressor(
            n_estimators=96,
            max_depth=5,
            min_child_weight=160,
            learning_rate=0.05,
            tree_method="hist",
            objective="reg:squarederror",
            reg_lambda=1.0,
            random_state=seed,
            n_jobs=1,
        )
    if key == "CatBoost":
        from catboost import CatBoostRegressor

        return CatBoostRegressor(
            iterations=96,
            depth=5,
            learning_rate=0.05,
            l2_leaf_reg=3.0,
            loss_function="RMSE",
            random_seed=seed,
            bootstrap_type="No",
            random_strength=0,
            verbose=False,
            allow_writing_files=False,
            thread_count=1,
        )
    raise ValueError(key)


def predict(key, X, y, w, T, seed=SEED):
    if key == "RBF-Ridge":
        return rff_predict(X, y, w, T, seed)
    m = model(key, len(X), seed)
    if key == "MLP":
        for epoch in range(30):
            m.partial_fit(X, y, sample_weight=w)
        assert m.t_ == 30 * len(X) and len(m.loss_curve_) == 30
    else:
        m.fit(X, y, sample_weight=w)
    if key == "LightGBM":
        return m.booster_.predict(T, num_threads=1)
    return m.predict(T)
