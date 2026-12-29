# 《一口求生》One Bite Survival 发布记录

> 主版本（`dist/index.html` + `assets/` + `audio/` + `models/`，22MB）保持不变；各平台适配产物放在 `dist/<平台>/`（不入 Git）。发布账号：GitHub `FunkyGod`、TapTap Play「古妞妞」、TapTap 开发者平台 588792「猫咪不吃愚的taptap工作室」、小红书（redapp `thirdAgent`）、抖音小站 CLI、Cloudflare `funkygod.vip`、B站「猫咪不吃愚」。

## 状态总览

| 平台 | 状态 | 链接 / 编号 | 适配包 | 备注 |
|---|---|---|---|---|
| TapTap Play（社区版） | ✅ 已上线 | https://play.taptap.com/p/m49mky-yikouqiusheng （game id `u-n398hnrgzq`，code `m49mky`，快照 `b0147ffd961f6124a046`） | `dist/taptap-play/`（7,351,231 B，181 文件） | 首次 `publish_game` 返回结果未知，经 `manage_game status` 核对快照已检查通过并上线；`check` 0 block（2 warn：`config.no_demo`、`code.local_storage`，桥接层已为 feed 提供 localStorage shim）；压缩音频 4.48 MiB；注入 `tap-host-bridge.js` 与安全区 CSS；无头 390×844 / 320×568 全流程验收通过；平台自检仅 1 条 warn：沙箱 iframe 禁用 serviceWorker（不影响游玩） |
| TapTap 开发者平台 | ✅ 线上 `V-20261226`；🕒 新版审核中 `V-20261229`（激励视频广告） | app_id `1216336`；线上版本 `V-20261226`（version_id/audit_id `1599115`）；审核中版本 `V-20261229`（version_id/audit_id `1639198`）；商店页 https://www.taptap.cn/app/1216336 | 线上 H5 包 `998825`（5,432,684 B）；新 H5 包 `1055608`（5,436,404 B，zip sha256 `c91296c6da05ad44c170d579c612d75d77020e4a94e1686d3be5aa4531ff0871`，165 文件） | `V-20261226` 审核通过并自动发布上线；`V-20261229` 仅 TapTap 开发者平台 H5 包额外注入可选激励视频入口（看视频领「护胃盾」，每日 1 次，仅完整观看发奖），`miniapp_ad_enabled=true`、precheck passed、blockers=[]，已提交审核（`reviewing`）；**尚未上线，线上版本目前仍无广告，不得称已有收益** |
| 小红书小工具 | ✅ 已发布 | appId `6b2fec84261c1b00159eba0c`，v1.0.0，status=2「已发布」，rejectReason 为空；预览 appId `6b2fe798261c1b00159eb97d`，二维码 `dist/xiaohongshu-publish/preview-qr.png` | `dist/yikouqiusheng-xhs-1.0.0.zip`（3,434,731 B，75 文件，根目录 `index.html`）；适配目录 `dist/xiaohongshu/` | 适配为经典脚本 IIFE（无 `type=module`）、无 fetch/XHR、模型/图集 JSON 以经典脚本数据注入并用 `GLTFLoader.parse` 解析、SFX/BGM 用 HTMLAudio 池、音频仅 MP3（容器不支持 OGG）、移除 manifest/SW/全屏/Worker；`audit_artifact.py` PASS（0 error / 1 warn：zip 3.28MiB > 建议 2MiB，硬限 10MiB）；无头 390×844 / 320×568 全流程通过；zip/图标/封面已上传，预览二维码已生成并回传主对话；用户已扫码并明确回复「预览通过，可以送审」，已执行 `redapp submit --confirm` 送审成功（appId `6b2fec84261c1b00159eba0c`，v1.0.0，status=1 审核中，rejectReason 为空） |
| 抖音小站 | ✅ 已投稿·审核中 | task_id `7723620903376079652`，app_id `ttbc16caab233e738621`，版本 `0.0.1`；作品页 https://creator.douyin.com/doubridge/?task_id=7723620903376079652 | `dist/douyin/`（工程，85 文件 5.29 MiB）；`dist/douyin-interact.zip`（3,601,546 B，sha256 `63a9b7a64f963acc116b3919133250265a162b2d163890e8080e141ffaa65c76`）；封面 `dist/douyin-cover.jpg`（900×1200） | Three.js r160（vendor/three160）离线版：`main.js` + 独立 `scenes/feed.js` / `scenes/detail.js` 分包、纯 WebGL + 离屏 2D HUD CanvasTexture（正交叠加）、`safe-layout` 安全区避让、自绘「开饭！进入挑战」入口（`dy.enterDetail()`）、`dy.deferFeedReady()`、`dy.onLifecycleChange()`、`dy.watchSafeArea()`；模型 base64 分块注入（`GLTFLoader.parse`）、音频 MP3 池、`window.__ONEBITE_DATA__` 注入图集/音频清单；`check` 0 error（13 warn：localStorage、动态 RegExp、CanvasGradient 透明端点、离屏 Canvas 初始化、Three 内部 compile 扫描等）；最终 ZIP 双 DPR 自检 `startup/round_trip/actions` 全部 passed（DPR1/DPR2，Feed 点按→进详情→开饭→拖动→暂停→继续→返回再进），`--scene detail` 详情冷启动 passed；首屏样式校验 stage 3 通过；门户确认协议并点击「发布到抖音」，`status` 回读 `publish_status=2`「已投稿」，`published_at=2026-12-26T16:25:51.746Z`（不以 published 字段推断审核通过） |
| Cloudflare Pages | ✅ 已部署 | https://yikouqiusheng.funkygod.vip （项目 `yikouqiusheng`，部署 `b0dd2dbf`（最终提交 `553a77b`），HTTP 200） | 由 GitHub `FunkyGod/yikouqiusheng` main 自动构建（`npm run build`，输出 `dist`） | CNAME `yikouqiusheng.funkygod.vip` → `yikouqiusheng.pages.dev`（proxied）；已验证页面 HTTP 200、标题《一口求生 · One Bite Survival》 |
| GitHub | ✅ 已开源 | https://github.com/FunkyGod/yikouqiusheng （MIT） | 仓库根 | 已脱敏；含源码、素材、设计文档、实机截图 `docs/screenshots/`、发布工具 `tools/`、抖音 r160 构建依赖 `vendor/`、发布记录；`.gitignore` 排除 `dist/`、`.scratch/`、`node_modules/`、`public/audio/`、`public/models/`、音频母带 WAV |
| B站 Toy | 🚧 受阻（平台准入） | 账号「猫咪不吃愚」此前确认不在 Toy CLI 白名单（`TOY_AUTH_DENIED`），本次未重复登录/授权 | `dist/bilibili-toy/`（163 文件，7,302,751 B，入口 `index.html` 11,675 B ≤1MB）；封面 `dist/bilibili-toy-cover.jpg`（1200×900，144,425 B） | 本地准备：原 `dist` + 压缩音频 + 去宿主桥/清单；无头 390×844 / 320×568 全流程验收通过；本地预检：入口 11,675 B ≤1MB、包内图片均 <10000px；Toy CLI v0.9 无本地 preflight 子命令，待官方资格通过后执行 `toy login` → 预览 → `toy create` |

