const pool = require("../config/db");

async function testDatabase() {
    try {
        const connection = await pool.query(`
            SELECT
                current_database() AS database,
                current_user AS database_user,
                version() AS version
        `);

        console.log("Database connection successful");

        console.table(connection.rows);

        const categories = await pool.query(`
            SELECT COUNT(*)::INTEGER AS total
            FROM public.categories
        `);

        const departments = await pool.query(`
            SELECT COUNT(*)::INTEGER AS total
            FROM public.departments
        `);

        const policies = await pool.query(`
            SELECT COUNT(*)::INTEGER AS total
            FROM public.sla_policies
        `);

        console.table([
            {
                module: "Categories",
                records: categories.rows[0].total
            },
            {
                module: "Departments",
                records: departments.rows[0].total
            },
            {
                module: "SLA Policies",
                records: policies.rows[0].total
            }
        ]);

    } catch (error) {
        console.error(
            "Database connection failed:",
            error.message
        );

        process.exitCode = 1;

    } finally {
        await pool.end();
    }
}

testDatabase();