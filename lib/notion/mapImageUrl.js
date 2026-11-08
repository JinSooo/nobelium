import { defaultMapImageUrl } from 'react-notion-x'

export default function mapImageUrl (url, block) {
  if (!url) return null
  if (/^\/api\/notion-file\/[0-9a-f-]{36}$/i.test(url)) return url
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' && (
      ['file.notion.com', 'file.notion.so'].includes(parsed.hostname) ||
      (parsed.hostname.endsWith('.amazonaws.com') && parsed.searchParams.has('X-Amz-Signature'))
    )) return url
  } catch {}
  return defaultMapImageUrl(url, block)?.replace('https://www.notion.so/image/', 'https://app.notion.com/image/')
}
