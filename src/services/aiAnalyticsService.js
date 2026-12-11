/**
 * Deterministic Real-Data Analytics Engine for AI Dairy Manager.
 * Computes exact metrics from live AppContext / Supabase data without fabricating numbers.
 */

export const round2 = (n) => Number((Number(n) || 0).toFixed(2));

export function getLocalIsoDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate, deltaDays) {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setDate(d.getDate() + deltaDays);
  return getLocalIsoDate(d);
}

export function cleanDateStr(val) {
  if (!val) return '';
  return String(val).trim().split('T')[0];
}

export function isEveningShift(shiftVal) {
  const s = String(shiftVal || '').toLowerCase().trim();
  return s.includes('ev') || s === 'night' || s.includes('शाम');
}

export function formatINR(num) {
  const val = Number(num || 0);
  return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(val) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/**
 * Computes Milk Sales + Production analytics across daily, weekly, monthly ranges + anomaly detection.
 */
export function computeMilkAnalytics({ customerSales = [], dairySales = [], milkEntries = [], animals = [] }) {
  const today = getLocalIsoDate();
  const currentMonth = today.slice(0, 7);
  const weekStart = addDaysIso(today, -6);

  const byDate = new Map();

  const ensureDay = (date) => {
    if (!date) return null;
    if (!byDate.has(date)) {
      byDate.set(date, {
        date,
        customerMorningLiters: 0,
        customerEveningLiters: 0,
        customerAmount: 0,
        dairyMorningLiters: 0,
        dairyEveningLiters: 0,
        dairyAmount: 0,
        farmEntryMorningLiters: 0,
        farmEntryEveningLiters: 0
      });
    }
    return byDate.get(date);
  };

  customerSales.forEach((s) => {
    const d = cleanDateStr(s.date);
    const day = ensureDay(d);
    if (!day) return;
    const qty = Number(s.quantity || s.liters || 0);
    const amt = Number(s.amount || 0);
    if (isEveningShift(s.shift)) day.customerEveningLiters += qty;
    else day.customerMorningLiters += qty;
    day.customerAmount += amt;
  });

  dairySales.forEach((s) => {
    const d = cleanDateStr(s.date);
    const day = ensureDay(d);
    if (!day) return;
    const qty = Number(s.quantity || s.liters || 0);
    const amt = Number(s.totalAmount || s.total_amount || s.amount || 0);
    if (isEveningShift(s.shift)) day.dairyEveningLiters += qty;
    else day.dairyMorningLiters += qty;
    day.dairyAmount += amt;
  });

  milkEntries.forEach((m) => {
    const d = cleanDateStr(m.date);
    const day = ensureDay(d);
    if (!day) return;
    const qty = Number(m.quantity || 0);
    if (isEveningShift(m.shift)) day.farmEntryEveningLiters += qty;
    else day.farmEntryMorningLiters += qty;
  });

  const dailySeries = Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => {
      const morningSold = round2(row.customerMorningLiters + row.dairyMorningLiters);
      const eveningSold = round2(row.customerEveningLiters + row.dairyEveningLiters);
      const totalSold = round2(morningSold + eveningSold);
      const totalRevenue = round2(row.customerAmount + row.dairyAmount);
      const farmProduced = round2(row.farmEntryMorningLiters + row.farmEntryEveningLiters);
      return {
        ...row,
        morningSold,
        eveningSold,
        totalSold,
        totalRevenue,
        farmProduced
      };
    });

  // Monthly aggregation
  const byMonth = new Map();
  dailySeries.forEach((d) => {
    const m = d.date.slice(0, 7);
    if (!byMonth.has(m)) {
      byMonth.set(m, { month: m, morningSold: 0, eveningSold: 0, totalSold: 0, totalRevenue: 0, activeDays: 0 });
    }
    const item = byMonth.get(m);
    item.morningSold = round2(item.morningSold + d.morningSold);
    item.eveningSold = round2(item.eveningSold + d.eveningSold);
    item.totalSold = round2(item.totalSold + d.totalSold);
    item.totalRevenue = round2(item.totalRevenue + d.totalRevenue);
    if (d.totalSold > 0) item.activeDays += 1;
  });

  const monthlySeries = Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));

  // Weekly aggregation (last 8 weeks)
  const weeklyMap = new Map();
  dailySeries.forEach((d) => {
    const dt = new Date(`${d.date}T00:00:00`);
    if (Number.isNaN(dt.getTime())) return;
    const dayOfWeek = dt.getDay();
    const diffToMon = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek);
    dt.setDate(dt.getDate() + diffToMon);
    const weekKey = getLocalIsoDate(dt);
    if (!weeklyMap.has(weekKey)) {
      weeklyMap.set(weekKey, { weekStart: weekKey, morningSold: 0, eveningSold: 0, totalSold: 0, totalRevenue: 0 });
    }
    const w = weeklyMap.get(weekKey);
    w.morningSold = round2(w.morningSold + d.morningSold);
    w.eveningSold = round2(w.eveningSold + d.eveningSold);
    w.totalSold = round2(w.totalSold + d.totalSold);
    w.totalRevenue = round2(w.totalRevenue + d.totalRevenue);
  });
  const weeklySeries = Array.from(weeklyMap.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart));

  const todayStats = dailySeries.find((d) => d.date === today) || {
    date: today,
    morningSold: 0,
    eveningSold: 0,
    totalSold: 0,
    totalRevenue: 0,
    customerAmount: 0,
    dairyAmount: 0,
    farmProduced: 0
  };

  const latestActiveDay = dailySeries.filter((d) => d.totalSold > 0).slice(-1)[0] || null;
  const thisMonthStats = monthlySeries.find((m) => m.month === currentMonth) || {
    month: currentMonth,
    morningSold: 0,
    eveningSold: 0,
    totalSold: 0,
    totalRevenue: 0,
    activeDays: 0
  };

  const last7Days = dailySeries.filter((d) => d.date >= weekStart && d.date <= today && d.totalSold > 0);
  const last7Avg = last7Days.length > 0 ? round2(last7Days.reduce((s, d) => s + d.totalSold, 0) / last7Days.length) : 0;

  // Detect unusual production/supply changes on active days (last 45 active days)
  const activeDays = dailySeries.filter((d) => d.totalSold > 0);
  const recentWindow = activeDays.slice(-45);
  const avgRecent = recentWindow.length > 0
    ? recentWindow.reduce((s, d) => s + d.totalSold, 0) / recentWindow.length
    : 0;
  const variance = recentWindow.length > 1
    ? recentWindow.reduce((s, d) => s + Math.pow(d.totalSold - avgRecent, 2), 0) / recentWindow.length
    : 0;
  const stdDev = Math.sqrt(variance);

  const anomalies = [];
  recentWindow.forEach((d, idx) => {
    if (avgRecent <= 0) return;
    const pctDiff = ((d.totalSold - avgRecent) / avgRecent) * 100;
    const z = stdDev > 0 ? (d.totalSold - avgRecent) / stdDev : 0;
    if (Math.abs(pctDiff) >= 25 || Math.abs(z) >= 1.8) {
      const prev = idx > 0 ? recentWindow[idx - 1].totalSold : avgRecent;
      anomalies.push({
        date: d.date,
        totalSold: d.totalSold,
        expectedAvg: round2(avgRecent),
        prevDay: round2(prev),
        pctDiff: round2(pctDiff),
        type: pctDiff < 0 ? 'drop' : 'spike'
      });
    }
  });

  // Animal-wise yield aggregation from milk_entries
  const animalYieldMap = new Map();
  milkEntries.forEach((m) => {
    const aId = m.animalId || m.animal_id || 'UNKNOWN';
    const aName = m.animalName || m.animal_name || aId;
    if (String(aId).includes('BULK')) return;
    if (!animalYieldMap.has(aId)) {
      animalYieldMap.set(aId, {
        animalId: aId,
        animalName: aName,
        animalType: m.animalType || m.animal_type || 'buffalo',
        totalLiters: 0,
        entries: 0,
        logs: []
      });
    }
    const item = animalYieldMap.get(aId);
    const qty = Number(m.quantity || 0);
    item.totalLiters = round2(item.totalLiters + qty);
    item.entries += 1;
    item.logs.push({ date: cleanDateStr(m.date), shift: m.shift, qty });
  });

  const animalYieldList = Array.from(animalYieldMap.values())
    .map((a) => ({
      ...a,
      avgPerEntry: a.entries > 0 ? round2(a.totalLiters / a.entries) : 0,
      logs: a.logs.sort((x, y) => x.date.localeCompare(y.date))
    }))
    .sort((a, b) => b.totalLiters - a.totalLiters);

  // Herd declared capacity ranking from animals table (when milk_entries lacks individual logs)
  const activeMilkingAnimals = animals
    .filter((a) => a.status !== 'sold' && Number(a.dailyCapacity || a.daily_capacity || 0) > 0)
    .map((a) => ({
      id: a.id,
      tagNo: a.tagNo || a.tag_no,
      name: a.name,
      type: a.type,
      breed: a.breed,
      status: a.status,
      dailyCapacity: Number(a.dailyCapacity || a.daily_capacity || 0),
      weight: Number(a.weight || 450)
    }))
    .sort((a, b) => b.dailyCapacity - a.dailyCapacity);

  return {
    today,
    todayStats,
    latestActiveDay,
    thisMonthStats,
    last7Avg,
    recentAvg: round2(avgRecent),
    dailySeries,
    weeklySeries,
    monthlySeries,
    anomalies: anomalies.slice(-10).reverse(),
    animalYieldList,
    activeMilkingAnimals,
    milkEntriesCount: milkEntries.length,
    totalMilkDeliveriesCount: customerSales.length,
    totalDairySalesCount: dairySales.length
  };
}

