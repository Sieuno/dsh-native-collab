# DSH Native Collab · Native Collaboration Extensions

**DeepSeek Harness agent collaboration enhancements (based on the original plugin)**: Lightweight incremental extensions built on top of the official DeepSeek Harness (DSH) collaboration system, providing dynamic model sources, tree-wide automatic message allowances, wait-tool control, per-session creation limits, and improved delegation prompts. Licensed under the MIT License.

This project is an **unofficial community plugin** (neither an official distribution nor endorsed by DeepSeek).

[中文](README.md) · [Installation Guide](docs/INSTALL.en.md) · [FAQ](docs/FAQ.en.md) · [Testing](TESTING.md) · [Issues](https://github.com/Sieuno/dsh-native-collab/issues)

---

## Compatibility

Version `0.5.5` supports **DeepSeek Harness `0.3.0-rc.1` through `0.3.0-rc.5`, `0.4.0-alpha.1` through `0.4.0-alpha.3`, `0.4.0-rc.1` through `0.4.0-rc.2`, and `0.4.1-alpha.1` through `0.4.1-alpha.2`** and requires **Node.js `^24.22.3 || >=26.13.1`**.

- For DSH `0.2.2-rc.5`, use plugin `0.4.3`.

## Architecture & Core Changes

Native Collab extends the collaboration tools built into DSH.

- DSH manages subagents, task boards, completion notices and the model picker.
- The plugin adds model source selection, shared message limits, wait controls and per-session delegation limits.

## Main Features

| Feature | Description |
|---|---|
| **Dynamic Model Sources** | Use current Host settings (`native`, default) or all registered providers (`all`) for fresh delegation. Forks retain native inheritance. |
| **Shared Automatic Message Allowance** | 32 messages by default, shared across all agents in the entire collaboration tree to prevent infinite loops. Counts only successfully delivered ordinary model messages (refunds on send failures; native completion notices do not count), and resets upon user input, question replies, or process restarts. Reports submitted via `task_result: true` to the direct parent are exempt. |
| **Wait-Tool Control** | Optionally disable `wait_agent`. Prevents agents from blocking turns with busy-wait polling, prompting them to conclude their turn naturally so official completion notifications wake them automatically. |
| **Per-Session Creation Limits** | Toggle **Block new subagents** from the **Subagents** button in any conversation header. Applies to that conversation and its descendants while keeping existing subagents usable. |
| **Concise Delegation Guidance** | Retains official system prompts while injecting lightweight delegation principles: directly handle small tasks, minimize redundant context, and coordinate when blocked; fully leverages official automatic result delivery. |
| **Native Host Settings & Panels** | Recursion depth and concurrency limits are managed natively through official subagent settings without maintaining duplicate stores; the plugin detail page provides a streamlined settings form; progress is viewed directly in official session Team panels or task cards. |

### 1. Dynamic Model Sources

`subagent` and `list_subagent_models` support two modes:

- `native` (default): Reads the live Host allowlist. On supported DSH versions starting with `0.4.1-alpha.1`, the Host also determines whether the default and current parent models are available. When selection is disabled, only the parent route may be explicitly requested.
- `all`: Inspects all currently registered model providers on each call. Models published by adapters are listed; unlisted exact model IDs still require validation by official adapters before creation.

When no model is specified, DSH uses its default child model and inheritance rules. Forks keep their normal behavior.

### 2. Message Delivery

With `send_message`, a working agent receives guidance at its next step. An idle agent can start a new turn. Delivery confirms receipt, not a reply.

### 3. Shared Automatic Message Allowance

To prevent multi-agent loops during autonomous collaboration, the plugin enforces a tree-wide automatic message allowance:

- **Accounting Rules**: Default ceiling of **32 messages**, shared by all agents within the collaboration tree. Each ordinary model message sent via the adapted official `send_message` and accepted by the destination inbox counts as 1; failed deliveries refund the reserved count.
- **Reset Mechanism**: Any user input or user response to a question prompt resets the counter to zero; process restarts also reinitialize the counter.
- **Exhaustion Behavior**: Reaching the limit rejects only that specific outgoing message with a clear explanatory error; it does not stop, cancel, or terminate any agent, nor does it constrain subsequent user input or the agent's internal reasoning. When exhausted, agents should await human intervention rather than looping retries.
- **Result Report Exemption**: Official task completion notices do not pass through this counter and consume no allowance. In addition, child agents can submit final completed-task reports to their **direct parent** using `task_result: true`, which is exempt (ordinary messages, peer messages, or downward messages cannot abuse this flag).

### 4. Disable Agent Wait Tool

During multi-agent collaboration, agents often call `wait_agent` repeatedly to poll or block on subagent tasks, consuming valuable dialogue turns and wasting context tokens.

When "Disable the agent wait tool" is turned on:
- The plugin hides `wait_agent` from the agent (explicit calls are intercepted and return a clear notification);
- The system prompt guides the parent agent to conclude its turn naturally after delegating tasks, letting DSH's native completion notifications wake it automatically upon subagent completion;
- Any wait calls already in flight finish normally. This option is disabled by default and can be enabled in settings.

### 5. Block New Subagents (Per-Session)

If you want an agent in a specific conversation to handle tasks directly instead of spawning new child agents—without changing global settings—click the **Subagents** button in the conversation header (or empty conversation view) and enable **Block new subagents**:

- **Creation-only guard**: Blocks creating new subagents (`subagent`, `subagent_fork`, etc.) in that conversation and its descendants, and informs the model via runtime context;
- **Existing subagents & forks unaffected**: Already-created subagents can still be messaged and continued, and ordinary conversation forks start a separate tree unaffected by the block;
- **Persistent**: The setting survives restarts and is stored separately from the session log. Only the conversation that set a restriction can lift it.

## Usage Recommendations

- **Lightweight Collaboration Scope**: Designed for routine project maintenance, prototyping, and lightweight multi-role exploration. If your project requires complex team choreography or large-scale staged pipelines, consider more extensive orchestration frameworks.
- **Delegation Rhythm**: Directly process small or tightly coupled tasks with the current agent. Delegate only when division of labor provides clear benefit, avoiding unnecessary context duplication.
- **Use Native Completion Notices**: While the parent Agent remains loaded by the host, official completion notices return child results and wake an idle parent, usually without another `send_message` summary. Ending a turn does not prevent this wake-up. Completion notices do not restore a released parent instance; see the [FAQ](docs/FAQ.en.md) for the distinction.
- **Named Collaboration & Teams**: Standard child agents support custom names and tree communication; enable session-level Team mode only when you require shared task boards or persistent oversight.

## Installation & Configuration

### Installation Command

Install the release archive into the Profile you use:

```sh
dsh plugin --profile <profile> add /path/to/sieuno-dsh-native-collab-0.5.5.tgz
```

After `0.5.5` is available on npm, you can also install that exact version by name:

```sh
dsh plugin --profile <profile> add @sieuno/dsh-native-collab@0.5.5
```

### Activation & Workflow

1. **Restart Profile**: Restart the same Profile normally after installing, enabling, or disabling the plugin (refreshing the web browser is not a service restart).
2. **Plugin Settings Form**: Open this plugin's detail page under Plugins → Installed to configure "Subagent model source", "Automatic wake message limit", and "Disable the agent wait tool". Changes are saved automatically and apply to subsequent tool calls. You can also use the **Subagents** button in a conversation header to block creating new subagents.
3. **Native Runtime Limits**: Maximum recursion depth, concurrency limits, Team mode toggles, and task boards are configured directly through official host settings.
4. **Disabling the plugin**: Use the package's main switch and restart the same Profile rather than disabling only its internal component.

## Upgrading & Legacy Considerations

If you set `modelSource` to `conversation` or `settings`, change it to `native` before upgrading. Keep `all` if you use all registered providers.
For startup issues, see the [FAQ](docs/FAQ.en.md).

## Testing & Validation

See [Testing](TESTING.md) for the checks covering collaboration, settings and installation packages.

## License & Notices

[Contributing](CONTRIBUTING.md) · [Testing](TESTING.md) · [Changelog](CHANGELOG.md).

Derived from [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), licensed under the [MIT License](LICENSE), with original copyrights and NOTICE preserved. See [UPSTREAM.md](UPSTREAM.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream source notices.
