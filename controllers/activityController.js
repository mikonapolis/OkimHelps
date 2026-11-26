
const pool = require("../config/db");

const getActivity = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                t.ticket_id,
                a.log_id,
                a.action,
                a.description,
                a.created_at,
                u.full_name AS performed_by
            FROM tickets t
            LEFT JOIN activity_logs a
                ON a.ticket_id = t.ticket_id
                AND (
                    a.action <> 'INTERNAL_NOTE_ADDED'
                    OR $2::text = 'admin'
                    OR (
                        $2::text = 'technician'
                        AND t.assigned_to = $3
                    )
                )
            LEFT JOIN users u
                ON a.user_id = u.user_id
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
                a.created_at ASC,
                a.log_id ASC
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

        const activities = result.rows
            .filter(row => row.log_id !== null)
            .map(row => {
                let details = {};

                try {
                    details = JSON.parse(
                        row.description || "{}"
                    ) || {};
                } catch {
                    details = {};
                }

                const activity = {
                    log_id: row.log_id,
                    action: row.action,
                    created_at: row.created_at,
                    performed_by:
                        row.performed_by || "System",
                    details: {}
                };

                if (row.action === "STATUS_CHANGED") {
                    activity.details = {
                        previous_status:
                            details.previous_status,
                        new_status:
                            details.new_status
                    };
                }

                if (row.action === "PRIORITY_CHANGED") {
                    activity.details = {
                        previous_priority:
                            details.previous_priority,
                        new_priority:
                            details.new_priority
                    };
                }

                if (
                    [
                        "TICKET_ASSIGNED",
                        "TICKET_REASSIGNED",
                        "TICKET_UNASSIGNED"
                    ].includes(row.action)
                ) {
                    activity.details = {
                        previous_assignee:
                            details.previous_assignee,
                        new_assignee:
                            details.new_assignee
                    };
                }

                return activity;
            });

        const assigneeIds = new Set();

        activities.forEach(activity => {
            [
                activity.details.previous_assignee,
                activity.details.new_assignee
            ].forEach(id => {
                if (Number.isInteger(id) && id > 0) {
                    assigneeIds.add(id);
                }
            });
        });

        if (assigneeIds.size) {
            const users = await pool.query(`
                SELECT user_id, full_name
                FROM users
                WHERE user_id = ANY($1::integer[])
            `, [Array.from(assigneeIds)]);

            const names = new Map(
                users.rows.map(user => [
                    user.user_id,
                    user.full_name
                ])
            );

            activities.forEach(activity => {
                const details = activity.details;

                if (
                    Object.hasOwn(
                        details,
                        "previous_assignee"
                    )
                ) {
                    details.previous_name =
                        details.previous_assignee
                            ? names.get(
                                details.previous_assignee
                            ) || "Unknown user"
                            : "Unassigned";
                }

                if (
                    Object.hasOwn(
                        details,
                        "new_assignee"
                    )
                ) {
                    details.new_name =
                        details.new_assignee
                            ? names.get(
                                details.new_assignee
                            ) || "Unknown user"
                            : "Unassigned";
                }
            });
        }

        res.json({
            success: true,
            activities
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve ticket activity."
        });
    }
};

module.exports = {
    getActivity
};
