/**
 * Media preprocessing helpers for custom liquid-glass wallpapers.
 */

export function extractVideoPoster(fileOrBlob: Blob): Promise<string> {
  return new Promise((resolve) => {
    try {
      const v = document.createElement('video')
      v.muted = true
      v.autoplay = false
      v.playsInline = true
      v.preload = 'auto'
      const url = URL.createObjectURL(fileOrBlob)
      v.src = url
      let resolved = false
      let loadedTimer: ReturnType<typeof setTimeout> | null = null
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null
      const finish = (dataUrl: string) => {
        if (resolved) return
        resolved = true
        if (loadedTimer !== null) clearTimeout(loadedTimer)
        if (fallbackTimer !== null) clearTimeout(fallbackTimer)
        try { URL.revokeObjectURL(url) } catch {}
        resolve(dataUrl)
      }

      const capture = () => {
        try {
          const vw = v.videoWidth || 1280
          const vh = v.videoHeight || 720
          const w = Math.min(vw, 1280)
          const scale = w / vw
          const h = Math.max(1, Math.round(vh * scale))
          const c = document.createElement('canvas')
          c.width = w
          c.height = h
          const ctx = c.getContext('2d')
          if (ctx && vw > 0 && vh > 0) {
            ctx.drawImage(v, 0, 0, w, h)
            const dataUrl = c.toDataURL('image/jpeg', 0.85)
            finish(dataUrl)
            return
          }
        } catch {}
        finish('')
      }

      v.onloadedmetadata = () => {
        try {
          // Seek to 0.5s or 5% of duration to bypass black starting frame.
          v.currentTime = Math.min(1.0, (v.duration || 10) * 0.05 || 0.5)
        } catch {
          capture()
        }
      }
      v.onseeked = () => { capture() }
      v.onloadeddata = () => {
        if (loadedTimer !== null) clearTimeout(loadedTimer)
        loadedTimer = setTimeout(() => { if (!resolved) capture() }, 200)
      }
      v.onerror = () => { finish('') }
      v.load()
      fallbackTimer = setTimeout(() => { capture() }, 3000)
    } catch {
      resolve('')
    }
  })
}

export async function processWallpaperFile(
  file: File,
): Promise<{ type: 'image' | 'video'; blob: Blob; url: string; poster?: string }> {
  const isVideo = file.type.startsWith('video/') || file.name.match(/\.(mp4|webm|mov|mkv|avi|m4v)$/i) !== null
  if (isVideo) {
    const url = URL.createObjectURL(file)
    const poster = await extractVideoPoster(file)
    return { type: 'video', blob: file, url, poster }
  }

  try {
    const raw = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result)
        else reject(new Error('file read failed'))
      }
      reader.onerror = () => { reject(reader.error ?? new Error('file read failed')) }
      reader.readAsDataURL(file)
    })
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image()
      im.onload = () => { resolve(im) }
      im.onerror = () => { reject(new Error('image load failed')) }
      im.src = raw
    })
    const scale = Math.min(1, 2560 / Math.max(image.width, image.height))
    if (scale >= 1) {
      const url = URL.createObjectURL(file)
      return { type: 'image', blob: file, url, poster: raw }
    }
    const w = Math.max(1, Math.round(image.width * scale))
    const h = Math.max(1, Math.round(image.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.drawImage(image, 0, 0, w, h)
      const blob = await new Promise<Blob | null>((res) => { canvas.toBlob(res, 'image/jpeg', 0.90) })
      if (blob) {
        return { type: 'image', blob, url: URL.createObjectURL(blob), poster: raw }
      }
    }
    return { type: 'image', blob: file, url: URL.createObjectURL(file), poster: raw }
  } catch {
    return { type: 'image', blob: file, url: URL.createObjectURL(file) }
  }
}

export async function fileToDataUrl(file: File): Promise<string> {
  const res = await processWallpaperFile(file)
  return res.url
}
