CREATE DATABASE IF NOT EXISTS finalert CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE finalert;
CREATE TABLE IF NOT EXISTS users (
 id CHAR(36) PRIMARY KEY, email VARCHAR(254) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash CHAR(64) PRIMARY KEY, user_id CHAR(36) NOT NULL, expires_at DATETIME NOT NULL,
 INDEX (expires_at), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS financial_state (
 user_id CHAR(36) PRIMARY KEY, revision INT UNSIGNED NOT NULL, data JSON NOT NULL,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
-- Crie um usuário dedicado, não utilize root no aplicativo. Exemplo (troque a senha):
-- CREATE USER 'finalert_app'@'localhost' IDENTIFIED BY 'SENHA_FORTE_AQUI';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON finalert.* TO 'finalert_app'@'localhost';
CREATE TABLE IF NOT EXISTS commitments (
 user_id CHAR(36) NOT NULL, id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 name VARCHAR(80) NOT NULL, amount BIGINT UNSIGNED NOT NULL, category VARCHAR(80) NOT NULL,
 recurrence VARCHAR(16) NOT NULL, start_date DATE NOT NULL, payload JSON NOT NULL,
 PRIMARY KEY(user_id,id), FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS occurrences (
 user_id CHAR(36) NOT NULL, id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 commitment_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, seq INT UNSIGNED NOT NULL,
 amount BIGINT UNSIGNED NOT NULL, due_date DATE NOT NULL, payload JSON NOT NULL,
 PRIMARY KEY(user_id,id), UNIQUE(user_id,commitment_id,seq), INDEX(user_id,due_date),
 FOREIGN KEY(user_id,commitment_id) REFERENCES commitments(user_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS payments (
 user_id CHAR(36) NOT NULL, id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 occurrence_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 amount BIGINT UNSIGNED NOT NULL, paid_date DATE NOT NULL, payload JSON NOT NULL,
 PRIMARY KEY(user_id,id), FOREIGN KEY(user_id,occurrence_id) REFERENCES occurrences(user_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS recovery_codes (
 user_id CHAR(36) PRIMARY KEY, code_hash CHAR(64) NOT NULL UNIQUE,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
