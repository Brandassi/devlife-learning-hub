#!/usr/bin/env node
// Audits public/videos against concepts.json and writes the available concept IDs:
//   { "<conceptId>": { "file": "<conceptId>.mp4" } }
//
// Usage: node scripts/buildVideoManifest.mjs [--check]
// --check exits non-zero when the manifest is stale or files are invalid/orphaned.
import { closeSync, openSync, readFileSync, readSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const videosDir = join(root, 'public', 'videos')
const manifestPath = join(root, 'src', 'generated', 'videoManifest.json')
const checkOnly = process.argv.includes('--check')

const readJson = (name) => JSON.parse(readFileSync(join(root, 'src/generated', name), 'utf8'))
const concepts = readJson('concepts.json')
const conceptIds = new Set(concepts.map((concept) => concept.id))
const duplicateConceptIds = concepts
  .map((concept) => concept.id)
  .filter((id, index, all) => all.indexOf(id) !== index)

// A playable file: resolves through symlinks, is non-empty and has an MP4 "ftyp" box.
function isValidMp4(path) {
  let fd

  try {
    if (statSync(path).size === 0) return false
    fd = openSync(path, 'r')
    const header = Buffer.alloc(8)
    return readSync(fd, header, 0, 8, 0) === 8 &&
      header.toString('latin1', 4, 8) === 'ftyp'
  } catch {
    return false
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

const files = readdirSync(videosDir).filter((f) => !f.startsWith('.'))
const orphans = files.filter((file) => {
  if (!file.endsWith('.mp4')) return true
  return !conceptIds.has(file.slice(0, -4))
})
const invalid = files.filter((file) =>
  file.endsWith('.mp4') && !orphans.includes(file) && !isValidMp4(join(videosDir, file)),
)

const manifest = {}
for (const concept of concepts) {
  const file = `${concept.id}.mp4`
  if (files.includes(file) && !invalid.includes(file)) {
    manifest[concept.id] = { file }
  }
}

const matched = Object.keys(manifest).length
const list = (items) => (items.length ? `\n    ${items.join('\n    ')}` : ' none')
console.log(`Video audit
  Total concepts:       ${concepts.length}
  Total video files:    ${files.length}
  Concepts with video:  ${matched}
  Concepts without:     ${concepts.length - matched}${concepts.length !== matched ? list(concepts.filter((concept) => !Object.hasOwn(manifest, concept.id)).map((concept) => concept.id)) : ''}
  Orphan videos:        ${orphans.length}${orphans.length ? list(orphans) : ''}
  Invalid/empty videos: ${invalid.length}${invalid.length ? list(invalid) : ''}
  Duplicate concept ids: ${duplicateConceptIds.length}${duplicateConceptIds.length ? list(duplicateConceptIds) : ''}
Manifest: ${manifestPath}`)

if (checkOnly) {
  let current = null
  try {
    current = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch {
    // A missing or malformed manifest is stale and will fail the check below.
  }
  const expected = JSON.stringify(manifest, null, 2) + '\n'
  const actual = current === null ? null : JSON.stringify(current, null, 2) + '\n'
  if (actual !== expected || orphans.length || invalid.length || duplicateConceptIds.length) {
    process.exitCode = 1
  }
} else {
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
}
