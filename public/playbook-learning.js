"use strict";

(function (root, factory) {
  const learning = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = learning;
  if (root) {
    root.RelayPlaybookLearning = learning;
    if (root.window) root.window.RelayPlaybookLearning = learning;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MIN_COMPARABLE_IMPLEMENTATIONS = 5;
  const MIN_REPEATED_IMPLEMENTATIONS = 3;
  const STAGE_ORDER = ["kickoff", "configuration", "testing", "launch", "hypercare", "complete"];
  const WAIT_CATEGORY_LABELS = Object.freeze({
    customer_input: "Customer input",
    external_approval: "External approval",
    access_or_data: "Access or data",
    internal_handoff: "Internal handoff",
    technical_dependency: "Technical dependency",
    other: "Other"
  });
  const STAGE_LABELS = Object.freeze({
    kickoff: "Kickoff",
    configuration: "Configuration",
    testing: "Testing",
    launch: "Launch",
    hypercare: "Hypercare",
    complete: "Complete"
  });
  const asId = (value) => String(value ?? "");

  function timestamp(value) {
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : null;
  }

  function median(values) {
    const sorted = values.filter(Number.isFinite).sort((left, right) => left - right);
    if (!sorted.length) return null;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function stageDurations(cohort, transitions) {
    const samples = new Map();
    const cohortById = new Map(cohort.map((item) => [asId(item.id), item]));
    const grouped = new Map();
    for (const transition of transitions) {
      const implementationId = asId(transition.implementationId);
      if (!cohortById.has(implementationId)) continue;
      const items = grouped.get(implementationId) || [];
      items.push(transition);
      grouped.set(implementationId, items);
    }

    for (const [implementationId, implementation] of cohortById) {
      const ordered = (grouped.get(implementationId) || [])
        .map((item) => ({ ...item, at: timestamp(item.at) }))
        .filter((item) => item.at !== null && STAGE_ORDER.includes(item.fromStage)
          && STAGE_ORDER.includes(item.toStage) && item.fromStage !== item.toStage)
        .sort((left, right) => left.at - right.at);
      let currentStage = "kickoff";
      let enteredAt = timestamp(implementation.createdAt);
      for (const item of ordered) {
        if (item.fromStage !== currentStage) {
          currentStage = item.toStage;
          enteredAt = item.at;
          continue;
        }
        const fromIndex = STAGE_ORDER.indexOf(item.fromStage);
        const toIndex = STAGE_ORDER.indexOf(item.toStage);
        const days = enteredAt === null ? null : (item.at - enteredAt) / 86400000;
        if (toIndex === fromIndex + 1 && days !== null && days >= 0 && days <= 365) {
          const values = samples.get(item.fromStage) || [];
          values.push({ implementationId, days });
          samples.set(item.fromStage, values);
        }
        currentStage = item.toStage;
        enteredAt = item.at;
      }
    }

    return {
      samples: [...samples.values()].flat(),
      metrics: [...samples.entries()]
        .map(([stage, values]) => ({
        stage,
        label: STAGE_LABELS[stage],
        sampleSize: values.length,
        medianDays: median(values.map((item) => item.days)),
        implementationCount: new Set(values.map((item) => item.implementationId)).size
        }))
        .sort((left, right) => STAGE_ORDER.indexOf(left.stage) - STAGE_ORDER.indexOf(right.stage))
    };
  }

  function taskEvidence(cohort, events) {
    const cohortIds = new Set(cohort.map((item) => asId(item.id)));
    const grouped = new Map();
    for (const event of events) {
      const implementationId = asId(event.implementationId);
      if (!cohortIds.has(implementationId) || !event.taskId) continue;
      const key = `${implementationId}:${event.taskId}`;
      const items = grouped.get(key) || [];
      items.push(event);
      grouped.set(key, items);
    }

    const waits = new Map();
    const rework = new Map();
    for (const items of grouped.values()) {
      items.sort((left, right) => (timestamp(left.at) || 0) - (timestamp(right.at) || 0));
      let openWait = null;
      for (const event of items) {
        if (event.statusBefore === "done" && event.status && event.status !== "done") {
          const stage = STAGE_ORDER.includes(event.stage) ? event.stage : "unknown";
          const value = rework.get(stage) || new Set();
          value.add(asId(event.implementationId));
          rework.set(stage, value);
        }
        const eventAt = timestamp(event.at);
        if (eventAt === null) continue;
        if (event.blockedBefore === false && event.isBlocked === true) {
          if (!WAIT_CATEGORY_LABELS[event.blockerCategory]) continue;
          openWait = {
            startedAt: eventAt,
            implementationId: asId(event.implementationId),
            category: event.blockerCategory,
            stage: STAGE_ORDER.includes(event.stage) ? event.stage : "unknown"
          };
        } else if (event.blockedBefore === true && event.isBlocked === false && openWait) {
          const durationDays = (eventAt - openWait.startedAt) / 86400000;
          if (durationDays >= 0 && durationDays <= 365) {
            const key = openWait.category;
            const values = waits.get(key) || [];
            values.push({ ...openWait, durationDays });
            waits.set(key, values);
          }
          openWait = null;
        }
      }
    }

    return {
      waits: [...waits.entries()].map(([category, values]) => ({
        category,
        label: WAIT_CATEGORY_LABELS[category],
        waitCount: values.length,
        implementationCount: new Set(values.map((item) => item.implementationId)).size,
        medianDays: median(values.map((item) => item.durationDays))
      })).sort((left, right) => right.implementationCount - left.implementationCount
        || left.category.localeCompare(right.category)),
      rework: [...rework.entries()].map(([stage, implementations]) => ({
        stage,
        label: STAGE_LABELS[stage] || "Unspecified stage",
        implementationCount: implementations.size
      })).sort((left, right) => right.implementationCount - left.implementationCount
        || left.stage.localeCompare(right.stage))
    };
  }

  function buildPlaybookLearningReport({
    templateId = null,
    revision = null,
    comparableSince = "",
    cohort = [],
    transitions = [],
    taskEvents = [],
    customerPulses = []
  } = {}) {
    const comparableCount = Array.isArray(cohort) ? cohort.length : 0;
    const base = {
      templateId,
      revision,
      comparableSince,
      minimumSampleSize: MIN_COMPARABLE_IMPLEMENTATIONS,
      comparableCount,
      status: comparableCount < MIN_COMPARABLE_IMPLEMENTATIONS
        ? "insufficient_evidence" : "evidence_ready",
      stageTiming: [],
      waitingReasons: [],
      rework: [],
      customerSupport: { responseCount: 0, implementationCount: 0, counts: {} },
      recommendations: [],
      templateChanged: false
    };
    if (comparableCount < MIN_COMPARABLE_IMPLEMENTATIONS) return base;

    const stageEvidence = stageDurations(cohort, transitions);
    const stageTiming = stageEvidence.metrics;
    const evidence = taskEvidence(cohort, taskEvents);
    const pulseCounts = {};
    const pulseImplementations = new Set();
    const supportImplementations = new Set();
    let responseCount = 0;
    let supportResponseCount = 0;
    for (const pulse of customerPulses) {
      if (!cohort.some((item) => asId(item.id) === asId(pulse.implementationId))) continue;
      if (!["on_track", "some_concerns", "unsure", "need_support"].includes(pulse.response)) continue;
      pulseCounts[pulse.response] = (pulseCounts[pulse.response] || 0) + 1;
      pulseImplementations.add(asId(pulse.implementationId));
      responseCount += 1;
      if (pulse.response !== "on_track") {
        supportResponseCount += 1;
        supportImplementations.add(asId(pulse.implementationId));
      }
    }

    const cohortMedian = median(stageEvidence.samples.map((item) => item.days));
    const recommendations = [];
    if (cohortMedian !== null) {
      for (const metric of stageTiming) {
        if (metric.implementationCount < MIN_COMPARABLE_IMPLEMENTATIONS
          || metric.medianDays < Math.max(2, cohortMedian * 1.5)) continue;
        recommendations.push({
          id: `stage-${metric.stage}`,
          title: `Review the ${metric.label.toLowerCase()} handoff`,
          explanation: `The median time in ${metric.label.toLowerCase()} was ${metric.medianDays.toFixed(1)} days, compared with ${cohortMedian.toFixed(1)} days across measured stages.`,
          evidence: `${metric.implementationCount} completed comparable implementations; stage-gate audit history.`,
          requiresHumanReview: true
        });
      }
    }
    for (const item of evidence.waits) {
      if (item.implementationCount < MIN_REPEATED_IMPLEMENTATIONS) continue;
      recommendations.push({
        id: `wait-${item.category}`,
        title: `Review the ${item.label.toLowerCase()} handoff`,
        explanation: `${item.label} waits appeared in ${item.implementationCount} of ${comparableCount} comparable implementations; median recorded wait was ${item.medianDays.toFixed(1)} days.`,
        evidence: `${item.waitCount} closed blocked-task intervals; task stage and reason category from workspace records.`,
        requiresHumanReview: true
      });
    }
    for (const item of evidence.rework) {
      if (item.implementationCount < MIN_REPEATED_IMPLEMENTATIONS) continue;
      recommendations.push({
        id: `rework-${item.stage}`,
        title: `Review acceptance in ${item.label.toLowerCase()}`,
        explanation: `A task returned from done to active in ${item.implementationCount} of ${comparableCount} comparable implementations.`,
        evidence: `Task status-transition events; grouped by implementation stage.`,
        requiresHumanReview: true
      });
    }
    if (supportImplementations.size >= MIN_REPEATED_IMPLEMENTATIONS) {
      recommendations.push({
        id: "customer-support",
        title: "Review the customer support handoff",
        explanation: `Voluntary confidence pulses recorded a concern, uncertainty, or support request in ${supportImplementations.size} of ${comparableCount} comparable implementations.`,
        evidence: `${supportResponseCount} active, consented pulse responses across ${pulseImplementations.size} implementations. Pulse responses are support signals, not a customer score or success measure.`,
        requiresHumanReview: true
      });
    }

    return {
      ...base,
      stageTiming,
      waitingReasons: evidence.waits,
      rework: evidence.rework,
      customerSupport: {
        responseCount,
        implementationCount: pulseImplementations.size,
        counts: pulseCounts
      },
      recommendations: recommendations.slice(0, 5)
    };
  }

  return Object.freeze({
    MIN_COMPARABLE_IMPLEMENTATIONS,
    MIN_REPEATED_IMPLEMENTATIONS,
    WAIT_CATEGORY_LABELS,
    STAGE_LABELS,
    buildPlaybookLearningReport
  });
});
