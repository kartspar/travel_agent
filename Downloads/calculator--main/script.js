function el(id){return document.getElementById(id)}

let chartInstances = {outrights: null, spreads: null, sr1: null, zq: null};

// Tab Switching
function switchTab(tabName){
  document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
  
  const targetTab = el(`${tabName}-tab`);
  const targetBtn = document.querySelector(`.tab-btn[data-tab="${tabName}"]`);
  
  if(targetTab) targetTab.classList.add('active');
  if(targetBtn) targetBtn.classList.add('active');
  
  // Load dashboard data when switching to dashboard tab
  if(tabName === 'dashboard'){
    loadDashboardData();
  }
}

// Dashboard rendering functions
function renderContractsTableDash(contracts){
  const tbody = el('contracts-body-dash');
  if(!tbody) return;
  tbody.innerHTML = '';
  if(!contracts || contracts.length === 0){
    tbody.innerHTML = '<tr><td colspan="5">No contract data</td></tr>';
    return;
  }
  contracts.forEach(item => {
    const tr = document.createElement('tr');
    
    const tdContract = document.createElement('td');
    tdContract.textContent = item.contract;
    tdContract.style.fontWeight = '600';
    
    const tdSr1Price = document.createElement('td');
    tdSr1Price.textContent = item.sr1_price !== null && item.sr1_price !== undefined ? item.sr1_price.toFixed(4) : 'N/A';
    
    const tdSr1Rate = document.createElement('td');
    tdSr1Rate.textContent = item.sr1_implied_rate !== null && item.sr1_implied_rate !== undefined ? item.sr1_implied_rate.toFixed(3) + '%' : 'N/A';
    
    const tdZqPrice = document.createElement('td');
    tdZqPrice.textContent = item.zq_price !== null && item.zq_price !== undefined ? item.zq_price.toFixed(4) : 'N/A';
    
    const tdZqRate = document.createElement('td');
    tdZqRate.textContent = item.zq_implied_rate !== null && item.zq_implied_rate !== undefined ? item.zq_implied_rate.toFixed(3) + '%' : 'N/A';
    
    tr.appendChild(tdContract);
    tr.appendChild(tdSr1Price);
    tr.appendChild(tdSr1Rate);
    tr.appendChild(tdZqPrice);
    tr.appendChild(tdZqRate);
    tbody.appendChild(tr);
  });
}

function renderImpliedMeetingsTableDash(rows){
  const tbody = el('implied-meetings-body-dash');
  if(!tbody) return;
  tbody.innerHTML = '';
  if(!rows || rows.length === 0){
    tbody.innerHTML = '<tr><td colspan="5">No implied meeting data</td></tr>';
    return;
  }
  rows.forEach(item => {
    const tr = document.createElement('tr');
    
    const tdDate = document.createElement('td');
    tdDate.textContent = item.meeting_date;
    tdDate.style.fontWeight = '600';
    
    const tdMove = document.createElement('td');
    const moveBps = Number(item.implied_move_bps);
    tdMove.textContent = moveBps.toFixed(2);
    tdMove.style.color = moveBps < 0 ? '#d32f2f' : '#388e3c';
    tdMove.style.fontWeight = '600';
    
    const tdDir = document.createElement('td');
    tdDir.textContent = item.direction;
    tdDir.style.color = item.direction === 'Cut' ? '#d32f2f' : '#388e3c';
    
    const tdCum = document.createElement('td');
    const cumBps = Number(item.cumulative_bps);
    tdCum.textContent = cumBps.toFixed(2);
    tdCum.style.color = cumBps < 0 ? '#d32f2f' : '#388e3c';
    
    const tdEffr = document.createElement('td');
    tdEffr.textContent = Number(item.implied_effr_after_meeting).toFixed(2) + '%';
    
    tr.appendChild(tdDate);
    tr.appendChild(tdMove);
    tr.appendChild(tdDir);
    tr.appendChild(tdCum);
    tr.appendChild(tdEffr);
    tbody.appendChild(tr);
  });
}

