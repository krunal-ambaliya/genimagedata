/**
 * Centralized API client for Timect Catalog AI Studio.
 */

export const getCookie = (name) => {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  if (match) return decodeURIComponent(match[2]);
  return localStorage.getItem(name);
};

export const setCookie = (name, value, days = 365) => {
  if (typeof document === 'undefined') return;
  const maxAge = days * 24 * 60 * 60;
  document.cookie = `${name}=${encodeURIComponent(value)}; max-age=${maxAge}; path=/; SameSite=Lax`;
  try {
    localStorage.setItem(name, value);
  } catch (_) {}
};

const handleResponse = async (res) => {
  if (!res.ok) {
    let errorDetail = 'API request failed';
    try {
      const err = await res.json();
      errorDetail = err.detail || err.message || errorDetail;
    } catch (_) {
      errorDetail = `HTTP ${res.status}: ${res.statusText}`;
    }
    throw new Error(errorDetail);
  }
  return res.json();
};

export const api = {
  // System status & health
  getStatus: () => fetch('/api/status').then(handleResponse),
  getNextId: () => fetch('/api/id/next').then(handleResponse),

  // Products catalog
  getProducts: () => fetch('/api/products').then(handleResponse),
  saveProduct: (product) =>
    fetch('/api/db/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product }),
    }).then(handleResponse),

  // Source image library
  getLocalImages: () => fetch('/api/images').then(handleResponse),
  scanLocalFolder: (folder_path) =>
    fetch('/api/batch/scan-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder_path }),
    }).then(handleResponse),

  // Batch Manager
  listBatches: () => fetch('/api/batches').then(handleResponse),
  getBatch: (batchId) => fetch(`/api/batches/${batchId}`).then(handleResponse),
  createBatch: (data) =>
    fetch('/api/batches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),
  deleteBatch: (batchId) =>
    fetch(`/api/batches/${batchId}`, { method: 'DELETE' }).then(handleResponse),

  uploadBatchFiles: (batchId, files) => {
    const formData = new FormData();
    for (const f of files) {
      formData.append('files', f);
    }
    return fetch(`/api/batches/${batchId}/upload`, {
      method: 'POST',
      body: formData,
    }).then(handleResponse);
  },

  removeBatchItem: (batchId, itemId) =>
    fetch(`/api/batches/${batchId}/items/${itemId}`, { method: 'DELETE' }).then(handleResponse),

  updateBatchItem: (batchId, itemId, product) =>
    fetch(`/api/batches/${batchId}/items/${itemId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product }),
    }).then(handleResponse),

  pauseBatch: (batchId) =>
    fetch(`/api/batches/${batchId}/pause`, { method: 'POST' }).then(handleResponse),

  cancelBatch: (batchId) =>
    fetch(`/api/batches/${batchId}/cancel`, { method: 'POST' }).then(handleResponse),

  retryBatchFailed: (batchId) =>
    fetch(`/api/batches/${batchId}/retry`, { method: 'POST' }).then(handleResponse),

  verifyBatchCommit: (batchId, itemIds = null) =>
    fetch(`/api/batches/${batchId}/verify-commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_ids: itemIds }),
    }).then(handleResponse),

  commitBatchToDb: (batchId, itemIds = null) =>
    fetch(`/api/batches/${batchId}/commit-db`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_ids: itemIds }),
    }).then(handleResponse),

  commitBatchCloudinary: (batchId, itemIds = null) =>
    fetch(`/api/batches/${batchId}/commit-cloudinary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_ids: itemIds }),
    }).then(handleResponse),

  // Single Scanner tools
  analyzeImage: (formData) =>
    fetch('/api/analyze-image', {
      method: 'POST',
      body: formData,
    }).then(handleResponse),

  analyzeExisting: (filename, customId = null) => {
    const url = customId !== null
      ? `/api/analyze-existing/${encodeURIComponent(filename)}?custom_id=${customId}`
      : `/api/analyze-existing/${encodeURIComponent(filename)}`;
    return fetch(url, { method: 'POST' }).then(handleResponse);
  },

  uploadCloudinary: (id, image_filename, prefix = 'timect') =>
    fetch('/api/cloudinary/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, image_filename, prefix }),
    }).then(handleResponse),

  // Diagnostics
  testGemini: () => fetch('/api/test/gemini', { method: 'POST' }).then(handleResponse),
  testDatabase: () => fetch('/api/test/database', { method: 'POST' }).then(handleResponse),
  testCloudinary: () => fetch('/api/test/cloudinary', { method: 'POST' }).then(handleResponse),

  // Gemini Key settings
  getGeminiKeyStatus: () => fetch('/api/settings/gemini-key').then(handleResponse),
  setGeminiKey: (gemini_key) =>
    fetch('/api/settings/gemini-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gemini_key }),
    }).then(handleResponse),

  // Source Library Delete & Trash / Restore
  deleteImages: (filenames) =>
    fetch('/api/images/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filenames }),
    }).then(handleResponse),

  getTrashImages: () => fetch('/api/images/trash').then(handleResponse),

  restoreImages: (filenames) =>
    fetch('/api/images/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filenames }),
    }).then(handleResponse),

  emptyTrash: (filenames = null) =>
    fetch('/api/images/trash/empty', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filenames }),
    }).then(handleResponse),
};
