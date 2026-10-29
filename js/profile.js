import { ApiError, graphqlRequest } from './api.js';
import { clearToken, getToken, getUserIdFromToken, isTokenExpired } from './auth.js';
import { CONFIG } from './config.js';
import { PROFILE_QUERY } from './queries.js';
import {
  estimateLevel,
  formatDate,
  formatNumber,
  getAuditTotals,
  getLatestResults,
  getPassFailStats,
  getResultName,
  getTotalXp,
  getXpByProject,
  isPassed,
  pluralize,
} from './data.js';
import {
  renderAudits,
  renderPassFail,
  renderXpByProject,
  renderXpTimeline,
} from './charts.js';

const elements = {
  loading: document.querySelector('#loading-state'),
  error: document.querySelector('#error-state'),
  errorMessage: document.querySelector('#error-message'),
  retry: document.querySelector('#retry-button'),
  content: document.querySelector('#profile-content'),
  logout: document.querySelector('#logout-button'),
  userLogin: document.querySelector('#user-login'),
  title: document.querySelector('#profile-title'),
  subtitle: document.querySelector('#profile-subtitle'),
  totalXp: document.querySelector('#total-xp'),
  level: document.querySelector('#stat-level'),
  auditRatio: document.querySelector('#stat-audit-ratio'),
  auditHint: document.querySelector('#stat-audit-hint'),
  passRate: document.querySelector('#stat-pass-rate'),
  passHint: document.querySelector('#stat-pass-hint'),
  projects: document.querySelector('#stat-projects'),
  xpTime: document.querySelector('#chart-xp-time'),
  xpTimeTotal: document.querySelector('#chart-xp-time-total'),
  xpProjects: document.querySelector('#chart-xp-projects'),
  passFail: document.querySelector('#chart-pass-fail'),
  audits: document.querySelector('#chart-audits'),
  auditTotal: document.querySelector('#chart-audit-total'),
  resultsBody: document.querySelector('#results-body'),
  resultsCount: document.querySelector('#results-count'),
  resultsEmpty: document.querySelector('#results-empty'),
};

const TYPE_LABELS = {
  project: 'Проект',
  exercise: 'Упражнение',
  raid: 'Рейд',
};

let currentToken = getToken();

function setView(view) {
  elements.loading.classList.toggle('hidden', view !== 'loading');
  elements.error.classList.toggle('hidden', view !== 'error');
  elements.content.classList.toggle('hidden', view !== 'content');
}

function redirectToLogin(expired = false) {
  window.location.replace(expired ? './index.html?expired=1' : './index.html');
}

function showSessionExpired() {
  clearToken();
  redirectToLogin(true);
}

// Анимируем только общий XP: так интерфейс выглядит живее, но не страдает
// от десятков одновременно запущенных анимаций.
function animateNumber(element, target) {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion || target <= 0) {
    element.textContent = formatNumber(target);
    return;
  }

  const duration = 700;
  const start = performance.now();

  function frame(now) {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - progress) ** 3;

    element.textContent = formatNumber(Math.round(target * eased));

    if (progress < 1) requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

function renderResults(results) {
  const allLatest = getLatestResults(results);
  const latest = allLatest.slice(0, 12);

  elements.resultsBody.replaceChildren();
  elements.resultsCount.textContent = String(allLatest.length);
  elements.resultsEmpty.classList.toggle('hidden', allLatest.length > 0);

  for (const result of latest) {
    const row = document.createElement('tr');

    const nameCell = document.createElement('td');
    nameCell.textContent = getResultName(result);
    nameCell.title = result.path ?? '';

    const typeCell = document.createElement('td');
    typeCell.textContent = TYPE_LABELS[result.type] ?? result.type ?? '—';

    const dateCell = document.createElement('td');
    dateCell.textContent = formatDate(result.createdAt, { withYear: true });

    const statusCell = document.createElement('td');
    const badge = document.createElement('span');
    const passed = isPassed(result);

    badge.className = `badge ${passed ? 'badge--pass' : 'badge--fail'}`;
    badge.textContent = passed ? 'PASS' : 'FAIL';
    statusCell.append(badge);

    row.append(nameCell, typeCell, dateCell, statusCell);
    elements.resultsBody.append(row);
  }
}

