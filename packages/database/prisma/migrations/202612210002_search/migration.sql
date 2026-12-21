CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "Dish_search_fts" ON "Dish" USING GIN (to_tsvector('simple', "name" || ' ' || "cuisine"));
CREATE INDEX "Dish_name_trgm" ON "Dish" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "Restaurant_name_trgm" ON "Restaurant" USING GIN ("name" gin_trgm_ops);
