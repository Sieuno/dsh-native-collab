# 第三方声明

## DeepSeek Harness、Cordis 与 Schemastery

本项目源自 DeepSeek Harness 的社区派生项目，保留 MIT 许可和既有 DeepSeek 版权。联合安装包包含两份从官方 MIT 发布物改编的组件，分别位于包内的 `node_modules/@sieuno/dsh-subagent-model-preview` 和 `node_modules/@sieuno/dsh-client-ui-model-selection-preview`。它们来源于 `@deepseek-ai/dsh-subagent@0.2.2-rc.5` 和 `@deepseek-ai/dsh-client-ui-model-selection@0.2.2-rc.5`，各目录均保留上游 `LICENSE` 和版权声明。

其余官方工具、Cordis 和 DSH 核心依赖仍由宿主提供；不将整个宿主运行时复制到安装包。历史来源与文件头可从 Git 历史查阅。

## 开发依赖

TypeScript 用于构建，yaml 用于开发期读取配置与测试；它们不作为本插件运行依赖发货，其许可和版权以对应安装包为准。
