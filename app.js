const SUPABASE_URL = 'https://blrfyfdlorfxcmhjmxfd.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJscmZ5ZmRsb3JmeGNtaGpteGZkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg0OTY3ODksImV4cCI6MjExNDA3Mjc4OX0.IP_voaxjwjNReof67vorzxdXVO3elyvX2XpcqJgQMgA';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let allEmployees = [];
let allAttendance = [];
let currentProfile = null;

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toast.classList.add('hidden'), 2600);
}

function statusBadge(status) {
    const s = (status || '').toLowerCase();
    const cls = s === 'present' || s === 'approved' ? 'badge-present'
        : s === 'on leave' || s === 'pending' ? 'badge-leave' : 'badge-absent';
    return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
}

// AUTH LOGIN
document.getElementById('login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = document.getElementById('login-btn');
    const errorEl = document.getElementById('login-error');
    errorEl.textContent = '';
    btn.disabled = true;

    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;

    const { data: authData, error: authError } = await db.auth.signInWithPassword({ email, password });
    if (authError || !authData.user) {
        btn.disabled = false;
        errorEl.textContent = authError?.message || 'Sign-in failed.';
        return;
    }

    const { data: profile, error: profError } = await db
        .from('profiles')
        .select('role, employee_id')
        .eq('auth_user_id', authData.user.id)
        .single();

    btn.disabled = false;
    if (profError || !profile) {
        errorEl.textContent = 'No role profile linked to this account.';
        return;
    }

    currentProfile = profile;
    document.getElementById('login-screen').classList.add('hidden');

    if (profile.role === 'admin') {
        document.getElementById('employee-dashboard').classList.add('hidden');
        document.getElementById('admin-dashboard').classList.remove('hidden');
        await loadAdminData();
        showToast('Signed in to ACtech.inc (ATI) Admin');
    } else {
        document.getElementById('admin-dashboard').classList.add('hidden');
        document.getElementById('employee-dashboard').classList.remove('hidden');
        await loadEmployeeData();
        showToast('Signed in to ACtech.inc (ATI) Employee Portal');
    }
});

async function logout() {
    await db.auth.signOut();
    currentProfile = null;
    document.getElementById('admin-dashboard').classList.add('hidden');
    document.getElementById('employee-dashboard').classList.add('hidden');
    document.getElementById('login-screen').classList.remove('hidden');
}
document.getElementById('admin-logout-btn').addEventListener('click', logout);
document.getElementById('emp-logout-btn').addEventListener('click', logout);

function openTab(dashboardId, tabId, btnElement) {
    const dashboard = document.getElementById(dashboardId);
    dashboard.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    dashboard.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(tabId).classList.add('active');
    btnElement.classList.add('active');
}

// ADMIN DATA
async function loadAdminData() {
    const [empRes, attRes, leaveRes] = await Promise.all([
        db.from('employees').select('*').order('id', { ascending: true }),
        db.from('attendance').select('id, employee_id, emp_name, att_date, status').order('att_date', { ascending: false }),
        db.from('leave_requests').select('id, employee_id, start_date, end_date, reason, status').order('id', { ascending: false })
    ]);

    allEmployees = empRes.data || [];
    allAttendance = attRes.data || [];

    const nameById = new Map(allEmployees.map(e => [e.id, e.name]));
    populateEmployeeSelect(allEmployees);
    renderEmployees(allEmployees);
    updateAdminKpis();

    document.getElementById('attendance-table-body').innerHTML = allAttendance.length
        ? allAttendance.map(r => `
            <tr>
                <td>${escapeHtml(nameById.get(r.employee_id) || r.emp_name || 'Unknown')}</td>
                <td>${escapeHtml(r.att_date)}</td>
                <td>${statusBadge(r.status)}</td>
            </tr>
        `).join('')
        : '<tr><td colspan="3">No attendance records.</td></tr>';

    const leaves = leaveRes.data || [];
    document.getElementById('admin-leave-body').innerHTML = leaves.length
        ? leaves.map(l => `
            <tr>
                <td>${escapeHtml(nameById.get(l.employee_id) || 'Employee #' + l.employee_id)}</td>
                <td>${escapeHtml(l.start_date)} to ${escapeHtml(l.end_date)}</td>
                <td>${escapeHtml(l.reason)}</td>
                <td>${statusBadge(l.status)}</td>
                <td>
                    <button class="btn-secondary" onclick="setLeaveStatus(${l.id}, 'Approved')">Approve</button>
                    <button class="btn-danger" onclick="setLeaveStatus(${l.id}, 'Rejected')">Reject</button>
                </td>
            </tr>
        `).join('')
        : '<tr><td colspan="5">No leave requests.</td></tr>';
}

