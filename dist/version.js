import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pkg = require("../package.json");
export const PLUGIN_VERSION = pkg.version;
//# sourceMappingURL=version.js.map