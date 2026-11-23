"""
Our model vs the Pl@ntNet disease API on PlantDoc field photos (ml/EVALUATION.md).

  python3 scripts/plantnet_compare.py <workdir> <plantnet_api_key>

<workdir> must contain:
  plantdoc-dl/repo/test/   PlantDoc test split (git clone --sparse, `test` only)
  plantnet/diseases.json   GET https://my-api.plantnet.org/v2/diseases?lang=en
Needs ImageMagick `convert` and the ML service on http://127.0.0.1:5000. Each photo is
resized to 800 px like the app, sent to both, and cached in plantnet/results.jsonl, so a
re-run spends no Pl@ntNet quota on finished photos (free tier: 500/day). Pass the key on
the command line from backend/.env; never commit it. Then run plantnet_analyse.py.
"""
import json, os, sys, time, uuid, subprocess, urllib.request, urllib.error
B, KEY = sys.argv[1], sys.argv[2]
ROOT = f'{B}/plantdoc-dl/repo/test'
FOLDERS = {  # PlantDoc folder -> (app crop, our class or None for healthy)
 'Apple Scab Leaf': ('apple', 'Apple___Apple_scab'), 'Apple rust leaf': ('apple', 'Apple___Cedar_apple_rust'), 'Apple leaf': ('apple', None),
 'Bell_pepper leaf spot': ('pepper', 'Pepper___Bacterial_spot'), 'Bell_pepper leaf': ('pepper', None),
 'grape leaf black rot': ('grape', 'Grape___Black_rot'), 'grape leaf': ('grape', None), 'Peach leaf': ('peach', None),
 'Potato leaf early blight': ('potato', 'Potato___Early_blight'), 'Potato leaf late blight': ('potato', 'Potato___Late_blight'),
 'Tomato Early blight leaf': ('tomato', 'Tomato___Early_blight'), 'Tomato Septoria leaf spot': ('tomato', 'Tomato___Septoria_leaf_spot'),
 'Tomato leaf bacterial spot': ('tomato', 'Tomato___Bacterial_spot'), 'Tomato leaf late blight': ('tomato', 'Tomato___Late_blight'),
 'Tomato leaf mosaic virus': ('tomato', 'Tomato___Tomato_mosaic_virus'), 'Tomato leaf yellow virus': ('tomato', 'Tomato___Tomato_Yellow_Leaf_Curl_Virus'),
 'Tomato mold leaf': ('tomato', 'Tomato___Leaf_Mold'), 'Tomato leaf': ('tomato', None),
}
items = json.load(open(f'{B}/plantnet/diseases.json'))
def codes(*subs, exact=()):
    out = {i['name'] for i in items if any(s.lower() in i['label'].lower() for s in subs)}
    return out | set(exact)
XANTH = {i['name'] for i in items if 'xanthomonas' in i['label'].lower() and any(w in i['label'].lower() for w in ('vesicatoria', 'perforans', 'gardneri'))}
EPPO = {  # our class -> Pl@ntNet EPPO codes that mean the same disease
 'Apple___Apple_scab': {'VENTIN'}, 'Apple___Black_rot': {'BOTSOB'}, 'Apple___Cedar_apple_rust': {'GYMNJV'},
 'Grape___Black_rot': {'GUIGBI'}, 'Grape___Esca_(Black_Measles)': codes('esca'), 'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)': {'MYCOPS'},
 'Peach___Bacterial_spot': {'XANTPR'}, 'Pepper___Bacterial_spot': XANTH, 'Tomato___Bacterial_spot': XANTH,
 'Potato___Early_blight': {'ALTESO', 'ALTETP'}, 'Tomato___Early_blight': {'ALTESO', 'ALTETP'},
 'Potato___Late_blight': {'PHYTIN'}, 'Tomato___Late_blight': {'PHYTIN'}, 'Tomato___Leaf_Mold': {'FULVFU'},
 'Tomato___Septoria_leaf_spot': {'SEPTLY'}, 'Tomato___Spider_mites Two-spotted_spider_mite': {'TETRUR'}, 'Tomato___Target_Spot': {'CORYCA'},
 'Tomato___Tomato_Yellow_Leaf_Curl_Virus': {'TYLCV0'}, 'Tomato___Tomato_mosaic_virus': {'TOMV00'},
}
PREFIX = {'apple': 'Apple', 'grape': 'Grape', 'peach': 'Peach', 'pepper': 'Pepper', 'potato': 'Potato', 'tomato': 'Tomato'}
CROP_CODES = {crop: set().union(*[v for k, v in EPPO.items() if k.startswith(p + '___')]) for crop, p in PREFIX.items()}