function populateEmployeeSelect(list) {
    const sel = document.getElementById('att-employee-id');
    sel.innerHTML = list.map(e => `<option value="${e.id}">${escapeHtml(e.name)} (${escapeHtml(e.department)})</option>`).join('');
}

function updateAdminKpis() {
    document.getElementById('kpi-total-emp').textContent = allEmployees.length;
    document.getElementById('kpi-depts').textContent = new Set(allEmployees.map(e => e.department).filter(Boolean)).size;
    const payroll = allEmployees.reduce((s, e) => s + (Number(e.salary) || 0), 0);
    document.getElementById('kpi-payroll').textContent = '$' + payroll.toLocaleString(undefined, { maximumFractionDigits: 0 });
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('kpi-present').textContent = allAttendance.filter(r => r.att_date === today && r.status === 'Present').length;
}

function renderEmployees(list) {
    const tbody = document.getElementById('employee-table-body');
    tbody.innerHTML = list.length
        ? list.map(emp => `
            <tr>
                <td>${emp.id}</td>
                <td>${escapeHtml(emp.name)}</td>
                <td>${escapeHtml(emp.email)}</td>
                <td><span class="badge badge-dept">${escapeHtml(emp.department)}</span></td>
                <td>${escapeHtml(emp.job_title)}</td>
                <td>$${Number(emp.salary).toFixed(2)}</td>
                <td>
                    <button class="btn-secondary" onclick="editSalary(${emp.id}, ${Number(emp.salary)})">Edit Pay</button>
                    <button class="btn-danger" onclick="deleteEmployee(${emp.id}, '${escapeHtml(emp.name)}')">Delete</button>
                </td>
            </tr>
        `).join('')
        : '<tr><td colspan="7">No matching employees.</td></tr>';
}

document.getElementById('add-employee-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = document.getElementById('save-emp-btn');
    const statusMsg = document.getElementById('form-status');
    btn.disabled = true;

    const payload = {
        name: document.getElementById('emp-name').value.trim(),
        email: document.getElementById('emp-email').value.trim().toLowerCase(),
        department: document.getElementById('emp-dept').value.trim(),
        job_title: document.getElementById('emp-title').value.trim(),
        salary: parseFloat(document.getElementById('emp-salary').value)
    };

    const { error } = await db.from('employees').insert([payload]);
    btn.disabled = false;
    if (error) {
        statusMsg.style.color = '#991b1b';
        statusMsg.textContent = error.message;
        return;
    }
    this.reset();
    statusMsg.style.color = '#065f46';
    statusMsg.textContent = 'Employee saved.';
    showToast('Employee added');
    await loadAdminData();
});

async function editSalary(id, currentSalary) {
    const next = prompt('Enter new monthly salary (USD):', currentSalary);
    if (next === null) return;
    const salary = parseFloat(next);
    if (Number.isNaN(salary) || salary < 0) return showToast('Invalid salary');
    const { error } = await db.from('employees').update({ salary }).eq('id', id);
    if (!error) {
        showToast('Salary updated');
        await loadAdminData();
    }
}

async function deleteEmployee(id, name) {
    if (!confirm(`Delete ${name} from ACtech.inc?`)) return;
    const { error } = await db.from('employees').delete().eq('id', id);
    if (!error) {
        showToast('Employee removed');
        await loadAdminData();
    }
}

document.getElementById('search-input').addEventListener('input', function () {
    const q = this.value.toLowerCase();
    renderEmployees(allEmployees.filter(e => e.name.toLowerCase().includes(q) || e.department.toLowerCase().includes(q)));
});

function resetSearch() {
    document.getElementById('search-input').value = '';
    renderEmployees(allEmployees);
}

