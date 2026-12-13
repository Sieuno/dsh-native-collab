# Frequently Asked Questions (FAQ)

## How are settings saved?

Go to **Plugins → Installed** and open this plugin's detail page to access the settings form (featuring "Subagent model source", "Automatic wake message limit", and "Disable the agent wait tool").

Selections and switches save immediately; the message limit saves after you pause typing a valid number. Once saved, changes apply to subsequent tool calls.

> [!NOTE]
> Enabling or disabling the entire plugin still requires a full restart of the DSH instance for that Profile.

## What does the "Block new subagents" toggle in a conversation do? Does it affect existing subagents?

When you want an agent in a specific conversation to handle work directly instead of spawning new child tasks—without changing global settings—click the **Subagents** button in the conversation header (or empty conversation view) and enable **Block new subagents**.

- **Scope**: Applies only to that conversation and its descendant subagents. Ordinary conversation forks start a separate tree and are not affected.
- **Existing subagents keep working**: You can still message and continue existing subagents; only creating new ones (`subagent`, `subagent_fork`, etc.) is blocked.
- **Saved per conversation**: The restriction survives DSH restarts and is not written as a conversation message. The header shows “New allowed,” “New blocked,” or “Blocked by parent.” Remove an inherited restriction in the conversation that set it. If a previous version already lost an in-memory setting, turn it on again once.

## Why is there an option to "Disable the agent wait tool"?

DSH's native `wait_agent` tool is often used by agents to poll or block on subagent tasks, consuming dialogue turns and wasting context tokens.

In practice, DSH already provides built-in automatic task completion notifications: the parent agent concludes its current turn after dispatching subagent tasks, and official notifications wake it automatically when subagents finish.

Enabling "Disable the agent wait tool" hides `wait_agent` from the agent and guides it via system prompts to end its turn naturally after delegating tasks. This prevents busy-waiting and reduces token usage (disabled by default; enable as needed).

## What is the difference between model sources `native` and `all`?

`native` (the default) follows live official session authorization. If official child-model authorization is disabled, an explicit parent-model route is still allowed; an unspecified model follows the official default. `all` allows explicit routes through every registered provider, while the official adapter still validates each route. Both modes affect only newly created subagents; ordinary conversation forks keep the official inheritance rules.

## How do I manually change the model in a child session?

In a local continuable child session, use the original model picker in the composer or enter `/model`. This is handled by the official host and changes only that child session, not its parent or global defaults. A model step already prepared is not interrupted; the new selection applies to the next step. One-shot and external child sessions do not get this entry.

## Will reaching the automatic message allowance terminate the Agent?

**No, agents are not terminated.**

When the allowance is exhausted, only that specific automated message is rejected—the agent keeps running. This limit exists to prevent autonomous multi-agent loops from running indefinitely:
- Any human message or reply to a question immediately **resets the allowance** for the entire collaboration tree.
- Subagents reporting task results to their direct parent (with `task_result: true`) **do not consume allowance**.
- Official native task completion notifications are exempt from this limit.
- Failed message sends automatically refund reserved allowance.

## Can a child Agent wake its parent?

Yes. An "online parent" means its Agent instance remains loaded by the host, including while idle:

- **Idle or between turns**: An automatic completion notice can wake the parent and start a turn. A working parent receives it at a step boundary.
- **Released instance**: Automatic completion notices do not cold-restore a parent just to report results. In nested delegation, an intermediate child may finish and be released while its descendants continue working.
- **Explicit `send_message`**: While the collaboration root (Lead) remains loaded, official messaging can cold-restore a released parent conversation if it is a continuable member of the same tree. This differs from automatic completion reporting.

Ending a turn to wait for results is normal; the parent does not need to keep generating or polling to remain wakeable.

## What should I do if DSH fails to start after upgrading or uninstalling?

If DSH crashes on startup after an upgrade or removal, stale startup patches from the old version may still be present. Follow these steps to resolve:
1. **Fully stop DSH** and back up your Profile configuration folder.
2. Open `cordis.patch.yml` (and any launcher-generated `*.patch.json` files) in that Profile directory.
3. Search for references to `@sieuno/dsh-native-collab` or retired subpaths (e.g. `/subagent`, `/agent-team`).
4. **Remove only the stale entries related to this plugin**, leaving other plugins and base configurations intact (do not delete or empty the entire file).
5. Save and restart DSH, then check whether official collaboration services recover. If startup still fails, keep the specific error and investigate other configuration or dependency issues.
