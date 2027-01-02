# Installation and upgrades

Version `0.5.5` supports DeepSeek Harness `0.3.0-rc.1` through `0.3.0-rc.5`, `0.4.0-alpha.1` through `0.4.0-alpha.3`, `0.4.0-rc.1` through `0.4.0-rc.2`, and `0.4.1-alpha.1` through `0.4.1-alpha.2`. Use `0.4.3` on `0.2.2-rc.5` or `0.4.2` on `0.2.2-rc.2` through `rc.4`.

## Install

[Download the 0.5.5 archive](https://github.com/Sieuno/dsh-native-collab/releases/download/v0.5.5/sieuno-dsh-native-collab-0.5.5.tgz) for Windows, macOS or Linux. Leave it packed. Replace the sample path with the download location and `web` with your Profile name.

```sh
dsh plugin --profile web add /path/to/sieuno-dsh-native-collab-0.5.5.tgz
```

Once available on npm, you can also install by version:

```sh
dsh plugin --profile web add @sieuno/dsh-native-collab@0.5.5
```

If you previously set `modelSource` to `conversation` or `settings`, change it to `native`. Fully quit and restart the same Profile after installation.

## Get started

- Open the plugin under **Plugins → Installed** to choose a model source, adjust the automatic message limit or disable the wait tool. Settings save automatically.
- To keep an agent from delegating new work, click **Subagents** in the conversation header and enable **Block new subagents**. The setting survives restarts.
- Set the default child model, concurrency and depth in DSH’s own subagent settings.

See the [FAQ](FAQ.en.md) for more examples.
