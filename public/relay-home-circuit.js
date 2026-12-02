"use strict";

(() => {
  const preview = document.querySelector("[data-circuit-preview]");
  if (!preview) return;

  const contacts = [...preview.querySelectorAll("[data-circuit-contact]")];
  const routeOptions = [...preview.querySelectorAll('input[name="circuit-route"]')];
  const state = { kyc: false, whatsapp: true, uat: false };
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const routeDetail = preview.querySelector("[data-circuit-route-detail]");
  const gateState = preview.querySelector("[data-circuit-gate-state]");
  const output = preview.querySelector("[data-circuit-output]");
  const summary = preview.querySelector("[data-circuit-summary]");
  const wires = [...preview.querySelectorAll("[data-circuit-wire]")];
  let pulseTimer;

  function selectedRoute() {
    return routeOptions.find((option) => option.checked)?.value || "standard";
  }

  function syncCircuit({ pulse = false } = {}) {
    const enterprise = selectedRoute() === "enterprise";
    const requiredContacts = enterprise ? ["kyc", "whatsapp", "uat"] : ["kyc", "whatsapp"];
    const openContacts = requiredContacts.filter((name) => !state[name]);
    const circuitClosed = openContacts.length === 0;

    contacts.forEach((contact) => {
      const name = contact.dataset.circuitContact;
      const bypassed = name === "uat" && !enterprise;
      const pressed = !bypassed && state[name];
      contact.disabled = bypassed;
      contact.setAttribute("aria-pressed", String(pressed));
      contact.classList.toggle("is-bypassed", bypassed);
      contact.classList.toggle("is-closed", pressed);
      contact.classList.toggle("is-open", !bypassed && !pressed);
      const label = contact.querySelector("[data-contact-state]");
      if (label) label.textContent = bypassed ? "Bypassed" : pressed ? "Closed" : "Open";
    });

    preview.dataset.circuitState = circuitClosed ? "ready" : "open";
    wires.forEach((wire, index) => {
      wire.classList.toggle("is-live", index === 0 || circuitClosed);
      wire.classList.toggle("is-open", index > 0 && !circuitClosed);
    });
    routeDetail.textContent = enterprise
      ? "Enterprise merchant · GSTIN + callback + UAT"
      : "Merchant setup · GSTIN + callback";
    gateState.textContent = `${requiredContacts.length} required contact${requiredContacts.length === 1 ? "" : "s"}`;
    summary.textContent = circuitClosed
      ? "CLOSED · READY FOR TEAM REVIEW"
      : `OPEN · ${openContacts.map((name) => ({
        kyc: "GST + KYC CHECK",
        whatsapp: "WHATSAPP CALLBACK",
        uat: "UAT SIGN-OFF"
      })[name]).join(" + ")} NEEDED`;
    output.textContent = circuitClosed
      ? "Closed circuit · ready for team review."
      : `Open circuit · complete ${openContacts.map((name) => ({
        kyc: "GSTIN and KYC verification",
        whatsapp: "the WhatsApp Business callback",
        uat: "sandbox UAT sign-off"
      })[name]).join(" and ")}.`;

    if (!circuitClosed) {
      window.clearTimeout(pulseTimer);
      preview.classList.remove("is-pulsing");
    } else if (pulse && !reducedMotion) {
      window.clearTimeout(pulseTimer);
      preview.classList.remove("is-pulsing");
      window.requestAnimationFrame(() => preview.classList.add("is-pulsing"));
      pulseTimer = window.setTimeout(() => preview.classList.remove("is-pulsing"), 1500);
    }
  }

  contacts.forEach((contact) => {
    contact.addEventListener("click", () => {
      const name = contact.dataset.circuitContact;
      if (contact.disabled || !Object.hasOwn(state, name)) return;
      const closing = !state[name];
      state[name] = closing;
      syncCircuit({ pulse: closing });
    });
  });

  routeOptions.forEach((option) => option.addEventListener("change", () => syncCircuit({ pulse: true })));
  preview.querySelector("[data-circuit-reset]")?.addEventListener("click", () => {
    state.kyc = false;
    state.whatsapp = true;
    state.uat = false;
    routeOptions.forEach((option) => {
      option.checked = option.value === "standard";
    });
    preview.classList.remove("is-pulsing");
    syncCircuit();
  });

  syncCircuit();
})();
