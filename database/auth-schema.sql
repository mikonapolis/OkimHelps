CREATE TABLE IF NOT EXISTS user_sessions (
    sid VARCHAR PRIMARY KEY,
    sess JSON NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_expire
ON user_sessions(expire);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
ON users(LOWER(email));