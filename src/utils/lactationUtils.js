// ====================================================================
// Advanced Milking Details & Lactation Management Utilities
// Pure JS (no React dependencies) — works identically in Browser & Node tests
// ====================================================================

export const DEFAULT_COW_DRY_DAYS = 305;
export const DEFAULT_BUFFALO_DRY_DAYS = 300;
export const APPROACHING_DRY_THRESHOLD_DAYS = 30;
export const RECENT_EVENT_WINDOW_DAYS = 30;
export const MILK_LACTATION_META_MARKER = '||LAC_META:';

export const STOP_MILKING_REASONS = [
  'Planned Dry Period before Calving (प्रसव से पहले निर्धारित सूखा काल)',
  'Natural Dry Off / Milk Yield Dropped (स्वाभाविक रूप से दूध सूखना)',
  'Advanced Pregnancy Rest (गर्भावस्था के अंतिम महीनों का विश्राम)',
  'Health / Mastitis / Treatment (स्वास्थ्य / थनैला रोग / इलाज)',
  'Low Milk Yield (कम दूध उत्पादन)',
  'Animal Sold / Transferred (पशु बिक्री / स्थानांतरण)',
  'Other Reason (अन्य कारण)'
];

export const MILKING_STATUS_OPTIONS = [
  { id: 'milking', label: 'Milking (दुधारू)' },
  { id: 'dry', label: 'Dry (सूखी)' },
  { id: 'pregnant', label: 'Pregnant (गाभिन)' },
  { id: 'sold', label: 'Sold (बिका हुआ)' }
];

// ====================================================================
// Safe Local Date Helpers (avoids UTC off-by-one bugs!)
// ====================================================================

export function parseIsoDate(dateStr) {
  if (!dateStr) return null;
  const s = String(dateStr).trim().slice(0, 10);
  // Also support DD/MM/YYYY or DD-MM-YYYY gracefully
  if (/^\d{2}[\/\-]\d{2}[\/\-]\d{4}$/.test(s)) {
    const [dd, mm, yyyy] = s.split(/[\/\-]/).map(Number);
    const dt = new Date(yyyy, mm - 1, dd);
    if (isNaN(dt.getTime()) || dt.getFullYear() !== yyyy || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) return null;
    dt.setHours(0, 0, 0, 0);
    return dt;
  }
  const parts = s.split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime()) || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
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

