# Photo credits

Real photographs of Tunisian farmland, used as full-bleed headers (`src/theme/photos.js`).
Both were resized and recompressed for phones; no other changes.

## grove-capbon.jpg

- **Title:** Cap Bon olive groves
- **Author:** Nicholas Gosse (Wikimedia Commons user Nicholas.gosse)
- **Source:** https://commons.wikimedia.org/wiki/File:Cap_Bon_olive_groves.JPG
- **Licence:** Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0) —
  https://creativecommons.org/licenses/by-sa/4.0/
- **Changes:** resized from 1920 px to 1440 px wide, recompressed (JPEG q72), metadata stripped.
  This modified image is shared under the same licence (CC BY-SA 4.0).

## oasis-tunisia.jpg

- **Title:** Green palm tree near brown mountain during daytime (oasis, Tunisia)
- **Author:** Attila Janosi
- **Source:** https://unsplash.com/photos/green-palm-tree-near-brown-mountain-during-daytime-xlO4V1RRFIY
- **Licence:** Unsplash License — https://unsplash.com/license (free to use; attribution
  appreciated, not required)
- **Changes:** resized to 1080 px wide, recompressed (JPEG q70), metadata stripped.

## symptoms/ — reference photos of each disease (result screen, "compare with your leaf")

### PlantVillage (18 files: apple-*, grape-*, peach-*, pepper-*, potato-*, tomato-*)

- **Source:** PlantVillage Dataset (D. P. Hughes, M. Salathé; Mohanty et al. 2016),
  https://github.com/spMohanty/PlantVillage-Dataset (`raw/color/<class>/`), dataset card
  https://huggingface.co/datasets/mohanty/PlantVillage
- **Licence:** Creative Commons Attribution-ShareAlike 3.0 (CC BY-SA 3.0) —
  https://creativecommons.org/licenses/by-sa/3.0/
- **Changes:** one photo chosen per disease, metadata stripped, recompressed (JPEG q85),
  still 256 × 256. These modified images are shared under the same licence.
- No photo is shipped for tomato target spot: none of the candidates showed the symptom
  clearly.

### olive-peacock-spot.jpg

- **Title:** Spilocaea oleagina (olive leaves with peacock spot)
- **Author:** Eric Coffinet (Wikimedia Commons user Eric.Coffinet, as recorded on the file page)
- **Source:** https://commons.wikimedia.org/wiki/File:Spilocaea_oleagina.jpg
- **Licence:** Public domain (released by the author)
- **Changes:** resized from 3072 px to 720 px wide, recompressed (JPEG q78), metadata stripped.

## ../crops/ — crop pictograms (crop chips)

- **14 files** (all but `apricot.png` and `almond.png`): Twemoji 15.1.0,
  https://github.com/jdecked/twemoji (the maintained continuation of Twitter's Twemoji),
  `assets/72x72/<codepoint>.png` — olive 1fad2, citrus 1f34a, date palm 1f334,
  tomato 1f345, pepper 1f336, potato 1f954, grape 1f347, apple 1f34e, peach 1f351,
  wheat 1f33e, melon 1f349, onion 1f9c5, legumes 1fadb, strawberry 1f353.
- **Licence:** Creative Commons Attribution 4.0 (CC BY 4.0) — Copyright Twitter, Inc and
  other contributors; https://creativecommons.org/licenses/by/4.0/
- **Changes:** metadata stripped; otherwise unchanged.
- **apricot.png, almond.png:** drawn for AgriSmart in the same flat style (no emoji
  exists for either); same licence as the app.

## Map of Tunisia (My Farm header, welcome screen)

- **Data:** Natural Earth 1:50m Cultural Vectors, admin-0 countries — public domain
  (https://www.naturalearthdata.com/about/terms-of-use/), taken from the `world-atlas`
  2.0.2 package (`countries-50m.json`, Tunisia = id 788).
- **Changes:** only Tunisia's outline kept, simplified to 131 points
  (`src/data/tunisiaOutline.js`); governorate seats from `src/agri/governorates.js`.

## Satellite images (Satellite tab example)

- **Files:** `assets/satellite/demo-visual.png` (true colour) and `demo-ndvi.png` (NDVI),
  olive plantation south-west of Sfax (34.5835 N, 10.327 E), 2.4 km square, scene of
  31 October 2026 (report of 22 November 2026).
- **Source:** Copernicus Sentinel-2 Level-2A (ESA), scene
  `S2C_MSIL2A_20261031T100141_R122_T32SPD_20261031T124203`, rendered by Microsoft Planetary
  Computer. Built by `backend/scripts/build-satellite-demo.js`.
- **Licence:** Copernicus Sentinel data are free and open (Copernicus data policy); credit:
  "Contains modified Copernicus Sentinel data (2026)" — shown in the app under the images.
