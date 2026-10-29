import {
  formatCompact,
  formatDate,
  getAuditTotals,
  getCumulativeXp,
  getPassFailStats,
  getXpByProject,
  truncate,
} from './data.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
let idCounter = 0;

function uniqueId(prefix) {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

// Небольшая обёртка над createElementNS, чтобы не дублировать setAttribute.
function svgElement(tag, attributes = {}, text) {
  const element = document.createElementNS(SVG_NS, tag);

  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null) {
      element.setAttribute(name, String(value));
    }
  }

  if (text !== undefined && text !== null) {
    element.textContent = String(text);
  }

  return element;
}

function append(parent, tag, attributes, text) {
  const element = svgElement(tag, attributes, text);
  parent.append(element);
  return element;
}

function createSvg(width, height, label) {
  return svgElement('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': label,
    preserveAspectRatio: 'xMidYMid meet',
  });
}

function showEmpty(container, message, width = 760, height = 220) {
  container.replaceChildren();

  const svg = createSvg(width, height, message);
  append(
    svg,
    'text',
    {
      x: width / 2,
      y: height / 2,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      class: 'empty-chart',
    },
    message,
  );

  container.append(svg);
}

// ============================================================
// 1. Накопленный XP во времени (линейный график с областью)
// ============================================================
export function renderXpTimeline(container, transactions) {
  const points = getCumulativeXp(transactions);

  if (points.length === 0) {
    showEmpty(container, 'Пока нет XP-транзакций');
    return;
  }

  const width = 760;
  const height = 310;
  const margin = { top: 20, right: 20, bottom: 42, left: 66 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;

  const values = points.map((point) => point.total);
  let maxValue = Math.max(0, ...values);
  let minValue = Math.min(0, ...values);

  if (maxValue === minValue) maxValue = minValue + 1;

  const valueRange = maxValue - minValue;
  const domainMax = maxValue + valueRange * 0.08;
  const domainMin = minValue;

  const scaleY = (value) => {
    const ratio = (domainMax - value) / (domainMax - domainMin);
    return margin.top + ratio * plotHeight;
  };

  const firstTime = points[0].date.getTime();
  const lastTime = points[points.length - 1].date.getTime();
  const timeSpan = Math.max(lastTime - firstTime, 1);

  const scaleX = (date) => {
    if (points.length === 1) return margin.left + plotWidth / 2;
    return margin.left + ((date.getTime() - firstTime) / timeSpan) * plotWidth;
  };

  container.replaceChildren();

  const svg = createSvg(width, height, 'График накопленного XP во времени');
  const gradientId = uniqueId('xp-area-gradient');
  const defs = append(svg, 'defs');
  const gradient = append(defs, 'linearGradient', {
    id: gradientId,
    x1: '0%',
    y1: '0%',
    x2: '0%',
    y2: '100%',
  });
  append(gradient, 'stop', {
    offset: '0%',
    'stop-color': '#7c8cff',
    'stop-opacity': '0.38',
  });
  append(gradient, 'stop', {
    offset: '100%',
    'stop-color': '#7c8cff',
    'stop-opacity': '0',
  });

  // Горизонтальная сетка и подписи оси Y.
  const gridSteps = 4;
  for (let index = 0; index <= gridSteps; index += 1) {
    const value = domainMin + ((domainMax - domainMin) * index) / gridSteps;
    const y = scaleY(value);

    append(svg, 'line', {
      x1: margin.left,
      x2: margin.left + plotWidth,
      y1: y,
      y2: y,
      class: 'grid-line',
    });

    append(
      svg,
      'text',
      {
        x: margin.left - 10,
        y: y + 4,
        'text-anchor': 'end',
      },
      formatCompact(value),
    );
  }

  const firstX = scaleX(points[0].date);
  const lastX = scaleX(points[points.length - 1].date);
  const zeroY = scaleY(Math.min(domainMax, Math.max(domainMin, 0)));

  const linePath = points
    .map((point, index) => {
      const x = scaleX(point.date).toFixed(2);
      const y = scaleY(point.total).toFixed(2);
      return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
    })
    .join(' ');

  const areaPath = `${linePath} L ${lastX.toFixed(2)} ${zeroY.toFixed(2)} L ${firstX.toFixed(2)} ${zeroY.toFixed(2)} Z`;

  append(svg, 'path', {
    d: areaPath,
    fill: `url(#${gradientId})`,
    class: 'chart-area',
  });

  append(svg, 'path', {
    d: linePath,
    class: 'chart-line',
    pathLength: '1',
  });

  append(svg, 'line', {
    x1: margin.left,
    x2: margin.left + plotWidth,
    y1: margin.top + plotHeight,
    y2: margin.top + plotHeight,
    class: 'axis-line',
  });

  // Точки рисуем не все, иначе при сотнях транзакций график превращается в шум.
  const pointStep = Math.max(1, Math.ceil(points.length / 50));
  for (let index = 0; index < points.length; index += pointStep) {
    const point = points[index];
    const circle = append(svg, 'circle', {
      cx: scaleX(point.date),
      cy: scaleY(point.total),
      r: 3,
      class: 'chart-point',
    });

    const deltaSign = point.delta >= 0 ? '+' : '';

    append(
      circle,
      'title',
      {},
      `${formatDate(point.date, { withYear: true })}: ${formatCompact(point.total)} XP (${deltaSign}${formatCompact(point.delta)})`,
    );
  }

  // Подписи оси X: до пяти уникальных дат.
  const labelCount = Math.min(5, points.length);
  const usedLabels = new Set();

  for (let index = 0; index < labelCount; index += 1) {
    const pointIndex =
      labelCount === 1 ? 0 : Math.round(((points.length - 1) * index) / (labelCount - 1));
    const point = points[pointIndex];
    const timestamp = point.date.getTime();

    if (usedLabels.has(timestamp)) continue;
    usedLabels.add(timestamp);

    const anchor =
      points.length === 1 ? 'middle' : index === 0 ? 'start' : index === labelCount - 1 ? 'end' : 'middle';

    append(
      svg,
      'text',
      {
        x: scaleX(point.date),
        y: height - 14,
        'text-anchor': anchor,
      },
      formatDate(point.date),
    );
  }

  container.append(svg);
}

// ============================================================
// 2. XP по проектам (горизонтальные полосы)
// ============================================================
export function renderXpByProject(container, transactions, limit = 8) {
  const projects = getXpByProject(transactions).slice(0, limit);

  if (projects.length === 0) {
    showEmpty(container, 'Нет данных о проектах');
    return;
  }

  const width = 760;
  const rowHeight = 44;
  const top = 14;
  const height = top + projects.length * rowHeight + 10;
  const labelWidth = 214;
  const barX = 232;
  const barMaxWidth = width - barX - 84;
  const maxAmount = Math.max(...projects.map((project) => project.amount));

  container.replaceChildren();

  const svg = createSvg(width, height, 'График XP по проектам');
  const gradientId = uniqueId('xp-bar-gradient');
  const defs = append(svg, 'defs');
  const gradient = append(defs, 'linearGradient', {
    id: gradientId,
    x1: '0%',
    y1: '0%',
    x2: '100%',
    y2: '0%',
  });
  append(gradient, 'stop', { offset: '0%', 'stop-color': '#7c8cff' });
  append(gradient, 'stop', { offset: '100%', 'stop-color': '#35d6b0' });

  projects.forEach((project, index) => {
    const centerY = top + index * rowHeight + rowHeight / 2;
    const barWidth = Math.max(3, (project.amount / maxAmount) * barMaxWidth);

    append(
      svg,
      'text',
      {
        x: 0,
        y: centerY + 4,
        class: 'chart-legend',
      },
      truncate(project.name, Math.floor(labelWidth / 7)),
    );

    append(svg, 'rect', {
      x: barX,
      y: centerY - 5,
      width: barMaxWidth,
      height: 10,
      rx: 5,
      class: 'bar-track',
    });

    const bar = append(svg, 'rect', {
      x: barX,
      y: centerY - 5,
      width: barWidth,
      height: 10,
      rx: 5,
      fill: `url(#${gradientId})`,
      class: 'bar',
    });

    append(bar, 'title', {}, `${project.name}: ${formatCompact(project.amount)} XP`);

    append(
      svg,
      'text',
      {
        x: barX + barWidth + 9,
        y: centerY + 4,
        class: 'chart-value',
      },
      formatCompact(project.amount),
    );
  });

  container.append(svg);
}

// ============================================================
// 3. Pass / Fail (кольцевая диаграмма)
// ============================================================
export function renderPassFail(container, results) {
  const stats = getPassFailStats(results);

  if (stats.total === 0) {
    showEmpty(container, 'Пока нет результатов', 520, 300);
    return;
  }

  const width = 520;
  const height = 310;
  const centerX = width / 2;
  const centerY = 142;
  const radius = 82;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;
  const passLength = (stats.pass / stats.total) * circumference;
  const failLength = (stats.fail / stats.total) * circumference;

  container.replaceChildren();

  const svg = createSvg(width, height, 'Диаграмма pass и fail');
  const ring = append(svg, 'g', {
    transform: `rotate(-90 ${centerX} ${centerY})`,
  });

  append(ring, 'circle', {
    cx: centerX,
    cy: centerY,
    r: radius,
    fill: 'none',
    'stroke-width': strokeWidth,
    class: 'donut-track',
  });

  if (stats.pass > 0) {
    const passArc = append(ring, 'circle', {
      cx: centerX,
      cy: centerY,
      r: radius,
      fill: 'none',
      'stroke-width': strokeWidth,
      'stroke-dasharray': `${passLength} ${circumference}`,
      'stroke-dashoffset': 0,
      class: 'donut-pass',
    });
    append(passArc, 'title', {}, `PASS: ${stats.pass}`);
  }

  if (stats.fail > 0) {
    const failArc = append(ring, 'circle', {
      cx: centerX,
      cy: centerY,
      r: radius,
      fill: 'none',
      'stroke-width': strokeWidth,
      'stroke-dasharray': `${failLength} ${circumference}`,
      'stroke-dashoffset': -passLength,
      class: 'donut-fail',
    });
    append(failArc, 'title', {}, `FAIL: ${stats.fail}`);
  }

  append(
    svg,
    'text',
    {
      x: centerX,
      y: centerY + 2,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      class: 'donut-center',
    },
    `${Math.round(stats.passRate)}%`,
  );

  append(
    svg,
    'text',
    {
      x: centerX,
      y: centerY + 26,
      'text-anchor': 'middle',
      class: 'chart-legend',
    },
    'pass rate',
  );

  // Легенда под диаграммой.
  const legendY = 282;
  const legendItems = [
    { label: `PASS · ${stats.pass}`, color: '#35d6b0', x: 148 },
    { label: `FAIL · ${stats.fail}`, color: '#ff6b81', x: 326 },
  ];

  for (const item of legendItems) {
    append(svg, 'circle', {
      cx: item.x,
      cy: legendY - 4,
      r: 5,
      fill: item.color,
    });
    append(
      svg,
      'text',
      {
        x: item.x + 12,
        y: legendY,
        class: 'chart-legend',
      },
      item.label,
    );
  }

  container.append(svg);
}

// ============================================================
// 4. Аудиты: проведённые и полученные
// ============================================================
export function renderAudits(container, transactions) {
  const { given, received, total } = getAuditTotals(transactions);

  if (total === 0) {
    showEmpty(container, 'Аудитов пока нет');
    return;
  }

  const width = 760;
  const height = 230;
  const barX = 196;
  const barMaxWidth = width - barX - 104;
  const maxValue = Math.max(given, received, 1);
  const rows = [
    { label: 'Проведено', value: given, className: 'bar' },
    { label: 'Получено', value: received, className: 'bar bar--alt' },
  ];

  container.replaceChildren();

  const svg = createSvg(width, height, 'График проведённых и полученных аудитов');
  const gradientId = uniqueId('audit-bar-gradient');
  const defs = append(svg, 'defs');
  const gradient = append(defs, 'linearGradient', {
    id: gradientId,
    x1: '0%',
    y1: '0%',
    x2: '100%',
    y2: '0%',
  });
  append(gradient, 'stop', { offset: '0%', 'stop-color': '#7c8cff' });
  append(gradient, 'stop', { offset: '100%', 'stop-color': '#aab5ff' });

  rows.forEach((row, index) => {
    const centerY = 66 + index * 92;
    const barWidth = Math.max(row.value > 0 ? 3 : 0, (row.value / maxValue) * barMaxWidth);

    append(
      svg,
      'text',
      {
        x: 0,
        y: centerY + 5,
        class: 'chart-legend',
      },
      row.label,
    );

    append(svg, 'rect', {
      x: barX,
      y: centerY - 11,
      width: barMaxWidth,
      height: 22,
      rx: 11,
      class: 'bar-track',
    });

    if (barWidth > 0) {
      const bar = append(svg, 'rect', {
        x: barX,
        y: centerY - 11,
        width: barWidth,
        height: 22,
        rx: 11,
        fill: index === 0 ? `url(#${gradientId})` : '#35d6b0',
        class: row.className,
      });

      append(bar, 'title', {}, `${row.label}: ${formatCompact(row.value)}`);
    }

    append(
      svg,
      'text',
      {
        x: barX + barWidth + 10,
        y: centerY + 5,
        class: 'chart-value',
      },
      formatCompact(row.value),
    );
  });

  container.append(svg);
}
