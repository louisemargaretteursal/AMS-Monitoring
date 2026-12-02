const express = require('express');
const crypto = require('node:crypto');
const path = require('node:path');
require('dotenv').config();

const { getSupabase, hashPassword, initDb } = require('./db');

const app = express();
const APP_SESSION_SECRET = process.env.APP_SESSION_SECRET || 'sss-local-dev-secret-change-me';
const RBAC_ALLOWED_ROLES = ['Super Admin', 'Admin', 'Account Officer 1', 'Account Officer 2', 'Account Officer 3'];

const EMPLOYER_UPDATABLE_FIELDS = [
  'employer_number', 'employer_name', 'payer_type', 'address', 'address_line1', 'address_country', 'address_state',
  'address_city', 'address_barangay', 'address_postal_code', 'principal', 'penalty', 'interest', 'total_amount',
  'billing_date', 'coverage_date', 'soa_date', 'employee_count', 'payment_principal', 'payment_interest',
  'payment_penalty', 'payment_total', 'soa2_date', 'soa2_person_received', 'soa2_principal', 'soa2_penalty', 'soa2_interest', 'soa2_total',
  'soa3_date', 'soa3_person_received', 'soa3_principal', 'soa3_penalty', 'soa3_interest', 'soa3_total', 'billing_person_received',
  'legal_referral_date', 'demand_letter_date', 'demand_letter_received_date', 'demand_person_received', 'person_received',
  'handling_lawyer', 'docket_number', 'case_date', 'status', 'forwarded_stage', 'forwarded_date', 'with_installment_plan',
];

const pickFields = (source, allowedFields) => {
  const result = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      result[field] = source[field];
    }
  }
  return result;
};

const signAppToken = (payload) => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'sss-rbac' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', APP_SESSION_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
};

const verifyAppToken = (token) => {
  if (!token || typeof token !== 'string') return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, body, signature] = parts;
  const expectedSignature = crypto.createHmac('sha256', APP_SESSION_SECRET).update(`${header}.${body}`).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload || !payload.userId || !payload.role) return null;
    if (payload.expiresAt && Number(payload.expiresAt) < Date.now()) return null;
    return payload;
  } catch (_error) {
    return null;
  }
};

const normalizeRole = (role) => String(role || '')
  .replace(/^Assistant Officer ([1-3])$/, 'Account Officer $1')
  .replace(/^Account Assistant ([1-3])$/, 'Account Officer $1');

const getCalendarEventOwner = (event, fallbackOwnerId = null) => {
  if (!event) return fallbackOwnerId || null;
  const ownerId = event.created_by ?? event.createdBy ?? null;
  return ownerId && String(ownerId).trim() ? String(ownerId) : fallbackOwnerId || null;
};

const filterCalendarEventsForUser = (events = [], currentUserId, fallbackOwnerId = null) => {
  if (!currentUserId) return [];
  return (events || []).filter((event) => {
    const ownerId = getCalendarEventOwner(event, fallbackOwnerId);
    return ownerId && String(ownerId) === String(currentUserId);
  });
};

const normalizeCalendarDateValue = (value) => {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const dateOnly = raw.split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return dateOnly;
  const isoDate = raw.match(/^\d{4}-\d{2}-\d{2}/);
  if (isoDate) return isoDate[0];
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
};

const officerViewForRole = (role) => {
  const normalizedRole = normalizeRole(role);
  return /^Account Officer [1-3]$/.test(normalizedRole)
    ? normalizedRole.replace('Account Officer ', 'AO')
    : null;
};

const filterEmployersForUser = (employers = [], user = null) => {
  if (!Array.isArray(employers)) return [];
  const officerView = officerViewForRole(user?.role);
  if (!officerView) return employers;
  return employers.filter((employer) => String(employer.assigned_view || '').trim() === officerView);
};

