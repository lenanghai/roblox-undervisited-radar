import json, math, os

f, = os.listdir("/input")
r, s = [], []
for g in json.load(open("/input/" + f))["games"]:
    i, *_, v, q, m, t, d = g.values()
    if d[0]:
        r.append(sum(d[-4:]) / sum(d[:4]))
    d = d[-t:]
    n = len(d)
    if v < 25000 and t < 61 and all(b < 3 * a + 20 for a, b in zip([525] + d, d)):
        s.append((-v - 10 * sum((d * 3)[-3:]) * 8 ** ((sum((2 * j - n + 1) * math.log(x + 1) for j, x in enumerate(d)) * 5 + 12) / (n ** 3 / 8 + 27)) * ((q + 5) * m / (v + 99)) ** .25, i))
p = sorted(r)[len(r) // 2]
json.dump([i for _, i in sorted(s)[:0 if p < .88 else 2 if p < .99 else 4 if p < 1.15 else 10]], open("/output/" + f[:-2] + "out", "w"))
