<div align="center">

# @nlqh/dsh-beautify

**DeepSeek Harness 一站式美化与桌面伙伴插件。**

**ASCII Sharks** 动态默认海洋 · 纯 CSS **液态玻璃** · **30** 套内置主题 · **3 × 10 态**光标包 · **鲸鱼娘**与**余额小鲸鱼** · Wallpaper Engine 桥接

[![Version](https://img.shields.io/badge/version-0.6.1-2563eb?style=flat-square)](CHANGELOG.md)
[![DSH](https://img.shields.io/badge/dsh-%E2%89%A50.2.1--rc.3-0f172a?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![Themes](https://img.shields.io/badge/themes-30_%E5%A5%97%E9%A2%84%E8%AE%BE-0ea5e9?style=flat-square)](#30-套内置主题与深海女仆工坊)
[![Cursors](https://img.shields.io/badge/cursors-3%C3%9710_%E6%80%81-6366f1?style=flat-square)](#三套-10-态内置光标)
[![License](https://img.shields.io/badge/license-MIT_%2F_CC--BY--NC--SA--4.0-64748b?style=flat-square)](#致谢与许可)

[English](README.md) · **简体中文** · [动态预览](#-动态预览) · [液态玻璃](#-纯-css-液态玻璃) · [光标包](#-三套-10-态内置光标) · [安装](#-安装) · [更新日志](CHANGELOG.md)

</div>

---

## 动态预览

**ASCII Sharks** 是本插件的**默认主题**——鲨鱼、鱼群与尾迹在淡网格纸面上实时游动，自然延伸到半透明侧栏与毛玻璃输入框背后，浅色与深色模式均可无缝适配。

<table>
  <tr>
    <th align="center" width="50%">浅色模式（默认）</th>
    <th align="center" width="50%">深色模式</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/01-ascii-sharks-light.gif" alt="默认主题 ASCII Sharks 浅色模式动态演示" width="100%" /></td>
    <td><img src="docs/screenshots/02-ascii-sharks-dark.gif" alt="默认主题 ASCII Sharks 深色模式动态演示" width="100%" /></td>
  </tr>
</table>

- 背景连续延伸到左右侧栏背后（Windows 标题栏左角与左侧栏共用同一玻璃面），带轻柔边缘阴影。
- 仅作为背景层存在（`backgroundOnly`），不侵入宿主排版配色；系统开启“减少动态效果”时自动静止。
- 此前保存的“雾海玻璃”选择会自动无缝切换到 **ASCII Sharks**。

<table>
  <tr>
    <th align="center" width="50%">外观设置 · 浅色</th>
    <th align="center" width="50%">外观设置 · 深色</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/03-appearance-sharks-light.png" alt="外观设置中默认启用的 ASCII Sharks 主题预览" width="100%" /></td>
    <td><img src="docs/screenshots/04-appearance-sharks-dark.png" alt="深色模式下 ASCII Sharks 与外观设置面板" width="100%" /></td>
  </tr>
</table>

---

## 纯 CSS 液态玻璃

控制面板位于 **设置 → 外观** 的“明暗模式”正下方。纯 CSS 实现，作用域严格限定在 `html[data-dsh-liquid-glass]`——**零 WebGL 着色器、零动画循环、零全局 `MutationObserver`**。

<table>
  <tr>
    <th align="center" width="50%">液态玻璃 · 浅色</th>
    <th align="center" width="50%">液态玻璃 · 深色</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/15-liquid-glass-light.png" alt="浅色模式纯 CSS 液态玻璃与默认水洼倒影壁纸" width="100%" /></td>
    <td><img src="docs/screenshots/16-liquid-glass-dark.png" alt="深色模式纯 CSS 液态玻璃自动适配宿主主题" width="100%" /></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/17-appearance-liquid-glass.png" alt="外观设置中展开的液态玻璃控制项与内置壁纸库" width="88%" />
</p>

- 通过 `body[data-ds-dark-theme]` 自动适配浅色与深色模式；切换“跟随系统 / 浅色 / 深色”会保持液态玻璃开启。
- 默认内置 `builtin-6` 水洼倒影壁纸，支持调节侧栏模糊、输入框模糊、表面不透明度、边缘高光与背景遮罩。
- 弹窗遮罩保持不模糊；在 `prefers-reduced-transparency: reduce` 下自动回退为不透明表面；点击**恢复默认**即关闭液态玻璃并恢复此前主题。
- 鼠标悬停或键盘聚焦对话文字区域时，后方自动浮现适配浅/深色的**对比度渐变背板**（联动点亮紧邻的 `turn-tail` 时间与操作栏，纯 CSS、零布局偏移）。

---

## 30 套内置主题与深海女仆工坊

内置 **30 套预设**（包含 `ASCII Sharks`、`DeepSeek-鲸鱼娘`、`云鲸纸面 · 女仆装`、`深海女仆工坊`、`晨雾山水`、`悟空`、`Firefly`、`蕾塞`、`森林`、`Claude EVA` 等），并支持自定义配色与壁纸。

<table>
  <tr>
    <th align="center" width="50%">主题选择器（30 套预设）</th>
    <th align="center" width="50%">深海女仆工坊聊天页</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/05-theme-picker.png" alt="内置 30 套主题选择器" width="100%" /></td>
    <td><img src="docs/screenshots/11-maid-chat-light.png" alt="深海女仆工坊聊天页与鲸鱼伙伴" width="100%" /></td>
  </tr>
</table>

---

## 三套 10 态内置光标

外观设置内提供**四档光标切换**，配备可选中预览文字、`32–64 px` 大小滑块、跟随 / 原生 CSS 双渲染器及分状态独立开关（所有皮肤的 `drag` 均默认关闭并可按需开启）。

<p align="center">
  <img src="docs/screenshots/18-appearance-cursors.png" alt="外观设置中的四档光标切换（鲸鱼 / 经典鲸 / 轮廓 / 自定义）" width="88%" />
</p>

| 样式 | 风格说明 | 资源格式 | 状态数 |
| :--- | :--- | :--- | :---: |
| **鲸鱼**（默认） | Windows 风格异形手势 + Q 版大肥鱼 | `128×128` WebP + `48px` PNG 回退 | 10 |
| **经典鲸** | 归档的统一蓝色箭头 + 小鲸鱼徽章 | `128×128` WebP + `48px` PNG 回退 | 10 |
| **轮廓** | 黑曜石板矢量指针包 | 内联清晰 SVG | 10 |
| **自定义** | 按状态分别上传自定义图片 | 用户图片 | 10 |

<table>
  <tr>
    <th align="center" width="50%">鲸鱼 · 异形 10 态（浅色 & 深色）</th>
    <th align="center" width="50%">轮廓 · 默认开启 9 态（浅色 & 深色）</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/19-cursor-whale-states.png" alt="异形 10 态鲸鱼光标组浅色与深色预览" width="100%" /></td>
    <td><img src="docs/screenshots/20-cursor-minimal-states.png" alt="轮廓黑曜石板矢量光标浅色与深色预览" width="100%" /></td>
  </tr>
</table>

悬停检测覆盖 `default`、`link`、`text`、`busy`、`not-allowed`、`precision`、`background`、`pen`、`help` 与可选 `drag`（包含 `summary`、ARIA 菜单 / 选项卡 / 单选 / 开关、`[data-cursor="text"]`、禁用按钮和画布）。摸任一伙伴时恢复原生手型光标。

---

## 鲸鱼娘伙伴与余额小鲸鱼

支持在**余额小鲸鱼**（已同步上游 `v0.4.2` 并适配阿里云余额气泡）与固定版本 **`vlln/whale-girl`** 伙伴之间切换且避免重复挂载。

<p align="center">
  <img src="docs/screenshots/14-whale-girl-desktop.png" alt="桌面客户端中的鲸鱼娘伙伴与经典鲸箭头徽章光标" width="88%" />
</p>

- **鲸鱼娘交互**：单击摸头、拖拽移动、右键打开动作菜单，图片与热区共用同一变换交互层。
- **宿主路由容错隔离**：**Wallpaper Engine** 桥接、**余额小鲸鱼** 与 **鲸鱼娘** 各自独立注册，可通过 `GET /dsh-beautify/status.json` 查看健康状态。
- **精简集成**：不含上游更新器与独立桌面伴侣，仅提供内嵌客户端与素材。

---

## 安装

1. 在 DeepSeek Harness 的 **DSH Hub** 搜索 **`@nlqh/dsh-beautify`** 安装。
2. 进入 **设置 → 外观** 即可切换主题、开启 **液态玻璃**、选择光标风格、配置 **Wallpaper Engine** 或切换鲸鱼伙伴。

> **兼容性与谱系说明**
> - 当前版本 **`0.6.1`**（tag：**`v0.6.1-dsh0.2.1`**）面向 **DSH `>=0.2.1-rc.3`**（`dsh.manifestVersion: 1`）。
> - 更早的 `0.5.4` / `alpha.2` 使用 `-alpha2` 后缀 tag（更早的 `rc.8` 谱系 `v0.4.0`–`v0.7.0` 详见 [CHANGELOG](CHANGELOG.md)）。
> - 全部清单、补丁与构建产物**均无 UTF-8 BOM**，且**无 `prepare` 构建脚本**（不会触发 `allowBuilds` 阻断）。
> - 注：`package.json` 沿用本仓库既有写法保留 `"workspace:^"`；若通过外部独立 `git+` 安装时遇到 `workspace:` 解析报错，请携带 `pnpm.log` 提 Issue。

---

## 致谢与许可

集成代码采用 **[MIT](LICENSE)** 许可；第三方主题、角色立绘、反应 GIF 及音频均保留各自上游项目的许可条款，完整署名链见 **[NOTICE](NOTICE)**。

| 模块 | 上游来源 | 许可 |
| :--- | :--- | :--- |
| ASCII Sharks 海洋模拟 | [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks) | MIT |
| 液态玻璃参考样式 | [Rainpomelo/dsh-liquid-glass-theme](https://github.com/Rainpomelo/dsh-liquid-glass-theme) | MIT |
| 余额小鲸鱼（`v0.4.2`） | [MeteorNOX/DeepSeek-Balance-Whale-Widget](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget) | MIT（不含美术/音频） |
| 鲸鱼娘伙伴（`0.2.3`） | [vlln/whale-girl](https://github.com/vlln/whale-girl) · 画师 ZipZipPipe | MIT（代码） |
| 深海女仆工坊 | [Small-tailqwq/dsh-deep-whale](https://github.com/Small-tailqwq/dsh-deep-whale) · 上善 / ZipZipPipe | MIT（代码）/ CC BY-NC-SA 4.0（美术） |
| Dream Skin 与 DSniang 立绘 | [zhu1090093659/dsh-web-ui](https://github.com/zhu1090093659/dsh-web-ui) | CC BY-NC-SA 4.0 |
| 反应表情包与播放参考 | B 站「赤风RED」· [Aibie07/whale-girl-desktop-pet](https://github.com/Aibie07/whale-girl-desktop-pet) | 仅非商业展示 |

<div align="center">
<sub>由 <a href="https://github.com/nlqh7">@nlqh7</a> 为 DeepSeek Harness 社区维护 · <a href="CHANGELOG.md">更新日志</a> · <a href="NOTICE">NOTICE</a> · <a href="LICENSE">MIT License</a></sub>
</div>
