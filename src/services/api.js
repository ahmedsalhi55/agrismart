import axios from 'axios';
import { API_BASE_URL } from '../config';

/** Auth-only client. Forgot-password waits on DB + SMTP; Render cold start can add tens of seconds. */
export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
});

export async function registerUser({ email, username, password }) {
  const response = await api.post('/api/auth/register', { email, username, password });
  return response.data;
}

export async function loginUser({ email, password }) {
  const response = await api.post('/api/auth/login', { email, password });
  return response.data;
}

export async function forgotPassword({ email }) {
  const response = await api.post('/api/auth/password/forgot', { email }, { timeout: 120000 });
  return response.data;
}

export async function resetPassword({ email, code, newPassword }) {
  const response = await api.post('/api/auth/password/reset', { email, code, newPassword });
  return response.data;
}
