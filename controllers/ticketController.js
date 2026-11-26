
const pool = require("../config/db");

const priorities = [
    "low",
    "medium",
    "high",
    "critical"
];

const statuses = [
    "open",
    "in_progress",
    "pending",
    "resolved",
    "closed"
];

const ticketQuery = `
    SELECT
        t.*,
        c.category_name,
        u.full_name AS requester_name,
        a.full_name AS assigned_name
    FROM tickets t
    JOIN categories c
        ON t.category_id = c.category_id
    JOIN users u
        ON t.created_by = u.user_id
    LEFT JOIN users a
        ON t.assigned_to = a.user_id
`;

const sortingOptions = {
    newest: "t.created_at DESC, t.ticket_id DESC",

    oldest: "t.created_at ASC, t.ticket_id ASC",

    priority_high: `
        CASE t.priority
            WHEN 'critical' THEN 1
            WHEN 'high' THEN 2
            WHEN 'medium' THEN 3
            WHEN 'low' THEN 4
        END ASC, t.ticket_id DESC
    `,

    priority_low: `
        CASE t.priority
            WHEN 'low' THEN 1
            WHEN 'medium' THEN 2
            WHEN 'high' THEN 3
            WHEN 'critical' THEN 4
        END ASC, t.ticket_id DESC
    `
};

function handleError(res, error) {
    console.error(error.message);

    return res.status(
        error.code === "23503" ? 400 : 500
    ).json({
        success: false,
        message: error.code === "23503"
            ? "Invalid ticket reference or category."
            : "An unexpected server error occurred."
    });
}

function validateTicket(body) {
    if (!body || typeof body !== "object") {
        return "Invalid ticket information.";
    }

    const {
        title,
        description,
        category_id,
        priority
    } = body;

    if (
        typeof title !== "string" ||
        !title.trim() ||
        title.trim().length > 200
    ) {
        return "Enter a valid title of up to 200 characters.";
    }

    if (
        typeof description !== "string" ||
        !description.trim() ||
        description.length > 5000
    ) {
        return "Enter a valid description of up to 5000 characters.";
    }

    if (
        !Number.isInteger(Number(category_id)) ||
        Number(category_id) <= 0 ||
        Number(category_id) > 2147483647
    ) {
        return "Select a valid category.";
    }

    if (!priorities.includes(priority)) {
        return "Select a valid priority.";
    }

    return null;
}

function addVisibilityFilter(
    user,
    conditions,
    values
) {
    if (user.role === "admin") return;

    values.push(user.user_id);

    const p = `$${values.length}`;

    conditions.push(
        user.role === "technician"
            ? `(t.created_by = ${p} OR t.assigned_to = ${p})`
            : `t.created_by = ${p}`
    );
}

const getCategories = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT category_id, category_name
            FROM categories
            ORDER BY category_name
        `);

        res.json({
            success: true,
            categories: result.rows
        });

    } catch (error) {
        handleError(res, error);
    }
};

const getTickets = async (req, res) => {
    try {
        const search = String(
            req.query.search || ""
        ).trim().slice(0, 200);

        const {
            status = "",
            priority = "",
            category = "",
            sort = "newest",
            scope = "all",
            assignment = ""
        } = req.query;

        const requestedPage = Number(req.query.page);

        const page =
            Number.isSafeInteger(requestedPage) &&
            requestedPage > 0
                ? requestedPage
                : 1;

        const requestedLimit = Number(req.query.limit);

        const limit = [10, 25, 50].includes(
            requestedLimit
        ) ? requestedLimit : 10;

        const conditions = [
            "t.is_archived = FALSE"
        ];

        const values = [];

        addVisibilityFilter(
            req.user,
            conditions,
            values
        );

        if (scope === "mine") {
            values.push(req.user.user_id);

            const column =
                req.user.role === "technician"
                    ? "t.assigned_to"
                    : "t.created_by";

            conditions.push(
                `${column} = $${values.length}`
            );
        }

        if (assignment === "assigned") {
            conditions.push(
                "t.assigned_to IS NOT NULL"
            );
        }

        if (assignment === "unassigned") {
            conditions.push(
                "t.assigned_to IS NULL"
            );
        }

        if (search) {
            values.push(search);

            const p = `$${values.length}::text`;

            conditions.push(`
                (
                    STRPOS(LOWER(t.title), LOWER(${p})) > 0

                    OR STRPOS(
                        LOWER(t.description),
                        LOWER(${p})
                    ) > 0

                    OR STRPOS(
                        LOWER(u.full_name),
                        LOWER(${p})
                    ) > 0

                    OR STRPOS(
                        LOWER(COALESCE(a.full_name, '')),
                        LOWER(${p})
                    ) > 0

                    OR STRPOS(
                        LOWER(
                            'HD-' || LPAD(
                                t.ticket_id::text,
                                GREATEST(
                                    4,
                                    LENGTH(t.ticket_id::text)
                                ),
                                '0'
                            )
                        ),
                        LOWER(${p})
                    ) > 0
                )
            `);
        }

        if (statuses.includes(status)) {
            values.push(status);

            conditions.push(
                `t.status = $${values.length}`
            );
        }

        if (priorities.includes(priority)) {
            values.push(priority);

            conditions.push(
                `t.priority = $${values.length}`
            );
        }

        if (
            category &&
            Number.isInteger(Number(category)) &&
            Number(category) > 0 &&
            Number(category) <= 2147483647
        ) {
            values.push(Number(category));

            conditions.push(
                `t.category_id = $${values.length}`
            );
        }

        const where =
            `WHERE ${conditions.join(" AND ")}`;

        const order = Object.hasOwn(
            sortingOptions,
            sort
        )
            ? sortingOptions[sort]
            : sortingOptions.newest;

        const count = await pool.query(`
            SELECT COUNT(*)::int AS total
            FROM tickets t
            JOIN users u
                ON t.created_by = u.user_id
            LEFT JOIN users a
                ON t.assigned_to = a.user_id
            ${where}
        `, values);

        const total = count.rows[0].total;

        const totalPages = Math.max(
            1,
            Math.ceil(total / limit)
        );

        const currentPage = Math.min(
            page,
            totalPages
        );

        const result = await pool.query(`
            ${ticketQuery}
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
                hasNextPage: currentPage < totalPages,
                hasPreviousPage: currentPage > 1
            }
        });

    } catch (error) {
        handleError(res, error);
    }
};

