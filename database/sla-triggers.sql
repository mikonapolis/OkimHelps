BEGIN;

CREATE OR REPLACE FUNCTION apply_ticket_sla()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    policy_record sla_policies%ROWTYPE;
BEGIN
    IF TG_OP = 'INSERT' THEN

        SELECT *
        INTO policy_record

        FROM sla_policies

        WHERE priority = NEW.priority;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'SLA policy not found for priority %',
                NEW.priority;
        END IF;

        NEW.sla_response_minutes :=
            policy_record.response_minutes;

        NEW.sla_resolution_minutes :=
            policy_record.resolution_minutes;

        NEW.response_due_at :=
            NEW.created_at +
            policy_record.response_minutes *
            INTERVAL '1 minute';

        NEW.resolution_due_at :=
            NEW.created_at +
            policy_record.resolution_minutes *
            INTERVAL '1 minute';

        NEW.first_response_at := NULL;

        NEW.sla_response_tracked := TRUE;

        RETURN NEW;

    END IF;

    IF OLD.priority IS DISTINCT FROM NEW.priority
        AND NEW.is_archived = FALSE
        AND OLD.status NOT IN ('resolved', 'closed')
    THEN

        SELECT *
        INTO policy_record

        FROM sla_policies

        WHERE priority = NEW.priority;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'SLA policy not found for priority %',
                NEW.priority;
        END IF;

        IF OLD.first_response_at IS NULL
            AND OLD.sla_response_tracked = TRUE
        THEN

            NEW.sla_response_minutes :=
                policy_record.response_minutes;

            NEW.response_due_at :=
                NEW.created_at +
                policy_record.response_minutes *
                INTERVAL '1 minute';

        END IF;

        NEW.sla_resolution_minutes :=
            policy_record.resolution_minutes;

        NEW.resolution_due_at :=
            NEW.created_at +
            policy_record.resolution_minutes *
            INTERVAL '1 minute';

    END IF;

    RETURN NEW;

END;
$$;

DROP TRIGGER IF EXISTS
    trg_apply_ticket_sla
ON tickets;

CREATE TRIGGER trg_apply_ticket_sla

BEFORE INSERT OR UPDATE OF priority

ON tickets

FOR EACH ROW

EXECUTE FUNCTION apply_ticket_sla();


CREATE OR REPLACE FUNCTION
    record_ticket_first_response()

RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    responder_role VARCHAR(20);
BEGIN
    IF NEW.is_internal IS DISTINCT FROM FALSE THEN
        RETURN NEW;
    END IF;

    SELECT role

    INTO responder_role

    FROM users

    WHERE user_id = NEW.user_id
        AND is_active = TRUE;

    IF responder_role IS NULL
        OR responder_role NOT IN (
            'admin',
            'technician'
        )
    THEN
        RETURN NEW;
    END IF;

    UPDATE tickets

    SET
        first_response_at = NEW.created_at

    WHERE ticket_id = NEW.ticket_id

        AND first_response_at IS NULL

        AND sla_response_tracked = TRUE

        AND is_archived = FALSE

        AND status <> 'closed'

        AND created_by <> NEW.user_id

        AND (
            responder_role = 'admin'
            OR (
                responder_role = 'technician'
                AND assigned_to = NEW.user_id
            )
        );

    RETURN NEW;

END;
$$;

DROP TRIGGER IF EXISTS
    trg_ticket_first_response
ON ticket_comments;

CREATE TRIGGER trg_ticket_first_response

AFTER INSERT

ON ticket_comments

FOR EACH ROW

EXECUTE FUNCTION record_ticket_first_response();

COMMIT;