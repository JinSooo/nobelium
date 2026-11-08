import { getAllPosts } from '@/lib/notion'
import { generateRss } from '@/lib/rss'
export async function getServerSideProps ({ res }) {
  res.setHeader('Content-Type', 'text/xml')
  const posts = await getAllPosts({ includePages: true })
  const latestPosts = posts.filter(post => post.type?.[0] === 'Post').slice(0, 10)
  const xmlFeed = await generateRss(latestPosts, posts)
  res.write(xmlFeed)
  res.end()
  return {
    props: {}
  }
}
const feed = () => null
export default feed
