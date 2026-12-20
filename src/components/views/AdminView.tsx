import React, { useEffect, useState } from 'react';
import { Shield, Trash2 } from 'lucide-react';
import { apiFetch, formatFileSize, formatRelativeTime } from '../../lib/api.ts';
import type { UserProfile } from '../../types/app.ts';

export function AdminView({
  me,
  onToast,
}: {
  me: UserProfile;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<'overview' | 'users' | 'reports' | 'announcements' | 'audit'>('overview');
  const [stats, setStats] = useState<Record<string, number | boolean> | null>(null);
  const [users, setUsers] = useState<Array<{
    id: number;
    fullName: string;
    username: string;
    email: string;
    role: string;
    isVerified: boolean;
    isSuspended: boolean;
    isBanned: boolean;
    isOnline: boolean;
    createdAt: string;
  }>>([]);
  const [reports, setReports] = useState<Array<{
    id: number;
    targetType: string;
    targetId: number;
    reason: string;
    status: string;
    reporterName: string;
    createdAt: string;
  }>>([]);
  const [announcements, setAnnouncements] = useState<Array<{ id: number; title: string; body: string; severity: string; isActive: boolean }>>([]);
  const [logs, setLogs] = useState<Array<{ id: number; action: string; targetType: string; targetId: string; actorName: string; createdAt: string }>>([]);

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning'>('info');

  const load = async () => {
    try {
      const [o, u, r, a, l] = await Promise.all([
        apiFetch<{ stats: Record<string, number | boolean> }>('/api/admin/overview'),
        apiFetch<{ users: typeof users }>('/api/admin/users'),
        apiFetch<{ reports: typeof reports }>('/api/admin/reports'),
        apiFetch<{ announcements: typeof announcements }>('/api/admin/announcements'),
        apiFetch<{ logs: typeof logs }>('/api/admin/audit-logs'),
      ]);
      setStats(o.stats);
      setUsers(u.users);
      setReports(r.reports);
      setAnnouncements(a.announcements);
      setLogs(l.logs);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Admin access denied', 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-violet-700 text-white flex items-center justify-center">
          <Shield className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Administrator Dashboard</h2>
          <p className="text-sm text-slate-500">Signed in as {me.role.replace('_', ' ')} · Role-protected platform controls.</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 w-fit">
        {(['overview', 'users', 'reports', 'announcements', 'audit'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg capitalize ${
              tab === t ? 'bg-white dark:bg-[#241C38] shadow-sm text-slate-900 dark:text-white' : 'text-slate-500'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'overview' && stats && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            ['Registered users', String(stats.totalUsers)],
            ['Online right now', String(stats.onlineUsers)],
            ['Total messages', String(stats.totalMessages)],
            ['Total calls', String(stats.totalCalls)],
            ['Public & private groups', String(stats.totalGroups)],
            ['Total posts', String(stats.totalPosts)],
            ['Pending reports', String(stats.pendingReports)],
            ['Media storage', formatFileSize(Number(stats.storageBytes || 0))],
          ].map(([label, val]) => (
            <div key={label} className="p-5 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">{label}</div>
              <div className="font-display text-2xl font-bold tabular-nums mt-1">{val}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="p-3.5">User</th>
                <th className="p-3.5">Email</th>
                <th className="p-3.5">Role</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="p-3.5 font-medium">{u.fullName} (@{u.username})</td>
                  <td className="p-3.5 text-slate-500">{u.email}</td>
                  <td className="p-3.5 capitalize">{u.role.replace('_', ' ')}</td>
                  <td className="p-3.5">
                    {u.isBanned ? 'Banned' : u.isSuspended ? 'Suspended' : u.isVerified ? 'Verified' : 'Active'}
                  </td>
                  <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isVerified: !u.isVerified }),
                        });
                        load();
                        onToast('Verification updated');
                      }}
                      className="text-violet-700 dark:text-violet-400 hover:underline"
                    >
                      {u.isVerified ? 'Unverify' : 'Verify'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isSuspended: !u.isSuspended }),
                        });
                        load();
                      }}
                      className="text-amber-600 hover:underline"
                    >
                      {u.isSuspended ? 'Unsuspend' : 'Suspend'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isBanned: !u.isBanned }),
                        });
                        load();
                      }}
                      className="text-red-600 hover:underline"
                    >
                      {u.isBanned ? 'Unban' : 'Ban'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-3">
          {!reports.length ? (
            <p className="text-sm text-slate-500">No reports in the moderation queue.</p>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="p-4 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-sm">{r.reason}</div>
                  <div className="text-slate-500">
                    Target: {r.targetType} #{r.targetId} · Reported by {r.reporterName} · Status: {r.status}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/reports/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'resolved' }) });
                      load();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-violet-700 text-white text-xs"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/reports/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'dismissed' }) });
                      load();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'announcements' && (
        <div className="space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-semibold">Publish platform announcement</h3>
            <input type="text" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Title" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
            <textarea rows={2} value={annBody} onChange={(e) => setAnnBody(e.target.value)} placeholder="Message shown to all users" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
            <div className="flex items-center justify-between">
              <select value={annSeverity} onChange={(e) => setAnnSeverity(e.target.value as 'info' | 'warning')} className="px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700">
                <option value="info">Info</option>
                <option value="warning">Warning</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/admin/announcements', {
                    method: 'POST',
                    body: JSON.stringify({ title: annTitle, body: annBody, severity: annSeverity }),
                  });
                  setAnnTitle('');
                  setAnnBody('');
                  load();
                  onToast('Announcement published');
                }}
                className="px-4 py-2 rounded-xl bg-violet-700 text-white text-xs font-medium"
              >
                Publish
              </button>
            </div>
          </div>
          {announcements.map((a) => (
            <div key={a.id} className="p-4 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">{a.title}</div>
                <div className="text-xs text-slate-500">{a.body}</div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/admin/announcements/${a.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ isActive: !a.isActive }),
                  });
                  load();
                }}
                className="text-xs text-slate-500 hover:text-red-500 flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> {a.isActive ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="p-3.5">Action</th>
                <th className="p-3.5">Actor</th>
                <th className="p-3.5">Target</th>
                <th className="p-3.5 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="p-3.5">{l.action}</td>
                  <td className="p-3.5 font-sans">{l.actorName}</td>
                  <td className="p-3.5 text-slate-500">{l.targetType} #{l.targetId}</td>
                  <td className="p-3.5 text-right tabular-nums text-slate-400">{formatRelativeTime(l.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
