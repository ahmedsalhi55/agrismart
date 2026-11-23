"""
App crop id -> model class-name prefix (mirrors `model.prefix` in src/agri/crops.js;
test/diagnosis.test.js checks the two agree).

Kept in its own module with no imports so app.py can validate the `crop` field at
startup without loading NumPy, Pillow or the model: the service still starts (and
answers /health) when the model or its libraries are missing.
"""
CROP_PREFIX = {
    "olive": "olive", "citrus": "Orange", "tomato": "Tomato", "pepper": "Pepper",
    "potato": "Potato", "grape": "Grape", "apple": "Apple", "peach": "Peach",
}
