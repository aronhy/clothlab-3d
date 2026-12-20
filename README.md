# ClothLab 3D

Real-time interactive 3D cloth & fastener-untying physics sandbox built with **Three.js** and a custom **XPBD** solver — zero build step, runs directly in the browser.

## Live Demo

**https://aronhy.github.io/clothlab-3d/**

## Features

- **Real-time XPBD Cloth Physics**: Substepped distance/bending constraints, self-collision, wind force, high-friction drape, and physics-driven soft silk `RibbonTail` rings.
- **Seamless Sculpted Female Mannequin**: One-piece porcelain mannequin (`1.80m`) with 36-sector mesh-measured torso SDF colliders, articulated 5-finger hands, and 5-toe feet.
- **6 Curated Garments & 6 Fabrics**: Chantilly floral lace wrap skirt + sweetheart halter shawl, pleated asymmetric midi sarong, backless halter dress, studio apron, shoulder cape, and draped silk scarf — with black lace, ivory satin, champagne silk, burgundy velvet, mist organza, and indigo denim.
- **Custom Import & Custom Ties**: Drag & drop local `.OBJ` / `.GLB` / `.GLTF` garment meshes and pin/remove custom tie rings anywhere on the cloth.
- **Webcam Hand Tracking (Optional)**: Offline MediaPipe `HandLandmarker` pinch-to-untie/grab support (runs locally in your browser).
- **Multi-language UI**: Instant switch between Simplified Chinese (`中`), English (`EN`), Japanese (`日`), and Korean (`한`).

## Controls

- **Click / drag amber rings**: Untie knots with the frosted O-pinch ghost hand.
- **Custom Ties mode**: Click cloth to add a tie ring; click a ring to remove it.
- **Grab Cloth / Wind Gust**: Pull fabric directly or sweep air across the garment.
- **Camera shortcuts**: `1`–`6` switch presets (`Full`, `Waist`, `Upper`, `Top`, `Toes`, `Side`), `R` resets cloth.

## Run Locally

```bash
python3 -m http.server 4177 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4177/`.
