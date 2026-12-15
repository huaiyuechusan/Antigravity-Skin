# Antigravity Skin 主题社区

`/gallery` 展示 12 套内置主题、迁入主题库的 50 套主题以及已发布的社区投稿。首页可以切换精选主题并比较原版与换肤效果。主题列表支持搜索、筛选和按下载数或收藏数排序。`/gallery/[id]` 可切换壁纸和工作区预览，并展示主题配色。Windows 客户端支持从网页一键应用主题。

`/studio` 提供壁纸、焦点、蒙层和明暗配色预览，可切换对话气泡和纯净壁纸。草稿保存在浏览器。`/account` 显示投稿进度和审核意见。审核员可在 `/admin` 审核投稿，并在 `/admin/gallery` 隐藏或恢复主题、指定首页预览的默认主题或恢复自动选图。隐藏后的主题仍可通过原链接访问、下载和换肤。

广场管理中的「删除主题」适用于社区投稿和有独立 ZIP 的主题库条目。确认后，站点关闭该主题的详情、下载和换肤入口，并清理 Supabase 素材。主题库 ZIP 从 Supabase 删除。社区投稿会同时清理 GitHub Release 附件、各版本和审核记录，删除附件需要 Release 仓库的 Contents 写权限。内置主题可在广场隐藏或恢复展示。外部清理失败时可在「待完成删除」中重试。运行主题库发布和素材同步任务时，使用站点的 `DATABASE_URL` 以跳过已删除的条目。

审核员可在「广场管理」点击主题名称或缩略图，调整广场展示的名称、壁纸、焦点、蒙层、明暗配色和主题资料。新壁纸保存到 `theme-assets`，并用于广场主图、卡片和详情页。

## 本地运行

在仓库根目录运行以下命令。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\web.ps1 -Task install
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\web.ps1 -Task dev
```

打开 `http://localhost:3000/gallery`。网站首次访问默认使用浅色外观，可在页头切换，浏览器会记住选择。内置主题、迁入的主题库目录和工作室 ZIP 导出可直接使用，审核员可访问 `/admin`。`-Task check` 执行网站类型检查，`-Task build` 生成网站构建，`-Task start` 用相同的 `SITE_URL` 启动该构建。本地回环地址使用 `web/.next-local`，公开地址使用 `web/.next`。Windows 脚本共用仓库内的 Node.js、下载缓存和临时目录。

构建时 Next.js 会从 Google Fonts 获取 Noto Sans SC。Bricolage Grotesque、IBM Plex Sans 和 JetBrains Mono 随项目构建。字体许可文本见 [app/fonts](app/fonts)，Docker 镜像也将其打包到 `/app/licenses/fonts/`。

## 配置投稿与审核

1. 创建 Supabase 项目。从项目的 PostgreSQL 连接面板取得连接字符串并填入 `DATABASE_URL`。运行 `scripts/web.ps1 -Task db:migrate` 创建业务表、`theme-submissions` 私有桶、图片公开桶 `theme-assets` 和主题库 ZIP 公开桶 `theme-packs`。`SUPABASE_URL` 和 `SUPABASE_STORAGE_KEY` 使用该项目的 HTTPS 地址和服务端密钥。运行 `scripts/web.ps1 -Task sync:assets` 可将内置与主题库主题的原始壁纸和预览图上传至 `theme-assets`。
2. 设置 `SITE_URL` 和随机生成的 `BETTER_AUTH_SECRET`。创建 GitHub OAuth App 时使用 `${SITE_URL}/api/auth/callback/github`，填入 `GITHUB_CLIENT_ID` 和 `GITHUB_CLIENT_SECRET`。在 Linux DO Connect 申请应用接入时使用 `${SITE_URL}/api/auth/callback/linuxdo`，填入 `LINUXDO_CLIENT_ID` 和 `LINUXDO_CLIENT_SECRET`。每个平台单独配置即可启用其登录按钮。审核员使用 GitHub 登录，数字账号 ID 填入 `REVIEWER_GITHUB_IDS`，多个账号用英文逗号分隔。
3. 配置公开的 `GITHUB_RELEASE_REPOSITORY`、专用于主题附件的 `GITHUB_RELEASE_TAG` 和具有目标仓库 Contents 写权限的 `GITHUB_RELEASE_TOKEN`。如果该 Release 尚未创建，首次审核通过时网站会创建它，客户端下载页仍指向最新的客户端正式版。目标 Release 需要允许追加附件。同版本 ZIP 使用固定文件名和 SHA-256，以便审核重试时复用已传文件。设置 `GITHUB_DELETE_RELEASE_ASSETS_ON_WITHDRAW=true` 后，下架主题时会删除对应版本的 Release ZIP 附件；令牌需要具备删除附件的权限。
4. 根据 `.env.example` 在 `web/.env.local` 设置本地变量。部署时将变量配置到 Node.js 网站的运行环境。`WEB_DEPLOY_HOOK_URL` 可选，用于在审核通过和下架时额外触发部署。