## 平台适配与验证明细

### 通用工具
- `tools/compress-audio.py`：将 `dist/audio`（19MB，OGG+MP3）压缩为 `dist/audio-compact`（4.48 MiB，BGM 56kbps MP3 / 48kbps OGG，SFX 48kbps），供各平台适配包复用。
- `tools/verify-adapter.mjs <目录>`：无头手机竖屏 390×844 / 320×568 完整流程（开始→拖动→冲刺→扑跃→暂停/继续→失败结算→再来一局），无控制台错误。
- `tools/capture-shots.mjs` / `tools/make-cover.mjs` / `tools/capture-promo-camera.mjs` / `tools/capture-logo.mjs` / `tools/make-promo.py` / `tools/record-gameplay.mjs`：实机截图、封面、TapTap 宣传图与 21.2s 录屏生成脚本。

### TapTap Play
- 适配构建：`node tools/build-taptap-play.mjs` → `dist/taptap-play/`（180 文件 7.35MB；`audio/` 为压缩音频）。
- 入口注入 `tap-host-bridge.js`（feedStore localStorage shim、安全区变量、ready/state 心跳）与 `#stage` 安全区 CSS；移除 `manifest.webmanifest`（check 不允许扩展名）。
- `check_game`：`initialTransfer` 估算 464,988 B（<1.5MiB），包体 7,350,981 B（<64MiB）；2 条 warn（`config.no_demo` 未提供自动演示、`code.local_storage` 静态扫描；桥接层已 shim）。
- 无头验收：390×844 / 320×568 全流程通过（`errors: none`）。
- 发布：`publish_game(public:true)` 首次返回 `write_result_unknown`，随后 `manage_game status` 核对作品 `u-n398hnrgzq` 快照 `b0147ffd961f6124a046` `check: passed`、`status: live`，公开链接 https://play.taptap.com/p/m49mky-yikouqiusheng （HTTP 200，标题 `One Bite Survival · by 古妞妞 — TapTap Play`）。平台自检仅 1 条 warn：沙箱 iframe 内 serviceWorker 被禁用；不影响游玩，后续可移除适配包内 SW 注册以清掉该 warn。

