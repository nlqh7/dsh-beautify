const AUDIO_HOOK = '<script>window.wallpaperRegisterAudioListener=function(){};</script>'

/**
 * Install the Wallpaper Engine audio compatibility hook before every other script.
 * @param html Wallpaper HTML entry served by the local host.
 * @returns HTML with the audio hook after any doctype declaration.
 */
export function withWallpaperAudioHook(html) {
  const doctype = /<!doctype[^>]*>/i.exec(html)
  if (doctype?.index !== undefined) {
    const end = doctype.index + doctype[0].length
    return `${html.slice(0, end)}\n${AUDIO_HOOK}\n${html.slice(end)}`
  }
  return `${AUDIO_HOOK}\n${html}`
}
