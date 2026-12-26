# 《一口求生》美术制作规范

2026-12-26 · 老周 v003 · 团子与道具 v002 · 暖夜厨房与界面图集 v002 · 依据 [游戏策划案 v0.3](game-design.md) 第 2、4、5、6、8、9、10 章

首版要让玩家在静音、灰度、单手操作的条件下，一眼看懂**左边举宽刀就跑出圈，右边拉细叉就侧移或扑跃**。桌上只保留一只鸟、一份可见食物和当前预警。每局 60 秒，3 颗心扣完提前结束。当前已交付原画、界面样稿、18 个 GLB（含 7 个环境分件）和四套 PNG + JSON 图集。下文第 3 节列生产预算，第 6 节列实际交付和测试结果。

## 1 · 原画索引与取舍

**当前方向为桃心翠羽与暖夜厨房。** 原画、建模和动作都要保留可爱、漂亮的气质。重要角色先做多个不同轮廓的方案，再并排比较表情、配色、动作和小屏可读性。定稿要在实际蒙皮模型上复看，原画的绒毛质感可用顶点色和大块羽片概括。

| 比选 | 左 A | 中 B · 采用 | 右 C |
|---|---|---|---|
| 团子 | 奶糖糯米团很软萌，扁身和低头冲刺姿态接近 | 桃心翠羽的奶油脸衬出明亮眼神，蓝翼和金尖双瓣在木桌上醒目，短尾不妨碍看脚底落点 | 星夜羽精灵的蓝紫长尾优雅，细长顶羽、尾羽在小尺寸时容易和残影混在一起 |
| 老周 | 玩偶的闭眼笑亲切，视线方向难读 | 蓬松短卷发、挑眉、圆嘴和白色煎蛋绣贴，让他看上去惊讶又好奇。大眼睛能指明他正看向桌面 | 圆框眼镜很有生活感，但镜框与眉毛在小屏上容易叠在一起 |

**模型保留项**　团子以连续曲面连接心形奶油脸和梨形身体，青绿双瓣向两侧舒展，翼端渐变至蓝紫，双侧各有两枚金色水滴斑，待机时歪头。老周围裙用柿子橙，嘴巴做成小圆形，刀叉靠宽窄和动作读招。面包用柔和的撕边，饼干和金蛋糕加大圆角。暖杏色木桌衬出团子，星星灯只放在身后，避免与金蛋糕的前景星屑混淆。

| 文件 | 像素 | 本轮采用的设计 |
|---|---:|---|
| [团子三案](../assets/concept/tuanzi_directions.png) | 1774×887 | 采用中间 B 的羽色、轮廓和歪头姿势。 |
| [老周三案](../assets/concept/zhou_directions.png) | 1774×887 | 采用中间 B 的卷发、神情和围裙。 |
| [暖夜厨房](../assets/concept/table_cute.png) | 1086×1448 | 新版光色和亲和力参考。团子在画中放大，双瓣方向和脸型按角色 B 稿。 |
| [开场样稿](../assets/concept/hud_cute.png) · [可编辑版](../assets/concept/hud_cute.html) | 1080×1920 | 可爱版开局 1 秒教学。保留上方计时和底部身法状态。 |
| [团子近景](../assets/concept/tuanzi_3d.png) | 960×960 | 当前角色外观基准。薄荷青渐变至孔雀蓝，双瓣羽冠，奶油脸，粉杏脸颊，墨蓝双高光眼睛，翅上两点浅金。星芒仅用于展示。 |
| [3D 动作与食物总览](../assets/concept/cast_board.png) | 1680×1960 | 实际绑定工程逐姿势渲染。上两排老周起手和触桌，中两排团子，末排为 4 种首发和 2 种扩展食物。 |
| [小屏剪影检查](../assets/concept/tuanzi_320.png) | 320×64 | 固定俯视，依次为待机、跑、冲、跃、受击。检查双瓣羽冠、橙嘴、足部与展开双翼。 |
| [老周与两件工具](../assets/concept/zhou_tools.png) | 1672×941 | 微胖圆脸、粗眉、短发胡茬、卷袖和围裙。右侧独立件给出木柄、两颗铆钉、宽刃与四齿叉。旧稿用于工具结构参考，表情以新 B 稿为准。 |
| [团子与四个姿势](../assets/concept/tuanzi.png) | 1774×887 | 两瓣顶羽、奶油脸颊连到肚皮、短尾和橙嘴。右上两姿区分碎步和贴地冲刺，下排用于扑跃和啄食。 |
| [首发食物四宫格](../assets/concept/food_mvp.png) | 1254×1254 | 依次为左上面包、右上饼干、左下米粒、右下金蛋糕。孔隙用贴图概括，不逐孔建模。 |
| [深夜餐桌场景原画](../assets/concept/table_portrait.png) | 1086×1448 | 首版 3:4 构图，保留作预警位置参考。 |
| [慢刀教学画面](../assets/concept/hud_portrait.png) · [可编辑版](../assets/concept/hud_portrait.html) | 1080×1920 | 9:16，第 2.9 秒，首刀预警中。可编辑版和场景原画放在同一目录，本机浏览器打开即可。 |

