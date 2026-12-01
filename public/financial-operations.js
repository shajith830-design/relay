"use strict";

(function (root, factory) {
  const operations = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = operations;
  if (root) {
    root.RelayFinancialOperations = operations;
    if (root.window) root.window.RelayFinancialOperations = operations;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const FORECAST_WINDOW_DAYS = 28;
  const CAPACITY_HISTORY_WEEKS = 4;
  const MIN_FORECAST_ACTIVE_WEEKS = 2;
  const MIN_CAPACITY_ACTIVE_WEEKS = 2;
  const CAPACITY_WARNING_PERCENT = 85;

  function parsedDate(value) {
    const date = value instanceof Date ? value : new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  }

  function utcDay(value) {
    const date = parsedDate(value);
    if (!date) return null;
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  }

  function hasRateSnapshot(entry) {
    return entry.rate_snapshot_present !== false && entry.rate_snapshot_present !== "f";
  }

  function forecastBudgetBurn(project, entries, asOfDate = new Date()) {
    const budgetType = project.budget_type || "fixed_hours";
    const budgetLimit = Number(project.budget_limit) || 0;
    const asOf = parsedDate(asOfDate);
    const asOfDay = asOf && utcDay(asOf);
    const launchDay = project.target_launch_date ? utcDay(project.target_launch_date) : null;
    if (!asOfDay || !launchDay || launchDay <= asOfDay
      || budgetLimit <= 0 || !["fixed_hours", "fixed_fee"].includes(budgetType)) {
      return { status: "unavailable" };
    }

    const currentEntries = Array.isArray(entries) ? entries : [];
    let currentUsage = 0;
    let recentUsage = 0;
    let recentEntryCount = 0;
    const recentActiveWeeks = new Set();
    const windowStart = asOfDay - (FORECAST_WINDOW_DAYS - 1) * DAY_MS;
    for (const entry of currentEntries) {
      const minutes = Number(entry.minutes) || 0;
      const costRate = Number(entry.internal_cost_rate_snapshot) || 0;
      const usage = budgetType === "fixed_hours"
        ? minutes / 60
        : hasRateSnapshot(entry) ? minutes / 60 * costRate : 0;
      const entryDate = parsedDate(entry.logged_at) || parsedDate(entry.work_date);
      const entryDay = entryDate && utcDay(entryDate);
      if (entryDay !== null && entryDay > asOfDay) continue;
      currentUsage += usage;

      if (usage > 0 && entryDay !== null && entryDay >= windowStart && entryDay <= asOfDay) {
        recentUsage += usage;
        recentEntryCount += 1;
        const weekStart = entryDay - ((new Date(entryDay).getUTCDay() + 6) % 7) * DAY_MS;
        recentActiveWeeks.add(weekStart);
      }
    }
    if (recentEntryCount === 0 || recentUsage <= 0
      || recentActiveWeeks.size < MIN_FORECAST_ACTIVE_WEEKS) {
      return {
        status: "insufficient_data",
        window_days: FORECAST_WINDOW_DAYS,
        recent_entry_count: recentEntryCount,
        active_weeks: recentActiveWeeks.size
      };
    }

    const daysRemaining = Math.ceil((launchDay - asOfDay) / DAY_MS);
    const projectedUsage = currentUsage + recentUsage / FORECAST_WINDOW_DAYS * daysRemaining;
    return {
      status: "available",
      window_days: FORECAST_WINDOW_DAYS,
      days_remaining: daysRemaining,
      recent_entry_count: recentEntryCount,
      active_weeks: recentActiveWeeks.size,
      current_usage: currentUsage,
      projected_usage: projectedUsage,
      projected_burn_pct: projectedUsage / budgetLimit * 100
    };
  }

  function buildFinancialReviewInsights(projects) {
    const insights = [];
    const add = (project, code, severity, message) => insights.push({
      implementation_id: project.id,
      customer_name: project.customer_name,
      code,
      severity,
      message
    });

    for (const project of Array.isArray(projects) ? projects : []) {
      const margin = Number(project.gross_margin_pct);
      const contractValue = Number(project.contract_value) || 0;
      const burn = Number(project.burn_pct);
      const forecast = project.budget_forecast || {};
      if (forecast.status === "available" && forecast.projected_burn_pct >= 100 && burn < 100) {
        add(project, "projected_budget_overrun", "high",
          `Across ${forecast.active_weeks} logged weeks in the recent ${forecast.window_days}-day window, budget use may reach ${forecast.projected_burn_pct.toFixed(1)}% by launch. Review remaining scope and capacity; Relay will not change the budget.`);
      }
      if (contractValue > 0 && margin < 0) {
        add(project, "negative_margin", "critical",
          "Recorded delivery cost exceeds contract value. Verify time, rates, and approved scope before taking any financial action.");
      } else if (contractValue > 0 && margin < 20) {
        add(project, "low_margin", "review",
          "Gross margin is below 20%. Review assumptions, remaining scope, and budget with the implementation owner.");
      }
      if (Number(project.unbilled_overage_leakage) > 0) {
        add(project, "unbilled_overage", "high",
          "Time may exceed the recorded fixed budget without approved change-order coverage. Review scope and billing with the owner; Relay will not bill.");
      }
      if (Number(project.unpriced_minutes) > 0) {
        add(project, "unpriced_time", "review",
          `${(Number(project.unpriced_minutes) / 60).toFixed(1)} hours have no historical rate snapshot. Review source records; Relay does not estimate historical costs using current rates.`);
      }
      if (Number.isFinite(burn) && burn >= 100) {
        add(project, "budget_exceeded", "critical",
          "Recorded usage has reached or exceeded the budget limit. Review the work and decide whether an approved budget or scope change is needed.");
      } else if (Number.isFinite(burn) && burn >= 90) {
        add(project, "budget_near_limit", "high",
          "Recorded usage is at least 90% of the budget. Review remaining work and the plan with the owner.");
      }
    }

    const severityOrder = { critical: 0, high: 1, review: 2 };
    return insights.sort((left, right) =>
      severityOrder[left.severity] - severityOrder[right.severity]
      || String(left.customer_name).localeCompare(String(right.customer_name))
      || left.code.localeCompare(right.code));
  }

  function forecastCapacityPlans(plans, weeklyTime, currentWeekStart) {
    const todayWeek = parsedDate(currentWeekStart);
    const todayWeekDay = todayWeek && utcDay(todayWeek);
    const historyStartDay = todayWeekDay === null
      ? null : todayWeekDay - CAPACITY_HISTORY_WEEKS * 7 * DAY_MS;
    const loggedByUser = new Map();
    for (const row of Array.isArray(weeklyTime) ? weeklyTime : []) {
      const weekDay = utcDay(row.week_start);
      if (todayWeekDay === null || weekDay === null
        || weekDay < historyStartDay || weekDay >= todayWeekDay) continue;
      const userId = String(row.user_id);
      const userWeeks = loggedByUser.get(userId) || new Map();
      const weekKey = new Date(weekDay).toISOString().slice(0, 10);
      userWeeks.set(weekKey, (userWeeks.get(weekKey) || 0) + (Number(row.minutes) || 0));
      loggedByUser.set(userId, userWeeks);
    }

    return (Array.isArray(plans) ? plans : []).map((plan) => {
      const planDay = utcDay(plan.week_start);
      if (todayWeekDay === null || planDay === null || planDay < todayWeekDay) {
        return { ...plan, forecast: { status: "past" } };
      }
      const weeksAhead = Math.floor((planDay - todayWeekDay) / (7 * DAY_MS));
      if (weeksAhead > CAPACITY_HISTORY_WEEKS) {
        return { ...plan, forecast: { status: "beyond_horizon" } };
      }
      const weeks = [...(loggedByUser.get(String(plan.user_id)) || new Map()).values()];
      const activeWeeks = weeks.filter((minutes) => minutes > 0).length;
      if (activeWeeks < MIN_CAPACITY_ACTIVE_WEEKS) {
        return {
          ...plan,
          forecast: {
            status: "insufficient_data",
            active_weeks: activeWeeks,
            history_weeks: CAPACITY_HISTORY_WEEKS
          }
        };
      }

      const averageWeeklyMinutes = weeks.reduce((total, minutes) => total + minutes, 0)
        / activeWeeks;
      const availableMinutes = Number(plan.available_minutes) || 0;
      if (availableMinutes <= 0) {
        return {
          ...plan,
          forecast: {
            status: averageWeeklyMinutes > 0 ? "over_capacity" : "no_capacity",
            average_weekly_minutes: averageWeeklyMinutes,
            available_minutes: availableMinutes,
            utilization_pct: averageWeeklyMinutes > 0 ? null : 0,
            active_weeks: activeWeeks,
            history_weeks: CAPACITY_HISTORY_WEEKS
          }
        };
      }
      const utilization = averageWeeklyMinutes / availableMinutes * 100;
      return {
        ...plan,
        forecast: {
          status: utilization >= 100 ? "over_capacity"
            : utilization >= CAPACITY_WARNING_PERCENT ? "near_capacity" : "within_capacity",
          average_weekly_minutes: averageWeeklyMinutes,
          available_minutes: availableMinutes,
          utilization_pct: utilization,
          active_weeks: activeWeeks,
          history_weeks: CAPACITY_HISTORY_WEEKS
        }
      };
    });
  }

  return {
    buildFinancialReviewInsights,
    forecastBudgetBurn,
    forecastCapacityPlans
  };
});
