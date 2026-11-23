"""
Measure the serving pipeline on labelled photos (see ml/EVALUATION.md).

  python scripts/evaluate.py <dataset_dir> <mapping.json> [--crop-from-class]

<dataset_dir> holds one folder per label; <mapping.json> maps folder name → model class
name (e.g. {"Tomato leaf late blight": "Tomato___Late_blight"}); folders mapped to null
count as "not one of our classes". Prints top-1 accuracy, how many photos the API would
answer (leaf check + crop share + confidence) and how many of those answers are right.
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, ".."))
from predict import CROP_PREFIX, PlantDiseasePredictor  # noqa: E402
from leaf_validation import passes_leaf_precheck  # noqa: E402
import app as service  # noqa: E402

APP_CROP = {v: k for k, v in CROP_PREFIX.items()}


def main(root, mapping_path):
    mapping = json.load(open(mapping_path, encoding="utf-8"))
    p = PlantDiseasePredictor(os.path.join(HERE, "..", "models"))
    n = top1 = served = served_ok = 0
    for folder, truth in mapping.items():
        d = os.path.join(root, folder)
        if not truth or not os.path.isdir(d):
            continue
        crop = APP_CROP.get(truth.split("___")[0])
        for f in sorted(os.listdir(d)):
            if not f.lower().endswith((".jpg", ".jpeg", ".png")):
                continue
            raw = open(os.path.join(d, f), "rb").read()
            n += 1
            r = p.predict(raw, top_k=1, crop=crop)
            cls = r["prediction"]["class_name"]
            top1 += cls == truth
            ok = (
                passes_leaf_precheck(raw)
                and (r["crop_confidence"] is None or r["crop_confidence"] >= service.MIN_CROP_MASS)
                and r["prediction"]["confidence"] >= (service.MIN_WITHIN_CROP if crop else service.MIN_CONFIDENCE)
            )
            served += ok
            served_ok += ok and cls == truth
    print(f"{n} photos | top-1 within crop {100 * top1 / max(1, n):.1f}% | answered {100 * served / max(1, n):.1f}% "
          f"| correct when answered {100 * served_ok / max(1, served):.1f}%")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
