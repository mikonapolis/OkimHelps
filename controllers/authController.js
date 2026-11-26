
const bcrypt = require("bcrypt");
const pool = require("../config/db");

function validEmail(email) {
    return (
        typeof email === "string" &&
        email.length <= 150 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    );
}

const register = async (req, res) => {
    const {
        full_name,
        email,
        password
    } = req.body || {};

    if (
        typeof full_name !== "string" ||
        !full_name.trim() ||
        full_name.trim().length > 150
    ) {
        return res.status(400).json({
            success: false,
            message: "Enter a valid full name."
        });
    }

    if (!validEmail(email)) {
        return res.status(400).json({
            success: false,
            message: "Enter a valid email address."
        });
    }

    if (
        typeof password !== "string" ||
        password.length < 12 ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        return res.status(400).json({
            success: false,
            message: "Use a password with at least 12 characters and no more than 72 bytes."
        });
    }

    try {
        const passwordHash = await bcrypt.hash(
            password,
            12
        );

        await pool.query(`
            INSERT INTO users (
                full_name,
                email,
                password_hash,
                role
            )
            VALUES ($1, $2, $3, 'employee')
        `, [
            full_name.trim(),
            email.trim().toLowerCase(),
            passwordHash
        ]);

        res.status(201).json({
            success: true,
            message: "Account created successfully. You can now sign in."
        });

    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "Unable to register with this email address."
            });
        }

        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to create account."
        });
    }
};

const login = async (req, res) => {
    const {
        email,
        password
    } = req.body || {};

    if (
        !validEmail(email) ||
        typeof password !== "string" ||
        !password ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        return res.status(400).json({
            success: false,
            message: "Enter a valid email and password."
        });
    }

    try {
        const result = await pool.query(`
            SELECT
                user_id,
                full_name,
                email,
                password_hash,
                role
            FROM users
            WHERE LOWER(email) = $1
                AND is_active = TRUE
        `, [email.trim().toLowerCase()]);

        const user = result.rows[0];

        const validHash = user &&
            /^\$2[aby]\$\d{2}\$/.test(
                user.password_hash
            );

        const validPassword = validHash
            ? await bcrypt.compare(
                password,
                user.password_hash
            )
            : false;

        if (!validPassword) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        await new Promise((resolve, reject) => {
            req.session.regenerate(error => {
                error ? reject(error) : resolve();
            });
        });

        req.session.userId = user.user_id;

        await new Promise((resolve, reject) => {
            req.session.save(error => {
                error ? reject(error) : resolve();
            });
        });

        res.json({
            success: true,
            message: "Signed in successfully.",
            user: {
                user_id: user.user_id,
                full_name: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Unable to sign in."
        });
    }
};

const logout = (req, res) => {
    req.session.destroy(error => {
        if (error) {
            console.error(error.message);

            return res.status(500).json({
                success: false,
                message: "Unable to sign out."
            });
        }

        res.clearCookie("helpdesk.sid", {
            path: "/",
            httpOnly: true,
            sameSite: "strict",
            secure: process.env.NODE_ENV === "production"
        });

        res.json({
            success: true,
            message: "Signed out successfully."
        });
    });
};

const getCurrentUser = (req, res) => {
    res.json({
        success: true,
        user: req.user
    });
};

module.exports = {
    register,
    login,
    logout,
    getCurrentUser
};
