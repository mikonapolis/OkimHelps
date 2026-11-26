CREATE OR REPLACE VIEW ticket_sla_overview AS

SELECT

    t.ticket_id,

    t.title,

    t.priority,

    t.status,

    t.created_by,

    t.assigned_to,

    t.category_id,

    t.is_archived,

    t.created_at,

    t.updated_at,

    t.resolved_at,

    t.response_due_at,

    t.resolution_due_at,

    t.first_response_at,

    t.sla_response_minutes,

    t.sla_resolution_minutes,

    t.sla_response_tracked,

    c.category_name,

    requester.full_name AS requester_name,

    technician.full_name AS assigned_name,

    CASE

        WHEN t.sla_response_tracked = FALSE
        THEN 'not_tracked'

        WHEN t.first_response_at IS NOT NULL
            AND t.first_response_at <= t.response_due_at
        THEN 'met'

        WHEN t.first_response_at IS NOT NULL
            AND t.first_response_at > t.response_due_at
        THEN 'breached'

        WHEN t.status IN ('resolved', 'closed')
        THEN 'breached'

        WHEN CURRENT_TIMESTAMP > t.response_due_at
        THEN 'breached'

        WHEN CURRENT_TIMESTAMP >=
            t.response_due_at -
            (
                t.sla_response_minutes *
                INTERVAL '1 minute' * 0.2
            )
        THEN 'at_risk'

        ELSE 'within_sla'

    END AS response_sla_status,

    CASE

        WHEN t.status IN ('resolved', 'closed')
            AND t.resolved_at IS NULL
        THEN 'not_tracked'

        WHEN t.status IN ('resolved', 'closed')
            AND t.resolved_at <= t.resolution_due_at
        THEN 'met'

        WHEN t.status IN ('resolved', 'closed')
            AND t.resolved_at > t.resolution_due_at
        THEN 'breached'

        WHEN CURRENT_TIMESTAMP > t.resolution_due_at
        THEN 'breached'

        WHEN CURRENT_TIMESTAMP >=
            t.resolution_due_at -
            (
                t.sla_resolution_minutes *
                INTERVAL '1 minute' * 0.2
            )
        THEN 'at_risk'

        ELSE 'within_sla'

    END AS resolution_sla_status,

    CASE

        WHEN t.sla_response_tracked = FALSE
        THEN NULL

        WHEN t.first_response_at IS NOT NULL
        THEN NULL

        WHEN t.status IN ('resolved', 'closed')
        THEN NULL

        ELSE

            FLOOR(
                EXTRACT(
                    EPOCH FROM (
                        t.response_due_at -
                        CURRENT_TIMESTAMP
                    )
                ) / 60
            )::BIGINT

    END AS response_remaining_minutes,

    CASE

        WHEN t.status IN ('resolved', 'closed')
        THEN NULL

        ELSE

            FLOOR(
                EXTRACT(
                    EPOCH FROM (
                        t.resolution_due_at -
                        CURRENT_TIMESTAMP
                    )
                ) / 60
            )::BIGINT

    END AS resolution_remaining_minutes,

    CASE

        WHEN t.sla_response_tracked = FALSE
        THEN NULL

        WHEN t.first_response_at IS NOT NULL
        THEN

            ROUND(
                EXTRACT(
                    EPOCH FROM (
                        t.first_response_at -
                        t.created_at
                    )
                ) / 60,
                2
            )

        ELSE NULL

    END AS actual_response_minutes,

    CASE

        WHEN t.resolved_at IS NOT NULL
        THEN

            ROUND(
                EXTRACT(
                    EPOCH FROM (
                        t.resolved_at -
                        t.created_at
                    )
                ) / 60,
                2
            )

        ELSE NULL

    END AS actual_resolution_minutes

FROM tickets t

JOIN categories c
    ON t.category_id = c.category_id

JOIN users requester
    ON t.created_by = requester.user_id

LEFT JOIN users technician
    ON t.assigned_to = technician.user_id;