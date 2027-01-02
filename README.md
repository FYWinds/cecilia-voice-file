# 语音文件

[Cecilia](https://github.com/Wesley-Young/Cecilia) 插件：选一个音频或视频文件，裁剪、变速、试听后作为语音消息发送。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dark.png">
  <img src="docs/light.png" width="584" alt="输入框上方的裁剪条：波形、起止手柄、时间、变速和发送按钮">
</picture>

输入框工具栏会多出一个「语音文件」按钮，内置的麦克风按钮不受影响。想用它代替麦克风，到 **设置 → 聊天 → 输入框按钮** 里把麦克风拖到隐藏区。

## 使用

- **裁剪**：拖动波形两端的手柄；拖动选区整体平移；在选区外拖动画出新选区，单击把选区移过去。
- **试听**：点播放按钮，或单击选区内任意位置从那里播放。听到的就是要发送的内容。
- **按播放位置裁剪**：播放到想要的地方，点 `⇤` 从这里开始，点 `⇥` 到这里结束。
- **变速**：0.5× 到 2×，音高不变。
- **长文件**：在波形上滚动滚轮缩放，<kbd>Shift</kbd> + 滚轮平移。
- **换文件**：再点一次工具栏按钮，或把另一个文件拖进聊天窗口。

| 按键 | 作用 |
| --- | --- |
| <kbd>空格</kbd> | 播放 / 暂停 |
| <kbd>[</kbd> / <kbd>]</kbd> | 把起点 / 终点设为播放位置 |
| <kbd>←</kbd> / <kbd>→</kbd> | 选中手柄时微调 0.1 秒，加 <kbd>Shift</kbd> 为 1 秒 |
| <kbd>Enter</kbd> | 发送 |
| <kbd>Esc</kbd> | 取消 |

## 格式与限制

- 音频：MP3、WAV、FLAC、M4A、AAC、OGG、Opus、WebM，以及 QQ 语音文件（SILK，包括扩展名为 `.amr` 的）。
- 视频：MP4、MOV、WebM、MKV，取其中的音轨。
- 不支持 WMA、AIFF 和真正的 AMR 编码，请先转换格式。
- 文件最长 20 分钟、最大 200 MB。
- 一条语音默认最长 60 秒（变速之后计算）。在 **设置 → 插件 → 语音文件** 里可以改成 3 分钟、5 分钟或不限。

超过 60 秒是 QQ 会员专属功能：QQ 会员最长 3 分钟，超级会员最长 5 分钟。插件不检查账号的会员等级，超出权限的语音可能发送失败。

## 安装

1. 从 [Releases](https://github.com/FYWinds/cecilia-voice-file/releases) 下载 `voice-file-<版本>.zip`。
2. 在 Cecilia 中打开 **设置 → 插件**，把 zip 拖进窗口，点 **信任并安装**。

需要 Cecilia 0.30.0 或更高版本。插件不申请任何权限，之后可以在 **设置 → 插件** 里检查更新。

## 开发

```sh
pnpm install
pnpm dev        # 监听构建到 dist/，在 Cecilia 开发者模式中「链接开发目录」即可热重载
pnpm typecheck
pnpm build      # 生成 voice-file-<版本>.zip
```

发布：在 GitHub 的 **Actions → release → Run workflow** 选择 `patch`、`minor` 或 `major`，也可以直接填版本号。工作流会改版本号、构建、提交、打 tag 并发布 Release。首次发布选 `current`，按仓库里现有的版本发布。

## 许可证

GPL-3.0-only
