import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { guidesSeed } from '../data/guides';
import { deleteReports, fetchCurrentUserProfile, fetchReports, syncReports } from '../services/api';
import { applyFarmToBackgroundWeather } from '../services/farmBackground';
import { getQueue, processPhotoQueue, queuePhoto as storeQueuedPhoto, removeQueuedPhoto as dropQueuedPhoto } from '../services/photoQueue';
import { waitingCount } from '../agri/queue';
import { deleteSharedPhotos, getShareConsent, saveShareConsent, sendTrainingFeedback } from '../services/trainingPhotos';
import {
  addHistoryItem,
  clearHistory,
  clearStoredProfile,
  getAuthToken,
  getFarm,
  getReportDeletions,
  saveReportDeletions,
  getGuides,
  getHistory,
  getJournal,
  getTasks,
  getLanguage,
  getStoredProfileUsername,
  removeHistoryItem,
  saveAuthToken,
  saveFarm,
  saveGuides,
  saveHistory,
  saveJournal,
  saveTasks,
  saveLanguage,
  saveStoredProfileUsername,
  updateHistoryItem,
} from '../storage/storage';
import { afterDeletionSent, hasDeletions, mergeRestored, newLocalId, pendingBatches, queueDeletion, toSyncPayload } from '../agri/notebook';
import { cancelTaskReminder, scheduleTaskReminder } from '../services/taskReminders';
import { syncNewsPush } from '../services/push';
import { readUsernameFromAccessToken } from '../utils/readUsernameFromToken';

const AppContext = createContext(null);

/**
 * App-wide state. The app no longer requires an account: the farm profile, Today,
 * the notebook and the guides all work signed out and offline, and photos can be
 * analysed without an account (guests are capped server-side). An account is needed
 * only to back up the notebook.
 */
