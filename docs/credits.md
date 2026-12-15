# Asset notes

## What came from the suite

The private recording, stills and four plan sheets guided the layout, camera calibration, material choices and placement. The private comparison viewer contains locally extracted stills. The browser walkthrough builds its geometry and renders the views in real time. The Afterlight example guided the lighting and reflection work. All reconstruction material stays local.

## Original scene work

The shell, millwork, kitchen equipment, furnishings, textiles, courtyard and household objects were built in metres for this scene. Surface tiles come from deterministic generators in `src/materials/generate.py`, `scripts/area-rug.py` and `scripts/glazing.py`. Many objects also generate small textures, surface normals and vertex colors at construction time. Artwork, packaging, cards and screens use original designs or abstract marks to preserve the visual arrangement while removing personal details.

## People and animals

The two base meshes below were released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). A seated figure at the dining table and a black-and-white cat on the circular scratcher appear in the walkthrough. Their appearance and motion here are original interpretations. Press **L** to hide or restore them.

| Source | Local adaptation |
| --- | --- |
| [Innerscene · Seated reading](https://www.innerscene.com/tools/library/3d-parts/seated-reading-3d-person-seated-a5ebe9b3), adapted by Innerscene from MakeHuman | Retained clothing, footwear, parts of the collar and hands. Omitted the original head and skin maps. Fitted the body to the chair and desk. Built a covered head, tinted glasses, cap, headphones, knit collar, curved notebook and grip. |
| [Mint · Tuxedo cat](https://mint.gg/free-3d-models/tuxedo-cat) | Added a skeleton, articulated paws, combed fur, moving irises and eyelids, whiskers, a ribbon and a swinging paw tag. Poppy responds to the visitor, petting and the lit TV. |

The compact mesh and texture files are already in `public/life`. The browser and lighting rebuild need no model downloads. The optional import script `scripts/occupants/prepare.py` reads the two original GLBs in `private/assets`, checks their SHA-256 digests and repacks the needed data. If an original is absent, the script tries its public download URL. Runtime rigging and animation live in `src/life`.

## Suite TV

Sunbreak Drive, its city and cars, the first-person hands and the synthesized engine sounds were created for this project. GTA TV plays Rockstar Games’ Los Santos Tuners, Cunning Stunts, Transform Races, Special Vehicle Circuit and First Person Experience trailers from the [Grand Theft Auto V Legacy listing on Steam](https://store.steampowered.com/app/271590/). The [playlist](../src/play/broadcast.js) references public streams. The project contains no GTA game files or copies of the videos. Live input uses only a window the visitor chooses.

## Software

The browser renderer uses [Three.js](https://threejs.org/), distributed under the [MIT license](../public/three-license.txt). GTA TV loads [hls.js](https://github.com/video-dev/hls.js) under the [Apache 2.0 license](../public/hls-license.txt) on browsers without native HLS playback. Vite builds the local browser bundle. Node.js and a C++20 compiler run the offline light transport code. Chrome testing and the private comparison pipeline use Playwright, FFmpeg and Python.