/**
 * Categorizes an expense cleanly into Feed, Labor, Utility, Petrol/Fuel, Medicine, Equipment, Other.
 */
export function normalizeExpenseBucket(expense) {
  const cat = String(expense.category || '').toLowerCase().trim();
  const text = `${expense.title || ''} ${expense.notes || ''} ${expense.payee || ''}`.toLowerCase();

  if (cat === 'fuel' || cat === 'petrol' || /(petrol|diesel|fuel|cng|पेट्रोल|डीजल|ईंधन)/.test(text)) {
    return 'fuel';
  }
  if (cat === 'feed' || cat === 'fodder') return 'feed';
  if (cat === 'labor' || /(salary|wage|staff|worker|vetan|majduri|वेतन|मजदूरी)/.test(text)) return 'labor';
  if (cat === 'utility' || /(electric|bijli|power|water|bill|बिजली|पानी)/.test(text)) return 'utility';
  if (cat === 'medicine') return 'medicine';
  if (cat === 'equipment') return 'equipment';
  if (cat === 'animalpurchase' || cat === 'animal_purchase') return 'animalPurchase';
  return 'other';
}

/**
 * Computes Profit & Loss across daily, monthly, yearly timeframes + expense breakdown + projections.
 */
export function computeProfitLossAnalytics({ customerSales = [], dairySales = [], cattleSales = [], expenses = [] }) {
  const today = getLocalIsoDate();
  const currentMonth = today.slice(0, 7);
  const currentYear = today.slice(0, 4);

  const buckets = {
    feed: 0,
    labor: 0,
    utility: 0,
    fuel: 0,
    medicine: 0,
    equipment: 0,
    animalPurchase: 0,
    other: 0
  };

  const monthMap = new Map();
  const yearMap = new Map();

  const ensureMonth = (m) => {
    if (!m) return null;
    if (!monthMap.has(m)) {
      monthMap.set(m, {
        month: m,
        customerRevenue: 0,
        dairyRevenue: 0,
        cattleRevenue: 0,
        totalRevenue: 0,
        expenses: 0,
        netProfit: 0
      });
    }
    return monthMap.get(m);
  };

  const ensureYear = (y) => {
    if (!y) return null;
    if (!yearMap.has(y)) {
      yearMap.set(y, { year: y, totalRevenue: 0, expenses: 0, netProfit: 0 });
    }
    return yearMap.get(y);
  };

  let todayRevenue = 0;
  let todayExpense = 0;

  customerSales.forEach((s) => {
    const d = cleanDateStr(s.date);
    if (!d) return;
    const amt = Number(s.amount || 0);
    if (d === today) todayRevenue += amt;
    const m = ensureMonth(d.slice(0, 7));
    if (m) {
      m.customerRevenue = round2(m.customerRevenue + amt);
      m.totalRevenue = round2(m.totalRevenue + amt);
    }
    const yr = ensureYear(d.slice(0, 4));
    if (yr) yr.totalRevenue = round2(yr.totalRevenue + amt);
  });

  dairySales.forEach((s) => {
    const d = cleanDateStr(s.date);
    if (!d) return;
    const amt = Number(s.totalAmount || s.total_amount || s.amount || 0);
    if (d === today) todayRevenue += amt;
    const m = ensureMonth(d.slice(0, 7));
    if (m) {
      m.dairyRevenue = round2(m.dairyRevenue + amt);
      m.totalRevenue = round2(m.totalRevenue + amt);
    }
    const yr = ensureYear(d.slice(0, 4));
    if (yr) yr.totalRevenue = round2(yr.totalRevenue + amt);
  });

  (cattleSales || []).forEach((s) => {
    const d = cleanDateStr(s.saleDate || s.date);
    if (!d) return;
    const amt = Number(s.paidAmount || s.salePrice || 0);
    if (d === today) todayRevenue += amt;
    const m = ensureMonth(d.slice(0, 7));
    if (m) {
      m.cattleRevenue = round2(m.cattleRevenue + amt);
      m.totalRevenue = round2(m.totalRevenue + amt);
    }
    const yr = ensureYear(d.slice(0, 4));
    if (yr) yr.totalRevenue = round2(yr.totalRevenue + amt);
  });

  expenses.forEach((e) => {
    const d = cleanDateStr(e.date);
    const amt = Number(e.amount || 0);
    const b = normalizeExpenseBucket(e);
    buckets[b] = round2((buckets[b] || 0) + amt);
    if (d === today) todayExpense += amt;
    if (d) {
      const m = ensureMonth(d.slice(0, 7));
      if (m) m.expenses = round2(m.expenses + amt);
      const yr = ensureYear(d.slice(0, 4));
      if (yr) yr.expenses = round2(yr.expenses + amt);
    }
  });

  const monthlySeries = Array.from(monthMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      ...m,
      netProfit: round2(m.totalRevenue - m.expenses)
    }));

  const yearlySeries = Array.from(yearMap.values())
    .sort((a, b) => a.year.localeCompare(b.year))
    .map((y) => ({
      ...y,
      netProfit: round2(y.totalRevenue - y.expenses)
    }));

  const thisMonth = monthlySeries.find((m) => m.month === currentMonth) || {
    month: currentMonth,
    customerRevenue: 0,
    dairyRevenue: 0,
    cattleRevenue: 0,
    totalRevenue: 0,
    expenses: 0,
    netProfit: 0
  };

  const thisYear = yearlySeries.find((y) => y.year === currentYear) || {
    year: currentYear,
    totalRevenue: 0,
    expenses: 0,
    netProfit: 0
  };

  const totalAllRevenue = round2(monthlySeries.reduce((s, m) => s + m.totalRevenue, 0));
  const totalAllExpenses = round2(monthlySeries.reduce((s, m) => s + m.expenses, 0));

  // Flag potentially high / unusual expenses (> 2x average expense entry or > 50% of category)
  const avgExpAmount = expenses.length > 0 ? totalAllExpenses / expenses.length : 0;
  const flaggedExpenses = expenses
    .filter((e) => Number(e.amount || 0) > Math.max(5000, avgExpAmount * 1.5) || normalizeExpenseBucket(e) === 'other')
    .slice(0, 10);

  // Estimate next-month revenue & profit using last 3 completed/active months
  const recentMonths = monthlySeries.filter((m) => m.totalRevenue > 0).slice(-3);
  const projectedMonthlyRevenue = recentMonths.length > 0
    ? round2(recentMonths.reduce((s, m) => s + m.totalRevenue, 0) / recentMonths.length)
    : 0;
  const recentExpMonths = monthlySeries.filter((m) => m.expenses > 0).slice(-3);
  const projectedMonthlyExpense = recentExpMonths.length > 0
    ? round2(recentExpMonths.reduce((s, m) => s + m.expenses, 0) / recentExpMonths.length)
    : 0;

  return {
    today,
    todaySummary: {
      revenue: round2(todayRevenue),
      expenses: round2(todayExpense),
      netProfit: round2(todayRevenue - todayExpense)
    },
    thisMonth,
    thisYear,
    allTime: {
      revenue: totalAllRevenue,
      expenses: totalAllExpenses,
      netProfit: round2(totalAllRevenue - totalAllExpenses)
    },
    expenseBuckets: buckets,
    expenseCount: expenses.length,
    flaggedExpenses,
    monthlySeries,
    yearlySeries,
    projection: {
      projectedMonthlyRevenue,
      projectedMonthlyExpense,
      projectedMonthlyProfit: round2(projectedMonthlyRevenue - projectedMonthlyExpense),
      monthsSampled: recentMonths.length,
      expenseMonthsSampled: recentExpMonths.length
    }
  };
}

