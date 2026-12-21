# 参与 IdeaC

欢迎通过 Issue 提交建议或复现步骤。请使用自己构造的样例，说明平台、预期行为与实际结果。安全问题请参阅 [SECURITY.md](SECURITY.md)。

1. 从主分支创建功能分支。审阅本地检查脚本后，可以运行 `git config core.hooksPath .githooks` 启用提交前检查。每个改动尽量解决一个问题。
2. 用本地测试数据复现问题。单元测试不应依赖付费服务或真实账户。
3. 提交前运行 `pnpm check`、`pnpm test`、`pnpm build` 和 `pnpm check:secrets`。
4. 在拉取请求中说明用户可见的变化、验证步骤和仍未覆盖的平台。界面改动请附使用虚构内容的截图。

项目使用 [Apache-2.0](LICENSE)。请确认提交的代码、图像和其他资源允许以相应条件分发，并保留第三方许可声明。
