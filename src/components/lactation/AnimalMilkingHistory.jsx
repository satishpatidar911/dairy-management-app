import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Milk,
  Trophy,
  Download,
  FileSpreadsheet,
  StopCircle,
  Sparkles,
  Edit3,
  Droplets
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import { exportReportToPDF, exportReportToExcel } from '../../services/exportService';
import {
  formatDateDMY,
  getOrdinalLabel
} from '../../utils/lactationUtils';

export const AnimalMilkingHistory = ({
  profile,
  onBack,
  onStopMilking,
  onStartNewLactation,
  onEditProfile
}) => {
  const { farmProfile } = useAuth();
  const [selectedLacFilter, setSelectedLacFilter] = useState('all');

  const filteredDaily = useMemo(() => {
    if (!profile) return [];
    if (selectedLacFilter === 'all') {
      return [...profile.allDailyHistory].reverse();
    }
    const lac = profile.lactations.find(l => l.id === selectedLacFilter);
    return lac ? [...lac.dailyHistory].reverse() : [];
  }, [profile, selectedLacFilter]);

  const chartDaily = useMemo(() => {
    return [...filteredDaily].reverse().slice(-45).map(d => ({
      date: formatDateDMY(d.date).slice(0, 5),
      morning: d.morning,
      evening: d.evening,
      total: d.total,
      fat: d.avgFat
    }));
  }, [filteredDaily]);

  const comparisonChartData = useMemo(() => {
    if (!profile) return [];
    return profile.lactations.map(l => ({
      name: getOrdinalLabel(l.lactationNumber),
      totalMilk: l.totalMilk,
      daysInMilk: l.daysInMilk,
      avgDaily: l.avgDailyMilk
    }));
  }, [profile]);

  if (!profile) return null;

  const handleExportPDF = () => {
    exportReportToPDF({
      title: `Milking & Lactation History — ${profile.name} (${profile.tagNo})`,
      subtitle: `Permanent ID: ${profile.animalId} | Breed: ${profile.breed} | Status: ${profile.status.toUpperCase()}`,
      farmProfile,
      summaryRows: [
        { label: 'Animal ID / Tag', value: `${profile.animalId} / ${profile.tagNo}` },
        { label: 'Animal Name & Breed', value: `${profile.name} (${profile.breed})` },
        { label: 'Current Lactation No', value: getOrdinalLabel(profile.lactationNo) },
        { label: 'Current Days in Milk', value: `${profile.daysInMilk} Days` },
        { label: 'Total Lifetime Milk', value: `${profile.lifetimeMilk} L` },
        { label: 'Total Production Days', value: `${profile.totalMilkProductionDays} Days` },
        { label: 'Best Lactation', value: profile.bestLactation ? `${getOrdinalLabel(profile.bestLactation.lactationNumber)} (${profile.bestLactation.totalMilk} L / ${profile.bestLactation.daysInMilk}d)` : 'N/A' }
      ],
      columns: [
        { header: 'Lactation', key: 'lac' },
        { header: 'Calving Date', key: 'calving' },
        { header: 'Milk Start', key: 'start' },
        { header: 'Milk Stop', key: 'stop' },
        { header: 'Days', key: 'days' },
        { header: 'Total (L)', key: 'total' },
        { header: 'Avg/Day (L)', key: 'avg' },
        { header: 'Avg Fat %', key: 'fat' },
        { header: 'Status', key: 'status' }
      ],
      rows: profile.lactations.map(l => ({
        lac: getOrdinalLabel(l.lactationNumber),
        calving: formatDateDMY(l.calvingDate),
        start: formatDateDMY(l.milkStartDate),
        stop: l.milkStopDate ? formatDateDMY(l.milkStopDate) : 'Active',
        days: l.daysInMilk,
        total: l.totalMilk,
        avg: l.avgDailyMilk,
        fat: l.avgFat || '—',
        status: l.status.toUpperCase()
      })),
      filename: `Milking_History_${profile.tagNo.replace(/[^A-Za-z0-9_-]/g, '_')}`
    });
  };

  const handleExportExcel = () => {
    exportReportToExcel({
      sheetName: 'Lactation History',
      summaryRows: [
        { label: 'Animal ID', value: profile.animalId },
        { label: 'Tag No', value: profile.tagNo },
        { label: 'Name', value: profile.name },
        { label: 'Breed', value: profile.breed },
        { label: 'Status', value: profile.status.toUpperCase() },
        { label: 'Lifetime Milk (L)', value: profile.lifetimeMilk },
        { label: 'Total Production Days', value: profile.totalMilkProductionDays },
        { label: 'Previous Lactation Days', value: profile.previousLactationDays },
        { label: 'Current Days in Milk', value: profile.daysInMilk }
      ],
      columns: [
        { header: 'Date', key: 'date' },
        { header: 'Morning (L)', key: 'morning' },
        { header: 'Evening (L)', key: 'evening' },
        { header: 'Total (L)', key: 'total' },
        { header: 'Avg Fat %', key: 'fat' },
        { header: 'Avg SNF %', key: 'snf' }
      ],
      rows: filteredDaily.map(d => ({
        date: formatDateDMY(d.date),
        morning: d.morning,
        evening: d.evening,
        total: d.total,
        fat: d.avgFat || '',
        snf: d.avgSnf || ''
      })),
      filename: `Milking_History_${profile.tagNo.replace(/[^A-Za-z0-9_-]/g, '_')}`
    });
  };

  const statusPill = (st) => {
    switch (st) {
      case 'milking': return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
      case 'dry': return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
      case 'pregnant': return 'bg-purple-500/20 text-purple-300 border-purple-500/40';
      case 'sold': return 'bg-slate-600/30 text-slate-300 border-slate-500/40';
      default: return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Milking Table</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPDF}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* Animal Profile Hero */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 text-white p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xl">{profile.type === 'cow' ? '🐄' : '🐃'}</span>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">{profile.name}</h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border uppercase ${statusPill(profile.status)}`}>
                {profile.status}
              </span>
              {profile.status === 'dry' && profile.drySinceDate && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-600/30 border border-amber-500/40 text-amber-200 text-[11px] font-bold">
                  Dry Since: {formatDateDMY(profile.drySinceDate)} ({profile.daysDry}d)
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
              <span className="font-mono font-bold text-emerald-400">ID: {profile.animalId}</span>
              <span className="font-mono text-slate-400">Tag: {profile.tagNo}</span>
              <span>• {profile.breed}</span>
              {profile.dob && <span>• DOB: {formatDateDMY(profile.dob)}</span>}
              <span>• <Clock className="w-3 h-3 inline text-amber-400" /> {profile.morningStartTime} / {profile.eveningStartTime}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onEditProfile && (
              <button
                type="button"
                onClick={() => onEditProfile(profile)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
            )}
            {onStopMilking && profile.status !== 'dry' && profile.status !== 'sold' && (
              <button
                type="button"
                onClick={() => onStopMilking(profile)}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>STOP MILKING</span>
              </button>
            )}
            {onStartNewLactation && profile.status !== 'sold' && (
              <button
                type="button"
                onClick={() => onStartNewLactation(profile)}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>+ NEW LACTATION</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2">
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Current Lactation</span>
            <strong className="text-lg font-black text-white">{getOrdinalLabel(profile.lactationNo)}</strong>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Days in Milk</span>
            <strong className="text-lg font-black text-emerald-400">
              {profile.milkStartDate ? `${profile.daysInMilk} d` : '—'}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Prev Lactation Days</span>
            <strong className="text-lg font-black text-sky-400">{profile.previousLactationDays} d</strong>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Prod. Days</span>
            <strong className="text-lg font-black text-white">{profile.totalMilkProductionDays} d</strong>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Lifetime Milk</span>
            <strong className="text-lg font-black text-amber-400">{profile.lifetimeMilk} L</strong>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Days to Dry</span>
            <strong className={`text-lg font-black ${
              profile.daysRemainingToDry !== null && profile.daysRemainingToDry <= 30
                ? 'text-rose-400'
                : 'text-teal-400'
            }`}>
              {profile.status === 'dry'
                ? 'DRY'
                : profile.daysRemainingToDry !== null
                ? `${profile.daysRemainingToDry} d`
                : '—'}
            </strong>
          </div>
        </div>
      </div>

      {/* Lactation Comparison Card (1st vs 2nd vs 3rd+) */}
      {profile.lactations.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-500" />
                <span>Lactation Comparison (ब्यांत तुलना — किस ब्यांत में सबसे ज्यादा दूध)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compare total yield, milking days, daily average, and fat % across every lactation.
              </p>
            </div>
            {profile.bestLactation && (
              <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300 text-xs font-black">
                🏆 Best: {getOrdinalLabel(profile.bestLactation.lactationNumber)} ({profile.bestLactation.totalMilk} L)
              </span>
            )}
          </div>

          {comparisonChartData.length > 1 && (
            <div className="h-56 w-full bg-slate-50 dark:bg-slate-950/60 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                  <XAxis dataKey="name" fontSize={11} stroke="#94a3b8" />
                  <YAxis fontSize={11} stroke="#94a3b8" />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      color: '#f8fafc',
                      fontSize: 12
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="totalMilk" name="Total Milk (L)" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="daysInMilk" name="Days in Milk" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Chronological Lactation Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {profile.lactations.map(lac => {
              const isBest = profile.bestLactation?.id === lac.id && profile.lactations.length > 1;
              return (
                <div
                  key={lac.id}
                  className={`p-4 rounded-2xl border space-y-3 ${
                    lac.status === 'active'
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-400/60'
                      : 'bg-slate-50 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-black text-xs">
                        {getOrdinalLabel(lac.lactationNumber)} Lactation
                      </span>
                      {isBest && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-black border border-amber-500/40">
                          🏆 Best
                        </span>
                      )}
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                      lac.status === 'active'
                        ? 'bg-emerald-600 text-white'
                        : lac.status === 'dry'
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-600 text-white'
                    }`}>
                      {lac.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Calving Date</span>
                      <strong className="text-slate-900 dark:text-white">{formatDateDMY(lac.calvingDate)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Milk Start</span>
                      <strong className="text-slate-900 dark:text-white">{formatDateDMY(lac.milkStartDate)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Milk Stop</span>
                      <strong className="text-slate-900 dark:text-white">
                        {lac.milkStopDate ? formatDateDMY(lac.milkStopDate) : 'Active'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Total Days</span>
                      <strong className="text-emerald-600 dark:text-emerald-400 font-black">{lac.daysInMilk} Days</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Total Milk</span>
                      <strong className="text-slate-900 dark:text-white font-black">{lac.totalMilk} L</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Avg Daily / Fat</span>
                      <strong className="text-slate-900 dark:text-white">
                        {lac.avgDailyMilk} L • {lac.avgFat > 0 ? `${lac.avgFat}%` : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Morning Total</span>
                      <strong className="text-amber-600 dark:text-amber-400">{lac.morningTotal} L</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Evening Total</span>
                      <strong className="text-indigo-600 dark:text-indigo-400">{lac.eveningTotal} L</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Peak Day</span>
                      <strong className="text-slate-900 dark:text-white">
                        {lac.peakDay ? `${lac.peakDay.total} L` : '—'}
                      </strong>
                    </div>
                  </div>

                  {lac.stopReason && (
                    <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 text-[11px] text-amber-900 dark:text-amber-200">
                      <strong>Stop Reason:</strong> {lac.stopReason}
                      {lac.stopRemarks ? ` — ${lac.stopRemarks}` : ''}
                    </div>
                  )}
                  {lac.notes && (
                    <p className="text-[11px] text-slate-500 italic">{lac.notes}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {profile.lactations.length === 0 && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-black text-sm text-amber-950 dark:text-amber-200">
              No Lactation History Records Yet
            </h4>
            <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
              Set the real Calving Date and Milk Starting Date via <strong>Edit Profile</strong> or <strong>+ New Lactation</strong> to start tracking exact Days in Milk and lactation history.
            </p>
          </div>
          {onEditProfile && (
            <button
              type="button"
              onClick={() => onEditProfile(profile)}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black whitespace-nowrap cursor-pointer"
            >
              Configure Milking Dates
            </button>
          )}
        </div>
      )}

      {/* Daily Milk Production & Fat % Charts */}
      {chartDaily.length > 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-md">
            <h4 className="text-sm font-black text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <Milk className="w-4 h-4 text-emerald-500" />
              <span>Daily Morning & Evening Milk Trend</span>
            </h4>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={chartDaily}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                <XAxis dataKey="date" fontSize={10} stroke="#94a3b8" />
                <YAxis fontSize={10} stroke="#94a3b8" unit="L" />
                <Tooltip contentStyle={{ borderRadius: 10, backgroundColor: '#0f172a', borderColor: '#334155', color: '#fff', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="morning" name="Morning (L)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="evening" name="Evening (L)" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-md">
            <h4 className="text-sm font-black text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <Droplets className="w-4 h-4 text-sky-500" />
              <span>Fat Percentage History (%)</span>
            </h4>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={chartDaily}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                <XAxis dataKey="date" fontSize={10} stroke="#94a3b8" />
                <YAxis fontSize={10} stroke="#94a3b8" unit="%" />
                <Tooltip contentStyle={{ borderRadius: 10, backgroundColor: '#0f172a', borderColor: '#334155', color: '#fff', fontSize: 12 }} />
                <Line type="monotone" dataKey="fat" name="Fat %" stroke="#0ea5e9" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Daily Milk History Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-md space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-500" />
            <span>Daily Milk Production History ({filteredDaily.length} Days)</span>
          </h4>
          {profile.lactations.length > 0 && (
            <select
              value={selectedLacFilter}
              onChange={(e) => setSelectedLacFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-slate-100"
            >
              <option value="all">All Lactations ({profile.allDailyHistory.length} days)</option>
              {profile.lactations.map(l => (
                <option key={l.id} value={l.id}>
                  {getOrdinalLabel(l.lactationNumber)} Lactation ({l.recordedDays} days)
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs min-w-[540px]">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5 text-right">Morning (L)</th>
                <th className="px-3 py-2.5 text-right">Evening (L)</th>
                <th className="px-3 py-2.5 text-right">Total (L)</th>
                <th className="px-3 py-2.5 text-right">Fat %</th>
                <th className="px-3 py-2.5 text-right">SNF %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredDaily.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No individual daily milk entries recorded yet for this animal.
                  </td>
                </tr>
              ) : (
                filteredDaily.map(d => (
                  <tr key={d.date} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-800 dark:text-slate-100">{formatDateDMY(d.date)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-amber-600 dark:text-amber-400">{d.morning} L</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-indigo-600 dark:text-indigo-400">{d.evening} L</td>
                    <td className="px-3 py-2.5 text-right font-black text-emerald-600 dark:text-emerald-400">{d.total} L</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-slate-200">{d.avgFat > 0 ? `${d.avgFat}%` : '—'}</td>
                    <td className="px-3 py-2.5 text-right text-slate-500">{d.avgSnf > 0 ? `${d.avgSnf}%` : '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
