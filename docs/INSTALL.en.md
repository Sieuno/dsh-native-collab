# Installation and Upgrade Guide

### Requirements
- **DeepSeek Harness**: `0.2.2-rc.5` only
- **Node.js**: `≥ 24.9.0`
- **Older hosts**: For `rc.2` through `rc.4`, use [GitHub release `0.4.2`](https://github.com/Sieuno/dsh-native-collab/releases/tag/v0.4.2) or pin `@sieuno/dsh-native-collab@0.4.2` on npm. For earlier hosts, see the `0.3.5` compatibility notes.

---

### Installation Steps

#### 1. Install the Plugin
- **Install the TGZ downloaded from GitHub Releases**:
  ```sh
  dsh plugin --profile <profile-name> add /path/to/sieuno-dsh-native-collab-0.4.3.tgz
  ```
- **After the version is available on npm, you can also pin it by name**:
  ```sh
  dsh plugin --profile <profile-name> add @sieuno/dsh-native-collab@0.4.3
  ```

The one TGZ includes both the creation switch and child-session model selection. No separate preview package is needed.

#### 2. Restart DSH
After installing, enabling, or disabling the plugin, **fully close and restart the DSH instance for that Profile**. Refreshing the browser page does not reload background plugin services.

To disable the plugin, turn off the package's master switch and restart the Profile, rather than disabling individual internal components.

#### 3. Configuration & Usage
After restarting, open this plugin's detail page under Plugins → Installed. The form contains "Subagent model source", "Automatic wake message limit", and "Disable the agent wait tool". Model source defaults to "Official default policy". Changes are saved automatically and apply to subsequent tool calls. The **Subagents** button in the conversation header shows the creation status. Click it to change the current conversation’s restriction; it survives DSH restarts.

In a local continuable child session, use the original model picker in the composer or enter `/model`. One-shot and external child sessions do not get this entry.

> [!NOTE]
> Subagent maximum depth, concurrency limits, Team mode, and task boards are managed directly via official native controls.

---

## Upgrading from Older Versions (0.3.5 and earlier)

Older versions of this plugin replaced official collaboration services entirely, whereas the new version is rebuilt as a **lightweight native extension on top of official services**. To ensure a smooth transition, follow these recommendations:

1. **Backup**: Back up your Profile configuration and important session data before upgrading.
2. **Try in a Fresh Profile First**: We recommend testing new sessions in a separate or fresh Profile.
3. **Upgrade Steps for Existing Profiles**:
   - First, **disable the old plugin** in your Profile, then **fully restart DSH**;
   - Confirm that official native subagents and collaboration features work properly;
   - Install the new version (or local .tgz package) and restart DSH once more.
4. **Historical Session Data**:
   - Historical custom team records created by the old version's identity-conversion mechanism cannot be automatically migrated to the native subagent tree. We recommend starting new sessions for multi-agent workflows.
   - Retired custom exports (such as `/subagent`, `/agent-team`, and `/tool-*`) are no longer provided.
   - If DSH fails to start after upgrading or uninstalling, refer to the [FAQ](FAQ.en.md) to clean up leftover plugin startup overrides.
