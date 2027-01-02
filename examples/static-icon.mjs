// Run at build time: node examples/static-icon.mjs > icon.svg
// Keep the geometry settings with the artwork for future edits.
import { buildSmoothRectPath, DEFAULT_CORNER_PROFILE } from 'continuity-design-system';

const {law,alpha,segs}=DEFAULT_CORNER_PROFILE;
const settings={d:373,law,alpha,segs};
const path=buildSmoothRectPath(1024,1024,settings);
process.stdout.write(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <title>Continuous corner</title>
  <metadata>${JSON.stringify(settings)}</metadata>
  <path fill="#fff" d="${path}"/>
  <path fill="none" stroke="#0066cc" stroke-width="76" stroke-linecap="round"
    d="M265 713V575C265 358 358 265 575 265H713"/>
  <circle cx="645" cy="645" r="106" fill="#0066cc"/>
</svg>\n`);
