import React, { useState, useMemo } from 'react';
import {
  Plus,
  Clock,
  Sparkles,
  CheckCircle2,
  Search,
  Edit3,
  RotateCcw,
  BellRing,
  ClipboardList,
  BarChart3,
  Stethoscope,
  ShieldCheck,
  X,
  Layers,
  AlertTriangle,
  IndianRupee,
  ArrowRight
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AnimalFormModal } from '../animals/AnimalFormModal';
import { AIHistoryModal } from './AIHistoryModal';
import { AIEntryModal } from './AIEntryModal';
import { PregnancyCheckModal } from './PregnancyCheckModal';
import { AIHistoryDashboard } from './AIHistoryDashboard';
import {
  PD_REMINDER_DAYS,
  PD_OVERDUE_DAYS,
  enrichBreedingRecords,
  buildAnimalAiSummaries,
  computeAiDashboardStats,
  formatDateDMY,
  getStatusDisplay,
  findMatchingAnimal
} from '../../utils/aiHistoryUtils';
import { buildAnimalMilkingProfile, getOrdinalLabel } from '../../utils/lactationUtils';
import { StartLactationModal } from '../lactation/StartLactationModal';

export const BreedingTracker = () => {
  const {
    breedingRecords,
    addBreedingRecord,
    updateBreedingRecord,
    animals,
    updateAnimal,
    lactationRecords = [],
    milkEntries = [],
    startNewLactation
  } = useApp();

  // Primary View: 'cards' (Buffalo Breeding Cards) | 'dashboard' (AI History Dashboard) | 'entries' (All Individual AI Entries)
  const [activeView, setActiveView] = useState('cards');

  // Filter / Search inside cards & entries views
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pd_due' | 'repeat' | 'pending' | 'pregnant' | 'failed' | 'calved' | 'multi'
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [entryModal, setEntryModal] = useState({ open: false, mode: 'add', record: null });
  const [pdCheckRecord, setPdCheckRecord] = useState(null);
  const [historyAnimalKey, setHistoryAnimalKey] = useState(null);
  const [calfMother, setCalfMother] = useState(null);
  const [isCalfModalOpen, setIsCalfModalOpen] = useState(false);
  const [lacModalTarget, setLacModalTarget] = useState(null); // { profile, breedingRecord }

  // Toast feedback
  const [toast, setToast] = useState('');
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3800);
  };

  // Enriched chronological AI history & analytics (derived non-destructively from existing DB records!)
  const enrichedRecords = useMemo(
    () => enrichBreedingRecords(breedingRecords || [], animals || []),
    [breedingRecords, animals]
  );

  const animalSummaries = useMemo(
    () => buildAnimalAiSummaries(enrichedRecords, animals || []),
    [enrichedRecords, animals]
  );

  const dashboardStats = useMemo(
    () => computeAiDashboardStats(enrichedRecords, animalSummaries),
    [enrichedRecords, animalSummaries]
  );

  // Live reference to currently open animal summary inside AI History Modal
  const selectedHistorySummary = useMemo(() => {
    if (!historyAnimalKey) return null;
    return animalSummaries.find(s => s.animalKey === historyAnimalKey) || null;
  }, [historyAnimalKey, animalSummaries]);

  // Alert queues
  const pdDueRecords = useMemo(
    () => enrichedRecords.filter(r => r.isPdDue).sort((a, b) => b.daysSinceAi - a.daysSinceAi),
    [enrichedRecords]
  );

  const repeatDueAnimals = useMemo(
    () => animalSummaries.filter(s => s.repeatAiDue),
    [animalSummaries]
  );

  const upcomingPdRecords = useMemo(
    () =>
      enrichedRecords
        .filter(r => r.aiResult === 'pending' && !r.isPdDue)
        .sort((a, b) => b.daysSinceAi - a.daysSinceAi),
    [enrichedRecords]
  );

  // Filtered Buffalo Summary Cards
  const filteredAnimalSummaries = useMemo(() => {
    return animalSummaries.filter(s => {
      if (statusFilter === 'pd_due' && !s.pdDue) return false;
      if (statusFilter === 'repeat' && !s.repeatAiDue) return false;
      if (statusFilter === 'pending' && s.lastAiResult !== 'pending') return false;
      if (statusFilter === 'pregnant' && s.lastAiResult !== 'pregnant') return false;
      if (statusFilter === 'failed' && s.failedCount === 0) return false;
      if (statusFilter === 'calved' && s.lastAiResult !== 'calved') return false;
      if (statusFilter === 'multi' && s.totalAttempts < 2) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        (s.animalId || '').toLowerCase().includes(q) ||
        (s.animalName || '').toLowerCase().includes(q) ||
        (s.lastBull || '').toLowerCase().includes(q) ||
        (s.lastDoctor || '').toLowerCase().includes(q) ||
        (s.failureReasons || []).some(r => r.toLowerCase().includes(q)) ||
        (s.lastAiDate || '').toLowerCase().includes(q)
      );
    });
  }, [animalSummaries, statusFilter, searchQuery]);

  // Filtered Individual AI Entries
  const filteredEntries = useMemo(() => {
    return enrichedRecords.filter(rec => {
      if (statusFilter === 'pd_due' && !rec.isPdDue) return false;
      if (statusFilter === 'repeat' && !rec.isRepeatAiDue) return false;
      if (statusFilter === 'pending' && rec.aiResult !== 'pending') return false;
      if (statusFilter === 'pregnant' && rec.aiResult !== 'pregnant') return false;
      if (statusFilter === 'failed' && rec.aiResult !== 'failed') return false;
      if (statusFilter === 'calved' && rec.aiResult !== 'calved') return false;
      if (statusFilter === 'multi' && rec.attemptNumber < 2) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        (rec.animalId || '').toLowerCase().includes(q) ||
        (rec.animalName || '').toLowerCase().includes(q) ||
        (rec.bullName || rec.bullId || '').toLowerCase().includes(q) ||
        (rec.semenCompany || '').toLowerCase().includes(q) ||
        (rec.semenBatchNumber || '').toLowerCase().includes(q) ||
        (rec.technicianName || '').toLowerCase().includes(q) ||
        (rec.failureReason || '').toLowerCase().includes(q) ||
        (rec.notes || '').toLowerCase().includes(q) ||
        (rec.aiDate || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedRecords, statusFilter, searchQuery]);

  // Handlers
  const handleSaveAiEntry = (payload, mode, originalRecord) => {
    const animal = findMatchingAnimal(payload, animals);

    if (mode === 'edit' && originalRecord) {
      updateBreedingRecord(originalRecord.id, payload);
      if (animal && updateAnimal) {
        if (payload.status === 'pregnant') {
          updateAnimal(animal.id, { status: 'pregnant' });
        } else if (payload.status === 'failed' || payload.status === 'calved') {
          updateAnimal(animal.id, { status: 'milking' });
        }
      }
      showToast(`✓ ${payload.animalName} (Attempt #${payload.attemptNumber}) का विवरण अपडेट हो गया!`);
    } else {
      // Both 'add' and 'repeat' ALWAYS create a brand-new separate record (never overwriting old history!)
      addBreedingRecord(payload);
      if (animal && updateAnimal && payload.status === 'pregnant') {
        updateAnimal(animal.id, { status: 'pregnant' });
      }
      if (mode === 'repeat') {
        showToast(
          `✓ ${payload.animalName} की ${payload.attemptNumber}वीं Repeat AI अलग रिकॉर्ड में सेव हो गई! पुरानी History सुरक्षित है।`
        );
      } else {
        showToast(`✓ ${payload.animalName} की नई AI (Attempt #${payload.attemptNumber}) सफलतापूर्वक सेव हुई!`);
      }
    }

    setEntryModal({ open: false, mode: 'add', record: null });
  };

  const handleSavePregnancyCheck = (record, pdPayload) => {
    updateBreedingRecord(record.id, pdPayload);

    const animal = findMatchingAnimal(record, animals);
    if (animal && updateAnimal) {
      if (pdPayload.status === 'pregnant') {
        updateAnimal(animal.id, { status: 'pregnant' });
      } else if (pdPayload.status === 'failed') {
        updateAnimal(animal.id, { status: 'milking' });
      }
    }

    if (pdPayload.status === 'pregnant') {
      showToast(`✓ ${record.animalName} गर्भित पुष्ट (PREGNANT)! प्रसव तारीख: ${formatDateDMY(pdPayload.expectedCalvingDate)}`);
    } else if (pdPayload.status === 'failed') {
      showToast(`🔁 ${record.animalName} को FAILED दर्ज किया गया — Repeat AI Due सूची में जुड़ गई।`);
    } else {
      showToast(`⏳ ${record.animalName} का परिणाम PENDING रखा गया।`);
    }

    setPdCheckRecord(null);
  };

  const handleOpenAddCalf = (rec) => {
    const mother = findMatchingAnimal(rec, animals);
    setCalfMother(mother || { tagNo: rec.animalId, name: rec.animalName, type: rec.animalType || 'buffalo' });
    setIsCalfModalOpen(true);
  };

  const handleOpenStartLactation = (rec) => {
    const mother = findMatchingAnimal(rec, animals);
    if (!mother) {
      showToast('⚠️ Matching animal record not found in Cattle Management.');
      return;
    }
    const profile = buildAnimalMilkingProfile(mother, lactationRecords, milkEntries, breedingRecords, null, animals);
    setLacModalTarget({ profile, breedingRecord: rec });
  };

  const handleConfirmNewLactationFromBreeding = (data) => {
    if (!lacModalTarget) return;
    const { profile, breedingRecord } = lacModalTarget;
    const res = startNewLactation(profile.animalId, data);
    if (res?.success) {
      if (breedingRecord && breedingRecord.aiResult !== 'calved') {
        updateBreedingRecord(breedingRecord.id, { status: 'calved' });
      }
      showToast(`✓ ${profile.name}: Started ${getOrdinalLabel(res.lactation.lactationNumber)} Lactation (Calving ${formatDateDMY(data.calvingDate)})!`);
    }
    setLacModalTarget(null);
  };

  const getStatusBadge = (aiResult) => {
    const st = getStatusDisplay(aiResult);
    switch (aiResult) {
      case 'pregnant':
        return (
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 text-[11px] font-extrabold whitespace-nowrap">
            {st.icon} PREGNANT
          </span>
        );
      case 'calved':
        return (
          <span className="px-2.5 py-0.5 rounded-full bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-500/40 text-[11px] font-extrabold whitespace-nowrap">
            {st.icon} CALVED
          </span>
        );
      case 'failed':
        return (
          <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40 text-[11px] font-extrabold whitespace-nowrap">
            {st.icon} FAILED
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40 text-[11px] font-extrabold whitespace-nowrap">
            {st.icon} PENDING
          </span>
        );
    }
  };

  // ============================================================
  // Buffalo Breeding Summary Card (One card per animal!)
  // Shows: Total AI Attempts, Last AI Date, Last AI Result,
  //        Next AI Status, and "📋 AI HISTORY / AI इतिहास" Button
  // ============================================================
  const renderBuffaloCard = (s) => {
    const borderTone = s.repeatAiDue
      ? 'border-rose-500/60 ring-1 ring-rose-500/30'
      : s.pdOverdue
      ? 'border-rose-500/50 ring-1 ring-rose-500/30'
      : s.pdDue
      ? 'border-amber-500/60 ring-1 ring-amber-500/30'
      : s.lastAiResult === 'pregnant'
      ? 'border-emerald-500/50'
      : 'border-slate-200 dark:border-slate-800';

    return (
      <div
        key={s.animalKey}
        className={`rounded-2xl bg-white dark:bg-slate-900 border shadow-md hover:border-emerald-500/60 transition-all flex flex-col justify-between p-4 sm:p-5 space-y-3.5 ${borderTone}`}
      >
        <div className="space-y-3">
          {/* Card Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-1.5">
                <span className="text-lg">{s.animalType === 'cow' ? '🐄' : '🐃'}</span>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                  {s.animalName}
                </h3>
              </div>
              <div className="flex items-center flex-wrap gap-1.5 mt-1">
                <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-950 text-emerald-400 font-mono text-[10px] font-bold border border-slate-700">
                  {s.animalId}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[10px] font-extrabold">
                  {s.totalAttempts} AI {s.totalAttempts > 1 ? 'Attempts' : 'Attempt'}
                </span>
              </div>
            </div>

            {getStatusBadge(s.lastAiResult)}
          </div>

          {/* Key Required Fields Grid */}
          <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-950/90 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <div>
              <span className="text-[10px] text-slate-400 font-semibold block">Total AI Attempts</span>
              <strong className="text-slate-900 dark:text-white text-sm font-black">
                {s.totalAttempts} बार
                {s.failedCount > 0 && (
                  <span className="ml-1 text-[10px] text-rose-500 font-bold">({s.failedCount} Failed)</span>
                )}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 font-semibold block">Last AI Date</span>
              <strong className="text-slate-900 dark:text-white">{formatDateDMY(s.lastAiDate)}</strong>
              <span className="text-[10px] text-slate-500 block">({s.daysSinceLastAi} दिन पहले)</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 font-semibold block">Last AI Result</span>
              <strong className="uppercase text-slate-900 dark:text-white">
                {getStatusDisplay(s.lastAiResult).hindiLabel}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 font-semibold block">Bull / Doctor</span>
              <strong className="text-slate-800 dark:text-slate-200 truncate block">{s.lastBull || '—'}</strong>
              <span className="text-[10px] text-slate-500 truncate block">{s.lastDoctor || '—'}</span>
            </div>
          </div>

          {/* Next AI Status Banner */}
          <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            s.repeatAiDue
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800/70 text-rose-800 dark:text-rose-200'
              : s.pdOverdue
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 animate-pulse'
              : s.pdDue
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700/70 text-amber-800 dark:text-amber-200'
              : s.lastAiResult === 'pregnant'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200'
              : 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/70 text-sky-800 dark:text-sky-200'
          }`}>
            <span className="truncate">Next AI Status: {s.nextAiStatus}</span>
            {s.totalCost > 0 && (
              <span className="text-[11px] font-black opacity-90 whitespace-nowrap flex items-center">
                <IndianRupee className="w-3 h-3" />
                {Number(s.totalCost).toLocaleString('en-IN')}
              </span>
            )}
          </div>

          {/* 30-day PD Countdown Bar (Pending & < 30 days) */}
          {s.lastAiResult === 'pending' && !s.pdDue && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 font-semibold">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3 text-sky-500" />
                  गर्भ जाँच काउंटर: {s.daysSinceLastAi} / {PD_REMINDER_DAYS} दिन
                </span>
                <span className="text-sky-600 dark:text-sky-400 font-bold">
                  {Math.max(0, PD_REMINDER_DAYS - s.daysSinceLastAi)} दिन शेष
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-2 rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.round((s.daysSinceLastAi / PD_REMINDER_DAYS) * 100))}%` }}
                />
              </div>
            </div>
          )}

          {/* Failure Reason Preview */}
          {s.repeatAiDue && s.lastAttempt?.failureReason && (
            <div className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/30 px-2.5 py-1.5 rounded-lg border border-rose-200/80 dark:border-rose-900">
              <strong>Failure कारण:</strong> {s.lastAttempt.failureReason}
            </div>
          )}
        </div>

        {/* Action Buttons Footer */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          {/* Primary Required Button: AI HISTORY / AI इतिहास */}
          <button
            type="button"
            onClick={() => setHistoryAnimalKey(s.animalKey)}
            className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
          >
            <ClipboardList className="w-4 h-4" />
            <span>📋 AI HISTORY / AI इतिहास ({s.totalAttempts})</span>
          </button>

          {/* Secondary Contextual Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            {s.lastAiResult === 'pending' && (
              <button
                type="button"
                onClick={() => setPdCheckRecord(s.lastAttempt)}
                className="flex-1 py-2 px-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <Stethoscope className="w-3.5 h-3.5" />
                <span>Pregnancy Check</span>
              </button>
            )}

            {s.repeatAiDue && (
              <button
                type="button"
                onClick={() => setEntryModal({ open: true, mode: 'repeat', record: s.lastAttempt })}
                className="flex-1 py-2 px-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>🔁 Repeat AI (#{s.totalAttempts + 1})</span>
              </button>
            )}

            {(s.lastAiResult === 'pregnant' || s.lastAiResult === 'calved') && (
              <>
                <button
                  type="button"
                  onClick={() => handleOpenAddCalf(s.lastAttempt)}
                  className="flex-1 py-2 px-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>🍼 बच्चा जोड़ें</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenStartLactation(s.lastAttempt)}
                  className="flex-1 py-2 px-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                  title="Mark Calved & Start New Lactation"
                >
                  <span>🥛 New Lactation</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setEntryModal({ open: true, mode: 'edit', record: s.lastAttempt })}
              className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              title="आखिरी रिकॉर्ड विवरण सुधारें"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Individual AI Entry Card (for Timeline Entries view)
  const renderEntryCard = (rec) => {
    return (
      <div
        key={rec.id}
        className={`rounded-2xl bg-white dark:bg-slate-900 border p-4 sm:p-5 space-y-3 transition-all hover:border-emerald-500/50 ${
          rec.isPdOverdue
            ? 'border-rose-500/60'
            : rec.isPdDue
            ? 'border-amber-500/60'
            : rec.isRepeatAiDue
            ? 'border-rose-500/50'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-1.5">
              <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-950 text-emerald-400 font-mono text-[10px] font-bold border border-slate-700">
                {rec.animalId}
              </span>
              <h4 className="font-black text-sm text-slate-900 dark:text-white">{rec.animalName}</h4>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[10px] font-extrabold">
                {rec.attemptLabel} (#{rec.attemptNumber})
              </span>
            </div>
            {rec.daysSincePreviousAi !== null && rec.attemptNumber > 1 && (
              <span className="text-[11px] text-amber-600 dark:text-amber-400 font-bold mt-1 inline-block">
                पिछली AI से {rec.daysSincePreviousAi} दिन बाद
              </span>
            )}
          </div>
          {getStatusBadge(rec.aiResult)}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
          <div>
            <span className="text-[10px] text-slate-400 block">AI Date</span>
            <strong className="text-slate-900 dark:text-white">{formatDateDMY(rec.aiDate)}</strong>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Bull / Straw</span>
            <strong className="text-slate-900 dark:text-white truncate block">{rec.bullName || rec.bullId || 'N/A'}</strong>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Doctor / Worker</span>
            <strong className="text-slate-900 dark:text-white truncate block">{rec.technicianName || 'N/A'}</strong>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Company / Batch</span>
            <strong className="text-slate-800 dark:text-slate-200 truncate block">
              {rec.semenCompany || '—'} {rec.semenBatchNumber ? `(${rec.semenBatchNumber})` : ''}
            </strong>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">AI Cost</span>
            <strong className="text-amber-600 dark:text-amber-400">₹{Number(rec.aiCost || 0).toLocaleString('en-IN')}</strong>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Expected Calving</span>
            <strong className="text-emerald-700 dark:text-emerald-400">
              {rec.expectedCalvingDate ? formatDateDMY(rec.expectedCalvingDate) : '—'}
            </strong>
          </div>
        </div>

        {rec.failureReason && (
          <div className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 p-2 rounded-lg border border-rose-200 dark:border-rose-800/60">
            <strong>Failure कारण:</strong> {rec.failureReason}
          </div>
        )}
        {rec.notes && (
          <div className="text-[11px] text-slate-600 dark:text-slate-300 italic bg-slate-50 dark:bg-slate-950/60 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800">
            "{rec.notes}"
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setHistoryAnimalKey(rec.animalKey)}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>📋 AI HISTORY</span>
          </button>

          <div className="flex items-center gap-1.5">
            {rec.aiResult === 'pending' && (
              <button
                type="button"
                onClick={() => setPdCheckRecord(rec)}
                className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Stethoscope className="w-3.5 h-3.5" />
                <span>PD Check</span>
              </button>
            )}
            {rec.isRepeatAiDue && (
              <button
                type="button"
                onClick={() => setEntryModal({ open: true, mode: 'repeat', record: rec })}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Repeat AI</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setEntryModal({ open: true, mode: 'edit', record: rec })}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-600 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 text-xs font-bold border border-emerald-400 animate-in fade-in slide-in-from-top-3 max-w-sm">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center flex-wrap gap-2">
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
              Breeding & Calving — Advanced AI History
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 text-xs font-extrabold">
              {dashboardStats.totalAi} AI Records • {dashboardStats.totalAnimalsTracked} Animals
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
            <span>हर भैंस की सभी AI (1st, 2nd, 3rd…) अलग-अलग सुरक्षित रहती हैं — कोई पुराना रिकॉर्ड डिलीट नहीं होता।</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveView(activeView === 'dashboard' ? 'cards' : 'dashboard')}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700 flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <BarChart3 className="w-4 h-4 text-emerald-400" />
            <span>{activeView === 'dashboard' ? 'Buffalo Cards देखें' : 'AI History Dashboard'}</span>
          </button>

          <button
            type="button"
            onClick={() => setEntryModal({ open: true, mode: 'add', record: null })}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-lg shadow-emerald-900/30 flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>+ नया AI दर्ज करें</span>
          </button>
        </div>
      </div>

      {/* Quick KPI Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {[
          { label: 'Total AI', value: dashboardStats.totalAi, cls: 'border-slate-700 text-slate-900 dark:text-white', f: 'all' },
          { label: 'Pending AI', value: dashboardStats.pendingAi, cls: 'border-sky-600/50 text-sky-600 dark:text-sky-400', f: 'pending' },
          { label: '30+d PD Due', value: dashboardStats.pdDueCount, cls: 'border-amber-500/60 text-amber-600 dark:text-amber-400', f: 'pd_due' },
          { label: 'Failed AI', value: dashboardStats.failedAi, cls: 'border-rose-500/60 text-rose-600 dark:text-rose-400', f: 'failed' },
          { label: 'Successful', value: dashboardStats.successfulAi, cls: 'border-emerald-500/60 text-emerald-600 dark:text-emerald-400', f: 'pregnant' },
          { label: 'Repeat Due', value: dashboardStats.repeatAiDue, cls: 'border-amber-500/60 text-amber-600 dark:text-amber-300', f: 'repeat' },
          { label: '2nd / 3rd+ AI', value: `${dashboardStats.secondAttemptAi} / ${dashboardStats.thirdPlusAttemptAi}`, cls: 'border-purple-500/60 text-purple-600 dark:text-purple-300', f: 'multi' }
        ].map((k, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => {
              setStatusFilter(k.f);
              if (activeView === 'dashboard') setActiveView('cards');
            }}
            className={`p-3 rounded-xl bg-white dark:bg-slate-900 border text-left hover:scale-[1.02] transition-all cursor-pointer ${k.cls}`}
          >
            <span className="text-[10px] font-bold text-slate-400 uppercase block truncate">{k.label}</span>
            <strong className="text-lg sm:text-xl font-black block mt-0.5">{k.value}</strong>
          </button>
        ))}
      </div>

      {/* View Mode Switcher Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveView('cards')}
          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap border flex items-center gap-1.5 cursor-pointer transition-all ${
            activeView === 'cards'
              ? 'bg-emerald-600 text-white border-emerald-500 shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40'
          }`}
        >
          <span>🐃 Buffalo Breeding Cards ({animalSummaries.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('dashboard')}
          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap border flex items-center gap-1.5 cursor-pointer transition-all ${
            activeView === 'dashboard'
              ? 'bg-emerald-600 text-white border-emerald-500 shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>AI History Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('entries')}
          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap border flex items-center gap-1.5 cursor-pointer transition-all ${
            activeView === 'entries'
              ? 'bg-emerald-600 text-white border-emerald-500 shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>सभी अलग-अलग AI Entries ({enrichedRecords.length})</span>
        </button>
      </div>

      {/* AUTOMATION ALERTS: 30-Day PD Check + Repeat AI Required */}
      {activeView !== 'dashboard' && (
        <div className="space-y-3">
          {/* 🔔 30-Day Pregnancy Check Alert */}
          {pdDueRecords.length > 0 && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-400 dark:border-amber-600/80 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500 text-slate-950 flex-shrink-0">
                    <BellRing className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-amber-950 dark:text-amber-200">
                      🔔 Pregnancy Check Reminder: {pdDueRecords.length} पशुओं का {PD_REMINDER_DAYS}+ दिन पूर्ण!
                    </h3>
                    <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
                      AI Date से 30 दिन बाद Pregnancy Check करवाएं और परिणाम (Pregnant / Failed) दर्ज करें।
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusFilter('pd_due')}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer self-start sm:self-center whitespace-nowrap"
                >
                  केवल PD Due देखें ({pdDueRecords.length})
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {pdDueRecords.map(rec => (
                  <div
                    key={`pd-alert-${rec.id}`}
                    className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/60 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="text-xs text-slate-900 dark:text-white truncate block">{rec.animalName}</strong>
                        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">{rec.attemptLabel} • {formatDateDMY(rec.aiDate)}</span>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black whitespace-nowrap ${
                        rec.daysSinceAi >= PD_OVERDUE_DAYS
                          ? 'bg-rose-600 text-white'
                          : 'bg-amber-500 text-slate-950'
                      }`}>
                        {rec.daysSinceAi} दिन
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPdCheckRecord(rec)}
                        className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Stethoscope className="w-3.5 h-3.5" />
                        <span>परिणाम दर्ज करें</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryAnimalKey(rec.animalKey)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                        title="AI History"
                      >
                        📋
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 🔁 Repeat AI Required Alert */}
          {repeatDueAnimals.length > 0 && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border-2 border-rose-400 dark:border-rose-700/80 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-xl bg-rose-600 text-white flex-shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-rose-950 dark:text-rose-200">
                      🔁 Repeat AI Alert: {repeatDueAnimals.length} भैंस/गाय Repeat AI के लिए तैयार!
                    </h3>
                    <p className="text-xs text-rose-800 dark:text-rose-300/90 mt-0.5">
                      इनकी पिछली AI Failed रही है। हीट आने पर नई Repeat AI दर्ज करें (पुरानी AI History सुरक्षित रहेगी)।
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusFilter('repeat')}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer self-start sm:self-center whitespace-nowrap"
                >
                  Repeat AI सूची देखें ({repeatDueAnimals.length})
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {repeatDueAnimals.map(s => (
                  <div
                    key={`rep-alert-${s.animalKey}`}
                    className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800/60 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-xs text-slate-900 dark:text-white truncate">{s.animalName}</strong>
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-300 text-[10px] font-black whitespace-nowrap">
                          {s.totalAttempts} Failed/Total
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Last AI: {formatDateDMY(s.lastAiDate)} ({s.daysSinceLastAi} दिन पहले)
                      </p>
                      {s.lastAttempt?.failureReason && (
                        <p className="text-[10px] text-rose-600 dark:text-rose-300 font-semibold truncate mt-0.5">
                          कारण: {s.lastAttempt.failureReason}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEntryModal({ open: true, mode: 'repeat', record: s.lastAttempt })}
                        className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>+ Repeat AI (#{s.totalAttempts + 1})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryAnimalKey(s.animalKey)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                        title="AI History"
                      >
                        📋
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Upcoming PD Schedule Note */}
          {upcomingPdRecords.length > 0 && (
            <div className="px-4 py-3 rounded-2xl bg-sky-50 dark:bg-slate-900 border border-sky-200 dark:border-sky-800/60 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sky-900 dark:text-sky-200">
                <Clock className="w-4 h-4 text-sky-500 flex-shrink-0" />
                <span>
                  अगली 30-दिन PD जाँच: <strong>{upcomingPdRecords[0].animalName}</strong> ({upcomingPdRecords[0].daysSinceAi} दिन पूर्ण —{' '}
                  <strong>{Math.max(0, PD_REMINDER_DAYS - upcomingPdRecords[0].daysSinceAi)} दिन बाद जाँच</strong>)
                </span>
              </div>
              <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                {upcomingPdRecords.length} पशु निगरानी में
              </span>
            </div>
          )}
        </div>
      )}

      {/* MAIN CONTENT BY ACTIVE VIEW */}
      {activeView === 'dashboard' ? (
        <AIHistoryDashboard
          stats={dashboardStats}
          animalSummaries={animalSummaries}
          onOpenHistory={(summary) => setHistoryAnimalKey(summary.animalKey)}
          onRepeatAi={(rec) => setEntryModal({ open: true, mode: 'repeat', record: rec })}
          onOpenPdCheck={(rec) => setPdCheckRecord(rec)}
        />
      ) : (
        <div className="space-y-4">
          {/* Search + Status Filters */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'all', label: `सभी (${activeView === 'cards' ? animalSummaries.length : enrichedRecords.length})` },
                { id: 'repeat', label: `🔁 Repeat AI Due (${dashboardStats.repeatAiDue})` },
                { id: 'pd_due', label: `🔔 30+d PD Due (${dashboardStats.pdDueCount})` },
                { id: 'pending', label: `⏳ Pending` },
                { id: 'pregnant', label: `🤰 Pregnant` },
                { id: 'failed', label: `✕ Failed` },
                { id: 'calved', label: `🍼 Calved` },
                { id: 'multi', label: `2+ Attempts` }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-all cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-96">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Animal ID, भैंस का नाम, Bull, Doctor, Failure कारण खोजें..."
                className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Cards or Entries Grid */}
          {activeView === 'cards' ? (
            filteredAnimalSummaries.length === 0 ? (
              <div className="p-10 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-400 text-xs">
                🔍 कोई मिलान वाला ब्रीडिंग कार्ड नहीं मिला।
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredAnimalSummaries.map(renderBuffaloCard)}
              </div>
            )
          ) : filteredEntries.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-400 text-xs">
              🔍 कोई AI Entry रिकॉर्ड नहीं मिला।
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredEntries.map(renderEntryCard)}
            </div>
          )}
        </div>
      )}

      {/* MODALS */}
      {entryModal.open && (
        <AIEntryModal
          mode={entryModal.mode}
          initialRecord={entryModal.record}
          animals={animals}
          enrichedRecords={enrichedRecords}
          onClose={() => setEntryModal({ open: false, mode: 'add', record: null })}
          onSave={handleSaveAiEntry}
        />
      )}

      {pdCheckRecord && (
        <PregnancyCheckModal
          record={pdCheckRecord}
          onClose={() => setPdCheckRecord(null)}
          onSave={handleSavePregnancyCheck}
        />
      )}

      {selectedHistorySummary && (
        <AIHistoryModal
          animalSummary={selectedHistorySummary}
          onClose={() => setHistoryAnimalKey(null)}
          onRepeatAi={(rec) => setEntryModal({ open: true, mode: 'repeat', record: rec })}
          onOpenPdCheck={(rec) => {
            setHistoryAnimalKey(null);
            setPdCheckRecord(rec);
          }}
          onEditRecord={(rec) => {
            setHistoryAnimalKey(null);
            setEntryModal({ open: true, mode: 'edit', record: rec });
          }}
        />
      )}

      {isCalfModalOpen && (
        <AnimalFormModal
          preselectedMother={calfMother}
          isOpen={isCalfModalOpen}
          onClose={() => {
            setIsCalfModalOpen(false);
            setCalfMother(null);
          }}
        />
      )}

      {lacModalTarget && (
        <StartLactationModal
          profile={lacModalTarget.profile}
          lactationRecords={lactationRecords}
          onClose={() => setLacModalTarget(null)}
          onConfirm={handleConfirmNewLactationFromBreeding}
        />
      )}
    </div>
  );
};
