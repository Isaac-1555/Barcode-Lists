-- Indexes used by store sync, background polling, and per-barcode CRUD.
CREATE INDEX IF NOT EXISTS idx_barcodes_store_created_at
  ON public.barcodes (store_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_barcodes_store_category_barcode
  ON public.barcodes (store_id, category_name, barcode_value);

-- Redundant with existing unique indexes whose leading columns match.
DROP INDEX IF EXISTS public.idx_barcode_comments_store_barcode;
DROP INDEX IF EXISTS public.idx_barcode_forms_store_barcode;
DROP INDEX IF EXISTS public.idx_important_categories_store;
DROP INDEX IF EXISTS public.idx_opened_categories_store;

ANALYZE public.barcodes;
