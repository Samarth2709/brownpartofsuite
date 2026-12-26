# Who walks in

Before the walk starts you choose who you are. The chosen person stands in the real suite, in its own light. You can take one of eight ready-made people, change anybody, make somebody new, open a code a friend sent you or bring your own rigged figure. Everything stays on the device.

## One description per person

A person is a small plain object: body, face, skin, eyes, hair and a list of clothes. [spec.js](../src/people/spec.js) documents every field and holds the eight presets. Whatever comes from storage, a link or a form goes through `clean()` first. It clamps numbers, drops unknown fields and unknown clothes, keeps everyone an adult and always leaves a top, a bottom and shoes, or a one-piece.

Maya is the default. Her eyes are at 1.555 m with her shoes on, which is the height of the room's camera.

- [store.js](../src/people/store.js) remembers the current person, unsaved changes and up to 60 saved people in `localStorage`. Damaged data is set aside, not deleted, and Maya steps in.
- [code.js](../src/people/code.js) packs a person into about 200 characters for a link such as `?who=…`. The code has a version and a checksum. It is only ever read as numbers and plain text.
- [random.js](../src/people/studio/random.js) draws combinations that go together, such as grey hair with age.

## The start screen and the editor

[studio/](../src/people/studio/index.js) places the person by the kitchen counter and frames them with a second camera on the same renderer. There is no second WebGL context. Drag to turn. The saved views, Suite TV and Explore work from the same screen, and Explore starts at the usual door.

The editor loads when it is first opened. It has four tabs: Body, Face, Skin & hair and Clothes. The lists behind them are in [catalog.js](../src/people/catalog.js). The camera moves to the part being changed. Undo, redo, reset, randomise, save, save as new, rename and delete are all there. Presets can't be overwritten: changing one makes your own copy.

## Clothes

Every piece hangs from the shared human body, so one file fits everybody. A corner of cloth remembers three points of skin, their shares and how far it stands off. The browser repeats that sum for the current body and then lets the cloth bridge hollows instead of wrapping them.

A piece also lists the skin that is never seen under it. That skin is not drawn, so it can't come through. Trousers under a shirt are left out the same way, except near the shirt's hem.

`scripts/people/wear.py` makes the files. It subdivides a coarse garment, drapes it over a body in Blender ([cloth.py](../scripts/people/cloth.py)) and stores the result in `public/life/wear-*`. Colours are a neutral cloth times a tint.

| Script | Makes |
| --- | --- |
| `wear.py` | Clothes, shoes, hair from cards, brows, lashes, eyes and teeth |
| `strands.py` | Beards, buzz cut, curls and afro, grown from the head |
| `gear.py` | Cap, beanie, headphones and glasses |
| `portraits.py` | The faces on the start screen, taken by the page itself |
| `pictures.py` | The small pictures in the editor |

Run them with `private/venv/bin/python scripts/people/NAME.py [id …]`. The last two need a running server and take its `PORT`. Shirts are laid over trousers, so make trousers first.

## Your own figure

**New → Import a 3D figure** takes a `.glb` or `.vrm` of up to 60 MB. [bones.js](../src/people/bones.js) reads the outline and knows the bone names of Mixamo, VRM, Unreal and Biped. [import.js](../src/people/import.js) turns the figure to face our way, brings it into our rest stance and hangs it on our skeleton. After that the walk, the hands and the mirrors treat it like anybody else.

A file is refused, with the reason, when it has no human skeleton, is incomplete, is too large or points to other files. Nothing in it runs and nothing it names is fetched. The file is kept in IndexedDB. A code can't carry it, so an imported figure can't be shared by link, and its clothes can't be changed.

## Sources

All sources and licenses are in [credits.md](credits.md#people-and-animals). Two points matter here:

- Printed marks on the source textures were removed. The tees use plain cloth.
- The packs release every community item as CC0. A comment inside five hairstyles and one pair of glasses still says AGPL3: `hair-crop-01`, `hair-long-03`, `hair-bun-01`, `hair-braids-02`, `hair-braid-03` and `glasses-02`. The credits list the evidence for each.

## Check it

`npm test` covers the description, codes, storage, bone names and refusals. It also dresses six very different bodies in every top, bottom and one-piece and checks that the trunk is covered.

## Known limits

- Creases under a short sleeve look sharp when an arm is raised very high.
- The hood of the hoodie sits like a wide cowl.
- The longer fringes cover part of one eye.
- An imported figure keeps its own materials, so it can look flatter than the others.