export function toIsoDate(dateStr) {
  const dt = parseIsoDate(dateStr);
  if (!dt) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateDMY(dateStr) {
  const dt = parseIsoDate(dateStr);
  if (!dt) return '—';
  const day = String(dt.getDate()).padStart(2, '0');
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const y = dt.getFullYear();
  return `${day}/${m}/${y}`;
}

export function addDaysToDate(dateStr, days) {
  const dt = parseIsoDate(dateStr);
  if (!dt) return '';
  dt.setDate(dt.getDate() + Number(days || 0));
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Signed day difference: later - earlier (exact calendar days, DST-safe using UTC midnight math on local Y/M/D)
export function daysBetween(earlierDateStr, laterDateStr) {
  const d1 = parseIsoDate(earlierDateStr);
  const d2 = parseIsoDate(laterDateStr);
  if (!d1 || !d2) return null;
  const u1 = Date.UTC(d1.getFullYear(), d1.getMonth(), d1.getDate());
  const u2 = Date.UTC(d2.getFullYear(), d2.getMonth(), d2.getDate());
  return Math.round((u2 - u1) / (1000 * 60 * 60 * 24));
}

/**
 * Exact Days in Milk calculation:
 * Example: milkStartDate='2026-10-01', refDate='2026-12-27' => 87 Days in Milk.
 * If milkStopDate is provided, freezes counter at (milkStopDate - milkStartDate).
 */
export function calculateDaysInMilk(milkStartDate, milkStopDate = null, refDateStr = null) {
  if (!milkStartDate) return 0;
  const endStr = milkStopDate || refDateStr || getTodayIso();
  const diff = daysBetween(milkStartDate, endStr);
  if (diff === null) return 0;
  return Math.max(0, diff);
}

export function calculateDaysRemainingToDry(plannedDryDate, milkStopDate = null, refDateStr = null) {
  if (!plannedDryDate || milkStopDate) return null;
  const diff = daysBetween(refDateStr || getTodayIso(), plannedDryDate);
  return diff;
}

export function calculateDaysDry(drySinceDate, refDateStr = null) {
  if (!drySinceDate) return null;
  const diff = daysBetween(drySinceDate, refDateStr || getTodayIso());
  if (diff === null) return null;
  return Math.max(0, diff);
}

export function getDefaultDryDays(animalType = 'buffalo') {
  return String(animalType || '').toLowerCase().includes('cow')
    ? DEFAULT_COW_DRY_DAYS
    : DEFAULT_BUFFALO_DRY_DAYS;
}

export function getOrdinalLabel(num) {
  const n = Number(num) || 0;
  if (n <= 0) return '—';
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

export function isMilkingCandidateAnimal(animal) {
  if (!animal) return false;
  const type = String(animal.type || '').toLowerCase().trim();
  const gender = String(animal.gender || '').toLowerCase().trim();
  if (type === 'keda' || gender === 'male') return false;
  return type === 'cow' || type === 'buffalo' || type === 'kedi' || type === 'heifer' || !type;
}

export function isAdultDairyAnimal(animal) {
  if (!animal) return false;
  const type = String(animal.type || '').toLowerCase().trim();
  const status = String(animal.status || '').toLowerCase().trim();
  if (type === 'keda' || type === 'kedi' || status === 'keda' || status === 'kedi' || status === 'heifer') {
    return false;
  }
  return type === 'cow' || type === 'buffalo';
}

export function isEveningShift(shiftVal) {
  const s = String(shiftVal || '').toLowerCase().trim();
  return s.includes('ev') || s === 'night' || s.includes('शाम');
}

export function normalizeAnimalStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  if (s === 'dry') return 'dry';
  if (s === 'pregnant' || s === 'confirmed_pregnant') return 'pregnant';
  if (s === 'sold') return 'sold';
  if (s === 'sick') return 'sick';
  if (s === 'keda') return 'keda';
  if (s === 'kedi' || s === 'heifer') return 'kedi';
  return 'milking';
}

// ====================================================================
// Backward-compatible Lactation Metadata Encoding in milk_entries.notes
// (Ensures lactationId/lactationNo survive in Supabase even before migration!)
// ====================================================================

export function encodeMilkNotesWithLactation(notes, meta = {}) {
  const cleanNotes = stripLactationMeta(notes || '');
  const compact = {};
  if (meta.lactationId) compact.lid = String(meta.lactationId);
  if (meta.lactationNo !== undefined && meta.lactationNo !== null && meta.lactationNo !== '') {
    compact.lno = Number(meta.lactationNo);
  }
  if (meta.permanentAnimalId) compact.aid = String(meta.permanentAnimalId);
  if (Object.keys(compact).length === 0) return cleanNotes || null;
  const encoded = `${MILK_LACTATION_META_MARKER}${JSON.stringify(compact)}`;
  return cleanNotes ? `${cleanNotes} ${encoded}` : encoded;
}

export function stripLactationMeta(notes) {
  if (!notes) return '';
  const idx = String(notes).indexOf(MILK_LACTATION_META_MARKER);
  return idx === -1 ? String(notes).trim() : String(notes).slice(0, idx).trim();
}

export function decodeMilkEntryMeta(entry) {
  if (!entry) return {};
  let meta = {};
  const rawNotes = entry.notes || '';
  const idx = String(rawNotes).indexOf(MILK_LACTATION_META_MARKER);
  if (idx !== -1) {
    try {
      const jsonStr = String(rawNotes).slice(idx + MILK_LACTATION_META_MARKER.length).trim();
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === 'object') {
        meta = {
          lactationId: parsed.lid || null,
          lactationNo: parsed.lno !== undefined ? Number(parsed.lno) : null,
          permanentAnimalId: parsed.aid || null
        };
      }
    } catch {
      // ignore corrupt meta marker
    }
  }
  return {
    lactationId: entry.lactationId || entry.lactation_id || meta.lactationId || null,
    lactationNo: entry.lactationNo ?? entry.lactation_no ?? meta.lactationNo ?? null,
    permanentAnimalId: entry.permanentAnimalId || entry.permanent_animal_id || meta.permanentAnimalId || null,
    cleanNotes: stripLactationMeta(rawNotes)
  };
}

// ====================================================================
// Normalization & Matching Helpers
// ====================================================================

export function normalizeLactationRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const calvingDate = toIsoDate(raw.calvingDate || raw.calving_date) || null;
  // Milking starts from delivery / calving date unless a separate milkStartDate was recorded
  const milkStartDate = toIsoDate(raw.milkStartDate || raw.milk_start_date) || calvingDate || null;
  const milkStopDate = toIsoDate(raw.milkStopDate || raw.milk_stop_date) || null;
  const animalType = String(raw.animalType || raw.animal_type || 'buffalo').toLowerCase();
  const plannedDryDays = raw.plannedDryDays ?? raw.planned_dry_days ?? getDefaultDryDays(animalType);
  const rawPlannedDryDate = toIsoDate(raw.plannedDryDate || raw.planned_dry_date) || null;
  const plannedDryDate = rawPlannedDryDate || (milkStartDate && Number(plannedDryDays) > 0 ? addDaysToDate(milkStartDate, Number(plannedDryDays)) : null);

  let status = String(raw.status || 'active').toLowerCase().trim();
  if (milkStopDate && status === 'active') status = 'dry';
  if (!['active', 'dry', 'completed'].includes(status)) status = milkStopDate ? 'dry' : 'active';

  const totalLactationDays = milkStartDate && milkStopDate
    ? calculateDaysInMilk(milkStartDate, milkStopDate)
    : (raw.totalLactationDays ?? raw.total_lactation_days ?? null);

  return {
    id: raw.id || `LAC-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`,
    animalId: String(raw.animalId || raw.animal_id || '').trim(),
    tagNo: String(raw.tagNo || raw.tag_no || '').trim(),
    animalName: String(raw.animalName || raw.animal_name || '').trim(),
    animalType,
    lactationNumber: Math.max(1, Number(raw.lactationNumber ?? raw.lactation_number ?? 1)),
    calvingDate,
    milkStartDate,
    milkStopDate,
    plannedDryDays: Number(plannedDryDays) > 0 ? Number(plannedDryDays) : null,
    plannedDryDate,
    morningStartTime: raw.morningStartTime || raw.morning_start_time || '05:30',
    eveningStartTime: raw.eveningStartTime || raw.evening_start_time || '17:30',
    lastMorningMilk: Number(raw.lastMorningMilk ?? raw.last_morning_milk ?? 0),
    lastEveningMilk: Number(raw.lastEveningMilk ?? raw.last_evening_milk ?? 0),
    totalLactationDays: totalLactationDays !== null && totalLactationDays !== undefined ? Number(totalLactationDays) : null,
    stopReason: raw.stopReason || raw.stop_reason || '',
    stopRemarks: raw.stopRemarks || raw.stop_remarks || '',
    status,
    notes: raw.notes || '',
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.updated_at || new Date().toISOString()
  };
}

