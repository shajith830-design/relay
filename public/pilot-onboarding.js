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
        <label>Customer Name<input value="${escape(a.name)}"></label>
        <label>Customer Tech-Savviness<select><option ${a.tech==="Low"?"selected":""}>Low</option><option ${a.tech==="Medium"?"selected":""}>Medium</option><option ${a.tech==="High"?"selected":""}>High</option></select></label>
        <label class="full">Primary Pain Point<textarea rows="3">${escape(a.pain)}</textarea></label>
        <label class="full">Selected Use Cases<div>${a.useCases.map(use => `<span class="gap ${capabilityMap[use].toLowerCase()}">${escape(use)} · ${capabilityMap[use]}</span>`).join(" ")}</div></label>
        <label class="full">Custom Workarounds Promised<textarea rows="3">${escape(a.workaround)}</textarea></label>
      </div></section>
      <section class="pilot-panel"><h3>Gap Detector</h3>${a.useCases.map(use => `<div class="account-row"><span>${escape(use)}</span>${gapBadge(use)}</div>`).join("")}</section>
      <section class="pilot-panel"><h3>Kickoff recommendation</h3><p>${flags(a).length ? "Resolve workaround and unsupported selections before kickoff." : "No capability gaps detected."}</p><p>${a.tech === "Low" ? "Use screenshot-heavy, expanded micro-guides." : "Use concise guides and concise task context."}</p></section></div>`;
  }

  function renderTasks(customerView=false) {
    const a = account();
    const progress = a.phase1.filter(task => task.status === "Done").length / a.phase1.length * 100;
    const renderTask = (task, phase) => {
      const guideExpanded = a.tech === "Low";
      return `<article class="task-card ${a.tech.toLowerCase()}"><h3>${escape(task.title)}</h3><div class="task-meta"><span>Owner: ${escape(task.owner)}</span><span>Target: ${escape(task.date)}</span><span>Status: ${escape(task.status)}</span></div><p><strong>Expected outcome:</strong> ${escape(task.outcome)}</p>
        ${guideExpanded ? `<div class="guide"><strong>Micro-guide</strong><ol>${task.guide.map(step => `<li>${escape(step)}</li>`).join("")}</ol></div>` : ""}
        ${customerView ? `<div class="task-actions"><button class="button secondary" type="button" data-task-help="${escape(task.title)}">Get Help</button></div>` : ""}</article>`;
    };
    content.innerHTML = `<div class="pilot-view-head"><div><p class="eyebrow">${customerView?"EXTERNAL · MAGIC-LINK VIEW":"INTERNAL · CS DASHBOARD"}</p><h2>${escape(a.name)} activation plan</h2><p>${customerView?"No login required · shared customer view":"Gap review and kickoff readiness"}</p></div><span class="pilot-badge">${escape(a.tech)} tech-savviness</span></div>
      ${customerView?"":`<section class="pilot-panel full"><strong>Gap Detector:</strong> ${flags(a).length ? flags(a).map(f => `<span class="gap ${capabilityMap[f].toLowerCase()}">${escape(f)} · ${capabilityMap[f]}</span>`).join(" ") : "<span class='gap native'>No flags</span>"}</section>`}
      <section class="pilot-panel full"><div class="phase-head"><h3>Phase 1: First Win (Live Now)</h3><strong>${Math.round(progress)}% complete</strong></div>${a.phase1.slice(0,5).map(task=>renderTask(task,"phase1")).join("")}</section>
      <section class="pilot-panel full"><h3>Phase 2: Later</h3>${a.phase2.map(task=>renderTask(task,"phase2")).join("")}</section>`;
    content.querySelectorAll("[data-task-help]").forEach(button => button.addEventListener("click",()=>openSupport(button.dataset.taskHelp)));
  }

  function renderSupport() {
    const a = account();
    content.innerHTML = `<div class="pilot-view-head"><div><p class="eyebrow">SUPPORT AGENT VIEW</p><h2>${escape(a.name)} context</h2></div></div><section class="pilot-panel"><h3>Handoff Notes</h3><p>${escape(a.pain)}</p><p><strong>Promised workaround:</strong> ${escape(a.workaround)}</p><p><strong>Tech-savviness:</strong> ${escape(a.tech)}</p><p><strong>Action Plan progress:</strong> ${Math.round(a.phase1.filter(t=>t.status==="Done").length/a.phase1.length*100)}%</p><p><strong>Gap flags:</strong> ${flags(a).length || "None"}</p><h3>Open support tickets</h3><p>${state.tickets} ticket(s) opened in this demo session.</p></section>`;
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

  function openSupport(taskTitle) {
    state.stuck={taskTitle,step:"1"};
    document.getElementById("support-context").innerHTML=`<div class="context-card"><strong>${escape(account().name)}</strong><br>Tech-savviness: ${escape(account().tech)}<br>Progress: ${Math.round(account().phase1.filter(t=>t.status==="Done").length/account().phase1.length*100)}%<br>Stuck at: ${escape(taskTitle)} · Micro-guide step 1</div>`;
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
