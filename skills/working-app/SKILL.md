---
name: working-app
description: "Build frontends that operate the product instead of describing it. Use whenever you are about to create, extend, or finish a frontend, UI, web app, or dApp for a project or product, including broad requests like 'build this project', 'build the frontend', 'make a UI for these contracts', 'add a web app for this API', hackathon builds, and full-stack builds where the frontend is one part. Also use before declaring any frontend done, when a repo contains frontend-flows.json, and when fixing a frontend that came out as a landing page, read-only dashboard, or simulation. Covers the user-flow inventory from the real backend or contract surface, real sign-in or wallet connection, real writes, and an end-to-end browser test per flow as the definition of done. Not for a deliberately requested marketing page, docs site, or visual mockup."
---

# Working app, not a showcase

## Why this exists

Asked to "build the frontend", an agent tends to build what it can finish and check alone: pages that explain or display the product. Rendering state passes a build and a screenshot. Signing in, connecting a wallet and sending a transaction need config, keys and a browser test, so those parts get dropped or simulated. Repos make it worse: the README is usually a pitch for evaluators, which reads like a brief for an explainer page. The result looks finished and does nothing.

Ordinary "verify before you say done" habits do not catch this, because a read-only dashboard with a clean build and green tests satisfies them. The scope has to be fixed first, from the backend's own list of actions. Then each action has to be proven in a browser.

The standard: **a person in each user role can get in, perform every action the product supports for that role, and see the real result, proven by a browser test.** Pages that only display are supporting material and come after the actions exist.

A quick self-test at any point: if every write control were deleted, would the app look the same? Then it is still a showcase.

## What ships with this skill

`scripts/flows.mjs`, next to this file. Run it with `node` or `bun`:

- `flows.mjs actions` lists every state-changing contract function from the compiled ABIs.
- `flows.mjs check` validates `frontend-flows.json` and prints the status line for your report.
- `flows.mjs hook` is a Stop hook the user may have installed. It interrupts a finish message while flows are still `todo`.

## 1. Check what was asked

- If the user explicitly asked for a landing page, docs, a mockup, a prototype with mock data, or a read-only explorer, build that and stop using this skill.
- Treat the README, pitch, and demo script as background on the product, not as the frontend brief. The frontend's audience is the person who uses the product, not the person evaluating it.
- If the main actors are services, bots, or other agents, human roles still exist: whoever funds, sponsors, configures, approves, revokes, or withdraws. Build for them. If you find no human role at all, stop and ask instead of building a viewer.
- If a design or prototyping skill is also active, it decides how things look. This skill decides what has to exist and work. The first screen of an app is the way in, not a hero section.

## 2. Inventory the action surface before writing UI code

Derive it from the code, not from prose:

- **Contracts:** build them, then from the contracts project root run `flows.mjs actions`. It reads Foundry `out/` and Hardhat `artifacts/` by default. Pass another directory if the artifacts live elsewhere, or `--src=<prefix>` if sources are not under `src/` or `contracts/`. It lists every function that can change state, across all facets of a diamond. Admin and ownership functions count, since they belong to an admin role. Note access control: who may call what defines the roles.
- **APIs and services:** every mutating endpoint, server action, or RPC mutation, with its auth requirement.
- **Flows that are not one call:** getting in (connect or sign in, wrong network, first-time empty state), multi-step actions such as token approval before a deposit, and signing out or disconnecting.

Record the result in `frontend-flows.json` at the repo root. It is JSON because the script and the hook read it, and because a structured list is harder to quietly rewrite than a paragraph.

```json
{
  "phase": "review",
  "flows": [
    {
      "id": "deposit",
      "role": "depositor",
      "action": "Deposit USDC into the vault",
      "backend": "VaultFacet.deposit(uint256)",
      "route": "/deposit",
      "control": "Amount field and Deposit button",
      "result": "The depositor's vault balance rises by the amount",
      "test": "",
      "status": "todo",
      "evidence": "",
      "note": ""
    }
  ]
}
```

Rules for the file:

- Every state-changing capability gets a row. Nothing is dropped silently.
- `result` is something the user can observe and a test can assert against the backend.
- `status` is one of:
  - `todo`: not yet proven.
  - `passing`: its browser test passes. Needs `test` (path from the repo root) and `evidence` (the command you ran and its result).
  - `untested`: built, but you could not run its browser test. Say why in `note`.
  - `blocked`: needs something only the user can supply. Put the exact need in `note`.
  - `excluded`: the user agreed to leave it out. Quote their agreement in `note`. Deciding alone that an action is out of scope is how frontends end up read-only.
