// Redraws the profile from public GitHub data: README.md and the SVG strips in graph/.
// GitHub shows an SVG as a plain image, so links inside it do not work. The graph is
// therefore cut into one strip per project, and README.md links each strip.
// Usage: GITHUB_TOKEN=... node update.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const USER = "Chebaleomkar";
const MAX_LANES = 8;
const MIN_LANE_STARS = 500;
const MIN_REVIEW_STARS = 10000;
const DAY = 86400000;

async function searchPullRequests(filter) {
  const query = `query($q: String!, $after: String) {
    search(query: $q, type: ISSUE, first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { ... on PullRequest { number title url mergedAt repository { name nameWithOwner stargazerCount } } }
    }
  }`;
  const q = `author:${USER} -user:${USER} is:pr is:public ${filter}`;
  const found = [];
  let after = null;
  do {
    const response = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { q, after } }),
    });
    const { data, errors } = await response.json();
    if (!response.ok || errors) throw new Error(`GitHub API: ${response.status} ${JSON.stringify(errors)}`);
    found.push(...data.search.nodes);
    after = data.search.pageInfo.hasNextPage ? data.search.pageInfo.endCursor : null;
  } while (after);
  return found;
}

const stars = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n < 9950 ? 1 : 0)}k` : String(n));
const xml = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const markdown = (s) => s.replace(/[\\|<>[\]*_`@]/g, "\\$&");
const allMerged = `https://github.com/search?q=${encodeURIComponent(`author:${USER} -user:${USER} is:pr is:merged`)}&type=pullrequests`;
const mergedIn = (repository) => `https://github.com/${repository}/pulls?q=${encodeURIComponent(`is:pr is:merged author:${USER}`)}`;
const dayOf = (iso) => Date.parse(iso.slice(0, 10));
const monthDay = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** "[Bugfix][vLLM] Keep x" and "fix(epp): keep x" both read "Keep x". */
function plainTitle(title) {
  const plain = title.replace(/^(\s*\[[^\]]*\])+\s*/, "").replace(/^[a-z]+(\([^)]*\))?!?:\s*/, "");
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

function groupByProject(merged) {
  const projects = new Map();
  for (const pr of merged) {
    const key = pr.repository.nameWithOwner;
    if (!projects.has(key)) projects.set(key, { key, name: pr.repository.name, stars: pr.repository.stargazerCount, prs: [] });
    projects.get(key).prs.push(pr);
  }
  return [...projects.values()].sort((a, b) => b.stars - a.stars);
}

