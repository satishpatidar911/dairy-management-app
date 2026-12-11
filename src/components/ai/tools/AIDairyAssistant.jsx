import React, { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, Loader2, AlertTriangle, Sparkles, ShieldCheck, Trash2 } from 'lucide-react';
import { queryDairyAI } from '../../../services/aiClient';
import { formatINR } from '../../../services/aiAnalyticsService';

const QUICK_QUESTIONS = [
  { label: 'आज कितना दूध बेचा?', query: 'Aaj kitna doodh becha? Morning aur Evening ka alag-alag hisab batayein.' },
  { label: 'आज कितनी कमाई हुई?', query: 'Aaj kitni income hui? Customer sales aur dairy plant sales dono batayein.' },
  { label: 'इस महीने कितना मुनाफा?', query: 'Is mahine kitna profit ya loss hua? Revenue aur expenses ka detail dein.' },
  { label: 'किस ग्राहक का पैसा बाकी?', query: 'Kis customer ka payment sabse zyada pending hai? Top 10 pending customers batayein.' },
  { label: 'सबसे ज्यादा दूध वाली भैंस?', query: 'Kaunsi bhains ya gaay sabse zyada doodh de rahi hai? Real records ke hisab se batayein.' }
];

/**
 * Deterministic instant local summary answer so even if external AI API key isn't configured,
 * the owner still sees verified real database figures for standard questions.
 */
