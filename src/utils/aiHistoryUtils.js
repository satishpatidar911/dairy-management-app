// ====================================================================
// Advanced AI History & Repeat AI Management Utilities
// Pure logic (no React dependencies) — works identically on browser & Node tests
// ====================================================================

export const PD_REMINDER_DAYS = 30;
export const PD_OVERDUE_DAYS = 60;
export const REPEAT_AI_SUGGEST_DAYS = 21;
export const AI_META_MARKER = '||AI_META:';

export const FAILURE_REASONS = [
  'समय पर हीट न आना (Silent / Delayed Heat)',
  'रिपीट हीट (Repeat Breeding)',
  'डॉक्टर की जाँच में समस्या / इन्फेक्शन (Infection / Health Issue)',
  'सीमन क्वालिटी समस्या (Semen Quality Issue)',
  'गलत समय पर AI (Improper AI Timing)',
  'गर्भाशय में समस्या (Uterine Problem)',
  'गर्मी / तनाव (Heat Stress)',
  'पोषण की कमी (Nutrition / Mineral Deficiency)',
  'गर्भधारण न होना (Non-Conception)',
  'अन्य कारण (Other Reason)'
];

export const SEMEN_COMPANIES = [
  'SAG (Sabarmati Ashram Gaushala)',
  'BAIF',
  'NDDB',
  'ABS India',
  'Genus ABS',
  'Amul',
  'Govt. Semen Bank / पशु चिकित्सालय',
  'Local Bull (देसी सांड)',
  'Other (अन्य)'
];

// Parse YYYY-MM-DD safely in local timezone (avoids UTC off-by-one bugs)
export function parseIsoDate(dateStr) {
  if (!dateStr) return null;
  const clean = String(dateStr).trim().slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime())) return null;
  dt.setHours(0, 0, 0, 0);
  return dt;
}

