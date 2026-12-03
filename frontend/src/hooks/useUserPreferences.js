import { useState, useEffect, useCallback } from 'react';

export const USER_PREFS_STORAGE_KEY = 'ia_user_prefs_v1';
export const REPORTED_CLOSED_STORAGE_KEY = 'ia_reported_closed_v1';

export const DEFAULT_USER_PREFS = {
  degree_level: '',
  exclude_restricted: false,
};

export function readStoredUserPrefs() {
  if (typeof window === 'undefined') return { ...DEFAULT_USER_PREFS };
  try {
    const raw = window.localStorage.getItem(USER_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_USER_PREFS };
    const parsed = JSON.parse(raw);
    return {
      degree_level: typeof parsed.degree_level === 'string' ? parsed.degree_level : '',
      exclude_restricted: Boolean(parsed.exclude_restricted),
    };
  } catch {
    return { ...DEFAULT_USER_PREFS };
  }
}

export function writeStoredUserPrefs(prefs) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      USER_PREFS_STORAGE_KEY,
      JSON.stringify({
        degree_level: prefs.degree_level || '',
        exclude_restricted: Boolean(prefs.exclude_restricted),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function useReportedClosed() {
  const [reportedMap, setReportedMap] = useState(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(REPORTED_CLOSED_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(REPORTED_CLOSED_STORAGE_KEY, JSON.stringify(reportedMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [reportedMap]);

  const markReportedClosed = useCallback((jobKey, meta = {}) => {
    if (!jobKey) return;
    setReportedMap((prev) => ({
      ...prev,
      [jobKey]: {
        reportedAt: new Date().toISOString(),
        ...meta,
      },
    }));
  }, []);

  const isReportedClosed = useCallback(
    (jobKey) => Boolean(jobKey && reportedMap[jobKey]),
    [reportedMap]
  );

  const clearReportedClosed = useCallback(() => {
    setReportedMap({});
  }, []);

  return {
    reportedMap,
    reportedCount: Object.keys(reportedMap).length,
    markReportedClosed,
    isReportedClosed,
    clearReportedClosed,
  };
}
