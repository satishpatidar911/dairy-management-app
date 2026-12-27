import React, { useState, useMemo } from 'react';
import {
  Milk,
  Search,
  Filter,
  History,
  StopCircle,
  Sparkles,
  Edit3,
  FileSpreadsheet,
  CheckCircle2,
  CloudOff,
  Clock,
  Calendar,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  computeMilkingDashboardOverview,
  formatDateDMY,
  getOrdinalLabel
} from '../../utils/lactationUtils';
import { StopMilkingModal } from './StopMilkingModal';
import { StartLactationModal } from './StartLactationModal';
import { EditMilkingProfileModal } from './EditMilkingProfileModal';
import { AnimalMilkingHistory } from './AnimalMilkingHistory';
import { LactationReports } from './LactationReports';

export const MilkingLactationHub = ({ initialAnimalId = null }) => {
  const {
    animals = [],
    lactationRecords = [],
    milkEntries = [],
    breedingRecords = [],
    pendingLactationSyncCount = 0,
    saveAnimalMilkingProfile,
    stopAnimalMilking,
    startNewLactation
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState('table'); // 'table' | 'reports'
  const [historyAnimalId, setHistoryAnimalId] = useState(initialAnimalId);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all | milking | dry | pregnant | sold
  const [lactationFilter, setLactationFilter] = useState('all'); // all | 1 | 2 | 3+
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Modals
  const [stopTarget, setStopTarget] = useState(null);
  const [newLacTarget, setNewLacTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const overview = useMemo(
    () => computeMilkingDashboardOverview(animals, lactationRecords, milkEntries, breedingRecords),
    [animals, lactationRecords, milkEntries, breedingRecords]
  );

  const selectedHistoryProfile = useMemo(() => {
    if (!historyAnimalId) return null;
    return overview.profiles.find(p => p.animalId === historyAnimalId || p.tagNo === historyAnimalId) || null;
  }, [historyAnimalId, overview.profiles]);

  const filteredProfiles = useMemo(() => {
    return overview.profiles.filter(p => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (lactationFilter === '1' && p.lactationNo !== 1) return false;
      if (lactationFilter === '2' && p.lactationNo !== 2) return false;
      if (lactationFilter === '3+' && p.lactationNo < 3) return false;

      if (dateFrom || dateTo) {
        const refDate = p.milkStartDate || p.calvingDate || p.drySinceDate || '';
        if (!refDate) return false;
        if (dateFrom && refDate < dateFrom) return false;
        if (dateTo && refDate > dateTo) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match =
          (p.animalId || '').toLowerCase().includes(q) ||
          (p.tagNo || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.breed || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [overview.profiles, statusFilter, lactationFilter, dateFrom, dateTo, searchQuery]);

  const handleConfirmStop = (data) => {
    if (!stopTarget) return;
    stopAnimalMilking(stopTarget.animalId, data);
    showToast(`✓ ${stopTarget.name} marked DRY (Dry Since ${formatDateDMY(data.milkStopDate)}). History preserved.`);
    setStopTarget(null);
  };

  const handleConfirmNewLac = (data) => {
    if (!newLacTarget) return;
    const res = startNewLactation(newLacTarget.animalId, data);
    if (res?.success) {
      showToast(`✓ Started ${getOrdinalLabel(res.lactation.lactationNumber)} Lactation for ${newLacTarget.name}!`);
    }
    setNewLacTarget(null);
  };

  const handleSaveProfile = (data) => {
    if (!editTarget) return;
    saveAnimalMilkingProfile(editTarget.animalId, data);
    showToast(`✓ Updated milking profile for ${editTarget.name}.`);
    setEditTarget(null);
  };

  const statusBadge = (p) => {
    switch (p.status) {
      case 'milking':
        return <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 text-[10px] font-extrabold uppercase whitespace-nowrap">🥛 Milking</span>;
      case 'dry':
        return (
          <div className="flex flex-col items-start gap-0.5">
            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[10px] font-extrabold uppercase whitespace-nowrap">🌾 Dry</span>
            {p.drySinceDate && (
              <span className="text-[9px] text-amber-600 dark:text-amber-400 font-semibold whitespace-nowrap">
                Since {formatDateDMY(p.drySinceDate)}
              </span>
            )}
          </div>
        );
      case 'pregnant':
        return <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-500/40 text-[10px] font-extrabold uppercase whitespace-nowrap">🤰 Pregnant</span>;
      case 'sold':
        return <span className="px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-600 dark:text-slate-300 border border-slate-500/40 text-[10px] font-extrabold uppercase whitespace-nowrap">Sold</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-bold uppercase">{p.status}</span>;
    }
  };

  // Dedicated full history view for a selected animal
  if (selectedHistoryProfile) {
    return (
      <>
        {toast && (
          <div className="fixed top-5 right-5 z-[70] bg-emerald-600 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 text-xs font-bold border border-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
            <span>{toast}</span>
          </div>
        )}
        <AnimalMilkingHistory
          profile={selectedHistoryProfile}
          onBack={() => setHistoryAnimalId(null)}
          onStopMilking={(p) => setStopTarget(p)}
          onStartNewLactation={(p) => setNewLacTarget(p)}
          onEditProfile={(p) => setEditTarget(p)}
        />
        {stopTarget && <StopMilkingModal profile={stopTarget} onClose={() => setStopTarget(null)} onConfirm={handleConfirmStop} />}
        {newLacTarget && <StartLactationModal profile={newLacTarget} lactationRecords={lactationRecords} onClose={() => setNewLacTarget(null)} onConfirm={handleConfirmNewLac} />}
        {editTarget && <EditMilkingProfileModal profile={editTarget} onClose={() => setEditTarget(null)} onSave={handleSaveProfile} />}
      </>
    );
  }

  return (
    <div className="space-y-5 pb-12">
      {/* Toast */}
      {toast && (
        <div className="fixed top-5 right-5 z-[70] bg-emerald-600 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 text-xs font-bold border border-emerald-400">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Milk className="w-5 h-5 text-emerald-500" />
              <span>Milking Details & Lactation Management</span>
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-extrabold">
              {overview.totalAdultAnimals} Dairy Animals
            </span>
            {pendingLactationSyncCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[11px] font-bold flex items-center gap-1">
                <CloudOff className="w-3 h-3" />
                <span>{pendingLactationSyncCount} pending cloud sync</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Automatic Days in Milk counter, Dry Period tracking, Multi-Lactation history & Lactation Comparison Reports
          </p>
        </div>

        {/* Sub-tab toggle */}
        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 self-start">
          <button
            type="button"
            onClick={() => setActiveSubTab('table')}
            className={`px-3.5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all ${
              activeSubTab === 'table'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Milk className="w-3.5 h-3.5" />
            <span>Animal-wise Milking</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('reports')}
            className={`px-3.5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all ${
              activeSubTab === 'reports'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Reports (5)</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { label: 'Milking', value: overview.totalMilking, cls: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/40' },
          { label: 'Dry Animals', value: overview.totalDry, cls: 'text-amber-600 dark:text-amber-400 border-amber-500/40' },
          { label: 'Pregnant', value: overview.totalPregnant, cls: 'text-purple-600 dark:text-purple-400 border-purple-500/40' },
          { label: 'Milk Today', value: `${overview.totalMilkToday} L`, cls: 'text-sky-600 dark:text-sky-400 border-sky-500/40' },
          { label: 'Avg Days in Milk', value: `${overview.avgDaysInMilk} d`, cls: 'text-teal-600 dark:text-teal-400 border-teal-500/40' },
          { label: 'Approaching Dry', value: overview.approachingDry.length, cls: 'text-rose-600 dark:text-rose-400 border-rose-500/40' }
        ].map((k, idx) => (
          <div key={idx} className={`p-3 rounded-xl bg-white dark:bg-slate-900 border ${k.cls}`}>
            <span className="text-[10px] font-bold text-slate-400 uppercase block">{k.label}</span>
            <strong className={`text-lg font-black mt-0.5 block ${k.cls.split(' ').slice(0, 2).join(' ')}`}>{k.value}</strong>
          </div>
        ))}
      </div>

      {activeSubTab === 'reports' ? (
        <LactationReports onOpenAnimalHistory={(p) => setHistoryAnimalId(p.animalId)} />
      ) : (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-col lg:flex-row gap-3">
              {/* Search */}
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Animal ID, Tag, Name, Breed..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {searchQuery && (
                  <button type="button" onClick={() => setSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Date Range */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Calendar className="w-4 h-4 text-slate-400 hidden sm:block" />
                <input
                  type="date"
                  autoComplete="off"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  title="Milk Start / Calving From"
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-white font-semibold"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  autoComplete="off"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  title="Milk Start / Calving To"
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-white font-semibold"
                />
                {(dateFrom || dateTo) && (
                  <button type="button" onClick={() => { setDateFrom(''); setDateTo(''); }} className="text-xs text-rose-500 font-bold cursor-pointer">
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Status & Lactation Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1 mr-1">
                  <Filter className="w-3 h-3" /> Status:
                </span>
                {[
                  { id: 'all', label: `All (${overview.profiles.length})` },
                  { id: 'milking', label: `Milking (${overview.totalMilking})` },
                  { id: 'dry', label: `Dry (${overview.totalDry})` },
                  { id: 'pregnant', label: `Pregnant (${overview.totalPregnant})` },
                  { id: 'sold', label: `Sold (${overview.totalSold})` }
                ].map(st => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                      statusFilter === st.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">Lactation:</span>
                {[
                  { id: 'all', label: 'All' },
                  { id: '1', label: 'Lac 1' },
                  { id: '2', label: 'Lac 2' },
                  { id: '3+', label: 'Lac 3+' }
                ].map(lf => (
                  <button
                    key={lf.id}
                    type="button"
                    onClick={() => setLactationFilter(lf.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                      lactationFilter === lf.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {lf.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Animal-wise Milking Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[1040px]">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-3">Animal ID</th>
                    <th className="px-3 py-3">Name</th>
                    <th className="px-3 py-3">Breed</th>
                    <th className="px-3 py-3">Calving Date</th>
                    <th className="px-3 py-3">Milk Start Date</th>
                    <th className="px-3 py-3 text-right">Days in Milk</th>
                    <th className="px-3 py-3 text-right">Morning Milk</th>
                    <th className="px-3 py-3 text-right">Evening Milk</th>
                    <th className="px-3 py-3 text-right">Total Milk</th>
                    <th className="px-3 py-3 text-right">Fat</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredProfiles.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-10 text-center text-slate-400">
                        No animals match your current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredProfiles.map(p => (
                      <tr key={p.animalId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="px-3 py-3">
                          <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-[11px]">{p.tagNo}</div>
                          <div className="font-mono text-[9px] text-slate-400">{p.animalId}</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{p.type === 'cow' ? '🐄' : '🐃'}</span>
                            <span>{p.name}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1">
                            <span>{getOrdinalLabel(p.lactationNo)} Lac</span>
                            <span>•</span>
                            <Clock className="w-2.5 h-2.5" />
                            <span>{p.morningStartTime}/{p.eveningStartTime}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-600 dark:text-slate-300">{p.breed}</td>
                        <td className="px-3 py-3 font-mono text-slate-700 dark:text-slate-200">
                          <div>{formatDateDMY(p.calvingDate)}</div>
                          {p.isDeliveryFromCalf && (
                            <div className="text-[9px] font-sans font-bold text-teal-500">From Calf DOB</div>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-700 dark:text-slate-200">
                          <div>{formatDateDMY(p.milkStartDate)}</div>
                          {p.milkStartDate && p.milkStartDate === p.calvingDate && (
                            <div className="text-[9px] font-sans text-emerald-500">Auto (Delivery)</div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right">
                          {p.milkStartDate ? (
                            <div>
                              <strong className={`text-xs font-black ${
                                p.status === 'dry' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                              }`}>
                                {p.daysInMilk} Days
                              </strong>
                              {p.status !== 'dry' && p.daysRemainingToDry !== null && (
                                <div className={`text-[9px] font-bold ${
                                  p.daysRemainingToDry <= 30 ? 'text-rose-500' : 'text-slate-400'
                                }`}>
                                  {p.daysRemainingToDry < 0
                                    ? `${Math.abs(p.daysRemainingToDry)}d past dry`
                                    : `${p.daysRemainingToDry}d to dry`}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-amber-600 dark:text-amber-400">
                          {p.morningMilk > 0 ? `${p.morningMilk} L` : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-indigo-600 dark:text-indigo-400">
                          {p.eveningMilk > 0 ? `${p.eveningMilk} L` : '—'}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <strong className="text-emerald-600 dark:text-emerald-400 font-black">
                            {p.currentDailyMilk > 0 ? `${p.currentDailyMilk} L` : '—'}
                          </strong>
                          {!p.isTodayMilk && p.latestMilkDate && (
                            <div className="text-[9px] text-slate-400">{formatDateDMY(p.latestMilkDate)}</div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-slate-700 dark:text-slate-200">
                          {p.currentFat > 0 ? `${p.currentFat}%` : '—'}
                        </td>
                        <td className="px-3 py-3">{statusBadge(p)}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setHistoryAnimalId(p.animalId)}
                              title="View Complete Milking History"
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-emerald-600 hover:text-white dark:bg-slate-800 dark:hover:bg-emerald-600 text-slate-700 dark:text-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <History className="w-3 h-3" />
                              <span>History</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditTarget(p)}
                              title="Edit Milking Profile"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            {p.status !== 'dry' && p.status !== 'sold' && (
                              <button
                                type="button"
                                onClick={() => setStopTarget(p)}
                                title="STOP MILKING (Move to Dry Period)"
                                className="px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer"
                              >
                                <StopCircle className="w-3 h-3" />
                                <span>Stop</span>
                              </button>
                            )}
                            {p.status !== 'sold' && (
                              <button
                                type="button"
                                onClick={() => setNewLacTarget(p)}
                                title="Start New Lactation"
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>New</span>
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
          </div>
        </div>
      )}

      {/* Modals */}
      {stopTarget && (
        <StopMilkingModal
          profile={stopTarget}
          onClose={() => setStopTarget(null)}
          onConfirm={handleConfirmStop}
        />
      )}
      {newLacTarget && (
        <StartLactationModal
          profile={newLacTarget}
          lactationRecords={lactationRecords}
          onClose={() => setNewLacTarget(null)}
          onConfirm={handleConfirmNewLac}
        />
      )}
      {editTarget && (
        <EditMilkingProfileModal
          profile={editTarget}
          onClose={() => setEditTarget(null)}
          onSave={handleSaveProfile}
        />
      )}
    </div>
  );
};
