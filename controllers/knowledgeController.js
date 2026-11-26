
const pool = require("../config/db");

const articleStatuses = [
    "draft",
    "published"
];

const sortingOptions = {
    newest: "k.created_at DESC, k.article_id DESC",
    updated: "k.updated_at DESC, k.article_id DESC",
    popular: "k.views DESC, k.article_id DESC",
    helpful: "helpful_count DESC, k.views DESC",
    title: "k.title ASC, k.article_id ASC"
};

const articleQuery = `
    SELECT
        k.article_id,
        k.title,
        k.summary,
        k.category_id,
        k.author_id,
        k.status,
        k.views,
        k.created_at,
        k.updated_at,
        k.published_at,
        c.category_name,
        u.full_name AS author_name,

        (
            SELECT COUNT(*)::int
            FROM article_votes v
            WHERE v.article_id = k.article_id
                AND v.is_helpful = TRUE
        ) AS helpful_count,

        (
            SELECT COUNT(*)::int
            FROM article_votes v
            WHERE v.article_id = k.article_id
                AND v.is_helpful = FALSE
        ) AS unhelpful_count

    FROM knowledge_articles k

    JOIN categories c
        ON k.category_id = c.category_id

    JOIN users u
        ON k.author_id = u.user_id
`;

function handleError(res, error) {
    console.error(error.message);

    if (error.code === "23503") {
        return res.status(400).json({
            success: false,
            message: "Invalid article category or user."
        });
    }

    return res.status(500).json({
        success: false,
        message: "An unexpected server error occurred."
    });
}

function canManageArticles(user) {
    return ["admin", "technician"]
        .includes(user.role);
}

function canEditArticle(article, user) {
    return (
        user.role === "admin" ||
        (
            user.role === "technician" &&
            article.author_id === user.user_id
        )
    );
}

function canViewArticle(article, user) {
    return (
        article.status === "published" ||
        canEditArticle(article, user)
    );
}

function validateArticle(body) {
    if (!body || typeof body !== "object") {
        return "Invalid article information.";
    }

    const {
        title,
        summary,
        content,
        category_id,
        status
    } = body;

    if (
        typeof title !== "string" ||
        !title.trim() ||
        title.trim().length > 200
    ) {
        return "Enter a valid title of up to 200 characters.";
    }

    if (
        typeof summary !== "string" ||
        !summary.trim() ||
        summary.trim().length > 500
    ) {
        return "Enter a valid summary of up to 500 characters.";
    }

    if (
        typeof content !== "string" ||
        !content.trim() ||
        content.length > 10000
    ) {
        return "Enter article content of up to 10000 characters.";
    }

    if (
        !Number.isInteger(Number(category_id)) ||
        Number(category_id) <= 0 ||
        Number(category_id) > 2147483647
    ) {
        return "Select a valid category.";
    }

    if (!articleStatuses.includes(status)) {
        return "Select a valid article status.";
    }

    return null;
}

async function getActiveActor(client, userId) {
    const result = await client.query(`
        SELECT
            user_id,
            full_name,
            role
        FROM users
        WHERE user_id = $1
            AND is_active = TRUE
        FOR UPDATE
    `, [userId]);

    return result.rows[0];
}

function addVisibilityFilter(user, conditions, values) {
    if (user.role === "admin") {
        return;
    }

    if (user.role === "technician") {
        values.push(user.user_id);

        conditions.push(`
            (
                k.status = 'published'
                OR k.author_id = $${values.length}
            )
        `);

        return;
    }

    conditions.push(
        "k.status = 'published'"
    );
}

