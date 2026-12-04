"use strict";

function criticalPathTaskIds(tasks, dependencies) {
  const openTasks = tasks.filter((task) => task.status !== "done");
  if (!openTasks.length) return new Set();

  const taskById = new Map(openTasks.map((task) => [Number(task.id), task]));
  const successors = new Map([...taskById.keys()].map((id) => [id, []]));
  const indegree = new Map([...taskById.keys()].map((id) => [id, 0]));
  for (const dependency of dependencies) {
    const taskId = Number(dependency.implementation_step_id ?? dependency.step_id);
    const prerequisiteId = Number(dependency.depends_on_step_id ?? dependency.dependsOnStepId);
    if (!taskById.has(taskId) || !taskById.has(prerequisiteId)) continue;
    successors.get(prerequisiteId).push(taskId);
    indegree.set(taskId, indegree.get(taskId) + 1);
  }

  const queue = [...indegree].filter(([, count]) => count === 0).map(([id]) => id);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const successor of successors.get(id)) {
      indegree.set(successor, indegree.get(successor) - 1);
      if (indegree.get(successor) === 0) queue.push(successor);
    }
  }
  if (order.length !== openTasks.length) throw new Error("Implementation task prerequisites contain a cycle.");

  const duration = (id) => {
    const days = Number(taskById.get(id).estimated_duration_days ?? taskById.get(id).estimatedDurationDays ?? 1);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      throw new RangeError("Task duration must be a whole number from 1 to 3650 days.");
    }
    return days;
  };
  const longestTo = new Map();
  for (const id of order) {
    const longestPrerequisite = dependencies
      .filter((dependency) => Number(dependency.implementation_step_id ?? dependency.step_id) === id)
      .map((dependency) => Number(dependency.depends_on_step_id ?? dependency.dependsOnStepId))
      .filter((prerequisiteId) => longestTo.has(prerequisiteId))
      .reduce((longest, prerequisiteId) => Math.max(longest, longestTo.get(prerequisiteId)), 0);
    longestTo.set(id, longestPrerequisite + duration(id));
  }

  const longestFrom = new Map();
  for (const id of [...order].reverse()) {
    const longestSuccessor = successors.get(id)
      .reduce((longest, successorId) => Math.max(longest, longestFrom.get(successorId)), 0);
    longestFrom.set(id, duration(id) + longestSuccessor);
  }

  const totalDuration = Math.max(...longestTo.values());
  return new Set([...taskById.keys()].filter((id) =>
    longestTo.get(id) + longestFrom.get(id) - duration(id) === totalDuration));
}

function overdueCriticalClientTaskIds(tasks, dependencies, utcDate) {
  const critical = criticalPathTaskIds(tasks, dependencies);
  return new Set(tasks.filter((task) =>
    critical.has(Number(task.id))
    && task.status !== "done"
    && task.responsible_party === "client"
    && typeof task.due_at === "string"
    && /^\d{4}-\d{2}-\d{2}$/.test(task.due_at)
    && task.due_at < utcDate
  ).map((task) => Number(task.id)));
}

function parseUtcDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

function daysBetween(start, end) {
  const startDate = parseUtcDate(start);
  const endDate = parseUtcDate(end);
  if (!startDate || !endDate) return null;
  return Math.round((endDate.getTime() - startDate.getTime()) / 86400000);
}

function calculateDelayEconomics({
  baseline,
  targetLaunchDate,
  projectedGoLiveDate,
  shiftHistory,
  tasks,
  dependencies,
  asOfDate,
  financialAvailable,
  timeTotals
}) {
  if (!parseUtcDate(asOfDate)) throw new RangeError("The delay-economics reference date must be a valid UTC date.");

  let forecast;
  try {
    const criticalIds = criticalPathTaskIds(tasks, dependencies);
    const openCriticalTasks = tasks.filter((task) =>
      criticalIds.has(Number(task.id)) && task.status !== "done");
    const dueDates = openCriticalTasks.map((task) => parseUtcDate(task.due_at));
    const validDueDates = dueDates.filter(Boolean);
    const overdueCount = validDueDates.filter((date) =>
      date.toISOString().slice(0, 10) < asOfDate).length;
    const dueSoonCount = validDueDates.filter((date) => {
      const dueDate = date.toISOString().slice(0, 10);
      return dueDate >= asOfDate && daysBetween(asOfDate, dueDate) <= 7;
    }).length;
    const blockedCount = openCriticalTasks.filter((task) => task.is_blocked === true).length;
    const missingDueDateCount = openCriticalTasks.length - validDueDates.length;
    const status = !openCriticalTasks.length ? "completed"
      : overdueCount || blockedCount ? "at_risk"
        : missingDueDateCount ? "insufficient_data"
          : dueSoonCount ? "watch" : "no_near_term_signal";
    forecast = {
      status,
      criticalTaskCount: criticalIds.size,
      openCriticalTaskCount: openCriticalTasks.length,
      overdueCount,
      blockedCount,
      dueSoonCount,
      missingDueDateCount
    };
  } catch (error) {
    if (!(error instanceof RangeError)
      && !(error instanceof Error && error.message === "Implementation task prerequisites contain a cycle.")) {
      throw error;
    }
    forecast = {
      status: "unavailable",
      reason: error.message,
      criticalTaskCount: 0,
      openCriticalTaskCount: 0,
      overdueCount: 0,
      blockedCount: 0,
      dueSoonCount: 0,
      missingDueDateCount: 0
    };
  }

  let deliveryCost = null;
  if (financialAvailable) {
    const loggedMinutes = Number(timeTotals.logged_minutes);
    const deliveryCostAmount = Number(timeTotals.delivery_cost);
    const unpricedMinutes = Number(timeTotals.unpriced_minutes);
    if (![loggedMinutes, deliveryCostAmount, unpricedMinutes].every(Number.isFinite)) {
      throw new RangeError("Time-entry totals must be finite numbers.");
    }
    deliveryCost = {
      recordedCost: Math.round(deliveryCostAmount * 100) / 100,
      loggedMinutes,
      unpricedMinutes
    };
  }

  const shiftDays = Number(shiftHistory.confirmed_shift_days);
  const shiftedTaskCount = Number(shiftHistory.shifted_task_count);
  if (![shiftDays, shiftedTaskCount].every(Number.isFinite)) {
    throw new RangeError("Recorded schedule shift totals must be finite numbers.");
  }

  return {
    baseline: baseline ? {
      date: baseline.baseline_date,
      source: baseline.source,
      capturedAt: baseline.captured_at,
      sourceAuditId: baseline.source_audit_id || null
    } : null,
    targetLaunchDate: targetLaunchDate || "",
    projectedGoLiveDate: projectedGoLiveDate || "",
    targetOffsetDays: baseline ? daysBetween(baseline.baseline_date, targetLaunchDate) : null,
    projectedOffsetDays: baseline ? daysBetween(baseline.baseline_date, projectedGoLiveDate) : null,
    confirmedSlippage: {
      days: shiftDays,
      shiftedTaskCount,
      lastShiftDate: shiftHistory.last_shift_date || null
    },
    forecast,
    asOfDate,
    deliveryCost
  };
}

module.exports = {
  calculateDelayEconomics,
  criticalPathTaskIds,
  overdueCriticalClientTaskIds
};