### TapTap 开发者平台
- 新游戏：`app create` → app_id `1216336`（类别 arcade，H5，适龄 8）。
- H5 包：`dist/taptap-platform/yikouqiusheng-h5.zip`（根目录 `yikouqiusheng/`，入口 `yikouqiusheng/index.html`，164 条目，5,432,684 B）；`upload-h5-package` 预检 violations=[] warnings=[]；H5 version/package id `998825`；`select-package` 绑定 main 槽位（revision `1599115`）。
- 素材（`dist/taptap-platform/materials/`）：
  - 图标 `icon-512.png`（512×512，30,243 B，asset `1789009`）
  - 横版宣传图 `banner-1920x1080.jpg`（1920×1080，193,453 B，asset `1789169`；全幅 3D 厨房场景 + 游戏原版标题「一口求生 / ONE BITE SURVIVAL」，无手机框/画中画/模糊拼接/多余宣传文案）
  - 方图 `square-1440x1440.jpg`（1440×1440，247,208 B，asset `1789170`；标题位于顶部留白，不遮挡老周与团子面部）
  - 实机截图 `shots/shot-01..06.png`（780×1688，6 张，asset `1789021/1789020/1789035/1789031/1789032/1789030`）
  - 实机录屏 `materials-gameplay.mp4`（780×1688，21.20s，30fps，H.264，4.27MB，全程真实游戏画面，videoId `6358227`）
- 资料：简介、开发者的话（无引导评论区评价）、开发商 `FunkyGod`、首页推荐素材 `BANNER_4`、推荐语「60秒躲刀抢食，一口都不能少！」、Android/iOS 正式上线、小游戏广告关闭。
- 资质：隐私「不处理个人信息」已提交审核（audit `48102`，扫描 report_key `dc2e362c…677c`，绑定包体 998825）；AI 接入声明 `provide_aigc_service=false`（audit `542208`）；适龄分级 8+（audit `542208`）；资质判断事实：不联网、无内购、无 IP 授权、发布意图 launch。
- 预检与提审：首次 `precheck-review` 机审 `preaudit_status=rejected`（宣传图含多余宣传语）；重做 v2 后 `precheck-review` → `preaudit_status=passed`、`blockers=[]`；`app submit-review --yes` 成功，`status=reviewing`，`audit_id/version_id=1599115`。

### TapTap 开发者平台激励视频广告接入（2026-12-29）

