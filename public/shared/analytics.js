/* Shared visitor counter for public pages. */
(() => {
  const { protocol, hostname, origin, pathname } = location
  if (hostname !== 'zasmia.com' || !['http:', 'https:'].includes(protocol) || !hostname.includes('.') ||
      hostname === '127.0.0.1' || hostname.endsWith('.localhost')) return

  const url = origin + pathname.replace(/\/index\.html$/, '/')
  const referrer = document.referrer ? new URL(document.referrer).origin : ''

  fetch('https://cdn.busuanzi.cc/api.php', {
    method: 'POST',
    body: JSON.stringify({ url, referrer }),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(5000)
  }).then(response => {
    if (!response.ok) throw new Error('Visitor counter unavailable')
    return response.json()
  }).then(data => {
    const stats = document.querySelector('.visit-stats')
    if (!stats) return

    const counts = [data.busuanzi_site_uv, data.busuanzi_site_pv]
    if (!counts.every(value => /^\d+$/.test(String(value)))) return

    document.getElementById('busuanzi_site_uv').textContent = counts[0]
    document.getElementById('busuanzi_site_pv').textContent = counts[1]
    stats.hidden = false
  }).catch(() => {})
})()
