/** hls.js ships one declaration for both builds; the light build has the same API we use. */
declare module 'hls.js/light' {
  export { default } from 'hls.js';
}
