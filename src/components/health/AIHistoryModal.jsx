import React from 'react';
import {
  X,
  RotateCcw,
  Stethoscope,
  ShieldCheck,
  Calendar,
  IndianRupee,
  UserCheck,
  Building2,
  Hash,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  ArrowDown
} from 'lucide-react';
import {
  formatDateDMY,
  getStatusDisplay
} from '../../utils/aiHistoryUtils';

export const AIHistoryModal = ({
  animalSummary,
  onClose,
  onRepeatAi,
  onOpenPdCheck,
  onEditRecord
}) => {
  if (!animalSummary) return null;

  const {
    animalId,
    animalName,
    animalType,
    animalBreed,
    attempts = [],
    totalAttempts,
    totalCost,
    avgGapDays,
    failedCount,
    successfulCount,
    pendingCount,
    repeatAiDue,
    lastAttempt
  } = animalSummary;

  const getBadgeClasses = (aiResult) => {
    switch (aiResult) {
      case 'pregnant':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
      case 'calved':
        return 'bg-teal-500/20 text-teal-300 border-teal-500/40';
      case 'failed':
        return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
      default:
        return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
    }
  };

  const getDotClasses = (aiResult) => {
    switch (aiResult) {
      case 'pregnant':
        return 'bg-emerald-500 ring-emerald-500/30';
      case 'calved':
        return 'bg-teal-500 ring-teal-500/30';
      case 'failed':
        return 'bg-rose-500 ring-rose-500/30';
      default:
        return 'bg-sky-500 ring-sky-500/30';
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-slate-950 border-b border-slate-800 text-white flex items-start justify-between gap-3 flex-shrink-0">
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-2">
              <span className="text-lg">
                {animalType === 'cow' ? '🐄' : '🐃'}
              </span>
              <h3 className="text-base sm:text-xl font-black tracking-wide truncate">
                {animalName}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-extrabold whitespace-nowrap">
                {totalAttempts} AI {totalAttempts > 1 ? 'Attempts' : 'Attempt'}
              </span>
            </div>
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mt-1 text-xs text-slate-400">
              <span className="font-mono text-emerald-400 font-bold">{animalId}</span>
              {animalBreed && <span>• {animalBreed}</span>}
              <span>• 📋 AI HISTORY / AI इतिहास</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer flex-shrink-0"
            aria-label="Close AI History"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 sm:px-6 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
            <span className="text-[10px] font-bold text-slate-400 uppercase block">Total AI</span>
            <strong className="text-base font-black text-slate-900 dark:text-white">{totalAttempts}</strong>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
            <span className="text-[10px] font-bold text-emerald-500 uppercase block">Successful</span>
            <strong className="text-base font-black text-emerald-600 dark:text-emerald-400">{successfulCount}</strong>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
            <span className="text-[10px] font-bold text-rose-500 uppercase block">Failed</span>
            <strong className="text-base font-black text-rose-600 dark:text-rose-400">{failedCount}</strong>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
            <span className="text-[10px] font-bold text-sky-500 uppercase block">Pending</span>
            <strong className="text-base font-black text-sky-600 dark:text-sky-400">{pendingCount}</strong>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center col-span-2 sm:col-span-1">
            <span className="text-[10px] font-bold text-amber-500 uppercase block">कुल खर्च</span>
            <strong className="text-base font-black text-amber-600 dark:text-amber-400">₹{Number(totalCost || 0).toLocaleString('en-IN')}</strong>
          </div>
        </div>

        {/* Chronological Timeline Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-1">
          {avgGapDays !== null && (
            <div className="mb-3 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 text-xs text-indigo-900 dark:text-indigo-200 flex items-center justify-between">
              <span>औसत Repeat AI अंतर (Average Gap Between Attempts)</span>
              <strong className="font-black">{avgGapDays} दिन</strong>
            </div>
          )}

          {attempts.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              अभी कोई AI रिकॉर्ड उपलब्ध नहीं है।
            </div>
          ) : (
            <div className="relative pl-6 sm:pl-8 space-y-4 before:content-[''] before:absolute before:left-[11px] sm:before:left-[15px] before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
              {attempts.map((att, idx) => {
                const st = getStatusDisplay(att.aiResult);
                return (
                  <div key={att.id || idx} className="relative">
                    {/* Timeline Number Dot */}
                    <div
                      className={`absolute -left-6 sm:-left-8 top-4 w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-[11px] font-black text-white ring-4 ${getDotClasses(att.aiResult)}`}
                    >
                      {att.attemptNumber}
                    </div>

                    {/* Gap Indicator Pill above repeat attempts */}
                    {idx > 0 && att.daysSincePreviousAi !== null && (
                      <div className="mb-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/60 text-[11px] font-bold">
                        <ArrowDown className="w-3 h-3" />
                        <span>पिछली AI के {att.daysSincePreviousAi} दिन बाद (Repeat AI)</span>
                      </div>
                    )}

                    {/* Attempt Card */}
                    <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/40 transition-all space-y-3">
                      {/* Card Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center flex-wrap gap-2">
                          <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                            {att.attemptLabel} – {formatDateDMY(att.aiDate)}
                          </h4>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${getBadgeClasses(att.aiResult)}`}>
                            {st.icon} {st.label}
                          </span>
                          {att.isLatestAttempt && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                              Latest
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-slate-400">
                          ID: {att.id}
                        </span>
                      </div>

                      {/* 14-Field Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                        <div className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <span className="text-purple-500 font-bold text-sm">🐂</span>
                          <div className="min-w-0">
                            <span className="text-[10px] text-slate-400 block">Bull Name / Bull ID</span>
                            <strong className="text-slate-800 dark:text-slate-100 truncate block">
                              {att.bullName || att.bullId || 'N/A'}
                            </strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <UserCheck className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] text-slate-400 block">Doctor / कर्मचारी</span>
                            <strong className="text-slate-800 dark:text-slate-100 truncate block">
                              {att.technicianName || 'N/A'}
                            </strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <Building2 className="w-3.5 h-3.5 text-sky-500 flex-shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] text-slate-400 block">Semen Company</span>
                            <strong className="text-slate-800 dark:text-slate-100 truncate block">
                              {att.semenCompany || '—'}
                            </strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <Hash className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] text-slate-400 block">Semen Batch No.</span>
                            <strong className="text-slate-800 dark:text-slate-100 truncate block font-mono">
                              {att.semenBatchNumber || '—'}
                            </strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <IndianRupee className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] text-slate-400 block">AI का खर्च (Cost)</span>
                            <strong className="text-slate-800 dark:text-slate-100">
                              ₹{Number(att.aiCost || 0).toLocaleString('en-IN')}
                            </strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <Calendar className="w-3.5 h-3.5 text-purple-500 flex-shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] text-slate-400 block">
                              {att.aiResult === 'pregnant' || att.aiResult === 'calved' ? 'Expected Calving' : 'संभावित प्रसव तारीख'}
                            </span>
                            <strong className="text-slate-800 dark:text-slate-100">
                              {att.expectedCalvingDate ? formatDateDMY(att.expectedCalvingDate) : '—'}
                            </strong>
                          </div>
                        </div>
                      </div>

                      {/* Pregnancy Check Date / Next AI Date */}
                      {(att.pregnancyCheckDate || att.nextAiDate || att.nextRecordedAiDate) && (
                        <div className="flex flex-wrap gap-2 text-[11px]">
                          {att.pregnancyCheckDate && (
                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1">
                              <Stethoscope className="w-3 h-3 text-emerald-500" />
                              Pregnancy Check: {formatDateDMY(att.pregnancyCheckDate)}
                            </span>
                          )}
                          {(att.nextRecordedAiDate || att.nextAiDate) && (
                            <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-semibold flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              अगली AI तारीख: {formatDateDMY(att.nextRecordedAiDate || att.nextAiDate)}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Failure Reason Callout */}
                      {att.aiResult === 'failed' && (
                        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-500 flex-shrink-0 mt-0.5" />
                          <div>
                            <strong className="block text-[11px] uppercase tracking-wide">Failure का कारण:</strong>
                            <span>{att.failureReason || 'कारण दर्ज नहीं किया गया'}</span>
                          </div>
                        </div>
                      )}

                      {/* Pending Reminder Line */}
                      {att.aiResult === 'pending' && (
                        <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 text-xs text-sky-800 dark:text-sky-200 flex items-center gap-2">
                          <Clock className="w-4 h-4 text-sky-500 flex-shrink-0" />
                          <span>
                            नई AI का परिणाम प्रतीक्षित ({att.daysSinceAi} दिन पूर्ण — {att.isPdDue ? 'गर्भ जाँच ड्यू!' : `${Math.max(0, 30 - att.daysSinceAi)} दिन बाद जाँच`})
                          </span>
                        </div>
                      )}

                      {/* Remarks / Notes */}
                      {att.notes && (
                        <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900/70 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 italic">
                          <FileText className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 mt-0.5" />
                          <span className="whitespace-pre-line">{att.notes}</span>
                        </div>
                      )}

                      {/* Inline Action Controls per Attempt */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        {att.aiResult === 'pending' && onOpenPdCheck && (
                          <button
                            type="button"
                            onClick={() => onOpenPdCheck(att)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                          >
                            <Stethoscope className="w-3.5 h-3.5" />
                            <span>गर्भ जाँच परिणाम दर्ज करें</span>
                          </button>
                        )}
                        {onEditRecord && (
                          <button
                            type="button"
                            onClick={() => onEditRecord(att)}
                            className="px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer transition-all"
                          >
                            विवरण सुधारें
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 flex-shrink-0">
          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-bold">
            <ShieldCheck className="w-4 h-4 flex-shrink-0" />
            <span>पुरानी और नई दोनों AI का रिकॉर्ड हमेशा सुरक्षित रहेगा।</span>
          </div>

          <div className="flex items-center justify-end gap-2">
            {repeatAiDue && lastAttempt && onRepeatAi && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRepeatAi(lastAttempt);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-md flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>+ Repeat AI दर्ज करें</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              बंद करें (Close)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
