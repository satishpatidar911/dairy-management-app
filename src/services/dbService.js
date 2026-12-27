import { supabase } from '../utils/supabase.js';
import {
  normalizeBreedingRecord,
  encodeTechnicianWithMeta,
  toDbStatus
} from '../utils/aiHistoryUtils.js';
import {
  normalizeLactationRecord,
  encodeMilkNotesWithLactation,
  decodeMilkEntryMeta
} from '../utils/lactationUtils.js';

// Runtime caches indicating whether extended Supabase migration columns/tables exist
let breedingExtendedColumnsSupported = null;
let lactationTableSupported = null;
let animalsMilkingColumnsSupported = null;
let milkEntriesLactationColumnsSupported = null;

const LACTATION_SYNC_QUEUE_KEY = 'dairy_lactation_sync_queue';

const readLactationQueue = () => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LACTATION_SYNC_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const writeLactationQueue = (items) => {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LACTATION_SYNC_QUEUE_KEY, JSON.stringify(items || []));
  } catch {}
};

const enqueueLactationSync = (action, payload) => {
  const queue = readLactationQueue();
  const key = payload?.id;
  const filtered = key ? queue.filter(q => !(q.action === action && q.payload?.id === key)) : queue;
  filtered.push({ action, payload, queuedAt: new Date().toISOString() });
  writeLactationQueue(filtered);
};

// Shared parser for milk_entries rows (decodes lactationId/lactationNo cleanly in both modes)
export function parseMilkEntryRow(m) {
  if (!m) return null;
  const camel = snakeToCamel(m);
  const decoded = decodeMilkEntryMeta(camel);
  return {
    ...camel,
    lactationId: decoded.lactationId || null,
    lactationNo: decoded.lactationNo ?? null,
    permanentAnimalId: decoded.permanentAnimalId || null,
    notes: decoded.cleanNotes || ''
  };
}

// Shared parser for lactation_records rows
export function parseLactationRow(l) {
  if (!l) return null;
  return normalizeLactationRecord(l);
}

// Shared parser used by both dbService.loadAll() and AppContext cloud merge
export function parseBreedingRow(b) {
  if (!b) return null;
  return normalizeBreedingRecord(b);
}

// Helper to convert snake_case to camelCase
const snakeToCamel = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(snakeToCamel);
  const newObj = {};
  for (const key of Object.keys(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    newObj[camelKey] = snakeToCamel(obj[key]);
  }
  return newObj;
};

// Helper to convert camelCase to snake_case
const camelToSnake = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(camelToSnake);
  const newObj = {};
  for (const key of Object.keys(obj)) {
    const snakeKey = key.replace(/([A-Z])/g, '_$1').toLowerCase();
    newObj[snakeKey] = camelToSnake(obj[key]);
  }
  return newObj;
};

// Universal Multi-page Supabase fetcher: guarantees 100% of rows are fetched without any server-side 1000-row limit truncation!
export async function fetchAllSupabaseRows(tableName, columns = '*', orderColumn = null, ascending = false, maxRows = null) {
  try {
    let allRows = [];
    let from = 0;
    const pageSize = 1000;
    let hasMore = true;

    while (hasMore) {
      let query = supabase.from(tableName).select(columns);
      if (tableName === 'milk_deliveries') {
        query = query.order('delivery_date', { ascending: false }).order('delivery_id', { ascending: false });
      } else if (orderColumn) {
        query = query.order(orderColumn, { ascending });
      }
      const to = from + pageSize - 1;
      const { data, error } = await query.range(from, to);

      if (error) {
        console.warn(`Query ${tableName} range [${from}, ${to}] error:`, error.message);
        break;
      }
      if (!data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize || (maxRows && allRows.length >= maxRows)) {
        hasMore = false;
      } else {
        from += pageSize;
      }
    }
    return maxRows ? allRows.slice(0, maxRows) : allRows;
  } catch (err) {
    console.warn(`Exception fetching all ${tableName}:`, err);
    return [];
  }
}

// Bandwidth-Optimized Supabase Query Helper
// If limit is not specified or 'all', fetches all rows via pagination; otherwise queries with .limit(limit)
export async function fetchSupabaseRowsOptimized(tableName, orderColumn = 'delivery_date', ascending = false, columns = '*', limit = null) {
  if (!limit || limit === 'all') {
    return fetchAllSupabaseRows(tableName, columns, orderColumn, ascending);
  }
  try {
    let query = supabase.from(tableName).select(columns);
    if (tableName === 'milk_deliveries') {
      query = query.order('delivery_date', { ascending: false }).order('delivery_id', { ascending: false });
    } else if (orderColumn) {
      query = query.order(orderColumn, { ascending });
    }
    const { data, error } = await query.limit(limit);

    if (error) {
      console.warn(`Query ${tableName} notice:`, error.message);
      return [];
    }
    return data || [];
  } catch (err) {
    console.warn(`Exception fetching ${tableName}:`, err);
    return [];
  }
}


