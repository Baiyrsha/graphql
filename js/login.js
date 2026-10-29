import { hasValidToken, saveToken } from './auth.js';
import { signIn } from './api.js';

const form = document.querySelector('#login-form');
const identifierInput = document.querySelector('#identifier');
const passwordInput = document.querySelector('#password');
const submitButton = document.querySelector('#login-submit');
const errorMessage = document.querySelector('#login-error');
const togglePasswordButton = document.querySelector('#toggle-password');

function showError(message) {
  errorMessage.textContent = message;
}

function setLoading(isLoading) {
  submitButton.disabled = isLoading;
  submitButton.textContent = isLoading ? 'Вход…' : 'Войти';
}

// Если валидный токен уже есть, незачем показывать форму входа.
if (hasValidToken()) {
  window.location.replace('./profile.html');
}

// Сообщение после принудительного выхода из профиля.
if (new URLSearchParams(window.location.search).get('expired') === '1') {
  showError('Сессия истекла. Войдите снова.');
}

togglePasswordButton.addEventListener('click', () => {
  const isPasswordVisible = passwordInput.type === 'text';

  passwordInput.type = isPasswordVisible ? 'password' : 'text';
  togglePasswordButton.textContent = isPasswordVisible ? 'Показать' : 'Скрыть';
  togglePasswordButton.setAttribute('aria-pressed', String(!isPasswordVisible));
  togglePasswordButton.setAttribute(
    'aria-label',
    isPasswordVisible ? 'Показать пароль' : 'Скрыть пароль',
  );
  passwordInput.focus();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showError('');

  const identifier = identifierInput.value.trim();
  const password = passwordInput.value;

  if (!identifier) {
    showError('Введите логин или email.');
    identifierInput.focus();
    return;
  }

  if (!password) {
    showError('Введите пароль.');
    passwordInput.focus();
    return;
  }

  setLoading(true);

  try {
    // Один и тот же вызов работает и для логина, и для email:
    // сервер сам определяет тип идентификатора.
    const token = await signIn(identifier, password);

    saveToken(token);
    window.location.replace('./profile.html');
  } catch (error) {
    showError(error instanceof Error ? error.message : 'Не удалось войти. Попробуйте ещё раз.');
    setLoading(false);
    passwordInput.select();
  }
});