/** Returns the graph as strips from top to bottom: { name, link, alt, svg }. */
function drawStrips({ merged, projects, today, theme }) {
  const lanes = projects.filter((p) => p.stars >= MIN_LANE_STARS).slice(0, MAX_LANES);
  const rest = projects.filter((p) => !lanes.includes(p));
  if (rest.length > 0) lanes.push({ name: `${rest.length} more`, prs: rest.flatMap((p) => p.prs) });

  const [left, right, top, laneHeight] = [236, 806, 168, 30];
  const bottom = top + lanes.length * laneHeight;
  const start = Math.max(dayOf(merged[0].mergedAt) - 5 * DAY, today - 365 * DAY);
  const x = (day) => left + ((day - start) / (today - start)) * (right - left);
  const delay = (px) => `${(0.2 + ((px - left) / (right - left)) * 1.8).toFixed(2)}s`;

  const wave = (px) => `${(3 + ((px - left) / (right - left)) * 2.5).toFixed(2)}s`;

  // Running total of merged PRs, on the same time axis as the lanes.
  const y = (total) => 124 - (total / merged.length) * 92;
  let total = merged.filter((pr) => dayOf(pr.mergedAt) < start).length;
  let curve = `M${left} ${y(total).toFixed(1)}`;
  for (const pr of merged.slice(total)) {
    total += 1;
    curve += `H${x(dayOf(pr.mergedAt)).toFixed(1)}V${y(total).toFixed(1)}`;
  }
  curve += `H${right}`;

  const rows = lanes.map((lane, i) => {
    const cy = top + i * laneHeight + laneHeight / 2;
    const days = new Map();
    for (const pr of lane.prs) {
      const day = dayOf(pr.mergedAt);
      if (day >= start) days.set(day, (days.get(day) ?? 0) + 1);
    }
    const dots = [...days].map(([day, count]) => {
      const cx = x(day).toFixed(1);
      return `<circle class="dot" style="animation-delay:${delay(cx)},${wave(cx)}" cx="${cx}" cy="${cy}" r="${Math.min(3 + 2.2 * Math.sqrt(count), 12).toFixed(1)}"/>`;
    });
    return `<text class="name" x="0" y="${cy + 5}">${xml(lane.name)}</text>`
      + (lane.stars ? `<text class="muted" x="${left - 24}" y="${cy + 5}" text-anchor="end">★ ${stars(lane.stars)}</text>` : "")
      + `<path class="track" d="M${left} ${cy}H${right}"/>${dots.join("")}`
      + `<text class="count" x="860" y="${cy + 5}" text-anchor="end">${lane.prs.length}</text>`;
  });

  const months = [];
  const first = new Date(start);
  for (let m = 1; ; m += 1) {
    const month = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + m, 1);
    if (month > today) break;
    if (right - x(month) < 60) continue;
    months.push(`<path class="grid" d="M${x(month).toFixed(1)} 32V${bottom}"/><text class="muted" x="${x(month).toFixed(1)}" y="${bottom + 22}" text-anchor="middle">${new Date(month).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}</text>`);
  }

  const c = theme === "dark"
    ? { ink: "#f0f6fc", muted: "#9198a1", line: "#2f353d", accent: "#ab7df8" }
    : { ink: "#1f2328", muted: "#59636e", line: "#d8dee4", accent: "#8250df" };
  const style = `
text{font:14px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;fill:${c.ink}}
.total{font-size:76px;font-weight:700;letter-spacing:-3px}
.name,.count{font-weight:600}.count{font-variant-numeric:tabular-nums}
.muted{fill:${c.muted};font-size:13px}
.track,.grid{stroke:${c.line};fill:none}.grid{stroke-dasharray:2 4}
.curve{stroke:${c.accent};stroke-width:2.5;fill:none;stroke-linejoin:round;stroke-dasharray:1;animation:draw 2s .2s cubic-bezier(.4,0,.6,1) backwards}
.glint{stroke:${c.ink};stroke-width:2.5;fill:none;stroke-linecap:round;stroke-dasharray:.03 2;stroke-dashoffset:.04;animation:glint 7s 3s linear infinite}
.dot{fill:${c.accent};transform-box:fill-box;transform-origin:center;animation:pop .45s cubic-bezier(.2,1.4,.4,1) backwards,wave 7s ease-out infinite}
.now{fill:${c.accent}}
.ring{fill:none;stroke:${c.accent};stroke-width:2;opacity:0;transform-box:fill-box;transform-origin:center;animation:ring 2.8s 2.2s ease-out infinite}
@keyframes draw{from{stroke-dashoffset:1}}
@keyframes pop{from{transform:scale(0)}}
@keyframes wave{0%,10%,to{transform:none}3%{transform:scale(1.25);fill:${c.ink}}}
@keyframes glint{from{stroke-dashoffset:.04}36%,to{stroke-dashoffset:-1.01}}
@keyframes ring{from{transform:scale(.5);opacity:.9}to{transform:scale(2.6);opacity:0}}
@media(prefers-reduced-motion:reduce){.curve,.dot,.ring,.glint{animation:none}}
`;
  const strip = (name, link, alt, y0, height, content) => ({
    name,
    link,
    alt,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${y0} 860 ${height}" width="860" height="${height}"><style>${style}</style>
${months.join("\n")}
${content}
</svg>
`,
  });
  const cy = y(merged.length);
  return [
    strip("total", allMerged, `${merged.length} pull requests merged into ${projects.length} projects I don't own`, 0, top, `<text class="total" x="-3" y="84">${merged.length}</text>
<text x="0" y="113">pull requests merged into</text>
<text x="0" y="133">${projects.length} projects I don&#39;t own</text>
<path class="curve" pathLength="1" d="${curve}"/><path class="glint" pathLength="1" d="${curve}"/>
<circle class="ring" cx="${right}" cy="${cy}" r="6"/><circle class="now" cx="${right}" cy="${cy}" r="5"/>`),
    ...lanes.map((lane, i) => strip(`project-${i + 1}`, lane.key ? mergedIn(lane.key) : allMerged, `${lane.name}: ${lane.prs.length} merged`, top + i * laneHeight, laneHeight, rows[i])),
    strip("dates", allMerged, "", bottom, 30, `<text class="muted" x="${right}" y="${bottom + 22}" text-anchor="middle">Today</text>`),
  ];
}

const merged = (await searchPullRequests("is:merged")).sort((a, b) => a.mergedAt.localeCompare(b.mergedAt));
const open = await searchPullRequests("is:open draft:false sort:created-desc");
if (merged.length === 0) throw new Error("no merged pull requests found; keeping the current profile");

const projects = groupByProject(merged);
const today = dayOf(new Date().toISOString());
rmSync("graph", { recursive: true, force: true });
mkdirSync("graph");
for (const theme of ["dark", "light"]) {
  for (const { name, svg } of drawStrips({ merged, projects, today, theme })) writeFileSync(`graph/${name}-${theme}.svg`, svg);
}
const graph = drawStrips({ merged, projects, today, theme: "light" })
  .map(({ name, link, alt }) => `<a href="${xml(link)}"><picture><source media="(prefers-color-scheme: dark)" srcset="graph/${name}-dark.svg"><img src="graph/${name}-light.svg" width="100%" align="top" alt="${xml(alt)}"></picture></a>`)
  .join("");

// The newest merged PR of each of the four most recently active projects.
const latest = [...new Map(merged.map((pr) => [pr.repository.nameWithOwner, pr])).values()]
  .filter((pr) => pr.repository.stargazerCount >= MIN_LANE_STARS)
  .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt))
  .slice(0, 4)
  .map((pr) => `- **${pr.repository.name}** · [${markdown(plainTitle(pr.title))}](${pr.url}) · ${monthDay(pr.mergedAt)}`);
const review = open
  .filter((pr) => pr.repository.stargazerCount >= MIN_REVIEW_STARS)
  .slice(0, 5)
  .map((pr) => `[${pr.repository.name} #${pr.number}](${pr.url})`);

const body = `<p>${graph}</p>

**Latest merged**

${latest.join("\n")}
${review.length > 0 ? `\n**In review:** ${review.join(" · ")}\n` : ""}`;

const readme = readFileSync("README.md", "utf8");
const section = /(<!-- profile:start -->)[\s\S]*(<!-- profile:end -->)/;
if (!section.test(readme)) throw new Error("README.md has no profile section");
writeFileSync("README.md", readme.replace(section, (_, start, end) => `${start}\n${body}${end}`));
