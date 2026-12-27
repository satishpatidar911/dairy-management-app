import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { dbService, parseBreedingRow, parseLactationRow, parseMilkEntryRow } from '../services/dbService';
import {
  normalizeBreedingRecord,
  enrichBreedingRecords,
  buildAnimalAiSummaries,
  PD_REMINDER_DAYS,
  PD_OVERDUE_DAYS
} from '../utils/aiHistoryUtils.js';
import {
  normalizeLactationRecord,
  findActiveLactationForAnimal,
  findDuplicateMilkEntry,
  getNextLactationNumber,
  calculateDaysInMilk,
  addDaysToDate,
  getDefaultDryDays,
  getTodayIso,
  toIsoDate
} from '../utils/lactationUtils.js';
import { supabase } from '../utils/supabase.js';
import { idbStorage } from '../utils/idbStorage.js';

const AppContext = createContext();

// Safe localStorage helper that never crashes the app on QuotaExceededError
const safeSetItem = (key, val) => {
  try {
    localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
  } catch (e) {
    // Quota exceeded: gracefully ignore or clear old transient items
    try {
      localStorage.removeItem('dairy_synced_row_keys');
      localStorage.removeItem('dairy_customer_sales');
      localStorage.removeItem('dairy_transactions');
    } catch {}
  }
};

const safeGetItem = (key, fallback = null) => {
  try {
    const item = localStorage.getItem(key);
    return item !== null ? JSON.parse(item) : fallback;
  } catch (e) {
    return fallback;
  }
};

