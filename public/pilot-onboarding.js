"use strict";

(() => {
  const api = async (url, options = {}) => {
    const response = await fetch(url, {
      ...options,
      credentials:"same-origin",
      headers:{Accept:"application/json",...(options.body ? {"Content-Type":"application/json"} : {}),...options.headers},
      body:options.body ? JSON.stringify(options.body) : undefined
    });
    const data = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
  };
  const escape = value => String(value ?? "").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const capabilityMap={"Customer portal":"Native","CRM handoff":"Native","Task dependencies":"Native","Custom onboarding analytics":"Unsupported","Jira/Linear sync":"Workaround","Custom CSV validation":"Workaround"};
  const state={role:"sales",accountId:null,account:null,tasks:[],tickets:[],live:true};
  const content=document.getElementById("pilot-content");
  const accountSelect=document.getElementById("account-select");
  const roleSelect=document.getElementById("role-select");
  const params=new URLSearchParams(location.search);

  function gapClass(value){return value.toLowerCase();}
  function gapBadge(use){const level=capabilityMap[use]||"Unsupported";return `<span class="gap ${gapClass(level)}">${escape(use)} · ${escape(level)}</span>`;}
  function flags(account){return (account.use_cases||[]).filter(use=>capabilityMap[use]!=="Native");}

  async function loadAccounts() {
    const data=await api("/api/product/pilot-onboarding/accounts");
    accountSelect.replaceChildren();
    data.accounts.forEach(account=>accountSelect.add(new Option(account.name,String(account.id))));
    if (!data.accounts.length) {accountSelect.add(new Option("No accounts yet",""));state.accountId=null;renderEmpty();return;}
    const requested=params.get("account");
    state.accountId=String(requested&&data.accounts.some(a=>String(a.id)==requested)?requested:data.accounts[0].id);
    accountSelect.value=state.accountId;
    await loadAccount();
  }

  async function loadAccount() {
    if (!state.accountId) return renderEmpty();
    const data=await api(`/api/product/pilot-onboarding/accounts/${state.accountId}`);
    state.account=data.account;state.tasks=data.tasks||[];state.tickets=data.tickets||[];
    render();
  }

  function renderEmpty(){
    content.innerHTML=`<div class="pilot-panel"><h2>No live customer accounts yet</h2><p>Create an account to start a sales handoff and activation plan.</p><button id="empty-create" class="button primary" type="button">Create account</button></div>`;
    document.getElementId("empty-create")?.addEventListener("click",openCreate);
  }

  function openCreate(){
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">LIVE ACCOUNT</p><h2>Create customer account</h2></div></div><section class="pilot-panel full">
      <div class="pilot-fields">
        <label>Customer name<input id="new-name" required></label><label>Tech-savviness<select id="new-tech"><option>Low</option><option selected>Medium</option><option>High</option></select></label>
        <label class="full">Primary pain point<textarea id="new-pain" rows="3"></textarea></label>
        <label class="full">Onboarding problems<textarea id="new-problems" rows="3"></textarea></label>
        <label class="full">Outcomes<textarea id="new-outcomes" rows="3"></textarea></label>
        <label class="full">Promised workarounds<textarea id="new-workarounds" rows="3"></textarea></label>
        <fieldset class="full use-case-picker"><legend>Use cases</legend>${Object.keys(capabilityMap).map(use=>`<label><input type="checkbox" name="new-use" value="${escape(use)}"> ${escape(use)} ${gapBadge(use)}</label>`).join("")}</fieldset>
        <div class="full pilot-actions"><button id="create-account" class="button primary" type="button">Create live account</button><span id="create-status" class="muted"></span></div>
      </div></section>`;
    document.getElementById("create-account").addEventListener("click",createAccount);
  }

  async function createAccount(){
    const status=document.getElementById("create-status");
    try {
      const data=await api("/api/product/pilot-onboarding/accounts",{method:"POST",body:{
        name:document.getElementById("new-name").value,
        techSavviness:document.getElementById("new-tech").value,
        primaryPain:document.getElementById("new-pain").value,
        onboardingProblems:document.getElementById("new-problems").value,
        outcomes:document.getElementById("new-outcomes").value,
        workarounds:document.getElementById("new-workarounds").value,
        useCases:Array.from(document.querySelectorAll('input[name="new-use"]:checked')).map(input=>input.value)
      }});
      state.accountId=String(data.account.id);await loadAccounts();
    } catch(error){status.textContent=error.message;}
  }

  function renderSales(){
    const a=state.account;
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">LIVE · SALES HANDOFF</p><h2>${escape(a.name)} deal-close intake</h2></div></div>
      <div class="pilot-grid"><section class="pilot-panel full"><div class="pilot-fields">
        <label>Customer name<input id="handoff-name" value="${escape(a.name)}"></label><label>Tech-savviness<select id="handoff-tech">${["Low","Medium","High"].map(v=>`<option ${a.tech_savviness===v?"selected":""}>${v}</option>`).join("")}</select></label>
        <label class="full">Primary pain point<textarea id="handoff-pain" rows="3">${escape(a.primary_pain)}</textarea></label>
        <label class="full">Onboarding problems<textarea id="handoff-problems" rows="3">${escape(a.onboarding_problems)}</textarea></label>
        <label class="full">Outcomes<textarea id="handoff-outcomes" rows="3">${escape(a.outcomes)}</textarea></label>
        <label class="full">Promised workarounds<textarea id="handoff-workarounds" rows="3">${escape(a.workarounds)}</textarea></label>
        <fieldset class="full use-case-picker"><legend>Use cases</legend>${Object.keys(capabilityMap).map(use=>`<label><input type="checkbox" name="handoff-use" value="${escape(use)}" ${(a.use_cases||[]).includes(use)?"checked":""}> ${escape(use)} ${gapBadge(use)}</label>`).join("")}</fieldset>
        <div class="full pilot-actions"><button id="save-handoff" class="button primary" type="button">Save live handoff</button><button id="generate-plan" class="button secondary" type="button">Generate activation plan</button><span id="handoff-status" class="muted"></span></div>
      </div></section>
      <section class="pilot-panel"><h3>Gap Detector</h3>${(a.use_cases||[]).map(gapBadge).join(" ")||"<p>No use cases selected.</p>"}</section>
      <section class="pilot-panel"><h3>Expectation alignment</h3><p>${flags(a).length?"Resolve or reframe: "+flags(a).join(", ")+". Promise native capability or an agreed support-led workaround only.":"No major gaps detected."}</p></section></div>`;
    document.getElementById("save-handoff").addEventListener("click",saveHandoff);
    document.getElementById("generate-plan").addEventListener("click",generatePlan);
  }

  async function saveHandoff(){
    await api(`/api/product/pilot-onboarding/accounts/${state.accountId}`,{method:"PATCH",body:{
      name:document.getElementById("handoff-name").value,techSavviness:document.getElementById("handoff-tech").value,
      primaryPain:document.getElementById("handoff-pain").value,onboardingProblems:document.getElementById("handoff-problems").value,
      outcomes:document.getElementById("handoff-outcomes").value,workarounds:document.getElementById("handoff-workarounds").value,
      useCases:Array.from(document.querySelectorAll('input[name="handoff-use"]:checked')).map(input=>input.value)
    }});document.getElementById("handoff-status").textContent="Saved.";await loadAccount();
  }

  async function generatePlan(){
    await saveHandoff();
    const problems=(document.getElementById("handoff-problems").value||"").split(/[\n;]+/).map(x=>x.trim()).filter(Boolean).slice(0,3);
    const outcomes=(document.getElementById("handoff-outcomes").value||"").split(/[\n;]+/).map(x=>x.trim()).filter(Boolean).slice(0,5);
    for(let i=0;i<Math.min(5,Math.max(problems.length,outcomes.length)||1);i++){
      await api(`/api/product/pilot-onboarding/accounts/${state.accountId}/tasks`,{method:"POST",body:{
        phase:"phase1",title:problems[i]?`Resolve ${problems[i]}`:`Deliver ${outcomes[i]||"First Win"}`,
        owner:i%2?"CS Rep":"Customer",targetDate:`Day ${i+1}`,status:"To Do",
        expectedOutcome:outcomes[i]||problems[i]||"First Win completed",
        guide:["Open the task.","Confirm the expected outcome.","Complete the specific action.","Record completion."]
      }});
    }
    await loadAccount();
  }

  function taskCard(task){
    const guides=task.guide||[];
    return `<article class="task-card ${state.account.tech_savviness.toLowerCase()}"><h3>${escape(task.title)}</h3><div class="task-meta"><span>Owner: ${escape(task.owner)}</span><span>Target: ${escape(task.target_date)}</span><span>Status: ${escape(task.status)}</span></div><p><strong>Expected outcome:</strong> ${escape(task.expected_outcome)}</p>
      ${guides.length?`<div class="guide"><strong>Micro-guide</strong><ol>${guides.map((step,i)=>`<li>${escape(step)} <button class="text-button" type="button" data-help-task="${task.id}" data-help-step="${i+1}">Get help</button></li>`).join("")}</ol></div>`:""}
      <label>Status<select data-task-status="${task.id}"><option ${task.status==="To Do"?"selected":""}>To Do</option><option ${task.status==="In Progress"?"selected":""}>In Progress</option><option ${task.status==="Done"?"selected":""}>Done</option></select></label></article>`;
  }

  function renderTasks(customer=false){
    const a=state.account,phase1=state.tasks.filter(t=>t.phase==="phase1"),phase2=state.tasks.filter(t=>t.phase==="phase2");
    const progress=phase1.length?Math.round(phase1.filter(t=>t.status==="Done").length/phase1.length*100):0;
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">${customer?"CUSTOMER MAGIC LINK":"LIVE CS DASHBOARD"}</p><h2>${escape(a.name)} activation plan</h2></div><span class="pilot-badge">${escape(a.tech_savviness)} tech-savviness</span></div>
      ${customer?`<div class="pilot-actions customer-share"><button id="copy-link" class="button secondary" type="button">Copy magic link</button></div>`:`<section class="pilot-panel full"><h3>Gap Detector</h3>${flags(a).length?flags(a).map(gapBadge).join(" "):"<span class='gap native'>No flags</span>"}</section>
      <section class="pilot-panel full guide-builder"><h3>Attach micro-guide</h3><div class="pilot-fields"><label>Task<select id="guide-task">${state.tasks.map(t=>`<option value="${t.id}">${escape(t.title)}</option>`).join("")}</select></label><label>Screenshot placeholder<input id="guide-image"></label><label class="full">Video URL<input id="guide-video"></label><label class="full">3–5 steps<textarea id="guide-steps" rows="4"></textarea></label><button id="save-guide" class="button secondary" type="button">Attach guide</button></div></section>`}
      <section class="pilot-panel full"><div class="phase-head"><h3>Phase 1: First Win (Live Now)</h3><strong>${progress}% complete</strong></div>${phase1.map(taskCard).join("")||"<p>No Phase 1 tasks yet. Generate a plan from the Sales Handoff.</p>"}</section>
      <section class="pilot-panel full"><h3>Phase 2: Later</h3>${phase2.map(taskCard).join("")||"<p>No Phase 2 tasks yet.</p>"}</section>`;
    document.querySelectorAll("[data-task-status]").forEach(select=>select.addEventListener("change",()=>updateTask(select.dataset.taskStatus,select.value)));
    document.querySelectorAll("[data-help-task]").forEach(button=>button.addEventListener("click",()=>openSupport(button.dataset.helpTask,button.dataset.helpStep)));
    document.getElementById("save-guide")?.addEventListener("click",saveGuide);
    document.getElementById("copy-link")?.addEventListener("click",()=>navigator.clipboard?.writeText(`${location.origin}/pilot-onboarding.html?customer=1&token=${encodeURIComponent(a.magic_token)}`));
  }

  async function saveGuide(){
    const taskId=document.getElementById("guide-task").value;
    const guide=document.getElementById("guide-steps").value.split(/[\n;]+/).map(step=>step.trim()).filter(Boolean);
    if(guide.length<3||guide.length>5){alert("Enter 3–5 guide steps.");return;}
    await api(`/api/product/pilot-onboarding/tasks/${taskId}/guide`,{method:"PATCH",body:{
      guide,
      screenshotPlaceholder:document.getElementById("guide-image").value,
      videoUrl:document.getElementById("guide-video").value
    }});
    await loadAccount();
  }

  async function updateTask(taskId,status){await api(`/api/product/pilot-onboarding/tasks/${taskId}`,{method:"PATCH",body:{status}});await loadAccount();}
  function openSupport(taskId,step){
    document.getElementById("support-context").innerHTML=`<div class="context-card"><strong>${escape(state.account.name)}</strong><br>Tech-savviness: ${escape(state.account.tech_savviness)}<br>Task ID: ${escape(taskId)} · Step ${escape(step)}</div>`;
    document.getElementById("support-drawer").classList.add("open");
  }

  function renderSupport(){
    content.innerHTML=`<div class="pilot-view-head"><div><p class="eyebrow">SUPPORT AGENT VIEW</p><h2>${escape(state.account.name)} live context</h2></div></div><div class="pilot-grid">
      <section class="pilot-panel"><h3>Handoff</h3><p>${escape(state.account.primary_pain)}</p><p><strong>Problems:</strong> ${escape(state.account.onboarding_problems)}</p><p><strong>Outcomes:</strong> ${escape(state.account.outcomes)}</p></section>
      <section class="pilot-panel"><h3>Activation</h3><p>Tech-savviness: ${escape(state.account.tech_savviness)}</p><p>Gap flags: ${flags(state.account).length}</p><p>Tasks: ${state.tasks.length} · Tickets: ${state.tickets.length}</p></section></div>`;
  }

  function render(){
    document.querySelectorAll("[data-role]").forEach(button=>button.classList.toggle("active",button.dataset.role===state.role));
    roleSelect.value=state.role;
    if(!state.account){renderEmpty();return;}
    if(state.role==="sales")renderSales();
    if(state.role==="cs")renderTasks(false);
    if(state.role==="customer")renderTasks(true);
    if(state.role==="support")renderSupport();
    document.getElementById("metric-gaps").textContent=flags(state.account).length;
    document.getElementById("metric-tickets").textContent=state.tickets.length;
  }

  async function customerView(token){
    state.live=true;
    const data=await api(`/api/product/pilot-onboarding/customer/${encodeURIComponent(token)}`);
    state.account=data.account;state.tasks=data.tasks||[];state.tickets=[];state.role="customer";
    renderTasks(true);
  }

  accountSelect.addEventListener("change",()=>{state.accountId=accountSelect.value;loadAccount();});
  roleSelect.addEventListener("change",()=>{state.role=roleSelect.value;render();});
  document.querySelectorAll("[data-role]").forEach(button=>button.addEventListener("click",()=>{state.role=button.dataset.role;render();}));
  document.getElementById("new-account-button").addEventListener("click",openCreate);
  document.getElementById("feedback-button").addEventListener("click",()=>document.getElementById("feedback-dialog").showModal());
  document.getElementById("feedback-save").addEventListener("click",async event=>{
    event.preventDefault();
    const message=document.getElementById("feedback-text").value;
    if(params.get("customer")==="1") return;
    await api("/api/product/pilot-onboarding/feedback",{method:"POST",body:{message,accountId:state.accountId}});
    document.getElementById("feedback-dialog").close();
  });
  document.getElementById("support-close").addEventListener("click",()=>document.getElementById("support-drawer").classList.remove("open"));
  document.getElementById("support-submit").addEventListener("click",async()=>{
    const message=document.getElementById("support-message").value;
    if(params.get("customer")==="1"&&params.get("token")){
      await api(`/api/product/pilot-onboarding/customer/${encodeURIComponent(params.get("token"))}/tickets`,{method:"POST",body:{message,taskId:null,guideStep:null}});
    } else {
      await api(`/api/product/pilot-onboarding/accounts/${state.accountId}/tickets`,{method:"POST",body:{message,taskId:null,guideStep:null}});
      await loadAccount();
    }
    document.getElementById("support-drawer").classList.remove("open");
  });

  (async()=>{
    if(params.get("customer")==="1"&&params.get("token")){await customerView(params.get("token"));return;}
    try{const session=await api("/api/product/me");if(!session.workspace?.pilotOnboardingEnabled){location.replace("/product.html");return;}await loadAccounts();}
    catch(error){location.replace("/product.html");}
  })();
})();
