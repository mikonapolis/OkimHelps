BEGIN;

ALTER ROLE helpdesk_app
WITH
    LOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    NOBYPASSRLS;

GRANT CONNECT
ON DATABASE helpdesk_db
TO helpdesk_app;

REVOKE CREATE
ON SCHEMA public
FROM PUBLIC;

REVOKE ALL PRIVILEGES
ON SCHEMA public
FROM helpdesk_app;

GRANT USAGE
ON SCHEMA public
TO helpdesk_app;

REVOKE ALL PRIVILEGES
ON ALL TABLES IN SCHEMA public
FROM helpdesk_app;

REVOKE ALL PRIVILEGES
ON ALL SEQUENCES IN SCHEMA public
FROM helpdesk_app;

GRANT SELECT, INSERT, UPDATE
ON TABLE users
TO helpdesk_app;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE departments
TO helpdesk_app;

GRANT SELECT
ON TABLE categories
TO helpdesk_app;

GRANT SELECT, INSERT, UPDATE
ON TABLE tickets
TO helpdesk_app;

GRANT SELECT, INSERT
ON TABLE ticket_comments
TO helpdesk_app;

GRANT SELECT, INSERT
ON TABLE activity_logs
TO helpdesk_app;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE user_sessions
TO helpdesk_app;

GRANT SELECT, INSERT, UPDATE
ON TABLE knowledge_articles
TO helpdesk_app;

GRANT SELECT, INSERT, UPDATE
ON TABLE article_votes
TO helpdesk_app;

GRANT SELECT, UPDATE
ON TABLE sla_policies
TO helpdesk_app;

GRANT USAGE
ON SEQUENCE
    users_user_id_seq,
    departments_department_id_seq,
    tickets_ticket_id_seq,
    ticket_comments_comment_id_seq,
    activity_logs_log_id_seq,
    knowledge_articles_article_id_seq,
    article_votes_vote_id_seq
TO helpdesk_app;

GRANT SELECT
ON TABLE
    ticket_sla_overview,
    report_ticket_details,
    report_ticket_daily,
    report_knowledge_details
TO helpdesk_app;

ALTER ROLE helpdesk_app
IN DATABASE helpdesk_db
SET statement_timeout = '30s';

ALTER ROLE helpdesk_app
IN DATABASE helpdesk_db
SET idle_in_transaction_session_timeout = '30s';

ALTER ROLE helpdesk_app
IN DATABASE helpdesk_db
SET lock_timeout = '5s';

COMMIT;