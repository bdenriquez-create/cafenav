import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config();

const { Pool } = pg;
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        const res = await pool.query('SELECT * FROM cafes');
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (e) {
        console.error('Query error:', e);
    } finally {
        await pool.end();
    }
}

run();