export function doesMilkEntryMatchAnimal(entry, animal) {
  if (!entry || !animal) return false;
  if ((entry.entryMode || entry.entry_mode) === 'bulk_total') return false;
  const eAid = String(entry.animalId || entry.animal_id || '').toLowerCase().trim();
  if (!eAid || eAid === 'cow-bulk' || eAid === 'buf-bulk' || eAid === 'general') return false;

  const decoded = decodeMilkEntryMeta(entry);
  const permId = String(animal.id || '').toLowerCase().trim();
  const tagNo = String(animal.tagNo || animal.tag_no || '').toLowerCase().trim();
  const name = String(animal.name || '').toLowerCase().trim();
  const ePerm = String(decoded.permanentAnimalId || '').toLowerCase().trim();
  const eName = String(entry.animalName || entry.animal_name || '').toLowerCase().trim();

  if (ePerm && permId && ePerm === permId) return true;
  if (permId && eAid === permId) return true;
  if (tagNo && eAid === tagNo) return true;
  if (name && name.length >= 3 && eName && eName === name && !eAid) return true;
  return false;
}

export function doesMilkEntryBelongToLactation(entry, lac, animal) {
  if (!entry || !lac) return false;
  if ((entry.entryMode || entry.entry_mode) === 'bulk_total') return false;
  const decoded = decodeMilkEntryMeta(entry);

  if (decoded.lactationId) {
    return decoded.lactationId === lac.id;
  }

  if (animal && !doesMilkEntryMatchAnimal(entry, animal)) return false;
  if (!animal && decoded.permanentAnimalId && decoded.permanentAnimalId !== lac.animalId) return false;

  if (decoded.lactationNo && Number(decoded.lactationNo) === Number(lac.lactationNumber)) {
    return true;
  }

  // Fallback date-window matching for legacy entries saved without lactationId
  const entryDate = toIsoDate(entry.date);
  if (!entryDate || !lac.milkStartDate) return false;
  if (entryDate < lac.milkStartDate) return false;
  if (lac.milkStopDate && entryDate > lac.milkStopDate) return false;
  return true;
}

export function findDuplicateMilkEntry(milkEntries = [], { animalId, tagNo, date, shift, entryMode = 'animal_wise', excludeId = null }) {
  if (entryMode !== 'animal_wise') return null;
  const targetDate = toIsoDate(date);
  const targetShift = isEveningShift(shift) ? 'evening' : 'morning';
  const keys = [animalId, tagNo].map(v => String(v || '').toLowerCase().trim()).filter(Boolean);
  if (!targetDate || keys.length === 0) return null;

  return (milkEntries || []).find(m => {
    if (excludeId && m.id === excludeId) return false;
    if ((m.entryMode || m.entry_mode || 'animal_wise') !== 'animal_wise') return false;
    if (toIsoDate(m.date) !== targetDate) return false;
    const mShift = isEveningShift(m.shift) ? 'evening' : 'morning';
    if (mShift !== targetShift) return false;
    const mAid = String(m.animalId || m.animal_id || '').toLowerCase().trim();
    const decoded = decodeMilkEntryMeta(m);
    const mPerm = String(decoded.permanentAnimalId || '').toLowerCase().trim();
    return keys.includes(mAid) || (mPerm && keys.includes(mPerm));
  }) || null;
}

export function findActiveLactationForAnimal(lactationRecords = [], animal) {
  if (!animal) return null;
  const aId = String(animal.id || '').toLowerCase().trim();
  const aTag = String(animal.tagNo || animal.tag_no || '').toLowerCase().trim();
  const matches = (lactationRecords || [])
    .map(normalizeLactationRecord)
    .filter(Boolean)
    .filter(l => {
      const lAid = String(l.animalId || '').toLowerCase().trim();
      const lTag = String(l.tagNo || '').toLowerCase().trim();
      return (aId && lAid === aId) || (aTag && (lAid === aTag || lTag === aTag));
    })
    .filter(l => l.status === 'active' && !l.milkStopDate)
    .sort((a, b) => b.lactationNumber - a.lactationNumber);

  return matches[0] || null;
}

export function getNextLactationNumber(lactationRecords = [], animal) {
  if (!animal) return 1;
  const aId = String(animal.id || '').toLowerCase().trim();
  const aTag = String(animal.tagNo || animal.tag_no || '').toLowerCase().trim();
  const existingNums = (lactationRecords || [])
    .filter(l => {
      const lAid = String(l.animalId || l.animal_id || '').toLowerCase().trim();
      const lTag = String(l.tagNo || l.tag_no || '').toLowerCase().trim();
      return (aId && lAid === aId) || (aTag && (lAid === aTag || lTag === aTag));
    })
    .map(l => Number(l.lactationNumber ?? l.lactation_number ?? 0));

  const maxFromLac = existingNums.length > 0 ? Math.max(...existingNums) : 0;
  const animalLacNo = Number(animal.lactationNo ?? animal.lactation_no ?? 0);
  return Math.max(maxFromLac, animalLacNo) + 1;
}

// ====================================================================
// Aggregation Engine: Builds Complete Animal Milking Profile + History
// ====================================================================

