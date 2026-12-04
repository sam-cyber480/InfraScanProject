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

// Visualizer & Inspection Upgrade State
let currentVisView = 'grid';
let currentSliderMode = 'preprocessed';
let currentSliderPos = 50;
let currentXaiMode = 'overlay';
let currentXaiOpacity = 0.7;
let currentOriginalUrl = '';
let currentPreprocessedUrl = '';
let currentOverlayUrl = '';
let currentGradcamUrl = '';
let currentHeatmapUrl = '';
let calibPoints = [];
let calibImageObj = null;
let currentPipelineData = [];
let progChartInstance = null;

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
        renderKPICard(grid, 'Assigned Inspections', data.total_assigned_inspections ?? 0, 'fa-clipboard-list', 'blue');
        renderKPICard(grid, 'Completed Field Scans', data.completed_inspections ?? 0, 'fa-circle-check', 'emerald');
        renderKPICard(grid, 'Pending Inspections', data.pending_inspections ?? 0, 'fa-hourglass-half', 'amber');
        renderKPICard(grid, 'Uploaded Images', data.total_uploaded_images ?? 0, 'fa-camera', 'indigo');
        renderKPICard(grid, 'Detected Defects', data.detected_defects ?? 0, 'fa-triangle-exclamation', 'rose');
      } else if (normRole === 'civil_eng') {
        renderKPICard(grid, 'Analyzed Scans', data.total_images_analyzed ?? 0, 'fa-images', 'blue');
        renderKPICard(grid, 'Defect Detection Rate', `${data.defect_rate_percent ?? 0}%`, 'fa-triangle-exclamation', 'rose');
        renderKPICard(grid, 'Cracked Surfaces', data.cracked_surfaces_detected ?? 0, 'fa-burst', 'amber');
        renderKPICard(grid, 'Awaiting Review', data.inspections_awaiting_review ?? 0, 'fa-stamp', 'purple');
        if (data.crack_measurements) {
          renderKPICard(grid, 'Avg Crack Length', `${data.crack_measurements.average_length_mm ?? 0} mm`, 'fa-ruler-horizontal', 'cyan');
          renderKPICard(grid, 'Max Crack Width', `${data.crack_measurements.max_width_mm ?? 0} mm`, 'fa-arrows-left-right', 'orange');
        }
      } else if (normRole === 'manager') {
        renderKPICard(grid, 'Total Portfolio Assets', data.total_infrastructure_assets ?? 0, 'fa-bridge', 'blue');
        renderKPICard(grid, 'Portfolio Health Score', `${data.portfolio_average_health ?? 100}%`, 'fa-shield-halved', 'emerald');
        renderKPICard(grid, 'Urgent Structural Findings', data.urgent_structural_findings ?? 0, 'fa-bell', 'rose');
        renderKPICard(grid, 'Damaged Assets (<70%)', data.damaged_assets_count ?? 0, 'fa-building-circle-exclamation', 'amber');
        renderKPICard(grid, 'Active Work Orders', data.active_maintenance_work_orders ?? 0, 'fa-wrench', 'indigo');
        renderKPICard(grid, 'Maintenance Progress', `${data.maintenance_completion_rate ?? 0}%`, 'fa-circle-check', 'emerald');
      } else if (normRole === 'admin') {
        renderKPICard(grid, 'System Users', data.total_system_users ?? 0, 'fa-users', 'blue');
        renderKPICard(grid, 'Active Users', data.active_system_users ?? 0, 'fa-user-check', 'emerald');
        renderKPICard(grid, 'Deployed AI Models', data.deployed_ai_models ?? 0, 'fa-brain', 'purple');
        renderKPICard(grid, 'Total Audit Logs', data.total_audit_events ?? 0, 'fa-file-lines', 'indigo');
        if (data.model_performance) {
          renderKPICard(grid, 'Avg Inference Latency', `${data.model_performance.average_inference_time_ms ?? 0} ms`, 'fa-bolt', 'amber');
        }
        renderKPICard(grid, 'Platform Telemetry', data.system_status ?? 'Healthy', 'fa-heart-pulse', 'emerald');
      } else if (normRole === 'maint_eng') {
        renderKPICard(grid, 'Active Work Orders', data.active_maintenance_work_orders ?? 0, 'fa-wrench', 'blue');
        renderKPICard(grid, 'Completed Work Orders', data.completed_maintenance_work_orders ?? 0, 'fa-circle-check', 'emerald');
        renderKPICard(grid, 'Maintenance Progress', `${data.maintenance_completion_rate ?? 0}%`, 'fa-chart-line', 'indigo');
        renderKPICard(grid, 'Urgent Structural Findings', data.urgent_structural_findings ?? 0, 'fa-bell', 'rose');
      }
    }

    // Always render real database severity distribution chart for all dashboards
    if (data && data.severity_distribution) {
      renderSeverityChart(data.severity_distribution);
    } else {
      try {
        const analyticsRes = await apiFetch(`${API_BASE}/analytics/overview`);
        if (analyticsRes.ok) {
          const analyticsData = await analyticsRes.json();
          renderSeverityChart(analyticsData.severity_distribution);
        }
      } catch (e) {
        console.warn('Analytics fetch error:', e);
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

function switchVisView(viewName) {
  currentVisView = viewName;
  const allViews = ['grid', 'slider', 'xai', 'calibration', 'quality', 'pipeline', 'augmentations', 'metadata'];
  allViews.forEach(v => {
    const el = document.getElementById(`vis-view-${v}`);
    const btn = document.getElementById(`vis-tab-${v}`);
    if (el) {
      if (v === viewName) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    }
    if (btn) {
      if (v === viewName) {
        btn.className = 'vis-subtab-btn px-3 py-2 rounded-lg bg-blue-600 text-white flex items-center space-x-1.5 transition font-semibold shadow-sm';
      } else {
        btn.className = 'vis-subtab-btn px-3 py-2 rounded-lg text-slate-600 hover:bg-slate-100 flex items-center space-x-1.5 transition font-semibold';
      }
    }
  });

  if (viewName === 'slider') {
    setTimeout(() => { renderComparisonSlider(); }, 50);
  } else if (viewName === 'xai') {
    renderXaiViewer();
  } else if (viewName === 'calibration') {
    setTimeout(() => { initCalibCanvas(); }, 50);
  } else if (viewName === 'quality' && currentImageId) {
    loadQualityAssessment(currentImageId);
  } else if (viewName === 'pipeline' && currentImageId) {
    loadPipelineData(currentImageId);
  } else if (viewName === 'augmentations' && currentImageId) {
    loadAugmentationsData(currentImageId);
  } else if (viewName === 'metadata' && currentImageId) {
    loadMetadata(currentImageId);
  }
}

// -------------------------------------------------------------
// COMPARISON SLIDER ENGINE
// -------------------------------------------------------------
function setSliderMode(mode) {
  currentSliderMode = mode;
  ['preprocessed', 'overlay', 'gradcam'].forEach(m => {
    const btn = document.getElementById(`slider-btn-${m}`);
    if (btn) {
      if (m === mode) {
        btn.className = 'px-2.5 py-1 rounded bg-blue-600 text-white font-medium transition';
      } else {
        btn.className = 'px-2.5 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium transition';
      }
    }
  });

  const imgAfter = document.getElementById('comp-img-after');
  const labelAfter = document.getElementById('comp-label-after');
  const tagLabel = document.getElementById('comp-label-mode-tag');

  if (mode === 'preprocessed') {
    if (imgAfter) imgAfter.src = currentPreprocessedUrl || currentOriginalUrl;
    if (labelAfter) labelAfter.innerText = 'Preprocessed ROI';
    if (tagLabel) tagLabel.innerText = 'Preprocessed (100%)';
  } else if (mode === 'overlay') {
    if (imgAfter) imgAfter.src = currentOverlayUrl || currentOriginalUrl;
    if (labelAfter) labelAfter.innerText = 'U-Net Crack Overlay';
    if (tagLabel) tagLabel.innerText = 'Mask Overlay (100%)';
  } else if (mode === 'gradcam') {
    if (imgAfter) imgAfter.src = currentHeatmapUrl || currentGradcamUrl || currentOriginalUrl;
    if (labelAfter) labelAfter.innerText = 'Grad-CAM++ Saliency';
    if (tagLabel) tagLabel.innerText = 'Grad-CAM++ (100%)';
  }
  renderComparisonSlider();
}

function renderComparisonSlider() {
  const container = document.getElementById('comparison-box');
  const imgBefore = document.getElementById('comp-img-before');
  const imgAfter = document.getElementById('comp-img-after');
  const wrapBefore = document.getElementById('comp-before-wrap');
  const divider = document.getElementById('comp-divider');
  const rangeInput = document.getElementById('comp-range-input');

  if (!container || !imgBefore || !imgAfter || !wrapBefore || !divider) return;

  if (currentOriginalUrl) imgBefore.src = currentOriginalUrl;
  if (!imgAfter.src && currentPreprocessedUrl) imgAfter.src = currentPreprocessedUrl;

  const pct = Math.max(0, Math.min(100, currentSliderPos));
  wrapBefore.style.width = `${pct}%`;
  divider.style.left = `${pct}%`;
  if (rangeInput) rangeInput.value = pct;

  const contWidth = container.clientWidth;
  const contHeight = container.clientHeight;
  if (contWidth > 0) {
    imgBefore.style.width = `${contWidth}px`;
    imgBefore.style.height = `${contHeight}px`;
  }
}

function onComparisonSliderInput(val) {
  currentSliderPos = parseFloat(val);
  renderComparisonSlider();
}

function initComparisonSliderDrag() {
  const container = document.getElementById('comparison-box');
  if (!container || container._hasSliderEvents) return;
  container._hasSliderEvents = true;

  let isDragging = false;

  function updatePosFromEvent(e) {
    const rect = container.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const x = clientX - rect.left;
    const pct = Math.max(0, Math.min(100, (x / rect.width) * 100));
    currentSliderPos = pct;
    renderComparisonSlider();
  }

  container.addEventListener('mousedown', (e) => {
    isDragging = true;
    updatePosFromEvent(e);
  });
  window.addEventListener('mousemove', (e) => {
    if (isDragging) updatePosFromEvent(e);
  });
  window.addEventListener('mouseup', () => {
    isDragging = false;
  });

  container.addEventListener('touchstart', (e) => {
    isDragging = true;
    updatePosFromEvent(e);
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (isDragging) updatePosFromEvent(e);
  }, { passive: true });
  window.addEventListener('touchend', () => {
    isDragging = false;
  });

  window.addEventListener('resize', () => {
    renderComparisonSlider();
  });
}

// -------------------------------------------------------------
// EXPLAINABLE AI (XAI) VIEWER
// -------------------------------------------------------------
function renderXaiViewer() {
  const baseImg = document.getElementById('xai-img-base');
  const heatImg = document.getElementById('xai-img-heatmap');
  if (!baseImg || !heatImg) return;

  if (currentOriginalUrl) baseImg.src = currentOriginalUrl;
  if (currentHeatmapUrl || currentGradcamUrl) {
    heatImg.src = currentHeatmapUrl || currentGradcamUrl;
  }
  setXaiMode(currentXaiMode);
}

function setXaiMode(mode) {
  currentXaiMode = mode;
  ['overlay', 'pure', 'original'].forEach(m => {
    const btn = document.getElementById(`xai-mode-${m}`);
    if (btn) {
      if (m === mode) {
        btn.className = 'px-2.5 py-1 bg-blue-600 text-white font-medium';
      } else {
        btn.className = 'px-2.5 py-1 bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium';
      }
    }
  });

  const baseImg = document.getElementById('xai-img-base');
  const heatImg = document.getElementById('xai-img-heatmap');
  const badge = document.getElementById('xai-badge');

  if (mode === 'original') {
    if (baseImg) baseImg.src = currentOriginalUrl;
    if (heatImg) heatImg.style.display = 'none';
    if (badge) badge.innerText = 'Raw Photographic Input';
  } else if (mode === 'pure') {
    if (baseImg) baseImg.src = currentHeatmapUrl || currentGradcamUrl || currentOriginalUrl;
    if (heatImg) heatImg.style.display = 'none';
    if (badge) badge.innerText = 'Pure Activation Saliency Heatmap (JET Colormap)';
  } else if (mode === 'overlay') {
    if (baseImg) baseImg.src = currentOriginalUrl;
    if (heatImg) {
      heatImg.src = currentHeatmapUrl || currentGradcamUrl || currentOriginalUrl;
      heatImg.style.display = 'block';
      heatImg.style.opacity = currentXaiOpacity;
    }
    if (badge) badge.innerText = 'Grad-CAM++ Activation Layer: conv5_block3_out';
  }
}

function onXaiOpacityChange(val) {
  currentXaiOpacity = val / 100;
  const valEl = document.getElementById('xai-opacity-val');
  if (valEl) valEl.innerText = `${val}%`;
  const heatImg = document.getElementById('xai-img-heatmap');
  if (heatImg && currentXaiMode === 'overlay') {
    heatImg.style.opacity = currentXaiOpacity;
  }
}

// -------------------------------------------------------------
// SCALE CALIBRATION CANVAS TOOL
// -------------------------------------------------------------
function initCalibCanvas() {
  const canvas = document.getElementById('calib-canvas');
  if (!canvas || !currentOriginalUrl) return;

  calibImageObj = new Image();
  calibImageObj.crossOrigin = 'anonymous';
  calibImageObj.onload = () => {
    canvas.width = calibImageObj.naturalWidth || 800;
    canvas.height = calibImageObj.naturalHeight || 600;
    drawCalibCanvas();
  };
  calibImageObj.src = currentOriginalUrl;

  if (!canvas._hasCalibClick) {
    canvas._hasCalibClick = true;
    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const x = Math.round((e.clientX - rect.left) * scaleX);
      const y = Math.round((e.clientY - rect.top) * scaleY);

      if (calibPoints.length >= 2) {
        calibPoints = [];
      }
      calibPoints.push({ x, y });
      drawCalibCanvas();
      updateCalibUI();
    });
  }
}

