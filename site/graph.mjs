// Turns merged pull requests into the graph. Used by update.mjs (profile) and by the page.
const DAY = 86400000;
const MAX_ROWS = 10;
const MIN_SHOWN_STARS = 100;

export const WIDTH = 860;
export const TOP = 156;
export const ROW = 30;
const LEFT = 236;
const RIGHT = 806;
const CURVE_RIGHT = 844;
const CURVE_TOP = 22;
const CURVE_BOTTOM = 132;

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

/** Smooth path through points with rising x and y totals. Monotone, so the line never dips. */
function smoothPath(points) {
  const slope = (a, b) => (b[1] - a[1]) / (b[0] - a[0]);
  const tangents = points.map((p, i) => {
    if (i === 0 || i === points.length - 1) return 0;
    const [before, after] = [slope(points[i - 1], p), slope(p, points[i + 1])];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  let path = `M${points[0].map((v) => v.toFixed(1)).join(" ")}`;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const third = (b[0] - a[0]) / 3;
    path += `C${[a[0] + third, a[1] + tangents[i - 1] * third, b[0] - third, b[1] - tangents[i] * third, ...b].map((v) => v.toFixed(1)).join(" ")}`;
  }
  return path;
}

/** `merged` must be sorted by date. Returns SVG fragments that share one coordinate system. */
export function drawGraph(merged, today) {
  const projects = groupByProject(merged);
  const rows = projects.slice(0, MAX_ROWS);
  const rest = projects.filter((p) => !rows.includes(p));
  if (rest.length > 0) rows.push({ name: `${rest.length} more`, prs: rest.flatMap((p) => p.prs) });
  const bottom = TOP + rows.length * ROW;

  const start = Math.max(dayOf(merged[0].date) - 5 * DAY, today - 365 * DAY);
  const x = (day) => LEFT + ((day - start) / (today - start)) * (RIGHT - LEFT);
  const y = (total) => CURVE_BOTTOM - (total / merged.length) * (CURVE_BOTTOM - CURVE_TOP);
  const timing = (px) => {
    const share = (px - LEFT) / (RIGHT - LEFT);
    return `animation-delay:${(0.2 + share * 1.8).toFixed(2)}s,${(2.4 + share * 3.4).toFixed(2)}s`;
  };

  const totals = new Map([[start, 0]]);
  merged.forEach((pr, i) => totals.set(Math.max(dayOf(pr.date), start), i + 1));
  totals.set(today, merged.length);
  const curve = smoothPath([...totals].map(([day, total]) => [((day - start) / (today - start)) * CURVE_RIGHT, y(total)]));

  let months = "";
  for (let from = start; from < today; ) {
    const date = new Date(from);
    const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    const to = Math.min(next, today + DAY);
    const [a, b] = [x(from), Math.min(x(to), RIGHT)];
    if (from > start) months += `<path class="grid" d="M${a.toFixed(1)} ${TOP}V${bottom}"/>`;
    if (b - a >= 34) {
      const middle = ((a + b) / 2).toFixed(1);
      months += `<text class="muted" x="${middle}" y="${bottom + 20}" text-anchor="middle">${monthName(from)}</text>`;
    }
    from = next;
  }

  return {
    projects,
    bottom,
    months,
    curve: `<path class="area" d="${curve}V${CURVE_BOTTOM}H0Z"/><path class="track" d="M0 ${CURVE_BOTTOM}H${CURVE_RIGHT}"/>`
      + `<path class="curve" pathLength="1" d="${curve}"/><path class="glint" pathLength="1" d="${curve}"/>`
      + `<circle class="ring" cx="${CURVE_RIGHT}" cy="${CURVE_TOP}" r="6"/><circle class="now" cx="${CURVE_RIGHT}" cy="${CURVE_TOP}" r="5"/>`,
    rows: rows.map((row, i) => {
      const cy = TOP + i * ROW + ROW / 2;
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
        svg: `<text class="name" x="0" y="${cy + 5}">${xml(row.name)}</text>`
          + (row.stars >= MIN_SHOWN_STARS ? `<text class="muted" x="${LEFT - 24}" y="${cy + 5}" text-anchor="end">★ ${stars(row.stars)}</text>` : "")
          + `<path class="track" d="M${LEFT} ${cy}H${RIGHT}"/>${dots.join("")}`
          + `<text class="count" x="${WIDTH}" y="${cy + 5}" text-anchor="end">${row.prs.length}</text>`,
      };
    }),
  };
}
