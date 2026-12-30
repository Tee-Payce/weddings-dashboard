"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, Field, inputClass } from "@/components/ui/primitives";
import {
  calculateBudget,
  type BudgetSettings,
  type HeadcountSummary,
} from "@/lib/calculations";
import { formatCurrency } from "@/lib/utils";

export default function CalculatorPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = use(params);
  const [settings, setSettings] = useState<BudgetSettings>({
    seatsPerTable: 8,
    mealCostPerPlate: 35,
    kidsMealCost: 0,
    decorCostPerTable: 0,
    currency: "USD",
    estimatedAttendancePct: 85,
    estimatedGuestsOverride: null,
    contingencyPct: 10,
    venueCapacity: null,
  });
  const [headcount, setHeadcount] = useState<HeadcountSummary>({
    totalInvited: 0,
    accepted: 0,
    declined: 0,
    pending: 0,
    notInvited: 0,
    maxProjected: 0,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/budget`);
      if (!res.ok) throw new Error("Failed to load budget settings");
      const data = (await res.json()) as {
        settings: BudgetSettings;
        headcount: HeadcountSummary;
      };
      setSettings(data.settings);
      setHeadcount(data.headcount);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load calculator");
    } finally {
      setLoading(false);
    }
  }, [siteId]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void load();
    });
    return () => cancelAnimationFrame(id);
  }, [load]);

  const calc = useMemo(
    () => calculateBudget(settings, headcount),
    [settings, headcount],
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/budget`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error("Failed to save settings");
      toast.success("Calculator settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card className="flex items-center justify-center p-12 text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading calculator…
      </Card>
    );
  }

  const fmt = (val: number) => formatCurrency(val, settings.currency);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight">
            Guest, Table &amp; Catering Calculator
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Compare estimated vs actual headcount, number of tables, seating per table, and meal cost per plate.
          </p>
        </div>
        <Button variant="sage" onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Settings
        </Button>
      </div>

      {calc.overCapacity && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Actual confirmed guests ({calc.actual.guests}) exceed your venue capacity (
          {settings.venueCapacity}).
        </div>
      )}

      {/* Adjustable Inputs */}
      <Card className="p-5">
        <h2 className="mb-4 text-sm font-semibold">Planning Parameters</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Seats per Table" hint="Adjustable (e.g. 6, 8, 10, 12)">
            <input
              type="number"
              min={2}
              max={30}
              className={inputClass}
              value={settings.seatsPerTable}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  seatsPerTable: Math.max(2, Number(e.target.value) || 8),
                })
              }
            />
          </Field>

          <Field label={`Meal Cost per Plate (${settings.currency})`}>
            <input
              type="number"
              min={0}
              step="0.5"
              className={inputClass}
              value={settings.mealCostPerPlate}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  mealCostPerPlate: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          </Field>

          <Field label="Currency">
            <select
              className={inputClass}
              value={settings.currency}
              onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
            >
              <option value="USD">USD ($)</option>
              <option value="GBP">GBP (£)</option>
              <option value="ZAR">ZAR (R)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </Field>

          <Field label={`Decor / Table Cost (${settings.currency})`} hint="Optional">
            <input
              type="number"
              min={0}
              step="1"
              className={inputClass}
              value={settings.decorCostPerTable}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  decorCostPerTable: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          </Field>

          <Field label="Expected Attendance (%)" hint="Used when override is empty">
            <input
              type="number"
              min={0}
              max={100}
              className={inputClass}
              value={settings.estimatedAttendancePct}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  estimatedAttendancePct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                })
              }
            />
          </Field>

          <Field label="Estimated Guests Override" hint="Leave blank to auto-calculate">
            <input
              type="number"
              min={0}
              className={inputClass}
              value={settings.estimatedGuestsOverride ?? ""}
              placeholder={`Auto (${Math.round(headcount.totalInvited * (settings.estimatedAttendancePct / 100))})`}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  estimatedGuestsOverride:
                    e.target.value === "" ? null : Math.max(0, Number(e.target.value)),
                })
              }
            />
          </Field>

          <Field label="Contingency Buffer (%)" hint="Optional cushion">
            <input
              type="number"
              min={0}
              max={100}
              className={inputClass}
              value={settings.contingencyPct}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  contingencyPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                })
              }
            />
          </Field>

          <Field label="Venue Capacity" hint="Optional warning threshold">
            <input
              type="number"
              min={1}
              className={inputClass}
              value={settings.venueCapacity ?? ""}
              placeholder="e.g. 150"
              onChange={(e) =>
                setSettings({
                  ...settings,
                  venueCapacity: e.target.value === "" ? null : Number(e.target.value),
                })
              }
            />
          </Field>
        </div>
      </Card>

      {/* Estimated vs Actual vs Max Projected */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {[
          {
            title: "Estimated",
            subtitle:
              settings.estimatedGuestsOverride !== null
                ? "Manual guest estimate"
                : `${settings.estimatedAttendancePct}% of ${headcount.totalInvited} invited`,
            accent: "border-t-lavender",
            data: calc.estimated,
          },
          {
            title: "Actual (Confirmed)",
            subtitle: `From accepted RSVPs (${headcount.declined} declined)`,
            accent: "border-t-sage",
            data: calc.actual,
          },
          {
            title: "Max Projected",
            subtitle: "If all pending invitees accept",
            accent: "border-t-lilac",
            data: calc.maxProjected,
          },
        ].map((col) => (
          <Card key={col.title} className={`p-5 border-t-4 ${col.accent} space-y-4`}>
            <div>
              <h3 className="text-base font-semibold">{col.title}</h3>
              <p className="text-xs text-muted-foreground">{col.subtitle}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3 text-center">
              <div>
                <p className="text-[11px] text-muted-foreground">Guests</p>
                <p className="text-2xl font-semibold">{col.data.guests}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Tables</p>
                <p className="text-2xl font-semibold">{col.data.tablesNeeded}</p>
              </div>
            </div>
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Meals ({col.data.guests} × {fmt(settings.mealCostPerPlate)})
                </span>
                <span className="font-medium">{fmt(col.data.mealCost)}</span>
              </div>
              {settings.decorCostPerTable > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Decor ({col.data.tablesNeeded} × {fmt(settings.decorCostPerTable)})
                  </span>
                  <span className="font-medium">{fmt(col.data.decorCost)}</span>
                </div>
              )}
              {settings.contingencyPct > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Contingency ({settings.contingencyPct}%)
                  </span>
                  <span className="font-medium">{fmt(col.data.contingency)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                <span>Total</span>
                <span>{fmt(col.data.totalCost)}</span>
              </div>
            </div>
            {col.data.tablesNeeded > 0 && (
              <p className="text-[11px] text-muted-foreground">
                {col.data.emptySeatsLastTable === 0
                  ? `All ${col.data.tablesNeeded} tables are completely full (${settings.seatsPerTable} per table).`
                  : `${col.data.emptySeatsLastTable} spare seat(s) on the last table.`}
              </p>
            )}
          </Card>
        ))}
      </div>

      {/* Variance Strip */}
      <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Variance (Actual − Estimated)</p>
          <p className="mt-1 text-lg font-semibold">
            {calc.variance.guestsDelta >= 0 ? "+" : ""}
            {calc.variance.guestsDelta} guests · {calc.variance.tablesDelta >= 0 ? "+" : ""}
            {calc.variance.tablesDelta} tables ·{" "}
            <span
              className={
                calc.variance.costDelta > 0 ? "text-rose-600" : "text-sage-deep"
              }
            >
              {calc.variance.costDelta >= 0 ? "+" : ""}
              {fmt(calc.variance.costDelta)}
            </span>
          </p>
        </div>
        <div className="text-xs text-muted-foreground">
          {headcount.totalInvited} invited · {headcount.accepted} confirmed ·{" "}
          {headcount.pending} pending · {headcount.declined} declined
        </div>
      </Card>
    </div>
  );
}
