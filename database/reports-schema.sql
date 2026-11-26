BEGIN;

CREATE INDEX IF NOT EXISTS idx_reports_ticket_created
ON tickets(created_at);

CREATE INDEX IF NOT EXISTS idx_reports_ticket_resolved
ON tickets(resolved_at)
WHERE resolved_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reports_activity_action_date
ON activity_logs(action, created_at);

CREATE INDEX IF NOT EXISTS idx_reports_article_created
ON knowledge_articles(created_at);

CREATE OR REPLACE VIEW report_ticket_details AS

SELECT

    t.ticket_id,

    'HD-' || LPAD(
        t.ticket_id::TEXT,
        GREATEST(
            4,
            LENGTH(t.ticket_id::TEXT)
        ),
        '0'
    ) AS ticket_reference,

    t.title,

    t.priority,

    t.status,

    t.category_id,

    c.category_name,

    t.created_by,

    requester.full_name AS requester_name,

    requester.department_id,

    COALESCE(
        d.department_name,
        'Unassigned Department'
    ) AS department_name,

    t.assigned_to,

    COALESCE(
        technician.full_name,
        'Unassigned'
    ) AS technician_name,

    t.created_at,

    t.updated_at,

    t.resolved_at,

    t.is_archived,

    t.archived_at,

    t.first_response_at,

    t.response_due_at,

    t.resolution_due_at,

    t.sla_response_tracked,

    t.sla_response_minutes,

    t.sla_resolution_minutes,

    s.response_sla_status,

    s.resolution_sla_status,

    s.actual_response_minutes,

    s.actual_resolution_minutes,

    CASE

        WHEN t.status IN (
            'resolved',
            'closed'
        )
        THEN TRUE

        ELSE FALSE

    END AS is_completed,

    CASE

        WHEN t.sla_response_tracked = TRUE

            AND s.response_sla_status IN (
                'met',
                'breached'
            )

            AND (
                t.first_response_at IS NOT NULL

                OR t.status IN (
                    'resolved',
                    'closed'
                )
            )

        THEN TRUE

        ELSE FALSE

    END AS response_evaluated,

    CASE

        WHEN t.status IN (
            'resolved',
            'closed'
        )

            AND s.resolution_sla_status IN (
                'met',
                'breached'
            )

        THEN TRUE

        ELSE FALSE

    END AS resolution_evaluated

FROM tickets t

JOIN categories c
    ON t.category_id = c.category_id

JOIN users requester
    ON t.created_by = requester.user_id

LEFT JOIN departments d
    ON requester.department_id = d.department_id

LEFT JOIN users technician
    ON t.assigned_to = technician.user_id

JOIN ticket_sla_overview s
    ON t.ticket_id = s.ticket_id;


CREATE OR REPLACE VIEW report_knowledge_details AS

SELECT

    k.article_id,

    k.title,

    k.category_id,

    c.category_name,

    k.author_id,

    u.full_name AS author_name,

    k.status,

    k.views,

    k.created_at,

    k.updated_at,

    k.published_at,

    COUNT(v.vote_id)::INT
        AS total_votes,

    COUNT(v.vote_id) FILTER (
        WHERE v.is_helpful = TRUE
    )::INT AS helpful_votes,

    COUNT(v.vote_id) FILTER (
        WHERE v.is_helpful = FALSE
    )::INT AS unhelpful_votes,

    ROUND(

        COUNT(v.vote_id) FILTER (
            WHERE v.is_helpful = TRUE
        ) * 100.0

        / NULLIF(
            COUNT(v.vote_id),
            0
        ),

        2

    ) AS helpful_percentage

FROM knowledge_articles k

JOIN categories c
    ON k.category_id = c.category_id

JOIN users u
    ON k.author_id = u.user_id

LEFT JOIN article_votes v
    ON k.article_id = v.article_id

GROUP BY
    k.article_id,
    c.category_name,
    u.full_name;


CREATE OR REPLACE VIEW report_ticket_daily AS

WITH daily_events AS (

    SELECT

        (
            created_at AT TIME ZONE 'Asia/Dubai'
        )::DATE AS report_date,

        1 AS created_count,

        0 AS resolved_count

    FROM tickets

    UNION ALL

    SELECT

        (
            resolved_at AT TIME ZONE 'Asia/Dubai'
        )::DATE AS report_date,

        0 AS created_count,

        1 AS resolved_count

    FROM tickets

    WHERE resolved_at IS NOT NULL

        AND status IN (
            'resolved',
            'closed'
        )

)

SELECT

    report_date,

    SUM(created_count)::INT
        AS tickets_created,

    SUM(resolved_count)::INT
        AS tickets_resolved

FROM daily_events

GROUP BY report_date;

COMMIT;