import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getSiteBudgetCalculation } from "@/lib/site-queries";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId } from "@/lib/mock/store";

const budgetSchema = z.object({
  seatsPerTable: z.coerce.number().int().min(2).max(30),
  mealCostPerPlate: z.coerce.number().min(0).max(100000),
  kidsMealCost: z.coerce.number().min(0).max(100000).default(0),
  decorCostPerTable: z.coerce.number().min(0).max(100000).default(0),
  currency: z.string().trim().min(3).max(5).default("USD"),
  estimatedAttendancePct: z.coerce.number().min(0).max(100).default(85),
  estimatedGuestsOverride: z.coerce.number().int().min(0).max(10000).nullable().optional(),
  contingencyPct: z.coerce.number().min(0).max(100).default(0),
  venueCapacity: z.coerce.number().int().min(1).max(20000).nullable().optional(),
});

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);
    const calc = await getSiteBudgetCalculation(siteId);
    return NextResponse.json(calc);
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);
    const body = await req.json().catch(() => null);
    const parsed = budgetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const d = parsed.data;

    if (isMockMode()) {
      const store = getMockStore();
      const now = new Date().toISOString();
      const existing = store.budgets.find((b) => b.site_id === siteId);
      if (existing) {
        existing.seats_per_table = d.seatsPerTable;
        existing.meal_cost_per_plate = String(d.mealCostPerPlate);
        existing.kids_meal_cost = String(d.kidsMealCost);
        existing.decor_cost_per_table = String(d.decorCostPerTable);
        existing.currency = d.currency.toUpperCase();
        existing.estimated_attendance_pct = String(d.estimatedAttendancePct);
        existing.estimated_guests_override = d.estimatedGuestsOverride ?? null;
        existing.contingency_pct = String(d.contingencyPct);
        existing.venue_capacity = d.venueCapacity ?? null;
        existing.updated_at = now;
      } else {
        store.budgets.push({
          id: newMockId(),
          site_id: siteId,
          seats_per_table: d.seatsPerTable,
          meal_cost_per_plate: String(d.mealCostPerPlate),
          kids_meal_cost: String(d.kidsMealCost),
          decor_cost_per_table: String(d.decorCostPerTable),
          currency: d.currency.toUpperCase(),
          estimated_attendance_pct: String(d.estimatedAttendancePct),
          estimated_guests_override: d.estimatedGuestsOverride ?? null,
          contingency_pct: String(d.contingencyPct),
          venue_capacity: d.venueCapacity ?? null,
          notes: null,
          updated_at: now,
        });
      }
      const calc = await getSiteBudgetCalculation(siteId);
      return NextResponse.json(calc);
    }

    const sql = getDb();

    await sql`
      INSERT INTO public.site_budgets (
        site_id, seats_per_table, meal_cost_per_plate, kids_meal_cost,
        decor_cost_per_table, currency, estimated_attendance_pct,
        estimated_guests_override, contingency_pct, venue_capacity
      )
      VALUES (
        ${siteId}, ${d.seatsPerTable}, ${d.mealCostPerPlate}, ${d.kidsMealCost},
        ${d.decorCostPerTable}, ${d.currency.toUpperCase()}, ${d.estimatedAttendancePct},
        ${d.estimatedGuestsOverride ?? null}, ${d.contingencyPct}, ${d.venueCapacity ?? null}
      )
      ON CONFLICT (site_id)
      DO UPDATE SET
        seats_per_table = EXCLUDED.seats_per_table,
        meal_cost_per_plate = EXCLUDED.meal_cost_per_plate,
        kids_meal_cost = EXCLUDED.kids_meal_cost,
        decor_cost_per_table = EXCLUDED.decor_cost_per_table,
        currency = EXCLUDED.currency,
        estimated_attendance_pct = EXCLUDED.estimated_attendance_pct,
        estimated_guests_override = EXCLUDED.estimated_guests_override,
        contingency_pct = EXCLUDED.contingency_pct,
        venue_capacity = EXCLUDED.venue_capacity
    `;

    const calc = await getSiteBudgetCalculation(siteId);
    return NextResponse.json(calc);
  } catch (err) {
    return authErrorResponse(err);
  }
}