function renderSR1Chart(contracts){
  const ctx = el('sr1-chart');
  if(!ctx) return;
  
  const labels = contracts.map(c => c.contract);
  const prices = contracts.map(c => c.sr1_price);
  const rates = contracts.map(c => c.sr1_implied_rate);
  
  if(chartInstances.sr1) chartInstances.sr1.destroy();
  chartInstances.sr1 = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'SR1 Implied Rate (%)',
        data: rates,
        borderColor: '#2196F3',
        backgroundColor: 'rgba(33, 150, 243, 0.1)',
        tension: 0.3,
        fill: true,
        pointRadius: 4,
        pointBackgroundColor: '#2196F3',
        yAxisID: 'y'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {display: true, position: 'top'},
        tooltip: {
          callbacks: {
            label: function(context) {
              return `Rate: ${context.parsed.y.toFixed(3)}% | Price: ${prices[context.dataIndex].toFixed(4)}`;
            }
          }
        }
      },
      scales: {
        y: {
          title: {display: true, text: 'Implied Rate (%)'},
          ticks: {callback: function(value) { return value.toFixed(2) + '%' }}
        }
      }
    }
  });
}

function renderZQChart(contracts){
  const ctx = el('zq-chart');
  if(!ctx) return;
  
  const labels = contracts.map(c => c.contract);
  const prices = contracts.map(c => c.zq_price);
  const rates = contracts.map(c => c.zq_implied_rate);
  
  if(chartInstances.zq) chartInstances.zq.destroy();
  chartInstances.zq = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'ZQ Implied Rate (%)',
        data: rates,
        borderColor: '#ff9800',
        backgroundColor: 'rgba(255, 152, 0, 0.1)',
        tension: 0.3,
        fill: true,
        pointRadius: 4,
        pointBackgroundColor: '#ff9800',
        yAxisID: 'y'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {display: true, position: 'top'},
        tooltip: {
          callbacks: {
            label: function(context) {
              return `Rate: ${context.parsed.y.toFixed(3)}% | Price: ${prices[context.dataIndex].toFixed(4)}`;
            }
          }
        }
      },
      scales: {
        y: {
          title: {display: true, text: 'Implied Rate (%)'},
          ticks: {callback: function(value) { return value.toFixed(2) + '%' }}
        }
      }
    }
  });
}

async function loadDashboardData(){
  try{
    // Fetch contracts
    const contractsResp = await fetch('/api/get-contracts?count=12');
    const contractsData = await contractsResp.json();
    if(contractsData.success && contractsData.contracts){
      renderContractsTableDash(contractsData.contracts);
      renderSR1Chart(contractsData.contracts);
      renderZQChart(contractsData.contracts);
    }
    
    // Fetch implied meetings
    const meetingsResp = await fetch('/api/implied-meetings?count=12');
    const meetingsData = await meetingsResp.json();
    if(meetingsData.success && meetingsData.meetings){
      renderImpliedMeetingsTableDash(meetingsData.meetings);
    }
    
    // Fetch rates for dashboard display
    const ratesResp = await fetch('/api/get-rates');
    const ratesData = await ratesResp.json();
    if(ratesData.success){
      const sofrDisp = el('sofr-display-dash');
      const effrDisp = el('effr-display-dash');
      const sofrDate = el('sofr-date');
      const effrDate = el('effr-date');
      
      if(sofrDisp) sofrDisp.textContent = ratesData.sofr + '%';
      if(effrDisp) effrDisp.textContent = ratesData.effr + '%';
      if(sofrDate) sofrDate.textContent = `As of: ${ratesData.sofr_date || 'N/A'}`;
      if(effrDate) effrDate.textContent = `As of: ${ratesData.effr_date || 'N/A'}`;
    }
  }catch(e){
    console.error('Error loading dashboard data:', e);
  }
}

