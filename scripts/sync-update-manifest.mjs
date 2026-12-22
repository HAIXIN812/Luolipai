import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BUNDLED_CHANGELOG } from '../apps/web/src/data/changelog-snapshot.ts'
import { GITHUB_MIRROR_PREFIXES, UPDATE_GITHUB_REPO } from '../apps/web/src/update-config.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const manifestPath = path.join(rootDir, 'update-manifest.json')
const gradlePath = path.join(rootDir, 'mobile', 'android', 'app', 'build.gradle')

function readGradleVersion() {
  const text = fs.readFileSync(gradlePath, 'utf8')
  const verName = /versionName\s+"([^"]+)"/.exec(text)?.[1] || '1.0.0'
  const verCode = Number(/versionCode\s+(\d+)/.exec(text)?.[1] || '1')
  return { verName, verCode }
}

const gradleVer = readGradleVersion()
const repo = (process.env.REPO_NAME || UPDATE_GITHUB_REPO).trim()
const versionName = (process.env.VER_NAME || gradleVer.verName).trim()
const versionCode = Number(process.env.VER_CODE || gradleVer.verCode) || gradleVer.verCode
const tag = (process.env.TAG_NAME || `v${versionName}`).trim()
const apkName = (process.env.APK_NAME || `luolipai-release-v${versionName}.apk`).trim()
const sha256 = (process.env.APK_SHA256 || '').trim().toLowerCase()
const size = Number(process.env.APK_SIZE_BYTES || 0) || 0
const isBeta = /-beta/i.test(versionName)
const channel = isBeta ? 'beta' : 'stable'
const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')

const apkUrl = ['https:/', 'github.com', repo, 'releases', 'download', tag, apkName].join('/')
const mirrors = GITHUB_MIRROR_PREFIXES.map((prefix) => `${prefix}${apkUrl}`)

const existingManifest = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  : { schemaVersion: 1, beta: null, stable: null, changelog: [] }

const mergedMap = new Map()
for (const entry of BUNDLED_CHANGELOG) {
  if (!entry?.versionName || !entry?.notes) continue
  mergedMap.set(`${entry.versionCode}:${entry.versionName}`, {
    channel: entry.channel || (/-beta/i.test(entry.versionName) ? 'beta' : 'stable'),
    versionCode: entry.versionCode,
    versionName: entry.versionName,
    notes: entry.notes
  })
}

const currentNotes =
  BUNDLED_CHANGELOG.find((c) => c.versionName === versionName || c.versionCode === versionCode)?.notes ||
  `洛理派 v${versionName} 正式发布`

mergedMap.set(`${versionCode}:${versionName}`, {
  channel,
  versionCode,
  versionName,
  notes: currentNotes
})

const changelog = Array.from(mergedMap.values()).sort((a, b) => (b.versionCode || 0) - (a.versionCode || 0))

const asset = {
  mirrors,
  apkUrl,
  size,
  notes: currentNotes,
  publishedAt: now,
  sha256,
  channel,
  versionName,
  versionCode
}

const nextManifest = {
  updatedAt: now,
  schemaVersion: 1,
  beta: isBeta ? asset : existingManifest.beta && existingManifest.beta.versionCode >= 55 ? existingManifest.beta : null,
  stable: isBeta ? existingManifest.stable || null : asset,
  changelog
}

fs.writeFileSync(manifestPath, JSON.stringify(nextManifest, null, 2) + '\n', 'utf8')
console.log(`Synced ${manifestPath} -> ${channel} v${versionName} (code ${versionCode}), ${changelog.length} changelog entries`)