async function logAdminAttendance() {
    const employee_id = Number(document.getElementById('att-employee-id').value);
    const status = document.getElementById('att-status').value;
    const att_date = new Date().toISOString().split('T')[0];
    const emp = allEmployees.find(e => e.id === employee_id);

    const { error } = await db
        .from('attendance')
        .upsert([{ employee_id, emp_name: emp?.name || '', att_date, status }], { onConflict: 'employee_id,att_date' });
    if (!error) {
        showToast('Attendance recorded');
        await loadAdminData();
    }
}

async function setLeaveStatus(id, status) {
    const { error } = await db.from('leave_requests').update({ status }).eq('id', id);
    if (!error) {
        showToast(`Leave ${status.toLowerCase()}`);
        await loadAdminData();
    }
}

function exportAttendanceCsv() {
    const nameById = new Map(allEmployees.map(e => [e.id, e.name]));
    const rows = [['Employee', 'Date', 'Status']]
        .concat(allAttendance.map(r => [nameById.get(r.employee_id) || r.emp_name || '', r.att_date, r.status]));
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'actech-attendance.csv';
    a.click();
    URL.revokeObjectURL(url);
}

// EMPLOYEE DATA
async function loadEmployeeData() {
    const [dirRes, attRes, leaveRes] = await Promise.all([
        db.from('employee_directory').select('id, name, department, job_title').order('name', { ascending: true }),
        db.from('attendance').select('att_date, status').order('att_date', { ascending: false }),
        db.from('leave_requests').select('start_date, end_date, reason, status').order('id', { ascending: false })
    ]);

    const cols = dirRes.data || [];
    const me = cols.find(c => c.id === currentProfile.employee_id);
    document.getElementById('emp-kpi-name').textContent = me?.name || 'Employee';

    document.getElementById('emp-colleague-body').innerHTML = cols.map(c => `
        <tr><td>${escapeHtml(c.name)}</td><td><span class="badge badge-dept">${escapeHtml(c.department)}</span></td><td>${escapeHtml(c.job_title)}</td></tr>
    `).join('');

    const att = attRes.data || [];
    document.getElementById('emp-kpi-checkins').textContent = att.length;
    document.getElementById('emp-attendance-body').innerHTML = att.length
        ? att.map(r => `<tr><td>${escapeHtml(me?.name || 'Me')}</td><td>${escapeHtml(r.att_date)}</td><td>${statusBadge(r.status)}</td></tr>`).join('')
        : '<tr><td colspan="3">No check-ins yet.</td></tr>';

    const leaves = leaveRes.data || [];
    document.getElementById('emp-leave-body').innerHTML = leaves.length
        ? leaves.map(l => `<tr><td>${escapeHtml(l.start_date)} to ${escapeHtml(l.end_date)}</td><td>${escapeHtml(l.reason)}</td><td>${statusBadge(l.status)}</td></tr>`).join('')
        : '<tr><td colspan="3">No leave requests yet.</td></tr>';
}

async function logMyAttendance() {
    if (!currentProfile?.employee_id) return showToast('Account not linked to an employee record');
    const status = document.getElementById('emp-self-status').value;
    const att_date = new Date().toISOString().split('T')[0];
    const { error } = await db
        .from('attendance')
        .upsert([{ employee_id: currentProfile.employee_id, att_date, status }], { onConflict: 'employee_id,att_date' });
    if (!error) {
        showToast(`Checked in as ${status}`);
        await loadEmployeeData();
    }
}

async function submitLeaveRequest() {
    if (!currentProfile?.employee_id) return showToast('Account not linked to an employee record');
    const start_date = document.getElementById('leave-start').value;
    const end_date = document.getElementById('leave-end').value;
    const reason = document.getElementById('leave-reason').value.trim();
    if (!start_date || !end_date || !reason) return showToast('Fill start date, end date, and reason');

    const { error } = await db.from('leave_requests').insert([{
        employee_id: currentProfile.employee_id,
        start_date,
        end_date,
        reason
    }]);
    if (!error) {
        document.getElementById('leave-reason').value = '';
        showToast('Leave request submitted');
        await loadEmployeeData();
    }
}
