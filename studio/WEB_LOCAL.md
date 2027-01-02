# Studio 本地 Web 预览

沿用 4311747 的 Studio 工作区、项目、提示词和网关。四端共用 src/studio/MediaPanel.tsx，剪贴板图片读取复用 src/client/app/pasteImages.ts。独立 Web 使用 studio/web-local.cjs 中转，插件继续使用宿主入口。各端作品仍保存在本地。

1. 完成 Studio 本地网关配置，按现有构建流程设置 STUDIO_URL。运行 `npm run build:studio`。
2. 用 `node studio/web-local.cjs` 启动，访问 http://127.0.0.1:18762/ 。仅供本机预览。更换端口时使用 STUDIO_PORT。更换网关或修改中转逻辑后重启服务。
3. 下载区读取 .artifacts 下的 Kejicode-Studio-win-x64.zip、Kejicode-Studio-debug.apk 和 studio-package.tgz。前两个来自桌面和 Android 打包流程。插件运行 `npm run build:plugin` 和 `npm run check:bundle` 后用 `npm pack --ignore-scripts` 打包，将生成的压缩包复制为第三个文件。单独构建网页不会生成这些包。
4. 运行 `npm run typecheck` 和 `npx vitest run src/studio`。用独立 Electron 运行 studio/tests/creation-smoke.cjs 检查宽窄屏导航、浅色主题、参数和提示词回填。设置 STUDIO_WEB_TEST=1 可检查默认端口的网页。

冒烟测试使用独立临时目录，不验证真实扣费、移动设备桥接、登录或云端同步。视频规格来自网关 5bc3cf6 的 ywave_video.go，按条线路前端限制时长，最终报价与扣费由服务端决定。
