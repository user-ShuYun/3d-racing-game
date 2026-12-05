# 发布 Sunset Circuit

游戏可直接运行在静态 HTTPS 站点。面向中国大陆用户，可用下面的 EdgeOne 直接上传流程，选择含中国大陆节点的区域并绑定符合要求的域名。游戏运行时只从当前站点加载脚本、样式和字体，车辆、赛道与音效由程序生成。

## 准备生产包

在含有 `package.json` 的项目根目录打开 PowerShell。使用 Node.js 22.12 或更高的 22.x 版本。把示例地址换成玩家最终打开的完整目录，再执行构建。

```powershell
npm ci
$env:VITE_PUBLIC_SITE_URL = 'https://play.example.com/'
npm run build
./scripts/package-dist.ps1
npm run preview
```

直接上传可以使用整个 `dist/` 或 `release-dist.zip`，ZIP 最外层就是 `index.html`。未确定正式域名时可省略设置环境变量，生成可移植的相对路径版本。若当前终端已设置旧的 `VITE_PUBLIC_SITE_URL`，先执行 `Remove-Item Env:VITE_PUBLIC_SITE_URL -ErrorAction SilentlyContinue`。拿到域名后设置正式 HTTPS 地址并重新构建、打包，即可获得指向该域名的绝对分享封面链接。预览完成按 `Ctrl+C`。

| 部署位置 | `VITE_PUBLIC_SITE_URL` 示例 |
| --- | --- |
| EdgeOne / ESA 正式自定义域名 | `https://play.example.cn/` |
| Vercel 生产域名 | `https://your-game.vercel.app/` |
| Cloudflare Pages 生产域名 | `https://your-game.pages.dev/` |
| GitHub Pages 项目站点 | `https://your-account.github.io/sunset-circuit/` |
| 自定义域名的子目录 | `https://example.com/games/sunset/` |

这个变量在构建时写入首页。举例来说，最后一行会生成指向 `https://example.com/games/sunset/og-cover.jpg` 的绝对分享图片地址。保留结尾斜杠与完整子路径，使用面向玩家的长期域名。JavaScript、CSS 和字体使用相对资源路径。

## 腾讯云 EdgeOne Pages（Makers）直接上传