**从静帧到实机**　采用可爱的圆形剪影，团子要有漂亮的羽色和清亮的眼神。当前外观以 3D 近景和动作总览为准。老周采用圆脸、抬眉、红脸颊和煎蛋围裙，保留粗眉、胡茬、卷袖与双工具。场景插画为展示角色细节有意放大团子，实机按青色和 10–12% 屏宽校准。慢刀起手继续举过头，始终让刀面朝向镜头。图中的多道红圈示意收缩轨迹，实机只保留固定外边和一条运动内圈。静帧里的鸟、木桌和预警已画在一起，原图不进游戏包，实机逐层重建。

## 2 · 风格、配色和镜头

深夜家中餐桌，圆润的手工软陶感，几何体大块分色。老周以为来了只小虫，动作有重量，表情带喜感。团子挨打时压扁回弹、掉羽毛、冒星星，无伤口和血迹。左上方暖光照向桌面和脸，右后冷轮廓光勾出团子，低对比木纹避免与判定线竞争。衣纹、胡茬、食物孔隙只保留手机上能读出的层次。

| 区域 | sRGB 颜色 | 形状和明度 |
|---|---|---|
| 背景、桌垫 | `#1E3A3F`、`#2A6F6B` | 柜门与窗框压暗，桌垫只露窄边 |
| 老周、木桌 | 围裙 `#D9772B`、T 恤 `#F2E3C6`、暖木 `#C89F6E` | 暖色大体块，金属只在刃口和叉尖出锐利高光 |
| 团子 | 主体 `#2EC4B6`、腹部 `#FFF3D6`、嘴脚建议 `#F58A32` | 深眼带一点高光，阴影留在地面 |
| 快刀、慢刀 | `#FF9F1C`、`#E63946` | 实心胶囊闪两次、粗虚线大圆加收缩内圈。前 3 次各显示相应标签 |
| 金蛋糕 | `#FFD166` | 四角星、细光柱和剩余时间环共同标示，其他食物不加金色光柱 |

固定透视，策划初值俯角 35°、垂直视场 45°。当前 MVP 为覆盖活动区四角采用俯角 52°、9:16 垂直视场 46°。按 1080×1920 构图，20:9 优先向上下延展环境。先校准可活动区四角，再摆老周，严格保留脸、两手、两工具。预警时镜头固定。落空短震不超过屏高 0.6%，命中最多 1.2%。

- 顶部 0–6% 放左侧分数、连击、口味、躲避点，中间倒计时，右侧三颗心和暂停。最后 10 秒计时放大 1.3 倍并变红。
- 老周占 6–42%，肩宽约屏宽 80%，头部目标 10–24% 屏高。工具起手衔接区 34–44%。刀面宽约屏宽 20%，叉长约 18%。
- 觅食区目标为屏幕宽 8–92%、高 44–88%。桌面以外摆牛排盘、玻璃杯、餐巾和盐瓶。团子默认 3/4 俯视，移动朝向速度方向，头部尽量保留约 30° 侧脸给镜头。
- 88–96% 左下只显示冲刺与扑跃的径向冷却，各约屏宽 8%，最下 4% 留给系统手势。拖动时才画摇杆双环。320 px 宽实机用响应式布局，关键字至少 16 px，图标至少 24 px，次要信息可移行，避免整体等比缩小。

