-- ====================================================================
-- SHIVAJI COMPUTER MILK PRO
-- ADVANCED MILKING DETAILS & LACTATION MANAGEMENT — SUPABASE MIGRATION
-- ====================================================================
-- SAFE & NON-DESTRUCTIVE:
--   * Never changes existing Animal IDs (e.g., ANM-xxxx / CF-001).
--   * Never deletes or overwrites existing animals, breeding_records,
--     milk_entries, customers, milk_deliveries, or sales history.
--   * Enforces ONE active lactation per animal via partial unique index.
--   * Enforces unique (animal_id, lactation_number) per animal.
-- ====================================================================

BEGIN;

-- 1. Safely extend public.animals with optional milking profile columns
ALTER TABLE public.animals
    ADD COLUMN IF NOT EXISTS last_calving_date DATE,
    ADD COLUMN IF NOT EXISTS milk_start_date DATE,
    ADD COLUMN IF NOT EXISTS morning_milking_time TEXT DEFAULT '05:30',
    ADD COLUMN IF NOT EXISTS evening_milking_time TEXT DEFAULT '17:30',
    ADD COLUMN IF NOT EXISTS dry_since_date DATE,
    ADD COLUMN IF NOT EXISTS planned_dry_days INTEGER DEFAULT 305,
    ADD COLUMN IF NOT EXISTS current_fat NUMERIC(4, 2);

-- 2. Create dedicated public.lactation_records table
CREATE TABLE IF NOT EXISTS public.lactation_records (
    id TEXT PRIMARY KEY,
    animal_id TEXT NOT NULL REFERENCES public.animals(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    tag_no TEXT,
    animal_name TEXT,
    animal_type TEXT DEFAULT 'buffalo',
    lactation_number INTEGER NOT NULL DEFAULT 1,
    calving_date DATE,
    milk_start_date DATE,
    milk_stop_date DATE,
    planned_dry_days INTEGER DEFAULT 305,
    planned_dry_date DATE,
    morning_start_time TEXT DEFAULT '05:30',
    evening_start_time TEXT DEFAULT '17:30',
    last_morning_milk NUMERIC(8, 2) DEFAULT 0,
    last_evening_milk NUMERIC(8, 2) DEFAULT 0,
    total_lactation_days INTEGER,
    stop_reason TEXT,
    stop_remarks TEXT,
    status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'dry' | 'completed'
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Integrity & safety constraints
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_lactation_number_positive'
    ) THEN
        ALTER TABLE public.lactation_records
            ADD CONSTRAINT chk_lactation_number_positive
            CHECK (lactation_number >= 1) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_lactation_status_valid'
    ) THEN
        ALTER TABLE public.lactation_records
            ADD CONSTRAINT chk_lactation_status_valid
            CHECK (status IN ('active', 'dry', 'completed')) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_lactation_dates_order'
    ) THEN
        ALTER TABLE public.lactation_records
            ADD CONSTRAINT chk_lactation_dates_order
            CHECK (
                milk_stop_date IS NULL
                OR milk_start_date IS NULL
                OR milk_stop_date >= milk_start_date
            ) NOT VALID;
    END IF;
END $$;

-- 4. Prevent duplicate active lactations per animal (database-level guarantee!)
CREATE UNIQUE INDEX IF NOT EXISTS uniq_lactation_one_active_per_animal
    ON public.lactation_records (animal_id)
    WHERE status = 'active';

-- 5. Prevent duplicate lactation numbers for the same animal
CREATE UNIQUE INDEX IF NOT EXISTS uniq_lactation_animal_number
    ON public.lactation_records (animal_id, lactation_number);

-- 6. Performance indexes
CREATE INDEX IF NOT EXISTS idx_lactation_animal_id
    ON public.lactation_records (animal_id, lactation_number ASC);

CREATE INDEX IF NOT EXISTS idx_lactation_status
    ON public.lactation_records (status);

CREATE INDEX IF NOT EXISTS idx_lactation_milk_start_date
    ON public.lactation_records (milk_start_date DESC);

CREATE INDEX IF NOT EXISTS idx_lactation_milk_stop_date
    ON public.lactation_records (milk_stop_date DESC);

-- 7. Safely extend public.milk_entries to link individual production to active lactation
ALTER TABLE public.milk_entries
    ADD COLUMN IF NOT EXISTS lactation_id TEXT,
    ADD COLUMN IF NOT EXISTS lactation_no INTEGER,
    ADD COLUMN IF NOT EXISTS permanent_animal_id TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_milk_entries_lactation'
    ) THEN
        ALTER TABLE public.milk_entries
            ADD CONSTRAINT fk_milk_entries_lactation
            FOREIGN KEY (lactation_id)
            REFERENCES public.lactation_records(id)
            ON DELETE SET NULL
            NOT VALID;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_milk_entries_lactation_id
    ON public.milk_entries (lactation_id);

