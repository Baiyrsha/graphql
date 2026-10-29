import { CONFIG } from './config.js';

// Кодирует строку в Base64 с поддержкой UTF-8.
// Встроенный btoa работает только с латиницей, поэтому сначала переводим
// строку в байты через TextEncoder.
export function toBase64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

// Декодирует полезную нагрузку JWT (второй сегмент токена).
// atob не понимает base64url, поэтому заменяем символы и восстанавливаем padding.
export function decodeJwtPayload(token) {
  if (typeof token !== 'string' || token.split('.').length !== 3) {
    return null;
  }

  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));

    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

// Hasura кладёт ID пользователя в namespaced-claims. На случай другого
// формата токена оставляем fallback на sub/userId.
export function getUserIdFromToken(token) {
  const payload = decodeJwtPayload(token);
  if (!payload) return null;

  const claims = payload['https://hasura.io/jwt/claims'] ?? {};
  const rawId = claims['x-hasura-user-id'] ?? payload.sub ?? payload.userId;
  const userId = Number(rawId);

  return Number.isFinite(userId) ? userId : null;
}

export function isTokenExpired(token) {
  const payload = decodeJwtPayload(token);
  if (!payload) return true;

  if (typeof payload.exp !== 'number') return false;
  return payload.exp * 1000 <= Date.now();
}

export function getToken() {
  try {
    return localStorage.getItem(CONFIG.TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token) {
  try {
    localStorage.setItem(CONFIG.TOKEN_KEY, token);
  } catch {
    throw new Error('Браузер запретил сохранить сессию. Разрешите localStorage и попробуйте снова.');
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(CONFIG.TOKEN_KEY);
  } catch {
    // Даже если localStorage недоступен, пользователь должен выйти из UI.
  }
}

export function hasValidToken() {
  const token = getToken();
  return Boolean(token && !isTokenExpired(token));
}
