import type {
  Apartment, GenerateResponse, InterpretResponse, Plan, Reason, Report, SolveResponse, Variant,
} from './types'

/** События потокового построения (docs/CONTRACTS.md, «Построение в реальном времени»). */
export type StreamEvent =
  | { type: 'start' }
  | { type: 'apartment'; apartment: Apartment }
  | { type: 'search'; variant: Variant }
  | { type: 'preview'; variant: Variant; plan: Plan }
  | { type: 'variant'; variant: Variant; plan: Plan | Reason; report: Report | null }
  | { type: 'done'; data: unknown }
  | { type: 'error'; status: number; detail: { code?: string; message?: string } }
export type OnEvent = (e: StreamEvent) => void

/** Ошибка вызова: kind различает сеть (можно повторить), 422 и прикладные ответы. */
export class ApiError extends Error {
  constructor(
    message: string,
    public kind: 'network' | 'timeout' | 'invalid' | 'server' | 'empty',
    public status = 0,
  ) { super(message) }
  get retryable() { return this.kind === 'network' || this.kind === 'timeout' || this.status >= 500 }
}

function describe422(detail: unknown): string {
  if (Array.isArray(detail)) {
    const parts = detail.slice(0, 3).map((d: { loc?: unknown[]; msg?: string }) => {
      const loc = Array.isArray(d.loc) ? d.loc.filter(x => x !== 'body').join('.') : ''
      return loc ? `${loc}: ${d.msg ?? 'ошибка'}` : (d.msg ?? 'ошибка')
    })
    return `Данные не прошли проверку — ${parts.join('; ')}${detail.length > 3 ? ` и ещё ${detail.length - 3}` : ''}`
  }
  if (detail && typeof detail === 'object' && 'message' in detail) return String((detail as { message: unknown }).message)
  if (typeof detail === 'string') return detail
  return 'Данные не прошли проверку'
}

async function post<T>(path: string, body: unknown, opts: { timeout?: number; signal?: AbortSignal } = {}): Promise<T> {
  const timeout = AbortSignal.timeout(opts.timeout ?? 30000)
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
  let res: Response
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (e) {
    if (opts.signal?.aborted) throw e
    if (timeout.aborted) throw new ApiError('Сервер не ответил вовремя', 'timeout')
    throw new ApiError('Нет связи с сервером', 'network')
  }
  const text = await res.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { /* не JSON */ }
  if (!res.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail
    if (res.status === 422) throw new ApiError(describe422(detail), 'invalid', 422)
    if (res.status === 404) throw new ApiError(`Сервер ещё не умеет ${path}`, 'server', 404)
    const msg = detail ? describe422(detail) : `Сервер ответил ${res.status}`
    throw new ApiError(msg, 'server', res.status)
  }
  if (data === null || typeof data !== 'object') throw new ApiError('Сервер вернул пустой ответ', 'empty', res.status)
  return data as T
}

/** Повтор только при сетевой ошибке и таймауте, как разрешает контракт. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn() } catch (e) {
      if (!(e instanceof ApiError) || !(e.kind === 'network' || e.kind === 'timeout') || i >= attempts - 1) throw e
      await new Promise(r => setTimeout(r, 600 * (i + 1)))
    }
  }
}

/**
 * Вызов `${path}/stream`: события по одному JSON на строку, итог — событие done.
 * Если сервер ещё не умеет стрим (404/405), вызываем обычный путь.
 */
async function streamPost<T>(path: string, body: unknown, onEvent: OnEvent, timeoutMs: number): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs)
  let res: Response
  try {
    res = await fetch(`${path}/stream`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: timeout,
    })
  } catch {
    if (timeout.aborted) throw new ApiError('Сервер не ответил вовремя', 'timeout')
    throw new ApiError('Нет связи с сервером', 'network')
  }
  if (res.status === 404 || res.status === 405) return post<T>(path, body, { timeout: timeoutMs })
  if (!res.ok || !res.body) {
    let detail: unknown = null
    try { detail = (await res.json())?.detail } catch { /* не JSON */ }
    if (res.status === 422) throw new ApiError(describe422(detail), 'invalid', 422)
    throw new ApiError(detail ? describe422(detail) : `Сервер ответил ${res.status}`, 'server', res.status)
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (value) buf += value
      const lines = buf.split('\n')
      buf = done ? '' : lines.pop()!
      for (const line of lines) {
        if (!line.trim()) continue
        let ev: StreamEvent
        try { ev = JSON.parse(line) } catch { continue }
        if (ev.type === 'done') return ev.data as T
        if (ev.type === 'error') {
          const st = ev.status || 500
          throw new ApiError(ev.detail?.message || `Ошибка расчёта (${st})`, st === 422 ? 'invalid' : 'server', st)
        }
        onEvent(ev)
      }
      if (done) break
    }
  } catch (e) {
    if (e instanceof ApiError) throw e
    if (timeout.aborted) throw new ApiError('Сервер не ответил вовремя', 'timeout')
    throw new ApiError('Соединение оборвалось до конца расчёта', 'network')
  }
  throw new ApiError('Соединение оборвалось до конца расчёта', 'network')
}

