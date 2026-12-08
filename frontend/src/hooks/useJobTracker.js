import { useState, useEffect, useCallback } from 'react';
import {
  getJobRole,
  getJobLocation,
  formatCompanyName,
  formatSalaryLocalized,
  DEGREE_CHIP_LABELS,
  STAGE_LABELS,
} from '../i18n';

const SAVED_STORAGE_KEY = 'ia_saved_jobs_v1';
const APPLIED_STORAGE_KEY = 'ia_applied_jobs_v1';
const NOTES_STORAGE_KEY = 'ia_job_notes_v1';
const DEADLINES_STORAGE_KEY = 'ia_job_deadlines_v1';

export const APPLICATION_STAGES = ['Applied', 'OA', 'Interview', 'Offer', 'Rejected'];

export function getJobKey(internship) {
  if (!internship) return '';
  return internship.canonical_key || internship.url || String(internship.id);
}

export function getDeadlineStatus(dateStr, lang = 'en') {
  if (!dateStr) return null;
  const parts = String(dateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
  const formatted = target.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' });

  if (lang === 'zh') {
    if (diffDays < 0) {
      return { label: `已逾期 ${Math.abs(diffDays)} 天 (${formatted})`, urgency: 'overdue', diffDays };
    }
    if (diffDays === 0) {
      return { label: `今日截止 (${formatted})`, urgency: 'overdue', diffDays };
    }
    if (diffDays <= 3) {
      return { label: `${diffDays} 天后截止 (${formatted})`, urgency: 'soon', diffDays };
    }
    return { label: `截止 ${formatted}`, urgency: 'upcoming', diffDays };
  }

  if (diffDays < 0) {
    return { label: `Overdue ${Math.abs(diffDays)}d (${formatted})`, urgency: 'overdue', diffDays };
  }
  if (diffDays === 0) {
    return { label: `Due Today (${formatted})`, urgency: 'overdue', diffDays };
  }
  if (diffDays <= 3) {
    return { label: `Due in ${diffDays}d (${formatted})`, urgency: 'soon', diffDays };
  }
  return { label: `Due ${formatted}`, urgency: 'upcoming', diffDays };
}

export function formatShareSnippet(internship, lang = 'en') {
  if (!internship) return '';
  const loc = String(getJobLocation(internship, lang))
    .split(';')[0]
    .trim();
  const comp = formatCompanyName(internship.company, lang, false);
  const role = getJobRole(internship, lang);
  const sal = formatSalaryLocalized(internship.salary, lang);
  const parts = [`[${comp}] ${role} (${loc})`];
  if (sal) parts.push(sal);
  if (internship.degree_level) {
    const degMap = DEGREE_CHIP_LABELS[lang] || DEGREE_CHIP_LABELS.en;
    parts.push(`${lang === 'zh' ? '学历' : 'Degree'}: ${degMap[internship.degree_level] || internship.degree_level.toUpperCase()}`);
  }
  parts.push(`${lang === 'zh' ? '投递' : 'Apply'}: ${internship.url}`);
  return parts.join(' • ');
}

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function exportJobsToCsv(
  jobs,
  filename = 'internships-tracker.csv',
  notesMap = {},
  deadlinesMap = {},
  lang = 'en'
) {
  if (!jobs || jobs.length === 0) return;
  const isZh = lang === 'zh';
  const escapeCsv = (val) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    return `"${str.replace(/"/g, '""')}"`;
  };
  const headers = isZh
    ? ['公司', '职位', '地点', '岗位类型', '学历要求', '薪资', '签证状态', '投递阶段', '截止日期', '个人备注', '投递链接']
    : ['Company', 'Role', 'Location', 'Job Type', 'Degree Level', 'Salary', 'Visa Status', 'Stage', 'Next Deadline', 'Personal Note', 'Apply URL'];
  const stageLabels = STAGE_LABELS[lang] || STAGE_LABELS.en;
  const rows = jobs.map((job) => {
    const key = getJobKey(job);
    const note = (notesMap && notesMap[key]) || '';
    const deadline = (deadlinesMap && deadlinesMap[key]) || '';
    const rawStage = job.stage || (isZh ? '已收藏' : 'Saved');
    return [
      escapeCsv(formatCompanyName(job.company, lang, false)),
      escapeCsv(getJobRole(job, lang)),
      escapeCsv(getJobLocation(job, lang)),
      escapeCsv(job.job_type),
      escapeCsv(job.degree_level || ''),
      escapeCsv(formatSalaryLocalized(job.salary, lang)),
      escapeCsv(job.visa_status),
      escapeCsv(stageLabels[rawStage] || rawStage),
      escapeCsv(deadline),
      escapeCsv(note),
      escapeCsv(job.url),
    ].join(',');
  });

  const bom = isZh ? '\uFEFF' : '';
  const csvContent = bom + [headers.join(','), ...rows].join('\n');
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
  const [deadlinesMap, setDeadlinesMap] = useState(() => readStorage(DEADLINES_STORAGE_KEY, {}));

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

  useEffect(() => {
    try {
      window.localStorage.setItem(DEADLINES_STORAGE_KEY, JSON.stringify(deadlinesMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [deadlinesMap]);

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

  const getDeadline = useCallback((internship) => {
    const key = getJobKey(internship);
    return (key && deadlinesMap[key]) || '';
  }, [deadlinesMap]);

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

  const updateDeadline = useCallback((internship, dateStr) => {
    const key = getJobKey(internship);
    if (!key) return;
    const cleaned = String(dateStr ?? '').trim();
    setDeadlinesMap((prev) => {
      const next = { ...prev };
      if (!cleaned) {
        delete next[key];
      } else {
        next[key] = cleaned;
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
        version: 3,
        exportedAt: new Date().toISOString(),
        saved: savedMap,
        applied: appliedMap,
        notes: notesMap,
        deadlines: deadlinesMap,
        ...(preferences ? { preferences } : {}),
      };
      downloadJsonFile(payload, `internship-tracker-backup-${dateStr}.json`);
    },
    [savedMap, appliedMap, notesMap, deadlinesMap]
  );

  const importBackupJson = useCallback((rawData) => {
    if (!rawData || typeof rawData !== 'object') {
      throw new Error('Invalid backup file format. Expected a JSON object.');
    }
    const incomingSaved = rawData.saved && typeof rawData.saved === 'object' ? rawData.saved : null;
    const incomingApplied = rawData.applied && typeof rawData.applied === 'object' ? rawData.applied : null;
    const incomingNotes = rawData.notes && typeof rawData.notes === 'object' ? rawData.notes : null;
    const incomingDeadlines = rawData.deadlines && typeof rawData.deadlines === 'object' ? rawData.deadlines : null;

    if (!incomingSaved && !incomingApplied && !incomingNotes && !incomingDeadlines) {
      throw new Error('Backup JSON must contain "saved", "applied", "notes", or "deadlines" records.');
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

    if (incomingDeadlines) {
      setDeadlinesMap((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(incomingDeadlines)) {
          if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) {
            next[k] = v.trim();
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
    deadlinesMap,
    savedList: Object.values(savedMap),
    appliedList: Object.values(appliedMap),
    savedCount: Object.keys(savedMap).length,
    appliedCount: Object.keys(appliedMap).length,
    isSaved,
    isApplied,
    getAppliedStage,
    getNote,
    getDeadline,
    updateNote,
    updateDeadline,
    toggleSave,
    toggleApplied,
    updateAppliedStage,
    exportBackupJson,
    importBackupJson,
  };
}
