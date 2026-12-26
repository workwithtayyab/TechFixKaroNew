import { PasswordInput } from '@/components/password-input';
import { useEffect, useState, useRef } from 'react';
import { useToast } from '@/components/ui/use-toast';

type AdminUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
};

type AdminForm = {
  id: string;
  email: string;
  role: string;
  password: string;
  confirmPassword: string;
  isEditing: boolean;
};

function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return '—';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).replace(/ /g, ' ');
}

function formatLastLogin(dateString: string | null | undefined): string {
  if (!dateString) return 'Pending invite';
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(dateString);
}

function getInitials(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'A';
}

function getDisplayName(email: string): string {
  return email.split('@')[0].replace(/[._-]/g, ' ');
}

export function AdminManager() {
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [form, setForm] = useState<AdminForm>({ id: '', email: '', role: 'Admin', password: '', confirmPassword: '', isEditing: false });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const { toast } = useToast();

  const dialogRef = useRef<HTMLDialogElement>(null);

  async function load() {
    try {
      const res = await fetch('/api/admin/admins');
      if (!res.ok) throw new Error('Failed to load admins');
      const data = await res.json();
      // Map API response to our type
      setAdmins((data || []).map((admin: any) => ({
        ...admin,
        name: getDisplayName(admin.email),
      })));
    } catch (e) {
      toast({
        title: 'Error loading admins',
        description: e instanceof Error ? e.message : 'Could not load admin users.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }

  async function post(path: string, body: unknown) {
    const r = await fetch(`/api/admin/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const errorText = await r.text();
      throw new Error(errorText);
    }
    return r;
  }

  async function saveForm() {
    if (form.password !== form.confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }
    // For editing, password is optional (leave empty to keep current)
    if (!form.isEditing && (!form.password || form.password.length < 8)) {
      setFormError('Password must be at least 8 characters.');
      return;
    }
    if (form.isEditing && form.password && form.password.length < 8) {
      setFormError('Password must be at least 8 characters.');
      return;
    }
    setFormError('');
    try {
      const payload: { email: string; role: string; password: string; id?: string } = {
        email: form.email,
        role: form.role.toLowerCase().replace(' ', '-'), // Convert "Admin" -> "admin", "Super Admin" -> "super-admin"
        password: form.password || (form.isEditing ? 'UNCHANGED' : ''), // Send UNCHANGED marker for edit with no password change
      };
      if (form.id) {
        payload.id = form.id;
      }
      await post('admins/upsert', payload);
      toast({
        title: 'Success',
        description: form.isEditing ? 'Admin user updated successfully.' : 'Admin user added successfully.',
        variant: 'default',
      });
      await load();
      setForm({ id: '', email: '', role: 'Admin', password: '', confirmPassword: '', isEditing: false });
      closeModal();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save admin user.');
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Could not save admin user.',
        variant: 'destructive',
      });
    }
  }

  function openEditModal(admin: AdminUser) {
    // Convert role from 'admin'/'super-admin' to 'Admin'/'Super Admin' for display
    const displayRole = admin.role === 'super-admin' ? 'Super Admin' : admin.role === 'technician' ? 'Technician' : 'Admin';
    setForm({
      id: admin.id,
      email: admin.email,
      role: displayRole,
      password: '',
      confirmPassword: '',
      isEditing: true,
    });
    setFormError('');
    dialogRef.current?.showModal();
  }

  async function toggleStatus(admin: AdminUser) {
    try {
      await post('admins/status', { id: admin.id, is_active: !admin.is_active });
      await load();
      toast({
        title: 'Success',
        description: `Admin ${admin.is_active ? 'deactivated' : 'activated'} successfully.`,
        variant: 'default',
      });
    } catch (e) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Could not update status.',
        variant: 'destructive',
      });
    }
  }

  async function deleteAdmin(admin: AdminUser) {
    if (!window.confirm(`Are you sure you want to delete admin ${admin.email}? This action cannot be undone.`)) {
      return;
    }
    setDeletingId(admin.id);
    try {
      await post('admins/delete', { id: admin.id });
      await load();
      toast({
        title: 'Success',
        description: 'Admin user deleted successfully.',
        variant: 'default',
      });
    } catch (e) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Could not delete admin user.',
        variant: 'destructive',
      });
    } finally {
      setDeletingId(null);
    }
  }

  function openModal() {
    setForm({ id: '', email: '', role: 'Admin', password: '', confirmPassword: '', isEditing: false });
    setFormError('');
    dialogRef.current?.showModal();
  }

  function closeModal() {
    dialogRef.current?.close();
  }

  useEffect(() => {
    void load();
  }, []);

  const activeCount = admins.filter(a => a.is_active).length;

  const filteredAdmins = admins.filter(admin => {
    const matchesSearch = admin.email.toLowerCase().includes(search.toLowerCase()) ||
      admin.name.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' ||
      (statusFilter === 'Active' && admin.is_active) ||
      (statusFilter === 'Deactivated' && !admin.is_active);
    const matchesRole = roleFilter === 'all' ||
      (roleFilter === 'Super Admin' && admin.role === 'super-admin') ||
      (roleFilter === 'Admin' && admin.role === 'admin') || (roleFilter === 'Technician' && admin.role === 'technician');
    return matchesSearch && matchesStatus && matchesRole;
  });

  const visibleCount = filteredAdmins.length;
  const totalCount = admins.length;

  const statusBadge = (isActive: boolean) => (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full ${
      isActive
        ? 'bg-success-container text-on-success-container'
        : 'bg-light-surface-container text-light-on-surface-variant'
    }`}>
      <span className="font-label text-label-sm">{isActive ? 'Active' : 'Deactivated'}</span>
    </span>
  );

  const editButton = (admin: AdminUser) => (
    <button
      type="button"
      onClick={() => void openEditModal(admin)}
      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container transition-colors duration-[120ms] ease-out"
      disabled={loading}
    >
      <span className="font-label text-label-md">Edit</span>
    </button>
  );

  const toggleButton = (admin: AdminUser) => (
    <button
      type="button"
      onClick={() => void toggleStatus(admin)}
      className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded ${
        admin.is_active
          ? 'bg-light-error-container text-light-on-error-container hover:bg-light-error hover:text-light-on-error'
          : 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container'
      } transition-colors duration-[120ms] ease-out`}
      disabled={loading}
    >
      <span className="font-label text-label-md">{admin.is_active ? 'Deactivate' : 'Reactivate'}</span>
    </button>
  );

  const roleDisplay = (role: string) => (
    <span className={`font-body text-body-md ${role === 'super-admin' ? 'text-light-on-surface' : 'text-light-on-surface-variant'}`}>
      {role === 'super-admin' ? 'Super Admin' : role === 'technician' ? 'Technician' : 'Admin'}
    </span>
  );

  return (
    <div className="admin-users-page">
      {/* Top Banner section */}
      <section className="admin-users-hero">
        <div className="admin-users-intro">
          <div className="admin-users-title-row">
            <span className="material-symbols-outlined text-[22px] text-light-primary" aria-hidden="true">admin_panel_settings</span>
            <h2 className="font-headline text-headline-md text-light-on-surface">Admin users</h2>
            <span className="admin-users-count">
              <span className="font-label text-label-sm tabular-nums">{activeCount} active</span>
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant max-w-prose text-pretty">
            Manage the accounts that can sign in to this workspace. Deactivation signs the admin out of every device immediately.
          </p>
        </div>

        <button
          onClick={openModal}
          className="admin-users-add"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">person_add</span>
          <span className="font-label text-label-lg">Add admin user</span>
        </button>
      </section>

      {/* Admins Table Card */}
      <section className="admin-users-card">
        {/* Toolbar: Title, Search, Status & Role Filters */}
        <div className="admin-users-toolbar">
          <div className="admin-users-table-title">
            <h3>Admin accounts</h3>
            <span>
              Showing {visibleCount} of {totalCount} accounts
            </span>
          </div>

          <div className="admin-users-filters">
            {/* Search Input */}
            <label className="admin-users-search">
              <span className="sr-only font-label text-label-md text-light-on-surface">Search admin</span>
              <div className="admin-users-search-field">
                <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">search</span>
                <input
                  id="admin-search-input"
                  type="search"
                  placeholder="Search admin..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="admin-users-control"
                />
              </div>
            </label>

            {/* Status Filter */}
            <label className="admin-users-select">
              <span className="sr-only font-label text-label-md">Filter by status</span>
              <select
                id="status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="admin-users-control"
              >
                <option value="all">All statuses</option>
                <option value="Active">Active</option>
                <option value="Deactivated">Deactivated</option>
              </select>
            </label>

            {/* Role Filter */}
            <label className="admin-users-select">
              <span className="sr-only font-label text-label-md">Filter by role</span>
              <select
                id="role-filter"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="admin-users-control"
              >
                <option value="all">All roles</option>
                <option value="Super Admin">Super Admin</option>
                <option value="Admin">Admin</option>
                <option value="Technician">Technician</option>
              </select>
            </label>
          </div>
        </div>

        {/* Data Table */}
        <div className="admin-users-table-wrap">
          <table className="admin-users-table">
            <thead>
              <tr>
                <th scope="col">
                  <span>Admin</span>
                </th>
                <th scope="col">
                  <span>Status</span>
                </th>
                <th scope="col">
                  <span>Role</span>
                </th>
                <th scope="col">
                  <span>Created</span>
                </th>
                <th scope="col">
                  <span>Last login</span>
                </th>
                <th scope="col" className="actions-heading">
                  <span>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody id="admins-tbody">
              {loading ? (
                <tr>
                  <td colSpan={6} className="admin-users-message">
                    Loading admin users...
                  </td>
                </tr>
              ) : filteredAdmins.length === 0 ? (
                <tr>
                  <td colSpan={6} className="admin-users-message">
                    <div className="admin-users-empty">
                      <div className="w-11 h-11 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface-variant">
                        <span className="material-symbols-outlined text-[22px]" aria-hidden="true">person_search</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <p className="font-headline text-title-md text-light-on-surface">No admin users match your search</p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">Try adjusting your search query or clearing active filters.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setStatusFilter('all');
                          setRoleFilter('all');
                        }}
                        className="admin-users-clear"
                      >
                        <span className="font-label text-label-md">Clear filters</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredAdmins.map((admin) => (
                  <tr
                    key={admin.id}
                    className="admin-users-row"
                    data-admin-search-id={admin.id}
                    data-email={admin.email}
                    data-name={admin.name}
                    data-status={admin.is_active ? 'Active' : 'Deactivated'}
                    data-role={admin.role === 'super-admin' ? 'Super Admin' : admin.role === 'technician' ? 'Technician' : 'Admin'}
                  >
                    <td className="admin-users-identity-cell">
                      <div className="admin-users-identity">
                        <div className="admin-users-avatar">
                          <span className="font-label text-label-md">{getInitials(admin.name)}</span>
                        </div>
                        <div className="admin-users-name">
                          <span>{admin.name}</span>
                          <span>{admin.email}</span>
                        </div>
                      </div>
                    </td>
                    <td className="status-cell">
                      {statusBadge(admin.is_active)}
                    </td>
                    <td>
                      {roleDisplay(admin.role)}
                    </td>
                    <td>
                      <span className="admin-users-date">{formatDate(admin.created_at)}</span>
                    </td>
                    <td>
                      <span className="admin-users-date">{formatLastLogin(admin.last_login_at)}</span>
                    </td>
                    <td className="admin-users-actions-cell">
                      <div className="admin-users-actions">
                        {editButton(admin)}
                        {toggleButton(admin)}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add/Edit Admin User Modal */}
      <dialog
        id="add-admin-dialog"
        ref={dialogRef}
        className="admin-users-dialog"
      >
        <form id="add-admin-form" onSubmit={(e) => { e.preventDefault(); void saveForm(); }} className="flex flex-col">
          <header className="flex items-start justify-between gap-gutter-md px-gutter-lg py-5 border-b border-light-outline-variant">
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {form.isEditing ? 'Edit admin user' : 'Add an admin user'}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {form.isEditing
                  ? 'Changes are applied immediately. Leave password blank to keep the current one.'
                  : 'New admins get a direct link the moment they are saved.'}
              </p>
            </div>
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close dialog"
              className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface transition-colors duration-[120ms] ease-out"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
            </button>
          </header>

          <div className="p-gutter-lg flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Email address</span>
              <input
                id="new-admin-email"
                type="email"
                required
                placeholder="colleague@tecelix.in"
                inputMode="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value.trim() })}
                readOnly={form.isEditing}
                className={`w-full rounded border border-light-outline-variant ${
                  form.isEditing
                    ? 'bg-light-surface-container-lowest text-light-on-surface-variant cursor-not-allowed'
                    : 'bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant/60 focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 transition-colors duration-[120ms] ease-out'
                }`}
              />
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {form.isEditing ? 'Email cannot be changed.' : 'This is the admin\'s sign-in email.'}
              </span>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Role</span>
              <select
                id="new-admin-role"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 transition-colors duration-[120ms] ease-out"
              >
                <option value="Admin">Admin</option>
                <option value="Technician">Technician</option>
                <option value="Super Admin">Super Admin</option>
              </select>
              <span className="font-body text-body-sm text-light-on-surface-variant">Only a super administrator can change roles.</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="new-admin-password" className="font-label text-label-md text-light-on-surface">Password</label>
                <PasswordInput
                  id="new-admin-password"
                  required={!form.isEditing}
                  minLength={8}
                  autoComplete={form.isEditing ? 'off' : 'new-password'}
                  placeholder={form.isEditing ? 'Leave blank to keep current' : '••••••••'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant/60 focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 transition-colors duration-[120ms] ease-out"
                />
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {form.isEditing ? 'Leave blank to keep current password. Minimum 8 characters if changing.' : 'Minimum 8 characters.'}
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="new-admin-confirm" className="font-label text-label-md text-light-on-surface">Confirm password</label>
                <PasswordInput
                  id="new-admin-confirm"
                  required={!form.isEditing}
                  minLength={8}
                  autoComplete={form.isEditing ? 'off' : 'new-password'}
                  placeholder={form.isEditing ? 'Leave blank to keep current' : '••••••••'}
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant/60 focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 transition-colors duration-[120ms] ease-out"
                />
                <span className="font-body text-body-sm text-light-on-surface-variant">Must match password.</span>
              </div>
            </div>

            <p
              hidden={!formError}
              role="alert"
              className="font-body text-body-sm text-light-error bg-light-error-container/60 px-3 py-2 rounded"
            >
              {formError}
            </p>
          </div>

          <footer className="flex items-center justify-end gap-gutter-sm px-gutter-lg py-4 bg-light-surface-container-low border-t border-light-outline-variant rounded-b-lg">
            <button
              type="button"
              onClick={closeModal}
              className="px-gutter-md py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container transition-colors duration-[120ms] ease-out"
            >
              <span className="font-label text-label-lg">Cancel</span>
            </button>
            <button
              type="submit"
              className="px-gutter-md py-2 rounded bg-light-inverse-surface text-light-inverse-on-surface hover:bg-light-primary hover:text-light-on-primary transition-colors duration-[120ms] ease-out"
              disabled={loading}
            >
              <span className="font-label text-label-lg">{form.isEditing ? 'Save changes' : 'Add admin user'}</span>
            </button>
          </footer>
        </form>
      </dialog>
    </div>
  );
}
