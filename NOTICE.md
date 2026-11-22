# NOTICE

PickPlayer 的部分格式知识与测试样本来自以下开源项目，遵循其许可证：

## NekoC (MIT License)
- 仓库：https://github.com/NekoX-Lab/NekoC
- 用途：.bcmkn / .bcm 格式结构、积木映射事实、扩展注入方式参考
- 我们只借鉴格式知识与架构思路，未复制其 Rust 实现；如后续引入其代码/数据，将在对应文件标注并保留 MIT 声明。

## TurboWarp / Bilup
- 用途：仅借鉴「积木→IR→JS 代码生成 + 解释器兜底」的架构思路，未复制代码（MPL-2.0，文件级传染）。

## HateNeko
- 仓库：https://github.com/SquCircle/HateNeko
- 状态：**未声明开源许可证**。仅阅读其文档中的语义结论用于验证，不复制代码与数据文件（包括 block_catalog.json）。

测试样本 `reference/NekoC/samples/我的作品-原生.bcmkn` 来自 NekoC 仓库，随其 MIT 许可使用，仅用于本地验证，不随 PickPlayer 分发。
