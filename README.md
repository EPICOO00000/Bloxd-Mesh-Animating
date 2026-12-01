# Bloxd Mesh Studio

Make a mesh for [Bloxd](https://bloxd.io) out of blocks, boxes and players,
give it keyframes, and export the code that makes it move in the game.

The studio is a website: open `index.html` with a small web server and it
works in any browser. Nothing is uploaded — the model you make stays in your
own browser.

```
python3 -m http.server 8080
```

Then go to <http://localhost:8080>.

## What it does

- **Build.** Add colour boxes, players of Bloxd, groups and any of the 1,533
  built-in blocks. Parts can be put in groups, so a group can be moved and
  everything in it comes along.
- **Look.** A colour box takes a colour of its own, or the picture of a block.
  A block part is a real block of the game. A player part has a pose and a
  skin.
- **Animate.** Every part and every group has a list of keyframes: at this
  many seconds the part is here, with this turn and this size, and it gets
  here in this way (smooth, steady, speed up, slow down, jump). The keyframe
  system is the one from
  [Bloxd Particle Studio](https://github.com/EPICOO00000/Bloxd-Particle-studio).
- **Look at it.** A 3D view with the ground, the code block and the handles
  that move, turn and resize. The view shows the model at the time on the
  timeline, and the handles write what they did into the model.
- **Export.** The code for a code block, the World Code of a world, or the
  World Code with a function you can call yourself.

## The panels fold away

Everything in the panels is a button with a name on it: **Add**, **Model**,
**Look**, **Shape**, **Place** and **Keys**. They all start closed, so the
studio is clean until you press one, and they stay the way you left them
when you pick another part.

A closed section still says what is inside it on the right of its name: the
size of the part, where it stands, how many keys it has, how many parts the
model holds.

## Changing a part

What you type or pick in the inspector shows in the view at once: the colour
of a box, the picture it looks like, its light, its name and its place. One
change is one thing to undo, so a colour picked in the colour box is gone
again with a single Ctrl+Z, the same as a number typed in a box.

## Taking a part away

A part (or a group, with everything in it) can be taken out of the model in
four ways: press **Delete** (or **Suppr**), click the red **×** next to its
name in the list, click **Delete** in the inspector, or click **Delete** in the
Model panel. Every one of them can be undone with Ctrl+Z.

**Shift + Delete** takes the key at the time marker away instead.

## The keys of the keyboard

| Key | What it does |
|---|---|
| Space | play the show, or stop it |
| Delete (Suppr) | take the part that is picked out of the model |
| Shift + Delete | take the key at the time marker away |
| K | make a key at the time marker |
| W / E / R | move, turn or resize with the handles |
| Left / Right | step the time marker along |
| Up / Down | move the part that is picked up or down |
| F | look at the whole model |
| Ctrl + Z / Ctrl + Y | go back, or go forward again |
| Ctrl + D | make a copy of the part that is picked |
| Ctrl + S | save the model as a file |

The **Shortcuts** button in the top bar shows this list in the studio.

## The Christmas presents

The studio has seven presents ready. Click **Examples** in the top bar, and
the window shows every one of them with a small picture of it. Click the
present you want, and it goes into the studio, where you can look at it,
change it and export the code for Bloxd as you would for any model.

| Present | The size of the base | How high it is | The colour |
|---|---|---|---|
| Present 0.5 | 0.5 × 0.5 | 0.5 | red |
| Present 0.75 × 1.25 | 0.75 × 0.75 | 1.25 | green |
| Present 0.9 | 0.9 × 0.9 | 0.9 | blue |
| Present 3 × 3 × 3 | 3 × 3 | 3 | gold |
| Present 4 × 4 × 4 | 4 × 4 | 4 | purple |
| Present 5 × 7 × 5 | 5 × 5 | 7 | orange |
| Present 6 × 6 × 6 | 6 × 6 | 6 | turquoise |

Each one is **six boxes**: the box, the lid that stands out over it, two
ribbons that cross it and go down its sides, and the two halves of the bow.
The size in the table is the size of the whole present, lid and bow included,
and it stands on the floor.

Nothing about a present moves: there is not a single keyframe in it. **All the
presents** puts the seven of them in a row on the floor.

The same models are in `models/presents/`, one file for each, so they can be
opened with the **Open** button or used somewhere else. They are made by:

```
node tools/build-presents.mjs
```

## The export

| Where | What it is |
|---|---|
| **Code block** | The model appears in front of the block when it is clicked. It stays as it is. |
| **World Code** | The model is in the world and keeps moving, over and over. |
| **World Code with a function** | `msPlay(pos)` puts a copy of the model somewhere and starts it moving. |

The code uses the mesh API of the game: `attemptCreateMeshEntity`,
`setPosition`, `setEntityRotation`, `updateMeshEntity` and
`deleteMeshEntity`. The World Code is put in a block of its own, so its names
cannot clash with the rest of the world code.

## Put it in your world

**A code block**

1. In Bloxd, place a **Code Block** (search for it in the creative menu).
2. Right-click it to open the code editor, then paste the exported code.
3. Press Submit Code and close the editor.
4. Click the block (do not crouch while you do): the model appears in front
   of it and stays there. Click it again to run it once more.

A code block has no timer, so a model that moves keeps the pose it starts in.
For movement, use the World Code. A code block holds 16,000 characters and
500 lines.

**World Code**

1. Open a world of your own and press **F8** to open the World Code.
2. Select everything that is there and paste the exported code instead.
3. Press Submit Code. The model is there now, and it keeps moving.

The place you give in the export window is where the middle of the floor of
the model goes. A world has only one `tick`; the exported code keeps the one
you already have and runs both, the old one first. A world holds 16,000
characters.

**World Code with a function**

Paste it into the World Code the same way. Nothing happens until you call it:
`msPlay([x, y, z])` from any code puts the model somewhere and starts it
moving. `msStop(model)` takes the model away again.

The game allows 400 mesh entities in a world, and each player sees only the
nearest 100 of one kind.

## The parts of the studio

| File | What is in it |
|---|---|
| `index.html` | The page: the panels, the view and the timeline. |
| `css/style.css` | The look of the studio. |
| `js/app.js` | The wiring: the model, the panels, the keys and the export. |
| `js/scene.js` | The model: the parts, the groups and how they are put together. |
| `js/motion.js` | Time: the keyframes, the ways of travelling and where a part is at a moment. |
| `js/mat.js` | The maths: turns, matrices and the place of a part in the world. |
| `js/codegen.js` | The code the studio writes for Bloxd. |
| `js/viewport.js` | The 3D view. |
| `js/timeline.js` | The timeline: the ruler, the rows and the keys. |
| `js/ui.js` | The little helpers that make the panels. |
| `js/blocks.js` | The names of the blocks and their pictures. |
| `js/library.js` | The models you made: kept, saved, sent in a link. |
| `js/presents.js` | The Christmas presents: seven sizes, six boxes each. |
| `assets/` | The names of the blocks and the atlas of their pictures. |
| `models/presents/` | The presents as files, one for each. |
| `vendor/` | Three.js and its two sets of handles. |
| `tools/build-atlas.mjs` | Makes the atlas of the block pictures again. |
| `tools/build-presents.mjs` | Makes the files of the presents again. |

## The tests

```
node --test tests/*.test.mjs
```

The tests write the exported code, run it the way the game does (with a fake
`api` that remembers what was asked of it) and compare every place with the
place the studio works out on its own. What the studio shows and what the
game does are the same thing.

## The pictures of the blocks

The atlas in `assets/atlas.png` is cut from the default texture pack of the
game by `tools/build-atlas.mjs`. A block with no picture in the pack is shown
in a plain colour of its own.

## Licence

Three.js is under its own licence: see `vendor/LICENSE-three.txt`.