function buildFallbackDeterministicAnswer(question, { milkAnalytics, plAnalytics, customerAnalytics, animalAnalytics, isWorker }) {
  const q = question.toLowerCase();

  if (isWorker && /(profit|loss|income|revenue|paisa|rupee|payment|pending|udhar|मुनाफा|आय|बकाया|भुगतान)/.test(q)) {
    return '🔒 वित्तीय और ग्राहक बकाया जानकारी केवल Admin / Manager के लिए उपलब्ध है।';
  }

  if (/(aaj|today|आज).*(doodh|milk|becha|दूध|बेचा)/.test(q)) {
    const t = milkAnalytics.todayStats;
    const latest = milkAnalytics.latestActiveDay;
    let msg = `📊 **आज (${milkAnalytics.today}) का दूध बिक्री डेटा:**\n` +
      `• सुबह (Morning): ${t.morningSold} L\n` +
      `• शाम (Evening): ${t.eveningSold} L\n` +
      `• कुल दूध बिक्री: **${t.totalSold} L**`;
    if (!isWorker) msg += `\n• आज की कुल बिक्री आय: **${formatINR(t.totalRevenue)}**`;
    if (t.totalSold === 0 && latest) {
      msg += `\n\nℹ️ आज अभी कोई बिक्री दर्ज नहीं है। अंतिम दर्ज दिन **${latest.date}** को कुल **${latest.totalSold} L** दूध बेचा गया था (सुबह ${latest.morningSold} L, शाम ${latest.eveningSold} L)।`;
    }
    return msg;
  }

  if (/(income|kamai|aamdani|कमाई|आय|revenue)/.test(q)) {
    const t = milkAnalytics.todayStats;
    const m = plAnalytics.thisMonth;
    return `💰 **आय विवरण (Verified Records):**\n` +
      `• आज (${milkAnalytics.today}) की बिक्री आय: **${formatINR(t.totalRevenue)}**\n` +
      `• इस महीने (${m.month}) की कुल आय: **${formatINR(m.totalRevenue)}** (ग्राहक: ${formatINR(m.customerRevenue)} + डेयरी प्लांट: ${formatINR(m.dairyRevenue)})`;
  }

  if (/(profit|loss|munafa|मुनाफा|लाभ|हानि|mahine)/.test(q)) {
    const m = plAnalytics.thisMonth;
    return `📈 **मासिक लाभ-हानि सारांश (${m.month}):**\n` +
      `• कुल दूध व पशु आय: **${formatINR(m.totalRevenue)}**\n` +
      `• दर्ज कुल खर्च: **${formatINR(m.expenses)}**\n` +
      `• शुद्ध परिणाम: **${formatINR(m.netProfit)}**` +
      (plAnalytics.expenseCount <= 1 ? `\n\n⚠️ नोट: डेटाबेस में अभी केवल ${plAnalytics.expenseCount} खर्च प्रविष्टि दर्ज है, इसलिए वास्तविक शुद्ध लाभ जानने के लिए मजदूरी, बिजली, पेट्रोल और चारा खर्च नियमित रूप से दर्ज करें।` : '');
  }

  if (/(pending|udhar|due|bakaya|बाकी|बकाया|payment|customer)/.test(q)) {
    const top = customerAnalytics.pendingCustomers.slice(0, 8);
    if (top.length === 0) return '✅ डेटाबेस में किसी भी ग्राहक पर कोई बकाया नहीं दिख रहा है।';
    const lines = top.map((c, idx) => `${idx + 1}. **${c.name}** — ${formatINR(c.pendingDue)}`).join('\n');
    return `👥 **शीर्ष बकाया ग्राहक (कुल लंबित: ${formatINR(customerAnalytics.totalPendingAmount)}):**\n${lines}`;
  }

  if (/(bhains|cow|buffalo|animal|गाय|भैंस|पशु|zyada|ज्यादा)/.test(q)) {
    const logged = milkAnalytics.animalYieldList.slice(0, 5);
    const cap = milkAnalytics.activeMilkingAnimals.slice(0, 5);
    let msg = `🐃 **पशु उत्पादन रिकॉर्ड:**\n`;
    if (logged.length > 0) {
      msg += `• **दूध लॉग (milk_entries) अनुसार:**\n` + logged.map((a, i) => `${i + 1}. ${a.animalName} (${a.animalType}) — कुल ${a.totalLiters} L (${a.entries} प्रविष्टि, औसत ${a.avgPerEntry} L)`).join('\n');
    } else {
      msg += `• अभी व्यक्तिगत पशु-वार दूध लॉग (milk_entries) में पर्याप्त प्रविष्टियाँ नहीं हैं (कुल लॉग: ${milkAnalytics.milkEntriesCount})।`;
    }
    if (cap.length > 0) {
      msg += `\n\n• **पंजीकृत पशु क्षमता (daily_capacity) अनुसार शीर्ष पशु:**\n` +
        cap.map((a, i) => `${i + 1}. ${a.name} (${a.type === 'buffalo' ? 'भैंस' : 'गाय'}) — क्षमता ${a.dailyCapacity} L/दिन`).join('\n');
    }
    return msg;
  }

  return '';
}

