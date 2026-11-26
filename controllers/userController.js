
const pool = require("../config/db");

const roles = ["admin", "technician", "employee"];

const getUsers = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                u.user_id,
                u.full_name,
                u.email,
                u.role,
                u.department_id,
                u.is_active,
                u.created_at,
                d.department_name
            FROM users u
            LEFT JOIN departments d
                ON u.department_id = d.department_id
            ORDER BY u.created_at DESC, u.user_id DESC
        `);

        res.json({
            success: true,
            users: result.rows
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve users."
        });
    }
};

const getDepartments = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                department_id,
                department_name
            FROM departments
            ORDER BY department_name
        `);

        res.json({
            success: true,
            departments: result.rows
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve departments."
        });
    }
};

const updateUser = async (req, res) => {
    const userId = Number(req.params.id);

    const {
        role,
        department_id,
        is_active
    } = req.body || {};

    if (
        !Number.isInteger(userId) ||
        userId <= 0 ||
        userId > 2147483647
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid user ID."
        });
    }

    if (!roles.includes(role)) {
        return res.status(400).json({
            success: false,
            message: "Invalid user role."
        });
    }

    if (typeof is_active !== "boolean") {
        return res.status(400).json({
            success: false,
            message: "Invalid account status."
        });
    }

    if (
        department_id !== null &&
        (
            !Number.isInteger(department_id) ||
            department_id <= 0 ||
            department_id > 2147483647
        )
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid department."
        });
    }

    if (
        userId === req.user.user_id &&
        (role !== "admin" || !is_active)
    ) {
        return res.status(400).json({
            success: false,
            message: "You cannot demote or deactivate your own account."
        });
    }

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        await client.query(`
            SELECT pg_advisory_xact_lock(10010)
        `);

        const actorResult = await client.query(`
            SELECT role, is_active
            FROM users
            WHERE user_id = $1
            FOR UPDATE
        `, [req.user.user_id]);

        const actor = actorResult.rows[0];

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

        const existingResult = await client.query(`
            SELECT
                user_id,
                full_name,
                email,
                role,
                department_id,
                is_active
            FROM users
            WHERE user_id = $1
            FOR UPDATE
        `, [userId]);

        if (!existingResult.rows.length) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "User not found."
            });
        }

        const existingUser = existingResult.rows[0];

        if (
            existingUser.email ===
            "developer@helpdesk.example"
        ) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                success: false,
                message: "The retired development account cannot be modified."
            });
        }

        const result = await client.query(`
            UPDATE users
            SET
                role = $1,
                department_id = $2,
                is_active = $3
            WHERE user_id = $4
            RETURNING
                user_id,
                full_name,
                email,
                role,
                department_id,
                is_active
        `, [
            role,
            department_id,
            is_active,
            userId
        ]);

        const updatedUser = result.rows[0];

        await client.query(`
            INSERT INTO activity_logs (
                user_id,
                action,
                description
            )
            VALUES ($1, $2, $3)
        `, [
            req.user.user_id,
            "USER_UPDATED",
            JSON.stringify({
                target_user_id: userId,
                previous_role: existingUser.role,
                new_role: updatedUser.role,
                previous_department: existingUser.department_id,
                new_department: updatedUser.department_id,
                previous_status: existingUser.is_active,
                new_status: updatedUser.is_active
            })
        ]);

        if (
            !is_active ||
            role !== existingUser.role
        ) {
            await client.query(`
                DELETE FROM user_sessions
                WHERE sess->>'userId' = $1
            `, [String(userId)]);
        }

        await client.query("COMMIT");

        res.json({
            success: true,
            message: "User updated successfully.",
            user: updatedUser
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK")
                .catch(console.error);
        }

        console.error(error.message);

        if (error.code === "23503") {
            return res.status(400).json({
                success: false,
                message: "Selected department does not exist."
            });
        }

        res.status(500).json({
            success: false,
            message: "Unable to update user."
        });

    } finally {
        if (client) {
            client.release();
        }
    }
};

module.exports = {
    getUsers,
    getDepartments,
    updateUser
};
