"use strict";

async function foundingRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store"
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

function showFoundingStatus(id, message) {
  document.getElementById(id).textContent = message;
}

async function initializeFounding50() {
  const ending = new URLSearchParams(window.location.search).get("ending") === "1";
  if (!ending) {
    try {
      const { available } = await foundingRequest("/api/product/founding50/availability");
      const status = document.getElementById("founding-seat-status");
      const submit = document.getElementById("founding-register-button");
      if (!available) {
        status.textContent = "Free trial signup is unavailable right now.";
        submit.disabled = true;
      } else {
        status.textContent = "Free for 30 days. Payment is required to continue.";
      }
    } catch (error) {
      showFoundingStatus("founding-seat-status", error.message);
      document.getElementById("founding-register-button").disabled = true;
    }

    document.getElementById("founding-password-toggle").addEventListener("click", (event) => {
      const input = document.getElementById("founding-password");
      const visible = input.type === "password";
      input.type = visible ? "text" : "password";
      event.currentTarget.textContent = visible ? "Hide" : "Show";
      event.currentTarget.setAttribute("aria-pressed", String(visible));
    });
    document.getElementById("founding-register-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = document.getElementById("founding-register-button");
      const values = Object.fromEntries(new FormData(form));
      submit.disabled = true;
      try {
        await foundingRequest("/api/product/founding50/register", {
          method: "POST",
          body: values
        });
        window.location.assign("/product.html");
      } catch (error) {
        showFoundingStatus("founding-register-status", error.message);
        submit.disabled = false;
      }
    });
    return;
  }

  document.getElementById("founding-application").hidden = true;
  document.getElementById("founding-ended").hidden = false;
  let status;
  try {
    status = await foundingRequest("/api/product/founding50/status");
  } catch {
    window.location.replace("/product.html");
    return;
  }
  document.getElementById("founding-delete-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector("button[type=submit]");
    if (!window.confirm("Permanently delete this Relay workspace and all its data? This cannot be undone.")) return;
    submit.disabled = true;
    try {
      await foundingRequest("/api/product/founding50/delete", {
        method: "POST",
        body: Object.fromEntries(new FormData(form))
      });
      window.location.replace("/index.html");
    } catch (error) {
      showFoundingStatus("founding-delete-status", error.message);
      submit.disabled = false;
    }
  });
  document.getElementById("founding-spotlight-approved").checked = status.spotlightApproved;
  if (status.trialType === "standard") {
    const benefitsSection = document.querySelector("[aria-labelledby='founding-benefits-title']");
    if (benefitsSection) benefitsSection.hidden = true;
    document.getElementById("founding-spotlight-form").hidden = true;
  }
  const benefitLabels = {
    free_access: "60 days of free Relay access",
    onboarding_audit: "Personalised customer onboarding audit",
    workflow_template: "Custom workflow template",
    improvement_report: "Business improvement report",
    founding_recognition: "Founding 50 recognition",
    social_spotlight: "Website and social media spotlight (only with your separate approval)",
    member_certificate: "Founding member certificate"
  };
  const benefitList = document.getElementById("founding-benefit-status");
  for (const benefit of status.benefits || []) {
    const item = document.createElement("li");
    const label = benefitLabels[benefit.benefit_key] || "Trial benefit";
    item.textContent = `${label}: ${benefit.delivered_at ? "delivered" : "pending"}`;
    benefitList.append(item);
  }
  document.getElementById("founding-spotlight-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    try {
      const result = await foundingRequest("/api/product/founding50/spotlight-consent", {
        method: "POST",
        body: { approved: document.getElementById("founding-spotlight-approved").checked }
      });
      showFoundingStatus("founding-spotlight-status", result.approved
        ? "Your spotlight approval is saved. Relay will confirm the material with you before publishing."
        : "Your spotlight approval has been withdrawn.");
    } catch (error) {
      showFoundingStatus("founding-spotlight-status", error.message);
    } finally {
      submit.disabled = false;
    }
  });
  if (status.status === "suspended") {
    document.getElementById("founding-ended-title").textContent = "Your workspace is paused.";
    document.getElementById("founding-ended-copy").textContent =
      "The workspace was suspended after seven days of inactivity during the first 55 days. Its data is retained, and the seat has been offered to another participant. Contact Relay to ask about reactivation.";
    document.getElementById("founding-plan-choice").hidden = true;
    document.getElementById("founding-reactivation-link").hidden = false;
    document.getElementById("founding-spotlight-form").hidden = true;
    return;
  }
  if (!status.trialEnded) {
    window.location.replace("/product.html");
    return;
  }
  if (status.status === "conversion_requested") {
    document.getElementById("founding-ended-title").textContent = "Your plan request is with Relay.";
    document.getElementById("founding-ended-copy").textContent =
      `You selected ${status.selectedPlan}. Your workspace and history are retained. Relay will activate this same workspace after payment is confirmed.`;
    document.getElementById("founding-plan-choice").hidden = true;
  }

  document.getElementById("founding-choice-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    try {
      const result = await foundingRequest("/api/product/founding50/choice", {
        method: "POST",
        body: { plan: new FormData(form).get("plan") }
      });
      showFoundingStatus("founding-choice-status", result.message);
      document.getElementById("founding-plan-choice").hidden = true;
    } catch (error) {
      showFoundingStatus("founding-choice-status", error.message);
      submit.disabled = false;
    }
  });
}

initializeFounding50();
