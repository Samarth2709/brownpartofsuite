# How light moves through H206

Stand in the common passage at [1∶43](http://127.0.0.1:4206/?view=103). Press **B** and watch the ceiling, door returns and shadows under the island. Direct fixture light, sky seen through the openings, specular reflections and the camera response remain active. **B** changes the diffuse light reflected from nearby surfaces. Press it again to restore the complete image.

For a moving example, walk toward the bathroom, open the door and wait outside. The hall lamp spills through the opening before the vanity lights come on. The vanity, bedroom D and bedroom B switch independently. Loading a saved view restores the corresponding switch state. The **B** key controls the diffuse bounce comparison across the suite. Bedroom B’s lamp has its own circuit.

## Local bake

From the project root with Node.js 24, npm dependencies installed and Apple Clang available, run the following.

```sh
npm run bake
npm run build
```

The tracer uses C++20 and runs on the CPU. The build serves a precalculated result, so visitors need no compiler. Keep `public/gi/lighting.json` and `public/gi/radiance.bin.gz` together. Rebuild older bakes for format 7. The loader inflates the binary itself. The local server sends it as binary data. The manifest records the actual scene signature, path budget, probe spacing, texture sizes and native run time.

For a quicker iteration, replace the bake command with one of the following. The separate build still has to run.

| Command | Surface samples per metre | Paths per sample | Bounce limit | Probe spacing | Reflection maps |
| --- | ---: | ---: | ---: | ---: | ---: |
| `node scripts/bake/index.mjs --fast` | 9 | 16 | 3 | 48 cm | 128 × 64 |
| `node scripts/bake/index.mjs` | 16 | 48 | 4 | 34 cm | 128 × 64 |
| `node scripts/bake/index.mjs --high` | 24 | 96 | 6 | 26 cm | 256 × 128 |

The command line accepts overrides such as `--res=32 --spp=256 --bounces=6 --probe-cm=26 --threads=10`. Build again after changing any geometry, surfaces, openings or lights that affect the bake. The production preflight catches a missing or mismatched bake. A signature check cannot determine the effect of every texture edit. Generated geometry must be deterministic across Node and Chrome.

To size a new bake first, run `node scripts/bake/index.mjs --high --res=40 --measure`. It packs the geometry into the same lightmap atlas used for tracing, counts the samples and reports the temporary shadow storage. The existing lighting stays in place. Keep this working set below 1 GiB so that the tracer can generate visibility pages. The compressed runtime textures occupy less space than this temporary array.

## Offline light transport

1. [The exporter](../scripts/bake/index.mjs) builds the same metre-scale Three.js scene used by Chrome. It exports opaque triangles, diffuse reflectances, luminous disks, window rectangles and the paths of moving doors and curtain folds. [Six daylight openings](../src/lighting/scene.js) enter the scene signature. Bedroom B retains its glazing but faces night. Sky samples and rays that escape the building can collect daylight only through the other windows.
2. [The integrator](../scripts/bake/integrator.h) traces diffuse paths through a bounding volume hierarchy. It samples fixtures at surface hits and combines cosine-weighted directions with samples aimed at the windows. The opening samples still have to clear the wall, frame, slats and furniture. The first unobstructed path to the sky remains separate from subsequent bounces.
3. [The lightmap builder](../scripts/bake/atlas.h) creates contiguous surface patches with spacing set in metres. It filters within patches, joins coplanar edges and adds a texel of padding. Small curved objects use irradiance at shared surface vertices. Directional volume probes supply light to moving geometry and details. Room-scale radiance captures supply rough reflections, with separate lighting states where the switched lamps matter.
4. Static soft-shadow masks store the visible fraction of individual luminaires, packed in small pages. Curved details reuse visibility at shared vertices. Luminaire color, angle, distance falloff, surface normals and material response are evaluated while walking.
5. [Opening transport](../scripts/bake/transfer.h) compares matched light paths with one opening changed at a time. It stores signed surface changes and open volume samples, separating the vanity and both bedroom circuits. [Panel contact maps](../scripts/bake/contacts.h) keep shadows from handles and hardware on the correct face and trace surrounding occlusion at nine angles of each swing.
6. [Local reflections](../scripts/bake/gloss.h) sample the upper hemisphere from grids on six surfaces. These are the common floor, both maple writing arms, dining table, island and sink surround. A low ray from under the table sees chair legs and the seat apron. A ray from the polished top can reach the window. The tracer integrates those different views over each finish's GGX reflection lobe, storing the result by location and angle.

## Three independent switches

`lighting.setCircuits(wash, desk, bedB = 1)` accepts levels from zero to one for the vanity, D and B, respectively. Emitter codes 1, 2 and 3 follow that order. Code 0 stays on. The tracer keeps all three contributions in linear RGB while filtering and repairing seams.

- The regular lightmap holds bounced RGB with B removed. Its two existing luminance shares and sparse colour corrections apply to the vanity and D. A third stream adds B’s RGB in proportion to its level. This preserves dim light when B switches off and leaves sky visibility, contact shading and curved shadow indices intact.
- Each manifest `transfer` entry lists counts for ordinary 24-byte changes, 84-byte volume records and signed 10-byte B changes, in file order. A B change is weighted by the opening fraction and B level. The three `tints` streams follow all openings. Both B streams use the signed square-root range in `bedBScale`. They share the existing additive texture with the other changes.
- [Moving receivers](../src/lighting/probes.js) use six directional samples. Each lobe stores the RGB fall to all-off and the vanity and B shares of switched energy. D gets the remainder. The loader resolves the levels in linear energy before interpolating the door swing. The base volume uses 82 bytes per cell across three sections. The GPU texture keeps its original dimensions.
- Reflection captures keep stable IDs. Where a lamp materially changes a panorama, its off layer is indexed by circuit 0, 1 or 2 in `offCaptures`. The shader reads these indices from the existing capture records and blends the radiance changes independently.

## Rendering during a walk

- [The main lighting shader](../src/lighting/index.js) evaluates nearby lights with the Three.js microfacet material model. Half-metre cells narrow the light list. The shader integrates highlights over finite light sources and uses the estimated position and beam profile of each fixture.
- Rough painted surfaces reflect the room from the plane of the wall, with the finish averaged over about 40 mm. Relief finer than a pixel widens the highlight instead of sparkling. Plaster seen edge on beside a window stays smooth, and the raised stair dots keep their moving glints.
- Baked light is read inside each covered pixel sample. Thin edges no longer pick up a brighter patch from the next room in the atlas, which showed as a dotted line in B before its lamp came on.
- [The visitor shade](../src/lighting/visitor.js) is a plain upright shape at the visitor's place. It takes its share of bounced light from nearby surfaces and softly blocks the lamps too weak to earn a drawn shadow. The section on people below covers the rest.
- [The shadow cache](../src/lighting/shadow.js) combines static visibility with moving depth maps, reusing unaffected cube faces. Moving receivers and small details use a blocker search and a variable-width penumbra. [The shadow atlas for people and Poppy](../src/lighting/residents.js) holds contact and light-facing shadows drawn from the moving figures.
- [Opening updates](../src/lighting/doors.js) interpolate the sparse changes by aperture and switch level. The [hinge shader](../src/lighting/contacts.js) interpolates frame occlusion using the actual signed rotation. The gathered shower curtain changes shape as you pass.
- [Planar reflections](../src/mirrors.js) render the room from a reflected camera for the vanity mirrors, TV, glass and polished appliance surfaces. Coplanar panes can share a pass. The visitor appears in all of them with whatever they hold. Clear mirrors smooth the edges in the finished reflection, so hair and fingertips stay clean without extra samples. [Screen-space traces](../src/reflections.js) pick up nearby details on glossy surfaces. Parallax-adjusted local captures supply broader environment reflections.
- [The surface shader](../src/lighting/gloss.js) interpolates between the nearest grid points and viewing angles. The varnish on the maple and sealer on the quartz reflect more light at grazing angles. The surface beneath contributes correspondingly less. Turning at the entry to the common room shows the reflected window moving across the table and the sofa arm.
- [The camera](../src/camera.js) works in linear HDR until its final display response. It adapts exposure and white balance to position and view direction. Every lamp on the common level is the same warm white, so one white balance serves the whole level in both directions. Daylight takes a share of it only as the long window fills the view. Color balance settles more slowly than brightness to ease the transition between the cool bathroom and warm stairwell. Filtered light scatter softens bright lamps. The phone lens stays fixed across landscape views. The saved shots use the same world, renderer and materials as free movement.

## Keeping it smooth

The walk is meant to stay above 40 frames a second. On an Apple M6 at 2560 × 1440, the whole route in `scripts/walk.py` averages 58 on a 60 Hz display and its slowest second runs at 42.

- [The pace](../src/pace.js) watches the time between frames. When a view takes too long it draws the room into fewer pixels, down to 40% of the width and height on a slow machine, and [the camera](../src/camera.js) enlarges the picture to the same canvas with its edges kept. Full size returns one small step at a time. A busy processor or a browser saving power leaves the picture alone, because fewer pixels would not help. Saved views and still pictures are always drawn in full. `?pace=0` switches it off, and `?inspect&pace` switches it on for a check.
- [Reach](../src/lighting/reach.js) reads each large lamp's own depth map once behind the loading screen and drops the lamp from the light cells no part of it can see. It errs towards keeping a lamp.
- A light cell only compares door shadows for beams that a door can touch. [While a door swings](../src/lighting/occluders.js) that is its whole arc. Once it rests, only the beams through the panel count.
- Shadow filters stop after 13 samples where all of them agree, and continue only inside a soft edge.
- The soft reflections in windows, screens, steel and lacquer are drawn every second frame while the view moves. Clear mirrors are drawn every frame, at the same share of full size as the room.

`node --test tests/pace.test.mjs tests/shade.test.mjs` checks the pace against simulated machines and the lamp lists against traced rays.

## People in the room

The visitor and the reader at the table use the same materials and the same lamps, bounce and reflections as the furniture. Both come from `src/people`. Saved views leave the visitor out.

- [Drawn shadows](../src/lighting/figures.js) come from the lamps that light a person most, three for the visitor and two for the reader. Each lamp sees the person through a 512-pixel square framed on the joints. A wall behind the whole person reads a prefiltered silhouette. A knee, a hand or a table in among the limbs compares depths. A square seen from below gives the contact shade under shoes, seat, book and hands.
- [Limbs](../src/lighting/limbs.js) are rounded capsules measured on the dressed figure. They dim light on skin and cloth where the person's own body is in the way, such as under the chin or between closed fingers.
- [Skin](../src/people/look/skin.js) stores pigment, blood and relief. Its colour comes from the person's description. [The skin light](../src/lighting/flesh.js) lets red travel furthest, so shadow edges turn warm and ears and fingers glow against a lamp. An oily second highlight sits over the first.
- [Hair](../src/people/look/hair.js) reflects along its strands, once at the surface and once through the strand, where it picks up the hair's colour. Tight curls and an afro have no common direction, so they stay matt. [Cloth](../src/people/look/cloth.js) draws its threads at their real size and lets them fade before they shimmer. [Folds](../src/people/look/folds.js) deepen as an elbow, knee or hip bends.
- [Eyes](../src/people/look/eyes.js) bend the view through a clear cornea to an iris behind it, and the lids shade the white.
- Bones go to the graphics card once per change of pose rather than once per pass. The whole visitor is drawn once behind the loading screen, so the first look down or into a mirror does not stall.
- Offset tables for the shadow filters are uploaded as uniforms. As constants in the shader they were copied for every pixel, and a frame took about 7% longer for the same picture.

`npm run test:residents` checks the reader's seat, feet, sleeves, hands and book, and that no clothing stands through the chair. `node --test tests/look.test.mjs` checks the shadow frames, limbs, skin and folds.

## Limits and checks

The floor plans and recording do not specify measured lamp output, reflectance, sky luminance or camera processing. These are calibrated estimates. The opening approximation adds independently computed changes. Light reflected through several moving doors simultaneously can differ from a fully retraced solution. Fine shadows depend on sample spacing. Mirrors have finite resolution and reflection depth and can show small differences at the edge of the view. People and Poppy cast local shadows but do not cause a new whole-room bake. Light bounced off their clothes does not reach the walls.

Run `npm run test:lighting` to exercise dark enclosures, color transfer, directional daylight, switching, deterministic sampling, opening transport, paged visibility, curved shading, low-angle reflections and contact fields. Run `npm test` for scene and interactive behavior. The local [comparison viewer](../private/comparisons/index.html) has a **Light** mode with the same pose, exposure and door angles in both renders.
