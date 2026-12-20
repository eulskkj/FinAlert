
CREATE USER 'MkCmarLZTBt2pYV.app'@'%'
IDENTIFIED BY 'gI8oTIDexLr0qHzX';

GRANT SELECT, INSERT, UPDATE, DELETE
ON finalert.*
TO 'MkCmarLZTBt2pYV.app'@'%';

USE finalert;

SELECT id, email, created_at FROM users;