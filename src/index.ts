import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { serve } from '@hono/node-server'

interface UrlEntry {
  id: string
  originalUrl: string
  shortCode: string
  clicks: number
  createdAt: string
}

const urls = new Map<string, UrlEntry>()

function generateShortCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

const app = new Hono()

app.use('/api/*', cors())

// Create a short URL
app.post('/api/shorten', async (c) => {
  const body = await c.req.json<{ url: string }>()
  const { url } = body

  if (!url) {
    return c.json({ error: 'URL is required' }, 400)
  }

  try {
    new URL(url)
  } catch {
    return c.json({ error: 'Invalid URL format' }, 400)
  }

  const shortCode = generateShortCode()
  const entry: UrlEntry = {
    id: shortCode,
    originalUrl: url,
    shortCode,
    clicks: 0,
    createdAt: new Date().toISOString(),
  }
  urls.set(shortCode, entry)

  return c.json(
    {
      shortCode,
      shortUrl: `${new URL(c.req.url).origin}/s/${shortCode}`,
      originalUrl: url,
    },
    201
  )
})

// List all URLs
app.get('/api/urls', (c) => {
  const allUrls = Array.from(urls.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )
  return c.json(allUrls)
})

// Get stats for a short URL
app.get('/api/urls/:code/stats', (c) => {
  const code = c.req.param('code')
  const entry = urls.get(code)

  if (!entry) {
    return c.json({ error: 'Short URL not found' }, 404)
  }

  return c.json(entry)
})

// Redirect short URL
app.get('/s/:code', (c) => {
  const code = c.req.param('code')
  const entry = urls.get(code)

  if (!entry) {
    return c.json({ error: 'Short URL not found' }, 404)
  }

  entry.clicks++
  return c.redirect(entry.originalUrl, 302)
})

// Serve frontend
app.get('/', (c) => {
  const origin = new URL(c.req.url).origin
  return c.html(renderFrontend(origin))
})

function renderFrontend(origin: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>URL Shortener — Hono</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0f172a;
      color: #e2e8f0;
      min-height: 100vh;
      display: flex;
      justify-content: center;
      padding: 40px 16px;
    }
    .container { max-width: 700px; width: 100%; }
    h1 {
      font-size: 2rem;
      text-align: center;
      margin-bottom: 8px;
      background: linear-gradient(135deg, #ff6b35, #f7931e);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .subtitle {
      text-align: center;
      color: #94a3b8;
      margin-bottom: 32px;
      font-size: 0.95rem;
    }
    .card {
      background: #1e293b;
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 24px;
      border: 1px solid #334155;
    }
    .form-group { display: flex; gap: 12px; }
    input[type="url"] {
      flex: 1;
      padding: 12px 16px;
      border-radius: 8px;
      border: 1px solid #475569;
      background: #0f172a;
      color: #e2e8f0;
      font-size: 1rem;
      outline: none;
    }
    input[type="url"]:focus { border-color: #ff6b35; }
    button {
      padding: 12px 24px;
      border-radius: 8px;
      border: none;
      background: linear-gradient(135deg, #ff6b35, #f7931e);
      color: white;
      font-weight: 600;
      font-size: 1rem;
      cursor: pointer;
      white-space: nowrap;
    }
    button:hover { opacity: 0.9; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .result {
      margin-top: 16px;
      padding: 12px 16px;
      background: #0f172a;
      border-radius: 8px;
      border: 1px solid #334155;
      display: none;
    }
    .result.show { display: block; }
    .result a {
      color: #ff6b35;
      text-decoration: none;
      font-weight: 500;
      word-break: break-all;
    }
    .result a:hover { text-decoration: underline; }
    .error { color: #ef4444; margin-top: 12px; display: none; }
    .error.show { display: block; }
    h2 { font-size: 1.25rem; margin-bottom: 16px; color: #f8fafc; }
    table { width: 100%; border-collapse: collapse; }
    th, td {
      text-align: left;
      padding: 10px 12px;
      border-bottom: 1px solid #334155;
      font-size: 0.9rem;
    }
    th { color: #94a3b8; font-weight: 500; }
    td a { color: #38bdf8; text-decoration: none; }
    td a:hover { text-decoration: underline; }
    .clicks-badge {
      display: inline-block;
      background: #1e3a5f;
      color: #38bdf8;
      padding: 2px 10px;
      border-radius: 12px;
      font-size: 0.85rem;
      font-weight: 600;
    }
    .empty-state { text-align: center; color: #64748b; padding: 24px; }
    .original-url {
      max-width: 280px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>URL Shortener</h1>
    <p class="subtitle">Built with Hono</p>

    <div class="card">
      <div class="form-group">
        <input type="url" id="urlInput" placeholder="https://example.com/very-long-url" />
        <button id="shortenBtn" onclick="shortenUrl()">Shorten</button>
      </div>
      <div class="error" id="error"></div>
      <div class="result" id="result">
        Short URL: <a id="shortLink" href="#" target="_blank"></a>
      </div>
    </div>

    <div class="card">
      <h2>Your Links</h2>
      <div id="linksTable">
        <p class="empty-state">No links yet. Shorten a URL above!</p>
      </div>
    </div>
  </div>

  <script>
    const ORIGIN = '${origin}';

    async function shortenUrl() {
      const input = document.getElementById('urlInput');
      const btn = document.getElementById('shortenBtn');
      const result = document.getElementById('result');
      const error = document.getElementById('error');
      const shortLink = document.getElementById('shortLink');

      error.classList.remove('show');
      result.classList.remove('show');

      const url = input.value.trim();
      if (!url) {
        error.textContent = 'Please enter a URL';
        error.classList.add('show');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Shortening...';

      try {
        const res = await fetch('/api/shorten', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || 'Failed to shorten URL');
        }

        shortLink.href = data.shortUrl;
        shortLink.textContent = data.shortUrl;
        result.classList.add('show');
        input.value = '';
        loadLinks();
      } catch (err) {
        error.textContent = err.message;
        error.classList.add('show');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Shorten';
      }
    }

    async function loadLinks() {
      try {
        const res = await fetch('/api/urls');
        const links = await res.json();
        const container = document.getElementById('linksTable');

        if (links.length === 0) {
          container.innerHTML = '<p class="empty-state">No links yet. Shorten a URL above!</p>';
          return;
        }

        let html = '<table><thead><tr><th>Short URL</th><th>Original URL</th><th>Clicks</th></tr></thead><tbody>';
        for (const link of links) {
          const shortUrl = ORIGIN + '/s/' + link.shortCode;
          html += '<tr>';
          html += '<td><a href="' + shortUrl + '" target="_blank">/s/' + link.shortCode + '</a></td>';
          html += '<td class="original-url" title="' + escapeHtml(link.originalUrl) + '"><a href="' + escapeHtml(link.originalUrl) + '" target="_blank">' + escapeHtml(link.originalUrl) + '</a></td>';
          html += '<td><span class="clicks-badge">' + link.clicks + '</span></td>';
          html += '</tr>';
        }
        html += '</tbody></table>';
        container.innerHTML = html;
      } catch (err) {
        console.error('Failed to load links:', err);
      }
    }

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    document.getElementById('urlInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') shortenUrl();
    });

    loadLinks();
    setInterval(loadLinks, 5000);
  </script>
</body>
</html>`
}

const port = 3000
console.log(`URL Shortener running at http://localhost:${port}`)
serve({ fetch: app.fetch, port })
