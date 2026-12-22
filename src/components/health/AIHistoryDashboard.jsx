import React, { useState, useMemo } from 'react';
import {
  Search,
  Download,
  Printer,
  ClipboardList,
  RotateCcw,
  Stethoscope,
  TrendingUp,
  AlertTriangle,
  IndianRupee,
  Layers,
  CheckCircle2,
  Clock,
  X
} from 'lucide-react';
import {
  formatDateDMY,
  getStatusDisplay,
  buildAnimalReportCsv
} from '../../utils/aiHistoryUtils';

export const AIHistoryDashboard = ({
  stats,
  animalSummaries = [],
  onOpenHistory,
  onRepeatAi,
  onOpenPdCheck
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [reportFilter, setReportFilter] = useState('all'); // all | repeat | pd_due | pending | successful | failed_history | multi

  const filteredSummaries = useMemo(() => {
    return animalSummaries.filter(s => {
      if (reportFilter === 'repeat' && !s.repeatAiDue) return false;
      if (reportFilter === 'pd_due' && !s.pdDue) return false;
      if (reportFilter === 'pending' && s.lastAiResult !== 'pending') return false;
      if (reportFilter === 'successful' && !(s.lastAiResult === 'pregnant' || s.lastAiResult === 'calved')) return false;
      if (reportFilter === 'failed_history' && s.failedCount === 0) return false;
      if (reportFilter === 'multi' && s.totalAttempts < 2) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        (s.animalId || '').toLowerCase().includes(q) ||
        (s.animalName || '').toLowerCase().includes(q) ||
        (s.lastBull || '').toLowerCase().includes(q) ||
        (s.lastDoctor || '').toLowerCase().includes(q) ||
        (s.failureReasons || []).some(r => r.toLowerCase().includes(q))
      );
    });
  }, [animalSummaries, reportFilter, searchQuery]);

  const handleExportCsv = () => {
    const csv = buildAnimalReportCsv(filteredSummaries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AI_History_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const kpiCards = [
    {
      label: 'Total AI (कुल AI)',
      value: stats.totalAi,
      sub: `${stats.totalAnimalsTracked} पशुओं का रिकॉर्ड`,
      color: 'from-slate-800 to-slate-900 border-slate-700 text-white',
      filterKey: 'all'
    },
    {
      label: 'Pending AI (लंबित)',
      value: stats.pendingAi,
      sub: stats.pdDueCount > 0 ? `🔔 ${stats.pdDueCount} का 30+ दिन PD ड्यू` : 'सभी जाँच समय पर',
      color: 'from-sky-900/80 to-slate-900 border-sky-700/60 text-sky-200',
      filterKey: 'pending'
    },
    {
      label: 'Failed AI (असफल)',
      value: stats.failedAi,
      sub: 'सभी पुराने प्रयास सुरक्षित',
      color: 'from-rose-900/80 to-slate-900 border-rose-700/60 text-rose-200',
      filterKey: 'failed_history'
    },
    {
      label: 'Successful AI (सफल)',
      value: stats.successfulAi,
      sub: `Pregnant: ${stats.pregnantAi} • Calved: ${stats.calvedAi}`,
      color: 'from-emerald-900/80 to-slate-900 border-emerald-600/60 text-emerald-200',
      filterKey: 'successful'
    },
    {
      label: 'Repeat AI Due',
      value: stats.repeatAiDue,
      sub: 'दोबारा AI के लिए तैयार भैंसें',
      color: 'from-amber-900/80 to-slate-900 border-amber-600/60 text-amber-200',
      filterKey: 'repeat'
    },
    {
      label: '2nd Attempt AI',
      value: stats.secondAttemptAi,
      sub: 'दूसरी बार AI प्रयास',
      color: 'from-indigo-900/80 to-slate-900 border-indigo-600/60 text-indigo-200',
      filterKey: 'multi'
    },
    {
      label: '3rd+ Attempt AI',
      value: stats.thirdPlusAttemptAi,
      sub: `तीसरी AI: ${stats.thirdAttemptExact || 0}`,
      color: 'from-purple-900/80 to-slate-900 border-purple-600/60 text-purple-200',
      filterKey: 'multi'
    },
    {
      label: 'Total AI Cost',
      value: `₹${Number(stats.totalAiCost || 0).toLocaleString('en-IN')}`,
      sub: `सफलता दर: ${stats.successRate}%`,
      color: 'from-teal-900/80 to-slate-900 border-teal-600/60 text-teal-200',
      filterKey: 'all'
    }
  ];

  const getStatusBadge = (aiResult) => {
    const st = getStatusDisplay(aiResult);
    switch (aiResult) {
      case 'pregnant':
        return <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 text-[11px] font-extrabold">{st.icon} PREGNANT</span>;
      case 'calved':
        return <span className="px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-500/40 text-[11px] font-extrabold">{st.icon} CALVED</span>;
      case 'failed':
        return <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40 text-[11px] font-extrabold">{st.icon} FAILED</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40 text-[11px] font-extrabold">{st.icon} PENDING</span>;
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in">
      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpiCards.map((card, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setReportFilter(card.filterKey)}
            className={`text-left p-4 rounded-2xl bg-gradient-to-br border shadow-md hover:scale-[1.02] transition-all cursor-pointer ${card.color}`}
          >
            <span className="text-[11px] font-bold uppercase tracking-wide opacity-85 block">
              {card.label}
            </span>
            <div className="text-2xl sm:text-3xl font-black mt-1">
              {card.value}
            </div>
            <span className="text-[11px] opacity-75 block mt-1">
              {card.sub}
            </span>
          </button>
        ))}
      </div>

      {/* Analytics Row: Conception Rate + Failure Reason Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Conception / Doctor Success Rate */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              <span>AI सफलता दर (Conception Rate)</span>
            </h3>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-black border border-emerald-500/30">
              {stats.successRate}%
            </span>
          </div>

          <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-3 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.min(100, stats.successRate)}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
              <strong className="text-emerald-700 dark:text-emerald-300 text-base block">{stats.successfulAi}</strong>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">सफल (Pregnant/Calved)</span>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60">
              <strong className="text-rose-700 dark:text-rose-300 text-base block">{stats.failedAi}</strong>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">असफल (Failed)</span>
            </div>
            <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60">
              <strong className="text-sky-700 dark:text-sky-300 text-base block">{stats.pendingAi}</strong>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">लंबित (Pending)</span>
            </div>
          </div>

          {/* Doctor Summary */}
          {stats.doctorStats && stats.doctorStats.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <span className="text-[11px] font-bold text-slate-400 uppercase block">Doctor / Worker Performance</span>
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {stats.doctorStats.map((doc, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[180px]">{doc.doctor}</span>
                    <div className="flex items-center gap-2 text-[11px] whitespace-nowrap">
                      <span className="text-slate-400">Total: <strong className="text-slate-900 dark:text-white">{doc.total}</strong></span>
                      <span className="text-emerald-500 font-bold">✓{doc.success}</span>
                      <span className="text-rose-500 font-bold">✕{doc.failed}</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-black">
                        {doc.successRate}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Failure Reason Breakdown */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              <span>AI Failure के कारण विश्लेषण</span>
            </h3>
            <span className="text-xs font-bold text-rose-500">कुल {stats.failedAi} Failed</span>
          </div>

          {!stats.failureReasonBreakdown || stats.failureReasonBreakdown.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              अभी कोई AI Failure रिकॉर्ड नहीं है।
            </div>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {stats.failureReasonBreakdown.map((item, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate pr-2">{item.reason}</span>
                    <span className="text-[11px] font-black text-rose-500 whitespace-nowrap">
                      {item.count} बार ({item.percent}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-2 rounded-full bg-gradient-to-r from-rose-600 to-amber-500"
                      style={{ width: `${Math.min(100, item.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Animal-Wise AI Report Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-md">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-500" />
                <span>Animal Wise AI Report (पशु-वार AI रिपोर्ट)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                प्रत्येक भैंस/गाय के कुल AI प्रयास, आखिरी तारीख, परिणाम, अंतर दिन और कुल खर्च
              </p>
            </div>

            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Excel / CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            </div>
          </div>

          {/* Search & Filter Chips */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Animal ID, नाम, Bull, Doctor खोजें..."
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

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'all', label: `सभी (${animalSummaries.length})` },
                { id: 'repeat', label: `🔁 Repeat AI Due (${stats.repeatAiDue})` },
                { id: 'pd_due', label: `🔔 30+d PD Due (${stats.pdDueCount})` },
                { id: 'pending', label: `⏳ Pending` },
                { id: 'successful', label: `✓ Successful` },
                { id: 'failed_history', label: `✕ Failed History` },
                { id: 'multi', label: `2+ Attempts` }
              ].map(chip => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setReportFilter(chip.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-all cursor-pointer ${
                    reportFilter === chip.id
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="text-left">Animal ID / नाम</th>
                <th className="text-center">Total AI</th>
                <th className="text-left">Last AI Date</th>
                <th className="text-center">Last Result</th>
                <th className="text-left">Bull / Doctor</th>
                <th className="text-center">Avg Gap</th>
                <th className="text-right">Total Cost</th>
                <th className="text-left">Next Status</th>
                <th className="text-center no-print">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredSummaries.length === 0 ? (
                <tr>
                  <td colSpan="9" className="text-center py-8 text-slate-400">
                    कोई मिलान वाला पशु रिकॉर्ड नहीं मिला।
                  </td>
                </tr>
              ) : (
                filteredSummaries.map(s => (
                  <tr key={s.animalKey}>
                    <td>
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span>{s.animalType === 'cow' ? '🐄' : '🐃'}</span>
                        <span>{s.animalName}</span>
                      </div>
                      <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                        {s.animalId}
                      </span>
                    </td>
                    <td className="text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                        s.totalAttempts >= 3
                          ? 'bg-purple-500/20 text-purple-300'
                          : s.totalAttempts === 2
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                      }`}>
                        {s.totalAttempts}
                      </span>
                    </td>
                    <td className="font-semibold whitespace-nowrap">{formatDateDMY(s.lastAiDate)}</td>
                    <td className="text-center">{getStatusBadge(s.lastAiResult)}</td>
                    <td>
                      <div className="font-semibold truncate max-w-[160px]">{s.lastBull || '—'}</div>
                      <div className="text-[10px] opacity-75 truncate max-w-[160px]">{s.lastDoctor || '—'}</div>
                    </td>
                    <td className="text-center whitespace-nowrap">
                      {s.avgGapDays !== null ? `${s.avgGapDays} दिन` : '—'}
                    </td>
                    <td className="text-right font-bold whitespace-nowrap">
                      ₹{Number(s.totalCost || 0).toLocaleString('en-IN')}
                    </td>
                    <td>
                      <span className="text-[11px] font-semibold">{s.nextAiStatus}</span>
                      {s.failureReasons.length > 0 && (
                        <div className="text-[10px] text-rose-400 truncate max-w-[170px]" title={s.failureReasons.join(', ')}>
                          कारण: {s.failureReasons[s.failureReasons.length - 1]}
                        </div>
                      )}
                    </td>
                    <td className="no-print">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenHistory(s)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <ClipboardList className="w-3 h-3" />
                          <span>AI HISTORY</span>
                        </button>
                        {s.repeatAiDue && (
                          <button
                            type="button"
                            onClick={() => onRepeatAi(s.lastAttempt)}
                            className="p-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                            title="Repeat AI दर्ज करें"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {s.lastAiResult === 'pending' && (
                          <button
                            type="button"
                            onClick={() => onOpenPdCheck(s.lastAttempt)}
                            className="p-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
                            title="Pregnancy Check अपडेट करें"
                          >
                            <Stethoscope className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {filteredSummaries.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">कोई रिकॉर्ड नहीं मिला।</div>
          ) : (
            filteredSummaries.map(s => (
              <div key={`mob-${s.animalKey}`} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{s.animalType === 'cow' ? '🐄' : '🐃'}</span>
                      <span className="truncate">{s.animalName}</span>
                    </div>
                    <span className="font-mono text-[10px] text-emerald-500 font-bold">{s.animalId}</span>
                  </div>
                  {getStatusBadge(s.lastAiResult)}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-950 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div><span className="text-[10px] text-slate-400 block">Total AI</span><strong>{s.totalAttempts} Attempts</strong></div>
                  <div><span className="text-[10px] text-slate-400 block">Last AI Date</span><strong>{formatDateDMY(s.lastAiDate)}</strong></div>
                  <div><span className="text-[10px] text-slate-400 block">Avg Gap</span><strong>{s.avgGapDays !== null ? `${s.avgGapDays} दिन` : '—'}</strong></div>
                  <div><span className="text-[10px] text-slate-400 block">Total Cost</span><strong>₹{Number(s.totalCost || 0).toLocaleString('en-IN')}</strong></div>
                </div>

                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {s.nextAiStatus}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenHistory(s)}
                    className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    <span>📋 AI HISTORY</span>
                  </button>
                  {s.repeatAiDue && (
                    <button
                      type="button"
                      onClick={() => onRepeatAi(s.lastAttempt)}
                      className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
                    >
                      🔁 Repeat
                    </button>
                  )}
                  {s.lastAiResult === 'pending' && (
                    <button
                      type="button"
                      onClick={() => onOpenPdCheck(s.lastAttempt)}
                      className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                    >
                      🩺 Check
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
