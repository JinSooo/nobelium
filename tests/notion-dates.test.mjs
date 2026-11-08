import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'

function readScenario (build) {
  const result = spawnSync(process.execPath, ['--experimental-vm-modules', '-e', `
    const vm = require('node:vm')
    const fs = require('node:fs')
    const dayjs = require('dayjs')
    let reads = 0
    if (${build}) process.env.NEXT_PHASE = require('next/constants').PHASE_PRODUCTION_BUILD
    else delete process.env.NEXT_PHASE
    const root = '74b03d38-bd80-8297-ba6b-814f28ca1813'
    const synthetic = values => new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value)
    })
    const modules = {
      '@/lib/server/config': synthetic({ config: { timezone: 'Asia/Shanghai', sortByDate: false } }),
      'notion-utils': synthetic({ idToUuid: () => root }),
      dayjs: synthetic({ default: dayjs }),
      'next/constants': synthetic({ PHASE_PRODUCTION_BUILD: require('next/constants').PHASE_PRODUCTION_BUILD }),
      '@/lib/dayjs': new vm.SourceTextModule(fs.readFileSync('lib/dayjs.js', 'utf8')),
      'dayjs/plugin/utc': synthetic({ default: require('dayjs/plugin/utc') }),
      'dayjs/plugin/timezone': synthetic({ default: require('dayjs/plugin/timezone') }),
      '@/lib/server/notion-api': synthetic({ default: { getPage: async () => { reads++; return ({
        collection: { collection: { value: { schema: {} } } },
        collection_query: {}, block: {
          [root]: { value: { type: 'collection_view_page' } },
          article: { value: {} }, page: { value: {} }
        }
      }) } } }),
      './getAllPageIds': synthetic({ default: () => ['article', 'page'] }),
      './getPageProperties': synthetic({ default: async id => ({
        id, title: 'Published item ' + reads, slug: id,
        type: [id === 'page' ? 'Page' : 'Post'], status: ['Published'], date: { start_date: '2024-01-01' }
      }) }),
      './filterPublishedPosts': new vm.SourceTextModule(fs.readFileSync('lib/notion/filterPublishedPosts.js', 'utf8'))
    }
    ;(async () => {
      const module = new vm.SourceTextModule(fs.readFileSync('lib/notion/getAllPosts.js', 'utf8'))
      await module.link(specifier => {
        if (!modules[specifier]) throw new Error('Unexpected import: ' + specifier)
        return modules[specifier]
      })
      await module.evaluate()
      const first = await module.namespace.getAllPosts({ includePages: false })
      const second = await module.namespace.getAllPosts({ includePages: true })
      process.stdout.write(JSON.stringify({ reads, first: first.map(post => ({ date: post.date, title: post.title, type: post.type[0] })), second: second.map(post => ({ title: post.title, type: post.type[0] })) }))
    })().catch(error => { console.error(error); process.exitCode = 1 })
  `], { cwd: new URL('..', import.meta.url), encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}

test('article dates and metadata refresh work in a cold server process without loading the web app', () => {
  const result = readScenario(false)
  assert.equal(result.first[0].date, Date.UTC(2023, 11, 31, 16))
  assert.equal(result.reads, 2)
  assert.equal(result.first[0].title, 'Published item 1')
  assert.equal(result.second[0].title, 'Published item 2')
})

test('a static build shares one article index while retaining Page entries for later callers', () => {
  const result = readScenario(true)
  assert.equal(result.reads, 1)
  assert.deepEqual(result.first.map(post => post.type), ['Post'])
  assert.deepEqual(result.second.map(post => post.type), ['Post', 'Page'])
  assert.equal(result.second[0].title, 'Published item 1')
})
