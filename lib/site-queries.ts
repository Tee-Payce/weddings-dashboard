import { getDb, type SiteBudgetRow } from "@/lib/db";
import { isMockMode } from "@/lib/mock/config";
import { getMockSiteBudgetSettings, getMockSiteHeadcount } from "@/lib/mock/store";
import {
  calculateBudget,
  type BudgetCalculation,
  type BudgetSettings,
  type HeadcountSummary,
} from "@/lib/calculations";

export async function getSiteHeadcount(siteId: string): Promise<HeadcountSummary> {
  if (isMockMode()) {
    return getMockSiteHeadcount(siteId);
  }
  const sql = getDb();
  const rows = await sql<
    {
      total_invited: string;
      accepted: string;
      declined: string;
      pending: string;
      not_invited: string;
    }[]
  >`
    SELECT
      COALESCE(SUM(party_size), 0)::text AS total_invited,
      COALESCE(SUM(CASE WHEN status = 'accepted' THEN GREATEST(confirmed_guests, 1) ELSE 0 END), 0)::text AS accepted,
      COALESCE(SUM(CASE WHEN status = 'declined' THEN party_size ELSE 0 END), 0)::text AS declined,
      COALESCE(SUM(CASE WHEN status = 'pending' THEN party_size ELSE 0 END), 0)::text AS pending,
      COALESCE(SUM(CASE WHEN status = 'not_invited' THEN party_size ELSE 0 END), 0)::text AS not_invited
    FROM public.invitations
    WHERE site_id = ${siteId} AND archived_at IS NULL
  `;

  const r = rows[0];
  const accepted = Number(r?.accepted ?? 0);
  const pending = Number(r?.pending ?? 0);
  const notInvited = Number(r?.not_invited ?? 0);

  return {
    totalInvited: Number(r?.total_invited ?? 0),
    accepted,
    declined: Number(r?.declined ?? 0),
    pending,
    notInvited,
    maxProjected: accepted + pending + notInvited,
  };
}

export async function getSiteBudgetSettings(siteId: string): Promise<BudgetSettings> {
  if (isMockMode()) {
    return getMockSiteBudgetSettings(siteId);
  }
  const sql = getDb();
  const rows = await sql<SiteBudgetRow[]>`
    SELECT * FROM public.site_budgets WHERE site_id = ${siteId} LIMIT 1
  `;

  if (rows.length === 0) {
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

  const b = rows[0];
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

export async function getSiteBudgetCalculation(siteId: string): Promise<BudgetCalculation> {
  const [settings, headcount] = await Promise.all([
    getSiteBudgetSettings(siteId),
    getSiteHeadcount(siteId),
  ]);
  return calculateBudget(settings, headcount);
}
