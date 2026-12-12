-- Product expiry date and a small photo (compressed data URL, ~10-30 KB).
alter table public.products add column if not exists expiry_date date;
alter table public.products add column if not exists image text;
