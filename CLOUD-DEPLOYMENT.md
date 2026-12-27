# 色块寻异｜云函数排行榜部署与联调

本项目已包含可部署的 `cloudfunctions/colorService` 云函数及客户端调用层。**当前交付包默认不启用云端**：`config.js` 的 `cloudEnvId` 为空。没有用户真实云环境 ID 和实际部署操作，不能声称排行榜已经在线。

## 架构

- 客户端：`js/board.js` 通过 `wx.cloud.callFunction` 调用 `colorService`。
- 开局：`session` 由服务端生成会话 token、每日种子和 UTC+8 日期。
- 提交：玩家主动确认昵称后调用 `submit`；服务端从 `getWXContext()` 取 OPENID/APPID，客户端不能指定身份。
- 查询：`leaderboard` 返回经典、闯关、每日三种共享榜单，每页 5 条，最多展示前 20 条，并返回本人最佳成绩/名次。
- 辅助与删除：续关会将会话标记为辅助；删除个人记录会提升删除代次，使旧会话失效。
- 离线：环境未配置时只显示本机历史；环境已配置但请求失败时显示错误和重试，不伪装成共享榜。

## 部署步骤

1. 使用自己的正式小游戏 AppID 导入项目。不要将 AppSecret、用户身份或服务端密钥写入客户端。
2. 在微信开发者工具开通/关联云开发环境，记录环境 ID。
3. 在该环境创建集合 `xy_users`、`xy_sessions`、`xy_best`。三个集合均设置为客户端不可读、不可写；规则内容见 `database.rules.json`。
4. 按项目根目录 `README.md` 的“索引”表创建 `xy_best` 的 `board_score_time`、`owner_lookup` 索引，以及 `xy_sessions` 的 `owner_lookup`、`expiry_cleanup` 索引。
5. 在开发者工具中右键 `cloudfunctions/colorService`，选择“上传并部署：云端安装依赖”。云函数名必须为 `colorService`。确认 `wx-server-sdk` 安装成功，函数使用当前关联环境。
6. 将 `config.js` 的 `cloudEnvId` 设置为真实环境 ID，保持 `cloudFunctionName: 'colorService'`。不要猜测或填写示例 ID。
7. 重新编译并真机测试：开局创建云端场次、提交昵称、第二个微信账号查询、个人最佳去重、分页、每日榜日期、网络异常重试、删除个人记录。

## 配置示例

```js
module.exports = {
  cloudEnvId: '替换为控制台中的真实环境ID',
  cloudFunctionName: 'colorService',
  monetizationEnabled: false,
  adUnitId: '',
  devSimulatedContinue: false
};
```

当前工程的 `config.js` 保持 `cloudEnvId: ''`，这是有意的安全默认值，不会自行创建云环境或产生云调用费用。用户提供真实环境 ID 后，才能生成已绑定环境的版本。

## 边界

- 本地 Node mock 测试不等于真实云函数部署、真实数据库事务、索引性能或微信双账号验收。
- 客户端成绩仍有被自动化模拟的可能；当前服务端合理性校验不是完整反作弊系统。
- 昵称公开展示前仍需内容治理、举报与违规处理机制。
- 云函数、数据库调用可能产生费用；部署前需查看账号套餐、配额和计费，并设置告警。
- 广告商业化能力保留，但提审默认关闭；排行榜接入不改变广告开关。

## 环境变量（部署必须配置，勿写入仓库）

在云开发控制台 → 云函数 colorService → 配置 → 环境变量中设置：

- `SEED_SALT`：随机长字符串。每日同题种子与经典种子经此盐派生，防离线预计算题目。未设置时回退旧公开算法（仅供本地测试），**正式部署必须设置**；上线后更换会改变当日每日题目，勿中途更换。
- `OWNER_SALT`：随机长字符串。玩家身份哈希加盐。**上线前定死**：更换会重置全部玩家身份映射（排行榜、删除记录、限速记录全部孤立），上线后不得更换。

## 定时清理过期场次

云函数 `cleanup` action 删除已过期 session（单次最多 500 条、每批 100）。该 action 只接受无用户身份的调用（定时触发器/控制台），客户端调用会被拒绝。

配置：云开发控制台 → 云函数 colorService → 触发器 → 新建定时触发器，建议 Cron `0 0 */6 * * * *`（每 6 小时），触发事件 `{"action":"cleanup"}`。同时在集合 `xy_sessions` 建 `expires` 索引，并设置云开发配额/费用告警（费用上限上线前必须设）。
