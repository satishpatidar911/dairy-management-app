-- ====================================================================
-- CATTLE SALES (पशु बिक्री) TABLE MIGRATION FOR SUPABASE
-- Run this script once in Supabase Dashboard -> SQL Editor -> New Query
-- ====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.cattle_sales (
    id TEXT PRIMARY KEY,
    animal_id TEXT,
    tag_no TEXT,
    animal_name TEXT NOT NULL DEFAULT 'Animal',
    animal_type TEXT NOT NULL DEFAULT 'buffalo', -- 'cow' | 'buffalo' | 'keda' | 'kedi'
    breed TEXT,
    sale_date DATE NOT NULL DEFAULT CURRENT_DATE,
    sale_price NUMERIC NOT NULL DEFAULT 0,
    paid_amount NUMERIC NOT NULL DEFAULT 0,
    payment_mode TEXT DEFAULT 'cash',
    buyer_name TEXT NOT NULL DEFAULT 'Buyer',
    buyer_phone TEXT,
    buyer_address TEXT,
    reason TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cattle_sales_sale_date ON public.cattle_sales (sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_cattle_sales_animal_id ON public.cattle_sales (animal_id);

-- Enable RLS and match existing app access policies (anon client read/write)
ALTER TABLE public.cattle_sales ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all read cattle_sales" ON public.cattle_sales;
CREATE POLICY "Allow all read cattle_sales" ON public.cattle_sales FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow all insert cattle_sales" ON public.cattle_sales;
CREATE POLICY "Allow all insert cattle_sales" ON public.cattle_sales FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all update cattle_sales" ON public.cattle_sales;
CREATE POLICY "Allow all update cattle_sales" ON public.cattle_sales FOR UPDATE USING (true);

DROP POLICY IF EXISTS "Allow all delete cattle_sales" ON public.cattle_sales;
CREATE POLICY "Allow all delete cattle_sales" ON public.cattle_sales FOR DELETE USING (true);

-- Restore the 2 real cattle sale records found in local backup (db.json)
INSERT INTO public.cattle_sales (
    id, animal_id, tag_no, animal_name, animal_type, breed,
    sale_date, sale_price, paid_amount, payment_mode,
    buyer_name, buyer_phone, buyer_address, reason, notes, created_at
) VALUES
(
    'CS-254549',
    'ANM-3500',
    'SJKF_2025_BHB_004_KAMLA',
    'KAMLA(CHANDAN DA WALI)',
    'buffalo',
    'Murrah (मुर्राह)',
    '2026-09-06',
    110000,
    110000,
    'cash',
    'CHANDAN DA',
    NULL,
    NULL,
    'Dry / Old Age',
    NULL,
    '2026-09-06T16:30:54.549Z'
),
(
    'CS-045433',
    'ANM-8080',
    'SJKF_2024_BHB_002_CHANDRAMUKHI',
    'CHANDRAMUKHI',
    'buffalo',
    'Murrah (मुर्राह)',
    '2026-09-06',
    95000,
    95000,
    'cash',
    'CHANDAN DA',
    NULL,
    'KALAPIPAL',
    'Other',
    NULL,
    '2026-09-06T16:27:25.433Z'
)
ON CONFLICT (id) DO NOTHING;

-- NOTE: These 2 animals are marked status='sold' in public.animals but had no sale record in backup.
-- You can record their real sale price, date & buyer directly from the Animal Sales page after deploying!
--   1. ANM-3736 | SJKF_2021_CWS_020_SINDHU      | SINDHU(KABRI KEDI)      (kedi, Gir)
--   2. ANM-6563 | SJKF_2025_BHB_009_WASUNDHARA  | VASHUNDHARA(JAGDISH)    (buffalo, Murrah)

COMMIT;