- **官方依据**：`taptap-cli development docs --sources ads`、`taptap-cli development docs /dev/tutorial/open-capabilities/ad/rewarded-video-ad/`、`/dev/api/ad/RewardedVideoAd/`（H5 用 `tap.createRewardedVideoAd`，`show()` 返回 Promise，`onClose(res)` 仅 `res.isEnded === true` 发奖，失败/频控错误码统一转数字读取）；`taptap-cli development template ad-manager`（app `1216336` / portrait 广告位 `1065042`）；`taptap-cli development integrate ads --check --app-id 1216336 --dev-id 588792` 回读 `check_status=completed`、`config.ads.status=active`、`selected_space_id=1065042`、`ad_spaces=[1065044(横屏),1065042(竖屏)]`。
- **仅 TapTap 开发者平台 H5 包包含广告代码**：新增 `tools/build-taptap-platform.mjs`（Vite 构建到临时目录后组装，不改 `dist/` 主版本与其它平台包）、`tools/taptap-ads.js`、`tools/zip-dir.py`。构建命令：`node tools/build-taptap-platform.mjs`；产物 `dist/taptap-platform/yikouqiusheng/`（165 文件，7,312,441 B）与 `dist/taptap-platform/yikouqiusheng-h5.zip`（5,436,404 B，sha256 `c91296c6da05ad44c170d579c612d75d77020e4a94e1686d3be5aa4531ff0871`，165 条目，根目录 `yikouqiusheng/`）。真实广告代码入包：`tap-ads.js` 含 `createRewardedVideoAd`、`adUnitId: '1065042'`、`appId: '1216336'`、`load()`/`show()`/`onClose(isEnded)`，`index.html` 注入 `#btn-ad-reward` 与 `tap-ads.js`。`dist/` 主版本、`dist/taptap-play/`、`dist/xiaohongshu/`、`dist/douyin/`、`dist/bilibili-toy/` 均无 `tap-ads.js`/`createRewardedVideoAd`/`1065042`/`#btn-ad-reward`。
- **玩法与平衡**：仅开始界面新增玩家主动点击的「看视频领护胃盾（每日1次）」按钮；完整观看后写入当日奖励，下一局开局消耗 1 枚护盾（`sim.bird.shield=1`，可挡一次伤害）；中途关闭、`isEnded` 缺失、加载/展示失败、无 `tap` SDK 均不发奖并平稳降级（有 SDK 才显示入口；无 SDK 入口隐藏、主流程与原版一致）；不自动弹广告、不阻断游玩、不改主版本核心数值。`src/main.ts` 仅增加通用 `onebite.reward.shield.v1` 本地奖励消耗钩子，不含广告代码。
- **本地验证**：`npx tsc --noEmit` 通过；`npm test` 47/47 通过；`node tools/verify-adapter.mjs dist/taptap-platform/yikouqiusheng` 390×844 / 320×568 全流程通过（无 SDK，`errors: none`）；Playwright 模拟 SDK 验证：无 SDK 入口隐藏且正常开局；`adUnitId=1065042`；`load→show` 1 次；`isEnded=true` 发奖且按钮变为已领；`isEnded=false`/`undefined` 不发奖并恢复按钮；`show()` reject 显示友好提示且可正常开局；无控制台错误。
- **后台配置与提审回执**：新建草稿 `V-20261229`（version_id `1639198`，基于 `1599115`）；上传 H5 zip（`artifactId=473993`，`h5PackageId=418625`，`h5VersionId=1055608`，`archive_preflight violations=[] warnings=[]`）；绑定 main 槽位 `package_id=1055608`；`update-h5-package-orientation` 将草稿方向从上传默认 0 修正为 1（portrait，读回 `screen_orientation=1`）；`get-module package` 读回 `miniapp_ad_enabled=false`（revision `1639198`）→ `save-changes` dry-run → `--yes`（`updated_fields=["miniapp_ad_enabled"]`、`stale=[]`）→ 回读 `miniapp_ad_enabled=true`（revision `1639198`，`package=h5`）。H5 接口无独立“发布说明”字段，本次更新说明记录于本文件；`prepare-review-snapshot` `status=ready`、`revision=1639198`；`precheck-review` `preaudit_status=passed`、`preaudit_passed=true`、`blockers=[]`（warning 仅 `QUALIFICATION_FACTS_UNCONFIRMED`）；`submit-review --yes` 回执 `audit_id=1639198`、`version_id=1639198`、`status=reviewing`；`get-version` 回读 `V-20261229` 状态 `reviewing`（`review_submitted` 日志），线上版本仍为 `V-20261226`（`online`）。**上线现状：未上线，等待审核通过后发布；当前线上无广告收益。**

