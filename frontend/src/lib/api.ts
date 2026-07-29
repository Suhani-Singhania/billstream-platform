import axios, { AxiosError } from 'axios';
import type { ApiErrorBody } from '../types/api';

export const TOKEN_STORAGE_KEY = 'billstream_token';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// Normalizes axios/backend error shapes into a single human-readable string for UI error states
export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const body = error.response?.data as ApiErrorBody | undefined;
    if (body?.error) return body.error;
    if (body?.message) return body.message;
    if (error.response?.status === 401) return 'Your session has expired. Please log in again.';
    if (error.response?.status === 403) return 'You do not have permission to do that.';
    if (!error.response) return 'Could not reach the server. Is the backend running?';
    return `Request failed (${error.response.status})`;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}
