# 基准版本记录

> 状态（2026-12-27）：基准已封存，现行版本为 V2.0 迭代版（见 README）；备案过不发旧版，迭代版提审通过再上线。

- 基准包：`sekuai-xunyi-v1.1-full_9.zip`（YOLO 于 2026-12-27 提供，定为基准版本）
- 包内文件日期：2026-11-11 为主，压缩包目录日期 2026-11-16
- 状态（YOLO 2026-12-27 告知）：微信代码审核已通过，只差最后一步备案审核；备案通过前先不上线，先迭代版本
- 形态：原生微信小游戏（Canvas，无 DOM），经典 / 闯关（45 关）/ 每日 + 极速、记忆、规则突变、形状寻异等特殊玩法，云开发排行榜（colorService 云函数）
- 配置现状：`config.js` 已填真实云环境 ID，`project.config.json` 已填真实 AppID；`monetizationEnabled: false`、`adUnitId: ''`，广告未接通
- 入库排除：`project.private.config.json`、`.DS_Store`、`__MACOSX/` 不入库（见 `.gitignore`）
- 密钥扫描：未发现 AppSecret / 私钥 / API Key 实际值；文档中仅有「不要放入 AppSecret」类提醒文字

## 基准验证（2026-12-27，Apollo 本地实测）

- `node --test tests/*.test.js`：44 项中 43 通过、1 失败
- 失败项 `tests/cloud-client-config.test.js`：断言默认 `cloudEnvId` 为空，但基准包已填真实云环境 ID，属配置已切换、测试未同步，不是玩法代码故障；迭代时先修这条测试口径
- 未验证：微信开发者工具重新编译、真机预览、云函数部署状态、备案后台状态（均需 YOLO 侧确认）
