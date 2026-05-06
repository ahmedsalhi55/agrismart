import axios from 'axios';
import { Platform } from 'react-native';
import { API_BASE_URL } from '../config';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetriableTransportError(err) {
  const status = err?.response?.status;
  if (status >= 502 && status <= 504) return true;

  const msg = String(err?.message || '').toLowerCase();
  const code = err?.code;
  if (code === 'ECONNABORTED') return true;
  if (code === 'ETIMEDOUT') return true;
  if (msg.includes('network error')) return true;
  if (msg.includes('network request failed')) return true;
  if (msg.includes('timeout')) return true;
  return false;
}

/** Axios keeps the full response when validateStatus allows non-2xx (required for HTTP 400 leaf validation). */
const ML_AXIOS_COMMON = { validateStatus: () => true, timeout: 120000 };

async function postMlWithRetries(postOnce) {
  const maxAttempts = 4;
  const delayBetweenMs = 8000;
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await postOnce();

      if (response.status === 400 && response.data?.valid === false) {
        const err = new Error('Invalid leaf image');
        err.isLeafValidation = true;
        err.mlErrorBody = response.data;
        throw err;
      }

      const mlResult = response.data?.result;
      if (response.status === 200 && mlResult) {
        return buildDiagnosisFromMl(mlResult);
      }

      const fail = new Error('ML prediction failed');
      fail.response = response;
      lastError = fail;
      if (attempt < maxAttempts && isRetriableTransportError(fail)) {
        await sleep(delayBetweenMs);
        continue;
      }
      throw fail;
    } catch (err) {
      if (err?.isLeafValidation) {
        throw err;
      }
      lastError = err;
      if (attempt < maxAttempts && isRetriableTransportError(err)) {
        await sleep(delayBetweenMs);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export async function analyzeImage({ uri, base64, authToken }) {
  if (Platform.OS !== 'web' && /localhost|127\.0\.0\.1/i.test(API_BASE_URL)) {
    throw new Error('API_BASE_URL points to localhost; use app.json extra.apiBaseUrl for device builds.');
  }

  const headers = {};
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  if (Platform.OS !== 'web' && typeof base64 === 'string' && base64.length > 0) {
    const url = `${API_BASE_URL}/api/ai/predict/ml-json`;
    return postMlWithRetries(() =>
      axios.post(url, { imageBase64: base64 }, { ...ML_AXIOS_COMMON, headers })
    );
  }

  const formData = new FormData();

  if (Platform.OS === 'web' && base64) {
    const byteChars = atob(base64);
    const byteArray = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteArray[i] = byteChars.charCodeAt(i);
    }
    const blob = new Blob([byteArray], { type: 'image/jpeg' });
    formData.append('image', blob, 'plant.jpg');
    headers['Content-Type'] = 'multipart/form-data';
  } else {
    formData.append('image', {
      uri,
      type: 'image/jpeg',
      name: 'plant.jpg',
    });
  }

  const url = `${API_BASE_URL}/api/ai/predict/ml`;
  return postMlWithRetries(() => axios.post(url, formData, { ...ML_AXIOS_COMMON, headers }));
}

function buildDiagnosisFromMl(mlResult) {
  const pred = mlResult.prediction;
  return {
    plant_name: { ar: pred.plant, fr: pred.plant },
    health_status: {
      ar: pred.is_healthy ? 'سليم' : pred.disease,
      fr: pred.is_healthy ? 'Sain' : pred.disease,
    },
    care_tips: {
      ar: pred.is_healthy
        ? 'النبتة في حالة جيدة. واصل العناية بها.'
        : `تم اكتشاف: ${pred.disease}. يرجى استشارة مختص.`,
      fr: pred.is_healthy
        ? 'La plante est en bonne santé. Continuez les soins habituels.'
        : `Détecté: ${pred.disease}. Veuillez consulter un spécialiste.`,
    },
    ml_prediction: pred,
    ml_top_predictions: mlResult.top_predictions,
    source: 'ml',
  };
}
