// Чистые функции преобразования данных. Их легко тестировать отдельно
// от DOM и GraphQL, поэтому вся арифметика вынесена сюда.

export function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export function formatNumber(value, options = {}) {
  return new Intl.NumberFormat('ru-RU', options).format(toNumber(value));
}

export function formatCompact(value) {
  return new Intl.NumberFormat('ru-RU', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(toNumber(value));
}

export function formatDate(isoDate, options = {}) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: options.withYear ? 'numeric' : undefined,
  }).format(date);
}

export function truncate(value, maxLength) {
  const text = String(value ?? '');
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

// Русская форма множественного числа: 1 проект, 2 проекта, 5 проектов.
export function pluralize(count, one, few, many) {
  const absolute = Math.abs(toNumber(count)) % 100;
  const lastDigit = absolute % 10;

  if (absolute > 10 && absolute < 20) return many;
  if (lastDigit > 1 && lastDigit < 5) return few;
  if (lastDigit === 1) return one;
  return many;
}

// Путь в 01 обычно выглядит как /campus/div-01/graphql.
// Последний сегмент понятнее для человека, чем object.name = "0".
export function getProjectName(transaction) {
  const objectName = transaction?.object?.name;
  const pathName = String(transaction?.path ?? '').split('/').filter(Boolean).pop();

  if (objectName && !/^\d+$/.test(String(objectName))) return String(objectName);
  return pathName || objectName || 'Без названия';
}

export function getResultName(result) {
  return getProjectName(result);
}

export function getItemKey(item) {
  if (item?.object?.id !== undefined && item?.object?.id !== null) {
    return `object:${item.object.id}`;
  }
  return `path:${item?.path ?? item?.id ?? 'unknown'}`;
}

export function getXpTransactions(transactions) {
  return (transactions ?? []).filter(
    (transaction) => transaction?.type === 'xp' && transaction?.createdAt,
  );
}

export function getTotalXp(transactions) {
  return getXpTransactions(transactions).reduce(
    (total, transaction) => total + toNumber(transaction.amount),
    0,
  );
}

// Возвращает накопленный XP по датам — основу линейного графика.
export function getCumulativeXp(transactions) {
  let total = 0;

  return getXpTransactions(transactions)
    .slice()
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .map((transaction) => {
      const delta = toNumber(transaction.amount);
      total += delta;

      return {
        date: new Date(transaction.createdAt),
        delta,
        total,
        name: getProjectName(transaction),
      };
    })
    .filter((point) => !Number.isNaN(point.date.getTime()));
}

export function getXpByProject(transactions) {
  const groups = new Map();

  for (const transaction of getXpTransactions(transactions)) {
    const name = getProjectName(transaction);
    groups.set(name, (groups.get(name) ?? 0) + toNumber(transaction.amount));
  }

  return [...groups.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

// В result может быть несколько попыток одного объекта. Для статистики берём
// самую свежую: результаты уже отсортированы по createdAt desc на сервере.
export function getLatestResults(results) {
  const seen = new Set();
  const latest = [];

  for (const result of results ?? []) {
    const key = getItemKey(result);
    if (seen.has(key)) continue;

    seen.add(key);
    latest.push(result);
  }

  return latest;
}

export function isPassed(result) {
  return toNumber(result?.grade) >= 1;
}

export function getPassFailStats(results) {
  const latest = getLatestResults(results);
  const pass = latest.filter(isPassed).length;
  const fail = latest.length - pass;
  const total = latest.length;

  return {
    pass,
    fail,
    total,
    passRate: total > 0 ? (pass / total) * 100 : 0,
  };
}

export function getAuditTotals(transactions) {
  let given = 0;
  let received = 0;

  for (const transaction of transactions ?? []) {
    const amount = Math.abs(toNumber(transaction.amount));

    if (transaction.type === 'up') given += amount;
    if (transaction.type === 'down') received += amount;
  }

  return {
    given,
    received,
    total: given + received,
    ratio: received > 0 ? given / received : null,
  };
}

// Официальная формула школы не публикуется в задании, поэтому уровень
// считается приблизительно: 1000 XP — 1 уровень, 4000 XP — 2 и т.д.
export function estimateLevel(xp) {
  if (xp <= 0) return 0;
  return Math.floor(Math.sqrt(xp / 1000));
}