function drawCalibCanvas() {
  const canvas = document.getElementById('calib-canvas');
  if (!canvas || !calibImageObj) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(calibImageObj, 0, 0);

  if (calibPoints.length >= 1) {
    const p1 = calibPoints[0];
    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('A', p1.x + 12, p1.y - 10);
  }

  if (calibPoints.length === 2) {
    const p1 = calibPoints[0];
    const p2 = calibPoints[1];

    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p2.x, p2.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('B', p2.x + 12, p2.y - 10);

    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const distPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(midX - 45, midY - 14, 90, 24);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${distPx.toFixed(1)} px`, midX, midY + 4);
    ctx.textAlign = 'start';
  }
}

function updateCalibUI() {
  const pAEl = document.getElementById('calib-pt-a');
  const pBEl = document.getElementById('calib-pt-b');
  const distEl = document.getElementById('calib-pixel-dist');
  const scaleEl = document.getElementById('calib-scale-factor');

  if (calibPoints.length === 0) {
    if (pAEl) pAEl.innerText = 'Not selected';
    if (pBEl) pBEl.innerText = 'Not selected';
    if (distEl) distEl.innerText = '0.0 px';
    if (scaleEl) scaleEl.innerText = '0.0000 mm / pixel';
    return;
  }

  if (calibPoints.length >= 1) {
    if (pAEl) pAEl.innerText = `(${calibPoints[0].x}, ${calibPoints[0].y})`;
    if (pBEl) pBEl.innerText = 'Click Point B...';
  }

  if (calibPoints.length === 2) {
    if (pBEl) pBEl.innerText = `(${calibPoints[1].x}, ${calibPoints[1].y})`;
    const dist = Math.hypot(calibPoints[1].x - calibPoints[0].x, calibPoints[1].y - calibPoints[0].y);
    if (distEl) distEl.innerText = `${dist.toFixed(1)} px`;
    calculateScalePreview();
  }
}

function calculateScalePreview() {
  if (calibPoints.length !== 2) return;
  const dist = Math.hypot(calibPoints[1].x - calibPoints[0].x, calibPoints[1].y - calibPoints[0].y);
  const knownInput = document.getElementById('calib-known-mm');
  const refMm = knownInput ? parseFloat(knownInput.value) || 50.0 : 50.0;
  if (dist > 0) {
    const scale = refMm / dist;
    const scaleEl = document.getElementById('calib-scale-factor');
    if (scaleEl) scaleEl.innerText = `${scale.toFixed(4)} mm / pixel`;
  }
}

function resetCalibrationPoints() {
  calibPoints = [];
  drawCalibCanvas();
  updateCalibUI();
}

async function applyCalibration() {
  if (calibPoints.length < 2) {
    alert('Please click two points on the image to define a known reference distance.');
    return;
  }
  if (!currentImageId) {
    alert('No active inspection image found to calibrate.');
    return;
  }

  const knownInput = document.getElementById('calib-known-mm');
  const refMm = knownInput ? parseFloat(knownInput.value) || 50.0 : 50.0;
  const btn = document.getElementById('calib-apply-btn');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i><span>Calibrating...</span>`;
  }

  try {
    const payload = {
      point_a_x: calibPoints[0].x,
      point_a_y: calibPoints[0].y,
      point_b_x: calibPoints[1].x,
      point_b_y: calibPoints[1].y,
      reference_length_mm: refMm
    };

    const res = await apiFetch(`${API_BASE}/inspections/${currentImageId}/calibrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(`Calibration failed: ${err.detail || 'Could not calibrate image.'}`);
      return;
    }

    const data = await res.json();
    alert(`Optical scale calibrated successfully!\nScale Factor: ${data.mm_per_pixel} mm/px`);

    const badge = document.getElementById('calib-status-badge');
    if (badge) {
      badge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800';
      badge.innerText = `Calibrated (1 px = ${data.mm_per_pixel} mm)`;
    }

    const g = data.recalculated_geometry || {};
    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.innerText = val;
    };

    setTxt('val-length', `${g.length_mm !== undefined ? g.length_mm : 0.0} mm`);
    setTxt('val-length-px', `${g.length_px || 0.0} px (Calibrated)`);
    setTxt('val-max-w', `${g.max_width_mm !== undefined ? g.max_width_mm : 0.0} mm`);
    setTxt('val-max-w-px', `${g.max_width_px || 0.0} px`);
    setTxt('val-avg-w', `${g.avg_width_mm !== undefined ? g.avg_width_mm : 0.0} mm`);
    setTxt('val-avg-w-px', `${g.avg_width_px || 0.0} px`);

    if (g.length_mm && g.avg_width_mm) {
      setTxt('calib-area-val', `${(g.length_mm * g.avg_width_mm).toFixed(2)} mm²`);
    }
    if (g.length_px) {
      setTxt('calib-pixels-val', `${Math.round(g.length_px * (g.avg_width_px || 1))} px`);
    }

    loadMetadata(currentImageId);

  } catch (err) {
    console.error('Calibration error:', err);
    alert(`Calibration request failed: ${err.message || err}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-check"></i><span>Apply Calibration</span>`;
    }
  }
}

