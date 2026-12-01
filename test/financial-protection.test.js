"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  calculateBurn,
  calculateProjectFinancials,
  buildFinancialReviewInsights,
  forecastBudgetBurn,
  forecastCapacityPlans,
  summarizePortfolio,
  thresholdsCrossed
} = require("../financial-protection");

test("burn alerts cross 75, 90, and 100 once and can restart after usage drops below a threshold", () => {
  assert.deepEqual(thresholdsCrossed(0, 75), [75]);
  assert.deepEqual(thresholdsCrossed(75, 90), [90]);
  assert.deepEqual(thresholdsCrossed(90, 100), [100]);
  assert.deepEqual(thresholdsCrossed(100, 110), []);
  assert.deepEqual(thresholdsCrossed(100, 80), []);
  assert.deepEqual(thresholdsCrossed(75, 74), []);
  assert.deepEqual(thresholdsCrossed(0, 74), []);
});

test("fixed-hour and fixed-fee burn use time and snapshotted labor cost respectively", () => {
  assert.equal(calculateBurn({
    budgetType: "fixed_hours", budgetLimit: 10, loggedMinutes: 450, deliveryCost: 500
  }), 75);
  assert.equal(calculateBurn({
    budgetType: "fixed_fee", budgetLimit: 500, loggedMinutes: 10, deliveryCost: 450
  }), 90);
  assert.equal(calculateBurn({
    budgetType: "time_and_materials", budgetLimit: 100, loggedMinutes: 60, deliveryCost: 100
  }), null);
});

test("project margin includes approved change orders and excludes their covered work from leakage", () => {
  const project = calculateProjectFinancials({
    base_onboarding_fee: 1000,
    budget_type: "fixed_hours",
    budget_limit: 10
  }, [
    { id: 1, minutes: 480, internal_cost_rate_snapshot: 50, client_bill_rate_snapshot: 100, logged_at: "2025-01-01" },
    { id: 2, minutes: 240, internal_cost_rate_snapshot: 60, client_bill_rate_snapshot: 120, logged_at: "2025-01-02" },
    { id: 3, minutes: 120, internal_cost_rate_snapshot: 40, client_bill_rate_snapshot: 100, logged_at: "2025-01-03", change_order_approved: true }
  ], 250);
  assert.equal(project.contract_value, 1250);
  assert.equal(project.delivery_cost, 720);
  assert.equal(project.gross_profit, 530);
  assert.equal(project.gross_margin_pct, 42.4);
  assert.equal(project.unbilled_overage_leakage, 240);
});

test("fixed-fee leakage converts excess delivery cost to unbilled client-rate value", () => {
  const project = calculateProjectFinancials({
    base_onboarding_fee: 1000,
    budget_type: "fixed_fee",
    budget_limit: 500
  }, [
    { id: 1, minutes: 480, internal_cost_rate_snapshot: 50, client_bill_rate_snapshot: 100, logged_at: "2025-01-01" },
    { id: 2, minutes: 240, internal_cost_rate_snapshot: 60, client_bill_rate_snapshot: 120, logged_at: "2025-01-02" }
  ]);
  assert.equal(project.unbilled_overage_leakage, 280);
});

test("legacy entries without rate snapshots do not silently skew margin", () => {
  const project = calculateProjectFinancials({
    base_onboarding_fee: 1000,
    budget_type: "fixed_hours",
    budget_limit: 10
  }, [
    { id: 1, minutes: 120, internal_cost_rate_snapshot: 0, client_bill_rate_snapshot: 100, rate_snapshot_present: false }
  ]);
  assert.equal(project.logged_minutes, 120);
  assert.equal(project.delivery_cost, 0);
  assert.equal(project.unpriced_minutes, 120);
  assert.equal(project.unbilled_overage_leakage, 0);

  const zeroRateSnapshot = calculateProjectFinancials({ base_onboarding_fee: 1000 }, [
    { minutes: 60, internal_cost_rate_snapshot: 0, rate_snapshot_present: true }
  ]);
  assert.equal(zeroRateSnapshot.unpriced_minutes, 0);
});

test("portfolio KPIs total costs and revenue and average only projects with revenue", () => {
  assert.deepEqual(summarizePortfolio([
    { contract_value: 1000, delivery_cost: 400, gross_margin_pct: 60, unbilled_overage_leakage: 10 },
    { contract_value: 500, delivery_cost: 300, gross_margin_pct: 40, unpriced_minutes: 60, unbilled_overage_leakage: 20 },
    { contract_value: 0, delivery_cost: 50, gross_margin_pct: 0, unpriced_minutes: 120, unbilled_overage_leakage: 0 }
  ]), {
    total_portfolio_revenue: 1500,
    total_delivery_cost: 750,
    average_gross_margin_pct: 50,
    unpriced_minutes: 180,
    total_unbilled_overage_leakage: 30
  });
});

