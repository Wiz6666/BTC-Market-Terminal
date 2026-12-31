const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const read = file => fs.readFileSync(path.join(root,file),'utf8').replaceAll('\r','')
const docs = new Map(fs.readdirSync(root).filter(f=>/^README.*\.md$/.test(f)).map(f=>[f,read(f)]))
const anchors = s => new Set([...s.matchAll(/^#+ (.+)$/gm)].map(m=>
  m[1].toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-')))
const images = s => [...s.matchAll(/(?:src="|\]\()((?:\.\/)?assets\/[^")]+\.png)/g)].map(m=>m[1])
const checkMath = s => {
  assert.doesNotMatch(s,/\\operatorname\s*\{/)
  assert.equal((s.match(/^\x60{3}/gm)||[]).length%2,0)
  assert.equal((s.match(/^\$\$$/gm)||[]).length%2,0)
  for (const [,formula] of s.matchAll(/^\x60{3}math\n([^]*?)^\x60{3}/gm)) {
    let depth=0
    for (const char of formula) {
      if(char==='{') depth++
      if(char==='}') depth--
      assert.ok(depth>=0,formula)
    }
    assert.equal(depth,0,formula)
  }
}
const checkFold = s => {
  // On GitHub a dollar-delimited expression in a disclosure can disable
  // heading links and leave all fenced equations in that block as raw TeX.
  for (const [section] of s.matchAll(/<details>[^]*?<\/details>/g)) {
    assert.doesNotMatch(section, /\$\$|(?<!\\)\$[^\n$]+\$/)
    for (const tag of ['sub','sup','i']) {
      assert.equal(section.split('<'+tag+'>').length, section.split('</'+tag+'>').length)
    }
  }
}
const modules = s => s.split(/^(?=### \d+\.\d+ )/m).slice(1).map(m=>m.split(/^## |^<\/details>/m)[0])
const routes = new Set([...read('index.html').matchAll(/data-view="([a-z]+)"/g)].map(m=>m[1]))

for (const [file,s] of docs) {
  test(file+' references existing screenshots, routes, documents and headings', () => {
    assert.equal(s.match(/<details>/g)?.length,s.match(/<\/details>/g)?.length)
    checkFold(s)
    for (const src of images(s)) {
      const b=fs.readFileSync(path.join(root,src))
      assert.equal(b.readUInt32BE(0),0x89504e47,src)
      assert.ok(b.readUInt32BE(16)>0 && b.readUInt32BE(20)>0,src)
    }
    for (const [,link] of s.matchAll(/\]\(([^)]+)\)/g)) {
      const [target,id]=link.split('#')
      if (target.startsWith('http')) {
        if(target==='https://wiz6666.github.io/BTC-Market-Terminal/'&&id) assert.ok(routes.has(id),link)
        continue
      }
      assert.ok(fs.existsSync(path.join(root,target||file)),link)
      if (id) assert.ok(anchors(docs.get(target||file)).has(id),link)
    }
  })
  test(file+' avoids the math command that broke GitHub rendering',()=>checkMath(s))
}

test('shared dashboard links use the published cover and link back to the project', () => {
  const html = read('index.html')
  const meta = Object.fromEntries(Array.from(html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)"/g), m => [m[1],m[2]]))
  const cover = 'assets/social-preview.png'
  const png = fs.readFileSync(path.join(root, cover))
  assert.equal(meta['og:url'], 'https://wiz6666.github.io/BTC-Market-Terminal/')
  assert.equal(meta['og:image'], new URL(cover, meta['og:url']).href)
  assert.equal(meta['twitter:image'], meta['og:image'])
  assert.equal(meta['twitter:card'], 'summary_large_image')
  assert.equal(png.readUInt32BE(0), 0x89504e47)
  assert.equal(png.readUInt32BE(16), Number(meta['og:image:width']))
  assert.equal(png.readUInt32BE(20), Number(meta['og:image:height']))
  assert.ok(html.includes('href="https://github.com/Wiz6666/BTC-Market-Terminal"'))
})

const releaseNotes = require('../scripts/release-notes.cjs')

test('both guides download the same HTML version as the newest changelog entry', () => {
  const {tag} = releaseNotes(read('CHANGELOG.md'))
  for (const [file, text] of docs) {
    const downloads = [...text.matchAll(/\/releases\/download\/([^/]+)\/index\.html/g)]
    assert.ok(downloads.length, file)
    for (const [,version] of downloads) assert.equal(version,tag,file)
    assert.ok(text.includes('](CHANGELOG.md)'),file)
  }
})

test('release notes isolate the new version and reject missing, duplicate or mismatched versions', () => {
  const entry = '## v5.1.0 · 2026-12-30\r\n\r\n### Changes\r\nNew text\r\n'
  const log = '# History\r\n' + entry + '## v5.0.0 · 2026-12-24\r\nOld text'
  assert.deepEqual(releaseNotes(log,'release: v5.1.0 title'),{tag:'v5.1.0',body:'### Changes\nNew text\n'})
  for (const subject of ['release: v5.0.0','release: v5.1.0-rc','fix: v5.1.0','release: v5.1.0;']) {
    assert.throws(()=>releaseNotes(log,subject))
  }
  for (const bad of ['# History',entry+entry,'## v5.1.0 · 2026-12-30\n\n','## invalid\nText']) {
    assert.throws(()=>releaseNotes(bad))
  }
})

test('each numbered module has its own local screenshot and the index links to it', () => {
  const s=docs.get('README.md'), all=modules(s)
  assert.ok(all.length)
  for(const m of all) {
    const title=m.split('\n')[0]
    assert.ok(images(m).length,title)
    const [fragment]=anchors(title)
    assert.ok(s.includes('](#'+fragment+')'),fragment)
    assert.equal(images(m.replaceAll(/assets\/[^")\n]+\.png/g,'missing')).length,0)
  }
})

test('folded sections reject both inline and display dollar math', () => {
  for (const [section] of docs.get('README.md').matchAll(/<details>[^]*?<\/details>/g)) {
    for (const markup of ['$x$', '$$\nx\n$$']) {
      assert.throws(()=>checkFold(section.replace('</details>',()=>markup+'</details>')))
    }
  }
})

test('median and funding markup regressions are detected at every formula site', () => {
  for(const op of ['median','clip']) {
    const token='\\mathrm{'+op+'}', s=docs.get('README.md')
    assert.ok(s.includes(token))
    for(const m of s.matchAll(new RegExp('\\\\mathrm\\{'+op+'\\}','g'))) {
      assert.throws(()=>checkMath(s.slice(0,m.index)+'\\operatorname{'+op+'}'+s.slice(m.index+token.length)))
    }
  }
})
