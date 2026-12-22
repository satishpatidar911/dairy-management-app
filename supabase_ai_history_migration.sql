-- ====================================================================
-- SHIVAJI COMPUTER MILK SOFTWARE
-- ADVANCED AI HISTORY & REPEAT AI MANAGEMENT — SUPABASE MIGRATION
-- ====================================================================
-- SAFE & NON-DESTRUCTIVE:
--   * Never changes existing Animal IDs.
--   * Never deletes or overwrites existing breeding_records rows.
--   * Preserves all existing ai_date & expected_calving_date values.
--   * Backfills attempt_number, previous_ai_id & days_since_previous_ai safely.
-- ====================================================================

BEGIN;

-- 1. Extend public.breeding_records with full 14-field AI History columns
ALTER TABLE public.breeding_records
    ADD COLUMN IF NOT EXISTS attempt_number INTEGER DEFAULT 1,
    ADD COLUMN IF NOT EXISTS semen_company TEXT,
    ADD COLUMN IF NOT EXISTS bull_name TEXT,
    ADD COLUMN IF NOT EXISTS semen_batch_no TEXT,
    ADD COLUMN IF NOT EXISTS ai_cost NUMERIC(10, 2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS pregnancy_check_date DATE,
    ADD COLUMN IF NOT EXISTS failure_reason TEXT,
    ADD COLUMN IF NOT EXISTS next_ai_date DATE,
    ADD COLUMN IF NOT EXISTS remarks TEXT,
    ADD COLUMN IF NOT EXISTS previous_ai_id TEXT,
    ADD COLUMN IF NOT EXISTS days_since_previous_ai INTEGER,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 2. Add safe data validation constraints (NOT VALID first so legacy data never breaks)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_breeding_attempt_positive'
    ) THEN
        ALTER TABLE public.breeding_records
            ADD CONSTRAINT chk_breeding_attempt_positive
            CHECK (attempt_number IS NULL OR attempt_number >= 1) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_breeding_cost_non_negative'
    ) THEN
        ALTER TABLE public.breeding_records
            ADD CONSTRAINT chk_breeding_cost_non_negative
            CHECK (ai_cost IS NULL OR ai_cost >= 0) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_breeding_status_valid'
    ) THEN
        ALTER TABLE public.breeding_records
            ADD CONSTRAINT chk_breeding_status_valid
            CHECK (status IN ('inseminated', 'pending', 'pregnant', 'confirmed_pregnant', 'failed', 'calved')) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_breeding_previous_ai'
    ) THEN
        ALTER TABLE public.breeding_records
            ADD CONSTRAINT fk_breeding_previous_ai
            FOREIGN KEY (previous_ai_id)
            REFERENCES public.breeding_records(id)
            ON DELETE RESTRICT
            NOT VALID;
    END IF;
END $$;

-- 3. Performance Indexes for Animal-wise AI History lookups & Dashboard queries
CREATE INDEX IF NOT EXISTS idx_breeding_animal_id
    ON public.breeding_records (animal_id);

