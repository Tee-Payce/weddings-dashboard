import crypto from "crypto";
import type {
  HealthStatus,
  InvitationRow,
  InviteSource,
  InviteStatus,
  MessageType,
  ProfileRow,
  SiteBudgetRow,
  SiteRow,
} from "@/lib/db";
import type { RemoteRsvp } from "@/lib/site-connector";
import {
  DEFAULT_INVITATION_TEMPLATE,
  DEFAULT_REMINDER_TEMPLATE,
} from "@/lib/whatsapp";
import { MOCK_USER_IDS } from "@/lib/mock/config";

export interface MockSiteMemberRow {
  id: string;
  site_id: string;
  user_id: string;
  member_role: "owner" | "planner" | "viewer";
  can_edit_config: boolean;
  invited_by: string | null;
  created_at: string;
}

export interface MockHealthCheckRow {
  id: string;
  site_id: string;
  check_source: "manual" | "cron";
  site_status: HealthStatus;
  site_http_code: number | null;
  site_latency_ms: number | null;
  db_status: HealthStatus;
  db_http_code: number | null;
  db_latency_ms: number | null;
  error_message: string | null;
  checked_at: string;
}

export interface MockRsvpSnapshotRow {
  id: string;
  site_id: string;
  remote_rsvp_id: string;
  invitation_id: string | null;
  match_method: "invite_code" | "phone" | "email" | "manual" | null;
  full_name: string;
  attendance: "accept" | "decline";
  partner_name: string | null;
  contact: string;
  contact_phone_e164: string | null;
  contact_email: string | null;
  dietary: string | null;
  song: string | null;
  submitted_at: string;
  synced_at: string;
}

export interface MockMessageTemplateRow {
  id: string;
  site_id: string;
  type: MessageType;
  name: string;
  body: string;
  is_default: boolean;
  created_at: string;
}

export interface MockWhatsAppMessageRow {
  id: string;
  site_id: string;
  invitation_id: string;
  message_type: MessageType;
  dispatch_mode: "deep_link" | "cloud_api";
  delivery_status: "queued" | "sent" | "failed";
  recipient_phone: string;
  message_body: string;
  sent_by: string | null;
  created_at: string;
}

export interface MockAuditLogRow {
  id: string;
  site_id: string | null;
  actor_id: string | null;
  action: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface MockStore {
  profiles: ProfileRow[];
  sites: SiteRow[];
  siteMembers: MockSiteMemberRow[];
  healthChecks: MockHealthCheckRow[];
  invitations: InvitationRow[];
  rsvpSnapshots: MockRsvpSnapshotRow[];
  budgets: SiteBudgetRow[];
  templates: MockMessageTemplateRow[];
  whatsappMessages: MockWhatsAppMessageRow[];
  auditLogs: MockAuditLogRow[];
  remoteRsvpsBySite: Record<string, RemoteRsvp[]>;
}

const SITE_ANESU_ID = "10000000-0000-4000-8000-000000000001";
const SITE_TARIRO_ID = "10000000-0000-4000-8000-000000000002";

function daysAgoIso(days: number, hourOffset = 0): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(d.getUTCHours() - hourOffset);
  return d.toISOString();
}

function daysFromNowIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

export function newMockId(): string {
  return crypto.randomUUID();
}

