// LLM provider adapters. Each one returns the raw answer text of the model.
// Keys are read from the environment and never logged.

export interface LlmProvider {
  name: string
  /** `image` is an optional reference picture as a base64 data URL. */
  complete(system: string, user: string, signal: AbortSignal, image?: string): Promise<string>
}

/** OpenAI-style user content: plain text, or text plus the reference picture. */
function chatUserContent(user: string, image?: string): unknown {
  if (!image) return user
  return [
    { type: 'text', text: user },
    { type: 'image_url', image_url: { url: image } },
  ]
}

/** Anthropic user content: the picture goes first as a base64 source block. */
function anthropicUserContent(user: string, image?: string): unknown {
  if (!image) return user
  const match = /^data:(image\/[a-z]+);base64,(.+)$/.exec(image)
  if (!match) throw new Error('The reference image is not a base64 data URL')
  return [
    { type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } },
    { type: 'text', text: user },
  ]
}

const MAX_TOKENS = 24000

function env(name: string): string | undefined {
  const value = Deno.env.get(name)?.trim()
  return value ? value : undefined
}

function requireEnv(name: string): string {
  const value = env(name)
  if (!value) throw new Error(`${name} is not set`)
  return value
}

async function postJson(
  provider: string,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal,
): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300)
    throw new Error(`${provider} answered ${res.status}: ${detail}`)
  }
  return (await res.json()) as Record<string, unknown>
}

/** Reads `choices[0].message.content` from an OpenAI-style answer. */
function chatContent(provider: string, data: Record<string, unknown>): string {
  const choices = data.choices as Array<{ message?: { content?: unknown } }> | undefined
  const content = choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error(`${provider} returned an empty answer`)
  }
  return content
}

function deepseek(): LlmProvider {
  return {
    name: 'deepseek',
    async complete(system, user, signal, image) {
      const data = await postJson(
        'deepseek',
        'https://api.deepseek.com/chat/completions',
        { Authorization: `Bearer ${requireEnv('DEEPSEEK_API_KEY')}` },
        {
          model: env('DEEPSEEK_MODEL') ?? 'deepseek-flash',
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: chatUserContent(user, image) },
          ],
          response_format: { type: 'json_object' },
          max_tokens: MAX_TOKENS,
          thinking: { type: env('LLM_THINKING') === 'off' ? 'disabled' : 'enabled' },
        },
        signal,
      )
      return chatContent('deepseek', data)
    },
  }
}

function anthropic(): LlmProvider {
  return {
    name: 'anthropic',
    async complete(system, user, signal, image) {
      const data = await postJson(
        'anthropic',
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': requireEnv('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' },
        {
          model: env('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5',
          max_tokens: MAX_TOKENS,
          system,
          messages: [{ role: 'user', content: anthropicUserContent(user, image) }],
        },
        signal,
      )
      const blocks = data.content as Array<{ type?: string; text?: unknown }> | undefined
      const text = blocks?.find((block) => block.type === 'text')?.text
      if (typeof text !== 'string' || !text.trim()) {
        throw new Error('anthropic returned an empty answer')
      }
      return text
    },
  }
}

/** Any OpenAI-compatible server, including local ones such as Ollama. */
function openai(): LlmProvider {
  return {
    name: 'openai',
    async complete(system, user, signal, image) {
      const base = (env('OPENAI_BASE_URL') ?? 'https://api.openai.com/v1').replace(/\/+$/, '')
      const key = env('OPENAI_API_KEY') // local servers may not need one
      const data = await postJson(
        'openai',
        `${base}/chat/completions`,
        key ? { Authorization: `Bearer ${key}` } : {},
        {
          model: requireEnv('OPENAI_MODEL'),
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: chatUserContent(user, image) },
          ],
          response_format: { type: 'json_object' },
        },
        signal,
      )
      return chatContent('openai', data)
    },
  }
}

export function pickProvider(): LlmProvider {
  const name = (env('LLM_PROVIDER') ?? 'deepseek').toLowerCase()
  if (name === 'deepseek') return deepseek()
  if (name === 'anthropic') return anthropic()
  if (name === 'openai') return openai()
  throw new Error(`Unknown LLM_PROVIDER "${name}"`)
}

/**
 * Parses the model answer even when it comes inside a ```json fence or with
 * prose around it: takes the text from the first `{` to the last `}`.
 */
export function extractJson(text: string): unknown {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error('The answer has no JSON object')
  return JSON.parse(text.slice(start, end + 1))
}
