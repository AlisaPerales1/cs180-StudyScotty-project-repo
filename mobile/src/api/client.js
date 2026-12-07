import { clearTokens, getAccessToken } from './tokenStorage';
import { router } from 'expo-router';
export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL ||
  'http://localhost:8000/api/v1'
).replace(/\/+$/, '');

const DEFAULT_TIMEOUT_MS = 8000;
/** Photo uploads can take a while on a phone connection. */
const UPLOAD_TIMEOUT_MS = 60000;

/**
 * General API request helper. Pass timeoutMs in options to change the 8 s limit.
 * @param {string} path
 * @param {RequestInit & { timeoutMs?: number }} [options]
 * @param {boolean} [authenticated]
 */
async function apiRequest(path, { timeoutMs = DEFAULT_TIMEOUT_MS, ...options } = {}, authenticated = true) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // fetch sets the multipart boundary itself, so form bodies get no Content-Type here.
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;

  try {
    const token = authenticated ? await getAccessToken() : null;
    const url = `${API_BASE_URL}/${path.replace(/^\/+/, '')}`;

    const response = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.body !== undefined && !isForm
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...options.headers,
      },
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';

    let result;

    if (contentType.includes('application/json')) {
      result = await response.json();
    } else {
      const text = await response.text();
      result = { detail: text };
    }

    if (!response.ok) {
      if (authenticated && response.status === 401) {
        await clearTokens();
        router.replace('/login');
      }
      const message =
        result.error ||
        result.detail ||
        result.message ||
        Object.entries(result).map(([field, messages]) =>
          `${field}: ${Array.isArray(messages) ? messages.join(' ') : messages}`
        ).join('\n') ||
        `API request failed (${response.status})`;

      // Callers that need to tell errors apart (e.g. 404 vs 400) read
      // `status` and the parsed body in `data`.
      throw Object.assign(
        new Error(typeof message === 'string' ? message : JSON.stringify(message)),
        { status: response.status, data: result },
      );
    }

    return result;

  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Request timed out. Please try again.');
    }

    throw error;

  } finally {
    clearTimeout(timer);
  }
}

// GET request
export async function apiGet(path, headers = {}) {
  return apiRequest(path, {
    method: 'GET',
    headers,
  });
}

// POST request
export async function apiPost(path, data, headers = {}, authenticated = true) {
  return apiRequest(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
  }, authenticated);
}

export async function apiPatch(path, data) {
  return apiRequest(path, { method: 'PATCH', body: JSON.stringify(data) });
}

export async function apiPut(path, data) {
  return apiRequest(path, { method: 'PUT', body: JSON.stringify(data) });
}

/** POST multipart/form-data, e.g. a photo upload. @param {string} path @param {FormData} form */
export async function apiPostForm(path, form) {
  return apiRequest(path, { method: 'POST', body: form, timeoutMs: UPLOAD_TIMEOUT_MS });
}

export async function apiDelete(path) {
  return apiRequest(path, { method: 'DELETE' });
}

export async function getHealth() {
  return apiRequest('health/', {}, false);
}
