import { analyzeImage } from './mlService';
import { interpretPrediction } from '../agri/diagnosis';
import { newLocalId } from '../agri/notebook';
import { getDiseaseInfoFromPrediction } from '../utils/diseaseLookup';
import { rememberShared } from './trainingPhotos';

/**
 * Photo → diagnosis record for the notebook. Shared by the Analysis screen (photo
 * checked right away) and the photo queue (photo taken without signal, checked later),
 * so both produce exactly the same record and go through interpretPrediction.
 *
 * Throws what analyzeImage throws; see analysisFailure() in utils/analysisErrors.js.
 *
 * @param image  { uri, base64, mimeType } from prepareImageForUpload
 * @param takenAt  when the photo was taken (queued photos are analysed later)
 * @param share    the farmer agreed to share photos for retraining (asked once)
 */
export async function diagnosePhoto({ image, crop = null, authToken = null, takenAt = null, share = false }) {
  let result;
  try {
    result = await analyzeImage({ ...image, authToken, crop, share });
  } catch (error) {
    // A refused photo may still have been kept for training: remember it, so it can be
    // deleted if the farmer withdraws consent.
    if (error?.mlErrorBody?.training) await rememberShared(error.mlErrorBody.training);
    throw error;
  }
  if (result.training) await rememberShared(result.training);
  const mlPrediction = result.ml_prediction || null;
  const interpretation = interpretPrediction({
    prediction: mlPrediction,
    topPredictions: result.ml_top_predictions || [],
    selectedCrop: crop,
    checks: result.checks,
  });
  return {
    id: newLocalId('diag'),
    createdAt: takenAt || new Date().toISOString(),
    imageUri: image.uri,
    crop,
    plantName: result.plant_name || { ar: '', fr: '' },
    healthStatus: result.health_status || { ar: '', fr: '' },
    careTips: result.care_tips || { ar: '', fr: '' },
    mlPrediction,
    mlTopPredictions: result.ml_top_predictions || null,
    // Crop-aware server: the model's belief on the chosen crop and its unrestricted top
    // class. Synced with the farmer's feedback — the data for measuring field accuracy.
    mlCropConfidence: result.ml_crop_confidence ?? null,
    mlModelTop: result.ml_model_top ?? null,
    // No disease sheet for results the app refuses to advise on.
    diseaseInfo: interpretation.showCare ? getDiseaseInfoFromPrediction(mlPrediction) : null,
    interpretation,
    checks: result.checks || null,
    // shared for retraining: the farmer's feedback is sent to it (AppContext)
    training: result.training || null,
    feedback: null,
    source: result.source || 'ml',
  };
}
