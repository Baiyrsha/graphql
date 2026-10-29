import { CONFIG } from './config.js';
import { toBase64Utf8 } from './auth.js';

// Единый тип ошибки, чтобы UI мог отличать истёкшую сессию от сетевого сбоя.
export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Извлекает JWT из ответа signin. Платформа может вернуть:
// - строку с токеном,
// - JSON-строку ("eyJ..."),
// - объект { token: "..." } / { jwt: "..." }.
function extractToken(rawText) {
  const raw = rawText.trim().replace(/^"|"$/g, '');

  try {
    const parsed = JSON.parse(rawText);

    if (typeof parsed === 'string') return parsed.trim();
    if (parsed && typeof parsed === 'object') {
      return String(parsed.token ?? parsed.jwt ?? parsed.accessToken ?? '').trim();
    }
  } catch {
    // Ответ не JSON — значит, это уже сам токен в виде строки.
  }

  return raw;
}

export async function signIn(identifier, password) {
  if (!identifier || !password) {
    throw new ApiError('Введите логин или email и пароль.');
  }

  const basicCredentials = toBase64Utf8(`${identifier}:${password}`);
  let response;

  try {
    // Basic auth: identifier может быть как логином, так и email.
    response = await fetch(CONFIG.AUTH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicCredentials}`,
        Accept: 'application/json',
      },
    });
  } catch {
    throw new ApiError('Нет связи с сервером авторизации. Проверьте интернет.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new ApiError('Неверный логин/email или пароль.', response.status);
  }

  if (!response.ok) {
    throw new ApiError(`Сервер авторизации ответил ошибкой ${response.status}.`, response.status);
  }

  const token = extractToken(await response.text());

  // Структурная проверка: JWT обязан состоять из трёх частей.
  if (token.split('.').length !== 3) {
    throw new ApiError('Сервер вернул некорректный токен. Попробуйте войти ещё раз.');
  }

  return token;
}

export async function graphqlRequest(query, variables, token) {
  let response;

  try {
    response = await fetch(CONFIG.GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query, variables }),
    });
  } catch {
    throw new ApiError('Не удалось связаться с GraphQL API. Проверьте интернет.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new ApiError('Сессия истекла. Войдите снова.', response.status);
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new ApiError('GraphQL API вернул некорректный ответ.', response.status);
  }

  if (!response.ok) {
    throw new ApiError(`GraphQL API вернул ошибку ${response.status}.`, response.status);
  }

  if (Array.isArray(result.errors) && result.errors.length > 0) {
    const message = result.errors.map((error) => error.message).join('; ');
    throw new ApiError(`Ошибка GraphQL: ${message}`);
  }

  if (!result.data) {
    throw new ApiError('GraphQL API не вернул данные.');
  }

  return result.data;
}