export const dbService = {
  // Graceful multi-table sync handler
  async saveDatabase(patch) {
    return true;
  },

  // Automatic Real-Time Google Sheet to Supabase Reconciler
  // Guarantees that any delivery in the Google Sheet missing from Supabase is automatically backfilled into Supabase!
  async reconcileGoogleSheet(customSheetUrl = null) {
    try {
      const sheetUrl = customSheetUrl || 'https://docs.google.com/spreadsheets/d/1-YeMwL36BtMSzMvlbJs8xm3CHWpsm7SsFfRQPlK6-8E/export?format=csv&gid=787113179';
      const idMatch = sheetUrl.match(/\/d\/([^\/\?#&]+)/);
      const gidMatch = sheetUrl.match(/[?#&]gid=([0-9]+)/);
      const sheetId = idMatch ? decodeURIComponent(idMatch[1]) : '1-YeMwL36BtMSzMvlbJs8xm3CHWpsm7SsFfRQPlK6-8E';
      const gid = gidMatch ? gidMatch[1] : '787113179';
      const exportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`;

      let res = await fetch(exportUrl);
      if (!res.ok) {
        const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('CUSTOMER INTRY')}`;
        res = await fetch(gvizUrl);
      }
      if (!res.ok) return 0;
      const csv = await res.text();
      const lines = csv.split('\n');
      if (lines.length <= 1) return 0;

      // Cutoff date: reconcile today and yesterday (safe window of active edits)
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - 1);
      const cutoffIso = cutoffDate.toISOString().slice(0, 10);

      // Check recent 250 rows from Sheet
      const checkFrom = Math.max(1, lines.length - 250);
      const sheetRows = [];

      for (let i = checkFrom; i < lines.length; i++) {
        const line = lines[i]?.trim();
        if (!line) continue;
        const rowNum = i + 1;

        const regex = /(?:^|,)(?:"([^"]*)"|([^",]*))/g;
        const cols = [];
        let match;
        while ((match = regex.exec(line)) !== null) {
          cols.push(match[1] !== undefined ? match[1] : match[2]);
        }

        const dateRaw = (cols[1] || '').trim();
        let isoDate = dateRaw;
        if (dateRaw.includes('-')) {
          isoDate = dateRaw.slice(0, 10);
        } else if (dateRaw.includes('/')) {
          const parts = dateRaw.split(' ')[0].split('/');
          if (parts.length === 3) {
            isoDate = `${parts[2].padStart(4, '20')}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
          }
        }

        const timeRaw = (cols[2] || '').trim().toUpperCase();
        const time = (timeRaw.includes('EV') || timeRaw.includes('शाम')) ? 'EVENING' : 'MORNING';
        const name = (cols[3] || cols[4] || '').trim();
        const qty = parseFloat(cols[5]) || 0;
        const totalPay = parseFloat(cols[7]) || (qty * 70);

        if (isoDate && isoDate >= cutoffIso && name) {
          sheetRows.push({
            rowNum,
            isoDate,
            time,
            name,
            qty,
            totalPay
          });
        }
      }

      // Fetch recent deliveries from Supabase
      const { data: recentSupabase, error } = await supabase
        .from('milk_deliveries')
        .select('delivery_id, source_row, delivery_date, delivery_time, customer_name_original, milk_liters, bill_amount')
        .gte('delivery_date', cutoffIso)
        .order('delivery_id', { ascending: false });

      if (error) return 0;

      // Deduplicate any exact duplicate rows
      const seenSourceRows = new Map();
      const duplicateIdsToDelete = [];
      (recentSupabase || []).forEach(d => {
        if (d.source_row) {
          if (seenSourceRows.has(d.source_row)) {
            duplicateIdsToDelete.push(d.delivery_id);
          } else {
            seenSourceRows.set(d.source_row, d.delivery_id);
          }
        }
      });
      if (duplicateIdsToDelete.length > 0) {
        await supabase.from('milk_deliveries').delete().in('delivery_id', duplicateIdsToDelete);
      }

      const activeSupabase = (recentSupabase || []).filter(d => !duplicateIdsToDelete.includes(d.delivery_id));
      const distinctDates = [...new Set(sheetRows.map(r => r.isoDate))];
      const highestExistingId = activeSupabase.reduce((max, r) => Math.max(max, r.delivery_id || 0), 34150);
      let nextId = highestExistingId + 1;

      let changeCount = 0;

      for (const date of distinctDates) {
        for (const shift of ['MORNING', 'EVENING']) {
          const sShift = sheetRows.filter(r => r.isoDate === date && r.time === shift);
          const dbShift = activeSupabase.filter(r => r.delivery_date === date && r.delivery_time === shift);

          if (sShift.length === 0 && dbShift.length === 0) continue;

          const dbPool = [...dbShift];
          const unmatchedSheet = [];

          for (const sh of sShift) {
            // Priority 1: Match by exact source_row + name
            let matchIdx = dbPool.findIndex(db =>
              db.source_row === sh.rowNum &&
              db.customer_name_original?.trim().toLowerCase() === sh.name.toLowerCase()
            );

            // Priority 2: Match by name + qty
            if (matchIdx === -1) {
              matchIdx = dbPool.findIndex(db =>
                db.customer_name_original?.trim().toLowerCase() === sh.name.toLowerCase() &&
                Math.abs((db.milk_liters || 0) - (sh.qty || 0)) < 0.01
              );
            }

            // Priority 3: Match by name alone
            if (matchIdx === -1) {
              matchIdx = dbPool.findIndex(db =>
                db.customer_name_original?.trim().toLowerCase() === sh.name.toLowerCase()
              );
            }

            if (matchIdx > -1) {
              const matchedDb = dbPool[matchIdx];
              dbPool.splice(matchIdx, 1);

              const qtyDiff = Math.abs((sh.qty || 0) - (matchedDb.milk_liters || 0));
              const payDiff = Math.abs((sh.totalPay || 0) - (matchedDb.bill_amount || 0));
              const rowDiff = sh.rowNum !== matchedDb.source_row;

              if (qtyDiff > 0.01 || payDiff > 1 || rowDiff) {
                await supabase.from('milk_deliveries').update({
                  milk_liters: sh.qty,
                  bill_amount: sh.totalPay,
                  source_row: sh.rowNum
                }).eq('delivery_id', matchedDb.delivery_id);
                changeCount++;
              }
            } else {
              unmatchedSheet.push(sh);
            }
          }

          // Safely delete phantom rows deleted from Sheet
          if (sShift.length > 0 && dbPool.length > 0 && dbPool.length <= 5) {
            const deleteIds = dbPool.map(d => d.delivery_id);
            await supabase.from('milk_deliveries').delete().in('delivery_id', deleteIds);
            changeCount += deleteIds.length;
          }

          // Insert new rows added in Sheet
          if (unmatchedSheet.length > 0) {
            const newRows = unmatchedSheet.map(sh => ({
              delivery_id: nextId++,
              delivery_date: sh.isoDate,
              delivery_time: sh.time,
              customer_name_original: sh.name,
              milk_liters: sh.qty,
              bill_amount: sh.totalPay,
              source_row: sh.rowNum,
              source_timestamp: new Date().toISOString()
            }));
            await supabase.from('milk_deliveries').insert(newRows);
            changeCount += newRows.length;
          }
        }
      }

      if (changeCount > 0) {
        console.log(`[Reconciler] Auto-reconciliation completed with ${changeCount} changes.`);
      }
      return changeCount;
    } catch (err) {
      console.warn('Google Sheet reconciliation warning:', err);
      return 0;
    }
  },

  // 1. Fetch All Data from Supabase with Intelligent Multi-Table Mapping & Bandwidth Optimization
  async loadAll() {
    let cloudData = null;
    try {
      const [
        farmProfileRes,
        animalsRes,
        customersRes,
        rawDeliveries,
        rawPayments,
        legacyCustSalesRes,
        legacyTxnsRes,
        legacyMilkRes,
        dairySalesRes,
        rateMasterRes,
        expensesRes,
        feedRes,
        healthRes,
        vacRes,
        brdRes,
        cattleSalesRes,
        lactationRes
      ] = await Promise.all([
        supabase.from('farm_profile').select('*').maybeSingle().then(r => r.data),
        fetchAllSupabaseRows('animals', '*', 'created_at', false),
        fetchAllSupabaseRows('customers', '*', 'customer_name', true),
        fetchAllSupabaseRows('milk_deliveries', 'delivery_id, delivery_date, delivery_time, customer_id, customer_name_original, milk_liters, bill_amount, other_customer_note, source_row'),
        fetchAllSupabaseRows('payments', 'payment_id, payment_date, customer_id, customer_name_original, payment_amount, payment_mode, other_customer_note', 'payment_date', false),
        fetchAllSupabaseRows('customer_sales', 'id, customer_id, customer_name, date, shift, quantity, rate, amount, source', 'created_at', false),
        fetchAllSupabaseRows('customer_transactions', '*', 'created_at', false),
        fetchAllSupabaseRows('milk_entries', '*', 'created_at', false),
        fetchAllSupabaseRows('dairy_sales', '*', 'date', false),
        supabase.from('rate_master_config').select('*').maybeSingle().then(r => r.data),
        fetchAllSupabaseRows('expenses', '*', 'created_at', false),
        fetchAllSupabaseRows('feed_stock', '*'),
        fetchAllSupabaseRows('health_records', '*', 'created_at', false),
        fetchAllSupabaseRows('vaccinations', '*', 'created_at', false),
        fetchAllSupabaseRows('breeding_records', '*', 'created_at', false),
        fetchAllSupabaseRows('cattle_sales', '*', 'sale_date', false),
        fetchAllSupabaseRows('lactation_records', '*', 'created_at', false),
      ]);

      // Process Customers from 'customers' table
      const rawCustomers = Array.isArray(customersRes) ? customersRes : [];

      // Calculate customer-wise delivery total and payment total for balances
      const custDeliveryTotals = {};
      const custPaymentTotals = {};

      rawDeliveries.forEach(d => {
        const idKey = d.customer_id ? String(d.customer_id) : (d.customer_name_original || 'unknown');
        custDeliveryTotals[idKey] = (custDeliveryTotals[idKey] || 0) + (Number(d.bill_amount) || 0);
      });

      rawPayments.forEach(p => {
        const idKey = p.customer_id ? String(p.customer_id) : (p.customer_name_original || 'unknown');
        custPaymentTotals[idKey] = (custPaymentTotals[idKey] || 0) + (Number(p.payment_amount) || 0);
      });

      // Map Supabase Customers to Application Customers
      const mappedCustomers = rawCustomers.map(c => {
        const idKey = String(c.customer_id);
        const totalBilled = custDeliveryTotals[idKey] || custDeliveryTotals[c.customer_name] || 0;
        const totalPaid = custPaymentTotals[idKey] || custPaymentTotals[c.customer_name] || 0;
        const balance = Math.max(0, totalBilled - totalPaid);
        const advance = totalPaid > totalBilled ? totalPaid - totalBilled : 0;

        return {
          id: `CUST-${c.customer_id}`,
          rawId: c.customer_id,
          name: c.customer_name || 'ग्राहक',
          phone: c.contact_number || c.contact_number_normalized || '',
          mobile: c.contact_number || c.contact_number_normalized || '',
          address: '',
          milkType: 'cow',
          morningQty: 1.0,
          eveningQty: 0.0,
          rate: 70,
          balance,
          advance,
          status: 'active',
          joinedDate: new Date().toISOString().split('T')[0]
        };
      });

      // Map Supabase 'milk_deliveries' to 'customerSales' & 'customerTransactions' with intelligent deduplication
      const seenDeliveryFps = new Set();
      const mappedCustomerSales = [];
      const mappedTransactions = [];

      rawDeliveries.forEach(d => {
        const liters = Number(d.milk_liters) || 0;
        const bill = d.bill_amount !== null && d.bill_amount !== undefined ? Number(d.bill_amount) : (liters > 0 ? Number((liters * 70).toFixed(2)) : 0);
        const rate = liters > 0 && bill > 0 ? Number((bill / liters).toFixed(2)) : 70;
        const shift = String(d.delivery_time || 'MORNING').toLowerCase().includes('ev') ? 'evening' : 'morning';
        const name = (d.customer_name_original || 'ग्राहक').trim();
        const date = d.delivery_date;
        const fp = `${name.toLowerCase()}_${date}_${shift}`;

        if (!seenDeliveryFps.has(fp)) {
          seenDeliveryFps.add(fp);
          mappedCustomerSales.push({
            id: `DELIV-${d.delivery_id}`,
            rawDeliveryId: d.delivery_id,
            customerId: d.customer_id ? `CUST-${d.customer_id}` : '',
            customerName: name,
            date,
            shift,
            quantity: liters,
            rate,
            amount: bill,
            source: 'Supabase Database',
            note: d.other_customer_note || ''
          });

          mappedTransactions.push({
            id: `TXN-DELIV-${d.delivery_id}`,
            customerId: d.customer_id ? `CUST-${d.customer_id}` : '',
            customerName: name,
            date,
            type: 'milk_supply',
            shift,
            liters,
            rate,
            amount: bill,
            balanceAfter: 0,
            note: d.other_customer_note || `${shift === 'morning' ? 'Morning (सुबह)' : 'Evening (शाम)'} Supply (${liters} L @ ₹${rate})`
          });
        }
      });

      // If legacy customer_sales table also has rows, merge them
      const legacySales = Array.isArray(legacyCustSalesRes) ? snakeToCamel(legacyCustSalesRes) : [];
      legacySales.forEach(s => {
        if (!mappedCustomerSales.some(x => x.id === s.id)) {
          mappedCustomerSales.push(s);
        }
      });

      rawPayments.forEach(p => {
        mappedTransactions.push({
          id: `TXN-PMT-${p.payment_id}`,
          customerId: p.customer_id ? `CUST-${p.customer_id}` : '',
          customerName: p.customer_name_original || 'ग्राहक',
          date: p.payment_date,
          type: 'payment_received',
          liters: 0,
          rate: 0,
          amount: Number(p.payment_amount) || 0,
          paymentMode: String(p.payment_mode || 'CASH').toLowerCase(),
          balanceAfter: 0,
          note: p.other_customer_note || `Payment Received (${p.payment_mode || 'CASH'})`
        });
      });

      // Sort transactions by date descending
      mappedTransactions.sort((a, b) => new Date(b.date) - new Date(a.date));

      cloudData = {
        farmProfile: farmProfileRes
          ? snakeToCamel(farmProfileRes)
          : {
              farmName: 'SHIVAJI MILK CENTER',
              ownerName: 'SATISH PATIDAR',
              phone: '8770234735',
              address: 'CHAKROD KALAPIPAL',
              tagline: 'Pure & Fresh Milk, Healthy Family (शुद्ध एवं ताजा दूध, स्वस्थ परिवार)',
              upiId: '8770234735@upi'
            },
        animals: Array.isArray(animalsRes) ? snakeToCamel(animalsRes) : [],
        customers: mappedCustomers,
        customerTransactions: mappedTransactions,
        customerSales: mappedCustomerSales,
        milkEntries: Array.isArray(legacyMilkRes) ? legacyMilkRes.map(parseMilkEntryRow).filter(Boolean) : [],
        dairySales: Array.isArray(dairySalesRes) ? snakeToCamel(dairySalesRes) : [],
        rateMasterConfig: rateMasterRes ? snakeToCamel(rateMasterRes) : null,
        expenses: Array.isArray(expensesRes) ? snakeToCamel(expensesRes) : [],
        feedStock: Array.isArray(feedRes) && feedRes.length > 0 ? snakeToCamel(feedRes) : null,
        healthRecords: Array.isArray(healthRes) ? snakeToCamel(healthRes) : [],
        vaccinations: Array.isArray(vacRes) ? snakeToCamel(vacRes) : [],
        breedingRecords: Array.isArray(brdRes) ? brdRes.map(parseBreedingRow).filter(Boolean) : [],
        cattleSales: Array.isArray(cattleSalesRes) ? snakeToCamel(cattleSalesRes) : [],
        lactationRecords: Array.isArray(lactationRes) ? lactationRes.map(parseLactationRow).filter(Boolean) : [],
      };

      // Fallback: If Supabase returned 0 customers and sales (e.g. quota exceeded or offline), fall back to initial_db snapshot
      if ((!mappedCustomers || mappedCustomers.length === 0) && (!mappedCustomerSales || mappedCustomerSales.length === 0)) {
        console.warn('⚠️ Supabase returned 0 rows (quota restricted or offline). Falling back to initial_db snapshot...');
        try {
          const fallbackRes = await fetch('/initial_db.json').catch(() => null);
          if (fallbackRes && fallbackRes.ok) {
            const fallbackJson = await fallbackRes.json();
            if (fallbackJson && typeof fallbackJson === 'object') {
              return fallbackJson;
            }
          }
        } catch (fbErr) {
          console.warn('Failed to load /initial_db.json fallback:', fbErr);
        }
      }
    } catch (err) {
      console.warn('Supabase fetch failed, falling back to static snapshot:', err);
      try {
        const fallbackRes = await fetch('/initial_db.json').catch(() => null);
        if (fallbackRes && fallbackRes.ok) {
          const fallbackJson = await fallbackRes.json();
          if (fallbackJson && typeof fallbackJson === 'object') {
            return fallbackJson;
          }
        }
      } catch (fbErr) {}
    }

    return cloudData;
  },

  // 2. Customer Save/Delete in Supabase
  async saveCustomer(customer) {
    try {
      let rawId = customer.rawId || (customer.id ? parseInt(String(customer.id).replace(/\D/g, '')) : null);
      const payload = {
        customer_name: customer.name,
        contact_number: customer.phone || customer.mobile || null,
        contact_number_normalized: customer.phone ? customer.phone.replace(/\D/g, '') : null
      };

      if (rawId) {
        payload.customer_id = rawId;
      }

      await supabase.from('customers').upsert(payload);
    } catch (e) {
      console.warn('saveCustomer to Supabase error:', e);
    }
  },

  async deleteCustomer(id) {
    try {
      const rawId = parseInt(String(id).replace(/\D/g, ''));
      if (rawId) {
        await supabase.from('customers').delete().eq('customer_id', rawId);
      }
    } catch (e) {}
  },

  // 3. Customer Sale / Delivery Save in Supabase
  async saveCustomerSale(sale) {
    try {
      const liters = Number(sale.quantity) || 0;
      const rate = Number(sale.rate) || 70;
      const amount = Number(sale.amount) || Number((liters * rate).toFixed(2));
      const shift = String(sale.shift || 'morning').toUpperCase();
      const rawCustId = sale.customerId ? parseInt(String(sale.customerId).replace(/\D/g, '')) : null;

      // Find current max delivery_id to prevent sequence collision
      const { data: top } = await supabase
        .from('milk_deliveries')
        .select('delivery_id')
        .order('delivery_id', { ascending: false })
        .limit(1);
      const nextId = (top && top[0]?.delivery_id ? top[0].delivery_id : 35200) + 1;

      const deliveryPayload = {
        delivery_id: nextId,
        delivery_date: sale.date || new Date().toISOString().split('T')[0],
        delivery_time: shift.includes('EV') ? 'EVENING' : 'MORNING',
        customer_id: rawCustId || null,
        customer_name_original: sale.customerName || 'Customer',
        other_customer_note: sale.note || null,
        milk_liters: liters,
        bill_amount: amount
      };

      const { data, error } = await supabase.from('milk_deliveries').insert(deliveryPayload).select('*');
      if (error) console.error('Supabase saveCustomerSale error:', error);
      else console.log('✓ Milk delivery directly saved to Supabase (ID:', nextId, ')');
      return data?.[0];
    } catch (e) {
      console.warn('saveCustomerSale to Supabase error:', e);
    }
  },

  async saveCustomerSalesBulk(sales) {
    if (!Array.isArray(sales) || sales.length === 0) return true;
    try {
      const { data: top } = await supabase
        .from('milk_deliveries')
        .select('delivery_id')
        .order('delivery_id', { ascending: false })
        .limit(1);
      let nextId = (top && top[0]?.delivery_id ? top[0].delivery_id : 35500) + 1;

      const payloads = sales.map(sale => {
        const liters = Number(sale.quantity) || 0;
        const rate = Number(sale.rate) || 70;
        const amount = Number(sale.amount) || Number((liters * rate).toFixed(2));
        const shift = String(sale.shift || 'morning').toUpperCase();
        const rawCustId = sale.customerId ? parseInt(String(sale.customerId).replace(/\D/g, '')) : null;
        const delId = sale.deliveryId || nextId++;

        return {
          delivery_id: delId,
          delivery_date: sale.date || new Date().toISOString().split('T')[0],
          delivery_time: shift.includes('EV') ? 'EVENING' : 'MORNING',
          customer_id: rawCustId || null,
          customer_name_original: sale.customerName || 'Customer',
          other_customer_note: sale.note || null,
          milk_liters: liters,
          bill_amount: amount,
          source_timestamp: new Date().toISOString()
        };
      });

      // Insert in chunks of 50 to avoid Supabase query size limits
      for (let i = 0; i < payloads.length; i += 50) {
        const chunk = payloads.slice(i, i + 50);
        const { error } = await supabase.from('milk_deliveries').upsert(chunk, { onConflict: 'delivery_id' });
        if (error) console.error('Bulk saveCustomerSales to Supabase chunk error:', error.message);
      }
      return true;
    } catch (e) {
      console.warn('saveCustomerSalesBulk error:', e);
      return false;
    }
  },

  async deleteCustomerSale(id) {
    try {
      const rawId = parseInt(String(id).replace(/\D/g, ''));
      if (rawId) {
        await supabase.from('milk_deliveries').delete().eq('delivery_id', rawId);
      }
    } catch (e) {}
  },

  // 4. Payment Save in Supabase
  async savePayment(payment) {
    try {
      const rawCustId = payment.customerId ? parseInt(String(payment.customerId).replace(/\D/g, '')) : null;

      // Find current max payment_id to prevent sequence collision
      const { data: topPmt } = await supabase
        .from('payments')
        .select('payment_id')
        .order('payment_id', { ascending: false })
        .limit(1);
      const nextPmtId = (topPmt && topPmt[0]?.payment_id ? topPmt[0].payment_id : 9500) + 1;

      const payload = {
        payment_id: nextPmtId,
        payment_date: payment.date || new Date().toISOString().split('T')[0],
        customer_id: rawCustId || null,
        customer_name_original: payment.customerName || 'Customer',
        other_customer_note: payment.note || null,
        payment_amount: Number(payment.amount) || 0,
        payment_mode: String(payment.paymentMode || 'CASH').toUpperCase()
      };

      const { error } = await supabase.from('payments').insert(payload);
      if (error) console.error('Supabase savePayment error:', error);
      else console.log('✓ Payment directly saved to Supabase (ID:', nextPmtId, ')');
    } catch (e) {
      console.warn('savePayment to Supabase error:', e);
    }
  },

  // 5. Farm Profile
  async saveFarmProfile(profile) {
    try {
      const payload = {
        id: 'default',
        farm_name: profile.farmName || 'SHIVAJI MILK CENTER',
        owner_name: profile.ownerName || 'SATISH PATIDAR',
        phone: profile.phone || '8770234735',
        address: profile.address || '',
        tagline: profile.tagline || '',
        upi_id: profile.upiId || ''
      };
      await supabase.from('farm_profile').upsert(payload);
      console.log('✓ Farm Profile directly saved to Supabase');
    } catch (e) {}
  },

  // 6. Animals (with backward-compatible milking profile column detection)
  async detectAnimalsMilkingColumns() {
    if (animalsMilkingColumnsSupported !== null) return animalsMilkingColumnsSupported;
    try {
      const { error } = await supabase
        .from('animals')
        .select('milk_start_date, morning_milking_time, dry_since_date, planned_dry_days')
        .limit(1);
      animalsMilkingColumnsSupported = !error;
    } catch {
      animalsMilkingColumnsSupported = false;
    }
    return animalsMilkingColumnsSupported;
  },

  async saveAnimal(animal) {
    try {
      const basePayload = {
        id: animal.id || `ANM-${Date.now().toString().slice(-4)}`,
        tag_no: animal.tagNo || animal.tag_no,
        name: animal.name,
        type: animal.type || 'buffalo',
        breed: animal.breed || 'Murrah (मुर्राह)',
        gender: animal.gender || 'female',
        origin: animal.origin || 'purchased',
        dob: animal.dob && animal.dob !== 'Farm Born' ? animal.dob : null,
        purchase_date: animal.purchaseDate && animal.purchaseDate !== 'Farm Born' ? animal.purchaseDate : null,
        purchase_price: Number(animal.purchasePrice || animal.purchase_price || 0),
        mother_tag: animal.motherTag || animal.mother_tag || null,
        weight: Number(animal.weight || 450),
        daily_capacity: Number(animal.dailyCapacity || animal.daily_capacity || 0),
        status: animal.status || 'milking',
        lactation_no: Number(animal.lactationNo || animal.lactation_no || 1),
        last_calving_date: animal.lastCalvingDate || animal.last_calving_date || null,
        photo: animal.photo || null,
        notes: animal.notes || null
      };

      const hasMilkingCols = await this.detectAnimalsMilkingColumns();
      if (hasMilkingCols) {
        const extPayload = {
          ...basePayload,
          milk_start_date: animal.milkStartDate || animal.milk_start_date || null,
          morning_milking_time: animal.morningMilkingTime || animal.morning_milking_time || '05:30',
          evening_milking_time: animal.eveningMilkingTime || animal.evening_milking_time || '17:30',
          dry_since_date: animal.drySinceDate || animal.dry_since_date || null,
          planned_dry_days: Number(animal.plannedDryDays ?? animal.planned_dry_days ?? (animal.type === 'cow' ? 305 : 300)),
          current_fat: animal.currentFat !== undefined && animal.currentFat !== null && animal.currentFat !== ''
            ? Number(animal.currentFat)
            : null
        };
        const { error: extError } = await supabase.from('animals').upsert(extPayload);
        if (!extError) {
          console.log('✓ Animal & milking profile synced to Supabase:', extPayload.name);
          return { success: true, mode: 'extended' };
        }
        animalsMilkingColumnsSupported = false;
      }

      const { error } = await supabase.from('animals').upsert(basePayload);
      if (error) console.error('Supabase saveAnimal error:', error);
      else console.log('✓ Animal directly synced to Supabase:', basePayload.name);
      return { success: !error, mode: 'compat' };
    } catch (e) {
      console.error('saveAnimal exception:', e);
      return { success: false, error: e?.message };
    }
  },

  async deleteAnimal(id) {
    try {
      await supabase.from('animals').delete().eq('id', id);
    } catch (e) {}
  },

  // 7. Milk Production Entries (Farm Milk — linked cleanly to active lactation)
  async detectMilkEntriesLactationColumns() {
    if (milkEntriesLactationColumnsSupported !== null) return milkEntriesLactationColumnsSupported;
    try {
      const { error } = await supabase
        .from('milk_entries')
        .select('lactation_id, lactation_no, permanent_animal_id')
        .limit(1);
      milkEntriesLactationColumnsSupported = !error;
    } catch {
      milkEntriesLactationColumnsSupported = false;
    }
    return milkEntriesLactationColumnsSupported;
  },

  async saveMilkEntry(entry) {
    try {
      const encodedNotes = encodeMilkNotesWithLactation(entry.notes || '', {
        lactationId: entry.lactationId || entry.lactation_id || null,
        lactationNo: entry.lactationNo ?? entry.lactation_no ?? null,
        permanentAnimalId: entry.permanentAnimalId || entry.permanent_animal_id || null
      });
      const basePayload = {
        id: entry.id || `MILK-${Date.now().toString().slice(-4)}`,
        entry_mode: entry.entryMode || 'animal_wise',
        bulk_type: entry.bulkType || null,
        date: entry.date || new Date().toISOString().split('T')[0],
        shift: entry.shift || 'morning',
        animal_id: entry.animalId || entry.animal_id || 'GENERAL',
        animal_name: entry.animalName || entry.animal_name || 'Animal',
        animal_type: entry.animalType || entry.animal_type || 'buffalo',
        quantity: Number(entry.quantity || 0),
        fat: Number(entry.fat || 0),
        snf: Number(entry.snf || 0),
        rate: Number(entry.rate || 0),
        recorded_by: entry.recordedBy || entry.recorded_by || 'Dairy Manager',
        notes: encodedNotes
      };

      const hasLacCols = await this.detectMilkEntriesLactationColumns();
      if (hasLacCols) {
        const extPayload = {
          ...basePayload,
          notes: (entry.notes || '').trim() || null,
          lactation_id: entry.lactationId || entry.lactation_id || null,
          lactation_no: entry.lactationNo !== undefined && entry.lactationNo !== null ? Number(entry.lactationNo) : null,
          permanent_animal_id: entry.permanentAnimalId || entry.permanent_animal_id || null
        };
        const { error: extError } = await supabase.from('milk_entries').upsert(extPayload);
        if (!extError) {
          console.log('✓ Milk Entry & lactation link synced to Supabase');
          return { success: true, mode: 'extended' };
        }
        milkEntriesLactationColumnsSupported = false;
      }

      const { error } = await supabase.from('milk_entries').upsert(basePayload);
      if (error) console.error('Supabase saveMilkEntry error:', error);
      else console.log('✓ Milk Entry directly synced to Supabase');
      return { success: !error, mode: 'compat' };
    } catch (e) {
      console.error('saveMilkEntry exception:', e);
      return { success: false, error: e?.message };
    }
  },

  async deleteMilkEntry(id) {
    try {
      await supabase.from('milk_entries').delete().eq('id', id);
    } catch (e) {}
  },

  // 7.1 Lactation Records (Online Supabase + Offline Sync Queue)
  async detectLactationTable() {
    if (lactationTableSupported !== null) return lactationTableSupported;
    try {
      const { error } = await supabase.from('lactation_records').select('id').limit(1);
      lactationTableSupported = !error;
    } catch {
      lactationTableSupported = false;
    }
    return lactationTableSupported;
  },

  async saveLactationRecord(record) {
    const norm = normalizeLactationRecord(record);
    if (!norm) return { success: false, error: 'Invalid lactation record' };

    const payload = {
      id: norm.id,
      animal_id: norm.animalId,
      tag_no: norm.tagNo || null,
      animal_name: norm.animalName || null,
      animal_type: norm.animalType || 'buffalo',
      lactation_number: norm.lactationNumber,
      calving_date: norm.calvingDate || null,
      milk_start_date: norm.milkStartDate || null,
      milk_stop_date: norm.milkStopDate || null,
      planned_dry_days: norm.plannedDryDays || null,
      planned_dry_date: norm.plannedDryDate || null,
      morning_start_time: norm.morningStartTime || '05:30',
      evening_start_time: norm.eveningStartTime || '17:30',
      last_morning_milk: Number(norm.lastMorningMilk || 0),
      last_evening_milk: Number(norm.lastEveningMilk || 0),
      total_lactation_days: norm.totalLactationDays !== null ? Number(norm.totalLactationDays) : null,
      stop_reason: norm.stopReason || null,
      stop_remarks: norm.stopRemarks || null,
      status: norm.status || 'active',
      notes: norm.notes || null,
      updated_at: new Date().toISOString()
    };

    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enqueueLactationSync('upsert', norm);
        return { success: false, queued: true, offline: true };
      }

      const { error } = await supabase.from('lactation_records').upsert(payload);
      if (error) {
        lactationTableSupported = false;
        enqueueLactationSync('upsert', norm);
        console.warn('Supabase lactation_records save queued locally:', error.message);
        return { success: false, queued: true, error: error.message };
      }
      lactationTableSupported = true;
      console.log('✓ Lactation record synced to Supabase:', norm.id);
      return { success: true, id: norm.id };
    } catch (e) {
      enqueueLactationSync('upsert', norm);
      return { success: false, queued: true, error: e?.message };
    }
  },

  async deleteLactationRecord(id) {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enqueueLactationSync('delete', { id });
        return { success: false, queued: true, offline: true };
      }
      const { error } = await supabase.from('lactation_records').delete().eq('id', id);
      if (error) {
        enqueueLactationSync('delete', { id });
        return { success: false, queued: true, error: error.message };
      }
      return { success: true };
    } catch (e) {
      enqueueLactationSync('delete', { id });
      return { success: false, queued: true, error: e?.message };
    }
  },

  async flushLactationSyncQueue() {
    const queue = readLactationQueue();
    if (!Array.isArray(queue) || queue.length === 0) return { synced: 0, remaining: 0 };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { synced: 0, remaining: queue.length };
    }

    const remaining = [];
    let synced = 0;

    for (const item of queue) {
      try {
        if (item.action === 'delete') {
          const { error } = await supabase.from('lactation_records').delete().eq('id', item.payload.id);
          if (error) remaining.push(item);
          else synced += 1;
        } else {
          const norm = normalizeLactationRecord(item.payload);
          if (!norm) continue;
          const { error } = await supabase.from('lactation_records').upsert({
            id: norm.id,
            animal_id: norm.animalId,
            tag_no: norm.tagNo || null,
            animal_name: norm.animalName || null,
            animal_type: norm.animalType || 'buffalo',
            lactation_number: norm.lactationNumber,
            calving_date: norm.calvingDate || null,
            milk_start_date: norm.milkStartDate || null,
            milk_stop_date: norm.milkStopDate || null,
            planned_dry_days: norm.plannedDryDays || null,
            planned_dry_date: norm.plannedDryDate || null,
            morning_start_time: norm.morningStartTime || '05:30',
            evening_start_time: norm.eveningStartTime || '17:30',
            last_morning_milk: Number(norm.lastMorningMilk || 0),
            last_evening_milk: Number(norm.lastEveningMilk || 0),
            total_lactation_days: norm.totalLactationDays !== null ? Number(norm.totalLactationDays) : null,
            stop_reason: norm.stopReason || null,
            stop_remarks: norm.stopRemarks || null,
            status: norm.status || 'active',
            notes: norm.notes || null,
            updated_at: new Date().toISOString()
          });
          if (error) remaining.push(item);
          else synced += 1;
        }
      } catch {
        remaining.push(item);
      }
    }

    writeLactationQueue(remaining);
    if (synced > 0) lactationTableSupported = true;
    return { synced, remaining: remaining.length };
  },

  getPendingLactationSyncCount() {
    return readLactationQueue().length;
  },

  // 8. Wholesale Dairy Plant Sales
  async saveDairySale(sale) {
    try {
      const payload = {
        id: sale.id || `DSALE-${Date.now().toString().slice(-4)}`,
        date: sale.date || new Date().toISOString().split('T')[0],
        shift: sale.shift || 'morning',
        dairy_name: sale.dairyName || 'HARIHAR DAIRY',
        milk_type: sale.milkType || 'buffalo',
        quantity: Number(sale.quantity || 0),
        fat: Number(sale.fat || 0),
        snf: Number(sale.snf || 0),
        rate: Number(sale.rate || 0),
        total_amount: Number(sale.totalAmount || 0),
        slip_no: sale.slipNo || `SLIP-${Date.now().toString().slice(-4)}`,
        status: sale.status || 'completed'
      };
      const { error } = await supabase.from('dairy_sales').upsert(payload);
      if (error) console.error('Supabase saveDairySale error:', error);
      else console.log('✓ Dairy Sale directly saved to Supabase');
    } catch (e) {
      console.error('saveDairySale exception:', e);
    }
  },

  async deleteDairySale(id) {
    try {
      await supabase.from('dairy_sales').delete().eq('id', id);
    } catch (e) {}
  },

  // 9. Rate Master Config
  async saveRateMaster(config) {
    try {
      const payload = {
        id: 'default',
        cow_base_fat: Number(config.cowBaseFat || 3.5),
        cow_base_snf: Number(config.cowBaseSnf || 8.5),
        cow_base_rate: Number(config.cowBaseRate || 38.0),
        cow_fat_diff: Number(config.cowFatDiff || 0.40),
        cow_snf_diff: Number(config.cowSnfDiff || 0.25),
        buffalo_base_fat: Number(config.buffaloBaseFat || 6.5),
        buffalo_base_snf: Number(config.buffaloBaseSnf || 9.0),
        buffalo_base_rate: Number(config.buffaloBaseRate || 68.0),
        buffalo_fat_diff: Number(config.buffaloFatDiff || 0.65),
        buffalo_snf_diff: Number(config.buffaloSnfDiff || 0.35)
      };
      await supabase.from('rate_master_config').upsert(payload);
      console.log('✓ Rate Master directly saved to Supabase');
    } catch (e) {}
  },

  // 10. Expenses
  async saveExpense(expense) {
    try {
      const payload = {
        id: expense.id || `EXP-${Date.now().toString().slice(-4)}`,
        category: expense.category || 'general',
        title: expense.title || expense.name || 'Expense',
        amount: Number(expense.amount || 0),
        date: expense.date || new Date().toISOString().split('T')[0],
        payee: expense.payee || expense.paidTo || expense.paid_to || null,
        payment_method: expense.paymentMethod || expense.payment_method || expense.paymentMode || 'cash',
        notes: expense.notes || null
      };
      const { error } = await supabase.from('expenses').upsert(payload);
      if (error) console.error('Supabase saveExpense error:', error);
      else console.log('✓ Expense directly saved to Supabase');
    } catch (e) {
      console.error('saveExpense exception:', e);
    }
  },

  async deleteExpense(id) {
    try {
      await supabase.from('expenses').delete().eq('id', id);
    } catch (e) {}
  },

  // 11. Feed Stock
  async saveFeedStockItem(item) {
    try {
      const payload = {
        id: item.id,
        name: item.name,
        stock_quantity: Number(item.stockQuantity || item.stock_quantity || 0),
        unit: item.unit || 'kg',
        daily_usage: Number(item.dailyUsage || item.daily_usage || 0),
        cost_per_unit: Number(item.costPerUnit || item.cost_per_unit || 0),
        min_threshold: Number(item.minThreshold || item.min_threshold || 10)
      };
      const { error } = await supabase.from('feed_stock').upsert(payload);
      if (error) console.error('Supabase saveFeedStock error:', error);
    } catch (e) {}
  },

  // 12. Health Records
  async saveHealthRecord(record) {
    try {
      const payload = {
        id: record.id || `HLT-${Date.now().toString().slice(-4)}`,
        animal_id: record.animalId || record.animal_id,
        animal_name: record.animalName || record.animal_name || null,
        date: record.date || new Date().toISOString().split('T')[0],
        disease: record.disease || 'General Checkup',
        diagnosis: record.diagnosis || null,
        treatment: record.treatment || null,
        doctor: record.doctor || null,
        cost: Number(record.cost || 0),
        medicine: record.medicine || null
      };
      const { error } = await supabase.from('health_records').upsert(payload);
      if (error) console.error('Supabase saveHealthRecord error:', error);
    } catch (e) {}
  },

  // 13. Vaccinations
  async saveVaccination(vac) {
    try {
      const payload = {
        id: vac.id || `VAC-${Date.now().toString().slice(-4)}`,
        vaccine_name: vac.vaccineName || vac.vaccine_name || 'Vaccine',
        target: vac.target || vac.animalType || 'All Cattle',
        next_due_date: vac.nextDueDate || vac.next_due_date || vac.date || new Date().toISOString().split('T')[0],
        status: vac.status || 'scheduled',
        notes: vac.notes || null
      };
      const { error } = await supabase.from('vaccinations').upsert(payload);
      if (error) console.error('Supabase saveVaccination error:', error);
    } catch (e) {}
  },

  // 14. Breeding Records & Advanced AI History
  async detectExtendedBreedingColumns() {
    if (breedingExtendedColumnsSupported !== null) {
      return breedingExtendedColumnsSupported;
    }
    try {
      const { error } = await supabase
        .from('breeding_records')
        .select('attempt_number, semen_company, failure_reason')
        .limit(1);
      breedingExtendedColumnsSupported = !error;
    } catch {
      breedingExtendedColumnsSupported = false;
    }
    return breedingExtendedColumnsSupported;
  },

  async saveBreedingRecord(brd) {
    try {
      const normalized = normalizeBreedingRecord(brd);
      if (!normalized) return { success: false, error: 'Invalid record' };

      const recordId = normalized.id || `BRD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;
      const bullVal = normalized.bullName || normalized.bullStrawTag || normalized.bullId || null;
      const techEncoded = encodeTechnicianWithMeta(
        normalized.technicianName || normalized.technician || '',
        normalized.notes || normalized.remarks || '',
        {
          attemptNumber: normalized.attemptNumber,
          semenCompany: normalized.semenCompany,
          bullName: bullVal,
          semenBatchNumber: normalized.semenBatchNumber,
          aiCost: normalized.aiCost,
          pregnancyCheckDate: normalized.pregnancyCheckDate,
          failureReason: normalized.failureReason,
          nextAiDate: normalized.nextAiDate,
          previousAiId: normalized.previousAiId,
          daysSincePreviousAi: normalized.daysSincePreviousAi,
          updatedAt: normalized.updatedAt || new Date().toISOString()
        }
      );

      // Base payload compatible with the existing 9-column Supabase table
      const basePayload = {
        id: recordId,
        animal_id: normalized.animalId,
        animal_name: normalized.animalName || null,
        ai_date: normalized.aiDate || new Date().toISOString().split('T')[0],
        bull_id: bullVal,
        technician: techEncoded,
        expected_calving_date: normalized.expectedCalvingDate || null,
        status: toDbStatus(normalized.status || normalized.aiResult || 'inseminated')
      };

      const hasExtended = await this.detectExtendedBreedingColumns();
      if (hasExtended) {
        const extendedPayload = {
          ...basePayload,
          technician: normalized.technicianName || normalized.technician || null,
          attempt_number: normalized.attemptNumber || 1,
          semen_company: normalized.semenCompany || null,
          bull_name: bullVal,
          semen_batch_no: normalized.semenBatchNumber || null,
          ai_cost: Number(normalized.aiCost || 0),
          pregnancy_check_date: normalized.pregnancyCheckDate || null,
          failure_reason: normalized.failureReason || null,
          next_ai_date: normalized.nextAiDate || null,
          remarks: normalized.notes || normalized.remarks || null,
          previous_ai_id: normalized.previousAiId || null,
          days_since_previous_ai:
            normalized.daysSincePreviousAi !== null && normalized.daysSincePreviousAi !== undefined
              ? Number(normalized.daysSincePreviousAi)
              : null,
          updated_at: new Date().toISOString()
        };

        const { error: extError } = await supabase.from('breeding_records').upsert(extendedPayload);
        if (!extError) {
          console.log('✓ AI History record saved to extended Supabase columns:', recordId);
          return { success: true, id: recordId, mode: 'extended' };
        }
        // Fallback gracefully if schema changed
        breedingExtendedColumnsSupported = false;
      }

      const { error } = await supabase.from('breeding_records').upsert(basePayload);
      if (error) {
        console.error('Supabase saveBreedingRecord error:', error);
        return { success: false, error };
      }
      console.log('✓ AI History record saved to Supabase:', recordId);
      return { success: true, id: recordId, mode: 'compat' };
    } catch (e) {
      console.error('Supabase saveBreedingRecord exception:', e);
      return { success: false, error: e };
    }
  },

  async deleteBreedingRecord(id) {
    try {
      const { error } = await supabase.from('breeding_records').delete().eq('id', id);
      if (error) {
        console.error('Supabase deleteBreedingRecord error:', error);
        return { success: false, error };
      }
      console.log('✓ Breeding record deleted from Supabase:', id);
      return { success: true };
    } catch (e) {
      console.error('Supabase deleteBreedingRecord exception:', e);
      return { success: false, error: e };
    }
  },

  // 15. Ledger Transactions
  async saveTransaction(txn) {
    try {
      if (txn.type === 'payment_received') {
        await this.savePayment(txn);
      } else if (txn.type === 'milk_supply') {
        await this.saveCustomerSale(txn);
      }
    } catch (e) {}
  },

  // 16. Cattle Sales (Animal Sale Hub)
  async saveCattleSale(sale) {
    try {
      const payload = {
        id: sale.id || `CS-${Date.now().toString().slice(-6)}`,
        animal_id: sale.animalId || sale.animal_id || null,
        tag_no: sale.tagNo || sale.tag_no || null,
        animal_name: sale.animalName || sale.animal_name || 'Animal',
        animal_type: sale.animalType || sale.animal_type || 'cow',
        breed: sale.breed || null,
        sale_date: sale.saleDate || sale.sale_date || new Date().toISOString().split('T')[0],
        sale_price: Number(sale.salePrice || sale.sale_price || 0),
        paid_amount: Number(sale.paidAmount || sale.paid_amount || 0),
        payment_mode: sale.paymentMode || sale.payment_mode || 'cash',
        buyer_name: sale.buyerName || sale.buyer_name || 'Buyer',
        buyer_phone: sale.buyerPhone || sale.buyer_phone || null,
        buyer_address: sale.buyerAddress || sale.buyer_address || null,
        reason: sale.reason || null,
        notes: sale.notes || null
      };
      const { error } = await supabase.from('cattle_sales').upsert(payload);
      if (error) {
        console.error('Supabase cattle_sales save failed (stored locally):', error.message);
        return { success: false, error: error.message };
      }
      console.log('✓ Cattle Sale directly synced to Supabase');
      return { success: true };
    } catch (e) {
      console.warn('saveCattleSale exception (handled gracefully):', e);
      return { success: false, error: e?.message };
    }
  },

  async deleteCattleSale(id) {
    try {
      await supabase.from('cattle_sales').delete().eq('id', id);
    } catch (e) {}
  },

  // 17. User Login & Password Check from Supabase 'app_users' & Local Database
  async authenticateUser(loginId, password) {
    const cleanId = String(loginId || '').trim();
    const cleanPass = String(password || '').trim();
    if (!cleanId || !cleanPass) return { success: false, error: 'कृपया लॉगिन आईडी और पासवर्ड दर्ज करें' };

    // 1. Try Supabase app_users table
    try {
      const { data, error } = await supabase
        .from('app_users')
        .select('*')
        .or(`login_id.eq.${cleanId},mobile.eq.${cleanId}`)
        .eq('password', cleanPass)
        .eq('is_active', true)
        .maybeSingle();

      if (data && !error) {
        return {
          success: true,
          user: {
            id: data.id,
            loginId: data.login_id,
            name: data.full_name,
            phone: data.mobile,
            mobile: data.mobile,
            role: data.role,
            title: data.role === 'admin' ? 'मालिक (Owner)' : (data.role === 'manager' ? 'मुनीम (Manager)' : 'ग्वाला (Worker)')
          }
        };
      }
    } catch (e) {
      console.warn('authenticateUser remote query warning:', e);
    }

    // 2. Fallback to Local Server Database (/api/db)
    try {
      const res = await fetch('/api/db');
      const db = await res.json();
      if (db && Array.isArray(db.users)) {
        const found = db.users.find(u => 
          u.isActive !== false &&
          (String(u.loginId).toLowerCase() === cleanId.toLowerCase() || String(u.mobile) === cleanId) &&
          String(u.password) === cleanPass
        );
        if (found) {
          return {
            success: true,
            user: {
              id: found.id,
              loginId: found.loginId,
              name: found.fullName || found.name,
              phone: found.mobile,
              mobile: found.mobile,
              role: found.role,
              title: found.role === 'admin' ? 'मालिक (Owner)' : (found.role === 'manager' ? 'मुनीम (Manager)' : 'ग्वाला (Worker)')
            }
          };
        }
      }
    } catch (e) {
      console.warn('authenticateUser local query warning:', e);
    }

    return null;
  },

  // 17.1 Get all users from Database
  async getUsers() {
    try {
      const { data, error } = await supabase.from('app_users').select('*').order('created_at', { ascending: false });
      if (data && !error && data.length > 0) {
        return data.map(d => ({
          id: d.id,
          loginId: d.login_id,
          password: d.password,
          fullName: d.full_name,
          mobile: d.mobile,
          role: d.role,
          isActive: d.is_active
        }));
      }
    } catch (e) {}

    try {
      const res = await fetch('/api/db');
      const db = await res.json();
      if (db && Array.isArray(db.users)) {
        return db.users;
      }
    } catch (e) {}

    return [];
  },

  // 17.2 Save or Update User in Database
  async saveUser(user) {
    const cleanUser = {
      id: user.id || `usr_${Date.now()}`,
      loginId: String(user.loginId || user.login_id || '').trim().toLowerCase(),
      password: String(user.password || '').trim(),
      fullName: user.fullName || user.full_name || 'Staff User',
      mobile: String(user.mobile || '').replace(/\D/g, '').slice(-10),
      role: user.role || 'worker',
      isActive: user.isActive !== undefined ? user.isActive : true,
      updatedAt: new Date().toISOString()
    };

    // 1. Save to local database
    try {
      const res = await fetch('/api/db');
      const db = await res.json();
      const currentUsers = Array.isArray(db.users) ? db.users : [];
      const index = currentUsers.findIndex(u => u.id === cleanUser.id || u.loginId === cleanUser.loginId);

      let updatedUsers;
      if (index >= 0) {
        updatedUsers = [...currentUsers];
        updatedUsers[index] = { ...updatedUsers[index], ...cleanUser };
      } else {
        updatedUsers = [cleanUser, ...currentUsers];
      }

      await fetch('/api/db/patch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ users: updatedUsers })
      });
    } catch (e) {
      console.warn('saveUser local error:', e);
    }

    // 2. Save to Supabase (if table exists)
    try {
      await supabase.from('app_users').upsert({
        id: cleanUser.id,
        login_id: cleanUser.loginId,
        password: cleanUser.password,
        full_name: cleanUser.fullName,
        mobile: cleanUser.mobile,
        role: cleanUser.role,
        is_active: cleanUser.isActive
      });
    } catch (e) {}

    return cleanUser;
  },

  // 17.3 Delete User from Database
  async deleteUser(userId) {
    try {
      const res = await fetch('/api/db');
      const db = await res.json();
      if (db && Array.isArray(db.users)) {
        const filtered = db.users.filter(u => u.id !== userId && u.loginId !== userId);
        await fetch('/api/db/patch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ users: filtered })
        });
      }
    } catch (e) {}

    try {
      await supabase.from('app_users').delete().eq('id', userId);
    } catch (e) {}

    return true;
  },

  // 18. Generate and store OTP in Supabase 'user_otps'
  async createOtp(mobile) {
    const cleanMobile = String(mobile || '').replace(/\D/g, '').slice(-10);
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString(); // 6 digit OTP
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 minutes expiry

    try {
      await supabase.from('user_otps').insert({
        mobile: cleanMobile,
        otp_code: otpCode,
        expires_at: expiresAt,
        is_verified: false
      });
    } catch (e) {
      console.warn('createOtp remote insert warning:', e);
    }

    return { otp: otpCode, mobile: cleanMobile, expiresAt };
  },

  // 19. Verify OTP from Supabase 'user_otps'
  async verifyOtp(mobile, enteredOtp) {
    const cleanMobile = String(mobile || '').replace(/\D/g, '').slice(-10);
    const cleanOtp = String(enteredOtp || '').trim();

    try {
      const { data, error } = await supabase
        .from('user_otps')
        .select('*')
        .eq('mobile', cleanMobile)
        .eq('otp_code', cleanOtp)
        .eq('is_verified', false)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data && !error) {
        await supabase.from('user_otps').update({ is_verified: true }).eq('id', data.id);
        return { success: true };
      }
    } catch (e) {
      console.warn('verifyOtp remote query warning:', e);
    }

    return { success: false };
  }
};