const getTicketById = async (req, res) => {
    try {
        const conditions = [
            "t.ticket_id = $1"
        ];

        const values = [
            req.params.id
        ];

        if (req.user.role !== "admin") {
            conditions.push(
                "t.is_archived = FALSE"
            );
        }

        addVisibilityFilter(
            req.user,
            conditions,
            values
        );

        const result = await pool.query(`
            ${ticketQuery}
            WHERE ${conditions.join(" AND ")}
        `, values);

        if (!result.rows.length) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        res.json({
            success: true,
            ticket: result.rows[0]
        });

    } catch (error) {
        handleError(res, error);
    }
};

const createTicket = async (req, res) => {
    const validationError = validateTicket(req.body);

    if (validationError) {
        return res.status(400).json({
            success: false,
            message: validationError
        });
    }

    const {
        title,
        description,
        category_id,
        priority
    } = req.body;

    try {
        const result = await pool.query(`
            INSERT INTO tickets (
                title,
                description,
                category_id,
                created_by,
                priority
            )
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
        `, [
            title.trim(),
            description.trim(),
            Number(category_id),
            req.user.user_id,
            priority
        ]);

        res.status(201).json({
            success: true,
            message: "Ticket created successfully.",
            ticket: result.rows[0]
        });

    } catch (error) {
        handleError(res, error);
    }
};

const updateTicket = async (req, res) => {
    const validationError = validateTicket(req.body);

    if (validationError) {
        return res.status(400).json({
            success: false,
            message: validationError
        });
    }

    const {
        title,
        description,
        category_id,
        priority,
        status,
        resolution
    } = req.body;

    if (!statuses.includes(status)) {
        return res.status(400).json({
            success: false,
            message: "Invalid ticket status."
        });
    }

    if (
        resolution != null &&
        (
            typeof resolution !== "string" ||
            resolution.length > 5000
        )
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid resolution."
        });
    }

    const resolutionText =
        resolution?.trim() || null;

    if (
        ["resolved", "closed"].includes(status) &&
        !resolutionText
    ) {
        return res.status(400).json({
            success: false,
            message: "Enter a resolution before completing the ticket."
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
            SELECT user_id, role, is_active
            FROM users
            WHERE user_id = $1
            FOR UPDATE
        `, [req.user.user_id])).rows[0];

        if (
            !actor ||
            !actor.is_active ||
            !["admin", "technician"].includes(actor.role)
        ) {
            await client.query("ROLLBACK");

            return res.status(403).json({
                success: false,
                message: "You do not have permission."
            });
        }

        if (
            actor.role === "technician" &&
            status === "closed"
        ) {
            await client.query("ROLLBACK");

            return res.status(403).json({
                success: false,
                message: "Only administrators can close tickets."
            });
        }

        await client.query(`
            SELECT set_config(
                'helpdesk.actor_id',
                $1,
                TRUE
            )
        `, [String(actor.user_id)]);

        const result = await client.query(`
            UPDATE tickets
            SET
                title = $1,
                description = $2,
                category_id = $3,
                priority = $4,
                status = $5::varchar,
                resolution = $6,
                updated_at = CURRENT_TIMESTAMP,
                resolved_at = CASE
                    WHEN $5::varchar IN ('resolved', 'closed')
                    THEN COALESCE(
                        resolved_at,
                        CURRENT_TIMESTAMP
                    )
                    ELSE NULL
                END
            WHERE ticket_id = $7
                AND is_archived = FALSE
                AND (
                    $8::text = 'admin'
                    OR (
                        $8::text = 'technician'
                        AND assigned_to = $9
                        AND tickets.status <> 'closed'
                    )
                )
            RETURNING *
        `, [
            title.trim(),
            description.trim(),
            Number(category_id),
            priority,
            status,
            resolutionText,
            req.params.id,
            actor.role,
            actor.user_id
        ]);

        if (!result.rows.length) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "Ticket not found or unavailable."
            });
        }

        await client.query("COMMIT");

        res.json({
            success: true,
            message: "Ticket updated successfully.",
            ticket: result.rows[0]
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

module.exports = {
    getCategories,
    getTickets,
    getTicketById,
    createTicket,
    updateTicket
};