## 3 · 资产清单和预算

P0 为首发，P1 为扩展，P2 为后续可选。三角面按应用修改器并三角化后的单件上限统计。贴图为单张边长上限，默认正方形。角色、场景、道具使用 GLB，图标、贴花和粒子用 PNG 图集与 JSON 切片表。高亮和冷却环在引擎中绘制。

| 优先级 | 资源 ID 与数量 | 三角面 / 件 | 贴图 | 制作重点 |
|---|---|---:|---|---|
| P0 | `chr_zhou` ×1 | 12,000 | 1024 | 腰以上，2 材质以内，袖口、腋窝与肘部预留弯曲环 |
| P0 | `prp_cleaver` ×1 | 600 | 两工具共用 512 | 矩形刀面、倒角、木柄，柄心为原点 |
| P0 | `prp_fork` ×1 | 900 | 同上 | 四根齿留出负空间，柄心为原点 |
| P0 | `chr_tuanzi` ×1 | 4,000 | 512 | 1 材质，脚底中心为原点，半径 4 单位，顶羽纳入轮廓 |
| P0 | `food_bread`、`food_cookie` 各 1 | 240、300 | 食物共用 512 | 不规则撕边、方块带 2–3 个巧克力点 |
| P0 | `food_rice`、`food_cake` 各 1 | 128、300 | 同上 | 细长白米、金色方糕。底部中心为原点，长边先试 4–6 单位 |
| P0 | `env_table`、`env_mat` 各 1 | 400、200 | 桌面 1024、边垫 512 | 桌面法线向上，桌边倒角，边垫避开活动范围 |
| P0 | `env_plate`、`env_glass`、`env_napkin`、`env_salt` 各 1 | 600、300、120、200 | 共用 512 | 盘含牛排，玻璃以浅色高光模拟，省去折射 |
| P0 | `env_kitchen` ×1 组 | 2,000 | 1024 | 吊灯、窗框、橱柜合批，远景烘焙 |
| P0 | `fx_fast`、`fx_slow` 各 1 | 2 | 程序绘制 | 平面局部坐标算胶囊和圆，边界内侧抗锯齿 |
| P0 | `fx_atlas` ×1，共 8 片 | 每粒 2 | 共用 512 | 羽毛、灰尘、星星、碎屑、闪光、残影、地影、光柱 |
| P0 | `ui_atlas` ×1，16 枚图标 | 每图 2 | 共用 1024 | 满心、空心、破心、暂停、时钟、躲避点、冲刺、扑跃、四种食物、快刀、慢刀、音效、震动 |
| P0 | `ui_panels` ×1 套（8 格九宫格）、`ui_tutorial` ×1 套（6 条教学 + 2 枚辅助） | 每九宫格 18 | 各 512×256（合计 512×512） | 开始/暂停/结算面板、提示胶囊、主次按钮、快慢刀标签；六条教学手势残影；文字全部实时排版 |
| P1 | `food_cheese`、`food_jam` 各 1，状态图标 2 枚 | 300、200 | 扩展食物及 UI 各自图集 | 双孔黄块和红果冻滴，加速尾迹与护盾泡泡。另加独立双臂合击层 |
| P2 | 皮肤 1 套、替换场景 1 套作估算 | 沿用对应上限 | 沿用对应上限 | 复用骨架、挂点和预警色 |

预算按 1 人、2 工具、1 鸟、1 食物和全套环境计算，静态可见物与角色合计最多 **21,620 三角面**，另留 UI 和粒子余量。基础色用 sRGB，粗糙度、金属度与 AO 按线性空间合并打包，尽量用顶点色。移动端以单主光、烘焙背景和接触阴影起步，真机测过再加实时阴影。

## 4 · 坐标、骨骼与动作

