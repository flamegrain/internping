import { useState, useEffect, useCallback } from 'react';

export const USER_PREFS_STORAGE_KEY = 'ia_user_prefs_v1';
export const REPORTED_CLOSED_STORAGE_KEY = 'ia_reported_closed_v1';
export const MUTED_COMPANIES_STORAGE_KEY = 'ia_muted_companies_v1';
export const LAST_VISIT_STORAGE_KEY = 'ia_last_visit_v1';

export const DEFAULT_USER_PREFS = {
  degree_level: '',
  exclude_restricted: false,
  exclude_defense: false,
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
      exclude_defense: Boolean(parsed.exclude_defense),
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
        exclude_defense: Boolean(prefs.exclude_defense),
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

export function useMutedCompanies() {
  const [mutedCompanies, setMutedCompanies] = useState(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(MUTED_COMPANIES_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(MUTED_COMPANIES_STORAGE_KEY, JSON.stringify(mutedCompanies));
    } catch {
      // Ignore storage quota errors
    }
  }, [mutedCompanies]);

  const muteCompany = useCallback((companyName) => {
    const cleaned = String(companyName || '').trim();
    if (!cleaned) return;
    setMutedCompanies((prev) => {
      if (prev.some((c) => c.toLowerCase() === cleaned.toLowerCase())) return prev;
      return [...prev, cleaned];
    });
  }, []);

  const unmuteCompany = useCallback((companyName) => {
    const target = String(companyName || '').trim().toLowerCase();
    setMutedCompanies((prev) => prev.filter((c) => c.toLowerCase() !== target));
  }, []);

  const isCompanyMuted = useCallback(
    (companyName) => {
      const target = String(companyName || '').trim().toLowerCase();
      return Boolean(target && mutedCompanies.some((c) => c.toLowerCase() === target));
    },
    [mutedCompanies]
  );

  const clearMutedCompanies = useCallback(() => {
    setMutedCompanies([]);
  }, []);

  return {
    mutedCompanies,
    mutedCount: mutedCompanies.length,
    muteCompany,
    unmuteCompany,
    isCompanyMuted,
    clearMutedCompanies,
  };
}

export function useLastVisitTracker() {
  const [previousVisitAt] = useState(() => {
    if (typeof window === 'undefined') return null;
    try {
      const stored = window.localStorage.getItem(LAST_VISIT_STORAGE_KEY);
      return stored || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(LAST_VISIT_STORAGE_KEY, new Date().toISOString());
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const isNewSinceLastVisit = useCallback(
    (internship) => {
      if (!internship) return false;
      const rawTs = internship.first_seen_at || internship.posted_at;
      if (!rawTs) return false;
      const jobMs = Date.parse(rawTs);
      if (Number.isNaN(jobMs)) return false;

      if (previousVisitAt) {
        const prevMs = Date.parse(previousVisitAt);
        if (!Number.isNaN(prevMs)) {
          return jobMs > prevMs;
        }
      }
      // First-time visitor fallback: highlight drops discovered in the last 48 hours
      return Date.now() - jobMs <= 48 * 60 * 60 * 1000;
    },
    [previousVisitAt]
  );

  return {
    previousVisitAt,
    isNewSinceLastVisit,
  };
}
