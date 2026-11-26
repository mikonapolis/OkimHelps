
const pool = require("../config/db");

const requireAuth = async (req, res, next) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({
                success: false,
                message: "Please sign in first."
            });
        }

        const result = await pool.query(`
            SELECT
                u.user_id,
                u.full_name,
                u.email,
                u.role,
                u.department_id,
                d.department_name
            FROM users u
            LEFT JOIN departments d
                ON u.department_id = d.department_id
            WHERE u.user_id = $1
                AND u.is_active = TRUE
        `, [req.session.userId]);

        if (!result.rows.length) {
            return res.status(401).json({
                success: false,
                message: "Your account is unavailable."
            });
        }

        req.user = result.rows[0];

        next();
    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Authentication failed."
        });
    }
};

const requireRole = (...roles) => {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission."
            });
        }

        next();
    };
};

module.exports = {
    requireAuth,
    requireRole
};