### 坐标和命名

- 暂定 1 桌面单位 = 1 cm。Blender 以米建模，桌宽 1 m，Z 向上，角色正面朝 −Y。glTF 为右手系，导出后 +Y 向上、+X 向屏幕右、+Z 向镜头。桌面左远角为逻辑原点，桌中心为场景原点。逻辑坐标 `(x,z)` 对应 GLB 场景米坐标 `((x-50)*0.01, 0, (z-50)*0.01)`。以逻辑单位运行的引擎只在导入根节点换算一次。
- 桌面 x/z 均为 0–100，可活动区 x 10–90、z 8–90，团子出生 (50,78)。食物在 x 16–84、z 18–86。桌面原点在台面中心，老周原点在腰部中轴。食物与鸟各用独立地影。
- 文件与动作小写英文下划线。源文件如 `chr_zhou_v003.blend`，发布固定 `chr_zhou.glb`。骨骼后缀 `.L/.R` 用解剖学左右，动作直接写工具名。屏幕左菜刀绑 **hand.R → grip.R**，右餐叉绑 **hand.L → grip.L**。两件工具局部 +Y 从柄指向工作端，+Z 朝正面，分别保留 `edge` 和 `tip` 落点节点。避免负缩放镜像。
- 每顶点最多 4 根骨骼，权重归一，未绑定顶点为零。先应用旋转和缩放，再绑骨。控制器、约束和 IK 仅留源文件，导出烘焙的变形骨、挂点及其必要父级。角色根骨无水平位移。位移、判定和中断由游戏时钟驱动。

### 老周 · 17 段（原有 9 段，新增 8 段）

预算 32 骨以内。主链 `root → pelvis → spine → chest → neck → head`，双臂各 `clavicle → upper_arm → forearm → hand → grip`。拇指和并指握拳简化，眉、眼、下颌做表情。双手 IK 独立，前倾配合伸臂，拉伸最多 1.3 倍。试装四角先看头顶和肘部，若够不到，优先调整肩位和工具握距。

| 动作 | 表演和衔接 |
|---|---|
| `zhou_idle` | 呼吸循环，瞳孔跟鸟，双工具停在胸前 |
| `fork_windup` → `fork_strike` → `fork_recover` | 仅画面右臂后拉，餐叉横到耳侧，叉尖一闪，贴桌刺出，银残影 0.06 s，收回 |
| `cleaver_windup` → `cleaver_strike` → `cleaver_recover` | 肩抬、身体后仰、画面左手举刀过顶，全身前压竖劈，风压 0.10 s，收回 |
| `cleaver`、`fork` 各增 `strike_near`、`recover_near`、`strike_far`、`recover_far` | 近档屈肘收肩，远档肩膀前送。三档共用起手，中档保留原名，详见第 6 节 |
| `zhou_react` | 收招上叠加表情，落空皱眉撇嘴，命中抬下巴。共用动作，以眉口姿势权重区分 |
| `zhou_put_away` | 58.5 s 停止新起手，已发攻击先落完，再放工具喘气，60.0 s 转结算 |

**命中同步**　按阶段 0/1/2/3 依次使用快刀 0.75/0.68/0.62/0.55 s、慢刀 1.40/1.30/1.20/1.10 s。起手瞬间锁定，出手接触帧对齐 `t0 + windup`。最后一段挥动放在前摇末尾，残影不增加判定延迟。每刀只在接触帧判一次。预警和碰撞读取同一组数据，快刀从 (64,0) 到锁定点画半宽 7 的胶囊，慢刀以锁定点画半径 28 的圆。手的视觉偏移上限 12，不能带动判定。按桌面与工具、预警、地影、食物与鸟、HUD 顺序合成，预警始终露出。

### 团子 · 9 段

预算 18 骨以内。主链 `root → body → head → beak`，另设两侧眼、翼根与翼尖、大腿与脚、尾和顶羽。眼嘴硬区单骨主导，翼根和颈部过渡涂权重。缩放只作用于表现骨，碰撞中心不随压扁或展翅变化。