function gatherInputs(){
  const effr = el('effr').value.trim();
  const me = el('me').value.trim() || '0';
  const qe = el('qe').value.trim() || '0';
  const ye = el('ye').value.trim() || '0';
  const inputs = Array.from(document.querySelectorAll('#meetings input[data-date]'));
  const meetings = {};
  inputs.forEach(inp => { meetings[inp.getAttribute('data-date')] = inp.value.trim() || '0' });
  return {effr, me, qe, ye, meetings};
}

function renderContractsTable(contracts){
  const tbody = el('contracts-body');
  if(!tbody) return;
  tbody.innerHTML = '';
  if(!contracts || contracts.length === 0){
    tbody.innerHTML = '<tr><td colspan="3">No contract data</td></tr>';
    return;
  }
  console.log(`[DEBUG] Rendering ${contracts.length} contracts:`, contracts.map(c => `${c.contract}: SR1=${c.sr1_price}, ZQ=${c.zq_price}`));
  contracts.forEach(item => {
    const tr = document.createElement('tr');
    const tdContract = document.createElement('td');
    tdContract.textContent = item.contract;
    const tdSr1 = document.createElement('td');
    tdSr1.textContent = item.sr1_price !== null && item.sr1_price !== undefined ? item.sr1_price.toFixed(4) : 'N/A';
    const tdZq = document.createElement('td');
    tdZq.textContent = item.zq_price !== null && item.zq_price !== undefined ? item.zq_price.toFixed(4) : 'N/A';
    tr.appendChild(tdContract);
    tr.appendChild(tdSr1);
    tr.appendChild(tdZq);
    tbody.appendChild(tr);
  });
}

function renderImpliedMeetingsTable(rows){
  const tbody = el('implied-meetings-body');
  if(!tbody) return;
  tbody.innerHTML = '';
  if(!rows || rows.length === 0){
    tbody.innerHTML = '<tr><td colspan="4">No implied meeting data</td></tr>';
    return;
  }
  rows.forEach(item => {
    const tr = document.createElement('tr');
    const tdDate = document.createElement('td');
    tdDate.textContent = item.meeting_date;
    const tdMove = document.createElement('td');
    tdMove.textContent = Number(item.implied_move_bps).toFixed(2);
    const tdDir = document.createElement('td');
    tdDir.textContent = item.direction;
    const tdCum = document.createElement('td');
    tdCum.textContent = Number(item.cumulative_bps).toFixed(2);
    tr.appendChild(tdDate);
    tr.appendChild(tdMove);
    tr.appendChild(tdDir);
    tr.appendChild(tdCum);
    tbody.appendChild(tr);
  });
}

async function fetchContractsStrip(){
  try{
    const resp = await fetch('/api/get-contracts?count=12');
    const j = await resp.json();
    if(!j.success){
      renderContractsTable([]);
      return;
    }
    renderContractsTable(j.contracts || []);
  }catch(e){
    renderContractsTable([]);
  }
}

async function fetchImpliedMeetings(){
  try{
    const resp = await fetch('/api/implied-meetings?count=12');
    const j = await resp.json();
    if(!j.success){
      renderImpliedMeetingsTable([]);
      return;
    }
    renderImpliedMeetingsTable(j.meetings || []);
  }catch(e){
    renderImpliedMeetingsTable([]);
  }
}

