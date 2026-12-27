import React, { useState } from 'react';
import {
  X,
  Milk,
  HeartPulse,
  Syringe,
  Calendar,
  Sparkles,
  Info,
  DollarSign,
  TrendingUp,
  Activity,
  Camera,
  Upload
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { useLanguage } from '../../context/LanguageContext';
import { useApp } from '../../context/AppContext';
import {
  enrichBreedingRecords,
  formatDateDMY,
  getStatusDisplay,
  getCanonicalAnimalKey
} from '../../utils/aiHistoryUtils';
import {
  buildAnimalMilkingProfile,
  formatDateDMY as formatDMYSlash,
  getOrdinalLabel
} from '../../utils/lactationUtils';
import { StopMilkingModal } from '../lactation/StopMilkingModal';
import { StartLactationModal } from '../lactation/StartLactationModal';
import { EditMilkingProfileModal } from '../lactation/EditMilkingProfileModal';

export const AnimalDetailModal = ({ animal, onClose, onSelectAnimal = null, onAddCalf = null, onOpenLactationHistory = null }) => {
  const { t } = useLanguage();
  const {
    animals = [],
    milkEntries,
    healthRecords,
    vaccinations,
    breedingRecords,
    lactationRecords = [],
    updateAnimal,
    saveAnimalMilkingProfile,
    stopAnimalMilking,
    startNewLactation
  } = useApp();
  const [activeTab, setActiveTab] = useState('overview'); // overview, lactation, calves, milk, health, breeding
  const [showStopModal, setShowStopModal] = useState(false);
  const [showNewLacModal, setShowNewLacModal] = useState(false);
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);

  // Live animal reference so updates inside modal reflect immediately
  const liveAnimal = animals.find(a => a.id === animal.id) || animal;
  const milkingProfile = buildAnimalMilkingProfile(liveAnimal, lactationRecords, milkEntries, breedingRecords, null, animals);

  const handlePhotoFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_DIM = 900;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_DIM) {
            height *= MAX_DIM / width;
            width = MAX_DIM;
          }
        } else {
          if (height > MAX_DIM) {
            width *= MAX_DIM / height;
            height = MAX_DIM;
          }
        }

        canvas.width = Math.round(width);
        canvas.height = Math.round(height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        updateAnimal(animal.id, { photo: compressedDataUrl });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  };

  // Find calves belonging to this animal (Offspring)
  const calves = animals.filter(a => {
    if (a.id === animal.id) return false;
    const aMotherTag = (a.motherTag || a.mother_tag || '').toLowerCase().trim();
    const aMotherId = (a.motherId || a.mother_id || '').toLowerCase().trim();
    const mTag = (animal.tagNo || '').toLowerCase().trim();
    const mName = (animal.name || '').toLowerCase().trim();
    const mId = (animal.id || '').toLowerCase().trim();

    if (!aMotherTag && !aMotherId) return false;
    return (
      (mTag && aMotherTag === mTag) ||
      (mId && aMotherId === mId) ||
      (mTag && aMotherTag.includes(mTag)) ||
      (mName && aMotherTag.includes(mName)) ||
      (mName && mName.length > 2 && aMotherTag === mName)
    );
  });

  // Find mother animal of this cattle if known
  const motherAnimal = animals.find(m => {
    if (m.id === animal.id) return false;
    const aMotherTag = (animal.motherTag || animal.mother_tag || '').toLowerCase().trim();
    const aMotherId = (animal.motherId || animal.mother_id || '').toLowerCase().trim();
    const mTag = (m.tagNo || '').toLowerCase().trim();
    const mName = (m.name || '').toLowerCase().trim();
    const mId = (m.id || '').toLowerCase().trim();

    if (!aMotherTag && !aMotherId) return false;
    return (
      (mTag && aMotherTag === mTag) ||
      (mId && aMotherId === mId) ||
      (mTag && aMotherTag.includes(mTag)) ||
      (mName && aMotherTag.includes(mName)) ||
      (mName && mName.length > 2 && aMotherTag === mName)
    );
  });

  // Filter logs for this animal
  const animalMilkLogs = milkEntries.filter(m => m.animalId === animal.tagNo || m.animalName === animal.name);
  const animalHealthLogs = healthRecords.filter(h => h.animalId === animal.tagNo || h.animalName?.includes(animal.name));
  const animalKey = getCanonicalAnimalKey({ animalId: animal.tagNo || animal.tag_no || animal.id, animalName: animal.name }, animals);
  const animalBreedingLogs = enrichBreedingRecords(breedingRecords, animals)
    .filter(b => b.animalKey === animalKey)
    .sort((a, b) => (a.attemptNumber || 0) - (b.attemptNumber || 0));

  // Milk Chart data
  const chartData = animalMilkLogs.slice(0, 7).reverse().map((entry, idx) => ({
    name: entry.date,
    quantity: entry.quantity,
    fat: entry.fat
  }));

  const totalMilkGiven = animalMilkLogs.reduce((sum, m) => sum + Number(m.quantity || 0), 0);

  const getTypeLabel = (type) => {
    switch (type) {
      case 'buffalo': return '🐃 Buffalo (भैंस)';
      case 'cow': return '🐄 Cow (गाय)';
      case 'keda': return '🐂 केड़ा (Keda)';
      case 'kedi': return '🐃 केडी (Kedi)';
      default: return type || 'पशु';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'milking': return '🥛 Milking (दुधारू)';
      case 'pregnant': return '🤰 Pregnant (गाभिन)';
      case 'dry': return '🌾 Dry (सूखी)';
      case 'sick': return '🩺 Sick (बीमार)';
      case 'keda': return '🐂 केड़ा (Keda - नर)';
      case 'kedi':
      case 'heifer': return '🐃 केडी (Kedi - मादा)';
      case 'sold': return '🏷️ Sold (बिका हुआ)';
      default: return status;
    }
  };

  const getAnimalPhoto = (a) => {
    if (a.photo && !a.photo.includes('photo-1570042225831-d98fa7577f1e') && !a.photo.includes('photo-1546445317')) {
      return a.photo;
    }
    if (a.type === 'keda' || a.type === 'kedi' || a.status === 'keda' || a.status === 'kedi') {
      return '/images/keda_kedi_calf.jpg';
    }
    if (a.type === 'cow') {
      return 'https://images.unsplash.com/photo-1546445317-29f4545e9d53?auto=format&fit=crop&w=600&q=80';
    }
    return '/images/murrah_buffalo_1.jpg';
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-100 overflow-hidden animate-in fade-in zoom-in-95 flex flex-col max-h-[90vh]">
        {/* Header Hero */}
        <div className="relative h-44 sm:h-48 bg-slate-900 overflow-hidden flex-shrink-0">
          <img
            src={getAnimalPhoto(animal)}
            alt={animal.name}
            className="w-full h-full object-cover opacity-60"
          />
          <div className="absolute top-3 right-3 flex items-center gap-2">
            <label className="cursor-pointer px-3 py-1.5 rounded-full bg-black/50 hover:bg-black/80 text-white backdrop-blur-md text-xs font-bold transition-all flex items-center gap-1.5 border border-white/20 shadow active:scale-95">
              <Camera className="w-3.5 h-3.5 text-dairy-400" />
              <span>📸 फोटो खींचें / बदलें</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handlePhotoFile(file);
                }}
              />
            </label>

            <button
              onClick={onClose}
              className="p-1.5 rounded-full bg-black/40 hover:bg-black/70 text-white backdrop-blur-sm transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-md bg-dairy-500 text-white text-xs font-bold font-mono">
                  {animal.tagNo}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/20 backdrop-blur-md text-white text-xs font-semibold">
                  {getTypeLabel(animal.type)} - {animal.breed}
                </span>
                {animal.origin === 'own' || animal.purchaseDate === 'Farm Born' || (animal.purchasePrice === 0 && !animal.purchaseDate) ? (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/90 text-white text-xs font-bold shadow-sm flex items-center gap-1">
                    🏡 खुद की (Own Farm)
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/90 text-white text-xs font-bold shadow-sm flex items-center gap-1">
                    🛒 खरीदी हुई (Purchased)
                  </span>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white">
                {animal.name}
              </h2>
            </div>

            <div className="text-right">
              <span className="text-[10px] text-slate-300 block">Daily Yield (दैनिक क्षमता)</span>
              <span className="text-lg font-black text-dairy-400">
                {animal.dailyCapacity} L/day
              </span>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-3 pt-2 gap-1 overflow-x-auto flex-shrink-0">
          {[
            { id: 'overview', label: 'Overview (सामान्य विवरण)', icon: Info },
            { id: 'lactation', label: `🥛 Lactation (${milkingProfile.milkStartDate ? `${milkingProfile.daysInMilk}d` : getOrdinalLabel(milkingProfile.lactationNo)})`, icon: Activity },
            { id: 'calves', label: `🍼 Calves / बच्चे (${calves.length})`, icon: Sparkles },
            { id: 'milk', label: `Milk History / दूध इतिहास (${animalMilkLogs.length})`, icon: Milk },
            { id: 'health', label: `Health Logs / स्वास्थ्य (${animalHealthLogs.length})`, icon: HeartPulse },
            { id: 'breeding', label: 'Breeding & Calving (ब्रीडिंग व ब्यांत)', icon: Calendar },
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 py-2.5 px-3 border-b-2 text-xs font-bold whitespace-nowrap transition-all ${
                  isActive
                    ? 'border-dairy-600 text-dairy-800 bg-white rounded-t-lg shadow-sm'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content Body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Origin / स्रोत</span>
                  <p className="text-xs font-bold mt-1">
                    {animal.origin === 'own' || animal.purchaseDate === 'Farm Born' || (animal.purchasePrice === 0 && !animal.purchaseDate) ? (
                      <span className="text-emerald-700 font-bold">🏡 खुद के फार्म की पैदावार</span>
                    ) : (
                      <span className="text-amber-800 font-bold">🛒 बाहर से खरीदा हुआ</span>
                    )}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Status (वर्तमान स्थिति)</span>
                  <p className="text-xs font-bold text-slate-800 mt-1">{getStatusLabel(animal.status)}</p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">DOB / जन्म तारीख</span>
                  <p className="text-xs font-bold text-slate-800 mt-1">{animal.dob || 'N/A'}</p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Purchase Date / खरीद दिनांक</span>
                  <p className="text-xs font-bold text-slate-800 mt-1">
                    {animal.origin === 'own' || animal.purchaseDate === 'Farm Born' 
                      ? '🏡 खुद की पैदावार (Farm Born)' 
                      : (animal.purchaseDate || 'N/A')}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Purchase Price / मूल्य</span>
                  <p className="text-xs font-bold text-slate-800 mt-1">
                    {animal.purchasePrice && animal.purchasePrice > 0 
                      ? `₹${animal.purchasePrice?.toLocaleString('en-IN')}` 
                      : '₹0 (खुद की पैदावार)'}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Weight / वजन</span>
                  <p className="text-xs font-bold text-slate-800 mt-1">{animal.weight} Kg</p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Lactation No (ब्यांत संख्या)</span>
                  <p className="text-xs font-bold text-slate-800 mt-1">{animal.lactationNo || 1}st Lactation</p>
                </div>
                {animal.motherTag && (
                  <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 col-span-2 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-purple-700 uppercase flex items-center gap-1">
                        <span>🤱</span>
                        <span>Mother / मां का विवरण</span>
                      </span>
                      <p className="text-xs font-bold text-purple-950 mt-1">
                        {animal.motherName ? `${animal.motherName} (${animal.motherTag})` : animal.motherTag}
                      </p>
                      {motherAnimal && (
                        <span className="text-[11px] text-purple-700 block mt-0.5">
                          {getTypeLabel(motherAnimal.type)} • {motherAnimal.breed}
                        </span>
                      )}
                    </div>
                    {motherAnimal && onSelectAnimal && (
                      <button
                        type="button"
                        onClick={() => onSelectAnimal(motherAnimal)}
                        className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm transition-colors"
                      >
                        मां का प्रोफाइल देखें →
                      </button>
                    )}
                  </div>
                )}
              </div>

              {calves.length > 0 && (
                <div className="p-3.5 bg-gradient-to-r from-purple-50 to-indigo-50 rounded-xl border border-purple-200 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl">🍼</span>
                    <div>
                      <span className="text-[10px] font-bold text-purple-700 uppercase">Offspring / बच्चे</span>
                      <p className="text-xs font-bold text-purple-950">
                        इस पशु के <strong>{calves.length} बच्चे</strong> फार्म पर पंजीकृत हैं
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('calves')}
                    className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm transition-colors"
                  >
                    बच्चे देखें (View) →
                  </button>
                </div>
              )}

              {/* Quick Add Calf CTA for female animals */}
              {(animal.gender !== 'male' && animal.type !== 'keda' && animal.status !== 'keda') && onAddCalf && (
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-xs text-slate-600 font-medium">
                    क्या इस {animal.type === 'cow' ? 'गाय' : 'भैंस'} का नया बछड़ा/पाड़ा दर्ज करना है?
                  </span>
                  <button
                    type="button"
                    onClick={() => onAddCalf(animal)}
                    className="px-3 py-1.5 rounded-lg bg-dairy-600 hover:bg-dairy-700 text-white text-xs font-bold shadow-sm transition-colors flex items-center gap-1"
                  >
                    <span>+ बच्चा जोड़ें (+ Add Calf)</span>
                  </button>
                </div>
              )}

              {animal.notes && (
                <div className="p-3.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900">
                  <strong className="block mb-0.5 font-bold">Special Notes (विशेष टिप्पणी व निर्देश):</strong>
                  <span>{animal.notes}</span>
                </div>
              )}
            </div>
          )}

          {/* TAB: LACTATION & MILKING PROFILE */}
          {activeTab === 'lactation' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] font-bold uppercase text-emerald-700 block">Days in Milk</span>
                  <strong className="text-lg font-black text-emerald-900">
                    {milkingProfile.milkStartDate ? `${milkingProfile.daysInMilk} d` : '—'}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Calving Date</span>
                  <strong className="text-sm font-black text-slate-900">{formatDMYSlash(milkingProfile.calvingDate)}</strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Milk Start Date</span>
                  <strong className="text-sm font-black text-slate-900">{formatDMYSlash(milkingProfile.milkStartDate)}</strong>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-[10px] font-bold uppercase text-amber-700 block">
                    {milkingProfile.status === 'dry' ? 'Dry Since' : 'Days to Dry'}
                  </span>
                  <strong className="text-sm font-black text-amber-900">
                    {milkingProfile.status === 'dry'
                      ? formatDMYSlash(milkingProfile.drySinceDate)
                      : milkingProfile.daysRemainingToDry !== null
                      ? `${milkingProfile.daysRemainingToDry} d`
                      : '—'}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block">Lactation Number</span>
                  <strong className="text-slate-900">{getOrdinalLabel(milkingProfile.lactationNo)}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block">Milking Times</span>
                  <strong className="text-slate-900">{milkingProfile.morningStartTime} / {milkingProfile.eveningStartTime}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block">Current Daily Milk</span>
                  <strong className="text-emerald-700">{milkingProfile.currentDailyMilk} L (M:{milkingProfile.morningMilk} / E:{milkingProfile.eveningMilk})</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block">Current Fat %</span>
                  <strong className="text-slate-900">{milkingProfile.currentFat > 0 ? `${milkingProfile.currentFat}%` : '—'}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block">Prev Lactation Days</span>
                  <strong className="text-slate-900">{milkingProfile.previousLactationDays} d</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block">Total Production Days</span>
                  <strong className="text-slate-900">{milkingProfile.totalMilkProductionDays} d</strong>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditProfileModal(true)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                >
                  Edit Milking Profile
                </button>
                {milkingProfile.status !== 'dry' && milkingProfile.status !== 'sold' && (
                  <button
                    type="button"
                    onClick={() => setShowStopModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black cursor-pointer"
                  >
                    🛑 STOP MILKING
                  </button>
                )}
                {milkingProfile.status !== 'sold' && (
                  <button
                    type="button"
                    onClick={() => setShowNewLacModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black cursor-pointer"
                  >
                    + NEW LACTATION
                  </button>
                )}
                {onOpenLactationHistory && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLactationHistory(liveAnimal.id);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold cursor-pointer"
                  >
                    Full Milking History →
                  </button>
                )}
              </div>

              {/* Mini Lactation History List */}
              <div className="space-y-2">
                <h4 className="font-bold text-slate-700">Lactation History ({milkingProfile.lactations.length})</h4>
                {milkingProfile.lactations.length === 0 ? (
                  <p className="text-slate-400 text-center py-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                    No lactation records yet. Click <strong>Edit Milking Profile</strong> or <strong>+ NEW LACTATION</strong> to record real dates.
                  </p>
                ) : (
                  milkingProfile.lactations.map(l => (
                    <div key={l.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-slate-900">{getOrdinalLabel(l.lactationNumber)} Lactation</strong>
                        <span className="text-[11px] text-slate-500 block">
                          Calving: {formatDMYSlash(l.calvingDate)} • Start: {formatDMYSlash(l.milkStartDate)} • Stop: {l.milkStopDate ? formatDMYSlash(l.milkStopDate) : 'Active'}
                        </span>
                      </div>
                      <div className="text-right">
                        <strong className="text-emerald-700 block">{l.daysInMilk} d • {l.totalMilk} L</strong>
                        <span className="text-[10px] uppercase font-bold text-slate-500">{l.status}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB: CALVES / OFFSPRING */}
          {activeTab === 'calves' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-purple-50 p-3.5 rounded-xl border border-purple-200">
                <div>
                  <h4 className="text-xs font-bold text-purple-950">
                    {animal.name} ({animal.tagNo}) के पंजीकृत बच्चे
                  </h4>
                  <p className="text-[11px] text-purple-700 mt-0.5">
                    कुल बच्चे: <strong>{calves.length}</strong>
                  </p>
                </div>
                {onAddCalf && (
                  <button
                    type="button"
                    onClick={() => onAddCalf(animal)}
                    className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm flex items-center gap-1 transition-all active:scale-95"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>+ नया बच्चा जोड़ें (+ Add Calf)</span>
                  </button>
                )}
              </div>

              {calves.length === 0 ? (
                <div className="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
                  <span className="text-3xl">🍼</span>
                  <p className="text-xs font-bold text-slate-700">अभी इस पशु से कोई बच्चा लिंक नहीं है</p>
                  <p className="text-[11px] text-slate-400">
                    (No calves linked to this cattle yet)
                  </p>
                  {onAddCalf && (
                    <button
                      type="button"
                      onClick={() => onAddCalf(animal)}
                      className="mt-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm inline-flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>+ इस पशु का बच्चा जोड़ें</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {calves.map(calf => (
                    <div
                      key={calf.id}
                      className="p-3.5 rounded-xl border border-slate-200 hover:border-purple-300 hover:shadow-sm transition-all bg-white flex flex-col justify-between space-y-2.5"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">
                            {calf.gender === 'male' ? '🐂' : '🐃'}
                          </span>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-xs text-slate-900">
                                {calf.name || 'Calf'}
                              </span>
                              <span className="font-mono text-[10px] bg-slate-100 px-1.5 py-0.5 rounded font-bold text-slate-700">
                                {calf.tagNo}
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-500 block mt-0.5">
                              {getTypeLabel(calf.type)} • {calf.breed}
                            </span>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
                          {calf.gender === 'male' ? 'नर (Male)' : 'मादा (Female)'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 p-2 rounded-lg text-slate-600">
                        <div>
                          <span className="text-[9px] text-slate-400 block font-semibold">जन्म (DOB)</span>
                          <strong className="text-slate-800">{calf.dob || 'Farm Born'}</strong>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 block font-semibold">स्थिति (Status)</span>
                          <strong className="text-slate-800">{getStatusLabel(calf.status)}</strong>
                        </div>
                      </div>

                      {onSelectAnimal && (
                        <button
                          type="button"
                          onClick={() => onSelectAnimal(calf)}
                          className="w-full py-1.5 rounded-lg bg-slate-100 hover:bg-purple-50 text-slate-700 hover:text-purple-800 text-xs font-bold transition-colors text-center"
                        >
                          बच्चे का प्रोफाइल देखें (View Profile) →
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MILK HISTORY */}
          {activeTab === 'milk' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-dairy-50 p-3 rounded-xl border border-dairy-200">
                <div>
                  <span className="text-[10px] font-bold text-dairy-800">Total Milk (कुल दर्ज दूध)</span>
                  <p className="text-lg font-black text-dairy-900">{totalMilkGiven.toFixed(1)} L</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-dairy-800">Average Yield (औसत प्रति एंट्री)</span>
                  <p className="text-lg font-black text-dairy-900">
                    {animalMilkLogs.length > 0 ? (totalMilkGiven / animalMilkLogs.length).toFixed(1) : 0} L
                  </p>
                </div>
              </div>

              {chartData.length > 1 && (
                <div className="h-44 w-full bg-slate-50 p-2 rounded-xl border border-slate-200">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" fontSize={10} stroke="#94a3b8" />
                      <YAxis fontSize={10} stroke="#94a3b8" />
                      <Tooltip />
                      <Line type="monotone" dataKey="quantity" name="Liters" stroke="#16a34a" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-700">Recent Milk Entries (हाल की दूध प्रविष्टियां)</h4>
                {animalMilkLogs.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No milk records available (कोई दूध रिकॉर्ड उपलब्ध नहीं है).</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
                    {animalMilkLogs.map((log, idx) => (
                      <div key={idx} className="p-2.5 flex items-center justify-between hover:bg-slate-50">
                        <div>
                          <span className="font-bold text-slate-800">{log.date}</span>
                          <span className="text-[11px] text-slate-500 ml-2">
                            ({log.shift === 'morning' ? '🌅 Morning (सुबह)' : '🌇 Evening (शाम)'})
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-dairy-700">{log.quantity} L</span>
                          <span className="text-[11px] bg-slate-100 px-2 py-0.5 rounded text-slate-600">FAT: {log.fat}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: HEALTH LOGS */}
          {activeTab === 'health' && (
            <div className="space-y-3">
              {animalHealthLogs.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-xs">
                  <HeartPulse className="w-8 h-8 mx-auto text-emerald-400 mb-2" />
                  <p>Cattle is completely healthy. No illness or treatment history (पशु पूरी तरह स्वस्थ है).</p>
                </div>
              ) : (
                animalHealthLogs.map((rec, idx) => (
                  <div key={idx} className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-rose-700">{rec.disease}</span>
                      <span className="text-slate-400 text-[10px]">{rec.date}</span>
                    </div>
                    <p className="text-slate-600"><strong>Medicine (दवाई):</strong> {rec.medicine}</p>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-[11px]">
                      <span>Doctor (डॉक्टर): {rec.doctor}</span>
                      <span className="font-bold text-slate-800">Cost (खर्च): ₹{rec.cost}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: BREEDING & CALVING (Advanced AI History Timeline) */}
          {activeTab === 'breeding' && (
            <div className="space-y-3">
              {animalBreedingLogs.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-xs">
                  <Calendar className="w-8 h-8 mx-auto text-emerald-400 mb-2" />
                  <p>No active AI or breeding record found (कोई सक्रिय AI या गर्भाधान रिकॉर्ड नहीं है).</p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs">
                    <span className="font-bold text-emerald-900 dark:text-emerald-200">
                      📋 कुल AI प्रयास: <strong>{animalBreedingLogs.length}</strong>
                    </span>
                    <span className="font-bold text-emerald-800 dark:text-emerald-300">
                      कुल AI खर्च: ₹{animalBreedingLogs.reduce((sum, b) => sum + (Number(b.aiCost) || 0), 0).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {animalBreedingLogs.map((brd, idx) => {
                    const st = getStatusDisplay(brd.aiResult);
                    return (
                      <div key={brd.id || idx} className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-black text-slate-900 dark:text-white">
                            {brd.attemptLabel} – {formatDateDMY(brd.aiDate)}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                            brd.aiResult === 'pregnant'
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                              : brd.aiResult === 'failed'
                              ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40'
                              : brd.aiResult === 'calved'
                              ? 'bg-teal-500/20 text-teal-700 dark:text-teal-300 border-teal-500/40'
                              : 'bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-500/40'
                          }`}>
                            {st.icon} {st.label}
                          </span>
                        </div>
                        {idx > 0 && brd.daysSincePreviousAi !== null && (
                          <div className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                            पिछली AI के {brd.daysSincePreviousAi} दिन बाद (Repeat AI)
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                          <div><strong>Bull / Straw:</strong> {brd.bullName || brd.bullId || 'N/A'}</div>
                          <div><strong>Doctor:</strong> {brd.technicianName || 'N/A'}</div>
                          {brd.semenCompany && <div><strong>Company:</strong> {brd.semenCompany}</div>}
                          {brd.semenBatchNumber && <div><strong>Batch:</strong> {brd.semenBatchNumber}</div>}
                          <div><strong>AI Cost:</strong> ₹{Number(brd.aiCost || 0).toLocaleString('en-IN')}</div>
                          <div><strong>Expected Calving:</strong> {brd.expectedCalvingDate ? formatDateDMY(brd.expectedCalvingDate) : '—'}</div>
                          {brd.pregnancyCheckDate && (
                            <div className="col-span-2"><strong>Pregnancy Check Date:</strong> {formatDateDMY(brd.pregnancyCheckDate)}</div>
                          )}
                        </div>
                        {brd.failureReason && (
                          <p className="text-[11px] text-rose-700 dark:text-rose-300 font-bold">
                            Failure कारण: {brd.failureReason}
                          </p>
                        )}
                        {brd.notes && <p className="text-[11px] text-slate-600 dark:text-slate-400 italic">{brd.notes}</p>}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end flex-shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow transition-colors"
          >
            Close (बंद करें)
          </button>
        </div>
      </div>

      {showStopModal && (
        <StopMilkingModal
          profile={milkingProfile}
          onClose={() => setShowStopModal(false)}
          onConfirm={(data) => {
            stopAnimalMilking(liveAnimal.id, data);
            setShowStopModal(false);
          }}
        />
      )}
      {showNewLacModal && (
        <StartLactationModal
          profile={milkingProfile}
          lactationRecords={lactationRecords}
          onClose={() => setShowNewLacModal(false)}
          onConfirm={(data) => {
            startNewLactation(liveAnimal.id, data);
            setShowNewLacModal(false);
          }}
        />
      )}
      {showEditProfileModal && (
        <EditMilkingProfileModal
          profile={milkingProfile}
          onClose={() => setShowEditProfileModal(false)}
          onSave={(data) => {
            saveAnimalMilkingProfile(liveAnimal.id, data);
            setShowEditProfileModal(false);
          }}
        />
      )}
    </div>
  );
};
