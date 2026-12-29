'use strict';
// All paths use the same 24-unit grid. No remote assets or user-supplied markup.
const paths = {
  export:'M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  term:'M4 6l6 6-6 6m9 0h7', plus:'M12 5v14M5 12h14',
  import:'M12 3v12m-5-5 5 5 5-5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  moon:'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19m0-14-1.4 1.4M6.4 17.6 5 19M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
  search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15 15l6 6',
  grid:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
  history:'M3 10a9 9 0 1 1 2 8M3 4v6h6m3-3v6l3 2', clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v6l3 2',
  settings:'M10 2h4l.8 2.7 2 .9 2.4-1.1 2 3.5-1.9 2 .1 3.9 1.8 2-2 3.5-2.4-1-2 .9L14 22h-4l-.8-2.7-2-.9-2.4 1-2-3.5 1.8-2V10L2.8 8l2-3.5 2.4 1.1 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
  file:'M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10L13 3v7h7m-10 3-2 2 2 2m4-4 2 2-2 2',
  star:'M12 3l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4-5.8-3-5.8 3 1.1-6.4L2.6 9.8l6.5-.9Z',
  text:'M4 7V4h16v3M12 4v16m-4 0h8', braces:'M9 3C4 3 9 12 3 12c6 0 1 9 6 9m6-18c5 0 0 9 6 9-6 0-1 9-6 9',
  down:'M6 9l6 6 6-6',back:'M20 12H4m7-7-7 7 7 7',right:'M9 6l6 6-6 6',
  play:'M6 4l14 8-14 8z', stop:'M5 5h14v14H5z',edit:'M4 16 17 3l4 4-13 13-5 1zM14 6l4 4',
  code:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',indent:'M4 5h16M4 19h16M4 9l3 3-3 3m8-5h8m-8 4h8',
  shield:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM9 12l2 2 4-4',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  copy:'M8 8h12v13H8zM4 16V3h11', check:'M4 12l5 5L20 6', close:'M6 6l12 12M6 18 18 6'
};
function glyph(key) {
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
  svg.classList.add('glyph'); path.setAttribute('d',paths[key]);svg.append(path);return svg;
}
document.querySelectorAll('[data-i]').forEach(el=>el.prepend(glyph(el.dataset.i)));
