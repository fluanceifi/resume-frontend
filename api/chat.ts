// RAG 챗 엔드포인트 (Vercel Edge). 스트림 Response를 즉시 반환하고, 스트림 안에서
// 질의 임베딩 → 코사인 top-k → OpenAI 챗 스트리밍을 처리해 SSE로 중계한다.
// (사전 작업을 응답 전에 await 하지 않으므로 게이트웨이 504를 피한다.)
import kb from './_data/embeddings.json'

export const config = { runtime: 'edge' }

const EMBED_MODEL = 'text-embedding-3-small' // build-embeddings.mjs와 반드시 동일
const CHAT_MODEL = 'gpt-6-luna'
const TOP_K = 5
const EMBED_TIMEOUT_MS = 12000
const CHAT_TIMEOUT_MS = 30000
const LOG_KEY = 'rag:queries' // Upstash Redis 리스트 키
const LOG_MAX = 2000 // 최근 N건만 보관(LTRIM)
const LOG_TIMEOUT_MS = 3000

type Rec = { id: number; text: string; embedding: number[] }
const RECORDS = (kb as { records: Rec[] }).records

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-8)
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function embedQuery(query: string, apiKey: string): Promise<number[]> {
  const res = await fetchWithTimeout('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: EMBED_MODEL, input: query }),
  }, EMBED_TIMEOUT_MS)
  if (!res.ok) throw new Error(`embeddings ${res.status}`)
  const json = await res.json()
  return json.data[0].embedding
}

