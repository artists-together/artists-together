import Database from "better-sqlite3"
import { drizzle } from "drizzle-orm/better-sqlite3"
import * as schema from "./schema.ts"

const databasePath = process.env.DATABASE_PATH ?? "local.db"

const client = new Database(databasePath)

client.pragma("journal_mode = WAL")

export const database = drizzle({
  casing: "snake_case",
  client,
  schema,
})