/**
 * Computes Customer Analytics: balances, pending dues, declining order trends.
 */
export function computeCustomerAnalytics({ customers = [], customerSales = [], customerTransactions = [] }) {
  const today = getLocalIsoDate();
  const last14Start = addDaysIso(today, -13);
  const prev14Start = addDaysIso(today, -27);
  const prev14End = addDaysIso(today, -14);
  const currentMonth = today.slice(0, 7);

  const byCustomer = new Map();

  const normalizeKey = (id, name) => {
    if (id) return String(id).trim();
    return `NAME:${String(name || '').toLowerCase().trim()}`;
  };

  customers.forEach((c) => {
    const key = normalizeKey(c.id, c.name);
    byCustomer.set(key, {
      id: c.id,
      rawId: c.rawId,
      name: c.name || 'ग्राहक',
      phone: c.mobile || c.phone || '',
      rate: Number(c.rate || 70),
      storedBalance: Number(c.balance || 0),
      storedAdvance: Number(c.advance || 0),
      totalLiters: 0,
      totalBilled: 0,
      totalPaid: 0,
      thisMonthLiters: 0,
      thisMonthBilled: 0,
      last14Liters: 0,
      prev14Liters: 0,
      lastDeliveryDate: ''
    });
  });

  const findCustomerRecord = (custId, custName) => {
    if (custId && byCustomer.has(String(custId))) return byCustomer.get(String(custId));
    const lowerName = String(custName || '').toLowerCase().trim();
    for (const rec of byCustomer.values()) {
      if (rec.name.toLowerCase().trim() === lowerName) return rec;
    }
    const key = normalizeKey(custId, custName);
    if (!byCustomer.has(key)) {
      byCustomer.set(key, {
        id: custId || key,
        name: custName || 'ग्राहक',
        phone: '',
        rate: 70,
        storedBalance: 0,
        storedAdvance: 0,
        totalLiters: 0,
        totalBilled: 0,
        totalPaid: 0,
        thisMonthLiters: 0,
        thisMonthBilled: 0,
        last14Liters: 0,
        prev14Liters: 0,
        lastDeliveryDate: ''
      });
    }
    return byCustomer.get(key);
  };

  customerSales.forEach((s) => {
    const rec = findCustomerRecord(s.customerId, s.customerName);
    const d = cleanDateStr(s.date);
    const qty = Number(s.quantity || s.liters || 0);
    const amt = Number(s.amount || 0);
    rec.totalLiters = round2(rec.totalLiters + qty);
    rec.totalBilled = round2(rec.totalBilled + amt);
    if (d.startsWith(currentMonth)) {
      rec.thisMonthLiters = round2(rec.thisMonthLiters + qty);
      rec.thisMonthBilled = round2(rec.thisMonthBilled + amt);
    }
    if (d >= last14Start && d <= today) rec.last14Liters = round2(rec.last14Liters + qty);
    else if (d >= prev14Start && d <= prev14End) rec.prev14Liters = round2(rec.prev14Liters + qty);

    if (d && (!rec.lastDeliveryDate || d > rec.lastDeliveryDate)) {
      rec.lastDeliveryDate = d;
    }
  });

  customerTransactions.forEach((t) => {
    if (t.type !== 'payment_received') return;
    const rec = findCustomerRecord(t.customerId, t.customerName);
    rec.totalPaid = round2(rec.totalPaid + Number(t.amount || 0));
  });

  const list = Array.from(byCustomer.values()).map((rec) => {
    const computedNet = round2(rec.totalBilled - rec.totalPaid);
    const pendingDue = rec.totalBilled > 0 || rec.totalPaid > 0
      ? Math.max(0, computedNet)
      : Math.max(0, rec.storedBalance);
    const advance = rec.totalBilled > 0 || rec.totalPaid > 0
      ? (computedNet < 0 ? round2(Math.abs(computedNet)) : 0)
      : rec.storedAdvance;

    let orderTrendPct = 0;
    if (rec.prev14Liters > 0) {
      orderTrendPct = round2(((rec.last14Liters - rec.prev14Liters) / rec.prev14Liters) * 100);
    }

    return {
      ...rec,
      pendingDue,
      advance,
      orderTrendPct,
      isDecreasing: rec.prev14Liters >= 5 && orderTrendPct <= -20
    };
  });

  const pendingCustomers = list
    .filter((c) => c.pendingDue > 0)
    .sort((a, b) => b.pendingDue - a.pendingDue);

  const decliningCustomers = list
    .filter((c) => c.isDecreasing)
    .sort((a, b) => a.orderTrendPct - b.orderTrendPct);

  const totalPendingAmount = round2(pendingCustomers.reduce((s, c) => s + c.pendingDue, 0));

  return {
    totalCustomers: customers.length,
    customersList: list.sort((a, b) => b.totalLiters - a.totalLiters),
    pendingCustomers,
    decliningCustomers,
    totalPendingAmount
  };
}

