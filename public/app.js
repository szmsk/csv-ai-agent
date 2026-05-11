'use strict';

let datasetKey = null;
let isAsking   = false;
let msgHistory = [];

// ── Upload ─────────────────────────────────────────────────────────────────
function dragOver(e)  { e.preventDefault(); document.getElementById('dropZone').classList.add('over'); }
function dragLeave(e) { document.getElementById('dropZone').classList.remove('over'); }
function drop(e)      { e.preventDefault(); document.getElementById('dropZone').classList.remove('over'); if (e.dataTransfer.files[0]) uploadCSV(e.dataTransfer.files[0]); }
function uploadFile(e){ if (e.target.files[0]) uploadCSV(e.target.files[0]); }

async function uploadCSV(file) {
  if (!file.name.toLowerCase().endsWith('.csv')) return alert('Only CSV files supported.');

  const dz = document.getElementById('dropZone');
  dz.innerHTML = '<div class="drop-icon"><span class="spin"></span></div><div class="drop-main">Processing…</div>';

  const form = new FormData();
  form.append('file', file);

  try {
    const res  = await fetch('/api/upload', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    datasetKey = data.key;
    showDatasetInfo(data);
    enableInput();
    addBotMsg(`✅ **${data.filename}** loaded — ${data.rows.toLocaleString()} rows × ${data.cols} columns.\n\nAsk me anything about this dataset.`);

  } catch (err) {
    resetDropZone();
    alert('Upload error: ' + err.message);
  }
}

function showDatasetInfo(data) {
  document.getElementById('dropZone').style.display = 'none';
  const info = document.getElementById('datasetInfo');
  info.style.display = 'block';
  document.getElementById('dsName').textContent = data.filename;
  document.getElementById('dsMeta').textContent = `${data.rows.toLocaleString()} rows · ${data.cols} cols`;

  const colList = document.getElementById('colList');
  colList.innerHTML = data.columns.map(c =>
    `<span class="col-tag">${esc(c)}</span>`
  ).join('');

  // Auto-generate example questions
  const examples = genExamples(data.columns);
  const card = document.getElementById('examplesCard');
  const list  = document.getElementById('examplesList');
  list.innerHTML = examples.map(q =>
    `<button class="ex-btn" onclick="fillQ(${JSON.stringify(q)})">${esc(q)}</button>`
  ).join('');
  card.style.display = 'block';
}

function genExamples(cols) {
  const lower = cols.map(c => c.toLowerCase());
  const qs = [];
  // Smart suggestions based on column names
  const hasDate   = lower.some(c => c.includes('date') || c.includes('time') || c.includes('year') || c.includes('month'));
  const hasNum    = lower.some(c => ['sales','revenue','amount','price','value','count','qty','quantity','total'].some(k => c.includes(k)));
  const hasCat    = lower.some(c => ['category','region','country','type','status','name','group'].some(k => c.includes(k)));
  const firstNum  = cols.find(c => ['sales','revenue','amount','price','value','count','qty','total'].some(k => c.toLowerCase().includes(k))) || cols[cols.length-1];
  const firstCat  = cols.find(c => ['category','region','country','type','status','name','group'].some(k => c.toLowerCase().includes(k))) || cols[0];

  qs.push(`Show me the first 10 rows of the dataset`);
  if (hasCat && hasNum) qs.push(`Bar chart of total ${firstNum} by ${firstCat}`);
  if (hasDate) qs.push(`Show the trend over time`);
  if (hasNum)  qs.push(`Show the distribution of ${firstNum} as a histogram`);
  if (hasCat)  qs.push(`How many rows are in each ${firstCat}?`);
  qs.push(`Show summary statistics for all numeric columns`);
  if (hasNum && hasCat) qs.push(`Which ${firstCat} has the highest average ${firstNum}?`);
  qs.push(`Are there any missing values?`);
  return qs.slice(0, 6);
}

function fillQ(q) {
  const inp = document.getElementById('questionInput');
  inp.value = q;
  autoResize(inp);
  inp.focus();
}

function removeDataset() {
  datasetKey = null;
  document.getElementById('datasetInfo').style.display = 'none';
  document.getElementById('examplesCard').style.display = 'none';
  resetDropZone();
  disableInput();
}

function resetDropZone() {
  const dz = document.getElementById('dropZone');
  dz.style.display = 'block';
  dz.innerHTML = `
    <div class="drop-icon">⬆</div>
    <div class="drop-main">Drop CSV here</div>
    <div class="drop-sub">or click to browse</div>
    <input type="file" id="csvFile" accept=".csv" style="display:none" onchange="uploadFile(event)">
  `;
  dz.onclick = () => document.getElementById('csvFile').click();
}

// ── Ask question ───────────────────────────────────────────────────────────
async function ask() {
  if (isAsking) return;

  const apiKey   = document.getElementById('apiKey').value.trim();
  const question = document.getElementById('questionInput').value.trim();

  if (!apiKey)    return alert('Please enter your Anthropic API key.');
  if (!question)  return;
  if (!datasetKey) return alert('Please upload a CSV file first.');

  const inp = document.getElementById('questionInput');
  inp.value = '';
  autoResize(inp);

  isAsking = true;
  document.getElementById('sendBtn').disabled = true;
  document.getElementById('sendBtn').innerHTML = '<span class="spin"></span>';

  clearWelcome();
  addUserMsg(question);
  const thinkId = addThinking();

  try {
    const res  = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey, key: datasetKey, question }),
    });
    const data = await res.json();
    removeMsg(thinkId);

    if (!res.ok) {
      addErrMsg(data.error || 'Unknown error', data.code);
    } else {
      addAgentResult(data);
    }

  } catch (err) {
    removeMsg(thinkId);
    addErrMsg(err.message);
  }

  isAsking = false;
  document.getElementById('sendBtn').disabled = false;
  document.getElementById('sendBtn').innerHTML = '↑';
}

