import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

/**
 * Live farming news from the API (GET /api/news): AgriSmart announcements and
 * headlines from Tunisian media, in the app's language. The last answer is kept on
 * the phone, so the list still shows in a field without signal (marked stale).
 *
 * @returns {{ announcements: [], items: [], updatedAt: string|null, stale: boolean }}
 * Throws only when there is neither a network answer nor a stored one.
 */
const KEY = (language) => `agrismart_news_v1:${language === 'fr' ? 'fr' : 'ar'}`;

export async function getNews(language, { limit = 30 } = {}) {
  const lang = language === 'fr' ? 'fr' : 'ar';
  try {
    const { data } = await api.get('/api/news', { params: { lang, limit }, timeout: 20000 });
    const value = {
      announcements: Array.isArray(data?.announcements) ? data.announcements : [],
      items: Array.isArray(data?.items) ? data.items : [],
      updatedAt: data?.updatedAt || new Date().toISOString(),
    };
    AsyncStorage.setItem(KEY(lang), JSON.stringify(value)).catch(() => {});
    return { ...value, stale: false };
  } catch (error) {
    const raw = await AsyncStorage.getItem(KEY(lang)).catch(() => null);
    if (raw) {
      try {
        return { ...JSON.parse(raw), stale: true };
      } catch {
        /* unreadable cache: fall through */
      }
    }
    throw error;
  }
}
