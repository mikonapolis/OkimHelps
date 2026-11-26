
const pool = require("../config/db");

const getTechnicians = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                u.user_id,
                u.full_name,
                d.department_name
            FROM users u
            LEFT JOIN departments d
                ON u.department_id = d.department_id
            WHERE u.role = 'technician'
                AND u.is_active = TRUE
            ORDER BY u.full_name
        `);

        res.json({
            success: true,
            technicians: result.rows
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve technicians."
        });
    }
};

const assignTicket = async (req, res) => {
    const ticketId = Number(req.params.id);

    const { assigned_to } = req.body || {};

    if (
        assigned_to !== null &&
        (
            !Number.isInteger(assigned_to) ||
            assigned_to <= 0 ||
            assigned_to > 2147483647
        )
    ) {
        return res.status(400).json({
            success: false,
            message: "Select a valid technician."
        });
    }

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        await client.query(`
            SELECT pg_advisory_xact_lock(10010)
        `);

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

        if (assigned_to !== null) {
            const technician = await client.query(`
                SELECT user_id
                FROM users
                WHERE user_id = $1
                    AND role = 'technician'
                    AND is_active = TRUE
                FOR UPDATE
            `, [assigned_to]);

            if (!technician.rows.length) {
                await client.query("ROLLBACK");

                return res.status(400).json({
                    success: false,
                    message: "The selected technician is unavailable."
                });
            }
        }

        const ticket = (await client.query(`
            SELECT
                ticket_id,
                assigned_to,
                status
            FROM tickets
            WHERE ticket_id = $1
                AND is_archived = FALSE
            FOR UPDATE
        `, [ticketId])).rows[0];

        if (
            !ticket ||
            ["resolved", "closed"].includes(ticket.status)
        ) {
            await client.query("ROLLBACK");

            return res.status(ticket ? 409 : 404).json({
                success: false,
                message: ticket
                    ? "Reopen this ticket before changing its assignment."
                    : "Ticket not found."
            });
        }

        if (ticket.assigned_to === assigned_to) {
            await client.query("COMMIT");

            return res.json({
                success: true,
                message: "Ticket assignment is unchanged."
            });
        }

        const result = await client.query(`
            UPDATE tickets
            SET
                assigned_to = $1,
                updated_at = CURRENT_TIMESTAMP
            WHERE ticket_id = $2
            RETURNING *
        `, [
            assigned_to,
            ticketId
        ]);

        const action = assigned_to === null
            ? "TICKET_UNASSIGNED"
            : ticket.assigned_to === null
                ? "TICKET_ASSIGNED"
                : "TICKET_REASSIGNED";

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
            ticketId,
            action,
            JSON.stringify({
                previous_assignee: ticket.assigned_to,
                new_assignee: assigned_to
            })
        ]);

        await client.query("COMMIT");

        res.json({
            success: true,

            message: assigned_to === null
                ? "Ticket unassigned successfully."
                : "Ticket assignment saved successfully.",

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
            message: "Unable to update ticket assignment."
        });

    } finally {
        client?.release();
    }
};

module.exports = {
    getTechnicians,
    assignTicket
};