| 动作 | 时间与姿势 |
|---|---|
| `bird_idle`、`bird_run` | 眨眼歪头循环，奔跑前倾碎步、半张翼，按速度调步频，满速 48 单位/s |
| `bird_dash` | 0.18 s 移 22，后掠、拉长、短残影，无无敌。过程中不吃，结束时检查拾取，随后冷却 2.2 s |
| `bird_jump_up` → `bird_air` → `bird_land` | 0.05 + 0.25 + 0.05 s，最远 18。下蹲蹬地、扑翼离影、着地扬尘。仅 0.05–0.30 s 免快刀，全程不免慢刀。地影变淡变小，落地检查拾取并开始 3.5 s 冷却 |
| `bird_peck` | 只叠加头嘴，拾取半径 10，食物立即消失，0.10 s 后跳分，跑步不断 |
| `bird_hit` | 取消身法，压扁、回弹，0.6 s 可控闪烁。快刀掉 6–8 羽和 3 星，慢刀按策划 §8.1 掉 10–12 羽和 5 星 |
| `bird_end` | 耗尽心时坐倒、眼睛转圈，时间到仍存活时用待机叠加抬头姿势 |

食物不带骨骼。落下 0.35 s，先出地影，落地才可吃。前 3 份依次面包、饼干、米粒。金蛋糕倒计时 4.5 s。被击中立即移除当前食物，0.8 s 后开始下一份刷新，同帧先判攻击。策划 §6.2、§9.1 和 §9.4 已统一金蛋糕首刷下限为 **12 s**。

## 5 · 工具链和交付

| 阶段 | 工作和交付目录 |
|---|---|
| 1 原画 | Cindy Art 生成角色、食物和场景，保存 PNG 到 `assets/concept/`。界面用 HTML/SVG 按屏幕基准排版。PixelForge 留作像素衍生素材备选。 |
| 2 白模与低模 | 在 Blender 4.2.16 LTS 建 1 m 桌面、固定相机、角色与工具，保存到 `assets/models/`。Sculta 可做刀叉硬表面初模并导出 GLB，进 Blender 后统一尺寸、拓扑、法线与握点。 |
| 3 绑定与动画 | `assets/rigged/` 存含蒙皮和动作的角色工程，`assets/anim/` 存片段时长、挂点与导入检查。Blender 以 100 fps 标关键帧，精确到 0.01 秒。游戏按时间采样，目标 60 FPS。 |
| 4 导出 | `assets/export/` 仅收运行时文件。角色各一份 GLB 2.0，内嵌蒙皮、材质和按名分离的动画。工具、食物各一份独立 GLB。静态环境合并为 `env_dinner.glb`。贴图内嵌，UI 和特效图集独立。后续自动检查脚本放 `assets/scripts/`。 |
| 5 验收 | 空场景重导 GLB 并在目标引擎实测。核对缩放、朝向、骨骼、权重、独立动画数、接触帧、握点和循环首尾。角色文件不夹带灯光、相机或测试物。 |

## 6 · 实际交付与引擎接入

模型在 [assets/export/](../assets/export/) 中。角色源文件在 [assets/rigged/](../assets/rigged/)，环境、工具和食物在 [assets/models/](../assets/models/)。使用 [老周 v003](../assets/rigged/chr_zhou_v003.blend)、[厨房 v001](../assets/models/env_dinner_v001.blend)，其余模型使用同名 `_v002.blend`。旧角色源稿保留供比较。颜色由 `COLOR_0` 顶点色提供，不需要额外纹理。角色各用 1 个蒙皮网格，导入时保留顶点色。动作名称、骨骼通道、时长和挂点见 [cast.json](../assets/anim/cast.json)，逐文件统计见 [cast-validation.json](../assets/anim/cast-validation.json)。

