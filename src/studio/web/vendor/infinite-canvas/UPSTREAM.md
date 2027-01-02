# Studio Web canvas source and license record

Upstream audited 2027-01-02: [basketikun/infinite-canvas](https://github.com/basketikun/infinite-canvas), main commit [300f67881bc31e1753bf74a9ca03baf8f275ea12](https://github.com/basketikun/infinite-canvas/tree/300f67881bc31e1753bf74a9ca03baf8f275ea12). Latest tag observed was v1.1.0 (8f53e3604398534558bf799d9eeb67c7b6e80e0e); the reused files are explicitly pinned to the audited main commit, not that tag.

Root LICENSE: MIT, Copyright (c) 2026 basketikun. The upstream [commercial license explanation](https://github.com/basketikun/infinite-canvas/blob/300f67881bc31e1753bf74a9ca03baf8f275ea12/apps/docs/content/docs/business/license.mdx) also permits commercial use. Preserve the adjacent original LICENSE and source credits.

Files actually reused, from `packages/workbench/src/lib/canvas/`:
- `canvas-node-size.ts`: original algorithm, source/license header added; used in uploaded image node sizing.
- `alignment-guides.ts`: original snapping/guide calculation, source/license header added; replace upstream CanvasNodeData type import with equivalent geometry-only structural type. Used during real node drag, with Alt override.

Upstream Web shell depends on workbench, shared schemas, plugin SDK and React 19. Workbench also includes AI SDK dependencies, model/runtime and media services, external resource catalogs and icons. None of the shell, workbench UI, account code, network adapters, server, plugins, Elastic-licensed or differently licensed subtrees, source site images or vendor promotional assets were copied.

Interactive canvas engine: [React Flow (@xyflow/react)](https://github.com/xyflow/xyflow), exact package 12.12.1, @xyflow/system 0.0.84. Their package MIT license is included in `../CanvasLicenses.ts`; the Web screen exposes complete third-party notices in an expandable section. Verified newly resolved dependencies directly against installed package manifests and license files: MIT (React Flow, system, classcat 5.0.5, zustand 4.5.7, use-sync-external-store 1.7.0, @types/d3-*), ISC (d3-color/dispatch/drag/interpolate/selection/timer/transition/zoom), BSD-3-Clause (d3-ease). No package scripts were executed. For distribution retain the full bundled notices; review the overall product's other dependencies separately.