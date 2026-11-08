import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import client from '../lib/server/notion-api.js'

test('private Notion credentials stay out of client configuration', () => {
  const result = spawnSync(process.execPath, ['-e', `
    const { config, clientConfig } = require('./lib/server/config')
    process.stdout.write(JSON.stringify({
      serverHasToken: config.notionAccessToken === 'regression-test-token',
      clientHasToken: Object.hasOwn(clientConfig, 'notionAccessToken')
    }))
  `], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, NOTION_ACCESS_TOKEN: 'regression-test-token' },
    encoding: 'utf8'
  })
  assert.equal(result.status, 0)
  assert.deepEqual(JSON.parse(result.stdout), { serverHasToken: true, clientHasToken: false })
})

test('the migrated database and article records reach the existing renderer', async () => {
  const id = '74b03d38-bd80-8297-ba6b-814f28ca1813'
  const articleId = '13203d38-bd80-8316-a6dd-01a2a583ca4b'
  const server = createServer((request, response) => {
    assert.equal(request.url, '/loadPageChunk')
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({
      recordMap: {
        __version__: 3,
        block: {
          [id]: { spaceId: 'workspace', value: { role: 'reader', value: { id, type: 'collection_view', content: [] } } },
          [articleId]: { spaceId: 'workspace', value: { role: 'reader', value: { id: articleId, type: 'page', content: [] } } }
        }
      }
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const previousUrl = client._apiBaseUrl
  client._apiBaseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    const page = await client.getPage(id, { fetchCollections: false, fetchMissingBlocks: false, signFileUrls: false })
    assert.equal(page.block[id].value.type, 'collection_view')
    assert.equal(page.block[articleId].value.type, 'page')
    assert.equal(page.block[articleId].role, 'reader')
  } finally {
    client._apiBaseUrl = previousUrl
    await new Promise(resolve => server.close(resolve))
  }
})

test('a limited Notion response is retried before returning page data', async () => {
  const id = '74b03d38-bd80-8297-ba6b-814f28ca1813'
  let requests = 0
  const server = createServer((request, response) => {
    requests++
    response.setHeader('Content-Type', 'application/json')
    if (requests === 1) {
      response.writeHead(429, { 'Retry-After': '0' })
      response.end(JSON.stringify({ error: 'rate limited' }))
    } else {
      response.end(JSON.stringify({ recordMap: { block: { [id]: { value: { id, type: 'page', content: [] } } } } }))
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const previousUrl = client._apiBaseUrl
  client._apiBaseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    const page = await client.getPage(id, { fetchCollections: false, fetchMissingBlocks: false, signFileUrls: false })
    assert.equal(page.block[id].value.type, 'page')
    assert.equal(requests, 2)
  } finally {
    client._apiBaseUrl = previousUrl
    await new Promise(resolve => server.close(resolve))
  }
})

test('a persistent Notion rate limit stops after three retries', async () => {
  let requests = 0
  const server = createServer((request, response) => {
    requests++
    response.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '0' })
    response.end(JSON.stringify({ error: 'rate limited' }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const previousUrl = client._apiBaseUrl
  client._apiBaseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    await assert.rejects(client.getPage('74b03d38-bd80-8297-ba6b-814f28ca1813'), error => error.response?.statusCode === 429)
    assert.equal(requests, 4)
  } finally {
    client._apiBaseUrl = previousUrl
    await new Promise(resolve => server.close(resolve))
  }
})

test('private attachment images receive signed URLs before rendering', async () => {
  const id = '74b03d38-bd80-8297-ba6b-814f28ca1813'
  const imageId = '13203d38-bd80-8316-a6dd-01a2a583ca4b'
  const source = 'attachment:9660a484-daa2-4a90-b29e-edfe1d10a2ba:image.png'
  const signedUrl = 'https://file.notion.com/f/f/workspace/image.png?signature=fixture'
  let signedRequests = 0
  const server = createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json')
    if (request.url === '/getSignedFileUrls') {
      signedRequests++
      response.end(JSON.stringify({ signedUrls: [signedUrl] }))
    } else {
      response.end(JSON.stringify({ recordMap: { block: {
        [id]: { value: { id, type: 'page', content: [imageId] } },
        [imageId]: { value: { id: imageId, type: 'image', properties: { source: [[source]] }, file_ids: ['file'] } }
      } } }))
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const previousUrl = client._apiBaseUrl
  client._apiBaseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    const page = await client.getPage(id, { fetchCollections: false, fetchMissingBlocks: false })
    assert.equal(page.signed_urls[imageId], signedUrl)
    assert.equal(signedRequests, 1)
  } finally {
    client._apiBaseUrl = previousUrl
    await new Promise(resolve => server.close(resolve))
  }
})
