# AI Dairy Manager — AI Tools Module Documentation

## 1. Overview & Architecture
The **AI Tools** module integrates directly into the existing React + Vite + Supabase Dairy Management Software without altering existing authentication, dashboards, or database tables.

### Added Files
- `netlify.toml` — Netlify build, functions (`netlify/functions`), and SPA routing configuration.
- `netlify/functions/ai-dairy.js` — Secure server-side Netlify Function for AI completions.
- `src/services/aiClient.js` — Frontend client calling `/.netlify/functions/ai-dairy`.
- `src/services/aiAnalyticsService.js` — Deterministic analytics & forecasting engine over live Supabase/AppContext records.
- `src/services/exportService.js` — PDF (`jspdf` + `jspdf-autotable`) and Excel (`.xlsx` via `xlsx`) report generator.
- `src/components/ai/AIToolsHub.jsx` — Main 8-card responsive hub.
- `src/components/ai/AIInsightBanner.jsx` — Shared AI narrative panel with loading/error handling.
- `src/components/ai/tools/`:
  - `AIDairyAssistant.jsx` — Hindi/English chat assistant backed by real database figures.
  - `MilkAnalysisAI.jsx` — Morning/Evening comparison, daily/weekly/monthly charts & ±25% anomaly detection.
  - `ProfitLossAI.jsx` — Daily/Monthly/Yearly P&L, feed/labor/utility/fuel/medicine buckets, high-expense flags, and projection estimates.
  - `AnimalManagementAI.jsx` — Herd records, pregnancy/calving countdown, vaccination alerts, declining yield checks, and non-diagnostic veterinary warning.
  - `CustomerManagementAI.jsx` — Pending customer dues, ≥20% declining order detection, monthly statements, and Hindi WhatsApp reminders.
  - `AnimalFeedCalculator.jsx` — Weight & milk yield ration calculator with editable feed prices and nutritionist warning flags.
  - `MilkPredictionAI.jsx` — Linear-trend statistical milk forecasts clearly labeled as estimates only.
  - `AIReportGenerator.jsx` — Daily, Monthly, Animal-Wise, Customer-Wise, and Income & Expense reports with PDF and Excel (`.xlsx`) downloads.

### Modified Existing Files
- `package.json` — Added `xlsx` dependency.
- `vite.config.js` — Added local dev middleware for `/.netlify/functions/ai-dairy`.
- `src/components/layout/Sidebar.jsx` — Added **AI TOOLS** menu item.
- `src/App.jsx` — Added `case 'ai-tools': return <AIToolsHub />;`.
- `src/components/dashboard/Dashboard.jsx` — Added **AI Tools** quick-access shortcut button in header.

---

## 2. Database Tables Used (No Duplicate Tables Created)
- `milk_deliveries` — Retail customer milk deliveries & billing.
- `dairy_sales` — Wholesale dairy plant deliveries.
- `payments` — Customer payment receipts.
- `customers` — Customer directory (phone numbers are **stripped** before any data is sent to the AI provider).
- `animals` — Cattle herd inventory, weight, `daily_capacity`, and status.
- `breeding_records` — AI dates, pregnancy status, and `expected_calving_date`.
- `milk_entries` — Animal-wise / bulk farm milk logs.
- `expenses` — Farm expenses (`feed`, `fodder`, `labor`, `utility`, `fuel`/petrol detection, `medicine`, `equipment`, `other`).
- `health_records`, `vaccinations`, `feed_stock`, `farm_profile`.

---

## 3. Security & Privacy Controls
1. **Server-Side API Keys**: `GEMINI_API_KEY` or `OPENAI_API_KEY` are read strictly inside `netlify/functions/ai-dairy.js` (`process.env`). Zero AI keys exist in frontend `src/` code.
2. **Role-Based Access Control (RBAC)**:
   - `admin` and `manager` have full access to all 8 AI tools.
   - `worker` role is blocked (`403 Forbidden`) from financial tools (`Profit & Loss AI`, `Customer Management AI`, financial reports, and financial chat questions).
3. **PII Redaction**: `sanitizeContext()` in `netlify/functions/ai-dairy.js` and `buildCompactAIContext()` in `aiAnalyticsService.js` strip phone numbers, UPI IDs, addresses, and passwords before calling external AI models.
4. **Read-Only Guardrails**: AI cannot delete, insert, or modify business records. WhatsApp messages require explicit user confirmation before opening `wa.me`.

---

## 4. Netlify Environment Variables & Deployment Steps
1. Open **Netlify Dashboard → Site Configuration → Environment Variables**.
2. Add **one** of the following AI API keys (recommended: Gemini):
   - `GEMINI_API_KEY` = your Google Gemini API key
   - *(Optional)* `GEMINI_MODEL` = `gemini-3.5-flash-lite` (default)
   - *Or* `OPENAI_API_KEY` = your OpenAI API key (and optional `AI_PROVIDER=openai`, `OPENAI_MODEL=gpt-4o-mini`)
3. *(Optional when login enforcement is enabled)*:
   - `SUPABASE_URL` = your Supabase project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase service role key
   - `ENFORCE_SUPABASE_USER_CHECK` = `true`
4. Push or merge the `feature/ai-tools-module` branch into `main` (or deploy `feature/ai-tools-module` as a Netlify branch preview first):
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions`
5. Trigger **Clear cache and deploy site** on Netlify so both `dist/` and `netlify/functions/ai-dairy.js` go live together.
