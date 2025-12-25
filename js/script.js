// script.js (refactored to use backend API)
// Replace your existing script.js entirely with this file.

(function(){
  const API_BASE = "http://localhost:3000/api"; // ubah jika berbeda
  const LS_AUTH = 'auth_token';
  const DEC = (n, d=4) => Number.isFinite(n) ? n.toFixed(d) : '-';
  const clamp = (val, min, max) => Math.min(Math.max(val, min), max);
  const by = (k) => (a,b)=> (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0);

  // ---------- Helpers: API Adapter ----------

  const token = localStorage.getItem('auth_token');
  if (!token) {
    // Tidak ada token, redirect ke halaman login
    window.location.href = 'login.html';
  }
  
  function authHeader(){
    const token = localStorage.getItem(LS_AUTH);
    return token ? { 'Authorization': token } : {};
  }

  async function fetchData(endpoint){
    const res = await fetch(`${API_BASE}/${endpoint}`, { headers: authHeader() });
    if(!res.ok) throw new Error(`GET ${endpoint} -> ${res.status}`);
    return res.json();
  }

async function postData(endpoint, data){
  const res = await fetch(`${API_BASE}/${endpoint}`, {
    method:'POST',
    headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify(data)
  });
  if(!res.ok) throw new Error(res.statusText);
  return res.json();
}

async function putData(endpoint, data){
  const res = await fetch(`${API_BASE}/${endpoint}`, {
    method:'PUT',
    headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify(data)
  });
  if(!res.ok) throw new Error(res.statusText);
  return res.json();
}

async function deleteData(endpoint){
  const res = await fetch(`${API_BASE}/${endpoint}`, { method:'DELETE' });
  if(!res.ok) throw new Error(res.statusText);
  return res.json();
}

  // ---------- Original UI state + placeholders ----------
  // criteria and students will be loaded from API and transformed
  let criteria = []; // array of { id, key_name, name, weight, type, min_val, max_val, decimals }
  let rawStudentRows = []; // flat rows from API: { id, name, nim, prodi, criteria_name, value }
  let students = []; // transformed students for original UI: { id, name, nim, prodi, scores:{ key: value } }
  let simulationWeights = null; // for SAW simulation
  let scores = [];

  // Navigation (UI elements)
  const nav = document.getElementById('nav');
  const sections = {
    ranking: document.getElementById('section-ranking'),
    students: document.getElementById('section-students'),
    criteria: document.getElementById('section-criteria'),
    saw: document.getElementById('section-saw'),
    reports: document.getElementById('section-reports'),
  };

  nav.addEventListener('click', (e)=>{
    const btn = e.target.closest('button[data-target]');
    if(!btn) return;
    const target = btn.dataset.target;
    for(const b of nav.querySelectorAll('button')) b.classList.remove('active');
    btn.classList.add('active');
    for(const id in sections){
      sections[id].classList.toggle('hidden', id !== target);
    }
    // Render section content on switch
    if(target==='ranking'){ renderRanking(); }
    if(target==='students'){ renderStudentsTable(); buildStudentCriteriaInputs(); }
    if(target==='criteria'){ renderCriteriaTable(); renderCriteriaSummary(); }
    if(target==='saw'){ renderSawReal(); renderSawSimulation(); }
    if(target==='reports'){ renderReportTable(); }
  });

  // Global quick search trigger
  const globalSearch = document.getElementById('globalSearch');
  document.addEventListener('keydown', (e)=>{
    if(e.key==='/' && document.activeElement!==globalSearch){
      e.preventDefault();
      globalSearch.focus();
    }
  });

  // ---------- Transform helpers (backend flat -> frontend structure) ----------
  // backend returns rows each: { id, name, nim, prodi, criteria_name, value }
function transformRawStudents(rows) {
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    nim: r.nim,
    prodi: r.prodi,
    // mapping ke struktur 'scores' agar konsisten di seluruh app
    scores: {
      ipk: Number(r.ipk ?? 0),
      komitmen: Number(r.komitmen ?? 0),
      pengalaman_organisasi: Number(r.pengalaman_organisasi ?? 0),
      pengetahuan: Number(r.pengetahuan ?? 0),
      soft_skill: Number(r.soft_skill ?? 0),
      jarak_domisili: Number(r.jarak_domisili ?? 0),
      durasi_magang: Number(r.durasi_magang ?? 0),
    }
  }));
}


  function slugify(s){
    return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
  }

  // ---------- Load & Save functions (replacing localStorage) ----------
async function loadCriteria() {
  try {
    const data = await fetchData('criteria'); // GET /api/criteria
    return data.map(d => ({
      id: d.id,
      key: d.key_name || slugify(d.name),
      key_name: d.key_name || slugify(d.name),
      name: d.name,
      weight: Number(d.weight || 0),
      type: d.type || 'benefit',
      min: d.min_val != null ? Number(d.min_val) : null,
      max: d.max_val != null ? Number(d.max_val) : null,
      decimals: Number(d.decimals || 0)
    }));
  } catch (err) {
    console.error(err);
    alert('Gagal memuat kriteria dari server.');
    return [];
  }
}