def multipart(fields, files):
    bnd = uuid.uuid4().hex; body = b''
    for k, v in fields: body += f'--{bnd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    for k, name, data in files:
        body += f'--{bnd}\r\nContent-Disposition: form-data; name="{k}"; filename="{name}"\r\nContent-Type: image/jpeg\r\n\r\n'.encode() + data + b'\r\n'
    return body + f'--{bnd}--\r\n'.encode(), f'multipart/form-data; boundary={bnd}'

def post(url, fields, files, timeout=60):
    body, ct = multipart(fields, files)
    req = urllib.request.Request(url, data=body, headers={'Content-Type': ct, 'User-Agent': 'AgriSmart-eval/1.0'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r: return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        try: return e.code, json.load(e)
        except Exception: return e.code, {}

rows = []
cache = f'{B}/plantnet/results.jsonl'
done = {}
if os.path.exists(cache):
    for l in open(cache): r = json.loads(l); done[r['file']] = r
for folder, (crop, truth) in FOLDERS.items():
    for f in sorted(os.listdir(f'{ROOT}/{folder}')):
        if not f.lower().endswith(('.jpg', '.jpeg', '.png')): continue
        key = f'{folder}/{f}'
        if key in done: rows.append(done[key]); continue
        small = f'{B}/plantnet/small/{uuid.uuid5(uuid.NAMESPACE_URL, key).hex}.jpg'
        if not os.path.exists(small):
            # stdin, not the path: ImageMagick reads '%' in file names as a template
            src = open(f'{ROOT}/{folder}/{f}', 'rb').read()
            if subprocess.run(['convert', '-[0]', '-auto-orient', '-resize', '800x>', '-strip', '-quality', '65', 'jpg:' + small], input=src).returncode:
                print('unreadable, skipped:', key); continue
        data = open(small, 'rb').read()
        s, ours = post('http://127.0.0.1:5000/predict', [('crop', crop)], [('image', 'leaf.jpg', data)])
        o = {'status': s}
        if s == 200:
            p = ours['result']['prediction']; o.update(cls=p['class_name'], conf=p['confidence'])
        else: o.update(reason=ours.get('reason'))
        s2, pn = post(f'https://my-api.plantnet.org/v2/diseases/identify?api-key={KEY}&lang=en&nb-results=10', [('organs', 'leaf')], [('images', 'leaf.jpg', data)])
        res = [{'code': r.get('name'), 'score': r.get('score'), 'label': r.get('description') or ''} for r in (pn.get('results') or [])] if s2 == 200 else []
        row = {'file': key, 'crop': crop, 'truth': truth, 'ours': o, 'pn_status': s2, 'pn': res, 'pn_left': pn.get('remainingIdentificationRequests') if isinstance(pn, dict) else None}
        if s2 not in (200, 404): row['pn_error'] = str(pn)[:200]
        open(cache, 'a').write(json.dumps(row) + '\n'); rows.append(row)
        time.sleep(0.4)
print('rows', len(rows), '| last quota left:', [r['pn_left'] for r in rows if r.get('pn_left') is not None][-1:])
errs = [r for r in rows if r['pn_status'] not in (200, 404)]
print('plantnet errors:', len(errs), errs[:2])
json.dump({'EPPO': {k: sorted(v) for k, v in EPPO.items()}, 'CROP_CODES': {k: sorted(v) for k, v in CROP_CODES.items()}}, open(f'{B}/plantnet/mapping.json', 'w'), indent=1)
