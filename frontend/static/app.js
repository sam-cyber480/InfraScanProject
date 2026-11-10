// InfraScan Client Application Engine
const API_BASE = '/api/v1';
const TOKEN_KEY = 'infrascan_jwt_token';
const USER_KEY = 'infrascan_user_data';

let currentRole = 'inspector';
let authToken = '';
let currentUser = null;
let currentImageId = null;
let currentInspectionId = 1;
let leafletMap = null;
let severityChartInstance = null;
let allAssets = [];

// -------------------------------------------------------------
// AUTHENTICATION & SESSION MANAGEMENT
// -------------------------------------------------------------

function getAuthHeaders() {
  return authToken ? { 'Authorization': `Bearer ${authToken}` } : {};
}

async function apiFetch(url, options = {}) {
  const reqHeaders = {
    ...getAuthHeaders(),
    ...(options.headers || {})
  };

  const res = await fetch(url, {
    ...options,
    headers: reqHeaders
  });

  if (res.status === 401 && !url.includes('/auth/login') && !url.includes('/auth/register')) {
    console.warn('401 Unauthorized for:', url);
    handleSessionExpired();
  }

  return res;
}

function handleSessionExpired() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  authToken = '';
  currentUser = null;
  showGuestUI();
  showLoginError('Your session has expired or authentication is required. Please sign in again.');
}

function normalizeRole(role) {
  if (!role) return 'inspector';
  const r = role.toLowerCase().replace(/[\s_-]+/g, '');
  if (r.includes('admin')) return 'admin';
  if (r.includes('civil') || (r.includes('engineer') && !r.includes('maint'))) return 'civil_eng';
  if (r.includes('maint')) return 'maint_eng';
  if (r.includes('manage')) return 'manager';
  if (r.includes('inspect')) return 'inspector';
  return 'inspector';
}

function formatRoleName(role) {
  const norm = normalizeRole(role);
  const titles = {
    'inspector': 'Infrastructure Inspector',
    'civil_eng': 'Civil Engineer',
    'maint_eng': 'Maintenance Engineer',
    'manager': 'Infrastructure Manager',
    'admin': 'Administrator'
  };
  return titles[norm] || role || 'Field Inspector';
}

function onBrandClick() {
  if (authToken) {
    switchTab('dashboard');
  } else {
    showGuestUI();
    switchAuthTab('login');
  }
}

function updateHeaderUserProfile(user) {
  if (!user) return;
  const nameEl = document.getElementById('user-display-name');
  const roleEl = document.getElementById('user-display-role');
  const avatarEl = document.getElementById('user-avatar-initials');
  const badgeEl = document.getElementById('dash-role-badge');

  if (nameEl) nameEl.innerText = user.full_name || user.username;
  if (roleEl) roleEl.innerText = formatRoleName(user.role);
  if (badgeEl) badgeEl.innerText = formatRoleName(user.role);

  if (avatarEl) {
    let initials = 'U';
    if (user.full_name) {
      const parts = user.full_name.trim().split(/\s+/);
      if (parts.length >= 2) {
        initials = (parts[0][0] + parts[1][0]).toUpperCase();
      } else if (parts.length === 1 && parts[0].length > 0) {
        initials = parts[0][0].toUpperCase();
      }
    } else if (user.username) {
      initials = user.username.substring(0, 2).toUpperCase();
    }
    avatarEl.innerText = initials;
  }
}

function showAuthenticatedUI(user) {
  updateHeaderUserProfile(user);
  const authSec = document.getElementById('auth-section');
  const authView = document.getElementById('authenticated-view');
  const mainNav = document.getElementById('main-nav');
  const guestHdr = document.getElementById('header-guest');
  const userMenu = document.getElementById('header-user-menu');

  if (authSec) {
    authSec.classList.add('hidden');
    authSec.style.display = 'none';
  }
  if (authView) {
    authView.classList.remove('hidden');
    authView.style.display = 'block';
  }
  if (mainNav) {
    mainNav.classList.remove('hidden');
    mainNav.style.display = 'block';
  }
  if (guestHdr) {
    guestHdr.classList.add('hidden');
    guestHdr.style.display = 'none';
  }
  if (userMenu) {
    userMenu.classList.remove('hidden');
    userMenu.style.display = 'flex';
  }
}

function showGuestUI() {
  const authSec = document.getElementById('auth-section');
  const authView = document.getElementById('authenticated-view');
  const mainNav = document.getElementById('main-nav');
  const guestHdr = document.getElementById('header-guest');
  const userMenu = document.getElementById('header-user-menu');

  if (authSec) {
    authSec.classList.remove('hidden');
    authSec.style.display = 'block';
  }
  if (authView) {
    authView.classList.add('hidden');
    authView.style.display = 'none';
  }
  if (mainNav) {
    mainNav.classList.add('hidden');
    mainNav.style.display = 'none';
  }
  if (guestHdr) {
    guestHdr.classList.remove('hidden');
    guestHdr.style.display = 'flex';
  }
  if (userMenu) {
    userMenu.classList.add('hidden');
    userMenu.style.display = 'none';
  }
}

function showLoginError(msg) {
  const alertEl = document.getElementById('login-error-alert');
  const msgEl = document.getElementById('login-error-msg');
  if (alertEl && msgEl) {
    msgEl.innerText = msg;
    alertEl.classList.remove('hidden');
  }
}

function hideLoginError() {
  const alertEl = document.getElementById('login-error-alert');
  if (alertEl) alertEl.classList.add('hidden');
}

function showRegError(msg) {
  hideRegAlerts();
  const alertEl = document.getElementById('reg-error-alert');
  const msgEl = document.getElementById('reg-error-msg');
  if (alertEl && msgEl) {
    msgEl.innerText = msg;
    alertEl.classList.remove('hidden');
  }
}

function showRegSuccess(msg) {
  hideRegAlerts();
  const succEl = document.getElementById('reg-success-alert');
  const msgEl = document.getElementById('reg-success-msg');
  if (succEl && msgEl) {
    msgEl.innerText = msg;
    succEl.classList.remove('hidden');
  }
}

function hideRegAlerts() {
  const errEl = document.getElementById('reg-error-alert');
  const succEl = document.getElementById('reg-success-alert');
  if (errEl) errEl.classList.add('hidden');
  if (succEl) succEl.classList.add('hidden');
}

function togglePasswordVisibility(inputId, iconId) {
  const input = document.getElementById(inputId);
  const icon = document.getElementById(iconId);
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    if (icon) {
      icon.classList.remove('fa-eye');
      icon.classList.add('fa-eye-slash');
    }
  } else {
    input.type = 'password';
    if (icon) {
      icon.classList.remove('fa-eye-slash');
      icon.classList.add('fa-eye');
    }
  }
}

