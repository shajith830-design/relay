"use strict";

(() => {
  const preview = document.querySelector("[data-circuit-preview]");
  if (preview) {
    const tabs = [...preview.querySelectorAll('[role="tab"]')];
    const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));
    const reviewState = preview.querySelector("[data-review-state-label]");
    const reviewPill = preview.querySelector("[data-review-pill]");
    const reviewButton = preview.querySelector("[data-advance-review]");
    const states = ["Pending", "Reviewed", "Approved"];
    let activeTab = 0;
    let activeReviewState = 0;

    function selectTab(index, { focus = false } = {}) {
      activeTab = index;
      tabs.forEach((tab, tabIndex) => {
        const selected = tabIndex === index;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        panels[tabIndex].hidden = !selected;
      });
      if (focus) tabs[index].focus();
    }

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => selectTab(index));
      tab.addEventListener("keydown", (event) => {
        let nextIndex;
        if (event.key === "ArrowRight") nextIndex = (activeTab + 1) % tabs.length;
        if (event.key === "ArrowLeft") nextIndex = (activeTab - 1 + tabs.length) % tabs.length;
        if (event.key === "Home") nextIndex = 0;
        if (event.key === "End") nextIndex = tabs.length - 1;
        if (nextIndex === undefined) return;
        event.preventDefault();
        selectTab(nextIndex, { focus: true });
      });
    });

    reviewButton?.addEventListener("click", () => {
      if (activeReviewState >= states.length - 1) return;
      activeReviewState += 1;
      const state = states[activeReviewState];
      preview.dataset.reviewState = state.toLowerCase();
      reviewState.textContent = state;
      reviewPill.textContent = state === "Approved" ? state : `${state} review`;
      reviewButton.textContent = state === "Reviewed" ? "Approve review" : "Approved";
      reviewButton.disabled = state === "Approved";
    });
  }

  const flowTabs = [...document.querySelectorAll("[data-flow-step]")];
  if (!flowTabs.length) return;

  const flowPanel = document.getElementById("home-flow-panel");
  const flowTitle = flowPanel.querySelector("[data-flow-title]");
  const flowDescription = flowPanel.querySelector("[data-flow-description]");
  const flowCopy = {
    kickoff: {
      title: "Start with a plan everyone can follow.",
      description: "Set the milestones, owners, and prerequisites for the customer’s first steps."
    },
    handoff: {
      title: "Bring the right people into the work.",
      description: "Give teammates and customer contacts a clear next action and a shared place to track it."
    },
    readiness: {
      title: "See what still needs attention.",
      description: "Keep open requests, risks, and required checks visible as the implementation moves forward."
    },
    golive: {
      title: "Review the path to launch.",
      description: "Bring progress and readiness evidence together for your team’s go-live review."
    }
  };
  let activeFlowTab = 0;

  function selectFlowTab(index, { focus = false } = {}) {
    activeFlowTab = index;
    const tab = flowTabs[index];
    flowTabs.forEach((item, tabIndex) => {
      const selected = tabIndex === index;
      item.setAttribute("aria-selected", String(selected));
      item.tabIndex = selected ? 0 : -1;
    });
    flowPanel.setAttribute("aria-labelledby", tab.id);
    flowTitle.textContent = flowCopy[tab.dataset.flowStep].title;
    flowDescription.textContent = flowCopy[tab.dataset.flowStep].description;
    flowPanel.dataset.activeStep = tab.dataset.flowStep;
    if (focus) tab.focus();
  }

  flowTabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectFlowTab(index));
    tab.addEventListener("keydown", (event) => {
      let nextIndex;
      if (event.key === "ArrowRight") nextIndex = (activeFlowTab + 1) % flowTabs.length;
      if (event.key === "ArrowLeft") nextIndex = (activeFlowTab - 1 + flowTabs.length) % flowTabs.length;
      if (event.key === "Home") nextIndex = 0;
      if (event.key === "End") nextIndex = flowTabs.length - 1;
      if (nextIndex === undefined) return;
      event.preventDefault();
      selectFlowTab(nextIndex, { focus: true });
    });
  });
})();
