-- MLPB Japão: roda ANTES do "prisma db push" para que mudanças nas tabelas não esbarrem nas views.
-- As views são recriadas logo depois por prisma/jp-rls.sql.
DROP VIEW IF EXISTS jp_client_request;
DROP VIEW IF EXISTS jp_client_item;
DROP VIEW IF EXISTS jp_client_package;
DROP VIEW IF EXISTS jp_client_list;
DROP VIEW IF EXISTS jp_client_list_item;
DROP VIEW IF EXISTS jp_client_group_member;
DROP VIEW IF EXISTS jp_client_charge;