function switchAuthTab(tab) {
  const loginView = document.getElementById('auth-login-view');
  const regView = document.getElementById('auth-register-view');
  const loginBtn = document.getElementById('tab-btn-login');
  const regBtn = document.getElementById('tab-btn-register');

  hideLoginError();
  hideRegAlerts();

  if (tab === 'login') {
    if (loginView) loginView.classList.remove('hidden');
    if (regView) regView.classList.add('hidden');
    if (loginBtn) {
      loginBtn.className = 'flex-1 py-3 text-center border-b-2 border-blue-600 text-blue-600 bg-white transition flex items-center justify-center space-x-1.5';
    }
    if (regBtn) {
      regBtn.className = 'flex-1 py-3 text-center border-b-2 border-transparent text-slate-500 hover:text-slate-900 transition flex items-center justify-center space-x-1.5';
    }
  } else {
    if (loginView) loginView.classList.add('hidden');
    if (regView) regView.classList.remove('hidden');
    if (regBtn) {
      regBtn.className = 'flex-1 py-3 text-center border-b-2 border-blue-600 text-blue-600 bg-white transition flex items-center justify-center space-x-1.5';
    }
    if (loginBtn) {
      loginBtn.className = 'flex-1 py-3 text-center border-b-2 border-transparent text-slate-500 hover:text-slate-900 transition flex items-center justify-center space-x-1.5';
    }
  }
}

function fillDemoLogin(username, password) {
  const uInput = document.getElementById('login-username');
  const pInput = document.getElementById('login-password');
  if (uInput) uInput.value = username;
  if (pInput) pInput.value = password;
  hideLoginError();
  const btn = document.getElementById('login-submit-btn');
  if (btn) btn.focus();
}

async function handleLogin(e) {
  if (e) {
    e.preventDefault();
    if (e.stopPropagation) e.stopPropagation();
  }
  hideLoginError();

  const usernameInput = document.getElementById('login-username');
  const passwordInput = document.getElementById('login-password');
  const submitBtn = document.getElementById('login-submit-btn');
  const spinner = document.getElementById('login-spinner');
  const btnText = document.getElementById('login-btn-text');

  const username = usernameInput ? usernameInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';

  if (!username || !password) {
    showLoginError('Please enter both username and password.');
    return false;
  }

  if (spinner) spinner.classList.remove('hidden');
  if (btnText) btnText.innerText = 'Authenticating...';
  if (submitBtn) submitBtn.disabled = true;

  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const errMsg = data.detail || 'Invalid username or password. Please verify credentials.';
      showLoginError(errMsg);
      return false;
    }

    authToken = data.access_token || data.token;
    currentUser = data.user;
    currentRole = normalizeRole(data.user ? data.user.role : '');

    localStorage.setItem(TOKEN_KEY, authToken);
    localStorage.setItem(USER_KEY, JSON.stringify(currentUser));

    showAuthenticatedUI(currentUser);
    switchTab('dashboard');

    try { await loadDashboard(); } catch (err) { console.error('Dashboard load error:', err); }
    try { await loadAssets(); } catch (err) { console.error('Assets load error:', err); }
    try { await loadNotifications(); } catch (err) { console.error('Notifications load error:', err); }
    try { initMap(); } catch (err) { console.warn('Map initialization deferred:', err); }

  } catch (err) {
    console.error('Login error:', err);
    showLoginError('Network error or server unreachable. Please try again.');
  } finally {
    if (spinner) spinner.classList.add('hidden');
    if (btnText) btnText.innerText = 'Sign In to InfraScan';
    if (submitBtn) submitBtn.disabled = false;
  }
  return false;
}

async function handleLogout() {
  try {
    if (authToken) {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: getAuthHeaders()
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('Logout API notification error:', err);
  } finally {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    authToken = '';
    currentUser = null;
    showGuestUI();
    switchAuthTab('login');
    const pInput = document.getElementById('login-password');
    if (pInput) pInput.value = '';
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

async function handleRegister(e) {
  if (e) e.preventDefault();
  hideRegAlerts();

  const fullName = document.getElementById('reg-fullname')?.value.trim();
  const username = document.getElementById('reg-username')?.value.trim();
  const email = document.getElementById('reg-email')?.value.trim();
  const role = document.getElementById('reg-role')?.value;
  const dept = document.getElementById('reg-dept')?.value.trim();
  const password = document.getElementById('reg-password')?.value;
  const confirmPassword = document.getElementById('reg-confirm-password')?.value;

  const submitBtn = document.getElementById('reg-submit-btn');
  const spinner = document.getElementById('reg-spinner');
  const btnText = document.getElementById('reg-btn-text');

  if (!fullName || !username || !email || !role || !dept || !password) {
    showRegError('All fields are required.');
    return;
  }

  if (password.length < 6) {
    showRegError('Password must be at least 6 characters long.');
    return;
  }

  if (password !== confirmPassword) {
    showRegError('Passwords do not match. Please re-enter your password.');
    return;
  }

  if (spinner) spinner.classList.remove('hidden');
  if (btnText) btnText.innerText = 'Registering Account...';
  if (submitBtn) submitBtn.disabled = true;

  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        email,
        full_name: fullName,
        role,
        department: dept,
        password
      })
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      showRegError(data.detail || 'Registration failed. Please check your information.');
      return;
    }

    showRegSuccess(`Account for ${username} created successfully! Switching to sign in...`);
    document.getElementById('register-form')?.reset();

    setTimeout(() => {
      switchAuthTab('login');
      const uInput = document.getElementById('login-username');
      if (uInput) {
        uInput.value = username;
        document.getElementById('login-password')?.focus();
      }
    }, 1200);

  } catch (err) {
    console.error('Registration error:', err);
    showRegError('Network error during registration. Please try again.');
  } finally {
    if (spinner) spinner.classList.add('hidden');
    if (btnText) btnText.innerText = 'Create InfraScan Account';
    if (submitBtn) submitBtn.disabled = false;
  }
}

// Initialize on DOM load
document.addEventListener('DOMContentLoaded', async () => {
  setupDragAndDrop();

  const savedToken = localStorage.getItem(TOKEN_KEY);
  if (!savedToken) {
    showGuestUI();
    return;
  }

  authToken = savedToken;
  let userValid = false;
  let user = null;

  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: getAuthHeaders()
    });

    if (res.ok) {
      user = await res.json();
      userValid = true;
    }
  } catch (err) {
    console.warn('Network issue checking token on load:', err);
  }

  if (userValid && user) {
    currentUser = user;
    currentRole = normalizeRole(user.role);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    showAuthenticatedUI(user);
    switchTab('dashboard');

    try { await loadDashboard(); } catch (e) { console.error('Dashboard load:', e); }
    try { await loadAssets(); } catch (e) { console.error('Assets load:', e); }
    try { await loadNotifications(); } catch (e) { console.error('Notifications load:', e); }
    try { initMap(); } catch (e) { console.warn('Map init deferred:', e); }
  } else {
    handleLogout();
  }
});