升级到 v0.5.14 时，已有站点可以加载新镜像并重建网站容器。此版本将主题删除时的 Supabase 素材与 GitHub Release 外部清理移出数据库行锁事务并改为批量删除，避免经 Cloudflare 返回 502/504 时丢失 JSON 错误说明，同时改进了投稿与管理端接口的错误提示。首次部署或升级包含数据库迁移、主题库更新的版本时，按部署说明应用迁移和同步素材。[生产部署说明](../deploy/README.md)

主题广场显示本站下载和收藏数。下载 ZIP 与通过本站安装接口获取主题包会计入下载数。用户可在详情页登录后收藏，每个账号对同一主题计一次。

待审 ZIP 存在 Supabase 私有桶，预览仅对审核员开放。通过后 ZIP 上载到 GitHub Releases，同时将原始壁纸和预览图写入 Supabase `theme-assets` 公开桶，驳回或通过后清理私有副本。审核通过后，已发布版本即可在广场查看、查看原图、下载和一键换肤，图片直接由 Supabase 提供而不存储在网站服务器本地。管理员下架后，广场和本站的预览、原图、下载、安装入口随即关闭并清理 Supabase 公开桶内对应图片；启用 `GITHUB_DELETE_RELEASE_ASSETS_ON_WITHDRAW=true` 时还会删除该主题所有已发布版本的 Release ZIP 附件，但不会删除仓库或 Release 本身。

现有目录沿用仓库中记录的作者、许可和原站信息。配置 `SUPABASE_URL`（或 `GALLERY_ASSET_SOURCE=supabase`）时，广场与详情页的预览图和原始壁纸统一从 Supabase Storage 获取，服务器和 Docker 镜像中不保存本地壁纸与预览图。未配置 `SUPABASE_URL` 时则回退到原有的本地回环预览或配色预览模式。Docker 打包与 Nginx/Cloudflare 部署说明见 [deploy/README.md](../deploy/README.md)。

## Windows 一键换肤

Windows 构建默认将 `https://skin.aigpt4.top` 编入安装器，供客户端查询本站审核通过的投稿版本。自建站点可通过 `-CommunityOrigin` 或构建环境变量 `ANTIGRAVITY_SKIN_COMMUNITY_ORIGIN` 指定地址。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-windows.ps1 -CommunityOrigin https://themes.example.com
```

本地测试可将 `-CommunityOrigin` 设为 `http://localhost:3000`，并让网站在该地址运行。安装器会注册 `antigravity-skin://` 和 **Antigravity Skin - 导入主题 ZIP** 开始菜单入口。

网页传入主题标识或发布版本 ID。客户端直接切换内置主题。主题库的一键换肤需要 Windows 版 0.5.6 或更新版本。客户端从站点获取 Supabase 下载地址，并按安装器内的清单核对版本和 SHA-256 后应用。社区投稿的 ZIP 由 GitHub Releases 提供，工作室导出的 ZIP 可脱机导入。已应用的在线主题可在 **我的主题与壁纸** 中离线切换。

发布主题库时，将 `assets/catalog.json` 中非内置主题的原 ZIP 按 `<versionId>.zip` 放入 `.build-env/cache/downloads/`。配置目标站点的 `SUPABASE_URL`、`SUPABASE_STORAGE_KEY` 和 `DATABASE_URL`，应用迁移后执行下方命令。命令在上传前校验所有原包，并通过公开地址验证 Supabase `theme-packs` 桶里的 ZIP。重跑时会复用通过校验的同名对象。变更主题库清单后，重新构建客户端以更新随包发布的清单。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\web.ps1 -Task publish:library
```