export function computeLactationMetrics(lac, animal, allMilkEntries = [], refDateStr = null) {
  const refDate = refDateStr || getTodayIso();
  const norm = normalizeLactationRecord(lac);
  const matchingEntries = (allMilkEntries || []).filter(e => doesMilkEntryBelongToLactation(e, norm, animal));

  // Group entries by date so daily total = morning + evening
  const byDate = new Map();
  let totalMilk = 0;
  let morningTotal = 0;
  let eveningTotal = 0;
  let fatWeightedSum = 0;
  let fatQtySum = 0;
  let simpleFatSum = 0;
  let simpleFatCount = 0;
  let maxFat = null;
  let minFat = null;

  matchingEntries.forEach(entry => {
    const d = toIsoDate(entry.date);
    const qty = Number(entry.quantity || 0);
    const fat = Number(entry.fat || 0);
    const snf = Number(entry.snf || 0);
    const ev = isEveningShift(entry.shift);

    totalMilk += qty;
    if (ev) eveningTotal += qty;
    else morningTotal += qty;

    if (fat > 0) {
      simpleFatSum += fat;
      simpleFatCount += 1;
      if (qty > 0) {
        fatWeightedSum += fat * qty;
        fatQtySum += qty;
      }
      if (maxFat === null || fat > maxFat) maxFat = fat;
      if (minFat === null || fat < minFat) minFat = fat;
    }

    if (d) {
      if (!byDate.has(d)) {
        byDate.set(d, { date: d, morning: 0, evening: 0, total: 0, fatSum: 0, fatCount: 0, snfSum: 0, snfCount: 0, entries: [] });
      }
      const bucket = byDate.get(d);
      if (ev) bucket.evening = Number((bucket.evening + qty).toFixed(2));
      else bucket.morning = Number((bucket.morning + qty).toFixed(2));
      bucket.total = Number((bucket.total + qty).toFixed(2));
      if (fat > 0) {
        bucket.fatSum += fat;
        bucket.fatCount += 1;
      }
      if (snf > 0) {
        bucket.snfSum += snf;
        bucket.snfCount += 1;
      }
      bucket.entries.push(entry);
    }
  });

  const dailyHistory = Array.from(byDate.values())
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map(b => ({
      date: b.date,
      morning: b.morning,
      evening: b.evening,
      total: b.total,
      avgFat: b.fatCount > 0 ? Number((b.fatSum / b.fatCount).toFixed(2)) : 0,
      avgSnf: b.snfCount > 0 ? Number((b.snfSum / b.snfCount).toFixed(2)) : 0,
      entriesCount: b.entries.length
    }));

  const recordedDays = dailyHistory.length;
  const peakDay = dailyHistory.reduce((best, cur) => (!best || cur.total > best.total ? cur : best), null);
  const daysInMilk = calculateDaysInMilk(norm.milkStartDate, norm.milkStopDate, refDate);
  const daysRemainingToDry = calculateDaysRemainingToDry(norm.plannedDryDate, norm.milkStopDate, refDate);
  const avgDailyMilk = recordedDays > 0
    ? Number((totalMilk / recordedDays).toFixed(2))
    : 0;
  const avgMorningMilk = recordedDays > 0
    ? Number((morningTotal / recordedDays).toFixed(2))
    : 0;
  const avgEveningMilk = recordedDays > 0
    ? Number((eveningTotal / recordedDays).toFixed(2))
    : 0;
  const avgFat = fatQtySum > 0
    ? Number((fatWeightedSum / fatQtySum).toFixed(2))
    : (simpleFatCount > 0 ? Number((simpleFatSum / simpleFatCount).toFixed(2)) : 0);

  return {
    ...norm,
    daysInMilk,
    daysRemainingToDry,
    isApproachingDry: norm.status === 'active' && daysRemainingToDry !== null && daysRemainingToDry <= APPROACHING_DRY_THRESHOLD_DAYS,
    isDryOverdue: norm.status === 'active' && daysRemainingToDry !== null && daysRemainingToDry < 0,
    totalMilk: Number(totalMilk.toFixed(2)),
    morningTotal: Number(morningTotal.toFixed(2)),
    eveningTotal: Number(eveningTotal.toFixed(2)),
    avgDailyMilk,
    avgMorningMilk,
    avgEveningMilk,
    avgFat,
    minFat: minFat !== null ? Number(minFat.toFixed(2)) : 0,
    maxFat: maxFat !== null ? Number(maxFat.toFixed(2)) : 0,
    recordedDays,
    peakDay,
    dailyHistory,
    entriesCount: matchingEntries.length
  };
}

/**
 * Finds the latest REAL delivery date from calves linked to this mother animal.
 * Never overwrites explicitly saved calvingDate/milkStartDate and ignores placeholder/future dates.
 */
export function getLatestCalfDeliveryDate(animal, allAnimals = [], refDateStr = null) {
  if (!animal || !Array.isArray(allAnimals) || allAnimals.length === 0) return null;
  const refDate = refDateStr || getTodayIso();
  const mId = String(animal.id || '').toLowerCase().trim();
  const mTag = String(animal.tagNo || animal.tag_no || '').toLowerCase().trim();
  const mName = String(animal.name || '').toLowerCase().trim();

  const calfDates = allAnimals
    .filter(c => {
      if (!c || c.id === animal.id) return false;
      const cType = String(c.type || '').toLowerCase().trim();
      const cStatus = String(c.status || '').toLowerCase().trim();
      if (cType !== 'keda' && cType !== 'kedi' && cStatus !== 'keda' && cStatus !== 'kedi') return false;
      const cMotherTag = String(c.motherTag || c.mother_tag || '').toLowerCase().trim();
      const cMotherId = String(c.motherId || c.mother_id || '').toLowerCase().trim();
      if (!cMotherTag && !cMotherId) return false;
      if (cMotherTag === 'no' || cMotherTag === 'ghar ki' || cMotherTag === 'none') return false;

      return (
        (mId && (cMotherId === mId || cMotherTag === mId)) ||
        (mTag && (cMotherTag === mTag || cMotherTag.includes(mTag))) ||
        (mName && mName.length >= 3 && (cMotherTag === mName || cMotherTag.includes(mName)))
      );
    })
    .map(c => toIsoDate(c.dob))
    .filter(d => d && d <= refDate)
    .sort((a, b) => (a < b ? 1 : -1));

  return calfDates[0] || null;
}

