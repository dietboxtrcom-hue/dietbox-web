// scripts/wc-inspect-order.mjs
import fs from 'fs'
import path from 'path'

const lines = fs.readFileSync(path.resolve(process.cwd(), '.env.local'), 'utf8').split(/\r?\n/)
for (const l of lines) {
  const i = l.indexOf('=')
  if (i > 0 && !l.startsWith('#')) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim()
}

const url = `${process.env.WC_STORE_URL.replace(/\/$/, '')}/wp-json/wc/v3/orders/18072?consumer_key=${process.env.WC_CONSUMER_KEY}&consumer_secret=${process.env.WC_CONSUMER_SECRET}`
const data = await (await fetch(url)).json()

console.log('--- BILLING ---', data.billing)
console.log('--- ORDER META ---', data.meta_data)
console.log('--- ITEM META ---', data.line_items?.[0]?.meta_data)