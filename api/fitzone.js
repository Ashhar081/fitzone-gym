const crypto = require('crypto');

const GYM_ID = process.env.FITZONE_GYM_ID || 'd32cb3b9-7d23-460c-970b-6f85d2da8c69';
const OWNER_ID = process.env.FITZONE_OWNER_ID || '6694dde5-a187-4322-b30f-db98cb9bb375';

function getConfig() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables');
  }
  return { url, key };
}

async function sb(path, { method = 'GET', body, prefer = 'return=representation' } = {}) {
  const { url, key } = getConfig();
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: prefer
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Supabase ${method} ${path} failed (${res.status}): ${text}`);
  }
  return text ? JSON.parse(text) : [];
}

function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function normalizePlanKey(type) {
  const t = String(type || 'monthly').toLowerCase();
  if (t === 'yearly') return 'YEARLY';
  if (t === 'quarterly') return 'QUARTERLY';
  if (t === 'half_yearly') return 'HALF_YEARLY';
  return 'MONTHLY';
}

function buildWeeklyRevenue(payments) {
  const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const map = new Map();
  for (let i = 6; i >= 0; i--) {
    const iso = isoDate(-i);
    const d = new Date(`${iso}T00:00:00Z`);
    map.set(iso, { day: days[d.getUTCDay()], collected: 0, target: 16000 });
  }
  for (const p of payments) {
    const dt = String(p.created_at || '').slice(0, 10);
    if (map.has(dt)) {
      map.get(dt).collected += Number(p.amount) || 0;
    }
  }
  return Array.from(map.values());
}

async function fetchFullState() {
  const [gyms, plans, members, memberships, attendance, payments, diets, meals, workouts, exercises] = await Promise.all([
    sb(`gyms?id=eq.${GYM_ID}&select=*`),
    sb(`membership_plans?gym_id=eq.${GYM_ID}&is_active=eq.true&order=sort_order.asc`),
    sb(`members?gym_id=eq.${GYM_ID}&order=created_at.desc`),
    sb(`memberships?gym_id=eq.${GYM_ID}&order=created_at.desc`),
    sb(`attendance?gym_id=eq.${GYM_ID}&order=check_in_at.desc&limit=100`),
    sb(`payments?gym_id=eq.${GYM_ID}&order=created_at.desc&limit=100`),
    sb(`diet_plans?gym_id=eq.${GYM_ID}&is_active=eq.true`),
    sb(`diet_meals?select=*&order=day_of_week.asc`),
    sb(`workout_plans?gym_id=eq.${GYM_ID}&is_active=eq.true`),
    sb(`workout_exercises?select=*&order=order_index.asc`)
  ]);

  const msByMember = new Map();
  for (const ms of memberships) {
    if (!msByMember.has(ms.member_id)) msByMember.set(ms.member_id, ms);
  }
  const dietByMember = new Map();
  for (const d of diets) {
    if (!dietByMember.has(d.member_id)) dietByMember.set(d.member_id, d);
  }
  const mealsByDiet = new Map();
  for (const ml of meals) {
    if (!mealsByDiet.has(ml.diet_plan_id)) mealsByDiet.set(ml.diet_plan_id, []);
    mealsByDiet.get(ml.diet_plan_id).push(ml);
  }
  const wpByMember = new Map();
  for (const w of workouts) {
    if (!wpByMember.has(w.member_id)) wpByMember.set(w.member_id, w);
  }
  const exByWp = new Map();
  for (const ex of exercises) {
    if (!exByWp.has(ex.workout_plan_id)) exByWp.set(ex.workout_plan_id, []);
    exByWp.get(ex.workout_plan_id).push(ex);
  }

  const planCatalog = {};
  for (const p of plans) {
    const key = normalizePlanKey(p.type);
    planCatalog[key] = {
      id: p.id,
      key,
      type: p.type,
      label: p.name,
      days: p.duration_days,
      price: Number(p.price),
      desc: p.description || `${p.duration_days} days`
    };
  }

  const memberById = new Map();
  const formattedMembers = members.map((m) => {
    const ms = msByMember.get(m.id);
    const dp = dietByMember.get(m.id);
    const wp = wpByMember.get(m.id);
    const dpMeals = dp ? (mealsByDiet.get(dp.id) || []) : [];
    const wpExs = wp ? (exByWp.get(wp.id) || []) : [];
    const planKey = ms ? normalizePlanKey(ms.plan_type) : 'MONTHLY';
    const isPaid = ms ? ms.payment_status === 'paid' : m.status === 'active';
    const price = ms ? Number(ms.price) : (planCatalog[planKey]?.price || 1999);

    const obj = {
      uuid: m.id,
      id: m.member_code,
      name: m.full_name,
      phone: String(m.phone || '').replace(/\D/g, '').slice(-10),
      planKey,
      planId: ms?.plan_id || planCatalog[planKey]?.id || null,
      membershipId: ms?.id || null,
      startDate: ms?.start_date || isoDate(0),
      expiryDate: ms?.end_date || isoDate(30),
      paid: isPaid,
      dueAmount: isPaid ? 0 : price,
      whatsappOptIn: true,
      goal: wp?.goal ? String(wp.goal).replace(/_/g, ' ') : 'Strength training',
      weightKg: 70,
      heightCm: 174,
      station: 'treadmill',
      dietPlan: {
        enabled: Boolean(dp),
        calories: dp?.calories_target || 2200,
        protein: dp?.protein_g || 155,
        carbs: dp?.carbs_g || 240,
        fats: dp?.fats_g || 65,
        meals: dpMeals.length
          ? dpMeals.map((ml) => ({ slot: String(ml.meal_type || 'Meal').toUpperCase(), text: ml.description || ml.name }))
          : [{ slot: 'Breakfast', text: 'Oats + eggs + banana' }, { slot: 'Lunch', text: 'Protein bowl + salad' }]
      },
      workoutPlan: {
        enabled: Boolean(wp),
        title: wp?.name || 'Push Day',
        duration: '45 min',
        exercises: wpExs.length
          ? wpExs.map((ex) => ({ name: ex.exercise_name, sets: `${ex.sets}x${ex.reps}`, done: false }))
          : [{ name: 'Bench Press', sets: '4x10', done: false }, { name: 'Incline Press', sets: '3x12', done: false }],
        syncedAt: 'Synced'
      }
    };
    memberById.set(m.id, obj);
    return obj;
  });

  const formattedAttendance = attendance.map((a) => {
    const m = memberById.get(a.member_id);
    const dt = new Date(a.check_in_at);
    return {
      id: a.id,
      memberId: m ? m.id : a.member_id,
      memberName: m ? m.name : 'Member',
      time: dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }),
      date: dt.toISOString().slice(0, 10),
      status: a.location === 'BLOCKED' ? 'FLAGGED' : 'OPEN',
      station: 'gate'
    };
  });

  const formattedPayments = payments.map((p) => {
    const m = memberById.get(p.member_id);
    const dt = new Date(p.created_at);
    return {
      id: p.receipt_number || p.id.slice(0, 12),
      memberId: m ? m.id : p.member_id,
      memberName: m ? m.name : 'Member',
      planKey: m ? m.planKey : 'MONTHLY',
      amount: Number(p.amount) || 0,
      method: String(p.method || 'upi').toUpperCase(),
      date: dt.toISOString().slice(0, 10),
      time: dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
    };
  });

  return {
    gym: gyms[0] || { id: GYM_ID, name: 'FitZone Gym' },
    plans: planCatalog,
    members: formattedMembers,
    attendance: formattedAttendance,
    payments: formattedPayments,
    weeklyRevenue: buildWeeklyRevenue(payments)
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    if (req.method === 'GET') {
      const data = await fetchFullState();
      return res.status(200).json({ ok: true, ...data });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const { action } = body;

      if (action === 'add_member') {
        const plans = await sb(`membership_plans?gym_id=eq.${GYM_ID}&is_active=eq.true`);
        const reqType = String(body.planKey || 'QUARTERLY').toLowerCase();
        const plan = plans.find((p) => p.type === reqType) || plans[0];
        const existing = await sb(`members?gym_id=eq.${GYM_ID}&select=id`);
        const code = body.memberCode || `FZ-M${String(existing.length + 1).padStart(3, '0')}`;
        const memberId = crypto.randomUUID();
        const startDate = body.startDate || isoDate(0);
        const endDate = body.expiryDate || addDays(startDate, plan.duration_days);
        const paidNow = Boolean(body.paid);

        await sb('members', {
          method: 'POST',
          body: {
            id: memberId,
            gym_id: GYM_ID,
            member_code: code,
            full_name: String(body.name || 'New Member').trim(),
            phone: String(body.phone || '9811009988').replace(/\D/g, '').slice(-10),
            qr_code: `FITZONE:MEMBER:${code}`,
            status: paidNow ? 'active' : 'pending_payment'
          }
        });

        const msId = crypto.randomUUID();
        await sb('memberships', {
          method: 'POST',
          body: {
            id: msId,
            gym_id: GYM_ID,
            member_id: memberId,
            plan_id: plan.id,
            plan_name: plan.name,
            plan_type: plan.type,
            price: plan.price,
            duration_days: plan.duration_days,
            start_date: startDate,
            end_date: endDate,
            payment_status: paidNow ? 'paid' : 'pending'
          }
        });

        await sb('diet_plans', {
          method: 'POST',
          body: {
            id: crypto.randomUUID(),
            gym_id: GYM_ID,
            trainer_id: OWNER_ID,
            member_id: memberId,
            name: 'Lean Strength Plan',
            goal: 'muscle_gain',
            calories_target: 2200,
            protein_g: 155,
            carbs_g: 240,
            fats_g: 65,
            is_active: true,
            starts_at: startDate,
            ends_at: endDate
          }
        });

        await sb('workout_plans', {
          method: 'POST',
          body: {
            id: crypto.randomUUID(),
            gym_id: GYM_ID,
            trainer_id: OWNER_ID,
            member_id: memberId,
            name: 'Push Day',
            goal: 'muscle_gain',
            difficulty: 'intermediate',
            frequency_per_week: 5,
            duration_weeks: 4,
            is_active: true,
            starts_at: startDate,
            ends_at: endDate
          }
        });

        const state = await fetchFullState();
        return res.status(200).json({ ok: true, memberCode: code, ...state });
      }

      if (action === 'collect_payment') {
        const code = String(body.memberCode || '').trim();
        const found = await sb(`members?gym_id=eq.${GYM_ID}&member_code=eq.${encodeURIComponent(code)}&select=*`);
        if (!found.length) return res.status(404).json({ ok: false, error: 'Member not found' });
        const member = found[0];
        const msList = await sb(`memberships?member_id=eq.${member.id}&order=created_at.desc&limit=1`);
        const plans = await sb(`membership_plans?gym_id=eq.${GYM_ID}&is_active=eq.true`);
        const curMs = msList[0];
        const plan = plans.find((p) => p.id === curMs?.plan_id) || plans[0];

        const today = isoDate(0);
        const startDate = curMs && curMs.payment_status === 'paid' && curMs.end_date >= today
          ? curMs.start_date
          : today;
        const endDate = curMs && curMs.payment_status === 'paid' && curMs.end_date >= today
          ? addDays(curMs.end_date, plan.duration_days)
          : (curMs && curMs.payment_status === 'pending' && curMs.end_date > addDays(today, 15) ? curMs.end_date : addDays(today, plan.duration_days));

        let msId = curMs?.id;
        if (curMs) {
          await sb(`memberships?id=eq.${curMs.id}`, {
            method: 'PATCH',
            body: { start_date: startDate, end_date: endDate, payment_status: 'paid' }
          });
        } else {
          msId = crypto.randomUUID();
          await sb('memberships', {
            method: 'POST',
            body: {
              id: msId,
              gym_id: GYM_ID,
              member_id: member.id,
              plan_id: plan.id,
              plan_name: plan.name,
              plan_type: plan.type,
              price: plan.price,
              duration_days: plan.duration_days,
              start_date: startDate,
              end_date: endDate,
              payment_status: 'paid'
            }
          });
        }

        await sb(`members?id=eq.${member.id}`, {
          method: 'PATCH',
          body: { status: 'active' }
        });

        const amount = Number(body.amount) || Number(plan.price);
        const receiptNumber = body.receiptNumber || `FZ-2026-${Math.floor(1000 + Math.random() * 8999)}`;
        await sb('payments', {
          method: 'POST',
          body: {
            id: crypto.randomUUID(),
            gym_id: GYM_ID,
            member_id: member.id,
            membership_id: msId,
            amount,
            currency: 'INR',
            purpose: curMs?.payment_status === 'paid' ? 'renewal' : 'membership',
            method: String(body.method || 'upi').toLowerCase() === 'cash' ? 'cash' : 'upi',
            status: 'paid',
            receipt_number: receiptNumber
          }
        });

        const state = await fetchFullState();
        return res.status(200).json({ ok: true, receiptNumber, ...state });
      }

      if (action === 'checkin') {
        const ref = String(body.memberCode || '').trim().toUpperCase();
        const found = await sb(`members?gym_id=eq.${GYM_ID}&or=(member_code.eq.${encodeURIComponent(ref)},phone.eq.${encodeURIComponent(ref)})&select=*`);
        if (!found.length) return res.status(404).json({ ok: false, error: 'Member not found' });
        const member = found[0];
        const msList = await sb(`memberships?member_id=eq.${member.id}&order=created_at.desc&limit=1`);
        const ms = msList[0];
        const today = isoDate(0);
        const allowed = Boolean(ms && ms.payment_status === 'paid' && ms.end_date >= today);

        await sb('attendance', {
          method: 'POST',
          body: {
            id: crypto.randomUUID(),
            gym_id: GYM_ID,
            member_id: member.id,
            check_in_at: new Date().toISOString(),
            method: body.method === 'manual' ? 'manual' : 'qr',
            location: allowed ? 'Main Entrance Gate' : 'BLOCKED'
          }
        });

        const state = await fetchFullState();
        return res.status(200).json({ ok: true, allowed, ...state });
      }

      return res.status(400).json({ ok: false, error: 'Unknown action' });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
