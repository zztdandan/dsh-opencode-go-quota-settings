# dsh-opencode-go-quota-settings

在 **设置 → OpenCode GO** 里查看额度、实时模型目录和连接配置，一键把最新模型写进模型选择器，并在同一个页面填写密钥；密钥与
DSH 自己的 `opencode-go` 模型路由**同源**，不需要重复配置。不占用左侧栏。这是
[`@astervolans/dsh-opencode-go-usage`](https://github.com/Astervolans/dsh-opencode-go-usage)
的改造分支（上游又是 [yumusb/dsh-opencode-go-usage](https://github.com/yumusb/dsh-opencode-go-usage) 的 fork）。

## 与上游的差异

| | 上游 1.5.0 | 本分支 |
|---|---|---|
| 入口 | 侧栏底部常驻 widget（`sidebar.footer.action`） | **设置页**（`settings.section`），与 Command Code / Codex 的账户页同级 |
| 展示 | 三条进度条 + 时间条，收起为百分比徽标 | 三张额度卡：剩余百分比、进度条、已用比例、重置倒计时、绝对时间与窗口占比 |
| 密钥来源 | 只能另配 `OPENCODE_GO_API_KEY` | **复用 DSH 模型路由的同一把 key**：`providers.opencode-go.apiKeyEnv` → `llm-pi-ai/opencode-go` 登录凭据 → `OPENCODE_API_KEY` → 兜底 `OPENCODE_GO_API_KEY` |
| 密钥配置 | 只能改 `~/.dsh/.credentials.yaml` | 设置页仅填 API Key，官方接口验证通过才加入列表；手动激活后模型和额度共用所选 Key |
| 额外读取 | 只有额度 | **官方实时模型目录 + 同步到模型选择器**（`/v1/models`：聊天 / 决策 / 嵌入分类、上下文、输出上限、视觉、推理档位、缓存写 TTL 价、上下文阶梯价、各套餐月额度、峰时倍率、ZDR 与地区限制）；**密钥指纹**（不暴露明文）；**诊断快照** |
| 页内配置 | 无 | **连接与刷新**卡片：网关地址、自动刷新间隔、额度缓存 TTL、`x-opencode-session`、显示模型目录/诊断；写入本插件设置，热生效 |
| 侧栏占用 | 有 | **无**，不注册任何侧栏槽位 |
| 更新检查 | 读 npm registry | 已移除（版本通过 npm 与 GitHub 发布） |
| 路由 / 命令 | `/opencode-go/usage`、`/opencode-go` | `/dsh-opencode-go-quota-settings/usage`、`/models`、`/validate-key`、`/opencode-go-quota`（可与上游并存不撞） |
| 会话头修复 | 有（`x-opencode-session`） | 保留，并可在页面里开启/关闭 |

数据来源是官方 OpenCode Go 接口：`GET https://opencode.ai/inference/go/v1/usage` 和
`GET https://opencode.ai/inference/go/v1/models`（旧的 `https://opencode.ai/zen/go` 根地址仍可互通，配置里正好等于旧默认值的地址会自动迁移到新默认值，自定义地址保持原样）。host 端用你的 key 调用，浏览器只访问同源代理，key 不进前端。

![设置 → OpenCode GO](docs/quota-page.png)

## 安装

先移除旧插件（避免设置页出现两份 OpenCode GO）：

```bash
dsh plugin --profile web remove @astervolans/dsh-opencode-go-usage
dsh plugin --profile web add dsh-opencode-go-quota-settings
```

（未使用 npm 时也可从源码安装：`dsh plugin --profile web add github:zztdandan/dsh-opencode-go-quota-settings`。）

0.10.0 起支持 DSH `^0.3.0-rc.4 || 0.4.0-rc.1`，Node `>=24.22.3`，Schemastery `^3.20.1`。DSH 0.4.0-rc.1 可直接从 npm 安装 0.10.0；也可从 GitHub 安装当前源码。旧 DSH 0.2.x 请继续使用 0.8.x，不要用版本豁免绕过门禁。

重启 dsh web，硬刷新浏览器。入口：**设置 → OpenCode GO**；对话里也可用 `/opencode-go-quota`。

## 在 DSH Go（手机 App）里

dsh-go 的 App 端有两条路：插件有宿主 schema 时按字段生成**原生表单**，否则把插件自己的
`settings.section` 页面当成**整页网页岛**显示。本插件和 Command Code / Prime Memory 选同一条路——
**关闭自动生成的表单**（`ctx.settings.configure({ auto: false })`），让 App 直接打开插件自己的设置页：

- **一个页面装下全部**：额度三窗口、模型目录、密钥卡片、连接参数同屏，和网页版看到的一致；
  手机上宽度自适应（560px 以下单列、触摸目标加大）。
- **额度**：滚动 5 小时 / 每周 / 每月剩余百分比、进度条、重置倒计时与绝对时间，手动刷新或按间隔自动刷新。
- **密钥**：只需粘贴 API Key，验证成功后写入主机凭据服务；手动选择后与「设置 → 模型 → OpenCode Go」同源。
- **模型管理**：按名称搜索、按能力筛选（全部 / 已启用 / 免费 / 视觉 / 推理 / 工具），逐个开关后保存，
  写入 `llm-pi-ai` 的 `providers.<route>.models`，模型选择器立即只显示启用的模型；「全部启用（官方目录）」一次启用当前全部聊天模型。
  保存会写入完整档案（`id`、`name`、`contextWindow`、`maxTokens`、`input`、`reasoningEfforts`），新模型不再受本机 pi-ai 目录限制；
  决策与嵌入模型保留在目录中供查阅，但不能当作聊天模型启用。目录变化后页面会提示同步，保存不改变原有启用范围。
- **诊断**：按开关显示排查快照。
- 插件名与简介来自 `locale/{zh,en}.json` 的 `meta.title` / `meta.description`，App 里显示
  「OpenCode GO 额度与模型」而不是包名。

> 为什么不再占用输入框上方的状态条：那一行是 App 里最稀缺的位置，本插件的数据更新频率低，
> 放进设置页就够了。原生表单也一并关掉，避免同一个插件出现两份设置入口。

> 开发过程中踩到的坑（App 两条渲染路径、auto:false、hidden 字段、密钥绑定、
> 模型白名单与刷新事件、本地实例与发布流程）整理在
> [docs/development-pitfalls.md](docs/development-pitfalls.md)。

## 多 API Key：手动切换

在 **设置 → OpenCode GO** 粘贴一把 OpenCode Go API Key，点 **验证并添加**。不用填写名称、用户名或密码。服务端只向官方 `/v1/usage` 发起只读验证，不产生模型推理；只有收到有效额度响应才会保存。验证响应若带账户名称或邮箱，列表和当前账户会显示该名称或邮箱；仅返回额度时则继续用自动编号和短指纹区分。对已入库的 Key 可重新验证以更新名称，不会重复添加。密钥写入 DSH 凭据服务（本地默认 `~/.dsh/.credentials.yaml`），插件设置仅保存显示信息和凭据引用。

验证并添加后，可以在列表项中点 **重命名**，为它设置可选别名。列表和当前账户优先显示别名；把别名留空并保存可恢复默认名称。重命名不会重新验证、替换密钥或切换账户。

点 **使用** 才会更新 `llm-pi-ai` 的 `providers.opencode-go.apiKeyEnv`。额度、模型目录和后续模型请求使用同一把 Key；添加不会自动切换，其他 Key 保持备用，进行中的请求不会被中断。已有凭据不会被覆盖。

## 密钥：与模型设置同源

插件不再要求你为额度单独复制一遍 key。它按 DSH 自己的 `opencode-go` 路由解析顺序读取：

1. `llm-pi-ai` 的 `providers.opencode-go.apiKeyEnv`（没有 `opencode-go` 时也会参考 `providers.opencode`）；
2. `llm-pi-ai` 登录流程写入的凭据记录 `llm-pi-ai/opencode-go`；
3. pi-ai 的原生环境引用 `OPENCODE_API_KEY`；
4. 最后才是本插件的兜底配置 `apiKeyEnv`（默认 `OPENCODE_GO_API_KEY`）。

模型路由显式指定了引用时，该引用缺失不会回退到其他密钥，以免额度与模型使用不同账号。已配置时页面会显示引用和来源，不会索要第二把 key。

> 仍可用文件方式配置（与模型页写入的是同一个凭据域）：
>
> ```yaml
> # ~/.dsh/.credentials.yaml
> version: 1
> refs:
>   OPENCODE_API_KEY: sk-...
> ```

## 模型目录、价格与一键同步

额度卡下方的 **模型目录** 来自官方 `GET /v1/models`，不是本地硬编码：

- 目录分为 `chat`（可在 DSH 聊天选择器启用）、`decision` 与 `embedding`（仅展示）；0.9.0 验证日官方返回 42 项，其中 34 个聊天模型、5 个决策模型、3 个嵌入模型；
- 每项显示 id、上下文/输出上限、视觉/工具/推理能力、全部推理档位及官方默认档位、每 1M token 的基准输入/输出价格、缓存读、缓存写 TTL 价（如 GPT-6 Luna 的 30m/12h）和上下文阶梯价（如超过 272K 后的新价）；
- 显示 Go / Go Plus / Go Teams 各套餐月额度，以及官方标记的零数据留存（ZDR）、会用于训练、地区限制与峰时倍率、协议；
- 搜索框按名称、ID、家族或 canonical id 过滤；
- DSH 的默认模型（`agent-default-model`）会高亮并排在最前；
- “刷新模型”强制重新读取；host 端缓存 5 分钟，密钥或端点变化时自动失效；
- “测试连接”会强制请求一次 `/v1/models`，显示模型数量与往返延迟。

### 模型管理：从实时目录同步到 DSH 0.3 / 0.4

DSH 0.3 和 0.4 的单个 provider 路由只能指定一个 `api` 和一个 `baseURL`，内置 pi-ai 的 `opencode-go` 目录还会混用 Chat Completions、Responses、Messages 与 Gemini。官方 Go 文档说明所有文本模型都可以经网关的其它 API 调用（Console 自动转换），所以本插件保存模型时把受管路由写为：

```yaml
opencode-go:
  api: openai-completions
  baseURL: https://opencode.ai/inference/go/openai/v1
  models:
    - id: deepseek-v4.1-flash
      name: DeepSeek V4.1 Flash 1214
      contextWindow: 1000000
      maxTokens: 384000
      input: [text, image]
      reasoningEfforts: { low: low, high: high, max: max }
```

`models` 始终按实时目录重写：这既补齐新模型档案，也刷新已启用模型的显示名、上下文、输出上限、视觉能力与推理档位。`models` 与 `modelOverrides` 互斥，因此同步时会 `unset modelOverrides`。如果该路由已有自定义 `baseURL` 或别的 `api`，插件会拒绝覆盖并提示先恢复默认；其它 provider 配置、`apiKeyEnv` 与凭据不会被改动。写入通过官方 `settings/mutate` 并带 revision，随后发 `llm/adapters-updated` 刷新选择器。

> `maxTokens` 在 DSH 的显式模型配置里同时会成为未指定输出上限时的请求默认值；因此请保留各模型在官方目录里的真实输出上限，不要手工填一个超过上下文的值。启用新模型后，实际推理仍受网关套餐、地区与隐私设置约束。

## 连接与刷新（页内配置）

![连接与刷新](docs/connection-page.png)

页面底部的 **连接与刷新** 卡片直接编辑本插件的设置，和 **设置 → 插件** 里的配置表单是同一份，写入后热生效：

| 控件 | 对应字段 | 说明 |
|---|---|---|
| 网关地址 | `baseUrl` | 默认 `https://opencode.ai/inference/go`；用量与模型目录共用 |
| 自动刷新 | `refreshMs` | 30 秒 / 1 分钟 / 2 分钟 / 5 分钟 |
| 额度缓存 | `cacheMs` | 0 / 15 / 30 / 60 / 300 秒；只影响额度请求，页面上手动刷新会绕过 |
| 注入 `x-opencode-session` | `injectSessionHeader` | 可运行时开关；关闭后聊天可能被网关拒绝 |
| 显示模型目录 | `showModels` | 关闭后只保留额度、密钥和连接卡片 |
| 显示诊断信息 | `showDiagnostics` | 打开后出现诊断卡片 |

## 诊断

开启 **显示诊断信息** 后，页面会显示：

- 密钥引用、来源、指纹、候选引用列表；
- 模型路由的 `apiKeyEnv`、profile 是否存在、是否已可服务；
- `x-opencode-session` 的注入次数、最近一次 `llm/stream` 的 provider / base / session 是否存在；
- 模型目录的读取时间与延迟。

“复制诊断”输出的是同一份 JSON，**不包含密钥明文**，可直接贴到 issue 里。

> 版本门禁：`engines.dsh: "^0.3.0-rc.4 || 0.4.0-rc.1"`；Node `>=24.22.3`；`@deepseek-ai/schemastery: "^3.20.1"`。0.10.0 已通过 DSH 0.4.0-rc.1 的兼容性门禁验证，未使用版本豁免。

## 配置

| 键 | 默认 | 说明 |
|---|---|---|
| `apiKeyEnv` | `OPENCODE_GO_API_KEY` | **兜底**凭据引用；也是 `apiKey` 密钥的写入目标，仅当模型路由没有 `apiKeyEnv`、没有登录凭据、也没有 `OPENCODE_API_KEY` 时使用 |
| `baseUrl` | `https://opencode.ai/inference/go` | GO 网关地址；额度、模型目录和会话头共用；旧默认值自动迁移，自定义 URL 保留 |
| `cacheMs` | `30000` | host 端额度缓存 TTL；设置页保存密钥或点“刷新”会绕过 |
| `refreshMs` | `60000` | 设置页自动刷新间隔（最小 15 秒） |
| `modelsCacheMs` | `300000` | host 端模型目录缓存 TTL（最小 60 秒） |
| `requestTimeoutMs` | `20000` | 调用 `/v1/usage`、`/v1/models` 的超时（1–120 秒） |
| `injectSessionHeader` | `true` | 为 GO 网关聊天请求注入 `x-opencode-session`；可热开关 |
| `showModels` | `true` | 设置页是否显示模型目录卡片 |
| `showDiagnostics` | `false` | 设置页是否显示诊断卡片 |

## 发布（自动化）

发布由 GitHub Actions 完成，规则是**版本号变了才发**：

```bash
npm version patch --no-git-tag-version
VERSION=$(node -p "require('./package.json').version")
git commit -am "chore: release v$VERSION"
git push origin master
```

`Release` 工作流会检查 npm 上是否已有该版本：没有则 `npm publish --provenance`、打 `v<version>` tag、创建 GitHub Release；已有则跳过（幂等）。细节与各市场的跟随方式见 [docs/releasing.md](docs/releasing.md)。

## 验证边界

- **0.10.0，2026-12-28，运行中的 DSH 0.4.0-rc.1**：manifest 校验通过；`node --test scripts/*.test.mjs` 54/54 通过；`npm pack --dry-run` 生成 `dsh-opencode-go-quota-settings-0.10.0.tgz`。GitHub Release 已发布；npm registry 仍在处理该版本，待索引可见后再验证完整 profile 安装和页面行为。
- **0.9.0，2026-12-27，运行中的 DSH 0.3.0-rc.4（desktop profile）**：
  - 自动化测试 54/54 通过（`node --test scripts/*.test.mjs`；覆盖目录规范化、嵌套价格、DSH 档案生成、过期检测、客户端模型卡片与开关/保存/全启用、密钥验证与多密钥管理）。`node scripts/validate.mjs` 通过；`npm pack` 产物为 `dsh-opencode-go-quota-settings-0.9.0.tgz`。
  - 实装后设置页正常渲染：官方实时目录 42 项 = 34 个聊天模型 + 5 个决策模型 + 3 个嵌入模型；42 项都可见，非聊天项标「非聊天模型」且没有开关。默认模型高亮为 DSH 默认，新的名称、上下文、输出、视觉、推理档位、缓存写 TTL 价、上下文阶梯价、各套餐月额度、ZDR/训练/地区标记均来自实时接口。
  - 点击 **全部启用（官方目录）** 后，`/dsh-opencode-go-quota-settings/models` 返回 `enabled` 34 项、`stale: false`、`missingIds: []`；profile 的 `providers.opencode-go` 已写入 34 个完整聊天模型档案，`api: openai-completions`、`baseURL: https://opencode.ai/inference/go/openai/v1`，无 `modelOverrides`；`apiKeyEnv` 与其他 provider 未变。模型选择器刷新后即时显示 34 个 OpenCode Go 条目，包含 `muse-ember-1.1`、`deepseek-v4.1-flash-fast`、`glm-5.3-fast`、`kimi-k3.1-pro-fast`、`kimi-k3.2-flash`、`subq-savant-1.4`、`subq-savant-1.5` 七个旧内置 pi-ai 无法服务的新条目；DeepSeek 默认显示名已更新为「DeepSeek V4.1 Flash 1214」。
  - 通过更新后的 DSH 路由实际调用一次 `opencode-go/deepseek-v4.1-flash`（允许的子代理列表里该模型可用），返回 `OK`。另直接向当前文档的翻译 Chat Completions 端点发送两次最小推理请求（不是只读探测，会占用极少量套餐额度）：`deepseek-v4.1-flash-fast` 与新的 Responses-only `muse-ember-1.1` 均返回 HTTP 200（后者在 32-token 测试上限内因推理占满为 `finish_reason: length`，但请求成功）。没有把默认模型改到新模型，也没有更改子代理允许列表。
  - 仍属未验证：未逐一对新启用的 34 个模型执行真实聊天（全部按同一 OpenCode Go 网关 Chat Completions 翻译规则保存，另有上述两个新模型直接 HTTP 200 + DSH 路由现有模型成功作为抽样）；未实测所有模型的推理档位、缓存写和阶梯计费在真实长对话中的计费结果；未在手机 App 重新逐项验收 0.9.0 UI。高输出上限（例如 1,048,576）按 DSH 0.3 的显式 `maxTokens` 语义会成为未指定输出上限时的请求默认值。
- 以下为历史版本的验证记录，不能当成 0.9.0 的结论：
- 已在 DSH `0.2.1-rc.2` 的隔离 profile 中用真实 OpenCode Go key 实测（2026-10-31，只调用只读的 `/v1/usage`、`/v1/models`，不产生推理用量）：
  - 安装后启动正常，设置导航出现 **OpenCode GO** 项；
  - `GET /dsh-opencode-go-quota-settings/usage` 返回真实三窗口数据（rolling/weekly/monthly 的 `percent`、`status` 与 `resetsAt`）；
  - `/models` 返回 28 个真实 Go 模型，上下文、输出上限、能力、价格和峰时倍率解析正确；
  - Chromium 实测设置页渲染密钥卡 + 三张额度卡 + 模型目录 + 连接卡片，中英文案均正常，无 console/page error；
  - 密钥同源的四条路径逐一验证：模型 `apiKeyEnv`、`llm-pi-ai/opencode-go` 登录凭据、原生 `OPENCODE_API_KEY`、兜底 `OPENCODE_GO_API_KEY`；前三条都无需再次配置；
  - 设置页保存密钥后，凭据写入模型使用的同一引用，额度请求立即改用新 key；
  - 模型页还没有 OpenCode Go 时，设置页首次保存会创建 `providers.opencode-go.apiKeyEnv`；保存后 **设置 → 模型** 出现 opencode-go 条目，与模型页保存效果一致；
  - 已存在 key 但模型路由未绑定时，**同步到模型设置** 按钮只补配置、不重写凭据，点击后模型状态立即变为已就绪；
  - 页内保存 `refreshMs`、`cacheMs`、`showModels`、`showDiagnostics` 会写入 profile 并即时生效；关闭/开启模型目录卡片、显示/隐藏诊断卡片均实测；
  - “测试连接”返回 `连接正常 · 28 个模型 · 326 ms`；“复制诊断”得到的 JSON 不含 key 明文，只含引用、来源和指纹；
  - 斜杠命令列表中出现 `opencode-go-quota`；
  - 左下角侧栏没有任何本插件入口（与上游 widget 的关键差异）。
- 密钥路径和缓存/刷新行为另用本地假网关记录 `Authorization` 验证；未做真实账号的额度触顶/401/订阅过期分支（`percent` 阈值配色按代码逻辑推定）。
- 0.8.0 的密钥管理（验证入库、手动切换、别名、恢复、部分失败、认证与脱敏）由 39 项自动化测试覆盖，并在 Chromium 中按 146–600 px 栏宽检查了表单不溢出；已用真实 Go key 只读验证 `/v1/usage` 和 Console 用量导出，未用真实 key 完成一次「切换后聊天」端到端请求。

## 回滚

```bash
dsh plugin --profile web remove dsh-opencode-go-quota-settings
```

## License

MIT。原版权归 opencode-go-usage contributors；fork 说明见 [NOTICE](./NOTICE)。
