import React, { useState } from 'react';
import { HeartPulse, CalendarHeart, Syringe, AlertTriangle, ShieldAlert, Search } from 'lucide-react';
import { AIInsightBanner } from '../AIInsightBanner';

export const AnimalManagementAI = ({ animalAnalytics, compactContext, currentUser, isDark }) => {
  const [search, setSearch] = useState('');
  const [selectedAnimalId, setSelectedAnimalId] = useState('');
  const cardBg = isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800';

  const filteredAnimals = animalAnalytics.enrichedAnimals.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (a.name || '').toLowerCase().includes(q) ||
      (a.tagNo || '').toLowerCase().includes(q) ||
      (a.breed || '').toLowerCase().includes(q)
    );
  });

  const selectedAnimal = animalAnalytics.enrichedAnimals.find((a) => a.id === selectedAnimalId) || filteredAnimals[0] || null;

  return (
    <div className="space-y-5">
      {/* Strict Veterinary Disclaimer */}
      <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
        isDark ? 'bg-rose-950/40 border-rose-800/60 text-rose-200' : 'bg-rose-50 border-rose-200 text-rose-900'
      }`}>
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-rose-500" />
        <div>
          <strong>चिकित्सा चेतावनी (Non-Diagnostic Advisory Only):</strong> यह टूल केवल प्रबंधन, आहार और रिकॉर्ड विश्लेषण सुझाव देता है। यह <strong>पशु चिकित्सा निदान (Veterinary Diagnosis)</strong> नहीं है—बीमारी, बुखार, थनैला या गर्भ जाँच के लिए हमेशा प्रमाणित पशु चिकित्सक (Veterinarian) से सलाह लें।
        </div>
      </div>

      {/* Herd KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <span className="text-xs font-bold opacity-75">कुल पंजीकृत पशु</span>
          <p className="text-2xl font-black mt-1">{animalAnalytics.totalAnimals}</p>
          <p className="text-[11px] opacity-65">Supabase Herd Directory</p>
        </div>
        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <span className="text-xs font-bold opacity-75">गर्भ / प्रसव ट्रैकिंग</span>
          <p className="text-2xl font-black mt-1 text-violet-500">{animalAnalytics.upcomingCalvings.length}</p>
          <p className="text-[11px] opacity-65">कुल {animalAnalytics.breedingCount} AI प्रजनन रिकॉर्ड</p>
        </div>
        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <span className="text-xs font-bold opacity-75">दूध गिरावट चेतावनी</span>
          <p className="text-2xl font-black mt-1 text-amber-500">{animalAnalytics.decliningAnimals.length}</p>
          <p className="text-[11px] opacity-65">≥15% कमी वाले पशु (लॉग के आधार पर)</p>
        </div>
        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <span className="text-xs font-bold opacity-75">स्वास्थ्य / टीकाकरण</span>
          <p className="text-2xl font-black mt-1 text-emerald-500">{animalAnalytics.healthRecordsCount} / {animalAnalytics.vaccinationsCount}</p>
          <p className="text-[11px] opacity-65">इलाज / टीका रिकॉर्ड संख्या</p>
        </div>
      </div>

      {/* Breeding / Calving & Declining Yield Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <h4 className="text-sm font-extrabold flex items-center gap-2 mb-3">
            <CalendarHeart className="w-4 h-4 text-pink-500" />
            <span>आगामी प्रसव व गर्भ ट्रैकर (Pregnancy & Calving)</span>
          </h4>
          {animalAnalytics.upcomingCalvings.length === 0 ? (
            <p className="text-xs opacity-70">कोई सक्रिय आगामी प्रसव तिथि दर्ज नहीं है।</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {animalAnalytics.upcomingCalvings.map((b) => (
                <div key={b.id} className={`p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                  isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-100 bg-slate-50'
                }`}>
                  <div>
                    <strong>{b.animalName || b.animalId}</strong> • AI: {b.aiDate}
                    <div className="text-[11px] opacity-70">अपेक्षित प्रसव: {b.expectedCalvingDate} ({b.status})</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full font-black text-[11px] ${
                    b.daysLeft <= 30 ? 'bg-amber-500/20 text-amber-500' : 'bg-emerald-500/20 text-emerald-500'
                  }`}>
                    {b.daysLeft >= 0 ? `${b.daysLeft} दिन शेष` : `${Math.abs(b.daysLeft)} दिन ओवरड्यू`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <h4 className="text-sm font-extrabold flex items-center gap-2 mb-3">
            <Syringe className="w-4 h-4 text-rose-500" />
            <span>टीकाकरण व दूध गिरावट जाँच</span>
          </h4>
          {animalAnalytics.dueVaccinations.length === 0 ? (
            <p className="text-xs opacity-70 mb-3">
              टीकाकरण तालिका (<code>vaccinations</code>) में अभी {animalAnalytics.vaccinationsCount} प्रविष्टियाँ हैं।
            </p>
          ) : (
            <div className="space-y-2 mb-3">
              {animalAnalytics.dueVaccinations.map((v) => (
                <div key={v.id} className="p-2 rounded-lg bg-amber-500/15 text-xs flex justify-between">
                  <span>{v.vaccineName} ({v.target})</span>
                  <strong>{v.nextDueDate} ({v.daysLeft}d)</strong>
                </div>
              ))}
            </div>
          )}

          <h5 className="text-xs font-bold opacity-80 mb-2 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>कम होता दूध उत्पादन (Declining Milk Animals)</span>
          </h5>
          {animalAnalytics.decliningAnimals.length === 0 ? (
            <p className="text-xs opacity-70">
              पशु-वार दूध लॉग (<code>milk_entries</code>) में अभी पर्याप्त क्रमिक लॉग नहीं होने से गिरावट चिह्नित नहीं हुई है। दैनिक पशु-वार दूध एंट्री दर्ज करने पर स्वचालित अलर्ट दिखेगा।
            </p>
          ) : (
            <div className="space-y-1.5">
              {animalAnalytics.decliningAnimals.map((a) => (
                <div key={a.id} className="p-2 rounded-lg bg-rose-500/15 text-xs flex justify-between">
                  <span>{a.name} ({a.tagNo})</span>
                  <strong className="text-rose-500">{a.yieldChangePct}%</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Animal-wise Search & Detail Card */}
      <div className={`p-4 rounded-2xl border ${cardBg}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h4 className="text-sm font-extrabold flex items-center gap-2">
            <HeartPulse className="w-4 h-4 text-emerald-500" />
            <span>पशु-वार रिकॉर्ड व प्रबंधन (Animal Directory)</span>
          </h4>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="पशु नाम / टैग खोजें..."
              className={`w-full pl-8 pr-3 py-1.5 rounded-xl text-xs border outline-none ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
            {filteredAnimals.map((a) => (
              <button
                key={a.id}
                onClick={() => setSelectedAnimalId(a.id)}
                className={`w-full text-left p-2.5 rounded-xl border text-xs transition-all cursor-pointer flex items-center justify-between ${
                  selectedAnimal?.id === a.id
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : isDark
                      ? 'bg-slate-950/60 border-slate-800 hover:bg-slate-800'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold truncate">{a.type === 'cow' ? '🐄' : '🐃'} {a.name}</div>
                  <div className="text-[10px] opacity-75 truncate">{a.tagNo}</div>
                </div>
                <span className="font-bold shrink-0 ml-2">{a.dailyCapacity || 0} L</span>
              </button>
            ))}
          </div>

          {selectedAnimal && (
            <div className={`lg:col-span-2 p-4 rounded-xl border space-y-3 text-xs ${
              isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h5 className="text-base font-black">{selectedAnimal.name}</h5>
                  <p className="text-[11px] opacity-70">{selectedAnimal.tagNo} • {selectedAnimal.breed || selectedAnimal.type}</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-500 font-bold uppercase text-[11px]">
                  {selectedAnimal.status || 'milking'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2 rounded-lg bg-black/5 dark:bg-white/5">
                  <span className="opacity-65 block text-[10px]">वजन (Weight)</span>
                  <strong>{selectedAnimal.weight || 450} kg</strong>
                </div>
                <div className="p-2 rounded-lg bg-black/5 dark:bg-white/5">
                  <span className="opacity-65 block text-[10px]">दैनिक क्षमता</span>
                  <strong>{selectedAnimal.dailyCapacity || 0} L</strong>
                </div>
                <div className="p-2 rounded-lg bg-black/5 dark:bg-white/5">
                  <span className="opacity-65 block text-[10px]">ब्यात (Lactation)</span>
                  <strong>#{selectedAnimal.lactationNo || 1}</strong>
                </div>
                <div className="p-2 rounded-lg bg-black/5 dark:bg-white/5">
                  <span className="opacity-65 block text-[10px]">प्रजनन रिकॉर्ड</span>
                  <strong>{selectedAnimal.breedingHistory.length}</strong>
                </div>
              </div>

              <div>
                <strong>गर्भ/प्रजनन इतिहास:</strong>{' '}
                {selectedAnimal.breedingHistory.length === 0
                  ? 'कोई प्रजनन रिकॉर्ड दर्ज नहीं।'
                  : selectedAnimal.breedingHistory.map((b) => `${b.aiDate} (${b.status}${b.expectedCalvingDate ? `, प्रसव: ${b.expectedCalvingDate}` : ''})`).join(' | ')}
              </div>

              <div>
                <strong>स्वास्थ्य/इलाज रिकॉर्ड:</strong>{' '}
                {selectedAnimal.healthHistory.length === 0
                  ? 'कोई बीमारी/इलाज रिकॉर्ड दर्ज नहीं।'
                  : selectedAnimal.healthHistory.map((h) => `${h.date}: ${h.disease}`).join(' | ')}
              </div>
            </div>
          )}
        </div>
      </div>

      <AIInsightBanner
        tool="animal_management"
        title="AI पशु देखभाल, प्रजनन और आहार प्रबंधन सलाह"
        defaultPrompt="Mere herd (animals list, breeding/expected calving dates, health/vaccination status) ke hisab se feeding aur herd management ke practical sujhav Hindi me dein. Koi medical diagnosis na karein."
        context={compactContext}
        currentUser={currentUser}
        isDark={isDark}
      />
    </div>
  );
};
