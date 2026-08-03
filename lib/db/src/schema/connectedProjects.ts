import { pgTable, text, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const connectedProjectsTable = pgTable("connected_projects", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  supabaseUrl: text("supabase_url").notNull(),
  // Anon key: stored encrypted — safe for client-side queries
  anonKeyEncrypted: text("anon_key_encrypted").notNull(),
  // Service role key: stored encrypted — never exposed to frontend
  serviceRoleKeyEncrypted: text("service_role_key_encrypted"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
});

export const insertConnectedProjectSchema = createInsertSchema(connectedProjectsTable).omit({
  createdAt: true,
  updatedAt: true,
  lastSyncedAt: true,
});
export type InsertConnectedProject = z.infer<typeof insertConnectedProjectSchema>;
export type ConnectedProject = typeof connectedProjectsTable.$inferSelect;
