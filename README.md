# Boids Sky Flock

A standalone, zero-dependency 2D flocking sandbox and sky-herding game built on **Craig Reynolds' Boids Algorithm** with a Nordic Minimal UI.

## Algorithm & Complexity

Each boid updates its acceleration every frame by evaluating three local steering behaviors within a configurable **Perception Radius**:

1. **Separation** — Steer away from nearby flockmates within `0.45 * perceptionRadius` (inverse-distance weighted) to avoid crowding.
2. **Alignment** — Steer toward the average heading of neighbors within `perceptionRadius`.
3. **Cohesion** — Steer toward the center of mass of neighbors within `perceptionRadius`.

- **Time Complexity:** $O(N^2)$ per frame for $N$ boids (pairwise neighbor checks; comfortably runs at 60 FPS for 20–150 boids).
- **Space Complexity:** $O(N)$ for boid positions, velocities, and steering vectors.

## Features

- **Real-Time Steering Sliders:** Tune Separation, Alignment, Cohesion, Perception Radius, and Flock Size live.
- **Interactive Herding & Predators:** Drop swirling **Wind Attractors** to guide the flock or spawn **Hawk Predators** to scatter dense clusters.
- **Sky-Gate Scoring:** Herd boids through glowing Sky-Gates to build combos and clear gates.
- **Three Modes:** `Sandbox`, `Herding`, and `Hawk Storm` (with an autonomous patrolling hawk).
- **Inspection Tools:** Play/Pause, single-frame `Step`, `Auto-Solve` autopilot, and **Velocity & Force Vector** overlays.
- **Synthesized Audio:** Zero-asset Web Audio API chimes and alerts with mute toggle.

## Controls

| Input | Action |
| :--- | :--- |
| **Left-click** | Place Wind Attractor (or active tool) |
| **Right-click / Shift+Click** | Spawn Hawk Predator |
| `Space` | Play / Pause |
| `S` | Step 1 frame (when paused) |
| `V` | Toggle Velocity & Force Vectors |
| `A` | Toggle Auto-Solve |
| `R` | Reset Flock & Score |
| `M` | Mute / Unmute Sound |
| `1` / `2` / `3` | Switch Mode (Sandbox / Herding / Hawk Storm) |

## How to Run Locally

Open `index.html` directly in any modern browser, or serve the folder with any static server:

```bash
npx serve .
```
