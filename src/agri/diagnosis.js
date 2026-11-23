/**
 * Turns a raw model prediction into something safe to show a farmer.
 * Pure — no I/O, no React.
 *
 * The model never "confirms" anything. It ranks 29 known classes for one photo.
 * This module decides how strongly the app may speak about that ranking.
 */
import { CROPS, cropForClass } from './crops.js';

/** The ML service already rejects top-1 confidence below 0.70 (ml/app.py). */
export const BANDS = { likely: 0.9, possible: 0.7 };

/** A runner-up this close to the top makes the result genuinely ambiguous. */
export const AMBIGUITY_GAP = 0.2;

const HLB_CLASS = 'Orange___Haunglongbing_(Citrus_greening)';

/**
 * @param {object} p
 * @param {{class_name:string, confidence:number, is_healthy:boolean}} p.prediction
 * @param {Array<{class_name:string, confidence:number}>} [p.topPredictions]
 * @param {string|null} [p.selectedCrop] crop the farmer said they photographed
 * @param {{leaf_validation?:string}|null} [p.checks] from the ML service
 */
export function interpretPrediction({ prediction, topPredictions = [], selectedCrop = null, checks = null }) {
  const className = prediction?.class_name || '';
  const confidence = Number(prediction?.confidence) || 0;
  const predictedCrop = cropForClass(className);
  // Measured on PlantDoc field photos (ml/EVALUATION.md), even >= 0.90 confidence is
  // right only ~53% of the time — the score means something on lab photos, not in a
  // field. Until a server says its model is field-validated, nothing is "likely".
  const fieldValidated = checks?.field_validated === true;
  const band = fieldValidated && confidence >= BANDS.likely ? 'likely' : 'possible';

  const alternatives = (topPredictions || [])
    .filter((t) => t.class_name !== className && Number(t.confidence) >= 0.05)
    .slice(0, 2)
    .map((t) => ({ className: t.class_name, confidence: Number(t.confidence), crop: cropForClass(t.class_name) }));
  const ambiguous = alternatives.some((a) => confidence - a.confidence < AMBIGUITY_GAP);

  const base = {
    className,
    confidence,
    band,
    predictedCrop,
    selectedCrop,
    alternatives,
    ambiguous,
    validationSkipped: checks?.leaf_validation === 'skipped',
  };

  // HLB has not been reported in Tunisia, it is a quarantine disease, and the model
  // has no healthy-citrus class to compare against. Never present it as a finding.
  if (className === HLB_CLASS) return { ...base, kind: 'hlbGuard', showCare: false };

  if (selectedCrop && predictedCrop && selectedCrop !== predictedCrop) {
    return { ...base, kind: 'cropMismatch', showCare: false };
  }

  if (prediction?.is_healthy) return { ...base, kind: 'noDiseaseSeen', showCare: false };

  return { ...base, kind: band === 'likely' && !ambiguous ? 'likely' : 'possible', showCare: true };
}

/**
 * Whether the camera flow should offer to analyse this crop, and how.
 *   full / partial — our model (and Pl@ntNet when the server has it);
 *   online        — our model has no usable classes (none / unsafe), but every crop has
 *                   Tunisian diseases Pl@ntNet can name (src/data/diseaseCatalog.js), so
 *                   the photo is analysed online by Pl@ntNet. A server without its key
 *                   answers "unsupported_crop" and the app says so.
 */
export function cropCoverage(cropId) {
  const level = CROPS[cropId]?.model?.level || 'none';
  if (level === 'full' || level === 'partial') return { level, canAnalyse: true };
  return CROPS[cropId] ? { level: 'online', canAnalyse: true } : { level, canAnalyse: false };
}
