declare module 'virtual:translations' {
  const translations: Record<string, [string, string, string]>;
  export default translations;
}

// La version allégée de hls.js a les mêmes types que la complète.
declare module 'hls.js/light' {
  export { default } from 'hls.js';
}