function renderProfile(data) {
  const user = data.user?.[0] ?? {};
  const transactions = data.transactions ?? [];
  const results = data.results ?? [];

  const totalXp = Math.max(0, getTotalXp(transactions));
  const xpProjects = getXpByProject(transactions);
  const audit = getAuditTotals(transactions);
  const passFail = getPassFailStats(results);
  const login = user.login ?? 'student';

  // ID можно взять из ответа GraphQL или вытащить из claims JWT.
  const jwtUserId = getUserIdFromToken(currentToken);
  const userId = user.id ?? jwtUserId ?? '—';

  document.title = `${login} — 01 Profile`;
  elements.userLogin.textContent = login;
  elements.title.textContent = login;
  elements.subtitle.textContent =
    `ID ${userId} · ${xpProjects.length} ${pluralize(xpProjects.length, 'проект', 'проекта', 'проектов')}` +
    ` · ${passFail.total} ${pluralize(passFail.total, 'результат', 'результата', 'результатов')}`;

  animateNumber(elements.totalXp, totalXp);

  elements.level.textContent = totalXp > 0 ? formatNumber(estimateLevel(totalXp)) : '—';
  elements.auditRatio.textContent = audit.ratio === null ? '—' : audit.ratio.toFixed(2);
  elements.auditHint.textContent = `${formatNumber(audit.given)} проведено / ${formatNumber(audit.received)} получено`;
  elements.passRate.textContent = `${Math.round(passFail.passRate)}%`;
  elements.passHint.textContent = `${passFail.pass} pass · ${passFail.fail} fail`;
  elements.projects.textContent = formatNumber(xpProjects.length);

  elements.xpTimeTotal.textContent = `${formatNumber(totalXp)} XP`;
  elements.auditTotal.textContent =
    `${formatNumber(audit.total)} ${pluralize(audit.total, 'аудит', 'аудита', 'аудитов')}`;

  // Все графики рисуются нативно через SVG, без сторонних библиотек.
  renderXpTimeline(elements.xpTime, transactions);
  renderXpByProject(elements.xpProjects, transactions);
  renderPassFail(elements.passFail, results);
  renderAudits(elements.audits, transactions);
  renderResults(results);
}

async function loadProfile(token) {
  setView('loading');

  try {
    // JWT передаётся в Authorization: Bearer, поэтому API отдаёт данные
    // только текущего пользователя.
    const data = await graphqlRequest(
      PROFILE_QUERY,
      {
        transactionTypes: ['xp', 'up', 'down'],
        resultLimit: CONFIG.RESULT_LIMIT,
      },
      token,
    );

    renderProfile(data);
    setView('content');
  } catch (error) {
    const isAuthError =
      (error instanceof ApiError && (error.status === 401 || error.status === 403)) ||
      /jwt|expired|unauthori|access denied/i.test(error.message ?? '');

    if (isAuthError) {
      showSessionExpired();
      return;
    }

    elements.errorMessage.textContent =
      error instanceof Error ? error.message : 'Неизвестная ошибка загрузки.';
    setView('error');
  }
}

elements.logout.addEventListener('click', () => {
  clearToken();
  redirectToLogin();
});

elements.retry.addEventListener('click', () => {
  const token = getToken();

  if (!token || isTokenExpired(token)) {
    showSessionExpired();
    return;
  }

  currentToken = token;
  loadProfile(currentToken);
});

// Если браузер восстановил страницу из bfcache после выхода, данные могли
// остаться в DOM. Проверяем токен ещё раз и при необходимости уводим на вход.
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;

  const token = getToken();

  if (!token || isTokenExpired(token)) {
    showSessionExpired();
    return;
  }

  currentToken = token;
  loadProfile(currentToken);
});

// Защита страницы: без токена или с истёкшим JWT показываем логин.
if (!currentToken || isTokenExpired(currentToken)) {
  showSessionExpired();
} else {
  loadProfile(currentToken);
}
