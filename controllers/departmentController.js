
const pool = require("../config/db");

function validateName(name) {
    return (
        typeof name === "string" &&
        name.trim().length > 0 &&
        name.trim().length <= 100
    );
}

function validateId(id) {
    return (
        Number.isInteger(id) &&
        id > 0 &&
        id <= 2147483647
    );
}

function handleError(res, error) {
    console.error(error.message);

    if (error.code === "23505") {
        return res.status(409).json({
            success: false,
            message: "A department with this name already exists."
        });
    }

    return res.status(500).json({
        success: false,
        message: "An unexpected server error occurred."
    });
}

async function logActivity(
    client,
    userId,
    action,
    description
) {
    await client.query(`
        INSERT INTO activity_logs (
            user_id,
            action,
            description
        )
        VALUES ($1, $2, $3)
    `, [
        userId,
        action,
        JSON.stringify(description)
    ]);
}

const getDepartments = async (req, res) => {
    try {
        const [departments, stats] = await Promise.all([
            pool.query(`
                WITH user_counts AS (
                    SELECT
                        department_id,
                        COUNT(*)::int AS total_users,
                        COUNT(*) FILTER (
                            WHERE is_active = TRUE
                        )::int AS active_users
                    FROM users
                    GROUP BY department_id
                ),

                ticket_counts AS (
                    SELECT
                        u.department_id,
                        COUNT(*)::int AS total_tickets,
                        COUNT(*) FILTER (
                            WHERE t.status NOT IN (
                                'resolved',
                                'closed'
                            )
                        )::int AS unresolved_tickets
                    FROM tickets t
                    JOIN users u
                        ON t.created_by = u.user_id
                    GROUP BY u.department_id
                )

                SELECT
                    d.department_id,
                    d.department_name,
                    d.created_at,

                    COALESCE(
                        uc.total_users, 0
                    ) AS total_users,

                    COALESCE(
                        uc.active_users, 0
                    ) AS active_users,

                    COALESCE(
                        tc.total_tickets, 0
                    ) AS total_tickets,

                    COALESCE(
                        tc.unresolved_tickets, 0
                    ) AS unresolved_tickets

                FROM departments d

                LEFT JOIN user_counts uc
                    ON d.department_id = uc.department_id

                LEFT JOIN ticket_counts tc
                    ON d.department_id = tc.department_id

                ORDER BY d.department_name ASC
            `),

            pool.query(`
                SELECT
                    (
                        SELECT COUNT(*)::int
                        FROM departments
                    ) AS total_departments,

                    COUNT(*) FILTER (
                        WHERE department_id IS NOT NULL
                    )::int AS assigned_users,

                    COUNT(*) FILTER (
                        WHERE department_id IS NULL
                    )::int AS unassigned_users

                FROM users
            `)
        ]);

        res.json({
            success: true,
            departments: departments.rows,
            stats: stats.rows[0]
        });

    } catch (error) {
        handleError(res, error);
    }
};

const createDepartment = async (req, res) => {
    const { department_name } = req.body || {};

    if (!validateName(department_name)) {
        return res.status(400).json({
            success: false,
            message: "Enter a department name of up to 100 characters."
        });
    }

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        const result = await client.query(`
            INSERT INTO departments (
                department_name
            )
            VALUES ($1)
            RETURNING *
        `, [
            department_name.trim()
        ]);

        const department = result.rows[0];

        await logActivity(
            client,
            req.user.user_id,
            "DEPARTMENT_CREATED",
            {
                department_id: department.department_id,
                department_name: department.department_name
            }
        );

        await client.query("COMMIT");

        res.status(201).json({
            success: true,
            message: "Department created successfully.",
            department
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK")
                .catch(console.error);
        }

        handleError(res, error);

    } finally {
        if (client) {
            client.release();
        }
    }
};

const updateDepartment = async (req, res) => {
    const id = Number(req.params.id);

    const { department_name } = req.body || {};

    if (!validateId(id)) {
        return res.status(400).json({
            success: false,
            message: "Invalid department ID."
        });
    }

    if (!validateName(department_name)) {
        return res.status(400).json({
            success: false,
            message: "Enter a valid department name."
        });
    }

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        const existing = await client.query(`
            SELECT *
            FROM departments
            WHERE department_id = $1
            FOR UPDATE
        `, [id]);

        if (!existing.rows.length) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "Department not found."
            });
        }

        const result = await client.query(`
            UPDATE departments
            SET department_name = $1
            WHERE department_id = $2
            RETURNING *
        `, [
            department_name.trim(),
            id
        ]);

        await logActivity(
            client,
            req.user.user_id,
            "DEPARTMENT_UPDATED",
            {
                department_id: id,
                previous_name:
                    existing.rows[0].department_name,
                new_name:
                    result.rows[0].department_name
            }
        );

        await client.query("COMMIT");

        res.json({
            success: true,
            message: "Department updated successfully.",
            department: result.rows[0]
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK")
                .catch(console.error);
        }

        handleError(res, error);

    } finally {
        if (client) {
            client.release();
        }
    }
};

const deleteDepartment = async (req, res) => {
    const id = Number(req.params.id);

    if (!validateId(id)) {
        return res.status(400).json({
            success: false,
            message: "Invalid department ID."
        });
    }

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        const department = await client.query(`
            SELECT *
            FROM departments
            WHERE department_id = $1
            FOR UPDATE
        `, [id]);

        if (!department.rows.length) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "Department not found."
            });
        }

        const assignedUsers = await client.query(`
            SELECT COUNT(*)::int AS total
            FROM users
            WHERE department_id = $1
        `, [id]);

        if (assignedUsers.rows[0].total > 0) {
            await client.query("ROLLBACK");

            return res.status(409).json({
                success: false,
                message: "Reassign all users before deleting this department."
            });
        }

        await client.query(`
            DELETE FROM departments
            WHERE department_id = $1
        `, [id]);

        await logActivity(
            client,
            req.user.user_id,
            "DEPARTMENT_DELETED",
            {
                department_id: id,
                department_name:
                    department.rows[0].department_name
            }
        );

        await client.query("COMMIT");

        res.json({
            success: true,
            message: "Department deleted successfully."
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK")
                .catch(console.error);
        }

        handleError(res, error);

    } finally {
        if (client) {
            client.release();
        }
    }
};

module.exports = {
    getDepartments,
    createDepartment,
    updateDepartment,
    deleteDepartment
};