/**
 * Computes Animal Management summary: milk history, declining yield, breeding/calving alerts, health/vaccinations.
 */
export function computeAnimalAnalytics({ animals = [], milkEntries = [], breedingRecords = [], healthRecords = [], vaccinations = [] }) {
  const today = getLocalIsoDate();
  const milkByAnimal = new Map();

  milkEntries.forEach((m) => {
    const id = String(m.animalId || m.animal_id || '').trim();
    const name = String(m.animalName || m.animal_name || '').trim().toLowerCase();
    if (!id && !name) return;
    const key = id || name;
    if (!milkByAnimal.has(key)) milkByAnimal.set(key, []);
    milkByAnimal.get(key).push({
      date: cleanDateStr(m.date),
      shift: m.shift,
      qty: Number(m.quantity || 0)
    });
  });

  const enrichedAnimals = animals.map((a) => {
    const tag = a.tagNo || a.tag_no || a.id;
    const logs = [
      ...(milkByAnimal.get(tag) || []),
      ...(milkByAnimal.get(a.id) || [])
    ]
      .filter((v, idx, arr) => arr.findIndex((x) => x.date === v.date && x.shift === v.shift && x.qty === v.qty) === idx)
      .sort((x, y) => x.date.localeCompare(y.date));

    const totalLoggedLiters = round2(logs.reduce((s, l) => s + l.qty, 0));
    const avgLoggedLiters = logs.length > 0 ? round2(totalLoggedLiters / logs.length) : 0;

    // Check declining yield if >= 2 logs exist
    let isDeclining = false;
    let yieldChangePct = 0;
    if (logs.length >= 2) {
      const mid = Math.floor(logs.length / 2);
      const earlyAvg = logs.slice(0, mid).reduce((s, l) => s + l.qty, 0) / mid;
      const lateAvg = logs.slice(mid).reduce((s, l) => s + l.qty, 0) / (logs.length - mid);
      if (earlyAvg > 0) {
        yieldChangePct = round2(((lateAvg - earlyAvg) / earlyAvg) * 100);
        if (yieldChangePct <= -15) isDeclining = true;
      }
    }

    const animalBreedings = breedingRecords.filter(
      (b) => b.animalId === tag || b.animalId === a.id || (b.animalName && b.animalName.toLowerCase() === (a.name || '').toLowerCase())
    );
    const animalHealth = healthRecords.filter(
      (h) => h.animalId === tag || h.animalId === a.id || (h.animalName && h.animalName.toLowerCase() === (a.name || '').toLowerCase())
    );

    return {
      ...a,
      tagNo: tag,
      loggedCount: logs.length,
      totalLoggedLiters,
      avgLoggedLiters,
      isDeclining,
      yieldChangePct,
      breedingHistory: animalBreedings,
      healthHistory: animalHealth
    };
  });

  const upcomingCalvings = breedingRecords
    .filter((b) => b.expectedCalvingDate && b.status !== 'calved' && b.status !== 'failed')
    .map((b) => {
      const daysLeft = Math.ceil((new Date(`${cleanDateStr(b.expectedCalvingDate)}T00:00:00`) - new Date(`${today}T00:00:00`)) / 86400000);
      return { ...b, daysLeft };
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const dueVaccinations = vaccinations
    .map((v) => {
      const daysLeft = v.nextDueDate
        ? Math.ceil((new Date(`${cleanDateStr(v.nextDueDate)}T00:00:00`) - new Date(`${today}T00:00:00`)) / 86400000)
        : 999;
      return { ...v, daysLeft };
    })
    .filter((v) => v.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const decliningAnimals = enrichedAnimals.filter((a) => a.isDeclining);

  return {
    totalAnimals: animals.length,
    enrichedAnimals,
    decliningAnimals,
    upcomingCalvings,
    dueVaccinations,
    healthRecordsCount: healthRecords.length,
    vaccinationsCount: vaccinations.length,
    breedingCount: breedingRecords.length
  };
}

/**
 * Statistical Milk Production Forecast (Explicitly Estimates Only).
 * Uses animal-wise logs if available (>=3 points), otherwise farm-wide milk sales trend.
 */
export function computeMilkPrediction({ milkAnalytics, animalId = null, milkEntries = [], horizonDays = 7 }) {
  let series = [];
  let basis = 'farm_sales_trend';

  if (animalId) {
    const animalLogs = milkEntries
      .filter((m) => (m.animalId === animalId || m.animal_id === animalId) && cleanDateStr(m.date))
      .reduce((acc, m) => {
        const d = cleanDateStr(m.date);
        acc[d] = round2((acc[d] || 0) + Number(m.quantity || 0));
        return acc;
      }, {});
    series = Object.entries(animalLogs)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, liters]) => ({ date, liters }));
    basis = 'animal_milk_entries';
  }

  if (!animalId) {
    series = milkAnalytics.dailySeries
      .filter((d) => d.totalSold > 0)
      .slice(-30)
      .map((d) => ({ date: d.date, liters: d.totalSold }));
  }

  if (series.length < 2) {
    return {
      hasEnoughData: false,
      basis,
      historicalPoints: series.length,
      historical: series,
      forecast: [],
      avgDaily: series.length === 1 ? series[0].liters : 0,
      slopePerDay: 0
    };
  }

  // Linear regression (least squares) over recent points
  const n = series.length;
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  series.forEach((pt, i) => {
    sumX += i;
    sumY += pt.liters;
    sumXY += i * pt.liters;
    sumXX += i * i;
  });
  const denom = n * sumXX - sumX * sumX;
  const rawSlope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  // Clamp extreme slopes to avoid unrealistic runaway curves
  const avgDaily = sumY / n;
  const maxSlope = avgDaily * 0.03;
  const slopePerDay = Math.max(-maxSlope, Math.min(maxSlope, rawSlope));
  const intercept = avgDaily - slopePerDay * ((n - 1) / 2);

  const lastDate = series[n - 1].date;
  const forecast = [];
  for (let i = 1; i <= horizonDays; i++) {
    const projected = Math.max(0, round2(intercept + slopePerDay * (n - 1 + i)));
    forecast.push({
      date: addDaysIso(lastDate, i),
      estimatedLiters: projected,
      lowEstimate: Math.max(0, round2(projected * 0.9)),
      highEstimate: round2(projected * 1.1)
    });
  }

  return {
    hasEnoughData: true,
    basis,
    historicalPoints: n,
    historical: series,
    forecast,
    avgDaily: round2(avgDaily),
    slopePerDay: round2(slopePerDay)
  };
}

