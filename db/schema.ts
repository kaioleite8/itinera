import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";

export const tripDocuments = sqliteTable("trip_documents", {
  id: integer("id").primaryKey(),
  revision: integer("revision").notNull(),
  data: text("data").notNull(),
  updatedAt: text("updated_at").notNull(),
  writeToken: text("write_token").notNull().default(""),
});

export const tripHistory = sqliteTable("trip_history", {
  revision: integer("revision").primaryKey(),
  data: text("data").notNull(),
  createdAt: text("created_at").notNull(),
  author: text("author").notNull(),
  summary: text("summary").notNull(),
});

export const tripSessions = sqliteTable('trip_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  expiresAt: integer('expires_at').notNull(),
  createdAt: integer('created_at').notNull(),
});
export const tripLoginAttempts = sqliteTable('trip_login_attempts', {
  key: text('key').primaryKey(),
  failures: integer('failures').notNull(),
  windowStart: integer('window_start').notNull(),
});