| 模型 | 三角面 | 动作或挂点 |
|---|---:|---|
| [老周](../assets/export/chr_zhou.glb) | 9,942 | 23 骨，17 段。待机、刀叉各 1 段起手和 3 对挥击与收招、反应、收刀 |
| [团子](../assets/export/chr_tuanzi.glb) | 3,968 | 16 骨，9 段。待机、拖动跑、外圈冲刺、轻点扑跃三段、啄食、受击、结束 |
| [菜刀](../assets/export/prp_cleaver.glb) | 356 | 画面左，`grip.R`，刀刃中心 `edge` |
| [餐叉](../assets/export/prp_fork.glb) | 652 | 画面右，`grip.L`，齿尖中点 `tip` |

| 游戏 ID | 文件 | 名称与稀有度 | 分数 | MVP / 完整权重 | 三角面 |
|---|---|---|---:|---|---:|
| crumb | [food_bread](../assets/export/food_bread.glb) | 面包屑 · 普通 | 10 | 55% / 50% | 240 |
| biscuit | [food_cookie](../assets/export/food_cookie.glb) | 饼干屑 · 普通 | 15 | 27% / 24% | 252 |
| rice | [food_rice](../assets/export/food_rice.glb) | 米粒 · 少见 | 25 | 15% / 12% | 120 |
| golden | [food_cake](../assets/export/food_cake.glb) | 金黄蛋糕屑 · 传说 | 100 | 3% / 2% | 260 |
| cheese | [food_cheese](../assets/export/food_cheese.glb) | 芝士粒 · 稀有 | 40 | 未启用 / 8% | 176 |
| jam | [food_jam](../assets/export/food_jam.glb) | 草莓酱滴 · 史诗 | 60 | 未启用 / 4% | 174 |

**Three.js r180 接入**　GLTFLoader 会将 `grip.R` 和 `grip.L` 读成 `gripR` 和 `gripL`。工具场景直接作为对应骨的子节点，保留本地单位变换。游戏单位按厘米时，角色外层统一放大 100 倍，子工具不再放大。中档工具触桌样例以角色原点为基准，分别为菜刀 (0,0,42) cm、餐叉 (0,0,47) cm。示例见 [Three.js 加载测试](../assets/scripts/test-cast.mjs)。

- 快刀 `fork_windup` 原长 0.69 秒，按阶段播放至 0.69 / 0.62 / 0.56 / 0.49 秒，再接 0.06 秒 `fork_strike`。慢刀 `cleaver_windup` 原长 1.30 秒，按阶段播放至 1.30 / 1.20 / 1.10 / 1.00 秒，再接 0.10 秒 `cleaver_strike`。起手段用原长除以目标时长作为播放速率，完整播放所有关键帧。两种出手均在末帧判定，收招分别 0.21 和 0.31 秒。
- 奔跑循环 0.32 秒，冲刺 0.18 秒，扑跃三段 0.05 / 0.25 / 0.05 秒。空中片段已含身体离地，外层只移动桌面坐标。啄食仅覆盖头嘴骨 0.15 秒，受击表现 0.28 秒，逻辑无敌 0.6 秒，不能锁操作。
- 芝士的两孔用深色面模拟，果酱用半透明材质。两种扩展食物、双刀合击均不在本轮 MVP 启用。

### 三档触桌动作

**不采用 1.7 倍的工具拉伸。** 远处用前倾和肩膀前送补距离，近处用屈肘收臂。工具保持原有握点、木柄粗细与刀叉比例。变体沿用原前摇和接触时刻，出手与收招必须成对播放。

| 起手时的距离 d | 挥击与收招后缀 | 刀刃样例深度 | 叉尖样例深度 |
|---|---|---:|---:|
| d < 38 cm | `_near` | 26 cm | 26 cm |
| 38 ≤ d ≤ 57 cm | 无后缀 | 42 cm | 47 cm |
| d > 57 cm | `_far` | 69 cm | 70 cm |

在 [humanRig.ts](../src/render/humanRig.ts) 中，老周未前倾的根节点位于逻辑 (50, −12)，取 `d = hypot(x - 50, z + 12)`，起手时按锁定点选档。例如远叉使用 `fork_windup → fork_strike_far → fork_recover_far`。样例深度以角色本地原点为基准，运行时再转体、前移、解算双臂，并把 `edge` 或 `tip` 对齐到目标的表现高度 0.12 世界单位。v003 工具等比缩放限制为 0.90–1.12。旧 v002 缺少变体，只能回退中档并沿用旧上限，发版时需同步刷新同名 GLB。

