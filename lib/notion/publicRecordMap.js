const publicProperties = new Set(['title', 'date', 'type', 'category', 'tags', 'slug', 'summary', 'icon', 'status'])

export default function publicRecordMap (recordMap, pageId, publishedPosts) {
  const publicPages = new Set(publishedPosts.map(post => post.id))
  if (!publicPages.has(pageId)) throw new Error('Cannot render an unpublished page')

  const kept = new Set()
  const publicSource = id => {
    const ancestors = new Set()
    while (id && !ancestors.has(id)) {
      ancestors.add(id)
      const block = recordMap.block[id]?.value
      if (!block) return false
      if (block.type === 'page') return publicPages.has(id)
      id = block.parent_table === 'block' ? block.parent_id : null
    }
    return false
  }
  const visit = id => {
    const block = recordMap.block[id]?.value
    if (!block || kept.has(id)) return
    if (['collection_view', 'collection_view_page'].includes(block.type)) return
    if (block.type === 'page' && !publicPages.has(id)) return
    kept.add(id)
    if (block.type === 'page' && id !== pageId) return
    block.content?.forEach(visit)
    const sourceId = block.format?.transclusion_reference_pointer?.id
    if (sourceId && publicSource(sourceId)) visit(sourceId)
  }
  visit(pageId)
  for (const id of publicPages) {
    if (recordMap.block[id]?.value?.type === 'page') kept.add(id)
  }

  const output = { block: {}, collection: {}, collection_view: {}, collection_query: {}, notion_user: {}, signed_urls: {}, preview_images: {} }
  const parentId = recordMap.block[pageId]?.value?.parent_id
  const parent = recordMap.collection?.[parentId]?.value
  if (parent) {
    output.collection[parentId] = {
      value: {
        id: parentId,
        name: parent.name,
        ...(parent.icon && { icon: parent.icon }),
        schema: Object.fromEntries(Object.entries(parent.schema || {}).filter(([, property]) => publicProperties.has(property.name)))
      }
    }
  }

  for (const id of kept) {
    const block = recordMap.block[id].value
    const value = { ...block }
    if (value.content) value.content = id !== pageId && value.type === 'page' ? [] : value.content.filter(child => kept.has(child))
    if (value.type === 'page') {
      const schema = recordMap.collection?.[value.parent_id]?.value?.schema || {}
      value.properties = Object.fromEntries(Object.entries(value.properties || {}).filter(([key]) => key === 'title' || publicProperties.has(schema[key]?.name)))
    }
    output.block[id] = { value }
    for (const table of ['signed_urls', 'preview_images']) {
      if (recordMap[table]?.[id]) output[table][id] = recordMap[table][id]
    }
  }

  const mentionedUsers = new Set()
  const findMentions = value => {
    if (!Array.isArray(value)) return
    if (value[0] === 'u' && typeof value[1] === 'string') mentionedUsers.add(value[1])
    value.forEach(findMentions)
  }
  Object.values(output.block).forEach(record => Object.values(record.value.properties || {}).forEach(findMentions))
  for (const id of mentionedUsers) {
    const user = recordMap.notion_user?.[id]?.value
    if (!user) continue
    const value = { id }
    for (const key of ['given_name', 'family_name', 'profile_photo']) {
      if (user[key] !== undefined) value[key] = user[key]
    }
    output.notion_user[id] = { value }
  }
  return output
}
