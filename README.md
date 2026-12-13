# Botanica — Procedural Foliage Studio

A browser-based, node-driven generator for **game-ready trees and foliage**: procedural PBR bark and
leaf textures, twig-cluster atlases, LODs, baked AO, wind data and a one-click **Godot 4** package.
Built with React, React Flow and Three.js.

**[Live Demo](https://zicore.github.io/botanic-gen/)**

![Editor](public/screenshots/editor.jpg)

| Oak | Spruce | Palm |
|---|---|---|
| ![Oak](public/screenshots/oak.jpg) | ![Spruce](public/screenshots/spruce.jpg) | ![Palm](public/screenshots/palm.jpg) |
| **Birch** | **Shrub** | **Grass** |
| ![Birch](public/screenshots/birch.jpg) | ![Shrub](public/screenshots/shrub.jpg) | ![Grass](public/screenshots/grass.jpg) |

## Features

### Generator graph
- **Node editor** (SpeedTree-style generator hierarchy): Tree → Trunk → Branches (any depth) → Leaves / Fronds,
  plus Grass Clumps. Typed ports with validation, drag from a port into empty space to spawn a child,
  context menus, duplicate subtrees, enable/disable, tidy layout, minimap.
- **Curve-driven parameters**: length, angle, radius, gravity and size can be shaped along the parent or
  the node's own length with an inline monotone-cubic curve editor.
- Phyllotaxy (spiral 137.5°, alternate, opposite, whorled, random), gravity, phototropism, flattening,
  gnarl noise, branch collars, root flare with buttress lobes, multi-stem trunks.
- **Undo/redo** for every edit, autosave, project files (`.botanica.json`), deterministic seeds per node.

### Geometry
- Continuous tubes with rotation-minimizing frames, UVs with consistent texel density and tangents.
- Branch collars and crotch occlusion hide junction seams; trunks sink into the ground.
- Leaf cards with fold, curl and twist variants; frond ribbons with rachis; 3D grass blades.
- Bough cards for crowns built from few cards (Leaves node → *Face out of the crown*, *Cross plane*):
  the cards turn their faces out of the crown, as leaves turn to the light, so from outside one looks
  onto them rather than along them and neighbouring cards are lit alike. At LOD0 a card can be arched
  along its length and carry a second plane through its axis, which gives the bough depth seen from
  its side or from below. Cards of one bough share their tint: boughs differ, not single cards.
- Cards that stand for a whole bough follow their branch (Leaves node → *Follow the branch*): the card
  runs along the branch's bent spine and lies on its wood, and reaches past its tip, so no bare branch
  sticks out of the needles (Nordmann Fir, Silver Fir).
- Canopy-normal blending for soft, volumetric foliage shading; normals on the underside of a crown
  turn outward instead of down.
- Baked sky visibility: the leaf area of all cards goes into a coarse grid, and every vertex stores how
  much sky it still sees through the foliage above and around it (vertex colour). Outer leaves stay
  bright, the core and the underside of a crown and boughs under other boughs get darker and greener.
  An engine takes it as the occlusion of the sky's light, not of the sun's.
- Generation runs in a Web Worker (typically 30–60 ms for a full tree).

### Procedural textures (GPU-baked, seamless)
- **Bark**: furrowed (oak), plated (pine/spruce), smooth (beech), papery (birch), fibrous (palm) —
  albedo, normal and ORM maps. The same relief drives the colour of the ridges, their normals
  and the occlusion inside the cracks. On trunks, *Warp* also turns the grain slightly as it
  climbs to break up vertical repeats, except on fibrous bark.
- **Foliage**: single leaves (ovate, elliptic, lanceolate, obovate, cordate, deltoid; lobes, serration,
  veins), **twig clusters** (many overlapping leaves with inter-leaf shadowing — the card type real-time
  trees are built from), **foliage clumps** for low-poly crowns, needle sprays, palm fronds and grass blades — albedo+alpha, normal, ORM and
  translucency maps, up to 4 atlas variants. Every leaf in a card has its own tilt and a fold along its
  midrib in the normal map (Leaf material → *Leaf tilt*), so a flat card is lit leaf by leaf. Foliage
  clumps are leafy boughs: a leader with forking side shoots, lighter young leaves at the tips, and
  below them a closed layer of older, shaded leaves (*Fill*), so a card is a mass of leaves with a
  notched rim. Each shoot has a shared curve and colour gradient. Fresh tips catch more light
  than the rougher, sheltered growth below. Individual needles carry their own tilt even when
  only a couple of texels wide. The roughness map also accounts for the many different angles
  of leaves on a single card, keeping broad highlights off distant crowns.

![Materials](public/screenshots/materials.jpg)

### City builder templates (low-poly)
Ten species tuned for scenes with thousands of trees (Species → *City builder · low-poly*): two or
three wood levels with 3–8 sides, no twig level, and big single-quad **foliage clump** cards (a dense
mass of small leaves on a twig fan — one card stands in for a whole leafy sub-branch). Bark textures
are 512 px. At the far LOD, thin terminal branches are dropped entirely; the foliage stays put.

![City builder templates](public/screenshots/city.jpg)

| Template | LOD0 | LOD1 | LOD2 |
|---|---|---|---|
| Street Linden | 1,276 | 722 | 220 |
| Plane Tree | 1,256 | 692 | 194 |
| Park Oak | 1,228 | 674 | 184 |
| Columnar Poplar | 716 | 402 | 96 |
| Birch | 720 | 362 | 98 |
| Cherry Blossom | 1,048 | 620 | 180 |
| Nordmann Fir | 1,280 | 826 | 154 |
| Boulevard Palm | 1,470 | 536 | 316 |
| Young Tree | 214 | 132 | 34 |
| Round Shrub | 212 | 100 | 88 |

The Nordmann Fir has a low, layered crown. The comparison shows the previous Conifer preset
on the left and the Nordmann Fir on the right, both viewed from the same direction.

![City Conifer before and after](public/screenshots/city-conifer.jpg)

### Forest templates
Three species for woods of many thousand instances that are also seen from close by (Species → *Forest*):
the foliage is spread over more, smaller cards. The broadleaved ones are bough cards, arched and with a
cross plane at LOD0 (6 triangles a card, 2 at the lower LODs); the needle layers are bent. A crown seen
from below or the side shows depth. The silver fir carries fans of short needle shoots
on tiered boughs. Its main bough cards stay in place through all three mesh LODs.

![Silver fir in the editor viewport](public/screenshots/silver-fir.jpg)

| Template | LOD0 | LOD1 | LOD2 |
|---|---|---|---|
| Oak | 3,706 | 1,302 | 394 |
| Silver Fir | 2,210 | 1,436 | 186 |
| Birch | 1,746 | 472 | 138 |

### Cataclysm trees
Species → *Cataclysm* includes nine temperate woodland presets. Eastern White Pine and Tulip
Poplar reach about 25–27 m with the default seeds. Swamp White Oak has three levels of spreading
branches, Autumn Red Maple has a dense rust-red crown, and American Elm has an arched, vase-shaped
canopy. River Birch grows in a cluster of stems. Black Willow has hanging leaf sprays, and Storm
Snag is standing deadwood with exposed forks.

![Eight Cataclysm tree presets](public/screenshots/cataclysm.jpg)

Black Willow (Fine Crown) adds smaller leaves in uneven groups, curved pendant shoots and a fuller
upper crown. Its default mesh LODs use 4,784, 1,564 and 456 triangles.

![Original Black Willow and Fine Crown at the same camera angle](public/screenshots/black-willow-variants.jpg)

The default trees use 980–4,784 triangles at LOD0 and 512 px material maps. Half of the bough cards of
the broadleaved ones carry a cross plane at LOD0.
The leafy trees use two draw calls per mesh LOD. The snag uses one.

### Viewport
- The viewport lights leaves and bark as Caldera does, the engine the trees are made for
  (`src/materials/foliageLight.js` has its numbers): the sun wraps a little round the crown, a leaf
  seen from its shaded side shows the sun through it, a shadow on foliage keeps a share of the light,
  and the baked vertex colour darkens the sky's and the scattered light only, not the sun's. A leaf's
  shadow is looked up a little toward the sun, by the size of the crown, so the sun reaches into the
  crown's outer shell and its rim glows against the light. Leaf
  cards are drawn as they are; *Card puff* (off by default) turns them toward the camera and fades
  the ones seen edge-on, which the Godot shader can do too.
  [Compare the lighting on the original Black Willow](public/screenshots/black-willow-lighting.jpg).

  ![Forest Oak: thin leaf sprays on flat cards before, bough cards now](public/screenshots/foliage-before-after.jpg)
- The sky fill is about a third of the sun on a surface facing up, so the shaded side of a crown reads
  as shade.
- **Forest view** (the trees button): the tree stands in a small wood of copies of itself, turned and of
  different sizes, seen from above. It tells apart what a single tree looks like from what many of them
  look like together; it works with the LOD preview and the debug views.
- Mip-aware alpha keeps distant foliage visible.
- Wind preview (same math as the exported Godot shader) and debug views: albedo, AO, wind weights, wireframe,
  skeleton overlay.
- **LOD preview**: show LOD0/1/2/3, or *Auto* to switch by camera distance with the exact visibility ranges of
  the Godot export.

### Export
- **Godot 4 package (.zip)** — drop into a project and instance the `.tscn`:
  - glTF + shared external textures (with `.import` presets for normal maps / VRAM compression)
  - 3 LODs with per-LOD visibility ranges, a `Trunk-colonly` collider (becomes a StaticBody3D).
    All LODs share the LOD0 skeleton and leaf layout — lower levels only use coarser tubes and an evenly
    spread subset of the leaf cards, enlarged around their middle — so switching never moves branches.
  - **LOD3 billboard impostor** (Tree node → *Billboard LOD*): the tree is baked from 8×8 directions over the
    upper hemisphere into an albedo + object-space-normal atlas (hemi-octahedral, 128 px per view by default).
    A camera-facing quad blends the four nearest views, so it holds up from any angle including straight
    down, is lit dynamically through the baked normals and casts shadows. 2 triangles per tree.
  - `botanica_foliage.gdshader` / `botanica_bark.gdshader`: wind, two-sided leaf lighting, camera-turned
    leaf cards, baked AO, mip-aware alpha with alpha to coverage
  - ShaderMaterials and an inherited scene that wires everything up
- **glTF binary (.glb)** with embedded PBR materials, AO in vertex color.
- **Texture maps (.zip)**.

#### Vertex data contract

| Channel | Meaning |
|---|---|
| `COLOR.rgb` | baked ambient occlusion × per-leaf/bark tint (multiplied into albedo by Godot's StandardMaterial3D) |
| `UV2.x` | branch flexibility, 0 (trunk) → 1 (outer twigs) |
| `UV2.y` | leaf flutter weight, 0 (stem) → 1 (leaf tip) |

Caldera reads the package glTF directly. It uses the mean of `COLOR.rgb` for sky visibility,
`TEXCOORD_1.x` for wind and the albedo, normal and ORM maps for bark and leaves. It replaces
leaf vertex normals with radial crown normals, adding the card face and texture relief up close.
The shoot colours are baked into albedo so they survive at a distance and in transmitted light.
Cataclysm supplies its own per-species colour multipliers and transmission colour. Changes to
the separate translucency texture affect Botanica and the Godot shader only.

## Getting started

```bash
npm install
npm run dev
```

## Build

```bash
npm run typecheck
npm run build
```

The typecheck checks JavaScript and JSX with TypeScript (`checkJs`, no emitted files).
It uses JSDoc and library types; strict mode is disabled for the existing JavaScript codebase.

## Project layout

```
src/
  core/       rng, noise, curves
  tree/       schema (node + material parameters), document model, presets, generator, worker
  materials/  GPU bake pipeline, bark + leaf texture generators, atlas layout
  viewer/     three.js viewport and materials (wind, translucency)
  export/     glTF / Godot exporters, LODs, Godot shaders
  state/      zustand store (undo/redo), engine bridge
  ui/         app shell, node editor, inspector, controls
```

## Related

- [Mountain Gen](https://zicore.github.io/mountain-gen/) — Procedural terrain generator

## License

ISC
