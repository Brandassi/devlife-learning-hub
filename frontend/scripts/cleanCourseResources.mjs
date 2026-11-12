#!/usr/bin/env node
// Usage: node scripts/cleanCourseResources.mjs [input.json] [output.json]
// Defaults: src/generated/CourseResources.json -> src/generated/CourseResources.cleaned.json
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const input = resolve(process.argv[2] ?? `${root}/src/generated/CourseResources.json`)
const output = resolve(process.argv[3] ?? input.replace(/\.json$/, '.cleaned.json'))

const FIELDS = ['lessonNumber', 'videoTitle', 'videoId', 'videoUrl', 'embedUrl', 'duration']
const URL_FIELDS = new Set(['videoUrl', 'embedUrl'])

const decodeEntities = (s) =>
  s
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')

// Pure URL from either an anchor tag (href wins) or a string polluted with tags.
function extractUrl(value) {
  if (typeof value !== 'string') return value
  const href = value.match(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
  const raw = href ? (href[1] ?? href[2]) : value.replace(/<[^>]*>/g, '')
  return decodeEntities(raw).trim()
}

const stripTags = (value) => decodeEntities(value.replace(/<[^>]*>/g, '')).trim()

const data = JSON.parse(readFileSync(input, 'utf8'))
if (!Array.isArray(data)) {
  console.error('Input must be a JSON array.')
  process.exit(1)
}

const errors = []
const warnings = []
const cleaned = data.map((entry, i) => {
  const label = `[${i}] lesson ${entry?.lessonNumber}`
  const out = {}
  for (const field of FIELDS) {
    if (!(field in entry)) {
      errors.push(`${label}: missing "${field}"`)
      continue
    }
    out[field] = URL_FIELDS.has(field) ? extractUrl(entry[field]) : entry[field]
  }
  for (const extra of Object.keys(entry).filter((k) => !FIELDS.includes(k))) {
    warnings.push(`${label}: dropped extra property "${extra}"`)
  }

  // Non-URL text fields are preserved; HTML is only removed if present.
  for (const field of ['videoTitle', 'videoId', 'duration']) {
    if (typeof out[field] === 'string' && /<[^>]*>/.test(out[field])) {
      out[field] = stripTags(out[field])
      warnings.push(`${label}: removed HTML from "${field}"`)
    }
  }

  const { videoId } = out
  if (typeof videoId !== 'string' || !videoId) {
    errors.push(`${label}: invalid videoId`)
  } else {
    const embed = `https://www.youtube.com/embed/${videoId}`
    const watch = `https://www.youtube.com/watch?v=${videoId}`
    if (out.embedUrl !== embed) errors.push(`${label}: embedUrl "${out.embedUrl}" !== "${embed}"`)
    if (out.videoUrl !== watch) errors.push(`${label}: videoUrl "${out.videoUrl}" !== "${watch}"`)
  }
  return out
})

if (errors.length) {
  console.error(`Validation failed (${errors.length}):\n` + errors.map((e) => `  - ${e}`).join('\n'))
  process.exit(1)
}

writeFileSync(output, JSON.stringify(cleaned, null, 2) + '\n')
warnings.forEach((w) => console.warn(`warn: ${w}`))
console.log(`OK: ${cleaned.length} lessons -> ${output}`)
