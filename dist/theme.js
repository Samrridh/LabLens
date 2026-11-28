const themeRoot = document.documentElement;
try {
  if (localStorage.getItem('lablens-theme') === 'light') themeRoot.dataset.theme = 'light';
} catch {}
document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.getElementById('theme-toggle');
  const refresh = () => {
    const dark = themeRoot.dataset.theme === 'dark';
    toggle.textContent = dark ? 'Light mode' : 'Dark mode';
    document.querySelector('meta[name="theme-color"]').content = dark ? '#101010' : '#fafafa';
  };
  toggle.onclick = () => {
    themeRoot.dataset.theme = themeRoot.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('lablens-theme',themeRoot.dataset.theme); } catch {}
    refresh();
  };
  refresh();
});
