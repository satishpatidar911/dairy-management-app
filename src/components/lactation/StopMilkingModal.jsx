import React, { useState, useMemo } from 'react';
import { X, AlertTriangle, Calendar, Milk, ShieldCheck } from 'lucide-react';
import {
  STOP_MILKING_REASONS,
  calculateDaysInMilk,
  formatDateDMY,
  getTodayIso,
  getOrdinalLabel
} from '../../utils/lactationUtils';

export const StopMilkingModal = ({ profile, onClose, onConfirm }) => {
  const [milkStopDate, setMilkStopDate] = useState(getTodayIso());
  const [lastMorningMilk, setLastMorningMilk] = useState(
    profile?.morningMilk > 0 ? String(profile.morningMilk) : ''
  );
  const [lastEveningMilk, setLastEveningMilk] = useState(
    profile?.eveningMilk > 0 ? String(profile.eveningMilk) : ''
  );
  const [reason, setReason] = useState(STOP_MILKING_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [logFinalMilk, setLogFinalMilk] = useState(false);
  const [error, setError] = useState('');

  const milkStartDate = profile?.milkStartDate || null;

  const totalLactationDays = useMemo(() => {
    if (!milkStartDate) return 0;
    return calculateDaysInMilk(milkStartDate, milkStopDate);
  }, [milkStartDate, milkStopDate]);

  if (!profile) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    if (!milkStopDate) {
      setError('Please select a Milk Stopping Date.');
      return;
    }
    if (milkStartDate && milkStopDate < milkStartDate) {
      setError(`Milk Stopping Date cannot be earlier than Milk Starting Date (${formatDateDMY(milkStartDate)}).`);
      return;
    }
    const finalReason = reason.startsWith('Other Reason') && customReason.trim()
      ? customReason.trim()
      : reason;

    onConfirm({
      milkStopDate,
      milkStartDate,
      lastMorningMilk: Number(lastMorningMilk || 0),
      lastEveningMilk: Number(lastEveningMilk || 0),
      reason: finalReason,
      totalLactationDays,
      remarks: remarks.trim(),
      logFinalMilk
    });
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-amber-500/40 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-700 to-amber-600 text-white flex items-center justify-between flex-shrink-0">
          <div>
            <h3 className="text-base font-black flex items-center gap-2">
              <span>🛑 STOP MILKING / DRY PERIOD</span>
            </h3>
            <p className="text-xs text-amber-100 mt-0.5">
              {profile.name} ({profile.tagNo}) • {getOrdinalLabel(profile.lactationNo)} Lactation
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {/* Safety Banner */}
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
            <ShieldCheck className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
            <p className="leading-relaxed">
              Saving will change status to <strong>DRY</strong> and stop the active lactation day counter.
              <strong> All previous milking records and history will be preserved permanently.</strong>
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-200 font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Stopping Date & Live Total Days */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-amber-500" />
                <span>Milk Stopping Date *</span>
              </label>
              <input
                type="date"
                required
                value={milkStopDate}
                onChange={(e) => setMilkStopDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-center">
              <span className="text-[10px] font-bold uppercase text-slate-400">
                Total Lactation Days (Auto-Calculated)
              </span>
              <strong className="text-lg font-black text-amber-600 dark:text-amber-400">
                {milkStartDate ? `${totalLactationDays} Days` : 'No start date set'}
              </strong>
              {milkStartDate && (
                <span className="text-[10px] text-slate-500">
                  From {formatDateDMY(milkStartDate)} to {formatDateDMY(milkStopDate)}
                </span>
              )}
            </div>
          </div>

          {/* Last Morning & Evening Milk */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Milk className="w-3.5 h-3.5 text-emerald-500" />
                <span>Last Morning Milk (L)</span>
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="e.g. 2.5"
                value={lastMorningMilk}
                onChange={(e) => setLastMorningMilk(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Milk className="w-3.5 h-3.5 text-indigo-500" />
                <span>Last Evening Milk (L)</span>
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="e.g. 2.0"
                value={lastEveningMilk}
                onChange={(e) => setLastEveningMilk(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={logFinalMilk}
              onChange={(e) => setLogFinalMilk(e.target.checked)}
              className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
            />
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Also record this last morning/evening milk in Milk Production register (if not already entered for this date)
            </span>
          </label>

          {/* Reason */}
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Reason for Stopping *
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {STOP_MILKING_REASONS.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            {reason.startsWith('Other Reason') && (
              <input
                type="text"
                placeholder="Specify reason..."
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                className="w-full mt-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-medium"
              />
            )}
          </div>

          {/* Remarks */}
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Remarks (टिप्पणी)
            </label>
            <textarea
              rows={2}
              placeholder="Optional notes about dry period care, teat sealant, expected calving..."
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black shadow-md transition-all active:scale-95 cursor-pointer"
            >
              🛑 Confirm Stop Milking (DRY)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
