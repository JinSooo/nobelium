import { NotionAPI } from 'notion-client'

const { NOTION_ACCESS_TOKEN } = process.env

class MigratedNotionAPI extends NotionAPI {
  async addSignedUrls (options) {
    await super.addSignedUrls(options)
    const { recordMap, contentBlockIds = Object.keys(recordMap.block), gotOptions } = options
    const files = contentBlockIds.flatMap(id => {
      const block = recordMap.block[id]?.value
      if (!block || !['image', 'file', 'audio', 'video', 'pdf'].includes(block.type)) return []
      const url = block.properties?.source?.[0]?.[0]
      if (!url || !(url.startsWith('attachment:') || url.startsWith('https://prod-files-secure.s3.'))) return []
      return [{ permissionRecord: { table: 'block', id }, url }]
    })
    if (!files.length) return
    if (process.env.NOTION_API_TOKEN) return this.addOfficialFileUrls(files, recordMap)
    const { signedUrls } = await this.getSignedFileUrls(files, gotOptions)
    if (signedUrls?.length !== files.length) throw new Error('Notion did not return all requested file URLs')
    files.forEach((file, index) => { recordMap.signed_urls[file.permissionRecord.id] = signedUrls[index] })
  }

  async addOfficialFileUrls (files, recordMap) {
    const wanted = new Set(files.map(file => file.permissionRecord.id))
    for (const id of wanted) delete recordMap.signed_urls[id]
    const parents = new Set(files.map(file => recordMap.block[file.permissionRecord.id]?.value?.parent_id))
    for (const parentId of parents) {
      if (!parentId) throw new Error('Notion did not return all requested file URLs')
      let cursor
      do {
        const query = new URLSearchParams({ page_size: '100' })
        if (cursor) query.set('start_cursor', cursor)
        const result = await this.fetchOfficialFiles(`blocks/${encodeURIComponent(parentId)}/children?${query}`)
        for (const block of result.results) {
          if (!wanted.has(block.id)) continue
          const media = block[block.type]
          if (media?.type === 'file' && media.file?.url) recordMap.signed_urls[block.id] = media.file.url
        }
        cursor = result.has_more ? result.next_cursor : null
        if (result.has_more && !cursor) throw new Error('Notion did not return the next file lookup cursor')
      } while (cursor)
    }
    if (files.some(file => !recordMap.signed_urls[file.permissionRecord.id])) {
      throw new Error('Notion did not return all requested file URLs')
    }
  }

  async fetchOfficialFiles (path) {
    for (let attempt = 0; ; attempt++) {
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 350))
      const response = await globalThis.fetch(`https://api.notion.com/v1/${path}`, {
        headers: {
          Authorization: `Bearer ${process.env.NOTION_API_TOKEN}`,
          'Notion-Version': '2026-03-11'
        },
        signal: AbortSignal.timeout(30000)
      })
      if (response.status === 429 && attempt < 3) {
        const retryAfter = Number(response.headers.get('retry-after'))
        const delay = Number.isFinite(retryAfter) && retryAfter >= 0
          ? Math.min(retryAfter * 1000, 30000)
          : 1000 * (2 ** attempt)
        await new Promise(resolve => setTimeout(resolve, delay))
        continue
      }
      if (!response.ok) {
        const error = new Error(`Notion file lookup failed (HTTP ${response.status})`)
        error.status = response.status
        throw error
      }
      return response.json()
    }
  }

  async fetch (request) {
    let response
    for (let attempt = 0; ; attempt++) {
      try {
        response = await super.fetch(request)
        break
      } catch (error) {
        if (error.response?.statusCode !== 429 || attempt === 3) throw error
        const retryAfter = Number(error.response.headers['retry-after'])
        const delay = Number.isFinite(retryAfter) && retryAfter >= 0
          ? Math.min(retryAfter * 1000, 30000)
          : 1000 * (2 ** attempt)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    const recordMap = response.recordMap
    if (recordMap?.__version__ === 3) {
      for (const records of Object.values(recordMap)) {
        if (!records || typeof records !== 'object') continue
        for (const [id, record] of Object.entries(records)) {
          if (record?.value?.value) records[id] = record.value
        }
      }
    }
    return response
  }
}

const client = new MigratedNotionAPI({
  apiBaseUrl: 'https://app.notion.com/api/v3',
  authToken: NOTION_ACCESS_TOKEN
})

export default client
