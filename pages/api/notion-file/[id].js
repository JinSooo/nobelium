import { getAllPosts } from '@/lib/notion'
import api from '@/lib/server/notion-api'
import { getPublicFileUrl, isNotionFileId } from '@/lib/server/notion-files'

let publication
let publicationExpires = 0

async function publishedPageIds () {
  if (!publication || Date.now() >= publicationExpires) {
    publicationExpires = Date.now() + 60000
    publication = getAllPosts({ includePages: true }).then(posts => new Set(posts.map(post => post.id)))
    publication.catch(() => { publicationExpires = 0 })
  }
  return publication
}

export default async function notionFile (req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).end()
  }
  if (!process.env.NOTION_API_TOKEN || !isNotionFileId(req.query.id)) return res.status(404).end()
  try {
    const url = await getPublicFileUrl(req.query.id, await publishedPageIds(), id => api.fetchOfficialFiles(`blocks/${id}`))
    if (!url) return res.status(404).end()
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600')
    return res.redirect(307, url)
  } catch (error) {
    return res.status(error.status === 404 ? 404 : 503).end()
  }
}