export function buildAnimalMilkingProfile(animal, lactationRecords = [], milkEntries = [], breedingRecords = [], refDateStr = null, allAnimals = []) {
  const refDate = refDateStr || getTodayIso();
  const aId = String(animal.id || '').toLowerCase().trim();
  const aTag = String(animal.tagNo || animal.tag_no || '').toLowerCase().trim();

  // All persisted lactation records for this animal (chronological)
  const animalLactations = (lactationRecords || [])
    .map(normalizeLactationRecord)
    .filter(Boolean)
    .filter(l => {
      const lAid = String(l.animalId || '').toLowerCase().trim();
      const lTag = String(l.tagNo || '').toLowerCase().trim();
      return (aId && lAid === aId) || (aTag && (lAid === aTag || lTag === aTag));
    })
    .sort((a, b) => a.lactationNumber - b.lactationNumber);

  const enrichedLactations = animalLactations.map(l => computeLactationMetrics(l, animal, milkEntries, refDate));
  const activeLactation = enrichedLactations.filter(l => l.status === 'active' && !l.milkStopDate).slice(-1)[0] || null;
  const previousLactations = enrichedLactations.filter(l => !activeLactation || l.id !== activeLactation.id);
  const lastStoppedLactation = [...enrichedLactations]
    .filter(l => l.milkStopDate)
    .sort((a, b) => (a.milkStopDate < b.milkStopDate ? 1 : -1))[0] || null;

  // All individual milk entries belonging to this animal (even if no lactation record created yet)
  const animalMilkEntries = (milkEntries || [])
    .filter(e => doesMilkEntryMatchAnimal(e, animal))
    .sort((a, b) => {
      const dA = toIsoDate(a.date);
      const dB = toIsoDate(b.date);
      if (dA !== dB) return dA < dB ? -1 : 1;
      return isEveningShift(a.shift) ? 1 : -1;
    });

  // Daily grouped logs across all time
  const dailyMap = new Map();
  let lifetimeMilk = 0;
  let lifetimeFatWeighted = 0;
  let lifetimeFatQty = 0;
  let latestFat = Number(animal.currentFat || animal.current_fat || 0);

  animalMilkEntries.forEach(entry => {
    const d = toIsoDate(entry.date);
    const qty = Number(entry.quantity || 0);
    const fat = Number(entry.fat || 0);
    const snf = Number(entry.snf || 0);
    const ev = isEveningShift(entry.shift);
    const decoded = decodeMilkEntryMeta(entry);

    lifetimeMilk += qty;
    if (fat > 0) {
      latestFat = fat;
      if (qty > 0) {
        lifetimeFatWeighted += fat * qty;
        lifetimeFatQty += qty;
      }
    }

    if (d) {
      if (!dailyMap.has(d)) {
        dailyMap.set(d, {
          date: d,
          morning: 0,
          evening: 0,
          total: 0,
          fatSum: 0,
          fatCount: 0,
          snfSum: 0,
          snfCount: 0,
          lactationNo: decoded.lactationNo || null
        });
      }
      const b = dailyMap.get(d);
      if (ev) b.evening = Number((b.evening + qty).toFixed(2));
      else b.morning = Number((b.morning + qty).toFixed(2));
      b.total = Number((b.total + qty).toFixed(2));
      if (fat > 0) {
        b.fatSum += fat;
        b.fatCount += 1;
      }
      if (snf > 0) {
        b.snfSum += snf;
        b.snfCount += 1;
      }
    }
  });

  const allDailyHistory = Array.from(dailyMap.values())
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map(b => ({
      ...b,
      avgFat: b.fatCount > 0 ? Number((b.fatSum / b.fatCount).toFixed(2)) : 0,
      avgSnf: b.snfCount > 0 ? Number((b.snfSum / b.snfCount).toFixed(2)) : 0
    }));

  // Today's milk (or latest recorded day if none today)
  const todayDaily = allDailyHistory.find(d => d.date === refDate) || null;
  const latestDaily = allDailyHistory.length > 0 ? allDailyHistory[allDailyHistory.length - 1] : null;
  const morningMilk = todayDaily ? todayDaily.morning : (latestDaily ? latestDaily.morning : 0);
  const eveningMilk = todayDaily ? todayDaily.evening : (latestDaily ? latestDaily.evening : 0);
  const currentDailyMilk = todayDaily ? todayDaily.total : (latestDaily ? latestDaily.total : 0);

  // Derive milking profile dates: prefer active lactation -> animal fields -> last stopped lactation -> linked calf DOB
  // Milking starts automatically from Delivery / Calving Date when no separate milkStartDate is set
  const normStatus = normalizeAnimalStatus(animal.status);
  const calfDeliveryDate = getLatestCalfDeliveryDate(animal, allAnimals, refDate);
  const calvingDate = activeLactation?.calvingDate
    || toIsoDate(animal.lastCalvingDate || animal.last_calving_date)
    || lastStoppedLactation?.calvingDate
    || calfDeliveryDate
    || null;
  const milkStartDate = activeLactation?.milkStartDate
    || toIsoDate(animal.milkStartDate || animal.milk_start_date)
    || lastStoppedLactation?.milkStartDate
    || calvingDate
    || null;
  const isDeliveryFromCalf = !(activeLactation?.calvingDate || animal.lastCalvingDate || animal.last_calving_date || lastStoppedLactation?.calvingDate) && !!calfDeliveryDate;
  const drySinceDate = normStatus === 'dry'
    ? (toIsoDate(animal.drySinceDate || animal.dry_since_date) || lastStoppedLactation?.milkStopDate || null)
    : null;
  const plannedDryDays = activeLactation?.plannedDryDays
    || Number(animal.plannedDryDays || animal.planned_dry_days || getDefaultDryDays(animal.type));
  const plannedDryDate = activeLactation?.plannedDryDate
    || (normStatus !== 'dry' && milkStartDate && plannedDryDays > 0 ? addDaysToDate(milkStartDate, plannedDryDays) : null);

  const daysInMilk = activeLactation
    ? activeLactation.daysInMilk
    : (normStatus === 'dry' && milkStartDate && drySinceDate
        ? calculateDaysInMilk(milkStartDate, drySinceDate, refDate)
        : (milkStartDate ? calculateDaysInMilk(milkStartDate, null, refDate) : 0));

  const previousLactationDays = previousLactations.reduce((sum, l) => sum + Number(l.daysInMilk || 0), 0);
  const totalMilkProductionDays = enrichedLactations.length > 0
    ? enrichedLactations.reduce((sum, l) => sum + Number(l.daysInMilk || 0), 0)
    : daysInMilk;

  const daysRemainingToDry = normStatus !== 'dry' && plannedDryDate
    ? calculateDaysRemainingToDry(plannedDryDate, null, refDate)
    : null;
  const daysDry = drySinceDate ? calculateDaysDry(drySinceDate, refDate) : null;

  // Best lactation by total milk produced (or avg daily milk if no milk entries)
  const bestLactation = enrichedLactations.length > 0
    ? enrichedLactations.reduce((best, cur) => {
        if (!best) return cur;
        if (cur.totalMilk !== best.totalMilk) return cur.totalMilk > best.totalMilk ? cur : best;
        return cur.daysInMilk > best.daysInMilk ? cur : best;
      }, null)
    : null;

  // Check breeding / pregnancy status cross-link
  const animalBreeding = (breedingRecords || []).filter(b => {
    const bId = String(b.animalId || b.animal_id || '').toLowerCase().trim();
    return (aId && bId === aId) || (aTag && bId === aTag);
  }).sort((a, b) => new Date(b.aiDate || 0) - new Date(a.aiDate || 0));
  const latestBreeding = animalBreeding[0] || null;

  return {
    animal,
    animalId: animal.id,
    tagNo: animal.tagNo || animal.tag_no || animal.id,
    name: animal.name || 'Animal',
    type: animal.type || 'buffalo',
    breed: animal.breed || '—',
    dob: animal.dob || null,
    status: normStatus,
    lactationNo: activeLactation?.lactationNumber || Number(animal.lactationNo || animal.lactation_no || (enrichedLactations.length > 0 ? enrichedLactations[enrichedLactations.length - 1].lactationNumber : 1)),
    calvingDate,
    isDeliveryFromCalf,
    milkStartDate,
    drySinceDate,
    daysDry,
    plannedDryDays,
    plannedDryDate,
    daysRemainingToDry,
    isApproachingDry: normStatus !== 'dry' && normStatus !== 'sold' && daysRemainingToDry !== null && daysRemainingToDry <= APPROACHING_DRY_THRESHOLD_DAYS,
    isDryOverdue: normStatus !== 'dry' && normStatus !== 'sold' && daysRemainingToDry !== null && daysRemainingToDry < 0,
    morningStartTime: activeLactation?.morningStartTime || animal.morningMilkingTime || animal.morning_milking_time || '05:30',
    eveningStartTime: activeLactation?.eveningStartTime || animal.eveningMilkingTime || animal.evening_milking_time || '17:30',
    morningMilk: Number(morningMilk.toFixed(2)),
    eveningMilk: Number(eveningMilk.toFixed(2)),
    currentDailyMilk: Number(currentDailyMilk.toFixed(2)),
    isTodayMilk: !!todayDaily,
    latestMilkDate: latestDaily?.date || null,
    currentFat: Number(latestFat.toFixed(2)),
    avgLifetimeFat: lifetimeFatQty > 0 ? Number((lifetimeFatWeighted / lifetimeFatQty).toFixed(2)) : 0,
    daysInMilk,
    previousLactationDays,
    totalMilkProductionDays,
    lifetimeMilk: Number(lifetimeMilk.toFixed(2)),
    lifetimeRecordedDays: allDailyHistory.length,
    activeLactation,
    previousLactations,
    lastStoppedLactation,
    lactations: enrichedLactations,
    bestLactation,
    allDailyHistory,
    animalMilkEntries,
    latestBreeding,
    isRecentlyStarted: !!(milkStartDate && normStatus !== 'dry' && normStatus !== 'sold' && (() => {
      const diff = daysBetween(milkStartDate, refDate);
      return diff !== null && diff >= 0 && diff <= RECENT_EVENT_WINDOW_DAYS;
    })()),
    isRecentlyStopped: !!(drySinceDate && normStatus === 'dry' && (() => {
      const diff = daysBetween(drySinceDate, refDate);
      return diff !== null && diff >= 0 && diff <= RECENT_EVENT_WINDOW_DAYS;
    })())
  };
}

