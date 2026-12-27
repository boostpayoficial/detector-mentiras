import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Webhook,
  Search,
  Edit3,
  Plus,
  X,
  KeyRound,
  Trash2,
  Loader2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Sparkles,
} from 'lucide-react';
import { api } from '../api.js';

const PLAN_OPTIONS = [
  { value: 'trial_1d', label: 'Teste (1 dia)' },
  { value: 'monthly', label: 'Mensal' },
  { value: 'quarterly', label: 'Trimestral' },
  { value: 'annual', label: 'Anual' },
  { value: 'lifetime', label: 'Vitalício' },
];

const STATUS_OPTIONS = [
  { value: 'active', label: 'Ativo' },
  { value: 'expired', label: 'Expirado' },
  { value: 'canceled', label: 'Cancelado' },
];

function formatDateBr(iso) {
  if (!iso) return 'Vitalício';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-BR');
}

function toDateInputValue(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function AdminView({ currentUserId, onStartTour }) {
  const [subTab, setSubTab] = useState('users'); // 'users' | 'webhooks'
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null); // { type: 'ok' | 'err', text }
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Modal state
  const [editing, setEditing] = useState(null); // user object or 'new'
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    plan_period: 'monthly',
    plan_name: '',
    subscription_status: 'active',
    expires_at: '',
    role: 'user',
  });
  const [saving, setSaving] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState(null);

  const webhookUrl = `${window.location.origin}/api/webhook/checkout`;

  const loadData = useCallback(async (searchTerm = '') => {
    setLoading(true);
    try {
      const [ovRes, usersRes, whRes] = await Promise.all([
        api.adminOverview(),
        api.adminListUsers(searchTerm),
        api.adminWebhooks(),
      ]);
      setStats(ovRes.stats);
      setUsers(usersRes.users || []);
      setLogs(whRes.logs || []);
    } catch (err) {
      setMessage({ type: 'err', text: err.message || 'Erro ao carregar dados admin.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openEditModal(user) {
    setMessage(null);
    setEditing(user);
    setForm({
      name: user.name || '',
      email: user.email || '',
      phone: user.phone || '',
      plan_period: user.plan_period || 'lifetime',
      plan_name: user.plan_name || '',
      subscription_status: user.subscription_status || 'active',
      expires_at: toDateInputValue(user.expires_at),
      role: user.role || 'user',
    });
  }

  function openCreateModal() {
    setMessage(null);
    setEditing('new');
    setForm({
      name: '',
      email: '',
      phone: '',
      plan_period: 'monthly',
      plan_name: 'Plano Pro',
      subscription_status: 'active',
      expires_at: '',
      role: 'user',
    });
  }

  async function handleSaveModal(e) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const payload = {
        ...form,
        expires_at: form.plan_period === 'lifetime' ? null : (form.expires_at ? `${form.expires_at}T23:59:59Z` : ''),
      };

      if (editing === 'new') {
        await api.adminCreateUser(payload);
        setMessage({ type: 'ok', text: 'Assinante adicionado! No primeiro acesso ele criará a própria senha.' });
      } else {
        await api.adminUpdateUser(editing.id, payload);
        setMessage({ type: 'ok', text: 'Dados do usuário atualizados com sucesso.' });
      }
      setEditing(null);
      await loadData(query);
    } catch (err) {
      setMessage({ type: 'err', text: err.message || 'Erro ao salvar usuário.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPassword(user) {
    if (!window.confirm(`Redefinir a senha de ${user.email}? Ele precisará criar uma nova senha no próximo acesso.`)) {
      return;
    }
    try {
      await api.adminResetPassword(user.id);
      setMessage({ type: 'ok', text: `Senha de ${user.email} redefinida para primeiro acesso.` });
      setEditing(null);
      await loadData(query);
    } catch (err) {
      setMessage({ type: 'err', text: err.message || 'Erro ao redefinir senha.' });
    }
  }

  async function handleDeleteUser(user) {
    if (!window.confirm(`Excluir permanentemente ${user.email} e todas as análises desta conta?`)) {
      return;
    }
    try {
      await api.adminDeleteUser(user.id);
      setMessage({ type: 'ok', text: `Usuário ${user.email} removido.` });
      setEditing(null);
      await loadData(query);
    } catch (err) {
      setMessage({ type: 'err', text: err.message || 'Erro ao excluir usuário.' });
    }
  }

  async function handleCopyWebhook() {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // noop
    }
  }

  const filteredUsers = users.filter((u) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      u.email?.toLowerCase().includes(q) ||
      u.name?.toLowerCase().includes(q) ||
      u.plan_label?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 pb-6">
      {/* KPI summary */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="panel-forensic rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-400">Usuários</div>
          <div className="font-mono-tabular text-2xl font-bold text-white mt-0.5">
            {stats?.totalUsers ?? '—'}
          </div>
          <div className="text-[10px] text-emerald-400 mt-0.5">
            {stats?.activeUsers ?? 0} ativos
          </div>
        </div>
        <div className="panel-forensic rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-400">Aguardando Senha</div>
          <div className="font-mono-tabular text-2xl font-bold text-amber-300 mt-0.5">
            {stats?.pendingPassword ?? '—'}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {stats?.totalAnalyses ?? 0} análises totais
          </div>
        </div>
      </div>

      {/* Webhook endpoint banner */}
      <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/8 p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-cyan-200">
          <span className="inline-flex items-center gap-1.5">
            <Webhook className="h-3.5 w-3.5 text-cyan-400" />
            Endpoint do Webhook de Checkout
          </span>
          <button
            type="button"
            onClick={handleCopyWebhook}
            className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2 py-1 text-[10px] font-semibold text-cyan-200 active:scale-95"
          >
            {copiedUrl ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copiedUrl ? 'Copiado' : 'Copiar'}
          </button>
        </div>
        <p className="font-mono-tabular text-[11px] text-slate-300 break-all">
          POST {webhookUrl}
        </p>
      </div>

      {/* Admin button to replay / test interactive onboarding tour anytime */}
      {onStartTour && (
        <button
          type="button"
          onClick={onStartTour}
          className="w-full flex items-center justify-center gap-2 rounded-2xl border border-cyan-400/35 bg-gradient-to-r from-cyan-500/15 to-emerald-500/12 px-4 py-3 text-xs font-semibold text-cyan-200 active:scale-[0.98] transition"
        >
          <Sparkles className="h-4 w-4 text-cyan-300" />
          Testar Tutorial Interativo
        </button>
      )}

      {message && (
        <div
          className={`flex items-start gap-2 rounded-2xl border p-3 text-xs ${
            message.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          {message.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          )}
          <span className="flex-1">{message.text}</span>
          <button type="button" onClick={() => setMessage(null)} className="text-slate-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-slate-950/80 p-1">
        <button
          type="button"
          onClick={() => setSubTab('users')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
            subTab === 'users'
              ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Usuários ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('webhooks')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
            subTab === 'webhooks'
              ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Webhook className="h-3.5 w-3.5" />
          Webhooks ({logs.length})
        </button>
      </div>

      {subTab === 'users' ? (
        <>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar e-mail, nome ou plano..."
                className="w-full rounded-2xl border border-slate-800 bg-slate-950/75 pl-10 pr-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/60"
              />
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 px-3 text-xs font-semibold text-cyan-200 active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Novo
            </button>
            <button
              type="button"
              onClick={() => loadData(query)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-slate-800 bg-slate-950/75 text-slate-300"
              aria-label="Atualizar"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="space-y-2.5">
            {filteredUsers.map((u) => (
              <div key={u.id} className="panel-forensic rounded-2xl p-3.5 flex items-center gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-semibold text-white truncate max-w-[180px]">
                      {u.name || u.email}
                    </span>
                    {u.role === 'admin' && (
                      <span className="rounded-full bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-300">
                        Admin
                      </span>
                    )}
                    <span
                      className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                        u.subscription_status === 'active'
                          ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                          : 'bg-rose-500/12 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      {u.subscription_status === 'active' ? 'Ativo' : u.subscription_status === 'expired' ? 'Expirado' : 'Cancelado'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-400 truncate">{u.email}</p>

                  <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-[10px] font-mono-tabular text-slate-400">
                    <span className="text-cyan-300 font-semibold">{u.plan_label}</span>
                    <span>Venc.: {formatDateBr(u.expires_at)}</span>
                    <span>{u.analyses_count || 0} análises</span>
                    {!u.has_password && (
                      <span className="text-amber-300">• Sem senha (1º acesso)</span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openEditModal(u)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900/80 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 active:scale-95 transition"
                  aria-label="Editar usuário"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-2.5">
          {logs.length === 0 ? (
            <div className="panel-forensic rounded-2xl p-6 text-center text-xs text-slate-400">
              Nenhum webhook recebido ainda. Envie um POST para o endpoint acima para testar.
            </div>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="panel-forensic rounded-2xl p-3.5 space-y-2">
                <button
                  type="button"
                  onClick={() => setExpandedLogId(expandedLogId === log.id ? null : log.id)}
                  className="w-full text-left space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-cyan-300">
                      {log.event || 'evento'}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        log.processed_ok
                          ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                          : 'border-rose-500/30 bg-rose-500/12 text-rose-300'
                      }`}
                    >
                      {log.processed_ok ? 'OK' : 'Erro'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 truncate">{log.customer_email || 'Sem e-mail'}</p>
                  <p className="text-[11px] text-slate-400">{log.note}</p>
                  <div className="flex items-center gap-2 text-[10px] font-mono-tabular text-slate-500">
                    <span>Plano: {log.period || 'n/a'}</span>
                    {log.amount !== null && <span>· R$ {Number(log.amount).toFixed(2)}</span>}
                    <span>· {log.created_at}</span>
                  </div>
                </button>
                {expandedLogId === log.id && (
                  <pre className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-[10px] font-mono-tabular text-slate-300 overflow-x-auto max-h-56">
                    {log.payload_json}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Edit / Create User Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-3">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl border border-slate-700/80 bg-[#0b111a] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">
                {editing === 'new' ? 'Adicionar Assinante' : 'Editar Usuário'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="space-y-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Nome</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">E-mail</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Telefone</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Período do Plano</label>
                  <select
                    value={form.plan_period}
                    onChange={(e) => setForm({ ...form, plan_period: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                  >
                    {PLAN_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Status</label>
                  <select
                    value={form.subscription_status}
                    onChange={(e) => setForm({ ...form, subscription_status: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                  >
                    {STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {form.plan_period !== 'lifetime' && (
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Data de Vencimento (deixe vazio p/ recalcular automático)
                  </label>
                  <input
                    type="date"
                    value={form.expires_at}
                    onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Nome do Plano (exibição)</label>
                <input
                  type="text"
                  value={form.plan_name}
                  onChange={(e) => setForm({ ...form, plan_name: e.target.value })}
                  placeholder="Plano Pro"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-emerald-500 py-3 text-sm font-semibold text-slate-950 disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Salvar Alterações
              </button>
            </form>

            {editing !== 'new' && (
              <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => handleResetPassword(editing)}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 py-2.5 text-xs font-medium text-amber-200"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Redefinir Senha
                </button>
                {editing.id !== currentUserId && (
                  <button
                    type="button"
                    onClick={() => handleDeleteUser(editing)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Excluir
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
