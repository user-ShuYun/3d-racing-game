const paths: Record<string, string> = {
  volume: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8c2 2 2 6 0 8m3-11c4 4 4 10 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  expand: '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',
  contract: '<path d="M3 9h6V3m6 0v6h6M9 21v-6H3m18 0h-6v6"/>',
  flag: '<path d="M4 21V4m1 1c5-4 8 4 15 0v10c-7 4-10-4-15 0"/><path d="M9 5v9m5-8v9M5 10c5-4 8 4 15 0"/>',
  route: '<path d="m7 3-4 18m14-18 4 18M12 3v4m0 3v4m0 3v4"/>',
  drivers:
    '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2c0-6 12-6 12 0v2m1-15c4 0 4 6 0 6m2 3c3 0 4 2 4 5"/>',
  paint: '<path d="m8 3 10 10-8 8-9-9 9-9m-7 9h14m3 1s-3 3.5-3 5a3 3 0 0 0 6 0c0-1.5-3-5-3-5Z"/>',
  levels: '<path d="M4 19v-4h3v4zm6 0V9h3v10zm6 0V4h3v15z"/>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m3 0h1m3 0h1m3 0h2M5 12h1m3 0h1m3 0h1m3 0h2M7 15h10"/>',
  forward: '<path d="m5 4 8 8-8 8m8-16 8 8-8 8" stroke-width="3.1"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3.5"/>',
  bolt: '<path d="m14 2-11 12h8l-1 8 11-13h-8z"/>',
}
export function drawIcon(el: HTMLElement, name: string) {
  el.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' +
    paths[name] +
    '</svg>'
}
export function initIcons() {
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => drawIcon(el, el.dataset.icon!))
}