function checkSolve(r: SolveResponse): SolveResponse {
  if (!r || !r.result || typeof r.result !== 'object') throw new ApiError('В ответе нет result', 'empty')
  return { result: r.result, reports: r.reports ?? { base: null, remodel: null } }
}

export function solve(apartment: Apartment, onEvent: OnEvent = () => {}): Promise<SolveResponse> {
  return withRetry(async () => checkSolve(await streamPost<SolveResponse>('/api/solve', apartment, onEvent, 90000)))
}

export function validate(apartment: Apartment, variant: Variant, plan: Plan, signal?: AbortSignal): Promise<Report> {
  return post<Report>('/api/validate', { apartment, variant, plan }, { timeout: 15000, signal }).then(r => ({
    valid: !!r.valid,
    violations: Array.isArray(r.violations) ? r.violations : [],
    wishes: Array.isArray(r.wishes) ? r.wishes : [],
  }))
}

export interface GenerateItem { name: string; size: [number, number]; count: number; required: boolean }
function checkGenerated<T extends GenerateResponse>(r: T): T {
  if (!r?.apartment?.outline) throw new ApiError('В ответе нет квартиры', 'empty')
  return { ...r, ...checkSolve(r) }
}

export function generate(furniture: GenerateItem[], onEvent: OnEvent = () => {}): Promise<GenerateResponse> {
  return withRetry(async () => checkGenerated(await streamPost<GenerateResponse>('/api/generate', { furniture }, onEvent, 90000)))
}

export interface Question { id: string; question: string; options: [string, string, string] }
export interface Answer { id: string; question: string; answer: string }

function nonBlank(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim()
}

export async function clarify(text: string, image?: string, signal?: AbortSignal): Promise<Question[]> {
  let data: { questions?: unknown }
  try {
    data = await post('/api/clarify', { text: text.trim(), image }, { timeout: 30000, signal })
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return []
    throw e
  }
  const questions = data.questions
  if (!Array.isArray(questions) || !questions.every(q =>
    nonBlank(q?.id) && nonBlank(q.question) && Array.isArray(q.options) &&
    q.options.length === 3 && q.options.every(nonBlank)
  ) || new Set(questions.map(q => q.id)).size !== questions.length) {
    throw new ApiError('Сервер вернул некорректные вопросы', 'invalid')
  }
  return questions
}

export async function interpret(text: string, image: string | undefined, answers: Answer[] = [], onEvent: OnEvent = () => {}): Promise<InterpretResponse> {
  // Сервер без /clarify запрещает дополнительные поля, даже пустой массив.
  const body = { text: text.trim(), image, answers: answers.length ? answers : undefined }
  const r = checkGenerated(await streamPost<InterpretResponse>('/api/interpret', body, onEvent, 45000))
  return { ...r, warnings: Array.isArray(r.warnings) ? r.warnings : [] }
}

/** Уменьшить картинку в браузере, чтобы до base64 было не больше 700 КиБ. */
export async function shrinkImage(file: File, limit = 700 * 1024): Promise<string> {
  const bitmap = await createImageBitmap(file)
  let scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
  for (let q = 0.86; ; ) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob: Blob = await new Promise(r => canvas.toBlob(b => r(b!), 'image/jpeg', q))
    if (blob.size <= limit || scale < 0.15) {
      return await new Promise(r => {
        const fr = new FileReader()
        fr.onload = () => r(String(fr.result))
        fr.readAsDataURL(blob)
      })
    }
    if (q > 0.6) q -= 0.12
    else scale *= 0.75
  }
}
