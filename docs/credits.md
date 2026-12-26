# Asset notes

## What came from the suite

The private recording, stills and four plan sheets guided the layout, camera calibration, material choices and placement. The private comparison viewer contains locally extracted stills. The browser walkthrough builds its geometry and renders the views in real time. The Afterlight example guided the lighting and reflection work. All reconstruction material stays local.

## Original scene work

The shell, millwork, kitchen equipment, furnishings, textiles, courtyard and household objects were built in metres for this scene. Surface tiles come from deterministic generators in `src/materials/generate.py`, `scripts/area-rug.py` and `scripts/glazing.py`. Many objects also generate small textures, surface normals and vertex colors at construction time. Artwork, packaging, cards and screens use original designs or abstract marks to preserve the visual arrangement while removing personal details.

## People and animals

You, the reader at the dining table and everyone in the person editor share one adjustable human. A black-and-white cat lies on the circular scratcher. Press **L** to hide or restore the reader and the cat. Nobody here is meant to look like a real person.

| Source | License | Local adaptation |
| --- | --- | --- |
| [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh, body targets, skins and system assets | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | One compact mesh with its own skeleton and shape controls. Casual, sport, work and elegant clothing, two pairs of shoes, nine hairstyles, brows and lashes were cut, refitted and draped again. |
| [MPFB](https://github.com/makehumancommunity/mpfb2) region masks and face shapes | CC0 for the data | Lips, lids, nails, palms and expressions. Only data files were read. No GPL or AGPL code is included. |
| [MakeHuman community packs](https://static.makehumancommunity.org/assets/assetpacks.html) | CC0 on the pack pages, see below | By Toigo: wool trousers, fisherman sweater, ankle boots and two suits. By Namuhekam: polo shirt. Hair by culturalibre (two styles), RehmanPolanski (bun) and Elvaerwyn (two braids). Glasses by kwnet_at and spamrakuen. Printed marks were removed. |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) motion capture | [MIT](../public/rocketbox-license.txt) | Walking, idling and sitting clips, retargeted and corrected. None of the avatars is used. |
| [Mint · Tuxedo cat](https://mint.gg/free-3d-models/tuxedo-cat) | CC0 | Added a skeleton, articulated paws, combed fur, moving irises and eyelids, whiskers, a ribbon and a swinging paw tag. Poppy responds to the visitor, petting and the lit TV. |

The [hair](https://static.makehumancommunity.org/assets/assetpacks/hair01.html) and [glasses](https://static.makehumancommunity.org/assets/assetpacks/glasses01.html) packs list each of these items as CC0, on their pages and in the manifest inside each pack. Both were read on 25 December 2026. The manifests name the author and the original page: [2892](http://www.makehumancommunity.org/node/2892) and [2893](http://www.makehumancommunity.org/node/2893) for culturalibre, [2477](http://www.makehumancommunity.org/node/2477) for RehmanPolanski, [1335](http://www.makehumancommunity.org/node/1335) and [1336](http://www.makehumancommunity.org/node/1336) for Elvaerwyn, [928](http://www.makehumancommunity.org/node/928) for kwnet_at. A comment at the top of these six files still says AGPL3. We follow the manifests. The authors were not asked.

The pictures in `public/life/skin-*` hold pigment, blood and relief, not a skin color. `scripts/people/skin.py` separates the MakeHuman photographs into those parts after Tsumura et al., *Image-based skin color and texture analysis* (2003), and leaves the torso and hips blank. The relief on the hands, pores, creases in cloth, clipped and curled hair, beards, hood, beanie, cap, headphones and the reader's notebook were made for this project.

The compact files are already in `public/life`, so the browser and the lighting rebuild need no downloads. The scripts in `scripts/people` remake them from `private/people/sources`. `scripts/occupants/prepare.py` does the same for the cat from its original GLB in `private/assets`, after checking its SHA-256 digest.

## Suite TV

Sunbreak Drive, its city and cars, the first-person hands and the synthesized engine sounds were created for this project. GTA TV plays Rockstar Games’ Los Santos Tuners, Cunning Stunts, Transform Races, Special Vehicle Circuit and First Person Experience trailers from the [Grand Theft Auto V Legacy listing on Steam](https://store.steampowered.com/app/271590/). The [playlist](../src/play/broadcast.js) references public streams. The project contains no GTA game files or copies of the videos. Live input uses only a window the visitor chooses.

## Software

The browser renderer uses [Three.js](https://threejs.org/), distributed under the [MIT license](../public/three-license.txt). GTA TV loads [hls.js](https://github.com/video-dev/hls.js) under the [Apache 2.0 license](../public/hls-license.txt) on browsers without native HLS playback. Vite builds the local browser bundle. Node.js and a C++20 compiler run the offline light transport code. Chrome testing and the private comparison pipeline use Playwright, FFmpeg and Python.
