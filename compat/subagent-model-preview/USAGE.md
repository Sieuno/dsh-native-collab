# 子会话模型选择预览（仅 DSH 0.2.2-rc.5）

这里保留独立开发与诊断流程。从 `0.4.3` 起，此处生成的两个运行组件和 Loader 补丁由正式联合 TGZ 内嵌，用户不需另装预览包。覆写复用官方发布的模型选择器和 `/model`，只为本地可续跑子会话增加相同入口；一次性和外部子会话保持原样。选择只影响当前子会话，不更新父会话或全局默认值，也不打断已经准备好的模型步骤。

打开且可见的合格子会话输入区每 10 秒读取一次 Host 已确认的模型；窗口重新获得焦点或恢复可见时也会读取。其他窗口的更新是轮询同步，不是实时推送；隐藏或卸载的输入区不轮询。和主插件一起使用时，原生管理器也会对 Workflow 等直接新建入口执行会话的子代理新建限制，不影响复用。

## 生成及回退

1. 准备从 npm 解包的 `@deepseek-ai/dsh-subagent@0.2.2-rc.5` 和 `@deepseek-ai/dsh-client-ui-model-selection@0.2.2-rc.5`。传入各自含 `package.json` 的目录；不要使用 Desktop `app.asar` 内的构建产物。脚本校验确切版本和入口文件的 SHA-256，输出目录必须不存在。
2. 在仓库根目录执行：

   ```sh
   node compat/subagent-model-preview/build.mjs <official-subagent-dir> <official-model-selector-dir> <new-isolated-profile-dir>
   ```

3. 在生成目录创建 `cordis.yml`（内容为 `[]`），以及一个私有 Profile 的 `package.json`。将以下 `dsh.profile.bundles` 按顺序列入：`@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`@sieuno/dsh-subagent-model-preview-bundle`。若独立 Profile 同时加载本仓库的主插件，请把 `@sieuno/dsh-native-collab` 排在最后一项之前。用 **0.2.2-rc.5** 启动这份独立 Profile。Loader 覆写只关闭两条官方加载项，不覆盖官方包文件；原生 Session Controller 保持启用。
4. 回退时从 `dsh.profile.bundles` 移除最后一项再重启该 Profile，Loader 即恢复官方加载项。已写入的 `model/selection` 是原生会话事件，回退不会擦除；原生子会话在取消覆写后重新隐藏选择入口。

## 独立验证

按[仓库测试说明](../../TESTING.md)准备精确 SDK。设置 `DSH_NATIVE_SDK=.github/sdk/native-rc5`；将 `DSH_MODEL_PREVIEW_CLIENT_ORIGINAL` 指向解包的官方 `lib/client.js`（或设置 `DSH_MODEL_PREVIEW_TEST_NPM=1` 让测试读取官方 npm 包）。执行：

```sh
node --import ./scripts/native-sdk-hook.mjs --test tests/subagent-model-preview-client.test.mjs tests/subagent-model-preview-host.test.mjs
```

客户端测试执行官方懒加载工厂与测试夹具，不是浏览器点击测试。Host 测试使用真实 rc.5 SDK 和确定性模型夹具，覆盖运行中切换、冷会话持久化与重启续跑。rc.2–rc.4 的两份官方入口文件与 rc.5 字节相同，可复用静态与独立测试证据；预览仍明确拒绝在这些版本加载，尚未验证其完整 Profile 和 Host 行为。