// -------------------------------------------------------------
// QUALITY, PIPELINE, AUGMENTATIONS & METADATA LOADER
// -------------------------------------------------------------
async function loadQualityAssessment(imageId) {
  if (!imageId) return;
  try {
    const res = await apiFetch(`${API_BASE}/inspections/${imageId}/quality`);
    if (!res.ok) return;
    const data = await res.json();

    const tbody = document.getElementById('quality-table-body');
    if (tbody) {
      tbody.innerHTML = '';
      const checks = data.checks_table || data.checks || [];
      checks.forEach(c => {
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-slate-50 transition';

        let statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">PASS</span>';
        if (c.status === 'Warning') statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">WARNING</span>';
        if (c.status === 'Fail') statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">FAIL</span>';

        tr.innerHTML = `
          <td class="p-3 font-semibold text-slate-800">${c.check || c.metric}</td>
          <td class="p-3 font-mono font-bold text-slate-700">${c.value}</td>
          <td class="p-3 text-slate-500 font-mono text-[11px]">${c.result || c.threshold || 'Verified'}</td>
          <td class="p-3">${statusBadge}</td>
          <td class="p-3 text-slate-600">${c.impact || 'Suitable for crack and damage feature extraction.'}</td>
        `;
        tbody.appendChild(tr);
      });
    }

    const badge = document.getElementById('qual-usability-badge');
    if (badge) {
      const u = data.overall_quality || data.overall_usability || (data.overall_accepted ? 'Usable for Inspection' : 'Warning');
      if (data.overall_accepted) {
        badge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800';
        badge.innerText = u;
      } else {
        badge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800';
        badge.innerText = u;
      }
    }
  } catch (err) {
    console.error('Quality assessment fetch error:', err);
  }
}

