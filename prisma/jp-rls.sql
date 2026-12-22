-- MLPB Japão: segurança no banco. Roda em todo build depois do "prisma db push" (idempotente).
--
-- 1) Segurança por linha (RLS) nas tabelas Jp*: o site informa, em cada transação, quem está logado
--    (jp.user_id) ou que é administrador (jp.admin = '1'). Sem isso o banco não devolve nenhuma linha.
-- 2) O cliente usa o papel jp_client, que NÃO tem acesso às tabelas. Ele só lê as views jp_client_*
--    (preço final, referências de mercado e economia) e só escreve pelas funções jp_client_*.
--    Custo, ienes, câmbio, taxas, percentual MLPB e lucro nunca saem do banco para o cliente.

CREATE OR REPLACE FUNCTION jp_uid() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('jp.user_id', true), '') $$;

CREATE OR REPLACE FUNCTION jp_is_admin() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('jp.admin', true), '') = '1' $$;

-- ───── RLS ─────
ALTER TABLE "JpProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JpProfile" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jp_own ON "JpProfile";
CREATE POLICY jp_own ON "JpProfile" USING (jp_is_admin() OR "userId" = jp_uid()) WITH CHECK (jp_is_admin() OR "userId" = jp_uid());

ALTER TABLE "JpRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JpRequest" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jp_own ON "JpRequest";
CREATE POLICY jp_own ON "JpRequest" USING (jp_is_admin() OR "userId" = jp_uid()) WITH CHECK (jp_is_admin() OR "userId" = jp_uid());

ALTER TABLE "JpItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JpItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jp_own ON "JpItem";
CREATE POLICY jp_own ON "JpItem" USING (jp_is_admin() OR "userId" = jp_uid()) WITH CHECK (jp_is_admin() OR "userId" = jp_uid());

ALTER TABLE "JpPackage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JpPackage" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jp_read ON "JpPackage";
DROP POLICY IF EXISTS jp_admin_write ON "JpPackage";
DROP POLICY IF EXISTS jp_receiver_cpf ON "JpPackage";
CREATE POLICY jp_read ON "JpPackage" FOR SELECT
  USING (jp_is_admin() OR "receiverId" = jp_uid() OR EXISTS (SELECT 1 FROM "JpItem" i WHERE i."packageId" = "JpPackage"."id" AND i."userId" = jp_uid()));
CREATE POLICY jp_admin_write ON "JpPackage" FOR ALL USING (jp_is_admin()) WITH CHECK (jp_is_admin());
-- o recebedor só confirma o CPF (pela função jp_client_confirm_cpf)
CREATE POLICY jp_receiver_cpf ON "JpPackage" FOR UPDATE USING ("receiverId" = jp_uid()) WITH CHECK ("receiverId" = jp_uid());

-- envio: cobrança do frete só do próprio cliente
ALTER TABLE "JpShipCharge" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JpShipCharge" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jp_own ON "JpShipCharge";
CREATE POLICY jp_own ON "JpShipCharge" USING (jp_is_admin() OR "userId" = jp_uid()) WITH CHECK (jp_is_admin());

-- lista semanal, inscrições e grupos: leitura para clientes logados (as views filtram o que cada um vê:
-- o recebedor vê quem participa e quantos itens; os outros, só o que é deles); escrita só do próprio cliente.
ALTER TABLE "JpShipList" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JpShipList" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jp_read ON "JpShipList";
DROP POLICY IF EXISTS jp_admin_write ON "JpShipList";
CREATE POLICY jp_read ON "JpShipList" FOR SELECT USING (jp_is_admin() OR jp_uid() IS NOT NULL);
CREATE POLICY jp_admin_write ON "JpShipList" FOR ALL USING (jp_is_admin()) WITH CHECK (jp_is_admin());

ALTER TABLE "JpListItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JpListItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jp_read ON "JpListItem";
DROP POLICY IF EXISTS jp_own ON "JpListItem";
CREATE POLICY jp_read ON "JpListItem" FOR SELECT USING (jp_is_admin() OR jp_uid() IS NOT NULL);
CREATE POLICY jp_own ON "JpListItem" FOR ALL USING (jp_is_admin() OR "userId" = jp_uid()) WITH CHECK (jp_is_admin() OR "userId" = jp_uid());

