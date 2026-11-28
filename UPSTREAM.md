# 上游来源

本项目是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 官方协作插件的非官方扩展，`0.4.3` 仅适配 [dsh-v0.2.2-rc.5](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.2.2-rc.5)。

插件调用宿主安装的原生工具。联合安装包只内嵌两份经最小改编的 MIT 组件：官方 `@deepseek-ai/dsh-subagent@0.2.2-rc.5` 与 `@deepseek-ai/dsh-client-ui-model-selection@0.2.2-rc.5`。打包验证上游 npm 归档的完整性及两个入口文件指纹，保留各自许可证。其他 DSH/Cordis 核心由宿主提供。详见 [第三方声明](THIRD_PARTY_NOTICES.md)。
