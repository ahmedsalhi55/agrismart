/**
 * Crop catalogue for Tunisian farms.
 *
 * `kc` — FAO Irrigation & Drainage Paper 56, Table 12, mid-season crop coefficient
 * under standard conditions. Used as a peak-season estimate only: real Kc varies with
 * growth stage, canopy cover, spacing and local climate. Every irrigation figure the
 * app shows is labelled as an estimate for that reason.
 *
 * `model` — what the on-server image model can assess for this crop, taken from
 * ml/models/class_names.json (29 classes). `prefix` is the class-name prefix.
 *   full    — several diseases plus a healthy class
 *   partial — very few classes; most real problems on this crop are invisible to it
 *   unsafe  — classes exist but the model cannot be trusted for this crop (see citrus)
 *   none    — the model has never seen this crop
 */
import { CATALOG_CROPS, DISEASE_CATALOG, parsePlantnetClass } from '../data/diseaseCatalog.js';

export const CROPS = {
  olive: {
    names: { ar: 'زيتون', fr: 'Olivier' },
    kc: 0.7,
    perennial: true,
    model: { level: 'full', prefix: 'olive' },
  },
  citrus: {
    names: { ar: 'قوارص', fr: 'Agrumes' },
    kc: 0.65,
    perennial: true,
    // The model has exactly one citrus class — Huanglongbing — and no healthy-citrus
    // class, so any citrus leaf can only come out as HLB or as another plant.
    // HLB is not reported in Tunisia (EPPO Global Database). See diagnosis.js.
    model: { level: 'unsafe', prefix: 'Orange' },
  },
  date_palm: {
    names: { ar: 'نخيل', fr: 'Palmier dattier' },
    kc: 0.95,
    perennial: true,
    model: { level: 'none' },
  },
  almond: {
    names: { ar: 'لوز', fr: 'Amandier' },
    kc: 0.9,
    perennial: true,
    model: { level: 'none' },
  },
  tomato: {
    names: { ar: 'طماطم', fr: 'Tomate' },
    kc: 1.15,
    perennial: false,
    model: { level: 'full', prefix: 'Tomato' },
  },
  pepper: {
    names: { ar: 'فلفل', fr: 'Piment / poivron' },
    kc: 1.05,
    perennial: false,
    model: { level: 'partial', prefix: 'Pepper' },
  },
  potato: {
    names: { ar: 'بطاطا', fr: 'Pomme de terre' },
    kc: 1.15,
    perennial: false,
    model: { level: 'full', prefix: 'Potato' },
  },
  grape: {
    names: { ar: 'عنب', fr: 'Vigne' },
    kc: 0.85,
    perennial: true,
    model: { level: 'full', prefix: 'Grape' },
  },
  apple: {
    names: { ar: 'تفاح', fr: 'Pommier' },
    kc: 0.95,
    perennial: true,
    model: { level: 'full', prefix: 'Apple' },
  },
  peach: {
    names: { ar: 'خوخ', fr: 'Pêcher' },
    kc: 0.9,
    perennial: true,
    model: { level: 'partial', prefix: 'Peach' },
  },
  wheat: {
    names: { ar: 'قمح وحبوب', fr: 'Blé et céréales' },
    kc: 1.15,
    perennial: false,
    model: { level: 'none' },
  },
  // Added 2026-11-18 for key Tunisian sectors whose main problems Pl@ntNet recognises
  // (checked against its disease list): analysed online only, our model knows none.
  // Kc: FAO-56 Table 12, mid-season.
  melon: {
    names: { ar: 'دلّاع وبطّيخ', fr: 'Pastèque et melon' },
    kc: 1.0, // watermelon 1.00, melon 1.05
    perennial: false,
    model: { level: 'none' },
  },
  onion: {
    names: { ar: 'بصل وثوم', fr: 'Oignon et ail' },
    kc: 1.05, // dry onion 1.05, garlic 1.00
    perennial: false,
    model: { level: 'none' },
  },
  legumes: {
    names: { ar: 'فول وحمّص', fr: 'Légumineuses (fève, pois chiche)' },
    kc: 1.05, // chickpea 1.00, faba bean 1.15 — usually rainfed
    perennial: false,
    model: { level: 'none' },
  },
  strawberry: {
    names: { ar: 'فراولة', fr: 'Fraise' },
    kc: 0.85,
    perennial: false,
    model: { level: 'none' },
  },
  apricot: {
    names: { ar: 'مشمش', fr: 'Abricotier' },
    kc: 0.9, // stone fruit, no ground cover (like peach and almond)
    perennial: true,
    model: { level: 'none' },
  },
};

export const CROP_IDS = Object.keys(CROPS);

/** Crops subject to late blight (Phytophthora infestans). */
export const LATE_BLIGHT_HOSTS = ['tomato', 'potato'];

export function cropName(cropId, language) {
  const c = CROPS[cropId];
  if (!c) return cropId;
  return c.names[language] || c.names.fr;
}

/** Crop id for a model class name, e.g. 'Tomato___Late_blight' -> 'tomato'. */
export function cropForClass(className) {
  const prefix = String(className || '').split('___')[0];
  return CROP_IDS.find((id) => CROPS[id].model.prefix === prefix) || null;
}