ALTER TABLE "JpShipEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JpShipEntry" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jp_read ON "JpShipEntry";
DROP POLICY IF EXISTS jp_own ON "JpShipEntry";
CREATE POLICY jp_read ON "JpShipEntry" FOR SELECT USING (jp_is_admin() OR jp_uid() IS NOT NULL);
CREATE POLICY jp_own ON "JpShipEntry" FOR ALL USING (jp_is_admin() OR "userId" = jp_uid()) WITH CHECK (jp_is_admin() OR "userId" = jp_uid());

ALTER TABLE "JpShipGroup" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JpShipGroup" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jp_read ON "JpShipGroup";
DROP POLICY IF EXISTS jp_own ON "JpShipGroup";
CREATE POLICY jp_read ON "JpShipGroup" FOR SELECT USING (jp_is_admin() OR jp_uid() IS NOT NULL);
CREATE POLICY jp_own ON "JpShipGroup" FOR ALL USING (jp_is_admin() OR "receiverId" = jp_uid()) WITH CHECK (jp_is_admin() OR "receiverId" = jp_uid());

-- ───── papel do cliente ─────
-- (se o banco não permitir criar o papel, o resto continua: o site percebe e usa só as views)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jp_client') THEN CREATE ROLE jp_client NOLOGIN; END IF;
  BEGIN
    EXECUTE format('GRANT jp_client TO %I WITH INHERIT FALSE, SET TRUE', current_user);
  EXCEPTION WHEN others THEN
    EXECUTE format('GRANT jp_client TO %I', current_user);
  END;
  GRANT USAGE ON SCHEMA public TO jp_client;
  REVOKE ALL ON "JpRequest", "JpItem", "JpPackage", "JpShipCharge", "JpShipList", "JpListItem", "JpShipEntry", "JpShipGroup" FROM jp_client;
  GRANT SELECT, INSERT, UPDATE ON "JpProfile" TO jp_client;
EXCEPTION WHEN others THEN
  RAISE WARNING 'MLPB Japão: papel jp_client indisponível (%)', SQLERRM;
END $$;
REVOKE ALL ON "JpRequest", "JpItem", "JpPackage", "JpShipCharge", "JpShipList", "JpListItem", "JpShipEntry", "JpShipGroup" FROM PUBLIC;

-- o site confere se pode trocar para o papel do cliente
CREATE OR REPLACE FUNCTION jp_client_role_ok() RETURNS boolean LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN pg_has_role(current_user, 'jp_client', 'SET');
EXCEPTION WHEN others THEN
  BEGIN RETURN pg_has_role(current_user, 'jp_client', 'MEMBER'); EXCEPTION WHEN others THEN RETURN false; END;
END $$;

-- ───── views públicas do cliente ─────
-- Só: item, foto, condição, quantidade, valor pago, economia, status e rastreio
-- (+ o que o próprio cliente escreveu no pedido). Nada de custo, ienes, câmbio, taxas, margem,
-- preços ou links de referência: a economia é calculada aqui dentro e só o resultado sai.
CREATE OR REPLACE FUNCTION jp_avg_ref(myp integer, liga integer) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN myp > 0 AND liga > 0 THEN (myp + liga) / 2.0 WHEN myp > 0 THEN myp::numeric WHEN liga > 0 THEN liga::numeric ELSE NULL END
$$;

DROP VIEW IF EXISTS jp_client_request;
CREATE VIEW jp_client_request WITH (security_barrier = true) AS
SELECT r."id", r."userId", r."description", r."link", r."photosJson", r."note", r."status",
       r."title", r."condition", r."quantity", r."photo", r."quoteNote",
       CASE WHEN r."status" IN ('COTADO', 'ACEITO') THEN r."priceCents" ELSE 0 END AS "priceCents",
       CASE WHEN r."status" IN ('COTADO', 'ACEITO') THEN GREATEST(0, round(coalesce(jp_avg_ref(r."mypCents", r."ligaCents"), 0)) - r."priceCents")::int ELSE 0 END AS "savingsCents",
       CASE WHEN r."status" IN ('COTADO', 'ACEITO') AND jp_avg_ref(r."mypCents", r."ligaCents") > r."priceCents"
            THEN round((jp_avg_ref(r."mypCents", r."ligaCents") - r."priceCents") * 100 / jp_avg_ref(r."mypCents", r."ligaCents"))::int ELSE 0 END AS "savingsPct",
       EXISTS (SELECT 1 FROM "JpItem" i WHERE i."id" = r."itemId" AND i."paidAt" IS NOT NULL) AS "paid",
       r."quotedAt", r."answeredAt", r."createdAt"
FROM "JpRequest" r WHERE r."userId" = jp_uid();

