"use strict";

const inquiryPanel = document.getElementById("contact-form-panel");
const inquiryForm = document.getElementById("inquiry-form");

if (inquiryPanel && inquiryForm) {
  const inquiryTitle = document.getElementById("inquiry-title");
  const inquiryIntro = document.getElementById("inquiry-intro");
  const nameField = document.getElementById("name");

  document.querySelectorAll("[data-inquiry-intent]").forEach((button) => {
    button.addEventListener("click", () => {
      const intent = button.dataset.inquiryIntent;
      if (!["Sales inquiry", "Contact inquiry"].includes(intent)) return;

      inquiryForm.dataset.inquiryType = intent;
      inquiryTitle.textContent = intent === "Sales inquiry"
        ? "Request a 15-Min Walkthrough"
        : "Ask Relay a question";
      inquiryIntro.textContent = intent === "Sales inquiry"
        ? "Tell us about your team and include a few times that could work."
        : "A short note is enough to get the conversation started.";
      inquiryPanel.hidden = false;
      document.querySelectorAll("[data-inquiry-intent]").forEach((item) => {
        const selected = item === button;
        item.setAttribute("aria-expanded", String(selected));
        item.setAttribute("aria-pressed", String(selected));
        item.closest(".contact-intent-card")?.setAttribute("aria-current", String(selected));
      });
      inquiryPanel.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
      });
      nameField.focus({ preventScroll: true });
    });
  });
}

document.querySelectorAll("#inquiry-form").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const data = new FormData(form);
    const status = document.getElementById("form-status");
    const button = form.querySelector('button[type="submit"]');
    const originalText = button.textContent;

    if (window.location.protocol === "file:") {
      status.classList.add("error");
      status.textContent = "This form needs the hosted Relay website. Opening a local HTML file cannot submit inquiries.";
      return;
    }

    button.disabled = true;
    button.textContent = "Sending...";
    status.className = "form-status";
    status.textContent = "Sending your inquiry...";

    try {
      const response = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          company: data.get("company"),
          email: data.get("email"),
          phone: data.get("phone"),
          message: data.get("details"),
          inquiryType: form.dataset.inquiryType || "Contact inquiry"
        })
      });
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error("The server returned an invalid response. Please try again.");
      }
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Unable to submit your inquiry. Please try again.");
      }

      status.classList.add("success");
      status.textContent = "Thanks. Your message was received.";
      form.reset();
    } catch (error) {
      status.classList.add("error");
      status.textContent = error.message || "Unable to submit your inquiry. Please try again.";
    } finally {
      button.disabled = false;
      button.textContent = originalText;
    }
  });
});