export function AppProvider({ children }) {
  const [language, setLanguage] = useState('ar');
  const [history, setHistory] = useState([]);
  const [journal, setJournal] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [farm, setFarm] = useState(null);
  const [guides, setGuides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authToken, setAuthToken] = useState(null);
  /** Mirrors `users.username` — shown in Settings without waiting on AsyncStorage. */
  const [profileUsername, setProfileUsername] = useState('');
  /** 'idle' | 'syncing' | 'error' */
  const [syncStatus, setSyncStatus] = useState('idle');
  const [lastRestoreCount, setLastRestoreCount] = useState(0);
  /** Photos taken without signal, waiting to be analysed (services/photoQueue.js). */
  const [photoQueue, setPhotoQueue] = useState([]);
  /** Share photos to retrain the model: true / false / null (not asked yet). */
  const [sharePhotos, setSharePhotosState] = useState(null);
  const shareRef = useRef(null);
  const syncing = useRef(false);
  const tokenRef = useRef(null);

  const syncProfileUsername = useCallback(async (raw) => {
    const next = raw != null ? String(raw).trim() : '';
    setProfileUsername(next);
    await saveStoredProfileUsername(next);
  }, []);

  /**
   * Upload pending diagnoses, then pull anything the account has that this phone
   * doesn't. Safe to call any time; concurrent calls collapse into one.
   */
  // ---------------------------------------------------------------- deletions
  // A diagnosis deleted from the notebook also leaves the account (POST
  // /api/ai/reports/delete), or a restore would bring it back. Without signal the
  // deletion waits on the phone, per account, and is sent on the next sync. One
  // change at a time: two quick deletes must not overwrite each other.
  const deletionChain = useRef(Promise.resolve());
  const withDeletions = useCallback((fn) => {
    const run = deletionChain.current.then(fn);
    deletionChain.current = run.catch(() => {});
    return run;
  }, []);
  const ownerOf = (token) => readUsernameFromAccessToken(token) || '_account';

  /** Send waiting deletions. Throws if the server can't be reached (they stay waiting). */
  const flushDeletions = useCallback(
    () =>
      withDeletions(async () => {
        const token = tokenRef.current;
        if (!token) return null;
        const owner = ownerOf(token);
        const pending = (await getReportDeletions())[owner];
        if (!hasDeletions(pending)) return null;
        if (pending.all) await deleteReports({ all: true });
        else for (let i = 0; i < pending.ids.length; i += 200) await deleteReports({ clientIds: pending.ids.slice(i, i + 200) });
        const map = await getReportDeletions();
        const rest = afterDeletionSent(map[owner], pending);
        if (hasDeletions(rest)) map[owner] = rest;
        else delete map[owner];
        await saveReportDeletions(map);
        return rest;
      }),
    [withDeletions]
  );

  const recordDeletion = useCallback(
    async (what) => {
      const token = tokenRef.current;
      if (!token) return; // signed out: nothing of it is in an account we can reach
      await withDeletions(async () => {
        const map = await getReportDeletions();
        const owner = ownerOf(token);
        map[owner] = queueDeletion(map[owner], what);
        await saveReportDeletions(map);
      });
      flushDeletions().catch(() => {});
    },
    [withDeletions, flushDeletions]
  );

  const syncNow = useCallback(async ({ restore = true } = {}) => {
    if (!tokenRef.current || syncing.current) return { skipped: true };
    syncing.current = true;
    setSyncStatus('syncing');
    let uploaded = 0;
    let restored = 0;
    try {
      // Deletions first, so a restore can't bring back what the farmer removed.
      await flushDeletions().catch(() => {});
      let current = await getHistory();
      for (const batch of pendingBatches(current)) {
        const saved = await syncReports(batch.map(toSyncPayload));
        const ok = new Set(saved.map((s) => String(s.clientId)));
        current = current.map((d) => (ok.has(String(d.id)) ? { ...d, syncState: 'synced' } : d));
        uploaded += ok.size;
      }
      if (restore) {
        const remote = await fetchReports(200);
        const waiting = (await getReportDeletions())[ownerOf(tokenRef.current)];
        const { merged, addedCount } = mergeRestored(current, remote, waiting);
        current = merged;
        restored = addedCount;
      }
      await saveHistory(current);
      setHistory(current);
      setLastRestoreCount(restored);
      setSyncStatus('idle');
      return { uploaded, restored };
    } catch (error) {
      setSyncStatus('error');
      return { error };
    } finally {
      syncing.current = false;
    }
  }, [flushDeletions]);

  /**
   * Analyse photos that waited for signal; their results join the notebook. Also
   * reloads the notebook, which the background task may have added to.
   */
  const runQueue = useCallback(async () => {
    const r = await processPhotoQueue({ authToken: tokenRef.current, share: shareRef.current === true }).catch(() => ({ done: 0, bad: 0 }));
    if (r.done || r.bad) {
      setHistory(await getHistory());
      if (r.done) syncNow({ restore: false }).catch(() => {});
    }
    setPhotoQueue(await getQueue());
    return r;
  }, [syncNow]);

  /**
   * The farmer's answer to "share your photos to improve the app?". Saying no later
   * deletes every photo this phone shared. @returns {{deleted, left}} when withdrawn
   */
  const setSharePhotos = useCallback(async (yes) => {
    await saveShareConsent(yes);
    shareRef.current = yes;
    setSharePhotosState(yes);
    return yes ? null : deleteSharedPhotos();
  }, []);

  const queuePhoto = useCallback(async (args) => {
    const r = await storeQueuedPhoto(args);
    setPhotoQueue(await getQueue());
    return r;
  }, []);

  const removeQueuedPhoto = useCallback(async (id) => {
    setPhotoQueue(await dropQueuedPhoto(id));
  }, []);

  const login = useCallback(
    async (token, { usernameHint } = {}) => {
      const hint = usernameHint != null ? String(usernameHint).trim() : '';

      await saveAuthToken(token);
      tokenRef.current = token;
      setAuthToken(token);

      if (hint) {
        setProfileUsername(hint);
        await saveStoredProfileUsername(hint);
      }

      // Back up anything diagnosed while signed out, and restore the account's notebook.
      syncNow().catch(() => {});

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
    },
    [syncNow]
  );

  useEffect(() => {
    const bootstrap = async () => {
      const [savedLanguage, savedHistory, savedJournal, savedFarm, savedGuides, savedToken, savedTasks] = await Promise.all([
        getLanguage(),
        getHistory(),
        getJournal(),
        getFarm(),
        getGuides(),
        getAuthToken(),
        getTasks(),
      ]);

      setLanguage(savedLanguage);
      setHistory(savedHistory);
      setJournal(savedJournal);
      setTasks(savedTasks);
      setFarm(savedFarm);

      const cachedName = await getStoredProfileUsername();
      setProfileUsername(cachedName);

      tokenRef.current = savedToken;
      setAuthToken(savedToken);

      if (savedGuides && savedGuides.length) {
        setGuides(savedGuides);
      } else {
        await saveGuides(guidesSeed);
        setGuides(guidesSeed);
      }

      // Show the app now; network work below must never hold up a farmer in the field.
      setLoading(false);

      if (savedFarm) applyFarmToBackgroundWeather(savedFarm, { askPermission: false }).catch(() => {});
      const consent = await getShareConsent();
      shareRef.current = consent;
      setSharePhotosState(consent);
      // consent withdrawn while offline: finish deleting the shared photos
      if (consent === false) deleteSharedPhotos().catch(() => {});
      runQueue().catch(() => {});

      if (savedToken) {
        syncNow().catch(() => {});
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
    };

    bootstrap();
    // runQueue only changes with syncNow, which is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncNow]);

  // Back in the app: the background task may have analysed photos meanwhile, and the
  // signal may be back for the ones still waiting.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') runQueue().catch(() => {});
    });
    return () => sub.remove();
  }, [runQueue]);

  // While photos wait and the app is open, try again every minute.
  const waiting = waitingCount(photoQueue);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') runQueue().catch(() => {});
    }, 60000);
    return () => clearInterval(timer);
  }, [waiting, runQueue]);

  // News push: tell the server this phone's token and language (no-op on web, when
  // the farmer turned it off, or without notification permission). Again on a
  // language change, so pushes arrive in the language the app shows.
  useEffect(() => {
    if (loading) return;
    syncNewsPush(language).catch(() => {});
  }, [loading, language]);

  const updateLanguage = useCallback(async (nextLanguage) => {
    setLanguage(nextLanguage);
    await saveLanguage(nextLanguage);
  }, []);

  const saveFarmProfile = useCallback(async (next) => {
    const value = { ...next, updatedAt: new Date().toISOString() };
    await saveFarm(value);
    setFarm(value);
    applyFarmToBackgroundWeather(value).catch(() => {});
    return value;
  }, []);

  /** Every analysed photo lands in the notebook automatically — no "save" step. */
  const addDiagnosis = useCallback(
    async (item) => {
      const entry = { ...item, syncState: tokenRef.current ? 'pending' : 'local' };
      const next = await addHistoryItem(entry);
      setHistory(next);
      syncNow({ restore: false }).catch(() => {});
      return entry;
    },
    [syncNow]
  );

  /** 'confirmed' | 'wrong' | 'unsure' — the only real-world accuracy signal we get. */
  const setDiagnosisFeedback = useCallback(
    async (id, feedback) => {
      // A shared photo gets the farmer's verdict as its training label (best effort).
      const shared = (await getHistory()).find((d) => d.id === id)?.training;
      if (shared) sendTrainingFeedback(shared, feedback).catch(() => {});
      const next = await updateHistoryItem(id, {
        feedback,
        syncState: tokenRef.current ? 'pending' : 'local',
      });
      setHistory(next);
      syncNow({ restore: false }).catch(() => {});
    },
    [syncNow]
  );

  const removeDiagnosis = useCallback(
    async (id) => {
      const next = await removeHistoryItem(id);
      setHistory(next);
      await recordDeletion({ ids: [String(id)] });
    },
    [recordDeletion]
  );

  /** Erase the whole notebook: diagnoses and logged work (tasks stay). */
  const clearNotebook = useCallback(async () => {
    await clearHistory();
    await saveJournal([]);
    setHistory([]);
    setJournal([]);
    await recordDeletion({ all: true });
  }, [recordDeletion]);

  const addActivity = useCallback(async (activity) => {
    const entry = { id: newLocalId('act'), at: new Date().toISOString(), ...activity };
    const next = [entry, ...(await getJournal())];
    await saveJournal(next);
    setJournal(next);
    return entry;
  }, []);

  const removeActivity = useCallback(async (id) => {
    const next = (await getJournal()).filter((a) => a.id !== id);
    await saveJournal(next);
    setJournal(next);
  }, []);

  // ---------------------------------------------------------------- plots
  // Plots live inside the farm profile: { id, name, crop, areaM2|null }.
  const addPlot = useCallback(
    async (plot) => {
      const current = (await getFarm()) || farm || {};
      const entry = { id: newLocalId('plot'), name: plot.name, crop: plot.crop, areaM2: plot.areaM2 ?? null };
      const crops = current.crops?.includes(plot.crop) ? current.crops : [...(current.crops || []), plot.crop];
      await saveFarmProfile({ ...current, crops, plots: [...(current.plots || []), entry] });
      return entry;
    },
    [farm, saveFarmProfile]
  );

  const removePlot = useCallback(
    async (id) => {
      const current = (await getFarm()) || farm || {};
      await saveFarmProfile({ ...current, plots: (current.plots || []).filter((p) => p.id !== id) });
    },
    [farm, saveFarmProfile]
  );

  // ---------------------------------------------------------------- tasks
  const addTask = useCallback(async ({ title, due, plotId = null, source = 'manual', diagnosisId = null }) => {
    const entry = { id: newLocalId('task'), title, due, plotId, source, diagnosisId, done: false, notificationId: null };
    entry.notificationId = await scheduleTaskReminder(entry);
    const next = [...(await getTasks()), entry];
    await saveTasks(next);
    setTasks(next);
    return entry;
  }, []);

  const toggleTask = useCallback(async (id) => {
    const list = await getTasks();
    const next = await Promise.all(
      list.map(async (t) => {
        if (t.id !== id) return t;
        const done = !t.done;
        if (done) await cancelTaskReminder(t.notificationId);
        return { ...t, done, notificationId: done ? null : await scheduleTaskReminder(t) };
      })
    );
    await saveTasks(next);
    setTasks(next);
  }, []);

  const removeTask = useCallback(async (id) => {
    const list = await getTasks();
    const gone = list.find((t) => t.id === id);
    if (gone) await cancelTaskReminder(gone.notificationId);
    const next = list.filter((t) => t.id !== id);
    await saveTasks(next);
    setTasks(next);
  }, []);

  const logout = useCallback(async () => {
    await clearStoredProfile();
    setProfileUsername('');
    tokenRef.current = null;
    setAuthToken(null);
    await saveAuthToken(null);
  }, []);

  const value = useMemo(
    () => ({
      language,
      updateLanguage,
      history,
      journal,
      farm,
      saveFarmProfile,
      addPlot,
      removePlot,
      tasks,
      addTask,
      toggleTask,
      removeTask,
      guides,
      addDiagnosis,
      setDiagnosisFeedback,
      removeDiagnosis,
      clearNotebook,
      addActivity,
      removeActivity,
      loading,
      authToken,
      login,
      logout,
      profileUsername,
      syncProfileUsername,
      syncNow,
      syncStatus,
      lastRestoreCount,
      photoQueue,
      queuePhoto,
      removeQueuedPhoto,
      runQueue,
      sharePhotos,
      setSharePhotos,
    }),
    [
      language,
      updateLanguage,
      history,
      journal,
      farm,
      saveFarmProfile,
      addPlot,
      removePlot,
      tasks,
      addTask,
      toggleTask,
      removeTask,
      guides,
      addDiagnosis,
      setDiagnosisFeedback,
      removeDiagnosis,
      clearNotebook,
      addActivity,
      removeActivity,
      loading,
      authToken,
      login,
      logout,
      profileUsername,
      syncProfileUsername,
      syncNow,
      syncStatus,
      lastRestoreCount,
      photoQueue,
      queuePhoto,
      removeQueuedPhoto,
      runQueue,
      sharePhotos,
      setSharePhotos,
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
