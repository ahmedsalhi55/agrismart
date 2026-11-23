"""
ML service tests — run with:  python -m unittest discover -s tests   (from ml/)

Uses the real TFLite model for the predictor tests and a fake predictor for the HTTP
gates, so the thresholds and response contract are pinned without test images.
"""
import io
import os
import sys
import unittest

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "scripts"))
sys.path.insert(0, os.path.join(HERE, ".."))

from predict import CROP_PREFIX, PlantDiseasePredictor  # noqa: E402
from leaf_validation import passes_leaf_precheck  # noqa: E402
import app as service  # noqa: E402


def jpeg(rgb_array):
    buf = io.BytesIO()
    Image.fromarray(rgb_array.astype(np.uint8)).save(buf, format="JPEG")
    return buf.getvalue()


def leafy(size=256, seed=0):
    """A green blob with brown spots on a light background — leaf-like colours and shape."""
    rng = np.random.default_rng(seed)
    img = np.full((size, size, 3), 225, np.uint8)
    yy, xx = np.mgrid[:size, :size]
    mask = ((xx - size / 2) / (size * 0.42)) ** 2 + ((yy - size / 2) / (size * 0.28)) ** 2 < 1
    img[mask] = (60, 140, 50)
    for _ in range(12):
        cx, cy = rng.integers(size * 0.3, size * 0.7, 2)
        img[(xx - cx) ** 2 + (yy - cy) ** 2 < 36] = (120, 80, 30)
    return img


class PredictorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = PlantDiseasePredictor(os.path.join(HERE, "..", "models"))

    def test_crop_restricts_ranking_to_that_crop(self):
        r = self.p.predict(jpeg(leafy()), top_k=5, crop="tomato")
        self.assertEqual(r["crop"], "tomato")
        for t in r["top_predictions"]:
            self.assertTrue(t["class_name"].startswith("Tomato___"))
        self.assertAlmostEqual(sum(t["confidence"] for t in r["top_predictions"]) <= 1.0 + 1e-6, True)
        self.assertTrue(0.0 <= r["crop_confidence"] <= 1.0)
        self.assertIn("model_top", r)

    def test_without_crop_behaves_like_before(self):
        r = self.p.predict(jpeg(leafy()), top_k=3)
        self.assertIsNone(r["crop"])
        self.assertIsNone(r["crop_confidence"])
        self.assertEqual(len(r["top_predictions"]), 3)

    def test_every_app_crop_maps_to_model_classes(self):
        prefixes = {c.split("___")[0] for c in self.p.class_names}
        for crop, prefix in CROP_PREFIX.items():
            self.assertIn(prefix, prefixes, crop)

    def test_exif_orientation_is_applied(self):
        img = Image.fromarray(leafy(200).astype(np.uint8)).resize((200, 120))
        exif = img.getexif()
        exif[0x0112] = 6  # rotate 90° when displayed
        buf = io.BytesIO()
        img.save(buf, format="JPEG", exif=exif.tobytes())
        self.assertEqual(self.p._open(buf.getvalue()).size, (120, 200))


class LeafCheckTests(unittest.TestCase):
    def test_green_leaf_passes(self):
        self.assertTrue(passes_leaf_precheck(jpeg(leafy())))

    def test_skin_only_photo_is_rejected(self):
        skin = np.full((200, 200, 3), (205, 150, 120), np.uint8)
        self.assertFalse(passes_leaf_precheck(jpeg(skin)))

    def test_grey_wall_is_rejected(self):
        self.assertFalse(passes_leaf_precheck(jpeg(np.full((200, 200, 3), 128, np.uint8))))

    def test_yellowed_leaf_with_some_green_is_not_mistaken_for_skin(self):
        img = leafy()
        img[:, : img.shape[1] // 2][(img[:, : img.shape[1] // 2] == (60, 140, 50)).all(-1)] = (200, 150, 60)
        self.assertTrue(passes_leaf_precheck(jpeg(img)))


class FakePredictor:
    class_names = ["Tomato___healthy"]

    def __init__(self, conf, mass):
        self.conf, self.mass = conf, mass

    def predict(self, image_bytes, top_k=5, crop=None):
        pred = {"plant": "Tomato", "disease": "Late blight", "confidence": self.conf, "is_healthy": False,
                "class_name": "Tomato___Late_blight"}
        return {"prediction": pred, "top_predictions": [pred], "crop": crop,
                "crop_confidence": self.mass if crop else None, "model_top": pred}


class HttpGateTests(unittest.TestCase):
    def setUp(self):
        self.client = service.app.test_client()
        self._saved = service.predictor

    def tearDown(self):
        service.predictor = self._saved

    def post(self, conf, mass, crop="tomato"):
        service.predictor = FakePredictor(conf, mass)
        data = {"image": (io.BytesIO(jpeg(leafy())), "leaf.jpg")}
        if crop:
            data["crop"] = crop
        return self.client.post("/predict", data=data, content_type="multipart/form-data")

    def test_served_with_crop(self):
        r = self.post(0.8, 0.9)
        self.assertEqual(r.status_code, 200)
        body = r.get_json()
        self.assertTrue(body["success"])
        self.assertTrue(body["checks"]["crop_aware"])
        self.assertFalse(body["checks"]["field_validated"])

    def test_not_this_crop(self):
        r = self.post(0.95, 0.2)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.get_json()["reason"], "not_this_crop")

    def test_low_confidence_within_crop(self):
        r = self.post(0.55, 0.9)
        self.assertEqual(r.get_json()["reason"], "low_confidence")

    def test_unknown_crop_falls_back_to_global_rule(self):
        r = self.post(0.65, 0.9, crop="banana")
        self.assertEqual(r.status_code, 400)  # 0.65 < global 0.70
        self.assertEqual(r.get_json()["reason"], "low_confidence")

    def test_no_crop_keeps_old_contract(self):
        r = self.post(0.75, None, crop=None)
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.get_json()["checks"]["crop_aware"])


if __name__ == "__main__":
    unittest.main()
