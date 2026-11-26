BEGIN;

CREATE TABLE IF NOT EXISTS sla_policies (
    policy_id SERIAL PRIMARY KEY,

    priority VARCHAR(20) NOT NULL UNIQUE,

    response_minutes INTEGER NOT NULL,

    resolution_minutes INTEGER NOT NULL,

    updated_by INTEGER
        REFERENCES users(user_id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    updated_at TIMESTAMPTZ NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    CHECK (
        priority IN (
            'low',
            'medium',
            'high',
            'critical'
        )
    ),

    CHECK (
        response_minutes > 0
        AND response_minutes <= 525600
    ),

    CHECK (
        resolution_minutes >= response_minutes
        AND resolution_minutes <= 525600
    )
);

INSERT INTO sla_policies (
    priority,
    response_minutes,
    resolution_minutes
)
VALUES
    ('critical', 15, 240),
    ('high', 30, 480),
    ('medium', 120, 1440),
    ('low', 240, 4320)
ON CONFLICT (priority)
DO NOTHING;

ALTER TABLE tickets
ADD COLUMN IF NOT EXISTS
    response_due_at TIMESTAMPTZ;

ALTER TABLE tickets
ADD COLUMN IF NOT EXISTS
    resolution_due_at TIMESTAMPTZ;

ALTER TABLE tickets
ADD COLUMN IF NOT EXISTS
    first_response_at TIMESTAMPTZ;

ALTER TABLE tickets
ADD COLUMN IF NOT EXISTS
    sla_response_minutes INTEGER;

ALTER TABLE tickets
ADD COLUMN IF NOT EXISTS
    sla_resolution_minutes INTEGER;

ALTER TABLE tickets
ADD COLUMN IF NOT EXISTS
    sla_response_tracked BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE tickets t

SET
    response_due_at =
        t.created_at +
        p.response_minutes * INTERVAL '1 minute',

    resolution_due_at =
        t.created_at +
        p.resolution_minutes * INTERVAL '1 minute',

    sla_response_minutes =
        p.response_minutes,

    sla_resolution_minutes =
        p.resolution_minutes

FROM sla_policies p

WHERE t.priority = p.priority
    AND (
        t.response_due_at IS NULL
        OR t.resolution_due_at IS NULL
    );

ALTER TABLE tickets
ALTER COLUMN sla_response_tracked
SET DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS
    idx_tickets_response_due

ON tickets(response_due_at)

WHERE is_archived = FALSE
    AND first_response_at IS NULL
    AND sla_response_tracked = TRUE;

CREATE INDEX IF NOT EXISTS
    idx_tickets_resolution_due

ON tickets(resolution_due_at)

WHERE is_archived = FALSE
    AND status NOT IN ('resolved', 'closed');

COMMIT;