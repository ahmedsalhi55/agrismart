"""
AgriSmart - ML Flask API
==========================
Serves the plant disease classification model via HTTP.
The Express backend proxies requests to this service.

If no local model is found, the /predict endpoint returns a 503 error.

Usage:
  pip install -r requirements.txt
  python app.py

Endpoints:
  POST /predict  - Upload an image (+ optional "crop" field, app crop id), get prediction
  GET  /health   - Health check
  GET  /classes  - List all supported plant diseases
"""

import sys
import os

print(f" Running app.py from: {os.path.abspath(__file__)}")

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "scripts"))
try:
    from leaf_validation import passes_leaf_precheck
    LEAF_VALIDATION_AVAILABLE = True
    print("leaf_validation loaded OK")
except Exception as e:
    print(f"leaf_validation IMPORT FAILED: {e}", flush=True)
    # Fail open so a broken OpenCV install doesn't take inference down — but say so:
    # every /predict response and /health carry `leaf_validation`, so the app can warn
    # the farmer that the photo was not checked.
    LEAF_VALIDATION_AVAILABLE = False
    passes_leaf_precheck = lambda x: True

LEAF_VALIDATION_STATUS = "passed" if LEAF_VALIDATION_AVAILABLE else "skipped"

from crop_map import CROP_PREFIX  # noqa: E402  (no NumPy: the service starts without the model)

# Serving thresholds, chosen on PlantVillage + PlantDoc + non-leaf photos (EVALUATION.md)
MIN_CONFIDENCE = 0.70   # no crop given (older app versions): top-1 over all classes
MIN_CROP_MASS = 0.50    # crop given: share of belief on that crop
MIN_WITHIN_CROP = 0.60  # crop given: top class within the crop

import logging
from flask import Flask, request, jsonify
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("agrismart-ml")

predictor = None
model_available = False


def get_predictor():
    global predictor, model_available
    if predictor is not None:
        return predictor

    models_dir = os.path.join(os.path.dirname(__file__), "models")
    tflite_path = os.path.join(models_dir, "agrismart_plant_model.tflite")

    if not os.path.exists(tflite_path):
        logger.warning(
            "[ML] No trained model found at %s. "
            "Place a trained .tflite model in ml/models/ to enable inference.",
            tflite_path,
        )
        model_available = False
        return None

    from predict import PlantDiseasePredictor
    predictor = PlantDiseasePredictor(models_dir)
    model_available = True
    return predictor


@app.route("/health", methods=["GET"])
def health():
    try:
        p = get_predictor()
        if p is None:
            return jsonify({
                "status": "ok",
                "model_loaded": False,
                "leaf_validation": LEAF_VALIDATION_AVAILABLE,
                "message": "No trained model found",
            })
        return jsonify({
            "status": "ok",
            "model_loaded": True,
            "leaf_validation": LEAF_VALIDATION_AVAILABLE,
            "num_classes": len(p.class_names),
            "inference": {"views_averaged": 4, "crop_aware": True, "field_validated": False},
        })
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 503


@app.route("/classes", methods=["GET"])
def classes():
    p = get_predictor()
    if p is None:
        return jsonify({"error": "No model loaded"}), 503
    return jsonify({
        "classes": p.class_names,
        "label_map": p.label_map,
        "count": len(p.class_names),
    })


@app.route("/predict", methods=["POST"])
def predict():
    if "image" not in request.files:
        return jsonify({"error": "No image file provided. Send as 'image' in multipart form."}), 400

    file = request.files["image"]
    if file.filename == "":
        return jsonify({"error": "Empty filename"}), 400

    allowed_extensions = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in allowed_extensions:
        return jsonify({"error": f"Unsupported format: {ext}. Use: {', '.join(allowed_extensions)}"}), 400

    p = get_predictor()
    if p is None:
        return jsonify({
            "success": False,
            "error": "No trained model available",
        }), 503

    try:
        # 1. Read image bytes from request (multipart field name: "image")
        image_bytes = file.read()
        # 2. Leaf pre-check — ml/scripts/leaf_validation.py
        if not passes_leaf_precheck(image_bytes):
            # `reason` lets the app show its own localized text; `message` stays for older clients.
            return jsonify({"valid": False, "reason": "not_leaf", "message": "Veuillez photographier une feuille de plante valide."}), 400
        # 3. Only reaches here if leaf check passes. The farmer's crop (optional form
        #    field, app crop id) lets the model rank within that crop — see
        #    ml/EVALUATION.md for the measurements behind these thresholds.
        crop = (request.form.get("crop") or "").strip().lower() or None
        if crop not in CROP_PREFIX:
            crop = None
        result = p.predict(image_bytes, top_k=5, crop=crop)
        confidence = float(result["prediction"]["confidence"])

        if crop:
            # Little of the model's belief on this crop: the photo isn't a leaf of it
            # (or isn't a leaf at all) — cuts non-leaf photos served from 94% to 8%.
            if result["crop_confidence"] < MIN_CROP_MASS:
                return jsonify({
                    "valid": False,
                    "reason": "not_this_crop",
                    "message": "Cette photo ne ressemble pas à une feuille de cette culture.",
                }), 400
            min_conf = MIN_WITHIN_CROP
        else:
            min_conf = MIN_CONFIDENCE
        if confidence < min_conf:
            return jsonify({
                "valid": False,
                "reason": "low_confidence",
                "message": "Image peu claire ou feuille non reconnue. Veuillez reprendre la photo.",
            }), 400

        return jsonify({
            "success": True,
            "result": result,
            "checks": {
                "leaf_validation": LEAF_VALIDATION_STATUS,
                "min_confidence": min_conf,
                "crop_aware": bool(crop),
                "min_crop_mass": MIN_CROP_MASS if crop else None,
                # Field validation (PlantDoc): ~54% of served diagnoses correct, at any
                # confidence. The app presents results as "possible" only.
                "field_validated": False,
            },
        })
    except Exception as e:
        return jsonify({"error": f"Prediction failed: {str(e)}"}), 500


if __name__ == "__main__":
    logger.info("Starting AgriSmart ML API...")
    get_predictor()
    if model_available:
        logger.info("AgriSmart ML API ready with local model!")
    else:
        logger.info("AgriSmart ML API running (no trained model found)")

    port = int(os.environ.get("PORT", os.environ.get("ML_PORT", 5000)))
    app.run(host="0.0.0.0", port=port, debug=False)
