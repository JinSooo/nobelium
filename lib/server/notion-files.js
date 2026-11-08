const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isNotionFileId = id => typeof id === 'string' && uuid.test(id)

export async function getPublicFileUrl (id, publishedIds, readBlock) {
  if (!isNotionFileId(id)) return null
  const block = await readBlock(id)
  if (!block || block.archived || block.in_trash || !['image', 'file', 'audio', 'video', 'pdf'].includes(block.type)) return null
  const media = block[block.type]
  if (media?.type !== 'file' || !media.file?.url) return null
  const url = new URL(media.file.url)
  if (url.protocol !== 'https:' || !(
    url.hostname.endsWith('.amazonaws.com') || ['file.notion.com', 'file.notion.so'].includes(url.hostname)
  )) return null

  const seen = new Set([id])
  let parent = block.parent
  while (parent?.type === 'block_id') {
    if (seen.has(parent.block_id) || seen.size > 32) return null
    seen.add(parent.block_id)
    const ancestor = await readBlock(parent.block_id)
    if (!ancestor || ancestor.archived || ancestor.in_trash) return null
    parent = ancestor.parent
  }
  return parent?.type === 'page_id' && await publishedIds.has(parent.page_id) ? url.href : null
}
