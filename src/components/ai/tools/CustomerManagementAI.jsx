import React, { useState } from 'react';
import { Users, TrendingDown, MessageCircle, Copy, Check, Lock, FileText } from 'lucide-react';
import { AIInsightBanner } from '../AIInsightBanner';
import { formatINR } from '../../../services/aiAnalyticsService';

export const CustomerManagementAI = ({ customerAnalytics, farmProfile, compactContext, currentUser, isDark }) => {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('pending'); // 'pending' | 'declining' | 'monthly'
  const [selectedReminderCustomer, setSelectedReminderCustomer] = useState(null);
  const [copiedId, setCopiedId] = useState('');

  const cardBg = isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800';

  if (currentUser?.role === 'worker') {
    return (
      <div className={`p-8 rounded-2xl border text-center space-y-2 ${cardBg}`}>
        <Lock className="w-8 h-8 mx-auto text-rose-500" />
        <h3 className="font-black text-base">पहुँच प्रतिबंधित (Access Restricted)</h3>
        <p className="text-xs opacity-75">ग्राहक बकाया व WhatsApp बिल विश्लेषण केवल Admin और Manager के लिए उपलब्ध है।</p>
      </div>
    );
  }

  const buildHindiWhatsAppReminder = (c) => {
    const farm = farmProfile?.farmName || 'SHIVAJI MILK CENTER';
    const upi = farmProfile?.upiId ? `\n💳 *UPI ID:* ${farmProfile.upiId}` : '';
    const phone = farmProfile?.phone ? `\n📞 *संपर्क:* ${farmProfile.phone}` : '';

    return `🥛 *${farm} — दूध हिसाब सूचना*\n` +
      `नमस्ते *${c.name}* जी 🙏\n` +
      `📅 *दिनांक:* ${new Date().toLocaleDateString('hi-IN')}\n` +
      `----------------------------\n` +
      `🥛 इस माह का दूध: *${c.thisMonthLiters} L* (${formatINR(c.thisMonthBilled)})\n` +
      `💵 कुल बिल: ${formatINR(c.totalBilled)} | कुल जमा: ${formatINR(c.totalPaid)}\n` +
      `🔴 *कुल बकाया राशि:* *${formatINR(c.pendingDue)}*\n` +
      `----------------------------\n` +
      `कृपया सुविधा अनुसार अपनी बकाया राशि Cash या UPI द्वारा जमा करने की कृपा करें।${upi}${phone}\nधन्यवाद!`;
  };

  const handleCopyReminder = (c) => {
    const text = buildHindiWhatsAppReminder(c);
    navigator.clipboard?.writeText(text);
    setCopiedId(c.id);
    setTimeout(() => setCopiedId(''), 2000);
  };

  const handleOpenWhatsApp = (c) => {
    const msg = encodeURIComponent(buildHindiWhatsAppReminder(c));
    const cleanPhone = String(c.phone || '').replace(/\D/g, '').slice(-10);
    const url = cleanPhone.length === 10
      ? `https://wa.me/91${cleanPhone}?text=${msg}`
      : `https://wa.me/?text=${msg}`;
    window.open(url, '_blank');
  };

  const filterList = (arr) =>
    arr.filter((c) => !search.trim() || c.name.toLowerCase().includes(search.toLowerCase()));

  const displayedList =
    tab === 'pending'
      ? filterList(customerAnalytics.pendingCustomers)
      : tab === 'declining'
        ? filterList(customerAnalytics.decliningCustomers)
        : filterList(customerAnalytics.customersList.filter((c) => c.thisMonthLiters > 0 || c.totalLiters > 0));

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <span className="text-xs font-bold opacity-75">कुल बकाया राशि (Pending Dues)</span>
          <p className="text-2xl font-black mt-1 text-rose-500">{formatINR(customerAnalytics.totalPendingAmount)}</p>
          <p className="text-[11px] opacity-65">{customerAnalytics.pendingCustomers.length} ग्राहकों पर बकाया</p>
        </div>

        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <span className="text-xs font-bold opacity-75">कम होते ऑर्डर (Declining Orders)</span>
          <p className="text-2xl font-black mt-1 text-amber-500">{customerAnalytics.decliningCustomers.length}</p>
          <p className="text-[11px] opacity-65">पिछले 14 दिनों में ≥20% गिरावट</p>
        </div>

        <div className={`p-4 rounded-2xl border ${cardBg}`}>
          <span className="text-xs font-bold opacity-75">कुल पंजीकृत ग्राहक</span>
          <p className="text-2xl font-black mt-1 text-emerald-500">{customerAnalytics.totalCustomers}</p>
          <p className="text-[11px] opacity-65">Supabase Customers & Ledger</p>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className={`p-4 rounded-2xl border space-y-4 ${cardBg}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className={`inline-flex flex-wrap p-1 rounded-xl border gap-1 ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
            <button
              onClick={() => setTab('pending')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                tab === 'pending' ? 'bg-rose-600 text-white shadow' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> बकाया सूची ({customerAnalytics.pendingCustomers.length})
            </button>
            <button
              onClick={() => setTab('declining')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                tab === 'declining' ? 'bg-amber-600 text-white shadow' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <TrendingDown className="w-3.5 h-3.5" /> घटते ऑर्डर ({customerAnalytics.decliningCustomers.length})
            </button>
            <button
              onClick={() => setTab('monthly')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                tab === 'monthly' ? 'bg-emerald-600 text-white shadow' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> मासिक ग्राहक रिपोर्ट
            </button>
          </div>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ग्राहक का नाम खोजें..."
            className={`px-3 py-1.5 rounded-xl text-xs border outline-none w-full sm:w-60 ${
              isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          />
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[600px]">
            <thead>
              <tr className={`border-b ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                <th className="py-2 px-2">ग्राहक</th>
                <th className="py-2 px-2 text-right">इस माह (L / ₹)</th>
                <th className="py-2 px-2 text-right">14-दिन ट्रेंड</th>
                <th className="py-2 px-2 text-right">कुल बकाया</th>
                <th className="py-2 px-2 text-right">Hindi WhatsApp रिमाइंडर</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
              {displayedList.slice(0, 60).map((c) => (
                <tr key={c.id} className="hover:bg-black/5 dark:hover:bg-white/5">
                  <td className="py-2.5 px-2">
                    <div className="font-bold">{c.name}</div>
                    <div className="text-[10px] opacity-65">अंतिम सप्लाई: {c.lastDeliveryDate || '-'} {c.phone ? `• ${c.phone}` : ''}</div>
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <div className="font-bold">{c.thisMonthLiters} L</div>
                    <div className="text-[10px] opacity-70">{formatINR(c.thisMonthBilled)}</div>
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    {c.prev14Liters > 0 ? (
                      <span className={`font-bold ${c.orderTrendPct <= -20 ? 'text-amber-500' : 'text-emerald-500'}`}>
                        {c.orderTrendPct > 0 ? `+${c.orderTrendPct}%` : `${c.orderTrendPct}%`}
                      </span>
                    ) : (
                      <span className="opacity-50">-</span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right font-black text-rose-500">
                    {formatINR(c.pendingDue)}
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => setSelectedReminderCustomer(c)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <MessageCircle className="w-3 h-3" /> संदेश देखें
                      </button>
                      <button
                        onClick={() => handleCopyReminder(c)}
                        className={`p-1.5 rounded-lg border text-[11px] cursor-pointer ${
                          isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'
                        }`}
                        title="Hindi message copy karein"
                      >
                        {copiedId === c.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {displayedList.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center opacity-60">इस फ़िल्टर में कोई ग्राहक नहीं मिला।</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* WhatsApp Preview Modal / Box (Explicit user confirmation before opening WhatsApp) */}
      {selectedReminderCustomer && (
        <div className={`p-4 rounded-2xl border space-y-3 ${
          isDark ? 'bg-emerald-950/30 border-emerald-700/60' : 'bg-emerald-50 border-emerald-300'
        }`}>
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-extrabold">WhatsApp हिंदी संदेश प्रीव्यू — {selectedReminderCustomer.name}</h4>
            <button onClick={() => setSelectedReminderCustomer(null)} className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer">बंद करें ✕</button>
          </div>
          <pre className={`p-3 rounded-xl text-xs whitespace-pre-wrap font-sans border ${
            isDark ? 'bg-slate-900 border-slate-800 text-slate-200' : 'bg-white border-emerald-200 text-slate-800'
          }`}>
            {buildHindiWhatsAppReminder(selectedReminderCustomer)}
          </pre>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleOpenWhatsApp(selectedReminderCustomer)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" /> WhatsApp पर भेजें (Confirm & Open)
            </button>
            <button
              onClick={() => handleCopyReminder(selectedReminderCustomer)}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-4 h-4" /> टेक्स्ट कॉपी करें
            </button>
          </div>
        </div>
      )}

      <AIInsightBanner
        tool="customer_management"
        title="AI ग्राहक रिकवरी और बिक्री सुधार सुझाव"
        defaultPrompt="Mere top pending dues wale customers aur kam hote orders wale customers ko analyze karke payment recovery aur customer retention ke liye Hindi me action plan banayein."
        context={compactContext}
        currentUser={currentUser}
        isDark={isDark}
      />
    </div>
  );
};
