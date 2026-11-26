CREATE UNIQUE INDEX IF NOT EXISTS idx_departments_name_lower
ON departments(LOWER(department_name));

CREATE INDEX IF NOT EXISTS idx_users_department_id
ON users(department_id);