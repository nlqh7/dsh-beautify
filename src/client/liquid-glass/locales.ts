/** `settings.liquid-glass` namespace dictionaries. */

export const NS = 'settings.liquid-glass'

/** Simplified Chinese copy for the liquid-glass settings card. */
export const zh = {
  'liquidGlass.title': '液态玻璃',
  'liquidGlass.description': '纯 CSS 毛玻璃与背景壁纸，自动适配浅色与深色模式',
  'liquidGlass.enable': '开启',
  'liquidGlass.disable': '关闭',
  'liquidGlass.toggleEnableLabel': '开启液态玻璃',
  'liquidGlass.toggleDisableLabel': '关闭液态玻璃',
  'liquidGlass.expandLabel': '调整参数与壁纸',

  'liquidGlass.materialSection': '玻璃质感',
  'liquidGlass.l1Blur': '侧栏模糊',
  'liquidGlass.lensBlur': '输入框模糊',
  'liquidGlass.l1Opacity': '表面不透明度',
  'liquidGlass.l1Border': '边缘高光',

  'liquidGlass.bgSection': '背景壁纸',
  'liquidGlass.background': '壁纸来源',
  'liquidGlass.backgroundGradient': '推荐壁纸',
  'liquidGlass.backgroundWallpaper': '自定义壁纸',
  'liquidGlass.builtinGallery': '推荐壁纸库',
  'liquidGlass.wallpaperGallery': '自定义壁纸库',
  'liquidGlass.builtinCount': '{count} 张',
  'liquidGlass.customCount': '{count} 张',
  'liquidGlass.builtinBadge': '内置',
  'liquidGlass.imageBadge': '图片',
  'liquidGlass.videoBadge': '视频',
  'liquidGlass.builtinFallbackName': '推荐 {index}',
  'liquidGlass.customFallbackName': '自定义 {index}',
  'liquidGlass.addWallpaper': '添加壁纸',
  'liquidGlass.addWallpaperHint': '图片 / 视频',
  'liquidGlass.deleteWallpaper': '删除壁纸',
  'liquidGlass.bgBlur': '背景模糊',
  'liquidGlass.l3MaskOpacity': '背景遮罩',

  'liquidGlass.presetSection': '预设',
  'liquidGlass.saveUserPreset': '保存预设',
  'liquidGlass.loadUserPreset': '加载预设',
  'liquidGlass.restoreDefault': '恢复默认',
  'liquidGlass.savedNotice': '预设已保存',
  'liquidGlass.loadedNotice': '预设已加载',
  'liquidGlass.noUserPreset': '暂无已保存预设',
  'liquidGlass.restoredNotice': '已恢复液态玻璃默认设置',
  'liquidGlass.saveFailedNotice': '保存预设失败',
  'liquidGlass.deletedNotice': '壁纸已删除',
  'liquidGlass.addedImageNotice': '图片壁纸已添加并生效',
  'liquidGlass.addedVideoNotice': '视频壁纸已添加并生效',
  'liquidGlass.addFailedNotice': '添加壁纸失败',
} satisfies Record<string, string>

/** Union of locale keys owned by `settings.liquid-glass`. */
export type LiquidGlassLocaleKey = keyof typeof zh

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'settings.liquid-glass': LiquidGlassLocaleKey
  }
}

/** English copy for the liquid-glass settings card. */
export const en = {
  'liquidGlass.title': 'Liquid glass',
  'liquidGlass.description': 'Lightweight CSS frosted glass and wallpaper backdrop for light and dark themes',
  'liquidGlass.enable': 'On',
  'liquidGlass.disable': 'Off',
  'liquidGlass.toggleEnableLabel': 'Enable liquid glass',
  'liquidGlass.toggleDisableLabel': 'Disable liquid glass',
  'liquidGlass.expandLabel': 'Parameters and wallpaper',

  'liquidGlass.materialSection': 'Glass material',
  'liquidGlass.l1Blur': 'Sidebar blur',
  'liquidGlass.lensBlur': 'Composer blur',
  'liquidGlass.l1Opacity': 'Surface opacity',
  'liquidGlass.l1Border': 'Edge highlight',

  'liquidGlass.bgSection': 'Backdrop wallpaper',
  'liquidGlass.background': 'Source',
  'liquidGlass.backgroundGradient': 'Recommended',
  'liquidGlass.backgroundWallpaper': 'Custom',
  'liquidGlass.builtinGallery': 'Recommended wallpapers',
  'liquidGlass.wallpaperGallery': 'Custom wallpapers',
  'liquidGlass.builtinCount': '{count}',
  'liquidGlass.customCount': '{count}',
  'liquidGlass.builtinBadge': 'Built-in',
  'liquidGlass.imageBadge': 'Image',
  'liquidGlass.videoBadge': 'Video',
  'liquidGlass.builtinFallbackName': 'Preset {index}',
  'liquidGlass.customFallbackName': 'Custom {index}',
  'liquidGlass.addWallpaper': 'Add wallpaper',
  'liquidGlass.addWallpaperHint': 'Image / Video',
  'liquidGlass.deleteWallpaper': 'Delete wallpaper',
  'liquidGlass.bgBlur': 'Backdrop blur',
  'liquidGlass.l3MaskOpacity': 'Backdrop dim',

  'liquidGlass.presetSection': 'Presets',
  'liquidGlass.saveUserPreset': 'Save preset',
  'liquidGlass.loadUserPreset': 'Load preset',
  'liquidGlass.restoreDefault': 'Restore defaults',
  'liquidGlass.savedNotice': 'Preset saved',
  'liquidGlass.loadedNotice': 'Preset loaded',
  'liquidGlass.noUserPreset': 'No saved preset found',
  'liquidGlass.restoredNotice': 'Liquid glass defaults restored',
  'liquidGlass.saveFailedNotice': 'Could not save preset',
  'liquidGlass.deletedNotice': 'Wallpaper removed',
  'liquidGlass.addedImageNotice': 'Image wallpaper added',
  'liquidGlass.addedVideoNotice': 'Video wallpaper added',
  'liquidGlass.addFailedNotice': 'Could not add wallpaper',
} satisfies Record<LiquidGlassLocaleKey, string>
