import assert from 'node:assert/strict'
import { test } from 'node:test'
import mapImageUrl from '../lib/notion/mapImageUrl.js'

test('signed private Notion images reach their file host without an extra proxy', () => {
  for (const url of [
    'https://file.notion.com/f/f/workspace/photo.jpg?signature=fixture',
    'https://file.notion.so/f/f/workspace/photo.jpg?signature=fixture',
    'https://prod-files-secure.s3.us-west-2.amazonaws.com/workspace/photo.jpg?X-Amz-Signature=fixture'
  ]) assert.equal(mapImageUrl(url, { id: 'image', parent_table: 'block' }), url)
})

test('ordinary images retain the Notion proxy on the current application host', () => {
  const url = new URL(mapImageUrl('https://example.com/photo.jpg', { id: 'image', parent_table: 'block' }))
  assert.equal(url.origin, 'https://app.notion.com')
  assert.equal(url.searchParams.get('id'), 'image')
  assert.equal(mapImageUrl(null, {}), null)
})
