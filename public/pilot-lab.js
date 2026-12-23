"use strict";

(() => {
  const tokenKey = "relay-owner-admin-token";
  const byId = (id) => document.getElementById(id);
  const directoryView = byId("directory-view");
  const pilotView = byId("pilot-view");
  const list = byId("pilot-list");
  const ownerLoginPanel = byId("owner-login-panel");
  const ownerManager = byId("owner-manager");
  let selectedPilot = null;
  let ownerPilots = [];

  function showStatus(element, message, isError = false) {
    element.textContent = message;
    element.classList.toggle("error", isError);
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "Date unavailable"
      : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
  }

  function statusName(status) {
    return ({ testing: "Testing", paused: "Paused", integrated: "Integrated into Relay", draft: "Draft" })[status] || status;
  }

  async function request(url, options = {}) {
    const headers = { Accept: "application/json", ...options.headers };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(url, {
      ...options,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store"
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Relay returned an invalid response.");
    }
    if (!response.ok) throw new Error(data?.error || `The request failed (HTTP ${response.status}).`);
    return data;
  }

  function ownerRequest(url, options = {}) {
    return request(url, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${sessionStorage.getItem(tokenKey) || ""}`
      }
    });
  }

  function prototypeDocument(markup) {
    const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; font-src data:; media-src data: blob:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'; object-src \'none\'; frame-src \'none\'; navigate-to \'none\'">';
    const source = markup.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "");
    const head = /<head\b[^>]*>/i;
    return head.test(source) ? source.replace(head, (value) => `${value}${policy}`) : `${policy}${source}`;
  }

  function setPrototypeFrame(frame, markup) {
    frame.removeAttribute("src");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.srcdoc = prototypeDocument(markup);
  }

  function makePilotCard(pilot) {
    const article = document.createElement("article");
    article.className = "pilot-card";
    const title = document.createElement("h3");
    title.textContent = pilot.title;
    const problem = document.createElement("p");
    problem.className = "problem";
    problem.textContent = pilot.problem;
    const description = document.createElement("p");
    description.textContent = pilot.description;
    const footer = document.createElement("div");
    footer.className = "card-footer";
    const badge = document.createElement("span");
    badge.className = `pill ${pilot.status}`;
    badge.textContent = statusName(pilot.status);
    const open = document.createElement("a");
    open.className = "button secondary";
    open.href = `/pilot-lab.html?pilot=${encodeURIComponent(pilot.slug)}`;
    open.textContent = pilot.status === "testing" ? "Try this pilot" : "View pilot";
    footer.append(badge, open);
    article.append(title, problem, description, footer);
    return article;
  }

  async function loadDirectory() {
    const status = byId("directory-status");
    showStatus(status, "Loading pilots…");
    list.replaceChildren();
    try {
      const data = await request("/api/pilots");
      if (!data.pilots.length) {
        showStatus(status, "No public pilots yet. Check back soon.");
        return;
      }
      for (const pilot of data.pilots) list.append(makePilotCard(pilot));
      showStatus(status, `${data.pilots.length} ${data.pilots.length === 1 ? "pilot" : "pilots"} available.`);
    } catch (error) {
      showStatus(status, error.message, true);
    }
  }

  function setDirectoryMode(showDetail) {
    directoryView.hidden = showDetail;
    pilotView.hidden = !showDetail;
  }

  async function loadPilot(slug) {
    setDirectoryMode(true);
    byId("pilot-title").textContent = "Loading pilot…";
    byId("prototype-panel").hidden = true;
    byId("feedback-panel").hidden = true;
    byId("pilot-not-testing").hidden = true;
    try {
      const data = await request(`/api/pilots/${encodeURIComponent(slug)}`);
      const pilot = data.pilot;
      selectedPilot = pilot;
      byId("pilot-title").textContent = pilot.title;
      byId("pilot-problem").textContent = pilot.problem;
      byId("pilot-description").textContent = pilot.description;
      byId("pilot-status-label").textContent = statusName(pilot.status);
      if (pilot.status === "testing" && pilot.prototypeHtml) {
        byId("prototype-panel").hidden = false;
        setPrototypeFrame(byId("prototype-frame"), pilot.prototypeHtml);
        byId("feedback-panel").hidden = false;
      } else {
        const notice = byId("pilot-not-testing");
        notice.hidden = false;
        notice.textContent = pilot.status === "integrated"
          ? "This experiment is marked as integrated into Relay. The prototype is no longer available here."
          : "This experiment is paused and is not currently accepting feedback.";
      }
    } catch (error) {
      byId("pilot-title").textContent = "Pilot unavailable";
      byId("pilot-problem").textContent = "";
      byId("pilot-description").textContent = error.message;
    }
  }

  async function submitFeedback(event) {
    event.preventDefault();
    if (!selectedPilot || selectedPilot.status !== "testing") return;
    const button = byId("feedback-submit");
    button.disabled = true;
    showStatus(byId("feedback-status"), "Sending feedback…");
    try {
      await request(`/api/pilots/${encodeURIComponent(selectedPilot.slug)}/feedback`, {
        method: "POST",
        body: {
          feedbackType: byId("feedback-type").value,
          message: byId("feedback-message").value
        }
      });
      byId("feedback-form").reset();
      showStatus(byId("feedback-status"), "Thanks. Your feedback was sent privately to the pilot owner.");
    } catch (error) {
      showStatus(byId("feedback-status"), error.message, true);
    } finally {
      button.disabled = false;
    }
  }

  function editPilot(pilot) {
    byId("pilot-id").value = pilot.id;
    byId("pilot-edit-title").value = pilot.title;
    byId("pilot-edit-problem").value = pilot.problem;
    byId("pilot-edit-description").value = pilot.description;
    byId("pilot-edit-html").value = pilot.prototype_html;
    byId("pilot-edit-status").value = pilot.status;
    byId("save-pilot").textContent = "Save changes";
    byId("owner-feedback").hidden = false;
    loadFeedback(pilot.id);
  }

  function clearPilotForm() {
    byId("pilot-form").reset();
    byId("pilot-id").value = "";
    byId("pilot-edit-status").value = "draft";
    byId("save-pilot").textContent = "Save pilot";
    byId("owner-preview-panel").hidden = true;
    byId("owner-feedback").hidden = true;
    byId("feedback-list").replaceChildren();
    showStatus(byId("pilot-save-status"), "");
  }

  async function loadFeedback(pilotId) {
    const listElement = byId("feedback-list");
    const status = byId("owner-feedback-status");
    listElement.replaceChildren();
    showStatus(status, "Loading feedback…");
    try {
      const data = await ownerRequest(`/admin/pilots/${pilotId}/feedback`);
      if (!data.feedback.length) {
        showStatus(status, "No feedback yet.");
        return;
      }
      for (const item of data.feedback) {
        const entry = document.createElement("li");
        const type = document.createElement("strong");
        type.textContent = item.feedback_type;
        const time = document.createElement("time");
        time.dateTime = item.created_at;
        time.textContent = formatDate(item.created_at);
        const message = document.createElement("p");
        message.textContent = item.message;
        entry.append(type, time, message);
        listElement.append(entry);
      }
      showStatus(status, `${data.feedback.length} feedback ${data.feedback.length === 1 ? "response" : "responses"}.`);
    } catch (error) {
      showStatus(status, error.message, true);
    }
  }

  function renderOwnerPilots() {
    const element = byId("owner-pilot-list");
    element.replaceChildren();
    if (!ownerPilots.length) {
      showStatus(byId("owner-pilot-status"), "No pilots yet. Create a draft to get started.");
      return;
    }
    showStatus(byId("owner-pilot-status"), "");
    for (const pilot of ownerPilots) {
      const item = document.createElement("div");
      item.className = "owner-pilot-item";
      const details = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = pilot.title;
      const meta = document.createElement("small");
      meta.textContent = `${statusName(pilot.status)} · ${pilot.feedback_count} feedback`;
      details.append(title, meta);
      if (pilot.status !== "draft") {
        const open = document.createElement("a");
        open.className = "button secondary";
        open.href = `/pilot-lab.html?pilot=${encodeURIComponent(pilot.slug)}`;
        open.target = "_blank";
        open.rel = "noopener noreferrer";
        open.textContent = "Open";
        item.append(details, open);
      } else {
        item.append(details);
      }
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "button secondary";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => editPilot(pilot));
      item.append(edit);
      element.append(item);
    }
  }

  async function refreshOwnerPilots() {
    const data = await ownerRequest("/admin/pilots");
    ownerPilots = data.pilots;
    renderOwnerPilots();
  }

  function signOutOwner(message = "") {
    sessionStorage.removeItem(tokenKey);
    ownerLoginPanel.hidden = false;
    ownerManager.hidden = true;
    byId("owner-token").value = "";
    showStatus(byId("owner-login-status"), message);
  }

  async function signInOwner(token) {
    sessionStorage.setItem(tokenKey, token);
    try {
      await refreshOwnerPilots();
      ownerLoginPanel.hidden = true;
      ownerManager.hidden = false;
      showStatus(byId("owner-login-status"), "");
    } catch (error) {
      signOutOwner(error.message);
    }
  }

  async function savePilot(event) {
    event.preventDefault();
    const button = byId("save-pilot");
    button.disabled = true;
    showStatus(byId("pilot-save-status"), "Saving pilot…");
    const body = {
      title: byId("pilot-edit-title").value,
      problem: byId("pilot-edit-problem").value,
      description: byId("pilot-edit-description").value,
      prototypeHtml: byId("pilot-edit-html").value,
      status: byId("pilot-edit-status").value
    };
    const pilotId = byId("pilot-id").value;
    try {
      const result = await ownerRequest(pilotId ? `/admin/pilots/${pilotId}` : "/admin/pilots", {
        method: pilotId ? "PATCH" : "POST",
        body
      });
      await refreshOwnerPilots();
      editPilot(ownerPilots.find((pilot) => pilot.id === result.pilot.id));
      showStatus(byId("pilot-save-status"), "Saved. Drafts are private; publish as Testing when you’re ready to share.");
    } catch (error) {
      showStatus(byId("pilot-save-status"), error.message, true);
    } finally {
      button.disabled = false;
    }
  }

  function previewPrototype() {
    const markup = byId("pilot-edit-html").value.trim();
    if (!markup) {
      showStatus(byId("pilot-save-status"), "Add prototype HTML before previewing.", true);
      return;
    }
    byId("owner-preview-panel").hidden = false;
    setPrototypeFrame(byId("owner-preview-frame"), markup);
    showStatus(byId("pilot-save-status"), "Private sandboxed preview. Network requests and external assets are blocked.");
  }

  function showDirectory() {
    selectedPilot = null;
    setDirectoryMode(false);
    history.pushState({}, "", "/pilot-lab.html");
    loadDirectory();
  }

  function showDirectoryFromHistory() {
    selectedPilot = null;
    setDirectoryMode(false);
    loadDirectory();
  }

  async function copyPilotLink() {
    if (!selectedPilot) return;
    const url = new URL("/pilot-lab.html", window.location.origin);
    url.searchParams.set("pilot", selectedPilot.slug);
    try {
      await navigator.clipboard.writeText(url.href);
      byId("copy-pilot-link").textContent = "Link copied";
      setTimeout(() => { byId("copy-pilot-link").textContent = "Copy pilot link"; }, 1800);
    } catch {
      byId("copy-pilot-link").textContent = url.href;
    }
  }

  byId("refresh-directory").addEventListener("click", loadDirectory);
  byId("back-to-directory").addEventListener("click", showDirectory);
  byId("feedback-form").addEventListener("submit", submitFeedback);
  byId("copy-pilot-link").addEventListener("click", copyPilotLink);
  byId("owner-login-form").addEventListener("submit", (event) => {
    event.preventDefault();
    signInOwner(byId("owner-token").value);
  });
  byId("owner-signout").addEventListener("click", () => signOutOwner("You are signed out."));
  byId("new-pilot").addEventListener("click", clearPilotForm);
  byId("pilot-form").addEventListener("submit", savePilot);
  byId("preview-prototype").addEventListener("click", previewPrototype);

  byId("pilot-edit-status").addEventListener("focus", (event) => {
    event.target.dataset.previousStatus = event.target.value;
  });
  byId("pilot-edit-status").addEventListener("change", (event) => {
    if (event.target.value === "integrated"
      && !window.confirm("Mark this pilot as integrated into Relay? This records the decision only; no prototype code is deployed.")) {
      event.target.value = event.target.dataset.previousStatus || "testing";
    }
    event.target.dataset.previousStatus = event.target.value;
  });

  window.addEventListener("popstate", () => {
    const slug = new URLSearchParams(window.location.search).get("pilot");
    if (slug) loadPilot(slug);
    else showDirectoryFromHistory();
  });

  const token = sessionStorage.getItem(tokenKey);
  if (token) signInOwner(token);
  const initialSlug = new URLSearchParams(window.location.search).get("pilot");
  if (initialSlug) loadPilot(initialSlug);
  else loadDirectory();
})();
