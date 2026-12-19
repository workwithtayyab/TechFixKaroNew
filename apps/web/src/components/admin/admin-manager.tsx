import { useEffect, useState } from 'react';
import { UsersRound, Pencil } from 'lucide-react';

type AdminUser = {
  id: string;
  email: string;
  role: string;
  created_at: string;
};

type AdminForm = {
  id: string;
  email: string;
  role: string;
  password: string;
  confirmPassword: string;
};

export function AdminManager() {
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [form, setForm] = useState<AdminForm>({ id: '', email: '', role: 'admin', password: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function load() {
    try {
      const res = await fetch('/api/admin/enquiries');
      if (!res.ok) throw new Error('Failed to load admins');
      const data = await res.json();
      // The /api/admin/enquiries endpoint returns {items, admins} where admins are admin_users with role='admin'
      setAdmins(data.admins || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load admin users.');
    }
  }

  async function post(path: string, body: unknown) {
    const r = await fetch(`/api/admin/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(await r.text());
    return r;
  }

  async function saveForm() {
    // Validate password confirmation
    if (!form.id && form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    try {
      await post('admins/upsert', form);
      setSuccess(form.id ? 'Admin user updated.' : 'Admin user added.');
      await load();
      setForm({ id: '', email: '', role: 'admin', password: '', confirmPassword: '' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save admin user.');
    }
  }

  // Initially load admin users
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="admin-manager">
      <section className="admin-card">
        <div className="admin-card-head">
          <h2>Admin Users</h2>
          <p>Manage administrator accounts for the TechFixKaro admin panel.</p>
        </div>

        {error && <p className="admin-error" role="alert">{error}</p>}

        {success && <p className="admin-success" role="status">{success}</p>}

        {/* Admin form (add/edit) */}
        <form onSubmit={(e) => { e.preventDefault(); saveForm(); }} className="admin-form-small">
          <input type="hidden" value={form.id} />
          <div className="admin-field">
            <label htmlFor="admin-email">Email</label>
            <input
              id="admin-email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value.trim() })}
              aria-describedby="admin-email-help"
              placeholder="admin@example.com"
            />
            <small id="admin-email-help" className="field-hint">
              This will be the admin's login username.
            </small>
          </div>
          <div className="admin-field">
            <label htmlFor="admin-role">Role</label>
            <select
              id="admin-role"
              required
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="admin">Admin</option>
              <option value="super-admin">Super Admin</option>
            </select>
          </div>
          <div className="admin-field">
            <label htmlFor="admin-password">Password</label>
            <input
              id="admin-password"
              type="password"
              required={!form.id}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              aria-describedby="admin-password-help"
              placeholder="••••••••"
              minLength={8}
            />
            <small id="admin-password-help" className="field-hint">
              Minimum 8 characters. Required for new admins.
            </small>
          </div>
          {form.id ? (
            <div className="admin-field">
              <label htmlFor="admin-confirm-password">New Password</label>
              <input
                id="admin-confirm-password"
                type="password"
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                placeholder="••••••••"
                minLength={8}
              />
              <small className="field-hint">
                Leave blank to keep current password.
              </small>
            </div>
          ) : (
            <div className="admin-field">
              <label htmlFor="admin-confirm-password">Confirm Password</label>
              <input
                id="admin-confirm-password"
                type="password"
                required
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                placeholder="••••••••"
                minLength={8}
              />
              <small id="admin-confirm-password-help" className="field-hint">
                Must match password.
              </small>
            </div>
          )}
          <div className="admin-actions">
            <button className="button primary" type="submit">{form.id ? 'Update Admin' : 'Add Admin'}</button>
            {form.id && (
              <button
                type="button"
                className="button secondary"
                onClick={() => setForm({ id: '', email: '', role: 'admin', password: '', confirmPassword: '' })}
              >
                Clear
              </button>
            )}
          </div>
        </form>

        {/* Admins table */}
        <section className="admin-table-responsive">
          <h3>Admin Users List</h3>
          {admins.length === 0 ? (
            <p className="admin-empty">No admin users found.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((admin) => (
                  <tr key={admin.id}>
                    <td>{admin.email}</td>
                    <td>
                      <span className={`admin-badge${admin.role === 'admin' ? '' : ' inactive'}`}>
                        {admin.role}
                      </span>
                    </td>
                    <td>
                      {admin.created_at && !isNaN(Date.parse(admin.created_at)) ? new Date(admin.created_at).toLocaleDateString('en-IN', {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                      }) : 'Unknown'}
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Edit ${admin.email}`}
                          title="Edit admin"
                          onClick={() => setForm({ id: admin.id, email: admin.email, role: admin.role })}
                        >
                          <Pencil size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </section>
    </div>
  );
}