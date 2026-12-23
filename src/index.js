// Node entry point: registers the jsdom sanitizer, then re-exports the API.
import './sanitize-node.js';
import { setDefaultExtensions } from './extensions.js';
import { builtinRegistry } from './extensions-node.js';

// lint and render in Node know the built-in extensions (extensions/*)
setDefaultExtensions(builtinRegistry());

export { render, createMarkdown, makeSanitizer, setDefaultSanitizer, PURIFY_CONFIG } from './render.js';
export { lint } from './lint.js';
export { fmt } from './fmt.js';
export { scan } from './scan.js';
export { fileThemeResolver, readThemeFile } from './themes-node.js';
export { createRegistry, validateManifest, validateProps, isExtensionName, EXT_API } from './extensions.js';
export { readExtensionDir, builtinRegistry } from './extensions-node.js';
export { validateTheme, compileThemeCss, resolveThemeRef } from './themes.js';
export { defaultPrint, readPrint, pageCss, PRINT_DEFAULTS } from './print.js';
