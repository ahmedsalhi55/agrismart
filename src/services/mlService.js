import axios from 'axios';
import { Platform } from 'react-native';
import { API_BASE_URL } from '../config';

export async function analyzeImage({ uri, base64, authToken }) {
  const formData = new FormData();

  if (Platform.OS === 'web' && base64) {
    const byteChars = atob(base64);
    const byteArray = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteArray[i] = byteChars.charCodeAt(i);
    }
    const blob = new Blob([byteArray], { type: 'image/jpeg' });
    formData.append('image', blob, 'plant.jpg');
  } else {
    formData.append('image', {
      uri,
      type: 'image/jpeg',
      name: 'plant.jpg',
    });
  }

  const headers = {};
  if (Platform.OS === 'web') {
    headers['Content-Type'] = 'multipart/form-data';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const response = await axios.post(`${API_BASE_URL}/api/ai/predict/ml`, formData, {
    headers,
    timeout: 90000,
  });

  const mlResult = response.data?.result;
  if (!mlResult) {
    throw new Error('ML prediction failed');
  }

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
