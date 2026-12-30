// Importing this CSS from the launcher would make Rollup load the
// complete shared Video.js chunk before the first media selection.
import 'video.js/dist/video-js.css';
export { default } from 'video.js';
