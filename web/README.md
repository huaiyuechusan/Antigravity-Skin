# Antigravity Skin 主题社区

`/gallery` 展示 12 套内置主题、迁入主题库的 50 套主题以及已发布的社区投稿。Windows 客户端支持从网页一键应用这些主题。`/studio` 提供壁纸、焦点、蒙层和明暗配色预览，草稿保存在浏览器。`/account` 显示投稿进度和审核意见，`/admin` 用于审核。

## 本地运行

在仓库根目录运行以下命令。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\web.ps1 -Task install
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\web.ps1 -Task dev
```

打开 `http://localhost:3000/gallery`。页头可切换网站明暗配色，浏览器会记住选择。内置主题、迁入的主题库目录和工作室 ZIP 导出可直接使用，审核员可访问 `/admin`。`-Task check` 执行网站类型检查，`-Task build` 生成 `web/.next`，`-Task start` 启动生产构建。Windows 脚本共用仓库内的 Node.js、下载缓存和临时目录。

## 配置投稿与审核

1. 创建 Supabase Free 项目。从项目的 PostgreSQL 连接面板取得连接字符串并填入 `DATABASE_URL`。运行 `scripts/web.ps1 -Task db:migrate` 创建业务表和 `theme-submissions` 私有桶。`SUPABASE_URL` 和 `SUPABASE_STORAGE_KEY` 使用该项目地址和服务端密钥。
2. 创建 GitHub OAuth 应用，回调地址为 `${SITE_URL}/api/auth/callback/github`。填入 `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`SITE_URL` 和随机生成的 `BETTER_AUTH_SECRET`。将审核员的 GitHub 数字账号 ID 填入 `REVIEWER_GITHUB_IDS`，多个账号用英文逗号分隔。
3. 配置公开的 `GITHUB_RELEASE_REPOSITORY`、专用于主题附件的 `GITHUB_RELEASE_TAG` 和具有目标仓库 Contents 写权限的 `GITHUB_RELEASE_TOKEN`。如果该 Release 尚未创建，首次审核通过时网站会创建它，客户端下载页仍指向最新的客户端正式版。目标 Release 需要允许追加附件。同版本 ZIP 使用固定文件名和 SHA-256，以便审核重试时复用已传文件。
4. 根据 `.env.example` 在 `web/.env.local` 设置本地变量。部署时将变量配置到 Node.js 网站的运行环境，`DATABASE_URL` 同时供网站构建读取。可设置 `WEB_DEPLOY_HOOK_URL`，让审核通过和下架触发下一次网站部署。

待审 ZIP 存在 Supabase 私有桶，预览仅对审核员开放。通过后 ZIP 上载到 GitHub Releases，驳回或通过后清理私有副本。网站构建会验证已审核 ZIP 的 SHA-256，生成 `web/public/gallery-art` 中的预览和打包目录。预览随新网站部署后，该版本才会在广场出现。管理员下架会立即关闭本站的展示和下载入口。已公开的 GitHub 附件由仓库维护者管理。

现有目录沿用仓库中记录的作者、许可和原站信息。使用本地回环地址作为 `SITE_URL` 构建时，广场用原包生成全部壁纸预览供本机查看。部署时使用公开 `SITE_URL` 重新构建，来源及再分发许可明确的壁纸会随站点发布，其余主题显示实际配色预览。用户投稿审核通过后可下载本站 ZIP。

## Windows 一键换肤

发布客户端时，把网站的公开地址编入安装器，供客户端查询社区版本。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-windows.ps1 -CommunityOrigin https://themes.example.com
```

本地测试可将 `-CommunityOrigin` 设为 `http://localhost:3000`，并让网站在该地址运行。安装器会注册 `antigravity-skin://` 和 **Antigravity Skin - 导入主题 ZIP** 开始菜单入口。

网页传入主题标识或发布版本 ID。用户确认后，客户端直接切换内置主题，或从 DreamSkin 下载并校验主题库中的原包。社区投稿的 ZIP 由 GitHub Releases 提供，工作室导出的 ZIP 可脱机导入。已应用的在线主题可在 **我的主题与壁纸** 中离线切换。