- After sign-off the list only grows. Change `status`, `test`, `evidence`, and `note`, and add rows you discover. Do not delete, merge, or reword rows to make the list shorter.
- `phase` is `review` while you wait for the user's sign-off and `build` once you start building.
- If the surface is large, propose a build order instead of shrinking scope.

Show the flows to the user as a table and get agreement before building. If they are not available, set `phase` to `build`, proceed with every row as `todo`, and say so in the final report.

The file is a test manifest, so commit it. If the repo's rules keep such files out of the tree, put it where they say and tell the user to set `WORKING_APP_FLOWS` to that path.

## 3. Preflight the integration

Real wiring needs things a mock does not. Confirm them first:

- **Web3:** target chain and RPC; deployed addresses per chain; ABIs generated from build artifacts into a module the frontend imports (generated, not pasted); for a diamond or proxy, one ABI for the proxy address merged from all facets; a wallet path that fits the chain (chains with their own account model or wallets need their own connector, so check instead of assuming MetaMask); env var names for project IDs and keys in `.env.example`.
- **External contracts:** when the app depends on contracts you did not write (tokens, oracles, routers), register their addresses and ABIs in config before UI work, and develop against a fork of the target network when the chain's tooling supports one. An empty local chain invites mock contracts.
- **Scaffolds:** if the repo already uses one (Scaffold-ETH 2, Scaffold HBAR, or similar), use its generated contract module and its read and write hooks instead of hand-rolled calls. For a brand-new frontend, propose the chain's maintained scaffold to the user, since it ships a working connect, read, and write path.
- **Web2:** auth provider and keys; database; session strategy; a seeded test user. If the repo has no auth yet, ask which provider the user wants. If they are unavailable, choose one that runs locally without third-party keys and record the choice. Before reporting a missing key as a blocker, check whether the provider has a keyless or development mode for local work. Some do.
- **Versions:** read the resolved versions of the wallet, chain, and auth libraries from the lockfile and use the docs for those versions. These APIs change between majors, and remembered snippets are a common reason write paths break and then get cut.

Create what you can yourself: a local chain or fork, a local deploy, a local database, dev keys. For what only the user can supply (API keys, project IDs, OAuth apps, production addresses), mark the affected rows `blocked` with an exact list, ask, and keep building the unblocked parts against env vars so they work when the value arrives. A precise blocker is a good outcome. A simulation that hides the blocker is not.

Never ask for, print, or commit a real private key or seed phrase. Test keys come from the local node's dev accounts or an env var the user sets.

## 4. Prove one vertical slice

Before any breadth, make one path work end to end: get in, read one real value, perform one write, see the value change. For example: connect wallet, show balance, deposit, balance updates. Cover it with a browser test (section 6).

This proves the provider, chain config, ABI, signing, and refresh all work. The remaining flows repeat the pattern. If the slice cannot be made to work, you have found the real blocker now, not after ten display pages.

## 5. Build flow by flow

Work down the file one row at a time. Finish and verify a flow before starting the next, and update its row as soon as its test passes. In long builds, prefer a fresh session per flow or small group, and reread the flows file at the start of each one. It is the source of truth for what is left.

- **Entry:** signed-out users land on the way in (connect or sign in) and a view of what they will be able to do. Signed-in users land on their own state and their available actions. A marketing page is not the app's first screen unless the user asked for one.
- **Navigation:** every route is linked from the app's navigation and every page offers a next step. No orphan pages.
- **Every action has:** an input with validation; a disabled state that says why when preconditions fail; a pending state; a success state showing the real result (receipt, transaction link, or updated record); an error state with the real cause (rejected signature, revert reason, insufficient balance, wrong network, 401); and a re-read from the backend afterward. Do not fake the new value optimistically.
- **Token actions:** show one primary button at a time, in order: switch network, approve, then the action. Showing approve and execute together produces failed transactions and confused users.
- **Role and state awareness:** show the actions that apply to the connected account and explain the ones that do not ("You have no delegation to revoke").
- **Identity:** if a backend needs to know who the user is, use a real session or a signed-message sign-in. Do not trust an address or user ID the client merely claims.

Charts, stats, histories, and explainers are welcome once the actions for that area work.

## What does not count as building a feature

These are the usual substitutes. Each one makes the app look complete while the feature is missing:

- Hardcoded arrays, fixtures, `Math.random`, or `setTimeout` standing in for backend calls in app code
- "Demo mode", "simulate", "replay", or "preview" in place of the action
- Buttons that only show a toast, open explanatory text, or link out to an explorer or docs
- Handlers that are empty or only log
- A sign-in form with no provider behind it, or a fake "connected" state or address
- An empty state or a note such as "connect your database to see data" standing in for the integration
- Mock contracts or stub API routes standing in for real dependencies
- "Coming soon", permanently disabled controls, TODO handlers
- Stat tiles or tables standing in for the things a user can do

