import React, { useState, useMemo } from 'react';
import {
  Bot,
  Droplets,
  LineChart,
  HeartPulse,
  Users,
  Wheat,
  TrendingUp,
  FileSpreadsheet,
  Sparkles,
  Search,
  ArrowLeft,
  ShieldCheck,
  Database,
  Lock
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import {
  computeMilkAnalytics,
  computeProfitLossAnalytics,
  computeCustomerAnalytics,
  computeAnimalAnalytics,
  buildCompactAIContext,
  formatINR
} from '../../services/aiAnalyticsService';

import { AIDairyAssistant } from './tools/AIDairyAssistant';
import { MilkAnalysisAI } from './tools/MilkAnalysisAI';
import { ProfitLossAI } from './tools/ProfitLossAI';
import { AnimalManagementAI } from './tools/AnimalManagementAI';
import { CustomerManagementAI } from './tools/CustomerManagementAI';
import { AnimalFeedCalculator } from './tools/AnimalFeedCalculator';
import { MilkPredictionAI } from './tools/MilkPredictionAI';
import { AIReportGenerator } from './tools/AIReportGenerator';

const AI_TOOL_CARDS = [
  {
    id: 'assistant',
    title: 'AI Dairy Assistant',
    hindiTitle: 'एआई डेयरी असिस्टेंट (चैट)',
    description: 'हिंदी व English में डेयरी सवाल पूछें — आज का दूध, आय, लाभ, बकाया व शीर्ष पशु।',
    icon: Bot,
    color: 'from-violet-600 to-indigo-700',
    badge: 'Chat AI',
    restrictedToManagement: false
  },
  {
    id: 'milk-analysis',
    title: 'Milk Analysis AI',
    hindiTitle: 'दूध उत्पादन विश्लेषण AI',
    description: 'सुबह-शाम तुलना, दैनिक/साप्ताहिक/मासिक ग्राफ़ और असामान्य उतार-चढ़ाव अलर्ट।',
    icon: Droplets,
    color: 'from-emerald-600 to-teal-700',
    badge: 'Trends',
    restrictedToManagement: false
  },
  {
    id: 'profit-loss',
    title: 'Profit & Loss AI',
    hindiTitle: 'लाभ-हानि और खर्च AI',
    description: 'दूध बिक्री, चारा, वेतन, बिजली, पेट्रोल खर्च व भविष्य लाभ अनुमान।',
    icon: LineChart,
    color: 'from-blue-600 to-indigo-800',
    badge: 'Finance',
    restrictedToManagement: true
  },
  {
    id: 'animal-management',
    title: 'Animal Management AI',
    hindiTitle: 'पशु प्रबंधन और प्रजनन AI',
    description: 'पशु इतिहास, प्रसव व टीकाकरण अलर्ट, दूध गिरावट पहचान (गैर-चिकित्सीय सलाह)।',
    icon: HeartPulse,
    color: 'from-rose-600 to-pink-700',
    badge: 'Herd Care',
    restrictedToManagement: false
  },
  {
    id: 'customer-management',
    title: 'Customer Management AI',
    hindiTitle: 'ग्राहक व बकाया AI',
    description: 'लंबित भुगतान सूची, घटते ऑर्डर पहचान, और हिंदी WhatsApp रिमाइंडर संदेश।',
    icon: Users,
    color: 'from-amber-600 to-orange-700',
    badge: 'WhatsApp',
    restrictedToManagement: true
  },
  {
    id: 'feed-calculator',
    title: 'Animal Feed Calculator',
    hindiTitle: 'पशु आहार कैलकुलेटर',
    description: 'वजन व दूध अनुसार हरा चारा, भूसा, दाना आवश्यकता और दैनिक लागत गणना।',
    icon: Wheat,
    color: 'from-lime-600 to-emerald-700',
    badge: 'Ration',
    restrictedToManagement: false
  },
  {
    id: 'milk-prediction',
    title: 'Milk Production Prediction',
    hindiTitle: 'दूध उत्पादन पूर्वानुमान',
    description: 'ऐतिहासिक आंकड़ों से आगामी 7–30 दिनों के उत्पादन का सांख्यिकीय अनुमान।',
    icon: TrendingUp,
    color: 'from-purple-600 to-fuchsia-700',
    badge: 'Estimate',
    restrictedToManagement: false
  },
  {
    id: 'report-generator',
    title: 'AI Report Generator',
    hindiTitle: 'AI रिपोर्ट जनरेटर (PDF / Excel)',
    description: 'दैनिक, मासिक, पशु-वार, ग्राहक-वार और आय-खर्च रिपोर्ट PDF व Excel में डाउनलोड करें।',
    icon: FileSpreadsheet,
    color: 'from-slate-700 to-slate-900',
    badge: 'PDF/XLSX',
    restrictedToManagement: false
  }
];

export const AIToolsHub = () => {
  const {
    animals,
    customers,
    customerSales,
    customerTransactions,
    dairySales,
    milkEntries,
    expenses,
    healthRecords,
    vaccinations,
    breedingRecords,
    cattleSales,
    isDark
  } = useApp();
  const { currentUser, farmProfile } = useAuth();

  const [activeTool, setActiveTool] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const isWorker = currentUser?.role === 'worker';

  const analytics = useMemo(() => {
    const milkAnalytics = computeMilkAnalytics({ customerSales, dairySales, milkEntries, animals });
    const plAnalytics = computeProfitLossAnalytics({ customerSales, dairySales, cattleSales, expenses });
    const customerAnalytics = computeCustomerAnalytics({ customers, customerSales, customerTransactions });
    const animalAnalytics = computeAnimalAnalytics({
      animals,
      milkEntries,
      breedingRecords,
      healthRecords,
      vaccinations
    });
    return { milkAnalytics, plAnalytics, customerAnalytics, animalAnalytics };
  }, [animals, customers, customerSales, customerTransactions, dairySales, milkEntries, expenses, healthRecords, vaccinations, breedingRecords, cattleSales]);

  const compactContext = useMemo(() => {
    return buildCompactAIContext({
      farmProfile,
      ...analytics,
      includeFinancial: !isWorker
    });
  }, [farmProfile, analytics, isWorker]);

  const filteredCards = AI_TOOL_CARDS.filter((card) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      card.title.toLowerCase().includes(q) ||
      card.hindiTitle.toLowerCase().includes(q) ||
      card.description.toLowerCase().includes(q)
    );
  });

  const activeCardObj = AI_TOOL_CARDS.find((c) => c.id === activeTool);

  const renderActiveTool = () => {
    switch (activeTool) {
      case 'assistant':
        return <AIDairyAssistant analytics={analytics} compactContext={compactContext} currentUser={currentUser} isDark={isDark} />;
      case 'milk-analysis':
        return <MilkAnalysisAI milkAnalytics={analytics.milkAnalytics} compactContext={compactContext} currentUser={currentUser} isDark={isDark} />;
      case 'profit-loss':
        return <ProfitLossAI plAnalytics={analytics.plAnalytics} compactContext={compactContext} currentUser={currentUser} isDark={isDark} />;
      case 'animal-management':
        return <AnimalManagementAI animalAnalytics={analytics.animalAnalytics} compactContext={compactContext} currentUser={currentUser} isDark={isDark} />;
      case 'customer-management':
        return <CustomerManagementAI customerAnalytics={analytics.customerAnalytics} farmProfile={farmProfile} compactContext={compactContext} currentUser={currentUser} isDark={isDark} />;
      case 'feed-calculator':
        return <AnimalFeedCalculator animals={animals} currentUser={currentUser} isDark={isDark} />;
      case 'milk-prediction':
        return <MilkPredictionAI milkAnalytics={analytics.milkAnalytics} milkEntries={milkEntries} animals={animals} compactContext={compactContext} currentUser={currentUser} isDark={isDark} />;
      case 'report-generator':
        return <AIReportGenerator analytics={analytics} customerSales={customerSales} dairySales={dairySales} expenses={expenses} farmProfile={farmProfile} compactContext={compactContext} currentUser={currentUser} isDark={isDark} />;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300">
      {/* Top Hero Header */}
      <div className={`rounded-2xl p-5 sm:p-6 border shadow-lg transition-all ${
        isDark
          ? 'bg-gradient-to-r from-slate-900 via-indigo-950/60 to-violet-950/60 border-violet-800/40 text-white'
          : 'bg-gradient-to-r from-slate-900 via-indigo-950 to-violet-950 border-slate-800 text-white'
      }`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            {activeTool ? (
              <button
                onClick={() => setActiveTool(null)}
                className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer shrink-0"
                title="सभी AI टूल्स पर वापस जाएं"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-600 flex items-center justify-center shadow-lg shrink-0">
                <Sparkles className="w-6 h-6 text-white" />
              </div>
            )}

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-black tracking-wide">
                  {activeCardObj ? `${activeCardObj.title} (${activeCardObj.hindiTitle})` : 'AI DAIRY MANAGER — AI TOOLS'}
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> SECURE LIVE SYNC
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                {activeCardObj
                  ? activeCardObj.description
                  : 'आपके वास्तविक Supabase रिकॉर्ड्स से जुड़ा स्मार्ट डेयरी विश्लेषण, पूर्वानुमान, राशन व रिपोर्ट सूट'}
              </p>
            </div>
          </div>

          {/* Live DB Snapshot Pill */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <div className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-emerald-400" />
              <span>{customerSales.length.toLocaleString('en-IN')} बिक्री • {animals.length} पशु • {customers.length} ग्राहक</span>
            </div>
            {!isWorker && (
              <div className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-200">
                माह आय: {formatINR(analytics.plAnalytics.thisMonth.totalRevenue)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tool Grid View OR Active Tool View */}
      {!activeTool ? (
        <>
          {/* Search & Quick Jump Bar */}
          <div className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
          }`}>
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="AI टूल खोजें (जैसे: Chat, Profit, Feed, WhatsApp, PDF)..."
                className={`w-full pl-10 pr-4 py-2 rounded-xl text-xs sm:text-sm border outline-none focus:ring-2 focus:ring-violet-500 ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              />
            </div>
            <button
              onClick={() => setActiveTool('assistant')}
              className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow cursor-pointer active:scale-95"
            >
              <Bot className="w-4 h-4" />
              <span>तुरंत AI चैट खोलें</span>
            </button>
          </div>

          {/* 8 Tool Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredCards.map((card) => {
              const Icon = card.icon;
              const isLocked = isWorker && card.restrictedToManagement;
              return (
                <button
                  key={card.id}
                  onClick={() => setActiveTool(card.id)}
                  className={`group text-left rounded-2xl border p-5 transition-all duration-200 hover:-translate-y-1 hover:shadow-xl flex flex-col justify-between cursor-pointer ${
                    isDark
                      ? 'bg-slate-900 border-slate-800 hover:border-violet-600/60 text-slate-100'
                      : 'bg-white border-slate-200 hover:border-violet-400 text-slate-800 shadow-sm'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-3.5">
                      <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${card.color} text-white flex items-center justify-center shadow-md group-hover:scale-110 transition-transform`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        isLocked
                          ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30 flex items-center gap-1'
                          : isDark
                            ? 'bg-slate-800 text-slate-300 border border-slate-700'
                            : 'bg-slate-100 text-slate-700'
                      }`}>
                        {isLocked ? <><Lock className="w-2.5 h-2.5" /> Admin/Mgr</> : card.badge}
                      </span>
                    </div>

                    <h3 className="font-black text-sm tracking-tight">{card.title}</h3>
                    <p className="text-xs font-bold text-violet-500 dark:text-violet-400 mt-0.5">{card.hindiTitle}</p>
                    <p className={`text-xs mt-2 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {card.description}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-500/15 flex items-center justify-between text-xs font-extrabold text-violet-600 dark:text-violet-400">
                    <span>खोलें (Open Tool)</span>
                    <span className="group-hover:translate-x-1 transition-transform">→</span>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="space-y-4">
          {/* Quick Switcher Pill Strip inside active tool */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {AI_TOOL_CARDS.map((card) => {
              const Icon = card.icon;
              const isCurrent = activeTool === card.id;
              return (
                <button
                  key={card.id}
                  onClick={() => setActiveTool(card.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 border transition-all cursor-pointer ${
                    isCurrent
                      ? 'bg-violet-600 text-white border-violet-500 shadow'
                      : isDark
                        ? 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{card.title}</span>
                </button>
              );
            })}
          </div>

          {renderActiveTool()}
        </div>
      )}
    </div>
  );
};
