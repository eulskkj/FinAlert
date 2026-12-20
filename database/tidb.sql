-- 1. Configuracao inicial do TiDB Cloud.
-- Execute com o usuario administrativo, somente se precisar provisionar o banco.
CREATE DATABASE IF NOT EXISTS finalert CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE finalert;

-- Usuario dedicado: somente em uma instalacao nova. Substitua os valores antes
-- de executar manualmente as duas linhas abaixo. Nao grave a senha neste arquivo.
-- CREATE USER 'PREFIXO.app'@'%' IDENTIFIED BY 'SENHA_FORTE_AQUI';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON finalert.* TO 'PREFIXO.app'@'%';
