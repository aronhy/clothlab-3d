# ClothLab 3D

[![Live Demo](https://img.shields.io/badge/Live%20Demo-ClothLab%203D-5ef2c2?style=flat-square)](https://aronhy.github.io/clothlab-3d/)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-clothlab3d-FFDD00?style=flat-square&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/clothlab3d)

Real-time interactive **3D cloth physics, drapery & studio lighting reference studio** for illustrators, AI artists, and apparel designers — powered by **Three.js** and a custom **XPBD** solver directly in the browser.

## Live Demo

**https://aronhy.github.io/clothlab-3d/**

## Features

- **Real-time XPBD Cloth Physics**: Substepped distance/bending constraints, self-collision, wind vortex, damp fabric drape & sheen, bullet-time slow motion, and physics-driven `RibbonTail` fasteners.
- **Studio Draping & Pattern Tools**: Fastener drape testing, free fabric fold dragging, precision pattern slit cutting (with undo & restore), and custom tie pins.
- **9 Editorial Couture & Studio Garments + 10 Fabrics**: Lace ensemble, halter qipao, pleated midi sarong, halter couture dress, bias-cut satin dress, belted silk robe, shoulder cape, draped silk scarf, and studio apron across 4 studio lighting presets.
- **Independent Sheer Hosiery Layer**: Layer `Thigh-High`, `Sheer Tights`, or `Knee-High` hosiery underneath any garment in 5 colors and 5 Fresnel denier/texture finishes (`15D`, `40D`, `80D`, `Glossy Oil-Sheen`, and true alpha-cutout `Fishnet`) — fully sliceable with 3D scissors and unfastenable into real-time ankle folds.
- **Real-Time 20-Bone Studio Pose Engine**: Smoothly transition between 6 poses (`Standing`, `Seated`, `Cross-Legged`, `Reclining`, `Prone Lounge`, and `Kneel Arch`) with minimalist gallery plinth/mat collision props, live cloth/hosiery draping, and 1:1 ControlNet Depth/Normal skinning support.
- **Sculpted Faceless Mannequin & Exact Body Metrics**: 8 mannequin/skin finishes, 6 body presets, and live height/weight/bust/waist/hips/shoulders/legs morphing with synced SDF colliders and shareable links.
- **Creator & AI Reference Multi-Pass Export**: One-click clean PNG snapshots, 6-second H.264 MP4 clips, and a 1:1 pixel-aligned 5-pass `.ZIP` reference pack (`Studio RGB` + `32-bit Transparent PNG` + `ControlNet Depth` + `ControlNet Normal` + `Hidden-Line Wireframe` + body/camera metadata).
- **Custom Local 3D Garment Import**: Drag & drop local `.OBJ` / `.GLB` / `.GLTF` garment meshes (processed 100% locally in your browser).
- **On-Device Webcam Hand Tracking**: Optional MediaPipe `HandLandmarker` touchless control — runs 100% locally in your browser without uploading camera video.
- **Multi-language & Mobile-Ready**: Simplified Chinese (`中`), English (`EN`), Japanese (`日`), and Korean (`한`).

## Controls

- **Top-left tool dock**: Switch between Fasteners (`解扣`), Grab Drape (`拽布`), and Pattern Cut (`裁切`).
- **Camera shortcuts**: `1`–`6` switch presets (`Full`, `Upper`, `Waist`, `Back`, `Side`, `Top`), `R` resets cloth and cuts, `Space` toggles slow motion.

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