export const AppProvider = ({ children }) => {
  // Theme Mode: 'dark' (Default) | 'light'
  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('dairy_app_theme');
      if (saved) return saved;
      return 'dark'; // Default to Dark Theme
    }
    return 'dark';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      if (theme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      try {
        localStorage.setItem('dairy_app_theme', theme);
      } catch (e) {}
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Animals
  const [animals, setAnimals] = useState(() => safeGetItem('dairy_animals', []));

  // Helper to normalize milk rates while preserving exact amounts from Sheets/Supabase
  const healCustomerSale = (s) => {
    if (!s) return s;
    const r = Number(s.rate);
    const q = Number(s.quantity || s.liters || 0);
    const amt = (s.amount !== undefined && s.amount !== null && !isNaN(Number(s.amount)) && Number(s.amount) > 0)
      ? Number(s.amount)
      : Number((q * (r || 70)).toFixed(2));
    if (!r || isNaN(r)) {
      return { ...s, rate: 70, amount: amt };
    }
    return { ...s, amount: amt };
  };

  const healCustomerTransaction = (t) => {
    if (!t) return t;
    if (t.type === 'milk_supply') {
      const r = Number(t.rate);
      const l = Number(t.liters || 0);
      const amt = (t.amount !== undefined && t.amount !== null && !isNaN(Number(t.amount)) && Number(t.amount) > 0)
        ? Number(t.amount)
        : Number((l * (r || 70)).toFixed(2));
      if (!r || isNaN(r)) {
        return {
          ...t,
          rate: 70,
          amount: amt,
          note: t.note ? t.note.replace('@ ₹60', '@ ₹70').replace('@ ₹60/L', '@ ₹70/L') : t.note
        };
      }
      return { ...t, amount: amt };
    }
    return t;
  };

  // Customers
  const [customers, setCustomers] = useState(() => {
    const list = safeGetItem('dairy_customers', []);
    return list.map(c => (!c.rate || Number(c.rate) === 60) ? { ...c, rate: 70 } : c);
  });

  // Customer Transactions / Ledger
  const [customerTransactions, setCustomerTransactions] = useState(() => {
    const list = safeGetItem('dairy_transactions', []);
    return list.map(healCustomerTransaction);
  });

  // Milk Production Entries
  const [milkEntries, setMilkEntries] = useState(() => safeGetItem('dairy_milk_entries', []));

  // 🥛 1. Customer Sales (from Google Sheets / Direct)
  const [customerSales, setCustomerSales] = useState(() => {
    const list = safeGetItem('dairy_customer_sales', []);
    const healed = list.map(healCustomerSale);
    const unique = [];
    const seen = new Set();
    healed.forEach(s => {
      const name = (s.customerName || '').toLowerCase().trim();
      const fp = `${name}_${s.date}_${(s.shift || 'morning').toLowerCase()}`;
      if (!seen.has(fp)) {
        seen.add(fp);
        unique.push(s);
      }
    });
    return unique;
  });

  // 🏭 2. Dairy Sales (Wholesale / Plant Sales with FAT & SNF)
  const [dairySales, setDairySales] = useState(() => {
    const list = safeGetItem('dairy_plant_sales', []);
    return list.map(s => {
      const fat = Number(s.fat) || 0;
      const rate = Number(s.rate) || 0;
      const isBuf = s.milkType !== 'cow';
      const fatRate = isBuf ? 9.40 : 8.50;

      // Automatically fix any sales affected by the 10.52 distortion (67.35, 66.05, etc.)
      if (
        (s.pricingMode === 'fat_only' || !s.snf || s.snf === 9) &&
        (rate === 67.35 || rate === 66.05 || (fat > 0 && Math.abs((rate / fat) - 10.52) < 0.25))
      ) {
        const correctRate = Number((fat * fatRate).toFixed(2));
        const correctAmount = Math.round((Number(s.quantity) || 0) * correctRate);
        return {
          ...s,
          pricingMode: 'fat_only',
          snf: null,
          appliedFatRate: fatRate,
          rate: correctRate,
          totalAmount: correctAmount
        };
      }
      if ((s.pricingMode === 'fat_only' || (!s.pricingMode && s.fat && Math.abs(s.rate - s.fat * 9.4) < 0.1)) && s.snf === 9) {
        return { ...s, snf: null, pricingMode: 'fat_only' };
      }
      return s;
    });
  });

  // 🏢 2.1 Dairy Centers / Plants List (Saved Dairy Names)
  const [dairyCenters, setDairyCenters] = useState(() => {
    const LEGACY_DEFAULT_NAMES = new Set([
      'Amul Chilling Center (अमूल संकलन केंद्र)',
      'Saras Dairy Plant (सरस डेयरी)',
      'Mother Dairy (मदर डेयरी)'
    ]);
    const DEFAULT_CENTERS = [
      { id: 'DC-001', name: 'HARIHAR DAIRY' },
      { id: 'DC-002', name: 'JOSHI DAIRY' }
    ];
    const saved = localStorage.getItem('dairy_centers_list');
    if (saved !== null) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (localStorage.getItem('dairy_centers_cleaned_v1') !== '1') {
            const cleaned = parsed.filter(d => d?.name && !LEGACY_DEFAULT_NAMES.has(d.name.trim()));
            localStorage.setItem('dairy_centers_cleaned_v1', '1');
            if (cleaned.length > 0) {
              return cleaned;
            }
            return DEFAULT_CENTERS;
          }
          return parsed;
        }
      } catch (e) {}
    }
    localStorage.setItem('dairy_centers_cleaned_v1', '1');
    return DEFAULT_CENTERS;
  });

  // ⭐ 3. Rate Master Config (Only FAT & FAT+SNF Pricing Matrix)
  const [rateMasterConfig, setRateMasterConfig] = useState(() => {
    const saved = localStorage.getItem('dairy_rate_master');
    if (saved !== null) {
      try {
        const parsed = JSON.parse(saved);
        return {
          pricingMode: parsed.pricingMode || 'fat_only',
          buffaloFatRate: parsed.buffaloFatRate || 9.33, // e.g. ₹9.33/fat (6.5 fat = ₹60.65)
          cowFatRate: parsed.cowFatRate || 8.50,         // e.g. ₹8.50/fat (4.0 fat = ₹34.00)
          cowBaseFat: parsed.cowBaseFat || 3.5,
          cowBaseSnf: parsed.cowBaseSnf || 8.5,
          cowBaseRate: parsed.cowBaseRate || 38.0,
          cowFatDiff: parsed.cowFatDiff || 0.40,
          cowSnfDiff: parsed.cowSnfDiff || 0.25,
          buffaloBaseFat: parsed.buffaloBaseFat || 6.5,
          buffaloBaseSnf: parsed.buffaloBaseSnf || 9.0,
          buffaloBaseRate: parsed.buffaloBaseRate || 68.0,
          buffaloFatDiff: parsed.buffaloFatDiff || 0.65,
          buffaloSnfDiff: parsed.buffaloSnfDiff || 0.35,
          ...parsed
        };
      } catch (e) {
        // fallback
      }
    }
    return {
      pricingMode: 'fat_only',
      buffaloFatRate: 9.33,
      cowFatRate: 8.50,
      cowBaseFat: 3.5,
      cowBaseSnf: 8.5,
      cowBaseRate: 38.0,
      cowFatDiff: 0.40, // per 0.1 FAT
      cowSnfDiff: 0.25, // per 0.1 SNF
      buffaloBaseFat: 6.5,
      buffaloBaseSnf: 9.0,
      buffaloBaseRate: 68.0,
      buffaloFatDiff: 0.65, // per 0.1 FAT
      buffaloSnfDiff: 0.35  // per 0.1 SNF
    };
  });

  // Expenses
  const [expenses, setExpenses] = useState(() => {
    const saved = localStorage.getItem('dairy_expenses');
    return saved !== null ? JSON.parse(saved) : [];
  });

  // Feed Stock
  const [feedStock, setFeedStock] = useState(() => {
    const saved = localStorage.getItem('dairy_feed_stock');
    if (saved !== null) return JSON.parse(saved);
    return [
      { id: "FEED-001", name: "Green Fodder (हरा चारा)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 2.5, minThreshold: 100 },
      { id: "FEED-002", name: "Dry Straw / Toori (सूखा भूसा)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 9.0, minThreshold: 200 },
      { id: "FEED-003", name: "Mustard Oil Cake (सरसों खल)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 37.0, minThreshold: 50 },
      { id: "FEED-004", name: "Wheat Bran / Choker (गेहूं का चोकर)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 24.0, minThreshold: 50 },
      { id: "FEED-005", name: "Compound Balanced Feed (संतुलित पशुआहार)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 28.0, minThreshold: 50 },
      { id: "FEED-006", name: "Mineral Mixture (मिनरल मिक्सचर)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 120.0, minThreshold: 5 }
    ];
  });

  // Health Records
  const [healthRecords, setHealthRecords] = useState(() => {
    const saved = localStorage.getItem('dairy_health_records');
    return saved !== null ? JSON.parse(saved) : [];
  });

  // Vaccinations
  const [vaccinations, setVaccinations] = useState(() => {
    const saved = localStorage.getItem('dairy_vaccinations');
    return saved !== null ? JSON.parse(saved) : [];
  });

  // Breeding Records
  const [breedingRecords, setBreedingRecords] = useState(() => {
    const saved = localStorage.getItem('dairy_breeding_records');
    if (saved === null) return [];
    try {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed.map(normalizeBreedingRecord).filter(Boolean) : [];
    } catch {
      return [];
    }
  });

  // Cattle Sales (पशु बिक्री रिकॉर्ड्स)
  const [cattleSales, setCattleSales] = useState(() => {
    const saved = localStorage.getItem('dairy_cattle_sales');
    return saved !== null ? JSON.parse(saved) : [];
  });

  // Lactation Records (ब्यांत एवं दुग्ध काल रिकॉर्ड्स)
  const [lactationRecords, setLactationRecords] = useState(() => {
    const saved = safeGetItem('dairy_lactation_records', []);
    return Array.isArray(saved) ? saved.map(normalizeLactationRecord).filter(Boolean) : [];
  });
  const [pendingLactationSyncCount, setPendingLactationSyncCount] = useState(() => {
    try { return dbService.getPendingLactationSyncCount(); } catch { return 0; }
  });

  const DEFAULT_GOOGLE_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1-YeMwL36BtMSzMvlbJs8xm3CHWpsm7SsFfRQPlK6-8E/export?format=csv&gid=787113179';

  // 🌐 4. Google Form & Google Sheets Configuration (Manual Sync only, Supabase is Primary DB)
  const [googleSheetsConfig, setGoogleSheetsConfig] = useState(() => {
    const saved = localStorage.getItem('dairy_google_sheets_config');
    if (saved !== null) {
      try {
        const parsed = JSON.parse(saved);
        if (!parsed.sheetUrl) parsed.sheetUrl = DEFAULT_GOOGLE_SHEET_URL;
        parsed.autoSyncEnabled = false; // Supabase is primary source of truth
        return parsed;
      } catch (e) {}
    }
    return {
      sheetUrl: DEFAULT_GOOGLE_SHEET_URL,
      autoSyncEnabled: false,
      syncInterval: 15,
      lastSyncTime: null,
      lastSyncStatus: 'idle',
      lastSyncMessage: '',
      lastSyncCount: 0
    };
  });

  const [syncToast, setSyncToast] = useState(null);
  const syncToastTimerRef = useRef(null);

  const showSyncNotification = useCallback((toastData) => {
    if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
    setSyncToast(toastData);
    syncToastTimerRef.current = setTimeout(() => {
      setSyncToast(null);
    }, 6000);
  }, []);

  const fetchAndSyncGoogleSheetRef = useRef(null);

  // Fingerprint list of synced rows to prevent duplicate billing
  const [syncedRowKeys, setSyncedRowKeys] = useState(() => {
    const saved = localStorage.getItem('dairy_synced_row_keys');
    return saved !== null ? JSON.parse(saved) : [];
  });

  // Initial Mount: Load data strictly from Database
  const [isDbLoaded, setIsDbLoaded] = useState(false);
  const isDirtyRef = useRef(false);
  const isInitialLoadRef = useRef(true);
  const lastLoadTimeRef = useRef(0);

  const customerSalesRef = useRef(customerSales);
  customerSalesRef.current = customerSales;
  const customerTransactionsRef = useRef(customerTransactions);
  customerTransactionsRef.current = customerTransactions;
  const customersRef = useRef(customers);
  customersRef.current = customers;
  const animalsRef = useRef(animals);
  animalsRef.current = animals;
  const cattleSalesRef = useRef(cattleSales);
  cattleSalesRef.current = cattleSales;
  const lactationRecordsRef = useRef(lactationRecords);
  lactationRecordsRef.current = lactationRecords;
  const milkEntriesRef = useRef(milkEntries);
  milkEntriesRef.current = milkEntries;
  const isSyncingCloudRef = useRef(false);

  // Helper to check if running on local development machine
  const isLocalServer = typeof window !== 'undefined' && 
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  // Helper for ultra-fast partial delta saves (sub-millisecond updates without transferring 5MB payload)
  const fastPartialSave = useCallback((key, items, action = 'prepend') => {
    if (!isLocalServer) return;
    try {
      fetch('/api/db/patch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, items: Array.isArray(items) ? items : [items], action })
      }).catch(() => {});
    } catch (e) {}
  }, [isLocalServer]);

  const loadDataFromDatabase = useCallback(async (forceCloud = false) => {
    try {
      const now = Date.now();
      if (!forceCloud && now - lastLoadTimeRef.current < 20000) {
        return;
      }
      lastLoadTimeRef.current = now;

      // 1. Fetch base data (first check client IndexedDB cache, then /api/db or /initial_db.json)
      let baseDb = null;
      let freshCattleSales = [];
      try {
        const cached = await idbStorage.get('dairy_full_database');
        if (cached && (cached.customerSales?.length > 0 || cached.customers?.length > 0)) {
          baseDb = cached;
        }
      } catch (e) {}

      try {
        const url = isLocalServer ? '/api/db' : '/initial_db.json';
        const res = await fetch(url);
        if (res.ok) {
          const freshData = await res.json();
          if (freshData) {
            if (Array.isArray(freshData.cattleSales) && freshData.cattleSales.length > 0) {
              freshCattleSales = freshData.cattleSales;
            }
            if (!baseDb || (freshData.customerSales?.length || 0) >= (baseDb.customerSales?.length || 0)) {
              baseDb = freshData;
              idbStorage.set('dairy_full_database', freshData).catch(() => {});
            }
          }
        }
      } catch (e) {}

      // Automatically trigger full unlimited Supabase cloud load if forced or baseDb has less than 10,000 sales
      const shouldLoadFullCloud = forceCloud || !baseDb || (baseDb?.customerSales?.length || 0) < 10000;

      // 2. Fetch live Supabase deliveries & metadata in parallel (Zero Limits)
      // Covers current active month and latest records by ID without any truncation
      const currentMonthIso = new Date().toISOString().slice(0, 7) + '-01';

      // Safe wrapper: @supabase/supabase-js v2 returns a PromiseLike thenable without .catch()
      const safeQuery = (builder) => Promise.resolve(builder).then(r => r, () => ({ data: [] }));

      const [
        recentDeliveriesRes,
        topDeliveriesRes,
        cloudBreedingRes,
        cloudHealthRes,
        cloudVacRes,
        cloudExpensesRes,
        cloudAnimalsRes,
        cloudCattleSalesRes,
        cloudLactationRes,
        cloudDb
      ] = await Promise.all([
        safeQuery(
          supabase
            .from('milk_deliveries')
            .select('delivery_id, delivery_date, delivery_time, customer_id, customer_name_original, milk_liters, bill_amount, other_customer_note, source_row')
            .gte('delivery_date', currentMonthIso)
            .order('delivery_date', { ascending: false })
        ),
        safeQuery(
          supabase
            .from('milk_deliveries')
            .select('delivery_id, delivery_date, delivery_time, customer_id, customer_name_original, milk_liters, bill_amount, other_customer_note, source_row')
            .order('delivery_id', { ascending: false })
        ),
        safeQuery(
          supabase
            .from('breeding_records')
            .select('*')
            .order('created_at', { ascending: false })
        ),
        safeQuery(
          supabase
            .from('health_records')
            .select('*')
            .order('created_at', { ascending: false })
        ),
        safeQuery(
          supabase
            .from('vaccinations')
            .select('*')
            .order('created_at', { ascending: false })
        ),
        safeQuery(
          supabase
            .from('expenses')
            .select('*')
            .order('created_at', { ascending: false })
        ),
        safeQuery(
          supabase
            .from('animals')
            .select('*')
            .order('created_at', { ascending: false })
        ),
        safeQuery(
          supabase
            .from('cattle_sales')
            .select('*')
            .order('sale_date', { ascending: false })
        ),
        safeQuery(
          supabase
            .from('lactation_records')
            .select('*')
            .order('created_at', { ascending: false })
        ),
        shouldLoadFullCloud ? dbService.loadAll().catch(() => null) : Promise.resolve(null)
      ]);

      // 3. COMBINE EVERYTHING IN MEMORY (ZERO INTERMEDIATE RENDERS)
      // Give full precedence to live cloudDb when available
      const activeDb = (cloudDb && (cloudDb.customerSales?.length || 0) > 0) ? cloudDb : baseDb;

      let finalAnimals = activeDb?.animals || baseDb?.animals || cloudDb?.animals || animalsRef.current;
      if (Array.isArray(cloudAnimalsRes?.data) && cloudAnimalsRes.data.length > 0) {
        const animMap = new Map();
        finalAnimals.forEach(a => { if (a.id) animMap.set(a.id, a); });
        cloudAnimalsRes.data.forEach(a => {
          animMap.set(a.id, {
            ...animMap.get(a.id),
            id: a.id,
            tagNo: a.tag_no || a.tagNo,
            name: a.name,
            type: a.type || 'buffalo',
            breed: a.breed,
            gender: a.gender || 'female',
            origin: a.origin || 'purchased',
            dob: a.dob,
            purchaseDate: a.purchase_date,
            purchasePrice: Number(a.purchase_price || 0),
            motherTag: a.mother_tag,
            weight: Number(a.weight || 450),
            dailyCapacity: Number(a.daily_capacity || 0),
            status: a.status || 'milking',
            lactationNo: Number(a.lactation_no || 1),
            lastCalvingDate: a.last_calving_date || animMap.get(a.id)?.lastCalvingDate || null,
            milkStartDate: a.milk_start_date || animMap.get(a.id)?.milkStartDate || null,
            morningMilkingTime: a.morning_milking_time || animMap.get(a.id)?.morningMilkingTime || '05:30',
            eveningMilkingTime: a.evening_milking_time || animMap.get(a.id)?.eveningMilkingTime || '17:30',
            drySinceDate: a.dry_since_date || animMap.get(a.id)?.drySinceDate || null,
            plannedDryDays: Number(a.planned_dry_days ?? animMap.get(a.id)?.plannedDryDays ?? (a.type === 'cow' ? 305 : 300)),
            currentFat: a.current_fat !== undefined && a.current_fat !== null ? Number(a.current_fat) : (animMap.get(a.id)?.currentFat ?? 0),
            photo: a.photo || animMap.get(a.id)?.photo || null,
            notes: a.notes
          });
        });
        finalAnimals = Array.from(animMap.values());
      }

      let finalCustomers = (activeDb?.customers || baseDb?.customers || cloudDb?.customers || customersRef.current).map(c => (!c.rate || Number(c.rate) === 60) ? { ...c, rate: 70 } : c);
      let finalTxns = (activeDb?.customerTransactions || baseDb?.customerTransactions || cloudDb?.customerTransactions || customerTransactionsRef.current).map(healCustomerTransaction);
      let finalSales = (activeDb?.customerSales || baseDb?.customerSales || cloudDb?.customerSales || customerSalesRef.current).map(healCustomerSale);
      let finalMilkEntries = activeDb?.milkEntries || baseDb?.milkEntries || cloudDb?.milkEntries || [];
      let finalDairySales = activeDb?.dairySales || baseDb?.dairySales || cloudDb?.dairySales || [];
      let finalRateMaster = activeDb?.rateMasterConfig || baseDb?.rateMasterConfig || cloudDb?.rateMasterConfig || null;

      let finalExpenses = activeDb?.expenses || baseDb?.expenses || cloudDb?.expenses || [];
      if (Array.isArray(cloudExpensesRes?.data) && cloudExpensesRes.data.length > 0) {
        const expMap = new Map();
        finalExpenses.forEach(e => { if (e.id) expMap.set(e.id, e); });
        cloudExpensesRes.data.forEach(e => {
          expMap.set(e.id, {
            id: e.id,
            category: e.category,
            title: e.title,
            amount: Number(e.amount || 0),
            date: e.date,
            payee: e.payee,
            paymentMethod: e.payment_method || 'cash',
            notes: e.notes
          });
        });
        finalExpenses = Array.from(expMap.values()).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
      }

      let finalFeedStock = activeDb?.feedStock || baseDb?.feedStock || cloudDb?.feedStock || [];

      let finalHealthRecords = activeDb?.healthRecords || baseDb?.healthRecords || cloudDb?.healthRecords || [];
      if (Array.isArray(cloudHealthRes?.data) && cloudHealthRes.data.length > 0) {
        const hltMap = new Map();
        finalHealthRecords.forEach(h => { if (h.id) hltMap.set(h.id, h); });
        cloudHealthRes.data.forEach(h => {
          hltMap.set(h.id, {
            id: h.id,
            animalId: h.animal_id,
            animalName: h.animal_name,
            date: h.date,
            disease: h.disease,
            diagnosis: h.diagnosis,
            treatment: h.treatment,
            doctor: h.doctor,
            cost: Number(h.cost || 0),
            medicine: h.medicine
          });
        });
        finalHealthRecords = Array.from(hltMap.values()).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
      }

      let finalVaccinations = activeDb?.vaccinations || baseDb?.vaccinations || cloudDb?.vaccinations || [];
      if (Array.isArray(cloudVacRes?.data) && cloudVacRes.data.length > 0) {
        const vacMap = new Map();
        finalVaccinations.forEach(v => { if (v.id) vacMap.set(v.id, v); });
        cloudVacRes.data.forEach(v => {
          vacMap.set(v.id, {
            id: v.id,
            vaccineName: v.vaccine_name,
            target: v.target,
            nextDueDate: v.next_due_date,
            status: v.status,
            notes: v.notes
          });
        });
        finalVaccinations = Array.from(vacMap.values()).sort((a, b) => new Date(b.nextDueDate || 0) - new Date(a.nextDueDate || 0));
      }

      // Breeding Records: Merge all Supabase breeding records into memory without losing any history!
      let finalBreedingRecords = (activeDb?.breedingRecords || baseDb?.breedingRecords || cloudDb?.breedingRecords || [])
        .map(normalizeBreedingRecord)
        .filter(Boolean);
      if (Array.isArray(cloudBreedingRes?.data) && cloudBreedingRes.data.length > 0) {
        const brdMap = new Map();
        finalBreedingRecords.forEach(b => { if (b?.id) brdMap.set(b.id, b); });
        cloudBreedingRes.data.forEach(rawRow => {
          const parsed = parseBreedingRow(rawRow);
          if (!parsed || !parsed.id) return;
          const existingLocal = brdMap.get(parsed.id);
          // Prefer cloud row, while preserving richer local metadata if cloud row lacked it
          brdMap.set(parsed.id, {
            ...(existingLocal || {}),
            ...parsed,
            semenCompany: parsed.semenCompany || existingLocal?.semenCompany || '',
            semenBatchNumber: parsed.semenBatchNumber || existingLocal?.semenBatchNumber || '',
            aiCost: parsed.aiCost || existingLocal?.aiCost || 0,
            pregnancyCheckDate: parsed.pregnancyCheckDate || existingLocal?.pregnancyCheckDate || '',
            failureReason: parsed.failureReason || existingLocal?.failureReason || '',
            nextAiDate: parsed.nextAiDate || existingLocal?.nextAiDate || '',
            notes: parsed.notes || existingLocal?.notes || '',
            remarks: parsed.remarks || existingLocal?.remarks || ''
          });
        });
        finalBreedingRecords = Array.from(brdMap.values()).sort(
          (a, b) => new Date(b.aiDate || b.createdAt || 0) - new Date(a.aiDate || a.createdAt || 0)
        );
      }

      // Cattle Sales: merge cloud Supabase cattle_sales with local/cached records (supports both snake_case & camelCase)
      const normalizeCattleSale = (s) => {
        if (!s || !s.id) return null;
        return {
          id: s.id,
          animalId: s.animalId || s.animal_id || '',
          tagNo: s.tagNo || s.tag_no || '',
          animalName: s.animalName || s.animal_name || 'Animal',
          animalType: s.animalType || s.animal_type || 'buffalo',
          breed: s.breed || '',
          saleDate: s.saleDate || s.sale_date || '',
          salePrice: Number(s.salePrice ?? s.sale_price ?? 0),
          paidAmount: Number(s.paidAmount ?? s.paid_amount ?? 0),
          paymentMode: s.paymentMode || s.payment_mode || 'cash',
          buyerName: s.buyerName || s.buyer_name || '',
          buyerPhone: s.buyerPhone || s.buyer_phone || '',
          buyerAddress: s.buyerAddress || s.buyer_address || '',
          reason: s.reason || '',
          notes: s.notes || '',
          createdAt: s.createdAt || s.created_at || ''
        };
      };
      const csMap = new Map();
      const seedCattleSales = [
        ...(Array.isArray(cattleSalesRef.current) ? cattleSalesRef.current : []),
        ...freshCattleSales,
        ...(Array.isArray(baseDb?.cattleSales) ? baseDb.cattleSales : []),
        ...(Array.isArray(cloudDb?.cattleSales) ? cloudDb.cattleSales : []),
        ...(Array.isArray(activeDb?.cattleSales) ? activeDb.cattleSales : []),
        ...(Array.isArray(cloudCattleSalesRes?.data) ? cloudCattleSalesRes.data : [])
      ];
      seedCattleSales.forEach(raw => {
        const norm = normalizeCattleSale(raw);
        if (norm) csMap.set(norm.id, { ...(csMap.get(norm.id) || {}), ...norm });
      });
      const finalCattleSales = Array.from(csMap.values()).sort(
        (a, b) => new Date(b.saleDate || b.createdAt || 0) - new Date(a.saleDate || a.createdAt || 0)
      );

      // Lactation Records: Merge local + IndexedDB + local server + Supabase (never drops offline history!)
      const lacMap = new Map();
      const seedLactations = [
        ...(Array.isArray(lactationRecordsRef.current) ? lactationRecordsRef.current : []),
        ...(Array.isArray(baseDb?.lactationRecords) ? baseDb.lactationRecords : []),
        ...(Array.isArray(cloudDb?.lactationRecords) ? cloudDb.lactationRecords : []),
        ...(Array.isArray(activeDb?.lactationRecords) ? activeDb.lactationRecords : []),
        ...(Array.isArray(cloudLactationRes?.data) ? cloudLactationRes.data.map(parseLactationRow) : [])
      ];
      seedLactations.forEach(raw => {
        const norm = normalizeLactationRecord(raw);
        if (!norm || !norm.id) return;
        const existing = lacMap.get(norm.id);
        if (!existing) {
          lacMap.set(norm.id, norm);
        } else {
          // Keep the most recently updated copy
          const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
          const normTime = new Date(norm.updatedAt || norm.createdAt || 0).getTime();
          lacMap.set(norm.id, normTime >= existingTime ? { ...existing, ...norm } : { ...norm, ...existing });
        }
      });
      const finalLactationRecords = Array.from(lacMap.values()).sort(
        (a, b) => (a.lactationNumber - b.lactationNumber) || (new Date(a.milkStartDate || a.createdAt || 0) - new Date(b.milkStartDate || b.createdAt || 0))
      );

      // Merge any local milkEntries safely with cloud milkEntries (decoding lactation metadata)
      if (Array.isArray(finalMilkEntries)) {
        const milkMap = new Map();
        finalMilkEntries.forEach(m => {
          const parsed = parseMilkEntryRow(m);
          if (parsed?.id) milkMap.set(parsed.id, parsed);
        });
        (milkEntriesRef.current || []).forEach(m => {
          if (m?.id && !milkMap.has(m.id)) {
            milkMap.set(m.id, parseMilkEntryRow(m));
          }
        });
        finalMilkEntries = Array.from(milkMap.values()).sort(
          (a, b) => (toIsoDate(b.date) < toIsoDate(a.date) ? -1 : toIsoDate(b.date) > toIsoDate(a.date) ? 1 : 0)
        );
      }

      // Reconcile live Supabase deliveries directly into memory arrays
      const rawRows = [...(recentDeliveriesRes.data || []), ...(topDeliveriesRes.data || [])];
      const uniqueCloudMap = new Map();
      rawRows.forEach(r => {
        if (r && r.delivery_id && !uniqueCloudMap.has(Number(r.delivery_id))) {
          uniqueCloudMap.set(Number(r.delivery_id), r);
        }
      });
      const cloudDeliveries = Array.from(uniqueCloudMap.values());

      if (cloudDeliveries.length > 0) {
        const salesById = new Map();
        const salesByFp = new Map();
        finalSales.forEach((s, idx) => {
          if (s.deliveryId) salesById.set(Number(s.deliveryId), idx);
          if (s.rawDeliveryId) salesById.set(Number(s.rawDeliveryId), idx);
          if (s.id && String(s.id).startsWith('DELIV-')) {
            const parsed = parseInt(String(s.id).replace('DELIV-', ''));
            if (parsed) salesById.set(parsed, idx);
          }
          const fp = `${(s.customerName || '').toLowerCase().trim()}_${s.date}_${(s.shift || 'morning').toLowerCase()}`;
          if (!salesByFp.has(fp)) salesByFp.set(fp, idx);
        });

        const custMap = new Map();
        finalCustomers.forEach(c => {
          if (c.id) custMap.set(c.id, c);
          if (c.name) custMap.set(c.name.toLowerCase().trim(), c);
        });

        const txnsById = new Map();
        finalTxns.forEach((t, idx) => {
          if (t.id) txnsById.set(t.id, idx);
        });

        const newSalesToPrepend = [];
        const newTxnsToPrepend = [];
        const seenBatchFps = new Set();

        cloudDeliveries.forEach(row => {
          const dId = Number(row.delivery_id);
          const date = row.delivery_date;
          const shift = String(row.delivery_time || 'MORNING').toLowerCase().includes('ev') ? 'evening' : 'morning';
          const name = (row.customer_name_original || 'ग्राहक').trim();
          const qty = Number(row.milk_liters) || 0;
          const bill = row.bill_amount !== null && row.bill_amount !== undefined ? Number(row.bill_amount) : Number((qty * 70).toFixed(2));
          const rate = qty > 0 && bill > 0 ? Number((bill / qty).toFixed(2)) : 70;
          const fp = `${name.toLowerCase()}_${date}_${shift}`;

          if (seenBatchFps.has(fp)) return; // Prevent any stream duplicates
          seenBatchFps.add(fp);

          const existingIdx = salesById.has(dId) ? salesById.get(dId) : (salesByFp.has(fp) ? salesByFp.get(fp) : -1);

          if (existingIdx !== -1) {
            const existing = finalSales[existingIdx];
            const oldQty = Number(existing.quantity || existing.liters || 0);
            const oldBill = Number(existing.amount || 0);

            if (oldQty !== qty || oldBill !== bill || existing.date !== date || existing.shift !== shift || existing.customerName !== name || !existing.deliveryId) {
              const billDiff = bill - oldBill;
              finalSales[existingIdx] = healCustomerSale({
                ...existing,
                deliveryId: dId,
                rawDeliveryId: dId,
                id: `DELIV-${dId}`,
                customerName: name,
                date,
                shift,
                quantity: qty,
                rate,
                amount: bill,
                note: row.other_customer_note || existing.note
              });

              const targetCust = custMap.get(existing.customerId) || custMap.get(name.toLowerCase());
              if (targetCust) {
                targetCust.balance = (Number(targetCust.balance) || 0) + billDiff;
              }

              const txnId = `TXN-DELIV-${dId}`;
              const tIdx = txnsById.has(txnId) ? txnsById.get(txnId) : -1;
              if (tIdx !== -1) {
                finalTxns[tIdx] = healCustomerTransaction({
                  ...finalTxns[tIdx],
                  customerName: name,
                  liters: qty,
                  rate,
                  amount: bill,
                  date,
                  shift,
                  note: `Google Sheet/Supabase: ${shift === 'morning' ? 'Morning (सुबह)' : 'Evening (शाम)'} (${qty} L @ ₹${rate})`
                });
              }
            }
          } else {
            if (qty > 0 || bill > 0) {
              let targetCust = (row.customer_id ? custMap.get(`CUST-${row.customer_id}`) : null) || custMap.get(name.toLowerCase());

              if (!targetCust && name) {
                targetCust = {
                  id: row.customer_id ? `CUST-${row.customer_id}` : `CUST-${Date.now().toString().slice(-4)}`,
                  name,
                  mobile: '',
                  address: '',
                  milkType: 'cow',
                  morningQty: shift === 'morning' ? qty : 0,
                  eveningQty: shift === 'evening' ? qty : 0,
                  rate,
                  balance: bill,
                  advance: 0,
                  status: 'active',
                  joinedDate: date
                };
                custMap.set(name.toLowerCase(), targetCust);
                if (targetCust.id) custMap.set(targetCust.id, targetCust);
                finalCustomers.unshift(targetCust);
              } else if (targetCust) {
                targetCust.balance = (Number(targetCust.balance) || 0) + bill;
              }

              const custId = targetCust ? targetCust.id : (row.customer_id ? `CUST-${row.customer_id}` : '');
              const newSale = healCustomerSale({
                id: `DELIV-${dId}`,
                deliveryId: dId,
                rawDeliveryId: dId,
                customerId: custId,
                customerName: name,
                date,
                shift,
                quantity: qty,
                rate,
                amount: bill,
                source: 'Supabase Database',
                note: row.other_customer_note || '',
                timestamp: `${date} ${shift === 'morning' ? '08:00:00' : '18:00:00'}`
              });
              newSalesToPrepend.push(newSale);

              const newTxn = healCustomerTransaction({
                id: `TXN-DELIV-${dId}`,
                customerId: custId,
                customerName: name,
                date,
                type: 'milk_supply',
                shift,
                liters: qty,
                rate,
                amount: bill,
                balanceAfter: targetCust ? targetCust.balance : bill,
                note: `Google Sheet/Supabase: ${shift === 'morning' ? 'Morning (सुबह)' : 'Evening (शाम)'} (${qty} L @ ₹${rate})`
              });
              newTxnsToPrepend.push(newTxn);
            }
          }
        });

        if (newSalesToPrepend.length > 0) {
          finalSales = [...newSalesToPrepend, ...finalSales];
        }
        if (newTxnsToPrepend.length > 0) {
          finalTxns = [...newTxnsToPrepend, ...finalTxns];
        }
      }

      // Step 3.1: Strict In-Memory Deduplication (Scrubs any historical duplicate merges)
      if (Array.isArray(finalSales)) {
        const uniqueSales = [];
        const seenFps = new Set();
        finalSales.forEach(s => {
          const name = (s.customerName || '').toLowerCase().trim();
          const fp = `${name}_${s.date}_${(s.shift || 'morning').toLowerCase()}`;
          if (!seenFps.has(fp)) {
            seenFps.add(fp);
            uniqueSales.push(s);
          }
        });
        finalSales = uniqueSales;
      }

      // Step 4: ATOMIC DISPATCH TO REACT STATE (Single render!)
      if (Array.isArray(finalAnimals)) setAnimals(finalAnimals);
      if (Array.isArray(finalCustomers)) {
        setCustomers(finalCustomers);
        safeSetItem('dairy_customers', finalCustomers);
      }
      if (Array.isArray(finalTxns)) {
        setCustomerTransactions(finalTxns);
        safeSetItem('dairy_transactions', finalTxns);
      }
      if (Array.isArray(finalSales)) {
        setCustomerSales(finalSales);
        safeSetItem('dairy_customer_sales', finalSales);
      }
      if (Array.isArray(finalMilkEntries)) setMilkEntries(finalMilkEntries);
      if (Array.isArray(finalDairySales)) {
        setDairySales(finalDairySales);
        // Sync active dairy names from Supabase dairy_sales across devices
        const recentPlantNames = Array.from(
          new Set(
            finalDairySales
              .filter(s => s?.dairyName && (!s.date || s.date >= '2026-02-01'))
              .map(s => s.dairyName.trim())
              .filter(Boolean)
          )
        );
        if (recentPlantNames.length > 0) {
          setDairyCenters(prev => {
            const existingLower = new Set((prev || []).map(d => (d.name || '').trim().toLowerCase()));
            const additions = recentPlantNames
              .filter(name => !existingLower.has(name.toLowerCase()))
              .map((name, idx) => ({ id: `DC-SYNC-${idx}-${name.slice(0, 6)}`, name }));
            return additions.length > 0 ? [...prev, ...additions] : prev;
          });
        }
      }
      if (finalRateMaster) setRateMasterConfig(finalRateMaster);
      if (Array.isArray(finalExpenses)) setExpenses(finalExpenses);
      if (Array.isArray(finalFeedStock)) setFeedStock(finalFeedStock);
      if (Array.isArray(finalHealthRecords)) setHealthRecords(finalHealthRecords);
      if (Array.isArray(finalVaccinations)) setVaccinations(finalVaccinations);
      if (Array.isArray(finalBreedingRecords)) setBreedingRecords(finalBreedingRecords);
      if (Array.isArray(finalCattleSales)) {
        setCattleSales(finalCattleSales);
        safeSetItem('dairy_cattle_sales', finalCattleSales);
      }
      if (Array.isArray(finalLactationRecords)) {
        setLactationRecords(finalLactationRecords);
        safeSetItem('dairy_lactation_records', finalLactationRecords);
      }

      // Cache full dataset in client-side IndexedDB for instant load on reload / mobile
      idbStorage.set('dairy_full_database', {
        animals: finalAnimals,
        customers: finalCustomers,
        customerTransactions: finalTxns,
        milkEntries: finalMilkEntries,
        customerSales: finalSales,
        dairySales: finalDairySales,
        rateMasterConfig: finalRateMaster,
        expenses: finalExpenses,
        feedStock: finalFeedStock,
        healthRecords: finalHealthRecords,
        vaccinations: finalVaccinations,
        breedingRecords: finalBreedingRecords,
        cattleSales: finalCattleSales,
        lactationRecords: finalLactationRecords,
        googleSheetsConfig,
        syncedRowKeys
      }).catch(() => {});

      // Save merged database to disk in the background (if local dev server)
      if (isLocalServer) {
        fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            animals: finalAnimals,
            customers: finalCustomers,
            customerTransactions: finalTxns,
            milkEntries: finalMilkEntries,
            customerSales: finalSales,
            dairySales: finalDairySales,
            rateMasterConfig: finalRateMaster,
            expenses: finalExpenses,
            feedStock: finalFeedStock,
            healthRecords: finalHealthRecords,
            vaccinations: finalVaccinations,
            breedingRecords: finalBreedingRecords,
            cattleSales: finalCattleSales,
            lactationRecords: finalLactationRecords,
            googleSheetsConfig,
            syncedRowKeys
          })
        }).catch(() => {});
      }

      setIsDbLoaded(true);
    } catch (err) {
      console.warn('Database unified load error:', err);
      setIsDbLoaded(true);
    }
  }, [isLocalServer, googleSheetsConfig, syncedRowKeys]);

  // 🚀 Incremental Cloud Sync: Fetches recent deliveries directly from Supabase
  // Merges new / updated deliveries, recalculates customer ledger & balances,
  // and saves to disk on local dev server.
  const syncRecentCloudDeliveries = useCallback(async (isForced = false) => {
    if (!isDbLoaded || isSyncingCloudRef.current) return 0;
    isSyncingCloudRef.current = true;

    try {
      // 1. Fetch current month and recent deliveries directly from Supabase (Zero Limits)
      const currentMonthIso = new Date().toISOString().slice(0, 7) + '-01';

      const [recentByDateRes, recentByIdRes] = await Promise.all([
        supabase
          .from('milk_deliveries')
          .select('delivery_id, delivery_date, delivery_time, customer_id, customer_name_original, milk_liters, bill_amount, other_customer_note, source_row')
          .gte('delivery_date', currentMonthIso)
          .order('delivery_date', { ascending: false }),
        supabase
          .from('milk_deliveries')
          .select('delivery_id, delivery_date, delivery_time, customer_id, customer_name_original, milk_liters, bill_amount, other_customer_note, source_row')
          .order('delivery_id', { ascending: false })
      ]);

      const rawRows = [...(recentByDateRes.data || []), ...(recentByIdRes.data || [])];
      if (rawRows.length === 0) {
        isSyncingCloudRef.current = false;
        return 0;
      }

      // Deduplicate fetched rows by delivery_id
      const uniqueCloudMap = new Map();
      rawRows.forEach(r => {
        if (r && r.delivery_id && !uniqueCloudMap.has(Number(r.delivery_id))) {
          uniqueCloudMap.set(Number(r.delivery_id), r);
        }
      });
      const cloudDeliveries = Array.from(uniqueCloudMap.values());

      let hasSalesChanges = false;
      let hasTxnChanges = false;
      let hasCustomerChanges = false;

      const currentSales = [...customerSalesRef.current];
      const currentTxns = [...customerTransactionsRef.current];
      const currentCusts = [...customersRef.current];

      // Build lookups
      const salesById = new Map();
      const salesByFp = new Map();
      currentSales.forEach((s, idx) => {
        if (s.deliveryId) salesById.set(Number(s.deliveryId), idx);
        if (s.rawDeliveryId) salesById.set(Number(s.rawDeliveryId), idx);
        if (s.id && String(s.id).startsWith('DELIV-')) {
          const parsed = parseInt(String(s.id).replace('DELIV-', ''));
          if (parsed) salesById.set(parsed, idx);
        }
        const fp = `${(s.customerName || '').toLowerCase().trim()}_${s.date}_${(s.shift || 'morning').toLowerCase()}`;
        if (!salesByFp.has(fp)) salesByFp.set(fp, idx);
      });

      const custMap = new Map();
      currentCusts.forEach(c => {
        if (c.id) custMap.set(c.id, c);
        if (c.name) custMap.set(c.name.toLowerCase().trim(), c);
      });

      const txnsById = new Map();
      currentTxns.forEach((t, idx) => {
        if (t.id) txnsById.set(t.id, idx);
      });

      const newSalesToAdd = [];
      const newTxnsToAdd = [];
      const seenBatchFps = new Set();

      cloudDeliveries.forEach(row => {
        const dId = Number(row.delivery_id);
        const date = row.delivery_date;
        const shift = String(row.delivery_time || 'MORNING').toLowerCase().includes('ev') ? 'evening' : 'morning';
        const name = (row.customer_name_original || 'ग्राहक').trim();
        const qty = Number(row.milk_liters) || 0;
        const bill = row.bill_amount !== null && row.bill_amount !== undefined ? Number(row.bill_amount) : Number((qty * 70).toFixed(2));
        const rate = qty > 0 && bill > 0 ? Number((bill / qty).toFixed(2)) : 70;
        const fp = `${name.toLowerCase()}_${date}_${shift}`;

        if (seenBatchFps.has(fp)) return;
        seenBatchFps.add(fp);

        const existingIdx = salesById.has(dId) ? salesById.get(dId) : (salesByFp.has(fp) ? salesByFp.get(fp) : -1);

        if (existingIdx !== -1) {
          const existing = currentSales[existingIdx];
          const oldQty = Number(existing.quantity || existing.liters || 0);
          const oldBill = Number(existing.amount || 0);

          if (oldQty !== qty || oldBill !== bill || existing.date !== date || existing.shift !== shift || existing.customerName !== name || !existing.deliveryId) {
            const billDiff = bill - oldBill;
            currentSales[existingIdx] = healCustomerSale({
              ...existing,
              deliveryId: dId,
              rawDeliveryId: dId,
              id: `DELIV-${dId}`,
              customerName: name,
              date,
              shift,
              quantity: qty,
              rate,
              amount: bill,
              note: row.other_customer_note || existing.note
            });
            hasSalesChanges = true;

            // Adjust customer balance
            const targetCust = custMap.get(existing.customerId) || custMap.get(name.toLowerCase());
            if (targetCust) {
              targetCust.balance = (Number(targetCust.balance) || 0) + billDiff;
              hasCustomerChanges = true;
            }

            // Update ledger transaction
            const txnId = `TXN-DELIV-${dId}`;
            const tIdx = txnsById.has(txnId) ? txnsById.get(txnId) : -1;
            if (tIdx !== -1) {
              currentTxns[tIdx] = healCustomerTransaction({
                ...currentTxns[tIdx],
                customerName: name,
                liters: qty,
                rate,
                amount: bill,
                date,
                shift,
                note: `Google Sheet/Supabase: ${shift === 'morning' ? 'Morning (सुबह)' : 'Evening (शाम)'} (${qty} L @ ₹${rate})`
              });
              hasTxnChanges = true;
            }
          }
        } else {
          // Brand new delivery from Supabase
          if (qty > 0 || bill > 0) {
            let targetCust = (row.customer_id ? custMap.get(`CUST-${row.customer_id}`) : null) || custMap.get(name.toLowerCase());

            if (!targetCust && name) {
              targetCust = {
                id: row.customer_id ? `CUST-${row.customer_id}` : `CUST-${Date.now().toString().slice(-4)}`,
                name,
                mobile: '',
                address: '',
                milkType: 'cow',
                morningQty: shift === 'morning' ? qty : 0,
                eveningQty: shift === 'evening' ? qty : 0,
                rate,
                balance: bill,
                advance: 0,
                status: 'active',
                joinedDate: date
              };
              custMap.set(name.toLowerCase(), targetCust);
              if (targetCust.id) custMap.set(targetCust.id, targetCust);
              currentCusts.unshift(targetCust);
              hasCustomerChanges = true;
            } else if (targetCust) {
              targetCust.balance = (Number(targetCust.balance) || 0) + bill;
              hasCustomerChanges = true;
            }

            const custId = targetCust ? targetCust.id : (row.customer_id ? `CUST-${row.customer_id}` : '');
            const newSale = healCustomerSale({
              id: `DELIV-${dId}`,
              deliveryId: dId,
              rawDeliveryId: dId,
              customerId: custId,
              customerName: name,
              date,
              shift,
              quantity: qty,
              rate,
              amount: bill,
              source: 'Supabase Database',
              note: row.other_customer_note || '',
              timestamp: `${date} ${shift === 'morning' ? '08:00:00' : '18:00:00'}`
            });
            newSalesToAdd.push(newSale);

            const newTxn = healCustomerTransaction({
              id: `TXN-DELIV-${dId}`,
              customerId: custId,
              customerName: name,
              date,
              type: 'milk_supply',
              shift,
              liters: qty,
              rate,
              amount: bill,
              balanceAfter: targetCust ? targetCust.balance : bill,
              note: `Google Sheet/Supabase: ${shift === 'morning' ? 'Morning (सुबह)' : 'Evening (शाम)'} (${qty} L @ ₹${rate})`
            });
            newTxnsToAdd.push(newTxn);
          }
        }
      });

      const finalSales = newSalesToAdd.length > 0 ? [...newSalesToAdd, ...currentSales] : currentSales;
      const finalTxns = newTxnsToAdd.length > 0 ? [...newTxnsToAdd, ...currentTxns] : currentTxns;

      if (newSalesToAdd.length > 0 || hasSalesChanges) {
        setCustomerSales(finalSales);
        safeSetItem('dairy_customer_sales', finalSales);
      }
      if (newTxnsToAdd.length > 0 || hasTxnChanges) {
        setCustomerTransactions(finalTxns);
        safeSetItem('dairy_transactions', finalTxns);
      }
      if (hasCustomerChanges) {
        setCustomers([...currentCusts]);
        safeSetItem('dairy_customers', currentCusts);
      }

      // If running on local server and changes occurred, persist to disk
      if ((newSalesToAdd.length > 0 || hasSalesChanges || hasTxnChanges || hasCustomerChanges) && isLocalServer) {
        fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            animals,
            customers: currentCusts,
            customerTransactions: finalTxns,
            milkEntries,
            customerSales: finalSales,
            dairySales,
            rateMasterConfig,
            expenses,
            feedStock,
            healthRecords,
            vaccinations,
            breedingRecords,
            googleSheetsConfig,
            syncedRowKeys
          })
        }).catch(() => {});
      }

      return newSalesToAdd.length;
    } catch (err) {
      console.warn('syncRecentCloudDeliveries error:', err);
      return 0;
    } finally {
      isSyncingCloudRef.current = false;
    }
  }, [isDbLoaded, isLocalServer, animals, milkEntries, dairySales, rateMasterConfig, expenses, feedStock, healthRecords, vaccinations, breedingRecords, googleSheetsConfig, syncedRowKeys]);

  useEffect(() => {
    loadDataFromDatabase(true);
  }, [loadDataFromDatabase]);

  // ⚡ Tab Focus Sync: Sync immediately when user switches back from Google Sheets to this tab
  useEffect(() => {
    const handleFocus = () => {
      syncRecentCloudDeliveries();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [syncRecentCloudDeliveries]);

  // ⚡ Periodic Auto-Sync: Poll Supabase every 15 seconds in the background
  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      syncRecentCloudDeliveries();
    }, 15000);
    return () => clearInterval(interval);
  }, [syncRecentCloudDeliveries]);

  // ⚡ INSTANT REAL-TIME SYNC (Sub-second live updates via Supabase WebSockets)
  useEffect(() => {
    try {
      const channel = supabase
        .channel('realtime_milk_deliveries')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'milk_deliveries' },
          (payload) => {
            const { eventType, old: oldRow } = payload;
            if (eventType === 'DELETE' && oldRow && oldRow.delivery_id) {
              const dId = Number(oldRow.delivery_id);
              setCustomerSales(prev => prev.filter(s => s.id !== `DELIV-${dId}` && s.deliveryId !== dId && s.rawDeliveryId !== dId));
              setCustomerTransactions(prev => prev.filter(t => t.id !== `TXN-DELIV-${dId}`));
            } else {
              syncRecentCloudDeliveries(true);
            }
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } catch (e) {
      console.warn('Supabase realtime init error:', e);
    }
  }, [syncRecentCloudDeliveries]);

  // Save to Disk Database whenever state changes (debounced, dirty-checked, zero GET overhead)
  useEffect(() => {
    if (!isDbLoaded || !isLocalServer) return;
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return; // Do not immediately re-save data just loaded from disk
    }

    isDirtyRef.current = true;

    const timeoutId = setTimeout(() => {
      if (!isDirtyRef.current) return;

      const fullDb = {
        animals,
        customers,
        customerTransactions,
        milkEntries,
        customerSales,
        dairySales,
        rateMasterConfig,
        expenses,
        feedStock,
        healthRecords,
        vaccinations,
        breedingRecords,
        cattleSales,
        lactationRecords,
        googleSheetsConfig,
        syncedRowKeys
      };

      // Compact JSON without 2-space indentation (fastest serialization, minimal payload)
      fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullDb)
      })
        .then(() => {
          isDirtyRef.current = false;
        })
        .catch(() => {});
    }, 300);

    return () => clearTimeout(timeoutId);
  }, [
    isDbLoaded,
    isLocalServer,
    animals,
    customers,
    customerTransactions,
    milkEntries,
    customerSales,
    dairySales,
    rateMasterConfig,
    expenses,
    feedStock,
    healthRecords,
    vaccinations,
    breedingRecords,
    cattleSales,
    lactationRecords,
    googleSheetsConfig,
    syncedRowKeys
  ]);

  // Persist light settings and master configs to LocalStorage safely
  useEffect(() => {
    safeSetItem('dairy_animals', animals);
  }, [animals]);

  useEffect(() => {
    safeSetItem('dairy_customers', customers);
  }, [customers]);

  useEffect(() => {
    safeSetItem('dairy_milk_entries', milkEntries);
  }, [milkEntries]);

  useEffect(() => {
    safeSetItem('dairy_centers_list', dairyCenters);
  }, [dairyCenters]);

  useEffect(() => {
    safeSetItem('dairy_rate_master', rateMasterConfig);
  }, [rateMasterConfig]);

  useEffect(() => {
    safeSetItem('dairy_expenses', expenses);
  }, [expenses]);

  useEffect(() => {
    safeSetItem('dairy_feed_stock', feedStock);
  }, [feedStock]);

  useEffect(() => {
    safeSetItem('dairy_health_records', healthRecords);
  }, [healthRecords]);

  useEffect(() => {
    safeSetItem('dairy_vaccinations', vaccinations);
  }, [vaccinations]);

  useEffect(() => {
    safeSetItem('dairy_breeding_records', breedingRecords);
  }, [breedingRecords]);

  useEffect(() => {
    safeSetItem('dairy_cattle_sales', cattleSales);
  }, [cattleSales]);

  useEffect(() => {
    safeSetItem('dairy_lactation_records', lactationRecords);
  }, [lactationRecords]);

  // Flush offline lactation sync queue whenever browser reconnects
  useEffect(() => {
    const flushQueue = async () => {
      const res = await dbService.flushLactationSyncQueue();
      setPendingLactationSyncCount(res.remaining);
      if (res.synced > 0) {
        showSyncNotification({
          type: 'success',
          title: '✓ Lactation Sync Complete',
          message: `${res.synced} offline lactation record(s) synced to cloud.`
        });
      }
    };
    window.addEventListener('online', flushQueue);
    return () => window.removeEventListener('online', flushQueue);
  }, [showSyncNotification]);

  useEffect(() => {
    safeSetItem('dairy_google_sheets_config', googleSheetsConfig);
  }, [googleSheetsConfig]);

  // Rate Master Calculation Function (Only FAT & FAT+SNF Pricing)
  const calculateRateFromMaster = (fat, snf = null, type = 'buffalo', pricingMode = null, customFatRate = null) => {
    const f = Number(fat) || 0;
    if (f <= 0) return 0;

    const isBuf = type === 'buffalo' || f >= 5.5;
    const mode = pricingMode || rateMasterConfig.pricingMode || 'fat_only';

    // 1. Only FAT Rate Mode: Rate = FAT * FatRate
    if (mode === 'fat_only' || snf === null || snf === undefined || snf === '') {
      const ratePerFat = customFatRate !== null && Number(customFatRate) > 0
        ? Number(customFatRate)
        : (isBuf ? (Number(rateMasterConfig.buffaloFatRate) || 9.33) : (Number(rateMasterConfig.cowFatRate) || 8.50));
      
      const rate = f * ratePerFat;
      return Number(rate.toFixed(2));
    }

    // 2. Dual FAT + SNF Formula Mode
    const s = Number(snf) || 0;
    if (isBuf) {
      const fatDiffUnits = (f - (rateMasterConfig.buffaloBaseFat || 6.5)) * 10;
      const snfDiffUnits = ((s || (rateMasterConfig.buffaloBaseSnf || 9.0)) - (rateMasterConfig.buffaloBaseSnf || 9.0)) * 10;
      const rate = (rateMasterConfig.buffaloBaseRate || 68.0) + (fatDiffUnits * (rateMasterConfig.buffaloFatDiff || 0.65)) + (snfDiffUnits * (rateMasterConfig.buffaloSnfDiff || 0.35));
      return Number(Math.max(25, rate).toFixed(2));
    } else {
      const fatDiffUnits = (f - (rateMasterConfig.cowBaseFat || 3.5)) * 10;
      const snfDiffUnits = ((s || (rateMasterConfig.cowBaseSnf || 8.5)) - (rateMasterConfig.cowBaseSnf || 8.5)) * 10;
      const rate = (rateMasterConfig.cowBaseRate || 38.0) + (fatDiffUnits * (rateMasterConfig.cowFatDiff || 0.40)) + (snfDiffUnits * (rateMasterConfig.cowSnfDiff || 0.25));
      return Number(Math.max(20, rate).toFixed(2));
    }
  };

  const updateRateMaster = (newConfig) => {
    setRateMasterConfig(prev => ({ ...prev, ...newConfig }));
  };

  // Animal Actions
  const addAnimal = (animal) => {
    const newAnimal = {
      ...animal,
      id: `ANM-${Date.now().toString().slice(-4)}`,
    };
    setAnimals(prev => [newAnimal, ...prev]);
    dbService.saveAnimal(newAnimal);
  };

  const updateAnimal = (id, updatedFields) => {
    setAnimals(prev => prev.map(a => {
      if (a.id === id) {
        const updated = { ...a, ...updatedFields };
        dbService.saveAnimal(updated);
        return updated;
      }
      return a;
    }));
  };

  const deleteAnimal = (id) => {
    setAnimals(prev => prev.filter(a => a.id !== id));
    dbService.deleteAnimal(id);
  };

  // Animal Sale Actions (पशु बिक्री)
  const sellAnimal = async (saleData) => {
    const newSale = {
      id: saleData.id || `CS-${Date.now().toString().slice(-6)}`,
      animalId: saleData.animalId,
      tagNo: saleData.tagNo,
      animalName: saleData.animalName,
      animalType: saleData.animalType || 'cow',
      breed: saleData.breed || '',
      saleDate: saleData.saleDate || new Date().toISOString().split('T')[0],
      salePrice: Number(saleData.salePrice || 0),
      paidAmount: Number(saleData.paidAmount || 0),
      paymentMode: saleData.paymentMode || 'cash',
      buyerName: saleData.buyerName || '',
      buyerPhone: saleData.buyerPhone || '',
      buyerAddress: saleData.buyerAddress || '',
      reason: saleData.reason || '',
      notes: saleData.notes || '',
      createdAt: new Date().toISOString()
    };

    // 1. Add to sales list
    setCattleSales(prev => [newSale, ...prev]);

    // 2. Mark animal as sold
    setAnimals(prev => prev.map(a => {
      if (a.id === saleData.animalId || a.tagNo === saleData.tagNo) {
        return {
          ...a,
          status: 'sold',
          salePrice: newSale.salePrice,
          saleDate: newSale.saleDate,
          buyerName: newSale.buyerName
        };
      }
      return a;
    }));

    // 3. Persist to DB (non-blocking)
    fastPartialSave('cattleSales', [newSale], 'prepend');
    dbService.saveCattleSale(newSale).catch(() => {});
    if (saleData.animalId && !saleData.animalId.startsWith('MANUAL')) {
      const targetAnimal = animalsRef.current.find(a => a.id === saleData.animalId || a.tagNo === saleData.tagNo);
      if (targetAnimal && String(targetAnimal.status || '').toLowerCase() !== 'sold') {
        dbService.saveAnimal({ ...targetAnimal, status: 'sold' }).catch(() => {});
      }
    }

    return newSale;
  };

  const deleteCattleSale = (saleId) => {
    const targetSale = cattleSales.find(s => s.id === saleId);
    setCattleSales(prev => prev.filter(s => s.id !== saleId));
    if (targetSale && targetSale.animalId) {
      setAnimals(prev => prev.map(a => {
        if (a.id === targetSale.animalId || a.tagNo === targetSale.tagNo) {
          const restored = { ...a, status: 'milking' };
          dbService.saveAnimal(restored).catch(() => {});
          return restored;
        }
        return a;
      }));
    }
    dbService.deleteCattleSale(saleId).catch(() => {});
  };

  // Milk Production Entry Actions (auto-links active lactation & prevents duplicate animal+date+shift)
  const addMilkEntry = (entry, options = {}) => {
    const entryMode = entry.entryMode || 'animal_wise';
    const entryDate = toIsoDate(entry.date) || getTodayIso();
    const entryShift = entry.shift || 'morning';

    // Resolve matching animal for animal_wise entries
    let matchedAnimal = null;
    if (entryMode === 'animal_wise') {
      const qId = String(entry.permanentAnimalId || entry.animalId || '').toLowerCase().trim();
      const qName = String(entry.animalName || '').toLowerCase().trim();
      matchedAnimal = (animalsRef.current || []).find(a =>
        (qId && (String(a.id || '').toLowerCase() === qId || String(a.tagNo || '').toLowerCase() === qId)) ||
        (qName && qName.length >= 3 && String(a.name || '').toLowerCase() === qName)
      ) || null;

      // Prevent duplicate entry for same animal + date + shift unless explicitly overwriting
      const duplicate = findDuplicateMilkEntry(milkEntriesRef.current, {
        animalId: matchedAnimal?.id || entry.animalId,
        tagNo: matchedAnimal?.tagNo || entry.animalId,
        date: entryDate,
        shift: entryShift,
        entryMode: 'animal_wise'
      });

      if (duplicate && !options.allowOverwrite) {
        return { success: false, duplicate: true, existing: duplicate };
      }

      if (duplicate && options.allowOverwrite) {
        const activeLac = matchedAnimal ? findActiveLactationForAnimal(lactationRecordsRef.current, matchedAnimal) : null;
        const updatedEntry = {
          ...duplicate,
          ...entry,
          id: duplicate.id,
          entryMode: 'animal_wise',
          date: entryDate,
          shift: entryShift,
          permanentAnimalId: matchedAnimal?.id || duplicate.permanentAnimalId || null,
          lactationId: entry.lactationId || duplicate.lactationId || activeLac?.id || null,
          lactationNo: entry.lactationNo ?? duplicate.lactationNo ?? activeLac?.lactationNumber ?? matchedAnimal?.lactationNo ?? null
        };
        setMilkEntries(prev => {
          const next = prev.map(m => (m.id === duplicate.id ? updatedEntry : m));
          fastPartialSave('milkEntries', next, 'replace');
          return next;
        });
        dbService.saveMilkEntry(updatedEntry);
        if (matchedAnimal && Number(updatedEntry.fat) > 0) {
          updateAnimal(matchedAnimal.id, { currentFat: Number(updatedEntry.fat) });
        }
        return { success: true, updated: true, entry: updatedEntry };
      }
    }

    // Automatically associate active lactation when available
    const activeLac = matchedAnimal
      ? findActiveLactationForAnimal(lactationRecordsRef.current, matchedAnimal)
      : null;

    const newEntry = {
      ...entry,
      id: entry.id || `MILK-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
      entryMode,
      date: entryDate,
      shift: entryShift,
      permanentAnimalId: matchedAnimal?.id || entry.permanentAnimalId || null,
      lactationId: entry.lactationId || activeLac?.id || null,
      lactationNo: entry.lactationNo ?? activeLac?.lactationNumber ?? (matchedAnimal?.lactationNo || null)
    };
    setMilkEntries(prev => [newEntry, ...prev]);
    fastPartialSave('milkEntries', [newEntry], 'prepend');
    dbService.saveMilkEntry(newEntry);

    // Keep animal's latest Fat % updated automatically
    if (matchedAnimal && Number(newEntry.fat) > 0) {
      updateAnimal(matchedAnimal.id, { currentFat: Number(newEntry.fat) });
    }
    return { success: true, entry: newEntry };
  };

  const addBulkMilkEntry = (bulkData) => {
    const timestamp = Date.now().toString().slice(-4);
    const date = bulkData.date || new Date().toISOString().split('T')[0];
    const shift = bulkData.shift || 'morning';
    const newEntries = [];

    if (Number(bulkData.cowMilk) > 0) {
      const cowEntry = {
        id: `MILK-COW-${timestamp}`,
        entryMode: 'bulk_total',
        bulkType: 'cow',
        date,
        shift,
        animalId: 'COW-BULK',
        animalName: 'Cow Total Yield (गाय कुल)',
        animalType: 'cow',
        quantity: Number(bulkData.cowMilk),
        fat: Number(bulkData.cowFat || 4.2),
        snf: Number(bulkData.cowSnf || 8.5),
        rate: Number(bulkData.cowRate || 55),
        recordedBy: bulkData.recordedBy || 'Dairy Manager',
        notes: bulkData.notes || ''
      };
      newEntries.push(cowEntry);
      dbService.saveMilkEntry(cowEntry);
    }

    if (Number(bulkData.buffaloMilk) > 0) {
      const bufEntry = {
        id: `MILK-BUF-${timestamp}`,
        entryMode: 'bulk_total',
        bulkType: 'buffalo',
        date,
        shift,
        animalId: 'BUF-BULK',
        animalName: 'Buffalo Total Yield (भैंस कुल)',
        animalType: 'buffalo',
        quantity: Number(bulkData.buffaloMilk),
        fat: Number(bulkData.buffaloFat || 7.0),
        snf: Number(bulkData.buffaloSnf || 9.0),
        rate: Number(bulkData.buffaloRate || 75),
        recordedBy: bulkData.recordedBy || 'Dairy Manager',
        notes: bulkData.notes || ''
      };
      newEntries.push(bufEntry);
      dbService.saveMilkEntry(bufEntry);
    }

    if (newEntries.length > 0) {
      setMilkEntries(prev => [...newEntries, ...prev]);
    }
  };

  const deleteMilkEntry = (id) => {
    setMilkEntries(prev => prev.filter(m => m.id !== id));
    dbService.deleteMilkEntry(id);
  };

  // ====================================================================
  // Lactation Management Actions (Non-destructive & Duplicate-Safe)
  // ====================================================================

  const saveAnimalMilkingProfile = (animalId, profileData) => {
    const animal = (animalsRef.current || []).find(a => a.id === animalId || a.tagNo === animalId);
    if (!animal) return { success: false, error: 'Animal not found' };

    const calvingDate = toIsoDate(profileData.calvingDate || profileData.lastCalvingDate) || null;
    // Milking automatically starts from Delivery / Calving Date unless a separate Milk Start Date is entered
    const milkStartDate = toIsoDate(profileData.milkStartDate) || calvingDate || null;
    const plannedDryDays = Number(profileData.plannedDryDays || getDefaultDryDays(animal.type));
    const plannedDryDate = toIsoDate(profileData.plannedDryDate)
      || (milkStartDate && plannedDryDays > 0 ? addDaysToDate(milkStartDate, plannedDryDays) : null);
    const lactationNo = Math.max(1, Number(profileData.lactationNo || animal.lactationNo || 1));
    const morningMilkingTime = profileData.morningMilkingTime || animal.morningMilkingTime || '05:30';
    const eveningMilkingTime = profileData.eveningMilkingTime || animal.eveningMilkingTime || '17:30';
    const status = profileData.status || animal.status || 'milking';
    const currentFat = profileData.currentFat !== undefined && profileData.currentFat !== ''
      ? Number(profileData.currentFat)
      : (animal.currentFat ?? 0);

    const animalPatch = {
      lastCalvingDate: calvingDate,
      milkStartDate,
      plannedDryDays,
      morningMilkingTime,
      eveningMilkingTime,
      lactationNo,
      status,
      currentFat,
      ...(status !== 'dry' ? { drySinceDate: null } : {})
    };
    updateAnimal(animal.id, animalPatch);

    // Ensure at most ONE active lactation record per animal (create or update cleanly)
    let savedLac = null;
    if (milkStartDate || calvingDate) {
      const existingActive = findActiveLactationForAnimal(lactationRecordsRef.current, animal);
      if (existingActive) {
        savedLac = normalizeLactationRecord({
          ...existingActive,
          tagNo: animal.tagNo,
          animalName: animal.name,
          animalType: animal.type,
          lactationNumber: lactationNo,
          calvingDate: calvingDate || existingActive.calvingDate,
          milkStartDate: milkStartDate || existingActive.milkStartDate,
          plannedDryDays,
          plannedDryDate,
          morningStartTime: morningMilkingTime,
          eveningStartTime: eveningMilkingTime,
          notes: profileData.notes !== undefined ? profileData.notes : existingActive.notes,
          updatedAt: new Date().toISOString()
        });
      } else {
        // Avoid duplicating an existing lactation number
        const sameNum = (lactationRecordsRef.current || []).find(
          l => l.animalId === animal.id && Number(l.lactationNumber) === lactationNo
        );
        if (sameNum) {
          savedLac = normalizeLactationRecord({
            ...sameNum,
            tagNo: animal.tagNo,
            animalName: animal.name,
            animalType: animal.type,
            calvingDate: calvingDate || sameNum.calvingDate,
            milkStartDate: milkStartDate || sameNum.milkStartDate,
            plannedDryDays,
            plannedDryDate,
            morningStartTime: morningMilkingTime,
            eveningStartTime: eveningMilkingTime,
            status: status === 'dry' ? 'dry' : 'active',
            notes: profileData.notes !== undefined ? profileData.notes : sameNum.notes,
            updatedAt: new Date().toISOString()
          });
        } else {
          savedLac = normalizeLactationRecord({
            id: `LAC-${animal.id.replace(/[^A-Z0-9]/gi, '')}-${lactationNo}-${Date.now().toString(36).slice(-4).toUpperCase()}`,
            animalId: animal.id,
            tagNo: animal.tagNo,
            animalName: animal.name,
            animalType: animal.type || 'buffalo',
            lactationNumber: lactationNo,
            calvingDate,
            milkStartDate,
            plannedDryDays,
            plannedDryDate,
            morningStartTime: morningMilkingTime,
            eveningStartTime: eveningMilkingTime,
            status: status === 'dry' ? 'dry' : 'active',
            notes: profileData.notes || '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
        }
      }

      setLactationRecords(prev => {
        const next = [savedLac, ...prev.filter(l => l.id !== savedLac.id)];
        safeSetItem('dairy_lactation_records', next);
        fastPartialSave('lactationRecords', next, 'replace');
        return next;
      });
      dbService.saveLactationRecord(savedLac).then(() => {
        setPendingLactationSyncCount(dbService.getPendingLactationSyncCount());
      });
    }

    return { success: true, lactation: savedLac };
  };

  const stopAnimalMilking = (animalId, stopData = {}) => {
    const animal = (animalsRef.current || []).find(a => a.id === animalId || a.tagNo === animalId);
    if (!animal) return { success: false, error: 'Animal not found' };

    const stopDate = toIsoDate(stopData.milkStopDate) || getTodayIso();
    const lastMorningMilk = Number(stopData.lastMorningMilk || 0);
    const lastEveningMilk = Number(stopData.lastEveningMilk || 0);
    const stopReason = stopData.reason || 'Planned Dry Period before Calving (प्रसव से पहले निर्धारित सूखा काल)';
    const stopRemarks = stopData.remarks || '';

    const activeLac = findActiveLactationForAnimal(lactationRecordsRef.current, animal);
    const milkStartDate = activeLac?.milkStartDate || toIsoDate(animal.milkStartDate) || toIsoDate(stopData.milkStartDate) || null;
    const totalLactationDays = milkStartDate ? calculateDaysInMilk(milkStartDate, stopDate) : Number(stopData.totalLactationDays || 0);
    const lacNumber = activeLac?.lactationNumber || Number(animal.lactationNo || 1);

    const closedLac = normalizeLactationRecord({
      ...(activeLac || {}),
      id: activeLac?.id || `LAC-${animal.id.replace(/[^A-Z0-9]/gi, '')}-${lacNumber}-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      animalId: animal.id,
      tagNo: animal.tagNo,
      animalName: animal.name,
      animalType: animal.type || 'buffalo',
      lactationNumber: lacNumber,
      calvingDate: activeLac?.calvingDate || toIsoDate(animal.lastCalvingDate) || null,
      milkStartDate,
      milkStopDate: stopDate,
      lastMorningMilk,
      lastEveningMilk,
      totalLactationDays,
      stopReason,
      stopRemarks,
      morningStartTime: activeLac?.morningStartTime || animal.morningMilkingTime || '05:30',
      eveningStartTime: activeLac?.eveningStartTime || animal.eveningMilkingTime || '17:30',
      status: 'dry',
      updatedAt: new Date().toISOString()
    });

    // Save closed lactation (preserves all previous records!)
    setLactationRecords(prev => {
      const next = [closedLac, ...prev.filter(l => l.id !== closedLac.id)];
      safeSetItem('dairy_lactation_records', next);
      fastPartialSave('lactationRecords', next, 'replace');
      return next;
    });
    dbService.saveLactationRecord(closedLac).then(() => {
      setPendingLactationSyncCount(dbService.getPendingLactationSyncCount());
    });

    // Update animal status to DRY and set drySinceDate
    updateAnimal(animal.id, {
      status: 'dry',
      drySinceDate: stopDate,
      milkStartDate: milkStartDate || animal.milkStartDate || null
    });

    // Optionally record last morning/evening milk entries if > 0 and not already entered for that date/shift
    if (stopData.logFinalMilk !== false) {
      if (lastMorningMilk > 0) {
        addMilkEntry({
          entryMode: 'animal_wise',
          animalId: animal.tagNo,
          permanentAnimalId: animal.id,
          animalName: animal.name,
          animalType: animal.type || 'buffalo',
          date: stopDate,
          shift: 'morning',
          quantity: lastMorningMilk,
          fat: Number(animal.currentFat || 0),
          snf: 0,
          rate: 0,
          lactationId: closedLac.id,
          lactationNo: closedLac.lactationNumber,
          notes: 'Final milking before dry period'
        });
      }
      if (lastEveningMilk > 0) {
        addMilkEntry({
          entryMode: 'animal_wise',
          animalId: animal.tagNo,
          permanentAnimalId: animal.id,
          animalName: animal.name,
          animalType: animal.type || 'buffalo',
          date: stopDate,
          shift: 'evening',
          quantity: lastEveningMilk,
          fat: Number(animal.currentFat || 0),
          snf: 0,
          rate: 0,
          lactationId: closedLac.id,
          lactationNo: closedLac.lactationNumber,
          notes: 'Final milking before dry period'
        });
      }
    }

    return { success: true, lactation: closedLac };
  };

  const startNewLactation = (animalId, newLacData = {}) => {
    const animal = (animalsRef.current || []).find(a => a.id === animalId || a.tagNo === animalId);
    if (!animal) return { success: false, error: 'Animal not found' };

    const calvingDate = toIsoDate(newLacData.calvingDate) || getTodayIso();
    const milkStartDate = toIsoDate(newLacData.milkStartDate) || calvingDate;
    const morningStartTime = newLacData.morningStartTime || animal.morningMilkingTime || '05:30';
    const eveningStartTime = newLacData.eveningStartTime || animal.eveningMilkingTime || '17:30';
    const plannedDryDays = Number(newLacData.plannedDryDays || getDefaultDryDays(animal.type));
    const plannedDryDate = toIsoDate(newLacData.plannedDryDate)
      || (milkStartDate && plannedDryDays > 0 ? addDaysToDate(milkStartDate, plannedDryDays) : null);

    // Ensure unique incremented lactation number (never overwrites previous lactations!)
    const suggestedNo = getNextLactationNumber(lactationRecordsRef.current, animal);
    const requestedNo = Number(newLacData.lactationNumber || suggestedNo);
    const existingNums = new Set(
      (lactationRecordsRef.current || [])
        .filter(l => l.animalId === animal.id)
        .map(l => Number(l.lactationNumber))
    );
    const finalLacNo = existingNums.has(requestedNo) ? suggestedNo : Math.max(1, requestedNo);

    // If an old active lactation still exists, archive it cleanly so we NEVER have duplicate active lactations!
    const existingActive = findActiveLactationForAnimal(lactationRecordsRef.current, animal);
    const archivedPrev = existingActive
      ? normalizeLactationRecord({
          ...existingActive,
          milkStopDate: existingActive.milkStopDate || calvingDate,
          totalLactationDays: existingActive.milkStartDate
            ? calculateDaysInMilk(existingActive.milkStartDate, existingActive.milkStopDate || calvingDate)
            : existingActive.totalLactationDays,
          stopReason: existingActive.stopReason || 'Auto-closed upon new calving / lactation',
          status: 'completed',
          updatedAt: new Date().toISOString()
        })
      : null;

    const newLac = normalizeLactationRecord({
      id: `LAC-${animal.id.replace(/[^A-Z0-9]/gi, '')}-${finalLacNo}-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      animalId: animal.id,
      tagNo: animal.tagNo,
      animalName: animal.name,
      animalType: animal.type || 'buffalo',
      lactationNumber: finalLacNo,
      calvingDate,
      milkStartDate,
      milkStopDate: null,
      plannedDryDays,
      plannedDryDate,
      morningStartTime,
      eveningStartTime,
      status: 'active',
      notes: newLacData.notes || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    setLactationRecords(prev => {
      let next = prev.filter(l => l.id !== newLac.id);
      if (archivedPrev) {
        next = next.map(l => (l.id === archivedPrev.id ? archivedPrev : l));
      }
      next = [newLac, ...next];
      safeSetItem('dairy_lactation_records', next);
      fastPartialSave('lactationRecords', next, 'replace');
      return next;
    });

    if (archivedPrev) {
      dbService.saveLactationRecord(archivedPrev);
    }
    dbService.saveLactationRecord(newLac).then(() => {
      setPendingLactationSyncCount(dbService.getPendingLactationSyncCount());
    });

    // Update animal profile to MILKING with new lactation number & dates
    updateAnimal(animal.id, {
      status: 'milking',
      lactationNo: finalLacNo,
      lastCalvingDate: calvingDate,
      milkStartDate,
      drySinceDate: null,
      morningMilkingTime: morningStartTime,
      eveningMilkingTime: eveningStartTime,
      plannedDryDays
    });

    return { success: true, lactation: newLac, archivedPrevious: archivedPrev };
  };

  const updateLactationRecord = (id, updatedFields) => {
    let updated = null;
    setLactationRecords(prev => {
      const next = prev.map(l => {
        if (l.id !== id) return l;
        // Preserve immutable identity: id, animalId, lactationNumber, createdAt
        updated = normalizeLactationRecord({
          ...l,
          ...updatedFields,
          id: l.id,
          animalId: l.animalId,
          lactationNumber: l.lactationNumber,
          createdAt: l.createdAt,
          updatedAt: new Date().toISOString()
        });
        dbService.saveLactationRecord(updated).then(() => {
          setPendingLactationSyncCount(dbService.getPendingLactationSyncCount());
        });
        return updated;
      });
      safeSetItem('dairy_lactation_records', next);
      fastPartialSave('lactationRecords', next, 'replace');
      return next;
    });
    return updated;
  };

  // 🏭 Dairy Sale Actions (Sale to Dairy Plant / Chilling Center)
  const addDairySale = (saleData) => {
    const isFatOnly = saleData.pricingMode === 'fat_only' || (!saleData.snf && saleData.snf !== 0);
    const calculatedRate = saleData.rate || calculateRateFromMaster(
      saleData.fat, 
      isFatOnly ? null : saleData.snf, 
      saleData.milkType || 'buffalo', 
      saleData.pricingMode, 
      saleData.appliedFatRate || saleData.customFatRate
    );
    const qty = Number(saleData.quantity) || 0;
    const totalAmount = Math.round(qty * calculatedRate);

    const newSale = {
      ...saleData,
      id: `DSALE-${Date.now().toString().slice(-4)}`,
      date: saleData.date || new Date().toISOString().split('T')[0],
      quantity: qty,
      fat: Number(saleData.fat) || 0,
      snf: isFatOnly ? null : (Number(saleData.snf) || null),
      pricingMode: saleData.pricingMode || (isFatOnly ? 'fat_only' : 'fat_snf'),
      rate: Number(calculatedRate),
      totalAmount,
      slipNo: saleData.slipNo || `SLIP-${Date.now().toString().slice(-4)}`,
      dairyName: saleData.dairyName || 'HARIHAR DAIRY',
      status: saleData.status || 'completed'
    };

    setDairySales(prev => [newSale, ...prev]);
    fastPartialSave('dairySales', [newSale], 'prepend');
    dbService.saveDairySale(newSale);

    // Auto-save dairy name to centers list if new
    if (newSale.dairyName) {
      addDairyCenter(newSale.dairyName);
    }
  };

  const deleteDairySale = (id) => {
    setDairySales(prev => prev.filter(s => s.id !== id));
    dbService.deleteDairySale(id);
  };

  const updateDairySale = (id, updatedFields) => {
    let updatedObj = null;
    setDairySales(prev => prev.map(s => {
      if (s.id === id) {
        const qty = updatedFields.quantity !== undefined ? Number(updatedFields.quantity) : Number(s.quantity || 0);
        const rate = updatedFields.rate !== undefined ? Number(updatedFields.rate) : Number(s.rate || 0);
        const totalAmount = updatedFields.totalAmount !== undefined 
          ? Number(updatedFields.totalAmount) 
          : Math.round(qty * rate * 100) / 100;
        
        updatedObj = {
          ...s,
          ...updatedFields,
          quantity: qty,
          rate,
          totalAmount
        };
        dbService.saveDairySale(updatedObj);
        return updatedObj;
      }
      return s;
    }));
    return updatedObj;
  };

  const recalculateDairySalesWithMasterRate = (customConfig = null, fromDate = null) => {
    const cfg = customConfig || rateMasterConfig;
    const bufRate = Number(cfg.buffaloFatRate) || 9.40;
    const cowRate = Number(cfg.cowFatRate) || 8.50;

    let count = 0;
    setDairySales(prev => {
      const updated = prev.map(s => {
        if (fromDate && s.date < fromDate) return s;
        const fatVal = Number(s.fat) || 0;
        if (fatVal > 0) {
          const ratePerFat = s.milkType === 'cow' ? cowRate : bufRate;
          const newRate = Number((fatVal * ratePerFat).toFixed(2));
          const newTotal = Math.round((Number(s.quantity) || 0) * newRate);
          count++;
          return {
            ...s,
            pricingMode: 'fat_only',
            snf: null,
            appliedFatRate: ratePerFat,
            rate: newRate,
            totalAmount: newTotal
          };
        }
        return s;
      });
      safeSetItem('dairy_plant_sales', updated);
      dbService.saveDatabase({ dairySales: updated });
      return updated;
    });
    return count;
  };

  const addDairyCenter = (name) => {
    const trimmed = typeof name === 'string' ? name.trim() : name?.name?.trim();
    if (!trimmed) return null;
    let found = null;
    setDairyCenters(prev => {
      const exists = prev.find(d => d.name.toLowerCase() === trimmed.toLowerCase());
      if (exists) {
        found = exists;
        return prev;
      }
      const newCenter = {
        id: `DC-${Date.now().toString().slice(-4)}`,
        name: trimmed
      };
      found = newCenter;
      return [...prev, newCenter];
    });
    return found;
  };

  const deleteDairyCenter = (idOrName) => {
    setDairyCenters(prev => prev.filter(d => d.id !== idOrName && d.name !== idOrName));
  };

  // Customer Actions
  const addCustomer = (customer) => {
    const newCust = {
      ...customer,
      id: customer.id || `CUST-${Date.now().toString().slice(-4)}`,
      balance: Number(customer.balance) || 0,
      advance: Number(customer.advance) || 0,
      status: 'active',
      joinedDate: customer.joinedDate || new Date().toISOString().split('T')[0]
    };
    setCustomers(prev => {
      const updated = [newCust, ...prev];
      fastPartialSave('customers', [newCust], 'prepend');
      return updated;
    });
    dbService.saveCustomer(newCust);
    return newCust;
  };

  const updateCustomer = (id, updatedFields) => {
    setCustomers(prev => {
      const updatedList = prev.map(c => {
        if (c.id === id) {
          const updated = { ...c, ...updatedFields };
          dbService.saveCustomer(updated);
          return updated;
        }
        return c;
      });
      fastPartialSave('customers', updatedList, 'replace');
      return updatedList;
    });
  };

  const deleteCustomer = (id) => {
    setCustomers(prev => {
      const filtered = prev.filter(c => c.id !== id);
      fastPartialSave('customers', filtered, 'replace');
      return filtered;
    });
    dbService.deleteCustomer(id);
  };

  // 👥 Customer Sales & Google Form / Sheet Sync Engine
  const syncGoogleSheetCustomerSales = useCallback((importedRows, sourceTag = 'Google Sheets') => {
    const dateToday = new Date().toISOString().split('T')[0];
    const newSales = [];
    const newTransactions = [];
    const newRowKeys = [];
    let updatedCustomerList = [...customers];

    const existingKeySet = new Set(syncedRowKeys);
    // Index current customerSales to guarantee zero duplicates across database and sheet
    customerSales.forEach(s => {
      const sName = (s.customerName || '').toLowerCase().trim();
      const sDate = (s.date || '').trim();
      const sShift = (s.shift || 'morning').toLowerCase();
      const sQty = Number(s.quantity || 0);
      existingKeySet.add(`${sName}_${sDate}_${sShift}_${sQty}`);
    });

    // Fast O(1) customer map
    const customerMap = new Map();
    updatedCustomerList.forEach(c => {
      if (c.name) customerMap.set(c.name.toLowerCase().trim(), c);
      if (c.mobile) customerMap.set(String(c.mobile).trim(), c);
    });

    importedRows.forEach((row, idx) => {
      const name = (row.customerName || row.name || '').trim();
      if (!name) return;

      const qty = parseFloat(row.quantity || row.liters || row.qty) || 0;
      const rate = parseFloat(row.rate || row.price) || 70;
      const amount = Number(row.amount || Math.round(qty * rate));
      const shift = ((row.shift || 'morning').toLowerCase().includes('ev') || (row.shift || '').includes('शाम')) ? 'evening' : 'morning';
      const date = row.date || dateToday;
      const mobile = (row.mobile || row.phone || '').toString().trim();
      const address = (row.address || '').trim();
      const milkType = (row.milkType || 'cow').toLowerCase().includes('buf') || (row.milkType || '').includes('भैंस') ? 'buffalo' : 'cow';
      const timestamp = row.timestamp || '';

      // Generate distinct fingerprints for exact duplicate prevention
      const baseKey = `${name.toLowerCase()}_${date}_${shift}_${qty}`;
      if (existingKeySet.has(baseKey)) {
        return; // Already in Supabase / customerSales! Skip to prevent duplication!
      }
      if (timestamp && existingKeySet.has(`${baseKey}_${timestamp.toLowerCase()}`)) {
        return; // Already imported previously with timestamp!
      }

      const cashAmt = Number(row.cashPayment) || 0;

      if (qty > 0 || cashAmt > 0) {
        existingKeySet.add(baseKey);
        newRowKeys.push(baseKey);

        // Find or Auto-Create Customer Profile
        let existingCust = customerMap.get(name.toLowerCase()) || (mobile ? customerMap.get(mobile) : null);

        if (!existingCust) {
          existingCust = {
            id: `CUST-${Date.now().toString().slice(-4)}-${idx}`,
            name,
            mobile,
            address,
            milkType,
            morningQty: shift === 'morning' ? qty : 0,
            eveningQty: shift === 'evening' ? qty : 0,
            rate,
            balance: Math.max(0, amount - cashAmt),
            advance: Math.max(0, cashAmt - amount),
            status: 'active',
            joinedDate: date
          };
          customerMap.set(name.toLowerCase(), existingCust);
          if (mobile) customerMap.set(mobile, existingCust);
          updatedCustomerList.unshift(existingCust);
        } else {
          // Update customer balance & contact info
          const currentBal = Number(existingCust.balance) || 0;
          const currentAdv = Number(existingCust.advance) || 0;
          const netChange = amount - cashAmt;
          let newBal = currentBal;
          let newAdv = currentAdv;

          if (netChange >= 0) {
            if (newAdv >= netChange) {
              newAdv -= netChange;
            } else {
              newBal += (netChange - newAdv);
              newAdv = 0;
            }
          } else {
            const paymentSurplus = Math.abs(netChange);
            if (newBal >= paymentSurplus) {
              newBal -= paymentSurplus;
            } else {
              newAdv += (paymentSurplus - newBal);
              newBal = 0;
            }
          }

          existingCust.balance = newBal;
          existingCust.advance = newAdv;
          if (mobile) existingCust.mobile = mobile;
          if (address) existingCust.address = address;
        }

        // Add Customer Sale if quantity > 0
        if (qty > 0) {
          const saleItem = {
            id: `CSALE-${Date.now().toString().slice(-4)}-${idx}`,
            customerName: name,
            customerId: existingCust.id,
            date,
            shift,
            quantity: qty,
            rate,
            amount,
            source: sourceTag
          };
          newSales.push(saleItem);

          // Add Delivery Ledger Transaction
          newTransactions.push({
            id: `TXN-DELIV-${Date.now().toString().slice(-4)}-${idx}`,
            customerId: existingCust.id,
            customerName: name,
            date,
            type: 'milk_supply',
            shift,
            liters: qty,
            rate,
            amount,
            balanceAfter: (Number(existingCust.balance) || 0) + amount,
            note: `${sourceTag} Auto-Sync: ${shift === 'morning' ? 'Morning (सुबह)' : 'Evening (शाम)'} (${qty} L @ ₹${rate})`
          });
        }

        // Add Cash Payment Transaction if cashAmt > 0
        if (cashAmt > 0) {
          newTransactions.push({
            id: `TXN-PMT-${Date.now().toString().slice(-4)}-${idx}`,
            customerId: existingCust.id,
            customerName: name,
            date,
            type: 'payment_received',
            liters: 0,
            rate: 0,
            amount: cashAmt,
            paymentMode: 'cash',
            balanceAfter: 0,
            note: `${sourceTag} Cash Payment (${date})`
          });
        }
      }
    });

    if (newSales.length > 0 || newTransactions.length > 0) {
      setCustomers([...updatedCustomerList]);
      if (newSales.length > 0) {
        setCustomerSales(prev => [...newSales, ...prev]);
        dbService.saveCustomerSalesBulk(newSales);
      }
      if (newTransactions.length > 0) {
        setCustomerTransactions(prev => [...newTransactions, ...prev]);
      }
      setSyncedRowKeys(prev => [...new Set([...prev, ...newRowKeys])]);
      safeSetItem('dairy_customers', updatedCustomerList);
    }

    return newSales.length;
  }, [customers, customerSales, syncedRowKeys]);

  // Direct Customer Sale Action (Single manual entry)
  const addCustomerSale = (saleData) => {
    const qty = Number(saleData.quantity) || 0;
    const rate = Number(saleData.rate) || 70;
    const amount = Number(saleData.amount) || Math.round(qty * rate);
    const d = new Date();
    const localToday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const date = saleData.date || localToday;
    const shift = saleData.shift || 'morning';
    const customerName = saleData.customerName || 'ग्राहक';

    const newSale = {
      id: `CSALE-${Date.now().toString().slice(-4)}`,
      customerId: saleData.customerId || '',
      customerName,
      date,
      shift,
      quantity: qty,
      rate,
      amount,
      source: saleData.source || 'Direct Entry'
    };

    setCustomerSales(prev => [newSale, ...prev]);
    fastPartialSave('customerSales', [newSale], 'prepend');
    dbService.saveCustomerSale(newSale);

    // If customer matches existing customer, update their ledger & balance
    const existingCust = customers.find(c => (saleData.customerId && c.id === saleData.customerId) || c.name.toLowerCase() === customerName.toLowerCase());
    if (existingCust) {
      const newBal = (Number(existingCust.balance) || 0) + amount;
      updateCustomer(existingCust.id, { balance: newBal });

      const newTxn = {
        id: `TXN-${Date.now().toString().slice(-4)}`,
        customerId: existingCust.id,
        customerName: existingCust.name,
        date,
        type: 'milk_supply',
        shift,
        liters: qty,
        rate,
        amount,
        balanceAfter: newBal,
        note: `दूध बिक्री (${shift === 'morning' ? 'सुबह' : 'शाम'}) - ${qty} L @ ₹${rate}`
      };
      setCustomerTransactions(prev => [newTxn, ...prev]);
      fastPartialSave('customerTransactions', [newTxn], 'prepend');
      dbService.saveTransaction(newTxn);
    }

    return newSale;
  };

  const deleteCustomerSale = (id) => {
    setCustomerSales(prev => {
      const filtered = prev.filter(s => s.id !== id);
      fastPartialSave('customerSales', filtered, 'replace');
      return filtered;
    });
    dbService.deleteCustomerSale(id);
  };

  const updateCustomerSale = (id, updatedFields) => {
    let updatedObj = null;
    setCustomerSales(prev => {
      const updatedList = prev.map(s => {
        if (s.id === id) {
          const qty = updatedFields.quantity !== undefined ? Number(updatedFields.quantity) : Number(s.quantity || 0);
          const rate = updatedFields.rate !== undefined ? Number(updatedFields.rate) : Number(s.rate || 0);
          const amount = updatedFields.amount !== undefined 
            ? Number(updatedFields.amount) 
            : Math.round(qty * rate * 100) / 100;

          updatedObj = {
            ...s,
            ...updatedFields,
            quantity: qty,
            rate,
            amount
          };
          dbService.saveCustomerSale(updatedObj);
          return updatedObj;
        }
        return s;
      });
      fastPartialSave('customerSales', updatedList, 'replace');
      return updatedList;
    });
    return updatedObj;
  };

  // 🔄 Smart CSV & Google Sheet Parser
  const parseGoogleSheetCSV = (csvText) => {
    if (!csvText || typeof csvText !== 'string') return [];

    const lines = csvText.trim().split(/\r?\n/);
    if (lines.length < 2) return [];

    // Parse CSV line taking quotes into account
    const parseCSVLine = (text) => {
      const result = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '"') {
          inQuotes = !inQuotes;
        } else if (c === ',' && !inQuotes) {
          result.push(cur.trim());
          cur = '';
        } else {
          cur += c;
        }
      }
      result.push(cur.trim());
      return result;
    };

    const headers = parseCSVLine(lines[0]).map(h => h.toLowerCase().replace(/['"]+/g, '').trim());
    
    // Precise column resolution: exact matches prioritized over substring collision (e.g. avoids 'timestamp' matching 'date' or 'time')
    const dateIdx = headers.findIndex(h => h === 'date' || h === 'दिनांक' || h === 'तारीख' || (h.includes('date') && !h.includes('candidate')));
    const shiftIdx = headers.findIndex(h => h === 'delivery time' || h.includes('shift') || h.includes('शिफ्ट') || (h.includes('time') && !h.includes('timestamp')));
    const nameIdx = headers.findIndex(h => h.includes('customer name') || h === 'name' || h.includes('ग्राहक') || h.includes('नाम'));
    const otherCustIdx = headers.findIndex(h => h.includes('other customer') || h.includes('other'));
    const qtyIdx = headers.findIndex(h => h.includes('how much milk') || h.includes('quantity') || h.includes('liters') || h.includes('qty') || h.includes('दूध'));
    const rateIdx = headers.findIndex(h => h === 'rate' || h === 'price' || h.includes('दर') || h.includes('मूल्य'));
    const totalPaymentIdx = headers.findIndex(h => h.includes('total payment') || h.includes('total amount') || h.includes('amount') || h.includes('कुल भुगतान') || h.includes('राशि'));
    const cashPmtIdx = headers.findIndex(h => h.includes('cash payment') || h.includes('cash') || h.includes('नगद'));
    const mobileIdx = headers.findIndex(h => h.includes('mobile') || h.includes('phone') || h.includes('मोबाइल') || h.includes('फोन'));
    const addressIdx = headers.findIndex(h => h.includes('address') || h.includes('पता') || h.includes('village'));
    const typeIdx = headers.findIndex(h => h.includes('गाय/भैंस') || h.includes('breed') || h.includes('cow/buffalo'));
    const timestampIdx = headers.findIndex(h => h === 'timestamp');
    const col1Idx = headers.findIndex(h => h.includes('column 1') || h === 'id' || h === 'delivery_id');

    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCSVLine(lines[i]);
      if (cols.length < 2) continue;

      let name = (nameIdx !== -1 ? cols[nameIdx] : cols[0]) || '';
      const otherName = otherCustIdx !== -1 ? (cols[otherCustIdx] || '').trim() : '';
      if (name.toUpperCase() === 'OTHER CUSTOMER' || !name) {
        if (otherName) {
          name = otherName;
        }
      }
      name = name.replace(/\s+/g, ' ').trim();
      if (!name || name.toLowerCase().includes('name') || name.toLowerCase().includes('नाम')) continue;

      let qty = 0;
      if (qtyIdx !== -1) {
        qty = parseFloat(cols[qtyIdx]?.replace(/[^0-9.]/g, '')) || 0;
      } else if (cols.length >= 2) {
        qty = parseFloat(cols[1]?.replace(/[^0-9.]/g, '')) || 0;
      }

      let rate = 70;
      let totalAmountFromSheet = null;
      if (totalPaymentIdx !== -1 && cols[totalPaymentIdx]) {
        totalAmountFromSheet = parseFloat(cols[totalPaymentIdx]?.replace(/[^0-9.]/g, '')) || null;
      }

      if (rateIdx !== -1) {
        rate = parseFloat(cols[rateIdx]?.replace(/[^0-9.]/g, '')) || 70;
      } else if (totalAmountFromSheet && qty > 0) {
        rate = Number((totalAmountFromSheet / qty).toFixed(2)) || 70;
      }
      if (!rate || isNaN(rate)) {
        rate = 70;
      }
      const finalAmount = totalAmountFromSheet && totalAmountFromSheet > 0 ? totalAmountFromSheet : Number((qty * rate).toFixed(2));

      let cashPayment = 0;
      if (cashPmtIdx !== -1 && cols[cashPmtIdx]) {
        cashPayment = parseFloat(cols[cashPmtIdx]?.replace(/[^0-9.]/g, '')) || 0;
      }

      let shift = 'morning';
      if (shiftIdx !== -1) {
        const s = (cols[shiftIdx] || '').toLowerCase();
        if (s.includes('ev') || s.includes('शाम') || s.includes('night') || s.includes('pm')) {
          shift = 'evening';
        }
      }

      let date = new Date().toISOString().split('T')[0];
      if (dateIdx !== -1 && cols[dateIdx]) {
        const rawDate = cols[dateIdx];
        // Handle common date formats e.g. YYYY-MM-DD or M/D/YYYY or DD/MM/YYYY
        if (rawDate.includes('/')) {
          const parts = rawDate.split(' ')[0].split('/');
          if (parts.length === 3) {
            const y = parts[2].length === 4 ? parts[2] : `20${parts[2]}`;
            const m = parts[0].padStart(2, '0');
            const d = parts[1].padStart(2, '0');
            date = `${y}-${m}-${d}`;
          }
        } else if (rawDate.match(/^\d{4}-\d{2}-\d{2}/)) {
          date = rawDate.split(' ')[0];
        }
      }

      const mobile = mobileIdx !== -1 ? cols[mobileIdx]?.replace(/[^0-9]/g, '') : '';
      const address = addressIdx !== -1 ? cols[addressIdx] : '';
      const milkType = typeIdx !== -1 ? (cols[typeIdx].includes('भैंस') || cols[typeIdx].toLowerCase().includes('buf') ? 'buffalo' : 'cow') : 'cow';
      const timestamp = timestampIdx !== -1 ? cols[timestampIdx] : '';
      const deliveryId = col1Idx !== -1 && cols[col1Idx] ? parseInt(cols[col1Idx].replace(/\D/g, '')) || null : null;

      if (name && (qty > 0 || cashPayment > 0)) {
        rows.push({
          customerName: name,
          quantity: qty,
          rate,
          amount: finalAmount,
          cashPayment,
          shift,
          date,
          mobile,
          address,
          milkType,
          timestamp,
          deliveryId
        });
      }
    }

    return rows;
  };

  // 🚀 Fetch and Live Sync Google Sheets
  const fetchAndSyncGoogleSheet = async (overrideUrl = null) => {
    const targetUrl = (overrideUrl || googleSheetsConfig.sheetUrl || '').trim();
    if (!targetUrl) {
      return { success: false, message: 'No Google Sheet URL configured.' };
    }

    setGoogleSheetsConfig(prev => ({ ...prev, lastSyncStatus: 'syncing', lastSyncMessage: 'Fetching Google Sheet...' }));

    try {
      let csvText = '';
      try {
        const response = await fetch('/api/sync-sheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sheetUrl: targetUrl })
        });
        if (response.ok) {
          const resData = await response.json();
          if (resData && resData.csvText) {
            csvText = resData.csvText;
          }
        }
      } catch (backendErr) {
        // Backend not available (e.g. static hosting on Vercel/Netlify)
      }

      // Fallback: Direct Google fetch from browser
      if (!csvText) {
        const idMatch = targetUrl.match(/\/d\/([^\/\?#&]+)/);
        const gidMatch = targetUrl.match(/[?#&]gid=([0-9]+)/);
        if (idMatch) {
          const sheetId = decodeURIComponent(idMatch[1]);
          const gid = gidMatch ? gidMatch[1] : '787113179';
          try {
            const expRes = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`);
            if (expRes.ok) {
              csvText = await expRes.text();
            }
          } catch (e) {}

          if (!csvText) {
            const tabName = googleSheetsConfig.tabName || 'CUSTOMER INTRY';
            const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabName)}`;
            const gvizRes = await fetch(gvizUrl);
            if (gvizRes.ok) {
              csvText = await gvizRes.text();
            }
          }
        }
      }

      if (!csvText) {
        throw new Error('Failed to fetch Google Sheet. Please check your sheet link.');
      }

      const parsedRows = parseGoogleSheetCSV(csvText);

      if (parsedRows.length === 0) {
        const msg = 'Sheet connected successfully, but no new valid rows found.';
        setGoogleSheetsConfig(prev => ({
          ...prev,
          lastSyncTime: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          lastSyncStatus: 'success',
          lastSyncMessage: msg,
          lastSyncCount: 0
        }));
        showSyncNotification({
          type: 'info',
          title: 'Google Sheet सिंक स्थिति',
          message: 'शीट में कोई नई प्रविष्टि नहीं मिली',
          details: 'डेटाबेस पहले से पूर्णतः अप-टू-डेट है'
        });
        return { success: true, count: 0, message: msg, rows: [] };
      }

      const newCount = syncGoogleSheetCustomerSales(parsedRows, 'Google Form / Sheets');
      const skippedCount = Math.max(0, parsedRows.length - newCount);

      const successMsg = `Synced ${newCount} new records (${parsedRows.length} total rows in Sheet)`;
      setGoogleSheetsConfig(prev => ({
        ...prev,
        lastSyncTime: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        lastSyncStatus: 'success',
        lastSyncMessage: successMsg,
        lastSyncCount: newCount
      }));

      showSyncNotification({
        type: newCount > 0 ? 'success' : 'info',
        title: newCount > 0 ? '✓ सिंक सफल (Sync Successful)' : '✓ डेटाबेस अप-टू-डेट (Up to Date)',
        message: newCount > 0 ? `${newCount} नए रिकॉर्ड्स सफलतापूर्वक जुड़े` : 'सभी रिकॉर्ड्स पहले से मौजूद हैं',
        details: `${parsedRows.length} पंक्तियाँ जांची गईं (${skippedCount} डुप्लीकेट/पुराने रिकॉर्ड्स सुरक्षित रखे गए)`
      });

      return {
        success: true,
        count: newCount,
        message: successMsg,
        rows: parsedRows
      };
    } catch (err) {
      const errMsg = err.message || 'Error connecting to Google Sheet.';
      setGoogleSheetsConfig(prev => ({
        ...prev,
        lastSyncTime: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        lastSyncStatus: 'error',
        lastSyncMessage: errMsg
      }));
      showSyncNotification({
        type: 'danger',
        title: 'सिंक विफल (Sync Failed)',
        message: 'Google Sheet से कनेक्ट नहीं हो सका',
        details: errMsg
      });
      return { success: false, error: errMsg };
    }
  };

  fetchAndSyncGoogleSheetRef.current = fetchAndSyncGoogleSheet;

  const updateGoogleSheetsConfig = (newConfig) => {
    setGoogleSheetsConfig(prev => ({ ...prev, ...newConfig }));
  };

  // Background Automatic Polling Timer for Google Sheets Live Sync (Only when user explicitly enables it)
  useEffect(() => {
    if (!googleSheetsConfig.autoSyncEnabled || !googleSheetsConfig.sheetUrl) return;

    // Set recurring timer: minimum 10 minutes interval, pauses when tab is hidden
    const intervalMs = Math.max(10, googleSheetsConfig.syncInterval || 15) * 60 * 1000;
    const intervalTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        return; // Skip syncing if tab is minimized or in background
      }
      fetchAndSyncGoogleSheet();
    }, intervalMs);

    return () => {
      clearInterval(intervalTimer);
    };
  }, [googleSheetsConfig.autoSyncEnabled, googleSheetsConfig.sheetUrl, googleSheetsConfig.syncInterval]);

  // Customer Delivery & Payments
  const recordCustomerDelivery = (customerId, arg2, arg3 = null, arg4 = null, arg5 = null) => {
    const customer = customers.find(c => c.id === customerId);
    if (!customer) return;

    let shift = 'morning';
    let qty = 0;
    let customDate = null;
    let customRate = null;

    if (typeof arg2 === 'number' || (!isNaN(Number(arg2)) && (arg4 === 'morning' || arg4 === 'evening'))) {
      // Called as (customerId, qty, customDate, shift, customRate)
      qty = Number(arg2);
      customDate = arg3;
      shift = arg4 || 'morning';
      customRate = arg5 !== null ? Number(arg5) : null;
    } else {
      // Called as (customerId, shift, qty, customDate, customRate)
      shift = arg2 || 'morning';
      qty = arg3 !== null ? Number(arg3) : null;
      customDate = arg4;
      customRate = arg5 !== null ? Number(arg5) : null;
    }

    const rate = customRate !== null && !isNaN(customRate) ? customRate : (Number(customer.rate) || 70);
    const finalQty = qty !== null ? qty : (shift === 'morning' ? customer.morningQty : customer.eveningQty);
    if (finalQty <= 0) return;

    const totalCost = Math.round(finalQty * rate);
    const newBalance = (Number(customer.balance) || 0) + totalCost;
    const d = new Date();
    const localToday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const date = customDate || localToday;

    updateCustomer(customerId, { balance: newBalance });

    const newTxn = {
      id: `TXN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      customerId,
      customerName: customer.name,
      date,
      type: 'milk_supply',
      shift,
      liters: finalQty,
      rate,
      amount: totalCost,
      balanceAfter: newBalance,
      note: `${shift === 'morning' ? 'Morning (सुबह)' : 'Evening (शाम)'} Delivery (${finalQty} L @ ₹${rate})`
    };
    setCustomerTransactions(prev => [newTxn, ...prev]);
    fastPartialSave('customerTransactions', [newTxn], 'prepend');
    dbService.saveTransaction(newTxn);

    // Also record into customerSales
    const newSale = {
      id: `CSALE-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      customerId: customer.id,
      customerName: customer.name,
      date,
      shift,
      quantity: finalQty,
      rate,
      amount: totalCost,
      source: 'Direct Entry'
    };
    setCustomerSales(prev => [newSale, ...prev]);
    fastPartialSave('customerSales', [newSale], 'prepend');
    dbService.saveCustomerSale(newSale);
  };

  const recordCustomerPayment = (customerId, amount, paymentMode = 'cash', note = '', customDate = null) => {
    const customer = customers.find(c => c.id === customerId);
    if (!customer) return;

    const amt = Number(amount);
    if (isNaN(amt) || amt <= 0) return;

    const currentBal = Number(customer.balance) || 0;
    const currentAdv = Number(customer.advance) || 0;
    const newBalance = Math.max(0, currentBal - amt);
    const newAdvance = amt > currentBal ? currentAdv + (amt - currentBal) : currentAdv;
    const d = new Date();
    const localToday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const date = customDate || localToday;

    updateCustomer(customerId, {
      balance: newBalance,
      advance: newAdvance
    });

    const newTxn = {
      id: `TXN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      customerId,
      customerName: customer.name,
      date,
      type: 'payment_received',
      liters: 0,
      rate: 0,
      amount: amt,
      paymentMode,
      balanceAfter: newBalance,
      note: note || `Payment Received (${(paymentMode || 'cash').toUpperCase()})`
    };
    setCustomerTransactions(prev => [newTxn, ...prev]);
    fastPartialSave('customerTransactions', [newTxn], 'prepend');
    dbService.saveTransaction(newTxn);
  };

  // Expense Actions
  const addExpense = (expense) => {
    const newExp = {
      ...expense,
      id: `EXP-${Date.now().toString().slice(-4)}`,
      amount: Number(expense.amount),
      date: expense.date || new Date().toISOString().split('T')[0]
    };
    setExpenses(prev => [newExp, ...prev]);
    fastPartialSave('expenses', [newExp], 'prepend');
    dbService.saveExpense(newExp);
  };

  const deleteExpense = (id) => {
    setExpenses(prev => prev.filter(e => e.id !== id));
    dbService.deleteExpense(id);
  };

  // Feed Stock Actions
  const updateFeedStockItem = (id, updatedFields) => {
    setFeedStock(prev => prev.map(f => {
      if (f.id === id) {
        const updated = { ...f, ...updatedFields };
        dbService.saveFeedStockItem(updated);
        return updated;
      }
      return f;
    }));
  };

  const recordDailyFeedUsage = (feedId, amountUsed) => {
    setFeedStock(prev => prev.map(f => {
      if (f.id === feedId) {
        const updated = {
          ...f,
          stockQuantity: Math.max(0, f.stockQuantity - Number(amountUsed))
        };
        dbService.saveFeedStockItem(updated);
        return updated;
      }
      return f;
    }));
  };

  const addFeedStock = (feedId, amountAdded, cost = 0) => {
    setFeedStock(prev => prev.map(f => {
      if (f.id === feedId) {
        const updated = {
          ...f,
          stockQuantity: f.stockQuantity + Number(amountAdded)
        };
        dbService.saveFeedStockItem(updated);
        return updated;
      }
      return f;
    }));

    if (cost > 0) {
      const feedItem = feedStock.find(f => f.id === feedId);
      addExpense({
        category: 'feed',
        title: `${feedItem ? feedItem.name : 'Feed'} Stock Purchase`,
        amount: cost,
        payee: 'Feed Supplier',
        paymentMethod: 'upi',
        notes: `Stock +${amountAdded} added`
      });
    }
  };

  // Health Actions
  const addHealthRecord = (record) => {
    const newRecord = {
      ...record,
      id: `HLT-${Date.now().toString().slice(-4)}`,
      cost: Number(record.cost) || 0,
      date: record.date || new Date().toISOString().split('T')[0]
    };
    setHealthRecords(prev => [newRecord, ...prev]);
    dbService.saveHealthRecord(newRecord);

    if (newRecord.cost > 0) {
      addExpense({
        category: 'medicine',
        title: `Medical Treatment: ${newRecord.disease} (${newRecord.animalName || newRecord.animalId})`,
        amount: newRecord.cost,
        payee: newRecord.doctor || 'Veterinarian',
        paymentMethod: 'cash',
        notes: newRecord.medicine || ''
      });
    }
  };

  // Vaccination Actions
  const addVaccination = (vac) => {
    const newVac = {
      ...vac,
      id: `VAC-${Date.now().toString().slice(-4)}`,
      status: 'scheduled'
    };
    setVaccinations(prev => [newVac, ...prev]);
    dbService.saveVaccination(newVac);
  };

  // Breeding Actions (Immutable History Safe — never overwrites or drops past AI entries)
  const addBreedingRecord = (brd) => {
    const nowIso = new Date().toISOString();
    const uniqueSuffix = `${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;
    const newBrd = normalizeBreedingRecord({
      ...brd,
      id: brd.id || `BRD-${uniqueSuffix}`,
      status: brd.status || 'inseminated',
      createdAt: brd.createdAt || nowIso,
      updatedAt: nowIso
    });
    setBreedingRecords(prev => {
      const updated = [newBrd, ...prev.filter(r => r.id !== newBrd.id)];
      safeSetItem('dairy_breeding_records', updated);
      fastPartialSave('breedingRecords', [newBrd], 'prepend');
      return updated;
    });
    dbService.saveBreedingRecord(newBrd);
    return newBrd;
  };

  const updateBreedingRecord = (id, updatedFields) => {
    let savedRecord = null;
    setBreedingRecords(prev => {
      const updatedList = prev.map(rec => {
        if (rec.id === id) {
          // Preserve immutable identity fields: id, animalId, createdAt
          const merged = normalizeBreedingRecord({
            ...rec,
            ...updatedFields,
            id: rec.id,
            animalId: rec.animalId,
            createdAt: rec.createdAt,
            updatedAt: new Date().toISOString()
          });
          savedRecord = merged;
          dbService.saveBreedingRecord(merged);
          return merged;
        }
        return rec;
      });
      safeSetItem('dairy_breeding_records', updatedList);
      fastPartialSave('breedingRecords', updatedList, 'replace');
      return updatedList;
    });
    return savedRecord;
  };

  const deleteBreedingRecord = (id) => {
    setBreedingRecords(prev => {
      const updated = prev.filter(rec => rec.id !== id);
      safeSetItem('dairy_breeding_records', updated);
      fastPartialSave('breedingRecords', updated, 'replace');
      return updated;
    });
    dbService.deleteBreedingRecord(id);
  };

  // CLEAR ALL DATA COMPLETELY
  const clearAllData = () => {
    const emptyFeed = [
      { id: "FEED-001", name: "Green Fodder (हरा चारा)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 2.5, minThreshold: 100 },
      { id: "FEED-002", name: "Dry Straw / Toori (सूखा भूसा)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 9.0, minThreshold: 200 },
      { id: "FEED-003", name: "Mustard Oil Cake (सरसों खल)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 37.0, minThreshold: 50 },
      { id: "FEED-004", name: "Wheat Bran / Choker (गेहूं का चोकर)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 24.0, minThreshold: 50 },
      { id: "FEED-005", name: "Compound Balanced Feed (संतुलित पशुआहार)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 28.0, minThreshold: 50 },
      { id: "FEED-006", name: "Mineral Mixture (मिनरल मिक्सचर)", stockQuantity: 0, unit: "kg", dailyUsage: 0, costPerUnit: 120.0, minThreshold: 5 }
    ];

    setAnimals([]);
    setCustomers([]);
    setCustomerTransactions([]);
    setMilkEntries([]);
    setCustomerSales([]);
    setDairySales([]);
    setExpenses([]);
    setFeedStock(emptyFeed);
    setHealthRecords([]);
    setVaccinations([]);
    setBreedingRecords([]);
    setSyncedRowKeys([]);

    localStorage.setItem('dairy_animals', JSON.stringify([]));
    localStorage.setItem('dairy_customers', JSON.stringify([]));
    localStorage.setItem('dairy_transactions', JSON.stringify([]));
    localStorage.setItem('dairy_milk_entries', JSON.stringify([]));
    localStorage.setItem('dairy_customer_sales', JSON.stringify([]));
    localStorage.setItem('dairy_plant_sales', JSON.stringify([]));
    localStorage.setItem('dairy_expenses', JSON.stringify([]));
    localStorage.setItem('dairy_feed_stock', JSON.stringify(emptyFeed));
    localStorage.setItem('dairy_health_records', JSON.stringify([]));
    localStorage.setItem('dairy_vaccinations', JSON.stringify([]));
    localStorage.setItem('dairy_breeding_records', JSON.stringify([]));
    localStorage.setItem('dairy_synced_row_keys', JSON.stringify([]));

    // Save empty state to disk database
    fetch('/api/db')
      .then(res => res.json())
      .then(existing => {
        const cleanDb = {
          ...(existing || {}),
          animals: [],
          customers: [],
          customerTransactions: [],
          milkEntries: [],
          customerSales: [],
          dairySales: [],
          expenses: [],
          feedStock: emptyFeed,
          healthRecords: [],
          vaccinations: [],
          breedingRecords: [],
          syncedRowKeys: []
        };
        return fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cleanDb, null, 2)
        });
      })
      .catch(() => {});
  };

  // Reload / Re-sync from Live Database
  const loadDemoData = () => {
    loadDataFromDatabase();
  };

  // Aggregations and Real-time KPI calculations
  const getTodayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const todayStr = getTodayStr();
  const utcTodayStr = new Date().toISOString().split('T')[0];

  const matchesToday = (dateVal) => {
    if (!dateVal) return false;
    const str = String(dateVal).trim();
    return str === todayStr || str === utcTodayStr || str.startsWith(todayStr) || str.startsWith(utcTodayStr);
  };

  const stats = useMemo(() => {
    // 1. PRODUCTION METRICS (Today)
    const todayMilkList = milkEntries.filter(m => matchesToday(m.date));
    const rawMorningMilk = todayMilkList.filter(m => m.shift === 'morning').reduce((acc, m) => acc + Number(m.quantity || 0), 0);
    const rawEveningMilk = todayMilkList.filter(m => m.shift === 'evening').reduce((acc, m) => acc + Number(m.quantity || 0), 0);
    const rawTodayMilkTotal = rawMorningMilk + rawEveningMilk;

    // 2. CUSTOMER SALES (Today)
    const todayCustomerList = customerSales.filter(s => matchesToday(s.date));
    const todayCustomerSaleVolume = todayCustomerList.reduce((acc, s) => acc + Number(s.quantity || 0), 0);
    const todayCustomerSaleAmount = todayCustomerList.reduce((acc, s) => acc + Number(s.amount || 0), 0);
    const todayMorningCustomerSale = todayCustomerList.filter(s => s.shift === 'morning').reduce((acc, s) => acc + Number(s.quantity || 0), 0);
    const todayEveningCustomerSale = todayCustomerList.filter(s => s.shift === 'evening').reduce((acc, s) => acc + Number(s.quantity || 0), 0);

    // 3. DAIRY PLANT SALES (Today)
    const todayDairyList = dairySales.filter(s => matchesToday(s.date));
    const todayDairySaleVolume = todayDairyList.reduce((acc, s) => acc + Number(s.quantity || 0), 0);
    const todayDairySaleAmount = todayDairyList.reduce((acc, s) => acc + Number(s.totalAmount || 0), 0);
    const todayMorningDairySale = todayDairyList.filter(s => s.shift === 'morning').reduce((acc, s) => acc + Number(s.quantity || 0), 0);
    const todayEveningDairySale = todayDairyList.filter(s => s.shift === 'evening').reduce((acc, s) => acc + Number(s.quantity || 0), 0);

    // 4. TOTAL SALES & RECONCILIATION
    const todayTotalSaleVolume = todayCustomerSaleVolume + todayDairySaleVolume;
    const todayTotalSaleAmount = todayCustomerSaleAmount + todayDairySaleAmount;

    // Reconciled Total Milk Managed / Produced
    const todayMilkTotal = rawTodayMilkTotal > 0 ? rawTodayMilkTotal : todayTotalSaleVolume;
    const morningMilk = rawTodayMilkTotal > 0 ? rawMorningMilk : (todayMorningCustomerSale + todayMorningDairySale);
    const eveningMilk = rawTodayMilkTotal > 0 ? rawEveningMilk : (todayEveningCustomerSale + todayEveningDairySale);
    const todayMilkBalance = Number((todayMilkTotal - todayTotalSaleVolume).toFixed(1));

    // Cattle counts
    const totalCows = animals.filter(a => a.type === 'cow').length;
    const totalBuffaloes = animals.filter(a => a.type === 'buffalo').length;
    const milkingCount = animals.filter(a => a.status === 'milking').length;
    const pregnantCount = animals.filter(a => a.status === 'pregnant').length;
    const sickCount = animals.filter(a => a.status === 'sick').length;

    // Receivables
    const totalReceivable = customers.reduce((acc, c) => acc + (Number(c.balance) || 0), 0);
    const totalAdvance = customers.reduce((acc, c) => acc + (Number(c.advance) || 0), 0);

    // Expenses
    const todayExpensesTotal = expenses
      .filter(e => e.date === todayStr)
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
    const curMonthPrefix = todayStr.substring(0, 7);
    const totalExpensesMonth = expenses
      .filter(e => e.date && e.date.startsWith(curMonthPrefix))
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

    // Monthly Aggregates (Current Month)
    const monthCustomerSaleAmount = customerSales
      .filter(s => s.date && s.date.startsWith(curMonthPrefix))
      .reduce((acc, s) => acc + Number(s.amount || 0), 0);
    const monthDairySaleAmount = dairySales
      .filter(s => s.date && s.date.startsWith(curMonthPrefix))
      .reduce((acc, s) => acc + Number(s.totalAmount || 0), 0);
    const monthTotalSaleAmount = monthCustomerSaleAmount + monthDairySaleAmount;
    const netProfitMonth = monthTotalSaleAmount - totalExpensesMonth;

    const totalMilkVolume = milkEntries.reduce((acc, m) => acc + Number(m.quantity || 0), 0);

    return {
      totalAnimals: animals.length,
      totalCows,
      totalBuffaloes,
      milkingCount,
      pregnantCount,
      sickCount,

      // Production (Exact 2-decimal precision matching Google Sheets)
      todayMilkTotal: Number(todayMilkTotal.toFixed(2)),
      morningMilk: Number(morningMilk.toFixed(2)),
      eveningMilk: Number(eveningMilk.toFixed(2)),
      totalMilkVolume: Number(totalMilkVolume.toFixed(2)),

      // Sales Breakdown
      todayCustomerSaleVolume: Number(todayCustomerSaleVolume.toFixed(2)),
      todayCustomerSaleAmount: Number(todayCustomerSaleAmount.toFixed(2)),
      todayMorningCustomerSale: Number(todayMorningCustomerSale.toFixed(2)),
      todayEveningCustomerSale: Number(todayEveningCustomerSale.toFixed(2)),

      todayDairySaleVolume: Number(todayDairySaleVolume.toFixed(2)),
      todayDairySaleAmount: Number(todayDairySaleAmount.toFixed(2)),
      todayMorningDairySale: Number(todayMorningDairySale.toFixed(2)),
      todayEveningDairySale: Number(todayEveningDairySale.toFixed(2)),

      todayTotalSaleVolume: Number(todayTotalSaleVolume.toFixed(2)),
      todayTotalSaleAmount: Number(todayTotalSaleAmount.toFixed(2)),
      todayMilkBalance,

      // Financials & Stock
      totalReceivable,
      totalAdvance,
      todayExpensesTotal,
      totalExpensesMonth,
      netProfitMonth,
      totalMilkRevenue: monthTotalSaleAmount,
      lowFeedStockCount: feedStock.filter(f => f.stockQuantity <= f.minThreshold).length
    };
  }, [animals, customers, milkEntries, customerSales, dairySales, expenses, feedStock, todayStr]);

  // Dynamic Farm Alerts Generator
  const alerts = useMemo(() => {
    const list = [];

    // 1. Low feed stock alerts
    feedStock.forEach(item => {
      if (item.stockQuantity <= item.minThreshold) {
        list.push({
          id: `alert-feed-${item.id}`,
          type: 'feed',
          severity: 'high',
          title: `Low Stock Alert (स्टॉक कम): ${item.name}`,
          message: `Only ${item.stockQuantity} ${item.unit} remaining (Min threshold: ${item.minThreshold} ${item.unit}). Please order soon.`,
          module: 'feed',
          date: todayStr
        });
      }
    });

    // 2. Sick animals alerts
    animals.filter(a => a.status === 'sick').forEach(a => {
      list.push({
        id: `alert-sick-${a.id}`,
        type: 'health',
        severity: 'high',
        title: `Sick Cattle Alert (पशु बीमार): ${a.name} (${a.tagNo})`,
        message: `${a.name} is currently flagged as sick. Please follow up on vet treatment.`,
        module: 'health',
        date: todayStr
      });
    });

    // 3. Breeding & AI Automation Alerts (30-Day PD Reminder, Repeat AI Due, Imminent Calving)
    const enrichedAi = enrichBreedingRecords(breedingRecords || [], animals || [], todayStr);
    const animalAiSums = buildAnimalAiSummaries(enrichedAi, animals || [], todayStr);

    // 3a. Imminent Calving alerts (< 20 days) — ONLY confirmed pregnant!
    enrichedAi
      .filter(b => b.aiResult === 'pregnant' && b.expectedCalvingDate && b.calvDaysRemaining !== null)
      .forEach(b => {
        if (b.calvDaysRemaining <= 20 && b.calvDaysRemaining >= 0) {
          list.push({
            id: `alert-calving-${b.id}`,
            type: 'breeding',
            severity: 'medium',
            title: `Calving Due Soon (प्रसव निकट): ${b.animalName}`,
            message: `Expected calving in ${b.calvDaysRemaining} days (${b.expectedCalvingDate}). Move to clean calving stall.`,
            module: 'breeding',
            date: todayStr
          });
        }
      });

    // 3b. 30-Day Pregnancy Check (PD / गर्भ जाँच) alerts (escalated to danger at 60+ days)
    enrichedAi
      .filter(b => b.isPdDue)
      .forEach(b => {
        const isOverdue = b.daysSinceAi >= PD_OVERDUE_DAYS;
        list.push({
          id: `alert-pd-${b.id}`,
          type: isOverdue ? 'danger' : 'warning',
          severity: isOverdue ? 'high' : 'medium',
          title: `गर्भ जाँच आवश्यक (${b.daysSinceAi} दिन): ${b.animalName || b.animalId}`,
          message: `${b.animalName || b.animalId} (${b.attemptLabel}) का AI हुए ${b.daysSinceAi} दिन हो गए (${PD_REMINDER_DAYS}+ दिन पूर्ण)। कृपया Pregnancy Check करके परिणाम दर्ज करें।`,
          module: 'breeding',
          recordId: b.id,
          date: todayStr
        });
      });

    // 3c. Repeat AI Due alerts (when animal's latest AI attempt failed)
    animalAiSums
      .filter(s => s.repeatAiDue)
      .forEach(s => {
        list.push({
          id: `alert-repeat-ai-${s.animalKey}`,
          type: 'danger',
          severity: 'high',
          title: `🔁 Repeat AI आवश्यक: ${s.animalName || s.animalId}`,
          message: `${s.animalName || s.animalId} की पिछली AI (Attempt #${s.lastAttempt?.attemptNumber || 1}) असफल रही${s.lastAttempt?.failureReason ? ` — कारण: ${s.lastAttempt.failureReason}` : ''}। नई Repeat AI दर्ज करें।`,
          module: 'breeding',
          recordId: s.lastAttempt?.id,
          date: todayStr
        });
      });

    // 4. Google Sheet Sync alert / notification
    if (googleSheetsConfig?.lastSyncTime) {
      list.push({
        id: 'sync-status-alert',
        type: googleSheetsConfig.lastSyncStatus === 'error' ? 'danger' : 'info',
        severity: 'low',
        title: `Google Sheet सिंक स्थिति: ${googleSheetsConfig.lastSyncStatus === 'error' ? 'त्रुटि (Error)' : 'सफल (Success)'}`,
        message: googleSheetsConfig.lastSyncMessage || 'डेटाबेस और Google Sheet पूरी तरह सिंक हैं।',
        module: 'sync',
        date: googleSheetsConfig.lastSyncTime
      });
    }

    return list;
  }, [feedStock, animals, breedingRecords, todayStr, googleSheetsConfig]);

  // 🌟 Full Unlimited Cloud Database Pull: Fetches 100% of all data from Supabase without ANY limits or cutoffs
  const fetchAllDatabaseRecords = useCallback(async () => {
    showSyncNotification({
      type: 'info',
      title: '🔄 सम्पूर्ण डेटाबेस सिंक जारी...',
      message: 'Supabase से 100% रिकॉर्ड्स बिना किसी सीमा के लोड किए जा रहे हैं...',
      details: 'कृपया कुछ सेकंड प्रतीक्षा करें'
    });

    try {
      const cloudDb = await dbService.loadAll();
      if (!cloudDb) {
        showSyncNotification({
          type: 'danger',
          title: 'सिंक विफल',
          message: 'क्लाउड डेटाबेस से कनेक्ट नहीं हो सका'
        });
        return false;
      }

      if (Array.isArray(cloudDb.animals)) setAnimals(cloudDb.animals);
      if (Array.isArray(cloudDb.customers)) {
        setCustomers(cloudDb.customers);
        safeSetItem('dairy_customers', cloudDb.customers);
      }
      if (Array.isArray(cloudDb.customerSales)) {
        setCustomerSales(cloudDb.customerSales);
        safeSetItem('dairy_customer_sales', cloudDb.customerSales);
      }
      if (Array.isArray(cloudDb.customerTransactions)) {
        setCustomerTransactions(cloudDb.customerTransactions);
        safeSetItem('dairy_transactions', cloudDb.customerTransactions);
      }
      if (Array.isArray(cloudDb.milkEntries)) setMilkEntries(cloudDb.milkEntries);
      if (Array.isArray(cloudDb.dairySales)) setDairySales(cloudDb.dairySales);
      if (cloudDb.rateMasterConfig) setRateMasterConfig(cloudDb.rateMasterConfig);
      if (Array.isArray(cloudDb.expenses)) setExpenses(cloudDb.expenses);
      if (Array.isArray(cloudDb.feedStock)) setFeedStock(cloudDb.feedStock);
      if (Array.isArray(cloudDb.healthRecords)) setHealthRecords(cloudDb.healthRecords);
      if (Array.isArray(cloudDb.vaccinations)) setVaccinations(cloudDb.vaccinations);
      if (Array.isArray(cloudDb.breedingRecords)) setBreedingRecords(cloudDb.breedingRecords);
      if (Array.isArray(cloudDb.lactationRecords) && cloudDb.lactationRecords.length > 0) {
        setLactationRecords(prev => {
          const map = new Map();
          prev.forEach(l => { if (l?.id) map.set(l.id, l); });
          cloudDb.lactationRecords.forEach(l => { if (l?.id) map.set(l.id, l); });
          const merged = Array.from(map.values());
          safeSetItem('dairy_lactation_records', merged);
          return merged;
        });
      }
      await dbService.flushLactationSyncQueue();
      setPendingLactationSyncCount(dbService.getPendingLactationSyncCount());

      // Save complete snapshot to IndexedDB
      await idbStorage.set('dairy_full_database', cloudDb);

      const salesCount = cloudDb.customerSales?.length || 0;
      const custCount = cloudDb.customers?.length || 0;
      const txnCount = cloudDb.customerTransactions?.length || 0;

      showSyncNotification({
        type: 'success',
        title: '✓ सम्पूर्ण डेटाबेस लोड सफल (Unlimited Sync)',
        message: `${salesCount.toLocaleString('en-IN')} बिक्री, ${txnCount.toLocaleString('en-IN')} लेजर ट्रांजेक्शन, ${custCount} ग्राहक सिंक`,
        details: '100% डेटाबेस रिकॉर्ड्स क्लाउड से लोड हो चुके हैं।'
      });
      return true;
    } catch (err) {
      console.error('fetchAllDatabaseRecords error:', err);
      showSyncNotification({
        type: 'danger',
        title: 'सिंक त्रुटि',
        message: err.message || 'डेटा प्राप्त करने में समस्या आई'
      });
      return false;
    }
  }, [showSyncNotification]);

  const reloadFromDatabase = useCallback(async (forceFull = true) => {
    if (forceFull) {
      return await fetchAllDatabaseRecords();
    }
    await loadDataFromDatabase(true);
    const added = await syncRecentCloudDeliveries(true);
    showSyncNotification({
      type: 'success',
      title: '✓ डेटाबेस रीलोड सफल (Database Loaded)',
      message: 'डेटाबेस और Google Sheet पूरी तरह सिंक हैं',
      details: added > 0 ? `${added} नए क्लाउड रिकॉर्ड्स सिंक हुए` : 'सभी रिकॉर्ड्स सत्यापित एवं सुरक्षित हैं'
    });
  }, [fetchAllDatabaseRecords, loadDataFromDatabase, syncRecentCloudDeliveries, showSyncNotification]);

  return (
    <AppContext.Provider
      value={{
        // Data State
        animals,
        customers,
        customerTransactions,
        milkEntries,
        customerSales,
        dairySales,
        rateMasterConfig,
        expenses,
        feedStock,
        healthRecords,
        vaccinations,
        breedingRecords,
        lactationRecords,
        pendingLactationSyncCount,
        stats,
        alerts,

        // Sync Toast Notification
        syncToast,
        setSyncToast,
        showSyncNotification,

        // Customer Sales & Sheets Live Sync State & Methods
        addCustomerSale,
        updateCustomerSale,
        googleSheetsConfig,
        updateGoogleSheetsConfig,
        fetchAndSyncGoogleSheet,
        parseGoogleSheetCSV,
        syncGoogleSheetCustomerSales,
        deleteCustomerSale,

        // Animal Methods & Sales
        addAnimal,
        updateAnimal,
        deleteAnimal,
        cattleSales,
        sellAnimal,
        deleteCattleSale,

        // Milk Methods
        addMilkEntry,
        addBulkMilkEntry,
        deleteMilkEntry,

        // Lactation & Milking Management Methods
        saveAnimalMilkingProfile,
        stopAnimalMilking,
        startNewLactation,
        updateLactationRecord,

        // Dairy Plant Sale Methods & Centers
        dairyCenters,
        addDairyCenter,
        deleteDairyCenter,
        addDairySale,
        updateDairySale,
        deleteDairySale,
        updateRateMaster,
        calculateRateFromMaster,
        recalculateDairySalesWithMasterRate,

        // Customer Methods
        addCustomer,
        updateCustomer,
        deleteCustomer,
        recordCustomerDelivery,
        recordCustomerPayment,

        // Expense Methods
        addExpense,
        deleteExpense,

        // Feed Stock Methods
        updateFeedStockItem,
        recordDailyFeedUsage,
        addFeedStock,

        // Health & Vet Methods
        addHealthRecord,
        addVaccination,
        addBreedingRecord,
        updateBreedingRecord,
        deleteBreedingRecord,

        // Theme System
        theme,
        setTheme,
        toggleTheme,
        isDark: theme === 'dark',

        // Database Load Status
        isDbLoaded,

        // Data Reset & Demo & Reload & Live Cloud Sync
        clearAllData,
        loadDemoData,
        reloadFromDatabase,
        fetchAllDatabaseRecords,
        syncRecentCloudDeliveries
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
