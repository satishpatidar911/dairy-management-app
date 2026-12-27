import React, { useState, useMemo } from 'react';
import {
  Download,
  FileSpreadsheet,
  Printer,
  Trophy,
  Milk,
  Calendar,
  BarChart3,
  AlertCircle
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { exportReportToPDF, exportReportToExcel } from '../../services/exportService';
import {
  buildAnnualMilkReport,
  buildLactationComparisonRows,
  buildMonthlyLactationReport,
  computeMilkingDashboardOverview,
  formatDateDMY,
  getOrdinalLabel,
  getTodayIso
} from '../../utils/lactationUtils';

const REPORT_TABS = [
  { id: 'animal_wise', label: 'Animal-wise Milking', icon: Milk },
  { id: 'monthly', label: 'Monthly Lactation', icon: Calendar },
  { id: 'annual', label: 'Annual Production', icon: BarChart3 },
  { id: 'dry', label: 'Dry Animal Report', icon: AlertCircle },
  { id: 'comparison', label: 'Lactation Comparison', icon: Trophy }
];

export const LactationReports = ({ onOpenAnimalHistory = null }) => {
  const { animals = [], lactationRecords = [], milkEntries = [], breedingRecords = [] } = useApp();
  const { farmProfile } = useAuth();

  const [activeReport, setActiveReport] = useState('animal_wise');
  const [selectedMonth, setSelectedMonth] = useState(getTodayIso().slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(getTodayIso().slice(0, 4));

  const overview = useMemo(
    () => computeMilkingDashboardOverview(animals, lactationRecords, milkEntries, breedingRecords),
    [animals, lactationRecords, milkEntries, breedingRecords]
  );

  const profiles = overview.profiles;

  const monthlyRows = useMemo(
    () => buildMonthlyLactationReport(profiles, milkEntries, selectedMonth),
    [profiles, milkEntries, selectedMonth]
  );

  const annualRows = useMemo(
    () => buildAnnualMilkReport(milkEntries, selectedYear),
    [milkEntries, selectedYear]
  );

  const dryProfiles = useMemo(
    () => profiles.filter(p => p.status === 'dry').sort((a, b) => (a.drySinceDate || '').localeCompare(b.drySinceDate || '')),
    [profiles]
  );

  const comparisonRows = useMemo(
    () => buildLactationComparisonRows(profiles),
    [profiles]
  );

  const handleExport = (format) => {
    let payload = null;

    if (activeReport === 'animal_wise') {
      payload = {
        title: 'Animal-wise Milking Report',
        subtitle: `As of ${formatDateDMY(getTodayIso())} | Total Animals: ${profiles.length}`,
        sheetName: 'Animal Milking',
        summaryRows: [
          { label: 'Total Milking Animals', value: overview.totalMilking },
          { label: 'Total Dry Animals', value: overview.totalDry },
          { label: 'Average Days in Milk', value: `${overview.avgDaysInMilk} Days` },
          { label: 'Total Milk Today (L)', value: overview.totalMilkToday }
        ],
        columns: [
          { header: 'Animal ID', key: 'tagNo' },
          { header: 'Name', key: 'name' },
          { header: 'Breed', key: 'breed' },
          { header: 'Lac No', key: 'lacNo' },
          { header: 'Calving Date', key: 'calving' },
          { header: 'Milk Start', key: 'start' },
          { header: 'Days in Milk', key: 'dim' },
          { header: 'Morning (L)', key: 'morning' },
          { header: 'Evening (L)', key: 'evening' },
          { header: 'Total (L)', key: 'total' },
          { header: 'Fat %', key: 'fat' },
          { header: 'Status', key: 'status' }
        ],
        rows: profiles.map(p => ({
          tagNo: p.tagNo,
          name: p.name,
          breed: p.breed,
          lacNo: getOrdinalLabel(p.lactationNo),
          calving: formatDateDMY(p.calvingDate),
          start: formatDateDMY(p.milkStartDate),
          dim: p.milkStartDate ? p.daysInMilk : '—',
          morning: p.morningMilk,
          evening: p.eveningMilk,
          total: p.currentDailyMilk,
          fat: p.currentFat || '—',
          status: p.status.toUpperCase()
        })),
        filename: `Animal_Wise_Milking_Report_${getTodayIso()}`
      };
    } else if (activeReport === 'monthly') {
      const monthTotal = monthlyRows.reduce((s, r) => s + r.totalMilk, 0);
      payload = {
        title: `Monthly Lactation Report — ${selectedMonth}`,
        subtitle: `Individual animal milk yield & fat summary for ${selectedMonth}`,
        sheetName: `Monthly ${selectedMonth}`,
        summaryRows: [
          { label: 'Month', value: selectedMonth },
          { label: 'Active Animals Listed', value: monthlyRows.length },
          { label: 'Total Monthly Milk (L)', value: monthTotal.toFixed(2) }
        ],
        columns: [
          { header: 'Animal ID', key: 'animalId' },
          { header: 'Name', key: 'name' },
          { header: 'Breed', key: 'breed' },
          { header: 'Lac No', key: 'lacNo' },
          { header: 'Days in Milk', key: 'dim' },
          { header: 'Recorded Days', key: 'recDays' },
          { header: 'Morning (L)', key: 'morning' },
          { header: 'Evening (L)', key: 'evening' },
          { header: 'Total (L)', key: 'total' },
          { header: 'Avg/Day (L)', key: 'avg' },
          { header: 'Avg Fat %', key: 'fat' },
          { header: 'Status', key: 'status' }
        ],
        rows: monthlyRows.map(r => ({
          animalId: r.animalId,
          name: r.name,
          breed: r.breed,
          lacNo: getOrdinalLabel(r.lactationNo),
          dim: r.daysInMilk,
          recDays: r.recordedDays,
          morning: r.morningMilk,
          evening: r.eveningMilk,
          total: r.totalMilk,
          avg: r.avgDailyMilk,
          fat: r.avgFat || '—',
          status: r.status.toUpperCase()
        })),
        filename: `Monthly_Lactation_Report_${selectedMonth}`
      };
    } else if (activeReport === 'annual') {
      const yearTotal = annualRows.reduce((s, r) => s + r.totalMilk, 0);
      payload = {
        title: `Annual Milk Production Report — ${selectedYear}`,
        subtitle: `Month-by-month production summary for year ${selectedYear}`,
        sheetName: `Annual ${selectedYear}`,
        summaryRows: [
          { label: 'Year', value: selectedYear },
          { label: 'Total Annual Milk (L)', value: yearTotal.toFixed(2) }
        ],
        columns: [
          { header: 'Month', key: 'month' },
          { header: 'Days Recorded', key: 'daysRecorded' },
          { header: 'Morning (L)', key: 'morningMilk' },
          { header: 'Evening (L)', key: 'eveningMilk' },
          { header: 'Cow (L)', key: 'cowMilk' },
          { header: 'Buffalo (L)', key: 'buffaloMilk' },
          { header: 'Total (L)', key: 'totalMilk' },
          { header: 'Avg/Day (L)', key: 'avgDailyMilk' },
          { header: 'Avg Fat %', key: 'avgFat' }
        ],
        rows: annualRows,
        filename: `Annual_Milk_Production_Report_${selectedYear}`
      };
    } else if (activeReport === 'dry') {
      payload = {
        title: 'Dry Animal Report',
        subtitle: `As of ${formatDateDMY(getTodayIso())} | Total Dry Animals: ${dryProfiles.length}`,
        sheetName: 'Dry Animals',
        summaryRows: [
          { label: 'Total Dry Animals', value: dryProfiles.length },
          { label: 'Total Milking Animals', value: overview.totalMilking }
        ],
        columns: [
          { header: 'Animal ID', key: 'tagNo' },
          { header: 'Name', key: 'name' },
          { header: 'Breed', key: 'breed' },
          { header: 'Lac No', key: 'lacNo' },
          { header: 'Dry Since', key: 'drySince' },
          { header: 'Days Dry', key: 'daysDry' },
          { header: 'Last Lac Days', key: 'lastDays' },
          { header: 'Stop Reason', key: 'reason' },
          { header: 'Remarks', key: 'remarks' }
        ],
        rows: dryProfiles.map(p => ({
          tagNo: p.tagNo,
          name: p.name,
          breed: p.breed,
          lacNo: getOrdinalLabel(p.lactationNo),
          drySince: formatDateDMY(p.drySinceDate),
          daysDry: p.daysDry ?? '—',
          lastDays: p.lastStoppedLactation?.daysInMilk ?? '—',
          reason: p.lastStoppedLactation?.stopReason || '—',
          remarks: p.lastStoppedLactation?.stopRemarks || '—'
        })),
        filename: `Dry_Animal_Report_${getTodayIso()}`
      };
    } else {
      payload = {
        title: 'Lactation Comparison Report',
        subtitle: 'Side-by-side comparison of 1st, 2nd, 3rd & 4th+ lactation performance',
        sheetName: 'Lactation Comparison',
        summaryRows: [
          { label: 'Total Animals Compared', value: comparisonRows.length }
        ],
        columns: [
          { header: 'Animal ID', key: 'animalId' },
          { header: 'Name', key: 'name' },
          { header: 'Breed', key: 'breed' },
          { header: '1st Lac (L / d)', key: 'l1' },
          { header: '2nd Lac (L / d)', key: 'l2' },
          { header: '3rd Lac (L / d)', key: 'l3' },
          { header: '4th+ Lac (L / d)', key: 'l4' },
          { header: 'Best Lactation', key: 'best' },
          { header: 'Lifetime Milk (L)', key: 'lifetime' }
        ],
        rows: comparisonRows.map(r => ({
          animalId: r.animalId,
          name: r.name,
          breed: r.breed,
          l1: r.lac1Milk !== null ? `${r.lac1Milk}L / ${r.lac1Days}d` : '—',
          l2: r.lac2Milk !== null ? `${r.lac2Milk}L / ${r.lac2Days}d` : '—',
          l3: r.lac3Milk !== null ? `${r.lac3Milk}L / ${r.lac3Days}d` : '—',
          l4: r.lac4PlusMilk !== null ? `${r.lac4PlusMilk}L / ${r.lac4PlusDays}d` : '—',
          best: r.bestLactationLabel,
          lifetime: r.lifetimeMilk
        })),
        filename: `Lactation_Comparison_Report_${getTodayIso()}`
      };
    }

    if (format === 'pdf') {
      exportReportToPDF({ ...payload, farmProfile });
    } else {
      exportReportToExcel(payload);
    }
  };

  const yearOptions = useMemo(() => {
    const curY = Number(getTodayIso().slice(0, 4));
    const years = new Set([String(curY), String(curY - 1), String(curY - 2)]);
    (milkEntries || []).forEach(m => {
      if (m?.date && m.date.length >= 4) years.add(m.date.slice(0, 4));
    });
    return Array.from(years).sort().reverse();
  }, [milkEntries]);

  return (
    <div className="space-y-4">
      {/* Header + Export Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-slate-900 dark:text-white">
            Milking & Lactation Reports (PDF & Excel Export)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Animal-wise, Monthly, Annual, Dry Animals & Lactation Comparison analytics
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print print:hidden">
          {activeReport === 'monthly' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-white"
            />
          )}
          {activeReport === 'annual' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-white"
            >
              {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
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

      {/* Report Selector Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-print print:hidden">
        {REPORT_TABS.map(tab => {
          const Icon = tab.icon;
          const isActive = activeReport === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveReport(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap border flex items-center gap-1.5 cursor-pointer transition-all ${
                isActive
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Report Body */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 overflow-x-auto">
        {activeReport === 'animal_wise' && (
          <table className="w-full text-left text-xs min-w-[820px]">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Animal ID</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Breed</th>
                <th className="px-3 py-2.5">Lactation</th>
                <th className="px-3 py-2.5">Calving</th>
                <th className="px-3 py-2.5">Milk Start</th>
                <th className="px-3 py-2.5 text-right">Days in Milk</th>
                <th className="px-3 py-2.5 text-right">Morning</th>
                <th className="px-3 py-2.5 text-right">Evening</th>
                <th className="px-3 py-2.5 text-right">Total</th>
                <th className="px-3 py-2.5 text-right">Fat %</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {profiles.map(p => (
                <tr key={p.animalId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-3 py-2 font-mono font-bold text-emerald-600 dark:text-emerald-400">{p.tagNo}</td>
                  <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">
                    {onOpenAnimalHistory ? (
                      <button type="button" onClick={() => onOpenAnimalHistory(p)} className="hover:underline cursor-pointer">
                        {p.name}
                      </button>
                    ) : p.name}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{p.breed}</td>
                  <td className="px-3 py-2 font-semibold">{getOrdinalLabel(p.lactationNo)}</td>
                  <td className="px-3 py-2 font-mono">{formatDateDMY(p.calvingDate)}</td>
                  <td className="px-3 py-2 font-mono">{formatDateDMY(p.milkStartDate)}</td>
                  <td className="px-3 py-2 text-right font-black">{p.milkStartDate ? `${p.daysInMilk} d` : '—'}</td>
                  <td className="px-3 py-2 text-right">{p.morningMilk} L</td>
                  <td className="px-3 py-2 text-right">{p.eveningMilk} L</td>
                  <td className="px-3 py-2 text-right font-black text-emerald-600 dark:text-emerald-400">{p.currentDailyMilk} L</td>
                  <td className="px-3 py-2 text-right">{p.currentFat > 0 ? `${p.currentFat}%` : '—'}</td>
                  <td className="px-3 py-2 uppercase font-extrabold text-[10px]">{p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {activeReport === 'monthly' && (
          <table className="w-full text-left text-xs min-w-[780px]">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Animal ID</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Lactation</th>
                <th className="px-3 py-2.5 text-right">Days in Milk</th>
                <th className="px-3 py-2.5 text-right">Recorded Days</th>
                <th className="px-3 py-2.5 text-right">Morning (L)</th>
                <th className="px-3 py-2.5 text-right">Evening (L)</th>
                <th className="px-3 py-2.5 text-right">Total (L)</th>
                <th className="px-3 py-2.5 text-right">Avg/Day</th>
                <th className="px-3 py-2.5 text-right">Avg Fat %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {monthlyRows.map(r => (
                <tr key={r.permanentId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-3 py-2 font-mono font-bold text-emerald-600 dark:text-emerald-400">{r.animalId}</td>
                  <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{r.name}</td>
                  <td className="px-3 py-2">{getOrdinalLabel(r.lactationNo)}</td>
                  <td className="px-3 py-2 text-right font-bold">{r.daysInMilk} d</td>
                  <td className="px-3 py-2 text-right">{r.recordedDays}</td>
                  <td className="px-3 py-2 text-right">{r.morningMilk} L</td>
                  <td className="px-3 py-2 text-right">{r.eveningMilk} L</td>
                  <td className="px-3 py-2 text-right font-black text-emerald-600 dark:text-emerald-400">{r.totalMilk} L</td>
                  <td className="px-3 py-2 text-right font-semibold">{r.avgDailyMilk} L</td>
                  <td className="px-3 py-2 text-right">{r.avgFat > 0 ? `${r.avgFat}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {activeReport === 'annual' && (
          <div className="space-y-4">
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={annualRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                  <XAxis dataKey="month" fontSize={10} stroke="#94a3b8" />
                  <YAxis fontSize={10} stroke="#94a3b8" unit="L" />
                  <Tooltip contentStyle={{ borderRadius: 10, backgroundColor: '#0f172a', borderColor: '#334155', color: '#fff', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="cowMilk" name="Cow (L)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="buffaloMilk" name="Buffalo (L)" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <table className="w-full text-left text-xs min-w-[700px]">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Month</th>
                  <th className="px-3 py-2.5 text-right">Days Recorded</th>
                  <th className="px-3 py-2.5 text-right">Morning (L)</th>
                  <th className="px-3 py-2.5 text-right">Evening (L)</th>
                  <th className="px-3 py-2.5 text-right">Cow (L)</th>
                  <th className="px-3 py-2.5 text-right">Buffalo (L)</th>
                  <th className="px-3 py-2.5 text-right">Total (L)</th>
                  <th className="px-3 py-2.5 text-right">Avg Fat %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {annualRows.map(r => (
                  <tr key={r.monthKey} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{r.month}</td>
                    <td className="px-3 py-2 text-right">{r.daysRecorded}</td>
                    <td className="px-3 py-2 text-right">{r.morningMilk} L</td>
                    <td className="px-3 py-2 text-right">{r.eveningMilk} L</td>
                    <td className="px-3 py-2 text-right text-amber-600 dark:text-amber-400">{r.cowMilk} L</td>
                    <td className="px-3 py-2 text-right text-emerald-600 dark:text-emerald-400">{r.buffaloMilk} L</td>
                    <td className="px-3 py-2 text-right font-black">{r.totalMilk} L</td>
                    <td className="px-3 py-2 text-right">{r.avgFat > 0 ? `${r.avgFat}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeReport === 'dry' && (
          <table className="w-full text-left text-xs min-w-[700px]">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Animal ID</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Breed</th>
                <th className="px-3 py-2.5">Lactation</th>
                <th className="px-3 py-2.5">Dry Since</th>
                <th className="px-3 py-2.5 text-right">Days Dry</th>
                <th className="px-3 py-2.5 text-right">Last Lac Days</th>
                <th className="px-3 py-2.5">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {dryProfiles.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No dry animals currently recorded.
                  </td>
                </tr>
              ) : (
                dryProfiles.map(p => (
                  <tr key={p.animalId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-3 py-2 font-mono font-bold text-amber-600 dark:text-amber-400">{p.tagNo}</td>
                    <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{p.name}</td>
                    <td className="px-3 py-2 text-slate-500">{p.breed}</td>
                    <td className="px-3 py-2">{getOrdinalLabel(p.lactationNo)}</td>
                    <td className="px-3 py-2 font-mono">{formatDateDMY(p.drySinceDate)}</td>
                    <td className="px-3 py-2 text-right font-black text-amber-600 dark:text-amber-400">{p.daysDry ?? '—'} d</td>
                    <td className="px-3 py-2 text-right">{p.lastStoppedLactation?.daysInMilk ?? '—'} d</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{p.lastStoppedLactation?.stopReason || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {activeReport === 'comparison' && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
              <strong>Lactation Comparison (ब्यांत तुलना):</strong> Compare each buffalo/cow across 1st, 2nd, 3rd, and 4th+ lactations to identify top-performing animals as your herd scales.
            </div>
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Animal ID</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">1st Lac (Milk / Days)</th>
                  <th className="px-3 py-2.5">2nd Lac (Milk / Days)</th>
                  <th className="px-3 py-2.5">3rd Lac (Milk / Days)</th>
                  <th className="px-3 py-2.5">4th+ Lac</th>
                  <th className="px-3 py-2.5">Best Lactation</th>
                  <th className="px-3 py-2.5 text-right">Lifetime Milk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {comparisonRows.map(r => (
                  <tr key={r.permanentId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-3 py-2 font-mono font-bold text-emerald-600 dark:text-emerald-400">{r.animalId}</td>
                    <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{r.name}</td>
                    <td className="px-3 py-2">{r.lac1Milk !== null ? `${r.lac1Milk} L / ${r.lac1Days}d` : '—'}</td>
                    <td className="px-3 py-2">{r.lac2Milk !== null ? `${r.lac2Milk} L / ${r.lac2Days}d` : '—'}</td>
                    <td className="px-3 py-2">{r.lac3Milk !== null ? `${r.lac3Milk} L / ${r.lac3Days}d` : '—'}</td>
                    <td className="px-3 py-2">{r.lac4PlusMilk !== null ? `${r.lac4PlusMilk} L / ${r.lac4PlusDays}d` : '—'}</td>
                    <td className="px-3 py-2 font-black text-amber-600 dark:text-amber-400">{r.bestLactationLabel}</td>
                    <td className="px-3 py-2 text-right font-black text-emerald-600 dark:text-emerald-400">{r.lifetimeMilk} L</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
