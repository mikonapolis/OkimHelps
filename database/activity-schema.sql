CREATE INDEX IF NOT EXISTS idx_activity_ticket_date
ON activity_logs(ticket_id, created_at);

CREATE OR REPLACE FUNCTION log_ticket_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    actor_id INTEGER;
BEGIN
    actor_id := NULLIF(
        current_setting('helpdesk.actor_id', TRUE),
        ''
    )::INTEGER;

    IF TG_OP = 'INSERT' THEN

        INSERT INTO activity_logs (
            user_id,
            ticket_id,
            action,
            description
        )
        VALUES (
            NEW.created_by,
            NEW.ticket_id,
            'TICKET_CREATED',
            jsonb_build_object(
                'status', NEW.status,
                'priority', NEW.priority
            )::TEXT
        );

        RETURN NEW;

    END IF;

    IF OLD.status IS DISTINCT FROM NEW.status THEN

        INSERT INTO activity_logs (
            user_id,
            ticket_id,
            action,
            description
        )
        VALUES (
            actor_id,
            NEW.ticket_id,
            'STATUS_CHANGED',
            jsonb_build_object(
                'previous_status', OLD.status,
                'new_status', NEW.status
            )::TEXT
        );

    END IF;

    IF OLD.priority IS DISTINCT FROM NEW.priority THEN

        INSERT INTO activity_logs (
            user_id,
            ticket_id,
            action,
            description
        )
        VALUES (
            actor_id,
            NEW.ticket_id,
            'PRIORITY_CHANGED',
            jsonb_build_object(
                'previous_priority', OLD.priority,
                'new_priority', NEW.priority
            )::TEXT
        );

    END IF;

    IF OLD.title IS DISTINCT FROM NEW.title
        OR OLD.description IS DISTINCT FROM NEW.description
        OR OLD.category_id IS DISTINCT FROM NEW.category_id
        OR OLD.resolution IS DISTINCT FROM NEW.resolution
    THEN

        INSERT INTO activity_logs (
            user_id,
            ticket_id,
            action,
            description
        )
        VALUES (
            actor_id,
            NEW.ticket_id,
            'TICKET_UPDATED',
            jsonb_build_object(
                'title_changed',
                    OLD.title IS DISTINCT FROM NEW.title,
                'description_changed',
                    OLD.description IS DISTINCT FROM NEW.description,
                'category_changed',
                    OLD.category_id IS DISTINCT FROM NEW.category_id,
                'resolution_changed',
                    OLD.resolution IS DISTINCT FROM NEW.resolution
            )::TEXT
        );

    END IF;

    RETURN NEW;

END;
$$;

DROP TRIGGER IF EXISTS trg_ticket_activity ON tickets;

CREATE TRIGGER trg_ticket_activity
AFTER INSERT OR UPDATE ON tickets
FOR EACH ROW
EXECUTE FUNCTION log_ticket_changes();

INSERT INTO activity_logs (
    user_id,
    ticket_id,
    action,
    description,
    created_at
)
SELECT
    t.created_by,
    t.ticket_id,
    'TICKET_CREATED',
    '{"historical_record":true}',
    t.created_at
FROM tickets t
WHERE NOT EXISTS (
    SELECT 1
    FROM activity_logs a
    WHERE a.ticket_id = t.ticket_id
        AND a.action = 'TICKET_CREATED'
);