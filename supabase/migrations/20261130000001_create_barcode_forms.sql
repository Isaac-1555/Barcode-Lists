-- Per-UPC sign forms used by the blue automation.
-- Run this in the Supabase SQL editor / via `supabase db push`.

CREATE TABLE IF NOT EXISTS barcode_forms (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  barcode_value TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('N', 'R')),
  ticket_size TEXT NOT NULL,
  fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(store_id, barcode_value)
);

ALTER TABLE barcode_forms ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon_all_own_store" ON barcode_forms
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_barcode_forms_store_barcode
  ON barcode_forms(store_id, barcode_value);
