(function () {
  'use strict';

  var STORAGE_KEY = 'fitzone_gym_state_v1';
  var GYM_GATE_QR = 'FITZONE:GYM:GATE01';
  var cloudSynced = false;

  function getApiUrl() {
    if (typeof window !== 'undefined' && window.FITZONE_API_URL) return window.FITZONE_API_URL;
    if (typeof location !== 'undefined' && (location.protocol === 'https:' || location.protocol === 'http:') && location.hostname) {
      return '/api/fitzone';
    }
    return '';
  }

  var PLANS = {
    MONTHLY: { key: 'MONTHLY', label: 'Monthly', days: 30, price: 999, desc: '1 month access' },
    QUARTERLY: { key: 'QUARTERLY', label: 'Quarterly', days: 90, price: 2499, desc: '3 months, popular' },
    YEARLY: { key: 'YEARLY', label: 'Yearly', days: 365, price: 8499, desc: '12 months, best value' }
  };

  var WORKOUT_TEMPLATES = {
    'Push Day': {
      title: 'Push Day',
      duration: '45 min',
      exercises: [
        { name: 'Bench press', sets: '4x10', done: false },
        { name: 'Incline press', sets: '3x12', done: false },
        { name: 'Cable fly', sets: '3x15', done: false },
        { name: 'Shoulder press', sets: '3x10', done: false },
        { name: 'Tricep pushdown', sets: '3x15', done: false }
      ]
    },
    'Pull Day': {
      title: 'Pull Day',
      duration: '50 min',
      exercises: [
        { name: 'Lat pulldown', sets: '4x10', done: false },
        { name: 'Barbell row', sets: '4x8', done: false },
        { name: 'Seated cable row', sets: '3x12', done: false },
        { name: 'Face pulls', sets: '3x15', done: false },
        { name: 'Hammer curls', sets: '3x12', done: false }
      ]
    },
    'Leg Day': {
      title: 'Leg Day',
      duration: '50 min',
      exercises: [
        { name: 'Back squats', sets: '4x8', done: false },
        { name: 'Leg press', sets: '3x12', done: false },
        { name: 'Romanian deadlift', sets: '3x10', done: false },
        { name: 'Leg extension', sets: '3x15', done: false },
        { name: 'Calf raises', sets: '4x15', done: false }
      ]
    },
    'Full Body': {
      title: 'Full Body Burn',
      duration: '40 min',
      exercises: [
        { name: 'Goblet squats', sets: '3x12', done: false },
        { name: 'Push-ups', sets: '3x15', done: false },
        { name: 'Dumbbell row', sets: '3x12', done: false },
        { name: 'Plank hold', sets: '3x45s', done: false }
      ]
    }
  };

  function todayIso(offsetDays) {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }

  function addDaysIso(iso, days) {
    var d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function daysBetween(fromIso, toIso) {
    var a = new Date(fromIso + 'T00:00:00');
    var b = new Date(toIso + 'T00:00:00');
    return Math.round((b - a) / 86400000);
  }

  function formatDateShort(iso) {
    if (!iso) return '-';
    var d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  }

  function formatRs(num) {
    var n = Math.round(Number(num) || 0);
    if (n >= 100000) return 'Rs ' + (n / 100000).toFixed(1) + 'L';
    if (n >= 10000) return 'Rs ' + (n / 1000).toFixed(1) + 'K';
    return 'Rs ' + n.toLocaleString('en-IN');
  }

  function initials(name) {
    return String(name || 'FZ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(function (p) { return p[0] ? p[0].toUpperCase() : ''; })
      .join('');
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function seedState() {
    var names = [
      'Aarav Sharma', 'Rohan Verma', 'Kabir Mehta', 'Vikram Nair', 'Priya Patel',
      'Ananya Iyer', 'Siddharth Rao', 'Neha Kapoor', 'Arjun Malhotra', 'Karan Singh',
      'Sneha Joshi', 'Aditya Kulkarni', 'Ishaan Gupta', 'Pooja Deshmukh', 'Rahul Yadav',
      'Divya Menon', 'Varun Bansal', 'Riya Chatterjee', 'Manish Tiwari', 'Tanvi Saxena',
      'Nikhil Chauhan', 'Meera Krishnan', 'Deepak Aggarwal', 'Shruti Mishra', 'Harsh Vardhan',
      'Komal Bhatia', 'Pranav Dubey', 'Swati Hegde', 'Gaurav Soni', 'Aarti Sinha',
      'Yashwant Pawar', 'Nandini Bose', 'Rajesh Shetty', 'Kriti Jain', 'Abhishek Thakur',
      'Simran Kaur', 'Tushar Gokhale', 'Pallavi Sen', 'Vivek Choudhary', 'Devika Pillai'
    ];
    var goals = ['Muscle Gain', 'Fat Loss', 'Strength', 'Endurance'];
    var stations = ['treadmill', 'rack', 'mat', 'cable', 'dumbbell'];

    var members = names.map(function (name, idx) {
      var id = 'FZ-M' + String(idx + 1).padStart(3, '0');
      var phone = '98' + String(11004400 + idx * 137).slice(0, 8);
      var planKey = idx % 5 === 0 ? 'YEARLY' : (idx % 2 === 0 ? 'QUARTERLY' : 'MONTHLY');
      var plan = PLANS[planKey];
      var paid = true;
      var dueAmount = 0;
      var startOffset = -5 - (idx % 15);
      var endOffset = startOffset + plan.days;

      // 3 Expiring soon (2, 4, 6 days left)
      if (idx === 1) { startOffset = -88; endOffset = 2; planKey = 'QUARTERLY'; }
      else if (idx === 2) { startOffset = -86; endOffset = 4; planKey = 'QUARTERLY'; }
      else if (idx === 3) { startOffset = -24; endOffset = 6; planKey = 'MONTHLY'; }
      // 4 Pending / Expired / Unpaid totaling Rs 18,400
      else if (idx === 4) { startOffset = -95; endOffset = -5; planKey = 'QUARTERLY'; paid = false; dueAmount = 2499; }
      else if (idx === 5) { startOffset = -92; endOffset = -2; planKey = 'QUARTERLY'; paid = false; dueAmount = 2499; }
      else if (idx === 6) { startOffset = -3; endOffset = 362; planKey = 'YEARLY'; paid = false; dueAmount = 8499; }
      else if (idx === 7) { startOffset = -1; endOffset = 89; planKey = 'QUARTERLY'; paid = false; dueAmount = 4903; }

      var startDate = todayIso(startOffset);
      var expiryDate = todayIso(endOffset);
      var tpl = JSON.parse(JSON.stringify(WORKOUT_TEMPLATES['Push Day']));

      return {
        id: id,
        name: name,
        phone: phone,
        planKey: planKey,
        startDate: startDate,
        expiryDate: expiryDate,
        paid: paid,
        dueAmount: dueAmount,
        whatsappOptIn: true,
        goal: goals[idx % goals.length],
        weightKg: 62 + (idx % 22),
        heightCm: 165 + (idx % 18),
        station: stations[idx % stations.length],
        dietPlan: {
          enabled: true,
          calories: 2200,
          protein: 155,
          carbs: 240,
          fats: 65,
          meals: [
            { slot: 'Breakfast', text: '4 egg whites + oats + banana' },
            { slot: 'Lunch', text: '180g paneer/chicken + brown rice + salad' },
            { slot: 'Dinner', text: 'Grilled protein + steamed veggies' }
          ]
        },
        workoutPlan: {
          enabled: true,
          title: tpl.title,
          duration: tpl.duration,
          exercises: tpl.exercises,
          syncedAt: 'Today, 07:30 AM'
        }
      };
    });

    // 28 attendance check-ins today
    var attendance = [];
    var times = ['06:12 AM', '06:24 AM', '06:35 AM', '06:48 AM', '07:05 AM', '07:18 AM', '07:32 AM'];
    for (var i = 0; i < 28; i++) {
      var m = members[i === 4 || i === 5 ? i + 26 : i]; // keep 28 valid + 1 flagged demo below
      attendance.push({
        id: 'ATT-' + (100 + i),
        memberId: m.id,
        memberName: m.name,
        time: times[i % times.length],
        date: todayIso(0),
        status: m.paid && daysBetween(todayIso(0), m.expiryDate) >= 0 ? 'OPEN' : 'FLAGGED',
        station: m.station
      });
    }

    var payments = [
      { id: 'FZ-2026-841', memberId: 'FZ-M001', memberName: 'Aarav Sharma', planKey: 'QUARTERLY', amount: 2499, method: 'UPI', date: todayIso(0), time: '08:15 AM' },
      { id: 'FZ-2026-840', memberId: 'FZ-M009', memberName: 'Arjun Malhotra', planKey: 'YEARLY', amount: 8499, method: 'UPI', date: todayIso(-1), time: '06:40 PM' },
      { id: 'FZ-2026-839', memberId: 'FZ-M012', memberName: 'Aditya Kulkarni', planKey: 'QUARTERLY', amount: 2499, method: 'CASH', date: todayIso(-1), time: '11:20 AM' },
      { id: 'FZ-2026-838', memberId: 'FZ-M016', memberName: 'Divya Menon', planKey: 'MONTHLY', amount: 999, method: 'UPI', date: todayIso(-2), time: '07:05 AM' }
    ];

    return {
      role: 'owner',
      tab: 'dashboard',
      memberTab: 'm-home',
      memberFilter: 'all',
      memberSearch: '',
      selectedMemberId: 'FZ-M001',
      trainerMemberId: 'FZ-M001',
      baseRevenue: 120000 - 14496, // so total revenue starts at Rs 1.2L (1,20,000)
      weeklyRevenue: [
        { day: 'MON', collected: 14500, target: 16000 },
        { day: 'TUE', collected: 17200, target: 16000 },
        { day: 'WED', collected: 15800, target: 16000 },
        { day: 'THU', collected: 19400, target: 16000 },
        { day: 'FRI', collected: 16900, target: 16000 },
        { day: 'SAT', collected: 21500, target: 18000 },
        { day: 'SUN', collected: 14700, target: 15000 }
      ],
      selectedChartDay: 5,
      lastDoorEvent: {
        allowed: true,
        memberName: 'Aarav Sharma',
        memberId: 'FZ-M001',
        message: 'Membership active · Door unlocked',
        time: '08:16 AM'
      },
      members: members,
      attendance: attendance,
      payments: payments
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return seedState();
  }

  var state = loadState();
  if (!state.memberTab) state.memberTab = 'm-home';
  if (state.role === 'trainer') state.role = 'owner';

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function getMemberStatus(m) {
    var left = daysBetween(todayIso(0), m.expiryDate);
    if (!m.paid) return { code: 'UNPAID', label: 'NOT PAID', badge: 'badge-red', left: left };
    if (left < 0) return { code: 'EXPIRED', label: 'EXPIRED', badge: 'badge-red', left: left };
    if (left <= 7) return { code: 'EXPIRING', label: left + 'D LEFT', badge: 'badge-amber', left: left };
    return { code: 'ACTIVE', label: 'ACTIVE', badge: 'badge-green', left: left };
  }

  function getMetrics() {
    var totalMembers = state.members.length;
    var today = todayIso(0);
    var todayAtt = state.attendance.filter(function (a) { return a.date === today; });
    var uniquePresent = {};
    todayAtt.forEach(function (a) { uniquePresent[a.memberId] = true; });
    var presentCount = Object.keys(uniquePresent).length;
    var attPct = totalMembers ? Math.round((presentCount / totalMembers) * 100) : 0;

    var collected = state.baseRevenue + state.payments.reduce(function (sum, p) { return sum + (Number(p.amount) || 0); }, 0);
    var pendingMembers = state.members.filter(function (m) {
      var st = getMemberStatus(m);
      return st.code === 'UNPAID' || st.code === 'EXPIRED';
    });
    var pendingAmount = pendingMembers.reduce(function (sum, m) {
      return sum + (m.dueAmount > 0 ? m.dueAmount : PLANS[m.planKey].price);
    }, 0);

    return {
      totalMembers: totalMembers,
      presentCount: presentCount,
      attPct: attPct,
      collected: collected,
      pendingCount: pendingMembers.length,
      pendingAmount: pendingAmount,
      pendingMembers: pendingMembers
    };
  }

  var toastTimer = null;
  function showToast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.add('hidden');
    }, 2600);
  }

  function openModal(html) {
    var backdrop = document.getElementById('modalBackdrop');
    var sheet = document.getElementById('modalSheet');
    sheet.innerHTML = html;
    backdrop.classList.remove('hidden');
    backdrop.setAttribute('aria-hidden', 'false');
  }

  function closeModal() {
    var backdrop = document.getElementById('modalBackdrop');
    backdrop.classList.add('hidden');
    backdrop.setAttribute('aria-hidden', 'true');
    document.getElementById('modalSheet').innerHTML = '';
  }

  document.getElementById('modalBackdrop').addEventListener('click', function (e) {
    if (e.target.id === 'modalBackdrop') closeModal();
  });

  window.handleAndroidBack = function () {
    var backdrop = document.getElementById('modalBackdrop');
    if (!backdrop.classList.contains('hidden')) {
      closeModal();
      return true;
    }
    if (state.role === 'member' && state.memberTab !== 'm-home') {
      state.memberTab = 'm-home';
      render();
      return true;
    }
    if (state.role !== 'owner') {
      state.role = 'owner';
      render();
      return true;
    }
    if (state.tab !== 'dashboard') {
      state.tab = 'dashboard';
      render();
      return true;
    }
    return false;
  };

  function findMember(id) {
    return state.members.find(function (m) { return m.id === id; });
  }

  // ---- OWNER: DASHBOARD ----
  function renderDashboard() {
    var m = getMetrics();
    var maxChart = Math.max.apply(null, state.weeklyRevenue.map(function (d) { return Math.max(d.collected, d.target); }));
    var selDay = state.weeklyRevenue[state.selectedChartDay] || state.weeklyRevenue[5];

    var alertHtml = '';
    if (m.pendingCount > 0) {
      alertHtml =
        '<div class="fz-alert-banner" data-action="goto-unpaid">' +
          '<div>' +
            '<strong>' + m.pendingCount + ' Expired / Unpaid Members (' + formatRs(m.pendingAmount) + ' due)</strong>' +
            '<span>Tap to review dues & send instant WhatsApp reminders</span>' +
          '</div>' +
          '<span class="fz-badge badge-red">FIX NOW</span>' +
        '</div>';
    }

    var barsHtml = state.weeklyRevenue.map(function (item, idx) {
      var h = Math.max(12, Math.round((item.collected / maxChart) * 88));
      return (
        '<div class="fz-bar-col ' + (idx === state.selectedChartDay ? 'selected' : '') + '" data-chart-day="' + idx + '">' +
          '<div class="fz-bar-track"><div class="fz-bar-fill" style="height:' + h + 'px"></div></div>' +
          '<span class="fz-bar-day">' + item.day + '</span>' +
        '</div>'
      );
    }).join('');

    return (
      '<div class="fz-kpi-grid">' +
        '<div class="fz-kpi" data-goto="members">' +
          '<div class="fz-kpi-top"><span class="fz-kpi-label">MEMBERS</span><span class="fz-badge badge-green">ACTIVE</span></div>' +
          '<div class="fz-kpi-val">' + m.totalMembers + '</div>' +
          '<div class="fz-kpi-foot">' + (m.totalMembers - m.pendingCount) + ' active plans</div>' +
        '</div>' +
        '<div class="fz-kpi" data-goto="checkin">' +
          '<div class="fz-kpi-top"><span class="fz-kpi-label">ATTENDANCE</span><span class="fz-badge badge-blue">' + m.attPct + '%</span></div>' +
          '<div class="fz-kpi-val">' + m.presentCount + '</div>' +
          '<div class="fz-kpi-foot">Checked in today</div>' +
        '</div>' +
        '<div class="fz-kpi" data-goto="payments">' +
          '<div class="fz-kpi-top"><span class="fz-kpi-label">REVENUE</span><span class="fz-badge badge-green">+12%</span></div>' +
          '<div class="fz-kpi-val">' + formatRs(m.collected) + '</div>' +
          '<div class="fz-kpi-foot">UPI & Cash collected</div>' +
        '</div>' +
        '<div class="fz-kpi" data-action="goto-unpaid">' +
          '<div class="fz-kpi-top"><span class="fz-kpi-label">PENDING</span><span class="fz-badge badge-red">' + m.pendingCount + ' DUE</span></div>' +
          '<div class="fz-kpi-val">' + formatRs(m.pendingAmount) + '</div>' +
          '<div class="fz-kpi-foot">Expired / unpaid</div>' +
        '</div>' +
      '</div>' +

      alertHtml +

      '<div class="fz-quick-grid">' +
        '<button class="fz-quick-btn" data-action="new-member">' +
          '<div class="fz-quick-icon" style="background:#ECFDF5;color:#059669">+</div>' +
          '<span>Add Member</span>' +
        '</button>' +
        '<button class="fz-quick-btn" data-goto="checkin">' +
          '<div class="fz-quick-icon" style="background:#EFF6FF;color:#1D4ED8">QR</div>' +
          '<span>Scan Entry</span>' +
        '</button>' +
        '<button class="fz-quick-btn" data-goto="payments">' +
          '<div class="fz-quick-icon" style="background:#FFFBEB;color:#B45309">Rs</div>' +
          '<span>Collect Fee</span>' +
        '</button>' +
        '<button class="fz-quick-btn" data-goto="alerts">' +
          '<div class="fz-quick-icon" style="background:#E7F8EE;color:#075E54">WA</div>' +
          '<span>WhatsApp</span>' +
        '</button>' +
      '</div>' +

      '<div class="fz-card">' +
        '<div class="fz-card-head">' +
          '<div>' +
            '<div class="fz-card-title">Weekly Revenue</div>' +
            '<div class="fz-card-sub">' + selDay.day + ': ' + formatRs(selDay.collected) + ' collected (Target ' + formatRs(selDay.target) + ')</div>' +
          '</div>' +
          '<span class="fz-badge badge-green">COLLECTED</span>' +
        '</div>' +
        '<div class="fz-chart-bars">' + barsHtml + '</div>' +
      '</div>'
    );
  }

  // ---- OWNER: MEMBERS ----
  function renderMembers() {
    var q = state.memberSearch.trim().toLowerCase();
    var filtered = state.members.filter(function (m) {
      var st = getMemberStatus(m);
      if (state.memberFilter === 'active' && st.code !== 'ACTIVE') return false;
      if (state.memberFilter === 'expiring' && st.code !== 'EXPIRING') return false;
      if (state.memberFilter === 'unpaid' && st.code !== 'UNPAID' && st.code !== 'EXPIRED') return false;
      if (q && m.name.toLowerCase().indexOf(q) === -1 && m.phone.indexOf(q) === -1 && m.id.toLowerCase().indexOf(q) === -1) return false;
      return true;
    });

    var counts = { all: state.members.length, active: 0, expiring: 0, unpaid: 0 };
    state.members.forEach(function (m) {
      var c = getMemberStatus(m).code;
      if (c === 'ACTIVE') counts.active++;
      else if (c === 'EXPIRING') counts.expiring++;
      else counts.unpaid++;
    });

    var cards = filtered.slice(0, 40).map(function (m) {
      var st = getMemberStatus(m);
      var plan = PLANS[m.planKey];
      var totalDays = Math.max(1, daysBetween(m.startDate, m.expiryDate));
      var elapsed = Math.max(0, Math.min(totalDays, daysBetween(m.startDate, todayIso(0))));
      var pct = Math.round((elapsed / totalDays) * 100);
      var barClass = st.code === 'EXPIRING' ? 'expiring' : (st.code === 'UNPAID' || st.code === 'EXPIRED' ? 'expired' : '');
      var daysLabel = st.left >= 0 ? (st.left + ' DAYS LEFT') : (Math.abs(st.left) + 'D OVERDUE');

      return (
        '<div class="fz-member-card">' +
          '<div class="fz-member-top">' +
            '<div class="fz-member-info">' +
              '<div class="fz-avatar ' + barClass + '">' + esc(initials(m.name)) + '</div>' +
              '<div>' +
                '<div style="font-weight:800;font-size:14px">' + esc(m.name) + '</div>' +
                '<div style="font-size:11px;color:var(--muted)">' + esc(m.id) + ' · +91 ' + esc(m.phone) + ' · ' + plan.label.toUpperCase() + '</div>' +
              '</div>' +
            '</div>' +
            '<span class="fz-badge ' + st.badge + '">' + st.label + '</span>' +
          '</div>' +
          '<div class="fz-progress-wrap">' +
            '<div class="fz-progress-track"><div class="fz-progress-fill ' + barClass + '" style="width:' + pct + '%"></div></div>' +
            '<div class="fz-progress-meta">' +
              '<span>START ' + formatDateShort(m.startDate) + '</span>' +
              '<span>' + daysLabel + '</span>' +
              '<span>EXP ' + formatDateShort(m.expiryDate) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="fz-member-actions">' +
            '<button class="fz-btn fz-btn-sm ' + (st.code === 'ACTIVE' ? 'fz-btn-soft' : 'fz-btn-primary') + '" data-pay-member="' + m.id + '">' +
              (m.paid ? 'Renew' : 'Collect ' + formatRs(m.dueAmount || plan.price)) +
            '</button>' +
            '<button class="fz-btn fz-btn-sm fz-btn-soft" data-wa-member="' + m.id + '">WhatsApp</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<div style="display:flex;gap:8px;align-items:center">' +
        '<input id="memberSearchInput" class="fz-input" placeholder="Search name, phone, or ID..." value="' + esc(state.memberSearch) + '"/>' +
        '<button class="fz-btn fz-btn-primary" style="white-space:nowrap" data-action="new-member">+ Add</button>' +
      '</div>' +
      '<div class="fz-chips">' +
        '<button class="fz-chip ' + (state.memberFilter === 'all' ? 'active' : '') + '" data-filter="all">All (' + counts.all + ')</button>' +
        '<button class="fz-chip ' + (state.memberFilter === 'active' ? 'active' : '') + '" data-filter="active">Active (' + counts.active + ')</button>' +
        '<button class="fz-chip ' + (state.memberFilter === 'expiring' ? 'active' : '') + '" data-filter="expiring">Expiring (' + counts.expiring + ')</button>' +
        '<button class="fz-chip ' + (state.memberFilter === 'unpaid' ? 'active' : '') + '" data-filter="unpaid">Unpaid / Expired (' + counts.unpaid + ')</button>' +
      '</div>' +
      (cards || '<div class="fz-card" style="text-align:center;color:var(--muted)">No matching members found.</div>')
    );
  }

  // ---- OWNER: PERMANENT GYM GATE QR & AUTO ATTENDANCE ----
  function renderCheckin() {
    var evt = state.lastDoorEvent;
    var today = todayIso(0);
    var logs = state.attendance.filter(function (a) { return a.date === today; }).slice(0, 15);
    var logsHtml = logs.map(function (a) {
      return (
        '<div class="fz-receipt-row" style="align-items:center">' +
          '<div>' +
            '<div style="font-weight:700;font-size:13px">' + esc(a.memberName) + '</div>' +
            '<div style="font-size:11px;color:var(--muted)">' + esc(a.memberId) + ' · ' + esc(a.time) + '</div>' +
          '</div>' +
          '<span class="fz-badge ' + (a.status === 'OPEN' ? 'badge-green' : 'badge-red') + '">' +
            (a.status === 'OPEN' ? 'CHECKED IN' : 'BLOCKED · DUE') +
          '</span>' +
        '</div>'
      );
    }).join('');

    return (
      '<div class="fz-card">' +
        '<div class="fz-card-head">' +
          '<div>' +
            '<div class="fz-card-title">Permanent Gym Gate QR</div>' +
            '<div class="fz-card-sub">Print & stick this single QR at your gym entrance</div>' +
          '</div>' +
          '<span class="fz-badge badge-green">PERMANENT</span>' +
        '</div>' +
        '<div class="fz-qr-box">' +
          window.FitZoneQR.toSvg(GYM_GATE_QR, 176, '#141B29') +
          '<div style="font-weight:800;font-size:13px">FitZone Gym · Main Entrance</div>' +
          '<div style="font-size:11px;color:var(--muted);text-align:center">Members scan this one QR from their Member Phone app to check in automatically</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;margin-top:4px">' +
            '<button class="fz-btn fz-btn-primary fz-btn-sm" data-action="print-gate-qr">Print Gate Poster</button>' +
            '<button class="fz-btn fz-btn-soft fz-btn-sm" data-action="share-gate-qr">Share Gate Code</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="fz-door-card ' + (evt.allowed ? '' : 'denied') + '">' +
        '<div>' +
          '<div style="font-size:10px;font-weight:800;letter-spacing:0.08em;color:' + (evt.allowed ? '#059669' : '#DC2626') + '">LAST GATE SCAN · ' + (evt.allowed ? 'OPEN' : 'DENIED') + '</div>' +
          '<div style="font-weight:800;font-size:15px;margin-top:2px">' + esc(evt.memberName) + ' (' + esc(evt.memberId) + ')</div>' +
          '<div style="font-size:12px;color:var(--muted)">' + esc(evt.message) + ' · ' + esc(evt.time) + '</div>' +
        '</div>' +
        '<div class="fz-badge ' + (evt.allowed ? 'badge-green' : 'badge-red') + '" style="font-size:12px;padding:7px 11px">' +
          (evt.allowed ? 'OPEN ✓' : 'STOP !') +
        '</div>' +
      '</div>' +

      '<div class="fz-card">' +
        '<div class="fz-card-head">' +
          '<div>' +
            '<div class="fz-card-title">Staff Check-In Tools</div>' +
            '<div class="fz-card-sub">Manual check-in if a member forgot their phone</div>' +
          '</div>' +
          '<button class="fz-btn fz-btn-soft fz-btn-sm" data-action="manual-checkin">Manual ID</button>' +
        '</div>' +
        '<div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px">TEST MEMBER GATE CHECK-IN</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
          '<button class="fz-btn fz-btn-sm fz-btn-soft" data-sim-checkin="FZ-M001">Active (Aarav)</button>' +
          '<button class="fz-btn fz-btn-sm fz-btn-soft" data-sim-checkin="FZ-M002">Expiring (Rohan)</button>' +
          '<button class="fz-btn fz-btn-sm fz-btn-coral" data-sim-checkin="FZ-M005">Unpaid (Priya)</button>' +
        '</div>' +
      '</div>' +

      '<div class="fz-card">' +
        '<div class="fz-card-head">' +
          '<div class="fz-card-title">Auto Attendance Today</div>' +
          '<span class="fz-badge badge-blue">' + logs.length + ' LOGS</span>' +
        '</div>' +
        logsHtml +
      '</div>'
    );
  }

  // ---- OWNER: PAYMENTS & RECEIPTS ----
  function renderPayments() {
    var m = getMetrics();
    var duesHtml = m.pendingMembers.map(function (mem) {
      var amt = mem.dueAmount || PLANS[mem.planKey].price;
      return (
        '<div class="fz-receipt-row" style="align-items:center">' +
          '<div>' +
            '<div style="font-weight:700">' + esc(mem.name) + '</div>' +
            '<div style="font-size:11px;color:#DC2626">' + PLANS[mem.planKey].label + ' · ' + formatRs(amt) + ' due</div>' +
          '</div>' +
          '<button class="fz-btn fz-btn-sm fz-btn-coral" data-pay-member="' + mem.id + '">Collect</button>' +
        '</div>'
      );
    }).join('');

    var txHtml = state.payments.slice(0, 15).map(function (p) {
      return (
        '<div class="fz-receipt-row" style="align-items:center;cursor:pointer" data-view-receipt="' + p.id + '">' +
          '<div>' +
            '<div style="font-weight:700">' + esc(p.memberName) + '</div>' +
            '<div style="font-size:11px;color:var(--muted)">' + esc(p.id) + ' · ' + esc(p.method) + ' · ' + formatDateShort(p.date) + '</div>' +
          '</div>' +
          '<div style="text-align:right">' +
            '<div style="font-weight:800;color:var(--emerald-dark)">+' + formatRs(p.amount) + '</div>' +
            '<div style="font-size:10px;color:var(--muted)">Tap for receipt</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<div class="fz-card">' +
        '<div class="fz-card-head">' +
          '<div>' +
            '<div class="fz-card-title">Pending Dues</div>' +
            '<div class="fz-card-sub">Collect via UPI or Cash with instant receipt</div>' +
          '</div>' +
          '<span class="fz-badge badge-red">' + m.pendingCount + ' DUE</span>' +
        '</div>' +
        (duesHtml || '<div style="font-size:12px;color:var(--emerald-dark);font-weight:700">All member dues are cleared!</div>') +
      '</div>' +

      '<div class="fz-card">' +
        '<div class="fz-card-head">' +
          '<div class="fz-card-title">Recent Receipts</div>' +
          '<span class="fz-badge badge-green">' + formatRs(m.collected) + ' TOTAL</span>' +
        '</div>' +
        txHtml +
      '</div>'
    );
  }

  // ---- OWNER: WHATSAPP ALERTS & 1-TAP RENEWAL ----
  function renderAlerts() {
    var watch = state.members.filter(function (m) {
      var st = getMemberStatus(m);
      return st.code !== 'ACTIVE';
    });
    var featured = watch[0] || state.members[1];
    var fStatus = getMemberStatus(featured);
    var fPlan = PLANS[featured.planKey];
    var daysMsg = fStatus.left >= 0 ? ('Ends in ' + fStatus.left + ' days') : ('Expired ' + Math.abs(fStatus.left) + ' days ago');

    var listHtml = watch.map(function (mem) {
      var st = getMemberStatus(mem);
      var plan = PLANS[mem.planKey];
      return (
        '<div class="fz-receipt-row" style="align-items:center">' +
          '<div>' +
            '<div style="font-weight:700">' + esc(mem.name) + '</div>' +
            '<div style="font-size:11px;color:var(--muted)">' + plan.label + ' · ' + (st.left >= 0 ? st.left + ' days left' : 'Overdue') + '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px">' +
            '<button class="fz-btn fz-btn-sm fz-btn-wa" data-wa-member="' + mem.id + '">WhatsApp</button>' +
            '<button class="fz-btn fz-btn-sm fz-btn-primary" data-quick-renew="' + mem.id + '">1-Tap Renew</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<div class="fz-wa-card">' +
        '<div class="fz-wa-head">' +
          '<div style="display:flex;align-items:center;gap:8px">' +
            '<div style="width:28px;height:28px;border-radius:50%;background:#10B981;display:grid;place-items:center;font-weight:800;font-size:11px">FZ</div>' +
            '<div><div style="font-weight:800;font-size:13px">FitZone Gym</div><div style="font-size:10px;opacity:0.8">WhatsApp Auto-Reminder Preview</div></div>' +
          '</div>' +
          '<span class="fz-badge badge-green">ONLINE</span>' +
        '</div>' +
        '<div class="fz-wa-body">' +
          '<div class="fz-wa-bubble">' +
            '<div style="font-weight:800;color:#DC2626;font-size:12px">Membership expiring · ' + esc(featured.name) + '</div>' +
            '<div style="font-size:12px;margin-top:3px">' + daysMsg + '. Renew now and keep your workout streak going.</div>' +
          '</div>' +
          '<div class="fz-wa-bubble">' +
            '<div style="display:flex;justify-content:space-between;align-items:center">' +
              '<span class="fz-badge badge-red">' + fPlan.label.toUpperCase() + '</span>' +
              '<strong style="font-size:15px">' + formatRs(fPlan.price) + '</strong>' +
            '</div>' +
            '<div style="font-size:11px;color:var(--muted);margin:6px 0 8px">' + fPlan.desc + ', starts right after today. Tap RENEW below.</div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
              '<button class="fz-btn fz-btn-primary fz-btn-sm" data-quick-renew="' + featured.id + '">1-Tap Renew ✓</button>' +
              '<button class="fz-btn fz-btn-wa fz-btn-sm" data-wa-member="' + featured.id + '">Send WhatsApp</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="fz-card">' +
        '<div class="fz-card-head">' +
          '<div class="fz-card-title">Expiring & Unpaid Queue</div>' +
          '<span class="fz-badge badge-amber">' + watch.length + ' MEMBERS</span>' +
        '</div>' +
        (listHtml || '<div style="font-size:12px;color:var(--emerald-dark);font-weight:700">No expiring or unpaid memberships!</div>') +
      '</div>'
    );
  }

  // ---- MEMBER PHONE MODE ----
  function renderMemberMode() {
    var m = findMember(state.selectedMemberId) || state.members[0];
    var st = getMemberStatus(m);
    var plan = PLANS[m.planKey];
    var opts = state.members.slice(0, 12).map(function (mem) {
      return '<option value="' + mem.id + '" ' + (mem.id === m.id ? 'selected' : '') + '>' + esc(mem.name) + ' (' + mem.id + ')</option>';
    }).join('');

    var totalDays = Math.max(1, daysBetween(m.startDate, m.expiryDate));
    var elapsed = Math.max(0, Math.min(totalDays, daysBetween(m.startDate, todayIso(0))));
    var pct = Math.round((elapsed / totalDays) * 100);
    var remainPct = st.left <= 0 ? 10 : Math.max(12, Math.min(100, Math.round((st.left / totalDays) * 100)));
    var ringR = 31;
    var ringCirc = 2 * Math.PI * ringR;
    var ringOffset = ringCirc * (1 - remainPct / 100);
    var ringColor = st.code === 'EXPIRING' ? '#FBBF24' : (st.code === 'UNPAID' || st.code === 'EXPIRED' ? '#FB7185' : '#2FE29B');
    var cardThemeClass = st.code === 'EXPIRING' ? 'is-expiring' : (st.code === 'UNPAID' || st.code === 'EXPIRED' ? 'is-expired' : '');
    var ringStatusText = st.code === 'ACTIVE' ? 'ACTIVE' : (st.code === 'EXPIRING' ? 'EXPIRING' : st.label);
    var daysRightText = st.left >= 0 ? (st.left + ' DAYS') : (Math.abs(st.left) + 'D DUE');

    var exercisesHtml = m.workoutPlan.exercises.map(function (ex, idx) {
      return (
        '<div class="fz-ex-row ' + (ex.done ? 'done' : '') + '" style="cursor:pointer" data-toggle-ex="' + idx + '">' +
          '<div style="display:flex;align-items:center;gap:8px">' +
            '<span style="width:18px;height:18px;border-radius:6px;border:2px solid var(--emerald);display:grid;place-items:center;font-size:11px;background:' + (ex.done ? 'var(--emerald)' : '#fff') + ';color:#fff">' + (ex.done ? '✓' : '') + '</span>' +
            '<strong>' + esc(ex.name) + '</strong>' +
          '</div>' +
          '<span class="fz-badge badge-gray">' + esc(ex.sets) + '</span>' +
        '</div>'
      );
    }).join('');

    var lastCheckin = state.attendance.find(function (a) {
      return a.memberId === m.id && a.date === todayIso(0);
    });
    var checkinBanner = '';
    if (lastCheckin) {
      var ok = lastCheckin.status === 'OPEN';
      checkinBanner =
        '<div class="fz-door-card ' + (ok ? '' : 'denied') + '" style="margin-bottom:10px">' +
          '<div>' +
            '<div style="font-size:10px;font-weight:800;letter-spacing:0.08em;color:' + (ok ? '#059669' : '#DC2626') + '">' +
              (ok ? 'CHECKED IN TODAY ✓' : 'ENTRY DENIED · PAYMENT DUE') +
            '</div>' +
            '<div style="font-size:12px;font-weight:700;margin-top:2px">' + esc(m.name) + ' · ' + esc(lastCheckin.time) + '</div>' +
          '</div>' +
          '<span class="fz-badge ' + (ok ? 'badge-green' : 'badge-red') + '">' + (ok ? 'OPEN' : 'DUE') + '</span>' +
        '</div>';
    }

    var switcherCard =
      '<div class="fz-card">' +
        '<div class="fz-field" style="margin-bottom:0">' +
          '<label class="fz-label">Viewing Member Phone As</label>' +
          '<select id="memberPhoneSelect" class="fz-select">' + opts + '</select>' +
        '</div>' +
      '</div>';

    var athleteHeroCard =
      '<div class="fz-athlete-card ' + cardThemeClass + '">' +
        '<div class="fz-athlete-top">' +
          '<div>' +
            '<div class="fz-athlete-eyebrow">ATHLETE PROFILE</div>' +
            '<div class="fz-athlete-name">' + esc(m.name) + '</div>' +
            '<div class="fz-athlete-goal">' + esc(m.goal) + '</div>' +
          '</div>' +
          '<div class="fz-ring-wrap">' +
            '<svg viewBox="0 0 76 76">' +
              '<circle cx="38" cy="38" r="' + ringR + '" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="6"/>' +
              '<circle cx="38" cy="38" r="' + ringR + '" fill="none" stroke="' + ringColor + '" stroke-width="6" stroke-linecap="round" ' +
                'stroke-dasharray="' + ringCirc.toFixed(1) + '" stroke-dashoffset="' + ringOffset.toFixed(1) + '"/>' +
            '</svg>' +
            '<span class="fz-ring-pill">' + esc(ringStatusText) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="fz-athlete-glass">' +
          '<div class="fz-athlete-mem-row">' +
            '<div class="fz-athlete-mem-left">' +
              '<span class="fz-athlete-mem-label">MEMBERSHIP</span>' +
              '<span class="fz-athlete-plan-pill">' + plan.label.toUpperCase() + '</span>' +
            '</div>' +
            '<span class="fz-athlete-days">' + esc(daysRightText) + '</span>' +
          '</div>' +
          '<div class="fz-athlete-bar"><div class="fz-athlete-bar-fill" style="width:' + pct + '%"></div></div>' +
          '<div class="fz-athlete-dates">' +
            '<span>' + esc(formatDateShort(m.startDate).toUpperCase()) + '</span>' +
            '<span>' + esc(formatDateShort(m.expiryDate).toUpperCase()) + '</span>' +
          '</div>' +
        '</div>' +
        '<button class="fz-btn fz-btn-sm fz-btn-block" data-pay-member="' + m.id + '" ' +
          'style="margin-top:11px;background:rgba(255,255,255,0.16);color:#fff;border:1px solid rgba(255,255,255,0.28)">' +
          (m.paid ? ('Renew ' + plan.label + ' (' + formatRs(plan.price) + ')') : ('Pay Due Now (' + formatRs(m.dueAmount || plan.price) + ')')) +
        '</button>' +
      '</div>';

    var planCard =
      '<div class="fz-card">' +
        '<div class="fz-card-head">' +
          '<div>' +
            '<div class="fz-card-title">My Plan · Today</div>' +
            '<div class="fz-card-sub">By your trainer · Synced ' + esc(m.workoutPlan.syncedAt) + '</div>' +
          '</div>' +
          '<span class="fz-badge badge-green">SYNCED ✓</span>' +
        '</div>' +
        (m.dietPlan.enabled
          ? '<div style="padding:11px;border-radius:14px;background:var(--emerald-soft);border:1px solid #A7F3D0;margin-bottom:10px">' +
              '<div style="display:flex;justify-content:space-between;align-items:center">' +
                '<strong style="font-size:13px">Diet Plan · ' + m.dietPlan.calories + ' kcal/day</strong>' +
                '<span class="fz-badge badge-green">NEW</span>' +
              '</div>' +
              '<div style="font-size:11px;color:var(--emerald-dark);margin-top:4px">Protein ' + m.dietPlan.protein + 'g · Carbs ' + m.dietPlan.carbs + 'g · Fats ' + m.dietPlan.fats + 'g</div>' +
              '<div style="font-size:11px;color:var(--text);margin-top:6px">' +
                m.dietPlan.meals.map(function (ml) { return '<div><strong>' + esc(ml.slot) + ':</strong> ' + esc(ml.text) + '</div>'; }).join('') +
              '</div>' +
            '</div>'
          : '') +
        (m.workoutPlan.enabled
          ? '<div>' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
                '<strong style="font-size:13px">' + esc(m.workoutPlan.title) + ' (' + esc(m.workoutPlan.duration) + ')</strong>' +
                '<span class="fz-badge badge-red">TODAY</span>' +
              '</div>' +
              exercisesHtml +
            '</div>'
          : '<div style="font-size:12px;color:var(--muted)">No workout assigned yet.</div>') +
      '</div>';

    if (state.memberTab === 'm-plan') {
      return switcherCard + planCard;
    }

    if (state.memberTab === 'm-scan') {
      var memLogs = state.attendance.filter(function (a) { return a.memberId === m.id; }).slice(0, 8);
      var memLogsHtml = memLogs.map(function (a) {
        return (
          '<div class="fz-receipt-row" style="align-items:center">' +
            '<div><strong>' + formatDateShort(a.date) + '</strong> <span style="font-size:11px;color:var(--muted)">· ' + esc(a.time) + '</span></div>' +
            '<span class="fz-badge ' + (a.status === 'OPEN' ? 'badge-green' : 'badge-red') + '">' + (a.status === 'OPEN' ? 'CHECKED IN' : 'DENIED') + '</span>' +
          '</div>'
        );
      }).join('');
      return (
        switcherCard +
        checkinBanner +
        '<div class="fz-card">' +
          '<div class="fz-card-head"><div class="fz-card-title">My Check-In History</div><span class="fz-badge badge-blue">' + memLogs.length + ' VISITS</span></div>' +
          (memLogsHtml || '<div style="font-size:12px;color:var(--muted)">No check-ins recorded yet.</div>') +
        '</div>'
      );
    }

    if (state.memberTab === 'm-bills') {
      var myReceipts = state.payments.filter(function (p) { return p.memberId === m.id; });
      var recHtml = myReceipts.map(function (p) {
        return (
          '<div class="fz-receipt-row" style="align-items:center;cursor:pointer" data-view-receipt="' + p.id + '">' +
            '<div><div style="font-weight:700">' + esc(p.id) + ' · ' + esc(p.planKey) + '</div><div style="font-size:11px;color:var(--muted)">' + formatDateShort(p.date) + ' · ' + esc(p.method) + '</div></div>' +
            '<strong style="color:var(--emerald-dark)">' + formatRs(p.amount) + '</strong>' +
          '</div>'
        );
      }).join('');
      return (
        switcherCard +
        athleteHeroCard +
        '<div class="fz-card">' +
          '<div class="fz-card-head"><div class="fz-card-title">My Receipts & Invoices</div><span class="fz-badge badge-green">' + myReceipts.length + ' PAID</span></div>' +
          (recHtml || '<div style="font-size:12px;color:var(--muted)">No receipts yet. Tap Renew above to pay via UPI or Cash.</div>') +
        '</div>'
      );
    }

    if (state.memberTab === 'm-profile') {
      return (
        switcherCard +
        athleteHeroCard +
        '<div class="fz-card">' +
          '<div class="fz-card-head"><div class="fz-card-title">Athlete Details</div><span class="fz-badge ' + st.badge + '">' + st.label + '</span></div>' +
          '<div class="fz-receipt-row"><span>Member ID</span><strong>' + esc(m.id) + '</strong></div>' +
          '<div class="fz-receipt-row"><span>Phone</span><strong>+91 ' + esc(m.phone) + '</strong></div>' +
          '<div class="fz-receipt-row"><span>Training Goal</span><strong>' + esc(m.goal) + '</strong></div>' +
          '<div class="fz-receipt-row"><span>Body Stats</span><strong>' + m.weightKg + ' kg · ' + m.heightCm + ' cm</strong></div>' +
          '<button class="fz-btn fz-btn-wa fz-btn-block" style="margin-top:12px" data-wa-member="' + m.id + '">Message FitZone Support on WhatsApp</button>' +
        '</div>'
      );
    }

    return switcherCard + athleteHeroCard + checkinBanner + planCard;
  }

  // ---- MODALS ----
  function openNewMemberModal() {
    var selectedPlan = 'QUARTERLY';
    var start = todayIso(0);
    var exp = addDaysIso(start, PLANS[selectedPlan].days);

    openModal(
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
        '<div><div style="font-weight:800;font-size:16px">New Member</div><div style="font-size:12px;color:var(--muted)">Create plan in seconds</div></div>' +
        '<button class="fz-btn fz-btn-sm fz-btn-soft" data-close-modal>Close</button>' +
      '</div>' +
      '<div class="fz-field"><label class="fz-label">Full Name</label><input id="nmName" class="fz-input" placeholder="e.g. Aman Sharma"/></div>' +
      '<div class="fz-field"><label class="fz-label">WhatsApp Phone</label><input id="nmPhone" type="tel" class="fz-input" placeholder="10-digit mobile number"/></div>' +
      '<div class="fz-field"><label class="fz-label">Select Plan</label>' +
        '<div class="fz-plan-grid">' +
          Object.keys(PLANS).map(function (k) {
            var p = PLANS[k];
            return '<div class="fz-plan-option ' + (k === selectedPlan ? 'active' : '') + '" data-pick-plan="' + k + '">' +
              '<div class="fz-plan-name">' + k + '</div>' +
              '<div class="fz-plan-price">Rs ' + p.price.toLocaleString('en-IN') + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
        '<div class="fz-field"><label class="fz-label">Start Date</label><input id="nmStart" type="date" class="fz-input" value="' + start + '"/></div>' +
        '<div class="fz-field"><label class="fz-label">Expiry Date</label><input id="nmExpiry" type="date" class="fz-input" value="' + exp + '"/></div>' +
      '</div>' +
      '<input type="hidden" id="nmPlanKey" value="' + selectedPlan + '"/>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px">' +
        '<button class="fz-btn fz-btn-soft" id="nmSaveUnpaid">Save as Unpaid</button>' +
        '<button class="fz-btn fz-btn-primary" id="nmSaveAndPay">Save & Pay ✓</button>' +
      '</div>'
    );

    var modal = document.getElementById('modalSheet');
    modal.querySelectorAll('[data-pick-plan]').forEach(function (el) {
      el.addEventListener('click', function () {
        var pk = el.getAttribute('data-pick-plan');
        modal.querySelectorAll('[data-pick-plan]').forEach(function (o) { o.classList.remove('active'); });
        el.classList.add('active');
        document.getElementById('nmPlanKey').value = pk;
        var stVal = document.getElementById('nmStart').value || todayIso(0);
        document.getElementById('nmExpiry').value = addDaysIso(stVal, PLANS[pk].days);
      });
    });

    function createMember(paidNow) {
      var name = document.getElementById('nmName').value.trim();
      var phone = document.getElementById('nmPhone').value.replace(/\D/g, '').slice(-10) || '9811009988';
      var pk = document.getElementById('nmPlanKey').value;
      var stVal = document.getElementById('nmStart').value || todayIso(0);
      var exVal = document.getElementById('nmExpiry').value || addDaysIso(stVal, PLANS[pk].days);
      if (!name) {
        showToast('Please enter member name');
        return;
      }
      var id = 'FZ-M' + String(state.members.length + 1).padStart(3, '0');
      var tpl = JSON.parse(JSON.stringify(WORKOUT_TEMPLATES['Push Day']));
      var mem = {
        id: id,
        name: name,
        phone: phone,
        planKey: pk,
        startDate: stVal,
        expiryDate: exVal,
        paid: false,
        dueAmount: PLANS[pk].price,
        whatsappOptIn: true,
        goal: 'Muscle Gain',
        weightKg: 70,
        heightCm: 174,
        station: 'treadmill',
        dietPlan: {
          enabled: true, calories: 2200, protein: 150, carbs: 240, fats: 65,
          meals: [
            { slot: 'Breakfast', text: 'Oats + eggs + banana' },
            { slot: 'Lunch', text: 'Paneer/chicken + rice + salad' },
            { slot: 'Dinner', text: 'Grilled protein + veggies' }
          ]
        },
        workoutPlan: { enabled: true, title: tpl.title, duration: tpl.duration, exercises: tpl.exercises, syncedAt: 'Just now' }
      };
      state.members.unshift(mem);
      saveState();
      postCloud('add_member', {
        memberCode: id,
        name: name,
        phone: phone,
        planKey: pk,
        startDate: stVal,
        expiryDate: exVal,
        paid: false
      });
      if (paidNow) {
        openPaymentModal(id);
      } else {
        closeModal();
        showToast(name + ' added (payment pending)');
        render();
      }
    }

    document.getElementById('nmSaveUnpaid').addEventListener('click', function () { createMember(false); });
    document.getElementById('nmSaveAndPay').addEventListener('click', function () { createMember(true); });
  }

  function openPaymentModal(memberId) {
    var m = findMember(memberId);
    if (!m) return;
    var plan = PLANS[m.planKey];
    var amount = m.dueAmount > 0 ? m.dueAmount : plan.price;
    var upiUri = 'upi://pay?pa=fitzone.gym@upi&pn=FitZone%20Gym&am=' + amount + '&cu=INR';

    openModal(
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
        '<div><div style="font-weight:800;font-size:16px">Collect Payment</div><div style="font-size:12px;color:var(--muted)">' + esc(m.name) + ' · ' + esc(m.id) + '</div></div>' +
        '<button class="fz-btn fz-btn-sm fz-btn-soft" data-close-modal>Close</button>' +
      '</div>' +
      '<div class="fz-card" style="background:var(--surface-soft);margin-bottom:12px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center">' +
          '<span class="fz-badge badge-red">' + plan.label.toUpperCase() + '</span>' +
          '<span style="font-size:22px;font-weight:800">Rs ' + amount.toLocaleString('en-IN') + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="fz-field"><label class="fz-label">Payment Method</label>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
          '<button class="fz-btn fz-btn-primary" id="pmUpiBtn">UPI QR</button>' +
          '<button class="fz-btn fz-btn-soft" id="pmCashBtn">CASH</button>' +
        '</div>' +
      '</div>' +
      '<div id="pmUpiBox" class="fz-qr-box" style="margin-bottom:12px">' +
        window.FitZoneQR.toSvg(upiUri, 150, '#141B29') +
        '<div style="font-size:11px;font-weight:700">UPI ID: fitzone.gym@upi</div>' +
      '</div>' +
      '<button class="fz-btn fz-btn-coral fz-btn-block" id="pmConfirmBtn">Confirm Payment & Generate Receipt</button>'
    );

    var method = 'UPI';
    var upiBtn = document.getElementById('pmUpiBtn');
    var cashBtn = document.getElementById('pmCashBtn');
    var upiBox = document.getElementById('pmUpiBox');

    upiBtn.addEventListener('click', function () {
      method = 'UPI';
      upiBtn.className = 'fz-btn fz-btn-primary';
      cashBtn.className = 'fz-btn fz-btn-soft';
      upiBox.classList.remove('hidden');
    });
    cashBtn.addEventListener('click', function () {
      method = 'CASH';
      cashBtn.className = 'fz-btn fz-btn-primary';
      upiBtn.className = 'fz-btn fz-btn-soft';
      upiBox.classList.add('hidden');
    });

    document.getElementById('pmConfirmBtn').addEventListener('click', function () {
      var wasPaid = m.paid && daysBetween(todayIso(0), m.expiryDate) >= 0;
      if (wasPaid) {
        m.expiryDate = addDaysIso(m.expiryDate, plan.days);
      } else if (!m.paid && m.dueAmount > 0 && daysBetween(todayIso(0), m.expiryDate) > 15) {
        // paying pending initial fee keeps existing expiry
      } else {
        m.startDate = todayIso(0);
        m.expiryDate = addDaysIso(todayIso(0), plan.days);
      }
      m.paid = true;
      m.dueAmount = 0;

      var recId = 'FZ-2026-' + String(842 + state.payments.length);
      var payment = {
        id: recId,
        memberId: m.id,
        memberName: m.name,
        planKey: m.planKey,
        amount: amount,
        method: method,
        date: todayIso(0),
        time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
      };
      state.payments.unshift(payment);
      state.weeklyRevenue[6].collected += amount;
      saveState();
      render();
      openReceiptModal(payment, m);
      postCloud('collect_payment', {
        memberCode: m.id,
        amount: amount,
        method: method,
        receiptNumber: recId
      });
    });
  }

  function openReceiptModal(payment, member) {
    var m = member || findMember(payment.memberId) || { expiryDate: todayIso(90) };
    var bars = '';
    for (var i = 0; i < 36; i++) {
      var w = (i % 3 === 0) ? 3 : ((i % 2 === 0) ? 2 : 1);
      bars += '<rect x="' + (i * 6) + '" y="0" width="' + w + '" height="28" fill="#141B29"/>';
    }
    openModal(
      '<div class="fz-receipt">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
          '<div style="display:flex;align-items:center;gap:8px">' +
            '<span class="fz-badge badge-green">PAID ✓</span>' +
            '<strong style="font-size:15px">FitZone Instant Receipt</strong>' +
          '</div>' +
          '<span class="fz-badge badge-red">' + esc(payment.planKey) + '</span>' +
        '</div>' +
        '<div class="fz-receipt-row"><span>Receipt No</span><strong>' + esc(payment.id) + '</strong></div>' +
        '<div class="fz-receipt-row"><span>Member</span><strong>' + esc(payment.memberName) + '</strong></div>' +
        '<div class="fz-receipt-row"><span>Date & Time</span><span>' + formatDateShort(payment.date) + ' · ' + esc(payment.time) + '</span></div>' +
        '<div class="fz-receipt-row"><span>Valid Until</span><span>' + formatDateShort(m.expiryDate) + '</span></div>' +
        '<div class="fz-receipt-row"><span>Method</span><strong>' + esc(payment.method) + '</strong></div>' +
        '<div class="fz-receipt-row"><span>Amount Paid</span><strong style="font-size:16px;color:var(--emerald-dark)">Rs ' + Number(payment.amount).toLocaleString('en-IN') + '</strong></div>' +
        '<div style="display:flex;justify-content:center;margin-top:12px">' +
          '<svg width="216" height="28" viewBox="0 0 216 28">' + bars + '</svg>' +
        '</div>' +
      '</div>' +
      '<div class="fz-no-print" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:12px">' +
        '<button class="fz-btn fz-btn-soft" id="rcShareBtn">Share</button>' +
        '<button class="fz-btn fz-btn-soft" id="rcPrintBtn">Print/PDF</button>' +
        '<button class="fz-btn fz-btn-primary" data-close-modal>Done</button>' +
      '</div>'
    );

    document.getElementById('rcShareBtn').addEventListener('click', function () {
      var text = 'FitZone Gym Receipt ' + payment.id + '\nMember: ' + payment.memberName +
        '\nPlan: ' + payment.planKey + '\nAmount: Rs ' + payment.amount + ' (' + payment.method + ')\nValid until: ' + m.expiryDate;
      if (window.FitZoneNative) window.FitZoneNative.shareText('FitZone Receipt ' + payment.id, text);
      else showToast('Receipt ready to share');
    });
    document.getElementById('rcPrintBtn').addEventListener('click', function () {
      if (window.FitZoneNative) window.FitZoneNative.printReceipt('FitZone_' + payment.id);
      else window.print();
    });
  }

  function openGatePosterModal() {
    openModal(
      '<div class="fz-receipt" style="text-align:center">' +
        '<div style="font-weight:800;font-size:18px">FitZone Gym</div>' +
        '<div style="font-size:12px;color:var(--muted);margin-bottom:12px">Scan with your FitZone Member App at the Gate</div>' +
        '<div style="display:flex;justify-content:center;margin:10px 0">' +
          window.FitZoneQR.toSvg(GYM_GATE_QR, 220, '#141B29') +
        '</div>' +
        '<div class="fz-badge badge-green" style="margin-top:6px">PERMANENT ENTRANCE QR · ' + GYM_GATE_QR + '</div>' +
      '</div>' +
      '<div class="fz-no-print" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px">' +
        '<button class="fz-btn fz-btn-primary" id="gpPrintBtn">Print / Save PDF</button>' +
        '<button class="fz-btn fz-btn-soft" data-close-modal>Close</button>' +
      '</div>'
    );
    document.getElementById('gpPrintBtn').addEventListener('click', function () {
      if (window.FitZoneNative) window.FitZoneNative.printReceipt('FitZone_Gate_QR');
      else window.print();
    });
  }

  function openManualCheckinModal() {
    openModal(
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
        '<div style="font-weight:800;font-size:16px">Manual Member Check-In</div>' +
        '<button class="fz-btn fz-btn-sm fz-btn-soft" data-close-modal>Close</button>' +
      '</div>' +
      '<div class="fz-field"><label class="fz-label">Member ID or Phone</label><input id="mcInput" class="fz-input" placeholder="e.g. FZ-M001 or 9811004400"/></div>' +
      '<button class="fz-btn fz-btn-primary fz-btn-block" id="mcSubmit">Verify & Open Door</button>'
    );
    document.getElementById('mcSubmit').addEventListener('click', function () {
      var val = document.getElementById('mcInput').value.trim();
      closeModal();
      processMemberCheckin(val, false);
    });
  }

  function processMemberCheckin(rawMemberRef, stayInMemberView) {
    var code = String(rawMemberRef || '').trim();
    var idPart = code.replace(/^FITZONE:MEMBER:/i, '').trim().toUpperCase();
    var m = state.members.find(function (mem) {
      return mem.id.toUpperCase() === idPart || mem.phone === code || mem.name.toLowerCase() === code.toLowerCase();
    });

    var nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    if (!m) {
      state.lastDoorEvent = {
        allowed: false,
        memberName: 'Unknown Member',
        memberId: code || 'N/A',
        message: 'Member not found · Check ID or phone',
        time: nowTime
      };
      showToast('Member not found: ' + code);
      render();
      return;
    }

    var st = getMemberStatus(m);
    var allowed = st.code === 'ACTIVE' || st.code === 'EXPIRING';
    state.lastDoorEvent = {
      allowed: allowed,
      memberName: m.name,
      memberId: m.id,
      message: allowed
        ? (st.code === 'EXPIRING' ? 'Expiring in ' + st.left + ' days · Door unlocked' : 'Membership active · Door unlocked')
        : ('Membership ' + st.label + ' · Payment due'),
      time: nowTime
    };

    state.attendance.unshift({
      id: 'ATT-' + Date.now(),
      memberId: m.id,
      memberName: m.name,
      time: nowTime,
      date: todayIso(0),
      status: allowed ? 'OPEN' : 'FLAGGED',
      station: m.station
    });
    saveState();
    closeModal();
    if (!stayInMemberView) {
      state.role = 'owner';
      state.tab = 'checkin';
    }
    render();
    showToast(allowed ? (m.name + ' checked in!') : ('Entry denied: ' + m.name + ' (' + st.label + ')'));
    postCloud('checkin', { memberCode: m.id, method: stayInMemberView ? 'qr' : 'manual' });
  }

  window.onNativeQrScanned = function (scannedText) {
    var raw = String(scannedText || '').trim();
    if (raw === GYM_GATE_QR || /^FITZONE:GYM:/i.test(raw)) {
      processMemberCheckin(state.selectedMemberId, true);
      return;
    }
    showToast('Invalid Gym Gate QR. Please scan the FitZone gate code.');
  };

  function sendWhatsAppReminder(memberId) {
    var m = findMember(memberId);
    if (!m) return;
    var st = getMemberStatus(m);
    var plan = PLANS[m.planKey];
    var msg = 'Hi ' + m.name + ', your FitZone Gym ' + plan.label + ' membership ' +
      (st.left >= 0 ? 'expires in ' + st.left + ' days' : 'has expired') +
      '. Renew for Rs ' + (m.dueAmount || plan.price) + ' to keep your workout streak going!';

    if (window.FitZoneNative) {
      window.FitZoneNative.openWhatsApp(m.phone, msg);
    } else {
      window.open('https://wa.me/91' + m.phone + '?text=' + encodeURIComponent(msg), '_blank');
    }
    showToast('Opening WhatsApp for ' + m.name);
  }

  function quickRenew(memberId) {
    openPaymentModal(memberId);
  }

  // ---- BOTTOM NAV CONTROLLERS (Owner index 2 + Member index 10) ----
  var OWNER_PILL_COLORS = [
    ['linear-gradient(135deg, #0284c7, #2563eb)', 'rgba(37, 99, 235, 0.45)'],
    ['linear-gradient(135deg, #ea580c, #f97316)', 'rgba(249, 115, 22, 0.45)'],
    ['linear-gradient(135deg, #e11d48, #f43f5e)', 'rgba(225, 29, 72, 0.45)'],
    ['linear-gradient(135deg, #059669, #10b981)', 'rgba(16, 185, 129, 0.45)'],
    ['linear-gradient(135deg, #9333ea, #c026d3)', 'rgba(168, 85, 247, 0.45)']
  ];
  var OWNER_TABS = ['dashboard', 'members', 'checkin', 'payments', 'alerts'];
  var MEMBER_TABS = ['m-home', 'm-plan', 'm-scan', 'm-bills', 'm-profile'];
  var prevOwnerIdx = 0;

  function syncOwnerDock() {
    var dock = document.getElementById('ownerDock');
    var indicator = document.getElementById('ownerIndicator');
    var btns = document.querySelectorAll('.fz-owner-btn');
    var idx = OWNER_TABS.indexOf(state.tab);
    if (idx < 0) idx = 0;

    btns.forEach(function (btn, i) {
      btn.classList.toggle('active', i === idx);
    });

    if (dock && indicator) {
      var col = OWNER_PILL_COLORS[idx] || OWNER_PILL_COLORS[0];
      dock.style.setProperty('--pill-bg', col[0]);
      dock.style.setProperty('--pill-glow', col[1]);
      var stretch = 1 + Math.min(Math.abs(idx - prevOwnerIdx) * 0.14, 0.35);
      indicator.style.transform = 'translateX(' + (idx * 52) + 'px) scale(' + stretch + ', ' + (1 / Math.sqrt(stretch)) + ')';
      setTimeout(function () {
        indicator.style.transform = 'translateX(' + (idx * 52) + 'px) scale(1, 1)';
      }, 130);
    }
    prevOwnerIdx = idx;
  }

  function syncMemberNav() {
    var slider = document.getElementById('memberSlider');
    var bubbleIcon = document.getElementById('memberBubbleIcon');
    var btns = document.querySelectorAll('.fz-member-tab-btn');
    var idx = MEMBER_TABS.indexOf(state.memberTab);
    if (idx < 0) idx = 0;

    btns.forEach(function (btn, i) {
      btn.classList.toggle('active', i === idx);
    });

    if (slider) {
      slider.style.transition = 'left .48s cubic-bezier(.22, 1.5, .4, 1)';
      slider.style.left = (idx * 20) + '%';
    }
    if (bubbleIcon && btns[idx]) {
      var svg = btns[idx].querySelector('svg');
      if (svg) {
        bubbleIcon.innerHTML = svg.outerHTML;
        bubbleIcon.classList.remove('switching');
        void bubbleIcon.offsetWidth;
        bubbleIcon.classList.add('switching');
      }
    }
  }

  function openMemberQrScanner() {
    if (window.FitZoneNative) {
      window.FitZoneNative.scanQr();
      return;
    }
    var m = findMember(state.selectedMemberId) || state.members[0];
    openModal(
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
        '<div><div style="font-weight:800;font-size:16px">Scan Gym Gate QR</div><div style="font-size:12px;color:var(--muted)">Checking in as ' + esc(m.name) + '</div></div>' +
        '<button class="fz-btn fz-btn-sm fz-btn-soft" data-close-modal>Close</button>' +
      '</div>' +
      '<div class="fz-scanner-frame">' +
        '<div class="fz-scan-line"></div>' +
        '<div style="text-align:center;padding:12px">' +
          '<div style="font-weight:800;font-size:13px">Gate QR Viewfinder</div>' +
          '<div style="font-size:11px;opacity:0.8;margin-top:4px">Camera opens automatically in the Android APK</div>' +
        '</div>' +
      '</div>' +
      '<button class="fz-btn fz-btn-primary fz-btn-block" id="simGateScanBtn">Scan FitZone Gate QR Now ✓</button>'
    );
    document.getElementById('simGateScanBtn').addEventListener('click', function () {
      window.onNativeQrScanned(GYM_GATE_QR);
    });
  }

  (function initMemberBubbleDrag() {
    var bubble = document.getElementById('memberBubble');
    var slider = document.getElementById('memberSlider');
    var bar = document.getElementById('memberNavbar');
    var bubbleIcon = document.getElementById('memberBubbleIcon');
    if (!bubble || !slider || !bar) return;

    var dragging = false, moved = false, startX = 0, initialLeft = 0;
    bubble.addEventListener('pointerdown', function (e) {
      dragging = true;
      moved = false;
      if (bubble.setPointerCapture) bubble.setPointerCapture(e.pointerId);
      slider.style.transition = 'none';
      bubble.classList.add('dragging');
      startX = e.clientX;
      initialLeft = slider.offsetLeft;
    });

    window.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      if (Math.abs(e.clientX - startX) > 6) moved = true;
      var w = (bar.offsetWidth || 350) / 5;
      var x = Math.max(0, Math.min((bar.offsetWidth || 350) - w, initialLeft + e.clientX - startX));
      slider.style.left = x + 'px';
      var hover = Math.max(0, Math.min(4, Math.round(x / w)));
      var btns = document.querySelectorAll('.fz-member-tab-btn');
      btns.forEach(function (b, j) { b.classList.toggle('active', hover === j); });
      if (bubbleIcon && btns[hover] && btns[hover].querySelector('svg')) {
        bubbleIcon.innerHTML = btns[hover].querySelector('svg').outerHTML;
      }
    });

    function onDrop() {
      if (!dragging) return;
      dragging = false;
      bubble.classList.remove('dragging');
      if (!moved) {
        if (state.memberTab === 'm-scan') openMemberQrScanner();
        return;
      }
      var w = (bar.offsetWidth || 350) / 5;
      var idx = Math.max(0, Math.min(4, Math.round(slider.offsetLeft / w)));
      state.memberTab = MEMBER_TABS[idx];
      saveState();
      render();
      if (state.memberTab === 'm-scan') openMemberQrScanner();
    }
    window.addEventListener('pointerup', onDrop);
    window.addEventListener('pointercancel', onDrop);
  })();

  // ---- MAIN RENDER & EVENT DELEGATION ----
  function render() {
    var subtitleMap = {
      owner: 'OWNER DASHBOARD',
      member: 'MEMBER PHONE VIEW'
    };
    if (state.role === 'trainer') state.role = 'owner';
    document.getElementById('roleSubtitle').textContent = subtitleMap[state.role] || 'OWNER DASHBOARD';
    document.getElementById('todayPill').textContent = formatDateShort(todayIso(0)).toUpperCase();

    document.querySelectorAll('.fz-role-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-role') === state.role);
    });

    var ownerNav = document.getElementById('ownerNav');
    var memberNav = document.getElementById('memberNav');
    ownerNav.classList.toggle('hidden', state.role !== 'owner');
    if (memberNav) memberNav.classList.toggle('hidden', state.role !== 'member');

    syncOwnerDock();
    syncMemberNav();

    var main = document.getElementById('mainView');
    if (state.role === 'member') {
      main.innerHTML = renderMemberMode();
    } else {
      if (state.tab === 'members') main.innerHTML = renderMembers();
      else if (state.tab === 'checkin') main.innerHTML = renderCheckin();
      else if (state.tab === 'payments') main.innerHTML = renderPayments();
      else if (state.tab === 'alerts') main.innerHTML = renderAlerts();
      else main.innerHTML = renderDashboard();
    }

    bindDynamicListeners();
  }

  function bindDynamicListeners() {
    var searchEl = document.getElementById('memberSearchInput');
    if (searchEl) {
      searchEl.addEventListener('input', function (e) {
        state.memberSearch = e.target.value;
        var pos = e.target.selectionStart;
        render();
        var next = document.getElementById('memberSearchInput');
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }

    var memberSel = document.getElementById('memberPhoneSelect');
    if (memberSel) {
      memberSel.addEventListener('change', function (e) {
        state.selectedMemberId = e.target.value;
        saveState();
        render();
      });
    }
  }

  document.addEventListener('click', function (e) {
    var roleBtn = e.target.closest('.fz-role-btn');
    if (roleBtn) {
      state.role = roleBtn.getAttribute('data-role');
      saveState();
      render();
      return;
    }

    var navBtn = e.target.closest('.fz-owner-btn');
    if (navBtn) {
      state.role = 'owner';
      state.tab = navBtn.getAttribute('data-tab');
      saveState();
      render();
      return;
    }

    var mNavBtn = e.target.closest('.fz-member-tab-btn');
    if (mNavBtn) {
      var targetTab = mNavBtn.getAttribute('data-mtab');
      state.role = 'member';
      state.memberTab = targetTab;
      saveState();
      render();
      if (targetTab === 'm-scan') openMemberQrScanner();
      return;
    }

    if (e.target.closest('[data-close-modal]')) {
      closeModal();
      return;
    }

    var gotoEl = e.target.closest('[data-goto]');
    if (gotoEl) {
      state.tab = gotoEl.getAttribute('data-goto');
      saveState();
      render();
      return;
    }

    var actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      var act = actionEl.getAttribute('data-action');
      if (act === 'goto-unpaid') {
        state.tab = 'members';
        state.memberFilter = 'unpaid';
        render();
      } else if (act === 'new-member') {
        openNewMemberModal();
      } else if (act === 'member-scan-gate') {
        openMemberQrScanner();
      } else if (act === 'member-sim-gate') {
        window.onNativeQrScanned(GYM_GATE_QR);
      } else if (act === 'print-gate-qr') {
        openGatePosterModal();
      } else if (act === 'share-gate-qr') {
        var shareMsg = 'FitZone Gym Entrance QR Code: ' + GYM_GATE_QR + '\nPrint and place at the gym gate for member self check-in.';
        if (window.FitZoneNative) window.FitZoneNative.shareText('FitZone Gym Gate QR', shareMsg);
        else showToast('Gate QR code: ' + GYM_GATE_QR);
      } else if (act === 'manual-checkin') {
        openManualCheckinModal();
      }
      return;
    }

    var chartDay = e.target.closest('[data-chart-day]');
    if (chartDay) {
      state.selectedChartDay = Number(chartDay.getAttribute('data-chart-day'));
      render();
      return;
    }

    var filterEl = e.target.closest('[data-filter]');
    if (filterEl) {
      state.memberFilter = filterEl.getAttribute('data-filter');
      render();
      return;
    }

    var payEl = e.target.closest('[data-pay-member]');
    if (payEl) {
      openPaymentModal(payEl.getAttribute('data-pay-member'));
      return;
    }

    var waEl = e.target.closest('[data-wa-member]');
    if (waEl) {
      sendWhatsAppReminder(waEl.getAttribute('data-wa-member'));
      return;
    }

    var simEl = e.target.closest('[data-sim-checkin]');
    if (simEl) {
      processMemberCheckin(simEl.getAttribute('data-sim-checkin'), false);
      return;
    }

    var recEl = e.target.closest('[data-view-receipt]');
    if (recEl) {
      var pid = recEl.getAttribute('data-view-receipt');
      var p = state.payments.find(function (x) { return x.id === pid; });
      if (p) openReceiptModal(p);
      return;
    }

    var renewEl = e.target.closest('[data-quick-renew]');
    if (renewEl) {
      quickRenew(renewEl.getAttribute('data-quick-renew'));
      return;
    }

    var togEx = e.target.closest('[data-toggle-ex]');
    if (togEx) {
      var mm = findMember(state.selectedMemberId);
      var exIdx = Number(togEx.getAttribute('data-toggle-ex'));
      if (mm && mm.workoutPlan.exercises[exIdx]) {
        mm.workoutPlan.exercises[exIdx].done = !mm.workoutPlan.exercises[exIdx].done;
        saveState();
        render();
      }
      return;
    }
  });

  function applyCloudState(data) {
    if (!data || !data.ok) return;
    if (data.plans) {
      ['MONTHLY', 'QUARTERLY', 'YEARLY'].forEach(function (k) {
        if (data.plans[k]) PLANS[k] = data.plans[k];
      });
    }
    if (Array.isArray(data.members) && data.members.length) {
      state.members = data.members;
      if (!findMember(state.selectedMemberId)) state.selectedMemberId = data.members[0].id;
    }
    if (Array.isArray(data.attendance)) state.attendance = data.attendance;
    if (Array.isArray(data.payments)) state.payments = data.payments;
    if (Array.isArray(data.weeklyRevenue) && data.weeklyRevenue.length) state.weeklyRevenue = data.weeklyRevenue;
    state.baseRevenue = 0;
    cloudSynced = true;
    saveState();
    render();
  }

  function syncFromCloud() {
    var api = getApiUrl();
    if (!api || typeof fetch !== 'function') return;
    fetch(api)
      .then(function (r) { return r.json(); })
      .then(function (data) { applyCloudState(data); })
      .catch(function () {});
  }

  function postCloud(action, payload) {
    var api = getApiUrl();
    if (!api || typeof fetch !== 'function') return;
    var body = Object.assign({ action: action }, payload || {});
    fetch(api, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(function (r) { return r.json(); })
      .then(function (data) { if (data && data.ok) applyCloudState(data); })
      .catch(function () {});
  }

  render();
  syncFromCloud();
})();
