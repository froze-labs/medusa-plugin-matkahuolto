const { Client } = require("pg")

// Name of the throwaway database the integration tests run against.
const TEST_DB_NAME = "medusa-plugin-matkahuolto-integration"

async function withAdminClient(fn) {
  const client = new Client({
    host: process.env.DB_HOST ?? "localhost",
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USERNAME ?? "postgres",
    password: process.env.DB_PASSWORD ?? "",
    database: "postgres",
  })
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.end()
  }
}

async function recreateTestDatabase() {
  await withAdminClient(async (client) => {
    await client.query(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}" WITH (FORCE)`)
    await client.query(`CREATE DATABASE "${TEST_DB_NAME}"`)
  })
}

async function dropTestDatabase() {
  await withAdminClient((client) =>
    client.query(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}" WITH (FORCE)`)
  )
}

module.exports = { TEST_DB_NAME, recreateTestDatabase, dropTestDatabase }