### 小红书小工具
- 适配构建：`node tools/build-xiaohongshu.mjs --build` → `dist/xiaohongshu/`（75 文件 5.18 MiB）与 `dist/yikouqiusheng-xhs-1.0.0.zip`（3,434,731 B）。
- 关键改动：Vite IIFE 经典脚本（`vite.xhs.config.ts`，无 `type=module`）；`src/xhs/{audio,assets,atlas,gltf}.ts` 替换 fetch/WebAudio/GLTFLoader.load：音频清单与图集 JSON 由 `data.js` 注入，模型以 base64 分块（`models-data-1/2.js`，每条解码后 <1MiB）经 `GLTFLoader.parse` 解析；音频仅 MP3、HTMLAudio 小池播放；移除 manifest、Service Worker 注册、Fullscreen、PWA 提示；index.html 加 `<link rel="icon" href="data:,">` 避免 favicon 404。
- 审计：`python …/audit_artifact.py dist/xiaohongshu` → `PASS: 75 file(s), 0 warning(s)`；zip 审计 PASS（1 warning：3.28MiB 高于建议 2MiB，低于 10MiB 硬限）。
- 无头验收：`node tools/verify-adapter.mjs dist/xiaohongshu` → 390×844 / 320×568 全流程通过，`errors: none`。
- 素材与上传：图标 512×512 PNG（30,243 B）、封面 600×800 JPG（3:4，70,853 B）；zip fileId `red_app/twNh3clBthUxp37KCX_DGpu4Ihn2ONgKwGwJRPPUU53YUPg.zip`（md5 `e96e03854dccd90b641a73ea72269c7d`）；图标 fileId `red_skill_tool_image/MciHRlT8CUuDyuLld2e7jWf4UGE9FlgDTwiuLO5DZdZcV6M.png`；封面 fileId `red_skill_tool_image/746s-SNjkpUu_fUZ7_rU8EFQJsrdWjg4gGxcLVneiwWBs6Q.jpg`。
- 预览：`redapp preview --confirm` 成功，appId `6b2fe798261c1b00159eb97d`，二维码 `dist/xiaohongshu-publish/preview-qr.png`，预览链接 `xhsdiscover://miniTool/6b2fe798261c1b00159eb97d_develop?xhsMpScreenMode=full`；已通过主对话回传二维码与步骤。
- 送审准备：`dist/xiaohongshu-publish/submit.json`（名称「一口求生」4/14，简介「60秒躲刀抢食的3D小游戏」13/14，类目 `casual_game`，无额外权限，版本 1.0.0）；`submit --dry-run` 通过（planHash `e24c753e0bbabd36eddd30136c08ed7edf12998ab7665d58107387594f498c0b`）。
- 送审：用户已扫码确认预览并明确回复「预览通过，可以送审」；已执行 `redapp submit --source thirdAgent --agent --file "dist/xiaohongshu-publish/submit.json" --confirm "e24c753e0bbabd36eddd30136c08ed7edf12998ab7665d58107387594f498c0b"` 成功，回执 `status: submitted`、appId `6b2fec84261c1b00159eba0c`、version `1.0.0`、status `1`「审核中」；`redapp status` 回查 `status=1`「审核中」、`rejectReason=""`。

### 抖音小站
- 源码：`src/douyin/{main,engine,overlay,feed,detail,ui}.ts` + `src/douyin/lib/{safe-layout,pointer-coordinates}.js`；构建 `vite.douyin.config.ts`（Three.js r160 来自 `vendor/three160`，xhs 离线资源模块别名，多入口 `main.js` / `scenes/feed.js` / `scenes/detail.js`）→ `node tools/build-douyin.mjs --build`。
- 适配要点：Feed 与详情拆分为独立场景文件；Feed 仅单次点击（点桌面团子蹦跳反馈、点自绘「开饭！进入挑战」调 `dy.enterDetail()`）；详情完整玩法（拖动奔跑/外圈冲刺/轻点扑跃、暂停/继续/重开、60 秒结算、返回主页）；3D 世界由 `Stage` + 原 `HumanRig/BirdRig/FoodView/Markers/Vfx` 渲染；HUD 画在独立离屏 2D Canvas 再以 `CanvasTexture` + 正交相机叠加（不对主 WebGL 画布取 2D 上下文）；`safe-layout` 计算安全区与避让区，按钮居中避让；模型/图集/音频全部离线（无网络请求）；`dy.deferFeedReady()` 首帧后 ready；`dy.watchSafeArea` 重排；`dy.onLifecycleChange` 切页/前后台暂停恢复；`pagehide` 释放；WebGL context lost 处理；字体 `fonts/NotoSansSC-Subset.ttf`（OFL）。
- 静态校验：`douyin-interact-bridge-cli check dist/douyin --json` → `ok:true`、`errors: 0`；warnings 13（localStorage、动态 RegExp、CanvasGradient 透明端点、离屏 Canvas 初始化数量、Three 内部 compile 扫描、SDK 合同未覆盖的 API 探测等，均不影响运行）。
- 无头自检：
  - 最终 ZIP `dist/douyin-interact.zip`：`preview --scene feed --dpr both --actions …` → `startup/round_trip/actions` 全部 passed；DPR1 与 DPR2 均 passed（DPR2 `effective_pixel_ratio=1.5`）；`--scene detail --dpr 1` 详情冷启动 passed；所有阶段画面非黑/非纯色门禁通过。
  - 操作用例：Feed 点击自绘入口 → 详情开饭 → 拖动团子 → 暂停 → 继续 → 返回 Feed 再进详情。
