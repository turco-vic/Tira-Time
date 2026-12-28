-- Notas do futebol: de 1 a 10 para 1 a 5. Metade da nota, arredondada para cima.
UPDATE "player_sport_profiles"
SET "ratings" = (SELECT jsonb_object_agg("key", ceil("value"::numeric / 2)) FROM jsonb_each_text("ratings"))
WHERE "sport_id" = 'futebol' AND "ratings" <> '{}'::jsonb;
