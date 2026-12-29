/**
 * imageSecurity.ts — Pipeline seguro de upload de imagem (100% client-side).
 *
 * 1. Limite de tamanho do arquivo ANTES de ler (5 MB).
 * 2. Magic bytes: confere a assinatura binária real (JPEG/PNG/WEBP). Ignora `file.type` e extensão,
 *    que são controlados pelo atacante (ex.: `shell.php.jpg`, SVG com <script> renomeado).
 * 3. Lê as DIMENSÕES do cabeçalho sem decodificar → bloqueia "decompression bombs"
 *    (PNG de 200 KB que vira 50.000×50.000 px e derruba o navegador).
 * 4. Decodifica respeitando a orientação EXIF, redesenha num <canvas> e re-encoda.
 *    O re-encode descarta TODOS os metadados (EXIF/GPS, XMP, IPTC, ICC, chunks de texto PNG)
 *    e qualquer payload anexado após o fim da imagem (polyglots).
 * 5. Revalida a saída.
 */
import type { ProcessedImage, Result } from '@/types'

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
export const MAX_SOURCE_PIXELS = 40_000_000 // ~40 MP (cobre câmeras de celular em modo padrão)
export const MAX_SOURCE_SIDE = 12_000

export type DetectedImageType = 'image/jpeg' | 'image/png' | 'image/webp'

/* ------------------------------------------------------------------ */
/* Magic bytes                                                         */
/* ------------------------------------------------------------------ */

const startsWith = (b: Uint8Array, sig: readonly number[], offset = 0) =>
  b.length >= offset + sig.length && sig.every((v, i) => b[offset + i] === v)

export function detectImageType(head: Uint8Array): DetectedImageType | null {
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  // "RIFF" .... "WEBP"
  if (startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  return null
}

/* ------------------------------------------------------------------ */
/* Dimensões a partir do cabeçalho (sem decodificar pixels)            */
/* ------------------------------------------------------------------ */

function readPngSize(b: Uint8Array): { w: number; h: number } | null {
  // assinatura(8) + length(4) + "IHDR"(4) + width(4) + height(4)
  if (b.length < 24 || !startsWith(b, [0x49, 0x48, 0x44, 0x52], 12)) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  return { w: v.getUint32(16), h: v.getUint32(20) }
}

function readJpegSize(b: Uint8Array): { w: number; h: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++
      continue
    }
    const marker = b[i + 1]!
    if (marker === 0xff) {
      i++
      continue
    }
    // Marcadores sem payload
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2
      continue
    }
    const len = v.getUint16(i + 2)
    if (len < 2) return null
    // SOF0..SOF15, exceto DHT(C4), JPG(C8), DAC(CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: v.getUint16(i + 5), w: v.getUint16(i + 7) }
    }
    if (marker === 0xda) return null // início dos dados sem SOF → inválido
    i += 2 + len
  }
  return null
}

function readWebpSize(b: Uint8Array): { w: number; h: number } | null {
  if (b.length < 30) return null
  const chunk = String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!)
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (chunk === 'VP8X') {
    const w = 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16))
    const h = 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16))
    return { w, h }
  }
  if (chunk === 'VP8 ') {
    return { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff }
  }
  if (chunk === 'VP8L') {
    const bits = v.getUint32(21, true)
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }
  }
  return null
}

export function readImageDimensions(type: DetectedImageType, bytes: Uint8Array) {
  if (type === 'image/png') return readPngSize(bytes)
  if (type === 'image/webp') return readWebpSize(bytes)
  return readJpegSize(bytes)
}

/* ------------------------------------------------------------------ */
/* Decodificação + re-encode via canvas                                */
/* ------------------------------------------------------------------ */

async function decode(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    // 'from-image' aplica a rotação EXIF antes de descartarmos os metadados
    return createImageBitmap(blob, { imageOrientation: 'from-image' })
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error ?? new Error('read error'))
    r.readAsDataURL(blob)
  })
}

