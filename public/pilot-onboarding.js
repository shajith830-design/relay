"use strict";

(() => {
  const ownerStorageKey = "relay-pilot-owner-token";
  const capabilityMap = {
    "Customer portal":"Native","CRM handoff":"Native","Task dependencies":"Native",
    "Custom onboarding analytics":"Unsupported","Jira/Linear sync":"Workaround","Custom CSV validation":"Workaround"
  };
  const useCaseTemplates = {
    "Customer portal": [
      {title:"Configure customer portal access",owner:"CS Rep",outcome:"Named customer contacts can open the private setup view.",guide:["Choose the customer contact.","Review the tasks marked for the customer.","Create a private portal link.","Send the link to the intended contact.","Confirm the customer can open the correct tasks."]},
      {title:"Confirm customer first task",owner:"Customer",outcome:"The customer completes or clearly delegates the first portal task.",guide:["Open the customer portal.","Choose the first task.","Read the expected outcome.","Follow the task steps.","Record completion or request help."]}
    ],
    "CRM handoff": [
      {title:"Verify sales handoff fields",owner:"CS Rep",outcome:"Customer, use cases, owners, and launch context are complete.",guide:["Open the sales handoff.","Compare it with the closed-won record.","Confirm missing fields.","Resolve conflicting facts.","Mark the handoff ready for kickoff."]}
    ],
    "Task dependencies": [
      {title:"Map critical task sequence",owner:"CS Rep",outcome:"The team has a dependency-aware plan for the First Win.",guide:["List the First Win tasks.","Mark tasks that must finish first.","Add owners and target dates.","Check for circular dependencies.","Share the sequence with the team."]}
    ],
    "Jira/Linear sync": [
      {title:"Confirm engineering handoff approach",owner:"CS Rep",outcome:"The workaround or integration approach is agreed before customer setup.",guide:["Confirm whether Jira or Linear is required.","Identify one accountable integration owner.","Document the temporary workaround if sync is unavailable.","Agree the review cadence.","Record the customer-facing expectation."]}
    ],
    "Custom CSV validation": [
      {title:"Validate required data-file format",owner:"CS Rep",outcome:"The data file columns and validation owner are agreed.",guide:["List required columns.","Select a sample data file.","Confirm file ownership.","Run or describe validation.","Document any unsupported formats."]}
    ],
    "Custom onboarding analytics": [
      {title:"Align custom analytics expectation",owner:"CS Rep",outcome:"The customer knows what analytics are native, workaround-based, or unsupported.",guide:["List the requested analytics.","Compare each request with current capabilities.","Mark native, workaround, or unsupported.","Reframe unsupported requests.","Record CS and customer agreement."]}
    ]
  };
  const techGuides = {
    Low:[
      "Open the page named in this task.",
      "Check that you are signed in to the correct customer workspace.",
      "Follow the highlighted field or button on the screen.",
      "Enter or select the requested value.",
      "Save the change.",
      "Confirm the expected result is visible."
    ],
    Medium:["Open the named page.","Confirm the correct workspace/account.","Complete the requested action.","Save or submit.","Verify the expected result."],
    High:["Open the named page.","Complete the requested configuration/action.","Save and validate.","Record the result or error."]
  };
  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[ch]));
  const split = value => String(value || "").split(/[\n;]+/).map(v=>v.trim()).filter(Boolean);
  let ownerToken = localStorage.getItem(ownerStorageKey) || "";
  let account = null;
  let tasks = [];
  let tickets = [];
  let role = "sales";
  let stuck = null;
  const content = document.getElementById("pilot-content");
  const accountSelect = document.getElementById("account-select");

  async function api(url, options={}) {
    let lastError;
    for(let attempt=0;attempt<3;attempt++){
      try {
        const response = await fetch(url, {
          ...options,
          credentials:"same-origin",
          headers:{Accept:"application/json",...(options.body?{"Content-Type":"application/json"}:{}),...options.headers},
          body:options.body===undefined?undefined:JSON.stringify(options.body)
        });
        const data = await response.json().catch(()=>({}));
        if ([502,503,504].includes(response.status) && attempt<2) {
          await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));
          continue;
        }
        if (!response.ok) throw new Error(data.error || "Request failed.");
        return data;
      } catch(error) {
        lastError=error;
        if(attempt<2) await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));
      }
    }
    throw lastError || new Error("Relay backend is temporarily unavailable.");
  }
  function gap(use) {
    const level=capabilityMap[use]||"Unsupported";
    return `<span class="gap ${level.toLowerCase()}">${escape(use)} · ${escape(level)}</span>`;
  }
  function flags(){return (account?.use_cases||[]).filter(use=>capabilityMap[use]!=="Native");}
  function setStatus(message){const el=document.getElementById("pilot-save-status");if(el)el.textContent=message;setSyncStatus(message);}
  function setSyncStatus(message){
    const el=document.getElementById("pilot-sync-status");
    if(el)el.textContent=message;
  }

  async function loadOwner() {
    if (!ownerToken) { renderCreate(); return; }
    try {
      setSyncStatus("Loading…");
      const data=await api(`/api/pilot-onboarding/accounts/${encodeURIComponent(ownerToken)}`);
      account=data.account; tasks=(data.tasks||[]).map(normalizeTask); tickets=data.tickets||[];
      refreshAccountSelect(); render(); setSyncStatus("Saved");
    } catch(error) {
      if(/workspace not found/i.test(error.message)){
        localStorage.removeItem(ownerStorageKey); ownerToken=""; renderCreate();
      } else if(account){
        setSyncStatus("Could not sync — showing saved screen");
        render();
      } else {
        setSyncStatus("Could not load saved workspace");
        renderCreate();
      }
    }
  }

  function normalizeTask(task) {
    let guide=task.guide;
    if (typeof guide==="string") { try { guide=JSON.parse(guide); } catch { guide=[]; } }
    return {
      id:task.id, phase:task.phase, title:task.title, owner:task.owner,
      targetDate:task.target_date, status:task.status, outcome:task.expected_outcome,
      guide:Array.isArray(guide)?guide:[], screenshot:task.screenshot_placeholder, videoUrl:task.video_url
    };
  }

  function refreshAccountSelect() {
    if (!accountSelect) return;
    accountSelect.replaceChildren();
    if (account) accountSelect.add(new Option(account.name,String(account.id)));
  }

  function renderCreate() {
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">LIVE PILOT WORKSPACE</p><h2>Create customer account</h2></div></div>
      <section class="pilot-panel full"><div class="pilot-fields">
        <label>Customer name<input id="new-name" maxlength="160"></label>
        <label>Tech-savviness<select id="new-tech"><option>Low</option><option selected>Medium</option><option>High</option></select></label>
        <label class="full">Primary pain point<textarea id="new-pain" rows="3"></textarea></label>
        <label class="full">Onboarding problems<textarea id="new-problems" rows="3"></textarea></label>
        <label class="full">Outcomes to achieve<textarea id="new-outcomes" rows="3"></textarea></label>
        <label class="full">Workarounds promised<textarea id="new-workarounds" rows="3"></textarea></label>
        <fieldset class="full use-case-picker"><legend>Use cases</legend>${Object.keys(capabilityMap).map(use=>`<label><input type="checkbox" name="new-use" value="${escape(use)}"> ${escape(use)} ${gap(use)}</label>`).join("")}</fieldset>
        <div class="full pilot-actions"><button id="create-account" class="button primary" type="button">Create live workspace</button><span id="create-status" class="muted"></span></div>
      </div></section>`;
    document.getElementById("create-account").addEventListener("click",createAccount);
  }

  async function createAccount() {
    const name=document.getElementById("new-name").value.trim();
    if(!name){document.getElementById("create-status").textContent="Enter a customer name.";return;}
    try {
      const data=await api("/api/pilot-onboarding/accounts",{method:"POST",body:{
        name,techSavviness:document.getElementById("new-tech").value,
        primaryPain:document.getElementById("new-pain").value,
        onboardingProblems:document.getElementById("new-problems").value,
        outcomes:document.getElementById("new-outcomes").value,
        workarounds:document.getElementById("new-workarounds").value,
        useCases:Array.from(document.querySelectorAll('input[name="new-use"]:checked')).map(i=>i.value),
        gapReviews:{}
      }});
      ownerToken=data.account.owner_token;
      localStorage.setItem(ownerStorageKey,ownerToken);
      await loadOwner();
    } catch(error){document.getElementById("create-status").textContent=error.message;}
  }

  function renderSales(){
    const gapReviews=account.gap_reviews||{};
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">LIVE · SALES HANDOFF</p><h2>${escape(account.name)} deal-close intake</h2></div></div>
      <aside class="context-passport" aria-label="Shared customer context">
        <div><strong>Say it once — shared context</strong><p>Sales, CS, support, and the customer portal read this record. Update it here instead of asking the customer to repeat it across departments.</p></div>
        <dl><dt>Main pain</dt><dd>${escape(account.primary_pain||"Not recorded")}</dd><dt>Problems</dt><dd>${escape(account.onboarding_problems||"Not recorded")}</dd><dt>Outcomes</dt><dd>${escape(account.outcomes||"Not recorded")}</dd></dl>
      </aside>
      <div class="pilot-grid"><section class="pilot-panel full"><div class="pilot-fields">
        <label>Customer name<input id="handoff-name" value="${escape(account.name)}"></label>
        <label>Tech-savviness<select id="handoff-tech">${["Low","Medium","High"].map(v=>`<option ${account.tech_savviness===v?"selected":""}>${v}</option>`).join("")}</select></label>
        <label class="full">Primary pain point<textarea id="handoff-pain" rows="3">${escape(account.primary_pain||"")}</textarea></label>
        <label class="full">Onboarding problems<textarea id="handoff-problems" rows="3">${escape(account.onboarding_problems||"")}</textarea></label>
        <label class="full">Outcomes<textarea id="handoff-outcomes" rows="3">${escape(account.outcomes||"")}</textarea></label>
        <label class="full">Workarounds promised<textarea id="handoff-workarounds" rows="3">${escape(account.workarounds||"")}</textarea></label>
        <fieldset class="full use-case-picker"><legend>Use cases</legend>${Object.keys(capabilityMap).map(use=>`<label><input type="checkbox" name="handoff-use" value="${escape(use)}" ${(account.use_cases||[]).includes(use)?"checked":""}> ${escape(use)} ${gap(use)}</label>`).join("")}</fieldset>
        <div class="full pilot-actions"><button id="save-handoff" class="button primary" type="button">Save handoff</button><button id="generate-plan" class="button secondary" type="button">Generate activation plan</button><span id="pilot-save-status" class="muted"></span></div>
      </div></section>
      <section class="pilot-panel"><h3>Gap Detector &amp; expectation review</h3>${flags().map(use=>`<div class="gap-review"><div>${gap(use)}</div><label>Resolution<select data-gap-use="${escape(use)}"><option value="">Choose review</option><option ${gapReviews[use]==="Native"?"selected":""} value="Native">Reframe as native</option><option ${gapReviews[use]==="Workaround"?"selected":""} value="Workaround">Approve workaround</option><option ${gapReviews[use]==="Remove"?"selected":""} value="Remove">Remove/re-scope promise</option></select></label></div>`).join("")||"<p>No capability gaps detected.</p>"}</section>
      <section class="pilot-panel"><h3>Expectation alignment</h3><p>${flags().length?"Resolve or reframe: "+flags().join(", ")+". Promise only native capability or an approved support-led workaround.":"No major capability gaps detected."}</p></section></div>`;
    document.getElementById("save-handoff").addEventListener("click",saveHandoff);
    document.getElementById("generate-plan").addEventListener("click",generatePlan);
  }

  async function saveHandoff(rerender=true){
    setStatus("Saving...");
    const gapReviews={...(account.gap_reviews||{})};
    document.querySelectorAll("[data-gap-use]").forEach(select=>{if(select.value)gapReviews[select.dataset.gapUse]=select.value;});
    const values={
      name:document.getElementById("handoff-name").value,
      techSavviness:document.getElementById("handoff-tech").value,
      primaryPain:document.getElementById("handoff-pain").value,
      onboardingProblems:document.getElementById("handoff-problems").value,
      outcomes:document.getElementById("handoff-outcomes").value,
      workarounds:document.getElementById("handoff-workarounds").value,
      useCases:Array.from(document.querySelectorAll('input[name="handoff-use"]:checked')).map(i=>i.value)
    };
    try {
      await api(`/api/pilot-onboarding/accounts/${encodeURIComponent(ownerToken)}`,{method:"PATCH",body:{
        name:values.name,techSavviness:values.techSavviness,primaryPain:values.primaryPain,
        onboardingProblems:values.onboardingProblems,outcomes:values.outcomes,
        workarounds:values.workarounds,useCases:values.useCases,gapReviews
      }});
      account={...account,name:values.name,tech_savviness:values.techSavviness,primary_pain:values.primaryPain,
        onboarding_problems:values.onboardingProblems,outcomes:values.outcomes,workarounds:values.workarounds,
        use_cases:values.useCases,gap_reviews:gapReviews};
      if(rerender){await loadOwner();}
      setStatus("Saved.");
    } catch(error){setStatus(error.message);}
  }

  async function generatePlan(){
    setStatus("Saving handoff...");
    try {
      await saveHandoff(false);
      const problems=split(document.getElementById("handoff-problems")?.value || "").slice(0,3);
      const outcomes=split(document.getElementById("handoff-outcomes")?.value || "").slice(0,5);
      await api(`/api/pilot-onboarding/accounts/${encodeURIComponent(ownerToken)}/tasks`,{method:"DELETE"});
      const templates=[];
      (account.use_cases||[]).forEach(use=>{
        (useCaseTemplates[use]||[]).forEach(template=>templates.push({...template,sourceUseCase:use}));
      });
      const problemTasks=problems.map((problem,i)=>({
        title:`Resolve ${problem}`,owner:i%2?"CS Rep":"Customer",outcome:outcomes[i]||`A clear resolution is documented for ${problem}.`,
        guide:techGuides[account.tech_savviness]||techGuides.Medium
      }));
      const outcomeTasks=outcomes.slice(problemTasks.length).map((outcome,i)=>({
        title:`Deliver ${outcome}`,owner:i%2?"CS Rep":"Customer",outcome,
        guide:techGuides[account.tech_savviness]||techGuides.Medium
      }));
      const firstWin=[...templates.map(template=>({title:template.title,owner:template.owner,outcome:template.outcome,guide:template.guide})),...problemTasks,...outcomeTasks].slice(0,5);
      if(!firstWin.length)firstWin.push({title:"Confirm the First Win",owner:"CS Rep",outcome:"Customer and CS agree on the first deliverable.",guide:techGuides[account.tech_savviness]||techGuides.Medium});
      for(let i=0;i<firstWin.length;i++){
        const item=firstWin[i];
        await api(`/api/pilot-onboarding/accounts/${encodeURIComponent(ownerToken)}/tasks`,{method:"POST",body:{
          phase:"phase1",title:item.title,owner:item.owner,targetDate:`Day ${i+1}`,status:"To Do",
          expectedOutcome:item.outcome,guide:item.guide,screenshotPlaceholder:"",videoUrl:""
        }});
      }
      await api(`/api/pilot-onboarding/accounts/${encodeURIComponent(ownerToken)}/tasks`,{method:"POST",body:{
        phase:"phase2",title:"Expand later use cases",owner:"CS Rep",targetDate:"Week 3",status:"To Do",
        expectedOutcome:"Later requirements are scoped after the First Win.",
        guide:["Review remaining use cases.","Prioritize Phase 2.","Assign owners.","Schedule delivery.","Record the result."],
        screenshotPlaceholder:"",videoUrl:""
      }});
      role="cs";
      setStatus("Activation plan generated.");
      await loadOwner();
    } catch(error){
      setStatus(error.message || "Activation plan could not be generated.");
    }
  }

  function render(){
    document.querySelectorAll("[data-role]").forEach(b=>b.classList.toggle("active",b.dataset.role===role));
    if(role==="sales")renderSales();
    if(role==="cs")renderTasks();
    if(role==="customer")renderCustomer();
    if(role==="support")renderSupport();
    updateMetrics();
  }

  function taskCard(task,cs,customer=false){
    const guide=task.guide||[];
    const video=/^https?:\/\//i.test(task.videoUrl||"")?task.videoUrl:"";
    return `<article class="task-card"><h3>${escape(task.title)}</h3><div class="task-meta"><span>Owner: ${escape(task.owner)}</span><span>Target: ${escape(task.targetDate)}</span><span>Status: ${escape(task.status)}</span></div><p><strong>Expected outcome:</strong> ${escape(task.outcome)}</p>    ${guide.length?`<div class="guide"><strong>Micro-guide</strong>${task.screenshot?`<p><strong>Screenshot:</strong> ${/^data:image\//.test(task.screenshot)?`<img src="${escape(task.screenshot)}" alt="Task screenshot" style="max-width:100%;height:auto">`:escape(task.screenshot)}</p>`:""}${video?`<p><strong>Video:</strong> <a href="${escape(video)}" target="_blank" rel="noopener noreferrer">Open guide video</a></p>`:""}<ol>${guide.map((step,i)=>`<li>${escape(step)} <button class="text-button" type="button" data-help-task="${task.id}" data-help-step="${i+1}">Get help</button></li>`).join("")}</ol></div>`:""}${cs?`<label>CS status<select data-task-status="${task.id}"><option ${task.status==="To Do"?"selected":""}>To Do</option><option ${task.status==="In Progress"?"selected":""}>In Progress</option><option ${task.status==="Done"?"selected":""}>Done</option></select><small>CS can update all tasks; customer-owned completion is shown separately.</small></label>`:""}${customer&&task.owner==="Customer"?`<label>Customer status<select data-customer-task-status="${task.id}"><option ${task.status==="To Do"?"selected":""}>To Do</option><option ${task.status==="In Progress"?"selected":""}>In Progress</option><option ${task.status==="Done"?"selected":""}>Done</option></select></label>`:""}${customer&&task.owner==="CS Rep"?`<p class="muted">CS-owned task. Customers can use help but cannot change CS status.</p>`:""}</article>`;
  }

  function renderTasks(){
    const phase1=tasks.filter(t=>t.phase==="phase1"),phase2=tasks.filter(t=>t.phase==="phase2");
    const progress=phase1.length?Math.round(phase1.filter(t=>t.status==="Done").length/phase1.length*100):0;
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">LIVE CS DASHBOARD</p><h2>${escape(account.name)} activation plan</h2></div><span class="pilot-badge">${escape(account.tech_savviness)} tech-savviness</span></div>
      <aside class="context-passport" aria-label="Shared customer context"><div><strong>Shared customer context</strong><p>Use this record before asking for information again.</p></div><dl><dt>Main pain</dt><dd>${escape(account.primary_pain||"Not recorded")}</dd><dt>Problems</dt><dd>${escape(account.onboarding_problems||"Not recorded")}</dd><dt>Outcomes</dt><dd>${escape(account.outcomes||"Not recorded")}</dd></dl></aside>
      <section class="pilot-panel full"><h3>Gap Detector</h3>${flags().map(gap).join(" ")||"<span class='gap native'>No flags</span>"}</section>
      <section class="pilot-panel full guide-builder"><h3>Attach micro-guide</h3><div class="pilot-fields"><label>Task<select id="guide-task">${tasks.map(t=>`<option value="${t.id}">${escape(t.title)}</option>`).join("")}</select></label><label>Screenshot<input id="guide-screenshot" type="file" accept="image/png,image/jpeg,image/webp"></label><label>Video URL<input id="guide-video" type="url"></label><label class="full">3–5 steps<textarea id="guide-steps" rows="4"></textarea></label><button id="save-guide" class="button secondary" type="button">Attach guide</button></div></section>
      <section class="pilot-panel full"><div class="phase-head"><h3>Phase 1: First Win (Live Now)</h3><strong>${progress}% complete</strong></div>${phase1.map(t=>taskCard(t,true)).join("")||"<p>No Phase 1 tasks. Generate an activation plan.</p>"}</section>
      <section class="pilot-panel full"><h3>Phase 2: Later</h3>${phase2.map(t=>taskCard(t,true)).join("")||"<p>No Phase 2 tasks.</p>"}</section>`;
    document.querySelectorAll("[data-task-status]").forEach(select=>select.addEventListener("change",()=>updateStatus(select.dataset.taskStatus,select.value)));
    document.querySelectorAll("[data-help-task]").forEach(b=>b.addEventListener("click",()=>openSupport(b.dataset.helpTask,b.dataset.helpStep)));
    document.getElementById("save-guide")?.addEventListener("click",saveGuide);
  }

  async function updateStatus(taskId,status){
    await api(`/api/pilot-onboarding/accounts/${encodeURIComponent(ownerToken)}/tasks/${encodeURIComponent(taskId)}`,{method:"PATCH",body:{status}});
    await loadOwner();
  }
  async function saveGuide(){
    const guide=split(document.getElementById("guide-steps").value.replace(/\n/g,";"));
    if(guide.length<3||guide.length>5){alert("Enter 3–5 guide steps.");return;}
    const file=document.getElementById("guide-screenshot").files?.[0];
    let screenshot="";
    if(file){
      if(file.size>2*1024*1024){alert("Screenshot must be 2 MB or smaller.");return;}
      screenshot=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||""));reader.onerror=reject;reader.readAsDataURL(file);});
    }
    await api(`/api/pilot-onboarding/accounts/${encodeURIComponent(ownerToken)}/tasks/${encodeURIComponent(document.getElementById("guide-task").value)}/guide`,{method:"PATCH",body:{
      guide,screenshotPlaceholder:screenshot,videoUrl:document.getElementById("guide-video").value
    }});
    await loadOwner();
  }

  function renderCustomer(){
    const phase1=tasks.filter(t=>t.phase==="phase1"),phase2=tasks.filter(t=>t.phase==="phase2");
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">CUSTOMER MAGIC-LINK VIEW</p><h2>${escape(account.name)} activation plan</h2></div><span class="pilot-badge">${escape(account.tech_savviness)} tech-savviness</span></div>
      <aside class="context-passport customer-context"><div><strong>Your context is shared</strong><p>Relay uses the details already recorded for this account. Add or confirm only what is new.</p></div><dl><dt>Main pain</dt><dd>${escape(account.primary_pain||"Not recorded")}</dd><dt>Problems</dt><dd>${escape(account.onboarding_problems||"Not recorded")}</dd><dt>Outcomes</dt><dd>${escape(account.outcomes||"Not recorded")}</dd></dl></aside>
      <button id="copy-link" class="button secondary" type="button">Copy customer link</button><span id="copy-status" class="muted"></span>
      <section class="pilot-panel full"><h3>Phase 1: First Win</h3>${phase1.map(t=>taskCard(t,false,true)).join("")||"<p>No tasks yet.</p>"}</section>
      <section class="pilot-panel full"><h3>Phase 2: Later</h3>${phase2.map(t=>taskCard(t,false,true)).join("")||"<p>No later tasks.</p>"}</section>`;
    document.getElementById("copy-link").addEventListener("click",copyLink);
    document.querySelectorAll("[data-customer-task-status]").forEach(select=>select.addEventListener("change",()=>updateCustomerStatus(select.dataset.customerTaskStatus,select.value)));
  }

  async function updateCustomerStatus(taskId,status){
    const token=new URL(location.href).searchParams.get("token");
    await api(`/api/pilot-onboarding/customer/${encodeURIComponent(token)}/tasks/${encodeURIComponent(taskId)}`,{method:"PATCH",body:{status}});
    await customerView(token);
  }

  async function copyLink(){
    const url=`${location.origin}/pilot-onboarding?customer=1&token=${encodeURIComponent(account.magic_token)}`;
    try { await navigator.clipboard.writeText(url); document.getElementById("copy-status").textContent="Link copied."; }
    catch { document.getElementById("copy-status").textContent=url; }
  }

  function renderSupport(){
    const ticketList=tickets.map(ticket=>{
      const task=tasks.find(t=>String(t.id)===String(ticket.task_id));
      return `<article class="support-ticket"><strong>${escape(ticket.status||"Open")}</strong><p>${escape(ticket.message)}</p><small>${task?escape(task.title):"General support"}${ticket.guide_step?` · guide step ${escape(ticket.guide_step)}`:""}</small><label>Status<select data-ticket-status="${ticket.id}"><option ${ticket.status==="Open"?"selected":""}>Open</option><option ${ticket.status==="In Progress"?"selected":""}>In Progress</option><option ${ticket.status==="Resolved"?"selected":""}>Resolved</option><option ${ticket.status==="Closed"?"selected":""}>Closed</option></select></label></article>`;
    }).join("")||"<p>No support tickets yet.</p>";
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">SUPPORT AGENT VIEW</p><h2>${escape(account.name)} context</h2></div></div><div class="pilot-grid">
      <aside class="context-passport"><div><strong>Shared customer context</strong><p>Do not ask the customer to restate this information unless it has changed.</p></div><dl><dt>Main pain</dt><dd>${escape(account.primary_pain||"Not recorded")}</dd><dt>Problems</dt><dd>${escape(account.onboarding_problems||"Not recorded")}</dd><dt>Outcomes</dt><dd>${escape(account.outcomes||"Not recorded")}</dd></dl></aside>
      <section class="pilot-panel"><h3>Sales handoff</h3><p>${escape(account.primary_pain)}</p><p><strong>Problems:</strong> ${escape(account.onboarding_problems)}</p><p><strong>Outcomes:</strong> ${escape(account.outcomes)}</p></section>
      <section class="pilot-panel"><h3>Activation</h3><p>Tech-savviness: ${escape(account.tech_savviness)}</p><p>Gap flags: ${flags().length}</p><p>Tickets: ${tickets.length}</p></section>
      <section class="pilot-panel full"><h3>Support inbox</h3>${ticketList}</section></div>`;
    document.querySelectorAll("[data-ticket-status]").forEach(select=>select.addEventListener("change",()=>updateTicketStatus(select.dataset.ticketStatus,select.value)));
  }

  async function updateTicketStatus(ticketId,status){
    await api(`/api/pilot-onboarding/accounts/${encodeURIComponent(ownerToken)}/tickets/${encodeURIComponent(ticketId)}`,{method:"PATCH",body:{status}});
    await loadOwner();
  }

  function openSupport(taskId,step){
    stuck={taskId,step};
    document.getElementById("support-context").innerHTML=`<div class="context-card"><strong>${escape(account.name)}</strong><br>Tech-savviness: ${escape(account.tech_savviness)}<br>Task ID: ${escape(taskId)} · Step ${escape(step)}<br><strong>Main pain:</strong> ${escape(account.primary_pain||"Not recorded")}<br><strong>Problems/outcomes:</strong> ${escape(account.onboarding_problems||"Not recorded")} → ${escape(account.outcomes||"Not recorded")}</div><p class="muted">Add only what is new or changed. The handoff context is already attached.</p>`;
    const message=document.getElementById("support-message");
    if(message) message.placeholder="Add only what is new or changed";
    document.getElementById("support-drawer").classList.add("open");
  }
  function updateMetrics(){
    document.getElementById("metric-gaps").textContent=flags().length;
    document.getElementById("metric-tickets").textContent=tickets.length;
  }

  async function customerView(token){
    try{
      const data=await api(`/api/pilot-onboarding/customer/${encodeURIComponent(token)}`);
      account=data.account;tasks=(data.tasks||[]).map(normalizeTask);
      document.body.classList.add("customer-share-view");
      role="customer";render();
    }catch(error){content.innerHTML=`<div class="pilot-panel"><h2>Customer link unavailable</h2><p>${escape(error.message)}</p></div>`;}
  }

  document.querySelectorAll("[data-role]").forEach(b=>b.addEventListener("click",()=>{role=b.dataset.role;render();}));
  document.getElementById("new-account-button").addEventListener("click",renderCreate);
  document.getElementById("export-owner-button").addEventListener("click",async()=>{
    if(!ownerToken){setSyncStatus("Create or restore a workspace first.");return;}
    try{await navigator.clipboard.writeText(ownerToken);setSyncStatus("Owner access copied.");}
    catch{setSyncStatus(ownerToken);}
  });
  document.getElementById("restore-owner-button").addEventListener("click",async()=>{
    const token=window.prompt("Paste your owner access token:");
    if(!token)return;
    ownerToken=token.trim();
    localStorage.setItem(ownerStorageKey,ownerToken);
    await loadOwner();
  });
  document.getElementById("feedback-button").addEventListener("click",()=>document.getElementById("feedback-dialog").showModal());
  document.getElementById("feedback-save").addEventListener("click",event=>{
    event.preventDefault();
    const message=document.getElementById("feedback-text").value.trim();
    if(!message)return;
    const feedback=JSON.parse(localStorage.getItem("relay-pilot-feedback")||"[]");
    feedback.push({accountId:account?.id||null,message,createdAt:new Date().toISOString()});
    localStorage.setItem("relay-pilot-feedback",JSON.stringify(feedback));
    document.getElementById("feedback-dialog").close();
  });
  document.getElementById("support-close").addEventListener("click",()=>document.getElementById("support-drawer").classList.remove("open"));
  document.getElementById("support-submit").addEventListener("click",async()=>{
    const message=document.getElementById("support-message").value.trim();if(!message)return;
    await api(`/api/pilot-onboarding/customer/${encodeURIComponent(account.magic_token)}/tickets`,{method:"POST",body:{taskId:stuck?.taskId||null,guideStep:stuck?.step?Number(stuck.step):null,message}});
    const params=new URLSearchParams(location.search);
    if(params.get("customer")==="1"&&params.get("token")) await customerView(params.get("token"));
    else await loadOwner();
    document.getElementById("support-drawer")?.classList.remove("open");
  });

  const params=new URLSearchParams(location.search);
  if(params.get("customer")==="1"&&params.get("token")) customerView(params.get("token"));
  else loadOwner();
})();
