const { Pool } = require("pg");
const dotenv = require("dotenv");

dotenv.config();

const requiredVariables = [
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "DB_USER",
    "DB_PASSWORD"
];

const missingVariables = requiredVariables.filter(
    variable => !process.env[variable]?.trim()
);

if (missingVariables.length) {
    throw new Error(
        `Missing database environment variables: ${
            missingVariables.join(", ")
        }`
    );
}

const databasePort = Number(
    process.env.DB_PORT
);

if (
    !Number.isInteger(databasePort) ||
    databasePort < 1 ||
    databasePort > 65535
) {
    throw new Error("Invalid database port.");
}

const isProduction =
    process.env.NODE_ENV === "production";

const useSSL =
    process.env.DB_SSL === "true";

if (isProduction && !useSSL) {
    throw new Error(
        "Database SSL must be enabled in production."
    );
}

const pool = new Pool({
    host: process.env.DB_HOST,

    port: databasePort,

    database: process.env.DB_NAME,

    user: process.env.DB_USER,

    password: process.env.DB_PASSWORD,

    max: 10,

    idleTimeoutMillis: 30000,

    connectionTimeoutMillis: 5000,

    application_name: "HelpDesk Pro",

    ssl: useSSL
        ? {
            rejectUnauthorized: true
        }
        : false
});

pool.on("error", error => {
    console.error({
        message: "Unexpected PostgreSQL connection error.",
        code: error.code || null
    });
});

module.exports = pool;