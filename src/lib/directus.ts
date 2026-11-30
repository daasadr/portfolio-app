import {
  createDirectus,
  rest,
  readItems,
  createItem,
  updateItem,
  deleteItem,
  readMe,
  uploadFiles,
} from '@directus/sdk';
import type { Schema, Student } from '@/types';
import { tr, clientLocale } from '@/lib/i18n';

// new URL('/api/directus') throws in both Node.js and browser — URL constructor requires an absolute URL.
// Client: use window.location.origin to build an absolute URL dynamically.
// Server: use the real Directus URL (module evaluation never triggers actual SDK requests server-side).
const SDK_BASE = typeof window !== 'undefined'
  ? `${window.location.origin}/api/directus`
  : (process.env.NEXT_PUBLIC_DIRECTUS_URL ?? 'http://localhost:3000');

export const directus = createDirectus<Schema>(SDK_BASE).with(rest());

export { readItems, createItem, updateItem, deleteItem };

export async function login(email: string, password: string, remember = false) {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, remember }),
  });
  if (!res.ok) {
    const err = await res.json() as { message?: string };
    throw new Error(err.message ?? tr(clientLocale(), 'Chyba přihlášení', 'Login failed'));
  }
}

export async function logout() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
}

export async function register(
  email: string,
  password: string,
  firstName: string,
  lastName: string,
  securityQuestion?: number,
  securityAnswer?: string,
  securityQuestionText?: string,
  isParent?: boolean
) {
  const res = await fetch('/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, firstName, lastName, securityQuestion, securityQuestionText, securityAnswer, isParent }),
  });

  if (!res.ok) {
    const err = await res.json() as { code?: string; message?: string };
    if (err.code === 'RECORD_NOT_UNIQUE') {
      throw new Error(tr(clientLocale(), 'Účet s tímto emailem již existuje. Přihlaste se nebo použijte jiný email.', 'An account with this e-mail already exists. Log in or use a different e-mail.'));
    }
    throw new Error(err.message || tr(clientLocale(), 'Chyba při registraci', 'Registration failed'));
  }

  // Login after registration — sets the HttpOnly cookie
  await login(email, password);
}

export async function getCurrentUser() {
  try {
    return await directus.request(readMe());
  } catch {
    return null;
  }
}

async function tryRefresh(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/refresh', { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function getCurrentStudent(): Promise<Student | null> {
  try {
    // Cookie is sent automatically for same-origin fetch
    let res = await fetch('/api/student');

    if (res.status === 401) {
      // Token expired — try refresh
      const refreshed = await tryRefresh();
      if (!refreshed) return null;
      res = await fetch('/api/student');
    }

    if (!res.ok) return null;
    const { student } = await res.json() as { student: Student | null };
    return student ?? null;
  } catch {
    return null;
  }
}

export async function uploadFile(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return await directus.request(uploadFiles(formData));
}

/** @deprecated Tokens are now in HttpOnly cookies. Returns empty string. */
export function getStoredToken(): string {
  return '';
}

/** @deprecated Use getStoredToken — kept for build compat only. */
export function getDisplayToken(): string {
  return '';
}

export function generateShareToken(): string {
  const array = new Uint8Array(16);
  crypto.getRandomValues(array);
  return Array.from(array, b => b.toString(16).padStart(2, '0')).join('');
}
