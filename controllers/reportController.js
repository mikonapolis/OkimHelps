const pool = require("../config/db");

const reportTimezone = "Asia/Dubai";

const dateCondition = `
    created_at >= (
        $1::date::timestamp
        AT TIME ZONE 'Asia/Dubai'
    )
    AND created_at < (
        ($2::date + 1)::timestamp
        AT TIME ZONE 'Asia/Dubai'
    )
`;

function handleError(res, error) {
    console.error(error.message);

    return res.status(500).json({
        success: false,
        message: "Unable to generate the requested report."
    });
}

function getToday() {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: reportTimezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());

    const values = Object.fromEntries(
        parts.map(part => [part.type, part.value])
    );

    return `${values.year}-${values.month}-${values.day}`;
}

function isValidDate(value) {
    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);

    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value &&
        Number(value.slice(0, 4)) >= 1900
    );
}

function getDateRange(req) {
    const today = getToday();

    const defaultStart = new Date(
        `${today}T00:00:00Z`
    );

    defaultStart.setUTCDate(
        defaultStart.getUTCDate() - 29
    );

    const start = req.query.start ??
        defaultStart.toISOString().slice(0, 10);

    const end = req.query.end ?? today;

    if (!isValidDate(start) || !isValidDate(end)) {
        return {
            error: "Enter valid dates in YYYY-MM-DD format."
        };
    }

    if (start > end) {
        return {
            error: "Start date cannot be later than end date."
        };
    }

    if (end > today) {
        return {
            error: "End date cannot be in the future."
        };
    }

    const days =
        (
            Date.parse(`${end}T00:00:00Z`) -
            Date.parse(`${start}T00:00:00Z`)
        ) / 86400000 + 1;

    if (days > 366) {
        return {
            error: "Select a reporting period of up to 366 days."
        };
    }

    return {
        start,
        end,
        days,
        timezone: reportTimezone
    };
}

function percentage(met, total) {
    if (!Number(total)) {
        return null;
    }

    return Number(
        (
            Number(met) /
            Number(total) *
            100
        ).toFixed(2)
    );
}

function getValues(range) {
    return [
        range.start,
        range.end
    ];
}

