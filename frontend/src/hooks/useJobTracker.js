import { useState, useEffect, useCallback } from 'react';

const SAVED_STORAGE_KEY = 'ia_saved_jobs_v1';
const APPLIED_STORAGE_KEY = 'ia_applied_jobs_v1';

export function getJobKey(internship) {
  if (!internship) return '';
  return internship.canonical_key || internship.url || String(internship.id);
}

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function useJobTracker() {
  const [savedMap, setSavedMap] = useState(() => readStorage(SAVED_STORAGE_KEY, {}));
  const [appliedMap, setAppliedMap] = useState(() => readStorage(APPLIED_STORAGE_KEY, {}));

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedMap]);

  useEffect(() => {
    try {
      window.localStorage.setItem(APPLIED_STORAGE_KEY, JSON.stringify(appliedMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [appliedMap]);

  const isSaved = useCallback((internship) => {
    const key = getJobKey(internship);
    return Boolean(key && savedMap[key]);
  }, [savedMap]);

  const isApplied = useCallback((internship) => {
    const key = getJobKey(internship);
    return Boolean(key && appliedMap[key]);
  }, [appliedMap]);

  const toggleSave = useCallback((internship) => {
    const key = getJobKey(internship);
    if (!key) return;
    setSavedMap((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        next[key] = internship;
      }
      return next;
    });
  }, []);

  const toggleApplied = useCallback((internship) => {
    const key = getJobKey(internship);
    if (!key) return;
    setAppliedMap((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        next[key] = internship;
      }
      return next;
    });
  }, []);

  return {
    savedList: Object.values(savedMap),
    appliedList: Object.values(appliedMap),
    savedCount: Object.keys(savedMap).length,
    appliedCount: Object.keys(appliedMap).length,
    isSaved,
    isApplied,
    toggleSave,
    toggleApplied,
  };
}
