
INSERT INTO departments (department_name)
VALUES
    ('Information Technology'),
    ('Human Resources'),
    ('Finance'),
    ('Operations'),
    ('Administration'),
    ('Sales'),
    ('Marketing'),
    ('Management')
ON CONFLICT (department_name) DO NOTHING;

INSERT INTO categories (category_name, description)
VALUES
    ('Hardware', 'Computer and equipment issues'),
    ('Software', 'Application and software issues'),
    ('Network', 'Internet and network connectivity issues'),
    ('Account and Access', 'Login and permission issues'),
    ('Email', 'Email and communication issues'),
    ('Printer', 'Printer and scanner issues'),
    ('Security', 'Cybersecurity-related concerns'),
    ('Other', 'General IT support requests')
ON CONFLICT (category_name) DO NOTHING;