CREATE INDEX IF NOT EXISTS idx_milk_entries_animal_date_shift
    ON public.milk_entries (animal_id, date, shift);

-- 8. Prevent duplicate individual milk entries for same animal + date + shift (non-bulk only)
CREATE UNIQUE INDEX IF NOT EXISTS uniq_milk_entry_animal_date_shift
    ON public.milk_entries (LOWER(TRIM(animal_id)), date, LOWER(TRIM(shift)))
    WHERE COALESCE(entry_mode, 'animal_wise') = 'animal_wise'
      AND animal_id IS NOT NULL
      AND animal_id NOT IN ('GENERAL', 'COW-BULK', 'BUF-BULK');

-- 9. Updated-at & duration auto-calculation trigger for lactation_records
CREATE OR REPLACE FUNCTION public.fn_lactation_records_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();

    IF NEW.planned_dry_date IS NULL
       AND NEW.milk_start_date IS NOT NULL
       AND NEW.planned_dry_days IS NOT NULL
       AND NEW.planned_dry_days > 0 THEN
        NEW.planned_dry_date := NEW.milk_start_date + NEW.planned_dry_days;
    END IF;

    IF NEW.milk_stop_date IS NOT NULL AND NEW.milk_start_date IS NOT NULL THEN
        NEW.total_lactation_days := GREATEST(0, (NEW.milk_stop_date - NEW.milk_start_date));
        IF NEW.status = 'active' THEN
            NEW.status := 'dry';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lactation_records_before_write ON public.lactation_records;
CREATE TRIGGER trg_lactation_records_before_write
    BEFORE INSERT OR UPDATE ON public.lactation_records
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_lactation_records_before_write();

-- 10. Enable RLS & set permissive policies matching existing app architecture
ALTER TABLE public.lactation_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public Read All" ON public.lactation_records;
CREATE POLICY "Public Read All" ON public.lactation_records FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public Insert All" ON public.lactation_records;
CREATE POLICY "Public Insert All" ON public.lactation_records FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Public Update All" ON public.lactation_records;
CREATE POLICY "Public Update All" ON public.lactation_records FOR UPDATE USING (true);

DROP POLICY IF EXISTS "Public Delete All" ON public.lactation_records;
CREATE POLICY "Public Delete All" ON public.lactation_records FOR DELETE USING (true);

-- 11. Reporting View: Lactation Summary per Record
CREATE OR REPLACE VIEW public.v_lactation_summary AS
SELECT
    l.id AS lactation_id,
    l.animal_id,
    COALESCE(l.tag_no, a.tag_no) AS tag_no,
    COALESCE(l.animal_name, a.name) AS animal_name,
    COALESCE(l.animal_type, a.type) AS animal_type,
    a.breed,
    l.lactation_number,
    l.calving_date,
    l.milk_start_date,
    l.milk_stop_date,
    l.planned_dry_date,
    l.status,
    CASE
        WHEN l.milk_start_date IS NULL THEN 0
        WHEN l.milk_stop_date IS NOT NULL THEN GREATEST(0, (l.milk_stop_date - l.milk_start_date))
        ELSE GREATEST(0, (CURRENT_DATE - l.milk_start_date))
    END AS days_in_milk,
    l.stop_reason,
    l.stop_remarks,
    COALESCE(SUM(m.quantity), 0) AS total_milk_liters,
    ROUND(AVG(m.fat) FILTER (WHERE m.fat > 0), 2) AS avg_fat,
    COUNT(DISTINCT m.date) AS recorded_days
FROM public.lactation_records l
LEFT JOIN public.animals a ON a.id = l.animal_id
LEFT JOIN public.milk_entries m
    ON m.lactation_id = l.id
    OR (
        m.lactation_id IS NULL
        AND COALESCE(m.entry_mode, 'animal_wise') = 'animal_wise'
        AND (m.permanent_animal_id = l.animal_id OR LOWER(TRIM(m.animal_id)) = LOWER(TRIM(COALESCE(a.tag_no, ''))))
        AND l.milk_start_date IS NOT NULL
        AND m.date >= l.milk_start_date
        AND (l.milk_stop_date IS NULL OR m.date <= l.milk_stop_date)
    )
GROUP BY l.id, a.tag_no, a.name, a.type, a.breed;

COMMIT;
