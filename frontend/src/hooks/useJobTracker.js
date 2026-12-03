import { useState, useEffect, useCallback } from 'react';

const SAVED_STORAGE_KEY = 'ia_saved_jobs_v1';
const APPLIED_STORAGE_KEY = 'ia_applied_jobs_v1';
const NOTES_STORAGE_KEY = 'ia_job_notes_v1';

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

export function exportJobsToCsv(jobs, filename = 'internships-tracker.csv', notesMap = {}) {
  if (!jobs || jobs.length === 0) return;
  const escapeCsv = (val) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    return `"${str.replace(/"/g, '""')}"`;
  };
  const headers = [
    'Company',
    'Role',
    'Location',
    'Job Type',
    'Degree Level',
    'Salary',
    'Visa Status',
    'Stage',
    'Personal Note',
    'Apply URL',
  ];
  const rows = jobs.map((job) => {
    const key = getJobKey(job);
    const note = (notesMap && notesMap[key]) || '';
    return [
      escapeCsv(job.company),
      escapeCsv(job.role),
      escapeCsv(job.location),
      escapeCsv(job.job_type),
      escapeCsv(job.degree_level || ''),
      escapeCsv(job.salary),
      escapeCsv(job.visa_status),
      escapeCsv(job.stage || 'Saved'),
      escapeCsv(note),
      escapeCsv(job.url),
    ].join(',');
  });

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

export function downloadJsonFile(payload, filename) {
  const jsonContent = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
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
  const [notesMap, setNotesMap] = useState(() => readStorage(NOTES_STORAGE_KEY, {}));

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

  useEffect(() => {
    try {
      window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notesMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [notesMap]);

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

  const getNote = useCallback((internship) => {
    const key = getJobKey(internship);
    return (key && notesMap[key]) || '';
  }, [notesMap]);

  const updateNote = useCallback((internship, text) => {
    const key = getJobKey(internship);
    if (!key) return;
    const cleaned = String(text ?? '').trim();
    setNotesMap((prev) => {
      const next = { ...prev };
      if (!cleaned) {
        delete next[key];
      } else {
        next[key] = cleaned.slice(0, 300);
      }
      return next;
    });
  }, []);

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

  const exportBackupJson = useCallback(
    (preferences = null) => {
      const dateStr = new Date().toISOString().slice(0, 10);
      const payload = {
        app: 'internship-aggregator',
        version: 2,
        exportedAt: new Date().toISOString(),
        saved: savedMap,
        applied: appliedMap,
        notes: notesMap,
        ...(preferences ? { preferences } : {}),
      };
      downloadJsonFile(payload, `internship-tracker-backup-${dateStr}.json`);
    },
    [savedMap, appliedMap, notesMap]
  );

  const importBackupJson = useCallback((rawData) => {
    if (!rawData || typeof rawData !== 'object') {
      throw new Error('Invalid backup file format. Expected a JSON object.');
    }
    const incomingSaved = rawData.saved && typeof rawData.saved === 'object' ? rawData.saved : null;
    const incomingApplied = rawData.applied && typeof rawData.applied === 'object' ? rawData.applied : null;
    const incomingNotes = rawData.notes && typeof rawData.notes === 'object' ? rawData.notes : null;

    if (!incomingSaved && !incomingApplied && !incomingNotes) {
      throw new Error('Backup JSON must contain "saved", "applied", or "notes" records.');
    }

    let savedAdded = 0;
    let appliedAdded = 0;

    if (incomingSaved) {
      setSavedMap((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(incomingSaved)) {
          if (v && typeof v === 'object' && (v.company || v.role || v.url)) {
            if (!next[k]) savedAdded += 1;
            next[k] = v;
          }
        }
        return next;
      });
    }

    if (incomingApplied) {
      setAppliedMap((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(incomingApplied)) {
          if (v && typeof v === 'object' && (v.company || v.role || v.url)) {
            if (!next[k]) appliedAdded += 1;
            next[k] = {
              ...v,
              stage: APPLICATION_STAGES.includes(v.stage) ? v.stage : 'Applied',
            };
          }
        }
        return next;
      });
    }

    if (incomingNotes) {
      setNotesMap((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(incomingNotes)) {
          if (typeof v === 'string' && v.trim()) {
            next[k] = v.trim().slice(0, 300);
          }
        }
        return next;
      });
    }

    return {
      savedAdded,
      appliedAdded,
      importedSavedCount: incomingSaved ? Object.keys(incomingSaved).length : 0,
      importedAppliedCount: incomingApplied ? Object.keys(incomingApplied).length : 0,
      importedNotesCount: incomingNotes ? Object.keys(incomingNotes).length : 0,
      preferences: rawData.preferences || null,
    };
  }, []);

  return {
    savedMap,
    appliedMap,
    notesMap,
    savedList: Object.values(savedMap),
    appliedList: Object.values(appliedMap),
    savedCount: Object.keys(savedMap).length,
    appliedCount: Object.keys(appliedMap).length,
    isSaved,
    isApplied,
    getAppliedStage,
    getNote,
    updateNote,
    toggleSave,
    toggleApplied,
    updateAppliedStage,
    exportBackupJson,
    importBackupJson,
  };
}
