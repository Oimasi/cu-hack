import type { Apartment, ApartmentResult } from './types'

/**
 * Ссылка на планировку без сервера: квартира и текущий план сжаты в адрес после #.
 * Сервер состояние не хранит, поэтому всё нужное лежит в самой ссылке.
 */
export interface SharedPlan { v: 1; apt: Apartment; result: ApartmentResult; variant: 'base' | 'remodel' }

const toB64url = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, c => c.charCodeAt(0))
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

export async function encodePlan(p: SharedPlan): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(p))
  return toB64url(await pipe(raw, new CompressionStream('deflate-raw')))
}

export async function decodePlan(code: string): Promise<SharedPlan> {
  const raw = await pipe(fromB64url(code), new DecompressionStream('deflate-raw'))
  const data = JSON.parse(new TextDecoder().decode(raw)) as SharedPlan
  if (data?.v !== 1 || !data.apt?.outline || !data.result) throw new Error('Ссылка повреждена')
  return data
}

export async function shareUrl(p: SharedPlan): Promise<string> {
  const code = await encodePlan(p)
  return `${location.origin}${location.pathname}#plan=${code}`
}
