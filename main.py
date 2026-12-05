import json
import os
from math import log
from statistics import median


def ols(ys):
    m = len(ys)
    mx = (m - 1) / 2
    sl = sum((i - mx) * y for i, y in enumerate(ys)) * 12 / (m * (m * m - 1)) if m > 1 else 0.0
    return sl, sum(ys) / m + sl * mx


def solve(games):
    est = []
    elig = []
    cand = []
    for g in games:
        dv = g["daily_visits"]
        act = dv[next((i for i, v in enumerate(dv) if v > 0), len(dv)):] or [0]
        n = len(act)
        ys = [log(v or 0.5) for v in act]
        sl, pl = ols(ys)
        spk = 0
        for k in range(1, n):
            pre = sorted(act[:k])[k // 2]
            if act[k] > max(80, 3 * pre) and ys[k] - ys[k - 1] > 1.1:
                if k >= 2 or (act[k] > 3.5 * max(act[0], 1) and act[-1] < 0.5 * act[k]):
                    spk = 1
                    sl, pl = ols(ys[:k])
                    break
        v = g["visits"]
        if not spk and n >= min(10, len(dv)):
            (est if v >= 25000 else elig).append(sl)
        if v < 25000:
            cand.append((g, n, sl, pl, spk, max(act), act[-1]))

    m1 = median(est) if est else 0.0
    m2 = median(elig) if elig else m1
    eb = max(-0.04, min(0.04, 0.5 * (m1 + m2)))
    if not cand or eb < -0.0185:
        return []

    ranked = []
    for g, n, sl, pl, spk, mx, lst in cand:
        v = g["visits"]
        lf = min(log(max(g["favorites"] / max(v, 1), 0.002)), -2.2)
        ls = min(log(max(g["avg_session_min"], 0.5)), 3.22)
        age = g["days_since_release"]
        sig = 0.54
        if not spk and age <= 5 and mx < 1500:
            mu = 4.4 + 0.88 * log(max(lst, 1)) + 1.56 * sl * (n - 1) / 4 + 0.51 * eb + 0.26 * lf + 0.34 * ls - 0.27 * log(max(age, 1))
            sig = 0.91
        elif not spk and n >= 6 and sl > 0.06:
            mu = 3.58 + 1.05 * pl + 0.44 * sl + 0.14 * eb + 0.35 * lf + 0.26 * ls - 1.06 * sl * lf + 1.28 * sl * ls
        else:
            hype = not spk and age <= 5 and mx >= 1500
            mu = 3.46 + 0.99 * pl + 3.25 * sl + 0.91 * eb - 0.52 * hype
        ranked.append(((log(max(100000 - v, 1)) - mu) / sig, g["id"]))

    ranked.sort()
    zc = -1e9 if eb >= 0.012 else -0.25 if eb < -0.0032 else -0.95
    return [gid for nz, gid in ranked[:10] if -nz >= zc] or [ranked[0][1]]


in_dir = os.getenv("MAKEFUN_INPUT_DIR", "/input")
out_dir = os.getenv("MAKEFUN_OUTPUT_DIR", "/output")
os.makedirs(out_dir, exist_ok=True)
for fname in sorted(os.listdir(in_dir)):
    if fname.endswith(".in"):
        with open(f"{in_dir}/{fname}", "rb") as f:
            picks = solve(json.load(f)["games"])
        with open(f"{out_dir}/{fname[:-3]}.out", "w") as f:
            json.dump(picks, f, separators=(",", ":"))
