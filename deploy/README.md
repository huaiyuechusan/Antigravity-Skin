# Antigravity Skin 生产部署说明（Docker + 宿主机 Nginx + Cloudflare + Supabase）

目标环境：
- 服务器：`192.3.60.166`
- 安装目录：`/home/project/antigravity-skin`
- 域名：`https://skin.aigpt4.top`
- 素材存储：Supabase Storage 公开桶 `theme-assets`（原图 `legacy/wallpapers/*`、`community/wallpapers/*`；预览图 `legacy/previews/*`、`community/previews/*`，服务端和 Docker 镜像不存图）
- 主题库 ZIP 存储在 Supabase Storage 公开桶 `theme-packs`。网站的下载接口跳转到该桶，Windows 客户端 0.5.6 起从站点获取 Supabase 下载地址。

## 1. 本地构建与导出 Docker 镜像

升级 v0.5.10 站点时，可直接下载 [v0.5.11 Release](https://github.com/huaiyuechusan/Antigravity-Skin/releases/tag/v0.5.11) 中的 `Antigravity-Skin-Web-0.5.11-linux-amd64.tar.gz`，按发布说明核对 SHA-256，再以上传文件名 `antigravity-skin-web.tar.gz` 部署。此版本沿用现有的数据库和 Supabase 素材。

从源码构建时，在项目根目录执行以下命令。首次部署或数据库、主题库、展示素材有变更时执行前两步。

```powershell
# 1. 配置目标 Supabase 项目，应用迁移并发布主题库 ZIP。
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\web.ps1 -Task db:migrate
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\web.ps1 -Task publish:library
# 2. 同步新增或变更主题的展示素材。
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\web.ps1 -Task sync:assets

# 3. 构建 linux/amd64 镜像并导出到 dist/docker/antigravity-skin-web.tar.gz
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-docker.ps1
```

## 2. 上传到服务器 `/home/project/antigravity-skin`

在 `192.3.60.166` 上，以 `/home/project/antigravity-skin` 为根目录上传以下文件：
- `dist/docker/antigravity-skin-web.tar.gz` -> `antigravity-skin-web.tar.gz`
- `deploy/docker-compose.yml` -> `docker-compose.yml`
- `deploy/nginx/skin.aigpt4.top.conf` -> `nginx/skin.aigpt4.top.conf`
- `deploy/deploy-server.sh` -> `deploy-server.sh`
- `deploy/scripts/lockdown-origin-cf.sh` -> `scripts/lockdown-origin-cf.sh`

首次部署时，参照 `deploy/.env.production.example` 创建 `.env`，填入生产环境变量并设置 `SITE_URL=https://skin.aigpt4.top`。

## 3. Cloudflare 配置（`skin.aigpt4.top` + Cloudflare 盾）

在 Cloudflare 控制台选择域名 `aigpt4.top`：

1. **DNS 解析**（DNS -> Records）：
   - Type: `A`
   - Name: `skin`
   - IPv4 address: `192.3.60.166`
   - Proxy status: **Proxied（橙色云开启）**
2. **源服务器证书（Full Strict）**（SSL/TLS -> Origin Server -> Create Certificate）：
   - Hostnames 包含 `skin.aigpt4.top`（或 `*.aigpt4.top, aigpt4.top`）
   - 将生成的 Origin Certificate 保存到服务器 `/etc/ssl/cloudflare/skin.aigpt4.top.pem`
   - 将 Private Key 保存到服务器 `/etc/ssl/cloudflare/skin.aigpt4.top.key`（执行 `chmod 600`）
   - 在 **SSL/TLS -> Overview** 将加密模式设为 **Full (strict)**，并在 **Edge Certificates** 开启 **Always Use HTTPS** 与 **Automatic HTTPS Rewrites**
3. **Cloudflare 盾（安全防护与防刷）**（Security）：
   - **Security -> Settings / Bots**：开启 **Bot Fight Mode**；如遇持续 CC 攻击可临时开启 **Under Attack Mode**（5 秒盾）
   - **Security -> WAF -> Custom Rules**（免费版支持 5 条）：
     - 规则 1（保护登录与投稿接口）：`(http.host eq "skin.aigpt4.top" and (starts_with(http.request.uri.path, "/api/submissions") or starts_with(http.request.uri.path, "/api/auth") or starts_with(http.request.uri.path, "/api/review")))` -> Action: **Managed Challenge**（或在正常访问时改用 Rate Limiting，攻击时切 Managed Challenge）
     - 规则 2（拦截异常扫描/空 UA）：`(http.host eq "skin.aigpt4.top" and (http.user_agent eq "" or cf.threat_score gt 14))` -> Action: **Managed Challenge**
     - 规则 3（可选全站严格盾，高风险地区或非白名单流量触发托管质询）：按需开启
   - **Security -> WAF -> Rate limiting rules**（免费版支持 1 条）：
     - 匹配：`http.host eq "skin.aigpt4.top" and starts_with(http.request.uri.path, "/api/")`
     - 阈值：每 10 秒超过 30 次请求 -> Action: **Block / Managed Challenge**（持续 60 秒）
4. **源站防火墙锁定（防止绕过 Cloudflare 盾直连源站 IP）**：
   - 在确认 SSH 端口已放行后，执行 `sudo bash /home/project/antigravity-skin/scripts/lockdown-origin-cf.sh`，仅允许 Cloudflare 节点 IP 访问 `80/443`。

## 4. 服务器启动与验收

```bash
cd /home/project/antigravity-skin
mkdir -p /etc/ssl/cloudflare nginx scripts
# 放入 /etc/ssl/cloudflare/skin.aigpt4.top.pem 与 .key 后：
chmod 600 /etc/ssl/cloudflare/skin.aigpt4.top.key .env
chmod +x deploy-server.sh scripts/lockdown-origin-cf.sh
sudo ./deploy-server.sh
```

验收检查：
- `curl -fsS http://127.0.0.1:18081/api/health` 返回 `{"ok":true}`
- 浏览器访问 `https://skin.aigpt4.top/gallery`，切换首页的精选主题，确认内置主题和主题库封面从 Supabase `theme-assets/legacy/previews/` 加载，详情页「查看原图」指向 `theme-assets/legacy/wallpapers/`
- 打开一套主题的详情页和 `/studio`，检查工作区预览和预览场景切换
- 在 GitHub OAuth App 设置中将 **Authorization callback URL** 更新为 `https://skin.aigpt4.top/api/auth/callback/github`
- 在 Linux DO Connect 应用接入设置中将回调地址设为 `https://skin.aigpt4.top/api/auth/callback/linuxdo`，并在服务端 `.env` 设置 `LINUXDO_CLIENT_ID` 与 `LINUXDO_CLIENT_SECRET`。打开 `/login` 检查已配置的登录入口。
