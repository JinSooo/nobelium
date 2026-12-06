import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInThisContext } from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const require = createRequire(import.meta.url)
const requireFromNext = createRequire(require.resolve('next/package.json'))
const { transformSync } = require('next/dist/build/swc')
const loadable = require('next/dist/shared/lib/loadable.shared-runtime').default
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function loadComponent (path, imports = {}) {
  const source = transformSync(read(path), {
    filename: path,
    jsc: { parser: { syntax: 'ecmascript', jsx: true }, transform: { react: { runtime: 'automatic' } } },
    styledJsx: {},
    module: { type: 'commonjs' }
  }).code
  const module = { exports: {} }
  const resolve = specifier => {
    if (Object.hasOwn(imports, specifier)) return imports[specifier]
    if (specifier.startsWith('prismjs/components/') || specifier.startsWith('react-notion-x/build/third-party/')) return {}
    if (specifier === 'styled-jsx/style') return requireFromNext(specifier)
    return require(specifier)
  }
  runInThisContext(`(function(require, module, exports) { ${source}\n})`)(resolve, module, module.exports)
  return module.exports.default
}

test('a collapsed Notion toggle includes its prompt in the first HTML response', async () => {
  const notion = await import('react-notion-x/build/index.js')
  const Toggle = loadComponent('components/notion-blocks/Toggle.js', { 'react-notion-x': notion })
  const Renderer = loadComponent('components/NotionRenderer.js', {
    '@/consts': { FONTS_SANS: 'sans-serif' },
    '@/lib/config': { useConfig: () => ({ font: 'sans-serif' }) },
    '@/lib/notion/mapImageUrl': { default: url => url, __esModule: true },
    '@/components/notion-blocks/Toggle': Toggle,
    'react-notion-x': notion,
    'react-notion-x/build/third-party/code': {
      Code: ({ block }) => React.createElement('pre', null, React.createElement('code', null, block.properties.title[0][0]))
    }
  })
  const page = '00000000-0000-4000-8000-000000000001'
  const toggle = '00000000-0000-4000-8000-000000000002'
  const prompt = '00000000-0000-4000-8000-000000000003'
  const records = [
    { id: page, type: 'page', properties: { title: [['Weekly']] }, content: [toggle] },
    { id: toggle, type: 'toggle', properties: { title: [['提示词']] }, content: [prompt], parent_id: page, parent_table: 'block' },
    { id: prompt, type: 'code', properties: { title: [['Prompt on first render']], language: [['Markdown']] }, parent_id: toggle, parent_table: 'block' }
  ]
  const recordMap = {
    block: Object.fromEntries(records.map(value => [value.id, { value }])),
    collection: {}, collection_view: {}, collection_query: {}, notion_user: {}, signed_urls: {}, preview_images: {}
  }
  await loadable.preloadAll()
  const html = renderToStaticMarkup(React.createElement(Renderer, { recordMap, rootPageId: page }))
  assert.match(html, /<details class="nobelium-block nobelium-toggle">.*?<summary[^>]*>.*?提示词.*?<\/summary>.*?<pre><code>Prompt on first render<\/code><\/pre>.*?<\/details>/s)
})

test('quoted text follows the article font size', () => {
  const postcss = require('postcss')
  const libraryStyles = readFileSync(require.resolve('react-notion-x/src/styles.css'), 'utf8')
  const styles = postcss.parse(libraryStyles + '\n' + read('styles/notion.css'))
  let quoteFontSize
  styles.walkRules('.notion-quote', rule => {
    rule.walkDecls('font-size', declaration => { quoteFontSize = declaration.value })
  })
  assert.equal(quoteFontSize, 'inherit')
})