const queries = {
    summary: `
        SELECT
            COUNT(*)::int AS total_tickets,

            COUNT(*) FILTER (
                WHERE status = 'open'
            )::int AS open_tickets,

            COUNT(*) FILTER (
                WHERE status = 'in_progress'
            )::int AS in_progress_tickets,

            COUNT(*) FILTER (
                WHERE status = 'pending'
            )::int AS pending_tickets,

            COUNT(*) FILTER (
                WHERE status = 'resolved'
            )::int AS resolved_tickets,

            COUNT(*) FILTER (
                WHERE status = 'closed'
            )::int AS closed_tickets,

            COUNT(*) FILTER (
                WHERE is_completed = TRUE
            )::int AS completed_tickets,

            COUNT(*) FILTER (
                WHERE is_completed = FALSE
            )::int AS active_tickets,

            COUNT(*) FILTER (
                WHERE is_archived = TRUE
            )::int AS archived_tickets,

            ROUND(
                AVG(actual_response_minutes),
                2
            ) AS average_response_minutes,

            ROUND(
                AVG(actual_resolution_minutes)
                FILTER (
                    WHERE is_completed = TRUE
                ),
                2
            ) AS average_resolution_minutes

        FROM report_ticket_details

        WHERE ${dateCondition}
    `,

    departments: `
        SELECT
            department_id,
            department_name,

            COUNT(*)::int AS total_tickets,

            COUNT(*) FILTER (
                WHERE is_completed = FALSE
            )::int AS active_tickets,

            COUNT(*) FILTER (
                WHERE is_completed = TRUE
            )::int AS completed_tickets,

            COUNT(*) FILTER (
                WHERE is_archived = TRUE
            )::int AS archived_tickets,

            ROUND(
                COUNT(*) FILTER (
                    WHERE is_completed = TRUE
                ) * 100.0 /
                NULLIF(COUNT(*), 0),
                2
            ) AS resolution_rate,

            ROUND(
                AVG(actual_resolution_minutes)
                FILTER (
                    WHERE is_completed = TRUE
                ),
                2
            ) AS average_resolution_minutes

        FROM report_ticket_details

        WHERE ${dateCondition}

        GROUP BY
            department_id,
            department_name

        ORDER BY
            total_tickets DESC,
            department_name
    `,

    technicians: `
        SELECT
            r.assigned_to AS technician_id,
            r.technician_name,
            u.is_active,
            u.role AS current_role,

            COUNT(*)::int AS total_assigned,

            COUNT(*) FILTER (
                WHERE r.is_completed = FALSE
            )::int AS active_tickets,

            COUNT(*) FILTER (
                WHERE r.is_completed = TRUE
            )::int AS completed_tickets,

            ROUND(
                COUNT(*) FILTER (
                    WHERE r.is_completed = TRUE
                ) * 100.0 /
                NULLIF(COUNT(*), 0),
                2
            ) AS resolution_rate,

            ROUND(
                AVG(r.actual_resolution_minutes)
                FILTER (
                    WHERE r.is_completed = TRUE
                ),
                2
            ) AS average_resolution_minutes,

            COUNT(*) FILTER (
                WHERE r.resolution_evaluated = TRUE
            )::int AS sla_evaluated,

            COUNT(*) FILTER (
                WHERE r.resolution_evaluated = TRUE
                    AND r.resolution_sla_status = 'met'
            )::int AS sla_met,

            ROUND(
                COUNT(*) FILTER (
                    WHERE r.resolution_evaluated = TRUE
                        AND r.resolution_sla_status = 'met'
                ) * 100.0 /
                NULLIF(
                    COUNT(*) FILTER (
                        WHERE r.resolution_evaluated = TRUE
                    ),
                    0
                ),
                2
            ) AS resolution_sla_compliance

        FROM report_ticket_details r

        LEFT JOIN users u
            ON r.assigned_to = u.user_id

        WHERE r.created_at >= (
            $1::date::timestamp
            AT TIME ZONE 'Asia/Dubai'
        )

        AND r.created_at < (
            ($2::date + 1)::timestamp
            AT TIME ZONE 'Asia/Dubai'
        )

        GROUP BY
            r.assigned_to,
            r.technician_name,
            u.is_active,
            u.role

        ORDER BY
            total_assigned DESC,
            r.technician_name
    `,

    categories: `
        SELECT
            category_id,
            category_name,

            COUNT(*)::int AS total_tickets,

            COUNT(*) FILTER (
                WHERE is_completed = FALSE
            )::int AS active_tickets,

            COUNT(*) FILTER (
                WHERE is_completed = TRUE
            )::int AS completed_tickets,

            ROUND(
                COUNT(*) * 100.0 /
                NULLIF(
                    SUM(COUNT(*)) OVER (),
                    0
                ),
                2
            ) AS percentage

        FROM report_ticket_details

        WHERE ${dateCondition}

        GROUP BY
            category_id,
            category_name

        ORDER BY
            total_tickets DESC,
            category_name
    `,

    priorities: `
        SELECT
            priority,

            COUNT(*)::int AS total_tickets,

            COUNT(*) FILTER (
                WHERE is_completed = FALSE
            )::int AS active_tickets,

            COUNT(*) FILTER (
                WHERE is_completed = TRUE
            )::int AS completed_tickets,

            ROUND(
                COUNT(*) * 100.0 /
                NULLIF(
                    SUM(COUNT(*)) OVER (),
                    0
                ),
                2
            ) AS percentage

        FROM report_ticket_details

        WHERE ${dateCondition}

        GROUP BY priority

        ORDER BY
            CASE priority
                WHEN 'critical' THEN 1
                WHEN 'high' THEN 2
                WHEN 'medium' THEN 3
                WHEN 'low' THEN 4
            END
    `,

    statuses: `
        SELECT
            status,
            COUNT(*)::int AS total_tickets,

            ROUND(
                COUNT(*) * 100.0 /
                NULLIF(
                    SUM(COUNT(*)) OVER (),
                    0
                ),
                2
            ) AS percentage

        FROM report_ticket_details

        WHERE ${dateCondition}

        GROUP BY status

        ORDER BY
            CASE status
                WHEN 'open' THEN 1
                WHEN 'in_progress' THEN 2
                WHEN 'pending' THEN 3
                WHEN 'resolved' THEN 4
                WHEN 'closed' THEN 5
            END
    `,

    daily: `
        SELECT
            TO_CHAR(
                days.report_date,
                'YYYY-MM-DD'
            ) AS period,

            COALESCE(
                r.tickets_created,
                0
            )::int AS tickets_created,

            COALESCE(
                r.tickets_resolved,
                0
            )::int AS tickets_resolved

        FROM generate_series(
            $1::date::timestamp,
            $2::date::timestamp,
            INTERVAL '1 day'
        ) AS days(report_date)

        LEFT JOIN report_ticket_daily r
            ON r.report_date = days.report_date::date

        ORDER BY days.report_date
    `,

    monthly: `
        WITH months AS (
            SELECT generate_series(
                DATE_TRUNC(
                    'month',
                    $1::date::timestamp
                ),
                DATE_TRUNC(
                    'month',
                    $2::date::timestamp
                ),
                INTERVAL '1 month'
            ) AS report_month
        ),

        totals AS (
            SELECT
                DATE_TRUNC(
                    'month',
                    report_date::timestamp
                ) AS report_month,

                SUM(tickets_created)::int
                    AS tickets_created,

                SUM(tickets_resolved)::int
                    AS tickets_resolved

            FROM report_ticket_daily

            WHERE report_date >= $1::date
                AND report_date <= $2::date

            GROUP BY
                DATE_TRUNC(
                    'month',
                    report_date::timestamp
                )
        )

        SELECT
            TO_CHAR(
                m.report_month,
                'YYYY-MM'
            ) AS period,

            COALESCE(
                t.tickets_created,
                0
            )::int AS tickets_created,

            COALESCE(
                t.tickets_resolved,
                0
            )::int AS tickets_resolved

        FROM months m

        LEFT JOIN totals t
            ON m.report_month = t.report_month

        ORDER BY m.report_month
    `,

    sla: `
        SELECT
            COUNT(*) FILTER (
                WHERE response_evaluated = TRUE
            )::int AS response_evaluated,

            COUNT(*) FILTER (
                WHERE response_evaluated = TRUE
                    AND response_sla_status = 'met'
            )::int AS response_met,

            COUNT(*) FILTER (
                WHERE resolution_evaluated = TRUE
            )::int AS resolution_evaluated,

            COUNT(*) FILTER (
                WHERE resolution_evaluated = TRUE
                    AND resolution_sla_status = 'met'
            )::int AS resolution_met,

            COUNT(*) FILTER (
                WHERE is_completed = FALSE
                    AND response_sla_status = 'at_risk'
            )::int AS response_at_risk,

            COUNT(*) FILTER (
                WHERE is_completed = FALSE
                    AND first_response_at IS NULL
                    AND response_sla_status = 'breached'
            )::int AS response_overdue,

            COUNT(*) FILTER (
                WHERE is_completed = FALSE
                    AND resolution_sla_status = 'at_risk'
            )::int AS resolution_at_risk,

            COUNT(*) FILTER (
                WHERE is_completed = FALSE
                    AND resolution_sla_status = 'breached'
            )::int AS resolution_overdue

        FROM report_ticket_details

        WHERE ${dateCondition}
    `,

    knowledgeSummary: `
        SELECT
            COUNT(*)::int AS total_articles,

            COUNT(*) FILTER (
                WHERE status = 'published'
            )::int AS published_articles,

            COUNT(*) FILTER (
                WHERE status = 'draft'
            )::int AS draft_articles,

            COALESCE(
                SUM(views) FILTER (
                    WHERE status = 'published'
                ),
                0
            ) AS total_views,

            COALESCE(
                SUM(total_votes) FILTER (
                    WHERE status = 'published'
                ),
                0
            ) AS total_votes,

            COALESCE(
                SUM(helpful_votes) FILTER (
                    WHERE status = 'published'
                ),
                0
            ) AS helpful_votes,

            COALESCE(
                SUM(unhelpful_votes) FILTER (
                    WHERE status = 'published'
                ),
                0
            ) AS unhelpful_votes,

            ROUND(
                SUM(helpful_votes) FILTER (
                    WHERE status = 'published'
                ) * 100.0 /
                NULLIF(
                    SUM(total_votes) FILTER (
                        WHERE status = 'published'
                    ),
                    0
                ),
                2
            ) AS overall_helpfulness

        FROM report_knowledge_details
    `,

    knowledgeArticles: `
        SELECT
            article_id,
            title,
            category_name,
            author_name,
            status,
            views,
            total_votes,
            helpful_votes,
            unhelpful_votes,
            helpful_percentage,
            created_at,
            published_at

        FROM report_knowledge_details

        WHERE status = 'published'

        ORDER BY
            views DESC,
            helpful_votes DESC,
            article_id DESC
    `,

    tickets: `
        SELECT
            ticket_reference,
            title,
            category_name,
            department_name,
            requester_name,
            technician_name,
            priority,
            status,
            is_archived,

            TO_CHAR(
                created_at AT TIME ZONE 'Asia/Dubai',
                'YYYY-MM-DD HH24:MI:SS'
            ) AS created_at,

            TO_CHAR(
                first_response_at AT TIME ZONE 'Asia/Dubai',
                'YYYY-MM-DD HH24:MI:SS'
            ) AS first_response_at,

            TO_CHAR(
                resolved_at AT TIME ZONE 'Asia/Dubai',
                'YYYY-MM-DD HH24:MI:SS'
            ) AS resolved_at,

            TO_CHAR(
                archived_at AT TIME ZONE 'Asia/Dubai',
                'YYYY-MM-DD HH24:MI:SS'
            ) AS archived_at,

            response_sla_status,
            resolution_sla_status,
            actual_response_minutes,
            actual_resolution_minutes

        FROM report_ticket_details

        WHERE ${dateCondition}

        ORDER BY
            created_at DESC,
            ticket_id DESC
    `
};