### 暖夜厨房与图集

实际加载 [env_dinner.glb](../assets/export/env_dinner.glb)，含下列 7 个具名网格，共 **3,136 三角面**，使用顶点色。分件与合件坐标一致，仅供独立替换，不重复摆入场景。MVP 的 1 世界单位代表 10 cm，环境根节点放大 10 倍，老周为构图放大 11 倍。道具位置与面数记录在 [environment.json](../assets/anim/environment.json)。

| 分件 | 三角面 | 摆放与外观 |
|---|---:|---|
| [env_table](../assets/export/env_table.glb) | 368 | 蜂蜜色圆角木桌，台面 Y = 0 |
| [env_mat](../assets/export/env_mat.glb) | 160 | 孔雀绿细边，中央镂空，完全避开可活动区 |
| [env_plate](../assets/export/env_plate.glb) | 592 | 左上奶油色盘、牛排与配菜 |
| [env_glass](../assets/export/env_glass.glb) | 272 | 右上冰蓝水杯，亮边模拟反光 |
| [env_napkin](../assets/export/env_napkin.glb) | 92 | 左下叠放杏色餐巾 |
| [env_salt](../assets/export/env_salt.glb) | 168 | 右下青盖盐瓶，和餐巾均在活动区外，竖屏可能裁切 |
| [env_kitchen](../assets/export/env_kitchen.glb) | 1,484 | 深青橱柜、暖星吊灯、月牙窗与三色罐 |

图集用透明 PNG。JSON 以左上为原点，读取 `frames.<名称>.frame` 的 `x,y,w,h`，单位为像素，不旋转、不裁边。下表按从左至右、从上至下排列。

| 交付文件 | 尺寸与切片 | 名称 |
|---|---|---|
| [ui_atlas.png](../assets/export/ui_atlas.png) · [JSON](../assets/export/ui_atlas.json) | 1024²，16 格，每格 256² | `heart_full heart_empty heart_broken pause` / `timer dodge dash jump` / `crumb biscuit rice golden` / `fast slow sound vibration` |
| [fx_atlas.png](../assets/export/fx_atlas.png) · [JSON](../assets/export/fx_atlas.json) | 512²，8 格，每格 128²，下半留空 | `feather dust star crumb` / `flash trail shadow pillar` |
| [ui_panels.png](../assets/export/ui_panels.png) · [JSON](../assets/export/ui_panels.json) | 512×256，8 格，每格 128²，九宫格拉伸 | `panel_glass panel_pause panel_result pill_tutorial` / `btn_primary btn_secondary pill_slow pill_fast` |
| [ui_tutorial.png](../assets/export/ui_tutorial.png) · [JSON](../assets/export/ui_tutorial.json) | 512×256，8 格，每格 128² | `tut_drag tut_eat tut_slow tut_fast` / `tut_dash tut_jump tut_tap tut_move` |

[图集加载代码](../src/render/atlas.ts) 已接入三态心、暂停、时钟、冲刺、扑跃，以及羽毛、灰尘、星星、碎屑和闪光。其余切片可供后续替换。冷却、文字、摇杆保留动态排版，红圈与橙线仍由程序按判定实时画出。资源缺失时独立回退至原有几何场景、SVG 图标、CSS 面板和 Canvas 粒子。构建时 [同步脚本](../scripts/sync-assets.mjs) 把 GLB、图集和切片表复制到 `public/models/`。

**九宫格面板**　`ui_panels` 由 `loadPanelArt()` 按 JSON 逐格裁成 data URL，写入 CSS 变量；样式用 `border-image` 按切片拉伸，中文和数字由 DOM 实时排版。切片（图像像素）：`panel_glass / panel_pause / panel_result` 为 36，胶囊与按钮 `pill_tutorial / btn_primary / btn_secondary / pill_slow / pill_fast` 为 60；`meta.slices` 同步记录。接入位置：[style.css](../src/ui/style.css) 的 `.panels-art` 规则。覆盖开始页说明卡（`panel_glass`）、暂停框（`panel_pause`）、结算数据卡（`panel_result`）、教学提示条（`pill_tutorial`）、主/次按钮（`btn_primary / btn_secondary`）与快慢刀标签和药丸（`pill_slow / pill_fast`）。