DROP VIEW IF EXISTS jp_client_item;
CREATE VIEW jp_client_item WITH (security_barrier = true) AS
SELECT i."id", i."userId", i."name", i."photo", i."condition", i."quantity", i."priceCents",
       GREATEST(0, round(coalesce(jp_avg_ref(i."mypCents", i."ligaCents"), 0)) - i."priceCents")::int AS "savingsCents",
       CASE WHEN jp_avg_ref(i."mypCents", i."ligaCents") > i."priceCents"
            THEN round((jp_avg_ref(i."mypCents", i."ligaCents") - i."priceCents") * 100 / jp_avg_ref(i."mypCents", i."ligaCents"))::int ELSE 0 END AS "savingsPct",
       i."paidAt", i."status", i."packageId", coalesce(p."tracking", '') AS "tracking", i."createdAt"
FROM "JpItem" i LEFT JOIN "JpPackage" p ON p."id" = i."packageId"
WHERE i."userId" = jp_uid();

DROP VIEW IF EXISTS jp_client_package;
CREATE VIEW jp_client_package WITH (security_barrier = true) AS
SELECT p."id", p."code", p."status", p."tracking", p."sentAt", p."deliveredAt", p."createdAt",
       (p."groupId" IS NOT NULL) AS "isGroup", p."groupId",
       (p."receiverId" = jp_uid()) AS "isReceiver",
       split_part(coalesce(u."name", ''), ' ', 1) AS "receiverName",
       CASE WHEN p."receiverId" = jp_uid() THEN p."recipientCpf" ELSE '' END AS "recipientCpf",
       CASE WHEN p."receiverId" = jp_uid() THEN p."cpfConfirmedAt" END AS "cpfConfirmedAt"
FROM "JpPackage" p LEFT JOIN "User" u ON u."id" = p."receiverId"
WHERE p."receiverId" = jp_uid() OR EXISTS (SELECT 1 FROM "JpItem" i WHERE i."packageId" = p."id" AND i."userId" = jp_uid());

-- lista de envio aberta + a inscrição do próprio cliente
DROP VIEW IF EXISTS jp_client_list;
CREATE VIEW jp_client_list WITH (security_barrier = true) AS
SELECT l."id", l."closesAt", l."status", l."createdAt",
       (e."id" IS NOT NULL) AS "joined", e."groupId", e."confirmedAt",
       g."code" AS "groupCode", coalesce(g."receiverId" = jp_uid(), false) AS "isReceiver",
       split_part(coalesce(u."name", ''), ' ', 1) AS "receiverName"
FROM "JpShipList" l
LEFT JOIN "JpShipEntry" e ON e."listId" = l."id" AND e."userId" = jp_uid()
LEFT JOIN "JpShipGroup" g ON g."id" = e."groupId"
LEFT JOIN "User" u ON u."id" = g."receiverId"
WHERE jp_uid() IS NOT NULL AND l."status" = 'ABERTA';

-- itens do próprio cliente congelados na lista
DROP VIEW IF EXISTS jp_client_list_item;
CREATE VIEW jp_client_list_item WITH (security_barrier = true) AS
SELECT li."listId", li."itemId", li."selected" FROM "JpListItem" li WHERE li."userId" = jp_uid();

-- grupo: o recebedor vê quem participa e quantos itens de cada um (sem valores); os outros, só a própria linha
DROP VIEW IF EXISTS jp_client_group_member;
CREATE VIEW jp_client_group_member WITH (security_barrier = true) AS
SELECT e."groupId", e."listId", (e."userId" = jp_uid()) AS "isMe", (g."receiverId" = e."userId") AS "isReceiver",
       split_part(coalesce(u."name", ''), ' ', 1) AS "firstName",
       (SELECT count(*) FROM "JpListItem" li WHERE li."listId" = e."listId" AND li."userId" = e."userId" AND li."selected")::int AS "itemCount"
FROM "JpShipEntry" e JOIN "JpShipGroup" g ON g."id" = e."groupId" LEFT JOIN "User" u ON u."id" = e."userId"
WHERE jp_uid() IS NOT NULL AND (e."userId" = jp_uid() OR g."receiverId" = jp_uid());

-- frete cobrado do próprio cliente
DROP VIEW IF EXISTS jp_client_charge;
CREATE VIEW jp_client_charge WITH (security_barrier = true) AS
SELECT c."id", c."packageId", c."weightG", c."amountCents", c."paidAt", c."createdAt" FROM "JpShipCharge" c WHERE c."userId" = jp_uid();

