import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getPublicFileUrl } from '../lib/server/notion-files.js'
import mapImageUrl from '../lib/notion/mapImageUrl.js'

const fileId = '41203d38-bd80-8024-a291-c3553f21ffe9'
const pageId = '41203d38-bd80-8011-b10b-c549212b32dc'
const url = 'https://prod-files-secure.s3.us-west-2.amazonaws.com/workspace/photo.png?X-Amz-Signature=fixture'
const image = { id: fileId, type: 'image', image: { type: 'file', file: { url } }, parent: { type: 'page_id', page_id: pageId } }

test('published attachments have stable browser links and freshly resolved destinations', async () => {
  assert.equal(mapImageUrl(`/api/notion-file/${fileId}`, image), `/api/notion-file/${fileId}`)
  const ids = new Set([pageId])
  assert.equal(await getPublicFileUrl(fileId, ids, async () => image), url)
  const renewed = `${url}-renewed`
  assert.equal(await getPublicFileUrl(fileId, ids, async () => ({ ...image, image: { type: 'file', file: { url: renewed } } })), renewed)
})

test('private or archived attachments cannot be downloaded through public file links', async () => {
  assert.equal(await getPublicFileUrl(fileId, new Set(), async () => image), null)
  assert.equal(await getPublicFileUrl(fileId, new Set([pageId]), async () => ({ ...image, archived: true })), null)
  assert.equal(await getPublicFileUrl(fileId, new Set([pageId]), async () => ({ ...image, image: { type: 'external', external: { url: 'https://example.com' } } })), null)
  assert.equal(await getPublicFileUrl(fileId, new Set([pageId]), async () => ({ ...image, image: { type: 'file', file: { url: 'http://localhost/secret' } } })), null)
  assert.equal(await getPublicFileUrl('invalid', new Set([pageId]), async () => { throw new Error('Invalid ID reached Notion') }), null)
})

test('nested attachments require a published owning page and reject cycles or archived parents', async () => {
  const columnId = '41203d38-bd80-80d8-9936-e3a2f0921cdc'
  const nested = { ...image, parent: { type: 'block_id', block_id: columnId } }
  const parent = { id: columnId, type: 'column', parent: image.parent }
  const read = async id => id === fileId ? nested : parent
  assert.equal(await getPublicFileUrl(fileId, new Set([pageId]), read), url)
  assert.equal(await getPublicFileUrl(fileId, new Set(), read), null)
  assert.equal(await getPublicFileUrl(fileId, new Set([pageId]), async id => id === fileId ? nested : { ...parent, archived: true }), null)
  assert.equal(await getPublicFileUrl(fileId, new Set([pageId]), async () => nested), null)
})
