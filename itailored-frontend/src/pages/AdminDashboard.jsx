import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { admin as adminApi } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { UserCheck, UserX, Trash2, Shield } from 'lucide-react';

export default function AdminDashboard() {
  const { logout } = useAuth();
  const navigate   = useNavigate();
  const [users, setUsers]   = useState([]);
  const [filter, setFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    adminApi.users({ role: roleFilter || undefined })
      .then(setUsers)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, [roleFilter]);

  async function activate(id) {
    try {
      await adminApi.activateUser(id);
      setUsers(u => u.map(x => x.id === id ? {...x, is_active: true} : x));
      setMsg('User activated');
    } catch (e) { setMsg(e.message); }
  }

  async function deactivate(id) {
    try {
      await adminApi.deactivateUser(id);
      setUsers(u => u.map(x => x.id === id ? {...x, is_active: false} : x));
      setMsg('User deactivated');
    } catch (e) { setMsg(e.message); }
  }

  async function deleteUser(id) {
    if (!confirm('Permanently delete this user and all their data?')) return;
    try {
      await adminApi.deleteUser(id);
      setUsers(u => u.filter(x => x.id !== id));
      setMsg('User deleted');
    } catch (e) { setMsg(e.message); }
  }

  const filtered = users.filter(u =>
    !filter || u.full_name.toLowerCase().includes(filter.toLowerCase()) ||
    u.email.toLowerCase().includes(filter.toLowerCase())
  );

  const ROLE_BADGE = {
    tailor:   'bg-indigo-100 text-indigo-700',
    customer: 'bg-green-100 text-green-700',
    admin:    'bg-red-100 text-red-700',
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-indigo-700 text-white px-4 pt-10 pb-6">
        <div className="flex justify-between items-center">
          <div>
            <div className="flex items-center gap-2">
              <Shield size={20} />
              <h1 className="text-xl font-bold">Admin Dashboard</h1>
            </div>
            <p className="text-indigo-200 text-sm">{users.length} total users</p>
          </div>
          <button onClick={logout} className="text-indigo-200 text-sm hover:text-white">Logout</button>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 py-5 space-y-4">
        {msg && (
          <div className="bg-blue-50 border border-blue-100 text-blue-700 rounded-xl px-4 py-3 text-sm">{msg}</div>
        )}

        {/* Filters */}
        <div className="flex gap-2">
          <input
            className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
            placeholder="Search by name or email…"
            value={filter}
            onChange={e => setFilter(e.target.value)}
          />
          <select
            className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={roleFilter}
            onChange={e => { setRoleFilter(e.target.value); setLoading(true); }}
          >
            <option value="">All roles</option>
            <option value="tailor">Tailors</option>
            <option value="customer">Customers</option>
            <option value="admin">Admins</option>
          </select>
        </div>

        {/* Users table */}
        {loading ? (
          <div className="text-center py-10 text-gray-400">Loading users…</div>
        ) : (
          <div className="space-y-2">
            {filtered.map(u => (
              <div key={u.id} className="bg-white rounded-2xl shadow-sm p-4 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center text-gray-500 font-bold flex-shrink-0">
                  {u.full_name[0].toUpperCase()}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-gray-900 text-sm">{u.full_name}</p>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_BADGE[u.role] || 'bg-gray-100 text-gray-600'}`}>
                      {u.role}
                    </span>
                    {!u.is_active && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600">inactive</span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 truncate">{u.email}</p>
                  {u.city && <p className="text-xs text-gray-300">{u.city}</p>}
                </div>

                <div className="flex gap-1 flex-shrink-0">
                  {u.is_active ? (
                    <button onClick={() => deactivate(u.id)} title="Deactivate"
                      className="w-8 h-8 rounded-full bg-orange-50 flex items-center justify-center hover:bg-orange-100">
                      <UserX size={14} className="text-orange-500" />
                    </button>
                  ) : (
                    <button onClick={() => activate(u.id)} title="Activate"
                      className="w-8 h-8 rounded-full bg-green-50 flex items-center justify-center hover:bg-green-100">
                      <UserCheck size={14} className="text-green-600" />
                    </button>
                  )}
                  <button onClick={() => deleteUser(u.id)} title="Delete"
                    className="w-8 h-8 rounded-full bg-red-50 flex items-center justify-center hover:bg-red-100">
                    <Trash2 size={14} className="text-red-500" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
