import React, { useState, useEffect } from 'react';
import {
  X,
  Stethoscope,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Calendar,
  ShieldCheck
} from 'lucide-react';
import {
  FAILURE_REASONS,
  REPEAT_AI_SUGGEST_DAYS,
  getTodayIso,
  addDaysToDate,
  formatDateDMY,
  calculateExpectedCalvingDate,
  validatePregnancyCheck
} from '../../utils/aiHistoryUtils';

export const PregnancyCheckModal = ({ record, onClose, onSave }) => {
  const [form, setForm] = useState({
    status: 'pregnant', // 'pregnant' | 'failed' | 'inseminated' (pending)
    pregnancyCheckDate: getTodayIso(),
    expectedCalvingDate: '',
    failureReason: '',
    customFailureReason: '',
    nextAiDate: '',
    notes: ''
  });
  const [errors, setErrors] = useState([]);

  useEffect(() => {
    if (!record) return;
    const today = getTodayIso();
    const defaultCalving =
      record.expectedCalvingDate || calculateExpectedCalvingDate(record.aiDate, record.animalType);
    const defaultNextAi = record.nextAiDate || addDaysToDate(today, REPEAT_AI_SUGGEST_DAYS);
    const isPreset = FAILURE_REASONS.includes(record.failureReason || '');

    setForm({
      status: record.aiResult === 'failed' ? 'failed' : record.aiResult === 'pending' ? 'pregnant' : record.status || 'pregnant',
      pregnancyCheckDate: record.pregnancyCheckDate || today,
      expectedCalvingDate: defaultCalving,
      failureReason: isPreset ? record.failureReason : (record.failureReason ? 'अन्य कारण (Other Reason)' : ''),
      customFailureReason: !isPreset && record.failureReason ? record.failureReason : '',
      nextAiDate: defaultNextAi,
      notes: record.notes || ''
    });
    setErrors([]);
  }, [record]);

  if (!record) return null;

  const resolveFailureReason = () => {
    if (form.failureReason === 'अन्य कारण (Other Reason)') {
      return (form.customFailureReason || '').trim() || 'अन्य कारण';
    }
    return (form.failureReason || '').trim();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const finalReason = resolveFailureReason();
    const payload = {
      status: form.status,
      pregnancyCheckDate: form.status === 'inseminated' ? '' : form.pregnancyCheckDate,
      expectedCalvingDate:
        form.status === 'pregnant'
          ? (form.expectedCalvingDate || calculateExpectedCalvingDate(record.aiDate, record.animalType))
          : record.expectedCalvingDate,
      failureReason: form.status === 'failed' ? finalReason : '',
      nextAiDate: form.status === 'failed' ? form.nextAiDate : '',
      notes: form.notes
    };

    const check = validatePregnancyCheck(payload);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }

    setErrors([]);
    onSave(record, payload);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 text-white flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/30">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black">
                Pregnancy Check / गर्भ जाँच परिणाम
              </h3>
              <p className="text-[11px] text-slate-400">
                {record.animalName} ({record.animalId}) • {record.attemptLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {/* Reference Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <span className="text-[10px] text-slate-400 block">AI तारीख</span>
              <strong className="text-slate-900 dark:text-white">{formatDateDMY(record.aiDate)}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">AI हुए दिन</span>
              <strong className="text-amber-600 dark:text-amber-400">{record.daysSinceAi} दिन</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">Bull / Straw</span>
              <strong className="text-slate-900 dark:text-white truncate block">{record.bullName || record.bullId || 'N/A'}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">Doctor</span>
              <strong className="text-slate-900 dark:text-white truncate block">{record.technicianName || 'N/A'}</strong>
            </div>
          </div>

          {/* Errors */}
          {errors.length > 0 && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs space-y-1">
              {errors.map((err, i) => (
                <div key={i} className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{err}</span>
                </div>
              ))}
            </div>
          )}

          {/* Result Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              Pregnancy Check Result (गर्भ जाँच परिणाम चुनें) *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setForm(prev => ({ ...prev, status: 'pregnant' }))}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  form.status === 'pregnant'
                    ? 'bg-emerald-600/15 border-emerald-500 text-emerald-800 dark:text-emerald-200 shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-emerald-500/40'
                }`}
              >
                <div className="flex items-center gap-1.5 font-black text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>PREGNANT</span>
                </div>
                <p className="text-[10px] mt-1 opacity-80">गर्भ पुष्ट — प्रसव तारीख सेट होगी</p>
              </button>

              <button
                type="button"
                onClick={() => setForm(prev => ({ ...prev, status: 'failed' }))}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  form.status === 'failed'
                    ? 'bg-rose-600/15 border-rose-500 text-rose-800 dark:text-rose-200 shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-rose-500/40'
                }`}
              >
                <div className="flex items-center gap-1.5 font-black text-xs">
                  <AlertTriangle className="w-4 h-4 text-rose-500" />
                  <span>FAILED</span>
                </div>
                <p className="text-[10px] mt-1 opacity-80">खाली — Repeat AI सूची में जाएगी</p>
              </button>

              <button
                type="button"
                onClick={() => setForm(prev => ({ ...prev, status: 'inseminated' }))}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  form.status === 'inseminated'
                    ? 'bg-sky-600/15 border-sky-500 text-sky-800 dark:text-sky-200 shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-sky-500/40'
                }`}
              >
                <div className="flex items-center gap-1.5 font-black text-xs">
                  <Clock className="w-4 h-4 text-sky-500" />
                  <span>PENDING</span>
                </div>
                <p className="text-[10px] mt-1 opacity-80">जाँच अभी प्रतीक्षित रखें</p>
              </button>
            </div>
          </div>

          {/* Check Date */}
          {form.status !== 'inseminated' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Pregnancy Check Date (जाँच तारीख) *
                </label>
                <input
                  type="date"
                  required
                  value={form.pregnancyCheckDate}
                  onChange={(e) => setForm(prev => ({ ...prev, pregnancyCheckDate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {form.status === 'pregnant' && (
                <div>
                  <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Expected Calving Date (प्रसव तारीख)</span>
                  </label>
                  <input
                    type="date"
                    value={form.expectedCalvingDate}
                    onChange={(e) => setForm(prev => ({ ...prev, expectedCalvingDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-emerald-400 dark:border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              {form.status === 'failed' && (
                <div>
                  <label className="block text-xs font-bold text-amber-700 dark:text-amber-400 mb-1">
                    अगली संभावित AI तारीख (Next AI Date)
                  </label>
                  <input
                    type="date"
                    value={form.nextAiDate}
                    onChange={(e) => setForm(prev => ({ ...prev, nextAiDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}
            </div>
          )}

          {/* Failure Reason (Mandatory when Failed) */}
          {form.status === 'failed' && (
            <div className="space-y-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60">
              <div>
                <label className="block text-xs font-bold text-rose-800 dark:text-rose-200 mb-1">
                  Failure का कारण (Reason for AI Failure) *
                </label>
                <select
                  value={form.failureReason}
                  onChange={(e) => setForm(prev => ({ ...prev, failureReason: e.target.value }))}
                  required
                  className="w-full px-3 py-2 text-xs rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <option value="">-- कारण चुनें (Select Failure Reason) --</option>
                  {FAILURE_REASONS.map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              {form.failureReason === 'अन्य कारण (Other Reason)' && (
                <div>
                  <label className="block text-xs font-bold text-rose-800 dark:text-rose-200 mb-1">
                    अन्य कारण लिखें *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.customFailureReason}
                    onChange={(e) => setForm(prev => ({ ...prev, customFailureReason: e.target.value }))}
                    placeholder="उदा. डॉक्टर जाँच में सिस्ट / सूजन मिली..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              )}

              <div className="flex items-start gap-2 text-[11px] text-rose-800 dark:text-rose-300">
                <ShieldCheck className="w-4 h-4 flex-shrink-0 text-emerald-500 mt-0.5" />
                <span>
                  यह AI रिकॉर्ड इतिहास में सुरक्षित रहेगा। सेव करने के बाद भैंस अपने आप <strong>Repeat AI Due</strong> सूची में आ जाएगी।
                </span>
              </div>
            </div>
          )}

          {/* Remarks / Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Remarks / Checkup Notes (डॉक्टर टिप्पणी / नोट्स)
            </label>
            <textarea
              rows="2"
              value={form.notes}
              onChange={(e) => setForm(prev => ({ ...prev, notes: e.target.value }))}
              placeholder="डॉक्टर की सलाह, दवा, अगली जाँच विवरण..."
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
              <CheckCircle2 className="w-4 h-4" />
              <span>परिणाम सेव करें (Save Result)</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
