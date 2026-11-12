#!/usr/bin/env node
// Copies or links source MP4 files named <conceptId>.mp4 into public/videos.
//
// Usage: node scripts/linkVideos.mjs <sourceDir> [--copy]
// Videos are symlinked by default to avoid duplicating gigabytes; --copy copies.
import { copyFileSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const [sourceArg, ...flags] = process.argv.slice(2)
if (!sourceArg) {
  console.error('Usage: node scripts/linkVideos.mjs <sourceDir> [--copy]')
  process.exit(1)
}
const copy = flags.includes('--copy')
const source = resolve(sourceArg)
const target = join(root, 'public', 'videos')

const readJson = (name) => JSON.parse(readFileSync(join(root, 'src/generated', name), 'utf8'))
const concepts = readJson('concepts.json')
const conceptIds = new Set(concepts.map((concept) => concept.id))

mkdirSync(target, { recursive: true })
let done = 0
const skipped = []

for (const file of readdirSync(source).filter((f) => f.endsWith('.mp4'))) {
  const conceptId = file.slice(0, -4)
  if (!conceptIds.has(conceptId)) {
    skipped.push(file)
    continue
  }

  const destination = join(target, file)
  rmSync(destination, { force: true })
  if (copy) copyFileSync(join(source, file), destination)
  else symlinkSync(join(source, file), destination)
  done++
}

console.log(`${copy ? 'Copied' : 'Linked'} ${done} videos -> ${target}`)
skipped.forEach((f) => console.warn(`skipped (no matching lesson): ${f}`))
console.log(`Source MP4 files not matched to concept IDs: ${skipped.length}`)