test("budget forecast projects recent burn to launch without estimating missing rate history", () => {
  const asOf = new Date("2026-04-15T12:00:00.000Z");
  const fixedHours = forecastBudgetBurn({
    budget_type: "fixed_hours",
    budget_limit: 160,
    target_launch_date: "2026-04-29"
  }, [
    { minutes: 2400, logged_at: "2026-04-01T10:00:00.000Z" },
    { minutes: 2400, logged_at: "2026-04-08T10:00:00.000Z" },
    { minutes: 2400, logged_at: "2026-03-01T10:00:00.000Z" }
  ], asOf);

  assert.equal(fixedHours.status, "available");
  assert.equal(fixedHours.current_usage, 120);
  assert.equal(fixedHours.projected_usage, 160);
  assert.equal(fixedHours.projected_burn_pct, 100);
  assert.equal(fixedHours.days_remaining, 14);

  const fixedFee = forecastBudgetBurn({
    budget_type: "fixed_fee",
    budget_limit: 1000,
    target_launch_date: "2026-04-29"
  }, [
    { minutes: 480, internal_cost_rate_snapshot: 50, logged_at: "2026-04-01T10:00:00.000Z" },
    { minutes: 480, internal_cost_rate_snapshot: 50, logged_at: "2026-04-08T10:00:00.000Z" },
    { minutes: 600, internal_cost_rate_snapshot: 0, rate_snapshot_present: false, logged_at: "2026-04-02T10:00:00.000Z" }
  ], asOf);

  assert.equal(fixedFee.status, "available");
  assert.equal(fixedFee.current_usage, 800);
  assert.equal(fixedFee.projected_usage, 1200);

  assert.equal(forecastBudgetBurn({
    budget_type: "fixed_fee",
    budget_limit: 1000,
    target_launch_date: "2026-04-29"
  }, [
    { minutes: 600, rate_snapshot_present: false, logged_at: "2026-04-02T10:00:00.000Z" }
  ], asOf).status, "insufficient_data");
});

test("financial review insights prioritize forecasts and flag source-data issues without changing records", () => {
  const insights = buildFinancialReviewInsights([
    {
      id: 1,
      customer_name: "Forecast Co",
      contract_value: 10000,
      gross_margin_pct: 40,
      burn_pct: 80,
      unbilled_overage_leakage: 0,
      unpriced_minutes: 0,
      budget_forecast: { status: "available", window_days: 28, projected_burn_pct: 105 }
    },
    {
      id: 2,
      customer_name: "Review Co",
      contract_value: 1000,
      gross_margin_pct: 10,
      burn_pct: 92,
      unbilled_overage_leakage: 50,
      unpriced_minutes: 120,
      budget_forecast: { status: "insufficient_data" }
    }
  ]);
  assert.deepEqual(insights.map((item) => item.code).sort(), [
    "budget_near_limit", "low_margin", "projected_budget_overrun", "unbilled_overage", "unpriced_time"
  ]);
  assert.equal(insights[0].code, "projected_budget_overrun");
  assert.ok(insights.every((item) => !/automatically|auto-?adjust/i.test(item.message)));
  assert.match(insights.find((item) => item.code === "projected_budget_overrun").message, /will not change the budget/i);
});

test("capacity forecasts need two active history weeks and flag only the plan horizon", () => {
  const plans = [
    { user_id: 1, week_start: "2026-02-02", available_minutes: 1800 },
    { user_id: 2, week_start: "2026-02-09", available_minutes: 1800 },
    { user_id: 3, week_start: "2026-03-09", available_minutes: 1800 },
    { user_id: 1, week_start: "2026-01-26", available_minutes: 1800 }
  ];
  const history = [
    { user_id: 1, week_start: "2026-01-05", minutes: 4000 },
    { user_id: 1, week_start: "2026-01-12", minutes: 4000 },
    { user_id: 2, week_start: "2026-01-05", minutes: 4000 },
    { user_id: 3, week_start: "2026-01-05", minutes: 8000 },
    { user_id: 1, week_start: "2026-02-02", minutes: 12000 }
  ];
  const forecasts = forecastCapacityPlans(plans, history, "2026-02-02");

  assert.equal(forecasts[0].forecast.status, "over_capacity");
  assert.equal(forecasts[0].forecast.average_weekly_minutes, 4000);
  assert.equal(forecasts[1].forecast.status, "insufficient_data");
  assert.equal(forecasts[2].forecast.status, "beyond_horizon");
  assert.equal(forecasts[3].forecast.status, "past");
});
