/**
 * Strictly isolated API client.
 * Uses HttpOnly cookie sessions via credentials: 'same-origin'.
 * ZERO use of localStorage or sessionStorage so user data can never leak across accounts.
 */
async function request(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Erro na requisição (${res.status})`);
    err.status = res.status;
    err.code = data?.code || null;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  // Auth (Two-step login, NO public signup)
  checkEmail: (email) =>
    request('/api/auth/check-email', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  setPassword: (email, password, confirmPassword) =>
    request('/api/auth/set-password', {
      method: 'POST',
      body: JSON.stringify({ email, password, confirmPassword }),
    }),

  login: (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () =>
    request('/api/auth/logout', {
      method: 'POST',
    }),

  me: () => request('/api/auth/me'),

  completeOnboarding: () =>
    request('/api/auth/complete-onboarding', {
      method: 'POST',
    }),

  // Isolated per-user Analyses
  listAnalyses: () => request('/api/analyses'),

  getAnalysis: (id) => request(`/api/analyses/${id}`),

  createAnalysis: (payload) =>
    request('/api/analyses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAnalysis: (id) =>
    request(`/api/analyses/${id}`, {
      method: 'DELETE',
    }),

  // Admin panel
  adminOverview: () => request('/api/admin/overview'),

  adminListUsers: (q = '') =>
    request(`/api/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`),

  adminCreateUser: (payload) =>
    request('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateUser: (id, payload) =>
    request(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminResetPassword: (id) =>
    request(`/api/admin/users/${id}/reset-password`, {
      method: 'POST',
    }),

  adminDeleteUser: (id) =>
    request(`/api/admin/users/${id}`, {
      method: 'DELETE',
    }),

  adminWebhooks: () => request('/api/admin/webhooks'),

  // Web Push notifications (periodic reminders for non-lifetime users)
  getVapidPublicKey: () => request('/api/notifications/vapid-public-key'),

  getPushStatus: () => request('/api/notifications/status'),

  subscribePush: (subscription) =>
    request('/api/notifications/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription }),
    }),

  unsubscribePush: (endpoint) =>
    request('/api/notifications/subscribe', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }),

  // Voice calibration baselines (isolated per user)
  listBaselines: () => request('/api/baselines'),

  createBaseline: (payload) =>
    request('/api/baselines', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteBaseline: (id) =>
    request(`/api/baselines/${id}`, {
      method: 'DELETE',
    }),
};
