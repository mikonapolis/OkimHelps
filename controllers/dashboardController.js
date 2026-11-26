
const pool = require("../config/db");

const getDashboard = async (req, res) => {
    try {
        const scopedQuery = `
            WITH visible_tickets AS (
                SELECT *
                FROM tickets
                WHERE is_archived = FALSE
                    AND (
                        $1::text = 'admin'
                        OR created_by = $2
                        OR (
                            $1::text = 'technician'
                            AND assigned_to = $2
                        )
                    )
            )
        `;

        const values = [
            req.user.role,
            req.user.user_id
        ];

        const [
            stats,
            priorities,
            activity,
            recent
        ] = await Promise.all([

            pool.query(`
                ${scopedQuery}

                SELECT
                    COUNT(*)::int AS total,

                    COUNT(*) FILTER (
                        WHERE status = 'open'
                    )::int AS open,

                    COUNT(*) FILTER (
                        WHERE status = 'in_progress'
                    )::int AS in_progress,

                    COUNT(*) FILTER (
                        WHERE status = 'resolved'
                    )::int AS resolved

                FROM visible_tickets
            `, values),

            pool.query(`
                ${scopedQuery}

                SELECT
                    priority,
                    COUNT(*)::int AS count
                FROM visible_tickets
                GROUP BY priority
            `, values),

            pool.query(`
                ${scopedQuery}

                SELECT
                    TO_CHAR(
                        days.day,
                        'YYYY-MM-DD'
                    ) AS date,

                    COUNT(t.ticket_id)::int AS count

                FROM generate_series(
                    CURRENT_DATE - INTERVAL '6 days',
                    CURRENT_DATE,
                    INTERVAL '1 day'
                ) AS days(day)

                LEFT JOIN visible_tickets t
                    ON t.created_at >= days.day
                    AND t.created_at <
                        days.day + INTERVAL '1 day'

                GROUP BY days.day
                ORDER BY days.day
            `, values),

            pool.query(`
                ${scopedQuery}

                SELECT
                    t.ticket_id,
                    t.title,
                    c.category_name,
                    t.priority,
                    t.status,
                    t.created_at

                FROM visible_tickets t

                JOIN categories c
                    ON t.category_id = c.category_id

                ORDER BY
                    t.created_at DESC,
                    t.ticket_id DESC

                LIMIT 5
            `, values)

        ]);

        res.json({
            success: true,
            stats: stats.rows[0],
            priorities: priorities.rows,
            activity: activity.rows,
            recentTickets: recent.rows
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Failed to retrieve dashboard data."
        });
    }
};

module.exports = {
    getDashboard
};