- 上传与投稿：`upload --title 一口求生 --cover dist/douyin-cover.jpg --first-screen <同版首屏>` → task_id `7723620903376079652`、app_id `ttbc16caab233e738621`、版本 `0.0.1`、首屏样式校验 stage 3 通过；在门户确认《抖音小站服务协议》并点击「发布到抖音」；`status` 回读 `publish_status=2`「已投稿」，`published_at=2026-12-26T16:25:51.746Z`。

### GitHub / Cloudflare Pages
- 仓库：https://github.com/FunkyGod/yikouqiusheng （MIT，作者 FunkyGod）；`main` 分支；包含源码、`assets/`、`docs/`、`docs/screenshots/`、`tools/`、`vendor/`、`scripts/`、`tests/`、`LICENSE`、`README.md`。
- 脱敏：未包含 `node_modules/`、`dist/`、`.scratch/`、`public/audio/`、`public/models/`、日志、本机用户目录路径、邮箱或凭据；已扫描确认。
- Cloudflare Pages：项目 `yikouqiusheng`，连接 GitHub `FunkyGod/yikouqiusheng` main，构建命令 `npm run build`，输出目录 `dist`，`NODE_VERSION=22`；部署 `b0dd2dbf`（最终提交 `553a77b`）成功；自定义域 `yikouqiusheng.funkygod.vip`（CNAME → `yikouqiusheng.pages.dev`，proxied）HTTP 200 且返回游戏首页。

### B站 Toy
- 预检包：`dist/bilibili-toy/`（163 文件，7,302,751 B；入口 `index.html` 11,675 B ≤1MB；含压缩音频与模型；移除 TapTap 宿主桥/清单，保留 `sw.js` 避免 404）；封面 `dist/bilibili-toy-cover.jpg`（1200×900，144,425 B）。
- 本地验证：`node tools/verify-adapter.mjs dist/bilibili-toy` → 390×844 / 320×568 全流程通过，`errors: none`；入口体积与图片尺寸预检通过。
- **阻塞**：账号「猫咪不吃愚」此前已确认不在 Toy CLI 白名单（`TOY_AUTH_DENIED`），本次未重复授权/登录/上传；待官方资格审核通过后执行 `toy login` → 预览 → `toy create`。

## 基线验收
- `npx tsc --noEmit`：通过（含抖音适配 TS 源码与声明）。
- `npm test`：47/47 通过（纯逻辑模拟测试）。
- 主版本 `dist/` 未改动，仍可独立静态托管游玩。
- 各适配包无头验收：TapTap Play、小红书、B站 Toy 适配包均通过 390×844 与 320×568 全流程；抖音最终 ZIP 通过 DPR1/DPR2 用例与详情冷启动。

