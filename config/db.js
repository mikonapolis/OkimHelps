require("dotenv").config();

const { Pool } = require("pg");
const fs = require("fs");
const path = require("path");

const requiredVariables = [
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "DB_USER",
    "DB_PASSWORD"
];

for (const variable of requiredVariables) {
    if (!process.env[variable]) {
        throw new Error(
            `Missing environment variable: ${variable}`
        );
    }
}

const databasePort = Number(process.env.DB_PORT);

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
        "SSL is required in production."
    );
}

let sslConfiguration = false;

if (useSSL) {
    const certificatePath = path.resolve(
        __dirname,
        "..",
        process.env.DB_SSL_CA_PATH ||
            "certs/supabase-ca.crt"
    );

    sslConfiguration = {
        rejectUnauthorized: true,
        ca: fs.readFileSync(
            certificatePath,
            "utf8"
        )
    };
}

const pool = new Pool({
    host: process.env.DB_HOST,
    port: databasePort,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: sslConfiguration,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    application_name: "OkimHelps"
});

pool.on("error", error => {
    console.error(
        "Unexpected database connection error:",
        error.message
    );
});

module.exports = pool;