function createInitialMockStore(): MockStore {
  const now = new Date().toISOString();

  const profiles: ProfileRow[] = [
    {
      id: MOCK_USER_IDS.superadmin,
      email: "admin@sophiaweddings.test",
      full_name: "Sophia Admin",
      role: "superadmin",
      created_at: daysAgoIso(60),
    },
    {
      id: MOCK_USER_IDS.clientAnesu,
      email: "anesu@couple.test",
      full_name: "Anesu & Ntando",
      role: "client",
      created_at: daysAgoIso(30),
    },
    {
      id: MOCK_USER_IDS.clientTariro,
      email: "tariro@couple.test",
      full_name: "Tariro & Kuda",
      role: "client",
      created_at: daysAgoIso(20),
    },
    {
      id: MOCK_USER_IDS.clientUnassigned,
      email: "newclient@couple.test",
      full_name: "New Client",
      role: "client",
      created_at: daysAgoIso(5),
    },
  ];

  const sites: SiteRow[] = [
    {
      id: SITE_ANESU_ID,
      slug: "anesu-n-ntando",
      name: "Anesu & Ntando",
      couple_names: "Anesu Moyo & Ntando Dube",
      wedding_date: daysFromNowIso(75),
      base_url: "https://anesu-n-ntando.example.test",
      ping_path: "/api/ping",
      keepalive_path: "/api/keepalive",
      rsvp_path: "/api/rsvp",
      config_path: "/api/admin/config",
      admin_token_encrypted: "mock:demo-token-anesu",
      rsvp_is_open: true,
      rsvp_deadline: daysFromNowIso(35),
      is_active: true,
      site_status: "online",
      db_status: "online",
      site_latency_ms: 142,
      db_latency_ms: 218,
      last_checked_at: daysAgoIso(0, 1),
      last_rsvp_sync_at: daysAgoIso(0, 4),
      last_error: null,
      created_by: MOCK_USER_IDS.superadmin,
      created_at: daysAgoIso(30),
      updated_at: now,
    },
    {
      id: SITE_TARIRO_ID,
      slug: "tariro-n-kuda",
      name: "Tariro & Kuda",
      couple_names: "Tariro Chikwanda & Kuda Ncube",
      wedding_date: daysFromNowIso(140),
      base_url: "https://tariro-n-kuda.example.test",
      ping_path: "/api/ping",
      keepalive_path: "/api/keepalive",
      rsvp_path: "/api/rsvp",
      config_path: "/api/admin/config",
      admin_token_encrypted: "mock:demo-token-tariro",
      rsvp_is_open: true,
      rsvp_deadline: daysFromNowIso(90),
      is_active: true,
      site_status: "degraded",
      db_status: "online",
      site_latency_ms: 3420,
      db_latency_ms: 485,
      last_checked_at: daysAgoIso(0, 2),
      last_rsvp_sync_at: daysAgoIso(2),
      last_error: "Ping latency exceeded 3000ms threshold",
      created_by: MOCK_USER_IDS.superadmin,
      created_at: daysAgoIso(20),
      updated_at: now,
    },
  ];

  const siteMembers: MockSiteMemberRow[] = [
    {
      id: "20000000-0000-4000-8000-000000000001",
      site_id: SITE_ANESU_ID,
      user_id: MOCK_USER_IDS.clientAnesu,
      member_role: "owner",
      can_edit_config: true,
      invited_by: MOCK_USER_IDS.superadmin,
      created_at: daysAgoIso(29),
    },
    {
      id: "20000000-0000-4000-8000-000000000002",
      site_id: SITE_TARIRO_ID,
      user_id: MOCK_USER_IDS.clientTariro,
      member_role: "owner",
      can_edit_config: false,
      invited_by: MOCK_USER_IDS.superadmin,
      created_at: daysAgoIso(19),
    },
  ];

  const healthChecks: MockHealthCheckRow[] = [
    {
      id: "30000000-0000-4000-8000-000000000001",
      site_id: SITE_ANESU_ID,
      check_source: "cron",
      site_status: "online",
      site_http_code: 200,
      site_latency_ms: 142,
      db_status: "online",
      db_http_code: 200,
      db_latency_ms: 218,
      error_message: null,
      checked_at: daysAgoIso(0, 1),
    },
    {
      id: "30000000-0000-4000-8000-000000000002",
      site_id: SITE_ANESU_ID,
      check_source: "manual",
      site_status: "online",
      site_http_code: 200,
      site_latency_ms: 168,
      db_status: "online",
      db_http_code: 200,
      db_latency_ms: 254,
      error_message: null,
      checked_at: daysAgoIso(1),
    },
    {
      id: "30000000-0000-4000-8000-000000000003",
      site_id: SITE_ANESU_ID,
      check_source: "cron",
      site_status: "online",
      site_http_code: 200,
      site_latency_ms: 195,
      db_status: "online",
      db_http_code: 200,
      db_latency_ms: 310,
      error_message: null,
      checked_at: daysAgoIso(2),
    },
    {
      id: "30000000-0000-4000-8000-000000000004",
      site_id: SITE_TARIRO_ID,
      check_source: "cron",
      site_status: "degraded",
      site_http_code: 200,
      site_latency_ms: 3420,
      db_status: "online",
      db_http_code: 200,
      db_latency_ms: 485,
      error_message: "Ping latency exceeded 3000ms threshold",
      checked_at: daysAgoIso(0, 2),
    },
    {
      id: "30000000-0000-4000-8000-000000000005",
      site_id: SITE_TARIRO_ID,
      check_source: "cron",
      site_status: "online",
      site_http_code: 200,
      site_latency_ms: 230,
      db_status: "online",
      db_http_code: 200,
      db_latency_ms: 301,
      error_message: null,
      checked_at: daysAgoIso(1),
    },
  ];

  const makeInvite = (
    id: string,
    siteId: string,
    code: string,
    fullName: string,
    phoneE164: string | null,
    email: string | null,
    partySize: number,
    plusOneAllowed: boolean,
    groupTag: string | null,
    source: InviteSource,
    status: InviteStatus,
    confirmedGuests: number,
    notes: string | null,
    daysAgo: number,
    reminderCount = 0,
  ): InvitationRow => ({
    id,
    site_id: siteId,
    invite_code: code,
    full_name: fullName,
    phone_e164: phoneE164,
    phone_raw: phoneE164,
    email,
    party_size: partySize,
    plus_one_allowed: plusOneAllowed,
    group_tag: groupTag,
    source,
    status,
    confirmed_guests: confirmedGuests,
    notes,
    invite_sent_at: status === "not_invited" ? null : daysAgoIso(daysAgo - 1),
    last_reminder_at: reminderCount > 0 ? daysAgoIso(1) : null,
    reminder_count: reminderCount,
    archived_at: null,
    created_at: daysAgoIso(daysAgo),
    updated_at: daysAgoIso(Math.max(0, daysAgo - 2)),
  });

  const invitations: InvitationRow[] = [
    // Anesu & Ntando (12 invitations)
    makeInvite(
      "40000000-0000-4000-8000-000000000001",
      SITE_ANESU_ID,
      "ANESU-M0Y1",
      "Rudo Moyo",
      "+263771234501",
      "rudo.moyo@example.test",
      2,
      true,
      "Bride Family",
      "contact_picker",
      "accepted",
      2,
      "Bringing sister as plus one",
      25,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000002",
      SITE_ANESU_ID,
      "ANESU-D8B2",
      "Farai Dube",
      "+263772345602",
      "farai.dube@example.test",
      2,
      true,
      "Groom Family",
      "contact_picker",
      "accepted",
      2,
      null,
      24,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000003",
      SITE_ANESU_ID,
      "ANESU-K3N3",
      "Chipo Sibanda",
      "+447700900103",
      "chipo.s@example.test",
      1,
      false,
      "Friends",
      "vcard",
      "accepted",
      1,
      "Flying in from London",
      23,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000004",
      SITE_ANESU_ID,
      "ANESU-T4P4",
      "Tafadzwa Ncube",
      "+27821234504",
      "tafadzwa.n@example.test",
      2,
      true,
      "Work",
      "csv",
      "accepted",
      2,
      null,
      22,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000005",
      SITE_ANESU_ID,
      "ANESU-Z5M5",
      "Nyarai Gumbo",
      "+263712345605",
      "nyarai.g@example.test",
      2,
      true,
      "Bride Family",
      "manual",
      "declined",
      0,
      "Will be travelling for work",
      21,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000006",
      SITE_ANESU_ID,
      "ANESU-Q6R6",
      "Tendai Chikwanda",
      "+263773456706",
      "tendai.c@example.test",
      1,
      false,
      "Friends",
      "contact_picker",
      "declined",
      0,
      null,
      20,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000007",
      SITE_ANESU_ID,
      "ANESU-W7L7",
      "Kudzai Mpofu",
      "+263774567807",
      "kudzai.m@example.test",
      2,
      true,
      "Groom Family",
      "contact_picker",
      "pending",
      0,
      "Awaiting flight confirmation",
      18,
      1,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000008",
      SITE_ANESU_ID,
      "ANESU-H8J8",
      "Munashe Phiri",
      "+27831234508",
      "munashe.p@example.test",
      1,
      false,
      "Friends",
      "vcard",
      "pending",
      0,
      null,
      16,
      0,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000009",
      SITE_ANESU_ID,
      "ANESU-V9X9",
      "Rumbidzai Ndlovu",
      "+14155550109",
      "rumbidzai@example.test",
      2,
      true,
      "Bridal Party",
      "manual",
      "pending",
      0,
      "Maid of honour sister",
      14,
      2,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000010",
      SITE_ANESU_ID,
      "ANESU-C0K0",
      "Tinashe Mutasa",
      "+263775678910",
      "tinashe.m@example.test",
      1,
      false,
      "Work",
      "csv",
      "pending",
      0,
      "Will test auto-match when clicking Sync RSVPs",
      10,
      0,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000011",
      SITE_ANESU_ID,
      "ANESU-B1F1",
      "Vimbai Chuma",
      "+263776789011",
      "vimbai.c@example.test",
      2,
      true,
      "Bride Family",
      "contact_picker",
      "not_invited",
      0,
      null,
      4,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000012",
      SITE_ANESU_ID,
      "ANESU-G2S2",
      "Simba Marufu",
      null,
      "simba.m@example.test",
      1,
      false,
      "Friends",
      "manual",
      "not_invited",
      0,
      "Need WhatsApp number",
      2,
    ),

    // Tariro & Kuda (5 invitations)
    makeInvite(
      "40000000-0000-4000-8000-000000000101",
      SITE_TARIRO_ID,
      "TARIRO-A1B2",
      "Chenai Mukanya",
      "+263771111201",
      "chenai@example.test",
      2,
      true,
      "Bride Family",
      "contact_picker",
      "accepted",
      2,
      null,
      18,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000102",
      SITE_TARIRO_ID,
      "TARIRO-C3D4",
      "Takunda Zhou",
      "+263772222302",
      "takunda@example.test",
      2,
      true,
      "Groom Family",
      "csv",
      "pending",
      0,
      null,
      15,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000103",
      SITE_TARIRO_ID,
      "TARIRO-E5F6",
      "Danai Makoni",
      "+447700900203",
      "danai@example.test",
      1,
      false,
      "Friends",
      "vcard",
      "declined",
      0,
      null,
      12,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000104",
      SITE_TARIRO_ID,
      "TARIRO-G7H8",
      "Panashe Banda",
      "+27829998804",
      "panashe@example.test",
      2,
      true,
      "Bridal Party",
      "manual",
      "pending",
      0,
      null,
      9,
      1,
    ),
    makeInvite(
      "40000000-0000-4000-8000-000000000105",
      SITE_TARIRO_ID,
      "TARIRO-I9J0",
      "Rutendo Shumba",
      "+263773333405",
      "rutendo@example.test",
      1,
      false,
      "Work",
      "manual",
      "not_invited",
      0,
      null,
      3,
    ),
  ];

  const rsvpSnapshots: MockRsvpSnapshotRow[] = [
    {
      id: "50000000-0000-4000-8000-000000000001",
      site_id: SITE_ANESU_ID,
      remote_rsvp_id: "rsvp-101",
      invitation_id: "40000000-0000-4000-8000-000000000001",
      match_method: "invite_code",
      full_name: "Rudo Moyo",
      attendance: "accept",
      partner_name: "Tatenda Moyo",
      contact: "+263771234501",
      contact_phone_e164: "+263771234501",
      contact_email: null,
      dietary: "Vegetarian",
      song: "Winky D - Happy Again",
      submitted_at: daysAgoIso(12),
      synced_at: daysAgoIso(0, 4),
    },
    {
      id: "50000000-0000-4000-8000-000000000002",
      site_id: SITE_ANESU_ID,
      remote_rsvp_id: "rsvp-102",
      invitation_id: "40000000-0000-4000-8000-000000000002",
      match_method: "phone",
      full_name: "Farai Dube",
      attendance: "accept",
      partner_name: "Lindiwe Dube",
      contact: "+263772345602",
      contact_phone_e164: "+263772345602",
      contact_email: null,
      dietary: "No nuts",
      song: "Jah Prayzah - Ndichiyenda",
      submitted_at: daysAgoIso(10),
      synced_at: daysAgoIso(0, 4),
    },
    {
      id: "50000000-0000-4000-8000-000000000003",
      site_id: SITE_ANESU_ID,
      remote_rsvp_id: "rsvp-103",
      invitation_id: "40000000-0000-4000-8000-000000000003",
      match_method: "email",
      full_name: "Chipo Sibanda",
      attendance: "accept",
      partner_name: null,
      contact: "chipo.s@example.test",
      contact_phone_e164: null,
      contact_email: "chipo.s@example.test",
      dietary: "Halal",
      song: "Burna Boy - Last Last",
      submitted_at: daysAgoIso(9),
      synced_at: daysAgoIso(0, 4),
    },
    {
      id: "50000000-0000-4000-8000-000000000004",
      site_id: SITE_ANESU_ID,
      remote_rsvp_id: "rsvp-104",
      invitation_id: "40000000-0000-4000-8000-000000000004",
      match_method: "invite_code",
      full_name: "Tafadzwa Ncube",
      attendance: "accept",
      partner_name: "Mellisa Ncube",
      contact: "+27821234504",
      contact_phone_e164: "+27821234504",
      contact_email: null,
      dietary: null,
      song: "Sauti Sol - Suzanna",
      submitted_at: daysAgoIso(8),
      synced_at: daysAgoIso(0, 4),
    },
    {
      id: "50000000-0000-4000-8000-000000000005",
      site_id: SITE_ANESU_ID,
      remote_rsvp_id: "rsvp-105",
      invitation_id: "40000000-0000-4000-8000-000000000005",
      match_method: "invite_code",
      full_name: "Nyarai Gumbo",
      attendance: "decline",
      partner_name: null,
      contact: "+263712345605",
      contact_phone_e164: "+263712345605",
      contact_email: null,
      dietary: null,
      song: null,
      submitted_at: daysAgoIso(7),
      synced_at: daysAgoIso(0, 4),
    },
    // Unmatched snapshots to test manual match UI
    {
      id: "50000000-0000-4000-8000-000000000006",
      site_id: SITE_ANESU_ID,
      remote_rsvp_id: "rsvp-unmatched-1",
      invitation_id: null,
      match_method: null,
      full_name: "K. Mpofu (alternate phone)",
      attendance: "accept",
      partner_name: "T. Mpofu",
      contact: "+263779990001",
      contact_phone_e164: "+263779990001",
      contact_email: null,
      dietary: "Gluten-free",
      song: "Oliver Mtukudzi - Neria",
      submitted_at: daysAgoIso(1),
      synced_at: daysAgoIso(0, 4),
    },
    {
      id: "50000000-0000-4000-8000-000000000007",
      site_id: SITE_ANESU_ID,
      remote_rsvp_id: "rsvp-unmatched-2",
      invitation_id: null,
      match_method: null,
      full_name: "M. Phiri",
      attendance: "accept",
      partner_name: null,
      contact: "munashe.personal@example.test",
      contact_phone_e164: null,
      contact_email: "munashe.personal@example.test",
      dietary: null,
      song: "Tyla - Water",
      submitted_at: daysAgoIso(0, 8),
      synced_at: daysAgoIso(0, 4),
    },
    // Tariro matched RSVP
    {
      id: "50000000-0000-4000-8000-000000000101",
      site_id: SITE_TARIRO_ID,
      remote_rsvp_id: "trsvp-101",
      invitation_id: "40000000-0000-4000-8000-000000000101",
      match_method: "invite_code",
      full_name: "Chenai Mukanya",
      attendance: "accept",
      partner_name: "Tawanda Mukanya",
      contact: "+263771111201",
      contact_phone_e164: "+263771111201",
      contact_email: null,
      dietary: "Pescatarian",
      song: "Diamond Platnumz - Enjoy",
      submitted_at: daysAgoIso(5),
      synced_at: daysAgoIso(2),
    },
  ];

  // Remote mock RSVPs returned by fetchRemoteRsvps() during "Sync RSVPs"
  // Includes an unsynced RSVP matching Tinashe Mutasa (ANESU-C0K0) so sync demonstrates auto-match!
  const remoteRsvpsBySite: Record<string, RemoteRsvp[]> = {
    [SITE_ANESU_ID]: [
      {
        id: "rsvp-101",
        full_name: "Rudo Moyo",
        attendance: "accept",
        partner_name: "Tatenda Moyo",
        contact: "+263771234501",
        dietary: "Vegetarian",
        song: "Winky D - Happy Again",
        invite_code: "ANESU-M0Y1",
        submitted_at: daysAgoIso(12),
      },
      {
        id: "rsvp-102",
        full_name: "Farai Dube",
        attendance: "accept",
        partner_name: "Lindiwe Dube",
        contact: "+263772345602",
        dietary: "No nuts",
        song: "Jah Prayzah - Ndichiyenda",
        submitted_at: daysAgoIso(10),
      },
      {
        id: "rsvp-new-auto",
        full_name: "Tinashe Mutasa",
        attendance: "accept",
        partner_name: null,
        contact: "+263775678910",
        dietary: "No shellfish",
        song: "Master KG - Jerusalema",
        invite_code: "ANESU-C0K0",
        submitted_at: daysAgoIso(0, 1),
      },
      {
        id: "rsvp-unmatched-1",
        full_name: "K. Mpofu (alternate phone)",
        attendance: "accept",
        partner_name: "T. Mpofu",
        contact: "+263779990001",
        dietary: "Gluten-free",
        song: "Oliver Mtukudzi - Neria",
        submitted_at: daysAgoIso(1),
      },
    ],
    [SITE_TARIRO_ID]: [
      {
        id: "trsvp-101",
        full_name: "Chenai Mukanya",
        attendance: "accept",
        partner_name: "Tawanda Mukanya",
        contact: "+263771111201",
        dietary: "Pescatarian",
        song: "Diamond Platnumz - Enjoy",
        invite_code: "TARIRO-A1B2",
        submitted_at: daysAgoIso(5),
      },
      {
        id: "trsvp-new-auto",
        full_name: "Takunda Zhou",
        attendance: "accept",
        partner_name: "Rufaro Zhou",
        contact: "+263772222302",
        dietary: null,
        song: "Davido - Unavailable",
        invite_code: "TARIRO-C3D4",
        submitted_at: daysAgoIso(0, 2),
      },
    ],
  };

  const budgets: SiteBudgetRow[] = [
    {
      id: "60000000-0000-4000-8000-000000000001",
      site_id: SITE_ANESU_ID,
      seats_per_table: 8,
      meal_cost_per_plate: "42",
      kids_meal_cost: "18",
      decor_cost_per_table: "65",
      currency: "USD",
      estimated_attendance_pct: "85",
      estimated_guests_override: null,
      contingency_pct: "10",
      venue_capacity: 150,
      notes: "Sample mock catering budget",
      updated_at: now,
    },
    {
      id: "60000000-0000-4000-8000-000000000002",
      site_id: SITE_TARIRO_ID,
      seats_per_table: 10,
      meal_cost_per_plate: "35",
      kids_meal_cost: "15",
      decor_cost_per_table: "50",
      currency: "USD",
      estimated_attendance_pct: "80",
      estimated_guests_override: null,
      contingency_pct: "12",
      venue_capacity: 200,
      notes: "Sample mock catering budget",
      updated_at: now,
    },
  ];

  const templates: MockMessageTemplateRow[] = [
    {
      id: "70000000-0000-4000-8000-000000000001",
      site_id: SITE_ANESU_ID,
      type: "invitation",
      name: "Default Invitation",
      body: DEFAULT_INVITATION_TEMPLATE,
      is_default: true,
      created_at: daysAgoIso(30),
    },
    {
      id: "70000000-0000-4000-8000-000000000002",
      site_id: SITE_ANESU_ID,
      type: "reminder",
      name: "Default Pending Reminder",
      body: DEFAULT_REMINDER_TEMPLATE,
      is_default: true,
      created_at: daysAgoIso(30),
    },
    {
      id: "70000000-0000-4000-8000-000000000003",
      site_id: SITE_TARIRO_ID,
      type: "invitation",
      name: "Default Invitation",
      body: DEFAULT_INVITATION_TEMPLATE,
      is_default: true,
      created_at: daysAgoIso(20),
    },
    {
      id: "70000000-0000-4000-8000-000000000004",
      site_id: SITE_TARIRO_ID,
      type: "reminder",
      name: "Default Pending Reminder",
      body: DEFAULT_REMINDER_TEMPLATE,
      is_default: true,
      created_at: daysAgoIso(20),
    },
  ];

  return {
    profiles,
    sites,
    siteMembers,
    healthChecks,
    invitations,
    rsvpSnapshots,
    budgets,
    templates,
    whatsappMessages: [],
    auditLogs: [],
    remoteRsvpsBySite,
  };
}

