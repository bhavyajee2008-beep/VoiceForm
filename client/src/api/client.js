const TOKEN_KEY = 'vf_admin_token';

export function getAdminToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setAdminToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getAdminToken();
  if (options.auth && token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers
  });

  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    const text = await res.text();
    data = { error: text };
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.invalidLanguage = Boolean(data?.invalidLanguage);
    err.invalidInput = Boolean(data?.invalidInput);
    throw err;
  }

  return data;
}

export const api = {
  health: () => request('/api/health'),

  login: (username, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    }),

  demoLogin: () =>
    request('/api/auth/demo-login', {
      method: 'POST'
    }),

  me: () => request('/api/auth/me', { auth: true }),

  listForms: () => request('/api/forms', { auth: true }),

  getForm: (formId) => request(`/api/forms/${encodeURIComponent(formId)}`),

  parseFormFile: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/api/forms/parse', {
      method: 'POST',
      auth: true,
      body: fd
    });
  },

  createForm: (payload) =>
    request('/api/forms', {
      method: 'POST',
      auth: true,
      body: JSON.stringify(payload)
    }),

  updateForm: (formId, payload) =>
    request(`/api/forms/${encodeURIComponent(formId)}`, {
      method: 'PUT',
      auth: true,
      body: JSON.stringify(payload)
    }),

  deleteForm: (formId) =>
    request(`/api/forms/${encodeURIComponent(formId)}`, {
      method: 'DELETE',
      auth: true
    }),

  listFormSubmissions: (formId) =>
    request(`/api/forms/${encodeURIComponent(formId)}/submissions`, { auth: true }),

  listAllSubmissions: () => request('/api/submissions', { auth: true }),

  uploadApplicantFile: (formId, file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request(`/api/forms/${encodeURIComponent(formId)}/upload`, {
      method: 'POST',
      body: fd
    });
  },

  transcribeAudio: (audioBlob, fieldType = 'text') => {
    const fd = new FormData();
    const webmFile = new File([audioBlob], 'audio.webm', { type: 'audio/webm' });
    fd.append('audio', webmFile, 'audio.webm');
    if (fieldType) fd.append('fieldType', fieldType);
    return request('/api/transcribe', {
      method: 'POST',
      body: fd
    });
  },

  submitFormAnswers: (formId, answers) =>
    request(`/api/forms/${encodeURIComponent(formId)}/submissions`, {
      method: 'POST',
      body: JSON.stringify({ answers })
    }),

  askHelp: (payload) =>
    request('/api/help', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};
