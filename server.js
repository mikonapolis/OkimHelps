const express = require("express");
const dotenv = require("dotenv");
const path = require("path");
const session = require("express-session");

dotenv.config();

const pool = require("./config/db");

const PgSession = require(
    "connect-pg-simple"
)(session);

const dashboardRoutes = require("./routes/dashboard");
const ticketRoutes = require("./routes/tickets");
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const departmentRoutes = require("./routes/departments");
const knowledgeRoutes = require("./routes/knowledge");
const slaRoutes = require("./routes/sla");
const reportRoutes = require("./routes/reports");

const {
    requireAuth,
    requireRole
} = require("./middleware/authMiddleware");

const {
    securityHeaders,
    apiLimiter,
    writeLimiter,
    exportLimiter,
    validateAPIRequest,
    permissionsPolicy
} = require("./middleware/securityMiddleware");

const app = express();

const PORT = process.env.PORT || 3000;

const publicPath = path.join(
    __dirname,
    "public"
);

const isProduction =
    process.env.NODE_ENV === "production";

if (
    !process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET.length < 32
) {
    throw new Error(
        "Configure a strong SESSION_SECRET in .env"
    );
}

app.disable("x-powered-by");

app.use(securityHeaders);

app.use(permissionsPolicy);

app.use("/api", apiLimiter);

app.use("/api", writeLimiter);

app.use(
    "/api/reports/export",
    exportLimiter
);

app.use(express.json({
    limit: "50kb",
    strict: true
}));

app.use(
    "/api",
    validateAPIRequest
);

app.use(session({
    store: new PgSession({
        pool,
        tableName: "user_sessions"
    }),

    name: "helpdesk.sid",

    secret: process.env.SESSION_SECRET,

    resave: false,

    saveUninitialized: false,

    cookie: {
        httpOnly: true,
        secure: isProduction,
        sameSite: "strict",
        maxAge: 8 * 60 * 60 * 1000,
        path: "/"
    }
}));

app.use(
    "/api/auth",
    authRoutes
);

app.use(
    "/api/dashboard",
    requireAuth,
    dashboardRoutes
);

app.use(
    "/api/tickets",
    requireAuth,
    ticketRoutes
);

app.use(
    "/api/users",
    requireAuth,
    userRoutes
);

app.use(
    "/api/departments",
    requireAuth,
    departmentRoutes
);

app.use(
    "/api/knowledge",
    requireAuth,
    knowledgeRoutes
);

app.use(
    "/api/sla",
    requireAuth,
    slaRoutes
);

app.use(
    "/api/reports",
    requireAuth,
    reportRoutes
);

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "HelpDesk Pro API is running!"
    });
});

app.get(
    "/api/db-test",
    requireAuth,
    requireRole("admin"),

    async (req, res) => {
        try {
            await pool.query("SELECT 1");

            res.json({
                success: true,
                message: "PostgreSQL connected successfully!"
            });

        } catch (error) {
            console.error(error.message);

            res.status(500).json({
                success: false,
                message: "Database connection failed."
            });
        }
    }
);

app.use("/api", (req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found."
    });
});

app.use(
    "/css",
    express.static(
        path.join(publicPath, "css"),
        {
            index: false,
            dotfiles: "deny"
        }
    )
);

app.use(
    "/js",
    express.static(
        path.join(publicPath, "js"),
        {
            index: false,
            dotfiles: "deny"
        }
    )
);

app.get(
    ["/login.html", "/register.html"],

    (req, res) => {
        res.set(
            "Cache-Control",
            "no-store"
        );

        res.sendFile(
            path.join(publicPath, "login.html")
        );
    }
);

async function requirePageAuth(req, res, next) {
    res.set(
        "Cache-Control",
        "no-store"
    );

    if (!req.session?.userId) {
        return res.redirect("/login.html");
    }

    try {
        const result = await pool.query(`
            SELECT
                user_id,
                role,
                is_active
            FROM users
            WHERE user_id = $1
                AND is_active = TRUE
        `, [
            req.session.userId
        ]);

        if (!result.rows.length) {
            return res.redirect("/login.html");
        }

        req.pageUser = result.rows[0];

        next();

    } catch (error) {
        next(error);
    }
}

function requireAdminPage(req, res, next) {
    if (req.pageUser?.role !== "admin") {
        return res.status(403).send(
            "You do not have permission to access this page."
        );
    }

    next();
}

function servePage(filename) {
    return (req, res) => {
        res.sendFile(
            path.join(publicPath, filename)
        );
    };
}

app.get(
    ["/", "/index.html"],
    requirePageAuth,
    servePage("index.html")
);

app.get(
    "/tickets.html",
    requirePageAuth,
    servePage("tickets.html")
);

app.get(
    "/users.html",
    requirePageAuth,
    requireAdminPage,
    servePage("users.html")
);

app.get(
    "/departments.html",
    requirePageAuth,
    requireAdminPage,
    servePage("departments.html")
);

app.get(
    "/archived.html",
    requirePageAuth,
    requireAdminPage,
    servePage("archived.html")
);

app.get(
    "/knowledge.html",
    requirePageAuth,
    servePage("knowledge.html")
);

app.get(
    "/sla.html",
    requirePageAuth,
    servePage("sla.html")
);

app.get(
    "/reports.html",
    requirePageAuth,
    requireAdminPage,
    servePage("reports.html")
);

app.use((req, res) => {
    res.status(404).send(
        "Page not found."
    );
});

app.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    console.error({
        name: error.name,
        code: error.code || null,
        type: error.type || null
    });

    const allowedStatuses = [
        400,
        403,
        404,
        413,
        415,
        429
    ];

    const status = allowedStatuses.includes(error.status)
        ? error.status
        : 500;

    const messages = {
        400: "Invalid request.",
        403: "Access denied.",
        404: "Resource not found.",
        413: "Request body is too large.",
        415: "Unsupported content type.",
        429: "Too many requests.",
        500: "An unexpected server error occurred."
    };

    res.set("Cache-Control", "no-store");

    res.status(status).json({
        success: false,
        message: messages[status]
    });
});

app.listen(
    PORT,
    "127.0.0.1",

    () => {
        console.log(
            `HelpDesk Pro is running on http://localhost:${PORT}`
        );

        console.log(
            "Security middleware enabled."
        );
    }
)