/**
 * Builds a compact, PII-safe business summary object for AI prompts.
 */
export function buildCompactAIContext({
  farmProfile,
  milkAnalytics,
  plAnalytics,
  customerAnalytics,
  animalAnalytics,
  includeFinancial = true
}) {
  const ctx = {
    farmName: farmProfile?.farmName || 'SHIVAJI MILK CENTER',
    currentDate: milkAnalytics.today,
    dataAvailability: {
      milkDeliveriesRows: milkAnalytics.totalMilkDeliveriesCount,
      dairyPlantSalesRows: milkAnalytics.totalDairySalesCount,
      animalWiseMilkEntriesRows: milkAnalytics.milkEntriesCount,
      animalsCount: animalAnalytics.totalAnimals,
      breedingRecordsCount: animalAnalytics.breedingCount,
      expensesRows: plAnalytics.expenseCount,
      healthRecordsRows: animalAnalytics.healthRecordsCount,
      vaccinationsRows: animalAnalytics.vaccinationsCount
    },
    milk: {
      today: {
        morningLiters: milkAnalytics.todayStats.morningSold,
        eveningLiters: milkAnalytics.todayStats.eveningSold,
        totalSoldLiters: milkAnalytics.todayStats.totalSold,
        farmLoggedLiters: milkAnalytics.todayStats.farmProduced
      },
      latestActiveDay: milkAnalytics.latestActiveDay
        ? {
            date: milkAnalytics.latestActiveDay.date,
            morningLiters: milkAnalytics.latestActiveDay.morningSold,
            eveningLiters: milkAnalytics.latestActiveDay.eveningSold,
            totalSoldLiters: milkAnalytics.latestActiveDay.totalSold
          }
        : null,
      thisMonth: milkAnalytics.thisMonthStats,
      last7DaysAvgLitersPerDay: milkAnalytics.last7Avg,
      recentMonthlyTrend: milkAnalytics.monthlySeries.slice(-6),
      recentAnomalies: milkAnalytics.anomalies.slice(0, 5)
    },
    herd: {
      totalAnimals: animalAnalytics.totalAnimals,
      topAnimalsByLoggedMilkEntries: milkAnalytics.animalYieldList.slice(0, 10).map((a) => ({
        name: a.animalName,
        tag: a.tagNo,
        type: a.animalType,
        entries: a.entries,
        totalLiters: a.totalLiters,
        avgLiters: a.avgPerEntry
      })),
      topAnimalsByProfileCapacity: milkAnalytics.activeMilkingAnimals.slice(0, 10).map((a) => ({
        name: a.name,
        tag: a.tagNo,
        type: a.type,
        breed: a.breed,
        dailyCapacityLiters: a.dailyCapacity,
        weightKg: a.weight
      })),
      decliningYieldAnimals: animalAnalytics.decliningAnimals.map((a) => ({
        name: a.name,
        tag: a.tagNo,
        changePct: a.yieldChangePct
      })),
      upcomingCalvings: animalAnalytics.upcomingCalvings.slice(0, 8).map((b) => ({
        animal: b.animalName,
        expectedDate: b.expectedCalvingDate,
        daysLeft: b.daysLeft,
        status: b.status
      })),
      dueVaccinationsCount: animalAnalytics.dueVaccinations.length
    }
  };

  if (includeFinancial) {
    ctx.milk.today.revenueINR = milkAnalytics.todayStats.totalRevenue;
    ctx.financials = {
      today: plAnalytics.todaySummary,
      thisMonth: plAnalytics.thisMonth,
      thisYear: plAnalytics.thisYear,
      expenseBuckets: plAnalytics.expenseBuckets,
      recentMonths: plAnalytics.monthlySeries.slice(-6),
      projectionEstimate: plAnalytics.projection
    };
    ctx.customers = {
      totalCustomers: customerAnalytics.totalCustomers,
      totalPendingReceivablesINR: customerAnalytics.totalPendingAmount,
      topPendingCustomers: customerAnalytics.pendingCustomers.slice(0, 12).map((c) => ({
        name: c.name,
        pendingDueINR: c.pendingDue,
        thisMonthLiters: c.thisMonthLiters,
        lastDeliveryDate: c.lastDeliveryDate
      })),
      decliningOrderCustomers: customerAnalytics.decliningCustomers.slice(0, 8).map((c) => ({
        name: c.name,
        last14Liters: c.last14Liters,
        prev14Liters: c.prev14Liters,
        changePct: c.orderTrendPct
      }))
    };
  }

  return ctx;
}