**教学手势残影**　`ui_tutorial` 由 `loadTutorialArt()` 以 `background-position` 取格。六条提示沿用现有触发时机：0–2 秒拖动（`tut_drag`）、食物落下“碰到就吃”（`tut_eat`，对应现有 `tap` 图标）、第一次慢刀（`tut_slow`）、第一次快刀（`tut_fast`）、第二次慢刀推外圈冲刺（`tut_dash`）、第二次快刀扑跃越叉（`tut_jump`）；`tut_tap / tut_move` 为后续提示备用。提示条内的图标与条上方约 11.5u 的残影使用同一格贴图，残影带各自动画（拖动、脉冲、外扩、左右摆、前推、抛物线）。残影锚在提示条上方，底边保持在屏幕高度 44% 以上，不进入觅食区、不遮小鸟与红圈橙线；`test-dinner.mjs` 会断言这一位置关系。接入位置：[hud.ts](../src/ui/hud.ts) 的 `showTutorial()` 与 [style.css](../src/ui/style.css) 的 `.tutorial-art` 规则。

两套图集缺失时不会给根元素加 `panels-art` / `tutorial-art` 类：面板回到原有 CSS 渐变与圆角，教学提示回到内联 SVG 图标且不显示残影层；已用 `test-dinner.mjs` 在正常和断网两种情况下验证。

### 构建与复验

**复验**　在项目根目录用 Blender 4.2.16 LTS 执行以下命令。`build_cast.py` 会覆盖本版同名模型、绑定工程和动作表，手工改稿先另存。仅重建老周时在该命令末尾加 `-- --zhou-only`。环境和图集生成也会覆盖对应文件。只验证现有交付时跳过生成和渲染脚本。浏览器检查使用本机 Chrome。

```powershell
$blender = 'C:/Program Files/Blender Foundation/Blender 4.2/blender.exe'
& $blender -b --factory-startup --python-exit-code 1 -P assets/scripts/build_cast.py
& $blender -b --factory-startup --python-exit-code 1 -P assets/scripts/check_cast.py
& $blender -b --factory-startup --python-exit-code 1 -P assets/scripts/build_dinner.py
node assets/scripts/build-atlases.mjs
node assets/scripts/test-cast.mjs
node assets/scripts/test-reach.mjs
npm.cmd run build
node assets/scripts/test-dinner.mjs
npm.cmd test
& $blender -b --factory-startup --python-exit-code 1 -P assets/scripts/cast_board.py
& $blender -b --factory-startup --python-exit-code 1 -P assets/scripts/cast_board.py -- --small
& $blender -b --factory-startup --python-exit-code 1 -P assets/scripts/tuanzi_portrait.py
```

- Blender 重导、权重归一、动画采样、循环与接缝检查通过。Three.js r180 验证 10 个角色及道具模型、26 段动画及 6 个触桌样例。
- 按 21×21 网格覆盖活动区四角，每件工具验证 441 个落点。刀刃缩放 0.975–1.000，叉尖 1.000–1.080，各有近档 61、中档 109、远档 271 次。接触点到锁定表现目标的最大误差小于 0.001 cm。该结果针对采样点与当前角色尺寸。
- 浏览器检查合件与分件位置、桌垫逐三角面边界、资源正常和缺失时的显示。竖屏截屏见 [开场教学](../assets/concept/dinner_tutorial.png)、[开场](../assets/concept/dinner_mvp.png)、[慢刀](../assets/concept/dinner_slow.png) 和 [快刀](../assets/concept/dinner_fast.png)。桌面浏览器模拟不代表真机性能。下一步在中端安卓连续测试 20 局，目标平均 ≥55 FPS、最低 ≥45 FPS、输入到移动 <80 ms。
