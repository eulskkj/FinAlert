-- 3. Estrutura completa das notificacoes, incluindo a v0.8.1.
-- Execute apos schema.mwb.sql. Nao apaga inscricoes nem registros anteriores.
USE finalert;
CREATE TABLE IF NOT EXISTS push_subscriptions (
 id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 user_id CHAR(36) NOT NULL,
 subscription JSON NOT NULL,
 preferences JSON NOT NULL,
 INDEX(user_id),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
-- Registro legado da v0.8.0, preservado para compatibilidade.
CREATE TABLE IF NOT EXISTS push_deliveries (
 subscription_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 delivery_day DATE NOT NULL,
 PRIMARY KEY(subscription_id, delivery_day),
 INDEX(delivery_day),
 FOREIGN KEY(subscription_id) REFERENCES push_subscriptions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS push_event_deliveries (
 subscription_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 event_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 claim_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 claimed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 sent_at DATETIME NULL DEFAULT NULL,
 PRIMARY KEY(subscription_id,event_key),
 FOREIGN KEY(subscription_id) REFERENCES push_subscriptions(id) ON DELETE CASCADE
);
