INSERT INTO users (
    full_name,
    email,
    password_hash,
    role,
    department_id
)
VALUES (
    'Development User',
    'developer@helpdesk.example',
    'DISABLED_NO_PASSWORD',
    'employee',
    (
        SELECT department_id
        FROM departments
        WHERE department_name = 'Information Technology'
    )
)
ON CONFLICT (email) DO NOTHING;