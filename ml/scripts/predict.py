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
from PIL import Image
from ai_edge_litert.interpreter import Interpreter

MODELS_DIR = os.path.join(os.path.dirname(__file__), "..", "models")
IMG_SIZE = 224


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

    def preprocess_image(self, image_input):
        """Accept a file path, PIL Image, or raw bytes."""
        if isinstance(image_input, str):
            img = Image.open(image_input)
        elif isinstance(image_input, bytes):
            from io import BytesIO
            img = Image.open(BytesIO(image_input))
        elif isinstance(image_input, Image.Image):
            img = image_input
        else:
            raise ValueError("Input must be a file path, bytes, or PIL Image")

        img = img.convert("RGB")
        img = img.resize((IMG_SIZE, IMG_SIZE))
        img_array = np.array(img, dtype=np.float32)
        img_array = np.expand_dims(img_array, axis=0)
        return img_array

    def predict(self, image_input, top_k=3):
        img_array = self.preprocess_image(image_input)

        self.interpreter.set_tensor(self.input_details[0]["index"], img_array)
        self.interpreter.invoke()
        predictions = self.interpreter.get_tensor(self.output_details[0]["index"])[0]

        top_indices = np.argsort(predictions)[::-1][:top_k]

        results = []
        for idx in top_indices:
            class_name = self.class_names[idx]
            confidence = float(predictions[idx])

            info = {"class_name": class_name, "confidence": confidence}

            if self.label_map and class_name in self.label_map:
                mapping = self.label_map[class_name]
                info["plant"] = mapping["plant"]
                info["disease"] = mapping["disease"]
                info["is_healthy"] = mapping["is_healthy"]
            else:
                if "___" in class_name:
                    parts = class_name.split("___", 1)
                elif "-" in class_name:
                    parts = class_name.split("-", 1)
                elif "_" in class_name:
                    parts = class_name.split("_", 1)
                else:
                    parts = [class_name]
                info["plant"] = parts[0].strip().replace("_", " ").replace("-", " ")
                info["disease"] = (
                    parts[1].strip().replace("_", " ").replace("-", " ")
                    if len(parts) > 1
                    else "Unknown"
                )
                info["is_healthy"] = "healthy" in info["disease"].lower()

            results.append(info)

        primary = results[0]
        return {
            "prediction": {
                "plant": primary["plant"],
                "disease": primary["disease"],
                "confidence": primary["confidence"],
                "is_healthy": primary["is_healthy"],
                "class_name": primary["class_name"],
            },
            "top_predictions": results,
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
