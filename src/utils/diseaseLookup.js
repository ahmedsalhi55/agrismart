import diseases from '../data/diseases.json';

/**
 * Training labels often use `___` between plant and disease; our JSON uses `__`.
 */
function normalizeClassName(raw) {
  if (raw == null || typeof raw !== 'string') return '';
  return raw.replace(/___/g, '__').trim();
}

/**
 * Build the same snake_case id as in diseases.json (e.g. apple_black_rot).
 */
function deriveIdFromClassName(className) {
  const n = normalizeClassName(className);
  const m = n.match(/^(.+?)__(.+)$/);
  if (!m) return null;
  const plant = m[1].toLowerCase().replace(/\s+/g, '_');
  const disease = m[2]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return `${plant}_${disease}`;
}

const byId = new Map(diseases.map((d) => [d.id, d]));

const byModelClass = new Map();
for (const d of diseases) {
  const key = normalizeClassName(d.model_class_name);
  byModelClass.set(key, d);
}

/**
 * @param {{ class_name?: string } | null | undefined} mlPrediction
 */
export function getDiseaseInfoFromPrediction(mlPrediction) {
  const raw = mlPrediction?.class_name;
  if (!raw) return null;

  const normalizedKey = normalizeClassName(raw);
  const direct = byModelClass.get(normalizedKey) ?? byModelClass.get(raw);
  if (direct) return direct;

  const derivedId = deriveIdFromClassName(raw);
  if (derivedId) {
    const byDerived = byId.get(derivedId);
    if (byDerived) return byDerived;
  }

  return null;
}

/**
 * Resolve disease sheet from stored diagnosis (new or history).
 * @param {{ diseaseInfo?: object, mlPrediction?: object } | null | undefined} diagnosis
 */
export function resolveDiseaseInfoForDiagnosis(diagnosis) {
  if (!diagnosis) return null;
  if (diagnosis.diseaseInfo) return diagnosis.diseaseInfo;
  return getDiseaseInfoFromPrediction(diagnosis.mlPrediction);
}
