# IdeaC

**记下想法，找出关联，把下一步变成待办。**

A local-first workspace for ideas, project tracking and source-linked AI research.
[English quick start](#english-quick-start) · [贡献指南](CONTRIBUTING.md) · [安全说明](SECURITY.md)

想做一款读书工具？先记下「看完一章后，帮我找回相关的旧笔记」，再给它加上「阅读」和「工具」标签。你可以在列表里跟进进度，在星图里看关联，也可以在配置研究服务后比较公开实现，把值得尝试的做法记成新想法。

| 使用场景 | 能力 | 运行条件 |
| --- | --- | --- |
| 记录与整理 | 独立标题与正文、标签、图片、自动保存、导出 | 本地浏览器 |
| 探索与跟进 | 极简列表、3D 星图、状态标记、待办与进展 | 本地浏览器 |
| 对话与分析 | 按问题选择读取项目、查找相关想法等工具 | 配置模型服务，具体工具取决于后端 |
| 公开研究 | 检索 GitHub 和公开网页，对照来源分析，收藏与跟进 | 配置云端函数、搜索服务和研究任务 |
| 跨端使用 | 账号同步、每日简报、市场跟踪、设备提醒 | 自建 Supabase、定时任务和设备权限 |

## 本地启动

准备 Node.js 22.13+ 和 pnpm 11。首次安装需要下载依赖。

```sh
git clone https://github.com/Radon-18/IdeaC.git
cd IdeaC
pnpm install --frozen-lockfile
pnpm dev
```

打开 [127.0.0.1:5173](http://127.0.0.1:5173)。不用注册或填写密钥就可以记录想法。本地数据留在当前浏览器的站点存储中，切换设备、清理站点数据或更换域名前请导出备份。

## 接入自己的服务

**仅本机使用 AI**　复制 `.env.server.example` 为 `.env.server.local`，填写自己的模型配置。停止开发服务器后运行 `pnpm start`。本机 API 仅监听回环地址。请勿将该开发服务直接暴露到互联网。

**云端同步与 Agent**　请使用独立的 Supabase 项目。将 `.env.example` 复制为 `.env.local`，只填写客户端公开配置。服务端凭据放入 Edge Functions Secrets。浏览器变量和移动端资源对使用者可见。

- 查看 `supabase/migrations/` 中的数据库结构与访问策略。先在空的测试项目检查迁移和用户隔离。`migration-drafts/` 是可选功能草案，需单独审阅。
- `supabase/functions/` 包含 API、简报、研究任务和 Worker。按需配置认证、允许的来源和用量上限。每个 Worker 使用独立的调度密钥。`supabase/schedule.sql` 只涵盖基础 Worker。
- 私人模型由 `PRIVATE_AI_OWNER_ID` 匹配已认证的用户 UUID。其他用户的模型和搜索配置独立。先验证限制与配额，再开放注册。
- 只有在接受服务商的数据处理方式和费用后才开启 AI 或联网研究。模型可能收到笔记上下文，搜索服务会收到关键词。请核对原始来源、项目维护状况及许可证。

## 构建与验证

```sh
pnpm check
pnpm test
pnpm build
pnpm check:secrets
```

| 平台 | 使用方式 |
| --- | --- |
| Web / PWA | 将 `dist/` 部署到自己的 HTTPS 站点，配置单页路由与认证回调 |
| Android | 使用 JDK 21 与 Android SDK，执行 `pnpm android:sync` 和 `pnpm check:mobile`，再用 Android Studio 打开 `android/` |
| iOS / iPadOS | 在 macOS 执行 `pnpm ios:sync`，使用 Xcode 打开 `ios/App/App.xcodeproj` 并配置自己的签名 |

Android 后台简报读取构建环境的 `VITE_SUPABASE_URL`，请为前端和 Gradle 导出相同的 HTTPS 源。未配置时后台请求会停止。系统省电策略和权限会影响提醒送达。分发移动端前请使用自己的包标识和证书。

## English quick start

Use Node.js 22.13+ and pnpm 11. Run `pnpm install --frozen-lockfile` and `pnpm dev`. The default build keeps notes in the browser. Back up your notes before clearing site data. To enable local AI, copy `.env.server.example` to `.env.server.local`, configure a provider and run `pnpm start`. Cloud sync, research jobs and notifications require your own backend. Keep all service credentials out of client builds.

## License

[Apache License 2.0](LICENSE) · Dependencies retain their respective licenses.
