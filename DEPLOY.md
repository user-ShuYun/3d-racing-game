# 发布 Sunset Circuit

游戏可直接运行在静态 HTTPS 站点。Vercel 可以从源码自动构建，Cloudflare Pages 可以接收本地构建目录，GitHub Pages 可通过仓库自带的 Actions 工作流从源码构建并发布。

## 准备生产包

在含有 `package.json` 的项目根目录打开 PowerShell。使用 Node.js 22.12 或更高的 22.x 版本。把示例地址换成玩家最终打开的完整目录，再执行构建。

```powershell
npm ci
$env:VITE_PUBLIC_SITE_URL = 'https://your-account.github.io/sunset-circuit/'
npm run build
npm run preview
```

在终端显示的预览地址试跑一局。发布时将 `dist/index.html`、`dist/assets/`、`dist/og-cover.jpg`、`dist/.nojekyll` 和其他构建文件保持在原有相对位置。预览完成按 `Ctrl+C`。拿到新域名后，在同一终端修改变量并再次运行 `npm run build`。

| 部署位置 | `VITE_PUBLIC_SITE_URL` 示例 |
| --- | --- |
| Vercel 生产域名 | `https://your-game.vercel.app/` |
| Cloudflare Pages 生产域名 | `https://your-game.pages.dev/` |
| GitHub Pages 项目站点 | `https://your-account.github.io/sunset-circuit/` |
| 自定义域名的子目录 | `https://example.com/games/sunset/` |

这个变量在构建时写入首页。举例来说，最后一行会生成指向 `https://example.com/games/sunset/og-cover.jpg` 的绝对分享图片地址。保留结尾斜杠与完整子路径，使用面向玩家的长期域名。JavaScript、CSS 和字体使用相对资源路径。

## Vercel

1. 把源码和 `package-lock.json` 推送到自己的 Git 仓库。个人非商业项目可以选择 Hobby 免费方案。[Hobby 使用条款](https://vercel.com/docs/limits/fair-use-guidelines)
2. 登录 Vercel，选择 **Add New → Project** 并导入仓库。**Root Directory** 选到含 `package.json` 的目录，**Framework Preset** 选 **Vite**，**Build Command** 填 `npm run build`，**Output Directory** 填 `dist`。安装命令可以填写 `npm ci`。[Vite 部署指南](https://vercel.com/docs/frameworks/frontend/vite)
3. 在 **Environment Variables** 为 Production 设置 `VITE_PUBLIC_SITE_URL`，值为项目的生产 HTTPS 地址，然后点 **Deploy**。首次部署后可在项目 **Settings → Domains** 核对最终域名。地址变更后更新变量，在 **Deployments** 里重新部署一次。[Vercel 环境变量](https://vercel.com/docs/environment-variables)
4. 打开项目的生产域名。之后推送到生产分支会触发新构建和发布。[Vercel 部署流程](https://vercel.com/docs/deployments)

## Cloudflare Pages

1. 登录 Cloudflare 免费账号，进入 **Workers & Pages → Create application**。在 **Pages** 区域选择 **Get started → Drag and drop your files**。[Pages 直接上传](https://developers.cloudflare.com/pages/get-started/direct-upload/)、[免费方案额度](https://developers.cloudflare.com/pages/platform/limits/)
2. 输入可用的项目名称。用项目对应的 `https://项目名.pages.dev/` 设置本机 `VITE_PUBLIC_SITE_URL`，按上面的命令重新构建。
3. 把整个 `dist` 文件夹拖进上传区，选择 **Deploy site**。如果上传 ZIP，打开压缩包后应能直接看到 `index.html` 和 `assets` 目录。
4. 打开平台显示的 `pages.dev` 生产地址。更新时在同一项目点 **Create a new deployment**，选择 **Production**，上传新构建的 `dist`。若绑定了自定义域名，构建前把变量换成该域名。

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
