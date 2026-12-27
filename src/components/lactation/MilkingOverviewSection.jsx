import React, { useMemo } from 'react';
import {
  Milk,
  CalendarClock,
  ChevronRight,
  Sunrise,
  StopCircle,
  AlertTriangle,
  BarChart3
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { useApp } from '../../context/AppContext';
import {
  computeMilkingDashboardOverview,
  formatDateDMY,
  getOrdinalLabel
} from '../../utils/lactationUtils';

export const MilkingOverviewSection = ({ onNavigate, isDark = true }) => {
  const { animals = [], lactationRecords = [], milkEntries = [], breedingRecords = [] } = useApp();

  const overview = useMemo(
    () => computeMilkingDashboardOverview(animals, lactationRecords, milkEntries, breedingRecords),
    [animals, lactationRecords, milkEntries, breedingRecords]
  );

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-amber-200/80 text-slate-900';

  const subCardBg = isDark
    ? 'bg-slate-950/70 border-slate-800'
    : 'bg-amber-50/40 border-amber-200/60';

  return (
    <div className={`rounded-2xl border shadow-lg overflow-hidden ${cardBg}`}>
      {/* Header */}
      <div className={`px-5 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
        isDark ? 'border-slate-800 bg-slate-950/80' : 'border-amber-200/80 bg-amber-50/50'
      }`}>
        <div>
          <h3 className="text-base sm:text-lg font-black tracking-wide flex items-center gap-2">
            <Milk className="w-5 h-5 text-emerald-500" />
            <span>MILKING DETAILS & LACTATION OVERVIEW</span>
          </h3>
          <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            Live lactation counters, dry period alerts & lactation-wise milk production
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate && onNavigate('lactation')}
          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1 self-start sm:self-center cursor-pointer transition-all active:scale-95"
        >
          <span>Open Milking & Lactation</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-5">
        {/* Top 4 Required KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className={`p-4 rounded-xl border ${subCardBg}`}>
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-500 block">
              1. Total Milking Animals
            </span>
            <strong className="text-2xl sm:text-3xl font-black mt-1 block">{overview.totalMilking}</strong>
            <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Pregnant: {overview.totalPregnant} • Total Adult: {overview.totalAdultAnimals}
            </span>
          </div>

          <div className={`p-4 rounded-xl border ${subCardBg}`}>
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-500 block">
              2. Total Dry Animals
            </span>
            <strong className="text-2xl sm:text-3xl font-black mt-1 block text-amber-500">{overview.totalDry}</strong>
            <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Currently in dry / rest period
            </span>
          </div>

          <div className={`p-4 rounded-xl border ${subCardBg}`}>
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-500 block">
              3. Total Milk Production Today
            </span>
            <strong className="text-2xl sm:text-3xl font-black mt-1 block text-sky-500">
              {overview.totalMilkToday} L
            </strong>
            <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              M: {overview.morningMilkToday} L • E: {overview.eveningMilkToday} L
            </span>
          </div>

          <div className={`p-4 rounded-xl border ${subCardBg}`}>
            <span className="text-[10px] font-black uppercase tracking-wider text-purple-500 block">
              4. Average Days in Milk
            </span>
            <strong className="text-2xl sm:text-3xl font-black mt-1 block text-purple-500">
              {overview.avgDaysInMilk} d
            </strong>
            <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {overview.milkingWithDatesCount > 0
                ? `From ${overview.milkingWithDatesCount} dated animal(s)`
                : 'Set Milk Start Dates to track'}
            </span>
          </div>
        </div>

        {/* Middle 3 Lists: Recently Started, Recently Stopped, Approaching Dry */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* 5. Recently Started Milking */}
          <div className={`p-4 rounded-xl border space-y-2.5 ${subCardBg}`}>
            <h4 className="text-xs font-black uppercase tracking-wide flex items-center gap-1.5 text-emerald-500">
              <Sunrise className="w-4 h-4" />
              <span>5. Recently Started ({overview.recentlyStarted.length})</span>
            </h4>
            {overview.recentlyStarted.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-2">No animals started milking in the last 30 days.</p>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {overview.recentlyStarted.slice(0, 5).map(p => (
                  <div key={p.animalId} className="flex items-center justify-between text-xs gap-2">
                    <div className="min-w-0">
                      <strong className="block truncate">{p.name}</strong>
                      <span className="text-[10px] text-slate-400 font-mono">{p.tagNo}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-bold whitespace-nowrap">
                      {formatDateDMY(p.milkStartDate)} ({p.daysInMilk}d)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 6. Recently Stopped Milking */}
          <div className={`p-4 rounded-xl border space-y-2.5 ${subCardBg}`}>
            <h4 className="text-xs font-black uppercase tracking-wide flex items-center gap-1.5 text-amber-500">
              <StopCircle className="w-4 h-4" />
              <span>6. Recently Stopped ({overview.recentlyStopped.length})</span>
            </h4>
            {overview.recentlyStopped.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-2">No animals stopped milking in the last 30 days.</p>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {overview.recentlyStopped.slice(0, 5).map(p => (
                  <div key={p.animalId} className="flex items-center justify-between text-xs gap-2">
                    <div className="min-w-0">
                      <strong className="block truncate">{p.name}</strong>
                      <span className="text-[10px] text-slate-400 font-mono">{p.tagNo}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-bold whitespace-nowrap">
                      Dry: {formatDateDMY(p.drySinceDate)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 7. Approaching Dry Period */}
          <div className={`p-4 rounded-xl border space-y-2.5 ${subCardBg}`}>
            <h4 className="text-xs font-black uppercase tracking-wide flex items-center gap-1.5 text-rose-500">
              <AlertTriangle className="w-4 h-4" />
              <span>7. Approaching Dry Period ({overview.approachingDry.length})</span>
            </h4>
            {overview.approachingDry.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-2">No active animals within 30 days of planned dry date.</p>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {overview.approachingDry.slice(0, 5).map(p => (
                  <div key={p.animalId} className="flex items-center justify-between text-xs gap-2">
                    <div className="min-w-0">
                      <strong className="block truncate">{p.name}</strong>
                      <span className="text-[10px] text-slate-400">{getOrdinalLabel(p.lactationNo)} • {p.daysInMilk}d in milk</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-500 text-[10px] font-black whitespace-nowrap">
                      {p.daysRemainingToDry < 0 ? `${Math.abs(p.daysRemainingToDry)}d overdue` : `${p.daysRemainingToDry}d left`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 8. Lactation-wise Milk Production */}
        <div className={`p-4 rounded-xl border space-y-3 ${subCardBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-black uppercase tracking-wide flex items-center gap-1.5 text-emerald-500">
              <BarChart3 className="w-4 h-4" />
              <span>8. Lactation-wise Milk Production</span>
            </h4>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {overview.lactationWiseProduction.map(b => (
                <span key={b.key} className={`px-2 py-0.5 rounded-lg border font-bold ${
                  isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-amber-200 text-slate-800'
                }`}>
                  {b.label}: {b.animalsCount} head • {b.totalMilk} L
                </span>
              ))}
            </div>
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.lactationWiseProduction}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} opacity={0.4} />
                <XAxis dataKey="label" fontSize={11} stroke={isDark ? '#94a3b8' : '#475569'} />
                <YAxis fontSize={11} stroke={isDark ? '#94a3b8' : '#475569'} unit="L" />
                <Tooltip
                  contentStyle={{
                    borderRadius: 10,
                    backgroundColor: isDark ? '#0f172a' : '#fff',
                    borderColor: isDark ? '#334155' : '#cbd5e1',
                    color: isDark ? '#f8fafc' : '#0f172a',
                    fontSize: 12
                  }}
                />
                <Bar dataKey="totalMilk" name="Total Milk (L)" fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="todayMilk" name="Today Milk (L)" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
