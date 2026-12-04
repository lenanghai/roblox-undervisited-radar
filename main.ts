import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Game = {
  id: string;
  visits: number;
  favorites: number;
  avg_session_min: number;
  days_since_release: number;
  daily_visits: number[];
};

const W_H = [7.243, 0.363];
const W_B = [4.399, 0.878, 1.558, 0.513, 0.258, 0.338, -0.27];
const W_A = [3.583, 1.054, 0.44, 0.133, 0.142, 0.352, 0.26, -1.05, 1.277];
const W_C = [2.966, 1.013, 3.285, 0.918, 0.012, 0.09, 0.048];
const MAX_LF = Math.log(0.11);
const MAX_LS = Math.log(25);

function ols(ys: number[]) {
  const n = ys.length;
  if (n < 2) return { sl: 0, predLast: ys[0] ?? 0 };
  const mx = (n - 1) / 2;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = i - mx;
    num += dx * (ys[i] - my);
    den += dx * dx;
  }
  const sl = num / den;
  return { sl, predLast: my + sl * (n - 1 - mx) };
}

function median(vals: number[]) {
  const s = vals.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

function dot(w: number[], x: number[]) {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i] * x[i];
  return s;
}

function normCdf(x: number) {
  const z = x / Math.SQRT2;
  const az = Math.abs(z);
  const t = 1 / (1 + 0.3275911 * az);
  const poly =
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t);
  const erf = (z < 0 ? -1 : 1) * (1 - poly * Math.exp(-az * az));
  return 0.5 * (1 + erf);
}

function analyze(game: Game) {
  const dv = game.daily_visits ?? [];
  let first = 0;
  while (first < dv.length && dv[first] <= 0) first++;
  const act = first < dv.length ? dv.slice(first) : [0];
  const n = act.length;
  const ys = act.map((v) => Math.log(Math.max(v, 0.5)));
  const { sl, predLast } = ols(ys);

  let spike = false;
  let cleanYs = ys;
  if (n >= 4) {
    for (let k = 2; k < n; k++) {
      const preMed = median(act.slice(0, k));
      if (ys[k] - ys[k - 1] > 1.1 && act[k] / Math.max(preMed, 1) > 3 && act[k] > 80) {
        spike = true;
        cleanYs = ys.slice(0, k);
        break;
      }
    }
    if (
      !spike &&
      ys[1] - ys[0] > 1.4 &&
      act[1] > 3.5 * Math.max(act[0], 1) &&
      act[1] > 100 &&
      act[n - 1] < 0.5 * act[1]
    ) {
      spike = true;
      cleanYs = [ys[0]];
    }
  }

  const clean = ols(cleanYs);
  return { game, act, n, dvLen: dv.length, sl, predLast, spike, cSl: clean.sl, cLast: clean.predLast };
}

function selectOptimalK(ps: number[], maxK: number, extra: number) {
  const ws = new Float64Array(10);
  const cumW = new Float64Array(11);
  for (let i = 0; i < 10; i++) {
    ws[i] = 1 / Math.log2(i + 2);
    cumW[i + 1] = cumW[i] + ws[i];
  }

  const allPs = ps.slice(0, Math.min(40, ps.length));
  const extraP = Math.min(0.95, extra / 4);
  for (let r = 0; r < 4; r++) allPs.push(extraP);

  const pmfs = Array.from({ length: maxK }, (_, i) => {
    const dp = new Float64Array(11);
    dp[0] = 1;
    for (let j = 0; j < allPs.length; j++) {
      if (j === i) continue;
      const q = allPs[j];
      const mq = 1 - q;
      dp[10] += dp[9] * q;
      for (let s = 9; s >= 1; s--) dp[s] = dp[s] * mq + dp[s - 1] * q;
      dp[0] *= mq;
    }
    return dp;
  });

  let bestK = 1;
  let bestEv = -1;
  for (let k = 1; k <= maxK; k++) {
    let ev = 0;
    for (let i = 0; i < k; i++) {
      const dp = pmfs[i];
      let invSum = 0;
      for (let s = 0; s <= 10; s++) invSum += dp[s] / cumW[Math.max(k, Math.min(10, s + 1))];
      ev += ws[i] * allPs[i] * invSum;
    }
    if (ev > bestEv) {
      bestEv = ev;
      bestK = k;
    }
  }
  return bestK;
}

function rankSnapshot(games: Game[]): string[] {
  const infos = games.map(analyze);
  const estSl: number[] = [];
  const eligSl: number[] = [];
  for (const info of infos) {
    if (!info.spike && info.n >= Math.min(10, info.dvLen)) {
      (info.game.visits >= 25000 ? estSl : eligSl).push(info.sl);
    }
  }

  const estM = estSl.length ? median(estSl) : 0;
  const elM = eligSl.length ? median(eligSl) : estM;
  const eb = Math.max(-0.04, Math.min(0.04, 0.5 * (estM + elM)));
  const reg = eb < -0.0185 ? 0 : eb < -0.0032 ? 1 : eb < 0.012 ? 2 : 3;

  const probs: { id: string; p: number }[] = [];
  for (const info of infos) {
    const g = info.game;
    if (!(g.visits < 25000)) continue;

    const lf = Math.min(Math.log(Math.max(g.favorites / Math.max(g.visits, 1), 0.002)), MAX_LF);
    const ls = Math.min(Math.log(Math.max(g.avg_session_min, 0.5)), MAX_LS);
    const la = Math.log(Math.max(g.days_since_release, 1));
    const logLast = Math.log(Math.max(info.act[info.n - 1], 1));

    let mu: number;
    let sig: number;
    if (!info.spike && g.days_since_release <= 5) {
      if (Math.max(...info.act) >= 1500) {
        mu = dot(W_H, [1, logLast]);
        sig = 0.485;
      } else {
        mu = dot(W_B, [1, logLast, (info.sl * (info.n - 1)) / 4, eb, lf, ls, la]);
        sig = 0.907;
      }
    } else if (!info.spike && info.n >= 6 && info.sl > 0.06) {
      mu = dot(W_A, [1, info.predLast, info.sl, info.sl * info.sl, eb, lf, ls, info.sl * lf, info.sl * ls]);
      sig = 0.544;
    } else {
      const baseL = info.spike ? info.cLast : info.predLast;
      const baseS = info.spike ? info.cSl : info.sl;
      mu = dot(W_C, [1, baseL, baseS, eb, lf, ls, la]);
      sig = 0.532;
    }

    const p = normCdf((mu - Math.log(Math.max(100000 - g.visits, 1))) / sig);
    probs.push({ id: String(g.id), p });
  }

  probs.sort((a, b) => b.p - a.p || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!probs.length || reg === 0) return [];
  const maxK = Math.min(10, probs.length);
  if (reg === 3) return probs.slice(0, maxK).map((x) => x.id);

  const bestK = selectOptimalK(probs.map((x) => x.p), maxK, reg === 1 ? 0.17 : 1.99);
  return probs.slice(0, bestK).map((x) => x.id);
}

const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });

for (const file of readdirSync(inDir).filter((f) => f.endsWith('.in')).sort()) {
  const { games } = JSON.parse(readFileSync(join(inDir, file), 'utf8')) as { games: Game[] };
  writeFileSync(join(outDir, `${file.slice(0, -3)}.out`), JSON.stringify(rankSnapshot(games)));
}
