# V1.1 完整版自动化测试报告

测试执行方式：在工程根目录逐个运行 `node tests/<name>.test.js`。

测试脚本：

- cloud.test.js
- engine-lifecycle.test.js
- experience-compat.test.js
- game.test.js
- layout.test.js
- level-shop-telemetry.test.js
- progression.test.js
- restart-regression.test.js
- result-integration.test.js
- result.test.js
- special-combo.test.js
- storage.test.js
- telemetry-clear.test.js

结果：所有脚本通过。覆盖云函数模拟、游戏引擎、45 关推进、星级、连击倍率、特殊目标、道具库存与公平榜隔离、成长幂等、数据删除、每日 UTC+8、旧版本存档兼容及多屏幕 Canvas 布局。

注意：自动化测试不等于微信开发者工具编译、模拟器交互、Mac 真机或微信体验版验收。本报告不声称这些平台测试已经完成。