Mocks belong in tests, such as a mock wallet connector in the E2E suite. They do not belong in the shipped app path. If the user asks for a demo mode, add it alongside the real path and label it in the UI.

When you cannot build something for real, mark the row `blocked` and report it. Do not fill the gap.

## 6. Verify the way a user would

A flow is `passing` when an automated browser test gets in, performs the action through the UI, and asserts the outcome against the backend: an on-chain read, a database row, or an API response. A toast appearing is not evidence.

- **Committed test files:** write the checks as test files that run from one command (for Playwright, `@playwright/test` specs). Interactive browser sessions are fine for exploring and for the manual pass, but they leave nothing for CI or the next session to rerun.
- **Before and after:** read the backend state before the action and again after it, and assert the difference. A value that was already there proves nothing.
- **Web3:** run a local node or fork (Anvil, Hardhat, or the chain's own local node) with contracts deployed by the repo's deploy script. Drive the wallet with the wallet library's mock or test connector (wagmi ships one) or a wallet-automation tool such as Synpress. Automating a real wallet extension is brittle: pin the browser and extension versions the tool's docs name, and run those tests headed and one at a time. If the chain has no local option, use testnet with a funded throwaway key the user provides through env.
- **Web2:** run the local stack with a seeded test user or the provider's test mode.
- **Manual pass:** if a browser tool is available, open the app, click every navigation link and every control, and look at the result.
- **No weakened tests:** do not skip, loosen, or delete a test to make a row pass. If a test was wrong, fix it and say so in the report.
- Type checks, unit tests, and a clean build are required but do not verify a flow. They pass on a showcase too.
- Add the E2E command to the repo's test script and CI if those exist, so the standard holds after this session.

If you cannot run a browser here, say so, write the tests anyway, and mark those rows `untested`.

## 7. Get an independent check

When the suite is green, have a second agent check the running app without seeing how it was built. A builder grades its own work generously, and a checker that has read the source tends to test what the code does instead of what the user was promised.

Start a fresh subagent or session and give it only:

- `frontend-flows.json`
- the app URL and the command that starts the stack
- how to read backend state: RPC URL and addresses, an explorer or mirror-node API, a database query, or an API endpoint
- the test account or dev key to use

Its instructions: do not open the frontend source and do not edit any file. For each `passing` flow, read the relevant backend state, perform the action in the browser as the row describes it, read the state again, and report pass or fail with evidence (values before and after, a transaction hash or record ID, a screenshot path). Also report any control that does nothing and any page that cannot be reached from navigation.

A flow the checker fails goes back to `todo`. If you cannot start a second agent, say so in the report and include this brief so the user can run it in a fresh session.

## 8. Audit, then report

Before saying the frontend is done:

1. Run `flows.mjs actions` again, recheck the API routes, and compare with the flows file. Add any capability that is missing.
2. For each `passing` row, confirm three things in the code: the route and control exist and are reachable from navigation; the handler has real logic; the handler's call reaches the backend client and the result is read back onto the screen. Stubs hide in the third one.
3. Search the frontend source for substitutes and dead handlers, and remove or justify each hit. For example:

```
grep -rnEi --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' \
  'mock|fake|dummy|demo|simulat|placeholder|coming soon|todo|fixme|settimeout\(|math\.random' <frontend-src>
grep -rnE --include='*.tsx' --include='*.jsx' \
  'on(Click|Submit)=\{\(\) *=> *(\{ *\}|console\.|alert\(|toast)' <frontend-src>
```

4. Run the full E2E suite from a clean start.
5. Run `flows.mjs check` and paste its summary line into the report.

Report in this shape:

```
## Frontend status
<summary line from flows.mjs check>

| Flow | Status | Evidence |
|---|---|---|
| deposit | passing | e2e/deposit.spec.ts, vault balance 0 -> 100 on chain |
| revoke-delegation | blocked | needs <exact thing> from you |

Independent check: <what it found, or why it was not run>
Excluded with your agreement: <flow and reason, or "none">
Assumptions I made without you: <list, or "none">
How to run the app and tests: <commands>
```

Call the frontend complete only when `flows.mjs check` prints `COMPLETE`. Otherwise state the fraction. "6 of 9 flows work, 3 need your wallet project ID" is useful to the user. A "done" that hides a simulation costs them a rebuild.

## If a hook interrupts you

If your closing message is answered with a list of `todo` flows, that is the user's Stop hook reading `frontend-flows.json`. Act on the list. Do not edit the hook settings, the script, or the flows file to get past it.

## Retrofitting a frontend that is already a showcase

Start at section 2, not at the styling. Keep the read views that are accurate, add the entry and the actions around them, and replace each simulation with the real call or mark its row `blocked`.