async function loadPipelineData(imageId) {
  if (!imageId) return;
  try {
    const res = await apiFetch(`${API_BASE}/inspections/${imageId}/pipeline`);
    if (!res.ok) return;
    const data = await res.json();
    currentPipelineData = data.stages || [];

    const container = document.getElementById('pipeline-stages-container');
    if (!container) return;
    container.innerHTML = '';

    currentPipelineData.forEach((s, idx) => {
      const card = document.createElement('div');
      card.className = 'p-3 bg-slate-50 hover:bg-white rounded-xl border border-slate-200 shadow-sm transition space-y-2 flex flex-col justify-between';

      let statusPill = '<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800">Completed</span>';
      if (s.status === 'Warning') statusPill = '<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800">Warning</span>';
      if (s.status === 'Pending') statusPill = '<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-200 text-slate-700">Pending</span>';

      card.innerHTML = `
        <div>
          <div class="flex justify-between items-center mb-1">
            <span class="text-[10px] font-bold text-slate-400 uppercase">Stage ${s.stage_number}</span>
            <div class="flex items-center space-x-1">
              ${statusPill}
              <span class="text-[10px] font-mono text-slate-500">${s.latency_ms}ms</span>
            </div>
          </div>
          <h4 class="font-bold text-slate-800 text-xs">${s.name}</h4>
          <p class="text-slate-500 text-[11px] mt-1 line-clamp-2">${s.description}</p>
        </div>
        <button type="button" onclick="openPipelineModal(${idx})" class="mt-2 w-full py-1 px-2 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 rounded text-[11px] font-medium text-slate-600 transition flex items-center justify-center space-x-1">
          <i class="fa-solid fa-code"></i><span>Inspect Telemetry</span>
        </button>
      `;
      container.appendChild(card);
    });
  } catch (err) {
    console.error('Pipeline data fetch error:', err);
  }
}