// ── Render helpers ─────────────────────────────────────────────────────────
function clearWelcome() {
  const w = document.getElementById('messages').querySelector('.welcome');
  if (w) w.remove();
}

function addUserMsg(text) {
  const id = uid();
  appendMsg(`
    <div class="msg user" id="${id}">
      <div class="msg-avatar">SK</div>
      <div class="msg-content">
        <div class="msg-bubble">${esc(text)}</div>
      </div>
    </div>`);
  return id;
}

function addBotMsg(text) {
  const id = uid();
  appendMsg(`
    <div class="msg bot" id="${id}">
      <div class="msg-avatar">▦</div>
      <div class="msg-content">
        <div class="msg-bubble">${mdBold(esc(text))}</div>
      </div>
    </div>`);
  return id;
}

function addThinking() {
  const id = uid();
  appendMsg(`
    <div class="msg bot" id="${id}">
      <div class="msg-avatar">▦</div>
      <div class="msg-content">
        <div class="thinking">
          <span class="thinking-dots"><span></span><span></span><span></span></span>
          Writing & executing code…
        </div>
      </div>
    </div>`);
  return id;
}

function addAgentResult(data) {
  const id  = uid();
  let parts = '';

  // Code block
  if (data.code) {
    const codeId = uid();
    parts += `
      <div class="code-block">
        <div class="code-hdr">
          <span>python · agent generated · ${data.ms}ms</span>
          <button class="code-copy" onclick="copyCode('${codeId}')">copy</button>
        </div>
        <div class="code-body" id="${codeId}">${esc(data.code)}</div>
      </div>`;
  }

  // Table
  if (data.table && data.columns) {
    parts += `
      <div class="result-table-wrap">
        <div class="result-meta">${data.table.length} rows returned</div>
        <div class="tbl-scroll">
          <table>
            <thead><tr>${data.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
            <tbody>${data.table.map(row =>
              `<tr>${data.columns.map((_, i) => `<td>${row[i] == null ? '<span style="color:var(--text3)">null</span>' : esc(String(row[i]))}</td>`).join('')}</tr>`
            ).join('')}</tbody>
          </table>
        </div>
      </div>`;
  }

  // Chart
  if (data.chart) {
    parts += `<div class="chart-wrap"><img src="data:image/png;base64,${data.chart}" alt="chart"></div>`;
  }

  appendMsg(`
    <div class="msg bot" id="${id}">
      <div class="msg-avatar">▦</div>
      <div class="msg-content">${parts}</div>
    </div>`);
}

function addErrMsg(msg, code) {
  const id = uid();
  let parts = `<div class="err-bubble">⚠ ${esc(msg)}</div>`;
  if (code) parts += `<div class="code-block"><div class="code-hdr"><span>python (failed)</span></div><div class="code-body">${esc(code)}</div></div>`;
  appendMsg(`
    <div class="msg bot" id="${id}">
      <div class="msg-avatar">▦</div>
      <div class="msg-content">${parts}</div>
    </div>`);
}

function appendMsg(html) {
  const el = document.createElement('div');
  el.innerHTML = html;
  const msgs = document.getElementById('messages');
  msgs.appendChild(el.firstElementChild);
  msgs.scrollTop = msgs.scrollHeight;
}

function removeMsg(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

// ── Input ──────────────────────────────────────────────────────────────────
function enableInput() {
  document.getElementById('questionInput').disabled = false;
  document.getElementById('sendBtn').disabled = false;
  document.getElementById('questionInput').placeholder = 'Ask anything about your data… (Enter to send)';
  document.getElementById('inputHint').textContent = 'Enter to send · Shift+Enter for new line';
  document.getElementById('questionInput').focus();
}

function disableInput() {
  document.getElementById('questionInput').disabled = true;
  document.getElementById('sendBtn').disabled = true;
  document.getElementById('questionInput').placeholder = 'Upload a CSV to start analysing';
  document.getElementById('inputHint').textContent = 'Upload a CSV to start analysing';
}

function handleKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); }
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

function toggleKey() {
  const inp = document.getElementById('apiKey');
  inp.type = inp.type === 'password' ? 'text' : 'password';
}

// ── Utils ──────────────────────────────────────────────────────────────────
function uid() { return 'm' + Math.random().toString(36).slice(2, 9); }

function esc(s) {
  return String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;')
    .replace(/\n/g,'<br>');
}

function mdBold(s) { return s.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>'); }

function copyCode(id) {
  const code = document.getElementById(id)?.innerText || '';
  navigator.clipboard.writeText(code);
}
