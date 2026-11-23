"""
AgriSmart - Inference Module
==============================
Loads the trained TFLite model and predicts plant diseases from images.
Used by the Flask API service.

Uses ai-edge-litert (lightweight Google LiteRT runtime, ~10 MB)
instead of full TensorFlow (~500 MB) so this fits on free-tier hosts.
"""

import os
import json
import numpy as np
from PIL import Image, ImageOps
from ai_edge_litert.interpreter import Interpreter

MODELS_DIR = os.path.join(os.path.dirname(__file__), "..", "models")
IMG_SIZE = 224

from crop_map import CROP_PREFIX  # noqa: F401  (re-exported for callers)


class PlantDiseasePredictor:
    def __init__(self, models_dir=MODELS_DIR):
        self.models_dir = models_dir
        self.class_names = None
        self.label_map = None
        self._load()

    def _load(self):
        tflite_path = os.path.join(self.models_dir, "agrismart_plant_model.tflite")
        if not os.path.exists(tflite_path):
            raise FileNotFoundError(
                f"No TFLite model found at {tflite_path}."
            )

        self.interpreter = Interpreter(model_path=tflite_path)
        self.interpreter.allocate_tensors()
        self.input_details = self.interpreter.get_input_details()
        self.output_details = self.interpreter.get_output_details()
        print(f"Loaded TFLite model: {tflite_path}")

        class_names_path = os.path.join(self.models_dir, "class_names.json")
        with open(class_names_path, "r", encoding="utf-8") as f:
            self.class_names = json.load(f)

        label_map_path = os.path.join(self.models_dir, "label_map.json")
        if os.path.exists(label_map_path):
            with open(label_map_path, "r", encoding="utf-8") as f:
                self.label_map = json.load(f)

        print(f"Loaded {len(self.class_names)} class labels")

    @staticmethod
    def _open(image_input):
        """Accept a file path, PIL Image, or raw bytes; honour EXIF orientation."""
        if isinstance(image_input, str):
            img = Image.open(image_input)
        elif isinstance(image_input, bytes):
            from io import BytesIO
            img = Image.open(BytesIO(image_input))
        elif isinstance(image_input, Image.Image):
            img = image_input
        else:
            raise ValueError("Input must be a file path, bytes, or PIL Image")
        # Phone photos are often stored sideways with an orientation tag; the model
        # must see the leaf the way the farmer framed it.
        return ImageOps.exif_transpose(img).convert("RGB")

    @staticmethod
    def _tensor(img):
        # Raw 0-255 floats: the model's first ops scale by 1/127.5 and subtract 1
        # (MobileNetV2 preprocessing is built in).
        return np.expand_dims(np.asarray(img.resize((IMG_SIZE, IMG_SIZE)), dtype=np.float32), 0)

    def preprocess_image(self, image_input):
        return self._tensor(self._open(image_input))

    def _probs(self, img):
        self.interpreter.set_tensor(self.input_details[0]["index"], self._tensor(img))
        self.interpreter.invoke()
        return self.interpreter.get_tensor(self.output_details[0]["index"])[0].astype(np.float64)

    def _views(self, img):
        """Whole photo and centred square, each also mirrored (test-time averaging)."""
        w, h = img.size
        s = min(w, h)
        centre = img.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s))
        return [img, ImageOps.mirror(img), centre, ImageOps.mirror(centre)]

    def _describe(self, class_name, confidence):
        info = {"class_name": class_name, "confidence": float(confidence)}
        if self.label_map and class_name in self.label_map:
            mapping = self.label_map[class_name]
            info["plant"] = mapping["plant"]
            info["disease"] = mapping["disease"]
            info["is_healthy"] = mapping["is_healthy"]
        else:
            parts = class_name.split("___", 1) if "___" in class_name else [class_name]
            info["plant"] = parts[0].strip().replace("_", " ")
            info["disease"] = parts[1].strip().replace("_", " ") if len(parts) > 1 else "Unknown"
            info["is_healthy"] = "healthy" in info["disease"].lower()
        return info

    def predict(self, image_input, top_k=3, crop=None):
        """
        Averages the model over four views of the photo, then — when the farmer said
        which crop it is — ranks only that crop's classes. Measured on PlantDoc field
        photos (ml/EVALUATION.md): top-1 31% -> 51%.

        With a crop, `confidence` is the share *within that crop*, and
        `crop_confidence` is how much of the model's belief falls on that crop at all:
        low means "this does not look like a <crop> leaf".
        """
        img = self._open(image_input)
        probs = np.mean([self._probs(v) for v in self._views(img)], axis=0)
        prefix = CROP_PREFIX.get(crop) if crop else None
        idx = [i for i, c in enumerate(self.class_names) if prefix and c.split("___")[0] == prefix]

        if idx:
            mass = float(probs[idx].sum())
            within = probs[idx] / mass if mass > 0 else probs[idx]
            order = [idx[j] for j in np.argsort(within)[::-1]]
            conf_of = {idx[j]: within[j] for j in range(len(idx))}
        else:
            mass = None
            order = list(np.argsort(probs)[::-1])
            conf_of = {i: probs[i] for i in order}

        results = [self._describe(self.class_names[i], conf_of[i]) for i in order[:top_k]]
        primary = results[0]
        unrestricted = int(np.argmax(probs))
        return {
            "prediction": {
                "plant": primary["plant"],
                "disease": primary["disease"],
                "confidence": primary["confidence"],
                "is_healthy": primary["is_healthy"],
                "class_name": primary["class_name"],
            },
            "top_predictions": results,
            "crop": crop if idx else None,
            "crop_confidence": mass,
            "model_top": {"class_name": self.class_names[unrestricted], "confidence": float(probs[unrestricted])},
        }


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python predict.py <image_path>")
        sys.exit(1)

    predictor = PlantDiseasePredictor()
    result = predictor.predict(sys.argv[1])

    print(f"\nPlant:      {result['prediction']['plant']}")
    print(f"Disease:    {result['prediction']['disease']}")
    print(f"Healthy:    {result['prediction']['is_healthy']}")
    print(f"Confidence: {result['prediction']['confidence']:.1%}")
    print(f"\nTop predictions:")
    for r in result["top_predictions"]:
        print(f"  {r['plant']} - {r['disease']}: {r['confidence']:.1%}")