function openPipelineModal(stageIndex) {
  const stage = currentPipelineData[stageIndex];
  if (!stage) return;

  const modal = document.getElementById('pipeline-modal');
  if (!modal) return;

  const stepEl = document.getElementById('pipe-modal-step');
  const titleEl = document.getElementById('pipe-modal-title');
  const descEl = document.getElementById('pipe-modal-desc');
  const statusEl = document.getElementById('pipe-modal-status');
  const latEl = document.getElementById('pipe-modal-latency');
  const telemEl = document.getElementById('pipe-modal-telemetry');

  if (stepEl) stepEl.innerText = `Stage ${stage.stage_number}`;
  if (titleEl) titleEl.innerText = stage.name;
  if (descEl) descEl.innerText = stage.description;
  if (statusEl) {
    statusEl.innerText = stage.status;
    statusEl.className = stage.status === 'Completed' ? 'font-bold text-emerald-600 text-sm mt-0.5' : 'font-bold text-amber-600 text-sm mt-0.5';
  }
  if (latEl) latEl.innerText = `${stage.latency_ms} ms`;
  if (telemEl) telemEl.innerText = JSON.stringify(stage.telemetry || {}, null, 2);

  modal.classList.remove('hidden');
}

function closePipelineModal() {
  const modal = document.getElementById('pipeline-modal');
  if (modal) modal.classList.add('hidden');
}

