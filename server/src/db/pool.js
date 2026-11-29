import mysql from 'mysql2/promise';

export function createPool(config) {
  const pool = mysql.createPool({
    uri: config.databaseUrl,
    connectionLimit: config.dbConnections,
    // A bounded queue: past this the request gets 503 instead of piling up in memory.
    queueLimit: 200,
    waitForConnections: true,
    timezone: 'Z',
    charset: 'utf8mb4',
  });
  // All times are stored in UTC, also those the database fills in itself,
  // whatever time zone the database server is set to.
  pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+00:00'");
  });
  return pool;
}
