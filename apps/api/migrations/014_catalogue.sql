-- WhatsApp catalogue link: a public page with the business's products, prices and whether each is in stock.
-- The owner turns it on and picks the short name used in the link (bizsolve.vercel.app/shop/<shop_slug>).
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS shop_slug TEXT;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS shop_on BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS businesses_shop_slug ON businesses (shop_slug) WHERE shop_slug IS NOT NULL;
-- A small photo for each product, shown in the product list, at the counter and on the catalogue page.
ALTER TABLE items ADD COLUMN IF NOT EXISTS photo TEXT;
