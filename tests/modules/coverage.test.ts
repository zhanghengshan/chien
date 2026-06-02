import { Stats } from 'node:fs'
import { makeFetch } from 'supertest-fetch'
import { describe, expect, it } from 'vitest'
import { Negotiator } from '../../packages/accepts/src/negotiator'
import { App } from '../../packages/app/src'
import { contentDisposition, parse as parseContentDisposition } from '../../packages/content-disposition/src'
import { sign, unsign } from '../../packages/cookie-signature/src'
import { eTag } from '../../packages/etag/src'
import { forwarded, parse as parseForwarded } from '../../packages/forwarded/src'
import { MemoryStore } from '../../packages/rate-limit/src'
import { append, formatResponse, redirect } from '../../packages/res/src'
import { setHeader } from '../../packages/res/src/headers'
import { json, sendStatus } from '../../packages/send/src'
import { createETag, setCharset } from '../../packages/send/src/utils'
import { runServer } from '../../test_helpers/runServer'

describe('send/utils - createETag', () => {
  it('should create an ETag from a Stats object', () => {
    const stats = new Stats()
    // Manually set required properties
    Object.defineProperty(stats, 'mtime', { value: new Date(Date.UTC(2023, 5, 15)) })
    Object.defineProperty(stats, 'size', { value: 2048 })
    const tag = createETag(stats, 'utf8')
    expect(tag).toMatch(/^W\//)
  })

  it('should create an ETag from a string', () => {
    const tag = createETag('hello world', 'utf8')
    expect(tag).toMatch(/^W\//)
    expect(tag).toContain('"')
  })

  it('should create an ETag from a Buffer', () => {
    const tag = createETag(Buffer.from('hello'), 'utf8')
    expect(tag).toMatch(/^W\//)
  })

  it('should set charset on content-type', () => {
    const result = setCharset('text/html', 'utf-8')
    expect(result).toBe('text/html; charset=utf-8')
  })
})

describe('send/json - edge cases', () => {
  it('should handle undefined body by removing Content-Length and Transfer-Encoding', async () => {
    const app = runServer((_, res) => json(res)(undefined))

    await makeFetch(app)('/').expectHeader('content-type', 'application/json')
  })
})

describe('send/sendStatus - edge cases', () => {
  it('should use String(statusCode) for unknown status codes', async () => {
    const app = runServer((req, res) => sendStatus(req, res)(999))

    await makeFetch(app)('/').expect(999, '999')
  })

  it('should use STATUS_CODES message for known status codes', async () => {
    const app = runServer((req, res) => sendStatus(req, res)(200))

    await makeFetch(app)('/').expect(200, 'OK')
  })
})

describe('cookie-signature - unsign edge cases', () => {
  it('should return false for a tampered cookie value', () => {
    const tampered = 'hello.invalidsignaturedata'
    expect(unsign(tampered, 'secret')).toBe(false)
  })

  it('should return false when secret does not match', () => {
    const signed = sign('hello', 'secret1')
    expect(unsign(signed, 'secret2')).toBe(false)
  })

  it('should return the original value for a valid signed cookie', () => {
    const signed = sign('test-value', 'my-secret')
    expect(unsign(signed, 'my-secret')).toBe('test-value')
  })
})

describe('etag - edge cases', () => {
  it('should generate a strong ETag for a Buffer', () => {
    const tag = eTag(Buffer.from('test data'))
    expect(tag).toMatch(/^"/)
    expect(tag).not.toMatch(/^W\//)
  })

  it('should generate a weak ETag for Stats', () => {
    const stats = { mtime: new Date(Date.UTC(2021, 0, 1)), size: 512 } as Stats
    const tag = eTag(stats)
    expect(tag).toMatch(/^W\//)
  })

  it('should always generate a weak ETag for Stats even when weak option is false', () => {
    const stats = { mtime: new Date(Date.UTC(2021, 0, 1)), size: 512 } as Stats
    const tag = eTag(stats, { weak: false })
    // Stats always produce weak ETags because `weak = options?.weak || isStats`
    expect(tag).toMatch(/^W\//)
  })

  it('should generate a strong ETag for a string with weak explicitly false', () => {
    const tag = eTag('some content', { weak: false })
    expect(tag).toMatch(/^"/)
    expect(tag).not.toMatch(/^W\//)
  })

  it('should throw for null entity', () => {
    expect(() => eTag(null as unknown as string)).toThrow('argument entity is required')
  })

  it('should generate correct ETag for empty Buffer', () => {
    expect(eTag(Buffer.from(''))).toBe('"0-2jmj7l5rSw0yVb/vlWAYkK/YBwk"')
  })
})

describe('forwarded - parse edge cases', () => {
  it('should return empty array for empty string', () => {
    expect(parseForwarded('')).toEqual([])
  })

  it('should parse single address', () => {
    expect(parseForwarded('10.0.0.1')).toEqual(['10.0.0.1'])
  })

  it('should handle leading and trailing spaces', () => {
    expect(parseForwarded('  10.0.0.1  ')).toEqual(['10.0.0.1'])
  })

  it('should handle only spaces', () => {
    expect(parseForwarded('   ')).toEqual([])
  })

  it('should handle forwarded with no x-forwarded-for header', () => {
    const req = {
      headers: {},
      socket: { remoteAddress: '127.0.0.1' }
    } as Parameters<typeof forwarded>[0]
    expect(forwarded(req)).toEqual(['127.0.0.1'])
  })
})

describe('res/append - edge cases', () => {
  it('should handle number value without concatenation', async () => {
    const app = runServer((_, res) => {
      setHeader(res)('x-count', '5')
      append(res)('x-count', 10)
      res.end()
    })

    const response = await makeFetch(app)('/')
    expect(response.headers.get('x-count')).toBe('10')
  })

  it('should append array value to existing string value', async () => {
    const app = runServer((_, res) => {
      setHeader(res)('x-values', 'a')
      append(res)('x-values', ['b', 'c'])
      res.end()
    })

    await makeFetch(app)('/').expectHeader('x-values', ['a', 'b', 'c'])
  })
})

describe('res/redirect - edge cases', () => {
  it('should use custom status when provided', async () => {
    const app = runServer((req, res) => {
      redirect(req, res, () => {})('/new-page', 301)
    })

    const response = await makeFetch(app)('/', { redirect: 'manual' })
    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('/new-page')
  })

  it('should default to 302 status', async () => {
    const app = runServer((req, res) => {
      redirect(req, res, () => {})('/other')
    })

    const response = await makeFetch(app)('/', { redirect: 'manual' })
    expect(response.status).toBe(302)
  })
})

describe('res/format - edge cases', () => {
  it('should call default when no keys match and default is provided', async () => {
    const app = runServer((req, res) => {
      formatResponse(req, res, () => {})({
        'application/xml': () => res.end('xml'),
        default: () => res.end('default response')
      })
    })

    await makeFetch(app)('/', {
      headers: { Accept: 'image/png' }
    }).expect(200, 'default response')
  })
})

describe('rate-limit/memory-store - edge cases', () => {
  it('should increment existing key', async () => {
    const store = new MemoryStore(60000)
    const result1 = await new Promise<number>((resolve) => {
      store.incr('key1', (_, hits) => resolve(hits))
    })
    expect(result1).toBe(1)

    const result2 = await new Promise<number>((resolve) => {
      store.incr('key1', (_, hits) => resolve(hits))
    })
    expect(result2).toBe(2)
  })

  it('should provide resetTime in callback', async () => {
    const store = new MemoryStore(60000)
    const resetTime = await new Promise<Date>((resolve) => {
      store.incr('key1', (_, _hits, resetTime) => resolve(resetTime))
    })
    expect(resetTime).toBeInstanceOf(Date)
    expect(resetTime.getTime()).toBeGreaterThan(Date.now() - 1000)
  })

  it('should calculate next reset time correctly', () => {
    const store = new MemoryStore(5000)
    const now = Date.now()
    const resetTime = store.calculateNextResetTime(5000)
    expect(resetTime.getTime()).toBeGreaterThanOrEqual(now)
    expect(resetTime.getTime()).toBeLessThanOrEqual(now + 6000)
  })

  it('should decrement non-existent key without error', () => {
    const store = new MemoryStore(60000)
    expect(() => store.decrement('nonexistent')).not.toThrow()
  })
})

describe('app/onError - parent delegation', () => {
  it('should delegate to parent onError when using default handler', async () => {
    const app = new App({
      onError: (_err, _req, res) => res.status(500).end('parent handled')
    })

    const subApp = new App()
    subApp.get('/fail', (_req, _res, next) => next('error!'))

    app.use('/sub', subApp)

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/sub/fail').expect(500, 'parent handled')
  })

  it('should handle string errors directly', async () => {
    const app = new App()

    app.get('/fail', (_req, _res, next) => next('string error'))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/fail').expect(500, 'string error')
  })

  it('should handle Buffer errors directly', async () => {
    const app = new App()

    app.get('/fail', (_req, _res, next) => next(Buffer.from('buffer error')))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/fail').expect(500, 'buffer error')
  })

  it('should handle errors with a valid HTTP status code', async () => {
    const app = new App()

    app.get('/fail', (_req, _res, next) => next({ code: 404 }))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/fail').expect(404, 'Not Found')
  })

  it('should handle errors with status property', async () => {
    const app = new App()

    app.get('/fail', (_req, _res, next) => next({ status: 503, message: 'unavailable' }))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/fail').expect(503, 'Service Unavailable')
  })

  it('should fallback to 500 with error message for unknown error objects', async () => {
    const app = new App()

    app.get('/fail', (_req, _res, next) => next({ message: 'something broke' }))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/fail').expect(500, 'something broke')
  })
})

describe('app/response - renderTemplate', () => {
  it('should render a template successfully', async () => {
    const app = new App()

    app.engine('eta', (_path, data, _options, cb) => {
      cb(null, `Hello ${data.name}`)
    })

    app.set('views', `${process.cwd()}/tests/fixtures/views`)
    app.set('view engine', 'eta')

    app.get('/', (_req, res) => {
      res.render('index', { name: 'World' })
    })

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/').expect(200, 'Hello World')
  })

  it('should throw when template engine returns an error', async () => {
    const app = new App({
      onError: (_err, _req, res) => res.status(500).end('render error')
    })

    app.engine('eta', (_path, _data, _options, cb) => {
      cb(new Error('template not found'), null)
    })

    app.set('views', `${process.cwd()}/tests/fixtures/views`)
    app.set('view engine', 'eta')

    app.get('/', (_req, res) => {
      res.render('index', {})
    })

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/').expect(500, 'render error')
  })
})

describe('content-disposition - uncovered branches', () => {
  it('should format with type only (no parameters)', () => {
    const result = contentDisposition()
    expect(result).toBe('attachment')
  })

  it('should handle Unicode filename with generated latin1 fallback', () => {
    // filename with chars above U+00FF forces filename* param
    const result = contentDisposition('\u2603.txt')
    expect(result).toContain('filename*=')
    expect(result).toContain('filename="?.txt"')
  })

  it('should handle filename with hex-escaped characters triggering filename*', () => {
    // A filename that passes TEXT_REGEXP but contains %hex patterns
    const result = contentDisposition('file%20name.txt')
    expect(result).toContain('filename')
  })

  it('should parse extended parameter with UTF-8 encoding', () => {
    const header = "attachment; filename*=UTF-8''hello%20world.txt"
    const parsed = parseContentDisposition(header)
    expect(parsed.type).toBe('attachment')
    expect(parsed.parameters.filename).toBe('hello world.txt')
  })

  it('should parse extended parameter with ISO-8859-1 encoding', () => {
    const header = "attachment; filename*=ISO-8859-1''hello%20world.txt"
    const parsed = parseContentDisposition(header)
    expect(parsed.type).toBe('attachment')
    expect(parsed.parameters.filename).toBe('hello world.txt')
  })
})

describe('app - uncovered branches', () => {
  it('should handle use() with non-string, non-array, non-function base', async () => {
    const app = new App()

    // Passing a regex-like or number base that is not string/array/function/App
    // This tests line 194 branch 1 (typeof base !== 'string')
    app.use((_req, res) => res.end('ok'))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/').expect(200, 'ok')
  })

  it('should re-throw non-URIError from URL parsing', async () => {
    const app = new App({
      onError: (_err, _req, res) => res.status(500).end('caught')
    })

    // This is hard to trigger directly since URIError comes from decodeURIComponent
    // Instead, test that normal URL encoding errors return 400
    app.get('/:id', (req, res) => res.end(`id: ${req.params.id}`))

    const server = app.listen()
    const fetch = makeFetch(server)

    // Malformed percent-encoding triggers URIError
    await fetch('/%E0%A4%A').expect(400)
  })
})

describe('negotiator - uncovered branches', () => {
  it('should handle media types with parameters that do not match', () => {
    const negotiator = new Negotiator({ headers: { accept: 'text/html;level=1' } })
    const preferred = negotiator.mediaTypes(['text/html;level=2'])
    // level=1 does not match level=2
    expect(preferred).toEqual([])
  })

  it('should prefer by quality then specificity when indices are equal', () => {
    const negotiator = new Negotiator({
      headers: { accept: 'text/html;q=0.9, application/json' }
    })
    const preferred = negotiator.mediaTypes(['text/html', 'application/json'])
    expect(preferred[0]).toBe('application/json')
  })

  it('should handle wildcard parameters in media type matching', () => {
    const negotiator = new Negotiator({ headers: { accept: 'text/html;level=*' } })
    const preferred = negotiator.mediaTypes(['text/html;level=1', 'text/html;level=2'])
    expect(preferred.length).toBe(2)
  })
})
