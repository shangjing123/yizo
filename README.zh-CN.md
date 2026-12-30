<p align="center"><img src="docs/assets/studio.png" width="920" alt="映作工作台首页"></p>
<h1 align="center">映作 Yizo</h1>
<p align="center">一个本地工作台，串起内容创作、数字人试播和人工接管复盘。</p>
<p align="center">
  <img src="https://img.shields.io/badge/Yizo-1.1.0-5046e5?style=flat-square" alt="Yizo 1.1.0">
  <img src="https://img.shields.io/badge/macOS-Apple%20silicon-161a31?style=flat-square&amp;logo=apple" alt="Apple silicon">
  <a href="https://github.com/shangjing123/yizo/actions/workflows/ci.yml"><img src="https://github.com/shangjing123/yizo/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>
<p align="center"><a href="https://shangjing123.github.io/yizo/"><strong>在线体验</strong></a> · <a href="https://github.com/shangjing123/yizo/releases/latest/download/Yizo-macOS-arm64.zip"><strong>下载 Mac 版</strong></a> · <a href="https://github.com/shangjing123/yizo/issues"><strong>反馈问题</strong></a> · <a href="README.md">English</a></p>

> [!NOTE]
> 在线页展示真实界面和 34 秒合成样片，不收集密钥。自己的台词、附件和创作需求请在本机应用内使用。

> [!IMPORTANT]
> 当前为非商业体验版。云端生成可能计费，功能取决于模型权限。演示中的人物和声音由 AI 合成，商业场景、互动与试播指标为模拟数据。

## 映作是什么？

映作把内容创作和数字人直播放进一个本机应用。先做内容，再把台词交给虚拟主播小映，检查口型、手势和节奏，最后演练如何处理价格异议或售后客诉。

## 五个组件

| 组件 | 日常用途 | 运行位置 |
| --- | --- | --- |
| [映作首页](app/home.html) | 打开两个工作台，查看共享连接状态 | Mac 本机 |
| [内容创作](app/create.html) | 对话、图文创作、视频工具和原生编辑器 | 本机宿主及所选服务商 |
| [模型连接](app/shared.mjs) | 读取可用模型，支持用商品要点生成短稿 | AI Hub Max |
| [直播导播台](src/trial) | 主播朗读、口型、手势、片库和人工接管 | 本机 |
| [试播复盘](src/trial/Review.tsx) | 标注事件、核对介入次数和导出 CSV | 本机浏览器 |

## 在线体验与本机安装

| 功能 | 在线 | 本机 |
| --- | --- | --- |
| 查看产品 | 界面导览和实录 | 实际交互 |
| 输入台词、手势和片库 | 观看样片 | 自由输入、30 条场景片 |
| 模型接入 | 无 | 可选，使用自己的 Key |
| 人工介入与复盘 | 看界面 | 模拟操作、标注、失败样例导出 |
| 对外推流 | 无 | 无 |

## 环境要求

Apple 芯片 Mac、约 3 GB 可用磁盘空间、支持 WebGL 2 的浏览器。内置语音和试播不需要账户。云端功能需要 AI Hub Max 账户具备对应模型权限。

## 五分钟安装

1. 从 [Releases](https://github.com/shangjing123/yizo/releases/latest) 下载 **Yizo-macOS-arm64.zip**。GitHub 自动生成的 Source code 包不含运行组件。
2. 完整解压，双击「打开映作.command」。保留终端，访问 [映作首页](http://127.0.0.1:14317/)。应用未经过 Apple 公证，部分设备可能限制运行。
3. 点「进入导播台 → 快捷话术 → 四种手势连播 → 开口说话」，体验本机合成。
4. 如需云端创作，在首页连接一次 AI Hub Max Key。选择保存到 macOS 钥匙串后，重启将尝试恢复。仅本次使用可取消勾选。

### 从界面启动

从首页选「开始创作」或「进入导播台」。对话、生图、视频与 AI 写口播复用一份连接，图像或视频无权限时对应能力停用。可在「管理连接」移除密钥。

### 从命令行启动

在解压目录运行以下命令，按 Control + C 结束服务。

```bash
./打开映作.command --no-open
```

## 使用工作台

### 内容创作与原声重演

导入 UTF-8 TXT 或粘贴最多 20,000 字的台词，点「送到导播台」。点导播台的「内容创作」可带回原稿。需要图文或视频素材时，打开专业编辑器。核对授权与费用再提交外部模型任务。编辑器链接返回后可在工作台继续编辑。

「原声重演」可导入 0.5–90 秒、120 MB 以内的授权视频或音频，让小映根据声音重新出镜。只使用原声，按音量和频率估算口型。原人物、场景及动作不会保留。也可选择 350 字以内的台词合成，按音素驱动并加字幕。保持页面可见，完成后下载 720×1280 MP4 或 WebM。

### AI 写口播

在口播框输入核实过的商品信息，点「AI 写口播」并确认请求。生成的稿件先填入输入框，核对金额、门店、日期与限制后再发送。

### 数字人试播

按回车发送，Shift + 回车换行。长稿逐句合成，勾选「循环」后发出即整篇反复播报，可随时暂停、停止或人工接管。避免休眠和关页。尚未验证连续 24 小时运行。

预览下点「商品场景」可配图、设价、播放配乐和助播录音。场景内不显示固定百元券。纯净模式下，「主播动作」可切换挥手、举券、摊手和比心。道具券面固定为 ¥100。关闭「只播输入」可恢复系统演示。

### 人工接管与复盘

从「模拟事件」选「售后客诉」，在对应弹幕点「介入」，确认原因后由运营改稿、小映发声。播完点「恢复 AI 托管」，结束后导出完整复盘和失败样例。

每小时介入次数等于介入总次数除以有效试播小时数。同一次接管内的操作不重复计数，托管中手动插播、指令、动作各计一次。首场有预置数据，独立统计请选「开始新试播 → 从零开始」。

## 本地数据与输出

| 内容 | 保存位置 |
| --- | --- |
| 共享密钥 | 可选的 macOS 钥匙串或本次服务内存 |
| 创作工程、宿主状态 | `~/Library/Application Support/Popost与映场/` |
| 对话索引、复盘 | 当前浏览器本地存储 |
| 导出文件 | 浏览器下载目录 |

使用外部模型时，文字和相关素材会提交给所选服务商。对外分享前请检查导出数据。

## 许可与非商业用途

本次分发面向个人非商业体验。各组件保留独立条款，见[组件说明](THIRD_PARTY.md)、[Popost 许可](LICENSE.popost)及[原工作台许可](LICENSE.momo)。

## 参与贡献

请先阅读[贡献指南](CONTRIBUTING.md)与[社区规范](CODE_OF_CONDUCT.md)。报告问题时请移除密钥、客户资料和私人作品。
