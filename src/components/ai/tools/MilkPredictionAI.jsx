import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { TrendingUp, AlertCircle } from 'lucide-react';
import { AIInsightBanner } from '../AIInsightBanner';
import { computeMilkPrediction } from '../../../services/aiAnalyticsService';

export const MilkPredictionAI = ({ milkAnalytics, milkEntries = [], animals = [], compactContext, currentUser, isDark }) => {
  const [selectedAnimalId, setSelectedAnimalId] = useState('ALL');
  const [horizonDays, setHorizonDays] = useState(7);

  const prediction = useMemo(() => {
    return computeMilkPrediction({
      milkAnalytics,
      animalId: selectedAnimalId === 'ALL' ? null : selectedAnimalId,
      milkEntries,
      horizonDays
    });
  }, [milkAnalytics, selectedAnimalId, milkEntries, horizonDays]);

  const chartData = useMemo(() => {
    if (!prediction.hasEnoughData) return [];
    const hist = prediction.historical.slice(-14).map((h) => ({
      date: h.date.slice(5),
      Actual: h.liters,
      Estimated: null
    }));
    if (hist.length > 0) {
      hist[hist.length - 1].Estimated = hist[hist.length - 1].Actual;
    }
    const future = prediction.forecast.map((f) => ({
      date: f.date.slice(5),
      Actual: null,
      Estimated: f.estimatedLiters,
      Range: [f.lowEstimate, f.highEstimate]
    }));
    return [...hist, ...future];
  }, [prediction]);

  const cardBg = isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800';

  return (
    <div className="space-y-5">
      {/* Clear Estimate-Only Disclaimer */}
      <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
        isDark ? 'bg-amber-950/40 border-amber-700/60 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-900'
      }`}>
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
        <div>
          <strong>अनुमानित पूर्वानुमान (Statistical Estimate Only — Not Guaranteed):</strong> नीचे दिखाए गए भविष्य के आंकड़े केवल पिछले ऐतिहासिक डेटा के सांख्यिकीय रुझान (Linear Trend) पर आधारित <strong>अनुमान</strong> हैं। मौसम, चारे, ब्यात और पशु स्वास्थ्य के अनुसार वास्तविक दूध कम या ज़्यादा हो सकता है।
        </div>
      </div>

      {/* Controls */}
      <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${cardBg}`}>
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="text-[10px] font-bold opacity-70 block mb-1">विश्लेषण दायरा (Scope)</label>
            <select
              value={selectedAnimalId}
              onChange={(e) => setSelectedAnimalId(e.target.value)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border outline-none ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              <option value="ALL">🏢 संपूर्ण डेयरी कुल दैनिक दूध (Farm-Wide Sales Trend)</option>
              {animals.filter((a) => a.status !== 'sold').map((a) => (
                <option key={a.id} value={a.tagNo || a.id}>
                  {a.type === 'cow' ? '🐄' : '🐃'} {a.name} ({a.tagNo})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold opacity-70 block mb-1">पूर्वानुमान अवधि (Horizon)</label>
            <div className={`inline-flex p-1 rounded-xl border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
              {[7, 14, 30].map((d) => (
                <button
                  key={d}
                  onClick={() => setHorizonDays(d)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    horizonDays === d ? 'bg-violet-600 text-white shadow' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {d} दिन
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="text-right">
          <span className="text-[11px] opacity-70 block">ऐतिहासिक औसत</span>
          <strong className="text-lg font-black text-emerald-500">{prediction.avgDaily} L/दिन</strong>
        </div>
      </div>

      {/* Chart or Empty State */}
      <div className={`p-4 sm:p-5 rounded-2xl border ${cardBg}`}>
        <h4 className="text-sm font-extrabold flex items-center gap-2 mb-3">
          <TrendingUp className="w-4 h-4 text-violet-500" />
          <span>दैनिक दूध उत्पादन अनुमान ग्राफ़ (Historical vs Estimated Forecast)</span>
        </h4>

        {!prediction.hasEnoughData ? (
          <div className="p-6 text-center text-xs opacity-75 space-y-2">
            <p className="font-bold text-amber-500">चयनित पशु के लिए पर्याप्त ऐतिहासिक दूध लॉग उपलब्ध नहीं हैं ({prediction.historicalPoints} दिन दर्ज)।</p>
            <p>सटीक पशु-वार पूर्वानुमान के लिए "Milk Production" मेनू में कम से कम 3–7 दिनों के पशु-वार दूध रिकॉर्ड दर्ज करें, या ऊपर "संपूर्ण डेयरी कुल दैनिक दूध" चुनें।</p>
          </div>
        ) : (
          <>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#e2e8f0',
                      borderRadius: '12px',
                      fontSize: '12px'
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="Actual" name="वास्तविक डेटा (L)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                  <Line type="monotone" dataKey="Estimated" name="अनुमानित पूर्वानुमान (Estimate L)" stroke="#8b5cf6" strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 3 }} connectNulls />
                  <Area type="monotone" dataKey="Range" name="संभावित सीमा (±10%)" fill="#8b5cf6" fillOpacity={0.12} stroke="none" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {prediction.forecast.slice(0, 7).map((f) => (
                <div key={f.date} className={`p-2.5 rounded-xl border text-center text-xs ${
                  isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-100 bg-slate-50'
                }`}>
                  <div className="text-[10px] opacity-65">{f.date}</div>
                  <div className="font-black text-violet-500 mt-0.5">~{f.estimatedLiters} L</div>
                  <div className="text-[10px] opacity-60">({f.lowEstimate}–{f.highEstimate})</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <AIInsightBanner
        tool="milk_prediction"
        title="AI उत्पादन पूर्वानुमान व्याख्या"
        defaultPrompt={`Milk prediction scope: ${selectedAnimalId}, historical points: ${prediction.historicalPoints}, average daily: ${prediction.avgDaily}L, slope: ${prediction.slopePerDay}L/day. Explain the production trend and factors to stabilize daily output (clearly stating estimates are not guaranteed).`}
        context={{ ...compactContext, predictionSummary: { scope: selectedAnimalId, avgDaily: prediction.avgDaily, slopePerDay: prediction.slopePerDay, next7Days: prediction.forecast.slice(0, 7) } }}
        currentUser={currentUser}
        isDark={isDark}
      />
    </div>
  );
};
