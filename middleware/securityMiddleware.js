const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

const isProduction =
    process.env.NODE_ENV === "production";

const securityHeaders = helmet({
    contentSecurityPolicy: {
        useDefaults: true,

        directives: {
            defaultSrc: ["'self'"],

            scriptSrc: [
                "'self'",
                "https://cdn.jsdelivr.net"
            ],

            scriptSrcAttr: ["'none'"],

            styleSrc: [
                "'self'",
                "'unsafe-inline'",
                "https://cdnjs.cloudflare.com",
                "https://fonts.googleapis.com"
            ],

            fontSrc: [
                "'self'",
                "https://cdnjs.cloudflare.com",
                "https://fonts.gstatic.com"
            ],

            imgSrc: [
                "'self'",
                "data:",
                "blob:"
            ],

            connectSrc: ["'self'"],

            objectSrc: ["'none'"],

            frameSrc: ["'none'"],

            frameAncestors: ["'none'"],

            baseUri: ["'self'"],

            formAction: ["'self'"],

            upgradeInsecureRequests:
                isProduction ? [] : null
        }
    },

    strictTransportSecurity: isProduction
        ? {
            maxAge: 31536000,
            includeSubDomains: false,
            preload: false
        }
        : false,

    referrerPolicy: {
        policy: "no-referrer"
    },

    crossOriginResourcePolicy: {
        policy: "same-origin"
    },

    crossOriginEmbedderPolicy: false,

    xFrameOptions: {
        action: "deny"
    }
});

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    limit: 600,

    standardHeaders: "draft-7",

    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many requests. Please try again later."
    }
});

const writeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    limit: 150,

    standardHeaders: "draft-7",

    legacyHeaders: false,

    skip: req =>
        !["POST", "PUT", "PATCH", "DELETE"]
            .includes(req.method),

    message: {
        success: false,
        message: "Too many modification requests. Please try again later."
    }
});

const exportLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    limit: 20,

    standardHeaders: "draft-7",

    legacyHeaders: false,

    message: {
        success: false,
        message: "Report export limit reached. Please try again later."
    }
});

function getAllowedOrigins() {
    const allowedOrigins = new Set();

    const port = process.env.PORT || 3000;

    if (!isProduction) {
        allowedOrigins.add(
            `http://localhost:${port}`
        );

        allowedOrigins.add(
            `http://127.0.0.1:${port}`
        );
    }

    if (process.env.APP_ORIGIN) {
        allowedOrigins.add(
            process.env.APP_ORIGIN
        );
    }

    return allowedOrigins;
}

function validateAPIRequest(req, res, next) {
    res.set(
        "Cache-Control",
        "no-store"
    );

    const allowedOrigins =
        getAllowedOrigins();

    const modificationMethods = [
        "POST",
        "PUT",
        "PATCH",
        "DELETE"
    ];

    const isModification =
        modificationMethods.includes(
            req.method
        );

    const isExport =
        /^\/reports\/export(?:\/|$)/i.test(
            req.path
        );

    const origin =
        req.get("origin");

    const fetchSite =
        req.get("sec-fetch-site");

    if (isModification || isExport) {
        if (
            fetchSite === "cross-site" ||
            fetchSite === "same-site"
        ) {
            return res.status(403).json({
                success: false,
                message: "Cross-origin requests are not allowed."
            });
        }

        if (
            origin &&
            !allowedOrigins.has(origin)
        ) {
            return res.status(403).json({
                success: false,
                message: "Request origin is not allowed."
            });
        }

        if (
            isProduction &&
            isModification &&
            !origin &&
            fetchSite !== "same-origin"
        ) {
            return res.status(403).json({
                success: false,
                message: "Unable to verify request origin."
            });
        }
    }

    const requiresJSON = [
        "POST",
        "PUT",
        "PATCH"
    ].includes(req.method);

    if (
        requiresJSON &&
        !req.is("application/json")
    ) {
        return res.status(415).json({
            success: false,
            message: "JSON content type is required."
        });
    }

    if (
        requiresJSON &&
        (
            !req.body ||
            typeof req.body !== "object" ||
            Array.isArray(req.body)
        )
    ) {
        return res.status(400).json({
            success: false,
            message: "A valid JSON object is required."
        });
    }

    next();
}

function permissionsPolicy(req, res, next) {
    res.setHeader(
        "Permissions-Policy",
        [
            "camera=()",
            "microphone=()",
            "geolocation=()",
            "payment=()",
            "usb=()"
        ].join(", ")
    );

    next();
}

module.exports = {
    securityHeaders,
    apiLimiter,
    writeLimiter,
    exportLimiter,
    validateAPIRequest,
    permissionsPolicy
};