import Link from 'next/link'
import { useConfig } from '@/lib/config'
import { useLocale } from '@/lib/locale'

const Pagination = ({ page, showNext, basePath }) => {
  const BLOG = useConfig()
  const locale = useLocale()
  const currentPage = +page
  const firstPage = basePath || BLOG.path || '/'
  const pagePath = basePath || ''
  let additionalClassName = 'justify-between'
  if (currentPage === 1 && showNext) additionalClassName = 'justify-end'
  if (currentPage !== 1 && !showNext) additionalClassName = 'justify-start'
  return (
    <div
      className={`flex font-medium text-black dark:text-gray-100 ${additionalClassName}`}
    >
      {currentPage !== 1 && (
        <Link
          href={
            currentPage - 1 === 1
              ? firstPage
              : `${pagePath}/page/${currentPage - 1}`
          }
        >
          <button rel="prev" className="block cursor-pointer">
            ← {locale.PAGINATION.PREV}
          </button>
        </Link>
      )}
      {showNext && (
        <Link href={`${pagePath}/page/${currentPage + 1}`}>
          <button rel="next" className="block cursor-pointer">
            {locale.PAGINATION.NEXT} →
          </button>
        </Link>
      )}
    </div>
  )
}

export default Pagination