// ====================================================================
// Global Dashboard Overview Metrics (All 8 Required Sections!)
// ====================================================================

export function computeMilkingDashboardOverview(animals = [], lactationRecords = [], milkEntries = [], breedingRecords = [], refDateStr = null) {
  const refDate = refDateStr || getTodayIso();
  const adultAnimals = (animals || []).filter(isAdultDairyAnimal);
  const profiles = adultAnimals.map(a => buildAnimalMilkingProfile(a, lactationRecords, milkEntries, breedingRecords, refDate, animals));

  const milkingAnimals = profiles.filter(p => p.status === 'milking');
  const dryAnimals = profiles.filter(p => p.status === 'dry');
  const pregnantAnimals = profiles.filter(p => p.status === 'pregnant');
  const soldAnimals = profiles.filter(p => p.status === 'sold');

  // Active milk entries total for today (individual entries only if present, else sum all milk_entries for today)
  const todayEntries = (milkEntries || []).filter(m => toIsoDate(m.date) === refDate);
  const totalMilkToday = Number(todayEntries.reduce((sum, m) => sum + Number(m.quantity || 0), 0).toFixed(2));
  const morningMilkToday = Number(todayEntries.filter(m => !isEveningShift(m.shift)).reduce((sum, m) => sum + Number(m.quantity || 0), 0).toFixed(2));
  const eveningMilkToday = Number(todayEntries.filter(m => isEveningShift(m.shift)).reduce((sum, m) => sum + Number(m.quantity || 0), 0).toFixed(2));

  // Average Days in Milk (across milking animals that have a Milk Starting Date)
  const milkingWithDates = milkingAnimals.filter(p => p.milkStartDate && p.daysInMilk >= 0);
  const avgDaysInMilk = milkingWithDates.length > 0
    ? Math.round(milkingWithDates.reduce((sum, p) => sum + p.daysInMilk, 0) / milkingWithDates.length)
    : 0;

  const recentlyStarted = profiles
    .filter(p => p.isRecentlyStarted)
    .sort((a, b) => (a.milkStartDate < b.milkStartDate ? 1 : -1));

  const recentlyStopped = profiles
    .filter(p => p.isRecentlyStopped)
    .sort((a, b) => (a.drySinceDate < b.drySinceDate ? 1 : -1));

  const approachingDry = profiles
    .filter(p => p.isApproachingDry)
    .sort((a, b) => (a.daysRemainingToDry ?? 999) - (b.daysRemainingToDry ?? 999));

  // Lactation-wise Milk Production breakdown (1st, 2nd, 3rd, 4th+)
  const lacBuckets = new Map([
    ['1', { key: '1', label: '1st Lactation', animalsCount: 0, totalMilk: 0, todayMilk: 0, avgDaysInMilk: 0, _daysSum: 0, _daysCount: 0 }],
    ['2', { key: '2', label: '2nd Lactation', animalsCount: 0, totalMilk: 0, todayMilk: 0, avgDaysInMilk: 0, _daysSum: 0, _daysCount: 0 }],
    ['3', { key: '3', label: '3rd Lactation', animalsCount: 0, totalMilk: 0, todayMilk: 0, avgDaysInMilk: 0, _daysSum: 0, _daysCount: 0 }],
    ['4+', { key: '4+', label: '4th+ Lactation', animalsCount: 0, totalMilk: 0, todayMilk: 0, avgDaysInMilk: 0, _daysSum: 0, _daysCount: 0 }]
  ]);

  profiles.filter(p => p.status !== 'sold').forEach(p => {
    const bucketKey = p.lactationNo >= 4 ? '4+' : String(Math.max(1, p.lactationNo || 1));
    const bucket = lacBuckets.get(bucketKey);
    bucket.animalsCount += 1;
    bucket.totalMilk = Number((bucket.totalMilk + p.lifetimeMilk).toFixed(2));
    if (p.isTodayMilk) {
      bucket.todayMilk = Number((bucket.todayMilk + p.currentDailyMilk).toFixed(2));
    }
    if (p.milkStartDate && p.status === 'milking') {
      bucket._daysSum += p.daysInMilk;
      bucket._daysCount += 1;
    }
  });

  const lactationWiseProduction = Array.from(lacBuckets.values()).map(b => ({
    key: b.key,
    label: b.label,
    animalsCount: b.animalsCount,
    totalMilk: b.totalMilk,
    todayMilk: b.todayMilk,
    avgDaysInMilk: b._daysCount > 0 ? Math.round(b._daysSum / b._daysCount) : 0
  }));

  return {
    profiles,
    totalAdultAnimals: profiles.length,
    totalMilking: milkingAnimals.length,
    totalDry: dryAnimals.length,
    totalPregnant: pregnantAnimals.length,
    totalSold: soldAnimals.length,
    totalMilkToday,
    morningMilkToday,
    eveningMilkToday,
    avgDaysInMilk,
    milkingWithDatesCount: milkingWithDates.length,
    recentlyStarted,
    recentlyStopped,
    approachingDry,
    lactationWiseProduction
  };
}