async function loadAugmentationsData(imageId) {
  if (!imageId) return;
  try {
    const res = await apiFetch(`${API_BASE}/inspections/${imageId}/augmentations`);
    if (!res.ok) return;
    const data = await res.json();

    const grid = document.getElementById('augmentations-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const origCard = document.createElement('div');
    origCard.className = 'bg-slate-50 p-2.5 rounded-xl border-2 border-blue-500 shadow-sm flex flex-col justify-between';
    origCard.innerHTML = `
      <div class="aspect-square bg-slate-900 rounded-lg overflow-hidden mb-2">
        <img src="${data.original_url ? '/' + data.original_url : currentOriginalUrl}" class="w-full h-full object-cover" alt="Original Input" />
      </div>
      <div>
        <div class="font-bold text-slate-800 text-xs">Original (Baseline)</div>
        <div class="text-[10px] text-blue-600 font-semibold mt-0.5">Reference Standard</div>
      </div>
    `;
    grid.appendChild(origCard);

    (data.augmentations || []).forEach(aug => {
      const card = document.createElement('div');
      card.className = 'bg-white p-2.5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between';
      card.innerHTML = `
        <div class="aspect-square bg-slate-900 rounded-lg overflow-hidden mb-2">
          <img src="/${aug.url}" class="w-full h-full object-cover" alt="${aug.name}" />
        </div>
        <div>
          <div class="font-bold text-slate-800 text-xs">${aug.name}</div>
          <div class="text-[10px] text-slate-500 mt-0.5 leading-tight">${aug.purpose}</div>
        </div>
      `;
      grid.appendChild(card);
    });
  } catch (err) {
    console.error('Augmentations load error:', err);
  }
}

async function loadMetadata(imageId) {
  if (!imageId) return;
  try {
    const res = await apiFetch(`${API_BASE}/inspections/${imageId}/metadata`);
    if (!res.ok) return;
    const data = await res.json();

    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.innerText = val !== undefined && val !== null ? val : '-';
    };

    const f = data.file_information || data.file_metadata || {};
    setTxt('meta-file-name', f.file_name || f.filename);
    setTxt('meta-file-format', f.file_format || f.format);
    setTxt('meta-file-dims', f.resolution || `${f.dimensions_px ? f.dimensions_px.width : 0} x ${f.dimensions_px ? f.dimensions_px.height : 0} px`);
    setTxt('meta-file-size', `${f.file_size_kb || 0} KB`);

    const i = data.inspection_context || data.inspection_metadata || {};
    setTxt('meta-insp-uid', i.inspection_uid);
    setTxt('meta-insp-date', i.inspection_date ? i.inspection_date.split('T')[0] : '-');
    setTxt('meta-insp-user', i.inspector_name || i.inspector_username);
    setTxt('meta-insp-status', i.review_status);

    const a = data.infrastructure_asset || data.asset_metadata || {};
    setTxt('meta-asset-name', a.asset_name || a.name);
    setTxt('meta-asset-type', a.asset_type || a.type);
    setTxt('meta-asset-material', a.material || a.material_type);
    const gps = a.gps_coordinates || {};
    setTxt('meta-asset-gps', gps.latitude !== undefined ? `${gps.latitude}, ${gps.longitude}` : `${a.latitude || 0}, ${a.longitude || 0}`);

    const c = data.calibration_status || data.calibration_metadata || {};
    setTxt('meta-calib-state', c.is_calibrated ? 'Calibrated (Metric)' : 'Uncalibrated (Pixel estimates)');
    setTxt('meta-calib-ratio', c.mm_per_pixel ? `${c.mm_per_pixel} mm/px` : 'N/A');
    setTxt('meta-calib-ref', c.reference_object_length_mm || c.calibration_reference_mm ? `${c.reference_object_length_mm || c.calibration_reference_mm} mm` : 'None');
    setTxt('meta-calib-unit', c.is_calibrated ? 'Millimeters (True Physical)' : 'Pixels (Relative)');

    const badge = document.getElementById('calib-status-badge');
    if (badge) {
      if (c.is_calibrated) {
        badge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800';
        badge.innerText = `Calibrated (1 px = ${c.mm_per_pixel} mm)`;
      } else {
        badge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800';
        badge.innerText = 'Uncalibrated (Pixel Estimates Only)';
      }
    }
  } catch (err) {
    console.error('Metadata fetch error:', err);
  }
}