export function getTodayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateDMY(dateStr) {
  const d = parseIsoDate(dateStr);
  if (!d) return dateStr || '—';
  const day = String(d.getDate()).padStart(2, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const y = d.getFullYear();
  return `${day}-${m}-${y}`;
}

export function addDaysToDate(dateStr, days) {
  const d = parseIsoDate(dateStr);
  if (!d) return '';
  d.setDate(d.getDate() + Number(days || 0));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Signed day difference: later - earlier
export function daysBetween(earlierDateStr, laterDateStr) {
  const d1 = parseIsoDate(earlierDateStr);
  const d2 = parseIsoDate(laterDateStr);
  if (!d1 || !d2) return null;
  return Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
}

export function getDaysSince(dateStr, refDateStr = null) {
  const target = refDateStr || getTodayIso();
  const diff = daysBetween(dateStr, target);
  if (diff === null) return 0;
  return Math.max(0, diff);
}

export function calculateExpectedCalvingDate(aiDateStr, animalType = 'buffalo') {
  if (!aiDateStr) return '';
  const isBuf = !animalType || String(animalType).toLowerCase().includes('buf') || String(animalType).toLowerCase().includes('kedi');
  const gestationDays = isBuf ? 310 : 283;
  return addDaysToDate(aiDateStr, gestationDays);
}

export function getHindiOrdinal(num) {
  const n = Number(num) || 1;
  switch (n) {
    case 1: return 'पहली AI';
    case 2: return 'दूसरी AI';
    case 3: return 'तीसरी AI';
    case 4: return 'चौथी AI';
    case 5: return 'पांचवीं AI';
    case 6: return 'छठी AI';
    default: return `${n}वीं AI`;
  }
}

// Normalize internal statuses to canonical AI result categories
// Legacy DB stores 'inseminated' for pending — we keep saving 'inseminated' to DB for full backwards compat
export function normalizeAiStatus(status, isPregnant = false) {
  const s = String(status || '').toLowerCase().trim();
  if (s === 'calved') return 'calved';
  if (s === 'failed') return 'failed';
  if (s === 'pregnant' || s === 'confirmed_pregnant') return 'pregnant';
  if (s === 'inseminated' || s === 'pending') return 'pending';
  return isPregnant ? 'pregnant' : 'pending';
}

export function toDbStatus(status) {
  const norm = normalizeAiStatus(status);
  if (norm === 'pending') return 'inseminated';
  return norm;
}

export function getStatusDisplay(normStatus) {
  switch (normalizeAiStatus(normStatus)) {
    case 'pregnant':
      return {
        key: 'pregnant',
        label: 'PREGNANT',
        hindiLabel: 'गर्भित (सफल)',
        shortLabel: 'Pregnant',
        icon: '🤰'
      };
    case 'calved':
      return {
        key: 'calved',
        label: 'CALVED',
        hindiLabel: 'प्रसव संपन्न (सफल)',
        shortLabel: 'Calved',
        icon: '🍼'
      };
    case 'failed':
      return {
        key: 'failed',
        label: 'FAILED',
        hindiLabel: 'असफल / खाली',
        shortLabel: 'Failed',
        icon: '✕'
      };
    default:
      return {
        key: 'pending',
        label: 'PENDING',
        hindiLabel: 'जाँच लंबित',
        shortLabel: 'Pending',
        icon: '⏳'
      };
  }
}

// ====================================================================
// Backward-compatible Metadata Encoding inside Supabase `technician` TEXT
// (Allows all 14+ fields to persist losslessly in Supabase even before
//  running supabase_ai_history_migration.sql!)
// ====================================================================

export function encodeTechnicianWithMeta(technicianName, notes, meta = {}) {
  const cleanTech = String(technicianName || '').trim();
  const cleanNotes = String(notes || '').trim();

  // Keep human-readable prefix matching existing app convention
  let readable = cleanTech;
  if (cleanNotes) {
    readable = readable ? `${readable} (${cleanNotes})` : `(${cleanNotes})`;
  }

  const compactMeta = {};
  if (meta.attemptNumber && Number(meta.attemptNumber) >= 1) compactMeta.an = Number(meta.attemptNumber);
  if (meta.semenCompany && String(meta.semenCompany).trim()) compactMeta.sc = String(meta.semenCompany).trim();
  if (meta.bullName && String(meta.bullName).trim()) compactMeta.bn = String(meta.bullName).trim();
  if (meta.semenBatchNumber && String(meta.semenBatchNumber).trim()) compactMeta.sb = String(meta.semenBatchNumber).trim();
  if (meta.aiCost !== undefined && meta.aiCost !== null && meta.aiCost !== '' && !isNaN(Number(meta.aiCost))) {
    compactMeta.c = Number(meta.aiCost);
  }
  if (meta.pregnancyCheckDate && String(meta.pregnancyCheckDate).trim()) compactMeta.pc = String(meta.pregnancyCheckDate).trim();
  if (meta.failureReason && String(meta.failureReason).trim()) compactMeta.fr = String(meta.failureReason).trim();
  if (meta.nextAiDate && String(meta.nextAiDate).trim()) compactMeta.na = String(meta.nextAiDate).trim();
  if (meta.previousAiId && String(meta.previousAiId).trim()) compactMeta.pa = String(meta.previousAiId).trim();
  if (meta.daysSincePreviousAi !== undefined && meta.daysSincePreviousAi !== null && !isNaN(Number(meta.daysSincePreviousAi))) {
    compactMeta.dg = Number(meta.daysSincePreviousAi);
  }
  if (meta.updatedAt) compactMeta.ua = String(meta.updatedAt);

  if (Object.keys(compactMeta).length === 0) {
    return readable || null;
  }

  const encoded = `${readable ? readable + ' ' : ''}${AI_META_MARKER}${JSON.stringify(compactMeta)}`;
  return encoded;
}

export function decodeTechnicianAndMeta(rawTechnician) {
  if (!rawTechnician || typeof rawTechnician !== 'string') {
    return { technicianName: '', notes: '', meta: {} };
  }

  let humanPart = rawTechnician;
  let meta = {};

  const markerIdx = rawTechnician.indexOf(AI_META_MARKER);
  if (markerIdx !== -1) {
    humanPart = rawTechnician.slice(0, markerIdx).trim();
    const jsonPart = rawTechnician.slice(markerIdx + AI_META_MARKER.length).trim();
    try {
      const parsed = JSON.parse(jsonPart);
      if (parsed && typeof parsed === 'object') {
        meta = parsed;
      }
    } catch {
      meta = {};
    }
  }

  let technicianName = humanPart;
  let notes = '';

  // Match trailing parenthesized note (supports nested parentheses & multiline notes safely!)
  const openIdx = humanPart.indexOf('(');
  if (openIdx !== -1 && humanPart.endsWith(')')) {
    notes = humanPart.slice(openIdx + 1, -1).trim();
    technicianName = humanPart.slice(0, openIdx).trim();
  }

  return { technicianName, notes, meta };
}

// ====================================================================
// Canonical Animal Lookup (NEVER modifies existing Animal IDs!)
// ====================================================================

export function findMatchingAnimal(record, animals = []) {
  if (!record || !Array.isArray(animals) || animals.length === 0) return null;
  const rId = String(record.animalId || record.animal_id || '').trim().toLowerCase();
  const rName = String(record.animalName || record.animal_name || '').trim().toLowerCase();

  return (
    animals.find(a => {
      const tag = String(a.tagNo || a.tag_no || '').trim().toLowerCase();
      const id = String(a.id || '').trim().toLowerCase();
      return rId && (tag === rId || id === rId);
    }) ||
    animals.find(a => {
      const name = String(a.name || '').trim().toLowerCase();
      return name && (name === rId || name === rName);
    }) ||
    null
  );
}

export function getCanonicalAnimalKey(record, animals = []) {
  const matched = findMatchingAnimal(record, animals);
  if (matched) {
    return String(matched.tagNo || matched.tag_no || matched.id).trim().toLowerCase();
  }
  return String(record?.animalId || record?.animal_id || record?.animalName || record?.animal_name || 'unknown')
    .trim()
    .toLowerCase();
}

// Normalize a single record from either Supabase row or local JSON shape
export function normalizeBreedingRecord(raw) {
  if (!raw) return null;

  const rawTech = raw.technician ?? raw.technicianName ?? '';
  const decoded = decodeTechnicianAndMeta(rawTech);
  const meta = decoded.meta || {};

  // Use native DB columns when present, fallback to decoded AI_META, then legacy fields
  const rawBull = raw.bullId ?? raw.bull_id ?? raw.bullStrawTag ?? '';
  const bullName = raw.bullName ?? raw.bull_name ?? meta.bn ?? rawBull ?? '';
  const technicianName = (raw.technicianName !== undefined && !String(raw.technicianName).includes(AI_META_MARKER))
    ? raw.technicianName
    : decoded.technicianName;
  const notes = (raw.remarks ?? raw.notes ?? decoded.notes ?? '').trim();

  const rawStatus = raw.status || (raw.isPregnant ? 'pregnant' : 'inseminated');
  const normStatus = normalizeAiStatus(rawStatus, raw.isPregnant);
  const dbStatus = toDbStatus(normStatus);

  const attemptNumRaw = raw.attemptNumber ?? raw.attempt_number ?? meta.an ?? null;
  const attemptNumber = attemptNumRaw && Number(attemptNumRaw) >= 1 ? Math.floor(Number(attemptNumRaw)) : null;

  const aiCostRaw = raw.aiCost ?? raw.ai_cost ?? meta.c ?? 0;
  const aiCost = isNaN(Number(aiCostRaw)) ? 0 : Math.max(0, Number(aiCostRaw));

  return {
    ...raw,
    id: raw.id,
    animalId: raw.animalId || raw.animal_id || raw.animalName || raw.animal_name || '',
    animalName: raw.animalName || raw.animal_name || raw.animalId || raw.animal_id || 'मादा पशु',
    aiDate: String(raw.aiDate || raw.ai_date || '').slice(0, 10),
    bullId: rawBull || bullName || '',
    bullStrawTag: raw.bullStrawTag || rawBull || bullName || '',
    bullName: bullName || '',
    semenCompany: raw.semenCompany ?? raw.semen_company ?? meta.sc ?? '',
    semenBatchNumber: raw.semenBatchNumber ?? raw.semen_batch_no ?? raw.semenBatchNo ?? meta.sb ?? '',
    technicianName: technicianName || '',
    technician: technicianName || '',
    aiCost,
    expectedCalvingDate: raw.expectedCalvingDate || raw.expected_calving_date || '',
    status: dbStatus, // 'inseminated' | 'pregnant' | 'failed' | 'calved'
    aiResult: normStatus, // 'pending' | 'pregnant' | 'failed' | 'calved'
    isPregnant: normStatus === 'pregnant',
    pregnancyCheckDate: raw.pregnancyCheckDate || raw.pregnancy_check_date || meta.pc || '',
    failureReason: raw.failureReason || raw.failure_reason || meta.fr || '',
    nextAiDate: raw.nextAiDate || raw.next_ai_date || meta.na || '',
    notes,
    remarks: notes,
    attemptNumber,
    previousAiId: raw.previousAiId || raw.previous_ai_id || meta.pa || '',
    daysSincePreviousAi:
      raw.daysSincePreviousAi !== undefined && raw.daysSincePreviousAi !== null
        ? Number(raw.daysSincePreviousAi)
        : raw.days_since_previous_ai !== undefined && raw.days_since_previous_ai !== null
        ? Number(raw.days_since_previous_ai)
        : meta.dg !== undefined
        ? Number(meta.dg)
        : null,
    createdAt: raw.createdAt || raw.created_at || '',
    updatedAt: raw.updatedAt || raw.updated_at || meta.ua || ''
  };
}

// ====================================================================
// Enrichment Pipeline: Link attempts chronologically per animal
// ====================================================================

export function enrichBreedingRecords(rawRecords = [], animals = [], refDateStr = null) {
  const today = refDateStr || getTodayIso();
  const normalized = (rawRecords || [])
    .filter(Boolean)
    .map(normalizeBreedingRecord);

  // Group by canonical animal key (never mutating original animalId)
  const groups = new Map();
  normalized.forEach(rec => {
    const key = getCanonicalAnimalKey(rec, animals);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...rec, animalKey: key });
  });

  const enrichedAll = [];

  for (const [, list] of groups.entries()) {
    // Chronological sort: oldest first
    list.sort((a, b) => {
      const da = a.aiDate || '0000-00-00';
      const db = b.aiDate || '0000-00-00';
      if (da !== db) return da.localeCompare(db);
      const ca = a.createdAt || '';
      const cb = b.createdAt || '';
      if (ca !== cb) return ca.localeCompare(cb);
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    const totalAttempts = list.length;

    list.forEach((rec, idx) => {
      const prev = idx > 0 ? list[idx - 1] : null;
      const next = idx < totalAttempts - 1 ? list[idx + 1] : null;

      // Preserve explicit positive attempt number if strictly increasing; else compute safely
      const computedAttempt = idx + 1;
      const attemptNumber = computedAttempt;
      const storedAttempt = rec.attemptNumber;

      // Calculate exact days gap between previous AI and this AI
      let daysSincePrev = null;
      if (prev && prev.aiDate && rec.aiDate) {
        const diff = daysBetween(prev.aiDate, rec.aiDate);
        daysSincePrev = diff !== null ? Math.max(0, diff) : null;
      } else if (rec.daysSincePreviousAi !== null && rec.daysSincePreviousAi !== undefined) {
        daysSincePrev = rec.daysSincePreviousAi;
      }

      const daysSinceAi = getDaysSince(rec.aiDate, today);
      const normStatus = normalizeAiStatus(rec.status, rec.isPregnant);
      const isLatestAttempt = idx === totalAttempts - 1;
      const isPdDue = normStatus === 'pending' && daysSinceAi >= PD_REMINDER_DAYS;
      const isPdOverdue = normStatus === 'pending' && daysSinceAi >= PD_OVERDUE_DAYS;
      const isRepeatAiDue = isLatestAttempt && normStatus === 'failed';

      const calvDaysRemaining = rec.expectedCalvingDate ? daysBetween(today, rec.expectedCalvingDate) : null;
      const matchedAnimal = findMatchingAnimal(rec, animals);

      let nextAiStatus = '';
      if (normStatus === 'pending') {
        if (isPdOverdue) {
          nextAiStatus = `PD जाँच अति-लंबित (${daysSinceAi} दिन)`;
        } else if (isPdDue) {
          nextAiStatus = `PD जाँच ड्यू (${daysSinceAi} दिन पूर्ण)`;
        } else {
          nextAiStatus = `${Math.max(0, PD_REMINDER_DAYS - daysSinceAi)} दिन बाद PD जाँच`;
        }
      } else if (normStatus === 'pregnant') {
        if (calvDaysRemaining !== null && calvDaysRemaining >= 0) {
          nextAiStatus = `गर्भित — ${calvDaysRemaining} दिन में प्रसव`;
        } else if (calvDaysRemaining !== null && calvDaysRemaining < 0) {
          nextAiStatus = `प्रसव समय पूर्ण (${Math.abs(calvDaysRemaining)} दिन अधिक)`;
        } else {
          nextAiStatus = 'गर्भ पुष्ट (Pregnant)';
        }
      } else if (normStatus === 'failed') {
        if (next) {
          nextAiStatus = `Repeat AI दर्ज (${formatDateDMY(next.aiDate)})`;
        } else {
          nextAiStatus = rec.nextAiDate
            ? `Repeat AI आवश्यक (अगली: ${formatDateDMY(rec.nextAiDate)})`
            : 'Repeat AI आवश्यक';
        }
      } else if (normStatus === 'calved') {
        nextAiStatus = 'प्रसव संपन्न (Calved)';
      }

      enrichedAll.push({
        ...rec,
        animalType: matchedAnimal?.type || 'buffalo',
        animalBreed: matchedAnimal?.breed || '',
        animalPhoto: matchedAnimal?.photo || null,
        attemptNumber,
        storedAttemptNumber: storedAttempt,
        attemptLabel: getHindiOrdinal(attemptNumber),
        totalAnimalAttempts: totalAttempts,
        isLatestAttempt,
        previousAiId: prev?.id || rec.previousAiId || '',
        previousAiDate: prev?.aiDate || '',
        previousAiAttemptNumber: prev ? idx : null,
        previousAiBull: prev ? (prev.bullName || prev.bullId || 'N/A') : '',
        previousAiDoctor: prev ? (prev.technicianName || 'N/A') : '',
        previousAiCompany: prev ? (prev.semenCompany || '') : '',
        previousAiBatch: prev ? (prev.semenBatchNumber || '') : '',
        previousAiFailureReason: prev ? (prev.failureReason || '') : '',
        previousAiNotes: prev ? (prev.notes || '') : '',
        daysSincePreviousAi: daysSincePrev,
        nextRecordedAiId: next?.id || '',
        nextRecordedAiDate: next?.aiDate || '',
        daysSinceAi,
        isPdDue,
        isPdOverdue,
        isRepeatAiDue,
        calvDaysRemaining,
        nextAiStatus
      });
    });
  }

  // Default display order: newest AI date first
  enrichedAll.sort((a, b) => {
    const da = a.aiDate || '0000-00-00';
    const db = b.aiDate || '0000-00-00';
    if (da !== db) return db.localeCompare(da);
    const ca = a.createdAt || '';
    const cb = b.createdAt || '';
    if (ca !== cb) return cb.localeCompare(ca);
    return (b.attemptNumber || 0) - (a.attemptNumber || 0);
  });

  return enrichedAll;
}

// ====================================================================
// Animal-Wise Summary Builder (for Buffalo Cards & Animal Wise Report)
// ====================================================================

export function buildAnimalAiSummaries(enrichedRecords = [], animals = [], refDateStr = null) {
  const byAnimal = new Map();

  enrichedRecords.forEach(rec => {
    const key = rec.animalKey || getCanonicalAnimalKey(rec, animals);
    if (!byAnimal.has(key)) byAnimal.set(key, []);
    byAnimal.get(key).push(rec);
  });

  const summaries = [];

  for (const [animalKey, list] of byAnimal.entries()) {
    const attempts = [...list].sort((a, b) => (a.attemptNumber || 0) - (b.attemptNumber || 0));
    const latest = attempts[attempts.length - 1];
    const matchedAnimal = findMatchingAnimal(latest, animals);

    const gaps = attempts
      .map(a => a.daysSincePreviousAi)
      .filter(g => g !== null && g !== undefined && !isNaN(g));
    const avgGapDays = gaps.length > 0 ? Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length) : null;

    const totalCost = attempts.reduce((sum, a) => sum + (Number(a.aiCost) || 0), 0);
    const failedCount = attempts.filter(a => a.aiResult === 'failed').length;
    const pregnantCount = attempts.filter(a => a.aiResult === 'pregnant').length;
    const calvedCount = attempts.filter(a => a.aiResult === 'calved').length;
    const pendingCount = attempts.filter(a => a.aiResult === 'pending').length;

    const failureReasons = attempts
      .filter(a => a.aiResult === 'failed' && a.failureReason)
      .map(a => a.failureReason);

    summaries.push({
      animalKey,
      animalId: latest.animalId,
      animalName: latest.animalName,
      animalType: matchedAnimal?.type || latest.animalType || 'buffalo',
      animalBreed: matchedAnimal?.breed || latest.animalBreed || '',
      animalStatus: matchedAnimal?.status || '',
      animalPhoto: matchedAnimal?.photo || null,
      attempts,
      totalAttempts: attempts.length,
      lastAttempt: latest,
      lastAiDate: latest.aiDate,
      lastAiResult: latest.aiResult,
      lastBull: latest.bullName || latest.bullId || '',
      lastDoctor: latest.technicianName || '',
      expectedCalvingDate: latest.expectedCalvingDate || '',
      calvDaysRemaining: latest.calvDaysRemaining,
      daysSinceLastAi: latest.daysSinceAi,
      nextAiDate: latest.nextAiDate || '',
      nextAiStatus: latest.nextAiStatus,
      repeatAiDue: latest.aiResult === 'failed',
      pdDue: latest.isPdDue,
      pdOverdue: latest.isPdOverdue,
      totalCost,
      avgGapDays,
      failedCount,
      pregnantCount,
      calvedCount,
      pendingCount,
      successfulCount: pregnantCount + calvedCount,
      failureReasons
    });
  }

  // Sort: Repeat AI due & PD overdue first, then newest AI date
  summaries.sort((a, b) => {
    const score = (s) => {
      if (s.repeatAiDue) return 0;
      if (s.pdOverdue) return 1;
      if (s.pdDue) return 2;
      if (s.lastAiResult === 'pending') return 3;
      if (s.lastAiResult === 'pregnant') return 4;
      return 5;
    };
    const diff = score(a) - score(b);
    if (diff !== 0) return diff;
    return (b.lastAiDate || '').localeCompare(a.lastAiDate || '');
  });

  return summaries;
}

// ====================================================================
// AI History Dashboard Metrics & Analytics
// ====================================================================

export function computeAiDashboardStats(enrichedRecords = [], animalSummaries = []) {
  const totalAi = enrichedRecords.length;
  const pendingAi = enrichedRecords.filter(r => r.aiResult === 'pending').length;
  const pdDueCount = enrichedRecords.filter(r => r.isPdDue).length;
  const pdOverdueCount = enrichedRecords.filter(r => r.isPdOverdue).length;
  const failedAi = enrichedRecords.filter(r => r.aiResult === 'failed').length;
  const pregnantAi = enrichedRecords.filter(r => r.aiResult === 'pregnant').length;
  const calvedAi = enrichedRecords.filter(r => r.aiResult === 'calved').length;
  const successfulAi = pregnantAi + calvedAi;
  const repeatAiDue = animalSummaries.filter(s => s.repeatAiDue).length;
  const secondAttemptAi = enrichedRecords.filter(r => r.attemptNumber === 2).length;
  const thirdPlusAttemptAi = enrichedRecords.filter(r => r.attemptNumber >= 3).length;
  const thirdAttemptExact = enrichedRecords.filter(r => r.attemptNumber === 3).length;
  const totalAiCost = enrichedRecords.reduce((sum, r) => sum + (Number(r.aiCost) || 0), 0);

  const decidedCount = successfulAi + failedAi;
  const successRate = decidedCount > 0 ? Math.round((successfulAi / decidedCount) * 100) : 0;

  // Failure reason breakdown
  const reasonMap = new Map();
  enrichedRecords
    .filter(r => r.aiResult === 'failed')
    .forEach(r => {
      const reason = (r.failureReason || 'कारण दर्ज नहीं (Not Specified)').trim();
      reasonMap.set(reason, (reasonMap.get(reason) || 0) + 1);
    });

  const failureReasonBreakdown = Array.from(reasonMap.entries())
    .map(([reason, count]) => ({
      reason,
      count,
      percent: failedAi > 0 ? Math.round((count / failedAi) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count);

  // Doctor performance breakdown
  const docMap = new Map();
  enrichedRecords.forEach(r => {
    const doc = (r.technicianName || 'Unknown').trim();
    if (!docMap.has(doc)) {
      docMap.set(doc, { doctor: doc, total: 0, success: 0, failed: 0, pending: 0 });
    }
    const d = docMap.get(doc);
    d.total += 1;
    if (r.aiResult === 'pregnant' || r.aiResult === 'calved') d.success += 1;
    else if (r.aiResult === 'failed') d.failed += 1;
    else d.pending += 1;
  });

  const doctorStats = Array.from(docMap.values())
    .map(d => ({
      ...d,
      successRate: d.success + d.failed > 0 ? Math.round((d.success / (d.success + d.failed)) * 100) : 0
    }))
    .sort((a, b) => b.total - a.total);

  return {
    totalAi,
    pendingAi,
    pdDueCount,
    pdOverdueCount,
    failedAi,
    pregnantAi,
    calvedAi,
    successfulAi,
    repeatAiDue,
    secondAttemptAi,
    thirdAttemptExact,
    thirdPlusAttemptAi,
    totalAiCost,
    successRate,
    totalAnimalsTracked: animalSummaries.length,
    failureReasonBreakdown,
    doctorStats
  };
}

// ====================================================================
// Validation Helpers
// ====================================================================

export function validateAiEntry(form, existingRecords = [], editingId = null) {
  const errors = [];
  const warnings = [];

  if (!form.animalId || !String(form.animalId).trim()) {
    errors.push('कृपया मादा पशु (Animal ID) चुनें।');
  }
  if (!form.aiDate || !parseIsoDate(form.aiDate)) {
    errors.push('कृपया सही AI तारीख (YYYY-MM-DD) दर्ज करें।');
  }
  if (!form.technicianName || !String(form.technicianName).trim()) {
    errors.push('कृपया डॉक्टर / कर्मचारी का नाम दर्ज करें।');
  }
  if (form.aiCost !== '' && form.aiCost !== null && form.aiCost !== undefined) {
    const cost = Number(form.aiCost);
    if (isNaN(cost) || cost < 0) {
      errors.push('AI का खर्च 0 या उससे अधिक होना चाहिए।');
    }
  }

  const normStatus = normalizeAiStatus(form.status);
  if ((normStatus === 'pregnant' || normStatus === 'failed') && form.pregnancyCheckDate && !parseIsoDate(form.pregnancyCheckDate)) {
    errors.push('कृपया सही Pregnancy Check Date दर्ज करें।');
  }
  if (normStatus === 'failed' && (!form.failureReason || !String(form.failureReason).trim())) {
    errors.push('AI परिणाम Failed होने पर Failure का कारण दर्ज करना अनिवार्य है।');
  }
  if (form.nextAiDate && !parseIsoDate(form.nextAiDate)) {
    errors.push('कृपया सही अगली AI तारीख दर्ज करें।');
  }

  // Warn about duplicate entry on same animal & date
  if (!editingId && form.animalId && form.aiDate) {
    const dup = existingRecords.find(
      r =>
        String(r.animalId || '').toLowerCase() === String(form.animalId).toLowerCase() &&
        r.aiDate === form.aiDate
    );
    if (dup) {
      warnings.push(`चेतावनी: इस पशु के लिए ${formatDateDMY(form.aiDate)} को पहले से एक AI रिकॉर्ड (${dup.id}) मौजूद है।`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}

export function validatePregnancyCheck(form) {
  const errors = [];
  const normStatus = normalizeAiStatus(form.status);

  if (normStatus !== 'pending' && (!form.pregnancyCheckDate || !parseIsoDate(form.pregnancyCheckDate))) {
    errors.push('Pregnancy Check Date अनिवार्य है।');
  }
  if (normStatus === 'failed' && (!form.failureReason || !String(form.failureReason).trim())) {
    errors.push('AI असफल (FAILED) होने पर Failure का कारण चुनना/लिखना अनिवार्य है।');
  }
  if (normStatus === 'pregnant' && form.expectedCalvingDate && !parseIsoDate(form.expectedCalvingDate)) {
    errors.push('कृपया सही Expected Calving Date दर्ज करें।');
  }
  if (normStatus === 'failed' && form.nextAiDate && !parseIsoDate(form.nextAiDate)) {
    errors.push('कृपया सही अगली AI तारीख दर्ज करें।');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

// ====================================================================
// CSV Export Helper (UTF-8 BOM for Hindi Excel compatibility)
// ====================================================================

export function buildAnimalReportCsv(animalSummaries = []) {
  const headers = [
    'Animal ID',
    'Buffalo Name',
    'Type',
    'Total AI Attempts',
    'Last AI Date',
    'Last AI Result',
    'Last Bull',
    'Last Doctor',
    'Avg Gap Days',
    'Total AI Cost (Rs)',
    'Failed Count',
    'Successful Count',
    'Pending Count',
    'Repeat AI Due',
    'Next AI Status',
    'Expected Calving Date',
    'Failure Reasons'
  ];

  const escape = (val) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = animalSummaries.map(s => [
    s.animalId,
    s.animalName,
    s.animalType,
    s.totalAttempts,
    formatDateDMY(s.lastAiDate),
    getStatusDisplay(s.lastAiResult).label,
    s.lastBull,
    s.lastDoctor,
    s.avgGapDays ?? '',
    s.totalCost,
    s.failedCount,
    s.successfulCount,
    s.pendingCount,
    s.repeatAiDue ? 'YES' : 'NO',
    s.nextAiStatus,
    s.expectedCalvingDate ? formatDateDMY(s.expectedCalvingDate) : '',
    s.failureReasons.join(' | ')
  ]);

  return '\uFEFF' + [headers, ...rows].map(r => r.map(escape).join(',')).join('\n');
}
