import assert from 'node:assert/strict'
import { test } from 'node:test'
import client from '../lib/server/notion-api.js'

test('private files use official signed URLs, including nested and paginated image blocks', async () => {
 const previous={token:process.env.NOTION_API_TOKEN,fetch:globalThis.fetch,sign:client.getSignedFileUrls}
 const calls=[]
 process.env.NOTION_API_TOKEN='official-file-regression-token'
 client.getSignedFileUrls=async files=>({signedUrls:files.map(()=> 'https://file.notion.com/expired')})
 globalThis.fetch=async(url,options)=>{
  calls.push(String(url));assert.equal(options.headers.Authorization,'Bearer official-file-regression-token')
  assert.equal(options.headers['Notion-Version'],'2026-03-11')
  const parsed=new URL(url)
  if(parsed.pathname.endsWith('/page/children')&&!parsed.searchParams.has('start_cursor'))return Response.json({results:[{id:'image-1',type:'image',image:{type:'file',file:{url:'https://s3.amazonaws.com/first?X-Amz-Signature=fixture'}}},{id:'private-sibling',type:'image',image:{type:'file',file:{url:'https://s3.amazonaws.com/private'}}}],has_more:true,next_cursor:'next cursor'})
  if(parsed.pathname.endsWith('/page/children')){assert.equal(parsed.searchParams.get('start_cursor'),'next cursor');return Response.json({results:[{id:'image-2',type:'image',image:{type:'file',file:{url:'https://s3.amazonaws.com/second?X-Amz-Signature=fixture'}}}],has_more:false})}
  assert(parsed.pathname.endsWith('/column/children'));return Response.json({results:[{id:'image-3',type:'image',image:{type:'file',file:{url:'https://s3.amazonaws.com/third?X-Amz-Signature=fixture'}}}],has_more:false})
 }
 const recordMap={block:Object.fromEntries(['image-1','image-2','image-3'].map((id,i)=>[id,{value:{id,type:'image',parent_id:i===2?'column':'page',parent_table:'block',properties:{source:[['attachment:file:photo.jpg']]}}}])),signed_urls:{}}
 try{
  await client.addSignedUrls({recordMap,contentBlockIds:Object.keys(recordMap.block)})
  assert.equal(recordMap.signed_urls['image-1'],'https://s3.amazonaws.com/first?X-Amz-Signature=fixture')
  assert.equal(recordMap.signed_urls['image-2'],'https://s3.amazonaws.com/second?X-Amz-Signature=fixture')
  assert.equal(recordMap.signed_urls['image-3'],'https://s3.amazonaws.com/third?X-Amz-Signature=fixture')
  assert.equal(recordMap.signed_urls['private-sibling'],undefined)
  assert.equal(calls.length,3)
 }finally{if(previous.token===undefined)delete process.env.NOTION_API_TOKEN;else process.env.NOTION_API_TOKEN=previous.token;globalThis.fetch=previous.fetch;client.getSignedFileUrls=previous.sign}
})

test('official file lookups retry bounded rate limits and fail on missing attachments', async()=>{
 const previous={token:process.env.NOTION_API_TOKEN,fetch:globalThis.fetch,sign:client.getSignedFileUrls};process.env.NOTION_API_TOKEN='official-file-regression-token';client.getSignedFileUrls=async files=>({signedUrls:files.map(()=> 'https://file.notion.com/expired')})
 const map=()=>({block:{image:{value:{id:'image',type:'image',parent_id:'page',parent_table:'block',properties:{source:[['attachment:file:image.png']]}}}},signed_urls:{}})
 let calls=0
 try{
  globalThis.fetch=async()=>{calls++;if(calls===1)return new Response('{}',{status:429,headers:{'Retry-After':'0'}});return Response.json({results:[{id:'image',type:'image',image:{type:'file',file:{url:'https://s3.amazonaws.com/image?X-Amz-Signature=fixture'}}}],has_more:false})}
  const result=map();await client.addSignedUrls({recordMap:result,contentBlockIds:['image']});assert.equal(calls,2);assert(result.signed_urls.image.includes('X-Amz-Signature'))
  calls=0;globalThis.fetch=async()=>{calls++;return new Response('{}',{status:429,headers:{'Retry-After':'0'}})}
  await assert.rejects(client.addSignedUrls({recordMap:map(),contentBlockIds:['image']}),/429/);assert.equal(calls,4)
  globalThis.fetch=async()=>Response.json({results:[],has_more:false})
  await assert.rejects(client.addSignedUrls({recordMap:map(),contentBlockIds:['image']}),/file URLs/)
 }finally{if(previous.token===undefined)delete process.env.NOTION_API_TOKEN;else process.env.NOTION_API_TOKEN=previous.token;globalThis.fetch=previous.fetch;client.getSignedFileUrls=previous.sign}
})
