-- Atributos novos do futebol começam em 3. Notas que já existem não mudam, e quem não tem notas ({}) continua sem.
UPDATE "player_sport_profiles"
SET "ratings" = '{"res": 3, "pos": 3, "sai": 3, "rep": 3}'::jsonb || "ratings"
WHERE "sport_id" = 'futebol' AND "ratings" <> '{}'::jsonb;
