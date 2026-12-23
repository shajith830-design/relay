"use strict";

(() => {
  const storageKey = "relay-sales-onboarding-pilot";
  const capabilityMap = {
    "Customer portal":"Native","CRM handoff":"Native","Task dependencies":"Native",
    "Custom onboarding analytics":"Unsupported","Jira/Linear sync":"Workaround","Custom CSV validation":"Workaround"
  };
  const state = { role:"sales", accountId:null, accounts:[], supportTask:null, supportStep:null };
  const content = document.getElementById("pilot-content");
  const accountSelect = document.getElementById("account-select");
  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[ch]));
  const split = value => String(value || "").split(/[\n;]+/).map(v=>v.trim()).filter(Boolean);

  function load() {
    try { state.accounts = JSON.parse(localStorage.getItem(storageKey) || "[]"); } catch { state.accounts = []; }
  }
  function save() { localStorage.setItem(storageKey, JSON.stringify(state.accounts)); }
  function account() { return state.accounts.find(a=>a.id===state.accountId) || state.accounts[0]; }
  function flags(a) { return (a?.useCases || []).filter(use=>capabilityMap[use] !== "Native"); }
  function gapBadge(use) {
    const level = capabilityMap[use] || "Unsupported";
    return `<span class="gap ${level.toLowerCase()}">${escape(use)} · ${escape(level)}</span>`;
  }

  function refreshAccounts() {
    accountSelect.replaceChildren();
    state.accounts.forEach(a=>accountSelect.add(new Option(a.name,a.id)));
    if (!state.accountId && state.accounts[0]) state.accountId = state.accounts[0].id;
    accountSelect.value = state.accountId || "";
  }

  function empty() {
    content.innerHTML = `<div class="pilot-panel"><h2>Start a live pilot workspace</h2><p>Create a customer account and add the Sales handoff. Your work is saved in this browser and is ready to use immediately.</p><button id="empty-create" class="button primary" type="button">Create customer account</button></div>`;
    document.getElementById("empty-create").addEventListener("click", createForm);
  }

  function createForm() {
    content.innerHTML = `<div class="pilot-view-head"><div><p class="eyebrow">LIVE PILOT WORKSPACE</p><h2>Create customer account</h2></div></div>
      <section class="pilot-panel full"><div class="pilot-fields">
        <label>Customer name<input id="new-name" maxlength="160"></label>
        <label>Tech-savviness<select id="new-tech"><option>Low</option><option selected>Medium</option><option>High</option></select></label>
        <label class="full">Primary pain point<textarea id="new-pain" rows="3"></textarea></label>
        <label class="full">Onboarding problems<textarea id="new-problems" rows="3"></textarea></label>
        <label class="full">Outcomes to achieve<textarea id="new-outcomes" rows="3"></textarea></label>
        <label class="full">Workarounds promised<textarea id="new-workarounds" rows="3"></textarea></label>
        <fieldset class="full use-case-picker"><legend>Use cases</legend>${Object.keys(capabilityMap).map(use=>`<label><input type="checkbox" name="new-use" value="${escape(use)}"> ${escape(use)} ${gapBadge(use)}</label>`).join("")}</fieldset>
        <div class="full pilot-actions"><button id="create-account" class="button primary" type="button">Create and open workspace</button><span id="create-status" class="muted"></span></div>
      </div></section>`;
    document.getElementById("create-account").addEventListener("click", createAccount);
  }

  function createAccount() {
    const name = document.getElementById("new-name").value.trim();
    if (!name) { document.getElementById("create-status").textContent = "Enter a customer name."; return; }
    const a = {
      id:"account-"+Date.now(), name,
      techSavviness:document.getElementById("new-tech").value,
      pain:document.getElementById("new-pain").value,
      problems:document.getElementById("new-problems").value,
      outcomes:document.getElementById("new-outcomes").value,
      workarounds:document.getElementById("new-workarounds").value,
      useCases:Array.from(document.querySelectorAll('input[name="new-use"]:checked')).map(i=>i.value),
      tasks:[], tickets:[]
    };
    state.accounts.push(a); state.accountId=a.id; save(); refreshAccounts(); state.role="sales"; render();
  }

  function sales() {
    const a=account();
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">LIVE · SALES HANDOFF</p><h2>${escape(a.name)} deal-close intake</h2></div></div>
      <div class="pilot-grid"><section class="pilot-panel full"><div class="pilot-fields">
        <label>Customer name<input id="handoff-name" value="${escape(a.name)}"></label>
        <label>Tech-savviness<select id="handoff-tech">${["Low","Medium","High"].map(v=>`<option ${a.techSavviness===v?"selected":""}>${v}</option>`).join("")}</select></label>
        <label class="full">Primary pain point<textarea id="handoff-pain" rows="3">${escape(a.pain)}</textarea></label>
        <label class="full">Onboarding problems<textarea id="handoff-problems" rows="3">${escape(a.problems)}</textarea></label>
        <label class="full">Outcomes<textarea id="handoff-outcomes" rows="3">${escape(a.outcomes)}</textarea></label>
        <label class="full">Workarounds promised<textarea id="handoff-workarounds" rows="3">${escape(a.workarounds)}</textarea></label>
        <fieldset class="full use-case-picker"><legend>Use cases</legend>${Object.keys(capabilityMap).map(use=>`<label><input type="checkbox" name="handoff-use" value="${escape(use)}" ${(a.useCases||[]).includes(use)?"checked":""}> ${escape(use)} ${gapBadge(use)}</label>`).join("")}</fieldset>
        <div class="full pilot-actions"><button id="save-handoff" class="button primary" type="button">Save handoff</button><button id="generate-plan" class="button secondary" type="button">Generate activation plan</button><span id="handoff-status" class="muted"></span></div>
      </div></section>
      <section class="pilot-panel"><h3>Gap Detector</h3>${(a.useCases||[]).map(gapBadge).join(" ")||"<p>No use cases selected.</p>"}</section>
      <section class="pilot-panel"><h3>Expectation alignment</h3><p>${flags(a).length?"Resolve or reframe: "+flags(a).join(", ")+". Promise only native capability or an agreed support-led workaround.":"No major capability gaps detected."}</p></section></div>`;
    document.getElementById("save-handoff").addEventListener("click",saveHandoff);
    document.getElementById("generate-plan").addEventListener("click",generatePlan);
  }

  function saveHandoff() {
    const a=account();
    a.name=document.getElementById("handoff-name").value.trim()||a.name;
    a.techSavviness=document.getElementById("handoff-tech").value;
    a.pain=document.getElementById("handoff-pain").value;
    a.problems=document.getElementById("handoff-problems").value;
    a.outcomes=document.getElementById("handoff-outcomes").value;
    a.workarounds=document.getElementById("handoff-workarounds").value;
    a.useCases=Array.from(document.querySelectorAll('input[name="handoff-use"]:checked')).map(i=>i.value);
    save(); refreshAccounts(); document.getElementById("handoff-status").textContent="Saved.";
  }

  function generatePlan() {
    saveHandoff();
    const a=account();
    const problems=split(a.problems).slice(0,3);
    const outcomes=split(a.outcomes).slice(0,5);
    const count=Math.min(5,Math.max(problems.length,outcomes.length)||1);
    a.tasks = Array.from({length:count},(_,i)=>({
      id:"task-"+Date.now()+"-"+i, phase:"phase1",
      title:problems[i]?`Resolve ${problems[i]}`:`Deliver ${outcomes[i]||"First Win"}`,
      owner:i%2?"CS Rep":"Customer", targetDate:`Day ${i+1}`, status:"To Do",
      outcome:outcomes[i]||problems[i]||"First Win completed",
      guide:["Open the task.","Confirm the expected outcome.","Complete the specific action.","Record completion."]
    }));
    a.tasks.push({id:"task-"+Date.now()+"-later",phase:"phase2",title:"Expand later use cases",owner:"CS Rep",targetDate:"Week 3",status:"To Do",outcome:"Later requirements are scoped after the First Win.",guide:["Review remaining use cases.","Prioritize Phase 2.","Assign owners.","Schedule delivery.","Record the result."]});
    save(); state.role="cs"; render();
  }

  function taskCard(task) {
    const a=account();
    const guide=(task.guide||[]);
    const videoUrl=/^https?:\/\//i.test(task.videoUrl||"")?task.videoUrl:"";
    return `<article class="task-card ${a.techSavviness.toLowerCase()}"><h3>${escape(task.title)}</h3><div class="task-meta"><span>Owner: ${escape(task.owner)}</span><span>Target: ${escape(task.targetDate)}</span><span>Status: ${escape(task.status)}</span></div><p><strong>Expected outcome:</strong> ${escape(task.outcome)}</p>
      ${guide.length?`<div class="guide"><strong>Micro-guide</strong>${task.screenshot?`<p><strong>Screenshot:</strong> ${escape(task.screenshot)}</p>`:""}${videoUrl?`<p><strong>Video:</strong> <a href="${escape(videoUrl)}" target="_blank" rel="noopener noreferrer">Open guide video</a></p>`:""}<ol>${guide.map((step,i)=>`<li>${escape(step)} <button class="text-button" type="button" data-help-task="${task.id}" data-help-step="${i+1}">Get help</button></li>`).join("")}</ol></div>`:""}
      ${state.role==="cs"?`<label>Status<select data-task-status="${task.id}"><option ${task.status==="To Do"?"selected":""}>To Do</option><option ${task.status==="In Progress"?"selected":""}>In Progress</option><option ${task.status==="Done"?"selected":""}>Done</option></select></label>`:""}</article>`;
  }

  function tasks(customer=false) {
    const a=account(), phase1=a.tasks.filter(t=>t.phase==="phase1"), phase2=a.tasks.filter(t=>t.phase==="phase2");
    const progress=phase1.length?Math.round(phase1.filter(t=>t.status==="Done").length/phase1.length*100):0;
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">${customer?"CUSTOMER MAGIC-LINK VIEW":"LIVE CS DASHBOARD"}</p><h2>${escape(a.name)} activation plan</h2></div><span class="pilot-badge">${escape(a.techSavviness)} tech-savviness</span></div>
      ${customer?'<div class="pilot-actions customer-share"><button id="copy-link" class="button secondary" type="button">Copy magic-link view</button></div>':`<section class="pilot-panel full"><h3>Gap Detector</h3>${flags(a).length?flags(a).map(gapBadge).join(" "):"<span class='gap native'>No flags</span>"}</section>
      <section class="pilot-panel full guide-builder"><h3>Attach micro-guide</h3><div class="pilot-fields"><label>Task<select id="guide-task">${a.tasks.map(t=>`<option value="${t.id}">${escape(t.title)}</option>`).join("")}</select></label><label>Screenshot placeholder<input id="guide-screenshot" maxlength="240" placeholder="e.g. settings-page.png"></label><label>Video embed URL<input id="guide-video" type="url" placeholder="https://..."></label><label class="full">3–5 plain-English steps<textarea id="guide-steps" rows="4"></textarea></label><div class="full pilot-actions"><button id="save-guide" class="button secondary" type="button">Attach guide</button></div></div></section>`}
      <section class="pilot-panel full"><div class="phase-head"><h3>Phase 1: First Win (Live Now)</h3><strong>${progress}% complete</strong></div>${phase1.map(taskCard).join("")||"<p>No Phase 1 tasks yet. Generate a plan from the Sales Handoff.</p>"}</section>
      <section class="pilot-panel full"><h3>Phase 2: Later</h3>${phase2.map(taskCard).join("")||"<p>No Phase 2 tasks yet.</p>"}</section>`;
    document.querySelectorAll("[data-task-status]").forEach(select=>select.addEventListener("change",()=>{const task=a.tasks.find(t=>t.id===select.dataset.taskStatus);task.status=select.value;save();render();}));
    document.querySelectorAll("[data-help-task]").forEach(button=>button.addEventListener("click",()=>openSupport(button.dataset.helpTask,button.dataset.helpStep)));
    document.getElementById("save-guide")?.addEventListener("click",saveGuide);
    document.getElementById("copy-link")?.addEventListener("click",()=>copyMagicLink());
  }

  function saveGuide() {
    const a=account(), task=a.tasks.find(t=>t.id===document.getElementById("guide-task").value);
    const guide=split(document.getElementById("guide-steps").value.replace(/\n/g,";"));
    if(!task||guide.length<3||guide.length>5){alert("Choose a task and enter 3–5 guide steps.");return;}
    task.guide=guide;
    task.screenshot=document.getElementById("guide-screenshot").value.trim();
    task.videoUrl=document.getElementById("guide-video").value.trim();
    save();render();
  }

  function copyMagicLink() {
    const payload=encodeURIComponent(JSON.stringify(account()));
    const url=`${location.origin}${location.pathname}?customer=1&data=${encodeURIComponent(payload)}`;
    navigator.clipboard?.writeText(url); alert("Customer magic-link copied.");
  }

  function customerFromUrl() {
    try {
      const payload=JSON.parse(decodeURIComponent(new URL(location.href).searchParams.get("data")));
      state.accounts=[payload];state.accountId=payload.id;refreshAccounts();
      document.body.classList.add("customer-share-view");
      tasks(true);
    } catch { content.innerHTML="<div class='pilot-panel'><h2>This magic link could not be opened.</h2></div>"; }
  }

  function support() {
    const a=account();
    const stuckTask=a.tasks.find(t=>t.id===state.supportTask);
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">SUPPORT AGENT VIEW</p><h2>${escape(a.name)} live context</h2><p>Customer context is grouped for one concise support response.</p></div></div><div class="pilot-grid">
      <section class="pilot-panel"><h3>Sales handoff</h3><p>${escape(a.pain)||"No primary pain point recorded."}</p><p><strong>Problems:</strong> ${escape(a.problems)||"Not recorded"}</p><p><strong>Expected outcomes:</strong> ${escape(a.outcomes)||"Not recorded"}</p><p><strong>Promised workarounds:</strong> ${escape(a.workarounds)||"None"}</p></section>
      <section class="pilot-panel"><h3>Activation context</h3><p><strong>Tech-savviness:</strong> ${escape(a.techSavviness)}</p><p><strong>Gap flags:</strong> ${flags(a).length}</p><p><strong>Stuck point:</strong> ${stuckTask?escape(stuckTask.title)+" · guide step "+escape(state.supportStep):"No task selected"}</p><p><strong>Tickets:</strong> ${a.tickets.length}</p></section>
      <section class="pilot-panel full"><h3>Suggested support response</h3><p>Confirm the customer’s goal, restate the exact stuck step, give one clear action, and ask for completion or the specific error.</p></section></div>`;
  }

  function openSupport(taskId,step) {
    state.supportTask=taskId;state.supportStep=step;
    const a=account();
    document.getElementById("support-context").innerHTML=`<div class="context-card"><strong>${escape(a.name)}</strong><br>Tech-savviness: ${escape(a.techSavviness)}<br>Task ID: ${escape(taskId)} · Step ${escape(step)}</div>`;
    document.getElementById("support-drawer").classList.add("open");
  }

  function render() {
    const a=account();
    document.querySelectorAll("[data-role]").forEach(button=>button.classList.toggle("active",button.dataset.role===state.role));
    if (!a) { empty(); return; }
    if (state.role==="sales") sales();
    if (state.role==="cs") tasks(false);
    if (state.role==="customer") tasks(true);
    if (state.role==="support") support();
    const phase1=a.tasks.filter(t=>t.phase==="phase1");
    const firstWin=phase1.find(t=>t.status==="Done");
    document.getElementById("metric-time").textContent=firstWin?(firstWin.targetDate||"—"):"—";
    document.getElementById("metric-gaps").textContent=flags(a).length;
    document.getElementById("metric-tickets").textContent=a.tickets.length;
  }

  accountSelect.addEventListener("change",()=>{state.accountId=accountSelect.value;render();});
  document.querySelectorAll("[data-role]").forEach(button=>button.addEventListener("click",()=>{state.role=button.dataset.role;render();}));
  document.getElementById("new-account-button").addEventListener("click",createForm);
  document.getElementById("feedback-button").addEventListener("click",()=>document.getElementById("feedback-dialog").showModal());
  document.getElementById("feedback-save").addEventListener("click",event=>{
    event.preventDefault();
    const message=document.getElementById("feedback-text").value.trim();
    if(!message)return;
    const feedback=JSON.parse(localStorage.getItem("relay-pilot-feedback")||"[]");
    feedback.push({accountId:state.accountId,message,createdAt:new Date().toISOString()});
    localStorage.setItem("relay-pilot-feedback",JSON.stringify(feedback));
    document.getElementById("feedback-dialog").close();
  });
  document.getElementById("support-close").addEventListener("click",()=>document.getElementById("support-drawer").classList.remove("open"));
  document.getElementById("support-submit").addEventListener("click",()=>{
    const message=document.getElementById("support-message").value.trim();if(!message)return;
    account()?.tickets.push({taskId:state.supportTask,step:state.supportStep,message});save();
    document.getElementById("support-drawer").classList.remove("open");render();
  });

  load(); refreshAccounts();
  const params=new URLSearchParams(location.search);
  if(params.get("customer")==="1"&&params.get("data")) customerFromUrl();
  else render();
})();
