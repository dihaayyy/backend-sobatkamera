UPDATE "Product" p
SET "stok_sewa" = p."stok_sewa" + r.dipotong
FROM (
  SELECT "product_id", COUNT(*)::int AS dipotong
  FROM "RentalTransaction"
  WHERE "status" IN ('pending', 'confirmed', 'completed')
  GROUP BY "product_id"
) r
WHERE p."product_id" = r."product_id";
