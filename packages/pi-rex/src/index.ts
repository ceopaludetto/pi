import { specification } from "~/configuration/specification";
import { defineExtension } from "~/utilities/manifest";

// Pi loads extensions through their default export.
// ast-grep-ignore: no-default-exports-typescript
export default defineExtension(specification, () => import("./program"));