// ====================================================================
// Report Generators (for the 5 Required Reports + PDF/Excel Exports)
// ====================================================================

export function buildMonthlyLactationReport(profiles = [], milkEntries = [], yearMonth = null) {
  const targetYm = yearMonth || getTodayIso().slice(0, 7);
  return profiles
    .filter(p => p.status !== 'sold')
    .map(p => {
      const mEntries = p.animalMilkEntries.filter(e => toIsoDate(e.date).startsWith(targetYm));
      const mQty = mEntries.filter(e => !isEveningShift(e.shift)).reduce((s, e) => s + Number(e.quantity || 0), 0);
      const eQty = mEntries.filter(e => isEveningShift(e.shift)).reduce((s, e) => s + Number(e.quantity || 0), 0);
      const total = mQty + eQty;
      const daysRecorded = new Set(mEntries.map(e => toIsoDate(e.date))).size;
      const fatVals = mEntries.map(e => Number(e.fat || 0)).filter(f => f > 0);
      const avgFat = fatVals.length > 0 ? fatVals.reduce((s, v) => s + v, 0) / fatVals.length : 0;

      return {
        animalId: p.tagNo,
        permanentId: p.animalId,
        name: p.name,
        breed: p.breed,
        lactationNo: p.lactationNo,
        status: p.status,
        daysInMilk: p.daysInMilk,
        recordedDays: daysRecorded,
        morningMilk: Number(mQty.toFixed(2)),
        eveningMilk: Number(eQty.toFixed(2)),
        totalMilk: Number(total.toFixed(2)),
        avgDailyMilk: daysRecorded > 0 ? Number((total / daysRecorded).toFixed(2)) : 0,
        avgFat: Number(avgFat.toFixed(2))
      };
    });
}

