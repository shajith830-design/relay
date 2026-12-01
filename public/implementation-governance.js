"use strict";

(() => {
  const asText = (value) => String(value ?? "").trim();

  function assessLaunchReadiness(implementation = {}) {
    const steps = Array.isArray(implementation.steps) ? implementation.steps : [];
    const requirements = Array.isArray(implementation.requirements) ? implementation.requirements : [];
    const stakeholders = Array.isArray(implementation.launchStakeholders) ? implementation.launchStakeholders : [];
    const risks = Array.isArray(implementation.launchRisks) ? implementation.launchRisks : [];
    const approvals = Array.isArray(implementation.approvals) ? implementation.approvals : [];
    const openSteps = steps.filter((step) => step.status !== "done");
    const missingRequirements = requirements.filter((item) => item.required && !asText(item.value));
    const unresolvedRisks = risks.filter((risk) => risk.status !== "resolved");
    const severeRisks = unresolvedRisks.filter((risk) => ["high", "critical"].includes(risk.severity));
    const unresolvedStakeholders = stakeholders.filter((item) => item.approval_status !== "approved");
    const requiredApprovals = approvals.filter((item) =>
      ["kickoff", "configuration", "testing", "launch"].includes(item.stage_gate)
    );
    const unapprovedApprovals = requiredApprovals.filter((item) => item.status !== "approved");

    const checks = [
      {
        id: "tasks",
        label: "Implementation tasks",
        state: steps.length > 0 && openSteps.length === 0 ? "passed" : "blocked",
        detail: steps.length
          ? `${steps.length - openSteps.length} of ${steps.length} tasks complete${openSteps.length ? `; ${openSteps.length} remain` : ""}.`
          : "No implementation tasks are recorded."
      },
      {
        id: "customer-information",
        label: "Required customer information",
        state: missingRequirements.length ? "blocked" : "passed",
        detail: missingRequirements.length
          ? `Still needed: ${missingRequirements.map((item) => asText(item.name)).join(", ")}.`
          : "All configured required information has been received."
      },
      {
        id: "acceptance",
        label: "Acceptance evidence",
        state: asText(implementation.success_criteria)
          && asText(implementation.test_plan)
          && implementation.acceptance_status === "accepted"
          ? "passed"
          : "blocked",
        detail: implementation.acceptance_status === "accepted"
          && asText(implementation.success_criteria)
          && asText(implementation.test_plan)
          ? "Success criteria, test plan, and customer acceptance are recorded."
          : implementation.acceptance_status === "not_accepted"
            ? "Acceptance is marked not accepted."
            : "Record success criteria and a test plan, then confirm customer acceptance."
      },
      {
        id: "training",
        label: "Customer training",
        state: implementation.training_status === "complete" ? "passed" : "blocked",
        detail: implementation.training_status === "complete"
          ? "Training is marked complete."
          : `Training status is ${asText(implementation.training_status) || "not recorded"}.`
      },
      {
        id: "support-and-rollback",
        label: "Support and rollback",
        state: asText(implementation.support_owner_name)
          && asText(implementation.support_owner_email)
          && asText(implementation.rollback_plan)
          ? "passed"
          : "blocked",
        detail: asText(implementation.support_owner_name)
          && asText(implementation.support_owner_email)
          && asText(implementation.rollback_plan)
          ? "Support owner, contact email, and rollback plan are recorded."
          : "A named support owner, contact email, and rollback plan are required."
      },
      {
        id: "stakeholders",
        label: "Tracked stakeholders",
        state: unresolvedStakeholders.length ? "blocked" : stakeholders.length ? "passed" : "review",
        detail: unresolvedStakeholders.length
          ? `${unresolvedStakeholders.length} tracked stakeholder approval${unresolvedStakeholders.length === 1 ? " is" : "s are"} not approved.`
          : stakeholders.length
            ? "All tracked stakeholders are approved."
            : "No stakeholders are configured; confirm whether any customer approvals are required."
      },
      {
        id: "stage-approvals",
        label: "Stage-gate approvals",
        state: unapprovedApprovals.length ? "blocked" : requiredApprovals.length ? "passed" : "review",
        detail: unapprovedApprovals.length
          ? `${unapprovedApprovals.length} required approval${unapprovedApprovals.length === 1 ? " is" : "s are"} pending or rejected.`
          : requiredApprovals.length
            ? "All configured approvals through launch are approved."
            : "No stage-gate approvals are configured; confirm whether any are required."
      },
      {
        id: "risks",
        label: "Open launch risks",
        state: severeRisks.length ? "blocked" : unresolvedRisks.length ? "review" : "passed",
        detail: severeRisks.length
          ? `${severeRisks.length} unresolved high-severity risk${severeRisks.length === 1 ? "" : "s"} need review.`
          : unresolvedRisks.length
            ? `${unresolvedRisks.length} lower-severity risk${unresolvedRisks.length === 1 ? "" : "s"} remain open for human review.`
            : "No unresolved risks are recorded."
      },
      {
        id: "scope-baseline",
        label: "Scope baseline",
        state: asText(implementation.sow_scope) && asText(implementation.sow_milestones) ? "passed" : "blocked",
        detail: asText(implementation.sow_scope) && asText(implementation.sow_milestones)
          ? "Agreed scope and milestones are recorded for the launch baseline."
          : "Record the agreed scope and milestones so the launch can be checked against its baseline."
      }
    ];
    const blockers = checks.filter((check) => check.state === "blocked");
    const reviews = checks.filter((check) => check.state === "review");
    const status = blockers.length ? "blocked" : reviews.length ? "review_required" : "evidence_complete";
    return {
      status,
      humanDecisionRequired: true,
      summary: status === "evidence_complete"
        ? "Evidence checks are complete. A person must still approve the launch decision."
        : status === "review_required"
          ? "No hard blockers were found, but some items need human review before deciding."
          : `${blockers.length} evidence check${blockers.length === 1 ? "" : "s"} need attention before launch.`,
      checks,
      blockerCount: blockers.length,
      reviewCount: reviews.length,
      passedCount: checks.length - blockers.length - reviews.length
    };
  }

  function summarizeScopeImpact(implementation = {}, selectedTaskIds = []) {
    const ids = new Set((Array.isArray(selectedTaskIds) ? selectedTaskIds : []).map(String));
    const steps = (Array.isArray(implementation.steps) ? implementation.steps : [])
      .filter((step) => ids.has(String(step.id)));
    const coveredTaskIds = new Set();
    for (const order of Array.isArray(implementation.changeOrders) ? implementation.changeOrders : []) {
      if (!["draft", "pending_client", "approved"].includes(order.status)) continue;
      for (const taskId of Array.isArray(order.task_ids) ? order.task_ids : []) {
        coveredTaskIds.add(String(taskId));
      }
    }
    const coveredTasks = steps.filter((step) => coveredTaskIds.has(String(step.id)));
    return {
      taskCount: steps.length,
      estimatedWorkDays: steps.reduce((total, step) => {
        const duration = Number(step.estimated_duration_days);
        return total + (Number.isFinite(duration) && duration > 0 ? duration : 0);
      }, 0),
      targetLaunchDate: asText(implementation.target_launch_date),
      coveredTaskTitles: coveredTasks.map((step) => asText(step.title)),
      selectedTaskTitles: steps.map((step) => asText(step.title))
    };
  }

  function createScopeChangeDraft(implementation = {}, selectedTaskIds = []) {
    const selectedIds = new Set((Array.isArray(selectedTaskIds) ? selectedTaskIds : []).map(String));
    const steps = (Array.isArray(implementation.steps) ? implementation.steps : [])
      .filter((step) => selectedIds.has(String(step.id)));
    if (!steps.length) {
      return { title: "", description: "", taskIds: [], impact: summarizeScopeImpact(implementation) };
    }
    const impact = summarizeScopeImpact(implementation, steps.map((step) => step.id));
    const noun = steps.length === 1 ? "task" : "tasks";
    const taskEvidence = steps.map((step) => {
      const details = [
        asText(step.description),
        `Current status: ${asText(step.status) || "not recorded"}`,
        `Owner: ${asText(step.owner) || asText(step.assignee_email) || "not assigned"}`,
        `Recorded effort: ${Number(step.estimated_duration_days) > 0 ? `${Number(step.estimated_duration_days)} day(s)` : "not estimated"}`,
        asText(step.due_at) ? `Due: ${asText(step.due_at)}` : ""
      ].filter(Boolean);
      return `- ${asText(step.title) || "Untitled task"}: ${details.join("; ")}`;
    }).join("\n");
    const dateImpact = impact.targetLaunchDate
      ? `Current target launch date on file: ${impact.targetLaunchDate}.`
      : "No target launch date is recorded.";
    const description = [
      `Proposed additional work based on ${steps.length} selected implementation ${noun}:`,
      taskEvidence,
      `Recorded effort totals ${impact.estimatedWorkDays} task-day(s). This is a sum of task estimates, not a calendar-delay forecast.`,
      dateImpact,
      "Human review required: confirm contractual scope, exclusions, fee, and any timeline change. This draft has not been sent."
    ].join("\n").slice(0, 4000);
    return {
      title: `Additional scope: ${steps.length} ${noun}`,
      description,
      taskIds: steps.map((step) => Number(step.id)).filter(Number.isSafeInteger),
      impact
    };
  }

  const api = Object.freeze({ assessLaunchReadiness, summarizeScopeImpact, createScopeChangeDraft });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.RelayImplementationGovernance = api;
})();
