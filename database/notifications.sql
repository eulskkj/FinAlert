USE finalert;
CREATE TABLE IF NOT EXISTS push_subscriptions (
 id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 user_id CHAR(36) NOT NULL,
 subscription JSON NOT NULL,
 preferences JSON NOT NULL,
 INDEX(user_id),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS push_deliveries (
 subscription_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 delivery_day DATE NOT NULL,
 PRIMARY KEY(subscription_id, delivery_day),
 INDEX(delivery_day),
 FOREIGN KEY(subscription_id) REFERENCES push_subscriptions(id) ON DELETE CASCADE
);