export function buildAnnualMilkReport(milkEntries = [], year = null) {
  const targetYear = String(year || getTodayIso().slice(0, 4));
  const months = [
    '01', '02', '03', '04', '05', '06',
    '07', '08', '09', '10', '11', '12'
  ];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  return months.map((mm, idx) => {
    const ym = `${targetYear}-${mm}`;
    const list = (milkEntries || []).filter(e => toIsoDate(e.date).startsWith(ym));
    const cow = list.filter(e => String(e.animalType || '').toLowerCase() === 'cow').reduce((s, e) => s + Number(e.quantity || 0), 0);
    const buffalo = list.filter(e => String(e.animalType || '').toLowerCase() !== 'cow').reduce((s, e) => s + Number(e.quantity || 0), 0);
    const morning = list.filter(e => !isEveningShift(e.shift)).reduce((s, e) => s + Number(e.quantity || 0), 0);
    const evening = list.filter(e => isEveningShift(e.shift)).reduce((s, e) => s + Number(e.quantity || 0), 0);
    const total = morning + evening;
    const daysCount = new Set(list.map(e => toIsoDate(e.date))).size;
    const fatVals = list.map(e => Number(e.fat || 0)).filter(f => f > 0);
    const avgFat = fatVals.length > 0 ? fatVals.reduce((s, v) => s + v, 0) / fatVals.length : 0;

    return {
      monthKey: ym,
      month: `${monthNames[idx]} ${targetYear}`,
      daysRecorded: daysCount,
      morningMilk: Number(morning.toFixed(2)),
      eveningMilk: Number(evening.toFixed(2)),
      cowMilk: Number(cow.toFixed(2)),
      buffaloMilk: Number(buffalo.toFixed(2)),
      totalMilk: Number(total.toFixed(2)),
      avgDailyMilk: daysCount > 0 ? Number((total / daysCount).toFixed(2)) : 0,
      avgFat: Number(avgFat.toFixed(2))
    };
  });
}

export function buildLactationComparisonRows(profiles = []) {
  return profiles
    .filter(p => p.lactations.length > 0 || p.lifetimeMilk > 0 || p.status !== 'sold')
    .map(p => {
      const byNum = {};
      p.lactations.forEach(l => {
        byNum[l.lactationNumber] = l;
      });
      const lac1 = byNum[1] || null;
      const lac2 = byNum[2] || null;
      const lac3 = byNum[3] || null;
      const lac4Plus = p.lactations.filter(l => l.lactationNumber >= 4);

      const best = p.bestLactation;
      return {
        animalId: p.tagNo,
        permanentId: p.animalId,
        name: p.name,
        breed: p.breed,
        type: p.type,
        totalLactations: p.lactations.length || (p.lactationNo || 1),
        lac1Milk: lac1 ? lac1.totalMilk : null,
        lac1Days: lac1 ? lac1.daysInMilk : null,
        lac1Avg: lac1 ? lac1.avgDailyMilk : null,
        lac2Milk: lac2 ? lac2.totalMilk : null,
        lac2Days: lac2 ? lac2.daysInMilk : null,
        lac2Avg: lac2 ? lac2.avgDailyMilk : null,
        lac3Milk: lac3 ? lac3.totalMilk : null,
        lac3Days: lac3 ? lac3.daysInMilk : null,
        lac3Avg: lac3 ? lac3.avgDailyMilk : null,
        lac4PlusMilk: lac4Plus.length > 0 ? Number(lac4Plus.reduce((s, l) => s + l.totalMilk, 0).toFixed(2)) : null,
        lac4PlusDays: lac4Plus.length > 0 ? lac4Plus.reduce((s, l) => s + l.daysInMilk, 0) : null,
        bestLactationLabel: best ? `${getOrdinalLabel(best.lactationNumber)} (${best.totalMilk} L / ${best.daysInMilk}d)` : '—',
        bestLactationNo: best ? best.lactationNumber : null,
        lifetimeMilk: p.lifetimeMilk,
        totalProductionDays: p.totalMilkProductionDays
      };
    });
}