CREATE INDEX IF NOT EXISTS idx_breeding_animal_date
    ON public.breeding_records (animal_id, ai_date ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_breeding_status
    ON public.breeding_records (status);

CREATE INDEX IF NOT EXISTS idx_breeding_ai_date
    ON public.breeding_records (ai_date DESC);

-- 4. Safe non-destructive backfill for existing records
--    Calculates attempt_number, previous_ai_id & days_since_previous_ai
--    WITHOUT touching animal_id, ai_date, bull_id, technician, expected_calving_date, or status!
WITH ranked AS (
    SELECT
        id,
        animal_id,
        ai_date,
        ROW_NUMBER() OVER (
            PARTITION BY LOWER(TRIM(COALESCE(animal_id, animal_name)))
            ORDER BY ai_date ASC, created_at ASC, id ASC
        ) AS calc_attempt,
        LAG(id) OVER (
            PARTITION BY LOWER(TRIM(COALESCE(animal_id, animal_name)))
            ORDER BY ai_date ASC, created_at ASC, id ASC
        ) AS prev_id,
        LAG(ai_date) OVER (
            PARTITION BY LOWER(TRIM(COALESCE(animal_id, animal_name)))
            ORDER BY ai_date ASC, created_at ASC, id ASC
        ) AS prev_date
    FROM public.breeding_records
)
UPDATE public.breeding_records b
SET
    attempt_number = COALESCE(NULLIF(b.attempt_number, 0), ranked.calc_attempt),
    previous_ai_id = COALESCE(b.previous_ai_id, ranked.prev_id),
    days_since_previous_ai = COALESCE(
        b.days_since_previous_ai,
        CASE WHEN ranked.prev_date IS NOT NULL THEN GREATEST(0, (b.ai_date - ranked.prev_date)) ELSE NULL END
    ),
    bull_name = COALESCE(b.bull_name, b.bull_id),
    updated_at = NOW()
FROM ranked
WHERE b.id = ranked.id
  AND (
      b.attempt_number IS NULL
      OR b.previous_ai_id IS NULL AND ranked.prev_id IS NOT NULL
      OR b.days_since_previous_ai IS NULL AND ranked.prev_date IS NOT NULL
      OR b.bull_name IS NULL AND b.bull_id IS NOT NULL
  );

-- 5. Trigger to auto-assign attempt_number, previous_ai_id, days_since_previous_ai & updated_at
CREATE OR REPLACE FUNCTION public.fn_breeding_ai_history_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_prev_id TEXT;
    v_prev_date DATE;
    v_max_attempt INTEGER;
BEGIN
    NEW.updated_at := NOW();

    IF TG_OP = 'INSERT' THEN
        SELECT id, ai_date, COALESCE(attempt_number, 1)
        INTO v_prev_id, v_prev_date, v_max_attempt
        FROM public.breeding_records
        WHERE LOWER(TRIM(COALESCE(animal_id, animal_name))) = LOWER(TRIM(COALESCE(NEW.animal_id, NEW.animal_name)))
          AND id <> NEW.id
          AND ai_date <= NEW.ai_date
        ORDER BY ai_date DESC, created_at DESC, id DESC
        LIMIT 1;

        IF NEW.attempt_number IS NULL OR NEW.attempt_number < 1 THEN
            NEW.attempt_number := COALESCE(v_max_attempt, 0) + 1;
        END IF;

        IF NEW.previous_ai_id IS NULL AND v_prev_id IS NOT NULL THEN
            NEW.previous_ai_id := v_prev_id;
        END IF;

        IF NEW.days_since_previous_ai IS NULL AND v_prev_date IS NOT NULL THEN
            NEW.days_since_previous_ai := GREATEST(0, (NEW.ai_date - v_prev_date));
        END IF;
    END IF;

    IF NEW.bull_name IS NULL AND NEW.bull_id IS NOT NULL THEN
        NEW.bull_name := NEW.bull_id;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_breeding_ai_history_before_write ON public.breeding_records;
CREATE TRIGGER trg_breeding_ai_history_before_write
    BEFORE INSERT OR UPDATE ON public.breeding_records
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_breeding_ai_history_before_write();

-- 6. Prevent accidental deletion of historical AI records at DB level (optional strict guard)
--    Uncomment the policy below if you want Supabase to hard-block DELETE operations on breeding_records.
-- DROP POLICY IF EXISTS "Public Delete All" ON public.breeding_records;
-- CREATE POLICY "Block History Delete" ON public.breeding_records FOR DELETE USING (false);

-- 7. Reporting View: Animal-Wise AI Summary Report
CREATE OR REPLACE VIEW public.v_animal_ai_summary AS
WITH ordered AS (
    SELECT
        b.*,
        ROW_NUMBER() OVER (
            PARTITION BY LOWER(TRIM(COALESCE(b.animal_id, b.animal_name)))
            ORDER BY b.ai_date DESC, b.created_at DESC, b.id DESC
        ) AS rn
    FROM public.breeding_records b
)
SELECT
    o.animal_id,
    MAX(o.animal_name) AS animal_name,
    COUNT(*) AS total_ai_attempts,
    MAX(o.ai_date) AS last_ai_date,
    MAX(CASE WHEN o.rn = 1 THEN o.status END) AS last_ai_result,
    MAX(CASE WHEN o.rn = 1 THEN o.expected_calving_date END) AS expected_calving_date,
    COALESCE(SUM(COALESCE(o.ai_cost, 0)), 0) AS total_ai_cost,
    COUNT(*) FILTER (WHERE o.status = 'failed') AS failed_count,
    COUNT(*) FILTER (WHERE o.status IN ('pregnant', 'confirmed_pregnant', 'calved')) AS successful_count,
    COUNT(*) FILTER (WHERE o.status IN ('inseminated', 'pending')) AS pending_count,
    ROUND(AVG(o.days_since_previous_ai) FILTER (WHERE o.days_since_previous_ai IS NOT NULL), 1) AS avg_gap_days,
    (MAX(CASE WHEN o.rn = 1 THEN o.status END) = 'failed') AS repeat_ai_due
FROM ordered o
GROUP BY o.animal_id;

-- 8. Reporting View: Global AI Dashboard Stats
CREATE OR REPLACE VIEW public.v_ai_dashboard_stats AS
SELECT
    COUNT(*) AS total_ai,
    COUNT(*) FILTER (WHERE status IN ('inseminated', 'pending')) AS pending_ai,
    COUNT(*) FILTER (WHERE status = 'failed') AS failed_ai,
    COUNT(*) FILTER (WHERE status IN ('pregnant', 'confirmed_pregnant', 'calved')) AS successful_ai,
    COUNT(*) FILTER (WHERE attempt_number = 2) AS second_attempt_ai,
    COUNT(*) FILTER (WHERE attempt_number >= 3) AS third_plus_attempt_ai,
    COUNT(*) FILTER (WHERE status IN ('inseminated', 'pending') AND (CURRENT_DATE - ai_date) >= 30) AS pd_due_30_days,
    COALESCE(SUM(COALESCE(ai_cost, 0)), 0) AS total_ai_cost,
    (SELECT COUNT(*) FROM public.v_animal_ai_summary WHERE repeat_ai_due = true) AS repeat_ai_due_animals
FROM public.breeding_records;

COMMIT;
