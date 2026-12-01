(() => {
  const el = id => document.getElementById(id);
  const form = el("cargurus-form"), status = el("cargurus-status");
  const endpoint = "api/syndication/cargurus";
  let generation = 0;
  async function load() {
    const current = ++generation;
    form.hidden = true;
    el("cargurus-download").hidden = true;
    el("cargurus-issues").replaceChildren();
    status.textContent = "Checking inventory…";
    try {
      const res = await window.readDealerDesk(endpoint, {cache:"no-store"});
      if (!res.ok) throw new Error("Sign in to view inventory syndication.");
      const data = await res.json();
      if (current !== generation) return;
      const state = data.requested ? "Authorized for delivery after provider setup." : "Scheduled delivery is off.";
      const last = data.lastSent ? " Last delivered " + new Date(data.lastSent).toLocaleString() + " (" + data.sentRows + " vehicles)." : "";
      status.textContent = [state, data.eligible + " eligible; " + data.excluded.length + " excluded.", ...data.blockers, last, data.lastResult || ""].filter(Boolean).join(" ");
      form.hidden = !data.canConfigure;
      form.elements.dealerId.value = data.dealerId || "";
      form.elements.crmEmail.value = data.crmEmail || "";
      form.elements.crmFormat.value = data.crmFormat || "";
      form.elements.requested.checked = data.requested;
      el("cargurus-download").hidden = data.blockers.length > 0 || !data.canExport;
      for (const row of data.excluded) {
        const li = document.createElement("li");
        li.textContent = (row.stock || row.vin) + " · " + row.issues.join(", ");
        el("cargurus-issues").append(li);
      }
    } catch (error) { if (current === generation) status.textContent = error.message; }
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      const res = await window.readDealerDesk(endpoint, {method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({crmEmail:form.elements.crmEmail.value.trim(),crmFormat:form.elements.crmFormat.value,requested:form.elements.requested.checked})});
      if (!res.ok) throw new Error(res.status === 422 ? "Enter a valid CRM lead email and select the format it accepts." : "Could not save CarGurus settings.");
      await load();
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  });
  el("cargurus-refresh").addEventListener("click",load);
  document.querySelector('[data-view="marketing"]').addEventListener("click",load);
  if (el("cargurus-status").offsetParent) load();
})();
