/**
 * API Service for Search Engine Backend
 */

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

function getStoredToken() {
  try {
    return localStorage.getItem('reuters_auth_token') || '';
  } catch {
    return '';
  }
}

export async function apiRequest(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const storedToken = getStoredToken();
  const baseHeaders = {
    Accept: 'application/json',
    ...(storedToken ? { Authorization: `Bearer ${storedToken}` } : {}),
    ...(options.headers || {})
  };
  try {
    const res = await fetch(url, {
      ...options,
      headers: baseHeaders
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(errData.detail || `Request failed with status ${res.status}`);
    }

    return await res.json();
  } catch (error) {
    console.error(`API Error on ${endpoint}:`, error);
    throw error;
  }
}

export const api = {
  // Health
  checkHealth: () => apiRequest('/health'),

  // Dataset
  loadSample: (limit = null) =>
    apiRequest(limit ? `/dataset/sample?limit=${encodeURIComponent(limit)}` : '/dataset/sample'),
  loadPart2Corpus: (limit = null) =>
    apiRequest(limit ? `/dataset/part2?limit=${encodeURIComponent(limit)}` : '/dataset/part2'),
  uploadFile: (file, limit = null) => {
    const formData = new FormData();
    formData.append('file', file);
    const endpoint = limit ? `/dataset/upload?limit=${encodeURIComponent(limit)}` : '/dataset/upload';
    return apiRequest(endpoint, {
      method: 'POST',
      body: formData
    });
  },
  subsetDataset: (limit = null) =>
    apiRequest('/dataset/subset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit })
    }),
  getDocuments: (page = 1, pageSize = 10) =>
    apiRequest(`/dataset/documents?page=${page}&page_size=${pageSize}`),
  getDocumentDetail: (docId) => apiRequest(`/dataset/documents/${docId}`),

  // Pipeline
  getSteps: () => apiRequest('/pipeline/steps'),
  previewPipeline: (text, stepOrder) =>
    apiRequest('/pipeline/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, step_order: stepOrder })
    }),

  // Indexing
  generateIndexes: (stepOrder) =>
    apiRequest('/index/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step_order: stepOrder })
    }),
  getMetrics: () => apiRequest('/index/metrics'),
  getMatrixSlice: (model = 'tfidf', matrixType = 'doc_term', page = 1, pageSize = 15, termFilter = '') => {
    const params = new URLSearchParams({
      model,
      matrix_type: matrixType,
      page: page.toString(),
      page_size: pageSize.toString(),
      term_filter: termFilter
    });
    return apiRequest(`/index/matrix?${params.toString()}`);
  },
  getPostings: (model = 'tfidf', query = '', page = 1, pageSize = 20) => {
    const params = new URLSearchParams({
      model,
      query,
      page: page.toString(),
      page_size: pageSize.toString()
    });
    return apiRequest(`/index/postings?${params.toString()}`);
  },

  // Export / Persistence Registry
  saveIndex: (name) =>
    apiRequest('/export/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    }),
  getSavedIndexes: () => apiRequest('/export/saved-list'),
  loadSavedIndex: (filename) =>
    apiRequest('/export/load', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename })
    }),
  uploadIndexCheckpoint: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest('/export/upload', {
      method: 'POST',
      body: formData
    });
  },
  deleteSavedIndex: (filename) =>
    apiRequest(`/export/saved/${encodeURIComponent(filename)}`, {
      method: 'DELETE'
    }),
  downloadSavedIndex: async (filename, fmt = 'json') => {
    const params = new URLSearchParams({ fmt });
    const url = `${BASE_URL}/export/download/${encodeURIComponent(filename)}?${params.toString()}`;
    const storedToken = getStoredToken();
    const res = await fetch(url, {
      headers: storedToken ? { Authorization: `Bearer ${storedToken}` } : {}
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(errData.detail || `Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const baseName = filename.replace(/\.(json|pkl)$/i, '');
    const outName = `${baseName}.${fmt === 'pkl' ? 'pkl' : 'json'}`;
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = outName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
    return outName;
  },
  exportClassesJson: () => apiRequest('/export/classes', { method: 'POST' }),

  // Part 2: Search Configuration & Execution
  getSearchConfig: () => apiRequest('/search/config'),
  updateSearchConfig: (config) =>
    apiRequest('/search/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config)
    }),
  getTestQueries: () => apiRequest('/search/test-queries'),
  runSearch: (query, testQid = null, token = null) =>
    apiRequest('/search/query', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ query, test_qid: testQid })
    }),

  // Part 2: Admin Auth, History & Profile (no self-registration)
  loginUser: (username, password) =>
    apiRequest('/users/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    }),
  logoutUser: (token) =>
    apiRequest('/users/logout', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    }),
  getMyProfile: (token) =>
    apiRequest('/users/me', {
      headers: { Authorization: `Bearer ${token}` }
    }),
  markResultRelevance: (historyId, newid, relevant, token) =>
    apiRequest(`/users/history/${historyId}/relevance`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ newid, relevant })
    }),
  saveSearchEntry: (historyId, token) =>
    apiRequest(`/users/history/${historyId}/save`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    }),
  deleteSavedSearch: (historyId, token) =>
    apiRequest(`/users/saved/${historyId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    }),
  downloadSearchHistory: async (historyId, fmt, token) => {
    const url = `${BASE_URL}/users/history/${historyId}/download?fmt=${encodeURIComponent(fmt)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(errData.detail || `Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const outName = `search_${historyId}.${fmt === 'json' ? 'json' : 'csv'}`;
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = outName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
    return outName;
  },

  // Part 2: Model Evaluation
  getEvalSummary: () => apiRequest('/eval/summary'),
  runEvaluation: () => apiRequest('/eval/run', { method: 'POST' }),
  exportEvalFile: async (fmt = 'csv') => {
    const cleanFmt = fmt === 'json' ? 'json' : 'csv';
    const url = `${BASE_URL}/eval/export/${cleanFmt}`;
    const storedToken = getStoredToken();
    const res = await fetch(url, {
      headers: storedToken ? { Authorization: `Bearer ${storedToken}` } : {}
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const outName = `evaluation_summary.${cleanFmt}`;
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = outName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
    return outName;
  }
};
