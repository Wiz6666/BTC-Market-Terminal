const fs = require('node:fs')
const path = require('node:path')

function releaseNotes(changelog, subject) {
  const [heading, ...rest] = changelog.replaceAll('\r', '').split(/^## /m).slice(1)
  const match = heading?.match(/^(v\d+\.\d+\.\d+) · \d{4}-\d{2}-\d{2}\n([\s\S]*)$/)
  if (!match || !match[2].trim()) throw new Error('Missing version, date or release notes')
  const tag = match[1]
  if (rest.some(s => s.startsWith(tag + ' '))) throw new Error('Duplicate release ' + tag)
  if (subject !== undefined && subject.split(' ', 2).join(' ') !== 'release: ' + tag)
    throw new Error('Release subject must match the latest changelog version ' + tag)
  return {tag, body: match[2].trim() + '\n'}
}

if (require.main === module) {
  const log = fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8')
  const {tag, body} = releaseNotes(log, process.argv[2] || '')
  fs.writeFileSync(process.argv[3], body)
  console.log(tag)
}

module.exports = releaseNotes
