# Native Collaboration Extensions

This plugin provides a native subagent model-authorization policy, a shared automatic message allowance, optional wait-tool control, per-session creation limits, and improved delegation prompts.

### Configuration & Applying Changes
Changes save automatically and apply to subsequent calls. The message limit saves only after a valid number is entered.

### Subagent Model Source

- **Official native policy (`native`, default)**: Follow live official session authorization. If official child-model authorization is disabled, explicit parent-model routes are allowed; an unspecified model follows the official default.
- **All registered model providers (`all`)**: Allow every registered provider; the official adapter still validates each route.

Applies only to new subagents. Forked sessions retain their existing model inheritance rules.

### Automatic Wake Message Limit

- Default limit is **32 messages**, shared across all agents in the collaboration tree to prevent infinite loops during autonomous execution.
- Only successfully accepted standard model messages count against this limit (failed sends are automatically refunded, and official task completion notices are exempt).
- The limit resets immediately whenever a user inputs a message or answers a question; restarting the instance also resets the counter.
- When the limit is reached, only that specific message send is rejected without stopping or canceling the agent. Completed-task reports to the direct parent do not consume the allowance.

### Disable Agent Wait Tool (wait_agent)

Off by default. When enabled, agents cannot call `wait_agent` to block the current turn while waiting for subagents. Instead, the parent agent concludes its turn naturally after delegating tasks, and the official completion notice automatically wakes it when subagents finish (any waits already in progress finish normally). This prevents unnecessary polling and saves token context.

### Block New Subagents (Per-Session)

The **Subagents** button shows whether new subagents are allowed and whether a block is inherited. Click it to set the restriction for the current conversation. The setting survives DSH restarts and applies only to that conversation and its subagent descendants. Existing subagent use and ordinary conversation forks are unaffected.

### Other Settings
Subagent recursion depth and concurrency limits should be configured directly in official Subagent settings. Session-level Team mode and the task board are accessed directly via the official conversation interface.
