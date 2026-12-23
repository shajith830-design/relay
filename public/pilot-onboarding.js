"use strict";

(() => {
  const capabilityMap = {
    "Customer portal": "Native",
    "CRM handoff": "Native",
    "Task dependencies": "Native",
    "Custom onboarding analytics": "Unsupported",
    "Jira/Linear sync": "Workaround",
    "Custom CSV validation": "Workaround"
  };
  const accounts = [
    {
      id:"northstar", name:"Northstar Payments", tech:"Low", pain:"Customers stall during compliance setup",
      onboardingProblems:["Compliance ownership","Customer setup information"],
      outcomes:["A customer owner and CS owner are confirmed","Required compliance information is reviewed","Customer completes the first guided setup task"],
      useCases:["Customer portal","CRM handoff","Custom onboarding analytics"],
      workaround:"A weekly spreadsheet report promised by Sales",
      phase1:[
        {title:"Confirm compliance owners",owner:"Customer",date:"Day 2",status:"To Do",outcome:"The right customer and CS contacts are confirmed.",guide:["Open the task.","Enter owner names.","Send confirmation."]},
        {title:"Share GSTIN and KYC status",owner:"Customer",date:"Day 3",status:"In Progress",outcome:"Required setup information is ready for review.",guide:["Open the customer portal.","Choose the information task.","Attach or type the requested details.","Submit for review."]},
        {title:"Review sample workspace",owner:"CS Rep",date:"Day 4",status:"Done",outcome:"The team agrees on the implementation path.",guide:["Open the shared workspace.","Walk through First Win tasks.","Confirm owners."]},
        {title:"Run guided portal setup",owner:"CS Rep",date:"Day 5",status:"To Do",outcome:"The customer can open and complete their first task.",guide:["Open Customer and portal access.","Invite the named contact.","Send the private link.","Ask the customer to open it."]}
      ],
      phase2:[{title:"Configure Jira escalation",owner:"CS Rep",date:"Week 3",status:"To Do",outcome:"Engineering exceptions are visible to the delivery team.",guide:["Open Integrations.","Connect Jira.","Map the project.","Test issue sync."]}]
    },
    {
      id:"atlas", name:"Atlas Software", tech:"High", pain:"Shorten enterprise implementation cycles",
      onboardingProblems:["Technical prerequisites","Ownership across teams"],
      outcomes:["Implementation ownership is clear","Technical intake is complete","The first workflow is validated"],
      useCases:["Customer portal","CRM handoff","Jira/Linear sync"],
      workaround:"Sales promised direct Jira updates",
      phase1:[
        {title:"Map implementation owners",owner:"Customer",date:"Day 1",status:"Done",outcome:"Delivery ownership is clear.",guide:["Open the plan.","Add owners.","Confirm dates."]},
        {title:"Connect CRM handoff",owner:"CS Rep",date:"Day 2",status:"Done",outcome:"Closed-won details populate the workspace.",guide:["Open Integrations.","Choose CRM.","Review mappings.","Activate handoff."]},
        {title:"Complete technical intake",owner:"Customer",date:"Day 3",status:"In Progress",outcome:"Technical prerequisites are documented.",guide:["Open technical setup.","Complete required fields.","Submit."]},
        {title:"Validate first workflow",owner:"CS Rep",date:"Day 4",status:"In Progress",outcome:"The first implementation workflow is ready.",guide:["Open the template.","Run process check.","Start implementation."]}
      ],
      phase2:[{title:"Configure issue sync",owner:"CS Rep",date:"Week 2",status:"To Do",outcome:"Engineering issue status sync is active.",guide:["Open Integrations.","Connect Jira or Linear.","Map the project.","Run sync."]}]
    }
  ];
  const content = document.getElementById("pilot-content");
  const accountSelect = document.getElementById("account-select");
  const roleSelect = document.getElementById("role-select");
  const state = {role:"sales", account:accounts[0].id, tickets:0, feedback:[], stuck:null};
  const demoParams = new URLSearchParams(location.search);
  if (["sales","cs","customer","support"].includes(demoParams.get("role"))) state.role = demoParams.get("role");
  if (accounts.some(item => item.id === demoParams.get("account"))) state.account = demoParams.get("account");
  accountSelect.value = state.account;
  roleSelect.value = state.role;

  accounts.forEach(account => accountSelect.add(new Option(account.name, account.id)));
  const account = () => accounts.find(item => item.id === state.account) || accounts[0];
  const flags = account => account.useCases.filter(item => capabilityMap[item] !== "Native");
  const escape = value => String(value).replace(/[&<>"']/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[ch]));

  function gapBadge(useCase) {
    const level = capabilityMap[useCase] || "Unsupported";
    return `<span class="gap ${level.toLowerCase()}">${level}</span>`;
  }

  function renderSales() {
    const a = account();
    content.innerHTML = `<div class="pilot-view-head"><div><p class="eyebrow">INTERNAL · SALES HANDOFF</p><h2>Deal-close intake</h2><p>Capture activation context for the CS kickoff.</p></div></div>
      <div class="pilot-grid"><section class="pilot-panel full"><div class="pilot-fields">
        <label>Customer Name<input id="handoff-name" value="${escape(a.name)}"></label>
        <label>Customer Tech-Savviness<select id="handoff-tech"><option ${a.tech==="Low"?"selected":""}>Low</option><option ${a.tech==="Medium"?"selected":""}>Medium</option><option ${a.tech==="High"?"selected":""}>High</option></select></label>
        <label class="full">Primary Pain Point<textarea id="handoff-pain" rows="3">${escape(a.pain)}</textarea></label>
        <label class="full">Onboarding problems to solve <textarea id="handoff-problems" rows="2">${escape(a.onboardingProblems.join("; "))}</textarea><small>One problem per line or separated by semicolons.</small></label>
        <label class="full">Outcomes to document and achieve<textarea id="handoff-outcomes" rows="3">${escape(a.outcomes.join("; "))}</textarea></label>
        <fieldset class="full use-case-picker"><legend>Selected Use Cases</legend>${Object.keys(capabilityMap).map(use => `<label><input type="checkbox" name="handoff-usecase" value="${escape(use)}" ${a.useCases.includes(use)?"checked":""}> ${escape(use)} ${gapBadge(use)}</label>`).join("")}</fieldset>
        <label class="full">Custom Workarounds Promised<textarea id="handoff-workaround" rows="3">${escape(a.workaround)}</textarea></label>
        <div class="full pilot-actions"><button id="generate-plan" class="button primary" type="button">Generate activation plan</button><span class="muted">Creates a phased plan from problems and outcomes.</span></div>
      </div></section>
      <section class="pilot-panel"><h3>Gap Detector</h3>${a.useCases.map(use => `<div class="account-row"><span>${escape(use)}</span>${gapBadge(use)}</div>`).join("")}</section>
      <section class="pilot-panel"><h3>Expectation alignment</h3><p>${flags(a).length ? "Reframe or remove " + flags(a).join(", ") + " before kickoff. Promise only a native capability or agreed support-led workaround." : "No capability gaps detected."}</p><p>${a.tech === "Low" ? "Use expanded, screenshot-heavy, 3–5 step guides." : "Use concise guides with important decisions highlighted."}</p></section></div>`;
    document.getElementById("generate-plan").addEventListener("click", generatePlanFromHandoff);
  }

  function splitList(value) {
    return value.split(/[\n;]+/).map(item => item.trim()).filter(Boolean);
  }

  function generatePlanFromHandoff() {
    const a = account();
    a.name = document.getElementById("handoff-name").value.trim() || a.name;
    a.tech = document.getElementById("handoff-tech").value;
    a.pain = document.getElementById("handoff-pain").value.trim() || a.pain;
    a.onboardingProblems = splitList(document.getElementById("handoff-problems").value);
    a.outcomes = splitList(document.getElementById("handoff-outcomes").value);
    a.workaround = document.getElementById("handoff-workaround").value.trim();
    a.useCases = Array.from(document.querySelectorAll('input[name="handoff-usecase"]:checked')).map(input => input.value);

    const problemTasks = a.onboardingProblems.slice(0, 2).map((problem, index) => ({
      title:`Resolve ${problem}`, owner:index ? "CS Rep":"Customer", date:`Day ${index + 1}`,
      status:"To Do", outcome:a.outcomes[index] || `A clear resolution for ${problem} is documented.`,
      guide:[`Open the ${problem.toLowerCase()} task.`,`Confirm the expected result.`,`Complete the required customer or CS step.`,`Review and record the outcome.`]
    }));
    const outcomeTasks = a.outcomes.slice(problemTasks.length, 5).map((outcome, index) => ({
      title:`Deliver: ${outcome}`, owner:index % 2 ? "CS Rep":"Customer", date:`Day ${problemTasks.length + index + 2}`,
      status:"To Do", outcome,
      guide:[`Open the task.`,`Review the outcome it should create.`,`Complete the specific setup action.`,`Confirm that the outcome is visible to both teams.`]
    }));
    a.phase1 = [...problemTasks, ...outcomeTasks].slice(0, 5);
    if (!a.phase1.length) {
      a.phase1 = [{title:"Confirm activation outcomes",owner:"CS Rep",date:"Day 1",status:"To Do",outcome:"The customer and team agree on the First Win.",guide:["Open kickoff notes.","Define the First Win.","Assign owners.","Schedule the next check-in."]}];
    }
    a.phase2 = [{title:"Expand into later use cases",owner:"CS Rep",date:"Week 3",status:"To Do",outcome:"Later requirements are ready to scope after the First Win.",guide:["Review remaining use cases.","Confirm priority.","Assign Phase 2 owners.","Schedule delivery."]}];
    state.role = "cs";
    render();
  }

  function renderTasks(customerView=false) {
    const a = account();
    const progress = a.phase1.filter(task => task.status === "Done").length / a.phase1.length * 100;
    const renderTask = (task, phase) => {
      const guideExpanded = a.tech === "Low";
      const guide = `<${guideExpanded?"div":"details"} class="guide">${guideExpanded?"":"<summary>View step-by-step micro-guide</summary>"}<strong>Micro-guide</strong><ol>${task.guide.map((step,index)=>`<li>${escape(step)}${customerView?` <button class="text-button" type="button" data-task-help="${escape(task.title)}" data-guide-step="${index+1}">Get help on step ${index+1}</button>`:""}</li>`).join("")}</ol></${guideExpanded?"div":"details"}>`;
      return `<article class="task-card ${a.tech.toLowerCase()}"><h3>${escape(task.title)}</h3><div class="task-meta"><span>Owner: ${escape(task.owner)}</span><span>Target: ${escape(task.date)}</span><span>Status: ${escape(task.status)}</span></div><p><strong>Expected outcome:</strong> ${escape(task.outcome)}</p>
        ${guide}
        ${customerView && a.tech !== "Low" ? `<div class="task-actions"><button class="button secondary" type="button" data-task-help="${escape(task.title)}" data-guide-step="1">Get Help</button></div>` : ""}</article>`;
    };
    content.innerHTML = `<div class="pilot-view-head"><div><p class="eyebrow">${customerView?"EXTERNAL · MAGIC-LINK VIEW":"INTERNAL · CS DASHBOARD"}</p><h2>${escape(a.name)} activation plan</h2><p>${customerView?"No login required · shared customer view":"Gap review and kickoff readiness"}</p></div><span class="pilot-badge">${escape(a.tech)} tech-savviness</span></div>
      ${customerView?`<div class="pilot-actions customer-share"><button id="copy-magic-link" class="button secondary" type="button">Copy magic-link view</button></div>`:""}
      ${customerView?"":`<section class="pilot-panel full"><strong>Gap Detector:</strong> ${flags(a).length ? flags(a).map(f => `<span class="gap ${capabilityMap[f].toLowerCase()}">${escape(f)} · ${capabilityMap[f]}</span>`).join(" ") : "<span class='gap native'>No flags</span>"}</section>`}
      ${customerView?"":`<section class="pilot-panel full"><h3>Expectation alignment</h3><p>${flags(a).length ? "Before kickoff, confirm which promises are native, which require an agreed workaround, and which need to be removed or re-scoped." : "No major product expectation gaps are detected."}</p><div>${a.useCases.map(use => `<span class="gap ${capabilityMap[use].toLowerCase()}">${escape(use)}: ${capabilityMap[use]}</span>`).join(" ")}</div></section>`}
      ${customerView?"":`<section class="pilot-panel full guide-builder"><h3>Micro-guide builder</h3><p>Attach 3–5 plain-English steps to a task. Low-tech-savviness accounts show guides expanded.</p><div class="pilot-fields"><label>Task<select id="guide-task">${a.phase1.concat(a.phase2).map((task,index)=>`<option value="${index}">${escape(task.title)}</option>`).join("")}</select></label><label>Screenshot placeholder<input id="guide-image" placeholder="Screenshot name or upload placeholder"></label><label class="full">Video embed URL<input id="guide-video" type="url" placeholder="https://..."></label><label class="full">Steps<textarea id="guide-steps" rows="4" placeholder="Step 1&#10;Step 2&#10;Step 3"></textarea></label><div class="full pilot-actions"><button id="save-guide" class="button secondary" type="button">Attach guide</button><span id="guide-status" class="muted"></span></div></div></section>`}
      <section class="pilot-panel full"><div class="phase-head"><h3>Phase 1: First Win (Live Now)</h3><strong>${Math.round(progress)}% complete</strong></div>${a.phase1.slice(0,5).map(task=>renderTask(task,"phase1")).join("")}</section>
      <section class="pilot-panel full"><h3>Phase 2: Later</h3>${a.phase2.map(task=>renderTask(task,"phase2")).join("")}</section>`;
    content.querySelectorAll("[data-task-help]").forEach(button => button.addEventListener("click",()=>openSupport(button.dataset.taskHelp,button.dataset.guideStep||"1")));
    document.getElementById("copy-magic-link")?.addEventListener("click", async () => {
      const url = new URL(location.href); url.searchParams.set("demo","1"); url.searchParams.set("role","customer"); url.searchParams.set("account",a.id);
      await navigator.clipboard?.writeText(url.toString());
      alert("Customer magic-link copied.");
    });
    document.getElementById("save-guide")?.addEventListener("click", () => {
      const selected = Number(document.getElementById("guide-task").value);
      const allTasks = a.phase1.concat(a.phase2);
      const steps = splitList(document.getElementById("guide-steps").value.replace(/\n/g,";"));
      if (steps.length < 3 || steps.length > 5) { document.getElementById("guide-status").textContent="Enter 3–5 guide steps."; return; }
      allTasks[selected].guide = steps;
      allTasks[selected].screenshot = document.getElementById("guide-image").value.trim();
      allTasks[selected].video = document.getElementById("guide-video").value.trim();
      document.getElementById("guide-status").textContent="Guide attached.";
      renderTasks(false);
    });
  }

  function renderSupport() {
    const a = account();
    content.innerHTML = `<div class="pilot-view-head"><div><p class="eyebrow">SUPPORT AGENT VIEW</p><h2>${escape(a.name)} context</h2><p>Use the handoff and exact stuck step to respond without asking for repeated context.</p></div></div>
      <div class="pilot-grid"><section class="pilot-panel"><h3>Handoff Notes</h3><p>${escape(a.pain)}</p><p><strong>Problems:</strong> ${escape(a.onboardingProblems.join("; "))}</p><p><strong>Expected outcomes:</strong> ${escape(a.outcomes.join("; "))}</p><p><strong>Promised workaround:</strong> ${escape(a.workaround)}</p></section>
      <section class="pilot-panel"><h3>Activation context</h3><p><strong>Tech-savviness:</strong> ${escape(a.tech)}</p><p><strong>Action Plan progress:</strong> ${Math.round(a.phase1.filter(t=>t.status==="Done").length/a.phase1.length*100)}%</p><p><strong>Gap flags:</strong> ${flags(a).length || "None"}</p><p><strong>Exact stuck point:</strong> ${state.stuck?escape(state.stuck.taskTitle)+" · guide step "+escape(state.stuck.step):"No task selected"}</p></section>
      <section class="pilot-panel full"><h3>Support queue</h3><p>${state.tickets ? state.tickets+" open ticket(s) in this demo session." : "No tickets opened in this demo session."}</p>${state.tickets ? '<div class="account-row"><span>Action-plan guidance</span><span class="gap workaround">Suggested agent reply</span></div><p>Confirm the customer’s goal, restate the exact step, give one next action, and ask whether it was completed.</p>' : ""}</section></div>`;
  }

  function render() {
    document.querySelectorAll("[data-role]").forEach(button => button.classList.toggle("active",button.dataset.role===state.role));
    roleSelect.value=state.role;
    if(state.role==="sales") renderSales();
    if(state.role==="cs") renderTasks(false);
    if(state.role==="customer") renderTasks(true);
    if(state.role==="support") renderSupport();
    document.getElementById("metric-gaps").textContent=flags(account()).length;
    document.getElementById("metric-tickets").textContent=state.tickets;
    const done=account().phase1.filter(task=>task.status==="Done").length;
    document.getElementById("metric-time").textContent=done ? `${done+1}d` : "—";
  }

  function openSupport(taskTitle,step="1") {
    state.stuck={taskTitle,step};
    document.getElementById("support-context").innerHTML=`<div class="context-card"><strong>${escape(account().name)}</strong><br>Tech-savviness: ${escape(account().tech)}<br>Progress: ${Math.round(account().phase1.filter(t=>t.status==="Done").length/account().phase1.length*100)}%<br>Stuck at: ${escape(taskTitle)} · Micro-guide step ${escape(step)}<br>Handoff: ${escape(account().pain)}</div>`;
    document.getElementById("support-drawer").classList.add("open");
    document.getElementById("support-drawer").setAttribute("aria-hidden","false");
  }
  document.getElementById("support-close").addEventListener("click",()=>{document.getElementById("support-drawer").classList.remove("open");document.getElementById("support-drawer").setAttribute("aria-hidden","true");});
  document.getElementById("support-submit").addEventListener("click",()=>{state.tickets++;document.getElementById("support-drawer").classList.remove("open");document.getElementById("support-drawer").setAttribute("aria-hidden","true");render();});
  accountSelect.addEventListener("change",()=>{state.account=accountSelect.value;render();});
  roleSelect.addEventListener("change",()=>{state.role=roleSelect.value;render();});
  document.querySelectorAll("[data-role]").forEach(button=>button.addEventListener("click",()=>{state.role=button.dataset.role;render();}));
  document.getElementById("feedback-button").addEventListener("click",()=>document.getElementById("feedback-dialog").showModal());
  document.getElementById("feedback-save").addEventListener("click",()=>{const text=document.getElementById("feedback-text").value.trim();if(text){state.feedback.push(text);localStorage.setItem("relay-pilot-feedback",JSON.stringify(state.feedback));}});

  async function gate() {
    if (new URLSearchParams(location.search).get("demo")==="1") return;
    try {
      const response=await fetch("/api/product/me",{credentials:"same-origin"});
      if(!response.ok) throw new Error();
      const session=await response.json();
      if(!session.workspace?.pilotOnboardingEnabled) location.replace("/product.html");
    } catch { location.replace("/product.html"); }
  }
  gate().finally(render);
})();