export interface ProcessImageOptions {
  /** Maior lado da imagem final, em px. */
  maxDimension?: number
  quality?: number
  /** Recorte central para proporção fixa (ex.: 1 para avatar). */
  aspectRatio?: number
}

/**
 * Valida e higieniza um arquivo de imagem. Nunca lança: retorna Result com mensagem amigável.
 */
export async function processImageSecurely(file: File, opts: ProcessImageOptions = {}): Promise<Result<ProcessedImage>> {
  const { maxDimension = 1600, quality = 0.82, aspectRatio } = opts

  if (!(file instanceof Blob)) return { ok: false, error: 'Arquivo inválido.' }
  if (file.size === 0) return { ok: false, error: 'Arquivo vazio.' }
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: 'A imagem deve ter no máximo 5 MB.' }

  // Lê até 64 KB do início: suficiente para assinatura + cabeçalho com dimensões (JPEG com EXIF grande incluso)
  const head = new Uint8Array(await file.slice(0, 65_536).arrayBuffer())
  const type = detectImageType(head)
  if (!type) return { ok: false, error: 'Formato não suportado. Envie JPG, PNG ou WEBP.' }

  const dims = readImageDimensions(type, head)
  if (!dims || dims.w <= 0 || dims.h <= 0) return { ok: false, error: 'Não foi possível ler a imagem.' }
  if (dims.w > MAX_SOURCE_SIDE || dims.h > MAX_SOURCE_SIDE || dims.w * dims.h > MAX_SOURCE_PIXELS) {
    return { ok: false, error: 'Resolução da imagem é alta demais.' }
  }

  let source: ImageBitmap | HTMLImageElement
  try {
    // Decodifica com o MIME detectado — nunca com o declarado pelo arquivo
    source = await decode(new Blob([file], { type }))
  } catch {
    return { ok: false, error: 'Imagem corrompida ou inválida.' }
  }

  const srcW = 'naturalWidth' in source ? source.naturalWidth : source.width
  const srcH = 'naturalHeight' in source ? source.naturalHeight : source.height

  // Recorte central opcional
  let sx = 0
  let sy = 0
  let sw = srcW
  let sh = srcH
  if (aspectRatio && aspectRatio > 0) {
    const current = srcW / srcH
    if (current > aspectRatio) {
      sw = Math.round(srcH * aspectRatio)
      sx = Math.round((srcW - sw) / 2)
    } else {
      sh = Math.round(srcW / aspectRatio)
      sy = Math.round((srcH - sh) / 2)
    }
  }

  const scale = Math.min(1, maxDimension / Math.max(sw, sh))
  const outW = Math.max(1, Math.round(sw * scale))
  const outH = Math.max(1, Math.round(sh * scale))

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d', { alpha: type === 'image/png' })
  if (!ctx) return { ok: false, error: 'Seu navegador não suporta processamento de imagem.' }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH)
  if ('close' in source) source.close()

  // WEBP quando suportado (Safari antigo devolve PNG silenciosamente → cai para JPEG)
  let blob = await canvasToBlob(canvas, 'image/webp', quality)
  let mime: ProcessedImage['mime'] = 'image/webp'
  if (!blob || blob.type !== 'image/webp') {
    blob = await canvasToBlob(canvas, 'image/jpeg', quality)
    mime = 'image/jpeg'
  }
  canvas.width = canvas.height = 0 // libera memória da GPU
  if (!blob) return { ok: false, error: 'Falha ao processar a imagem.' }

  // Revalida a saída (defesa em profundidade)
  const outHead = new Uint8Array(await blob.slice(0, 16).arrayBuffer())
  if (detectImageType(outHead) !== mime) return { ok: false, error: 'Falha ao validar a imagem processada.' }

  const dataUrl = await blobToDataUrl(blob)
  return { ok: true, value: { dataUrl, blob, width: outW, height: outH, mime, bytes: blob.size } }
}
