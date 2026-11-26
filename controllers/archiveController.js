
const pool = require("../config/db");

async function changeArchiveStatus(req, res, archive) {
    const id = Number(req.params.id);

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        await client.query(
            "SELECT pg_advisory_xact_lock(10010)"
        );

        const actor = (await client.query(`
            SELECT role, is_active
            FROM users
            WHERE user_id = $1
            FOR UPDATE
        `, [req.user.user_id])).rows[0];

        if (
            !actor ||
            actor.role !== "admin" ||
            !actor.is_active
        ) {
            await client.query("ROLLBACK");

            return res.status(403).json({
                success: false,
                message: "Administrator access is required."
            });
        }

        const ticket = (await client.query(`
            SELECT *
            FROM tickets
            WHERE ticket_id = $1
            FOR UPDATE
        `, [id])).rows[0];

        if (
            !ticket ||
            ticket.is_archived === archive ||
            (archive && ticket.status !== "closed")
        ) {
            await client.query("ROLLBACK");

            return res.status(ticket ? 409 : 404).json({
                success: false,
                message: !ticket
                    ? "Ticket not found."
                    : ticket.is_archived === archive
                        ? "Ticket archival status is unchanged."
                        : "Close the ticket before archiving it."
            });
        }

        const result = await client.query(`
            UPDATE tickets
            SET
                is_archived = $1::boolean,
                archived_at = CASE
                    WHEN $1::boolean
                    THEN CURRENT_TIMESTAMP
                    ELSE NULL
                END,
                archived_by = CASE
                    WHEN $1::boolean
                    THEN $2::integer
                    ELSE NULL
                END,
                updated_at = CURRENT_TIMESTAMP
            WHERE ticket_id = $3
            RETURNING *
        `, [
            archive,
            req.user.user_id,
            id
        ]);

        await client.query(`
            INSERT INTO activity_logs (
                user_id,
                ticket_id,
                action,
                description
            )
            VALUES ($1, $2, $3, $4)
        `, [
            req.user.user_id,
            id,
            archive
                ? "TICKET_ARCHIVED"
                : "TICKET_RESTORED",
            JSON.stringify({
                ticket_id: id,
                previous_archived: ticket.is_archived,
                new_archived: archive
            })
        ]);

        await client.query("COMMIT");

        res.json({
            success: true,
            message: archive
                ? "Ticket archived successfully."
                : "Ticket restored successfully.",
            ticket: result.rows[0]
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK")
                .catch(console.error);
        }

        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to update ticket archival status."
        });

    } finally {
        client?.release();
    }
}

const archiveTicket = (req, res) => {
    return changeArchiveStatus(req, res, true);
};

const restoreTicket = (req, res) => {
    return changeArchiveStatus(req, res, false);
};

const getArchivedTickets = async (req, res) => {
    try {
        const [tickets, statistics] = await Promise.all([
            pool.query(`
                SELECT
                    t.ticket_id,
                    t.title,
                    t.priority,
                    t.status,
                    t.created_at,
                    t.archived_at,
                    c.category_name,
                    requester.full_name AS requester_name,
                    technician.full_name AS assigned_name,
                    archiver.full_name AS archived_by_name
                FROM tickets t
                JOIN categories c
                    ON t.category_id = c.category_id
                JOIN users requester
                    ON t.created_by = requester.user_id
                LEFT JOIN users technician
                    ON t.assigned_to = technician.user_id
                LEFT JOIN users archiver
                    ON t.archived_by = archiver.user_id
                WHERE t.is_archived = TRUE
                ORDER BY
                    t.archived_at DESC,
                    t.ticket_id DESC
            `),

            pool.query(`
                SELECT
                    COUNT(*) FILTER (
                        WHERE is_archived = TRUE
                    )::int AS total_archived,

                    COUNT(*) FILTER (
                        WHERE is_archived = TRUE
                            AND archived_at >=
                                DATE_TRUNC(
                                    'month',
                                    CURRENT_TIMESTAMP
                                )
                    )::int AS archived_this_month,

                    (
                        SELECT COUNT(
                            DISTINCT ticket_id
                        )::int
                        FROM activity_logs
                        WHERE action = 'TICKET_RESTORED'
                    ) AS total_restored

                FROM tickets
            `)
        ]);

        res.json({
            success: true,
            tickets: tickets.rows,
            stats: statistics.rows[0]
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve archived tickets."
        });
    }
};

module.exports = {
    archiveTicket,
    restoreTicket,
    getArchivedTickets
};
