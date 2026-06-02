# Hono URL Shortener

A simple URL shortener built with [Hono](https://hono.dev) and Node.js. Features a REST API with an inline dark-themed frontend.

## Features

- **Create short URLs** — `POST /api/shorten`
- **Redirect** — `GET /s/:code` (increments click count)
- **Click tracking** — `GET /api/urls/:code/stats`
- **List all URLs** — `GET /api/urls`
- **Frontend** — served at `/`

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## API Examples

### Shorten a URL

```bash
curl -X POST http://localhost:3000/api/shorten \
  -H "Content-Type: application/json" \
  -d '{"url": "https://hono.dev"}'
```

### Get click stats

```bash
curl http://localhost:3000/api/urls/<code>/stats
```

### List all URLs

```bash
curl http://localhost:3000/api/urls
```

## Tech Stack

- [Hono](https://hono.dev) — ultrafast web framework
- [@hono/node-server](https://github.com/honojs/node-server) — Node.js adapter
- In-memory storage (resets on restart)