async function querySummary(db, range) {
    const result = await db.query(
        queries.summary,
        getValues(range)
    );

    const stats = result.rows[0];

    return {
        ...stats,

        resolution_rate: percentage(
            stats.completed_tickets,
            stats.total_tickets
        )
    };
}

async function querySLA(db, range) {
    const result = await db.query(
        queries.sla,
        getValues(range)
    );

    const stats = result.rows[0];

    return {
        ...stats,

        response_failed:
            stats.response_evaluated -
            stats.response_met,

        resolution_failed:
            stats.resolution_evaluated -
            stats.resolution_met,

        response_compliance: percentage(
            stats.response_met,
            stats.response_evaluated
        ),

        resolution_compliance: percentage(
            stats.resolution_met,
            stats.resolution_evaluated
        ),

        overall_compliance: percentage(
            stats.response_met +
                stats.resolution_met,

            stats.response_evaluated +
                stats.resolution_evaluated
        )
    };
}

async function queryTrends(db, range, grouping) {
    const result = await db.query(
        grouping === "monthly"
            ? queries.monthly
            : queries.daily,

        getValues(range)
    );

    return result.rows;
}

async function queryKnowledge(db) {
    const summary = await db.query(
        queries.knowledgeSummary
    );

    const articles = await db.query(
        `${queries.knowledgeArticles} LIMIT 20`
    );

    return {
        stats: summary.rows[0],
        articles: articles.rows,
        period: "lifetime"
    };
}

