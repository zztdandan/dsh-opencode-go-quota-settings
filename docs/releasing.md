# 发布流程（master 提交 + 版本号触发）

本仓库的发布全部在 GitHub Actions 里完成，规则只有一条：**`package.json` 的 version 变成 npm 上还没有的版本，就发布；否则跳过。**

## 日常发布

```bash
npm version patch --no-git-tag-version   # 或 minor / 手改 package.json
git add package.json
git commit -m "chore: release v$(node -p "require('./package.json').version")"
git push origin master
```

推送后：

1. `CI` 跑 manifest 校验和 `npm pack --dry-run`。
2. `Release` 读取 `package.json` 的 `name@version`：
   - npm 上**没有**这个版本 → `npm publish --access public --provenance`，然后打 `v<version>` tag、创建 GitHub Release；
   - npm 上**已有**这个版本 → 只做校验，不重复发布（幂等）。
3. 失败时直接重跑 `Release`：已发布的版本会被跳过，不会重复发。

只想重跑发布、不改版本：Actions → Release → Run workflow（`workflow_dispatch`）。

## 认证

仓库已配置 `NPM_TOKEN` Actions secret（发布用）。两条路径都支持：

- **NPM_TOKEN**（当前）：granular token，需要 `Read and write (publish and stage)` 或 classic automation，并在过期前轮换；
- **Trusted publishing（推荐，无 token）**：在 npmjs.com → 包 → Settings → Trusted publishing 添加
  `zztdandan/dsh-opencode-go-quota-settings` + workflow `release.yml`，然后删除 `NPM_TOKEN` 也能发布。
  workflow 已声明 `id-token: write` 和 `--provenance`。

## 市场条目要不要每次发版都改？

不用。各市场按不同方式跟随（2026-11-29 实测）：

| 渠道 | 跟随方式 | 发版后要做什么 |
|---|---|---|
| npm | 本仓库 `Release` 工作流发布 | 无 |
| dshfind | 自动读取 npm 包元数据，索引有缓存延迟 | 无（24 小时后抽查） |
| dshplugin.store | 自动同步 GitHub `dsh-plugin` topic，展示 GitHub 元数据 | 无 |
| dsh.so | 自动重扫 GitHub + npm，按日构建；安装命令带最新版本 pin | 无（超过 2 天仍旧可去 `/submit/` 触发） |
| 1024Store | 静态目录 JSON，每日只同步字段，不改 id；条目仍是改名前的 `dsh-opencode-go-quota`，因此拿不到 npm 安装命令 | 已收录但需一次性 PR 更正为新仓库名 |
| dshbase | **人工策展目录**，不抓 topic、不读 npm；当前未收录 | 一次性投稿（issue 模板或 hello@dshbase.com） |
| DSH-Store | 人工提交上架，之后走 Catalog 巡检；当前只在 discovery 候选中 | 一次性提交上架 |
| awesome-dsh-plugin | 静态 YAML，README 由 bot 生成 | 仅在改名/改描述时提 PR |

所以**每次发版只需要 bump 版本号**；已收录市场不需要重复提交。
