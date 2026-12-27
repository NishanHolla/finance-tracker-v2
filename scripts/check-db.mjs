import "dotenv/config";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString || /YOUR_DATABASE_PASSWORD|PROJECT_REF|POOLER_HOST|:PASSWORD@/.test(connectionString)) {
  console.error("Set DATABASE_URL in the root .env file, replacing the example placeholders locally.");
  process.exit(1);
}
const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000 });
try {
  await client.connect();
  await client.query("SELECT 1");
  console.log("Root .env loaded; PostgreSQL connection verified.");
} catch (error) {
  // Never print connection strings or passwords.
  console.error(`Database connection failed (${error.code ?? "connection error"}). Check the host, username, password, SSL settings, and network.`);
  process.exitCode = 1;
} finally {
  await client.end();
}
