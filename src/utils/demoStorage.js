const ANALYSES_KEY = 'voxtruth_demo_analyses_v1';
const BASELINES_KEY = 'voxtruth_demo_baselines_v1';

function readList(key) {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeList(key, items) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(items));
  } catch {
    // sessionStorage quota fallback (keep latest items only)
    try {
      window.sessionStorage.setItem(key, JSON.stringify(items.slice(0, 15)));
    } catch {
      // ignore
    }
  }
}

export const demoStorage = {
  listAnalyses: async () => ({ analyses: readList(ANALYSES_KEY) }),

  createAnalysis: async (payload) => {
    const current = readList(ANALYSES_KEY);
    const created = {
      ...payload,
      id: Date.now() + Math.floor(Math.random() * 1000),
      created_at: new Date().toISOString().replace('T', ' ').slice(0, 19),
    };
    const next = [created, ...current].slice(0, 30);
    writeList(ANALYSES_KEY, next);
    return { analysis: created };
  },

  deleteAnalysis: async (id) => {
    const next = readList(ANALYSES_KEY).filter((item) => item.id !== id);
    writeList(ANALYSES_KEY, next);
    return { ok: true };
  },

  listBaselines: async () => ({ baselines: readList(BASELINES_KEY) }),

  createBaseline: async (payload) => {
    const current = readList(BASELINES_KEY);
    const created = {
      ...payload,
      id: Date.now() + Math.floor(Math.random() * 1000),
      created_at: new Date().toISOString(),
    };
    const next = [created, ...current].slice(0, 10);
    writeList(BASELINES_KEY, next);
    return { baseline: created };
  },

  deleteBaseline: async (id) => {
    const next = readList(BASELINES_KEY).filter((item) => item.id !== id);
    writeList(BASELINES_KEY, next);
    return { ok: true };
  },
};