REVOKE ALL ON jp_client_request, jp_client_item, jp_client_package, jp_client_list, jp_client_list_item, jp_client_group_member, jp_client_charge FROM PUBLIC;

-- ───── escritas do cliente (só pelas funções; elas mesmas conferem o dono) ─────
CREATE OR REPLACE FUNCTION jp_client_create_request(p_description text, p_link text, p_photos text, p_note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid text := jp_uid(); new_id text := 'jr' || replace(gen_random_uuid()::text, '-', '');
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'sem usuário'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "JpProfile" WHERE "userId" = uid) THEN RAISE EXCEPTION 'sem cadastro no MLPB Japão'; END IF;
  INSERT INTO "JpRequest" ("id", "userId", "description", "link", "photosJson", "note")
  VALUES (new_id, uid, left(p_description, 1500), left(coalesce(p_link, ''), 600), left(coalesce(p_photos, '[]'), 2000), left(coalesce(p_note, ''), 1000));
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION jp_client_answer_quote(p_id text, p_accept boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid text := jp_uid(); r "JpRequest"%ROWTYPE; new_id text := 'ji' || replace(gen_random_uuid()::text, '-', '');
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'sem usuário'; END IF;
  SELECT * INTO r FROM "JpRequest" WHERE "id" = p_id AND "userId" = uid AND "status" = 'COTADO' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'nao_encontrado'; END IF;
  IF NOT p_accept THEN
    UPDATE "JpRequest" SET "status" = 'RECUSADO', "answeredAt" = now() WHERE "id" = p_id;
    RETURN 'recusado';
  END IF;
  INSERT INTO "JpItem" ("id", "userId", "requestId", "name", "photo", "quantity", "condition", "weightG",
    "mypCents", "mypLink", "ligaCents", "ligaLink", "priceCents", "priceOverride", "status",
    "jpLink", "yen", "rate", "buyerPct", "marketPct", "minMarginPct", "costPerGram", "costCents", "marketCents", "minCents", "floorUsed", "updatedAt")
  VALUES (new_id, uid, r."id",
    left(coalesce(nullif(r."title", ''), split_part(r."description", E'\n', 1)), 200),
    coalesce(nullif(r."photo", ''), coalesce((r."photosJson"::json ->> 0), '')),
    r."quantity", r."condition", r."weightG", r."mypCents", r."mypLink", r."ligaCents", r."ligaLink", r."priceCents", r."priceOverride", 'COMPRADO',
    coalesce(nullif(r."jpLink", ''), r."link"), r."yen", r."rate", r."buyerPct", r."marketPct", r."minMarginPct", r."costPerGram",
    r."costCents", r."marketCents", r."minCents", r."floorUsed", now());
  UPDATE "JpRequest" SET "status" = 'ACEITO', "answeredAt" = now(), "itemId" = new_id WHERE "id" = p_id;
  RETURN 'aceito';
END $$;

-- inscrição na lista da semana (individual, criando grupo ou entrando com código). Sem itens = cancelar.
CREATE OR REPLACE FUNCTION jp_client_join_list(p_list text, p_items text[], p_mode text, p_code text, p_terms boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid text := jp_uid(); e "JpShipEntry"%ROWTYPE; g "JpShipGroup"%ROWTYPE; g_id text; n int;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'sem usuário'; END IF;
  PERFORM 1 FROM "JpShipList" WHERE "id" = p_list AND "status" = 'ABERTA' AND "closesAt" > now();
  IF NOT FOUND THEN RETURN 'lista_fechada'; END IF;
  SELECT * INTO e FROM "JpShipEntry" WHERE "listId" = p_list AND "userId" = uid FOR UPDATE;
  p_items := coalesce(p_items, ARRAY[]::text[]);

  IF cardinality(p_items) > 0 THEN
    IF p_mode IN ('criar', 'entrar') AND NOT coalesce(p_terms, false) THEN RETURN 'termo'; END IF;
    IF p_mode = 'entrar' THEN
      SELECT * INTO g FROM "JpShipGroup" WHERE "code" = upper(trim(coalesce(p_code, ''))) AND "listId" = p_list;
      IF NOT FOUND THEN RETURN 'codigo_invalido'; END IF;
      g_id := g."id";
    ELSIF p_mode = 'criar' THEN
      SELECT * INTO g FROM "JpShipGroup" WHERE "id" = e."groupId" AND "receiverId" = uid;
      IF FOUND THEN g_id := g."id";
      ELSE
        g_id := 'jg' || replace(gen_random_uuid()::text, '-', '');
        INSERT INTO "JpShipGroup" ("id", "listId", "code", "receiverId")
        VALUES (g_id, p_list, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)), uid);
      END IF;
    ELSE
      g_id := NULL;
    END IF;
  END IF;

  -- quem é recebedor de um grupo com outros participantes não pode sair dele
  IF e."groupId" IS NOT NULL AND e."groupId" IS DISTINCT FROM g_id THEN
    IF EXISTS (SELECT 1 FROM "JpShipGroup" WHERE "id" = e."groupId" AND "receiverId" = uid)
       AND EXISTS (SELECT 1 FROM "JpShipEntry" WHERE "groupId" = e."groupId" AND "userId" <> uid) THEN
      RETURN 'recebedor_com_participantes';
    END IF;
  END IF;

  IF cardinality(p_items) = 0 THEN
    DELETE FROM "JpShipEntry" WHERE "listId" = p_list AND "userId" = uid;
  ELSE
    INSERT INTO "JpShipEntry" ("id", "listId", "userId", "groupId", "termsAt", "confirmedAt")
    VALUES ('je' || replace(gen_random_uuid()::text, '-', ''), p_list, uid, g_id, CASE WHEN g_id IS NOT NULL THEN now() END, now())
    ON CONFLICT ("listId", "userId") DO UPDATE SET "groupId" = EXCLUDED."groupId", "termsAt" = EXCLUDED."termsAt", "confirmedAt" = now();
  END IF;
  -- grupo antigo que ficou vazio
  IF e."groupId" IS NOT NULL AND e."groupId" IS DISTINCT FROM g_id THEN
    DELETE FROM "JpShipGroup" WHERE "id" = e."groupId" AND "receiverId" = uid AND NOT EXISTS (SELECT 1 FROM "JpShipEntry" WHERE "groupId" = e."groupId");
  END IF;

  UPDATE "JpListItem" SET "selected" = ("itemId" = ANY (p_items)) WHERE "listId" = p_list AND "userId" = uid;
  UPDATE "JpItem" SET "status" = 'NA_LISTA', "updatedAt" = now()
    WHERE "userId" = uid AND "packageId" IS NULL AND "status" IN ('ARMAZEM', 'NA_LISTA')
      AND "id" IN (SELECT "itemId" FROM "JpListItem" WHERE "listId" = p_list AND "userId" = uid AND "selected");
  UPDATE "JpItem" SET "status" = 'ARMAZEM', "updatedAt" = now()
    WHERE "userId" = uid AND "packageId" IS NULL AND "status" = 'NA_LISTA'
      AND "id" IN (SELECT "itemId" FROM "JpListItem" WHERE "listId" = p_list AND "userId" = uid AND NOT "selected");
  SELECT count(*) INTO n FROM "JpListItem" WHERE "listId" = p_list AND "userId" = uid AND "selected";
  IF cardinality(p_items) > 0 AND n = 0 THEN RAISE EXCEPTION 'nenhum item elegível'; END IF;
  RETURN CASE WHEN cardinality(p_items) = 0 THEN 'cancelado' ELSE 'ok' END;