function validateRange(req, res) {
    const range = getDateRange(req);

    if (range.error) {
        res.status(400).json({
            success: false,
            message: range.error
        });

        return null;
    }

    return range;
}

function getGrouping(req, range) {
    if (
        req.query.group === "daily" ||
        req.query.group === "monthly"
    ) {
        return req.query.group;
    }

    return range.days > 90
        ? "monthly"
        : "daily";
}

const getOverview = async (req, res) => {
    const range = validateRange(req, res);

    if (!range) return;

    const grouping = getGrouping(
        req,
        range
    );

    let client;

    try {
        client = await pool.connect();

        await client.query(`
            BEGIN ISOLATION LEVEL
                REPEATABLE READ
            READ ONLY
        `);

        const summary = await querySummary(
            client,
            range
        );

        const sla = await querySLA(
            client,
            range
        );

        const trends = await queryTrends(
            client,
            range,
            grouping
        );

        const departments = await client.query(
            queries.departments,
            getValues(range)
        );

        const technicians = await client.query(
            queries.technicians,
            getValues(range)
        );

        const categories = await client.query(
            queries.categories,
            getValues(range)
        );

        const priorities = await client.query(
            queries.priorities,
            getValues(range)
        );

        const statuses = await client.query(
            queries.statuses,
            getValues(range)
        );

        const knowledge = await queryKnowledge(
            client
        );

        await client.query("COMMIT");

        res.json({
            success: true,

            dateRange: range,

            summary,

            sla,

            trends: {
                grouping,
                records: trends
            },

            departments: departments.rows,

            technicians: technicians.rows,

            categories: categories.rows,

            priorities: priorities.rows,

            statuses: statuses.rows,

            knowledge,

            generated_at:
                new Date().toISOString()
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
    const range = validateRange(req, res);

    if (!range) return;

    try {
        const stats = await querySummary(
            pool,
            range
        );

        res.json({
            success: true,
            dateRange: range,
            stats
        });

    } catch (error) {
        handleError(res, error);
    }
};

const getTrends = async (req, res) => {
    const range = validateRange(req, res);

    if (!range) return;

    const grouping = getGrouping(
        req,
        range
    );

    try {
        const records = await queryTrends(
            pool,
            range,
            grouping
        );

        res.json({
            success: true,
            dateRange: range,
            grouping,
            records
        });

    } catch (error) {
        handleError(res, error);
    }
};

function createReportHandler(type) {
    return async (req, res) => {
        const range = validateRange(req, res);

        if (!range) return;

        try {
            const result = await pool.query(
                queries[type],
                getValues(range)
            );

            res.json({
                success: true,
                dateRange: range,
                records: result.rows
            });

        } catch (error) {
            handleError(res, error);
        }
    };
}

const getDepartments =
    createReportHandler("departments");

const getTechnicians =
    createReportHandler("technicians");

const getCategories =
    createReportHandler("categories");

const getPriorities =
    createReportHandler("priorities");

const getStatuses =
    createReportHandler("statuses");

const getSLAReport = async (req, res) => {
    const range = validateRange(req, res);

    if (!range) return;

    try {
        const stats = await querySLA(
            pool,
            range
        );

        res.json({
            success: true,
            dateRange: range,
            stats
        });

    } catch (error) {
        handleError(res, error);
    }
};

const getKnowledgeReport = async (req, res) => {
    try {
        const knowledge = await queryKnowledge(
            pool
        );

        res.json({
            success: true,
            ...knowledge
        });

    } catch (error) {
        handleError(res, error);
    }
};

function escapeCSV(value) {
    if (value === null || value === undefined) {
        return '""';
    }

    if (
        typeof value === "number" &&
        Number.isFinite(value)
    ) {
        return String(value);
    }

    if (typeof value === "boolean") {
        return value ? "true" : "false";
    }

    let text = value instanceof Date
        ? value.toISOString()
        : String(value);

    if (/^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(text)) {
        text = `'${text}`;
    }

    return `"${text.replaceAll('"', '""')}"`;
}

function generateCSV(columns, records) {
    const header = columns
        .map(column => escapeCSV(column[1]))
        .join(",");

    const rows = records.map(record =>
        columns.map(column =>
            escapeCSV(record[column[0]])
        ).join(",")
    );

    return "\uFEFF" +
        [header, ...rows].join("\r\n") +
        "\r\n";
}

const exportColumns = {
    tickets: [
        ["ticket_reference", "Ticket ID"],
        ["title", "Subject"],
        ["category_name", "Category"],
        ["department_name", "Department"],
        ["requester_name", "Requester"],
        ["technician_name", "Assigned Technician"],
        ["priority", "Priority"],
        ["status", "Status"],
        ["is_archived", "Archived"],
        ["created_at", "Created At (UAE)"],
        ["first_response_at", "First Response At (UAE)"],
        ["resolved_at", "Resolved At (UAE)"],
        ["archived_at", "Archived At (UAE)"],
        ["response_sla_status", "Response SLA"],
        ["resolution_sla_status", "Resolution SLA"],
        ["actual_response_minutes", "Response Minutes"],
        ["actual_resolution_minutes", "Resolution Minutes"]
    ],

    summary: [
        ["total_tickets", "Total Tickets"],
        ["open_tickets", "Open"],
        ["in_progress_tickets", "In Progress"],
        ["pending_tickets", "Pending"],
        ["resolved_tickets", "Resolved"],
        ["closed_tickets", "Closed"],
        ["completed_tickets", "Completed"],
        ["active_tickets", "Active"],
        ["archived_tickets", "Archived"],
        ["resolution_rate", "Resolution Rate (%)"],
        ["average_response_minutes", "Average Response Minutes"],
        ["average_resolution_minutes", "Average Resolution Minutes"]
    ],

    departments: [
        ["department_name", "Department"],
        ["total_tickets", "Total Tickets"],
        ["active_tickets", "Active Tickets"],
        ["completed_tickets", "Completed Tickets"],
        ["archived_tickets", "Archived Tickets"],
        ["resolution_rate", "Resolution Rate (%)"],
        ["average_resolution_minutes", "Average Resolution Minutes"]
    ],

    technicians: [
        ["technician_name", "Recorded Assignee"],
        ["is_active", "Account Active"],
        ["current_role", "Current Role"],
        ["total_assigned", "Total Assigned"],
        ["active_tickets", "Active Tickets"],
        ["completed_tickets", "Completed Tickets"],
        ["resolution_rate", "Resolution Rate (%)"],
        ["average_resolution_minutes", "Average Resolution Minutes"],
        ["sla_evaluated", "SLA Evaluated"],
        ["sla_met", "SLA Met"],
        ["resolution_sla_compliance", "SLA Compliance (%)"]
    ],

    categories: [
        ["category_name", "Category"],
        ["total_tickets", "Total Tickets"],
        ["active_tickets", "Active Tickets"],
        ["completed_tickets", "Completed Tickets"],
        ["percentage", "Distribution (%)"]
    ],

    priorities: [
        ["priority", "Priority"],
        ["total_tickets", "Total Tickets"],
        ["active_tickets", "Active Tickets"],
        ["completed_tickets", "Completed Tickets"],
        ["percentage", "Distribution (%)"]
    ],

    statuses: [
        ["status", "Status"],
        ["total_tickets", "Total Tickets"],
        ["percentage", "Distribution (%)"]
    ],

    trends: [
        ["period", "Period"],
        ["tickets_created", "Tickets Created"],
        ["tickets_resolved", "Tickets Resolved"]
    ],

    sla: [
        ["response_evaluated", "Response Targets Evaluated"],
        ["response_met", "Response Targets Met"],
        ["response_failed", "Response Targets Failed"],
        ["response_compliance", "Response Compliance (%)"],
        ["resolution_evaluated", "Resolution Targets Evaluated"],
        ["resolution_met", "Resolution Targets Met"],
        ["resolution_failed", "Resolution Targets Failed"],
        ["resolution_compliance", "Resolution Compliance (%)"],
        ["overall_compliance", "Overall Compliance (%)"],
        ["response_at_risk", "Responses At Risk"],
        ["response_overdue", "Overdue Responses"],
        ["resolution_at_risk", "Resolutions At Risk"],
        ["resolution_overdue", "Overdue Resolutions"]
    ],

    knowledge: [
        ["article_id", "Article ID"],
        ["title", "Article Title"],
        ["category_name", "Category"],
        ["author_name", "Author"],
        ["status", "Status"],
        ["views", "Lifetime Views"],
        ["total_votes", "Total Votes"],
        ["helpful_votes", "Helpful Votes"],
        ["unhelpful_votes", "Unhelpful Votes"],
        ["helpful_percentage", "Helpfulness (%)"]
    ]
};

const exportReport = async (req, res) => {
    const type = req.params.type;

    if (!Object.hasOwn(exportColumns, type)) {
        return res.status(400).json({
            success: false,
            message: "Invalid report export type."
        });
    }

    const range = type === "knowledge"
        ? null
        : validateRange(req, res);

    if (type !== "knowledge" && !range) {
        return;
    }

    const maxRows = 10000;

    try {
        let records;

        if (type === "summary") {
            records = [
                await querySummary(pool, range)
            ];

        } else if (type === "sla") {
            records = [
                await querySLA(pool, range)
            ];

        } else if (type === "trends") {
            records = await queryTrends(
                pool,
                range,
                getGrouping(req, range)
            );

        } else if (type === "knowledge") {
            const result = await pool.query(
                `${queries.knowledgeArticles} LIMIT ${maxRows + 1}`
            );

            records = result.rows;

        } else {
            const result = await pool.query(
                `${queries[type]} LIMIT ${maxRows + 1}`,
                getValues(range)
            );

            records = result.rows;
        }

        if (records.length > maxRows) {
            return res.status(422).json({
                success: false,
                message: type === "knowledge"
                    ? "The lifetime article report exceeds the export row limit."
                    : "The report is too large. Select a shorter reporting period."
            });
        }

        const csv = generateCSV(
            exportColumns[type],
            records
        );

        const period = type === "knowledge"
            ? `lifetime-${getToday()}`
            : `${range.start}-to-${range.end}`;

        const filename =
            `helpdesk-${type}-${period}.csv`;

        await pool.query(`
            INSERT INTO activity_logs (
                user_id,
                action,
                description
            )
            VALUES ($1, $2, $3)
        `, [
            req.user.user_id,
            "REPORT_EXPORTED",
            JSON.stringify({
                report_type: type,
                start: range?.start ?? null,
                end: range?.end ?? null,
                row_count: records.length
            })
        ]);

        res.setHeader(
            "Content-Type",
            "text/csv; charset=utf-8"
        );

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${filename}"`
        );

        res.setHeader(
            "Cache-Control",
            "no-store"
        );

        res.send(csv);

    } catch (error) {
        handleError(res, error);
    }
};

module.exports = {
    getOverview,
    getSummary,
    getTrends,
    getDepartments,
    getTechnicians,
    getCategories,
    getPriorities,
    getStatuses,
    getSLAReport,
    getKnowledgeReport,
    exportReport
};