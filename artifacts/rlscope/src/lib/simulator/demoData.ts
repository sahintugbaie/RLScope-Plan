/**
 * Demo mode data — realistic Supabase RLS policies for a SaaS app.
 * Used when no project is connected.
 */

import type { RlsPolicy, TableMeta } from "./types";

export const DEMO_TABLES: TableMeta[] = [
  {
    schemaName: "public",
    tableName: "documents",
    hasRls: true,
    rlsForced: false,
    policyCount: 5,
    samplePayload: {
      id: "doc_abc123",
      title: "Q4 Research Notes",
      user_id: "usr_a1b2c3d4",
      team_id: "team_xyz",
      is_public: false,
      status: "draft",
    },
  },
  {
    schemaName: "public",
    tableName: "profiles",
    hasRls: true,
    rlsForced: false,
    policyCount: 2,
    samplePayload: {
      id: "usr_a1b2c3d4",
      username: "alice",
      bio: "ML engineer",
      is_public: true,
    },
  },
  {
    schemaName: "public",
    tableName: "posts",
    hasRls: true,
    rlsForced: false,
    policyCount: 4,
    samplePayload: {
      id: "post_def456",
      author_id: "usr_a1b2c3d4",
      title: "Intro to PPO",
      is_published: true,
      is_public: true,
    },
  },
  {
    schemaName: "public",
    tableName: "team_members",
    hasRls: true,
    rlsForced: false,
    policyCount: 3,
    samplePayload: {
      id: "tm_ghi789",
      team_id: "team_xyz",
      user_id: "usr_a1b2c3d4",
      role: "member",
      invited_by: "usr_owner999",
    },
  },
  {
    schemaName: "public",
    tableName: "api_keys",
    hasRls: true,
    rlsForced: true,
    policyCount: 2,
    samplePayload: {
      id: "key_jkl012",
      user_id: "usr_a1b2c3d4",
      name: "Production Key",
      last_used_at: null,
      is_revoked: false,
    },
  },
  {
    schemaName: "public",
    tableName: "experiments",
    hasRls: true,
    rlsForced: false,
    policyCount: 5,
    samplePayload: {
      id: "exp_mno345",
      name: "PPO Cartpole Sweep v3",
      owner_id: "usr_a1b2c3d4",
      team_id: "team_xyz",
      is_public: false,
      status: "running",
    },
  },
];

export const DEMO_POLICIES: RlsPolicy[] = [
  // ── documents ─────────────────────────────────────────
  {
    id: "pol_doc_1",
    schemaName: "public",
    tableName: "documents",
    policyName: "documents_select_own",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "authenticated",
    usingExpression: "user_id = auth.uid()",
    checkExpression: null,
  },
  {
    id: "pol_doc_2",
    schemaName: "public",
    tableName: "documents",
    policyName: "documents_select_public",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "public",
    usingExpression: "is_public = true",
    checkExpression: null,
  },
  {
    id: "pol_doc_3",
    schemaName: "public",
    tableName: "documents",
    policyName: "documents_insert_authenticated",
    policyType: "PERMISSIVE",
    command: "INSERT",
    role: "authenticated",
    usingExpression: null,
    checkExpression: "user_id = auth.uid()",
  },
  {
    id: "pol_doc_4",
    schemaName: "public",
    tableName: "documents",
    policyName: "documents_update_own",
    policyType: "PERMISSIVE",
    command: "UPDATE",
    role: "authenticated",
    usingExpression: "user_id = auth.uid()",
    checkExpression: "user_id = auth.uid()",
  },
  {
    id: "pol_doc_5",
    schemaName: "public",
    tableName: "documents",
    policyName: "documents_delete_own",
    policyType: "PERMISSIVE",
    command: "DELETE",
    role: "authenticated",
    usingExpression: "user_id = auth.uid()",
    checkExpression: null,
  },

  // ── profiles ──────────────────────────────────────────
  {
    id: "pol_prof_1",
    schemaName: "public",
    tableName: "profiles",
    policyName: "profiles_select_all",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "public",
    usingExpression: "true",
    checkExpression: null,
  },
  {
    id: "pol_prof_2",
    schemaName: "public",
    tableName: "profiles",
    policyName: "profiles_update_own",
    policyType: "PERMISSIVE",
    command: "UPDATE",
    role: "authenticated",
    usingExpression: "id = auth.uid()",
    checkExpression: "id = auth.uid()",
  },

  // ── posts ─────────────────────────────────────────────
  {
    id: "pol_post_1",
    schemaName: "public",
    tableName: "posts",
    policyName: "posts_select_published",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "public",
    usingExpression: "is_published = true",
    checkExpression: null,
  },
  {
    id: "pol_post_2",
    schemaName: "public",
    tableName: "posts",
    policyName: "posts_select_own_drafts",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "authenticated",
    usingExpression: "author_id = auth.uid()",
    checkExpression: null,
  },
  {
    id: "pol_post_3",
    schemaName: "public",
    tableName: "posts",
    policyName: "posts_insert_own",
    policyType: "PERMISSIVE",
    command: "INSERT",
    role: "authenticated",
    usingExpression: null,
    checkExpression: "author_id = auth.uid()",
  },
  {
    id: "pol_post_4",
    schemaName: "public",
    tableName: "posts",
    policyName: "posts_delete_own",
    policyType: "PERMISSIVE",
    command: "DELETE",
    role: "authenticated",
    usingExpression: "author_id = auth.uid()",
    checkExpression: null,
  },

  // ── team_members ──────────────────────────────────────
  {
    id: "pol_tm_1",
    schemaName: "public",
    tableName: "team_members",
    policyName: "team_members_select_own",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "authenticated",
    usingExpression: "user_id = auth.uid()",
    checkExpression: null,
  },
  {
    id: "pol_tm_2",
    schemaName: "public",
    tableName: "team_members",
    policyName: "team_members_insert_admin",
    policyType: "PERMISSIVE",
    command: "INSERT",
    role: "authenticated",
    usingExpression: null,
    checkExpression: "auth.uid() IS NOT NULL",
  },
  {
    id: "pol_tm_3",
    schemaName: "public",
    tableName: "team_members",
    policyName: "team_members_restrict_delete",
    policyType: "RESTRICTIVE",
    command: "DELETE",
    role: "authenticated",
    usingExpression: "role = 'admin'",
    checkExpression: null,
  },

  // ── api_keys ──────────────────────────────────────────
  {
    id: "pol_key_1",
    schemaName: "public",
    tableName: "api_keys",
    policyName: "api_keys_select_own",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "authenticated",
    usingExpression: "user_id = auth.uid()",
    checkExpression: null,
  },
  {
    id: "pol_key_2",
    schemaName: "public",
    tableName: "api_keys",
    policyName: "api_keys_insert_own",
    policyType: "PERMISSIVE",
    command: "INSERT",
    role: "authenticated",
    usingExpression: null,
    checkExpression: "user_id = auth.uid()",
  },

  // ── experiments ───────────────────────────────────────
  {
    id: "pol_exp_1",
    schemaName: "public",
    tableName: "experiments",
    policyName: "experiments_select_own",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "authenticated",
    usingExpression: "owner_id = auth.uid()",
    checkExpression: null,
  },
  {
    id: "pol_exp_2",
    schemaName: "public",
    tableName: "experiments",
    policyName: "experiments_select_public",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "public",
    usingExpression: "is_public = true",
    checkExpression: null,
  },
  {
    id: "pol_exp_3",
    schemaName: "public",
    tableName: "experiments",
    policyName: "experiments_insert_own",
    policyType: "PERMISSIVE",
    command: "INSERT",
    role: "authenticated",
    usingExpression: null,
    checkExpression: "owner_id = auth.uid()",
  },
  {
    id: "pol_exp_4",
    schemaName: "public",
    tableName: "experiments",
    policyName: "experiments_update_own",
    policyType: "PERMISSIVE",
    command: "UPDATE",
    role: "authenticated",
    usingExpression: "owner_id = auth.uid()",
    checkExpression: "owner_id = auth.uid()",
  },
  {
    id: "pol_exp_5",
    schemaName: "public",
    tableName: "experiments",
    policyName: "experiments_restrict_status",
    policyType: "RESTRICTIVE",
    command: "UPDATE",
    role: "authenticated",
    usingExpression: "status = 'draft'",
    checkExpression: null,
  },
];

