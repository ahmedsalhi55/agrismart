import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { guidesSeed } from '../data/guides';
import { addHistoryItem, getAuthToken, getGuides, getHistory, getLanguage, saveAuthToken, saveGuides, saveLanguage } from '../storage/storage';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [language, setLanguage] = useState('fr');
  const [history, setHistory] = useState([]);
  const [guides, setGuides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authToken, setAuthToken] = useState(null);

  useEffect(() => {
    const bootstrap = async () => {
      const savedLanguage = await getLanguage();
      const savedHistory = await getHistory();
      const savedGuides = await getGuides();
      const savedToken = await getAuthToken();

      setLanguage(savedLanguage);
      setHistory(savedHistory);
      setAuthToken(savedToken);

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

  const login = async (token) => {
    setAuthToken(token);
    await saveAuthToken(token);
  };

  const logout = async () => {
    setAuthToken(null);
    await saveAuthToken(null);
  };

  const value = useMemo(
    () => ({
      language,
      updateLanguage,
      history,
      guides,
      addDiagnosis,
      loading,
      authToken,
      login,
      logout,
    }),
    [language, history, guides, loading, authToken]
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
