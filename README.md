<p align="center">
  <img src="docs/assets/studio.png" alt="Yizo home with the script editor, the live studio and a shared API connection" width="920">
</p>

<h1 align="center">Yizo · 映作</h1>

<p align="center">
  A local-first creative workspace for Apple silicon Macs.<br>
  Create social content, rehearse a script with a digital presenter, and review operator interventions in one workspace.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Yizo-1.1.0-5046e5?style=flat-square" alt="Yizo 1.1.0">
  <img src="https://img.shields.io/badge/macOS-Apple%20silicon-161a31?style=flat-square&amp;logo=apple&amp;logoColor=white" alt="Apple silicon Mac">
  <img src="https://img.shields.io/badge/Node.js-22.14%2B-339933?style=flat-square&amp;logo=node.js&amp;logoColor=white" alt="Node.js 22.14+">
  <img src="https://img.shields.io/badge/local--first-Mandarin%20speech-168f91?style=flat-square" alt="Local Mandarin speech">
  <img src="https://img.shields.io/badge/use-noncommercial-d63d4b?style=flat-square" alt="Noncommercial distribution">
  <a href="https://github.com/shangjing123/yizo/actions/workflows/ci.yml"><img src="https://github.com/shangjing123/yizo/actions/workflows/ci.yml/badge.svg" alt="Studio tests"></a>
</p>

<p align="center">
  <a href="https://shangjing123.github.io/yizo/"><strong>Live interactive tour</strong></a>
  ·
  <a href="#five-minute-installation"><strong>Five-minute installation</strong></a>
  ·
  <a href="https://github.com/shangjing123/yizo/releases/latest/download/Yizo-macOS-arm64.zip"><strong>Download for Mac</strong></a>
  ·
  <a href="https://github.com/shangjing123/yizo/issues"><strong>Report an issue</strong></a>
  ·
  <a href="README.zh-CN.md"><strong>中文说明</strong></a>
</p>

> [!NOTE]
> The public tour includes actual interface captures and a 34-second recording of the synthetic presenter. It accepts no credentials or uploads. To generate content or rehearse your own lines, run the local app.

> [!IMPORTANT]
> **Experimental desktop release for noncommercial use.** Rehearsal messages, store promotions and interruptions are simulated. AI Hub Max features depend on your account permissions and may incur provider fees. Review the [component notices](THIRD_PARTY.md) before redistribution.

## What is Yizo?

Yizo connects two local workspaces. Draft up to 20,000 characters or import a UTF-8 text file. Send the draft to the live studio and listen to a Mandarin presenter speak while you adjust gestures, respond to a mock customer and review the resulting log.

One AI Hub Max connection supplies compatible chat, image and video models to the creative tools and script assistant. Speech synthesis, facial movement and rehearsal controls run locally. The connection screen shows which capabilities your key actually unlocks.

## Five components

| Component | Everyday use | Runs on |
| --- | --- | --- |
| [Yizo workspace](app/home.html) | Open either studio, see connection status and manage a shared key. | Mac |
| [Content studio](app/create.html) | Prepare copy, work with reference materials and use canvas or video tools. | Local host and selected provider |
| [Model connector](app/shared.mjs) | Discover compatible models and draft a short spoken script from supplied facts. | AI Hub Max |
| [Digital presenter](src/trial) | Speak custom lines, trigger gestures, play clips and override narration. | Mac |
| [Rehearsal review](src/trial/Review.tsx) | Tag incidents, inspect intervention frequency and export annotated CSV files. | Browser |

## Online demo vs. local installation

| Capability | Online demo | Local installation |
| --- | --- | --- |
| Explore the two workspaces | Screenshot tour | Interactive interfaces |
| Watch the presenter | 34-second sample | Custom speech, audio-driven short videos and 30 scenario clips |
| Use your own API key | No | Optional shared connection |
| Generate cloud images and video | No | Requires a supported service and access |
| Simulate handoffs and export reports | No | Yes |
| Publish a real broadcast | No | No |

## Requirements

- An Apple silicon Mac with enough free space for the download and extracted folder. Allow around 3 GB for installation.
- A browser with WebGL 2. Chrome is recommended for the presenter.
- An AI Hub Max key with a tool-capable chat model for cloud creation. Image and video generation require matching permissions. Local read-aloud works without a key.