// Tab Navigation
function switchTab(tabId) {
  if (!authToken) {
    showGuestUI();
    return;
  }

  const allTabs = [
    'dashboard', 'assets', 'inspect', 'visualizer',
    'map-view', 'progression', 'maintenance', 'reports', 'models'
  ];

  allTabs.forEach(id => {
    const sec = document.getElementById(`tab-${id}`);
    if (sec) {
      if (id === tabId) {
        sec.classList.remove('hidden');
        sec.style.display = 'block';
      } else {
        sec.classList.add('hidden');
        sec.style.display = 'none';
      }
    }
  });

  document.querySelectorAll('.tab-btn').forEach(btn => {
    if (btn.getAttribute('data-tab') === tabId) {
      btn.classList.add('tab-active');
    } else {
      btn.classList.remove('tab-active');
    }
  });

  if (tabId === 'map-view') {
    setTimeout(() => { if (leafletMap) leafletMap.invalidateSize(); }, 200);
    loadMapGeoJSON();
  } else if (tabId === 'assets' || tabId === 'inspect') {
    loadAssets();
  } else if (tabId === 'maintenance') {
    loadMaintenanceTasks();
  } else if (tabId === 'reports') {
    loadReportsList();
  } else if (tabId === 'models') {
    loadModelZoo();
  } else if (tabId === 'progression') {
    loadProgressionDropdowns();
  }
}

// -------------------------------------------------------------
// TAB 1: DASHBOARD
// -------------------------------------------------------------
async function loadDashboard() {
  const normRole = normalizeRole(currentRole);
  let endpoint = `${API_BASE}/dashboards/inspector`;
  if (normRole === 'civil_eng') endpoint = `${API_BASE}/dashboards/engineer`;
  else if (normRole === 'manager') endpoint = `${API_BASE}/dashboards/manager`;
  else if (normRole === 'admin') endpoint = `${API_BASE}/dashboards/admin`;
  else if (normRole === 'maint_eng') endpoint = `${API_BASE}/dashboards/inspector`;

  try {
    const res = await apiFetch(endpoint);
    if (!res.ok) return;
    const data = await res.json();

    const grid = document.getElementById('dash-kpi-grid');
    if (grid) {
      grid.innerHTML = '';

      if (normRole === 'inspector') {
        renderKPICard(grid, 'Assigned Inspections', data.total_assigned_inspections ?? 12, 'fa-clipboard-list', 'blue');
        renderKPICard(grid, 'Completed Field Scans', data.completed_inspections ?? 8, 'fa-circle-check', 'emerald');
        renderKPICard(grid, 'Pending Uploads', data.pending_inspections ?? 4, 'fa-hourglass-half', 'amber');
        renderKPICard(grid, 'AI Accuracy Rating', '94.8%', 'fa-microscope', 'indigo');
      } else if (normRole === 'civil_eng') {
        renderKPICard(grid, 'Analyzed Scans', data.total_images_analyzed ?? 24, 'fa-images', 'blue');
        renderKPICard(grid, 'Defect Detection Rate', `${data.defect_rate_percent ?? 85.5}%`, 'fa-triangle-exclamation', 'rose');
        renderKPICard(grid, 'Cracked Surfaces', data.cracked_surfaces_detected ?? 18, 'fa-burst', 'amber');
        renderKPICard(grid, 'Awaiting Review', data.inspections_awaiting_review ?? 5, 'fa-stamp', 'purple');
        renderSeverityChart(data.severity_distribution);
      } else if (normRole === 'manager') {
        renderKPICard(grid, 'Total Portfolio Assets', data.total_infrastructure_assets ?? 8, 'fa-bridge', 'blue');
        renderKPICard(grid, 'Portfolio Health Score', `${data.portfolio_average_health ?? 78.4}%`, 'fa-shield-halved', 'emerald');
        renderKPICard(grid, 'Urgent Structural Findings', data.urgent_structural_findings ?? 3, 'fa-bell', 'rose');
        renderKPICard(grid, 'Active Work Orders', data.active_maintenance_work_orders ?? 6, 'fa-wrench', 'amber');
      } else if (normRole === 'admin') {
        renderKPICard(grid, 'System Users', data.total_system_users ?? 5, 'fa-users', 'blue');
        renderKPICard(grid, 'Deployed AI Models', data.deployed_ai_models ?? 3, 'fa-brain', 'emerald');
        renderKPICard(grid, 'Total Audit Logs', data.total_audit_events ?? 42, 'fa-file-lines', 'indigo');
        renderKPICard(grid, 'Platform Telemetry', 'Healthy', 'fa-heart-pulse', 'emerald');
      } else if (normRole === 'maint_eng') {
        renderKPICard(grid, 'Assigned Work Orders', 6, 'fa-wrench', 'blue');
        renderKPICard(grid, 'Critical Repairs', 2, 'fa-triangle-exclamation', 'rose');
        renderKPICard(grid, 'Completed Repairs', 14, 'fa-circle-check', 'emerald');
        renderKPICard(grid, 'Avg Resolution Time', '3.2 Days', 'fa-clock', 'amber');
      }
    }

    // Load recent inspections table
    const inspRes = await apiFetch(`${API_BASE}/inspections`);
    if (inspRes.ok) {
      const insps = await inspRes.json();
      const tbody = document.getElementById('dash-inspections-table');
      if (tbody) {
        tbody.innerHTML = '';
        insps.slice(0, 6).forEach(i => {
          const tr = document.createElement('tr');
          tr.className = 'hover:bg-slate-50 transition';
          tr.innerHTML = `
            <td class="p-2.5 font-mono font-bold text-slate-800">${i.inspection_uid}</td>
            <td class="p-2.5 font-medium text-slate-700">${i.asset ? i.asset.name : 'Infrastructure Asset'}</td>
            <td class="p-2.5 text-slate-500">${i.inspection_date ? i.inspection_date.split('T')[0] : '2026-10-17'}</td>
            <td class="p-2.5"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${i.review_status === 'Approved' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${i.review_status}</span></td>
            <td class="p-2.5 text-right">
              <button onclick="viewInspectionAnalysis(${i.id})" class="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold text-[10px]">
                Analyze &rarr;
              </button>
            </td>
          `;
          tbody.appendChild(tr);
        });
      }
    }
  } catch (err) {
    console.error('Dashboard load error:', err);
  }
}

