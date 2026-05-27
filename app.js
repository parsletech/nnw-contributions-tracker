// ===== CONFIGURATION =====
const SPREADSHEET_ID = '195R8Cqy8lioPRsDZc7X7q1zA-IGTMSdDaK8jF0brjA4';
const SHEET_GID = '828219466';
const ADMIN_PASSWORD = 'admin2025';
const MONTHLY_RATE = 300; // KES per month

// ===== THEME =====
function toggleTheme() {
  const html = document.documentElement;
  const isDark = html.getAttribute('data-theme') === 'dark';
  html.setAttribute('data-theme', isDark ? 'light' : 'dark');
  localStorage.setItem('nnw-theme', isDark ? 'light' : 'dark');
}
function initTheme() {
  const saved = localStorage.getItem('nnw-theme');
  if (saved) document.documentElement.setAttribute('data-theme', saved);
  else if (window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.setAttribute('data-theme', 'dark');
}

// ===== MOBILE MENU =====
function toggleMobileMenu(btn) {
  const sidebar = btn.closest('.sidebar');
  const content = sidebar.querySelector('.sidebar-mobile-content');
  content.classList.toggle('open');
  btn.textContent = content.classList.contains('open') ? '✕' : '☰';
}

// ===== STATE =====
let allMembers = [];
let selectedMember = null;
let isAdmin = false;

// ===== CSV PARSER =====
function parseCSV(text) {
  const rows = [];
  let current = '', inQuotes = false, row = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (inQuotes && text[i+1] === '"') { current += '"'; i++; }
      else { inQuotes = !inQuotes; }
    } else if (c === ',' && !inQuotes) {
      row.push(current.trim()); current = '';
    } else if ((c === '\n' || c === '\r') && !inQuotes) {
      if (c === '\r' && text[i+1] === '\n') i++;
      row.push(current.trim()); current = '';
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
    } else {
      current += c;
    }
  }
  row.push(current.trim());
  if (row.some(cell => cell !== '')) rows.push(row);
  return rows;
}

// ===== DATA PARSING =====
function parseNum(val) {
  if (!val || val === 'N/A' || val === '' || val === '-') return 0;
  // Remove spaces, parentheses, commas
  let cleaned = val.replace(/[\s,()]/g, '');
  return parseFloat(cleaned) || 0;
}

function parseSheetData(rows) {
  const members = [];
  // Find the column header row (the one with "Name of registered member")
  let headerIdx = -1;
  for (let i = 0; i < rows.length; i++) {
    const first = (rows[i][0] || '').toLowerCase();
    if (first.includes('name of registered')) {
      headerIdx = i;
      break;
    }
  }
  // Fallback: find NNW title row and assume headers are next row
  if (headerIdx === -1) {
    for (let i = 0; i < rows.length; i++) {
      const first = (rows[i][0] || '').toLowerCase();
      if (first.includes('nnw monthly')) {
        headerIdx = i + 1;
        break;
      }
    }
  }
  if (headerIdx === -1) return members;

  const dataStart = headerIdx + 1;
  for (let i = dataStart; i < rows.length; i++) {
    const row = rows[i];
    const name = (row[0] || '').trim();
    
    // Stop at TOTALS row or summary rows
    if (!name || name.toUpperCase() === 'TOTALS' || name.toLowerCase().includes('income summary') || 
        name.toLowerCase().includes('arrears summary') || name.toLowerCase().includes('number of members') ||
        name.toLowerCase().includes('total arrears(') || name.toLowerCase().includes('seats and tents') ||
        name.toLowerCase().includes('contributions income') || name.toLowerCase().includes('monthly contributions') ||
        /^\d{4}\s/.test(name)) {
      continue;
    }

    const balBf = parseNum(row[1]);
    const y2021 = parseNum(row[2]);
    const y2022 = parseNum(row[3]);
    const y2023 = parseNum(row[4]);
    const y2024 = parseNum(row[5]);
    const y2025 = parseNum(row[6]);
    const y2026 = parseNum(row[7]);
    const cumulativeMonthly = parseNum(row[8]);
    const projectContribution = parseNum(row[9]);
    const investment = parseNum(row[10]);
    const welfare = parseNum(row[11]);
    const totalArrears = parseNum(row[12]);
    const shares = parseNum(row[13]);
    const totalContribution = parseNum(row[14]);
    const projectArrears = parseNum(row[15]);
    const expectedTotal = parseNum(row[16]);

    // Determine status: negative arrears > 1800 magnitude = Inactive
    // Negative arrears means the member owes money
    const status = totalArrears < -1800 ? 'Inactive' : 'Active';
    const arrearMonths = Math.abs(totalArrears) / MONTHLY_RATE;

    const yearlyContributions = {};
    if (balBf > 0) yearlyContributions['2013-2016'] = balBf;
    if (y2021 > 0) yearlyContributions['2021'] = y2021;
    if (y2022 > 0) yearlyContributions['2022'] = y2022;
    if (y2023 > 0) yearlyContributions['2023'] = y2023;
    if (y2024 > 0) yearlyContributions['2024'] = y2024;
    if (y2025 > 0) yearlyContributions['2025'] = y2025;
    if (y2026 > 0) yearlyContributions['2026'] = y2026;

    members.push({
      name, balBf, yearlyContributions,
      cumulativeMonthly, projectContribution,
      investment, welfare, totalArrears,
      shares, totalContribution, status, arrearMonths,
      projectArrears, expectedTotal
    });
  }
  return members;
}

