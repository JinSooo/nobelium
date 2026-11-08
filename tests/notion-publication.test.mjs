import assert from 'node:assert/strict'
import { test } from 'node:test'
import publicRecordMap from '../lib/notion/publicRecordMap.js'

test('public article payloads exclude draft references, private collections, credentials and account details', () => {
  const recordMap = {
    block: {
      post: { value: { id: 'post', type: 'page', parent_id: 'blog', properties: { title: [['Published']], secret: [['private-password']] }, content: ['paragraph', 'draft', 'private-database'] } },
      paragraph: { value: { id: 'paragraph', type: 'text', properties: { title: [['Public body']] } } },
      draft: { value: { id: 'draft', type: 'page', content: ['draft-body'], properties: { title: [['Private draft title']] } } },
      'draft-body': { value: { id: 'draft-body', type: 'text', properties: { title: [['Private draft body']] } } },
      'private-database': { value: { id: 'private-database', type: 'collection_view', collection_id: 'private' } },
      related: { value: { id: 'related', type: 'page', content: ['unrequested-body'], properties: { title: [['Published reference']] } } },
      'unrequested-body': { value: { id: 'unrequested-body', type: 'text' } }
    },
    collection: {
      blog: { value: { id: 'blog', name: [['Blog']], schema: { title: { name: 'title' }, secret: { name: 'password' } } } },
      private: { value: { name: [['Private database title']] } }
    },
    collection_query: { private: { view: { blockIds: ['draft'] } } },
    notion_user: { user: { value: { given_name: 'Author', email: 'private-account@example.invalid' } } },
    signed_urls: { paragraph: 'public-asset', draft: 'private-asset' }
  }
  const output = publicRecordMap(recordMap, 'post', [{ id: 'post' }, { id: 'related' }])
  assert.deepEqual(Object.keys(output.block).sort(), ['paragraph', 'post', 'related'])
  assert.deepEqual(output.block.post.value.content, ['paragraph'])
  assert.deepEqual(output.block.related.value.content, [])
  assert.deepEqual(Object.keys(output.collection), ['blog'])
  assert.deepEqual(output.collection_query, {})
  assert.deepEqual(output.signed_urls, { paragraph: 'public-asset' })
  const serialized = JSON.stringify(output)
  for (const secret of ['Private draft', 'Private database', 'private-password', 'private-account', 'private-asset', 'unrequested-body']) {
    assert.equal(serialized.includes(secret), false, secret)
  }
  assert.equal(serialized.includes('Public body'), true)
  assert.equal(recordMap.block.post.value.properties.secret[0][0], 'private-password')
})

test('an unpublished root page cannot be rendered with server credentials', () => {
  assert.throws(() => publicRecordMap({ block: {} }, 'draft', []), /unpublished/)
})

test('synced content is retained only when its source belongs to a published page', () => {
  const block = {
    post: { value: { id: 'post', type: 'page', content: ['public-reference', 'private-reference'] } },
    'public-reference': { value: { type: 'transclusion_reference', format: { transclusion_reference_pointer: { id: 'public-source' } } } },
    'private-reference': { value: { type: 'transclusion_reference', format: { transclusion_reference_pointer: { id: 'private-source' } } } },
    'public-source': { value: { type: 'transclusion_container', parent_id: 'published', parent_table: 'block', content: ['public-body'] } },
    'private-source': { value: { type: 'transclusion_container', parent_id: 'draft', parent_table: 'block', content: ['private-body'] } },
    published: { value: { id: 'published', type: 'page', properties: { title: [['Public source page']] } } },
    draft: { value: { id: 'draft', type: 'page' } },
    'public-body': { value: { type: 'text', properties: { title: [['Public synced body']] } } },
    'private-body': { value: { type: 'text', properties: { title: [['Private synced body']] } } }
  }
  const output = publicRecordMap({ block }, 'post', [{ id: 'post' }, { id: 'published' }])
  assert.equal(JSON.stringify(output).includes('Public synced body'), true)
  assert.equal(JSON.stringify(output).includes('Private synced body'), false)
  assert.equal(Object.hasOwn(output.block, 'private-source'), false)
})