1. 在腾讯云 EdgeOne Pages / Makers 控制台选择 **创建项目 → 直接上传**，按实际账号可选项选择**中国大陆**或**全球（含中国大陆）**加速区域。[直接上传说明](https://cloud.tencent.com/document/product/1552/127371)
2. 拖入 `release-dist.zip` 或整个 `dist` 文件夹，点击部署。上传根目录内已有 `index.html` 和 `edgeone.json`。部署完成后，用预览地址试跑一局。[EdgeOne 项目配置](https://cloud.tencent.com/document/product/1552/127389)
3. 在项目的**自定义域名**中添加已完成 ICP 备案的域名，关联生产环境，按控制台提示完成归属验证和 CNAME 解析。等待 HTTPS 生效后分享这个正式域名。[腾讯云自定义域名](https://cloud.tencent.com/document/product/1552/127404) · [加速区域和域名要求](https://cloud.tencent.com/document/product/1552/127403)

## 阿里云 ESA Pages

在 ESA Pages 导入包含本次配置的源码仓库，选择 `main` 和受支持的 Node.js 22.12+ 版本。根目录的 `esa.jsonc` 指定安装命令、Vite 构建命令和 `./dist` 静态资源目录。ESA 使用域名根路径构建，原生 SPA 回退也可正常加载多级地址。完成预览后，在 ESA 控制台绑定正式域名、确认加速区域和证书。[ESA 连接 GitHub](https://help.aliyun.com/zh/edge-security-acceleration/esa/user-guide/connect-pages-to-github) · [ESA 构建配置](https://help.aliyun.com/zh/edge-security-acceleration/esa/user-guide/build-pages)

## Vercel

1. 把源码和 `package-lock.json` 推送到自己的 Git 仓库。个人非商业项目可以选择 Hobby 免费方案。[Hobby 使用条款](https://vercel.com/docs/limits/fair-use-guidelines)
2. 登录 Vercel，选择 **Add New → Project** 并导入仓库。**Root Directory** 选到含 `package.json` 的目录，**Framework Preset** 选 **Vite**，**Build Command** 填 `npm run build`，**Output Directory** 填 `dist`。安装命令可以填写 `npm ci`。[Vite 部署指南](https://vercel.com/docs/frameworks/frontend/vite)
3. 在 **Environment Variables** 为 Production 设置 `VITE_PUBLIC_SITE_URL`，值为项目的生产 HTTPS 地址，然后点 **Deploy**。首次部署后可在项目 **Settings → Domains** 核对最终域名。地址变更后更新变量，在 **Deployments** 里重新部署一次。[Vercel 环境变量](https://vercel.com/docs/environment-variables)
4. 打开项目的生产域名。之后推送到生产分支会触发新构建和发布。[Vercel 部署流程](https://vercel.com/docs/deployments)

## Cloudflare Pages + 自定义域名

1. 进入 **Workers & Pages → Create application → Pages → Drag and drop**，输入项目名，上传 `release-dist.zip` 或整个 `dist`，点击 **Deploy site**。[Pages 直接上传](https://developers.cloudflare.com/pages/get-started/direct-upload/)
2. 打开该项目的 **Custom domains → Set up a custom domain**，先绑定自己的子域名，例如 `play.example.com`。[绑定自定义域名](https://developers.cloudflare.com/pages/configuration/custom-domains/)
3. 按提示在 DNS 添加 CNAME，让该子域名指向 `项目名.pages.dev`。若使用同账号托管的 DNS，可按提示自动创建记录。等待域名与证书显示 Active，用正式 HTTPS 地址发车。使用根域名时，先将该域加入同一 Cloudflare 账号并切换权威 DNS。[域名与 DNS 要求](https://developers.cloudflare.com/pages/configuration/custom-domains/)

普通 Cloudflare Pages 搭配自定义域名，仍由该账户已有的网络服务提供访问。Cloudflare 中国大陆节点属于单独的 China Network 企业服务。[Cloudflare China Network](https://developers.cloudflare.com/china-network/)

## 自有国内 Linux 服务器

将 `dist/` 的**内容**同步到 `/var/www/apexline/`。参考 `deploy/nginx.conf` 配置 Nginx，按实际 Linux 发行版确认 `mime.types` 的路径。先用 `nginx -t` 检查，再重载服务。示例提供 HTTP 源站、gzip、带哈希资源的长期缓存和导航回退，公网 HTTPS 可在自有证书虚拟主机或前置 CDN 终止。

默认 `index.html` 支持静态根目录或以斜杠结尾的子目录，例如 `/games/race/`。托管配置里的 `spa-shell.html` 专用于站点根部署时的深层导航，资源基址为 `/`；为子目录单独配置深层重写时，应同步将此基址和回退位置改为实际挂载目录。挑战口令沿用 URL 的 `#challenge=` 片段。

## GitHub Pages

1. 在自己的 GitHub 账号下准备源码仓库，例如 `3d-racing-game`。GitHub Free 可从公开仓库发布 Pages。首次从本机推送时，使用空仓库可以避免合并两份初始提交。[GitHub Pages 方案说明](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
2. 在仓库的 **Settings → Pages → Build and deployment** 将 **Source** 设为 **GitHub Actions**。[GitHub Pages 发布源设置](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
3. 将本项目的 `main` 分支推送到该仓库。在 **Actions → Publish game to GitHub Pages** 查看进度。如果在首次推送之后才启用 Pages，可以点击 **Run workflow** 并选择 `main`。
4. 工作流安装锁定的依赖、测试游戏、执行生产构建，把生成的 `dist/` 作为 Pages 发布包上传。分享封面与链接使用 GitHub 返回的站点地址。[Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
5. 部署成功后点击 **Settings → Pages → Visit site**。默认项目地址形如 `https://账号.github.io/3d-racing-game/`。以后推送到 `main` 就会自动更新网站。

## 上线自检

1. 在无痕窗口打开生产地址，选择赛道、车型并开始比赛。打开开发者工具的 **Network**，刷新页面，确认 HTML、JS、CSS、字体均正常加载。子目录部署尤其要检查请求路径是否保留仓库名。
2. 查看首页的**网页源代码**，搜索 `og:title`、`og:description`、`og:url`、`og:image` 和 `twitter:card`。确认页面 URL 和图片 URL 指向生产域名及正确子路径。分享应用会从 HTML 源码读取这些标签。[Open Graph 协议](https://ogp.me/)
3. 将 `og:image` 的完整地址粘贴到无痕窗口，确认可直接看到带有「来挑战我的圈速」的 1200×630 JPEG。若出现登录页，检查站点访问保护；若出现 404，检查上传层级、图片文件名和构建时填写的目录。
4. 将生产首页地址粘贴到支持链接预览的聊天应用，核对标题和封面，再从卡片进入游戏。平台缓存了旧封面时，可用其重新抓取功能刷新预览。
