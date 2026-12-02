# 大肥鱼内分泌 · Cortico World 移植版

本扩展由末地凋零移植。它基于 shiliman 的 DeepSeek Harness 插件 `dsh-fatfish-endocrine` 0.8.0（提交 `98b1833`）。原作者和贡献者保有上游版权，原插件采用 MIT 许可。[移植作者](https://github.com/mddl314) · [原仓库](https://github.com/shiliman/dsh-fatfish-endocrine) · [移植基准](https://github.com/shiliman/dsh-fatfish-endocrine/tree/98b1833ff93b085af529952dd5884348bfcf38b8)

## 安装

需要支持 World API 6 的 Cortico。打开「World 扩展 → 扩展市场」，搜索 `cortico-world-fatfish-endocrine`，也可以在手动安装里填入同一包名。安装后重启 Cortico，再打开「大肥鱼内分泌」World。

## 使用

面板显示 14 种激素及多巴胺、28 天月经周期、17 种模拟疾病、虚构处理措施和心情状态。激素条目可展开说明和 24 小时趋势。数值和处理效果用于虚构角色模拟。

模拟状态保存在当前 World 实例，重启会回到初始状态。昼夜节律使用部署时区。「将身体状态用于对话语气」默认关闭。开启后，Cortico 在重建上下文时取用当时的状态。

同一实例还提供 `fatfish_endocrine` 工具。上游的 DSH 专用疾病接管和 Cordis 情绪服务适配需要 DSH 宿主。此 World 的心情和精神状态可以从面板或工具设置。

## 开发与许可

运行 `npm test` 验证模拟和 World 接口。上游模拟引擎、疾病数据和图标的版权及许可见 [LICENSE](LICENSE)。
