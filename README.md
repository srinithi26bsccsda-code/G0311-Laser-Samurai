# Laser Samurai

A zero-dependency, canvas-based cyber-dojo duel. Read the telegraph, choose the correct lane, parry the incoming laser, and strike during the enemy's opening.

## Run locally

The game uses native JavaScript modules, so open it through a local HTTP server rather than directly as a `file://` URL. From this folder, run:

```powershell
py -m http.server 8000
```

Then open <http://localhost:8000>.

No package installation or build step is required.

The GitHub Actions workflow in `.github/workflows/pages.yml` publishes the repository root to GitHub Pages whenever `main` is updated. In the repository settings, set **Pages > Build and deployment > Source** to **GitHub Actions**. The first deployment requires a successful workflow run.

## Controls

| Action | Keyboard | Mouse |
| --- | --- | --- |
| Start / strike | `Space` | Left click |
| Block / parry | `Shift` or `D` | Right click |
| High lane | `W` or Up Arrow | n/a |
| Low lane | `S` or Down Arrow | n/a |
| Pause / resume | `Esc` | n/a |
| Debug hitboxes | `` ` `` | n/a |
| Select a level | `W` / Up Arrow, `S` / Down Arrow | n/a |

On touch screens, tap the left half of the canvas to strike and hold the right half to block.

Tap Block just before a bolt reaches the guard to perform a perfect parry. Holding Block still deflects the bolt, but only a perfect parry sends it back at the enemy. Slash when the enemy is green and exposed. Later levels require matching high/low lanes and reflecting shots to break armor.

## Levels

1. **Dojo Training** - two training-bot waves, slow single shots, and long openings.
2. **Shifting Barriers** - faster volleys and a moving energy barrier.
3. **Dual-Angle Assault** - alternating high/low laser patterns.
4. **Mirror Citadel** - feints, split barriers, and reflect-only armor.
5. **Grandmaster** - multi-phase boss, regenerating armor, split barriers, and counter-slashes.

Progress, unlocked levels, and per-level high scores are stored in browser `localStorage`.

## Project layout

- `index.html` - accessible page shell and fixed 960x540 logical canvas.
- `style.css` - responsive layout and dojo framing.
- `main.js` - browser entry point.
- `game.js` - game loop, combat, rendering, UI, audio, save data, and progression.
- `entities.js` - collision entities, projectiles, blockers, and particles.
- `levels.js` - declarative wave and encounter configuration.