/**
 * Localized names for every model class. The model's own labels are English
 * (e.g. 'Late blight'); farmers must never see those raw.
 */
export const DISEASE_NAMES = {
  Apple___Apple_scab: { ar: 'جرب التفاح', fr: 'Tavelure du pommier' },
  Apple___Black_rot: { ar: 'العفن الأسود', fr: 'Pourriture noire' },
  Apple___Cedar_apple_rust: { ar: 'صدأ التفاح', fr: 'Rouille du pommier' },
  Apple___healthy: { ar: 'لا أعراض ظاهرة', fr: 'Pas de symptôme visible' },
  Grape___Black_rot: { ar: 'العفن الأسود للعنب', fr: 'Black-rot de la vigne' },
  'Grape___Esca_(Black_Measles)': { ar: 'مرض الإسكا', fr: 'Esca' },
  'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)': { ar: 'تبقّع أوراق العنب', fr: 'Taches foliaires (Isariopsis)' },
  Grape___healthy: { ar: 'لا أعراض ظاهرة', fr: 'Pas de symptôme visible' },
  'Orange___Haunglongbing_(Citrus_greening)': { ar: 'اخضرار الحمضيات (HLB)', fr: 'Greening des agrumes (HLB)' },
  Peach___Bacterial_spot: { ar: 'التبقّع البكتيري', fr: 'Tache bactérienne' },
  Peach___healthy: { ar: 'لا أعراض ظاهرة', fr: 'Pas de symptôme visible' },
  Pepper___Bacterial_spot: { ar: 'التبقّع البكتيري', fr: 'Tache bactérienne' },
  Pepper___healthy: { ar: 'لا أعراض ظاهرة', fr: 'Pas de symptôme visible' },
  Potato___Early_blight: { ar: 'اللفحة المبكرة', fr: 'Alternariose' },
  Potato___Late_blight: { ar: 'اللفحة المتأخرة (الميلديو)', fr: 'Mildiou' },
  Potato___healthy: { ar: 'لا أعراض ظاهرة', fr: 'Pas de symptôme visible' },
  Tomato___Bacterial_spot: { ar: 'التبقّع البكتيري', fr: 'Tache bactérienne' },
  Tomato___Early_blight: { ar: 'اللفحة المبكرة', fr: 'Alternariose' },
  Tomato___Late_blight: { ar: 'اللفحة المتأخرة (الميلديو)', fr: 'Mildiou' },
  Tomato___Leaf_Mold: { ar: 'عفن الأوراق', fr: 'Cladosporiose' },
  Tomato___Septoria_leaf_spot: { ar: 'التبقّع السبتوري', fr: 'Septoriose' },
  'Tomato___Spider_mites Two-spotted_spider_mite': { ar: 'العنكبوت الأحمر (أكاروس)', fr: 'Acariens tisserands' },
  Tomato___Target_Spot: { ar: 'التبقّع الهدفي', fr: 'Corynesporiose' },
  Tomato___Tomato_Yellow_Leaf_Curl_Virus: { ar: 'فيروس تجعّد واصفرار الأوراق', fr: 'Virus TYLCV' },
  Tomato___Tomato_mosaic_virus: { ar: 'فيروس الموزاييك', fr: 'Virus de la mosaïque' },
  Tomato___healthy: { ar: 'لا أعراض ظاهرة', fr: 'Pas de symptôme visible' },
  olive___Healthy: { ar: 'لا أعراض ظاهرة', fr: 'Pas de symptôme visible' },
  olive___aculus_olearius: { ar: 'أكاروس الزيتون', fr: 'Acariose de l’olivier' },
  olive___peacock_spot: { ar: 'عين الطاووس', fr: 'Œil de paon' },
};

/**
 * Name of a class for the farmer. Pl@ntNet answers (backend/src/services/plantnet.js)
 * arrive as `PN:<catalog id>` (named from src/data/diseaseCatalog.js) or
 * `PN:other:<code>`, named by Pl@ntNet's own label (`label`, French — it has no Arabic).
 */
export function diseaseName(className, language, label = null) {
  const n = DISEASE_NAMES[className];
  if (n) return n[language] || n.fr;
  const pn = parsePlantnetClass(className);
  if (pn?.id && DISEASE_CATALOG[pn.id]) return DISEASE_CATALOG[pn.id][language] || DISEASE_CATALOG[pn.id].fr;
  if (pn) return label || pn.other || pn.id;
  // Unknown class: show a cleaned label rather than nothing.
  return String(className || '').split('___').pop().replace(/_/g, ' ');
}

/** Names of what Pl@ntNet may answer for a crop beyond our model (the Tunisian catalog). */
export function plantnetDiseases(cropId, language) {
  return (CATALOG_CROPS[cropId] || []).map((id) => DISEASE_CATALOG[id][language] || DISEASE_CATALOG[id].fr);
}

/** Model classes per crop, e.g. so the camera screen can say what will be checked. */
export function detectableDiseases(cropId) {
  const prefix = CROPS[cropId]?.model?.prefix;
  if (!prefix) return [];
  return Object.keys(DISEASE_NAMES).filter(
    (cls) => cls.startsWith(`${prefix}___`) && !/healthy$/i.test(cls)
  );
}
