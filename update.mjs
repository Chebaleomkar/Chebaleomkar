// Redraws everything from public GitHub data: README.md, the SVG strips in graph/ and
// the page's data in site/. Usage: GITHUB_TOKEN=... node update.mjs
//
// GitHub shows an SVG as a plain image, so links inside it do not work. The graph is
// therefore cut into one strip per project, and README.md links each strip.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { ROW, TOP, WIDTH, dayOf, drawGraph, xml } from "./site/graph.mjs";

const USER = "Chebaleomkar";
const PAGE = "https://chebaleomkar.github.io/Chebaleomkar/";
const IGNORED = ["pixeldust-in/frontend-hiring-assignment"];
const MIN_LATEST_STARS = 500;
const MIN_REVIEW_STARS = 10000;

async function searchPullRequests(filter) {
  const query = `query($q: String!, $after: String) {
    search(query: $q, type: ISSUE, first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { ... on PullRequest { number title url createdAt mergedAt repository { nameWithOwner stargazerCount } } }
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
  return found
    .filter((pr) => !IGNORED.includes(pr.repository.nameWithOwner))
    .sort((a, b) => (a.mergedAt ?? a.createdAt).localeCompare(b.mergedAt ?? b.createdAt))
    .map((pr) => ({
      repo: pr.repository.nameWithOwner,
      stars: pr.repository.stargazerCount,
      number: pr.number,
      title: plainTitle(pr.title),
      url: pr.url,
      date: (pr.mergedAt ?? pr.createdAt).slice(0, 10),
    }));
}

/** "[Bugfix][vLLM] Keep x" and "fix(epp): keep x" both read "Keep x". */
function plainTitle(title) {
  const plain = title.replace(/^(\s*\[[^\]]*\])+\s*/, "").replace(/^[a-z]+(\([^)]*\))?!?:\s*/, "");
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

const markdown = (s) => s.replace(/[\\|<>[\]*_`@]/g, "\\$&");
const shortName = (pr) => pr.repo.split("/")[1];
const monthDay = (date) => new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const style = ({ ink, muted, line, accent }) => `
text{font:14px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;fill:${ink}}
.total{font-size:84px;font-weight:700;letter-spacing:-3px}
.name,.count{font-weight:600}.count{font-variant-numeric:tabular-nums}
.muted{fill:${muted};font-size:13px}
.track,.grid{stroke:${line};fill:none}.grid{stroke-dasharray:2 4}
.area{fill:url(#fade);animation:show 1.4s 1.2s ease-out backwards}
.curve{stroke:${accent};stroke-width:3;fill:none;stroke-linecap:round;stroke-dasharray:1;animation:draw 2s .2s cubic-bezier(.4,0,.6,1) backwards}
.glint{stroke:${ink};stroke-width:4;fill:none;stroke-linecap:round;stroke-dasharray:.05 2;stroke-dashoffset:.06;filter:drop-shadow(0 0 3px ${accent}) drop-shadow(0 0 9px ${accent});animation:glint 4s 2.4s linear infinite}
.dot{fill:${accent};transform-box:fill-box;transform-origin:center;animation:pop .45s cubic-bezier(.2,1.4,.4,1) backwards,wave 4s ease-out infinite}
.now{fill:${accent}}
.ring{fill:none;stroke:${accent};stroke-width:2;opacity:0;transform-box:fill-box;transform-origin:center;animation:ring 4s 5.6s ease-out infinite}
@keyframes show{from{opacity:0}}
@keyframes draw{from{stroke-dashoffset:1}}
@keyframes pop{from{transform:scale(0)}}
@keyframes wave{0%,18%,to{transform:none}5%{transform:scale(1.25);fill:${ink}}}
@keyframes glint{from{stroke-dashoffset:.06}85%,to{stroke-dashoffset:-1.01}}
@keyframes ring{from{transform:scale(.5);opacity:.9}60%,to{transform:scale(2.6);opacity:0}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
`;
const themes = {
  dark: { ink: "#f0f6fc", muted: "#9198a1", line: "#2f353d", accent: "#ab7df8" },
  light: { ink: "#1f2328", muted: "#59636e", line: "#d8dee4", accent: "#8250df" },
};

const merged = await searchPullRequests("is:merged");
const open = await searchPullRequests("is:open draft:false");
if (merged.length === 0) throw new Error("no merged pull requests found; keeping the current profile");

const today = dayOf(new Date().toISOString());
const graph = drawGraph(merged, today);
const summary = `${merged.length} pull requests merged into ${graph.projects.length} projects I don't own`;
const strips = [
  {
    name: "total", link: PAGE, alt: summary, y: 0, height: TOP,
    svg: `<text class="total" x="-4" y="84">${merged.length}</text><text x="0" y="114">pull requests merged into</text><text x="0" y="134">${graph.projects.length} projects I don&#39;t own</text>${graph.curve}`,
  },
  ...graph.rows.map((row, i) => ({
    name: `project-${i + 1}`,
    link: row.repo ? `${PAGE}?project=${encodeURIComponent(row.repo)}` : PAGE,
    alt: `${row.name}: ${row.count} merged`,
    y: TOP + i * ROW,
    height: ROW,
    svg: row.svg,
  })),
  { name: "dates", link: PAGE, alt: "", y: graph.bottom, height: 28, svg: "" },
];

rmSync("graph", { recursive: true, force: true });
mkdirSync("graph");
for (const [theme, colors] of Object.entries(themes)) {
  const fade = `<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${colors.accent}" stop-opacity=".38"/><stop offset="1" stop-color="${colors.accent}" stop-opacity="0"/></linearGradient>`;
  for (const { name, y, height, svg } of strips) {
    writeFileSync(`graph/${name}-${theme}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${y} ${WIDTH} ${height}" width="${WIDTH}" height="${height}"><style>${style(colors)}</style>${fade}${graph.months}${svg}</svg>\n`);
  }
}
writeFileSync("site/data.json", `${JSON.stringify({ today: new Date(today).toISOString().slice(0, 10), merged, open }, null, 1)}\n`);

const picture = strips
  .map(({ name, link, alt }) => `<a href="${xml(link)}"><picture><source media="(prefers-color-scheme: dark)" srcset="graph/${name}-dark.svg"><img src="graph/${name}-light.svg" width="100%" align="top" alt="${xml(alt)}"></picture></a>`)
  .join("");
// The newest merged PR of each of the four most recently active projects.
const latest = [...new Map(merged.map((pr) => [pr.repo, pr])).values()]
  .filter((pr) => pr.stars >= MIN_LATEST_STARS)
  .sort((a, b) => b.date.localeCompare(a.date))
  .slice(0, 4)
  .map((pr) => `- **${shortName(pr)}** · [${markdown(pr.title)}](${pr.url}) · ${monthDay(pr.date)}`);
const review = open
  .filter((pr) => pr.stars >= MIN_REVIEW_STARS)
  .slice(-5)
  .reverse()
  .map((pr) => `[${shortName(pr)} #${pr.number}](${pr.url})`);
const body = `<p>${picture}</p>

**Latest merged**

${latest.join("\n")}
${review.length > 0 ? `\n**In review:** ${review.join(" · ")}\n` : ""}
[All merged and open pull requests](${PAGE})
`;

const readme = readFileSync("README.md", "utf8");
const section = /(<!-- profile:start -->)[\s\S]*(<!-- profile:end -->)/;
if (!section.test(readme)) throw new Error("README.md has no profile section");
writeFileSync("README.md", readme.replace(section, (_, start, end) => `${start}\n${body}${end}`));
