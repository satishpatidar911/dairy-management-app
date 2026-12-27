import React, { useState, useMemo } from 'react';
import { X, Sparkles, Calendar, Clock, AlertTriangle, ShieldCheck } from 'lucide-react';
import {
  addDaysToDate,
  formatDateDMY,
  getDefaultDryDays,
  getNextLactationNumber,
  getOrdinalLabel,
  getTodayIso
} from '../../utils/lactationUtils';

export const StartLactationModal = ({ profile, lactationRecords = [], initialCalvingDate = null, onClose, onConfirm }) => {
  const suggestedNo = useMemo(
    () => (profile ? getNextLactationNumber(lactationRecords, profile.animal) : 1),
    [lactationRecords, profile]
  );

  const defaultCalving = initialCalvingDate || getTodayIso();
  const [lactationNumber, setLactationNumber] = useState(String(suggestedNo));
  const [calvingDate, setCalvingDate] = useState(defaultCalving);
  const [milkStartDate, setMilkStartDate] = useState(defaultCalving);
  const [milkStartManuallyEdited, setMilkStartManuallyEdited] = useState(false);
  const [morningStartTime, setMorningStartTime] = useState(profile?.morningStartTime || '05:30');
  const [eveningStartTime, setEveningStartTime] = useState(profile?.eveningStartTime || '17:30');
  const [plannedDryDays, setPlannedDryDays] = useState(
    String(profile?.plannedDryDays || getDefaultDryDays(profile?.type))
  );
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const plannedDryDate = useMemo(() => {
    const days = Number(plannedDryDays || 0);
    if (!milkStartDate || days <= 0) return '';
    return addDaysToDate(milkStartDate, days);
  }, [milkStartDate, plannedDryDays]);

  if (!profile) return null;

  const hasActive = !!profile.activeLactation;

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    if (!calvingDate) {
      setError('Please enter the new Calving Date.');
      return;
    }
    if (!milkStartDate) {
      setError('Please enter the new Milk Starting Date.');
      return;
    }
    if (milkStartDate < calvingDate) {
      setError('Milk Starting Date cannot be earlier than the Calving Date.');
      return;
    }
    const num = Number(lactationNumber);
    if (!Number.isInteger(num) || num < 1) {
      setError('Lactation number must be a positive integer.');
      return;
    }

    onConfirm({
      lactationNumber: num,
      calvingDate,
      milkStartDate,
      morningStartTime,
      eveningStartTime,
      plannedDryDays: Number(plannedDryDays || 0) || getDefaultDryDays(profile.type),
      plannedDryDate: plannedDryDate || null,
      notes: notes.trim()
    });
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-emerald-500/40 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-700 to-teal-600 text-white flex items-center justify-between flex-shrink-0">
          <div>
            <h3 className="text-base font-black flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              <span>START NEW LACTATION (नया ब्यांत शुरू करें)</span>
            </h3>
            <p className="text-xs text-emerald-100 mt-0.5">
              {profile.name} ({profile.tagNo}) • Previous: {getOrdinalLabel(profile.lactationNo)}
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
          {/* History Safe Banner */}
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-2.5 text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p className="leading-relaxed">
              Creates a <strong>separate new lactation record</strong> and starts a fresh day counter.
              Previous lactation history is <strong>never overwritten</strong>.
            </p>
          </div>

          {hasActive && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
              <p className="leading-relaxed">
                This animal currently has an active {getOrdinalLabel(profile.activeLactation.lactationNumber)} lactation
                (started {formatDateDMY(profile.activeLactation.milkStartDate)}). It will be safely closed & archived
                as <strong>completed</strong> before opening the new lactation to prevent duplicates.
              </p>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-200 font-bold">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                New Lactation No *
              </label>
              <input
                type="number"
                min="1"
                required
                value={lactationNumber}
                onChange={(e) => setLactationNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-slate-950 text-emerald-700 dark:text-emerald-300 font-black text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                <span>Calving / Delivery Date *</span>
              </label>
              <input
                type="date"
                required
                value={calvingDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setCalvingDate(val);
                  if (!milkStartManuallyEdited || !milkStartDate || milkStartDate < val) {
                    setMilkStartDate(val);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-teal-500" />
                <span>Milk Start Date (Auto) *</span>
              </label>
              <input
                type="date"
                required
                value={milkStartDate}
                onChange={(e) => {
                  setMilkStartDate(e.target.value);
                  setMilkStartManuallyEdited(!!e.target.value && e.target.value !== calvingDate);
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                Starts from Delivery Date
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                <span>Morning Start Time</span>
              </label>
              <input
                type="time"
                value={morningStartTime}
                onChange={(e) => setMorningStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-indigo-500" />
                <span>Evening Start Time</span>
              </label>
              <input
                type="time"
                value={eveningStartTime}
                onChange={(e) => setEveningStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Planned Dry Days
              </label>
              <input
                type="number"
                min="30"
                max="600"
                value={plannedDryDays}
                onChange={(e) => setPlannedDryDays(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>
          </div>

          {plannedDryDate && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-slate-500 font-semibold">Planned Dry Period Date:</span>
              <strong className="text-emerald-700 dark:text-emerald-400 font-black">
                {formatDateDMY(plannedDryDate)} ({plannedDryDays} days)
              </strong>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Notes / Calf Info (टिप्पणी)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Healthy female calf born, normal calving..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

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
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black shadow-md transition-all active:scale-95 cursor-pointer"
            >
              ✓ Create {getOrdinalLabel(Number(lactationNumber) || suggestedNo)} Lactation
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
