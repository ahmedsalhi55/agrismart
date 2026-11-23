import { cropName, diseaseName } from '../agri/crops';
import { interpretPrediction } from '../agri/diagnosis';
import { t, tf } from '../i18n/strings';

/** One-line title of a saved diagnosis ("Peut-être : Alternariose"), as the notebook shows it. */
export function diagnosisTitle(d, language) {
  const interp =
    d.interpretation ||
    interpretPrediction({ prediction: d.mlPrediction, topPredictions: d.mlTopPredictions || [], selectedCrop: d.crop || null });
  if (interp.kind === 'hlbGuard') return t(language, 'res.hlbTitle');
  if (interp.kind === 'cropMismatch') return tf(language, 'res.mismatchTitle', { selected: cropName(interp.selectedCrop, language) });
  if (interp.kind === 'noDiseaseSeen') return t(language, 'res.noDiseaseTitle');
  return `${t(language, interp.kind === 'likely' ? 'res.likely' : 'res.possible')}: ${diseaseName(interp.className, language, d.mlPrediction?.label)}`;
}
