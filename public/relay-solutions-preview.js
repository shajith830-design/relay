"use strict";

(() => {
  const tabs = [...document.querySelectorAll("[data-solutions-view]")];
  if (!tabs.length) return;

  const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));
  const preview = document.querySelector(".solutions-preview");
  let activeTab = 0;

  function selectView(index, { focus = false } = {}) {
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
    tab.addEventListener("click", () => selectView(index));
    tab.addEventListener("keydown", (event) => {
      let nextIndex;
      if (event.key === "ArrowRight") nextIndex = (activeTab + 1) % tabs.length;
      if (event.key === "ArrowLeft") nextIndex = (activeTab - 1 + tabs.length) % tabs.length;
      if (event.key === "Home") nextIndex = 0;
      if (event.key === "End") nextIndex = tabs.length - 1;
      if (nextIndex === undefined) return;
      event.preventDefault();
      selectView(nextIndex, { focus: true });
    });
  });

  document.querySelectorAll("[data-solutions-view-select]").forEach((button) => {
    button.addEventListener("click", () => {
      const index = tabs.findIndex((tab) => tab.dataset.solutionsView === button.dataset.solutionsViewSelect);
      if (index < 0) return;
      selectView(index);
      preview.scrollIntoView({
        block: "center",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
      });
      tabs[index].focus({ preventScroll: true });
    });
  });
})();
