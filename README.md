# ClothLab 3D

[![Live Demo](https://img.shields.io/badge/Live%20Demo-ClothLab%203D-5ef2c2?style=flat-square)](https://aronhy.github.io/clothlab-3d/)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-clothlab3d-FFDD00?style=flat-square&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/clothlab3d)

Real-time interactive 3D cloth physics, cutting, soft-body & virtual fitting engine running directly in the browser with **Three.js** and a custom **XPBD** solver.

## Live Demo

**https://aronhy.github.io/clothlab-3d/**

## Features

- **Real-time XPBD Cloth Physics**: Substepped distance/bending constraints, self-collision, wind vortex, wet-cloth drape & gloss, bullet-time slow motion, and physics-driven silk `RibbonTail` rings.
- **Interactive Tools**: Fastener untying with frosted ghost hand, free fabric grabbing, volume-preserving soft-body squish & elastic waves, precision scissors cloth slicing (with undo & tear), and custom tie pins.
- **16 Curated Garments & 10 Fabrics**: Lingerie, sleepwear, and couture presets with procedural lace, sheer mesh, satin, silk, velvet, organza, and denim shaders across 4 studio lighting moods.
- **Parametric Body Sculpting & Synced Colliders**: Real-time height/bust/waist/hips/shoulders/legs morphing with live SDF collider sync and shareable body preset links.
- **Custom 3D Import**: Drag & drop local `.OBJ` / `.GLB` / `.GLTF` garments with automatic body fitting modes.
- **On-Device Webcam Hand Tracking**: Optional MediaPipe `HandLandmarker` pinch-to-interact — runs 100% locally in your browser without uploading camera video.
- **Multi-language & Mobile-Ready**: Simplified Chinese (`中`), English (`EN`), Japanese (`日`), and Korean (`한`), with desktop and mobile touch/foldable layouts.

## Controls

- **Click / drag amber rings**: Untie knots with the frosted pinch hand.
- **Top-left tool dock**: Switch between Hand (`抓手`), Soft Squish (`捏捏`), and Scissors (`剪刀`).
- **Camera shortcuts**: `1`–`6` switch camera presets, `R` resets cloth and cuts.

## Run Locally

```bash
python3 -m http.server 4178 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4178/`.

## Support

If you enjoy **ClothLab 3D** and want to support ongoing physics, garment, and interaction updates, you can buy me a coffee:

<a href="https://buymeacoffee.com/clothlab3d" target="_blank" rel="noopener noreferrer"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="44" /></a>

## License

**Copyright (c) 2026 Aron / ClothLab 3D. All Rights Reserved.**

This project is proprietary software — see [LICENSE](LICENSE) for details. Third-party open-source libraries and public-domain assets are documented in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
