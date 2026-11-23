"""Tables for ml/EVALUATION.md from plantnet_compare.py output:  python3 scripts/plantnet_analyse.py <workdir>"""
import json, sys
from collections import Counter, defaultdict
B = sys.argv[1]
rows = [json.loads(l) for l in open(f'{B}/plantnet/results.jsonl')]
m = json.load(open(f'{B}/plantnet/mapping.json')); EPPO = {k: set(v) for k, v in m['EPPO'].items()}; CROP = {k: set(v) for k, v in m['CROP_CODES'].items()}
dis = [r for r in rows if r['truth']]; healthy = [r for r in rows if not r['truth']]
pct = lambda a, b: f'{100*a/max(1,b):.0f}%'
def ours(r): return r['ours'].get('cls') if r['ours']['status'] == 200 else None
def pn_crop(r):  # Pl@ntNet's best answer among the farmer's crop's diseases
    for x in r['pn']:
        if x['code'] in CROP[r['crop']]: return x['code'], x['score']
    return None, 0.0
print(f'field photos: {len(dis)} diseased, {len(healthy)} healthy')
# ours
served = [r for r in dis if ours(r)]; ok = [r for r in served if ours(r) == r['truth']]
print(f"\nOURS   answers {pct(len(served),len(dis))} | right when it answers {pct(len(ok),len(served))} | right overall {pct(len(ok),len(dis))}")
print('       refusals:', Counter(r['ours'].get('reason') for r in dis if not ours(r)))
# plantnet raw
top1 = sum(1 for r in dis if r['pn'] and r['pn'][0]['code'] in EPPO[r['truth']])
top3 = sum(1 for r in dis if any(x['code'] in EPPO[r['truth']] for x in r['pn'][:3]))
anyr = sum(1 for r in dis if r['pn'])
print(f"\nPL@NTNET (any disease): returns something {pct(anyr,len(dis))} | top-1 right {pct(top1,len(dis))} | right one in top-3 {pct(top3,len(dis))}")
for t in (0.0, 0.05, 0.1, 0.2, 0.3):
    ans = [(r, *pn_crop(r)) for r in dis]; ans = [(r, c, s) for r, c, s in ans if c and s >= t]
    good = sum(1 for r, c, s in ans if c in EPPO[r['truth']])
    fa = sum(1 for r in healthy if pn_crop(r)[0] and pn_crop(r)[1] >= t)
    print(f"PL@NTNET within the crop, score>={t:.2f}: answers {pct(len(ans),len(dis))} | right when it answers {pct(good,len(ans))} | right overall {pct(good,len(dis))} | healthy leaves given a disease {pct(fa,len(healthy))}")
# combined
print()
for t in (0.0, 0.05, 0.1):
    good = ans = 0
    for r in dis:
        o = ours(r)
        if o: ans += 1; good += o == r['truth']; continue
        c, s = pn_crop(r)
        if c and s >= t: ans += 1; good += c in EPPO[r['truth']]
    print(f"OURS, then PL@NTNET when ours refuses (score>={t:.2f}): answers {pct(ans,len(dis))} | right when answering {pct(good,ans)} | right overall {pct(good,len(dis))}")
agree = [r for r in dis if ours(r) and pn_crop(r)[0] in EPPO.get(ours(r), set())]
agood = sum(1 for r in agree if ours(r) == r['truth'])
print(f"BOTH AGREE: {pct(len(agree),len(dis))} of photos | right when they agree {pct(agood,len(agree))}")
dis_ = [r for r in dis if ours(r) and pn_crop(r)[0] and pn_crop(r)[0] not in EPPO.get(ours(r), set())]
print(f"THEY DISAGREE (both answered): {pct(len(dis_),len(dis))} | ours right {pct(sum(ours(r)==r['truth'] for r in dis_),len(dis_))} | Pl@ntNet right {pct(sum(pn_crop(r)[0] in EPPO[r['truth']] for r in dis_),len(dis_))}")
# per disease
print('\nper disease: n | ours right overall | Pl@ntNet (crop) right overall')
by = defaultdict(list)
for r in dis: by[r['truth']].append(r)
for k, rs in sorted(by.items()):
    print(f"  {k:40s} {len(rs):3d} | {pct(sum(ours(r)==k for r in rs),len(rs)):>4} | {pct(sum(pn_crop(r)[0] in EPPO[k] for r in rs),len(rs)):>4}")
# healthy
oh = sum(1 for r in healthy if ours(r) and 'healthy' in ours(r).lower())
print(f"\nhealthy leaves: ours says 'no disease seen' {pct(oh,len(healthy))}")
print('Pl@ntNet top answers on healthy leaves:', Counter((r['pn'][0]['label'] or r['pn'][0]['code'])[:40] for r in healthy if r['pn']).most_common(4))
print('score scale (top-1, diseased):', sorted(round(r['pn'][0]['score'],2) for r in dis if r['pn'])[::16])

print('\nPL@NTNET FIRST (within crop, score >= t), our model when Pl@ntNet has no confident answer:')
for t in (0.05, 0.1, 0.15, 0.2):
    good = ans = 0
    for r in dis:
        c, s = pn_crop(r)
        if c and s >= t: ans += 1; good += c in EPPO[r['truth']]; continue
        o = ours(r)
        if o: ans += 1; good += o == r['truth']
    fa = 0
    for r in healthy:
        c, s = pn_crop(r)
        if c and s >= t: fa += 1; continue
        o = ours(r)
        if o and 'healthy' not in o.lower(): fa += 1
    print(f"  t={t:.2f}: answers {pct(ans,len(dis))} | right when answering {pct(good,ans)} | right overall {pct(good,len(dis))} | healthy leaves given a disease {pct(fa,len(healthy))}")
print('\nPL@NTNET ALONE vs OURS on healthy leaves (wrongly given a disease):')
print('  ours:', pct(sum(1 for r in healthy if ours(r) and 'healthy' not in ours(r).lower()), len(healthy)))
