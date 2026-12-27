# H206 · East Campus

A full-scale model of the townhouse. Start outside the gray door, walk up through A/B to the common room, then continue past C/D and the red landing to E/F. The bedrooms and storage spaces open from the same four flights of stairs.

## Open the suite

Open [the public walkthrough](https://samarth2709.github.io/brownpartofsuite/) in Chrome on a computer. The first visit downloads about 90 MB.

To run it locally, go to the project directory on the Mac, run `npm start` and open [H206 in Chrome](http://127.0.0.1:4206/). The production build includes the lighting, surface textures and resident assets. Allow a few seconds for Chrome to prepare the room. Use a desktop with hardware-accelerated WebGL 2.

Choose who you are on the opening screen. There are eight people to start from. **Edit** changes body, face, skin, hair and clothes, and **New** makes somebody from scratch, at random, from a shared code or from a 3D figure file. Your own characters stay in this browser. While exploring you see your hands, body and feet, and your reflection in every mirror. [More about characters](docs/characters.md).

Click **Explore**, then press **E** to open the door. Look toward the opening to close it from the other side. A moving door waits if you stand in its path.

| Input | Action |
| --- | --- |
| W A S D | Walk forward, left, back or right. Hold left Shift to walk slowly. |
| Mouse or arrow keys | Look around. Drag if the browser declines mouse capture. |
| E | Use a door, pick up a lounge controller, or pet Poppy. Look toward the object until a prompt appears. |
| F | While exploring, pick up Poppy or set her down on a clear patch of floor. |
| Esc | Pause and release the pointer. Use **Resume** or Enter to walk again. |
| R | Return to the entrance and reset the doors. |
| L | Hide or restore the reader and Poppy. |
| B | Toggle diffuse bounce while keeping direct and reflected light. |
| **Views** | Choose a time in the reference walk while paused. |

A view restores the estimated phone position, roll, doors and lighting state. To walk from a shot taken over furniture, the camera settles at eye level on nearby free floor space. Use a 16∶9 window to compare landscape shots and a portrait window for the opening plaque.

## Play in the lounge

Click **Suite TV** on the opening or pause menu. You can also walk to the lounge, face the TV or a controller on the table or sofa, and press **E**. Your hands pick up the controller and the view settles onto the sofa. **M** toggles sound.

Choose **Put down** or press **E**, **Esc** or **F** to walk away. The TV stays on the same input throughout the suite. Sound fades with distance. Pick the controller back up to take over without restarting. To switch the TV off, choose **TV off** or press **0** while holding the controller. Resetting the suite also turns it off.

| Input | What you can do |
| --- | --- |
| **1 · Drive** | Explore the coastal city in **Sunbreak Drive**, an original game. Follow the turquoise route through 13 gates for a timed lap, or drive anywhere. Use **WASD** or arrows to steer, accelerate, brake and reverse. **Space** drifts, **Shift** boosts, **C** changes cameras and **R** restarts the drive. |
| **2 · GTA TV** | Watch five official GTA V and GTA Online trailers streamed from Steam. Use **← / →** to change clips and **Space** to pause or play. The playlist keeps going while you walk around. If you pause a clip, it stays paused. |
| **3 · Live input** | To play your own copy of GTA on the TV, start the game or a remote-play client separately and select its window in the browser picker. Keep your controller paired to the game. The suite displays video locally and leaves input and sound with the game. Sharing continues when you put the controller down. Switch inputs, turn off the TV or stop sharing in the browser to disconnect. |

With a standard browser gamepad, use the left stick to steer in Drive and the triggers for gas and brake. The bottom face button drifts, the left boosts, and the top changes cameras. Touch controls appear on touchscreens. Only GTA TV fetches external media. It needs an internet connection. Live input needs a desktop browser with window sharing and your permission. If upgrading a running production server, restart it after rebuilding so its media policy allows the trailer streams.

## Carry Poppy

Choose [Meet Poppy](http://127.0.0.1:4206/?view=poppy) in **Views**, then click **Explore** or **Resume**. Look at her up close and press **F** or tap **Pick up Poppy**. You can still walk around, look at the TV, pet her with **E** and use doors. Set her down before picking up a controller.

Press **F** again or tap **Set Poppy down**. If you’re on the stairs or there’s no clear space, move to an open patch of floor and try again. She’ll sniff around, then rest there or rejoin her usual route if it’s close and clear.

## Compare with the walkthrough

Open the [local comparison viewer](private/comparisons/index.html) as a file in Chrome. **Pair** shows both images. **Wipe** lets you slide between them. **Light** compares two renders at the same exposure. The arrow keys change the time. The link to the 3D scene needs the local server running.

Start with [0∶48](http://127.0.0.1:4206/?view=48) for the lounge and kitchen, [1∶21](http://127.0.0.1:4206/?view=81) for the sill, [1∶54](http://127.0.0.1:4206/?view=114) for the vanity, [2∶40](http://127.0.0.1:4206/?view=160) for D and [3∶25](http://127.0.0.1:4206/?view=205) for the view back down. The [camera file](src/poses.json) gives the coordinates for each comparison.

The reference archive, video, stills, floor plans and comparisons belong in `private/`. Keep these materials local. The public repository contains the source, runtime assets and tools. The production server binds only to 127.0.0.1 and serves only `dist/`. No source pictures are used as projected scenery.

## Rebuild

Use Node.js 24 and npm. If setting up a fresh checkout with the included baked assets, run `npm ci`, then `npm run build` and `npm start`. If the server is already running, refresh Chrome after rebuilding.

To change geometry, finishes or lights, install the Apple command line tools for C++20 and run these commands from the project root.

```sh
npm run bake
npm run build
npm start
```

The tracer runs locally and writes the two files in `public/gi/`. A production build checks the scene against the lighting data. For an unbaked editing preview run `npm run dev` and add `?preview` to the local Vite URL. The normal walkthrough uses the baked result.

## Verify

```sh
npm test
npm run test:lighting
npm run test:residents
node src/architecture/check.mjs
node scripts/measure.mjs
```

Pushing to `main` tests, builds and publishes the walkthrough to GitHub Pages. Pull requests run the same tests and build without publishing. See [the workflow](.github/workflows/pages.yml).

The optional image checks use installed Google Chrome, FFmpeg and the packages in [scripts/requirements.txt](scripts/requirements.txt). With the server running, use a Python 3.12 virtual environment and run the checks separately so recording and screenshot work cannot affect frame timing.

```sh
python scripts/controls.py input-check
python scripts/check_carry.py
python scripts/check_tv.py --online
python scripts/walk.py timing --width 2560 --query pace
python scripts/arrive.py home --width 1920
python scripts/walk.py tour --width 1920 --record 18
python scripts/references.py --reserved
python scripts/capture.py proof --width 1280 --bounce
python scripts/review-pairs.py proof
node scripts/gallery.mjs proof
python scripts/check-gallery.py
```

Walk data and recordings go into `private/qa/`. `--query pace` lets the walk lower its resolution to stay smooth, as it does for visitors. [Keeping it smooth](docs/lighting.md#keeping-it-smooth) explains how. The homecoming route in `arrive.py` writes to `private/firstperson/`. Reference preparation requires the extracted local archive. The gallery command replaces the private comparison viewer with the named capture.

The TV check uses a generated video stream for Live input so it never captures your desktop. Omit `--online` to skip the remote playlist check.

## Model notes

- [Geometry, scale and plan alignment](docs/layout.md)
- [Walking, stairs, hands and the sofa](docs/movement.md)
- [Choosing, editing and importing characters](docs/characters.md)
- [Phone lens and pose calibration](docs/camera-fit.md)
- [Baked and live lighting](docs/lighting.md)
- [Resident models, licenses and original materials](docs/credits.md)
