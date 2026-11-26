
const pool = require("../config/db");

function getPermissions(ticket, user) {
    const staff =
        user.role === "admin" ||
        (
            user.role === "technician" &&
            ticket.assigned_to === user.user_id
        );

    const canAccess =
        (
            staff ||
            ticket.created_by === user.user_id
        ) &&
        (
            !ticket.is_archived ||
            user.role === "admin"
        );

    const canComment =
        canAccess &&
        !ticket.is_archived &&
        ticket.status !== "closed";

    return {
        canAccess,
        canViewInternal: staff && canAccess,
        canComment,
        canPostInternal: canComment && staff
    };
}

const getComments = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                t.ticket_id,
                t.created_by,
                t.assigned_to,
                t.status AS ticket_status,
                t.is_archived,
                tc.comment_id,
                tc.comment,
                tc.is_internal,
                tc.created_at,
                u.full_name,
                u.role

            FROM tickets t

            LEFT JOIN ticket_comments tc
                ON t.ticket_id = tc.ticket_id
                AND (
                    tc.is_internal = FALSE
                    OR $2::text = 'admin'
                    OR (
                        $2::text = 'technician'
                        AND t.assigned_to = $3
                    )
                )

            LEFT JOIN users u
                ON tc.user_id = u.user_id

            WHERE t.ticket_id = $1

                AND (
                    t.is_archived = FALSE
                    OR $2::text = 'admin'
                )

                AND (
                    $2::text = 'admin'
                    OR t.created_by = $3
                    OR (
                        $2::text = 'technician'
                        AND t.assigned_to = $3
                    )
                )

            ORDER BY
                tc.created_at,
                tc.comment_id
        `, [
            Number(req.params.id),
            req.user.role,
            req.user.user_id
        ]);

        if (!result.rows.length) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        const first = result.rows[0];

        const {
            canComment,
            canViewInternal,
            canPostInternal
        } = getPermissions({
            created_by: first.created_by,
            assigned_to: first.assigned_to,
            status: first.ticket_status,
            is_archived: first.is_archived
        }, req.user);

        const comments = result.rows
            .filter(row => row.comment_id !== null)
            .map(row => ({
                comment_id: row.comment_id,
                comment: row.comment,
                is_internal: row.is_internal,
                created_at: row.created_at,
                full_name: row.full_name,
                role: row.role
            }));

        res.json({
            success: true,
            comments,

            permissions: {
                canComment,
                canViewInternal,
                canPostInternal
            }
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve comments."
        });
    }
};

const createComment = async (req, res) => {
    const ticketId = Number(req.params.id);

    const {
        comment,
        is_internal = false
    } = req.body || {};

    if (
        typeof comment !== "string" ||
        !comment.trim() ||
        comment.trim().length > 3000
    ) {
        return res.status(400).json({
            success: false,
            message: "Enter a comment of up to 3000 characters."
        });
    }

    if (typeof is_internal !== "boolean") {
        return res.status(400).json({
            success: false,
            message: "Invalid comment visibility."
        });
    }

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        await client.query(`
            SELECT pg_advisory_xact_lock(10010)
        `);

        const user = (await client.query(`
            SELECT
                user_id,
                full_name,
                role
            FROM users
            WHERE user_id = $1
                AND is_active = TRUE
            FOR UPDATE
        `, [req.user.user_id])).rows[0];

        if (!user) {
            await client.query("ROLLBACK");

            return res.status(401).json({
                success: false,
                message: "Your account is unavailable."
            });
        }

        const ticket = (await client.query(`
            SELECT
                ticket_id,
                created_by,
                assigned_to,
                status,
                is_archived
            FROM tickets
            WHERE ticket_id = $1
                AND is_archived = FALSE
            FOR UPDATE
        `, [ticketId])).rows[0];

        const permissions =
            ticket && getPermissions(ticket, user);

        if (
            !permissions?.canAccess ||
            !permissions.canComment ||
            (
                is_internal &&
                !permissions.canPostInternal
            )
        ) {
            await client.query("ROLLBACK");

            const status = !permissions?.canAccess
                ? 404
                : !permissions.canComment
                    ? 409
                    : 403;

            return res.status(status).json({
                success: false,

                message: status === 404
                    ? "Ticket not found."
                    : status === 409
                        ? "Comments cannot be added to closed tickets."
                        : "You cannot create internal IT notes."
            });
        }

        const result = await client.query(`
            INSERT INTO ticket_comments (
                ticket_id,
                user_id,
                comment,
                is_internal
            )
            VALUES ($1, $2, $3, $4)
            RETURNING
                comment_id,
                comment,
                is_internal,
                created_at
        `, [
            ticketId,
            user.user_id,
            comment.trim(),
            is_internal
        ]);

        const newComment = result.rows[0];

        await client.query(`
            UPDATE tickets
            SET updated_at = CURRENT_TIMESTAMP
            WHERE ticket_id = $1
        `, [ticketId]);

        await client.query(`
            INSERT INTO activity_logs (
                user_id,
                ticket_id,
                action,
                description
            )
            VALUES ($1, $2, $3, $4)
        `, [
            user.user_id,
            ticketId,

            is_internal
                ? "INTERNAL_NOTE_ADDED"
                : "COMMENT_ADDED",

            JSON.stringify({
                comment_id: newComment.comment_id,
                is_internal
            })
        ]);

        await client.query("COMMIT");

        res.status(201).json({
            success: true,

            message: is_internal
                ? "Internal note added successfully."
                : "Comment added successfully.",

            comment: {
                ...newComment,
                full_name: user.full_name,
                role: user.role
            }
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK")
                .catch(console.error);
        }

        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to save comment."
        });

    } finally {
        client?.release();
    }
};

module.exports = {
    getComments,
    createComment
};
