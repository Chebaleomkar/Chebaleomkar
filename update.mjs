// Refreshes the generated sections of README.md from public GitHub data.
// Usage: GITHUB_TOKEN=... node update.mjs
import { readFileSync, writeFileSync } from "node:fs";

const USER = "Chebaleomkar";
const MIN_STARS_MERGED = 500;
const MIN_STARS_REVIEW = 10000;
const MAX_REVIEW = 5;

async function searchPullRequests(filter) {
  const query = `query($q: String!, $after: String) {
    search(query: $q, type: ISSUE, first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { ... on PullRequest { number title url mergedAt repository { nameWithOwner url stargazerCount } } }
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

const stars = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n < 10000 ? 1 : 0)}k` : String(n));
const text = (title) => title.replace(/[\\|<>[\]*_`@]/g, "\\$&");
const link = (pr) => `[${text(pr.title)}](${pr.url})`;

function replaceSection(readme, name, body) {
  const pattern = new RegExp(`(<!-- ${name}:start -->)[\\s\\S]*?(<!-- ${name}:end -->)`);
  if (!pattern.test(readme)) throw new Error(`README.md has no ${name} section`);
  return readme.replace(pattern, (_, start, end) => `${start}\n${body}\n${end}`);
}

const merged = await searchPullRequests("is:merged");
const open = await searchPullRequests("is:open draft:false sort:created-desc");
if (merged.length === 0) throw new Error("no merged pull requests found; keeping the current README");

const projects = new Map();
for (const pr of merged.sort((a, b) => b.mergedAt.localeCompare(a.mergedAt))) {
  const name = pr.repository.nameWithOwner;
  if (!projects.has(name)) projects.set(name, { ...pr.repository, latest: pr, count: 0 });
  projects.get(name).count += 1;
}
const all = [...projects.values()].sort((a, b) => b.stargazerCount - a.stargazerCount);
const shown = all.filter((project) => project.stargazerCount >= MIN_STARS_MERGED);
const hidden = all.length - shown.length;
const allMerged = `https://github.com/search?q=${encodeURIComponent(`author:${USER} -user:${USER} is:pr is:merged`)}&type=pullrequests`;

const table = [
  "| Project | Stars | Merged PRs | Latest |",
  "| --- | ---: | ---: | --- |",
  ...shown.map((p) => `| [${p.nameWithOwner}](${p.url}) | ${stars(p.stargazerCount)} | ${p.count} | ${link(p.latest)} |`),
  "",
  `[See all ${merged.length} merged PRs](${allMerged})${hidden > 0 ? `, including ${hidden} smaller project${hidden === 1 ? "" : "s"}` : ""}.`,
].join("\n");
const review = open
  .filter((pr) => pr.repository.stargazerCount >= MIN_STARS_REVIEW)
  .slice(0, MAX_REVIEW)
  .map((pr) => `- [${pr.repository.nameWithOwner} #${pr.number}](${pr.url}): ${text(pr.title)}`)
  .join("\n");

let readme = readFileSync("README.md", "utf8");
readme = replaceSection(readme, "summary", `**[${merged.length} pull requests merged](${allMerged}) into ${all.length} open-source projects I don't own.**`);
readme = replaceSection(readme, "merged", table);
readme = replaceSection(readme, "review", review || "Nothing open right now.");
writeFileSync("README.md", readme);
