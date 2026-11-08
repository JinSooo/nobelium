import dayjs from '@/lib/dayjs'
import { config } from '@/lib/server/config'
import api from '@/lib/server/notion-api'
import { getPublicFileUrl, isNotionFileId } from '@/lib/server/notion-files'

const publication = new Map()

async function isPublishedPage (id) {
  let entry = publication.get(id)
  if (!entry || Date.now() >= entry.expires) {
    entry = {
      expires: Date.now() + 60000,
      value: api.fetchOfficialFiles(`pages/${id}`).then(page => {
        const database = process.env.NOTION_PAGE_ID?.replace(/-/g, '').toLowerCase()
        const properties = page.properties || {}
        const start = properties.date?.date?.start
        const date = start ? dayjs.tz(start, config.timezone).valueOf() : dayjs(page.created_time).valueOf()
        return !!(
          database && page.object === 'page' && !page.archived && !page.in_trash &&
          page.parent?.type === 'data_source_id' &&
          page.parent.database_id?.replace(/-/g, '').toLowerCase() === database &&
          properties.title?.title?.some(text => text.plain_text) &&
          properties.slug?.rich_text?.some(text => text.plain_text) &&
          ['Post', 'Page'].includes(properties.type?.select?.name) &&
          properties.status?.select?.name === 'Published' && date <= Date.now()
        )
      })
    }
    publication.set(id, entry)
    entry.value.catch(() => { if (publication.get(id) === entry) publication.delete(id) })
  }
  return entry.value
}

export default async function notionFile (req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).end()
  }
  if (!process.env.NOTION_API_TOKEN || !isNotionFileId(req.query.id)) return res.status(404).end()
  try {
    const url = await getPublicFileUrl(req.query.id, { has: isPublishedPage }, id => api.fetchOfficialFiles(`blocks/${id}`))
    if (!url) return res.status(404).end()
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600')
    return res.redirect(307, url)
  } catch (error) {
    return res.status(error.status === 404 ? 404 : 503).end()
  }
}
