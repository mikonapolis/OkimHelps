const pool = require("../config/db");

const priorities = [
    "low",
    "medium",
    "high",
    "critical"
];

const ticketStatuses = [
    "open",
    "in_progress",
    "pending",
    "resolved",
    "closed"
];

const slaStatuses = [
    "within_sla",
    "at_risk",
    "breached",
    "met",
    "not_tracked"
];

const sortingOptions = {
    deadline: "s.resolution_due_at ASC NULLS LAST, s.ticket_id DESC",

    response_deadline: "s.response_due_at ASC NULLS LAST, s.ticket_id DESC",

    newest: "s.created_at DESC, s.ticket_id DESC",

    oldest: "s.created_at ASC, s.ticket_id ASC",

    priority: `
        CASE s.priority
            WHEN 'critical' THEN 1
            WHEN 'high' THEN 2
            WHEN 'medium' THEN 3
            WHEN 'low' THEN 4
        END ASC,
        s.resolution_due_at ASC NULLS LAST
    `
};

function handleError(res, error) {
    console.error(error.message);

    return res.status(500).json({
        success: false,
        message: "Unable to process the SLA request."
    });
}

function addVisibilityFilter(
    user,
    conditions,
    values
) {
    if (user.role === "admin") {
        return;
    }

    values.push(user.user_id);

    const parameter = `$${values.length}`;

    conditions.push(
        user.role === "technician"
            ? `(
                s.created_by = ${parameter}
                OR s.assigned_to = ${parameter}
            )`
            : `s.created_by = ${parameter}`
    );
}

function calculatePercentage(met, evaluated) {
    if (evaluated === 0) {
        return null;
    }

    return Number(
        ((met / evaluated) * 100).toFixed(2)
    );
}

