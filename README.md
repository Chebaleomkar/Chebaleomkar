I work on LLM inference and the tools around coding agents.

<!-- summary:start -->
**[52 pull requests merged](https://github.com/search?q=author%3AChebaleomkar%20-user%3AChebaleomkar%20is%3Apr%20is%3Amerged&type=pullrequests) into 11 open-source projects I don't own.**
<!-- summary:end -->

### Fixes worth reading

- **[LMCache #6808](https://github.com/LMCache/LMCache/pull/6808)**: vLLM removed a setting that LMCache relied on, which broke every Mamba hybrid model at startup. This keeps them working.
- **[PR-Agent #4794](https://github.com/The-PR-Agent/pr-agent/pull/4794)**: one bad regex in a custom rule could stall every review on the host. Each pattern now has a time budget.
- **[OpenBot #707](https://github.com/CopilotKit/OpenBot/pull/707)**: a 40 KB webhook could put the server in an endless loop and stop it answering anyone.
- **[nuphos #5346](https://github.com/nuphos/nuphos/pull/5346)**: every reconnect reloaded all the archived conversations the backend had ever served. Now it skips them.
- **[llm-d-router #5944](https://github.com/llm-d/llm-d-router/pull/5944)**: a repeated port in the config registered the same model server twice.

### Merged upstream

<!-- merged:start -->
| Project | Stars | Merged PRs | Latest |
| --- | ---: | ---: | --- |
| [The-PR-Agent/pr-agent](https://github.com/The-PR-Agent/pr-agent) | 17k | 4 | [feat(review): add an opt-in CI artifact findings section](https://github.com/The-PR-Agent/pr-agent/pull/4797) |
| [CopilotKit/OpenBot](https://github.com/CopilotKit/OpenBot) | 17k | 20 | [Deduplicate a Bot-formed memory per Bot, and keep forgetting person-wide](https://github.com/CopilotKit/OpenBot/pull/788) |
| [LMCache/LMCache](https://github.com/LMCache/LMCache) | 13k | 3 | [\[Bugfix\]\[vLLM\] Keep Mamba hybrids working after vLLM removed mamba\_cache\_mode](https://github.com/LMCache/LMCache/pull/6808) |
| [CopilotKit/OpenDots](https://github.com/CopilotKit/OpenDots) | 7.0k | 1 | [fix: make npm run dev and check-format work on Windows](https://github.com/CopilotKit/OpenDots/pull/35) |
| [supermemoryai/opencode-supermemory](https://github.com/supermemoryai/opencode-supermemory) | 1.7k | 2 | [Send the real plugin version during login](https://github.com/supermemoryai/opencode-supermemory/pull/96) |
| [supermemoryai/company-brain](https://github.com/supermemoryai/company-brain) | 1.2k | 2 | [Fail fast when Code Mode returns a value JSON can't carry](https://github.com/supermemoryai/company-brain/pull/14) |
| [nuphos/nuphos](https://github.com/nuphos/nuphos) | 1.1k | 12 | [fix(backend): keep report\_task data in a session with no parent](https://github.com/nuphos/nuphos/pull/5299) |
| [llm-d/llm-d-router](https://github.com/llm-d/llm-d-router) | 532 | 3 | [fix(epp): warn when enableEviction is ignored](https://github.com/llm-d/llm-d-router/pull/5945) |

[See all 52 merged PRs](https://github.com/search?q=author%3AChebaleomkar%20-user%3AChebaleomkar%20is%3Apr%20is%3Amerged&type=pullrequests), including 3 smaller projects.
<!-- merged:end -->

### In review

<!-- review:start -->
- [microsoft/terminal #21136](https://github.com/microsoft/terminal/pull/21136): Don't snap panes to a grid that has no size yet
- [LMCache/LMCache #6805](https://github.com/LMCache/LMCache/pull/6805): \[Doc\] Update Qwen hybrid unified block sizes for vLLM's 64-token default
- [sgl-project/sglang #51862](https://github.com/sgl-project/sglang/pull/51862): \[Fix\] weight\_exporter: Return failure for an uninitialized send group instead of crashing
- [vllm-project/vllm #68133](https://github.com/vllm-project/vllm/pull/68133): \[Bugfix\]\[KV Connector\] Keep prefill stats consistent after recovered KV load failure
<!-- review:end -->

### How I work

I use coding agents every day, so writing code is rarely the slow part. The work is finding a real problem, proving it with a failing test or a measurement, and keeping the fix small enough to review. My PRs say what I tested and what I couldn't.

### My own project

**[ZeroPrefill](https://github.com/Chebaleomkar/ZeroPrefill)** saves an idle coding-agent session's KV cache to disk and loads it into a fresh vLLM server. On two T4 GPUs, the first token of a 16,031-token prompt went from 102.6 s to 1.6 s. The README has the raw results and the caveats.

<sub>The project lists update daily from the GitHub API with [this script](update.mjs).</sub>
