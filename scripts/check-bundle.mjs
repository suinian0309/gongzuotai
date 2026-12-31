#!/usr/bin/env node
/**
 * 插件构建产物门禁（跨平台，Windows / Linux / macOS 通用）：
 * 1. 验证 lib/client.js、lib/index.js、lib/index.d.ts 均存在；
 * 2. 验证 lib/client.js 满足单一 chunk 契约（禁止动态 import() 拆分）；
 * 3. 验证 lib/client.js 尾部导出干净的 { name, inject, apply }；
 * 4. 验证 lib/client.js 体积不超过预算上限（防止大型静态数据集重新回流前端 bundle）；
 * 5. 验证 Host 侧 lib/datasets/ 静态目录 JSON 产物完整可解析。
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MAX_CLIENT_BYTES = 7 * 1024 * 1024 // 7 MiB 上限（原 12.3 MiB，迁出静态数据集后应显著低于此阈值）

const requiredEntries = ['lib/client.js', 'lib/index.js', 'lib/index.d.ts']
const errors = []

for (const rel of requiredEntries) {
  const full = join(ROOT, rel)
  if (!existsSync(full)) errors.push(`missing required build artifact: ${rel}`)
}

const clientPath = join(ROOT, 'lib/client.js')
let clientSize = 0
if (existsSync(clientPath)) {
  const stat = statSync(clientPath)
  clientSize = stat.size
  if (clientSize > MAX_CLIENT_BYTES) {
    errors.push(
      `lib/client.js size ${(clientSize / 1024 / 1024).toFixed(2)} MiB exceeds budget ${(MAX_CLIENT_BYTES / 1024 / 1024).toFixed(2)} MiB`,
    )
  }
  const source = readFileSync(clientPath, 'utf8')
  if (/require\(["']\.\/[^"']+\.js["']\)/.test(source)) {
    errors.push('Harness client must not require split local scripts')
  }
  if (source.includes('import(')) {
    errors.push('lib/client.js contains dynamic import( — violates single-chunk Harness contract')
  }
  if (!source.includes('return { name, inject, apply }')) {
    errors.push('lib/client.js missing expected footer: return { name, inject, apply }')
  }
}

const requiredDatasets = [
  'lib/datasets/prompts.json',
  'lib/datasets/gpt-image-2.json',
  'lib/datasets/prompts.manifest.json',
  'lib/datasets/muse-prompts.json',
  'lib/datasets/muse-prompts.manifest.json',
  'lib/datasets/software.json',
  'lib/datasets/websites.json',
  'lib/datasets/welfare.json',
  'lib/datasets/tool-welfare.manifest.json',
]

for (const rel of requiredDatasets) {
  const full = join(ROOT, rel)
  if (!existsSync(full)) {
    errors.push(`missing dataset artifact: ${rel}`)
    continue
  }
  try {
    JSON.parse(readFileSync(full, 'utf8'))
  } catch (cause) {
    errors.push(`invalid JSON in ${rel}: ${cause instanceof Error ? cause.message : String(cause)}`)
  }
}

if (errors.length > 0) {
  console.error('Bundle check failed:')
  for (const err of errors) console.error(`  - ${err}`)
  process.exit(1)
}

console.log(
  `Bundle check passed: lib/client.js = ${(clientSize / 1024 / 1024).toFixed(2)} MiB (budget ${(MAX_CLIENT_BYTES / 1024 / 1024).toFixed(2)} MiB), ${requiredDatasets.length} dataset JSON files verified.`,
)