function renderCharts(results){
  if(!results || results.length === 0) return;
  const months = results.map(r => r.month.replace(' 2026', ''));
  const outrights = results.map(r => r.outright);
  const spreads = results.map((r, i) => i < results.length - 1 ? r.outright - results[i+1].outright : null);
  
  // Outrights Chart
  const ctxOutrights = el('outrights-chart');
  if(chartInstances.outrights) chartInstances.outrights.destroy();
  chartInstances.outrights = new Chart(ctxOutrights, {
    type: 'line',
    data: {
      labels: months,
      datasets: [{
        label: 'Outright',
        data: outrights,
        borderColor: '#1e3a5f',
        backgroundColor: 'rgba(30, 58, 95, 0.05)',
        tension: 0.3,
        fill: true,
        pointRadius: 3,
        pointBackgroundColor: '#1e3a5f'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {legend: {display: false}},
      scales: {
        y: {beginAtZero: false}
      }
    }
  });
  
  // Spreads Chart
  const ctxSpreads = el('spreads-chart');
  if(chartInstances.spreads) chartInstances.spreads.destroy();
  chartInstances.spreads = new Chart(ctxSpreads, {
    type: 'bar',
    data: {
      labels: months,
      datasets: [{
        label: '1M Spread',
        data: spreads,
        backgroundColor: spreads.map(s => s !== null && s >= 0 ? '#4CAF50' : '#f44336'),
        borderRadius: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {legend: {display: false}},
      scales: {
        y: {beginAtZero: true}
      }
    }
  });
}

// Helpers for bp adjustment
function parseToBps(text){
  if(text === undefined || text === null) return 0;
  let s = String(text).trim();
  if(s === '') return 0;
  if(s.toLowerCase().endsWith('bps')){
    const v = parseFloat(s.slice(0,-3)); return isNaN(v)?0:v;
  }
  if(s.endsWith('%')){
    const v = parseFloat(s.slice(0,-1)); return isNaN(v)?0: v*100;
  }
  // plain number heuristic: >50 -> percent, else bps
  const v = parseFloat(s);
  if(isNaN(v)) return 0;
  if(Math.abs(v) > 50) return v*100; // large number assume percent
  return v; // treat as bps
}

function formatFromBps(bps, originalText){
  const orig = (originalText||'').toString().trim();
  if(orig.endsWith('%')){
    const pct = (bps/100.0).toFixed(2);
    return pct.replace(/\.00$/,'') + '%';
  }
  // if original explicitly used 'bps' or plain numeric, return bps with bps suffix
  return Math.round(bps) + 'bps';
}

function adjustBps(inputElem, delta){
  if(!inputElem) return;
  const cur = inputElem.value;
  const curBps = parseToBps(cur);
  const newBps = curBps + delta;
  inputElem.value = formatFromBps(newBps, cur);
  // trigger input/change to allow other handlers
  inputElem.dispatchEvent(new Event('input', {bubbles:true}));
  inputElem.dispatchEvent(new Event('change', {bubbles:true}));
}

// Delegated click handler for +/- buttons
document.addEventListener('click', function(e){
  const btn = e.target;
  if(btn.classList && (btn.classList.contains('bp-incr') || btn.classList.contains('bp-decr'))){
    const wrapper = btn.closest('.input-with-controls');
    if(!wrapper) return;
    const input = wrapper.querySelector('input.bp-input') || wrapper.querySelector('input');
    if(!input) return;
    const delta = btn.classList.contains('bp-incr')? 1 : -1;
    adjustBps(input, delta);
  }
});

function renderTable(results){
  const tbody = el('table').querySelector('tbody');
  tbody.innerHTML = '';
  if(!results || results.length===0){
    tbody.innerHTML = '<tr><td colspan="4">No results</td></tr>';
    return;
  }
  for(let i=0; i<results.length; i++){
    const r = results[i];
    const tr = document.createElement('tr');
    const td1 = document.createElement('td'); td1.textContent = r.month;
    const td2 = document.createElement('td'); td2.textContent = r.avg_rate.toFixed(4);
    const td3 = document.createElement('td'); td3.textContent = r.outright.toFixed(4);
    const td4 = document.createElement('td');
    // 1M spread = outright[i] - outright[i+1]
    if(i < results.length - 1){
      const spread = r.outright - results[i+1].outright;
      td4.textContent = spread.toFixed(4);
    } else {
      td4.textContent = 'N/A'; // last month has no next month
    }
    tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3); tr.appendChild(td4);
    tbody.appendChild(tr);
  }
  renderCharts(results);
}

async function computeAndRender(){
  const payload = gatherInputs();
  try{
    const resp = await fetch('/api/compute',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const j = await resp.json();
    if(!j.success){ alert('Compute error: '+(j.error||'unknown')); return; }
    window.currentResults = j.data;
    renderTable(j.data);
  }catch(e){ alert('Network error: '+e.message) }
}

async function downloadCSV(){
  const payload = gatherInputs();
  try{
    const resp = await fetch('/api/download-csv',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!resp.ok){ const t=await resp.text(); alert('Download failed: '+t); return; }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='outrights_2026.csv'; a.click(); URL.revokeObjectURL(url);
  }catch(e){ alert('Network error: '+e.message) }
}

async function downloadExcel(){
  const payload = gatherInputs();
  try{
    const resp = await fetch('/api/download-excel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!resp.ok){ const t=await resp.text(); alert('Download failed: '+t); return; }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='outrights_2026.xlsx'; a.click(); URL.revokeObjectURL(url);
  }catch(e){ alert('Network error: '+e.message) }
}

async function saveCase(){
  if(!window.currentResults){ alert('Compute first'); return; }
  const name = prompt('Case name','Case '+(Date.now()));
  if(name===null) return;
  const payload = gatherInputs(); payload.name = name;
  try{
    const resp = await fetch('/api/save-case',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const j = await resp.json();
    if(!j.success){ alert('Save failed: '+(j.error||'unknown')); return; }
    await loadCases();
    alert('Saved: '+j.case.name);
  }catch(e){ alert('Network error: '+e.message) }
}

async function loadCases(){
  try{
    const resp = await fetch('/api/list-cases');
    const j = await resp.json();
    if(!j.success) return;
    const selector = el('case-selector'); selector.innerHTML='<option value="">Show All Cases</option>';
    const list = el('case-list'); list.innerHTML='';
    const checkboxes = el('case-checkboxes'); checkboxes.innerHTML='';
    window.allCases = j.cases || [];
    j.cases.forEach(c=>{
      const opt = document.createElement('option'); opt.value=c.id; opt.textContent=c.name; selector.appendChild(opt);
      // case list entry with Load and Delete buttons
      const div = document.createElement('div'); 
      const title = document.createElement('span'); title.textContent = `${c.name} (${c.created})`; title.style.marginRight = '8px';
      const loadBtn = document.createElement('button'); loadBtn.textContent = 'Load'; loadBtn.style.marginRight='6px'; loadBtn.style.padding='2px 6px'; loadBtn.style.fontSize='11px';
      loadBtn.addEventListener('click', ()=>{ getCase(c.id); });
      const delBtn = document.createElement('button'); delBtn.textContent = 'Delete'; delBtn.style.padding='2px 6px'; delBtn.style.fontSize='11px'; delBtn.style.marginLeft='6px'; delBtn.style.background='#fa5252';
      delBtn.addEventListener('click', async ()=>{
        if(!confirm('Delete case "'+c.name+'"?')) return;
        try{
          const resp = await fetch('/api/delete-case/'+c.id, {method:'POST'});
          const j2 = await resp.json();
          if(!j2.success){ alert('Delete failed'); return; }
          await loadCases();
          // if deleted case was loaded on left or current, clear
          if(window.currentCaseId === c.id) { window.currentCaseId = undefined; el('update-case').disabled = true; el('update-case').style.opacity = '0.5'; }
          if(window.currentCaseIdLeft === c.id) { window.currentCaseIdLeft = undefined; el('update-case').disabled = true; el('update-case').style.opacity = '0.5'; }
        }catch(e){ alert('Delete error: '+e.message) }
      });
      div.appendChild(title); div.appendChild(loadBtn); div.appendChild(delBtn);
      list.appendChild(div);
      const label = document.createElement('label'); label.innerHTML = `<input type="checkbox" value="${c.id}"> ${c.name}`; checkboxes.appendChild(label);
    });
      // populate left-column selector
      const leftSel = el('left-case-selector');
      if(leftSel){
        leftSel.innerHTML = '<option value="">(none)</option>';
        j.cases.forEach(c=>{
          const o = document.createElement('option'); o.value = c.id; o.textContent = c.name; leftSel.appendChild(o);
        });
      }
  }catch(e){ console.warn('loadCases error',e) }
}

async function getCase(id){
  try{
    const resp = await fetch('/api/get-case/'+id);
    const j = await resp.json();
    if(!j.success){ alert('Get case failed'); return; }
    const c = j.case;
    // populate inputs
    el('me').value = c.inputs.me || el('me').value;
    el('qe').value = c.inputs.qe || el('qe').value;
    el('ye').value = c.inputs.ye || el('ye').value;
    const inputs = Array.from(document.querySelectorAll('#meetings input[data-date]'));
    inputs.forEach(inp=>{
      const date = inp.getAttribute('data-date');
      if(c.inputs.meetings && c.inputs.meetings[date]!==undefined) inp.value = c.inputs.meetings[date];
    });
    // show results
    renderTable(c.results);
    window.currentResults = c.results;
    // track loaded case for editing
    window.currentCaseId = id;
    el('update-case').disabled = false;
    el('update-case').style.opacity = '1';
  }catch(e){ alert('Error fetching case: '+e.message) }
}

async function loadCaseLeft(id){
  try{
    const resp = await fetch('/api/get-case/'+id);
    const j = await resp.json();
    if(!j.success){ alert('Get case failed'); return; }
    const c = j.case;
    // populate inputs (same as getCase)
    el('me').value = c.inputs.me || el('me').value;
    el('qe').value = c.inputs.qe || el('qe').value;
    el('ye').value = c.inputs.ye || el('ye').value;
    const inputs = Array.from(document.querySelectorAll('#meetings input[data-date]'));
    inputs.forEach(inp=>{
      const date = inp.getAttribute('data-date');
      if(c.inputs.meetings && c.inputs.meetings[date]!==undefined) inp.value = c.inputs.meetings[date];
    });
    // show results
    renderTable(c.results);
    window.currentResults = c.results;
    // track loaded case for left-column editing only
    window.currentCaseIdLeft = id;
    el('update-case').disabled = false;
    el('update-case').style.opacity = '1';
  }catch(e){ alert('Error fetching case: '+e.message) }
}

async function updateCase(){
  // prefer left-column selected case if present
  const targetId = (typeof window.currentCaseIdLeft !== 'undefined' && window.currentCaseIdLeft !== '') ? window.currentCaseIdLeft : window.currentCaseId;
  if(typeof targetId === 'undefined' || targetId === null){ alert('No case loaded for update'); return; }
  const payload = gatherInputs();
  try{
    const resp = await fetch('/api/update-case/'+targetId,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const j = await resp.json();
    if(!j.success){ alert('Update failed: '+(j.error||'unknown')); return; }
    window.currentResults = j.results;
    renderTable(j.results);
    await loadCases();
    alert('Case updated successfully');
  }catch(e){ alert('Network error: '+e.message) }
}

async function clearCases(){
  if(!confirm('Clear all saved cases?')) return;
  await fetch('/api/clear-cases',{method:'POST'});
  window.currentCaseId = undefined;
  el('update-case').disabled = true;
  el('update-case').style.opacity = '0.5';
  await loadCases();
}

async function compareSelectedCases(){
  const checkboxes = Array.from(document.querySelectorAll('#case-checkboxes input[type="checkbox"]:checked'));
  if(checkboxes.length < 2){ alert('Select at least 2 cases to compare'); return; }
  const selectedIds = checkboxes.map(cb => parseInt(cb.value));
  try{
    const caseData = await Promise.all(selectedIds.map(id => fetch('/api/get-case/'+id).then(r=>r.json())));
    const cases = caseData.filter(d => d.success).map(d => d.case);
    if(cases.length === 0){ alert('No valid cases found'); return; }
    renderComparison(cases);
  }catch(e){ alert('Error loading cases: '+e.message) }
}

function renderComparisonCharts(cases){
  const colors = ['#1e3a5f', '#f44336', '#4CAF50', '#FF9800', '#2196F3', '#9C27B0'];
  const months = cases[0].results.map(r => r.month.replace(' 2026', ''));
  
  // Outrights Comparison Chart
  const outrightDatasets = cases.map((c, idx) => ({
    label: c.name,
    data: c.results.map(r => r.outright),
    borderColor: colors[idx % colors.length],
    backgroundColor: 'transparent',
    tension: 0.3,
    fill: false,
    pointRadius: 3,
    pointBackgroundColor: colors[idx % colors.length],
    borderWidth: 2
  }));
  
  const ctxOutrights = el('outrights-chart');
  if(chartInstances.outrights) chartInstances.outrights.destroy();
  chartInstances.outrights = new Chart(ctxOutrights, {
    type: 'line',
    data: {
      labels: months,
      datasets: outrightDatasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {display: true, position: 'top'},
        tooltip: {mode: 'index', intersect: false}
      },
      scales: {
        y: {beginAtZero: false}
      }
    }
  });
  
  // Spreads Comparison Chart
  const spreadDatasets = cases.map((c, idx) => ({
    label: c.name,
    data: c.results.map((r, i) => i < c.results.length - 1 ? r.outright - c.results[i+1].outright : null),
    borderColor: colors[idx % colors.length],
    backgroundColor: 'transparent',
    tension: 0.3,
    fill: false,
    pointRadius: 3,
    pointBackgroundColor: colors[idx % colors.length],
    borderWidth: 2
  }));
  
  const ctxSpreads = el('spreads-chart');
  if(chartInstances.spreads) chartInstances.spreads.destroy();
  chartInstances.spreads = new Chart(ctxSpreads, {
    type: 'line',
    data: {
      labels: months,
      datasets: spreadDatasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {display: true, position: 'top'},
        tooltip: {mode: 'index', intersect: false}
      },
      scales: {
        y: {beginAtZero: true}
      }
    }
  });
}

function renderComparison(cases){
  const header = el('comparison-header');
  const body = el('comparison-body');
  header.innerHTML = '<th>Month</th>';
  body.innerHTML = '';
  cases.forEach(c => { const th = document.createElement('th'); th.textContent = c.name; header.appendChild(th); });
  const monthCount = cases[0].results.length;
  for(let i = 0; i < monthCount; i++){
    const tr = document.createElement('tr');
    const tdMonth = document.createElement('td'); tdMonth.textContent = cases[0].results[i].month; tr.appendChild(tdMonth);
    cases.forEach(c => {
      const td = document.createElement('td');
      if(c.results[i]) td.textContent = c.results[i].outright.toFixed(4);
      tr.appendChild(td);
    });
    body.appendChild(tr);
  }
  
  // 1M Spreads comparison
  const spreadsHeader = el('comparison-spreads-header');
  const spreadsBody = el('comparison-spreads-body');
  spreadsHeader.innerHTML = '<th>Month</th>';
  spreadsBody.innerHTML = '';
  cases.forEach(c => { const th = document.createElement('th'); th.textContent = c.name; spreadsHeader.appendChild(th); });
  for(let i = 0; i < monthCount; i++){
    const tr = document.createElement('tr');
    const tdMonth = document.createElement('td'); tdMonth.textContent = cases[0].results[i].month; tr.appendChild(tdMonth);
    cases.forEach(c => {
      const td = document.createElement('td');
      if(i < c.results.length - 1){
        const spread = c.results[i].outright - c.results[i+1].outright;
        td.textContent = spread.toFixed(4);
      } else {
        td.textContent = 'N/A';
      }
      tr.appendChild(td);
    });
    spreadsBody.appendChild(tr);
  }
  
  // Render comparison charts
  renderComparisonCharts(cases);
  el('comparison').style.display = 'block';
}

// Functions for real-time rate fetching
let currentRates = {sofr: null, effr: null};

async function fetchRealTimeRates(){
  try {
    const btn = el('refresh-rates');
    if(btn){
      btn.disabled = true;
      btn.textContent = 'Loading...';
    }
    
    console.log('Fetching rates from /api/get-rates');
    const response = await fetch('/api/get-rates');
    console.log('API Response status:', response.status);
    
    const data = await response.json();
    console.log('API Response data:', data);
    
    if(data.success){
      currentRates = {sofr: data.sofr, effr: data.effr};
      console.log('Current rates updated:', currentRates);
      
      // Display rates
      const sofr_text = data.sofr ? data.sofr.toFixed(4) + '%' : '—';
      const effr_text = data.effr ? data.effr.toFixed(4) + '%' : '—';
      
      console.log('Setting SOFR display to:', sofr_text);
      console.log('Setting EFFR display to:', effr_text);
      
      // Update case builder displays
      const sofrElem = el('sofr-display');
      const effrElem = el('effr-display');
      if(sofrElem) sofrElem.textContent = sofr_text;
      if(effrElem) effrElem.textContent = effr_text;
      
      // Update dashboard displays
      const sofrDashElem = el('sofr-display-dash');
      const effrDashElem = el('effr-display-dash');
      const sofrDateElem = el('sofr-date');
      const effrDateElem = el('effr-date');
      if(sofrDashElem) sofrDashElem.textContent = sofr_text;
      if(effrDashElem) effrDashElem.textContent = effr_text;
      if(sofrDateElem) sofrDateElem.textContent = `As of: ${data.sofr_date || 'N/A'}`;
      if(effrDateElem) effrDateElem.textContent = `As of: ${data.effr_date || 'N/A'}`;
      
      // Auto-populate the base EFFR display and hidden input
      if(data.effr){
        const effr_display = el('effr-base-display');
        const effr_input = el('effr');
        if(effr_display) effr_display.textContent = effr_text;
        if(effr_input) effr_input.value = effr_text;
        console.log('Auto-set base EFFR to:', effr_text);
        // Auto-compute with new rate
        computeAndRender();
      }
    } else {
      console.error('API returned error:', data.error);
      alert('Error fetching rates: ' + data.error);
    }
    
    if(btn){
      btn.disabled = false;
      btn.textContent = 'Refresh Rates';
    }
  } catch(err){
    console.error('Error fetching rates:', err);
    alert('Error fetching rates: ' + err.message);
    const btn = el('refresh-rates');
    if(btn){
      btn.disabled = false;
      btn.textContent = 'Refresh Rates';
    }
  }
}

// wire up
el('compute').addEventListener('click', computeAndRender);
el('download').addEventListener('click', downloadCSV);
el('download-excel').addEventListener('click', downloadExcel);
el('save-case').addEventListener('click', saveCase);
el('update-case').addEventListener('click', updateCase);
el('clear-cases').addEventListener('click', clearCases);

// Tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tabName = btn.getAttribute('data-tab');
    switchTab(tabName);
  });
});

// Add event listeners for rate fetching if elements exist
const refreshRatesBtn = el('refresh-rates');
if(refreshRatesBtn) {
  refreshRatesBtn.addEventListener('click', fetchRealTimeRates);
  console.log('[INIT] refresh-rates button listener attached');
}

// Add dashboard refresh button
const refreshRatesDashBtn = el('refresh-rates-dash');
if(refreshRatesDashBtn) {
  refreshRatesDashBtn.addEventListener('click', loadDashboardData);
  console.log('[INIT] refresh-rates-dash button listener attached');
}

el('case-selector').addEventListener('change', e=>{ if(e.target.value) getCase(e.target.value); else { window.currentCaseId = undefined; el('update-case').disabled = true; el('update-case').style.opacity = '0.5'; } });
el('compare-cases').addEventListener('click', compareSelectedCases);
// left column selector (loads into inputs and sets left-case id)
const leftSelEl = el('left-case-selector');
if(leftSelEl){
  leftSelEl.addEventListener('change', e=>{ if(e.target.value) loadCaseLeft(e.target.value); else { window.currentCaseIdLeft = undefined; el('update-case').disabled = true; el('update-case').style.opacity = '0.5'; } });
}

// initial
loadCases(); computeAndRender();

// Load dashboard data on initial page load (dashboard is default active tab)
loadDashboardData();

// Auto-fetch real-time rates for case builder
fetchRealTimeRates();