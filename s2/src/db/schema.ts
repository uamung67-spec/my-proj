import {
  pgTable,
  serial,
  bigint,
  text,
  integer,
  boolean,
  timestamp,
  doublePrecision,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  role: text("role").notNull().default("reseller"), // 'super_admin' | 'reseller'
  passwordHash: text("password_hash").notNull(),
  totpSecret: text("totp_secret"), // legacy column; never returned by APIs
  totpSecretEnc: text("totp_secret_enc"), // AES-256-GCM encrypted base32 secret
  totpLastStep: integer("totp_last_step"), // replay protection
  recoveryCodesHash: text("recovery_codes_hash").notNull().default("[]"),
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  passwordChangedAt: timestamp("password_changed_at").defaultNow().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const bootstrapTokens = pgTable("bootstrap_tokens", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha256 hash of raw cookie token
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  ipAddress: text("ip_address").default("127.0.0.1"),
  userAgent: text("user_agent").default(""),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const brandingSettings = pgTable("branding_settings", {
  id: serial("id").primaryKey(),
  brandName: text("brand_name").notNull().default("هسته‌پنل"),
  brandTagline: text("brand_tagline")
    .notNull()
    .default("مدیریت یکپارچه مولتی‌لوکیشن و اجاره زیرفروشنده"),
  logoUrl: text("logo_url").default(""),
  logoGlyph: text("logo_glyph").notNull().default("shield"),
  primaryColor: text("primary_color").notNull().default("#6366F1"),
  secondaryColor: text("secondary_color").notNull().default("#06B6D4"),
  accentColor: text("accent_color").notNull().default("#10B981"),
  subDomain: text("sub_domain").notNull().default("sub.hastepanel.example"),
  subPageTitle: text("sub_page_title")
    .notNull()
    .default("پورتال اشتراک هوشمند هسته‌پنل"),
  subWelcomeText: text("sub_welcome_text")
    .notNull()
    .default(
      "لینک اشتراک اختصاصی شما آماده است. یکی از برنامه‌های کلاینت را انتخاب و کانفیگ را با یک کلیک وارد کنید."
    ),
  remarkPrefix: text("remark_prefix").notNull().default("HastePanel"),
  supportTelegram: text("support_telegram").notNull().default("@HasteSupport"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const securitySettings = pgTable("security_settings", {
  id: serial("id").primaryKey(),
  panelPort: integer("panel_port").notNull().default(28443),
  panelBasePath: text("panel_base_path").notNull().default("/core-sec-9x"),
  httpsEnabled: boolean("https_enabled").notNull().default(true),
  force2fa: boolean("force_2fa").notNull().default(true),
  ipAllowlistEnabled: boolean("ip_allowlist_enabled").notNull().default(true),
  allowedIps: text("allowed_ips")
    .notNull()
    .default("185.212.44.10/32\n94.183.120.0/24\n127.0.0.1/32"),
  dailyBackupEnabled: boolean("daily_backup_enabled").notNull().default(true),
  lastBackupAt: timestamp("last_backup_at"),
  firewallPorts: text("firewall_ports")
    .notNull()
    .default("443/tcp, 443/udp, 28443/tcp, 22/tcp (restricted)"),
  publicSignupDisabled: boolean("public_signup_disabled")
    .notNull()
    .default(true),
  vpsSpecsCpu: text("vps_specs_cpu").notNull().default("4 vCPU (AMD EPYC)"),
  vpsSpecsRam: text("vps_specs_ram").notNull().default("8 GB DDR4 / NVMe 80GB"),
  vpsLocation: text("vps_location").notNull().default("آلمان (فرانکفورت) — هتزنر"),
  resellerBrandMode: text("reseller_brand_mode")
    .notNull()
    .default("optional_per_reseller"), // 'central_only' | 'optional_per_reseller' | 'subdomain_enabled'
  adminTelegramId: text("admin_telegram_id").notNull().default(""),
  adminTelegramUsername: text("admin_telegram_username").notNull().default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const panelComparisons = pgTable("panel_comparisons", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  forkUrl: text("fork_url").notNull(),
  upstreamUrl: text("upstream_url").notNull(),
  upstreamAuthor: text("upstream_author").notNull(),
  architecture: text("architecture").notNull(),
  language: text("language").notNull(),
  licenseName: text("license_name").notNull(),
  licenseAllowsModify: boolean("license_allows_modify").notNull().default(false),
  licenseAllowsResell: boolean("license_allows_resell").notNull().default(false),
  stars: integer("stars").notNull().default(0),
  forks: integer("forks").notNull().default(0),
  openIssues: integer("open_issues").notNull().default(0),
  lastPushDate: text("last_push_date").notNull(),
  repoSizeKb: integer("repo_size_kb").notNull().default(0),
  realitySupported: boolean("reality_supported").notNull().default(false),
  realityNotes: text("reality_notes").notNull(),
  scoreRealitySpeed: integer("score_reality_speed").notNull().default(5),
  scoreMultiNode: integer("score_multi_node").notNull().default(5),
  scoreSecurity: integer("score_security").notNull().default(5),
  scoreApi: integer("score_api").notNull().default(5),
  scoreBranding: integer("score_branding").notNull().default(5),
  scoreLicense: integer("score_license").notNull().default(5),
  verdict: text("verdict").notNull().default("conditional"), // 'recommended' | 'conditional' | 'backup' | 'rejected'
  isSelected: boolean("is_selected").notNull().default(false),
  prosJson: text("pros_json").notNull().default("[]"),
  consJson: text("cons_json").notNull().default("[]"),
  auditSummary: text("audit_summary").notNull(),
  benchmarkMbps: integer("benchmark_mbps").notNull().default(0),
  benchmarkLatencyMs: integer("benchmark_latency_ms").notNull().default(0),
  benchmarkRamMb: integer("benchmark_ram_mb").notNull().default(0),
  testedOnReality: boolean("tested_on_reality").notNull().default(false),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const nodes = pgTable("nodes", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull().unique(),
  country: text("country").notNull(),
  countryCode: text("country_code").notNull(),
  flagEmoji: text("flag_emoji").notNull(),
  host: text("host").notNull(),
  port: integer("port").notNull().default(443),
  protocol: text("protocol").notNull().default("VLESS Reality"),
  sni: text("sni").notNull().default("www.cloudflare.com"),
  transportMode: text("transport_mode").notNull().default("reality"), // 'reality' | 'xhttp_tls'
  xhttpPath: text("xhttp_path").notNull().default("/"),
  realityPublicKey: text("reality_public_key").notNull().default(""),
  realityShortIds: text("reality_short_ids").notNull().default("[]"),
  realityFingerprint: text("reality_fingerprint").notNull().default("chrome"),
  xrayInboundTag: text("xray_inbound_tag").notNull().default("vless-reality-in"),
  xrayApiAddress: text("xray_api_address").notNull().default("127.0.0.1:10085"), // loopback only; never exposed to reseller
  xrayVersion: text("xray_version").notNull().default(""),
  agentTokenHash: text("agent_token_hash"), // sha256 of long-lived agent bearer token; never the raw token
  agentLastSeenAt: timestamp("agent_last_seen_at"),
  agentCoreEpoch: text("agent_core_epoch"),
  engineStatus: text("engine_status").notNull().default("unconfigured"), // 'unconfigured' | 'ready' | 'degraded' | 'offline'
  cleanIpRotationEnabled: boolean("clean_ip_rotation_enabled").notNull().default(false),
  rotationCursor: integer("rotation_cursor").notNull().default(0),
  status: text("status").notNull().default("offline"), // 'online' | 'degraded' | 'offline'
  cpuPercent: integer("cpu_percent").notNull().default(24),
  ramPercent: integer("ram_percent").notNull().default(38),
  bandwidthUsedGb: doublePrecision("bandwidth_used_gb").notNull().default(0),
  bandwidthCapGb: doublePrecision("bandwidth_cap_gb").notNull().default(20000),
  latencyMs: integer("latency_ms").notNull().default(62),
  activeUsers: integer("active_users").notNull().default(0),
  isDefault: boolean("is_default").notNull().default(false),
  lastCheckedAt: timestamp("last_checked_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const cleanIps = pgTable("clean_ips", {
  id: serial("id").primaryKey(),
  nodeId: integer("node_id").notNull().references(() => nodes.id, { onDelete: "cascade" }),
  address: text("address").notNull(),
  routeMode: text("route_mode").notNull().default("direct"), // 'direct' for REALITY; 'cdn' for TLS/XHTTP
  operatorCode: text("operator_code").notNull().default("GLOBAL"),
  status: text("status").notNull().default("pending"), // 'pending' | 'healthy' | 'failed' | 'disabled'
  latencyMs: integer("latency_ms"),
  selectionCount: integer("selection_count").notNull().default(0),
  lastCheckedAt: timestamp("last_checked_at"),
  lastSelectedAt: timestamp("last_selected_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  nodeAddressUnique: uniqueIndex("clean_ips_node_address_unique").on(table.nodeId, table.address),
  rotationLookup: index("clean_ips_rotation_lookup").on(table.nodeId, table.operatorCode, table.status, table.selectionCount),
}));

export const nodeEnrollTokens = pgTable("node_enroll_tokens", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  nodeId: integer("node_id")
    .notNull()
    .references(() => nodes.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdBy: integer("created_by").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const resellers = pgTable("resellers", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  tenantCode: text("tenant_code").notNull().unique(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  telegramHandle: text("telegram_handle").default(""),
  isAdminOwned: boolean("is_admin_owned").notNull().default(false),
  unlimitedQuota: boolean("unlimited_quota").notNull().default(false),
  totalQuotaGb: doublePrecision("total_quota_gb").notNull().default(1000),
  reservedQuotaGb: doublePrecision("reserved_quota_gb").notNull().default(0),
  usedTrafficGb: doublePrecision("used_traffic_gb").notNull().default(0), // finalized consumed traffic from settled/terminated configs
  lockedCreditGb: doublePrecision("locked_credit_gb").notNull().default(0), // Rule 6: refunds received while expired
  expiresAt: timestamp("expires_at").notNull(),
  status: text("status").notNull().default("active"), // 'active' | 'expired' | 'suspended'
  warningThresholdPercent: integer("warning_threshold_percent")
    .notNull()
    .default(80),
  warningDaysLeft: integer("warning_days_left").notNull().default(5),
  customSubdomain: text("custom_subdomain").default(""),
  customBrandName: text("custom_brand_name").default(""),
  customPrimaryColor: text("custom_primary_color").default(""),
  customLogoUrl: text("custom_logo_url").default(""),
  customRemarkPrefix: text("custom_remark_prefix").default(""),
  customWelcomeText: text("custom_welcome_text").default(""),
  notes: text("notes").default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const clientConfigs = pgTable("client_configs", {
  id: serial("id").primaryKey(),
  resellerId: integer("reseller_id")
    .notNull()
    .references(() => resellers.id, { onDelete: "cascade" }),
  nodeId: integer("node_id").references(() => nodes.id, {
    onDelete: "set null",
  }),
  allLocations: boolean("all_locations").notNull().default(false),
  clientName: text("client_name").notNull(),
  remark: text("remark").notNull(),
  customRemark: text("custom_remark").notNull().default(""),
  managedLifecycle: boolean("managed_lifecycle").notNull().default(false),
  transportPreference: text("transport_preference"),
  uuid: text("uuid").notNull().unique(),
  subToken: text("sub_token").notNull().unique(),
  protocol: text("protocol").notNull().default("VLESS Reality"),
  allocatedGb: doublePrecision("allocated_gb").notNull(),
  usedGb: doublePrecision("used_gb").notNull().default(0),
  priceToman: integer("price_toman").notNull().default(180000),
  durationDays: integer("duration_days").notNull().default(30),
  engineProvisionStatus: text("engine_provision_status").notNull().default("pending"), // 'pending' | 'provisioned' | 'failed' | 'revoked'
  xrayEmail: text("xray_email").notNull().default(""),
  engineProvisionedAt: timestamp("engine_provisioned_at"),
  engineProvisionError: text("engine_provision_error").notNull().default(""),
  xrayLastUplinkBytes: doublePrecision("xray_last_uplink_bytes").notNull().default(0),
  xrayLastDownlinkBytes: doublePrecision("xray_last_downlink_bytes").notNull().default(0),
  xrayAccumulatedBytes: doublePrecision("xray_accumulated_bytes").notNull().default(0),
  firstConnectedAt: timestamp("first_connected_at"),
  startsAt: timestamp("starts_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  status: text("status").notNull().default("active"), // active | revoking | expired_settled | terminated
  revocationRequestedAt: timestamp("revocation_requested_at"),
  revocationMode: text("revocation_mode"),
  revocationActorName: text("revocation_actor_name"),
  refundLocked: boolean("refund_locked").notNull().default(false),
  terminatedAt: timestamp("terminated_at"),
  settledAt: timestamp("settled_at"),
  refundedGb: doublePrecision("refunded_gb").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const configNodeAssignments = pgTable("config_node_assignments", {
  id: serial("id").primaryKey(),
  configId: integer("config_id").notNull().references(() => clientConfigs.id, { onDelete: "cascade" }),
  nodeId: integer("node_id").notNull().references(() => nodes.id, { onDelete: "restrict" }),
  xrayEmail: text("xray_email").notNull(),
  provisionStatus: text("provision_status").notNull().default("pending"), // pending | provisioning | provisioned | failed | removal_pending | removed
  // Existing assignments may already have reached an Agent. New rows explicitly start false.
  mayBeInstalled: boolean("may_be_installed").notNull().default(true),
  commandId: text("command_id"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at"),
  verifiedEpoch: text("verified_epoch"),
  counterEpoch: text("counter_epoch"),
  lastUplinkBytes: bigint("last_uplink_bytes", { mode: "number" }).notNull().default(0),
  lastDownlinkBytes: bigint("last_downlink_bytes", { mode: "number" }).notNull().default(0),
  provisionedAt: timestamp("provisioned_at"),
  lastError: text("last_error").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  configNodeUnique: uniqueIndex("config_node_assignment_unique").on(table.configId, table.nodeId),
  nodeProvisionLookup: index("config_node_provision_lookup").on(table.nodeId, table.provisionStatus),
  dispatchLookup: index("config_node_dispatch_lookup").on(table.nodeId, table.nextAttemptAt),
}));

// Each successfully committed mutation owns one stable response reference.
export const configOperationRequests = pgTable("config_operation_requests", {
  id: serial("id").primaryKey(),
  actorUserId: integer("actor_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  requestId: text("request_id").notNull(),
  fingerprint: text("fingerprint").notNull(),
  configId: integer("config_id").references(() => clientConfigs.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("config_operation_request_unique").on(table.actorUserId, table.action, table.requestId),
]);

// Intentionally no credential, hash, or token in this security history.
export const securityAuditEvents = pgTable("security_audit_events", {
  id: serial("id").primaryKey(),
  actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  affectedUserId: integer("affected_user_id").references(() => users.id, { onDelete: "set null" }),
  resellerId: integer("reseller_id").references(() => resellers.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const quotaTransactions = pgTable("quota_transactions", {
  id: serial("id").primaryKey(),
  resellerId: integer("reseller_id")
    .notNull()
    .references(() => resellers.id, { onDelete: "cascade" }),
  configId: integer("config_id").references(() => clientConfigs.id, {
    onDelete: "set null",
  }),
  type: text("type").notNull(), // 'rental_grant' | 'config_reserve' | 'config_terminate_refund' | 'config_expiry_refund' | 'locked_refund' | 'unlock_on_renewal' | 'rental_renewal' | 'manual_adjust'
  amountGb: doublePrecision("amount_gb").notNull(),
  isLocked: boolean("is_locked").notNull().default(false),
  balanceAfterAvailableGb: doublePrecision("balance_after_available_gb")
    .notNull()
    .default(0),
  lockedAfterGb: doublePrecision("locked_after_gb").notNull().default(0),
  description: text("description").notNull(),
  actorName: text("actor_name").notNull().default("ادمین ارشد"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const securityChecklistItems = pgTable("security_checklist_items", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  severity: text("severity").notNull().default("high"), // 'critical' | 'high' | 'medium'
  status: text("status").notNull().default("pending"), // 'passed' | 'warning' | 'pending'
  checkedAt: timestamp("checked_at"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  resellerId: integer("reseller_id").references(() => resellers.id, {
    onDelete: "cascade",
  }),
  targetRole: text("target_role").notNull().default("all"), // 'all' | 'super_admin' | 'reseller'
  severity: text("severity").notNull().default("info"), // 'info' | 'warning' | 'critical' | 'success'
  title: text("title").notNull(),
  message: text("message").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const updateRecords = pgTable("update_records", {
  id: serial("id").primaryKey(),
  version: text("version").notNull(),
  upstreamTag: text("upstream_tag").notNull(),
  channel: text("channel").notNull().default("production"), // 'staging' | 'production'
  backupFile: text("backup_file").notNull(),
  backupSizeMb: doublePrecision("backup_size_mb").notNull().default(0),
  migrationsApplied: integer("migrations_applied").notNull().default(0),
  status: text("status").notNull().default("completed"), // 'completed' | 'staging_tested' | 'rollback_ready'
  notes: text("notes").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const roadmapItems = pgTable("roadmap_items", {
  id: serial("id").primaryKey(),
  stepNumber: integer("step_number").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  status: text("status").notNull().default("todo"), // 'done' | 'in_progress' | 'todo'
  owner: text("owner").notNull().default("تیم زیرساخت"),
  notes: text("notes").default(""),
});