const getCategories = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                c.category_id,
                c.category_name,

                COUNT(k.article_id)::int
                    AS article_count

            FROM categories c

            LEFT JOIN knowledge_articles k
                ON c.category_id = k.category_id
                AND k.status = 'published'

            GROUP BY
                c.category_id,
                c.category_name

            ORDER BY c.category_name
        `);

        res.json({
            success: true,
            categories: result.rows
        });

    } catch (error) {
        handleError(res, error);
    }
};

const getKnowledgeStats = async (req, res) => {
    try {
        const conditions = [];
        const values = [];

        addVisibilityFilter(
            req.user,
            conditions,
            values
        );

        const where = conditions.length
            ? `WHERE ${conditions.join(" AND ")}`
            : "";

        const [stats, popular] = await Promise.all([

            pool.query(`
                SELECT

                    COUNT(*) FILTER (
                        WHERE k.status = 'published'
                    )::int AS published_articles,

                    COUNT(*) FILTER (
                        WHERE k.status = 'draft'
                    )::int AS draft_articles,

                    COALESCE(
                        SUM(k.views) FILTER (
                            WHERE k.status = 'published'
                        ),
                        0
                    )::bigint AS total_views,

                    COUNT(DISTINCT k.category_id)
                    FILTER (
                        WHERE k.status = 'published'
                    )::int AS active_categories

                FROM knowledge_articles k

                ${where}
            `, values),

            pool.query(`
                ${articleQuery}

                WHERE k.status = 'published'

                ORDER BY
                    k.views DESC,
                    k.article_id DESC

                LIMIT 5
            `)

        ]);

        res.json({
            success: true,
            stats: stats.rows[0],
            popularArticles: popular.rows
        });

    } catch (error) {
        handleError(res, error);
    }
};

const getArticles = async (req, res) => {
    try {
        const search = String(
            req.query.search || ""
        ).trim().slice(0, 200);

        const category = Number(
            req.query.category
        );

        const status = req.query.status || "";
        const sort = req.query.sort || "newest";
        const scope = req.query.scope || "published";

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

        const limit = [6, 12, 24].includes(
            requestedLimit
        ) ? requestedLimit : 6;

        const conditions = [];
        const values = [];

        addVisibilityFilter(
            req.user,
            conditions,
            values
        );

        if (scope === "mine") {
            values.push(req.user.user_id);

            conditions.push(
                `k.author_id = $${values.length}`
            );

        } else if (
            scope !== "manage" ||
            !canManageArticles(req.user)
        ) {
            conditions.push(
                "k.status = 'published'"
            );
        }

        if (search) {
            values.push(search);

            const parameter =
                `$${values.length}::text`;

            conditions.push(`
                (
                    STRPOS(
                        LOWER(k.title),
                        LOWER(${parameter})
                    ) > 0

                    OR STRPOS(
                        LOWER(k.summary),
                        LOWER(${parameter})
                    ) > 0

                    OR STRPOS(
                        LOWER(k.content),
                        LOWER(${parameter})
                    ) > 0

                    OR STRPOS(
                        LOWER(c.category_name),
                        LOWER(${parameter})
                    ) > 0
                )
            `);
        }

        if (
            Number.isInteger(category) &&
            category > 0 &&
            category <= 2147483647
        ) {
            values.push(category);

            conditions.push(
                `k.category_id = $${values.length}`
            );
        }

        if (articleStatuses.includes(status)) {
            values.push(status);

            conditions.push(
                `k.status = $${values.length}`
            );
        }

        const where = conditions.length
            ? `WHERE ${conditions.join(" AND ")}`
            : "";

        const order = Object.hasOwn(
            sortingOptions,
            sort
        )
            ? sortingOptions[sort]
            : sortingOptions.newest;

        const countResult = await pool.query(`
            SELECT COUNT(*)::int AS total

            FROM knowledge_articles k

            JOIN categories c
                ON k.category_id = c.category_id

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
            ${articleQuery}

            ${where}

            ORDER BY ${order}

            LIMIT $${values.length + 1}
            OFFSET $${values.length + 2}
        `, [
            ...values,
            limit,
            (currentPage - 1) * limit
        ]);

        const articles = result.rows.map(
            article => ({
                ...article,
                can_edit: canEditArticle(
                    article,
                    req.user
                )
            })
        );

        res.json({
            success: true,
            articles,

            pagination: {
                total,
                page: currentPage,
                limit,
                totalPages,
                hasNextPage:
                    currentPage < totalPages,
                hasPreviousPage:
                    currentPage > 1
            }
        });

    } catch (error) {
        handleError(res, error);
    }
};

const getArticleById = async (req, res) => {
    try {
        const conditions = [
            "k.article_id = $1"
        ];

        const values = [
            Number(req.params.id)
        ];

        addVisibilityFilter(
            req.user,
            conditions,
            values
        );

        const result = await pool.query(`
            SELECT
                k.*,
                c.category_name,
                u.full_name AS author_name

            FROM knowledge_articles k

            JOIN categories c
                ON k.category_id = c.category_id

            JOIN users u
                ON k.author_id = u.user_id

            WHERE ${conditions.join(" AND ")}
        `, values);

        if (!result.rows.length) {
            return res.status(404).json({
                success: false,
                message: "Article not found."
            });
        }

        const article = result.rows[0];

        const feedback = await pool.query(`
            SELECT

                COUNT(*) FILTER (
                    WHERE is_helpful = TRUE
                )::int AS helpful_count,

                COUNT(*) FILTER (
                    WHERE is_helpful = FALSE
                )::int AS unhelpful_count,

                BOOL_OR(is_helpful) FILTER (
                    WHERE user_id = $2
                ) AS my_vote

            FROM article_votes

            WHERE article_id = $1
        `, [
            article.article_id,
            req.user.user_id
        ]);

        res.json({
            success: true,

            article: {
                ...article,
                ...feedback.rows[0],
                can_edit: canEditArticle(
                    article,
                    req.user
                )
            }
        });

    } catch (error) {
        handleError(res, error);
    }
};

const recordView = async (req, res) => {
    try {
        const result = await pool.query(`
            UPDATE knowledge_articles

            SET views = views + 1

            WHERE article_id = $1
                AND status = 'published'

            RETURNING views
        `, [
            Number(req.params.id)
        ]);

        if (!result.rows.length) {
            return res.status(404).json({
                success: false,
                message: "Published article not found."
            });
        }

        res.json({
            success: true,
            views: result.rows[0].views
        });

    } catch (error) {
        handleError(res, error);
    }
};

const createArticle = async (req, res) => {
    const validationError =
        validateArticle(req.body);

    if (validationError) {
        return res.status(400).json({
            success: false,
            message: validationError
        });
    }

    const {
        title,
        summary,
        content,
        category_id,
        status
    } = req.body;

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        await client.query(
            "SELECT pg_advisory_xact_lock(10010)"
        );

        const actor = await getActiveActor(
            client,
            req.user.user_id
        );

        if (!actor || !canManageArticles(actor)) {
            await client.query("ROLLBACK");

            return res.status(403).json({
                success: false,
                message: "You cannot create articles."
            });
        }

        const result = await client.query(`
            INSERT INTO knowledge_articles (
                title,
                summary,
                content,
                category_id,
                author_id,
                status,
                published_at
            )

            VALUES (
                $1,
                $2,
                $3,
                $4,
                $5,
                $6::varchar,

                CASE
                    WHEN $6::varchar = 'published'
                    THEN CURRENT_TIMESTAMP
                    ELSE NULL
                END
            )

            RETURNING *
        `, [
            title.trim(),
            summary.trim(),
            content.trim(),
            Number(category_id),
            actor.user_id,
            status
        ]);

        const article = result.rows[0];

        await client.query(`
            INSERT INTO activity_logs (
                user_id,
                action,
                description
            )

            VALUES ($1, $2, $3)
        `, [
            actor.user_id,
            "ARTICLE_CREATED",

            JSON.stringify({
                article_id: article.article_id,
                status: article.status
            })
        ]);

        await client.query("COMMIT");

        res.status(201).json({
            success: true,

            message: status === "published"
                ? "Article published successfully."
                : "Article saved as draft.",

            article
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

const updateArticle = async (req, res) => {
    const validationError =
        validateArticle(req.body);

    if (validationError) {
        return res.status(400).json({
            success: false,
            message: validationError
        });
    }

    const articleId = Number(req.params.id);

    const {
        title,
        summary,
        content,
        category_id,
        status
    } = req.body;

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        await client.query(
            "SELECT pg_advisory_xact_lock(10010)"
        );

        const actor = await getActiveActor(
            client,
            req.user.user_id
        );

        if (!actor || !canManageArticles(actor)) {
            await client.query("ROLLBACK");

            return res.status(403).json({
                success: false,
                message: "You cannot manage articles."
            });
        }

        const existing = await client.query(`
            SELECT *
            FROM knowledge_articles
            WHERE article_id = $1
            FOR UPDATE
        `, [articleId]);

        const article = existing.rows[0];

        if (
            !article ||
            !canEditArticle(article, actor)
        ) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "Article not found or unavailable."
            });
        }

        const result = await client.query(`
            UPDATE knowledge_articles

            SET
                title = $1,
                summary = $2,
                content = $3,
                category_id = $4,
                status = $5::varchar,

                published_at = CASE
                    WHEN $5::varchar = 'published'
                    THEN COALESCE(
                        published_at,
                        CURRENT_TIMESTAMP
                    )
                    ELSE NULL
                END,

                updated_at = CURRENT_TIMESTAMP

            WHERE article_id = $6

            RETURNING *
        `, [
            title.trim(),
            summary.trim(),
            content.trim(),
            Number(category_id),
            status,
            articleId
        ]);

        const action =
            article.status === status
                ? "ARTICLE_UPDATED"
                : status === "published"
                    ? "ARTICLE_PUBLISHED"
                    : "ARTICLE_UNPUBLISHED";

        await client.query(`
            INSERT INTO activity_logs (
                user_id,
                action,
                description
            )
            VALUES ($1, $2, $3)
        `, [
            actor.user_id,
            action,

            JSON.stringify({
                article_id: articleId,
                previous_status: article.status,
                new_status: status
            })
        ]);

        await client.query("COMMIT");

        res.json({
            success: true,
            message: "Article updated successfully.",
            article: result.rows[0]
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

const voteArticle = async (req, res) => {
    const articleId = Number(req.params.id);

    const {
        is_helpful
    } = req.body || {};

    if (typeof is_helpful !== "boolean") {
        return res.status(400).json({
            success: false,
            message: "Select a valid feedback option."
        });
    }

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        const actor = await getActiveActor(
            client,
            req.user.user_id
        );

        if (!actor) {
            await client.query("ROLLBACK");

            return res.status(401).json({
                success: false,
                message: "Your account is unavailable."
            });
        }

        const articleResult = await client.query(`
            SELECT article_id, status

            FROM knowledge_articles

            WHERE article_id = $1
                AND status = 'published'

            FOR UPDATE
        `, [articleId]);

        if (!articleResult.rows.length) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "Published article not found."
            });
        }

        await client.query(`
            INSERT INTO article_votes (
                article_id,
                user_id,
                is_helpful
            )

            VALUES ($1, $2, $3)

            ON CONFLICT (
                article_id,
                user_id
            )

            DO UPDATE SET
                is_helpful = EXCLUDED.is_helpful,
                updated_at = CURRENT_TIMESTAMP
        `, [
            articleId,
            actor.user_id,
            is_helpful
        ]);

        const feedback = await client.query(`
            SELECT

                COUNT(*) FILTER (
                    WHERE is_helpful = TRUE
                )::int AS helpful_count,

                COUNT(*) FILTER (
                    WHERE is_helpful = FALSE
                )::int AS unhelpful_count

            FROM article_votes

            WHERE article_id = $1
        `, [articleId]);

        await client.query("COMMIT");

        res.json({
            success: true,
            message: "Thank you for your feedback.",

            feedback: {
                ...feedback.rows[0],
                my_vote: is_helpful
            }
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
    getKnowledgeStats,
    getArticles,
    getArticleById,
    recordView,
    createArticle,
    updateArticle,
    voteArticle
};
