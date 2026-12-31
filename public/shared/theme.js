// Shared appearance preference for the public garden and gallery.
(() => {
  const root = document.documentElement
  const key = 'zasmia_theme'
  let theme = 'light'
  try { if (localStorage.getItem(key) === 'dark') theme = 'dark' } catch {}
  root.dataset.theme = theme

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme-toggle')
    if (!button) return
    function updateLabel() {
      const dark = root.dataset.theme === 'dark'
      const english = root.lang === 'en'
      const label = english ? (dark ? 'Switch to light theme' : 'Switch to dark theme') : (dark ? '切换白天主题' : '切换夜间主题')
      button.textContent = dark ? '☀' : '☾'
      button.title = label
      button.setAttribute('aria-label', label)
      button.setAttribute('aria-pressed', String(dark))
    }
    function applyTheme(next) {
      root.dataset.theme = next
      updateLabel()
      window.dispatchEvent(new Event('zasmia-themechange'))
    }
    button.addEventListener('click', () => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
      applyTheme(next)
      try { localStorage.setItem(key, next) } catch {}
    })
    new MutationObserver(updateLabel).observe(root, { attributes: true, attributeFilter: ['lang'] })
    addEventListener('storage', event => {
      if (event.key === key || event.key === null) applyTheme(event.newValue === 'dark' ? 'dark' : 'light')
    })
    updateLabel()
  })
})()
