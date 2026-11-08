import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'

function runRoute () {
  const result = spawnSync(process.execPath, ['--experimental-vm-modules', '-e', `
    const vm = require('node:vm')
    const fs = require('node:fs')
    const dayjs = require('dayjs')
    dayjs.extend(require('dayjs/plugin/utc'))
    dayjs.extend(require('dayjs/plugin/timezone'))
    const database = '74b03d38-bd80-8297-ba6b-814f28ca1813'
    const file = '41203d38-bd80-8024-a291-c3553f21ffe9'
    let owner = 'published', indexReads = 0, pageReads = 0, destination = 'first'
    process.env.NOTION_PAGE_ID = database.replace(/-/g, '')
    process.env.NOTION_API_TOKEN = 'official-route-fixture'
    const page = id => ({
      object: 'page', id,
      parent: { type: 'data_source_id', database_id: id === 'other' ? 'different-database' : database },
      archived: id === 'archived', created_time: '2024-01-01T00:00:00Z',
      properties: {
        title: { title: [{ plain_text: 'Published article' }] },
        slug: { rich_text: [{ plain_text: id === 'no-slug' ? '' : id }] },
        type: { select: { name: id === 'other-type' ? 'Note' : 'Post' } },
        status: { select: { name: id === 'draft' ? 'Draft' : 'Published' } },
        date: { date: { start: id === 'future' ? '2999-01-01' : '2024-01-01' } }
      }
    })
    const synthetic = values => new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value)
    })
    const modules = {
      '@/lib/notion': synthetic({ getAllPosts: async () => { indexReads++; throw new Error('Internal Notion API is rate limited') } }),
      '@/lib/dayjs': synthetic({ default: dayjs }),
      '@/lib/server/config': synthetic({ config: { timezone: 'Asia/Shanghai' } }),
      '@/lib/server/notion-api': synthetic({ default: { fetchOfficialFiles: async path => {
        if (path.startsWith('pages/')) { pageReads++; return page(path.slice(6)) }
        if (path !== 'blocks/' + file) throw new Error('Unexpected official request: ' + path)
        return { id: file, type: 'image', image: { type: 'file', file: { url: 'https://file.notion.com/' + destination } }, parent: { type: 'page_id', page_id: owner } }
      } } }),
      '@/lib/server/notion-files': new vm.SourceTextModule(fs.readFileSync('lib/server/notion-files.js', 'utf8'))
    }
    ;(async () => {
      const module = new vm.SourceTextModule(fs.readFileSync('pages/api/notion-file/[id].js', 'utf8'))
      await module.link(specifier => {
        if (!modules[specifier]) throw new Error('Unexpected import: ' + specifier)
        return modules[specifier]
      })
      await module.evaluate()
      const call = async () => {
        const result = { headers: {} }
        const res = {
          setHeader: (key, value) => { result.headers[key] = value },
          status: code => { result.code = code; return res },
          end: () => {}, redirect: (code, url) => { result.code = code; result.url = url }
        }
        await module.namespace.default({ method: 'GET', query: { id: file } }, res)
        return result
      }
      const published = await call()
      destination = 'renewed'
      const renewed = await call()
      const denied = {}
      for (owner of ['draft', 'archived', 'other', 'future', 'no-slug', 'other-type']) denied[owner] = await call()
      process.stdout.write(JSON.stringify({ published, renewed, denied, indexReads, pageReads }))
    })().catch(error => { console.error(error); process.exitCode = 1 })
  `], { cwd: new URL('..', import.meta.url), encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}

test('public file downloads work when the internal database API is rate limited', () => {
  const result = runRoute()
  assert.equal(result.published.code, 307)
  assert.equal(result.published.url, 'https://file.notion.com/first')
  assert.equal(result.renewed.url, 'https://file.notion.com/renewed')
  assert.equal(result.indexReads, 0)
  assert.equal(result.pageReads, 7)
})

test('official publication checks reject drafts, future posts and pages from another database', () => {
  const result = runRoute()
  assert.equal(result.published.code, 307)
  for (const response of Object.values(result.denied)) assert.equal(response.code, 404)
})
