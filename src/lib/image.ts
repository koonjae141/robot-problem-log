async function loadBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
    } catch {
      /* fall back below */
    }
  }
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

async function resize(src: ImageBitmap | HTMLImageElement, max: number, quality: number): Promise<Blob> {
  const w = src.width
  const h = src.height
  const scale = Math.min(1, max / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', quality),
  )
}

/** Shrinks a camera photo to max 1600 px (JPEG) and makes a 400 px thumbnail. */
export async function processPhoto(file: Blob, max = 1600): Promise<{ blob: Blob; thumb: Blob }> {
  const bmp = await loadBitmap(file)
  const blob = await resize(bmp, max, max > 1600 ? 0.85 : 0.82)
  const thumb = await resize(bmp, 400, 0.75)
  if ('close' in bmp) bmp.close()
  return { blob, thumb }
}

export function blobToDataURL(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = reject
    r.readAsDataURL(b)
  })
}

export async function dataURLToBlob(url: string): Promise<Blob> {
  const res = await fetch(url)
  return res.blob()
}
