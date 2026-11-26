UPDATE users
SET role = 'admin'
WHERE LOWER(email) = 'admin@helpdesk.test'
    AND is_active = TRUE;

UPDATE users
SET is_active = FALSE
WHERE email = 'developer@helpdesk.example';