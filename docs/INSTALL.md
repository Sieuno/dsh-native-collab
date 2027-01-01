# 安装与升级

插件 `0.5.5` 适用于 DeepSeek Harness `0.3.0-rc.1` 至 `0.3.0-rc.5`、`0.4.0-alpha.1` 至 `0.4.0-alpha.3`、`0.4.0-rc.1` 至 `0.4.0-rc.2` 以及 `0.4.1-alpha.1` 至 `0.4.1-alpha.2`。使用 `0.2.2-rc.5` 请安装 `0.4.3`，使用 `0.2.2-rc.2` 至 `rc.4` 请安装 `0.4.2`。

## 安装插件

[下载 0.5.5 安装包](https://github.com/Sieuno/dsh-native-collab/releases/download/v0.5.5/sieuno-dsh-native-collab-0.5.5.tgz)。Windows、macOS 和 Linux 使用同一个 TGZ，无需解压。将下面的路径换成下载位置，`web` 换成你使用的 Profile 名称。

```sh
dsh plugin --profile web add /path/to/sieuno-dsh-native-collab-0.5.5.tgz
```

也可以在 npm 同步后安装指定版本：

```sh
dsh plugin --profile web add @sieuno/dsh-native-collab@0.5.5
```

从旧版升级时，如果手动配置了 `modelSource: conversation` 或 `modelSource: settings`，请改为 `modelSource: native`。安装完成后，完全退出并重启同一 Profile。

## 开始使用

- 在「插件 → 已安装」打开本插件，选择子代理模型来源、调整自动唤醒消息上限或禁用等待工具。设置会自动保存。
- 只想让当前 Agent 自己完成任务？点击会话顶栏的「子代理」，开启「禁止新建子代理」。重启后仍然生效。
- 要更改默认子模型、并发数或递归深度，请打开 DSH 自带的子代理设置。

更多用法见[常见问题](FAQ.md)。