// -------------------------------------------------------------
// TAB 4: MULTI-VIEW AI DAMAGE ANALYSIS SCREEN (Module 18)
// -------------------------------------------------------------
function renderAnalysisVisualizer(analysis, inspection) {
  if (!analysis) return;
  const insp = inspection || {};

  currentImageId = analysis.image_id || (analysis.image ? analysis.image.id : currentImageId);

  const nameEl = document.getElementById('vis-asset-name');
  if (nameEl) {
    nameEl.innerText = (insp.asset && insp.asset.name) ? insp.asset.name : 'Civil Infrastructure Asset';
  }
  const uidEl = document.getElementById('vis-insp-uid');
  if (uidEl) {
    uidEl.innerText = insp.inspection_uid || `INSP-${analysis.image_id || '001'}`;
  }

  // Set inspection images
  const origSrc = analysis.original_image_path || (analysis.image ? analysis.image.file_path : analysis.preprocessed_image_path);
  currentOriginalUrl = origSrc ? `/${origSrc}` : '';
  currentPreprocessedUrl = analysis.preprocessed_image_path ? `/${analysis.preprocessed_image_path}` : '';
  currentOverlayUrl = analysis.overlay_image_path ? `/${analysis.overlay_image_path}` : '';
  currentGradcamUrl = analysis.gradcam_image_path ? `/${analysis.gradcam_image_path}` : '';
  currentHeatmapUrl = analysis.heatmap_image_path ? `/${analysis.heatmap_image_path}` : currentGradcamUrl;

  const imgOrig = document.getElementById('img-original');
  const imgPrep = document.getElementById('img-preprocessed');
  const imgOverlay = document.getElementById('img-overlay');
  const imgGradcam = document.getElementById('img-gradcam');

  if (imgOrig && currentOriginalUrl) imgOrig.src = currentOriginalUrl;
  if (imgPrep && currentPreprocessedUrl) imgPrep.src = currentPreprocessedUrl;
  if (imgOverlay && currentOverlayUrl) imgOverlay.src = currentOverlayUrl;
  if (imgGradcam && currentGradcamUrl) imgGradcam.src = currentGradcamUrl;

  // Initialize interactive views
  initComparisonSliderDrag();
  renderComparisonSlider();
  renderXaiViewer();

  // Telemetry & Crack geometry
  const cracks = analysis.detected_cracks || [];
  const geom = cracks.length > 0 ? cracks[0] : {};
  const sev = analysis.severity_assessment || {};

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  };

  // 1. Prediction & Classification Status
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
  const isCalibrated = Boolean(geom.is_calibrated);
  if (isCalibrated) {
    setTxt('val-length', `${geom.length_mm !== undefined ? geom.length_mm : 0.0} mm`);
    setTxt('val-length-px', `${geom.length_px !== undefined ? geom.length_px : 0.0} px (Calibrated)`);
    setTxt('val-max-w', `${geom.max_width_mm !== undefined ? geom.max_width_mm : 0.0} mm`);
    setTxt('val-max-w-px', `${geom.max_width_px !== undefined ? geom.max_width_px : 0.0} px`);
    setTxt('val-avg-w', `${geom.avg_width_mm !== undefined ? geom.avg_width_mm : 0.0} mm`);
    setTxt('val-avg-w-px', `${geom.avg_width_px !== undefined ? geom.avg_width_px : 0.0} px`);
    setTxt('calib-status-badge', `Calibrated (1 px = ${geom.mm_per_pixel || 0.1} mm)`);
  } else {
    setTxt('val-length', `${geom.length_px !== undefined ? geom.length_px : 0.0} px (Est.)`);
    setTxt('val-length-px', `Uncalibrated optical scale`);
    setTxt('val-max-w', `${geom.max_width_px !== undefined ? geom.max_width_px : 0.0} px (Est.)`);
    setTxt('val-max-w-px', `Pixel estimate only`);
    setTxt('val-avg-w', `${geom.avg_width_px !== undefined ? geom.avg_width_px : 0.0} px (Est.)`);
    setTxt('val-avg-w-px', `Pixel estimate only`);
    setTxt('calib-status-badge', `Uncalibrated (Pixel Estimates Only)`);
  }
  setTxt('val-orient', `${geom.orientation_deg !== undefined ? geom.orientation_deg : 0.0}°`);
  setTxt('val-orient-class', geom.orientation_class || (analysis.crack_detected ? 'Oriented' : 'N/A'));
  setTxt('val-nodes', `${geom.branching_points_count !== undefined ? geom.branching_points_count : 0}`);
  setTxt('val-density', `${sev.crack_density_percent !== undefined ? sev.crack_density_percent : 0.0}%`);

  // Detailed calibration breakdown cards
  if (geom.length_mm && geom.avg_width_mm) {
    setTxt('calib-area-val', `${(geom.length_mm * geom.avg_width_mm).toFixed(2)} mm²`);
  } else if (geom.length_px) {
    setTxt('calib-area-val', `${Math.round(geom.length_px * (geom.avg_width_px || 1))} px² (Est.)`);
  }
  setTxt('calib-pixels-val', `${geom.length_px ? Math.round(geom.length_px * (geom.avg_width_px || 1)) : 0} px`);
  setTxt('calib-coverage-val', `${sev.crack_density_percent !== undefined ? sev.crack_density_percent : 0.0}%`);
  setTxt('calib-axis-val', `${geom.orientation_class || 'Vertical'} (${geom.orientation_deg || 0}°)`);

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

  // Load auxiliary data
  if (currentImageId) {
    loadQualityAssessment(currentImageId);
    loadPipelineData(currentImageId);
    loadAugmentationsData(currentImageId);
    loadMetadata(currentImageId);
  }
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
  currentOriginalUrl = vis.original_image ? `/${vis.original_image}` : '';
  currentPreprocessedUrl = vis.preprocessed_image ? `/${vis.preprocessed_image}` : '';
  currentOverlayUrl = vis.overlay_image ? `/${vis.overlay_image}` : '';
  currentGradcamUrl = vis.gradcam_image ? `/${vis.gradcam_image}` : '';
  currentHeatmapUrl = report.heatmap_image ? `/${report.heatmap_image}` : currentGradcamUrl;

  const setImg = (id, src) => {
    const el = document.getElementById(id);
    if (el && src) el.src = src;
  };
  setImg('img-original', currentOriginalUrl);
  setImg('img-preprocessed', currentPreprocessedUrl);
  setImg('img-overlay', currentOverlayUrl);
  setImg('img-gradcam', currentGradcamUrl);

  initComparisonSliderDrag();
  renderComparisonSlider();
  renderXaiViewer();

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

    // Render / update Chart.js comparative trajectory chart
    const chartCanvas = document.getElementById('prog-chart');
    if (chartCanvas && typeof Chart !== 'undefined') {
      const prevMetrics = c.previous_metrics || {};
      const currMetrics = c.current_metrics || {};

      if (progChartInstance) {
        progChartInstance.destroy();
      }

      const pLen = prevMetrics.length_mm !== undefined ? prevMetrics.length_mm : 45.0;
      const pMaxW = prevMetrics.max_width_mm !== undefined ? prevMetrics.max_width_mm : 1.2;
      const pAvgW = prevMetrics.avg_width_mm !== undefined ? prevMetrics.avg_width_mm : 0.8;

      const cLen = currMetrics.length_mm !== undefined ? currMetrics.length_mm : (pLen + (c.deltas.length_increase_mm || 0));
      const cMaxW = currMetrics.max_width_mm !== undefined ? currMetrics.max_width_mm : (pMaxW + (c.deltas.max_width_increase_mm || 0));
      const cAvgW = currMetrics.avg_width_mm !== undefined ? currMetrics.avg_width_mm : (pAvgW * 1.15);

      progChartInstance = new Chart(chartCanvas, {
        type: 'bar',
        data: {
          labels: ['Crack Length (mm)', 'Maximum Width (mm)', 'Average Width (mm)'],
          datasets: [
            {
              label: 'Previous Historical Inspection',
              data: [pLen, pMaxW, pAvgW],
              backgroundColor: '#94a3b8',
              borderRadius: 6
            },
            {
              label: 'Current Follow-Up Inspection',
              data: [cLen, cMaxW, cAvgW],
              backgroundColor: '#2563eb',
              borderRadius: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11 } } },
            tooltip: {
              callbacks: {
                label: function(ctx) {
                  return `${ctx.dataset.label}: ${ctx.raw} mm`;
                }
              }
            }
          },
          scales: {
            y: {
              beginAtZero: true,
              title: { display: true, text: 'Dimension (mm)', font: { size: 10 } }
            }
          }
        }
      });
    }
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
let allReportsCache = [];

