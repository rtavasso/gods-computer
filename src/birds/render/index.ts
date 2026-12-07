// The sketchbook look for Birds (docs/universes/birds.md, "Look").
//
//   const sk = createSketchRenderer(canvas);
//   sk.setSize(innerWidth, innerHeight, devicePixelRatio);
//   const lights = createSketchLights(scene);
//   lights.setDaylight(0.5);                           // 0 dawn, 0.5 noon, 1 dusk
//   sk.prepare(birdGltf.scene, 'subject'); sk.prepare(yardGltf.scene, 'yard');
//   sk.render(scene, camera);                          // the page
//   sk.render(scene, lensCamera, { target: viewRT });  // the phone's viewfinder
//   const photo = sk.renderPhoto(scene, lensCamera, 1080, 1350, { filter: 2 });
//   sk.render(scene, camera, { colour: 0.3 });         // a low mood: greyer graphite
export { createSketchRenderer, sourceMaterial, PREPASS_LAYER } from './renderer.ts';
export type { SketchRenderer, SketchRendererOptions, SketchRenderOptions } from './renderer.ts';
export { createSketchLights, SUN_DIRECTION, DEFAULT_DAYLIGHT, sunDirectionAt, sunColorAt, skyColorAt } from './lights.ts';
export type { SketchLights } from './lights.ts';
export type { SketchKind, SketchUserData } from './material.ts';
export { PAPER_SRGB } from './post.ts';
