import axios from 'axios';
import { API_BASE_URL } from '../config';
import { getAuthToken } from '../storage/storage';

/** Auth-only client. Forgot-password waits on DB + SMTP; Render cold start can add tens of seconds. */
export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
});

async function authHeaders() {
  const token = await getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function registerUser({ email, username, password }) {
  const response = await api.post('/api/auth/register', { email, username, password });
  return response.data;
}

export async function loginUser({ email, password }) {
  const response = await api.post('/api/auth/login', { email, password });
  return response.data;
}

/** Current user from server (requires valid token). */
export async function fetchCurrentUserProfile() {
  const headers = await authHeaders();
  if (!headers.Authorization) return null;
  const response = await api.get('/api/users/profile', { headers });
  return response.data?.user ?? null;
}

export async function updateUserProfileUsername(username) {
  const headers = await authHeaders();
  const response = await api.put('/api/users/profile', { username }, { headers });
  return response.data;
}

export async function forgotPassword({ email }) {
  const response = await api.post('/api/auth/password/forgot', { email }, { timeout: 120000 });
  return response.data;
}

/** Batch-upload notebook diagnoses (max 50). Idempotent on clientId. */
export async function syncReports(reports) {
  const headers = await authHeaders();
  if (!headers.Authorization) throw new Error('NOT_SIGNED_IN');
  const response = await api.post('/api/ai/reports', { reports }, { headers, timeout: 60000 });
  return response.data?.saved ?? [];
}

/** Remove diagnoses from the account: `{ clientIds }` (≤ 200) or `{ all: true }`. */
export async function deleteReports({ clientIds, all = false }) {
  const headers = await authHeaders();
  if (!headers.Authorization) throw new Error('NOT_SIGNED_IN');
  const response = await api.post('/api/ai/reports/delete', all ? { all: true } : { clientIds }, { headers, timeout: 30000 });
  return response.data?.deleted ?? 0;
}

/** Diagnoses stored in the account, newest first — used to restore a notebook. */
export async function fetchReports(limit = 200) {
  const headers = await authHeaders();
  if (!headers.Authorization) throw new Error('NOT_SIGNED_IN');
  const response = await api.get('/api/ai/reports', { headers, params: { limit }, timeout: 60000 });
  return response.data?.reports ?? [];
}

export async function resetPassword({ email, code, newPassword }) {
  const response = await api.post('/api/auth/password/reset', { email, code, newPassword });
  return response.data;
}
