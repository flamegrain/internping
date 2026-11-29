import { useState, useEffect, useCallback } from 'react';

const SAVED_STORAGE_KEY = 'ia_saved_jobs_v1';
const APPLIED_STORAGE_KEY = 'ia_applied_jobs_v1';

export const APPLICATION_STAGES = ['Applied', 'OA', 'Interview', 'Offer', 'Rejected'];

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

export function exportJobsToCsv(jobs, filename = 'internships-tracker.csv') {
  if (!jobs || jobs.length === 0) return;
  const escapeCsv = (val) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    return `"${str.replace(/"/g, '""')}"`;
  };
  const headers = ['Company', 'Role', 'Location', 'Job Type', 'Salary', 'Visa Status', 'Stage', 'Apply URL'];
  const rows = jobs.map((job) => [
    escapeCsv(job.company),
    escapeCsv(job.role),
    escapeCsv(job.location),
    escapeCsv(job.job_type),
    escapeCsv(job.salary),
    escapeCsv(job.visa_status),
    escapeCsv(job.stage || 'Saved'),
    escapeCsv(job.url),
  ].join(','));

  const csvContent = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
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

  const getAppliedStage = useCallback((internship) => {
    const key = getJobKey(internship);
    return (key && appliedMap[key]?.stage) || 'Applied';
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
        next[key] = { ...internship, stage: 'Applied', appliedAt: new Date().toISOString() };
      }
      return next;
    });
  }, []);

  const updateAppliedStage = useCallback((internship, stage) => {
    const key = getJobKey(internship);
    if (!key) return;
    setAppliedMap((prev) => {
      if (!prev[key]) return prev;
      return {
        ...prev,
        [key]: { ...prev[key], stage },
      };
    });
  }, []);

  return {
    savedList: Object.values(savedMap),
    appliedList: Object.values(appliedMap),
    savedCount: Object.keys(savedMap).length,
    appliedCount: Object.keys(appliedMap).length,
    isSaved,
    isApplied,
    getAppliedStage,
    toggleSave,
    toggleApplied,
    updateAppliedStage,
  };
}
