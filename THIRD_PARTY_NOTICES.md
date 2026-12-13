# 第三方声明

## DeepSeek Harness、Cordis 与 Schemastery

本项目是 DeepSeek Harness 的社区扩展，保留 MIT 许可和既有 DeepSeek 版权。发布包不复制或改编 DSH Host、Client 或其官方组件；这些运行时及协作服务由宿主提供。

子会话手动选模和子代理最大并发、深度设置均由官方宿主提供。插件通过宿主扩展点做实例级准入控制，不覆盖官方工具、并发或深度配置。其他官方工具、Cordis 和 DSH 核心依赖同样由宿主提供。历史来源与文件头可从 Git 历史查阅。

## 开发依赖

TypeScript 用于构建，yaml 用于开发期读取配置与测试；它们不作为本插件运行依赖发货，其许可和版权以对应安装包为准。
