import Container from '@/components/Container'
import BlogPost from '@/components/BlogPost'
import Pagination from '@/components/Pagination'
import { useConfig } from '@/lib/config'
import { getAllPosts } from '@/lib/notion'
import { clientConfig } from '@/lib/server/config'

export default function Weekly ({ postsToShow, page, showNext }) {
  const { title } = useConfig()
  const slug = page === 1 ? 'weekly' : `weekly/page/${page}`

  return (
    <Container title={`Weekly | ${title}`} description="每周的发现、记录与思考。" slug={slug}>
      <h1 className="mb-8 text-2xl font-medium text-black dark:text-gray-100">Weekly</h1>
      {postsToShow.map(post => <BlogPost key={post.id} post={post} />)}
      {!postsToShow.length && <p className="text-gray-500 dark:text-gray-300">No weekly posts yet.</p>}
      {(page > 1 || showNext) && <Pagination page={page} showNext={showNext} basePath="/weekly" />}
    </Container>
  )
}

export async function getStaticProps ({ params }) {
  const segments = params?.page || []
  if (segments.length && (segments.length !== 2 || segments[0] !== 'page' || !/^(?:[2-9]|[1-9]\d+)$/.test(segments[1]))) {
    return { notFound: true }
  }

  const page = segments.length ? Number(segments[1]) : 1
  if (!Number.isSafeInteger(page)) return { notFound: true }

  const posts = await getAllPosts({ includePages: false })
  const weeklyPosts = posts
    .filter(post => post.category?.includes('Weekly'))
    .sort((a, b) => b.date - a.date)
  const start = (page - 1) * clientConfig.postsPerPage
  if (page > 1 && start >= weeklyPosts.length) return { notFound: true, revalidate: 1 }

  return {
    props: {
      postsToShow: weeklyPosts.slice(start, start + clientConfig.postsPerPage),
      page,
      showNext: start + clientConfig.postsPerPage < weeklyPosts.length
    },
    revalidate: 1
  }
}

export async function getStaticPaths () {
  return {
    paths: [{ params: { page: [] } }],
    fallback: 'blocking'
  }
}
