(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RelayOperationsReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function count(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
  }

  function buildOperationsReport(summary, generatedAt = new Date()) {
    const timestamp = new Date(generatedAt);
    if (!Number.isFinite(timestamp.getTime())) throw new TypeError("Report time must be a valid date.");

    const metrics = {
      activeImplementations: count(summary.activeImplementations),
      openTasks: count(summary.openTasks),
      blockedTasks: count(summary.blockedTasks),
      overdueTasks: count(summary.overdueTasks),
      implementationsMissingInputs: count(summary.implementationsMissingInputs),
      pendingApprovals: count(summary.pendingApprovals),
      failedSyncs: count(summary.failedSyncs),
      failedDeliveries: count(summary.failedDeliveries)
    };
    const attention = [];
    if (metrics.blockedTasks) attention.push(`${metrics.blockedTasks} blocked task${metrics.blockedTasks === 1 ? "" : "s"} need review.`);
    if (metrics.overdueTasks) attention.push(`${metrics.overdueTasks} overdue task${metrics.overdueTasks === 1 ? "" : "s"} need an owner-reviewed next step.`);
    if (metrics.implementationsMissingInputs) {
      attention.push(`${metrics.implementationsMissingInputs} implementation${metrics.implementationsMissingInputs === 1 ? "" : "s"} have missing required customer information.`);
    }
    if (metrics.pendingApprovals) attention.push(`${metrics.pendingApprovals} external action${metrics.pendingApprovals === 1 ? "" : "s"} await approval or delivery.`);
    if (metrics.failedSyncs) attention.push(`${metrics.failedSyncs} integration sync${metrics.failedSyncs === 1 ? "" : "s"} need recovery.`);
    if (metrics.failedDeliveries) attention.push(`${metrics.failedDeliveries} notification ${metrics.failedDeliveries === 1 ? "delivery" : "deliveries"} need review.`);
    if (!attention.length) attention.push("No blockers, overdue work, missing inputs, or failed connections were recorded in this snapshot.");

    const date = timestamp.toISOString();
    const shareText = [
      `Relay operations snapshot · ${date.slice(0, 10)}`,
      `Active implementations: ${metrics.activeImplementations}`,
      `Open tasks: ${metrics.openTasks} (${metrics.blockedTasks} blocked, ${metrics.overdueTasks} overdue)`,
      `Implementations with missing required customer information: ${metrics.implementationsMissingInputs}`,
      `External actions awaiting approval or delivery: ${metrics.pendingApprovals}`,
      `Integration sync failures: ${metrics.failedSyncs}`,
      `Notification delivery failures: ${metrics.failedDeliveries}`,
      "Aggregate operational counts only; no customer names, credentials, or financial data."
    ].join("\n");

    return { generatedAt: date, metrics, attention, shareText };
  }

  function compareOperationsBaseline(currentMetrics, baselineMetrics) {
    if (!currentMetrics || !baselineMetrics) return [];
    const labels = {
      activeImplementations: "Active implementations",
      openTasks: "Open tasks",
      blockedTasks: "Blocked tasks",
      overdueTasks: "Overdue tasks",
      implementationsMissingInputs: "Missing required information",
      pendingApprovals: "Actions awaiting review",
      failedSyncs: "Integration sync failures",
      failedDeliveries: "Notification delivery failures"
    };
    return Object.entries(labels).map(([key, label]) => {
      const current = count(currentMetrics[key]);
      const baseline = count(baselineMetrics[key]);
      return { key, label, baseline, current, change: current - baseline };
    });
  }

  return { buildOperationsReport, compareOperationsBaseline };
});
