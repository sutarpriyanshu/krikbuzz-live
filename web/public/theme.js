// Runs before the first paint, so that a page in light mode doesn't start dark. See src/app/theme.ts.
try {
  if (localStorage.getItem('krikbuzz.theme') === 'light') {
    document.documentElement.dataset.theme = 'light';
    document.querySelector('meta[name="theme-color"]').content = '#eceffa';
  }
} catch {
  // Without storage, every visit starts in night mode.
}