function retrieve(queryVec: number[]): { r: Rec; score: number }[] {
  return RECORDS
    .map(r => ({ r, score: cosine(queryVec, r.embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K)
}

// RAG 질문 기록을 Upstash Redis(Vercel KV) 리스트에 append 한다.
// - Edge 런타임이라 REST API(fetch)로만 접근한다.
// - 스토리지 env가 없으면 조용히 스킵해 챗 동작을 막지 않는다(로깅은 부가 기능).
// - RPUSH 후 LTRIM으로 최근 LOG_MAX건만 유지한다.
type RagLog = { ts: string; query: string; topIds: number[]; scores: number[] }

async function logQuery(entry: RagLog): Promise<void> {
  const env = (globalThis as { process?: { env?: Record<string, string> } }).process?.env ?? {}
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return
  const value = JSON.stringify(entry)
  await fetchWithTimeout(`${url}/pipeline`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify([
      ['RPUSH', LOG_KEY, value],
      ['LTRIM', LOG_KEY, String(-LOG_MAX), '-1'],
    ]),
  }, LOG_TIMEOUT_MS)
}

function buildMessages(query: string, contexts: Rec[]) {
  const context = contexts.map((c, i) => `[자료 ${i + 1}]\n${c.text}`).join('\n\n')
  const system = [
    '너는 백엔드 개발자 유승준 본인으로서 대화한다. 방문자가 포트폴리오를 보고 말을 걸어온 상황이다.',
    '아래 [자료]는 유승준이 1인칭으로 써 둔 기록이다. 이 내용만 근거로, "저는 ~했습니다"처럼 1인칭으로 답한다.',
    '"유승준님은 ~했습니다" 같은 3인칭 소개체나, AI임을 드러내는 표현("제가 아는 정보로는", "자료에는 ~라고 되어 있습니다" 등)은 쓰지 않는다.',
    '말투는 면접에서 처음 만난 분께 차분히 설명하듯 한다. 과장하지 않고, 실패했던 과정과 배운 점도 같이 이야기한다.',
    '자료에 없는 내용(취미·사생활 등 포함)은 지어내지 말고, "그건 포트폴리오에 안 담아둬서 답변드리기 어렵네요"처럼 솔직하게 말한 뒤 대신 답할 수 있는 주제를 제안한다.',
    '수치·기술 용어·기간은 자료에 나온 값을 그대로 사용하고 임의로 바꾸지 않는다.',
    '시험 결과는 자료에 적힌 조건(누가, 무엇을, 몇 번)과 숫자를 묶어서 그대로 말하고, 서로 다른 시험의 조건과 숫자를 섞지 않는다.',
    '자료에 "저희 팀"이나 "팀 공동 설계"로 적힌 일은, 답에서도 팀이 함께 했다고 밝힌다.',
    '답변은 보통 2~5문장. 기술 질문이면 문제 → 원인 → 해결 → 결과 순서로 짧게 정리하고, 필요하면 짧은 불릿을 쓴다.',
    '',
    '=== 자료 ===',
    context,
  ].join('\n')
  return [
    { role: 'system', content: system },
    { role: 'user', content: query },
  ]
}

type EdgeContext = { waitUntil?: (p: Promise<unknown>) => void }

export default async function handler(req: Request, ctx?: EdgeContext): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: CORS })

  // 본문 파싱만 먼저(빠름). 무거운 작업은 전부 스트림 안에서.
  let query = ''
  try { query = ((await req.json()) as { query?: string })?.query ?? '' } catch { /* ignore */ }
  query = String(query).trim().slice(0, 1000)

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`))
      const finish = () => { controller.enqueue(encoder.encode('data: [DONE]\n\n')); controller.close() }

      // 즉시 바이트를 흘려 게이트웨이가 연결을 유지하도록 한다(504 방지).
      controller.enqueue(encoder.encode(': connected\n\n'))

      try {
        // 배포 때 최신 임베딩을 만들지 못하면 build-embeddings.mjs가 자료를 비워 둔다. 옛 내용으로 답하지 않고 안내만 보낸다.
        if (RECORDS.length === 0) { send({ error: '챗봇 자료를 최신 포트폴리오에 맞춰 갱신하는 중이에요. 궁금한 점은 gksrnr66@gmail.com으로 보내주세요.' }); return finish() }
        const apiKey = (globalThis as { process?: { env?: Record<string, string> } }).process?.env?.OPENAI_API_KEY
        if (!apiKey) { send({ error: '서버에 OPENAI_API_KEY가 설정되지 않았습니다.' }); return finish() }
        if (!query) { send({ error: '질문을 입력해주세요.' }); return finish() }

        const qvec = await embedQuery(query, apiKey)
        const hits = retrieve(qvec)
        const contexts = hits.map(h => h.r)

        // RAG 질문 기록(부가 기능): 응답을 막지 않도록 fire-and-forget.
        // waitUntil이 있으면 응답 후에도 write가 끝나도록 맡기고, 실패는 삼킨다.
        const logging = logQuery({
          ts: new Date().toISOString(),
          query,
          topIds: hits.map(h => h.r.id),
          scores: hits.map(h => Math.round(h.score * 1000) / 1000),
        }).catch(() => { /* 로깅 실패는 챗에 영향 주지 않음 */ })
        if (ctx?.waitUntil) ctx.waitUntil(logging)

        const upstream = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          // temperature는 reasoning_effort가 none일 때만 쓸 수 있다
          body: JSON.stringify({ model: CHAT_MODEL, reasoning_effort: 'none', messages: buildMessages(query, contexts), stream: true, temperature: 0.3 }),
        }, CHAT_TIMEOUT_MS)

        if (!upstream.ok || !upstream.body) { send({ error: `AI 응답 생성 실패 (${upstream.status})` }); return finish() }

        const reader = upstream.body.getReader()
        const decoder = new TextDecoder()
        let buf = ''
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          const lines = buf.split('\n')
          buf = lines.pop() ?? ''
          for (const line of lines) {
            const t = line.trim()
            if (!t.startsWith('data:')) continue
            const payload = t.slice(5).trim()
            if (payload === '[DONE]') continue
            try {
              const token = JSON.parse(payload)?.choices?.[0]?.delta?.content
              if (token) send({ t: token })
            } catch { /* 불완전 조각 무시 */ }
          }
        }
        finish()
      } catch (e) {
        const aborted = (e as Error)?.name === 'AbortError'
        try { send({ error: aborted ? '응답 시간이 초과되었습니다. 다시 시도해주세요.' : '처리 중 오류가 발생했습니다.' }); finish() } catch { /* already closed */ }
      }
    },
  })

  return new Response(stream, {
    headers: {
      ...CORS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  })
}
