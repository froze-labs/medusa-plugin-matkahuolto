const { dropTestDatabase } = require("./database")

module.exports = async () => {
  if (process.env.TEST_TYPE !== "integration") return
  await dropTestDatabase()
}
