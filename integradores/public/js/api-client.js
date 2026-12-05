(function (global) {
  'use strict';

  const TOKEN_KEY = 'cen406_admin_token';
  const LOCAL_SUBMISSIONS_KEY = 'cen406_local_submissions_backup';

  function getToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || '';
    } catch {
      return '';
    }
  }

  function setToken(token) {
    try {
      if (token) sessionStorage.setItem(TOKEN_KEY, token);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch (_) {}
  }

  function saveLocalSubmissionBackup(submission) {
    try {
      const list = JSON.parse(localStorage.getItem(LOCAL_SUBMISSIONS_KEY) || '[]');
      const idx = list.findIndex((s) => s.id === submission.id);
      if (idx >= 0) list[idx] = submission;
      else list.unshift(submission);
      localStorage.setItem(LOCAL_SUBMISSIONS_KEY, JSON.stringify(list.slice(0, 100)));
    } catch (_) {}
  }

  function getLocalSubmissionBackups() {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_SUBMISSIONS_KEY) || '[]');
    } catch {
      return [];
    }
  }

  async function request(path, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    const token = options.auth ? getToken() : '';
    if (options.auth && token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Error HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  global.ApiClient = {
    getToken,
    setToken,
    saveLocalSubmissionBackup,
    getLocalSubmissionBackups,
    bootstrap: () => request('/api/bootstrap'),
    startExam: (payload) => request('/api/exam/start', { method: 'POST', body: payload }),
    submitExam: async (payload) => {
      const res = await request('/api/exam/submit', { method: 'POST', body: payload });
      if (res.submission) saveLocalSubmissionBackup(res.submission);
      return res;
    },
    runPSeIntServer: (code, inputs) => request('/api/pseint/run', { method: 'POST', body: { code, inputs } }),
    adminLogin: async (username, password) => {
      const res = await request('/api/admin/login', { method: 'POST', body: { username, password } });
      if (res.token) setToken(res.token);
      return res;
    },
    adminLogout: () => setToken(''),
    adminDashboard: () => request('/api/admin/dashboard', { auth: true }),
    adminAddSubmission: (payload) => request('/api/admin/submissions', { method: 'POST', body: payload, auth: true }),
    adminUpdateSubmission: (id, payload) =>
      request(`/api/admin/submissions/${encodeURIComponent(id)}`, { method: 'PUT', body: payload, auth: true }),
    adminDeleteSubmission: (id) =>
      request(`/api/admin/submissions/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true }),
    adminAddQuestion: (subjectId, payload) =>
      request(`/api/admin/questions/${encodeURIComponent(subjectId)}`, { method: 'POST', body: payload, auth: true }),
    adminUpdateQuestion: (subjectId, questionId, payload) =>
      request(`/api/admin/questions/${encodeURIComponent(subjectId)}/${encodeURIComponent(questionId)}`, {
        method: 'PUT',
        body: payload,
        auth: true
      }),
    adminDeleteQuestion: (subjectId, questionId) =>
      request(`/api/admin/questions/${encodeURIComponent(subjectId)}/${encodeURIComponent(questionId)}`, {
        method: 'DELETE',
        auth: true
      }),
    adminAddPractice: (subjectId, payload) =>
      request(`/api/admin/practice/${encodeURIComponent(subjectId)}`, { method: 'POST', body: payload, auth: true }),
    adminUpdatePractice: (subjectId, practiceId, payload) =>
      request(`/api/admin/practice/${encodeURIComponent(subjectId)}/${encodeURIComponent(practiceId)}`, {
        method: 'PUT',
        body: payload,
        auth: true
      }),
    adminDeletePractice: (subjectId, practiceId) =>
      request(`/api/admin/practice/${encodeURIComponent(subjectId)}/${encodeURIComponent(practiceId)}`, {
        method: 'DELETE',
        auth: true
      }),
    adminUpdateSubject: (subjectId, payload) =>
      request(`/api/admin/subjects/${encodeURIComponent(subjectId)}`, { method: 'PUT', body: payload, auth: true }),
    adminUpdateConfig: (payload) =>
      request('/api/admin/config', { method: 'PUT', body: payload, auth: true })
  };
})(window);