async function saveCriteria() {
  for (const c of criteria) {
    const payload = {
      key_name: c.key,
      name: c.name,
      weight: c.weight,
      type: c.type,
      min_val: c.min,
      max_val: c.max,
      decimals: c.decimals
    };
    try {
      if (c.id) await putData(`criteria/${c.id}`, payload);
      else {
        const res = await postData('criteria', payload);
        if (res?.insertId) c.id = res.insertId;
      }
    } catch (err) {
      console.warn(err);
    }
  }
}


async function loadStudents() {
  try {
    const rows = await fetchData('students'); // GET /api/students
    rawStudentRows = rows;
    return transformRawStudents(rows);
  } catch (err) {
    console.error(err);
    alert('Gagal memuat mahasiswa dari server.');
    return [];
  }
}

async function saveStudents() {
  try {
    for (const s of students) {
      const payloadStudent = {
        name: s.name,
        nim: s.nim,
        prodi: s.prodi,
        ipk: s.ipk,
        komitmen: s.komitmen,
        pengalaman_organisasi: s.pengalaman_organisasi,
        pengetahuan: s.pengetahuan,
        soft_skill: s.soft_skill,
        jarak_domisili: s.jarak_domisili,
        durasi_magang: s.durasi_magang
      };

      let studentId = s.id;

      // 🔍 Jika belum ada ID → mahasiswa baru → pakai POST
      if (!studentId || studentId.toString().length < 3) {
        const resStudent = await postData('students', payloadStudent);
        studentId = resStudent.id || resStudent.insertId;
      } 
      // ✏️ Jika sudah ada ID → update mahasiswa → pakai PUT
      else {
        await fetch(`${API_BASE}/students/${studentId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payloadStudent)
        });
      }

      // 🔁 Hapus skor lama agar tidak dobel
      await fetch(`${API_BASE}/scores/student/${studentId}`, {
        method: 'DELETE'
      });

      // 🧮 Tambahkan skor baru
      for (const [key, value] of Object.entries(s.scores || {})) {
        const foundCriteria = criteria.find(c => c.key_name === key);
        if (!foundCriteria) {
          console.warn(`⚠️ Kriteria '${key}' tidak ditemukan di database`);
          continue;
        }

        const payloadScore = {
          student_id: studentId,
          criteria_id: foundCriteria.id,
          value: Number(value)
        };

        await postData('scores', payloadScore);
      }
    }

    alert("✅ Data mahasiswa berhasil disimpan ke database (tanpa duplikasi)!");
  } catch (err) {
    console.error("❌ Error saat saveStudents:", err);
    alert("Gagal menyimpan data mahasiswa.");
  }
}





async function deleteStudent(id) {
  try {
    await deleteData(`students/${id}`);
    students = students.filter(s => s.id != id);
    rawStudentRows = await fetchData('students');
    students = transformRawStudents(rawStudentRows);
    renderStudentsTable();
    renderRanking();
  } catch (err) {
    console.warn(err);
    alert('Gagal menghapus mahasiswa.');
  }
}


  // ---------- Original default datasets (kept for fallback only) ----------
  const defaultCriteria = [
    { key:'106', name:'IPK', weight:20, type:'benefit', min:0, max:4, decimals:2 },
    { key:'komitmen', name:'Komitmen', weight:18, type:'benefit', min:0, max:100, decimals:0 },
    { key:'pengalaman', name:'Pengalaman Organisasi', weight:16, type:'benefit', min:0, max:5, decimals:0 },
    { key:'pengetahuan', name:'Pengetahuan', weight:15, type:'benefit', min:0, max:100, decimals:0 },
    { key:'softskill', name:'Soft Skill', weight:13, type:'benefit', min:0, max:100, decimals:0 },
    { key:'jarak', name:'Jarak Domisili', weight:10, type:'cost', min:0, max:50, decimals:0 },
    { key:'durasi', name:'Durasi Magang', weight:8, type:'cost', min:1, max:12, decimals:0 }
  ];

  // sample students fallback (not used when backend available)

  // ---------- SAW core (unchanged logic, expects students array with .scores keys matching criteria.key) ----------
  function computeSAW(studentsArr, criteriaArr, weightsOverride=null){
    if(!studentsArr.length || !criteriaArr.length){
      return { ranking:[], metrics:{} };
    }
    const keys = criteriaArr.map(c=>c.key);
    // Build weights map (decimal)
    const weightPct = Object.fromEntries(criteriaArr.map(c=>[c.key, c.weight]));
    if(weightsOverride){
      Object.assign(weightPct, weightsOverride); // override percent
    }
    const weightSum = Object.values(weightPct).reduce((a,b)=>a+(+b||0),0) || 1;
    const weights = Object.fromEntries(Object.entries(weightPct).map(([k,v])=>[k,(+v||0)/weightSum]));

    // Determine max/min per criterion
    const maxVals = {}, minVals = {};
    for(const k of keys){
      const vals = studentsArr.map(s => Number(s.scores?.[k] ?? 0)).filter(v=>Number.isFinite(v));
      maxVals[k] = vals.length ? Math.max(...vals) : 0;
      minVals[k] = vals.length ? Math.min(...vals) : 0;
    }

    // Normalize and score per student
    const rows = [];
    for(const s of studentsArr){
      let score = 0;
      const norm = {};
      const contrib = {};
      for(const c of criteriaArr){
        const x = Number(s.scores?.[c.key] ?? 0);
        const max = maxVals[c.key] || 0;
        const min = minVals[c.key] || 0;
        let r = 0;
        if(c.type === 'benefit'){
          r = max>0 ? (x/max) : 0;
        }else{
          // cost
          if(x<=0 && min<=0){
            r = 1; // all zeros -> treat equal
          }else if(x<=0 && min>0){
            r = 0;
          }else{
            r = min>0 ? (min/x) : (x>0? (0/x) : 0);
          }
        }
        const w = weights[c.key] ?? 0;
        norm[c.key] = r;
        contrib[c.key] = r * w;
        score += contrib[c.key];
      }
      rows.push({
        id:s.id, name:s.name, nim:s.nim, prodi:s.prodi,
        score, norm, contrib
      });
    }
    // Rank
    rows.sort((a,b)=> b.score - a.score || a.name.localeCompare(b.name));
    let rank=0, prev=null, dupCount=0;
    for(const r of rows){
      if(prev===null || r.score!==prev){ rank += 1+dupCount; dupCount=0; }
      else { dupCount++; }
      r.rank = rank; prev = r.score;
    }

    // metrics summary
    const metrics = { weights, maxVals, minVals };
    return { ranking: rows, metrics };
  }

  // ---------- Rendering: Ranking ----------
  function renderRanking(){
    const wrap = document.getElementById('rankingTableWrap');
    const calc = computeSAW(students, criteria);
    const rows = calc.ranking;
    const cols = [
      { key:'rank', label:'#' },
      { key:'name', label:'Nama' },
      { key:'nim',  label:'NIM' },
      { key:'prodi',label:'Prodi' },
      { key:'score',label:'Skor (0-1)' },
    ];
    wrap.innerHTML = `
      <div class="table-wrap">
        <table aria-label="Tabel Peringkat">
          <thead><tr>${cols.map(c=>`<th>${c.label}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map(r=>`
              <tr>
                <td>${r.rank}</td>
                <td>${r.name}</td>
                <td>${r.nim||'-'}</td>
                <td>${r.prodi||'-'}</td>
                <td>${DEC(r.score,3)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    // Summary
    const sum = document.getElementById('criteriaSummary');
    const total = criteria.reduce((a,c)=>a+(+c.weight||0),0);
    sum.innerHTML = `
      <div class="table-wrap">
        <table aria-label="Ringkasan Kriteria">
          <thead>
            <tr>
              <th>Nama</th><th>Bobot (%)</th><th>Tipe</th><th>Min</th><th>Max</th>
            </tr>
          </thead>
          <tbody>
            ${criteria.map(c=>`
              <tr>
                <td>${c.name}</td>
                <td>${DEC(c.weight,2)}</td>
                <td><span class="pill ${c.type}">${c.type}</span></td>
                <td>${c.min ?? '-'}</td>
                <td>${c.max ?? '-'}</td>
              </tr>
            `).join('')}
            <tr>
              <td><strong>Total</strong></td>
              <td><strong>${DEC(total,2)}</strong></td>
              <td colspan="3"></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  }

  // ---------- Students UI ----------
function buildStudentCriteriaInputs(){
  const host = document.getElementById('studentCriteriaInputs');
  host.innerHTML = criteria.map(c=>{
    return `
      <div>
        <label for="crit_${c.key}">${c.name} ${c.min!=null&&c.max!=null?`<span class="hint">(min ${c.min} • max ${c.max})</span>`:''}</label>
        <input id="crit_${c.key}" type="number" step="${c.decimals>0 ? '0.'+'1'.padStart(c.decimals,'0') : '1'}" />
      </div>
    `;
  }).join('');
}

  // Students: DOM refs and handlers (same as original, but using students[] array from API)
  const studentForm = document.getElementById('studentForm');
  const btnCancelStudent = document.getElementById('btnCancelStudent');
  const studentsWrap = document.getElementById('studentsTableWrap');
  const filterName = document.getElementById('filterName');
  const filterNIM = document.getElementById('filterNIM');
  const btnClearFilter = document.getElementById('btnClearFilter');

  btnClearFilter.addEventListener('click', ()=>{ filterName.value=''; filterNIM.value=''; renderStudentsTable(); });
  filterName.addEventListener('input', renderStudentsTable);
  filterNIM.addEventListener('input', renderStudentsTable);

studentForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  // Ambil ID dari input (jika ada)
  const id = document.getElementById('studentId').value || null;

  const name = document.getElementById('studentName').value.trim();
  const nim = document.getElementById('studentNIM').value.trim();
  const prodi = document.getElementById('studentProdi').value.trim();

  if (!name || !nim) {
    alert('Nama dan NIM wajib diisi.');
    return;
  }

  const scoresObj = {};
  for (const c of criteria) {
    const el = document.getElementById(`crit_${c.key}`);
    const val = Number(el?.value);
    if (Number.isNaN(val)) {
      scoresObj[c.key] = 0;
    } else {
      let num = val;
      if (c.min != null) num = Math.max(num, Number(c.min));
      if (c.max != null) num = Math.min(num, Number(c.max));
      scoresObj[c.key] = num;
    }
  }

  // Update atau tambah di array lokal
  const idx = students.findIndex((s) => s.id == id);
  const row = { id, name, nim, prodi, scores: scoresObj };

  if (idx >= 0) students[idx] = row;
  else students.push(row);

  try {
    // ✅ Panggil saveStudents dengan mode edit / tambah sesuai kondisi
    await saveStudents(); 

    // Refresh ulang dari database
    rawStudentRows = await fetchData('students');
    students = transformRawStudents(rawStudentRows);
  } catch (e) {
    console.warn(e);
  }

  studentForm.reset();
  document.getElementById('studentId').value = '';
  renderStudentsTable();
  renderRanking();
  alert('Data mahasiswa tersimpan.');
});


  btnCancelStudent.addEventListener('click', ()=>{
    studentForm.reset();
    document.getElementById('studentId').value='';
  });

  function editStudent(id){
    const s = students.find(x=>x.id==id);
    if(!s) return;
    document.getElementById('studentId').value = s.id;
    document.getElementById('studentName').value = s.name;
    document.getElementById('studentNIM').value = s.nim || '';
    document.getElementById('studentProdi').value = s.prodi || '';
    for(const c of criteria){
      const el = document.getElementById(`crit_${c.key}`);
      el && (el.value = s.scores?.[c.key] ?? '');
    }
    // expand details
    const det = studentForm.closest('details');
    if(det) det.open = true;
    studentForm.scrollIntoView({behavior:'smooth', block:'center'});
  }

  async function deleteStudent(id){
    if(!confirm('Hapus mahasiswa ini?')) return;
    // try server-side delete first
    try {
      await deleteData(`students/${id}`);
    } catch(e){
      // if DELETE not supported, remove locally and ignore
      console.warn('DELETE students not supported or failed', e);
    }
    students = students.filter(s=>s.id!=id);
    // try to refresh from server
    try { rawStudentRows = await fetchData('students'); students = transformRawStudents(rawStudentRows); } catch(e){ /* ignore */ }
    renderStudentsTable();
    renderRanking();
  }

  function renderStudentsTable(){
  const queryName = (filterName.value || '').toLowerCase();
  const queryNIM = (filterNIM.value || '').toLowerCase();
  let rows = [...students];
  if(queryName) rows = rows.filter(s=> (s.name||'').toLowerCase().includes(queryName));
  if(queryNIM) rows = rows.filter(s=> (s.nim||'').toLowerCase().includes(queryNIM));

  // ✅ Fix localeCompare null error
  rows.sort((a,b)=> (a.name||'').localeCompare(b.name||''));

  const critHeads = criteria.map(c=> `<th>${c.name}</th>`).join('');
  const body = rows.map(s=>{
    const critVals = criteria.map(c=>{
      const v = s.scores?.[c.key];
      const d = Number.isFinite(v) ? DEC(v, c.decimals ?? 2) : '-';
      return `<td>${d}</td>`;
    }).join('');
    return `
      <tr>
        <td>${s.name||'-'}</td>
        <td>${s.nim||'-'}</td>
        <td>${s.prodi||'-'}</td>
        ${critVals}
        <td class="no-print" style="white-space:nowrap">
          <button class="btn" data-edit="${s.id}">Edit</button>
          <button class="btn danger" data-del="${s.id}">Hapus</button>
        </td>
      </tr>
    `;
  }).join('');

  studentsWrap.innerHTML = `
    <div class="table-wrap">
      <table aria-label="Tabel Mahasiswa">
        <thead>
          <tr>
            <th>Nama</th><th>NIM</th><th>Prodi</th>
            ${critHeads}
            <th class="no-print">Aksi</th>
          </tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    </div>
  `;

  studentsWrap.querySelectorAll('[data-edit]').forEach(b=>{
    b.addEventListener('click', ()=> editStudent(b.getAttribute('data-edit')));
  });
  studentsWrap.querySelectorAll('[data-del]').forEach(b=>{
    b.addEventListener('click', ()=> deleteStudent(b.getAttribute('data-del')));
  });
}


  // ---------- Criteria CRUD ----------
  const criteriaForm = document.getElementById('criteriaForm');
  const btnCancelCriteria = document.getElementById('btnCancelCriteria');
  const criteriaWrap = document.getElementById('criteriaTableWrap');
  const sideSummary = document.getElementById('criteriaSideSummary');
  document.getElementById('btnValidateWeights').addEventListener('click', validateWeights);
  document.getElementById('btnNormalizeWeights').addEventListener('click', normalizeWeights);

  criteriaForm.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const key = (document.getElementById('criteriaKey').value || '').trim();
    const name = document.getElementById('criteriaName').value.trim();
    const weight = Number(document.getElementById('criteriaWeight').value);
    const type = document.getElementById('criteriaType').value;
    const min = document.getElementById('criteriaMin').value === '' ? null : Number(document.getElementById('criteriaMin').value);
    const max = document.getElementById('criteriaMax').value === '' ? null : Number(document.getElementById('criteriaMax').value);
    const decimals = Number(document.getElementById('criteriaDecimals').value) || 0;

    if(!name || Number.isNaN(weight)){ alert('Nama dan bobot wajib diisi.'); return; }
    if(min!=null && max!=null && max<min){ alert('Max tidak boleh kurang dari Min.'); return; }

    let k = key;
    if(!k){
      k = name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
      let iter = 1; const base = k;
      while(criteria.some(c=>c.key===k)){ iter++; k = base+'-'+iter; }
    }

    const data = { key:k, name, weight:+weight, type, min, max, decimals };
    const idx = criteria.findIndex(c=>c.key===k);
    if(idx>=0){
      // update local
      criteria[idx] = { ...criteria[idx], ...{ key:k, name, weight:+weight, type, min, max, decimals } };
    } else {
      // new
      const newItem = { id: null, key:k, key_name:k, name, weight:+weight, type, min, max, decimals };
      criteria.push(newItem);
    }

    // persist to server
    try { await saveCriteria(); rawStudentRows = await fetchData('students'); students = transformRawStudents(rawStudentRows); } catch(e){ console.warn(e); }

    criteriaForm.reset();
    document.getElementById('criteriaKey').value='';
    renderCriteriaTable();
    renderCriteriaSummary();
    buildStudentCriteriaInputs();
    renderRanking();
    renderSawReal();
    renderSawSimulation();
    renderCriteriaPie(); 
    alert('Kriteria disimpan.');
  });

  btnCancelCriteria.addEventListener('click', ()=>{
    criteriaForm.reset();
    document.getElementById('criteriaKey').value='';
  });

  function editCriteria(key){
    const c = criteria.find(x=>x.key===key);
    if(!c) return;
    document.getElementById('criteriaKey').value = c.key;
    document.getElementById('criteriaName').value = c.name;
    document.getElementById('criteriaWeight').value = c.weight;
    document.getElementById('criteriaType').value = c.type;
    document.getElementById('criteriaMin').value = c.min ?? '';
    document.getElementById('criteriaMax').value = c.max ?? '';
    document.getElementById('criteriaDecimals').value = c.decimals ?? 2;
    const det = criteriaForm.closest('details');
    if(det) det.open = true;
    criteriaForm.scrollIntoView({behavior:'smooth', block:'center'});
  }

  async function deleteCriteria(key){
    if(!confirm('Hapus kriteria ini? Pastikan Anda telah meninjau dampaknya.')) return;
    // try delete by id if available
    const c = criteria.find(x=>x.key===key);
    if(c && c.id){
      try { await deleteData(`criteria/${c.id}`); } catch(e){ console.warn(e); }
    }
    criteria = criteria.filter(c=>c.key!==key);
    // remove scores field from all students
    for(const s of students){ if(s.scores) delete s.scores[key]; }
    try { await saveStudents(); } catch(e){}
    renderCriteriaTable();
    renderCriteriaSummary();
    buildStudentCriteriaInputs();
    renderRanking();
    renderSawReal();
    renderSawSimulation();
  }

  function renderCriteriaTable(){
    const heads = `<th>Nama</th><th>Bobot (%)</th><th>Tipe</th><th>Min</th><th>Max</th><th>Desimal</th><th class="no-print">Aksi</th>`;
    const body = criteria.map(c=>`
      <tr>
        <td>${c.name}</td>
        <td>${DEC(c.weight,2)}</td>
        <td><span class="pill ${c.type}">${c.type}</span></td>
        <td>${c.min ?? '-'}</td>
        <td>${c.max ?? '-'}</td>
        <td>${c.decimals ?? 2}</td>
        <td class="no-print" style="white-space:nowrap">
          <button class="btn" data-editc="${c.key}">Edit</button>
          <button class="btn danger" data-delc="${c.key}">Hapus</button>
        </td>
      </tr>
    `).join('');
    criteriaWrap.innerHTML = `
      <div class="table-wrap">
        <table aria-label="Tabel Kriteria">
          <thead><tr>${heads}</tr></thead>
          <tbody>
            ${body}
            <tr>
              <td><strong>Total</strong></td>
              <td><strong>${DEC(criteria.reduce((a,c)=>a+(+c.weight||0),0),2)}</strong></td>
              <td colspan="4"></td>
              <td class="no-print"></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
    criteriaWrap.querySelectorAll('[data-editc]').forEach(b=>{
      b.addEventListener('click', ()=> editCriteria(b.getAttribute('data-editc')));
    });
    criteriaWrap.querySelectorAll('[data-delc]').forEach(b=>{
      b.addEventListener('click', ()=> deleteCriteria(b.getAttribute('data-delc')));
    });
  }

  function renderCriteriaSummary(){
    const total = criteria.reduce((a,c)=>a+(+c.weight||0),0);
    sideSummary.innerHTML = `
      <p><strong>Total Bobot:</strong> ${DEC(total,2)}%</p>
      <ul style="list-style:none; padding:0; margin:8px 0;">
        ${criteria.map(c=>`
          <li style="margin-bottom:6px">
            <span class="pill ${c.type}">${c.name}</span>
            <span class="muted"> • ${c.type} • Bobot ${DEC(c.weight,2)}%</span>
          </li>
        `).join('')}
      </ul>
      <p class="hint">Rekomendasi: total = 100%. Gunakan tombol “Normalisasi ke 100%”.</p>
    `;
  }

  function validateWeights(){
    const total = criteria.reduce((a,c)=>a+(+c.weight||0),0);
    if(Math.abs(total-100) < 0.001) alert('Valid! Total bobot = 100%.');
    else alert('Total bobot ≠ 100%. Saat ini: '+DEC(total,2)+'%');
  }
  function normalizeWeights(){
    const sum = criteria.reduce((a,c)=>a+(+c.weight||0),0) || 1;
    for(const c of criteria){
      c.weight = (+c.weight||0) * (100/sum);
    }
    // persist new weights
    saveCriteria().then(()=> {
      renderCriteriaTable();
      renderCriteriaSummary();
      renderRanking();
      renderSawReal();
      renderSawSimulation();
      alert('Bobot telah dinormalisasi ke total 100%.');
    }).catch(e=>{
      console.warn(e);
    });
  }

  // ---------- SAW Real rendering ----------
  function renderSawReal(){
    const host = document.getElementById('sawRealWrap');
    const calc = computeSAW(students, criteria);
    const cKeys = criteria.map(c=>c.key);
    const head1 = `
      <tr>
        <th rowspan="2">Nama</th>
        ${criteria.map(c=>`<th colspan="3">${c.name}</th>`).join('')}
        <th rowspan="2">Skor</th><th rowspan="2">Rank</th>
      </tr>
      <tr>
        ${criteria.map(_=>`<th>x</th><th>r</th><th>w·r</th>`).join('')}
      </tr>`;
    const body = calc.ranking.map(r=>{
      return `
        <tr>
          <td>${r.name}</td>
          ${cKeys.map(k=>{
            const c = criteria.find(x=>x.key===k);
            const x = students.find(s=>s.id==r.id)?.scores?.[k] ?? 0;
            const rnorm = r.norm[k] ?? 0;
            const wr = r.contrib[k] ?? 0;
            return `
              <td>${DEC(x, c?.decimals ?? 2)}</td>
              <td>${DEC(rnorm, 3)}</td>
              <td>${DEC(wr, 3)}</td>
            `;
          }).join('')}
          <td>${DEC(r.score,3)}</td>
          <td>${r.rank}</td>
        </tr>
      `;
    }).join('');

    const footer = `
      <tr>
        <td><strong>Max/Min</strong></td>
        ${cKeys.map(k=>{
          const c = criteria.find(x=>x.key===k);
          const isBenefit = (c?.type || 'benefit')==='benefit';
          const val = isBenefit ? calc.metrics.maxVals[k] : calc.metrics.minVals[k];
          return `<td colspan="3">${isBenefit?'Max':'Min'}: ${DEC(val, c?.decimals??2)}</td>`;
        }).join('')}
        <td colspan="2"></td>
      </tr>
      <tr>
        <td><strong>Bobot (des.)</strong></td>
        ${cKeys.map(k=>`<td colspan="3">${DEC(calc.metrics.weights[k]??0,3)}</td>`).join('')}
        <td colspan="2"></td>
      </tr>
    `;

    host.innerHTML = `
      <div class="table-wrap">
        <table aria-label="Perhitungan SAW (Real)">
          <thead>${head1}</thead>
          <tbody>${body}</tbody>
          <tfoot>${footer}</tfoot>
        </table>
      </div>
    `;
  }

  // ---------- SAW Simulation ----------
  function renderSawSimulation(){
    const host = document.getElementById('sawSimWrap');
    const base = Object.fromEntries(criteria.map(c=>[c.key, c.weight]));
    if(!simulationWeights) simulationWeights = {...base};

    const total = Object.values(simulationWeights).reduce((a,b)=>a+(+b||0),0) || 1;
    const normalized = Object.fromEntries(Object.entries(simulationWeights).map(([k,v])=>[k,(+v||0)*100/total]));

    const sliders = criteria.map(c=>{
      const v = Number(normalized[c.key] ?? c.weight);
      return `
        <div style="display:grid; grid-template-columns:220px 1fr 90px; gap:10px; align-items:center; margin:6px 0">
          <div><label>${c.name} <span class="pill ${c.type}">${c.type}</span></label></div>
          <input type="range" min="0" max="100" step="0.5" value="${DEC(v,2)}" data-sim="${c.key}" aria-label="Bobot ${c.name}" />
          <input type="number" min="0" max="100" step="0.5" value="${DEC(v,2)}" data-sim-input="${c.key}" aria-label="Bobot ${c.name} angka"/>
        </div>
      `;
    }).join('');

    const calc = computeSAW(students, criteria, normalized);
    const table = `
      <div class="table-wrap" style="margin-top:10px">
        <table aria-label="Hasil Simulasi SAW">
          <thead>
            <tr><th>#</th><th>Nama</th><th>NIM</th><th>Prodi</th><th>Skor</th></tr>
          </thead>
          <tbody>
            ${calc.ranking.map(r=>`
              <tr>
                <td>${r.rank}</td>
                <td>${r.name}</td>
                <td>${r.nim||'-'}</td>
                <td>${r.prodi||'-'}</td>
                <td>${DEC(r.score,3)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    host.innerHTML = `
      <div class="muted">Total (otomatis): ${DEC(100,2)}%</div>
      ${sliders}
      ${table}
    `;

    host.querySelectorAll('[data-sim]').forEach(sl=>{
      sl.addEventListener('input', ()=>{
        const key = sl.getAttribute('data-sim');
        const val = Number(sl.value);
        simulationWeights[key] = val;
        const num = host.querySelector('[data-sim-input="'+key+'"]');
        if(num) num.value = DEC(val,2);
        renderSawSimulation();
      });
    });
    host.querySelectorAll('[data-sim-input]').forEach(inp=>{
      inp.addEventListener('input', ()=>{
        const key = inp.getAttribute('data-sim-input');
        const val = clamp(Number(inp.value)||0, 0, 100);
        simulationWeights[key] = val;
        const sl = host.querySelector('[data-sim="'+key+'"]');
        if(sl) sl.value = DEC(val,2);
        renderSawSimulation();
      });
    });
  }

  document.getElementById('btnApplySimulation').addEventListener('click', async ()=>{
    if(!simulationWeights){ alert('Belum ada perubahan simulasi.'); return; }
    const sum = Object.values(simulationWeights).reduce((a,b)=>a+(+b||0),0) || 1;
    for(const c of criteria){
      c.weight = ((+simulationWeights[c.key]||0)*100/sum);
    }
    try {
      await saveCriteria();
      renderCriteriaTable();
      renderRanking();
      renderSawReal();
      alert('Simulasi telah diterapkan sebagai bobot resmi.');
    } catch(e){
      console.warn(e);
      alert('Gagal menerapkan simulasi ke server.');
    }
  });
  document.getElementById('btnResetSimulation').addEventListener('click', ()=>{
    simulationWeights = null;
    renderSawSimulation();
  });

  // ---------- Reports ----------
  const reportMinScore = document.getElementById('reportMinScore');
  const reportTopN = document.getElementById('reportTopN');
  document.getElementById('btnApplyReportFilter').addEventListener('click', renderReportTable);
  document.getElementById('btnExportReportCSV').addEventListener('click', ()=>{
    const rows = getReportRows();
    const csv = toCSV(rows);
    downloadFile('laporan-peringkat.csv', 'text/csv', csv);
  });
  document.getElementById('btnPrintReport').addEventListener('click', ()=> window.print());

  function toCSV(rows){
    if(!rows.length) return '';
    const cols = Object.keys(rows[0]);
    const escape = (v)=> `"${String(v).replace(/"/g,'""')}"`;
    const head = cols.map(escape).join(',');
    const body = rows.map(r => cols.map(c => escape(r[c] ?? '')).join(',')).join('\n');
    return head+'\n'+body;
  }
  function downloadFile(filename, type, data){
    const blob = new Blob([data], {type});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(()=>{ URL.revokeObjectURL(url); a.remove(); }, 0);
  }

  function getReportRows(){
    const min = Number(reportMinScore.value);
    const topN = Number(reportTopN.value);
    const calc = computeSAW(students, criteria);
    let rows = calc.ranking.map(r=>({ rank:r.rank, name:r.name, nim:r.nim, prodi:r.prodi, score:DEC(r.score,3) }));
    if(Number.isFinite(min)) rows = rows.filter(r=> Number(r.score)>=min );
    if(Number.isFinite(topN) && topN>0) rows = rows.slice(0, topN);
    return rows;
  }
  function renderReportTable(){
    const wrap = document.getElementById('reportTableWrap');
    const rows = getReportRows();
    wrap.innerHTML = `
      <div class="table-wrap">
        <table aria-label="Laporan Peringkat">
          <thead>
            <tr><th>#</th><th>Nama</th><th>NIM</th><th>Prodi</th><th>Skor</th></tr>
          </thead>
          <tbody>
            ${rows.map(r=>`
              <tr>
                <td>${r.rank}</td>
                <td>${r.name}</td>
                <td>${r.nim||'-'}</td>
                <td>${r.prodi||'-'}</td>
                <td>${r.score}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // ---------- Global search quick filter in Students ----------
  globalSearch.addEventListener('input', ()=>{
    const activeBtn = nav.querySelector('button.active');
    const target = activeBtn?.dataset?.target;
    if(target!=='students') return;
    filterName.value = globalSearch.value || '';
    renderStudentsTable();
  });

  // ---------- Init & mount ----------
  async function renderAll(){
    renderRanking();
    renderStudentsTable();
    renderCriteriaTable();
    renderCriteriaSummary();
    renderSawReal();
    renderSawSimulation();
    renderReportTable();
  }

async function initData() {
  try {
    // 1️⃣ Load kriteria dari backend
    criteria = await loadCriteria();
    if (!criteria || !criteria.length) {
      throw new Error('Tidak ada data kriteria dari server.');
    }

    // 2️⃣ Load mahasiswa dari backend
    students = await loadStudents();
    if (!students || !students.length) {
      throw new Error('Tidak ada data mahasiswa dari server.');
    }

    // 3️⃣ Bangun input dinamis dan render
    buildStudentCriteriaInputs();
    renderAll();

  } catch (e) {
    console.error('❌ Gagal inisialisasi data:', e);
    alert('Gagal memuat data dari server. Pastikan backend berjalan dan database berisi data.');
  }
}



  // Seed / Reset button behavior: tries to call server /seed, if not available falls back to reload defaults
  document.getElementById('btnSeed').addEventListener('click', async ()=>{
    if(!confirm('Reset ke data contoh? Semua perubahan akan hilang.')) return;
    try {
      await postData('seed', {}); // backend should implement /api/seed to restore defaults
      // reload fresh
      criteria = await loadCriteria();
      students = await loadStudents();
    } catch(e){
      console.warn('seed failed', e);
      // fallback: use defaults locally and try to save to server
      criteria = JSON.parse(JSON.stringify(defaultCriteria));
      students = JSON.parse(JSON.stringify(defaultStudents));
      try { await saveCriteria(); await saveStudents(); } catch(e2){ console.warn(e2); }
    }
    simulationWeights = null;
    buildStudentCriteriaInputs();
    renderAll();
    alert('Data contoh telah dipulihkan.');
  });

  // Recalculate
  document.getElementById('btnRecalc').addEventListener('click', ()=> renderAll());

  // Export CSV button (already wired earlier)
  document.getElementById('btnExportCSV').addEventListener('click', async ()=>{
    const calc = computeSAW(students, criteria);
    const csv = toCSV(calc.ranking);
    downloadFile('peringkat-saw.csv', 'text/csv', csv);
  });

  // Print
  document.getElementById('btnPrint').addEventListener('click', ()=> window.print());

  // Initial mount
  initData();

})(); // end IIFE

// Logout: hapus data login di localStorage (jika ada) dan reload / redirect ke login
document.getElementById('btnLogout').addEventListener('click', () => {
  // Contoh: hapus token login
  localStorage.removeItem('auth_token'); 

  // Bisa juga hapus data lain jika diperlukan
  // localStorage.clear(); // HATI-HATI, ini akan hapus semua data aplikasi

  // Redirect ke halaman login atau reload halaman
  window.location.href = 'login.html'; // ganti dengan halaman login nyata
  // atau: window.location.reload();
});
