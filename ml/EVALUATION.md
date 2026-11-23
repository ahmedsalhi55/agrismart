# Model evaluation — 2026-11-17

Model: `models/agrismart_plant_model.tflite` — MobileNetV2 (built-in `x/127.5 − 1`
scaling, raw 0–255 input), 29 classes, PlantVillage-style labels + 3 olive classes.

## Data used

| Set | What | Photos |
|---|---|---|
| **PlantVillage** (lab) | single leaf on a plain background — the dataset these classes come from; sparse sample (file names starting `00`/`01`) of [spMohanty/PlantVillage-Dataset](https://github.com/spMohanty/PlantVillage-Dataset) | 269 in our classes, 110 other crops |
| **PlantDoc** (field) | real photos: several leaves, soil, hands, sky, uneven light — test split of [pratikkayal/PlantDoc-Dataset](https://github.com/pratikkayal/PlantDoc-Dataset), 18 of its folders map to our classes | 160 in our classes, 76 other crops |
| **Imagenette** (non-leaf) | dogs on grass, golf balls, people holding fish, vehicles, buildings — [fast.ai Imagenette](https://github.com/fastai/imagenette) val | 400 |

No olive photos were available publicly without an account, so the olive classes are
**not measured**. PlantVillage photos may overlap the model's training data, so lab
numbers are optimistic; PlantDoc is the honest measure for farmers.

## Findings (old pipeline)

| | Lab | **Field** |
|---|---|---|
| Correct disease, top-1 | 94% | **31%** |
| Correct crop | 99% | 61% |
| Answered by the API (leaf check + ≥ 70%) | 74% | 56% |
| **Correct when answered** | 96% | **41%** |
| Real leaves rejected as "not a leaf" | 19% | 13% |
| Other crops answered with ≥ 70% | 65% | 58% |

- On field photos the confidence score is not informative: answers at **≥ 90%** were
  right **53%** of the time (99.6% on lab photos).
- The leaf pre-check's "skin tone" rule rejected yellowed / browned *diseased* leaves.

## Changes made (and their measured effect)

1. **The farmer's crop is used.** The app sends it; the model ranks only that crop's
   classes. Field top-1 **31% → 49%**.
2. **Test-time averaging.** Whole photo + centred square, each mirrored. Field top-1
   with (1): **51%**.
3. **"Not this crop" gate.** If < 50% of the model's belief is on the chosen crop, the
   photo is refused (`reason: not_this_crop`). Non-leaf photos answered: 94% → 8%
   (crop rule alone).
4. **Leaf check: skin rule only when there is little green.** Real leaves accepted
   83% → 96%; non-leaf photos rejected 77% → 73%.
5. EXIF orientation applied; per-request debug print removed.
6. **The app no longer says "likely"** unless the server reports
   `field_validated: true` — every result is "possible".

End to end (leaf check + gates), same photos:

| | Old | New |
|---|---|---|
| Lab: answered / correct when answered | 77% / 95% | **91% / 96%** |
| **Field: answered / correct when answered** | 56% / 41% | 51% / **56%** |
| Non-leaf photos answered | 6.0% | **2.7%** |

## What the model needs to be good in the field

Serving tricks are exhausted at ~55% field precision; the rest needs **retraining**:

1. **Field photos in training.** PlantDoc train (~2,300 photos) + the app's own synced
   diagnoses with farmer feedback (`plant_reports.feedback`) + Tunisian photos per
   crop, especially **olive** (peacock spot, bud mite) and the diseases farmers here
   actually see. Target ≥ 300 field photos per class.
2. **Heavy augmentation** that imitates phones: random crops, rotations, blur, colour
   / exposure jitter, cluttered backgrounds (paste leaves onto soil/sky/hands).
3. **An "other / not a leaf" class**, trained on non-leaf and other-crop photos, so the
   model can say "not something I know" instead of forcing one of 29 answers.
4. **Calibration** (temperature scaling) on a held-out *field* set, so "90%" means 90%.
5. **A held-out field test set that never enters training**, re-run with
   `scripts/evaluate.py` before every model release. Set `field_validated: true` in
   `app.py` only when served precision on it reaches ~85%.
6. Keep MobileNetV2-size (fast on the free CPU host); if accuracy plateaus, try
   EfficientNet-B0 or MobileNetV3 at the same input size.

## Reproduce

```bash
cd ml && python -m unittest discover -s tests            # 13 tests, real model
python scripts/evaluate.py <plantdoc>/test mapping.json  # served rate / precision
```

## Second opinion: Pl@ntNet disease API (measured 2026-11-18)

Pl@ntNet (`POST https://my-api.plantnet.org/v2/diseases/identify`, organ `leaf`; free up
to 500 requests/day; photos not stored per its terms) was run on the same PlantDoc
field test photos as our model, both sent the app's 800 px JPEG. Its list holds ~2,500
diseases and pests (EPPO codes): **all 20 of our non-olive diseases are covered;
olive peacock spot and olive bud mite are not.** Its answer was counted right when it
named the right pathogen (EPPO code); "within the crop" = its best answer among the
farmer's crop's diseases.

114 diseased + 46 healthy field photos (apple, grape, peach, pepper, potato, tomato):

| | Answers | Right when it answers | Right overall | Healthy leaves given a disease |
|---|---|---|---|---|
| Our model (crop-aware, gates) | 50% | 49% | 25% | 17% |
| Pl@ntNet within the crop, score ≥ 0.10 | 71% | **75%** | **54%** | **11%** |
| Pl@ntNet first (≥ 0.10), our model as fallback | 86% | 69% | 60% | 22% |
| Our model, Pl@ntNet only when ours refuses | 86% | 62% | 54% | — |

When both answered but disagreed (25% of photos), Pl@ntNet was right 55% of the time,
ours 28%. Pl@ntNet was strong on grape black rot, pepper bacterial spot, tomato late and
early blight, potato late blight and yellow leaf curl (88–100%), weak on tomato Septoria
(0%) and mosaic (20%).

Caveats: small sample (6–11 photos per disease, roughly ±9 points overall); PlantDoc
photos were collected from the web, which Pl@ntNet may also have learnt from, so its
numbers may be optimistic; olive was not measurable. Reproduce with
`scripts/plantnet_compare.py` then `scripts/plantnet_analyse.py` (the key comes from
`backend/.env`; never commit it).