const getPolicies = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                p.policy_id,
                p.priority,
                p.response_minutes,
                p.resolution_minutes,
                p.created_at,
                p.updated_at,
                u.full_name AS updated_by_name

            FROM sla_policies p

            LEFT JOIN users u
                ON p.updated_by = u.user_id

            ORDER BY
                CASE p.priority
                    WHEN 'critical' THEN 1
                    WHEN 'high' THEN 2
                    WHEN 'medium' THEN 3
                    WHEN 'low' THEN 4
                END
        `);

        res.json({
            success: true,
            policies: result.rows,
            can_edit: req.user.role === "admin"
        });

    } catch (error) {
        handleError(res, error);
    }
};

const updatePolicy = async (req, res) => {
    const priority = req.params.priority;

    const {
        response_minutes,
        resolution_minutes
    } = req.body || {};

    if (!priorities.includes(priority)) {
        return res.status(400).json({
            success: false,
            message: "Invalid SLA priority."
        });
    }

    if (
        !Number.isInteger(response_minutes) ||
        response_minutes <= 0 ||
        response_minutes > 525600
    ) {
        return res.status(400).json({
            success: false,
            message: "Response time must be between 1 and 525600 minutes."
        });
    }

    if (
        !Number.isInteger(resolution_minutes) ||
        resolution_minutes < response_minutes ||
        resolution_minutes > 525600
    ) {
        return res.status(400).json({
            success: false,
            message: "Resolution time must be at least the response time and no more than 525600 minutes."
        });
    }

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        await client.query(
            "SELECT pg_advisory_xact_lock(10010)"
        );

        const actor = (await client.query(`
            SELECT
                user_id,
                role,
                is_active
            FROM users
            WHERE user_id = $1
            FOR UPDATE
        `, [
            req.user.user_id
        ])).rows[0];

        if (
            !actor ||
            !actor.is_active ||
            actor.role !== "admin"
        ) {
            await client.query("ROLLBACK");

            return res.status(403).json({
                success: false,
                message: "Administrator access is required."
            });
        }

        const existing = await client.query(`
            SELECT *
            FROM sla_policies
            WHERE priority = $1
            FOR UPDATE
        `, [priority]);

        const policy = existing.rows[0];

        if (!policy) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "SLA policy not found."
            });
        }

        if (
            policy.response_minutes === response_minutes &&
            policy.resolution_minutes === resolution_minutes
        ) {
            await client.query("COMMIT");

            return res.json({
                success: true,
                message: "SLA policy is unchanged.",
                policy
            });
        }

        const result = await client.query(`
            UPDATE sla_policies

            SET
                response_minutes = $1,
                resolution_minutes = $2,
                updated_by = $3,
                updated_at = CURRENT_TIMESTAMP

            WHERE priority = $4

            RETURNING *
        `, [
            response_minutes,
            resolution_minutes,
            actor.user_id,
            priority
        ]);

        await client.query(`
            INSERT INTO activity_logs (
                user_id,
                action,
                description
            )
            VALUES ($1, $2, $3)
        `, [
            actor.user_id,
            "SLA_POLICY_UPDATED",

            JSON.stringify({
                priority,

                previous_response_minutes:
                    policy.response_minutes,

                new_response_minutes:
                    response_minutes,

                previous_resolution_minutes:
                    policy.resolution_minutes,

                new_resolution_minutes:
                    resolution_minutes
            })
        ]);

        await client.query("COMMIT");

        res.json({
            success: true,

            message:
                "SLA policy updated successfully.",

            policy: result.rows[0]
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK")
                .catch(console.error);
        }

        handleError(res, error);

    } finally {
        client?.release();
    }
};

const getSummary = async (req, res) => {
    try {
        const conditions = [
            "s.is_archived = FALSE"
        ];

        const values = [];

        addVisibilityFilter(
            req.user,
            conditions,
            values
        );

        const where =
            `WHERE ${conditions.join(" AND ")}`;

        const [
            summary,
            byPriority
        ] = await Promise.all([

            pool.query(`
                SELECT

                    COUNT(*)::int AS total_tickets,

                    COUNT(*) FILTER (
                        WHERE s.status NOT IN (
                            'resolved',
                            'closed'
                        )
                    )::int AS active_tickets,

                    COUNT(*) FILTER (
                        WHERE s.status NOT IN (
                            'resolved',
                            'closed'
                        )
                        AND s.resolution_sla_status =
                            'within_sla'
                    )::int AS within_sla,

                    COUNT(*) FILTER (
                        WHERE s.status NOT IN (
                            'resolved',
                            'closed'
                        )
                        AND s.resolution_sla_status =
                            'at_risk'
                    )::int AS at_risk,

                    COUNT(*) FILTER (
                        WHERE s.status NOT IN (
                            'resolved',
                            'closed'
                        )
                        AND s.resolution_sla_status =
                            'breached'
                    )::int AS breached,

                    COUNT(*) FILTER (
                        WHERE s.response_sla_status = 'met'
                    )::int AS response_met,

                    COUNT(*) FILTER (
                        WHERE s.sla_response_tracked = TRUE
                            AND (
                                s.first_response_at IS NOT NULL
                                OR s.status IN (
                                    'resolved',
                                    'closed'
                                )
                            )
                            AND s.response_sla_status IN (
                                'met',
                                'breached'
                            )
                    )::int AS response_evaluated,

                    COUNT(*) FILTER (
                        WHERE s.resolution_sla_status = 'met'
                    )::int AS resolution_met,

                    COUNT(*) FILTER (
                        WHERE s.status IN (
                            'resolved',
                            'closed'
                        )
                        AND s.resolution_sla_status IN (
                            'met',
                            'breached'
                        )
                    )::int AS resolution_evaluated,

                    COUNT(*) FILTER (
                        WHERE s.sla_response_tracked = TRUE
                            AND s.first_response_at IS NULL
                            AND s.status NOT IN (
                                'resolved',
                                'closed'
                            )
                            AND s.response_sla_status =
                                'breached'
                    )::int AS response_overdue,

                    COUNT(*) FILTER (
                        WHERE s.sla_response_tracked = TRUE
                            AND s.first_response_at IS NULL
                            AND s.status NOT IN (
                                'resolved',
                                'closed'
                            )
                            AND s.response_sla_status =
                                'at_risk'
                    )::int AS response_at_risk,

                    ROUND(
                        AVG(s.actual_response_minutes),
                        2
                    ) AS average_response_minutes,

                    ROUND(
                        AVG(s.actual_resolution_minutes)
                        FILTER (
                            WHERE s.status IN (
                                'resolved',
                                'closed'
                            )
                        ),
                        2
                    ) AS average_resolution_minutes

                FROM ticket_sla_overview s

                ${where}
            `, values),

            pool.query(`
                SELECT
                    s.priority,

                    COUNT(*)::int
                        AS total_tickets,

                    COUNT(*) FILTER (
                        WHERE s.status NOT IN (
                            'resolved',
                            'closed'
                        )
                        AND s.resolution_sla_status =
                            'within_sla'
                    )::int AS within_sla,

                    COUNT(*) FILTER (
                        WHERE s.status NOT IN (
                            'resolved',
                            'closed'
                        )
                        AND s.resolution_sla_status =
                            'at_risk'
                    )::int AS at_risk,

                    COUNT(*) FILTER (
                        WHERE s.status NOT IN (
                            'resolved',
                            'closed'
                        )
                        AND s.resolution_sla_status =
                            'breached'
                    )::int AS breached,

                    COUNT(*) FILTER (
                        WHERE s.resolution_sla_status =
                            'met'
                    )::int AS resolved_on_time,

                    COUNT(*) FILTER (
                        WHERE s.status IN (
                            'resolved',
                            'closed'
                        )
                        AND s.resolution_sla_status =
                            'breached'
                    )::int AS resolved_late

                FROM ticket_sla_overview s

                ${where}

                GROUP BY s.priority

                ORDER BY
                    CASE s.priority
                        WHEN 'critical' THEN 1
                        WHEN 'high' THEN 2
                        WHEN 'medium' THEN 3
                        WHEN 'low' THEN 4
                    END
            `, values)

        ]);

        const stats = summary.rows[0];

        const responseCompliance =
            calculatePercentage(
                stats.response_met,
                stats.response_evaluated
            );

        const resolutionCompliance =
            calculatePercentage(
                stats.resolution_met,
                stats.resolution_evaluated
            );

        const overallCompliance =
            calculatePercentage(
                stats.response_met +
                    stats.resolution_met,

                stats.response_evaluated +
                    stats.resolution_evaluated
            );

        res.json({
            success: true,

            stats: {
                ...stats,

                response_failed:
                    stats.response_evaluated -
                    stats.response_met,

                resolution_failed:
                    stats.resolution_evaluated -
                    stats.resolution_met,

                response_compliance:
                    responseCompliance,

                resolution_compliance:
                    resolutionCompliance,

                overall_compliance:
                    overallCompliance
            },

            byPriority: byPriority.rows,

            generated_at: new Date().toISOString()
        });

    } catch (error) {
        handleError(res, error);
    }
};

const getSLATickets = async (req, res) => {
    try {
        const search = String(
            req.query.search || ""
        ).trim().slice(0, 200);

        const {
            priority = "",
            status = "",
            response = "",
            resolution = "",
            scope = "active",
            sort = "deadline"
        } = req.query;

        const category = Number(
            req.query.category
        );

        const requestedPage = Number(
            req.query.page
        );

        const page =
            Number.isSafeInteger(requestedPage) &&
            requestedPage > 0
                ? requestedPage
                : 1;

        const requestedLimit = Number(
            req.query.limit
        );

        const limit = [10, 25, 50].includes(
            requestedLimit
        ) ? requestedLimit : 10;

        const conditions = [
            "s.is_archived = FALSE"
        ];

        const values = [];

        addVisibilityFilter(
            req.user,
            conditions,
            values
        );

        if (scope === "completed") {
            conditions.push(`
                s.status IN (
                    'resolved',
                    'closed'
                )
            `);

        } else if (scope !== "all") {
            conditions.push(`
                s.status NOT IN (
                    'resolved',
                    'closed'
                )
            `);
        }

        if (priorities.includes(priority)) {
            values.push(priority);

            conditions.push(
                `s.priority = $${values.length}`
            );
        }

        if (ticketStatuses.includes(status)) {
            values.push(status);

            conditions.push(
                `s.status = $${values.length}`
            );
        }

        if (slaStatuses.includes(response)) {
            values.push(response);

            conditions.push(
                `s.response_sla_status = $${values.length}`
            );
        }

        if (slaStatuses.includes(resolution)) {
            values.push(resolution);

            conditions.push(
                `s.resolution_sla_status = $${values.length}`
            );
        }

        if (
            Number.isInteger(category) &&
            category > 0 &&
            category <= 2147483647
        ) {
            values.push(category);

            conditions.push(
                `s.category_id = $${values.length}`
            );
        }

        if (search) {
            values.push(search);

            const parameter =
                `$${values.length}::text`;

            conditions.push(`
                (
                    STRPOS(
                        LOWER(s.title),
                        LOWER(${parameter})
                    ) > 0

                    OR STRPOS(
                        LOWER(s.requester_name),
                        LOWER(${parameter})
                    ) > 0

                    OR STRPOS(
                        LOWER(
                            COALESCE(
                                s.assigned_name,
                                ''
                            )
                        ),
                        LOWER(${parameter})
                    ) > 0

                    OR STRPOS(
                        LOWER(s.category_name),
                        LOWER(${parameter})
                    ) > 0

                    OR STRPOS(
                        LOWER(
                            'HD-' || LPAD(
                                s.ticket_id::text,
                                GREATEST(
                                    4,
                                    LENGTH(s.ticket_id::text)
                                ),
                                '0'
                            )
                        ),
                        LOWER(${parameter})
                    ) > 0
                )
            `);
        }

        const where =
            `WHERE ${conditions.join(" AND ")}`;

        const order = Object.hasOwn(
            sortingOptions,
            sort
        )
            ? sortingOptions[sort]
            : sortingOptions.deadline;

        const countResult = await pool.query(`
            SELECT COUNT(*)::int AS total

            FROM ticket_sla_overview s

            ${where}
        `, values);

        const total =
            countResult.rows[0].total;

        const totalPages = Math.max(
            1,
            Math.ceil(total / limit)
        );

        const currentPage = Math.min(
            page,
            totalPages
        );

        const result = await pool.query(`
            SELECT s.*

            FROM ticket_sla_overview s

            ${where}

            ORDER BY ${order}

            LIMIT $${values.length + 1}
            OFFSET $${values.length + 2}
        `, [
            ...values,
            limit,
            (currentPage - 1) * limit
        ]);

        res.json({
            success: true,

            tickets: result.rows,

            pagination: {
                total,
                page: currentPage,
                limit,
                totalPages,

                hasNextPage:
                    currentPage < totalPages,

                hasPreviousPage:
                    currentPage > 1
            },

            generated_at: new Date().toISOString()
        });

    } catch (error) {
        handleError(res, error);
    }
};

const getTicketSLA = async (req, res) => {
    try {
        const conditions = [
            "s.ticket_id = $1"
        ];

        const values = [
            Number(req.params.id)
        ];

        if (req.user.role !== "admin") {
            conditions.push(
                "s.is_archived = FALSE"
            );
        }

        addVisibilityFilter(
            req.user,
            conditions,
            values
        );

        const result = await pool.query(`
            SELECT s.*

            FROM ticket_sla_overview s

            WHERE ${conditions.join(" AND ")}
        `, values);

        if (!result.rows.length) {
            return res.status(404).json({
                success: false,
                message: "Ticket SLA information not found."
            });
        }

        res.json({
            success: true,

            ticket: result.rows[0],

            generated_at: new Date().toISOString()
        });

    } catch (error) {
        handleError(res, error);
    }
};

module.exports = {
    getPolicies,
    updatePolicy,
    getSummary,
    getSLATickets,
    getTicketSLA
};