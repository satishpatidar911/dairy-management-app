import React, { useState, useMemo } from 'react';
import { FileDown, FileSpreadsheet, Calendar, Lock } from 'lucide-react';
import { AIInsightBanner } from '../AIInsightBanner';
import { exportReportToPDF, exportReportToExcel } from '../../../services/exportService';
import { cleanDateStr, formatINR, getLocalIsoDate, isEveningShift, round2 } from '../../../services/aiAnalyticsService';

export const AIReportGenerator = ({
  analytics,
  customerSales = [],
  dairySales = [],
  expenses = [],
  farmProfile,
  compactContext,
  currentUser,
  isDark
}) => {
  const isWorker = currentUser?.role === 'worker';
  const [reportKind, setReportKind] = useState(isWorker ? 'animal' : 'daily');
  const [selectedDate, setSelectedDate] = useState(analytics.milkAnalytics.latestActiveDay?.date || getLocalIsoDate());
  const [selectedMonth, setSelectedMonth] = useState(getLocalIsoDate().slice(0, 7));

  const reportOptions = [
    { id: 'daily', label: 'दैनिक रिपोर्ट (Daily Report)', restricted: false },
    { id: 'monthly', label: 'मासिक बिज़नेस रिपोर्ट (Monthly Business)', restricted: true },
    { id: 'animal', label: 'पशु-वार रिपोर्ट (Animal-Wise)', restricted: false },
    { id: 'customer', label: 'ग्राहक-वार रिपोर्ट (Customer-Wise)', restricted: true },
    { id: 'income_expense', label: 'आय एवं खर्च रिपोर्ट (Income & Expense)', restricted: true }
  ].filter((opt) => !isWorker || !opt.restricted);

  const builtReport = useMemo(() => {
    if (reportKind === 'daily') {
      const custRows = customerSales
        .filter((s) => cleanDateStr(s.date) === selectedDate)
        .map((s) => ({
          source: 'Customer Retail',
          party: s.customerName || 'Customer',
          shift: isEveningShift(s.shift) ? 'Evening' : 'Morning',
          liters: round2(s.quantity || s.liters || 0),
          amount: isWorker ? 'Restricted' : round2(s.amount || 0)
        }));
      const plantRows = dairySales
        .filter((s) => cleanDateStr(s.date) === selectedDate)
        .map((s) => ({
          source: 'Dairy Plant',
          party: s.dairyName || 'Dairy Plant',
          shift: isEveningShift(s.shift) ? 'Evening' : 'Morning',
          liters: round2(s.quantity || s.liters || 0),
          amount: isWorker ? 'Restricted' : round2(s.totalAmount || s.amount || 0)
        }));
      const rows = [...custRows, ...plantRows];
      const totalLiters = round2(rows.reduce((s, r) => s + Number(r.liters || 0), 0));
      const totalAmt = isWorker ? 0 : round2(rows.reduce((s, r) => s + Number(r.amount || 0), 0));

      return {
        title: `Daily Dairy Report (${selectedDate})`,
        subtitle: `Retail + Wholesale Milk Deliveries for ${selectedDate}`,
        filename: `daily-report-${selectedDate}`,
        summaryRows: [
          { label: 'Report Date', value: selectedDate },
          { label: 'Total Entries', value: rows.length },
          { label: 'Total Milk Volume (L)', value: `${totalLiters} L` },
          ...(isWorker ? [] : [{ label: 'Total Revenue (INR)', value: `Rs. ${totalAmt.toLocaleString('en-IN')}` }])
        ],
        columns: [
          { header: 'Channel', key: 'source' },
          { header: 'Customer / Plant', key: 'party' },
          { header: 'Shift', key: 'shift' },
          { header: 'Milk (L)', key: 'liters' },
          { header: 'Amount (INR)', key: 'amount' }
        ],
        rows
      };
    }

    if (reportKind === 'monthly') {
      const days = analytics.milkAnalytics.dailySeries.filter((d) => d.date.startsWith(selectedMonth));
      const totalLiters = round2(days.reduce((s, d) => s + d.totalSold, 0));
      const totalRev = round2(days.reduce((s, d) => s + d.totalRevenue, 0));
      const monthExp = round2(
        expenses.filter((e) => cleanDateStr(e.date).startsWith(selectedMonth)).reduce((s, e) => s + Number(e.amount || 0), 0)
      );

      return {
        title: `Monthly Business Report (${selectedMonth})`,
        subtitle: `Daily Milk Volume & Revenue Breakdown for ${selectedMonth}`,
        filename: `monthly-business-${selectedMonth}`,
        summaryRows: [
          { label: 'Month', value: selectedMonth },
          { label: 'Active Days', value: days.filter((d) => d.totalSold > 0).length },
          { label: 'Total Milk Sold (L)', value: `${totalLiters} L` },
          { label: 'Total Revenue (INR)', value: `Rs. ${totalRev.toLocaleString('en-IN')}` },
          { label: 'Logged Expenses (INR)', value: `Rs. ${monthExp.toLocaleString('en-IN')}` },
          { label: 'Net Operating Surplus (INR)', value: `Rs. ${round2(totalRev - monthExp).toLocaleString('en-IN')}` }
        ],
        columns: [
          { header: 'Date', key: 'date' },
          { header: 'Morning (L)', key: 'morningSold' },
          { header: 'Evening (L)', key: 'eveningSold' },
          { header: 'Total (L)', key: 'totalSold' },
          { header: 'Revenue (INR)', key: 'totalRevenue' }
        ],
        rows: days
      };
    }

    if (reportKind === 'animal') {
      const rows = analytics.animalAnalytics.enrichedAnimals.map((a) => ({
        tag: a.tagNo || '-',
        name: a.name || '-',
        type: a.type || '-',
        breed: a.breed || '-',
        status: a.status || 'milking',
        weight: a.weight || 0,
        dailyCapacity: a.dailyCapacity || 0,
        loggedLiters: a.totalLoggedLiters || 0
      }));
      return {
        title: 'Animal-Wise Herd & Yield Report',
        subtitle: `Total Animals: ${rows.length}`,
        filename: `animal-report-${getLocalIsoDate()}`,
        summaryRows: [
          { label: 'Total Animals', value: rows.length },
          { label: 'Active Milking', value: rows.filter((r) => r.status === 'milking').length },
          { label: 'Upcoming Calvings', value: analytics.animalAnalytics.upcomingCalvings.length }
        ],
        columns: [
          { header: 'Tag No', key: 'tag' },
          { header: 'Name', key: 'name' },
          { header: 'Type', key: 'type' },
          { header: 'Breed', key: 'breed' },
          { header: 'Status', key: 'status' },
          { header: 'Weight (kg)', key: 'weight' },
          { header: 'Capacity (L/d)', key: 'dailyCapacity' },
          { header: 'Logged Yield (L)', key: 'loggedLiters' }
        ],
        rows
      };
    }

    if (reportKind === 'customer') {
      const rows = analytics.customerAnalytics.customersList.map((c) => ({
        name: c.name,
        thisMonthLiters: c.thisMonthLiters,
        thisMonthBilled: c.thisMonthBilled,
        totalBilled: c.totalBilled,
        totalPaid: c.totalPaid,
        pendingDue: c.pendingDue,
        lastDelivery: c.lastDeliveryDate || '-'
      }));
      return {
        title: 'Customer-Wise Sales & Due Report',
        subtitle: `Total Pending Receivables: Rs. ${analytics.customerAnalytics.totalPendingAmount.toLocaleString('en-IN')}`,
        filename: `customer-report-${getLocalIsoDate()}`,
        summaryRows: [
          { label: 'Total Customers', value: rows.length },
          { label: 'Customers With Pending Dues', value: analytics.customerAnalytics.pendingCustomers.length },
          { label: 'Total Pending Amount', value: `Rs. ${analytics.customerAnalytics.totalPendingAmount.toLocaleString('en-IN')}` }
        ],
        columns: [
          { header: 'Customer Name', key: 'name' },
          { header: 'Month Liters', key: 'thisMonthLiters' },
          { header: 'Month Billed (INR)', key: 'thisMonthBilled' },
          { header: 'Total Billed (INR)', key: 'totalBilled' },
          { header: 'Total Paid (INR)', key: 'totalPaid' },
          { header: 'Pending Due (INR)', key: 'pendingDue' },
          { header: 'Last Supply', key: 'lastDelivery' }
        ],
        rows
      };
    }

    // income_expense
    const rows = analytics.plAnalytics.monthlySeries.map((m) => ({
      month: m.month,
      customerRevenue: m.customerRevenue,
      dairyRevenue: m.dairyRevenue,
      totalRevenue: m.totalRevenue,
      expenses: m.expenses,
      netProfit: m.netProfit
    }));
    return {
      title: 'Income & Expense Statement (All Months)',
      subtitle: 'Month-wise Retail, Dairy Plant, Logged Expenses and Net Profit',
      filename: `income-expense-report-${getLocalIsoDate()}`,
      summaryRows: [
        { label: 'All-Time Revenue', value: `Rs. ${analytics.plAnalytics.allTime.revenue.toLocaleString('en-IN')}` },
        { label: 'All-Time Logged Expenses', value: `Rs. ${analytics.plAnalytics.allTime.expenses.toLocaleString('en-IN')}` },
        { label: 'All-Time Net Surplus', value: `Rs. ${analytics.plAnalytics.allTime.netProfit.toLocaleString('en-IN')}` }
      ],
      columns: [
        { header: 'Month', key: 'month' },
        { header: 'Customer Sales (INR)', key: 'customerRevenue' },
        { header: 'Dairy Plant (INR)', key: 'dairyRevenue' },
        { header: 'Total Revenue (INR)', key: 'totalRevenue' },
        { header: 'Expenses (INR)', key: 'expenses' },
        { header: 'Net Profit (INR)', key: 'netProfit' }
      ],
      rows
    };
  }, [reportKind, selectedDate, selectedMonth, customerSales, dairySales, expenses, analytics, isWorker]);

  const cardBg = isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800';

  if (isWorker && reportOptions.find((o) => o.id === reportKind)?.restricted) {
    return (
      <div className={`p-8 rounded-2xl border text-center space-y-2 ${cardBg}`}>
        <Lock className="w-8 h-8 mx-auto text-rose-500" />
        <p className="text-xs">यह रिपोर्ट केवल Admin / Manager के लिए उपलब्ध है।</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Report Type Selector + Date/Month Controls + Export Buttons */}
      <div className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${cardBg}`}>
        <div className="flex flex-wrap gap-2">
          {reportOptions.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setReportKind(opt.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                reportKind === opt.id
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow'
                  : isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-500/20">
          <div className="flex flex-wrap items-center gap-3">
            {reportKind === 'daily' && (
              <div className="flex items-center gap-2 text-xs">
                <Calendar className="w-4 h-4 text-emerald-500" />
                <span className="font-bold">तारीख चुनें:</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className={`px-3 py-1.5 rounded-xl border font-bold text-xs ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>
            )}
            {reportKind === 'monthly' && (
              <div className="flex items-center gap-2 text-xs">
                <Calendar className="w-4 h-4 text-emerald-500" />
                <span className="font-bold">महीना चुनें:</span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className={`px-3 py-1.5 rounded-xl border font-bold text-xs ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>
            )}
            {reportKind !== 'daily' && reportKind !== 'monthly' && (
              <span className="text-xs font-bold opacity-75">{builtReport.subtitle}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() =>
                exportReportToPDF({
                  ...builtReport,
                  farmProfile
                })
              }
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
            >
              <FileDown className="w-4 h-4" />
              <span>PDF डाउनलोड करें</span>
            </button>

            <button
              onClick={() =>
                exportReportToExcel({
                  sheetName: reportKind,
                  ...builtReport
                })
              }
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel (.xlsx) डाउनलोड करें</span>
            </button>
          </div>
        </div>
      </div>

      {/* Summary Chips */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {builtReport.summaryRows.map((s) => (
          <div key={s.label} className={`p-3 rounded-xl border text-xs ${cardBg}`}>
            <span className="text-[10px] opacity-65 block">{s.label}</span>
            <strong className="text-sm font-black mt-0.5 block">{s.value}</strong>
          </div>
        ))}
      </div>

      {/* Report Table Preview */}
      <div className={`p-4 rounded-2xl border ${cardBg}`}>
        <h4 className="text-sm font-extrabold mb-3">{builtReport.title} — प्रीव्यू ({builtReport.rows.length} पंक्तियाँ)</h4>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-xs text-left min-w-[560px]">
            <thead className="sticky top-0 bg-slate-900 text-white">
              <tr>
                {builtReport.columns.map((c) => (
                  <th key={c.key} className="py-2 px-3 font-bold">{c.header}</th>
                ))}
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
              {builtReport.rows.slice(0, 150).map((row, idx) => (
                <tr key={idx} className="hover:bg-black/5 dark:hover:bg-white/5">
                  {builtReport.columns.map((c) => (
                    <td key={c.key} className="py-2 px-3">
                      {typeof row[c.key] === 'number' && c.header.includes('INR')
                        ? formatINR(row[c.key])
                        : String(row[c.key] ?? '-')}
                    </td>
                  ))}
                </tr>
              ))}
              {builtReport.rows.length === 0 && (
                <tr>
                  <td colSpan={builtReport.columns.length} className="py-8 text-center opacity-60">
                    चयनित अवधि के लिए कोई रिकॉर्ड उपलब्ध नहीं है।
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AIInsightBanner
        tool="report_generator"
        title="AI कार्यकारी रिपोर्ट सारांश (Executive Summary)"
        defaultPrompt={`Generate a concise Hindi + English executive summary for the report "${builtReport.title}". Key metrics: ${JSON.stringify(builtReport.summaryRows)}. Highlight strengths, risks, and action points.`}
        context={{ ...compactContext, activeReport: { title: builtReport.title, summary: builtReport.summaryRows } }}
        currentUser={currentUser}
        isDark={isDark}
      />
    </div>
  );
};
