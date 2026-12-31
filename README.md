# Tesseract

**Real-time hand-tracked 4D hyperdimensional polytope simulation** — exact regular 4-polytopes rotated across the `XW`, `YW`, and `ZW` planes, perspective-projected into 3D space with W-depth spectral shaders, ghost trails, and a holographic astrolabe grid floor.

**[Live Demo →](https://tanayprobo.github.io/tesseract/)**

---

## Features

- **4 Exact Regular 4-Polytopes** — mathematically generated from coordinates, normalized to unit circumradius, and spatially sorted for seamless 4D geodesic morphs:
  | Polytope | Alias | Schläfli | Vertices | Edges | Faces | Cells |
  | --- | --- | :---: | :---: | :---: | :---: | :---: |
  | **Tesseract** | 8-cell · hypercube | `{4,3,3}` | 16 | 32 | 24 | 8 |
  | **16-Cell** | hexadecachoron · orthoplex | `{3,3,4}` | 8 | 24 | 32 | 16 |
  | **24-Cell** | icositetrachoron · octaplex | `{3,4,3}` | 24 | 96 | 96 | 24 |
  | **120-Cell** | hecatonicosachoron · dodecaplex | `{5,3,3}` | 600 | 1200 | 720 | 120 |
- **Custom GLSL W-Spectrum Shaders** — every instanced edge filament and vertex orb maps the 4th coordinate (`w`) continuously from deep indigo-cyan (W-far) to incandescent solar gold (W-near), complete with travelling harmonic pulses and optical cross-flare halos.
- **Ghost Trails** — a ring-buffer afterimage trail records previous 4D rotated projections as luminous fading line geometry.
- **Explode & Magnetic Reassembly** — shattering with a fist detaches every strut and vertex orb into tumbling 3D fragments with ember flare before snapping back into crystalline alignment.
- **Holographic Grid Floor & Astrolabe Rings** — anti-aliased multi-scale `fwidth` shader grid with polar radar sweeps, interactive shockwave ripples, and live XW/YW/ZW orientation rings.
- **Post-Processing Pipeline** — `EffectComposer` + `UnrealBloomPass` + custom chromatic aberration / vignette / film grain `ShaderPass` + ACES Filmic tone mapping.
- **Full Mouse & Keyboard Fallback** — 100% playable without a webcam.

## Gesture & Control Table

| Gesture / Input | Action |
| --- | --- |
| **Left Hand** | Drive 4D rotation (`XW`, `YW`, and palm roll `ZW`) |
| **Right Hand** | Orbit camera in 3D space |
| **Pinch** *(or Left-Click Drag)* | Grab & spin with smooth momentum inertia |
| **Two-Hand Spread** *(or Scroll Wheel)* | Scale hyper-polytope (`0.55×` – `1.85×`) with live tether beam |
| **Peace Sign** *(or `Space` / `P` / `1`–`4` / dock pills)* | Cycle polytope with smooth 4D morph transition |
| **Fist** *(or Right-Click Hold / `F`)* | Explode into tumbling fragments; release to reassemble |
| **Open Palm** *(or `O`)* | Stabilize spin back to gentle drift |
| **`H`** | Toggle camera preview picture-in-picture |
| **`V`** | Toggle edge/motion CV overlay inside preview |

## Tech Stack

- **Three.js `0.170.0`** (ES modules via CDN importmap, no build step)
- **MediaPipe Tasks Vision** (`HandLandmarker`, GPU delegate with One-Euro smoothing)
- **Custom GLSL Shaders** (instanced edge filaments, Fresnel vertex orbs, corona halos, anti-aliased holographic floor, cosmic backdrop, starfield, 3D hand reticles, post-processing FX)
- **Pure Static Web App** — zero npm, zero bundler

## Run Locally

Because ES modules and webcam access require HTTP(S), serve the folder locally:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080/` in a modern browser.

## License

MIT © 2026 [tanayProbo](https://github.com/tanayProbo)
