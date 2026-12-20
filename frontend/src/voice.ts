/** Голосовой ввод через Web Speech API (Chrome, Edge, Safari). Распознавание делает браузер. */
interface SR {
  lang: string; interimResults: boolean; continuous: boolean
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>; resultIndex: number }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
  start(): void; stop(): void
}

const Ctor = (globalThis as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR })
const SRClass = Ctor.SpeechRecognition ?? Ctor.webkitSpeechRecognition

export const voiceSupported = !!SRClass

export function listen(
  onText: (text: string, final: boolean) => void,
  onEnd: (error?: string) => void,
): () => void {
  if (!SRClass) { onEnd('Браузер не поддерживает голосовой ввод. Откройте сайт в Chrome или напишите текстом.'); return () => {} }
  const r = new SRClass()
  r.lang = 'ru-RU'
  r.interimResults = true
  r.continuous = false
  let text = ''
  let err = ''
  r.onresult = e => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i]
      if (res.isFinal) text += res[0].transcript
      else interim += res[0].transcript
    }
    onText((text + interim).trim(), !interim)
  }
  r.onerror = e => {
    err = e.error === 'not-allowed' ? 'Нет доступа к микрофону. Разрешите его в настройках сайта.'
      : e.error === 'no-speech' ? 'Ничего не услышали. Попробуйте ещё раз.'
      : 'Голосовой ввод прервался. Попробуйте ещё раз или напишите текстом.'
  }
  r.onend = () => onEnd(err || undefined)
  r.start()
  return () => r.stop()
}