export const AIDairyAssistant = ({
  analytics,
  compactContext,
  currentUser,
  isDark
}) => {
  const isWorker = currentUser?.role === 'worker';
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: `नमस्ते ${currentUser?.name || 'Satish Ji'}! 🙏\nमैं आपका **AI Dairy Assistant** हूँ। आप हिंदी या English में अपने डेयरी बिज़नेस के बारे में कोई भी सवाल पूछ सकते हैं।\n\nउदाहरण के लिए नीचे दिए किसी बटन पर क्लिक करें या अपना सवाल लिखें।`,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverWarning, setServerWarning] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (textOverride = null) => {
    const q = String(textOverride ?? input).trim();
    if (!q || loading) return;

    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: q,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput('');
    setServerWarning('');
    setLoading(true);

    const historyForAI = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    const res = await queryDairyAI({
      tool: 'dairy_assistant',
      question: q,
      context: compactContext,
      history: historyForAI,
      currentUser
    });

    setLoading(false);

    if (res.success) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          meta: `${res.provider} • ${res.model}`,
          timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
        }
      ]);
      return;
    }

    // If AI server is unconfigured or unreachable, show clear error + verified local answer if matched
    setServerWarning(res.error || 'AI सेवा उपलब्ध नहीं है।');
    const localReply = buildFallbackDeterministicAnswer(q, { ...analytics, isWorker });
    setMessages((prev) => [
      ...prev,
      {
        id: `a_${Date.now()}`,
        role: 'assistant',
        isFallback: true,
        text: localReply
          ? `${localReply}\n\n⚠️ *(AI सर्वर नोट: ${res.error})*`
          : `⚠️ ${res.error}\n\nकृपया ऊपर दिए त्वरित प्रश्नों का उपयोग करें या Netlify Environment Variables में \`GEMINI_API_KEY\` जोड़ें।`,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  };

  const visibleQuickQuestions = isWorker
    ? QUICK_QUESTIONS.filter((q) => !/(कमाई|मुनाफा|बाकी)/.test(q.label))
    : QUICK_QUESTIONS;

  return (
    <div className="space-y-4">
      {/* Security & Read-Only Guardrail Banner */}
      <div className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
        isDark ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
      }`}>
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            <strong>Surakshit AI Mode:</strong> केवल वास्तविक डेटाबेस आंकड़ों से उत्तर • कोई भी रिकॉर्ड AI द्वारा बदला या हटाया नहीं जा सकता।
          </span>
        </div>
        <button
          onClick={() => setMessages(messages.slice(0, 1))}
          className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-black/10 hover:bg-black/20 flex items-center gap-1 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" /> चैट साफ़ करें
        </button>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {visibleQuickQuestions.map((item) => (
          <button
            key={item.label}
            onClick={() => sendMessage(item.query)}
            disabled={loading}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer active:scale-95 ${
              isDark
                ? 'bg-slate-800 border-slate-700 text-slate-200 hover:border-violet-500 hover:text-violet-300'
                : 'bg-white border-slate-200 text-slate-700 hover:border-violet-400 hover:bg-violet-50'
            }`}
          >
            ✨ {item.label}
          </button>
        ))}
      </div>

      {serverWarning && (
        <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
          isDark ? 'bg-amber-950/40 border-amber-700/60 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-900'
        }`}>
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
          <span>{serverWarning}</span>
        </div>
      )}

      {/* Chat Messages Area */}
      <div className={`rounded-2xl border flex flex-col h-[460px] sm:h-[520px] overflow-hidden ${
        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
      }`}>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m) => (
            <div key={m.id} className={`flex items-start gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {m.role === 'assistant' && (
                <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0 shadow">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-xs sm:text-sm whitespace-pre-wrap leading-relaxed ${
                m.role === 'user'
                  ? 'bg-emerald-600 text-white rounded-tr-sm'
                  : isDark
                    ? 'bg-slate-800 text-slate-100 border border-slate-700 rounded-tl-sm'
                    : 'bg-slate-50 text-slate-800 border border-slate-200 rounded-tl-sm'
              }`}>
                {m.text}
                <div className={`mt-1.5 text-[10px] opacity-70 flex items-center justify-between gap-2`}>
                  <span>{m.timestamp}</span>
                  {m.meta && <span>{m.meta}</span>}
                </div>
              </div>

              {m.role === 'user' && (
                <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 animate-pulse" />
              </div>
              <div className={`px-4 py-2.5 rounded-2xl text-xs font-semibold flex items-center gap-2 ${
                isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
              }`}>
                <Loader2 className="w-4 h-4 animate-spin text-violet-500" />
                <span>डेटाबेस आंकड़ों का विश्लेषण हो रहा है...</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Chat Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className={`p-3 border-t flex items-center gap-2 ${
            isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="अपना प्रश्न हिंदी या English में लिखें (जैसे: आज कितना दूध बेचा?)..."
            className={`flex-1 px-4 py-2.5 rounded-xl text-xs sm:text-sm border outline-none focus:ring-2 focus:ring-violet-500 ${
              isDark
                ? 'bg-slate-900 border-slate-700 text-white placeholder-slate-500'
                : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
            }`}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">भेजें</span>
          </button>
        </form>
      </div>
    </div>
  );
};
