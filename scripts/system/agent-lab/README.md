# S1.8 创作 Agent 单步决策实验

**S3 建议先直接适配一家供应商。** 本轮只有一种决策协议。直接适配通过全部相同场景，无需增加运行包。SDK 负责组装请求与解析响应，仍需应用负责权限、预算、修订与任务恢复。未来多供应商确有重复代码时再复测 SDK。两种实验均留在此目录，网站和正式任务进程没有加载它们。

## 版本与边界

- Node 24.24.0 已验证 [ai@7.1.20](https://github.com/vercel/ai/releases/tag/ai%407.1.20)、[@ai-sdk/openai@4.0.143](https://www.npmjs.com/package/%40ai-sdk/openai/v/4.0.143) 与 Zod 4.6.7。前两者安装包的 LICENSE 与 npm 均标注 Apache-2.0，Zod 为 MIT。
- 实验独立锁文件有 34 条运行依赖记录，按包名和版本去重后为 33 个，另有 3 条开发依赖。主站依赖无变更。此前用 Node 23.11.0 和 ai 6.0.168 跑过同组样例，本次以 SDK 7 结果为准。
- 两条路径都使用同一批虚构的 Chat Completions JSON 响应。拦截点在请求序列化后，SDK 路径实际调用 generateText 与 OpenAI Chat 适配器。没有远端模型、真实用户、照片、扣费或出图。测试进程拒绝全局 fetch、TCP、UDP、DNS lookup 并检查计数。SDK 关闭遥测与自动重试。
- 这是单步执行边界测试。替身按指定案例返回，不衡量模型的创意或意图识别能力。额度为模拟调用次数。进程恢复使用独占文件登记尝试，S3 仍须落实数据库并发与账本结算。

## A1.7 结果

| 验证 | 实测 |
|---|---|
| 安装包核验 | 使用官方 npm 获取锁定版本，再以 npm 离线模式重装。核对版本号、来源与许可证，并用旧版 6.0.168 验证版本不符会阻止测试 |
| 20 组相同输入 | 双方提示内容、所声明工具、派发参数与结果一致。无输入先要照片，有角色直接做分镜，第 3 格只派发一次重绘，改字仅派发排字 |
| 异常与预算 | 非法参数、多工具、越权、过期修订、执行前修订变化、预算不足均未派发工具。请求前已发现越权或修订过期时，决策请求也为零 |
| 503 与结果未知 | 两路各只请求 1 次，工具执行 0 次。分别在决策和绘图替身受理后退出子进程，每次连续重启两次，均保留原尝试并转查证，无额外请求 |
| 回归 | 47 项通过，含每路 23 项与 1 项一致性检查。未安装依赖时直接路径单独通过 23 项 |
| 网站兼容 | 在 cd8873a 临时副本向独立 worker 加载探针。主站类型检查、Next 15.5.31 系统构建、14 页及模拟业务冒烟、静态导出通过。导出文本与前端静态文件未发现实验标识 |

## 复跑

在已安装网站依赖的 web 目录以 Node 24 执行。安装步骤使用官方 npm，缓存齐全时可加 `--offline`。测试不需要模型密钥。网站兼容测试需要基线 Git 对象及空闲的本机端口 32261。

```sh
(
  set -eu
  site="$PWD"
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  cp -R scripts/system/agent-lab "$work/lab"
  cd "$work/lab"
  npm run test:direct
  npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
  npm run typecheck
  npm test
  npm run test:site -- "$site"
)
```

兼容测试从 Git 归档构造单独站点，复用已装依赖的副本，使用新 PGlite 库并在结束时清理。只跑直接路径可在 web 目录执行 `npm --prefix scripts/system/agent-lab run test:direct`。
