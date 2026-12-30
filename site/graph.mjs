// Turns merged pull requests into the graph. Used by update.mjs (profile) and by the page.
const DAY = 86400000;
const MAX_ROWS = 10;
const MIN_SHOWN_STARS = 100;

export const WIDTH = 860;
export const TOP = 196;
export const ROW = 30;
const LEFT = 322;
const RIGHT = 806;
const CURVE_TOP = 40;
const CURVE_BOTTOM = 146;
// One pass of the light: it starts after START s, travels for TRAVEL of LOOP s, then rests.
export const LOOP = 5.5;
const START = 2.2;
const TRAVEL = 0.76;

export const dayOf = (iso) => Date.parse(iso.slice(0, 10));
export const stars = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n < 9950 ? 1 : 0)}k` : String(n));
export const xml = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const monthName = (time) => new Date(time).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });

/** Most recently merged project first. `merged` must be sorted by date. */
export function groupByProject(merged) {
  const projects = new Map();
  for (const pr of merged.toReversed()) {
    if (!projects.has(pr.repo)) projects.set(pr.repo, { repo: pr.repo, name: pr.repo.split("/")[1], stars: pr.stars, prs: [] });
    projects.get(pr.repo).prs.unshift(pr);
  }
  return [...projects.values()];
}

/** Smooth line through points with rising x and y totals. Monotone, so the line never dips. */
function smoothLine(points) {
  const slope = (a, b) => (b[1] - a[1]) / (b[0] - a[0]);
  const tangents = points.map((p, i) => {
    if (i === 0 || i === points.length - 1) return 0;
    const [before, after] = [slope(points[i - 1], p), slope(p, points[i + 1])];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  let path = `M${points[0].map((v) => v.toFixed(1)).join(" ")}`;
  const samples = [{ x: points[0][0], y: points[0][1], length: 0 }];
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const third = (b[0] - a[0]) / 3;
    const [y1, y2] = [a[1] + tangents[i - 1] * third, b[1] - tangents[i] * third];
    path += `C${[a[0] + third, y1, b[0] - third, y2, ...b].map((v) => v.toFixed(1)).join(" ")}`;
    for (let step = 1; step <= 16; step += 1) {
      const [t, last] = [step / 16, samples.at(-1)];
      const x = a[0] + t * (b[0] - a[0]);
      const y = (1 - t) ** 3 * a[1] + 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3 * b[1];
      samples.push({ x, y, length: last.length + Math.hypot(x - last.x, y - last.y) });
    }
  }
  /** How far along the line, from 0 to 1, the first sample that passes the test is. */
  const shareWhere = (test) => (samples.find(test) ?? samples.at(-1)).length / samples.at(-1).length;
  return { path, shareWhere };
}

/** Round steps for the vertical axis: at most four above zero. */
function axisTicks(total) {
  const size = 10 ** Math.floor(Math.log10(total));
  const step = Math.max(1, [0.2, 0.5, 1, 2, 5].map((n) => n * size).find((n) => total / n <= 4));
  return Array.from({ length: Math.ceil(total / step) + 1 }, (_, i) => i * step);
}

/** `merged` must be sorted by date. Returns SVG fragments that share one coordinate system. */
export function drawGraph(merged, today) {
  const projects = groupByProject(merged);
  const rows = projects.slice(0, MAX_ROWS);
  const rest = projects.filter((p) => !rows.includes(p));
  if (rest.length > 0) rows.push({ name: `${rest.length} more`, prs: rest.flatMap((p) => p.prs) });
  const bottom = TOP + rows.length * ROW;

  const start = Math.max(dayOf(merged[0].date) - 5 * DAY, today - 365 * DAY);
  const ticks = axisTicks(merged.length);
  const x = (day) => LEFT + ((day - start) / (today - start)) * (RIGHT - LEFT);
  const y = (total) => CURVE_BOTTOM - (total / ticks.at(-1)) * (CURVE_BOTTOM - CURVE_TOP);
  const totals = new Map([[start, 0]]);
  merged.forEach((pr, i) => totals.set(Math.max(dayOf(pr.date), start), i + 1));
  totals.set(today, merged.length);
  const { path, shareWhere } = smoothLine([...totals].map(([day, total]) => [x(day), y(total)]));
  // Dots light up as the light passes above them.
  const timing = (px) => {
    const passes = START + shareWhere((s) => s.x >= px) * TRAVEL * LOOP;
    return `animation-delay:${(0.2 + ((px - LEFT) / (RIGHT - LEFT)) * 1.8).toFixed(2)}s,${passes.toFixed(2)}s`;
  };

  // SMIL, because the light and its number must stay in step inside a plain image.
  const loop = `begin="${START}s" dur="${LOOP}s" repeatCount="indefinite"`;
  const countStep = Math.ceil(merged.length / 60);
  const passed = (total) => (shareWhere((s) => s.y <= y(total) + 0.01) * TRAVEL).toFixed(4);
  let counter = "";
  for (let total = 0; total < merged.length; total += countStep) {
    const from = total === 0 ? "0" : passed(total);
    const to = passed(Math.min(total + countStep, merged.length));
    counter += `<text opacity="0" text-anchor="end" x="3" y="-13">${total}<animate attributeName="opacity" calcMode="discrete" values="0;1;0" keyTimes="0;${from};${to}" ${loop}/></text>`;
  }
  const [endX, endY] = [RIGHT, y(merged.length).toFixed(1)];

  let months = "";
  for (let from = start; from < today; ) {
    const date = new Date(from);
    const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    const to = Math.min(next, today + DAY);
    const [a, b] = [x(from), Math.min(x(to), RIGHT)];
    if (from > start) months += `<path class="grid" d="M${a.toFixed(1)} ${CURVE_TOP}V${bottom}"/>`;
    if (b - a >= 34) {
      const middle = ((a + b) / 2).toFixed(1);
      months += `<text class="muted" x="${middle}" y="${CURVE_BOTTOM + 20}" text-anchor="middle">${monthName(from)}</text>`;
    }
    from = next;
  }

  return {
    projects,
    bottom,
    months,
    axis: ticks.map((n) => `<path class="track" d="M${LEFT} ${y(n)}H${RIGHT}"/><text class="muted" x="${LEFT - 10}" y="${y(n) + 4}" text-anchor="end">${n}</text>`).join("")
      + `<text class="name" x="0" y="${CURVE_TOP + 5}">Merged pull requests</text>`
      + `<text class="muted" x="0" y="${CURVE_TOP + 27}">Code I wrote that other</text><text class="muted" x="0" y="${CURVE_TOP + 45}">open-source teams accepted</text>`
      + `<text class="muted" x="0" y="${TOP - 8}">Project</text><text class="muted" x="${WIDTH}" y="${TOP - 8}" text-anchor="end">Merged</text>`,
    curve: `<path class="area" d="${path}V${CURVE_BOTTOM}H${LEFT}Z"/><path class="curve" pathLength="1" d="${path}"/>`
      + `<path class="glint" pathLength="1" d="${path}"><animate attributeName="stroke-dashoffset" values=".06;-.95;-1.01;-1.01" keyTimes="0;${TRAVEL};${TRAVEL + 0.04};1" ${loop}/></path>`
      + `<circle class="ring" cx="${endX}" cy="${endY}" r="6" style="animation-delay:${(START + TRAVEL * LOOP).toFixed(2)}s"/><circle class="now" cx="${endX}" cy="${endY}" r="5"/>`
      + `<g class="tally counter">${counter}<animateMotion path="${path}" calcMode="linear" keyPoints="0;1;1" keyTimes="0;${TRAVEL};1" ${loop}/></g>`
      + `<text class="tally total" x="${endX + 3}" y="${endY - 13}" text-anchor="end">${merged.length}<animate attributeName="opacity" calcMode="discrete" values="0;1" keyTimes="0;${TRAVEL}" ${loop}/></text>`,
    rows: rows.map((row, i) => {
      const cy = TOP + i * ROW + ROW / 2;
      // A very long "company / project" would run into the stars, so it keeps only the project.
      const owner = row.repo && row.repo.length <= 36 ? `<tspan class="muted" font-weight="400">${xml(row.repo.split("/")[0])} / </tspan>` : "";
      const days = new Map();
      for (const pr of row.prs) if (dayOf(pr.date) >= start) days.set(pr.date, (days.get(pr.date) ?? 0) + 1);
      const dots = [...days].map(([date, count]) => {
        const cx = x(dayOf(date));
        return `<circle class="dot" data-date="${date}" style="${timing(cx)}" cx="${cx.toFixed(1)}" cy="${cy}" r="${Math.min(3 + 2.2 * Math.sqrt(count), 12).toFixed(1)}"/>`;
      });
      return {
        repo: row.repo,
        name: row.name,
        count: row.prs.length,
        svg: `<text class="name" x="0" y="${cy + 5}">${owner}${xml(row.name)}</text>`
          + (row.stars >= MIN_SHOWN_STARS ? `<text class="muted" x="${LEFT - 24}" y="${cy + 5}" text-anchor="end">★ ${stars(row.stars)}</text>` : "")
          + `<path class="track" d="M${LEFT} ${cy}H${RIGHT}"/>${dots.join("")}`
          + `<text class="count" x="${WIDTH}" y="${cy + 5}" text-anchor="end">${row.prs.length}</text>`,
      };
    }),
  };
}