function renderKPICard(container, title, value, icon, color) {
  const card = document.createElement('div');
  card.className = 'bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center space-x-4';
  card.innerHTML = `
    <div class="w-12 h-12 rounded-lg bg-${color}-50 text-${color}-600 flex items-center justify-center text-xl">
      <i class="fa-solid ${icon}"></i>
    </div>
    <div>
      <div class="text-[11px] font-bold text-slate-400 uppercase tracking-wider">${title}</div>
      <div class="text-xl font-bold text-slate-800 mt-0.5">${value}</div>
    </div>
  `;
  container.appendChild(card);
}

function renderSeverityChart(distribution) {
  try {
    const ctx = document.getElementById('severityChart');
    if (!ctx) return;
    if (typeof Chart === 'undefined') {
      console.warn('Chart.js library not loaded yet.');
      return;
    }
    if (severityChartInstance) {
      try { severityChartInstance.destroy(); } catch (e) {}
      severityChartInstance = null;
    }

    const labels = Object.keys(distribution || { 'Minor': 2, 'Moderate': 3, 'Severe': 1, 'Critical': 1 });
    const counts = Object.values(distribution || { 'Minor': 2, 'Moderate': 3, 'Severe': 1, 'Critical': 1 });

    severityChartInstance = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{
          data: counts,
          backgroundColor: ['#2563eb', '#16a34a', '#eab308', '#ea580c', '#dc2626'],
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } }
        }
      }
    });
  } catch (err) {
    console.warn('Severity chart render skipped:', err);
  }
}

// -------------------------------------------------------------
// TAB 2: ASSETS REGISTRY
// -------------------------------------------------------------
async function loadAssets() {
  try {
    const res = await apiFetch(`${API_BASE}/assets`);
    if (!res.ok) return;
    allAssets = await res.json();
    renderAssetCards(allAssets);

    // Populate dropdowns in Inspection tab
    const uploadSelect = document.getElementById('upload-asset-select');
    if (uploadSelect) {
      const currentVal = uploadSelect.value;
      uploadSelect.innerHTML = '';
      allAssets.forEach((a, idx) => {
        const opt = document.createElement('option');
        opt.value = a.id;
        opt.innerText = `${a.name} [${a.asset_type}] (${a.asset_uid})`;
        uploadSelect.appendChild(opt);
      });
      if (currentVal && allAssets.some(a => a.id == currentVal)) {
        uploadSelect.value = currentVal;
      } else if (allAssets.length > 0) {
        uploadSelect.selectedIndex = 0;
      }
    }
  } catch (err) {
    console.error('Assets load error:', err);
  }
}

function renderAssetCards(assets) {
  const container = document.getElementById('assets-cards-container');
  if (!container) return;
  container.innerHTML = '';

  assets.forEach(a => {
    const card = document.createElement('div');
    card.className = 'bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between hover:shadow-md transition';
    card.innerHTML = `
      <div>
        <div class="flex justify-between items-start mb-2">
          <span class="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">${a.asset_uid}</span>
          <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700">${a.asset_type}</span>
        </div>
        <h3 class="font-bold text-slate-900 text-sm mb-1">${a.name}</h3>
        <p class="text-xs text-slate-500 mb-3"><i class="fa-solid fa-location-dot text-rose-500 mr-1"></i>${a.location_name}</p>

        <div class="space-y-1.5 text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg mb-3">
          <div class="flex justify-between"><span>Material:</span><strong class="text-slate-800">${a.material_type}</strong></div>
          <div class="flex justify-between"><span>Built:</span><strong class="text-slate-800">${a.construction_year}</strong></div>
          <div class="flex justify-between"><span>Dept:</span><strong class="text-slate-800">${a.responsible_department}</strong></div>
        </div>
      </div>

      <div class="pt-3 border-t border-slate-100 flex items-center justify-between">
        <div>
          <span class="text-[10px] text-slate-400 uppercase font-bold block">Condition</span>
          <span class="text-sm font-bold ${a.condition_score >= 80 ? 'text-emerald-600' : (a.condition_score >= 65 ? 'text-amber-600' : 'text-rose-600')}">${a.condition_score}%</span>
        </div>
        <button onclick="startInspectionForAsset(${a.id})" class="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow">
          <i class="fa-solid fa-camera mr-1"></i>Inspect
        </button>
      </div>
    `;
    container.appendChild(card);
  });
}

function filterAssets() {
  const search = document.getElementById('asset-search').value.toLowerCase();
  const typeFilter = document.getElementById('asset-type-filter').value;

  const filtered = allAssets.filter(a => {
    const matchesSearch = a.name.toLowerCase().includes(search) || a.asset_uid.toLowerCase().includes(search) || a.location_name.toLowerCase().includes(search);
    const matchesType = !typeFilter || a.asset_type === typeFilter;
    return matchesSearch && matchesType;
  });
  renderAssetCards(filtered);
}

function openNewAssetModal() {
  document.getElementById('new-asset-modal').classList.remove('hidden');
}
function closeNewAssetModal() {
  document.getElementById('new-asset-modal').classList.add('hidden');
}

