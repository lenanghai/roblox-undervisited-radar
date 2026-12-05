import json, os
from math import log

for p in os.listdir("/input"):
 rows = [g.values() for g in json.load(open("/input/" + p))["games"]]
 b = sorted(log(sum(d[-5:]) / sum(d[:5])) for *_, d in rows if d[0])
 w = min(.36, b[len(b) // 2])
 o = []
 if w > -.13:
  for i, *_, v, f, m, t, d in rows:
   a = d[-t:]
   n = len(a)
   if v < 25000 and (t > 5 or max(a) < 1500) and not any(y > max(90, 3.2 * x) for x, y in zip(a, a[1:])):
    y = [log(x or 1) for x in a]
    s = sum((2 * k - n + 1) * x for k, x in enumerate(y)) * 6 / (n ** 3 - n) if n > 1 else 0
    r = min(log((f + 1) / (v + 9)), -2.2)
    m = min(log(m), 3.25)
    q = log(100000 - v)
    u = max(s, 0)
    z = (
     1.16 * q - 5.28 - y[-1] - s * (n - 1) - .62 * w - .29 * r - .37 * m + .3 * log(t)
     if t < 6 else
     1.92 * q - 5.38 - 1.98 * sum(y) / n - (n + 11.5) * s - .47 * w - .42 * m - u * (6.9 + 3.5 * r + 1.5 * m)
    )
    o.append((z, i))
  o.sort()
  c = 99 if w > .14 else .3 if w < 0 else .85
  o = [i for z, i in o[:10] if z < c] or [o[0][1]]
 json.dump(o, open("/output/" + p[:-2] + "out", "w"))
