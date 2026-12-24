---
description: "面向 dsh Web 客户端的 Dream Skin 外观主题、壁纸、光标，以及可选的壁纸引擎和余额小鲸鱼集成。"
kind: "package-bundle"
---

# @nlqh/dsh-beautify

[English](README.md) | 中文

## 概述

这个社区包为 dsh Web 与 Electron 桌面客户端提供 Dream Skin 外观预设、本地化外观设置、壁纸与玻璃控制、高分屏自定义光标和设置性能调整。宿主侧还可选提供 Wallpaper Engine 媒体、余额小鲸鱼与鲸鱼娘伙伴。

<a id="preview"></a>
## 展示

![桌面客户端中的鲸鱼娘伙伴与经典鲸箭头徽章光标](docs/screenshots/14-whale-girl-desktop.png)

![Dream Skin 与三只可互动的 subagent 小鲸鱼](docs/screenshots/01-three-babies.png)

![Dream Skin 聊天页与鲸鱼伙伴](docs/screenshots/11-maid-chat-light.png)

![浅色模式纯 CSS 液态玻璃与默认水洼倒影壁纸](docs/screenshots/15-liquid-glass-light.png)

![深色模式纯 CSS 液态玻璃自动适配宿主主题](docs/screenshots/16-liquid-glass-dark.png)

![外观设置中展开的液态玻璃控制项与内置壁纸库](docs/screenshots/17-appearance-liquid-glass.png)

![外观设置中的四档光标切换（鲸鱼 / 经典鲸 / 轮廓 / 自定义）](docs/screenshots/18-appearance-cursors.png)

![异形 10 态「鲸鱼」光标组在浅色与深色模式下的预览](docs/screenshots/19-cursor-whale-states.png)

![「轮廓」黑曜石板矢量光标 9 个默认开启手势的浅色与深色预览](docs/screenshots/20-cursor-minimal-states.png)

## 目录

- [展示](#preview)
- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

通过 DSH Hub 搜索 `@nlqh/dsh-beautify` 安装，或在面向 DSH `>=0.2.1-rc.3` 的 profile 中挂载此包（更早的 `0.5.4` / `alpha.2` 谱系见 [CHANGELOG](CHANGELOG.md)）。用户在设置的“外观”分区选择各项功能，外观偏好保存在浏览器 localStorage 中。

### 挂载

```yaml
- insert:
    - id: dsh-beautify
      name: '@nlqh/dsh-beautify'
```

客户端要求 theme、slot、workspace、session 和 locale 服务。可选宿主集成要求 `webServer` 和 `credentials`，并通过 `GET /dsh-beautify/status.json` 暴露功能健康状态。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部——点击展开</summary>

客户端直接向文档应用皮肤 token，注册本地化设置分区，并把外观状态保存在浏览器 localStorage 中。内置 light、dark 和 system 模式仍通过 theme 服务处理。皮肤控制器拥有自己的 DOM 写入，并在 dispose 时恢复。

外观页并排显示当前主题及其预览。ASCII Sharks 在淡网格上绘制各有色调的鲨鱼、鱼群和尾迹，浅色模式从中央中性灰雾过渡到白色边缘。系统启用“减少动态效果”时海洋静止。空白会话的输入框带有半透明底色，可以柔化背后的动画。

ASCII Sharks 将海洋延伸到左右侧栏背后，提供适配明暗模式的微透底色、柔化鱼影和轻柔边缘阴影。Windows 顶部左角与左侧栏共用一块连续玻璃背景。之前保存的“雾海玻璃”选择使用同一主题。切换其他主题时，这些侧栏样式随之移除。

液态玻璃控制位于外观设置“明暗模式”正下方，使用作用域限定在 `html[data-dsh-liquid-glass]` 的纯 CSS 实现，不包含 WebGL 着色器、动画循环或全局 MutationObserver。它通过 `body[data-ds-dark-theme]` 自动适配浅色与深色主题，默认启用内置 `builtin-6` 水洼倒影壁纸并提供模糊、不透明度、边框与遮罩调节，保持弹窗遮罩不模糊，并在 `prefers-reduced-transparency: reduce` 下回退为不透明表面。切换浅色、深色或跟随系统模式会保留液态玻璃；点击“恢复默认”会关闭它并恢复此前主题。

宿主独立注册 Wallpaper Engine 媒体路由、余额小鲸鱼 v0.4.2 和固定版本的 `vlln/whale-girl` 集成。鲸鱼娘集成仅提供伙伴客户端与素材，不包含上游更新器和桌面伴侣。本地兼容脚本在经典小鲸鱼与鲸鱼娘之间切换且避免重复挂载，保留反应动图和 subagent 小鲸鱼，并向晚加载的小组件重放当前 subagent 标识。鲸鱼娘的图片与热区共用同一个变换交互层：单击摸头、拖拽移动、右键打开动作菜单。选中鲸鱼娘时，经典 subagent 小鲸鱼及其音频保持隐藏和禁用。任一可选功能失败都会记录在状态接口中，不影响外观功能。宿主路由注册随插件 fiber 一同 dispose。

外观设置提供四档光标样式：“鲸鱼”（默认 Windows 风格异形 10 态）、“经典鲸”（归档的统一蓝色箭头徽章 10 态）、“轮廓”（黑曜石板 10 态矢量 SVG）和“自定义”上传。悬停检测覆盖 `busy`、`background`、`help`、`pen`、`summary`、ARIA 菜单/选项卡/单选/开关角色及 `[data-cursor="text"]`，`drag` 在所有皮肤中默认关闭并可按需开启。所有样式均提供渲染方式与分状态控制，预览区包含可选中文字以便检查形态切换。“鲸鱼”与“经典鲸”通过 `/dsh-beautify/assets/` 提供 128×128 WebP 高清资源及 48px PNG 回退，跟随元素的 transform 吸附到设备像素网格。摸任一伙伴时恢复原生手型光标。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [可复用 UI 基础组件](src/client/ui/README.zh.md)——外观控制的组件与 token 规则。
- [CHANGELOG](CHANGELOG.md)——更新日志与 DSH 兼容性说明。
- [NOTICE](NOTICE)——第三方代码与美术素材署名。

-----

<a id="model-experience"></a>
## 模型体验

无。本包是浏览器与宿主 UI 插件，不注册任何面向模型的功能。

#### KV Cache 影响

无。本包既不组装也不发送 provider 请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 外观偏好仅保存在当前浏览器，不跨浏览器或设备同步。
- 本包面向 Web 与 Electron 桌面客户端，不提供终端或原生移动端外观层。
- Wallpaper Engine 媒体和余额信息依赖可选宿主服务与外部配置。
- “鲸鱼”与“经典鲸”的 128×128 WebP 光标资源由随包美术素材合成；原生 CSS 光标渲染仍受浏览器 128×128 位图上限约束。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作背景——点击展开</summary>

本开发备注是非权威的工作背景：给维护者的备注和未决问题。已交付的行为见上文各节和包代码。

- 第三方美术素材的署名与许可声明保留在 `NOTICE` 和源码资源模块中。

</details>
