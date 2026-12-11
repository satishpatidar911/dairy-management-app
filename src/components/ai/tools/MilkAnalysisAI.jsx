import React, { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { Droplets, Sunrise, Sunset, AlertTriangle, TrendingUp, Info } from 'lucide-react';
import { AIInsightBanner } from '../AIInsightBanner';

export const MilkAnalysisAI = ({ milkAnalytics, compactContext, currentUser, isDark }) => {
  const [granularity, setGranularity] = useState('daily'); // 'daily' | 'weekly' | 'monthly'

  const chartData =
    granularity === 'daily'
      ? milkAnalytics.dailySeries.slice(-30).map((d) => ({
          label: d.date.slice(5),
          Morning: d.morningSold,
          Evening: d.eveningSold,
          Total: d.totalSold
        }))
      : granularity === 'weekly'
        ? milkAnalytics.weeklySeries.slice(-12).map((w) => ({
            label: w.weekStart.slice(5),
            Morning: w.morningSold,
            Evening: w.eveningSold,
            Total: w.totalSold
          }))
        : milkAnalytics.monthlySeries.map((m) => ({
            label: m.month,
            Morning: m.morningSold,
            Evening: m.eveningSold,
            Total: m.totalSold
          }));

  const cardBg = isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800';

  const latest = milkAnalytics.latestActiveDay;
  const morningShare =
    milkAnalytics.thisMonthStats.totalSold > 0
      ? ((milkAnalytics.thisMonthStats.morningSold / milkAnalytics.thisMonthStats.totalSold) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <div className="flex items-center justify-between text-xs font-bold opacity-75">
            <span>इस महीने कुल दूध</span>
            <Droplets className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black mt-1">{milkAnalytics.thisMonthStats.totalSold} L</p>
          <p className="text-[11px] opacity-65 mt-0.5">{milkAnalytics.thisMonthStats.month} ({milkAnalytics.thisMonthStats.activeDays} दिन)</p>
        </div>

        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <div className="flex items-center justify-between text-xs font-bold opacity-75">
            <span>सुबह (Morning)</span>
            <Sunrise className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black mt-1">{milkAnalytics.thisMonthStats.morningSold} L</p>
          <p className="text-[11px] opacity-65 mt-0.5">कुल का {morningShare}% हिस्सा</p>
        </div>

        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <div className="flex items-center justify-between text-xs font-bold opacity-75">
            <span>शाम (Evening)</span>
            <Sunset className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black mt-1">{milkAnalytics.thisMonthStats.eveningSold} L</p>
          <p className="text-[11px] opacity-65 mt-0.5">दैनिक 7-दिन औसत: {milkAnalytics.last7Avg} L</p>
        </div>

        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <div className="flex items-center justify-between text-xs font-bold opacity-75">
            <span>अंतिम सक्रिय दिन</span>
            <TrendingUp className="w-4 h-4 text-cyan-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black mt-1">{latest ? `${latest.totalSold} L` : '0 L'}</p>
          <p className="text-[11px] opacity-65 mt-0.5">{latest ? latest.date : 'कोई रिकॉर्ड नहीं'}</p>
        </div>
      </div>

      {/* Data Transparency Notice for milk_entries vs milk_deliveries */}
      <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
        isDark ? 'bg-blue-950/30 border-blue-800/50 text-blue-200' : 'bg-blue-50 border-blue-200 text-blue-900'
      }`}>
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-500" />
        <div>
          <strong>डेटा स्रोत विवरण:</strong> दैनिक व मासिक ट्रेंड आपके वास्तविक <strong>{milkAnalytics.totalMilkDeliveriesCount.toLocaleString('en-IN')} ग्राहक बिक्री</strong> व <strong>{milkAnalytics.totalDairySalesCount.toLocaleString('en-IN')} डेयरी प्लांट बिक्री</strong> रिकॉर्ड्स से बने हैं। व्यक्तिगत पशु दूध लॉग (<code>milk_entries</code>) में अभी <strong>{milkAnalytics.milkEntriesCount}</strong> प्रविष्टियाँ दर्ज हैं।
        </div>
      </div>

      {/* Chart Controls & Morning vs Evening Comparison */}
      <div className={`p-4 sm:p-5 rounded-2xl border ${cardBg}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold">सुबह बनाम शाम दूध उत्पादन और बिक्री ट्रेंड</h3>
            <p className="text-xs opacity-70">दैनिक (30 दिन), साप्ताहिक व मासिक तुलना</p>
          </div>
          <div className={`inline-flex p-1 rounded-xl border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
            {[
              { id: 'daily', label: 'दैनिक (Daily)' },
              { id: 'weekly', label: 'साप्ताहिक (Weekly)' },
              { id: 'monthly', label: 'मासिक (Monthly)' }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setGranularity(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                  granularity === tab.id
                    ? 'bg-emerald-600 text-white shadow'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-72 w-full">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs opacity-60">चार्ट के लिए डेटा उपलब्ध नहीं है।</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} />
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
                <Bar dataKey="Morning" name="सुबह (Morning L)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Evening" name="शाम (Evening L)" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {chartData.length > 0 && (
          <div className="h-56 w-full mt-6 pt-4 border-t border-slate-200/20">
            <h4 className="text-xs font-bold mb-2 opacity-80">कुल दैनिक/अवधि मात्रा ट्रेंड (Total Liters Trend)</h4>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#e2e8f0',
                    borderRadius: '12px',
                    fontSize: '12px'
                  }}
                />
                <Line type="monotone" dataKey="Total" name="कुल दूध (L)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Anomaly Detection + Animal Comparison Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <h4 className="text-sm font-extrabold flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <span>असामान्य दूध परिवर्तन (Unusual Changes ±25%)</span>
          </h4>
          {milkAnalytics.anomalies.length === 0 ? (
            <p className="text-xs opacity-70">पिछले 45 सक्रिय दिनों में कोई बड़ा असामान्य उतार-चढ़ाव नहीं पाया गया (औसत: {milkAnalytics.recentAvg} L/दिन)।</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {milkAnalytics.anomalies.map((a) => (
                <div
                  key={a.date}
                  className={`p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                    a.type === 'drop'
                      ? isDark ? 'bg-rose-950/30 border-rose-800/50 text-rose-200' : 'bg-rose-50 border-rose-200 text-rose-900'
                      : isDark ? 'bg-emerald-950/30 border-emerald-800/50 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <div>
                    <strong>{a.date}</strong>: {a.totalSold} L (औसत {a.expectedAvg} L)
                  </div>
                  <span className="font-black">
                    {a.pctDiff > 0 ? `+${a.pctDiff}%` : `${a.pctDiff}%`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <h4 className="text-sm font-extrabold mb-3">पशु-वार तुलना (Animal Yield & Capacity)</h4>
          {milkAnalytics.animalYieldList.length > 0 && (
            <div className="mb-3 space-y-1.5">
              <p className="text-[11px] font-bold opacity-75">दर्ज दूध लॉग (milk_entries):</p>
              {milkAnalytics.animalYieldList.map((a) => (
                <div key={a.animalId} className="flex items-center justify-between text-xs p-2 rounded-lg bg-emerald-500/10">
                  <span className="font-bold">{a.animalName} ({a.animalType})</span>
                  <span className="font-black">{a.totalLiters} L ({a.entries} एंट्री)</span>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] font-bold opacity-75 mb-2">
            पंजीकृत दूध देने वाले पशु क्षमता ({milkAnalytics.activeMilkingAnimals.length} पशु):
          </p>
          {milkAnalytics.activeMilkingAnimals.length === 0 ? (
            <p className="text-xs opacity-60">किसी पशु की दैनिक क्षमता दर्ज नहीं है।</p>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {milkAnalytics.activeMilkingAnimals.slice(0, 12).map((a) => (
                <div key={a.id} className={`flex items-center justify-between text-xs p-2 rounded-lg border ${
                  isDark ? 'border-slate-800 bg-slate-950/50' : 'border-slate-100 bg-slate-50'
                }`}>
                  <span>{a.type === 'cow' ? '🐄' : '🐃'} <strong>{a.name}</strong> ({a.breed || a.type})</span>
                  <span className="font-bold">{a.dailyCapacity} L/दिन</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live AI Insight */}
      <AIInsightBanner
        tool="milk_analysis"
        title="AI दूध उत्पादन और गुणवत्ता सुझाव"
        defaultPrompt="Mere milk production aur sales data (morning vs evening, monthly trend, anomalies, aur animal capacity) ka vishleshan karke 4-5 practical sujhav Hindi me dein."
        context={compactContext}
        currentUser={currentUser}
        isDark={isDark}
      />
    </div>
  );
};
