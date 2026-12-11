import React, { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { Wallet, TrendingUp, AlertCircle, Lock, Info } from 'lucide-react';
import { AIInsightBanner } from '../AIInsightBanner';
import { formatINR } from '../../../services/aiAnalyticsService';

export const ProfitLossAI = ({ plAnalytics, compactContext, currentUser, isDark }) => {
  const [timeframe, setTimeframe] = useState('monthly'); // 'daily' | 'monthly' | 'yearly'
  const cardBg = isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800';

  if (currentUser?.role === 'worker') {
    return (
      <div className={`p-8 rounded-2xl border text-center space-y-2 ${cardBg}`}>
        <Lock className="w-8 h-8 mx-auto text-rose-500" />
        <h3 className="font-black text-base">पहुँच प्रतिबंधित (Access Restricted)</h3>
        <p className="text-xs opacity-75">लाभ-हानि (Profit & Loss AI) केवल Admin (मालिक) और Manager (मुनीम) के लिए उपलब्ध है।</p>
      </div>
    );
  }

  const activeData =
    timeframe === 'daily'
      ? {
          title: `आज (${plAnalytics.today})`,
          revenue: plAnalytics.todaySummary.revenue,
          expenses: plAnalytics.todaySummary.expenses,
          netProfit: plAnalytics.todaySummary.netProfit
        }
      : timeframe === 'yearly'
        ? {
            title: `वर्ष ${plAnalytics.thisYear.year}`,
            revenue: plAnalytics.thisYear.totalRevenue,
            expenses: plAnalytics.thisYear.expenses,
            netProfit: plAnalytics.thisYear.netProfit
          }
        : {
            title: `माह ${plAnalytics.thisMonth.month}`,
            revenue: plAnalytics.thisMonth.totalRevenue,
            expenses: plAnalytics.thisMonth.expenses,
            netProfit: plAnalytics.thisMonth.netProfit
          };

  const expenseRows = [
    { label: 'पशु आहार व चारा (Feed & Fodder)', value: plAnalytics.expenseBuckets.feed },
    { label: 'कर्मचारी वेतन / मजदूरी (Labor & Salary)', value: plAnalytics.expenseBuckets.labor },
    { label: 'बिजली व पानी (Electricity / Utility)', value: plAnalytics.expenseBuckets.utility },
    { label: 'पेट्रोल व डीजल (Petrol / Fuel)', value: plAnalytics.expenseBuckets.fuel },
    { label: 'दवाई व डॉक्टर (Veterinary / Medicine)', value: plAnalytics.expenseBuckets.medicine },
    { label: 'उपकरण व मरम्मत (Equipment)', value: plAnalytics.expenseBuckets.equipment },
    { label: 'पशु खरीद (Animal Purchase)', value: plAnalytics.expenseBuckets.animalPurchase },
    { label: 'अन्य फुटकर खर्च (Other)', value: plAnalytics.expenseBuckets.other }
  ];

  const chartData =
    timeframe === 'yearly'
      ? plAnalytics.yearlySeries.map((y) => ({ name: y.year, Revenue: y.totalRevenue, Expense: y.expenses, Profit: y.netProfit }))
      : plAnalytics.monthlySeries.slice(-12).map((m) => ({ name: m.month, Revenue: m.totalRevenue, Expense: m.expenses, Profit: m.netProfit }));

  return (
    <div className="space-y-5">
      {/* Timeframe Selector + KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={`inline-flex p-1 rounded-xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
          {[
            { id: 'daily', label: 'दैनिक (Daily)' },
            { id: 'monthly', label: 'मासिक (Monthly)' },
            { id: 'yearly', label: 'वार्षिक (Yearly)' }
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTimeframe(t.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                timeframe === t.id ? 'bg-emerald-600 text-white shadow' : 'opacity-70 hover:opacity-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <span className="text-xs font-bold opacity-75">अवधि: {activeData.title}</span>
      </div>

      {plAnalytics.expenseCount <= 2 && (
        <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
          isDark ? 'bg-amber-950/40 border-amber-700/60 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-900'
        }`}>
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
          <span>
            <strong>महत्वपूर्ण डेटा नोट:</strong> डेटाबेस (<code>expenses</code>) में अभी केवल <strong>{plAnalytics.expenseCount}</strong> खर्च प्रविष्टि दर्ज है। वेतन, बिजली व पेट्रोल खर्च "Expense Tracker" में जोड़ने पर शुद्ध लाभ अधिक सटीक दिखेगा।
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-700 to-emerald-900 text-white shadow">
          <span className="text-[11px] font-bold uppercase opacity-80">कुल बिक्री आय ({activeData.title})</span>
          <p className="text-2xl font-black mt-1">{formatINR(activeData.revenue)}</p>
        </div>

        <div className="p-4 rounded-2xl bg-gradient-to-br from-rose-700 to-rose-900 text-white shadow">
          <span className="text-[11px] font-bold uppercase opacity-80">कुल खर्च ({activeData.title})</span>
          <p className="text-2xl font-black mt-1">{formatINR(activeData.expenses)}</p>
        </div>

        <div className={`p-4 rounded-2xl shadow text-white ${
          activeData.netProfit >= 0
            ? 'bg-gradient-to-br from-indigo-700 to-violet-900'
            : 'bg-gradient-to-br from-amber-700 to-red-900'
        }`}>
          <span className="text-[11px] font-bold uppercase opacity-80">शुद्ध लाभ / हानि (Net P&L)</span>
          <p className="text-2xl font-black mt-1">{formatINR(activeData.netProfit)}</p>
        </div>
      </div>

      {/* Monthly / Yearly Profit Chart */}
      <div className={`p-4 sm:p-5 rounded-2xl border ${cardBg}`}>
        <h3 className="text-sm font-extrabold mb-3">आय बनाम खर्च और लाभ (Revenue vs Expense Trend)</h3>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} />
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
              <Bar dataKey="Revenue" name="आय (₹)" fill="#10b981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Expense" name="खर्च (₹)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Profit" name="लाभ (₹)" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Expense Breakdown + Future Estimate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <h4 className="text-sm font-extrabold flex items-center gap-2 mb-3">
            <Wallet className="w-4 h-4 text-rose-500" />
            <span>श्रेणी-वार कुल खर्च (All Logged Expenses)</span>
          </h4>
          <div className="space-y-2">
            {expenseRows.map((row) => (
              <div key={row.label} className={`flex items-center justify-between p-2 rounded-xl text-xs border ${
                isDark ? 'border-slate-800 bg-slate-950/50' : 'border-slate-100 bg-slate-50'
              }`}>
                <span>{row.label}</span>
                <strong className={row.value > 0 ? 'text-rose-500' : 'opacity-50'}>{formatINR(row.value)}</strong>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className={`p-4 rounded-2xl border ${cardBg}`}>
            <h4 className="text-sm font-extrabold flex items-center gap-2 mb-2">
              <TrendingUp className="w-4 h-4 text-violet-500" />
              <span>अनुमानित आगामी मासिक लाभ (Estimate Only)</span>
            </h4>
            <p className="text-[11px] opacity-70 mb-3">
              पिछले {plAnalytics.projection.monthsSampled} सक्रिय महीनों के औसत पर आधारित अनुमान (गारंटी नहीं):
            </p>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span>अनुमानित मासिक आय:</span>
                <strong className="text-emerald-500">{formatINR(plAnalytics.projection.projectedMonthlyRevenue)}</strong>
              </div>
              <div className="flex justify-between">
                <span>अनुमानित मासिक खर्च:</span>
                <strong className="text-rose-500">{formatINR(plAnalytics.projection.projectedMonthlyExpense)}</strong>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-500/20 text-sm">
                <span className="font-bold">अनुमानित शुद्ध लाभ:</span>
                <strong className="text-violet-500 font-black">{formatINR(plAnalytics.projection.projectedMonthlyProfit)}</strong>
              </div>
            </div>
          </div>

          <div className={`p-4 rounded-2xl border ${cardBg}`}>
            <h4 className="text-sm font-extrabold flex items-center gap-2 mb-2">
              <AlertCircle className="w-4 h-4 text-amber-500" />
              <span>उच्च / असामान्य खर्च जाँच (High Expenses)</span>
            </h4>
            {plAnalytics.flaggedExpenses.length === 0 ? (
              <p className="text-xs opacity-70">अभी कोई बड़ा अतिरिक्त या अनावश्यक खर्च चिह्नित नहीं हुआ है।</p>
            ) : (
              <div className="space-y-1.5">
                {plAnalytics.flaggedExpenses.map((e) => (
                  <div key={e.id} className="text-xs flex justify-between p-2 rounded-lg bg-amber-500/10">
                    <span>{e.date} • {e.title} ({e.category})</span>
                    <strong>{formatINR(e.amount)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <AIInsightBanner
        tool="profit_loss"
        title="AI लाभ-हानि और खर्च बचत सुझाव"
        defaultPrompt="Mere daily/monthly/yearly revenue aur expenses (feed, labor, utility, fuel, medicine) ko analyze karke batayein ki kharch kaise kam karein aur profit kaise badhayein. Jahan expense data missing ho wahan clearly batayein."
        context={compactContext}
        currentUser={currentUser}
        isDark={isDark}
      />
    </div>
  );
};
