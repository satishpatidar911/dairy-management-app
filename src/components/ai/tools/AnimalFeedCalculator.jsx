import React, { useState, useMemo } from 'react';
import { Calculator, AlertTriangle, Wheat } from 'lucide-react';
import { AIInsightBanner } from '../AIInsightBanner';
import { formatINR, round2 } from '../../../services/aiAnalyticsService';

export const AnimalFeedCalculator = ({ animals = [], currentUser, isDark }) => {
  const activeAnimals = animals.filter((a) => a.status !== 'sold');
  const [selectedAnimalId, setSelectedAnimalId] = useState(activeAnimals[0]?.id || 'manual');
  const [animalType, setAnimalType] = useState(activeAnimals[0]?.type || 'buffalo');
  const [bodyWeightKg, setBodyWeightKg] = useState(Number(activeAnimals[0]?.weight || 480));
  const [milkYieldLiters, setMilkYieldLiters] = useState(Number(activeAnimals[0]?.dailyCapacity || 10));
  const [status, setStatus] = useState(activeAnimals[0]?.status || 'milking');
  const [animalCount, setAnimalCount] = useState(1);

  // Manual editable feed prices (₹ per kg)
  const [prices, setPrices] = useState({
    greenFodderPerKg: 3.5,
    dryFodderPerKg: 7.0,
    concentratePerKg: 28.0,
    mineralPerKg: 110.0
  });

  const handleSelectAnimal = (id) => {
    setSelectedAnimalId(id);
    if (id === 'manual') return;
    const found = activeAnimals.find((a) => a.id === id);
    if (found) {
      setAnimalType(found.type || 'buffalo');
      setBodyWeightKg(Number(found.weight || 450));
      setMilkYieldLiters(Number(found.dailyCapacity || 0));
      setStatus(found.status || 'milking');
      setAnimalCount(1);
    }
  };

  const ration = useMemo(() => {
    const w = Math.max(100, Number(bodyWeightKg) || 450);
    const y = Math.max(0, Number(milkYieldLiters) || 0);
    const count = Math.max(1, Number(animalCount) || 1);

    // Standard Indian dairy balanced ration guideline (approx):
    // Maintenance concentrate: 1.0 kg (cow) / 1.5 kg (buffalo) + pregnancy allowance 1.0 kg
    // Production concentrate: ~0.4 kg/L (cow) or ~0.5 kg/L (buffalo)
    const maintConc = animalType === 'buffalo' ? 1.5 : 1.0;
    const pregBonus = status === 'pregnant' ? 1.0 : 0;
    const prodRate = animalType === 'buffalo' ? 0.5 : 0.4;
    const concentrateKg = round2(maintConc + pregBonus + y * prodRate);

    // Green fodder (~4%–5% body weight fresh basis) & Dry fodder (~1%–1.2% body weight)
    const greenFodderKg = round2(w * 0.045);
    const dryFodderKg = round2(w * 0.011);
    const mineralGrams = y >= 15 ? 80 : y >= 8 ? 60 : 40;
    const mineralKg = round2(mineralGrams / 1000);

    const dailyCostOne = round2(
      greenFodderKg * Number(prices.greenFodderPerKg || 0) +
      dryFodderKg * Number(prices.dryFodderPerKg || 0) +
      concentrateKg * Number(prices.concentratePerKg || 0) +
      mineralKg * Number(prices.mineralPerKg || 0)
    );

    const needsSpecialist = status === 'sick' || status === 'pregnant' || y >= 18;

    return {
      greenFodderKg: round2(greenFodderKg * count),
      dryFodderKg: round2(dryFodderKg * count),
      concentrateKg: round2(concentrateKg * count),
      mineralGrams: Math.round(mineralGrams * count),
      dailyCostTotal: round2(dailyCostOne * count),
      monthlyCostTotal: round2(dailyCostOne * count * 30),
      needsSpecialist
    };
  }, [animalType, bodyWeightKg, milkYieldLiters, status, animalCount, prices]);

  const cardBg = isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800';
  const inputCls = `w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none focus:ring-2 focus:ring-emerald-500 ${
    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
  }`;

  return (
    <div className="space-y-5">
      {/* Professional Nutrition Warning */}
      <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
        ration.needsSpecialist
          ? isDark ? 'bg-amber-950/50 border-amber-700 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-950'
          : isDark ? 'bg-blue-950/30 border-blue-800/50 text-blue-200' : 'bg-blue-50 border-blue-200 text-blue-900'
      }`}>
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
        <div>
          <strong>पोषण सलाह नोट:</strong>{' '}
          {ration.needsSpecialist
            ? '⚠️ यह पशु बीमार / गाभिन / उच्च दुग्ध उत्पादक (≥18L) श्रेणी में है — सटीक राशन चार्ट के लिए प्रमाणित पशु पोषण विशेषज्ञ (Veterinary Nutritionist) की सलाह अवश्य लें।'
            : 'यह सामान्य संतुलित आहार गणना है। गाभिन, बीमार या बछड़े/पाड़े के लिए पशु चिकित्सक की सलाह लें।'}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Input Form */}
        <div className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${cardBg}`}>
          <h4 className="text-sm font-extrabold flex items-center gap-2">
            <Calculator className="w-4 h-4 text-emerald-500" />
            <span>पशु विवरण एवं चारा दर (Inputs & Feed Prices)</span>
          </h4>

          <div>
            <label className="text-[11px] font-bold opacity-75 block mb-1">पशु चुनें (Database से या Manual)</label>
            <select
              value={selectedAnimalId}
              onChange={(e) => handleSelectAnimal(e.target.value)}
              className={inputCls}
            >
              <option value="manual">-- कस्टम / मैन्युअल गणना --</option>
              {activeAnimals.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.type === 'cow' ? '🐄' : '🐃'} {a.name} ({a.tagNo}) — {a.weight || 450}kg, {a.dailyCapacity || 0}L
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold opacity-75 block mb-1">प्रकार (Cow / Buffalo)</label>
              <select value={animalType} onChange={(e) => setAnimalType(e.target.value)} className={inputCls}>
                <option value="buffalo">🐃 भैंस (Buffalo)</option>
                <option value="cow">🐄 गाय (Cow)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold opacity-75 block mb-1">स्थिति (Status)</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
                <option value="milking">दुधारू (Milking)</option>
                <option value="pregnant">गाभिन (Pregnant)</option>
                <option value="dry">सूखा / बिना दूध (Dry)</option>
                <option value="sick">बीमार (Sick)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold opacity-75 block mb-1">पशु वजन (kg)</label>
              <input type="number" min="100" max="900" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="text-[11px] font-bold opacity-75 block mb-1">दैनिक दूध (Liters)</label>
              <input type="number" min="0" step="0.5" value={milkYieldLiters} onChange={(e) => setMilkYieldLiters(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="text-[11px] font-bold opacity-75 block mb-1">पशु संख्या (Count)</label>
              <input type="number" min="1" max="200" value={animalCount} onChange={(e) => setAnimalCount(e.target.value)} className={inputCls} />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-500/20">
            <h5 className="text-xs font-extrabold mb-2">स्थानीय बाजार भाव दर्ज करें (₹ / kg)</h5>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-bold opacity-70 block mb-1">हरा चारा (Green Fodder ₹/kg)</label>
                <input type="number" step="0.5" min="0" value={prices.greenFodderPerKg} onChange={(e) => setPrices({ ...prices, greenFodderPerKg: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="text-[10px] font-bold opacity-70 block mb-1">सूखा भूसा (Dry Fodder ₹/kg)</label>
                <input type="number" step="0.5" min="0" value={prices.dryFodderPerKg} onChange={(e) => setPrices({ ...prices, dryFodderPerKg: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="text-[10px] font-bold opacity-70 block mb-1">दाना / खल (Concentrate ₹/kg)</label>
                <input type="number" step="0.5" min="0" value={prices.concentratePerKg} onChange={(e) => setPrices({ ...prices, concentratePerKg: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="text-[10px] font-bold opacity-70 block mb-1">खनिज मिश्रण (Mineral ₹/kg)</label>
                <input type="number" step="1" min="0" value={prices.mineralPerKg} onChange={(e) => setPrices({ ...prices, mineralPerKg: e.target.value })} className={inputCls} />
              </div>
            </div>
          </div>
        </div>

        {/* Output Ration Card */}
        <div className="space-y-4">
          <div className={`p-5 rounded-2xl border space-y-4 ${cardBg}`}>
            <h4 className="text-sm font-extrabold flex items-center gap-2">
              <Wheat className="w-4 h-4 text-amber-500" />
              <span>दैनिक संतुलित आहार आवश्यकता ({animalCount} पशु)</span>
            </h4>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                <span className="text-[11px] font-bold opacity-80 block">🌿 हरा चारा (Green Fodder)</span>
                <strong className="text-xl font-black text-emerald-500">{ration.greenFodderKg} kg/दिन</strong>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                <span className="text-[11px] font-bold opacity-80 block">🌾 सूखा भूसा (Dry Fodder)</span>
                <strong className="text-xl font-black text-amber-500">{ration.dryFodderKg} kg/दिन</strong>
              </div>
              <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30">
                <span className="text-[11px] font-bold opacity-80 block">🥣 दाना / खल (Concentrate)</span>
                <strong className="text-xl font-black text-indigo-500">{ration.concentrateKg} kg/दिन</strong>
              </div>
              <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30">
                <span className="text-[11px] font-bold opacity-80 block">🧂 खनिज मिश्रण (Mineral Mix)</span>
                <strong className="text-xl font-black text-cyan-500">{ration.mineralGrams} g/दिन</strong>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-950 text-white flex items-center justify-between">
              <div>
                <span className="text-[11px] opacity-70 block">अनुमानित दैनिक आहार खर्च</span>
                <strong className="text-2xl font-black text-emerald-400">{formatINR(ration.dailyCostTotal)} / दिन</strong>
              </div>
              <div className="text-right">
                <span className="text-[11px] opacity-70 block">मासिक खर्च (30 दिन)</span>
                <strong className="text-lg font-bold text-amber-300">{formatINR(ration.monthlyCostTotal)}</strong>
              </div>
            </div>

            <div className="text-xs opacity-80 space-y-1">
              <p>• <strong>सुझाव 1:</strong> दाना (Concentrate) को सुबह व शाम दूध दोहन के समय 2 बराबर भागों में दें।</p>
              <p>• <strong>सुझाव 2:</strong> साफ व ताजा पानी 24 घंटे उपलब्ध रखें (प्रति लीटर दूध पर लगभग 3–4 लीटर पानी आवश्यक होता है)।</p>
            </div>
          </div>
        </div>
      </div>

      <AIInsightBanner
        tool="feed_calculator"
        title="AI संतुलित राशन और लागत बचत सुझाव"
        defaultPrompt={`Mera pashu ${animalType}, weight ${bodyWeightKg}kg, milk ${milkYieldLiters}L, status ${status}, count ${animalCount}. Calculated ration: green ${ration.greenFodderKg}kg, dry ${ration.dryFodderKg}kg, concentrate ${ration.concentrateKg}kg, daily cost Rs ${ration.dailyCostTotal}. Balanced ration aur cost optimization ke tips Hindi me dein.`}
        context={{
          animalType,
          bodyWeightKg: Number(bodyWeightKg),
          milkYieldLiters: Number(milkYieldLiters),
          status,
          animalCount: Number(animalCount),
          ration
        }}
        currentUser={currentUser}
        isDark={isDark}
      />
    </div>
  );
};
