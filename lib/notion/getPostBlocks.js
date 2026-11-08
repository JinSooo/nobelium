import api from '@/lib/server/notion-api'
import publicRecordMap from './publicRecordMap'

export async function getPostBlocks (id, publishedPosts) {
  const pageBlock = await api.getPage(id, { fetchCollections: false })
  const recordMap = publicRecordMap(pageBlock, id, publishedPosts)
  if (process.env.NOTION_API_TOKEN) {
    for (const blockId of Object.keys(recordMap.signed_urls)) {
      recordMap.signed_urls[blockId] = `/api/notion-file/${blockId}`
    }
  }
  return recordMap
}
