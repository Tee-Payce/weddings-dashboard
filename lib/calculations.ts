export interface BudgetSettings {
  seatsPerTable: number;
  mealCostPerPlate: number;
  kidsMealCost: number;
  decorCostPerTable: number;
  currency: string;
  estimatedAttendancePct: number;
  estimatedGuestsOverride: number | null;
  contingencyPct: number;
  venueCapacity: number | null;
}

export interface HeadcountSummary {
  totalInvited: number;
  accepted: number;
  declined: number;
  pending: number;
  notInvited: number;
  maxProjected: number;
}

export interface CostBreakdown {
  guests: number;
  tablesNeeded: number;
  emptySeatsLastTable: number;
  mealCost: number;
  decorCost: number;
  contingency: number;
  totalCost: number;
}

export interface BudgetCalculation {
  settings: BudgetSettings;
  headcount: HeadcountSummary;
  estimated: CostBreakdown;
  actual: CostBreakdown;
  maxProjected: CostBreakdown;
  variance: {
    guestsDelta: number;
    tablesDelta: number;
    costDelta: number;
  };
  overCapacity: boolean;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeBreakdown(guests: number, s: BudgetSettings): CostBreakdown {
  const safeGuests = Math.max(0, Math.round(guests));
  const seats = Math.max(1, Math.round(s.seatsPerTable || 8));
  const tablesNeeded = safeGuests === 0 ? 0 : Math.ceil(safeGuests / seats);
  const emptySeatsLastTable =
    tablesNeeded === 0 ? 0 : tablesNeeded * seats - safeGuests;
  const mealCost = roundMoney(safeGuests * Math.max(0, s.mealCostPerPlate));
  const decorCost = roundMoney(tablesNeeded * Math.max(0, s.decorCostPerTable));
  const subtotal = mealCost + decorCost;
  const contingency = roundMoney(subtotal * (Math.max(0, s.contingencyPct) / 100));
  const totalCost = roundMoney(subtotal + contingency);

  return {
    guests: safeGuests,
    tablesNeeded,
    emptySeatsLastTable,
    mealCost,
    decorCost,
    contingency,
    totalCost,
  };
}

export function calculateBudget(
  settings: BudgetSettings,
  headcount: HeadcountSummary,
): BudgetCalculation {
  const estGuests =
    settings.estimatedGuestsOverride !== null && settings.estimatedGuestsOverride >= 0
      ? Math.round(settings.estimatedGuestsOverride)
      : Math.round(headcount.totalInvited * (settings.estimatedAttendancePct / 100));

  const estimated = computeBreakdown(estGuests, settings);
  const actual = computeBreakdown(headcount.accepted, settings);
  const maxProjected = computeBreakdown(headcount.maxProjected, settings);

  return {
    settings,
    headcount,
    estimated,
    actual,
    maxProjected,
    variance: {
      guestsDelta: actual.guests - estimated.guests,
      tablesDelta: actual.tablesNeeded - estimated.tablesNeeded,
      costDelta: roundMoney(actual.totalCost - estimated.totalCost),
    },
    overCapacity:
      settings.venueCapacity !== null &&
      settings.venueCapacity > 0 &&
      actual.guests > settings.venueCapacity,
  };
}