// ===== FETCH DATA =====
async function fetchAllData() {
  const directUrl = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=${SHEET_GID}`;

  // Strategy 1: Direct fetch (works when served via HTTP)
  try {
    const res = await fetch(directUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const rows = parseCSV(text);
    const members = parseSheetData(rows);
    if (members.length > 0) return members;
  } catch (e) {
    console.warn('Direct fetch failed, trying Google Visualization API...', e.message);
  }

  // Strategy 2: Google Visualization API (better CORS support)
  try {
    const vizUrl = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&gid=${SHEET_GID}`;
    const res = await fetch(vizUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const rows = parseCSV(text);
    const members = parseSheetData(rows);
    if (members.length > 0) return members;
  } catch (e) {
    console.warn('Visualization API failed, trying CORS proxy...', e.message);
  }

  // Strategy 3: CORS proxy fallback
  try {
    const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(directUrl)}`;
    const res = await fetch(proxyUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const rows = parseCSV(text);
    const members = parseSheetData(rows);
    if (members.length > 0) return members;
  } catch (e) {
    console.error('All fetch strategies failed:', e);
  }

  // Show error to user
  const loginErr = document.getElementById('login-error');
  if (loginErr) {
    loginErr.textContent = 'Failed to load data. Please check your internet connection.';
    loginErr.style.display = 'block';
  }
  return [];
}

// ===== UTILITIES =====
function show(id) {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  document.getElementById(id).classList.remove('hidden');
}

// ===== HISTORY / ROUTING =====
let suppressPushState = false;

function pushView(viewName, data) {
  if (suppressPushState) return;
  const state = { view: viewName, ...data };
  history.pushState(state, '', `#${viewName}`);
}

window.addEventListener('popstate', function(event) {
  suppressPushState = true;
  if (event.state) {
    restoreView(event.state);
  } else {
    // No state = initial page (login)
    isAdmin = false;
    selectedMember = null;
    show('login-screen');
  }
  suppressPushState = false;
});

function restoreView(state) {
  switch (state.view) {
    case 'login':
      isAdmin = false;
      selectedMember = null;
      show('login-screen');
      break;
    case 'member-detail':
      if (state.memberIdx !== undefined && allMembers[state.memberIdx]) {
        selectedMember = allMembers[state.memberIdx];
        isAdmin = !!state.isAdmin;
        showMemberDetail();
      } else {
        show('login-screen');
      }
      break;
    case 'admin-dashboard':
      isAdmin = true;
      showAdminDashboard();
      break;
    default:
      show('login-screen');
  }
}

function formatCurrency(n) {
  if (n === 0) return 'KES 0';
  const abs = Math.abs(n);
  const formatted = 'KES ' + abs.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return n < 0 ? '-' + formatted : formatted;
}