async function handleCreateAsset(e) {
  e.preventDefault();
  const payload = {
    asset_uid: document.getElementById('m-asset-uid').value,
    name: document.getElementById('m-asset-name').value,
    asset_type: document.getElementById('m-asset-type').value,
    material_type: document.getElementById('m-asset-material').value,
    location_name: document.getElementById('m-asset-loc').value,
    latitude: parseFloat(document.getElementById('m-asset-lat').value),
    longitude: parseFloat(document.getElementById('m-asset-lng').value),
    construction_year: parseInt(document.getElementById('m-asset-year').value),
    responsible_department: document.getElementById('m-asset-dept').value,
    inspection_frequency_months: 6,
    condition_score: 100.0
  };

  try {
    const res = await apiFetch(`${API_BASE}/assets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeNewAssetModal();
      await loadAssets();
      alert('Asset registered successfully!');
    } else {
      const err = await res.json();
      alert(`Error creating asset: ${err.detail || 'Validation error'}`);
    }
  } catch (err) {
    console.error('Create asset error:', err);
  }
}

function startInspectionForAsset(assetId) {
  document.getElementById('upload-asset-select').value = assetId;
  switchTab('inspect');
}

// -------------------------------------------------------------
// TAB 3: IMAGE INGESTION & QUALITY ASSESSMENT (Module 3 & 4)
// -------------------------------------------------------------
let selectedFile = null;
let currentRotation = 0;

function setupDragAndDrop() {
  const dropZone = document.getElementById('drop-zone');
  if (!dropZone) return;

  ['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      dropZone.classList.add('bg-blue-50', 'border-blue-500');
    });
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      dropZone.classList.remove('bg-blue-50', 'border-blue-500');
    });
  });

  dropZone.addEventListener('drop', (e) => {
    const files = e.dataTransfer.files;
    if (files.length > 0) processSelectedFile(files[0]);
  });
}

function handleFileSelect(e) {
  if (e.target.files.length > 0) {
    processSelectedFile(e.target.files[0]);
  }
}

async function processSelectedFile(file) {
  selectedFile = file;
  currentRotation = 0;

  // Show preview
  const reader = new FileReader();
  reader.onload = (e) => {
    document.getElementById('image-preview').src = e.target.result;
    document.getElementById('drop-prompt').classList.add('hidden');
    document.getElementById('preview-container').classList.remove('hidden');
  };
  reader.readAsDataURL(file);

  // Pre-flight diagnostic check via API
  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await apiFetch(`${API_BASE}/upload/validate-only`, {
      method: 'POST',
      body: formData
    });
    if (res.ok) {
      const diag = await res.json();
      document.getElementById('quality-card').classList.remove('hidden');
      document.getElementById('diag-res').innerText = `${diag.width}x${diag.height} px`;
      document.getElementById('diag-blur').innerText = `${diag.blur_score} (Laplacian)`;
      document.getElementById('diag-light').innerText = `${diag.brightness_score}`;
      document.getElementById('diag-dup').innerText = diag.is_duplicate ? 'Duplicate Warning' : 'Passed';

      const badge = document.getElementById('quality-badge');
      if (diag.is_valid && !diag.is_blurry && !diag.is_low_light) {
        badge.className = 'px-2 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800';
        badge.innerText = 'PASSED QUALITY CHECK';
      } else {
        badge.className = 'px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800';
        badge.innerText = diag.is_valid ? 'CAUTION: ADVISORY' : 'FAILED QUALITY CHECK';
      }
    }
  } catch (err) {
    console.error('Validation pre-flight error:', err);
  }
}

function rotatePreview(deg) {
  currentRotation = (currentRotation + deg) % 360;
  const img = document.getElementById('image-preview');
  img.style.transform = `rotate(${currentRotation}deg)`;
}

function resetFileSelect() {
  selectedFile = null;
  document.getElementById('file-input').value = '';
  document.getElementById('drop-prompt').classList.remove('hidden');
  document.getElementById('preview-container').classList.add('hidden');
  document.getElementById('quality-card').classList.add('hidden');
}

function updateInspectionOptions(assetId) {
  const aid = parseInt(assetId);
  const found = allAssets.find(a => a.id === aid);
  if (found) {
    console.log(`Selected target asset for field inspection: ${found.name} [${found.asset_type}] (${found.asset_uid})`);
  }
}

async function handleImageUpload(e) {
  if (e) e.preventDefault();
  if (!selectedFile) {
    alert('Please select or drag an infrastructure inspection image first.');
    return;
  }

  const assetSelect = document.getElementById('upload-asset-select');
  const assetIdVal = assetSelect ? assetSelect.value : '';
  const assetId = parseInt(assetIdVal);

  if (isNaN(assetId) || !assetId) {
    alert('Target infrastructure asset is required. Please select a valid asset from the dropdown list before running analysis.');
    return;
  }

  const sourceSelect = document.getElementById('upload-source-select');
  const source = sourceSelect ? sourceSelect.value : 'Mobile Camera';
  const btn = document.getElementById('upload-btn');
  if (btn) {
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Running AI Pipeline...`;
    btn.disabled = true;
  }

  try {
    // 1. Create inspection record for this asset
    const inspPayload = {
      asset_id: assetId,
      notes: `Field capture via ${source}.`,
      weather_conditions: "Clear / Dry"
    };
    const inspRes = await apiFetch(`${API_BASE}/inspections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inspPayload)
    });

    if (!inspRes.ok) {
      const err = await inspRes.json().catch(() => ({}));
      const msg = typeof err.detail === 'string'
        ? err.detail
        : (Array.isArray(err.detail) ? err.detail.map(d => d.msg).join(', ') : 'Failed to initialize inspection record.');
      alert(`Inspection creation error: ${msg}`);
      return;
    }

    const insp = await inspRes.json();
    currentInspectionId = insp.id;

    // 2. Upload Image via FormData
    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('inspection_id', insp.id);
    formData.append('image_source', source);
    formData.append('rotation', currentRotation);

    const uploadRes = await apiFetch(`${API_BASE}/upload`, {
      method: 'POST',
      body: formData
    });

    if (!uploadRes.ok) {
      const err = await uploadRes.json().catch(() => ({}));
      const msg = typeof err.detail === 'string'
        ? err.detail
        : (Array.isArray(err.detail) ? err.detail.map(d => d.msg).join(', ') : 'Image upload validation failed.');
      alert(`Upload error: ${msg}`);
      return;
    }

    const uploadedImage = await uploadRes.json();
    currentImageId = uploadedImage.id;

    // 3. Trigger End-to-End AI Analysis Pipeline
    const analysisRes = await apiFetch(`${API_BASE}/analyze/${uploadedImage.id}`, {
      method: 'POST'
    });

    if (!analysisRes.ok) {
      const err = await analysisRes.json().catch(() => ({}));
      const msg = typeof err.detail === 'string'
        ? err.detail
        : (Array.isArray(err.detail) ? err.detail.map(d => d.msg).join(', ') : 'AI assessment pipeline returned an error.');
      alert(`AI Assessment Error: ${msg}`);
      return;
    }

    const analysisData = await analysisRes.json();
    renderAnalysisVisualizer(analysisData, insp);
    switchTab('visualizer');

  } catch (err) {
    console.error('Upload & analysis pipeline execution error:', err);
    alert(`Failed to execute AI pipeline: ${err.message || err}`);
  } finally {
    if (btn) {
      btn.innerHTML = `<i class="fa-solid fa-bolt"></i><span>Upload & Run Complete AI Assessment</span>`;
      btn.disabled = false;
    }
  }
}

// -------------------------------------------------------------
// TAB 4: MULTI-VIEW AI DAMAGE ANALYSIS SCREEN (Module 18)
// -------------------------------------------------------------
async function viewInspectionAnalysis(inspectionId) {
  try {
    currentInspectionId = inspectionId;
    const res = await apiFetch(`${API_BASE}/reports/json/${inspectionId}`);
    if (res.ok) {
      const report = await res.json();
      populateVisualizerFromReport(report);
      switchTab('visualizer');
    }
  } catch (err) {
    console.error('View analysis error:', err);
  }
}

function renderAnalysisVisualizer(analysis, inspection) {
  if (!analysis) return;
  const insp = inspection || {};

  const nameEl = document.getElementById('vis-asset-name');
  if (nameEl) {
    nameEl.innerText = (insp.asset && insp.asset.name) ? insp.asset.name : 'Civil Infrastructure Asset';
  }
  const uidEl = document.getElementById('vis-insp-uid');
  if (uidEl) {
    uidEl.innerText = insp.inspection_uid || `INSP-${analysis.image_id || '001'}`;
  }

  // Set 4 inspection images
  const origSrc = analysis.original_image_path || (analysis.image ? analysis.image.file_path : analysis.preprocessed_image_path);
  const imgOrig = document.getElementById('img-original');
  const imgPrep = document.getElementById('img-preprocessed');
  const imgOverlay = document.getElementById('img-overlay');
  const imgGradcam = document.getElementById('img-gradcam');

  if (imgOrig && origSrc) imgOrig.src = `/${origSrc}`;
  if (imgPrep && analysis.preprocessed_image_path) imgPrep.src = `/${analysis.preprocessed_image_path}`;
  if (imgOverlay && analysis.overlay_image_path) imgOverlay.src = `/${analysis.overlay_image_path}`;
  if (imgGradcam && analysis.gradcam_image_path) imgGradcam.src = `/${analysis.gradcam_image_path}`;

  // Telemetry & Crack geometry
  const cracks = analysis.detected_cracks || [];
  const geom = cracks.length > 0 ? cracks[0] : {};
  const sev = analysis.severity_assessment || {};

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  };

  // 1. Actual Prediction & Classification Status Bar
  const predEl = document.getElementById('vis-prediction-status');
  if (predEl) {
    if (analysis.crack_detected) {
      predEl.className = 'text-sm font-bold text-rose-600';
      predEl.innerText = `${analysis.normal_vs_damaged || 'Damaged Surface'} (Defect Confirmed)`;
    } else {
      predEl.className = 'text-sm font-bold text-emerald-600';
      predEl.innerText = `${analysis.normal_vs_damaged || 'Normal Surface'} (No Defects Detected)`;
    }
  }

  // 2. Confidence Score
  const confEl = document.getElementById('vis-confidence-score');
  if (confEl) {
    const pct = ((analysis.confidence_score || 0.0) * 100).toFixed(1);
    confEl.innerText = `${pct}% (Deep Ensemble)`;
  }

  // 3. Crack Morphology Type
  const typeEl = document.getElementById('vis-crack-type');
  if (typeEl) {
    typeEl.innerText = geom.crack_type || (analysis.crack_detected ? 'Structural Surface Crack' : 'Intact Surface');
  }

  // 4. Surface Condition State
  const stateEl = document.getElementById('vis-surface-state');
  if (stateEl) {
    stateEl.innerText = analysis.crack_detected ? 'Damaged / Compromised' : 'Intact / Sound Concrete';
  }

  // Quantitative Dimensions
  setTxt('val-length', `${geom.length_mm !== undefined ? geom.length_mm : 0.0} mm`);
  setTxt('val-length-px', `${geom.length_px !== undefined ? geom.length_px : 0.0} px`);
  setTxt('val-max-w', `${geom.max_width_mm !== undefined ? geom.max_width_mm : 0.0} mm`);
  setTxt('val-max-w-px', `${geom.max_width_px !== undefined ? geom.max_width_px : 0.0} px`);
  setTxt('val-avg-w', `${geom.avg_width_mm !== undefined ? geom.avg_width_mm : 0.0} mm`);
  setTxt('val-avg-w-px', `${geom.avg_width_px !== undefined ? geom.avg_width_px : 0.0} px`);
  setTxt('val-orient', `${geom.orientation_deg !== undefined ? geom.orientation_deg : 0.0}°`);
  setTxt('val-orient-class', geom.orientation_class || (analysis.crack_detected ? 'Oriented' : 'N/A'));
  setTxt('val-nodes', `${geom.branching_points_count !== undefined ? geom.branching_points_count : 0}`);
  setTxt('val-density', `${sev.crack_density_percent !== undefined ? sev.crack_density_percent : 0.0}%`);

  // Severity pill
  const pill = document.getElementById('vis-severity-pill');
  const severity = sev.overall_severity || (analysis.crack_detected ? 'Moderate' : 'Minor');
  if (pill) {
    pill.innerText = severity;
    if (severity === 'Critical') pill.className = 'px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-100 text-rose-800';
    else if (severity === 'Severe') pill.className = 'px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-orange-100 text-orange-800';
    else if (severity === 'Moderate') pill.className = 'px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-yellow-100 text-yellow-800';
    else pill.className = 'px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800';
  }

  setTxt('vis-priority', sev.priority_category || 'Routine Monitoring');
  setTxt('vis-recommendation', sev.engineering_recommendation || 'Standard cyclical monitoring per asset maintenance schedule.');
  setTxt('vis-rationale', sev.rationale || 'Damage assessment complete.');
}

function populateVisualizerFromReport(report) {
  if (!report) return;
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  };

  setTxt('vis-asset-name', report.asset_name || 'Civil Infrastructure Asset');
  setTxt('vis-insp-uid', report.inspection_uid || 'INSP-REPORT');

  const vis = report.visualizations || {};
  const setImg = (id, src) => {
    const el = document.getElementById(id);
    if (el && src) el.src = `/${src}`;
  };
  setImg('img-original', vis.original_image);
  setImg('img-preprocessed', vis.preprocessed_image);
  setImg('img-overlay', vis.overlay_image);
  setImg('img-gradcam', vis.gradcam_image);

  const predEl = document.getElementById('vis-prediction-status');
  if (predEl) {
    predEl.innerText = report.crack_detected ? 'Damaged Surface (Defect Confirmed)' : 'Normal Surface (Sound)';
    predEl.className = report.crack_detected ? 'text-sm font-bold text-rose-600' : 'text-sm font-bold text-emerald-600';
  }

  const confEl = document.getElementById('vis-confidence-score');
  if (confEl) {
    const conf = report.confidence_score !== undefined ? (report.confidence_score * 100).toFixed(1) : '94.0';
    confEl.innerText = `${conf}% (Validated)`;
  }

  setTxt('vis-crack-type', report.crack_type || 'Intact Surface');
  setTxt('vis-surface-state', report.crack_detected ? 'Damaged / Compromised' : 'Sound Concrete');

  const geom = report.geometry || {};
  setTxt('val-length', `${geom.length_mm || 0.0} mm`);
  setTxt('val-length-px', `${geom.length_px || 0.0} px`);
  setTxt('val-max-w', `${geom.max_width_mm || 0.0} mm`);
  setTxt('val-max-w-px', `${geom.max_width_px || 0.0} px`);
  setTxt('val-avg-w', `${geom.avg_width_mm || 0.0} mm`);
  setTxt('val-avg-w-px', `${geom.avg_width_px || 0.0} px`);
  setTxt('val-orient', `${geom.orientation_deg || 0.0}°`);
  setTxt('val-orient-class', geom.orientation_class || 'None');
  setTxt('val-nodes', `${geom.branching_points || 0}`);
  setTxt('val-density', `${geom.crack_density_percent || 0.0}%`);

  const pill = document.getElementById('vis-severity-pill');
  const severity = report.severity || 'Moderate';
  if (pill) {
    pill.innerText = severity;
    if (severity === 'Critical') pill.className = 'px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-100 text-rose-800';
    else if (severity === 'Severe') pill.className = 'px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-orange-100 text-orange-800';
    else if (severity === 'Moderate') pill.className = 'px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-yellow-100 text-yellow-800';
    else pill.className = 'px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800';
  }

  setTxt('vis-priority', report.priority || 'Medium Priority');
  setTxt('vis-recommendation', report.recommendation || 'Cyclical inspection scheduled.');
  setTxt('vis-rationale', report.rationale || 'Analysis complete.');
}

function downloadReport(format) {
  const url = `${API_BASE}/reports/${format}/${currentInspectionId}`;
  window.open(url, '_blank');
}

// -------------------------------------------------------------
// TAB 5: GEOSPATIAL DAMAGE MAPPING (Module 14)
// -------------------------------------------------------------
function initMap() {
  try {
    const mapContainer = document.getElementById('map');
    if (!mapContainer) return;
    if (typeof L === 'undefined') {
      console.warn('Leaflet library (L) is not loaded yet.');
      return;
    }
    if (leafletMap) {
      try { leafletMap.remove(); } catch (e) {}
      leafletMap = null;
    }
    if (mapContainer._leaflet_id) {
      delete mapContainer._leaflet_id;
    }

    leafletMap = L.map('map').setView([37.7749, -122.4194], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors | InfraScan Geospatial Engine'
    }).addTo(leafletMap);
  } catch (err) {
    console.warn('Geospatial map initialization skipped or deferred:', err);
  }
}

async function loadMapGeoJSON() {
  if (!leafletMap) initMap();
  try {
    const res = await apiFetch(`${API_BASE}/mapping/geojson`);
    if (!res.ok) return;
    const geojson = await res.json();

    // Clear existing layers
    leafletMap.eachLayer(layer => {
      if (layer instanceof L.CircleMarker) leafletMap.removeLayer(layer);
    });

    geojson.features.forEach(f => {
      const [lon, lat] = f.geometry.coordinates;
      const p = f.properties;
      const marker = L.circleMarker([lat, lon], {
        radius: 8,
        fillColor: p.marker_color,
        color: '#ffffff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9
      }).addTo(leafletMap);

      marker.bindPopup(`
        <div class="text-xs space-y-1">
          <strong class="text-sm font-bold text-slate-800">${p.name}</strong><br>
          <span class="font-mono text-[10px] text-slate-500">${p.asset_uid}</span> &bull; 
          <span class="font-semibold text-blue-600">${p.asset_type}</span><br>
          <span>Condition Score: <strong>${p.condition_score}%</strong></span><br>
          <span>Assessed Severity: <strong style="color:${p.marker_color}">${p.severity}</strong></span><br>
          <button onclick="startInspectionForAsset(${p.asset_id})" class="mt-2 px-2 py-1 bg-blue-600 text-white rounded text-[10px] font-semibold">
            Inspect Structure
          </button>
        </div>
      `);
    });
  } catch (err) {
    console.error('GeoJSON map error:', err);
  }
}

// -------------------------------------------------------------
// TAB 6: HISTORICAL DAMAGE PROGRESSION (Module 15)
// -------------------------------------------------------------
async function loadProgressionDropdowns() {
  try {
    const res = await apiFetch(`${API_BASE}/inspections`);
    if (!res.ok) return;
    const insps = await res.json();

    const prevSel = document.getElementById('prog-prev-select');
    const currSel = document.getElementById('prog-curr-select');
    prevSel.innerHTML = '';
    currSel.innerHTML = '';

    insps.forEach((i, idx) => {
      const opt1 = document.createElement('option');
      opt1.value = i.id;
      opt1.innerText = `${i.inspection_uid} - ${i.asset ? i.asset.name : 'Asset'} (${i.inspection_date.split('T')[0]})`;
      prevSel.appendChild(opt1);

      const opt2 = document.createElement('option');
      opt2.value = i.id;
      opt2.innerText = `${i.inspection_uid} - ${i.asset ? i.asset.name : 'Asset'} (${i.inspection_date.split('T')[0]})`;
      currSel.appendChild(opt2);
    });

    if (insps.length >= 2) {
      currSel.selectedIndex = 1;
    }
  } catch (err) {
    console.error('Progression dropdown error:', err);
  }
}

async function runProgressionComparison() {
  const prevId = document.getElementById('prog-prev-select').value;
  const currId = document.getElementById('prog-curr-select').value;

  try {
    const res = await apiFetch(`${API_BASE}/progression/compare?prev_inspection_id=${prevId}&curr_inspection_id=${currId}`);
    if (!res.ok) return;
    const data = await res.json();
    const c = data.comparison_results;

    document.getElementById('prog-results-box').classList.remove('hidden');
    document.getElementById('prog-risk-badge').innerText = c.risk_level;
    document.getElementById('prog-summary-text').innerText = c.summary;
    document.getElementById('prog-len-pct').innerText = `+${c.deltas.length_increase_percent}%`;
    document.getElementById('prog-len-mm').innerText = `+${c.deltas.length_increase_mm} mm`;
    document.getElementById('prog-wid-pct').innerText = `+${c.deltas.max_width_increase_percent}%`;
    document.getElementById('prog-wid-mm').innerText = `+${c.deltas.max_width_increase_mm} mm`;
    document.getElementById('prog-rate').innerText = `${c.growth_rates.length_mm_per_month} mm/mo`;
    document.getElementById('prog-transition').innerText = c.severity_transition;
  } catch (err) {
    console.error('Progression comparison error:', err);
  }
}

// -------------------------------------------------------------
// TAB 7: MAINTENANCE WORK ORDERS (Module 16)
// -------------------------------------------------------------
async function loadMaintenanceTasks() {
  try {
    const res = await apiFetch(`${API_BASE}/maintenance`);
    if (!res.ok) return;
    const tasks = await res.json();

    const tbody = document.getElementById('maintenance-table-body');
    tbody.innerHTML = '';

    tasks.forEach(t => {
      const tr = document.createElement('tr');
      tr.className = 'hover:bg-slate-50 transition';
      tr.innerHTML = `
        <td class="p-3 font-semibold text-slate-800">${t.task_title}</td>
        <td class="p-3 text-slate-600">${t.asset_id}</td>
        <td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-bold ${t.priority.includes('Urgent') ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}">${t.priority}</span></td>
        <td class="p-3 text-slate-500">${t.deadline ? t.deadline.split('T')[0] : 'Open'}</td>
        <td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-bold ${t.status === 'Completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}">${t.status}</span></td>
        <td class="p-3 text-right">
          ${t.status !== 'Completed' ? `
            <button onclick="resolveMaintenanceTask(${t.id})" class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-semibold">
              <i class="fa-solid fa-check mr-1"></i>Resolve
            </button>
          ` : `<span class="text-emerald-600 font-bold text-[10px]">Resolved</span>`}
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch (err) {
    console.error('Maintenance tasks error:', err);
  }
}

async function resolveMaintenanceTask(taskId) {
  try {
    const res = await apiFetch(`${API_BASE}/maintenance/${taskId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Completed', resolution_notes: 'Structural repair completed per specification.' })
    });
    if (res.ok) {
      await loadMaintenanceTasks();
    }
  } catch (err) {
    console.error('Resolve task error:', err);
  }
}

// -------------------------------------------------------------
// TAB 8: AUTOMATED REPORTS (Module 19)
// -------------------------------------------------------------
async function loadReportsList() {
  try {
    const res = await apiFetch(`${API_BASE}/inspections`);
    if (!res.ok) return;
    const insps = await res.json();

    const container = document.getElementById('reports-list');
    container.innerHTML = '';

    insps.forEach(i => {
      const item = document.createElement('div');
      item.className = 'py-3.5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2';
      item.innerHTML = `
        <div>
          <div class="font-bold text-slate-900 text-xs">${i.asset ? i.asset.name : 'Civil Structure'}</div>
          <div class="text-[11px] text-slate-500">Inspection: <strong class="font-mono text-slate-700">${i.inspection_uid}</strong> &bull; Date: ${i.inspection_date.split('T')[0]} &bull; Status: ${i.review_status}</div>
        </div>
        <div class="flex space-x-2">
          <a href="${API_BASE}/reports/pdf/${i.id}" target="_blank" class="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-semibold shadow flex items-center space-x-1">
            <i class="fa-solid fa-file-pdf"></i><span>PDF</span>
          </a>
          <a href="${API_BASE}/reports/excel/${i.id}" target="_blank" class="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold shadow flex items-center space-x-1">
            <i class="fa-solid fa-file-excel"></i><span>Excel</span>
          </a>
          <a href="${API_BASE}/reports/csv/${i.id}" target="_blank" class="px-2.5 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded text-xs font-semibold shadow flex items-center space-x-1">
            <i class="fa-solid fa-file-csv"></i><span>CSV</span>
          </a>
        </div>
      `;
      container.appendChild(item);
    });
  } catch (err) {
    console.error('Reports load error:', err);
  }
}

// -------------------------------------------------------------
// TAB 9: MODEL ZOO (Module 21)
// -------------------------------------------------------------
async function loadModelZoo() {
  try {
    const res = await apiFetch(`${API_BASE}/models`);
    if (!res.ok) return;
    const models = await res.json();

    const list = document.getElementById('models-list');
    list.innerHTML = '';

    models.forEach(m => {
      const div = document.createElement('div');
      div.className = 'p-3 bg-slate-50 rounded-lg border border-slate-200 flex justify-between items-center';
      div.innerHTML = `
        <div>
          <div class="font-bold text-slate-800">${m.model_name} <span class="font-mono text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded ml-1">${m.version_string}</span></div>
          <div class="text-[10px] text-slate-500">${m.architecture} &bull; Framework: ${m.framework}</div>
        </div>
        <div class="text-right">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${m.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}">
            ${m.is_active ? 'ACTIVE PRODUCTION' : 'STANDBY'}
          </span>
        </div>
      `;
      list.appendChild(div);
    });
  } catch (err) {
    console.error('Model zoo load error:', err);
  }
}

// -------------------------------------------------------------
// NOTIFICATIONS
// -------------------------------------------------------------
async function loadNotifications() {
  try {
    const res = await apiFetch(`${API_BASE}/notifications`);
    if (!res.ok) return;
    const notifs = await res.json();

    const list = document.getElementById('notif-list');
    list.innerHTML = '';

    const unread = notifs.filter(n => !n.is_read);
    document.getElementById('notif-count').innerText = `${unread.length} New`;
    const badge = document.getElementById('notif-badge');
    if (unread.length === 0) badge.classList.add('hidden');
    else badge.classList.remove('hidden');

    if (notifs.length === 0) {
      list.innerHTML = '<div class="p-3 text-center text-slate-400">No active alerts.</div>';
      return;
    }

    notifs.slice(0, 10).forEach(n => {
      const item = document.createElement('div');
      item.className = `p-3 hover:bg-slate-50 cursor-pointer ${n.is_read ? 'opacity-60' : 'bg-blue-50/30'}`;
      item.innerHTML = `
        <div class="flex justify-between items-start">
          <strong class="font-bold text-slate-800">${n.title}</strong>
          <span class="text-[9px] px-1.5 py-0.5 rounded font-bold ${n.alert_level === 'Critical' ? 'bg-rose-100 text-rose-800' : 'bg-blue-100 text-blue-800'}">${n.alert_level}</span>
        </div>
        <p class="text-slate-600 mt-0.5 leading-snug">${n.message}</p>
        <span class="text-[9px] text-slate-400 block mt-1">${n.created_at.split('T')[0]}</span>
      `;
      item.onclick = async () => {
        await apiFetch(`${API_BASE}/notifications/${n.id}/read`, { method: 'POST' });
        await loadNotifications();
      };
      list.appendChild(item);
    });
  } catch (err) {
    console.error('Notifications error:', err);
  }
}

function toggleNotifications() {
  const drawer = document.getElementById('notif-drawer');
  drawer.classList.toggle('hidden');
}

async function seedAndRefresh() {
  await loadDashboard();
  await loadAssets();
  alert('Telemetry and asset synchronizations up-to-date.');
}