async function loadReportsList() {
  try {
    const res = await apiFetch(`${API_BASE}/inspections`);
    if (!res.ok) return;
    allReportsCache = await res.json();
    renderFilteredReports(allReportsCache);
  } catch (err) {
    console.error('Reports load error:', err);
  }
}

function renderFilteredReports(insps) {
  const container = document.getElementById('reports-list');
  if (!container) return;
  container.innerHTML = '';

  if (insps.length === 0) {
    container.innerHTML = '<div class="py-6 text-center text-xs text-slate-400">No inspection reports match the search criteria.</div>';
    return;
  }

  insps.forEach(i => {
    const item = document.createElement('div');
    item.className = 'py-3.5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2';
    const statusColor = i.review_status === 'Approved' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800';
    item.innerHTML = `
      <div>
        <div class="flex items-center space-x-2">
          <span class="font-bold text-slate-900 text-xs">${i.asset ? i.asset.name : 'Civil Structure'}</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusColor}">${i.review_status}</span>
        </div>
        <div class="text-[11px] text-slate-500 mt-0.5">
          UID: <strong class="font-mono text-slate-700">${i.inspection_uid}</strong> &bull; 
          Date: ${i.inspection_date ? i.inspection_date.split('T')[0] : 'N/A'} &bull; 
          Asset Type: ${i.asset ? i.asset.asset_type : 'Civil Asset'}
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <a href="${API_BASE}/reports/pdf/${i.id}" target="_blank" class="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-semibold shadow flex items-center space-x-1" title="Download Formatted PDF Report">
          <i class="fa-solid fa-file-pdf"></i><span>PDF</span>
        </a>
        <a href="${API_BASE}/reports/excel/${i.id}" target="_blank" class="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold shadow flex items-center space-x-1" title="Download Multi-Sheet Excel Workbook">
          <i class="fa-solid fa-file-excel"></i><span>Excel</span>
        </a>
        <a href="${API_BASE}/reports/csv/${i.id}" target="_blank" class="px-2.5 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded text-xs font-semibold shadow flex items-center space-x-1" title="Download Tabular CSV Summary">
          <i class="fa-solid fa-file-csv"></i><span>CSV</span>
        </a>
        <a href="${API_BASE}/reports/json/${i.id}" target="_blank" class="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-semibold shadow flex items-center space-x-1" title="View Machine-Readable JSON API">
          <i class="fa-solid fa-code"></i><span>JSON</span>
        </a>
      </div>
    `;
    container.appendChild(item);
  });
}

function filterReportsList() {
  const query = (document.getElementById('report-search-input')?.value || '').toLowerCase().trim();
  if (!query) {
    renderFilteredReports(allReportsCache);
    return;
  }
  const filtered = allReportsCache.filter(i => {
    const assetName = (i.asset?.name || '').toLowerCase();
    const uid = (i.inspection_uid || '').toLowerCase();
    const status = (i.review_status || '').toLowerCase();
    return assetName.includes(query) || uid.includes(query) || status.includes(query);
  });
  renderFilteredReports(filtered);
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
