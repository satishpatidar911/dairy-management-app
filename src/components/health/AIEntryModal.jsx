import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Check,
  RotateCcw,
  AlertTriangle,
  ShieldCheck,
  Calendar,
  IndianRupee,
  Clock
} from 'lucide-react';
import { SearchableSelect } from '../common/SearchableSelect';
import {
  FAILURE_REASONS,
  SEMEN_COMPANIES,
  getTodayIso,
  formatDateDMY,
  daysBetween,
  calculateExpectedCalvingDate,
  getHindiOrdinal,
  findMatchingAnimal,
  getCanonicalAnimalKey,
  validateAiEntry,
  addDaysToDate,
  REPEAT_AI_SUGGEST_DAYS
} from '../../utils/aiHistoryUtils';

export const AIEntryModal = ({
  mode = 'add', // 'add' | 'repeat' | 'edit'
  initialRecord = null, // previous record for 'repeat', or record being edited for 'edit'
  animals = [],
  enrichedRecords = [],
  onClose,
  onSave
}) => {
  const femaleAnimalOptions = useMemo(() => {
    return (animals || [])
      .filter(a => a.gender === 'female' || (!a.gender && a.type !== 'keda'))
      .map(a => {
        const tag = a.tagNo || a.tag_no || a.id || '';
        return {
          value: tag,
          label: `${tag} - ${a.name || 'पशु'}`,
          tag,
          name: a.name || 'पशु',
          sublabel: `${a.type === 'cow' ? 'Cow (गाय)' : 'Buffalo (भैंस)'}${a.breed ? ` • ${a.breed}` : ''}`,
          icon: a.type === 'cow' ? '🐄' : '🐃'
        };
      });
  }, [animals]);

  // Suggestions from existing history
  const knownDoctors = useMemo(() => {
    const s = new Set();
    enrichedRecords.forEach(r => {
      if (r.technicianName && r.technicianName.trim()) s.add(r.technicianName.trim());
    });
    return Array.from(s);
  }, [enrichedRecords]);

  const knownBulls = useMemo(() => {
    const s = new Set();
    enrichedRecords.forEach(r => {
      if (r.bullName && r.bullName.trim()) s.add(r.bullName.trim());
      if (r.bullId && r.bullId.trim()) s.add(r.bullId.trim());
    });
    return Array.from(s);
  }, [enrichedRecords]);

  const [form, setForm] = useState({
    animalId: '',
    aiDate: getTodayIso(),
    technicianName: '',
    semenCompany: '',
    bullName: '',
    semenBatchNumber: '',
    aiCost: '',
    status: 'inseminated', // 'inseminated' (Pending) | 'pregnant' | 'failed' | 'calved'
    pregnancyCheckDate: '',
    failureReason: '',
    customFailureReason: '',
    nextAiDate: '',
    expectedCalvingDate: '',
    notes: ''
  });
  const [errors, setErrors] = useState([]);
  const [warnings, setWarnings] = useState([]);

  useEffect(() => {
    const today = getTodayIso();
    if (mode === 'edit' && initialRecord) {
      const isPreset = FAILURE_REASONS.includes(initialRecord.failureReason || '');
      setForm({
        animalId: initialRecord.animalId || '',
        aiDate: initialRecord.aiDate || today,
        technicianName: initialRecord.technicianName || '',
        semenCompany: initialRecord.semenCompany || '',
        bullName: initialRecord.bullName || initialRecord.bullId || '',
        semenBatchNumber: initialRecord.semenBatchNumber || '',
        aiCost: initialRecord.aiCost !== undefined && initialRecord.aiCost !== null ? String(initialRecord.aiCost) : '',
        status: initialRecord.status || 'inseminated',
        pregnancyCheckDate: initialRecord.pregnancyCheckDate || '',
        failureReason: isPreset ? initialRecord.failureReason : (initialRecord.failureReason ? 'अन्य कारण (Other Reason)' : ''),
        customFailureReason: !isPreset && initialRecord.failureReason ? initialRecord.failureReason : '',
        nextAiDate: initialRecord.nextAiDate || '',
        expectedCalvingDate: initialRecord.expectedCalvingDate || '',
        notes: initialRecord.notes || ''
      });
    } else if (mode === 'repeat' && initialRecord) {
      const matched = findMatchingAnimal(initialRecord, animals);
      const calcCalving = calculateExpectedCalvingDate(today, matched?.type || initialRecord.animalType);
      setForm({
        animalId: initialRecord.animalId || '',
        aiDate: today,
        technicianName: initialRecord.technicianName || '',
        semenCompany: initialRecord.semenCompany || '',
        bullName: '',
        semenBatchNumber: '',
        aiCost: initialRecord.aiCost ? String(initialRecord.aiCost) : '',
        status: 'inseminated', // Always starts Pending for new Repeat AI
        pregnancyCheckDate: '',
        failureReason: '',
        customFailureReason: '',
        nextAiDate: '',
        expectedCalvingDate: calcCalving,
        notes: ''
      });
    } else {
      const defaultTag = femaleAnimalOptions[0]?.value || '';
      const matched = findMatchingAnimal({ animalId: defaultTag }, animals);
      setForm({
        animalId: defaultTag,
        aiDate: today,
        technicianName: '',
        semenCompany: '',
        bullName: '',
        semenBatchNumber: '',
        aiCost: '',
        status: 'inseminated', // Default Pending until Pregnancy Check!
        pregnancyCheckDate: '',
        failureReason: '',
        customFailureReason: '',
        nextAiDate: '',
        expectedCalvingDate: calculateExpectedCalvingDate(today, matched?.type || 'buffalo'),
        notes: ''
      });
    }
    setErrors([]);
    setWarnings([]);
  }, [mode, initialRecord, animals, femaleAnimalOptions]);

  // Identify existing history for currently selected animal
  const animalKey = useMemo(() => {
    if (!form.animalId) return '';
    return getCanonicalAnimalKey({ animalId: form.animalId }, animals);
  }, [form.animalId, animals]);

  const animalHistory = useMemo(() => {
    if (!animalKey) return [];
    return enrichedRecords
      .filter(r => r.animalKey === animalKey && (mode !== 'edit' || r.id !== initialRecord?.id))
      .sort((a, b) => (a.attemptNumber || 0) - (b.attemptNumber || 0));
  }, [animalKey, enrichedRecords, mode, initialRecord]);

  const prevAttempt = useMemo(() => {
    if (mode === 'repeat' && initialRecord) return initialRecord;
    if (mode === 'edit' && initialRecord?.previousAiId) {
      return enrichedRecords.find(r => r.id === initialRecord.previousAiId) || null;
    }
    if (animalHistory.length > 0) return animalHistory[animalHistory.length - 1];
    return null;
  }, [mode, initialRecord, animalHistory, enrichedRecords]);

  const computedAttemptNumber = useMemo(() => {
    if (mode === 'edit' && initialRecord?.attemptNumber) return initialRecord.attemptNumber;
    return animalHistory.length + 1;
  }, [mode, initialRecord, animalHistory]);

  const computedGapDays = useMemo(() => {
    if (!prevAttempt?.aiDate || !form.aiDate) return null;
    const diff = daysBetween(prevAttempt.aiDate, form.aiDate);
    return diff !== null ? Math.max(0, diff) : null;
  }, [prevAttempt, form.aiDate]);

  const handleAnimalOrDateChange = (newAnimalId, newAiDate) => {
    const matched = findMatchingAnimal({ animalId: newAnimalId }, animals);
    const calc = calculateExpectedCalvingDate(newAiDate, matched?.type || 'buffalo');
    setForm(prev => ({
      ...prev,
      animalId: newAnimalId,
      aiDate: newAiDate,
      expectedCalvingDate: calc
    }));
  };

  const resolveFailureReason = () => {
    if (form.failureReason === 'अन्य कारण (Other Reason)') {
      return (form.customFailureReason || '').trim() || 'अन्य कारण';
    }
    return (form.failureReason || '').trim();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const matched = findMatchingAnimal({ animalId: form.animalId }, animals);
    const animalName = matched?.name || initialRecord?.animalName || form.animalId;
    const finalFailureReason = form.status === 'failed' ? resolveFailureReason() : '';

    const payload = {
      animalId: form.animalId,
      animalName,
      attemptNumber: computedAttemptNumber,
      aiDate: form.aiDate,
      technicianName: (form.technicianName || '').trim(),
      technician: (form.technicianName || '').trim(),
      semenCompany: (form.semenCompany || '').trim(),
      bullName: (form.bullName || '').trim(),
      bullId: (form.bullName || '').trim(),
      bullStrawTag: (form.bullName || '').trim(),
      semenBatchNumber: (form.semenBatchNumber || '').trim(),
      aiCost: form.aiCost !== '' ? Number(form.aiCost) : 0,
      status: form.status,
      isPregnant: form.status === 'pregnant',
      pregnancyCheckDate: (form.status === 'pregnant' || form.status === 'failed') ? form.pregnancyCheckDate : '',
      failureReason: finalFailureReason,
      nextAiDate: form.status === 'failed' ? (form.nextAiDate || addDaysToDate(form.aiDate, REPEAT_AI_SUGGEST_DAYS)) : form.nextAiDate,
      expectedCalvingDate: form.expectedCalvingDate || calculateExpectedCalvingDate(form.aiDate, matched?.type || 'buffalo'),
      previousAiId: mode === 'edit' ? (initialRecord?.previousAiId || prevAttempt?.id || '') : (prevAttempt?.id || ''),
      daysSincePreviousAi: computedGapDays,
      notes: (form.notes || '').trim(),
      remarks: (form.notes || '').trim()
    };

    const validation = validateAiEntry(payload, enrichedRecords, mode === 'edit' ? initialRecord?.id : null);
    if (!validation.valid) {
      setErrors(validation.errors);
      setWarnings(validation.warnings);
      return;
    }

    setErrors([]);
    setWarnings(validation.warnings);
    onSave(payload, mode, initialRecord);
  };

  const titleText =
    mode === 'repeat'
      ? `Repeat AI दर्ज करें (${initialRecord?.animalName || ''})`
      : mode === 'edit'
      ? `AI रिकॉर्ड सुधारें (${initialRecord?.animalName || ''})`
      : 'नया AI गर्भाधान रिकॉर्ड दर्ज करें';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 text-white flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`p-2 rounded-xl border ${
              mode === 'repeat'
                ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
            }`}>
              {mode === 'repeat' ? <RotateCcw className="w-5 h-5" /> : <Calendar className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black truncate">{titleText}</h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[11px] font-extrabold whitespace-nowrap">
                  #{computedAttemptNumber} ({getHindiOrdinal(computedAttemptNumber)})
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                सभी 14 अनिवार्य AI History विवरण सुरक्षित सेव होंगे
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Previous AI Summary Box (Auto-displayed on Repeat AI or animal with history!) */}
          {prevAttempt && mode !== 'edit' && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/70 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  पिछली AI का रिकॉर्ड (Attempt #{prevAttempt.attemptNumber} — {prevAttempt.attemptLabel})
                </span>
                {computedGapDays !== null && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-black">
                    पिछली AI से अंतर: {computedGapDays} दिन
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-amber-950 dark:text-amber-100">
                <div>
                  <span className="opacity-70 block">तारीख:</span>
                  <strong>{formatDateDMY(prevAttempt.aiDate)}</strong>
                </div>
                <div>
                  <span className="opacity-70 block">Bull / Straw:</span>
                  <strong>{prevAttempt.bullName || prevAttempt.bullId || 'N/A'}</strong>
                </div>
                <div>
                  <span className="opacity-70 block">Doctor:</span>
                  <strong>{prevAttempt.technicianName || 'N/A'}</strong>
                </div>
                <div>
                  <span className="opacity-70 block">परिणाम:</span>
                  <strong className="uppercase">{prevAttempt.aiResult}</strong>
                </div>
              </div>
              {prevAttempt.failureReason && (
                <div className="text-[11px] text-rose-700 dark:text-rose-300 font-bold">
                  पिछला Failure कारण: {prevAttempt.failureReason}
                </div>
              )}
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
                <span>नया रिकॉर्ड अलग Entry के रूप में सेव होगा — पिछली AI History सुरक्षित रहेगी।</span>
              </div>
            </div>
          )}

          {/* Validation Errors & Warnings */}
          {errors.length > 0 && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs space-y-1">
              {errors.map((err, idx) => (
                <div key={idx} className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{err}</span>
                </div>
              ))}
            </div>
          )}
          {warnings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-xs space-y-1">
              {warnings.map((w, idx) => (
                <div key={idx} className="font-semibold">⚠️ {w}</div>
              ))}
            </div>
          )}

          {/* Row 1: Animal Selection & Attempt Number */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                1. Animal ID & भैंस/गाय का नाम *
              </label>
              {mode === 'repeat' || mode === 'edit' ? (
                <div className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs flex items-center justify-between">
                  <div>
                    <strong className="text-slate-900 dark:text-white">{initialRecord?.animalName}</strong>
                    <span className="ml-2 font-mono text-emerald-600 dark:text-emerald-400 font-bold">{form.animalId}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-bold">🔒 ID Locked</span>
                </div>
              ) : (
                <SearchableSelect
                  options={femaleAnimalOptions}
                  value={form.animalId}
                  onChange={(newTag) => handleAnimalOrDateChange(newTag, form.aiDate)}
                  placeholder="-- मादा पशु चुनें --"
                  searchPlaceholder="🔍 नाम या टैग नं. से खोजें..."
                  accentColor="emerald"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                3. Attempt No.
              </label>
              <div className="px-3 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-xs font-black text-emerald-800 dark:text-emerald-300 text-center">
                #{computedAttemptNumber} ({getHindiOrdinal(computedAttemptNumber)})
              </div>
            </div>
          </div>

          {/* Row 2: AI Date & Doctor Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                4. AI की तारीख (AI Date) *
              </label>
              <input
                type="date"
                required
                value={form.aiDate}
                onChange={(e) => handleAnimalOrDateChange(form.animalId, e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                5. डॉक्टर / कर्मचारी का नाम (Doctor / Worker) *
              </label>
              <input
                type="text"
                required
                list="ai-doctor-suggestions"
                placeholder="उदा. BANTI PADA / डॉ. शर्मा"
                value={form.technicianName}
                onChange={(e) => setForm(prev => ({ ...prev, technicianName: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <datalist id="ai-doctor-suggestions">
                {knownDoctors.map(d => <option key={d} value={d} />)}
              </datalist>
            </div>
          </div>

          {/* Row 3: Semen Company, Bull Name/ID, Batch No, AI Cost */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                6. Semen Straw Company
              </label>
              <input
                type="text"
                list="ai-company-suggestions"
                placeholder="उदा. SAG, BAIF, NDDB, ABS..."
                value={form.semenCompany}
                onChange={(e) => setForm(prev => ({ ...prev, semenCompany: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <datalist id="ai-company-suggestions">
                {SEMEN_COMPANIES.map(c => <option key={c} value={c} />)}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                7. Bull Name / Bull ID
              </label>
              <input
                type="text"
                list="ai-bull-suggestions"
                placeholder="उदा. SAH-SUPER-88"
                value={form.bullName}
                onChange={(e) => setForm(prev => ({ ...prev, bullName: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <datalist id="ai-bull-suggestions">
                {knownBulls.map(b => <option key={b} value={b} />)}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                8. Semen Batch Number
              </label>
              <input
                type="text"
                placeholder="उदा. BATCH-2026-A12"
                value={form.semenBatchNumber}
                onChange={(e) => setForm(prev => ({ ...prev, semenBatchNumber: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                <IndianRupee className="w-3.5 h-3.5 text-amber-500" />
                <span>9. AI का खर्च (₹)</span>
              </label>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="उदा. 300"
                value={form.aiCost}
                onChange={(e) => setForm(prev => ({ ...prev, aiCost: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Row 4: AI Result Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              10. AI Result (नई AI हमेशा Pending रखें — जाँच के बाद बदलें)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'inseminated', label: '⏳ Pending (लंबित)', active: 'bg-sky-600 text-white border-sky-500' },
                { id: 'pregnant', label: '🤰 Pregnant (सफल)', active: 'bg-emerald-600 text-white border-emerald-500' },
                { id: 'failed', label: '✕ Failed (असफल)', active: 'bg-rose-600 text-white border-rose-500' },
                { id: 'calved', label: '🍼 Calved (प्रसव)', active: 'bg-teal-600 text-white border-teal-500' }
              ].map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, status: opt.id }))}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    form.status === opt.id
                      ? `${opt.active} shadow-sm`
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Row 5: Conditional Pregnancy Check Date, Failure Reason, Next AI Date, Expected Calving */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                संभावित प्रसव तारीख (Expected Calving)
              </label>
              <input
                type="date"
                value={form.expectedCalvingDate}
                onChange={(e) => setForm(prev => ({ ...prev, expectedCalvingDate: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-emerald-400/70 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {(form.status === 'pregnant' || form.status === 'failed') ? (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  11. Pregnancy Check Date
                </label>
                <input
                  type="date"
                  value={form.pregnancyCheckDate}
                  onChange={(e) => setForm(prev => ({ ...prev, pregnancyCheckDate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  13. अगली AI / PD जाँच तारीख (Optional)
                </label>
                <input
                  type="date"
                  value={form.nextAiDate}
                  onChange={(e) => setForm(prev => ({ ...prev, nextAiDate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}
          </div>

          {/* Failure fields when status === failed */}
          {form.status === 'failed' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-rose-800 dark:text-rose-200 mb-1">
                  12. Failure का कारण (अनिवार्य) *
                </label>
                <select
                  required
                  value={form.failureReason}
                  onChange={(e) => setForm(prev => ({ ...prev, failureReason: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <option value="">-- कारण चुनें --</option>
                  {FAILURE_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              {form.failureReason === 'अन्य कारण (Other Reason)' && (
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    required
                    placeholder="अन्य कारण लिखें..."
                    value={form.customFailureReason}
                    onChange={(e) => setForm(prev => ({ ...prev, customFailureReason: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-rose-800 dark:text-rose-200 mb-1">
                  13. अगली AI की तारीख (Next AI Date)
                </label>
                <input
                  type="date"
                  value={form.nextAiDate}
                  onChange={(e) => setForm(prev => ({ ...prev, nextAiDate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>
          )}

          {/* Row 6: Remarks / Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              14. Remarks / Notes (टिप्पणी / अतिरिक्त विवरण)
            </label>
            <textarea
              rows="2"
              placeholder="हीट लक्षण, दवा, स्ट्रॉ विवरण, डॉक्टर की सलाह..."
              value={form.notes}
              onChange={(e) => setForm(prev => ({ ...prev, notes: e.target.value }))}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Actions */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              रद्द करें (Cancel)
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-md flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <Check className="w-4 h-4" />
              <span>
                {mode === 'repeat'
                  ? `Repeat AI #${computedAttemptNumber} सेव करें`
                  : mode === 'edit'
                  ? 'सुधार सेव करें (Update)'
                  : 'AI रिकॉर्ड सेव करें (Save)'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