function getInitials(name) {
  return name.split(' ').filter(w => w.length > 0).map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

function showError(id, msg) {
  const el = document.getElementById(id);
  el.textContent = msg; el.style.display = 'block';
  setTimeout(() => el.style.display = 'none', 3000);
}

// ===== LOGIN =====
function setupLogin() {
  const sel = document.getElementById('member-select');
  sel.innerHTML = '<option value="">-- Choose your name --</option>';
  const sorted = [...allMembers].sort((a, b) => a.name.localeCompare(b.name));
  sorted.forEach((m, i) => {
    const origIdx = allMembers.indexOf(m);
    sel.innerHTML += `<option value="${origIdx}">${m.name}</option>`;
  });

  // Update landing/login page brand stats dynamically
  if (allMembers.length > 0) {
    const totalContributed = allMembers.reduce((sum, m) => sum + m.totalContribution, 0);
    const membersCount = allMembers.length;

    // Dynamically calculate maximum year in records
    let maxYear = 2026;
    allMembers.forEach(m => {
      Object.keys(m.yearlyContributions).forEach(y => {
        const yr = parseInt(y);
        if (!isNaN(yr) && yr > maxYear) maxYear = yr;
      });
    });

    const membersEl = document.getElementById('landing-members-count');
    const totalEl = document.getElementById('landing-total-contributed');
    const yearEl = document.getElementById('landing-report-year');

    if (membersEl) membersEl.textContent = membersCount;
    if (totalEl) {
      if (totalContributed >= 1000000) {
        totalEl.textContent = `KES ${(totalContributed / 1000000).toFixed(1)}M`;
      } else {
        totalEl.textContent = `KES ${Math.round(totalContributed / 1000)}k`;
      }
    }
    if (yearEl) yearEl.textContent = maxYear;
  }
}

function filterMemberList() {
  const query = document.getElementById('member-search').value.toLowerCase();
  const sel = document.getElementById('member-select');
  sel.innerHTML = '<option value="">-- Choose your name --</option>';
  const sorted = [...allMembers].sort((a, b) => a.name.localeCompare(b.name));
  sorted.forEach(m => {
    if (!query || m.name.toLowerCase().includes(query)) {
      const origIdx = allMembers.indexOf(m);
      sel.innerHTML += `<option value="${origIdx}">${m.name}</option>`;
    }
  });
  // Auto-select if only one result
  if (sel.options.length === 2 && query) sel.selectedIndex = 1;
}

function handleMemberLogin() {
  const idx = document.getElementById('member-select').value;
  if (idx === '') { showError('login-error', 'Please select your name'); return; }
  isAdmin = false;
  selectedMember = allMembers[parseInt(idx)];
  pushView('member-detail', { memberIdx: parseInt(idx), isAdmin: false });
  showMemberDetail();
}

function showAdminLogin() {
  document.getElementById('member-login-form').classList.add('hidden');
  document.getElementById('admin-login-form').classList.remove('hidden');
}
function showMemberLogin() {
  document.getElementById('admin-login-form').classList.add('hidden');
  document.getElementById('member-login-form').classList.remove('hidden');
}

function handleAdminLogin() {
  const pw = document.getElementById('admin-password').value;
  if (pw !== ADMIN_PASSWORD) { showError('admin-error', 'Incorrect password'); return; }
  isAdmin = true;
  pushView('admin-dashboard', {});
  showAdminDashboard();
}

function handleLogout() {
  isAdmin = false; selectedMember = null;
  pushView('login', {});
  show('login-screen');
}

// ===== MEMBER DETAIL =====
function showMemberDetail() {
  show('member-detail');
  const m = selectedMember;
  // Update sidebar avatar initials
  const av = document.getElementById('md-avatar');
  if (av) av.textContent = getInitials(m.name);
  document.getElementById('md-name').textContent = m.name;
  document.getElementById('md-total').textContent = formatCurrency(m.totalContribution);
  document.getElementById('md-monthly').textContent = formatCurrency(m.cumulativeMonthly);
  document.getElementById('md-project').textContent = formatCurrency(m.projectContribution);
  document.getElementById('md-investment').textContent = formatCurrency(m.investment);
  document.getElementById('md-welfare').textContent = formatCurrency(m.welfare);
  const arrearsEl = document.getElementById('md-arrears');
  arrearsEl.textContent = formatCurrency(m.totalArrears);
  // Red styling when arrears are negative (member owes money)
  const owes = m.totalArrears < 0;
  arrearsEl.classList.toggle('danger', owes);
  arrearsEl.closest('.kpi-row').classList.toggle('arrears', owes);

  // Project arrears
  const projArrearsEl = document.getElementById('md-project-arrears');
  projArrearsEl.textContent = formatCurrency(m.projectArrears);
  const projOwes = m.projectArrears < 0;
  projArrearsEl.classList.toggle('danger', projOwes);
  projArrearsEl.closest('.kpi-row').classList.toggle('arrears', projOwes);

  // Status badge
  const badge = document.getElementById('md-status-badge');
  badge.innerHTML = `<span class="status-badge ${m.status.toLowerCase()}">
    <span class="status-dot"></span>${m.status}
  </span>`;

  // Admin back button
  const backBtn = document.getElementById('md-admin-back');
  backBtn.classList.toggle('hidden', !isAdmin);

  // Contribution table
  const tbody = document.getElementById('md-table-body');
  tbody.innerHTML = '';
  const years = Object.keys(m.yearlyContributions).sort();
  years.forEach(y => {
    const val = m.yearlyContributions[y];
    tbody.innerHTML += `<tr>
      <td style="font-weight:600">${y}</td>
      <td class="amount">${formatCurrency(val)}</td>
    </tr>`;
  });
  // Add summary rows
  tbody.innerHTML += `<tr style="border-top:2px solid var(--border)">
    <td style="font-weight:700">Cumulative Monthly</td>
    <td class="amount" style="font-weight:700">${formatCurrency(m.cumulativeMonthly)}</td>
  </tr>`;
  if (m.projectContribution > 0) {
    tbody.innerHTML += `<tr>
      <td style="font-weight:600">Project Contribution</td>
      <td class="amount">${formatCurrency(m.projectContribution)}</td>
    </tr>`;
  }
  tbody.innerHTML += `<tr>
    <td style="font-weight:600">Investment</td>
    <td class="amount">${formatCurrency(m.investment)}</td>
  </tr>`;
  tbody.innerHTML += `<tr>
    <td style="font-weight:600">Welfare</td>
    <td class="amount">${formatCurrency(m.welfare)}</td>
  </tr>`;
  tbody.innerHTML += `<tr>
    <td style="font-weight:600">Shares</td>
    <td class="amount">${formatCurrency(m.shares)}</td>
  </tr>`;
  const arrearsColor = m.totalArrears < 0 ? 'color:var(--accent-rose)' : '';
  const arrearsClass = m.totalArrears < 0 ? 'amount negative' : 'amount';
  tbody.innerHTML += `<tr>
    <td style="font-weight:700;${arrearsColor}">Total Arrears</td>
    <td class="${arrearsClass}" style="font-weight:700">${formatCurrency(m.totalArrears)}</td>
  </tr>`;
  const projArrearsColor = m.projectArrears < 0 ? 'color:var(--accent-rose)' : '';
  const projArrearsClass = m.projectArrears < 0 ? 'amount negative' : 'amount';
  tbody.innerHTML += `<tr>
    <td style="font-weight:700;${projArrearsColor}">Project Arrears</td>
    <td class="${projArrearsClass}" style="font-weight:700">${formatCurrency(m.projectArrears)}</td>
  </tr>`;
  tbody.innerHTML += `<tr style="border-top:2px solid var(--accent-1)">
    <td style="font-weight:800;font-size:15px">TOTAL CONTRIBUTION</td>
    <td class="amount" style="font-weight:800;font-size:15px">${formatCurrency(m.totalContribution)}</td>
  </tr>`;

  renderMemberChart(m);
  renderCatchUpCalculator(m);
}

// ===== CATCH-UP CALCULATOR =====
function renderCatchUpCalculator(member) {
  const container = document.getElementById('md-calculator');
  if (!container) return;

  const expected = member.expectedTotal;
  const current = member.totalContribution;
  const shortfall = expected - current;
  const monthlyArrears = Math.abs(member.totalArrears);
  const projectArrearAmt = Math.abs(member.projectArrears);

  // If member has already met or exceeded target
  if (shortfall <= 0) {
    container.innerHTML = `
      <div class="calc-card met-target">
        <div class="calc-header">
          <span class="calc-icon">🎯</span>
          <h3>Contribution Target</h3>
        </div>
        <div class="calc-status-ok">
          <span class="status-check">✓</span>
          <div>
            <div class="calc-highlight">Target Met!</div>
            <p>You've contributed <strong>${formatCurrency(current)}</strong> — which meets or exceeds the expected <strong>${formatCurrency(expected)}</strong> as of April 2026.</p>
          </div>
        </div>
      </div>`;
    return;
  }

  container.innerHTML = `
    <div class="calc-card">
      <div class="calc-header">
        <span class="calc-icon">🎯</span>
        <h3>Catch-Up Calculator</h3>
      </div>
      <p class="calc-subtitle">How much do you need to contribute to reach your expected total as of April 2026?</p>

      <div class="calc-summary">
        <div class="calc-row">
          <span class="calc-label">Expected Total (April 2026)</span>
          <span class="calc-val accent">${formatCurrency(expected)}</span>
        </div>
        <div class="calc-row">
          <span class="calc-label">Your Total Contribution</span>
          <span class="calc-val">${formatCurrency(current)}</span>
        </div>
        <div class="calc-row highlight">
          <span class="calc-label">Shortfall</span>
          <span class="calc-val negative">${formatCurrency(shortfall)}</span>
        </div>
        ${monthlyArrears > 0 ? `
        <div class="calc-row sub">
          <span class="calc-label">↳ Monthly Arrears</span>
          <span class="calc-val negative">${formatCurrency(member.totalArrears)}</span>
        </div>` : ''}
        ${projectArrearAmt > 0 ? `
        <div class="calc-row sub">
          <span class="calc-label">↳ Project Arrears</span>
          <span class="calc-val negative">${formatCurrency(member.projectArrears)}</span>
        </div>` : ''}
      </div>

      <div class="calc-planner">
        <div class="calc-plan-header">
          <span>📅 Payment Plan</span>
          <div class="calc-months-picker">
            <label for="calc-months">Spread over</label>
            <select id="calc-months" onchange="updateCalcPlan(${shortfall})">
              <option value="1">1 month</option>
              <option value="2">2 months</option>
              <option value="3" selected>3 months</option>
              <option value="6">6 months</option>
              <option value="12">12 months</option>
              <option value="18">18 months</option>
              <option value="24">24 months</option>
            </select>
          </div>
        </div>
        <div id="calc-plan-result" class="calc-plan-result"></div>
      </div>
    </div>`;

  updateCalcPlan(shortfall);
}

function updateCalcPlan(shortfall) {
  const months = parseInt(document.getElementById('calc-months').value);
  const monthlyPayment = shortfall / months;
  const regularMonthly = MONTHLY_RATE;
  const totalMonthly = monthlyPayment + regularMonthly;

  const resultEl = document.getElementById('calc-plan-result');
  resultEl.innerHTML = `
    <div class="plan-grid">
      <div class="plan-item lump">
        <span class="plan-amount">${formatCurrency(shortfall)}</span>
        <span class="plan-desc">Lump sum to clear now</span>
      </div>
      <div class="plan-divider">or</div>
      <div class="plan-item monthly">
        <span class="plan-amount">${formatCurrency(monthlyPayment)}</span>
        <span class="plan-desc">Extra per month for ${months} month${months > 1 ? 's' : ''}</span>
      </div>
    </div>
    <div class="plan-note">
      <strong>Total monthly payment:</strong> ${formatCurrency(regularMonthly)} (regular) + ${formatCurrency(monthlyPayment)} (catch-up) = <strong>${formatCurrency(totalMonthly)}</strong>/month
    </div>`;
}

function backToAdmin() {
  document.getElementById('md-admin-back').classList.add('hidden');
  pushView('admin-dashboard', {});
  showAdminDashboard();
}

// ===== ADMIN DASHBOARD =====
function showAdminDashboard() {
  show('admin-dashboard');
  const totalMembers = allMembers.length;
  const activeMembers = allMembers.filter(m => m.status === 'Active');
  const inactiveMembers = allMembers.filter(m => m.status === 'Inactive');
  const grandTotal = allMembers.reduce((s, m) => s + m.totalContribution, 0);
  const totalArrears = allMembers.reduce((s, m) => s + m.totalArrears, 0);
  const totalProjectArrears = allMembers.reduce((s, m) => s + m.projectArrears, 0);
  const projectTotal = allMembers.reduce((s, m) => s + m.projectContribution, 0);

  document.getElementById('ad-grand-total').textContent = formatCurrency(grandTotal);
  document.getElementById('ad-members-count').textContent = totalMembers;
  document.getElementById('ad-active-count').textContent = activeMembers.length;
  document.getElementById('ad-inactive-count').textContent = inactiveMembers.length;
  document.getElementById('ad-total-arrears').textContent = formatCurrency(totalArrears);
  document.getElementById('ad-project-total').textContent = formatCurrency(projectTotal);
  document.getElementById('ad-project-arrears').textContent = formatCurrency(totalProjectArrears);

  renderMembersTab();
  renderAdminChart();
  setAdminTab('overview');
}

function setAdminTab(tab) {
  document.querySelectorAll('.admin-tab-btn').forEach(b => { b.classList.remove('active'); b.classList.remove('active'); });
  const activeBtn = document.getElementById(`ad-tab-${tab}`);
  if (activeBtn) { activeBtn.classList.add('active'); }
  document.querySelectorAll('.admin-tab-content').forEach(c => c.classList.add('hidden'));
  const activeContent = document.getElementById(`ad-content-${tab}`);
  if (activeContent) activeContent.classList.remove('hidden');
  if (tab === 'active') renderActiveTab();
  if (tab === 'inactive') renderInactiveTab();
}

function renderMembersTab() {
  const search = (document.getElementById('ad-search')?.value || '').toLowerCase();
  const statusFilter = document.getElementById('ad-status-filter')?.value || 'all';
  const tbody = document.getElementById('ad-members-tbody');
  tbody.innerHTML = '';
  
  let filtered = [...allMembers].sort((a, b) => a.name.localeCompare(b.name));
  if (search) filtered = filtered.filter(m => m.name.toLowerCase().includes(search));
  if (statusFilter !== 'all') filtered = filtered.filter(m => m.status.toLowerCase() === statusFilter);

  filtered.forEach(m => {
    const idx = allMembers.indexOf(m);
    tbody.innerHTML += `<tr style="cursor:pointer" onclick="adminViewMember(${idx})">
      <td style="font-weight:600">${m.name}</td>
      <td><span class="status-badge ${m.status.toLowerCase()}"><span class="status-dot"></span>${m.status}</span></td>
      <td class="amount">${formatCurrency(m.cumulativeMonthly)}</td>
      <td class="amount">${formatCurrency(m.projectContribution)}</td>
      <td class="amount${m.totalArrears < 0 ? ' negative' : ''}">${formatCurrency(m.totalArrears)}</td>
      <td class="amount${m.projectArrears < 0 ? ' negative' : ''}">${formatCurrency(m.projectArrears)}</td>
      <td class="amount" style="font-weight:700">${formatCurrency(m.totalContribution)}</td>
    </tr>`;
  });
}

function renderActiveTab() {
  const grid = document.getElementById('ad-active-grid');
  grid.innerHTML = '';
  const active = allMembers.filter(m => m.status === 'Active').sort((a,b) => b.totalContribution - a.totalContribution);
  active.forEach((m, i) => {
    const idx = allMembers.indexOf(m);
    grid.innerHTML += createMemberCard(m, idx, i);
  });
}

function renderInactiveTab() {
  const grid = document.getElementById('ad-inactive-grid');
  grid.innerHTML = '';
  const inactive = allMembers.filter(m => m.status === 'Inactive').sort((a,b) => a.totalArrears - b.totalArrears);
  inactive.forEach((m, i) => {
    const idx = allMembers.indexOf(m);
    grid.innerHTML += createMemberCard(m, idx, i);
  });
}

function createMemberCard(m, idx, i) {
  return `<div class="member-card" style="animation-delay:${i*0.05}s" onclick="adminViewMember(${idx})">
    <div class="member-status">
      <span class="status-badge ${m.status.toLowerCase()}"><span class="status-dot"></span>${m.status}</span>
    </div>
    <div class="member-avatar">${getInitials(m.name)}</div>
    <div class="member-name">${m.name}</div>
    <div class="member-meta">Arrears: ${formatCurrency(m.totalArrears)} · Project: ${formatCurrency(m.projectContribution)}</div>
    <div class="member-total">${formatCurrency(m.totalContribution)}<span>total</span></div>
  </div>`;
}

function adminViewMember(idx) {
  selectedMember = allMembers[idx];
  isAdmin = true;
  pushView('member-detail', { memberIdx: idx, isAdmin: true });
  showMemberDetail();
}

async function refreshData() {
  const btn = document.getElementById('refresh-btn');
  btn.textContent = '⟳ Refreshing...'; btn.disabled = true;
  allMembers = await fetchAllData();
  showAdminDashboard();
  btn.textContent = '⟳ Refresh'; btn.disabled = false;
}

// ===== CHARTS =====
function renderMemberChart(member) {
  const canvas = document.getElementById('md-chart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const rect = canvas.parentElement.getBoundingClientRect();
  canvas.width = rect.width * 2; canvas.height = 300 * 2;
  canvas.style.width = rect.width + 'px'; canvas.style.height = '300px';
  ctx.scale(2, 2);

  const years = Object.keys(member.yearlyContributions).sort();
  const data = years.map(y => member.yearlyContributions[y]);
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const palette = isDark
    ? ['#ECA72C','#829191','#EEFFDB','#c47d1a','#9fb5b5','#f0c060','#6a8080']
    : ['#ECA72C','#3a7d44','#2e6da4','#c0392b','#829191','#d4911a','#221E22'];
  drawBarChart(ctx, rect.width, 300, years, data, palette);
}

function renderAdminChart() {
  const canvas = document.getElementById('ad-chart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const rect = canvas.parentElement.getBoundingClientRect();
  canvas.width = rect.width * 2; canvas.height = 300 * 2;
  canvas.style.width = rect.width + 'px'; canvas.style.height = '300px';
  ctx.scale(2, 2);

  // Top 15 contributors by total
  const sorted = [...allMembers].sort((a, b) => b.totalContribution - a.totalContribution).slice(0, 15);
  const labels = sorted.map(m => m.name.split(' ')[0]);
  const data = sorted.map(m => m.totalContribution);
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const colors = isDark
    ? ['#ECA72C','#829191','#EEFFDB','#c47d1a','#9fb5b5','#f0c060','#6a8080','#ECA72C','#829191','#EEFFDB','#c47d1a','#9fb5b5','#f0c060','#6a8080','#ECA72C']
    : ['#ECA72C','#3a7d44','#2e6da4','#c0392b','#829191','#d4911a','#221E22','#5a9d5a','#1a5c9a','#a02820','#6a7878','#b07010','#3a3038','#2e6060','#e08020'];
  drawBarChart(ctx, rect.width, 300, labels, data, colors);
}

function drawBarChart(ctx, w, h, labels, data, colors) {
  ctx.clearRect(0, 0, w, h);
  if (!data.length) return;
  const maxVal = Math.max(...data, 1);
  const padL = 80, padR = 20, padT = 20, padB = 50;
  const chartW = w - padL - padR, chartH = h - padT - padB;
  const barW = Math.min(36, (chartW / labels.length) * 0.6);
  const gap = chartW / labels.length;

  // Grid
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)'; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + (chartH / 4) * i;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
    ctx.fillStyle = dark ? '#71717a' : '#71717a'; ctx.font = '10px Outfit'; ctx.textAlign = 'right';
    ctx.fillText(formatCurrency(Math.round(maxVal * (1 - i / 4))), padL - 8, y + 4);
  }

  // Bars
  labels.forEach((label, i) => {
    const x = padL + gap * i + (gap - barW) / 2;
    const barH = (data[i] / maxVal) * chartH;
    const y = padT + chartH - barH;
    const color = Array.isArray(colors) ? colors[i % colors.length] : colors;
    const grad = ctx.createLinearGradient(x, y, x, padT + chartH);
    grad.addColorStop(0, color); grad.addColorStop(1, color + '55');
    ctx.fillStyle = grad;

    const r = Math.min(4, barW / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + barW, y, x + barW, y + barH, r);
    ctx.lineTo(x + barW, padT + chartH);
    ctx.lineTo(x, padT + chartH);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.fill();

    const isDk = document.documentElement.getAttribute('data-theme') === 'dark';
    ctx.fillStyle = isDk ? '#a1a1aa' : '#71717a'; ctx.font = '10px Outfit'; ctx.textAlign = 'center';
    const short = label.length > 7 ? label.slice(0, 6) + '…' : label;
    ctx.fillText(short, x + barW / 2, h - padB + 16);
  });
}

// ===== INIT =====
async function init() {
  initTheme();
  show('login-screen');
  // Replace initial state so back from first navigation returns to login
  history.replaceState({ view: 'login' }, '', '#login');
  document.getElementById('loading-overlay').classList.remove('hidden');
  allMembers = await fetchAllData();
  document.getElementById('loading-overlay').classList.add('hidden');
  setupLogin();
}

document.addEventListener('DOMContentLoaded', init);
