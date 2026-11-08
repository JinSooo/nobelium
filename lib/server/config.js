const fs = require('fs')
const { resolve } = require('path')

const raw = fs.readFileSync(resolve(process.cwd(), 'blog.config.js'), 'utf-8')
const config = eval(`((module = { exports }) => { ${raw}; return module.exports })()`)

const clientConfig = { ...config }
delete clientConfig.notionAccessToken

module.exports = {
  config,
  clientConfig
}
