// The sketchbook look for Birds (docs/universes/birds.md, "Look").
//
//   const sk = createSketchRenderer(canvas);
//   sk.setSize(innerWidth, innerHeight, devicePixelRatio);
//   createSketchLights(scene);
//   sk.prepare(birdGltf.scene, 'subject'); sk.prepare(yardGltf.scene, 'yard');
//   sk.render(scene, camera);                          // the page
//   sk.render(scene, lensCamera, { target: viewRT });  // the phone's viewfinder
//   const photo = sk.renderPhoto(scene, lensCamera, 1080, 1350);
export { createSketchRenderer, sourceMaterial } from './renderer.ts';
export type { SketchRenderer, SketchRendererOptions, SketchRenderOptions } from './renderer.ts';
export { createSketchLights, SUN_DIRECTION } from './lights.ts';
export type { SketchLights } from './lights.ts';
export type { SketchKind, SketchUserData } from './material.ts';
export { PAPER_SRGB } from './post.ts';
