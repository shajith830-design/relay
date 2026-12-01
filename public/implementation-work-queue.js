"use strict";

(() => {
  function dateOffset(dateValue, today) {
    if (typeof dateValue !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return null;
    const date = new Date(`${dateValue}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateValue) return null;
    const current = new Date(`${today}T00:00:00.000Z`);
    if (!Number.isFinite(current.getTime())) return null;
    return Math.round((date.getTime() - current.getTime()) / 86400000);
  }

  function buildImplementationWorkQueue({
    tasks = [],
    members = [],
    teamWorkload = [],
    features = {},
    canAssign = false,
    totalOpenTasks,
    today = new Date().toISOString().slice(0, 10),
    limit = 8
  } = {}) {
    const taskList = Array.isArray(tasks) ? tasks.filter((task) => task?.status !== "done") : [];
    const memberList = Array.isArray(members)
      ? members.filter((member) => member && member.role !== "executive_viewer")
      : [];
    const workloadByMember = new Map((Array.isArray(teamWorkload) ? teamWorkload : [])
      .map((item) => [Number(item.id), Number(item.open_tasks) || 0]));
    const availableOwners = canAssign && workloadByMember.size ? memberList
      .filter((member) => Number.isSafeInteger(Number(member.id)) && Number(member.id) > 0
        && workloadByMember.has(Number(member.id)))
      .map((member) => ({
        id: Number(member.id),
        email: String(member.email || ""),
        openTasks: workloadByMember.get(Number(member.id))
      }))
      .sort((left, right) => left.openTasks - right.openTasks
        || left.email.localeCompare(right.email))
      : [];

    const ranked = taskList.map((task) => {
      const dueDays = dateOffset(task.due_at, today);
      const launchDays = dateOffset(task.target_launch_date, today);
      const waitingOn = features.dependencies ? String(task.waiting_on || "").trim() : "";
      const blocked = Boolean(features.blockers && task.is_blocked);
      const unassigned = task.assignee_user_id === null || task.assignee_user_id === undefined
        || task.assignee_user_id === "";
      const customerOwned = task.responsible_party === "client";
      const launchPast = launchDays !== null && launchDays < 0;
      const dueSoon = dueDays !== null && dueDays >= 0 && dueDays <= 3;
      const launchSoon = launchDays !== null && launchDays >= 0 && launchDays <= 7;
      const priority = waitingOn ? 6
        : blocked ? 0
          : dueDays !== null && dueDays < 0 ? 1
            : launchPast ? 2
              : dueSoon ? 3
                : launchSoon ? 4
                  : unassigned ? 5 : 6;
      const riskLevel = blocked || (dueDays !== null && dueDays < 0) || launchPast
        ? "high"
        : waitingOn || dueSoon || launchSoon ? "medium" : "low";
      const reasons = [];
      if (blocked) reasons.push(`Blocked: ${String(task.blocker_reason || "A blocker is recorded.")}`);
      if (dueDays !== null && dueDays < 0) {
        reasons.push(`Due ${Math.abs(dueDays)} ${Math.abs(dueDays) === 1 ? "day" : "days"} overdue.`);
      }
      if (launchPast) reasons.push("Target launch date has passed with work still open.");
      if (waitingOn) reasons.push(`Waiting on prerequisite: ${waitingOn}.`);
      if (dueSoon) reasons.push(dueDays === 0 ? "Due today." : `Due in ${dueDays} ${dueDays === 1 ? "day" : "days"}.`);
      if (!waitingOn && unassigned) {
        reasons.push(customerOwned ? "Customer-owned task; Relay owner suggestion omitted." : "No workspace member is assigned.");
      }
      if (launchSoon && !launchPast) {
        reasons.push(launchDays === 0 ? "Target launch is today." : `Target launch in ${launchDays} ${launchDays === 1 ? "day" : "days"}.`);
      }
      if (!reasons.length) reasons.push("Ready for the next planned step.");

      const suggestedOwner = canAssign && unassigned && !customerOwned && !waitingOn
        ? availableOwners[0] || null
        : null;
      if (suggestedOwner) {
        reasons.push(`Owner suggestion is based on the lowest open-task count (${suggestedOwner.openTasks}); confirm role fit before assigning.`);
      }

      const nextAction = waitingOn
        ? "Complete the prerequisite first; this task remains queued."
        : blocked
          ? String(task.blocker_next_action || "Review the recorded blocker and agree on a next step.")
          : dueDays !== null && dueDays < 0
            ? "Review the schedule and confirm the next step with its current owner."
            : launchPast
              ? "Review remaining work and decide whether the launch target needs to change."
              : suggestedOwner
                ? `Review the suggestion, then assign to ${suggestedOwner.email} if appropriate.`
                : customerOwned && unassigned
                  ? "Confirm the customer contact responsible for this task."
                  : dueSoon
                    ? "Check progress before the due date."
                    : "Review the next step with its current owner.";

      return {
        taskId: Number(task.task_id ?? task.id),
        implementationId: Number(task.implementation_id),
        customerName: String(task.customer_name || ""),
        title: String(task.title || "Untitled task"),
        status: String(task.status || "not_started"),
        dueAt: String(task.due_at || ""),
        dueDays,
        priority,
        riskLevel,
        stateLabel: waitingOn ? "Waiting on prerequisite"
          : blocked ? "Blocked"
            : dueDays !== null && dueDays < 0 ? "Overdue"
              : launchPast ? "Launch at risk"
                : dueSoon ? "Due soon"
                  : unassigned ? "Needs owner" : "Ready",
        reason: reasons.join(" "),
        nextAction,
        suggestedOwner
      };
    }).sort((left, right) => left.priority - right.priority
      || (left.dueDays ?? Number.MAX_SAFE_INTEGER) - (right.dueDays ?? Number.MAX_SAFE_INTEGER)
      || left.customerName.localeCompare(right.customerName)
      || left.taskId - right.taskId);

    const safeLimit = Number.isInteger(limit) ? Math.max(0, Math.min(limit, 50)) : 8;
    const total = Number.isFinite(Number(totalOpenTasks))
      ? Math.max(ranked.length, Number(totalOpenTasks))
      : ranked.length;
    return {
      items: ranked.slice(0, safeLimit),
      total,
      scannedCount: ranked.length,
      truncated: total > ranked.length,
      highRiskCount: ranked.filter((item) => item.riskLevel === "high").length,
      waitingCount: ranked.filter((item) => item.stateLabel === "Waiting on prerequisite").length
    };
  }

  const api = { buildImplementationWorkQueue };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.RelayImplementationWorkQueue = api;
})();
