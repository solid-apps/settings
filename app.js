// settings — manage the apps installed on your Solid pod.
//
// Lists everything under <pod>/public/apps/, and lets the owner Open, Update
// (re-fetch the latest from solid-apps/<name> via jsDelivr and PUT it back), or
// Remove an app. Reads are public; writes use window.xlogin.authFetch.
//
// All URLs are derived relative to this page, so the app works whether the pod
// is at an origin root or behind a path (e.g. a tunnel).

const appEl = document.getElementById('app')

// .../public/apps/settings/  →  apps container is one up, pod root three up.
const APPS = new URL('../', location.href)
const ACCOUNT = new URL('../../../account.html', location.href)

const MIME = {
  html: 'text/html', js: 'application/javascript', mjs: 'application/javascript',
  css: 'text/css', json: 'application/json', jsonld: 'application/ld+json',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', txt: 'text/plain',
  md: 'text/markdown', woff2: 'font/woff2', woff: 'font/woff', map: 'application/json'
}
const mimeOf = (p) => MIME[p.split('.').pop().toLowerCase()] || 'application/octet-stream'

// Resolve fresh each call — xlogin attaches authFetch asynchronously.
const authFetch = (url, opts) => ((window.xlogin && window.xlogin.authFetch) || fetch)(url, opts)
const loggedIn = () => !!(window.xlogin && window.xlogin.id)

// --- discover installed apps (LDP container listing) ---
async function listApps() {
  const r = await fetch(APPS, { headers: { Accept: 'application/ld+json' } })
  if (!r.ok) return []
  const doc = await r.json()
  let c = doc['ldp:contains'] || doc['http://www.w3.org/ns/ldp#contains'] || doc.contains || []
  c = Array.isArray(c) ? c : [c]
  return c
    .map((x) => (typeof x === 'string' ? x : x['@id'] || x.id))
    .filter(Boolean)
    .map((u) => decodeURIComponent(u.replace(/\/$/, '').split('/').pop()))
    .filter((n) => n && !n.startsWith('.'))
    .sort()
}

// --- update: re-fetch latest from solid-apps/<name>@gh-pages and PUT to pod ---
function flatten(nodes, prefix) {
  const out = []
  for (const n of nodes) {
    const p = prefix ? prefix + '/' + n.name : n.name
    if (n.type === 'file') out.push(p)
    else if (n.type === 'directory') out.push(...flatten(n.files || [], p))
  }
  return out
}
// Skip dot-prefixed resources — JSS reserves them (.acl/.meta, …) and 403s a
// PUT to them. Things like .gitignore aren't app content anyway.
const servable = (p) => !p.split('/').some((s) => s.startsWith('.'))
async function listSourceFiles(name) {
  // GitHub trees first — always current. jsDelivr caches the @gh-pages ref and
  // can miss freshly-added files (and serves stale content generally).
  try {
    const r = await fetch(`https://api.github.com/repos/solid-apps/${name}/git/trees/gh-pages?recursive=1`)
    if (r.ok) {
      const t = ((await r.json()).tree || []).filter((x) => x.type === 'blob').map((x) => x.path).filter(servable)
      if (t.length) return t
    }
  } catch { /* fall through */ }
  const r = await fetch(`https://data.jsdelivr.com/v1/package/gh/solid-apps/${name}@gh-pages/tree`)
  if (!r.ok) throw new Error(`source listing failed (${r.status})`)
  const f = flatten((await r.json()).files || [], '').filter(servable)
  if (!f.length) throw new Error(`empty file list for ${name}`)
  return f
}
async function updateApp(name) {
  const files = await listSourceFiles(name)
  let ok = 0
  for (const f of files) {
    // raw.githubusercontent first — always the current commit. jsDelivr serves
    // stale @gh-pages files with a 200, which would silently re-PUT old code.
    let res = await fetch(`https://raw.githubusercontent.com/solid-apps/${name}/gh-pages/${f}`)
    if (!res.ok) res = await fetch(`https://cdn.jsdelivr.net/gh/solid-apps/${name}@gh-pages/${f}`)
    if (!res.ok) continue
    const put = await authFetch(new URL(`../${name}/${f}`, location.href), {
      method: 'PUT', headers: { 'Content-Type': mimeOf(f) }, body: await res.arrayBuffer()
    })
    if (!put.ok) continue   // skip files the pod rejects (e.g. reserved names) — don't abort the whole update
    ok++
  }
  return ok
}