END $$;

-- recebedor confirma que cadastrou o CPF no Minhas Importações
CREATE OR REPLACE FUNCTION jp_client_confirm_cpf(p_package text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE "JpPackage" SET "cpfConfirmedAt" = now()
  WHERE "id" = p_package AND "receiverId" = jp_uid() AND "tracking" <> '' AND "cpfConfirmedAt" IS NULL;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION jp_client_join_list(text, text[], text, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION jp_client_confirm_cpf(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION jp_client_create_request(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION jp_client_answer_quote(text, boolean) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jp_client') THEN
    GRANT SELECT ON jp_client_request, jp_client_item, jp_client_package, jp_client_list, jp_client_list_item, jp_client_group_member, jp_client_charge TO jp_client;
    GRANT EXECUTE ON FUNCTION jp_client_create_request(text, text, text, text) TO jp_client;
    GRANT EXECUTE ON FUNCTION jp_client_answer_quote(text, boolean) TO jp_client;
    GRANT EXECUTE ON FUNCTION jp_client_join_list(text, text[], text, text, boolean), jp_client_confirm_cpf(text) TO jp_client;
    GRANT EXECUTE ON FUNCTION jp_uid(), jp_is_admin(), jp_avg_ref(integer, integer) TO jp_client;
  END IF;
EXCEPTION WHEN others THEN
  RAISE WARNING 'MLPB Japão: permissões do jp_client (%)', SQLERRM;
END $$;