const validateRbacLogin = (profile, allowedRoles = RBAC_ALLOWED_ROLES) => {
  if (!profile) return { valid: false, code: 'ACCOUNT_NOT_FOUND' };
  if (profile.is_active === false || profile.isActive === false || profile.is_active === 0) {
    return { valid: false, code: 'ACCOUNT_INACTIVE' };
  }

  const role = normalizeRole(profile.role || profile.user_role || null);
  if (!role) return { valid: false, code: 'ROLE_NOT_FOUND' };
  if (!allowedRoles.includes(role)) return { valid: false, code: 'ROLE_NOT_ALLOWED' };

  return { valid: true, role };
};

const escapePostgrestFilterValue = (value) =>
  `"${String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

const findUserByLoginIdentifier = async (loginIdentifier) => {
  const normalized = String(loginIdentifier || '').trim().toLowerCase();
  if (!normalized) return null;

  const quoted = escapePostgrestFilterValue(normalized);
  const { data, error } = await getSupabase()
    .from('users')
    .select('*')
    .or(`email.ilike.${quoted},username.ilike.${quoted}`);

  if (error) throw error;

  // Exact match check prevents ILIKE wildcard chars (_ or %) from over-matching
  return (data || []).find(
    (user) =>
      String(user.email || '').trim().toLowerCase() === normalized ||
      String(user.username || '').trim().toLowerCase() === normalized
  ) || null;
};

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(path.join(__dirname, '..')));

// Health check
app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', database: 'supabase' });
});

// Authentication / Login
app.post('/api/auth/login', async (request, response) => {
  const loginIdentifier = String(request.body?.email || request.body?.username || '').trim();
  const password = String(request.body?.password || '');
  if (!loginIdentifier || !password) {
    return response.status(400).json({ error: 'Email/username and password are required.' });
  }

  let userRecord;
  try {
    userRecord = await findUserByLoginIdentifier(loginIdentifier);
  } catch (userError) {
    console.error('User lookup error:', userError);
    return response.status(500).json({ error: 'Unable to verify account access.' });
  }

  const isAccountAssistant = /^Account Assistant [1-3]$/.test(String(userRecord?.role || ''));
  const validation = validateRbacLogin(userRecord, RBAC_ALLOWED_ROLES);
  if (!validation.valid) {
    const accountErrors = {
      ACCOUNT_NOT_FOUND: 'No active account was found for that username/email.',
      ACCOUNT_INACTIVE: 'This account is inactive and cannot sign in.',
      ROLE_NOT_FOUND: 'This account does not have a valid access role.',
      ROLE_NOT_ALLOWED: 'This account does not have permission to access this system.',
    };

    return response.status(validation.code === 'ACCOUNT_NOT_FOUND' ? 401 : 403).json({
      error: accountErrors[validation.code] || 'Access denied.',
      code: validation.code,
    });
  }

  userRecord.role = validation.role;

  if (!userRecord.password_hash || hashPassword(password) !== userRecord.password_hash) {
    return response.status(401).json({ error: 'Invalid email or password.' });
  }

  const accessToken = signAppToken({
    userId: userRecord.id,
    email: userRecord.email,
    username: userRecord.username,
    role: userRecord.role,
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  });

  return response.json({
    user: {
      id: userRecord.id,
      email: userRecord.email,
      username: userRecord.username || userRecord.email,
      role: userRecord.role,
      isAccountAssistant,
      accessToken,
    },
  });
});

const requireAdminOrSuperAdmin = async (request, response) => {
  const authorization = request.headers.authorization || '';
  const accessToken = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : '';

  if (!accessToken) {
    response.status(401).json({ error: 'Authentication is required.' });
    return null;
  }

  const payload = verifyAppToken(accessToken);
  if (!payload || !['Super Admin', 'Admin'].includes(payload.role)) {
    response.status(403).json({ error: 'Admin or Super Admin access is required.' });
    return null;
  }

  return payload;
};

const requireAuthenticatedUser = async (request, response) => {
  const authorization = request.headers.authorization || '';
  const accessToken = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : '';

  const payload = verifyAppToken(accessToken);
  if (payload && RBAC_ALLOWED_ROLES.includes(normalizeRole(payload.role))) {
    return payload;
  }

  response.status(401).json({ error: 'Authentication is required.' });
  return null;
};

// Users list (Authenticated staff for Org Chart and Directory)
app.get('/api/users', async (request, response) => {
  if (!(await requireAuthenticatedUser(request, response))) return;

  try {
    const { data: users, error } = await getSupabase()
      .from('users')
      .select('id, username, email, full_name, role, is_active, avatar_url, assigned_places')
      .order('role', { ascending: true })
      .order('full_name', { ascending: true });

    if (error) throw error;
    return response.json(users || []);
  } catch (error) {
    console.error('Error loading users:', error);
    return response.status(500).json({ error: 'Unable to load user accounts.' });
  }
});

// Update user profile / avatar / assigned places (Admin and Super Admin)
const handleUpdateUser = async (request, response) => {
  if (!(await requireAdminOrSuperAdmin(request, response))) return;

  const targetId = request.params.id;
  const { full_name, avatar_url, assigned_places } = request.body || {};

  const updates = { updated_at: new Date().toISOString() };
  if (full_name !== undefined && full_name !== null) updates.full_name = full_name;
  if (avatar_url !== undefined && avatar_url !== null) updates.avatar_url = avatar_url;
  if (assigned_places !== undefined && assigned_places !== null) updates.assigned_places = assigned_places;

  try {
    const { data: updated, error } = await getSupabase()
      .from('users')
      .update(updates)
      .eq('id', targetId)
      .select('id, username, email, full_name, role, is_active, avatar_url, assigned_places')
      .maybeSingle();

    if (error) {
      if (error.code === '22P02') return response.status(404).json({ error: 'User not found.' });
      throw error;
    }
    if (!updated) return response.status(404).json({ error: 'User not found.' });
    return response.json(updated);
  } catch (error) {
    console.error('Error updating user profile:', error);
    return response.status(500).json({ error: 'Unable to update user details.' });
  }
};

app.put('/api/users/:id', handleUpdateUser);
app.patch('/api/users/:id', handleUpdateUser);

// Calendar Events
app.get('/api/calendar-events', async (request, response) => {
  const user = await requireAuthenticatedUser(request, response);
  if (!user) return;

  try {
    const supabase = getSupabase();
    const { data: adminOwner, error: adminError } = await supabase
      .from('users')
      .select('id')
      .ilike('username', 'admin')
      .maybeSingle();

    if (adminError) throw adminError;
    const fallbackOwnerId = adminOwner?.id || null;

    const { data: events, error: eventsError } = await supabase
      .from('calendar_events')
      .select('id, title, event_date, start_time, end_time, description, created_by, created_at')
      .order('event_date', { ascending: true })
      .order('start_time', { ascending: true });

    if (eventsError) throw eventsError;

    const scopedEvents = filterCalendarEventsForUser(events || [], user.userId, fallbackOwnerId)
      .map((event) => ({
        ...event,
        event_date: normalizeCalendarDateValue(event.event_date),
      }));
    return response.json(scopedEvents);
  } catch (error) {
    console.error('Error loading calendar events:', error);
    return response.status(500).json({ error: 'Unable to load calendar events.' });
  }
});

app.post('/api/calendar-events', async (request, response) => {
  const user = await requireAuthenticatedUser(request, response);
  if (!user) return;

  const submittedEvent = request.body || {};
  const eventDate = normalizeCalendarDateValue(submittedEvent.date);
  const event = {
    title: String(submittedEvent.title || '').trim(),
    event_date: eventDate,
    start_time: submittedEvent.startTime || null,
    end_time: submittedEvent.endTime || null,
    description: String(submittedEvent.description || '').trim() || null,
    created_by: user.userId,
  };

  if (!event.title || !event.event_date) {
    return response.status(400).json({ error: 'Valid event title and date are required.' });
  }
  if ((event.start_time && !event.end_time) || (!event.start_time && event.end_time)
    || (event.start_time && event.end_time && event.end_time <= event.start_time)) {
    return response.status(400).json({ error: 'Both event times are required when specifying a time range.' });
  }

  try {
    const { data: created, error } = await getSupabase()
      .from('calendar_events')
      .insert([event])
      .select('*')
      .single();

    if (error) throw error;
    return response.status(201).json({
      ...created,
      event_date: normalizeCalendarDateValue(created.event_date),
    });
  } catch (error) {
    console.error('Error saving calendar event:', error);
    return response.status(500).json({ error: 'Unable to save calendar event.' });
  }
});

const handleUpdateCalendarEvent = async (request, response) => {
  const user = await requireAuthenticatedUser(request, response);
  if (!user) return;

  const eventId = Number(request.params.id);
  const submittedEvent = request.body || {};
  if (!Number.isInteger(eventId)) {
    return response.status(400).json({ error: 'Valid event ID is required.' });
  }

  const eventDate = normalizeCalendarDateValue(submittedEvent.date || submittedEvent.event_date);
  const title = String(submittedEvent.title || '').trim();
  const description = String(submittedEvent.description || '').trim() || null;
  if (!title || !eventDate) {
    return response.status(400).json({ error: 'Valid event title and date are required.' });
  }

  try {
    const supabase = getSupabase();
    const { data: existing, error: fetchError } = await supabase
      .from('calendar_events')
      .select('id, created_by')
      .eq('id', eventId)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!existing) return response.status(404).json({ error: 'Event not found.' });

    const isAdmin = ['Admin', 'Super Admin'].includes(String(user.role || '').trim());
    const isOwner = !existing.created_by || String(existing.created_by) === String(user.userId);
    if (!isAdmin && !isOwner) {
      return response.status(403).json({ error: 'You can only edit events you created.' });
    }

    const { data: updated, error: updateError } = await supabase
      .from('calendar_events')
      .update({
        title,
        event_date: eventDate,
        description,
        updated_at: new Date().toISOString(),
      })
      .eq('id', eventId)
      .select('*')
      .maybeSingle();

    if (updateError) throw updateError;
    if (!updated) return response.status(404).json({ error: 'Event not found.' });
    return response.json({ ...updated, event_date: normalizeCalendarDateValue(updated.event_date) });
  } catch (error) {
    console.error('Error updating calendar event:', error);
    return response.status(500).json({ error: 'Unable to update calendar event.' });
  }
};

app.put('/api/calendar-events/:id', handleUpdateCalendarEvent);
app.patch('/api/calendar-events/:id', handleUpdateCalendarEvent);

app.delete('/api/calendar-events/:id', async (request, response) => {
  const user = await requireAuthenticatedUser(request, response);
  if (!user) return;

  const eventId = Number(request.params.id);
  if (!Number.isInteger(eventId)) {
    return response.status(400).json({ error: 'Valid event ID is required.' });
  }

  try {
    const supabase = getSupabase();
    const { data: existing, error: fetchError } = await supabase
      .from('calendar_events')
      .select('id, created_by')
      .eq('id', eventId)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!existing) return response.status(404).json({ error: 'Event not found.' });

    const isAdmin = ['Admin', 'Super Admin'].includes(String(user.role || '').trim());
    const isOwner = !existing.created_by || String(existing.created_by) === String(user.userId);
    if (!isAdmin && !isOwner) {
      return response.status(403).json({ error: 'You can only delete events you created.' });
    }

    const { data: deleted, error: deleteError } = await supabase
      .from('calendar_events')
      .delete()
      .eq('id', eventId)
      .select('id')
      .maybeSingle();

    if (deleteError) throw deleteError;
    if (!deleted) return response.status(404).json({ error: 'Event not found.' });
    return response.status(204).send();
  } catch (error) {
    console.error('Error deleting calendar event:', error);
    return response.status(500).json({ error: 'Unable to delete calendar event.' });
  }
});

// Employers List
app.get('/api/employers', async (request, response) => {
  const user = await requireAuthenticatedUser(request, response);
  if (!user) return;

  try {
    const { data: employers, error } = await getSupabase()
      .from('employers')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) throw error;
    return response.json(filterEmployersForUser(employers || [], user));
  } catch (error) {
    console.error('Error loading employers:', error);
    return response.status(500).json({ error: 'Unable to load employers.' });
  }
});

// Employer Summary
app.get('/api/employer-summary', async (request, response) => {
  const user = await requireAuthenticatedUser(request, response);
  if (!user) return;

  try {
    const { data, error } = await getSupabase()
      .from('employers')
      .select('assigned_view, status, payer_type, total_amount, payment_total, soa_date, billing_date, soa2_date, soa3_date, with_installment_plan');

    if (error) throw error;
    const scopedData = filterEmployersForUser(data || [], user);

    const now = new Date();
    const isDueRecord = (employer) => {
      const status = String(employer.status || '').trim().toLowerCase();
      if (status.includes('legal') || status === 'settled' || (status.includes('settled') && !status.includes('unsettled'))) return false;
      const servedDateStr = employer.soa3_date || employer.soa2_date || employer.soa_date || employer.billing_date;
      if (!servedDateStr) return false;
      const served = new Date(servedDateStr);
      if (isNaN(served.getTime())) return false;
      const diffDays = Math.floor((now - served) / (1000 * 60 * 60 * 24));
      return diffDays >= 15;
    };

    const summary = ['AO1', 'AO2', 'AO3'].reduce((result, viewName) => {
      const employers = (scopedData || []).filter((employer) => employer.assigned_view === viewName);
      const soa1 = employers.filter((e) => String(e.status || '').includes('1st SOA')).length;
      const soa2 = employers.filter((e) => String(e.status || '').includes('2nd SOA')).length;
      const soa3 = employers.filter((e) => String(e.status || '').includes('3rd SOA')).length;
      const legal = employers.filter((e) => String(e.status || '').toLowerCase().includes('legal')).length;
      const dueCount = employers.filter(isDueRecord).length;

      const rpCount = employers.filter((e) => {
        const pt = (e.payer_type || '').toLowerCase();
        return pt.includes('regular') || pt === 'rp';
      }).length;
      const ipCount = employers.filter((e) => {
        const pt = (e.payer_type || '').toLowerCase();
        return pt.includes('interim') || pt === 'ip';
      }).length;
      const npCount = employers.filter((e) => {
        const pt = (e.payer_type || '').toLowerCase();
        return pt.includes('non') || pt.includes('special') || pt === 'np';
      }).length;
      const spCount = npCount;
      const nrCount = employers.filter((e) => {
        const pt = (e.payer_type || '').toLowerCase();
        return pt === 'nr' || pt.includes('new registrant');
      }).length;
      const reactCount = employers.filter((e) => (e.payer_type || '').toLowerCase().startsWith('reactivated')).length;
      const installmentCount = employers.filter((e) => Boolean(e.with_installment_plan)).length;

      const billed = employers.reduce((total, e) => total + Number(e.total_amount || 0), 0);
      const collected = employers.reduce((total, e) => total + Number(e.payment_total || 0), 0);
      const balance = Math.max(0, billed - collected);
      const collectionRate = billed > 0 ? ((collected / billed) * 100).toFixed(1) + '%' : '0.0%';

      result[viewName] = {
        total: employers.length,
        soa1,
        soa2,
        soa3,
        legal,
        dueCount,
        rpCount,
        ipCount,
        npCount,
        spCount,
        nrCount,
        reactCount,
        installmentCount,
        billed: billed.toFixed(2),
        collected: collected.toFixed(2),
        balance: balance.toFixed(2),
        collectionRate,
      };
      return result;
    }, {});

    return response.json(summary);
  } catch (error) {
    console.error('Error loading employer summary:', error);
    return response.status(500).json({ error: 'Unable to load employer summary.' });
  }
});

// Add Employer
app.post('/api/employers', async (request, response) => {
  const user = await requireAuthenticatedUser(request, response);
  if (!user) return;

  const employer = { ...request.body };
  const officerView = officerViewForRole(user.role);
  if (officerView && employer.assigned_view !== officerView) {
    return response.status(403).json({ error: `Account Assistant access is limited to ${officerView}.` });
  }
  const requiredFields = ['assigned_view', 'employer_number', 'employer_name', 'status'];

  if (requiredFields.some((field) => !employer[field])) {
    return response.status(400).json({ error: 'Missing required employer fields.' });
  }

  const insertPayload = pickFields(employer, ['assigned_view', ...EMPLOYER_UPDATABLE_FIELDS]);

  try {
    const { data: created, error } = await getSupabase()
      .from('employers')
      .insert([insertPayload])
      .select('*')
      .single();

    if (error) throw error;
    return response.status(201).json(created);
  } catch (error) {
    console.error('Error inserting employer:', error);
    return response.status(500).json({ error: 'Unable to save employer.' });
  }
});

// Update Employer
app.patch('/api/employers', async (request, response) => {
  const user = await requireAuthenticatedUser(request, response);
  if (!user) return;

  const id = Number(request.body?.id);
  const submittedEmployer = request.body?.employer;
  if (!Number.isInteger(id) || !submittedEmployer || !submittedEmployer.employer_number || !submittedEmployer.employer_name || !submittedEmployer.status) {
    return response.status(400).json({ error: 'Valid employer data is required.' });
  }

  const officerView = officerViewForRole(user.role);

  try {
    const supabase = getSupabase();
    const { data: existing, error: fetchError } = await supabase
      .from('employers')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!existing || (officerView && existing.assigned_view !== officerView)) {
      return response.status(404).json({ error: 'Employer was not found in your assigned view.' });
    }

    const updatePayload = pickFields(submittedEmployer, EMPLOYER_UPDATABLE_FIELDS);
    if (Object.keys(updatePayload).length === 0) {
      return response.json(existing);
    }

    const { data: updated, error: updateError } = await supabase
      .from('employers')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (updateError) throw updateError;
    return response.json(updated);
  } catch (error) {
    console.error('Error updating employer:', error);
    return response.status(500).json({ error: 'Unable to update employer.' });
  }
});

// Delete Employers
app.delete('/api/employers', async (request, response) => {
  const user = await requireAuthenticatedUser(request, response);
  if (!user) return;

  const ids = Array.isArray(request.body?.ids) ? request.body.ids : [];
  if (!ids.length || ids.some((id) => !Number.isInteger(Number(id)))) {
    return response.status(400).json({ error: 'Valid employer IDs are required.' });
  }

  const officerView = officerViewForRole(user.role);
  const numericIds = ids.map(Number);

  try {
    let query = getSupabase()
      .from('employers')
      .delete()
      .in('id', numericIds);

    if (officerView) {
      query = query.eq('assigned_view', officerView);
    }

    const { error } = await query;
    if (error) throw error;
    return response.status(204).send();
  } catch (error) {
    console.error('Error deleting employers:', error);
    return response.status(500).json({ error: 'Unable to delete employers.' });
  }
});

module.exports = app;
module.exports.validateRbacLogin = validateRbacLogin;
module.exports.normalizeCalendarDateValue = normalizeCalendarDateValue;
module.exports.filterEmployersForUser = filterEmployersForUser;

if (require.main === module) {
  const port = Number(process.env.PORT) || 3002;
  initDb().then(() => {
    app.listen(port, '0.0.0.0', () => {
      console.log(`SSS Toledo Operations Dashboard running at http://localhost:${port}`);
    });
  }).catch((err) => {
    console.error('Database initialization failed:', err);
    process.exit(1);
  });
}