// --- remove: recursively delete the app's container ---
async function deleteRecursive(url) {
  try {
    const r = await authFetch(url, { headers: { Accept: 'application/ld+json' } })
    if (r.ok) {
      const doc = await r.json()
      let c = doc['ldp:contains'] || doc['http://www.w3.org/ns/ldp#contains'] || doc.contains || []
      c = Array.isArray(c) ? c : [c]
      for (const item of c) {
        const child = typeof item === 'string' ? item : item['@id'] || item.id
        if (!child) continue
        const abs = new URL(child, url).href
        await (abs.endsWith('/') ? deleteRecursive(abs) : authFetch(abs, { method: 'DELETE' }))
      }
    }
  } catch { /* best effort */ }
  await authFetch(url, { method: 'DELETE' })
}

// --- UI ---
function toast(msg) {
  let t = document.querySelector('.toast')
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t) }
  t.textContent = msg; t.classList.add('show')
  setTimeout(() => t.classList.remove('show'), 2400)
}

async function render() {
  let apps = []
  try { apps = await listApps() } catch { /* show empty */ }

  const parts = []
  parts.push('<h1>Settings</h1>')
  parts.push('<p class="sub">Manage the apps installed on your pod.</p>')

  if (!loggedIn()) {
    parts.push('<div class="signin-note">Sign in (login pill, bottom-right) to update or remove apps. You can browse the list either way.</div>')
  }

  parts.push('<div class="section-title">Installed apps</div>')
  if (!apps.length) {
    parts.push('<p class="muted">No apps found under <code>/public/apps/</code>.</p>')
  } else {
    for (const name of apps) {
      parts.push(
        `<div class="app-row" data-app="${name}">
          <span class="app-name"><a href="../${name}/">${name}</a></span>
          <span class="row-status"></span>
          <span class="row-actions">
            <button data-act="update">Update</button>
            <button data-act="remove" class="danger">Remove</button>
          </span>
        </div>`
      )
    }
  }

  parts.push('<div class="section-title">Account</div>')
  parts.push(
    `<div class="account-card">
       <span class="muted">Password, sign-out and identity</span>
       <a class="btn" href="${ACCOUNT.pathname}">Open account →</a>
     </div>`
  )

  appEl.innerHTML = parts.join('')
  appEl.querySelectorAll('.app-row').forEach((row) => {
    const name = row.dataset.app
    const status = row.querySelector('.row-status')
    row.querySelector('[data-act="update"]').onclick = (e) => act(e, status, 'Updating…', async () => {
      const n = await updateApp(name); return `updated (${n} files)`
    })
    row.querySelector('[data-act="remove"]').onclick = (e) => {
      if (!confirm(`Remove "${name}" from your pod? (Curated apps may reappear on next launch.)`)) return
      act(e, status, 'Removing…', async () => {
        await deleteRecursive(new URL(`../${name}/`, location.href).href)
        row.remove(); return 'removed'
      })
    }
  })
}

async function act(e, status, busyMsg, fn) {
  if (!loggedIn()) { toast('Sign in first (login pill, bottom-right)'); return }
  const btn = e.currentTarget
  const siblings = btn.parentElement.querySelectorAll('button')
  siblings.forEach((b) => (b.disabled = true))
  status.className = 'row-status'; status.textContent = busyMsg
  try {
    const msg = await fn()
    status.className = 'row-status ok'; status.textContent = msg
    toast(msg)
  } catch (err) {
    status.className = 'row-status err'; status.textContent = String(err.message || err)
  } finally {
    siblings.forEach((b) => (b.disabled = false))
  }
}

render()
// Re-render when xlogin state changes (sign in / out), to drop the notice.
document.addEventListener('xlogin', render)
document.addEventListener('xlogout', render)
