import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// No alias for `modelpact`: it is a `file:` dependency, resolved through its
// own `exports` into `dist` — the same files `npm i` gives anyone else.
// `predev` builds it first. The cost: an edit to the package shows here only
// after a rebuild. That is fine — the package is developed against its tests,
// and this page only shows it.
export default defineConfig({
  plugins: [react()],
});