export function getDemoPoliciesForTable(tableName: string): RlsPolicy[] {
  return DEMO_POLICIES.filter((p) => p.tableName === tableName);
}

/**
 * Extra demo policies used only by the Risk Scanner page.
 * They demonstrate common security mistakes without affecting
 * the simulator's demo tables (they reference separate table names).
 */
export const SCANNER_DEMO_POLICIES: RlsPolicy[] = [
  // ── notifications (High: INSERT with no WITH CHECK) ──────
  {
    id: "scan_notif_1",
    schemaName: "public",
    tableName: "notifications",
    policyName: "notifications_insert_any_auth",
    policyType: "PERMISSIVE",
    command: "INSERT",
    role: "authenticated",
    usingExpression: null,
    checkExpression: null, // ← no WITH CHECK — any authenticated user can insert arbitrary rows
  },
  // ── user_settings (High: UPDATE with no USING and no WITH CHECK) ─
  {
    id: "scan_settings_1",
    schemaName: "public",
    tableName: "user_settings",
    policyName: "settings_update_all_auth",
    policyType: "PERMISSIVE",
    command: "UPDATE",
    role: "authenticated",
    usingExpression: null,      // ← no USING — can target any user's settings
    checkExpression: null,      // ← no WITH CHECK — can set any values
  },
  // ── contact_forms (Critical: anonymous INSERT) ───────────
  {
    id: "scan_contact_1",
    schemaName: "public",
    tableName: "contact_forms",
    policyName: "contact_forms_insert_anon",
    policyType: "PERMISSIVE",
    command: "INSERT",
    role: "anon",
    usingExpression: null,
    checkExpression: null, // anonymous users can insert any data
  },
  // ── audit_log (Critical: USING(true) for authenticated) ──
  {
    id: "scan_audit_1",
    schemaName: "public",
    tableName: "audit_log",
    policyName: "audit_log_select_all_auth",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "authenticated",
    usingExpression: "true", // every authenticated user can read every audit log row
    checkExpression: null,
  },
  // ── documents (Medium: duplicate of documents_select_own) ─
  {
    id: "scan_doc_dup_1",
    schemaName: "public",
    tableName: "documents",
    policyName: "documents_select_mine",
    policyType: "PERMISSIVE",
    command: "SELECT",
    role: "authenticated",
    usingExpression: "user_id = auth.uid()",
    checkExpression: null,
  },
];

export function getDemoTable(tableName: string): TableMeta | undefined {
  return DEMO_TABLES.find((t) => t.tableName === tableName);
}