const globalForMock = globalThis as typeof globalThis & {
  __weddingDashMockStore?: MockStore;
};

export function getMockStore(): MockStore {
  if (!globalForMock.__weddingDashMockStore) {
    globalForMock.__weddingDashMockStore = createInitialMockStore();
  }
  return globalForMock.__weddingDashMockStore;
}

export function resetMockStore(): MockStore {
  globalForMock.__weddingDashMockStore = createInitialMockStore();
  return globalForMock.__weddingDashMockStore;
}

export function getMockAssignedSites(userId: string, role: ProfileRow["role"]) {
  const store = getMockStore();
  if (role === "superadmin") {
    return store.sites
      .filter((s) => s.is_active)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((s) => ({
        id: s.id,
        slug: s.slug,
        name: s.name,
        memberRole: "superadmin",
      }));
  }

  return store.siteMembers
    .filter((m) => m.user_id === userId)
    .map((m) => {
      const site = store.sites.find((s) => s.id === m.site_id && s.is_active);
      if (!site) return null;
      return {
        id: site.id,
        slug: site.slug,
        name: site.name,
        memberRole: m.member_role,
        createdAt: site.created_at,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(({ id, slug, name, memberRole }) => ({ id, slug, name, memberRole }));
}

export function seedMockSiteDefaults(siteId: string) {
  const store = getMockStore();
  const now = new Date().toISOString();
  if (!store.budgets.some((b) => b.site_id === siteId)) {
    store.budgets.push({
      id: newMockId(),
      site_id: siteId,
      seats_per_table: 8,
      meal_cost_per_plate: "35",
      kids_meal_cost: "0",
      decor_cost_per_table: "0",
      currency: "USD",
      estimated_attendance_pct: "85",
      estimated_guests_override: null,
      contingency_pct: "10",
      venue_capacity: null,
      notes: null,
      updated_at: now,
    });
  }
  if (!store.templates.some((t) => t.site_id === siteId)) {
    store.templates.push(
      {
        id: newMockId(),
        site_id: siteId,
        type: "invitation",
        name: "Default Invitation",
        body: DEFAULT_INVITATION_TEMPLATE,
        is_default: true,
        created_at: now,
      },
      {
        id: newMockId(),
        site_id: siteId,
        type: "reminder",
        name: "Default Pending Reminder",
        body: DEFAULT_REMINDER_TEMPLATE,
        is_default: true,
        created_at: now,
      },
    );
  }
  if (!store.remoteRsvpsBySite[siteId]) {
    store.remoteRsvpsBySite[siteId] = [];
  }
}

export function mockLogAudit(
  actorId: string | null,
  siteId: string | null,
  action: string,
  metadata: Record<string, unknown> = {},
) {
  getMockStore().auditLogs.unshift({
    id: newMockId(),
    site_id: siteId,
    actor_id: actorId,
    action,
    metadata,
    created_at: new Date().toISOString(),
  });
}

export function getMockSiteHeadcount(siteId: string) {
  const invites = getMockStore().invitations.filter(
    (i) => i.site_id === siteId && i.archived_at === null,
  );
  let totalInvited = 0;
  let accepted = 0;
  let declined = 0;
  let pending = 0;
  let notInvited = 0;

  for (const inv of invites) {
    totalInvited += inv.party_size;
    if (inv.status === "accepted") accepted += Math.max(inv.confirmed_guests, 1);
    else if (inv.status === "declined") declined += inv.party_size;
    else if (inv.status === "pending") pending += inv.party_size;
    else if (inv.status === "not_invited") notInvited += inv.party_size;
  }

  return {
    totalInvited,
    accepted,
    declined,
    pending,
    notInvited,
    maxProjected: accepted + pending + notInvited,
  };
}

export function getMockSiteBudgetSettings(siteId: string) {
  const b = getMockStore().budgets.find((row) => row.site_id === siteId);
  if (!b) {
    return {
      seatsPerTable: 8,
      mealCostPerPlate: 35,
      kidsMealCost: 0,
      decorCostPerTable: 0,
      currency: "USD",
      estimatedAttendancePct: 85,
      estimatedGuestsOverride: null,
      contingencyPct: 10,
      venueCapacity: null,
    };
  }
  return {
    seatsPerTable: b.seats_per_table,
    mealCostPerPlate: Number(b.meal_cost_per_plate),
    kidsMealCost: Number(b.kids_meal_cost),
    decorCostPerTable: Number(b.decor_cost_per_table),
    currency: b.currency,
    estimatedAttendancePct: Number(b.estimated_attendance_pct),
    estimatedGuestsOverride: b.estimated_guests_override,
    contingencyPct: Number(b.contingency_pct),
    venueCapacity: b.venue_capacity,
  };
}
