import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { connectedProjectsTable } from "./connectedProjects";
import { usersTable } from "./users";

/**
 * Stores RLS policies imported from a connected Supabase project.
 * All rows for a project are replaced atomically on each import/sync.
 */
export const policiesTable = pgTable("policies", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),

  // Ownership
  projectId: text("project_id")
    .notNull()
    .references(() => connectedProjectsTable.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),

  // Policy identity
  schema: text("schema").notNull().default("public"),
  tableName: text("table_name").notNull(),
  policyName: text("policy_name").notNull(),
  policyType: text("policy_type").notNull(), // 'PERMISSIVE' | 'RESTRICTIVE'
  command: text("command").notNull(),        // 'ALL' | 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE'
  role: text("role").notNull(),

  // Expressions
  expression: text("expression"),
  checkExpression: text("check_expression"),

  // Housekeeping
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Policy = typeof policiesTable.$inferSelect;