The release includes Node.js, Python, OpenCode, Popost, FFmpeg, the Chinese speech model and the rehearsal media. The repository contains the application source and the web tour. Use the release archive for the full runtime.

## Five-minute installation

1. Download [Yizo-macOS-arm64.zip](https://github.com/shangjing123/yizo/releases/latest/download/Yizo-macOS-arm64.zip) from [Releases](https://github.com/shangjing123/yizo/releases). Choose this asset instead of GitHub's source archive.
2. Extract the entire folder on the Mac. Keep its files together.
3. Double-click **打开映作.command**. The launcher opens [the local workspace](http://127.0.0.1:14317/). Leave the terminal open while using the app.
4. Select **进入导播台 → 快捷话术 → 四种手势连播 → 开口说话** for a first rehearsal. No sign-in is needed.

This build has not been notarized by Apple. macOS security settings may restrict execution.

### Open the Yizo GUI

Choose **连接 API Key** on the home screen. Enter your AI Hub Max key once, review model availability and decide whether to store the key in macOS Keychain. A session-only key expires when you stop the service. **管理连接** removes the saved credential. Never put a key in a prompt, issue, screenshot or public repository.

### Use Yizo from the command line

From inside the extracted folder, run:

```bash
./打开映作.command
```

To run without opening a browser automatically:

```bash
./打开映作.command --no-open
```

Open `http://127.0.0.1:14317/` in your browser. Press Control+C in the launcher terminal to stop both workspaces.

## How to use the workspaces

### Content creation and short video

Open **开始创作**. Choose **送到导播台** to send your draft to the presenter or **图文和视频创作** to continue in the native editor. For example, ask for three variations of an announcement about a weekend voucher. Check the model and reference material before approving a media request. The native editor opens when a supported tool returns a canvas or Studio link.

Choose **原声重演** to reperform the sound from an authorized file (0.5–90 seconds, up to 120 MB) with the built-in host. Audio energy and frequency estimate lip movement. The output uses a new scene and gestures. In-place face replacement is unsupported. Alternatively, use up to 350 characters of new dialogue with synthesized timing and subtitles. Keep the tab visible, then save the 720×1280 MP4 or WebM.

### AI script assistant

In **直播导播台**, enter the verified offer, eligible dates and exclusions. Select **AI 写口播** and confirm the provider request. The result replaces the draft only if the text has not changed. Review prices and policy claims before pressing Enter.

### Digital presenter

Choose **只播输入** to speak only the lines you send. Shift+Enter inserts a line break. Enable **循环** before starting a repeated reading. Pause or take over at any point. Keep the Mac awake. Continuous 24-hour operation has not been verified. Choose **商品场景** to pin an offer, play a music bed or lower the main voice while an assistant clip plays. The fixed voucher is suppressed in that mode. Choose **主播动作** to wave, form a heart, show the fixed ¥100 demonstration voucher or explain with open palms. A manual gesture does not restart speech.

### Handoff and review

Select **模拟事件 → 售后客诉**. Pick the corresponding message, choose **介入**, confirm a reason and send an operator-approved response. The synthetic host continues to voice the copy. Select **恢复 AI 托管** to resume. End the session and use **试播复盘** to export the complete report or failure cases.

Interventions per hour equals counted human interventions divided by active rehearsal hours. A takeover counts once. Actions inside the takeover do not add more interventions. Manual insertions, instructions and gesture overrides outside a takeover count separately. The first session includes illustrative records. Select **开始新试播 → 从零开始** to measure a new session.

## Local data and outputs

| Data | Location |
| --- | --- |
| Saved shared key | Optional macOS Keychain item `com.yizo.studio.aihubmax` |
| Session-only connection | Local server memory |
| Popost files and host state | `~/Library/Application Support/Popost与映场/` |
| Rehearsal records and chat history | Browser storage on the local origin |
| CSV exports | Browser download folder |
| Example clips and credits | `映场/面试视频/` in the release |

Cloud operations send the submitted text and applicable references to the selected provider. Review your exports before sharing. The sample data is fictional.

## License and noncommercial use

The package is intended for personal, noncommercial evaluation. See [third-party notices](THIRD_PARTY.md), [Popost terms](LICENSE.popost) and the [Momo MIT notice](LICENSE.momo). Component licenses remain separate. No blanket license for commercial deployment is granted by this repository.

## Contributing

See [Contributing](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report issues with reproduction steps, macOS version and browser version. Remove keys, customer data and private creative material first.
