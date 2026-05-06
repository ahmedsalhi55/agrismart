import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { guidesSeed } from '../data/guides';
import { fetchCurrentUserProfile } from '../services/api';
import {
  addHistoryItem,
  clearHistory,
  clearStoredProfile,
  getAuthToken,
  getGuides,
  getHistory,
  getLanguage,
  getStoredProfileUsername,
  removeHistoryItem,
  saveAuthToken,
  saveGuides,
  saveLanguage,
  saveStoredProfileUsername,
} from '../storage/storage';
import { readUsernameFromAccessToken } from '../utils/readUsernameFromToken';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [language, setLanguage] = useState('fr');
  const [history, setHistory] = useState([]);
  const [guides, setGuides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authToken, setAuthToken] = useState(null);
  /** Mirrors `users.username` — shown in Settings without waiting on AsyncStorage. */
  const [profileUsername, setProfileUsername] = useState('');

  const syncProfileUsername = useCallback(async (raw) => {
    const next = raw != null ? String(raw).trim() : '';
    setProfileUsername(next);
    await saveStoredProfileUsername(next);
  }, []);

  const login = useCallback(async (token, { usernameHint } = {}) => {
    const hint = usernameHint != null ? String(usernameHint).trim() : '';

    await saveAuthToken(token);
    setAuthToken(token);

    if (hint) {
      setProfileUsername(hint);
      await saveStoredProfileUsername(hint);
    }

    try {
      const user = await fetchCurrentUserProfile();
      const fromDb = user?.username != null ? String(user.username).trim() : '';
      if (fromDb) {
        setProfileUsername(fromDb);
        await saveStoredProfileUsername(fromDb);
        return;
      }
    } catch {
      /* profile route unreachable or wrong URL */
    }

    const fromJwt = readUsernameFromAccessToken(token);
    if (fromJwt) {
      setProfileUsername(fromJwt);
      await saveStoredProfileUsername(fromJwt);
      return;
    }

    if (!hint) {
      setProfileUsername('');
      await saveStoredProfileUsername('');
    }
  }, []);

  useEffect(() => {
    const bootstrap = async () => {
      const savedLanguage = await getLanguage();
      const savedHistory = await getHistory();
      const savedGuides = await getGuides();
      const savedToken = await getAuthToken();

      setLanguage(savedLanguage);
      setHistory(savedHistory);

      const cachedName = await getStoredProfileUsername();
      setProfileUsername(cachedName);

      setAuthToken(savedToken);

      if (savedToken) {
        try {
          const user = await fetchCurrentUserProfile();
          const name = user?.username != null ? String(user.username).trim() : '';
          if (name) {
            setProfileUsername(name);
            await saveStoredProfileUsername(name);
          } else if (!cachedName) {
            const fromJwt = readUsernameFromAccessToken(savedToken);
            if (fromJwt) {
              setProfileUsername(fromJwt);
              await saveStoredProfileUsername(fromJwt);
            }
          }
        } catch {
          if (!cachedName) {
            const fromJwt = readUsernameFromAccessToken(savedToken);
            if (fromJwt) {
              setProfileUsername(fromJwt);
              await saveStoredProfileUsername(fromJwt);
            }
          }
        }
      }

      if (savedGuides && savedGuides.length) {
        setGuides(savedGuides);
      } else {
        await saveGuides(guidesSeed);
        setGuides(guidesSeed);
      }

      setLoading(false);
    };

    bootstrap();
  }, []);

  const updateLanguage = async (nextLanguage) => {
    setLanguage(nextLanguage);
    await saveLanguage(nextLanguage);
  };

  const addDiagnosis = async (item) => {
    const next = await addHistoryItem(item);
    setHistory(next);
  };

  const removeDiagnosis = useCallback(async (id) => {
    const next = await removeHistoryItem(id);
    setHistory(next);
  }, []);

  const clearDiagnoses = useCallback(async () => {
    await clearHistory();
    setHistory([]);
  }, []);

  const logout = useCallback(async () => {
    await clearStoredProfile();
    setProfileUsername('');
    setAuthToken(null);
    await saveAuthToken(null);
  }, []);

  const value = useMemo(
    () => ({
      language,
      updateLanguage,
      history,
      guides,
      addDiagnosis,
      removeDiagnosis,
      clearDiagnoses,
      loading,
      authToken,
      login,
      logout,
      profileUsername,
      syncProfileUsername,
    }),
    [
      language,
      history,
      guides,
      loading,
      authToken,
      profileUsername,
      login,
      logout,
      syncProfileUsername,
      removeDiagnosis,
      clearDiagnoses,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within AppProvider');
  }
  return context;
}