## 用户需操作 / 阻塞
1. **TapTap 开发者平台**：版本 `V-20261226`（audit `1599115`）、AI 声明（audit `542208`）、隐私声明（audit `48102`）、适龄 8+ 均审核中，等待平台结果；若被驳回按 `get-version` 的 `status_reason` 修复后重新提审。
2. **抖音小站**：已投稿（`publish_status=2`），等待平台审核与上 Feed；可在创作者中心「内容管理」核对实际发布状态。
3. **小红书小工具**：已发布（appId `6b2fec84261c1b00159eba0c`，v1.0.0，status=2「已发布」，rejectReason 为空）。
4. **B站 Toy**：等待账号「猫咪不吃愚」的 Toy CLI 白名单/资格审核结果；包已备好，未重复授权。
5. **TapTap Play**：已上线；平台自检仅提示沙箱 iframe 中 serviceWorker 注册失败（warn），不影响游玩。

### 2026-12-27 03:00（北京时间）回查：TapTap 开发者平台已上线

- TapTap 开发者平台：`get-version` 回读 app `1216336` 版本 `V-20261226`（version_id `1599115`）`status=online`「已上线」，日志 `review_approved` + `published` 时间 1798303542（北京时间 2026-12-27 00:45:42）；商店页 https://www.taptap.cn/app/1216336 HTTP 200。
- 小红书小工具：appId `6b2fec84261c1b00159eba0c` 仍 v1.0.0 status=1「审核中」，rejectReason 为空。
- 抖音小站：task `7723620903376079652` 仍处理成功/已投稿（v0.0.1）。
- TapTap Play、Cloudflare Pages、GitHub 均 HTTP 200。

### 2026-12-27 15:00（北京时间）回查：小红书小工具已发布

- 小红书小工具：redapp 实时查询 appId `6b2fec84261c1b00159eba0c` v1.0.0，`status=2`「已发布」，`rejectReason` 为空。
- 抖音小站：task `7723620903376079652` 仍处理成功/已投稿（v0.0.1），无新增驳回或异常。
- TapTap 开发者平台商店页 https://www.taptap.cn/app/1216336 HTTP 200；TapTap Play、Cloudflare Pages 均 HTTP 200。
- 至此《一口求生》主要平台均已上线/发布；仅 B站 Toy 受账号 Toy CLI 白名单限制（`toy_status` 仍 `logged_in=false`），等平台资格审核。

### 2026-12-27 18:00（北京时间）回查

- 小红书小工具 appId `6b2fec84261c1b00159eba0c` 仍 status=2「已发布」；抖音小站 task `7723620903376079652` 仍已投稿（v0.0.1）；TapTap、Cloudflare 均 HTTP 200；B站 Toy 仍 `logged_in=false`。

### 2026-12-27 21:00（北京时间）回查

- 各平台无变化：小红书已发布，抖音已投稿，TapTap/Cloudflare 正常；B站 Toy 不发布。

### 2026-12-28 00:00（北京时间）回查

- 各平台无变化：小红书已发布，抖音已投稿，TapTap/Cloudflare 正常；B站 Toy 不发布。

### 2026-12-28 18:00（北京时间）回查

- 《一口求生》各平台无变化：小红书已发布，抖音已投稿，TapTap/Cloudflare 正常；B站 Toy 不发布。

### 2026-12-29 22:09（北京时间）TapTap 开发者平台激励视频广告接入·提审

- 仅 TapTap 开发者平台 H5 包注入可选激励视频入口（每日 1 次「护胃盾」，完整观看才发奖；失败/取消/无 SDK 降级），其它平台包与主版本未改动、无广告代码。
- 新包 `yikouqiusheng-h5.zip` 5,436,404 B（sha256 `c91296c6da05ad44c170d579c612d75d77020e4a94e1686d3be5aa4531ff0871`，165 文件），已上传并绑定；草稿 `V-20261229` 方向回读 `screen_orientation=1`，`miniapp_ad_enabled` 回读 `true`。
- `development integrate ads --check`：`config.ads.status=active`、`selected_space_id=1065042`（竖屏广告位；横屏位 1065044）。`precheck-review`：`preaudit_status=passed`、`blockers=[]`。`submit-review`：`audit_id=1639198`、`version_id=1639198`、`status=reviewing`。
- 线上仍为 `V-20261226`（online，无广告开关/无广告代码）；**新版本审核中，尚未上线，不宣称已产生广告收益**。


### 2026-12-30 07:35（北京时间）回查

- 《一口求生》TapTap 开发者平台 V-20261229（audit 1639198，含激励视频广告）已上线；小红书已发布；抖音仍已投稿；站点正常。
