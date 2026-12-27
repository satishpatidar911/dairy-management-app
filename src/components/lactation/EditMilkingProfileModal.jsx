import React, { useState, useMemo } from 'react';
import { X, Save, Calendar, Clock, ShieldCheck } from 'lucide-react';
import {
  MILKING_STATUS_OPTIONS,
  addDaysToDate,
  calculateDaysInMilk,
  formatDateDMY,
  getDefaultDryDays
} from '../../utils/lactationUtils';

export const EditMilkingProfileModal = ({ profile, onClose, onSave }) => {
  const [calvingDate, setCalvingDate] = useState(profile?.calvingDate || '');
  const [milkStartDate, setMilkStartDate] = useState(profile?.milkStartDate || profile?.calvingDate || '');
  const [milkStartManuallyEdited, setMilkStartManuallyEdited] = useState(
    !!(profile?.milkStartDate && profile?.calvingDate && profile.milkStartDate !== profile.calvingDate)
  );
  const [lactationNo, setLactationNo] = useState(String(profile?.lactationNo || 1));
  const [morningMilkingTime, setMorningMilkingTime] = useState(profile?.morningStartTime || '05:30');
  const [eveningMilkingTime, setEveningMilkingTime] = useState(profile?.eveningStartTime || '17:30');
  const [plannedDryDays, setPlannedDryDays] = useState(
    String(profile?.plannedDryDays || getDefaultDryDays(profile?.type))
  );
  const [currentFat, setCurrentFat] = useState(
    profile?.currentFat > 0 ? String(profile.currentFat) : ''
  );
  const [status, setStatus] = useState(profile?.status || 'milking');
  const [notes, setNotes] = useState(profile?.activeLactation?.notes || '');

  const effectiveMilkStartDate = milkStartDate || calvingDate || '';

  const liveDaysInMilk = useMemo(() => {
    if (!effectiveMilkStartDate) return 0;
    return calculateDaysInMilk(effectiveMilkStartDate);
  }, [effectiveMilkStartDate]);

  const livePlannedDryDate = useMemo(() => {
    if (!effectiveMilkStartDate || !plannedDryDays || Number(plannedDryDays) <= 0) return '';
    return addDaysToDate(effectiveMilkStartDate, Number(plannedDryDays));
  }, [effectiveMilkStartDate, plannedDryDays]);

  if (!profile) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      calvingDate: calvingDate || null,
      milkStartDate: effectiveMilkStartDate || null,
      lactationNo: Math.max(1, Number(lactationNo || 1)),
      morningMilkingTime,
      eveningMilkingTime,
      plannedDryDays: Number(plannedDryDays || getDefaultDryDays(profile.type)),
      plannedDryDate: livePlannedDryDate || null,
      currentFat: currentFat !== '' ? Number(currentFat) : undefined,
      status,
      notes: notes.trim()
    });
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 text-white flex items-center justify-between flex-shrink-0">
          <div>
            <h3 className="text-base font-black">
              Edit Animal Milking Profile
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
              <span className="font-mono text-emerald-400 font-bold">{profile.tagNo}</span>
              <span>• {profile.name} • {profile.breed}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>Permanent Animal ID (Locked):</span>
            </div>
            <strong className="font-mono text-emerald-600 dark:text-emerald-400">{profile.animalId}</strong>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Lactation Number
              </label>
              <input
                type="number"
                min="1"
                value={lactationNo}
                onChange={(e) => setLactationNo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Milking Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              >
                {MILKING_STATUS_OPTIONS.map(o => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                <span>Calving / Delivery Date (ब्यांत तारीख)</span>
              </label>
              <input
                type="date"
                value={calvingDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setCalvingDate(val);
                  if (!milkStartManuallyEdited || !milkStartDate) {
                    setMilkStartDate(val);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-teal-500" />
                <span>Milk Starting Date (Auto from Delivery)</span>
              </label>
              <input
                type="date"
                value={effectiveMilkStartDate}
                onChange={(e) => {
                  setMilkStartDate(e.target.value);
                  setMilkStartManuallyEdited(!!e.target.value && e.target.value !== calvingDate);
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                Auto-set from Delivery Date (बदलाव करना हो तो बदलें)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Clock className="w-3 h-3 text-amber-500" />
                <span>Morning Time</span>
              </label>
              <input
                type="time"
                value={morningMilkingTime}
                onChange={(e) => setMorningMilkingTime(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-1">
                <Clock className="w-3 h-3 text-indigo-500" />
                <span>Evening Time</span>
              </label>
              <input
                type="time"
                value={eveningMilkingTime}
                onChange={(e) => setEveningMilkingTime(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Dry Target (d)
              </label>
              <input
                type="number"
                min="30"
                max="600"
                value={plannedDryDays}
                onChange={(e) => setPlannedDryDays(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Current Fat %
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="15"
                placeholder="e.g. 6.8"
                value={currentFat}
                onChange={(e) => setCurrentFat(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold"
              />
            </div>
          </div>

          {effectiveMilkStartDate && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex flex-wrap items-center justify-between gap-2 text-emerald-900 dark:text-emerald-200">
              <span>Calculated Days in Milk: <strong className="font-black">{liveDaysInMilk} Days</strong></span>
              {livePlannedDryDate && (
                <span>Planned Dry: <strong>{formatDateDMY(livePlannedDryDate)}</strong></span>
              )}
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Notes (टिप्पणी)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional milking remarks..."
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
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Save Milking Profile</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
