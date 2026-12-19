# Ricochet Yard

Written: 2026-12-19

An original top-down ricochet tank arena game. Vanilla JS + Canvas 2D + WebAudio, no dependencies, no build step, no assets.

## Open

Double-click `index.html` (works from `file://`).

## Menu

Title (click) leads to a menu with animated demo tanks behind it. Navigate with the mouse (hover + click) or Up/Down/Left/Right + Enter; Esc goes back one level.

- **Campaign**: the original game, mission 1 onward.
- **Director's Cut**: the same 24 missions and enemies, with two transformations, the Colossus (F) and the Lumen (G) (below).
- **Mission Select**: grid of the 24 missions by district. A toggle at the top picks Campaign or Director's Cut; missions up to the best reached in that mode are open, the rest are locked.
- **How to Play**: controls for both modes and every enemy type.
- **Sound**: mute toggle, plus load (L) / clear (K) custom music as buttons.

Paused: P / Esc resumes, Q quits to the menu. Game over and victory return to the menu. The best mission reached is stored separately per mode (`ry_best` for Campaign, `ry_best_dc` for Director's Cut).

## Controls

- WASD / arrow keys: drive (8 directions)
- Mouse: aim; left click: fire (1 ricochet, max 5 live shells)
- Space or right click: drop a mine (max 2 live)
- P / Esc: pause; M: mute; Enter / click: advance screens
- L (title screen or paused): load your own audio file as the in-mission music; or drag and drop an audio file onto the page. K clears it and returns to the built-in music

### Director's Cut

The tank plays exactly as in Campaign until you press **F**, which unfolds it into the Colossus (about 1.1 s, invulnerable, slow motion at first, then a shock ring that deletes shells within 3 cells). F again folds it back, faster.

| Input (Colossus) | Ability |
|---|---|
| Left click | Super Missile: detonates instantly at the cursor, anywhere, radius ~2.2 cells. Kills tanks (Warden loses 2 hit points), removes breakable walls, sets off mines, deletes shells. 1 s cooldown, shown as a ring around the reticle |
| Space | Jump: ~0.7 s, ~4 cells along your movement direction (straight up if standing still). Untouchable while airborne, passes over walls, pits and tanks; the landing shockwave (~1.6 cells) kills tanks, breakable walls and mines. A landing inside a wall or pit resolves to the nearest floor cell |
| Right click | Teleport to the cursor (nearest free floor if blocked). 0.5 s cooldown |
| Shift or E | Grapple: the claw flies up to 14 cells toward the cursor and attaches to the first wall or enemy tank; you are reeled in over pits and stop beside the anchor. An enemy anchor, or any tank touched during the reel, is destroyed. A miss retracts. 1 s cooldown |

The Colossus moves about 35% faster, keeps the tank's collision radius, and has 3 armour pips (0.6 s of invulnerability after a hit, one pip regrows every 4 s). Its own missile and landing shockwave never hurt it. While unfolded the built-in music gains an extra arpeggio and drum layer (not with a custom track).

#### The Lumen (G)

**G** turns the tank into the Lumen, a hovering origami bird of light about twice the tank's size (the collision radius is unchanged). The transformation takes about 1.3 s, is invulnerable, and ends with a shock ring that deletes shells within 3 cells. G again folds back, faster. **F** while Lumen morphs to the Colossus and **G** while Colossus morphs to the Lumen, with a quick fold-through. The Lumen hovers over pits but not walls; if the form ends over a pit you land on the nearest floor cell. Campaign ignores G.

Energy runs 0 to 100, is full on transformation, regenerates 14/s while the beam is not firing and gains 10 per kill. It is shown as a bar above the Lumen and in the HUD. An enemy shell within about 1.1 cells of the aura is reversed and becomes yours (cost 12). A blast (mine or mortar) costs 40. If a hit arrives and energy is too low, the form collapses back to the tank with 1.5 s of invulnerability and a 6 s lockout shown on the HUD; the Lumen is never destroyed directly.

| Input (Lumen) | Ability |
|---|---|
| Hold left click | Lumen Lance: 0.9 s charge (needs 20 energy, movement 40%; releasing early cancels for free), then a beam to the border wall that sweeps with the cursor at about 100 deg/s (movement 50%). Drains 22/s; ends on release or at 0 energy, then a 0.6 s cooldown. Tanks die, the Warden loses 1 hit point per 0.15 s of contact, shells vanish, mines detonate, breakable walls break at once, solid interior walls melt after 0.2 s of contact, border walls only glow |
| Space | Comet Dash: about 5 cells in 0.25 s, invulnerable, over pits and through tanks (destroying them), stopping at walls. Leaves a 1.5 s burning trail that kills tanks and shells. Cost 15, cooldown 1.2 s |
| Right click | Time Fold: 3.5 s at 20% speed for enemy tanks, shells, mine timers and mortars; you move normally. Cost 35, cooldown 10 s |
| Shift or E | Starfall: 8 homing darts, each assigned to a different living enemy (nearest first, doubling up when there are fewer), flying over walls, each exploding for 1 damage. With no enemies they spiral and fizzle. Cost 30, cooldown 4 s |

The ability bar adapts to the form (tank, Colossus, Lumen) with key labels, cooldowns and energy costs; unaffordable Lumen abilities are dimmed. While in Lumen form the built-in music gains a shimmering pad and a sparkling arpeggio (not with a custom track). All sound is synthesized.

Mines arm after 1 s, blow after about 9 s, when an enemy comes close, or when any shell hits them. The blast (about 2 cells) kills any tank, including yours, removes breakable walls and chains other mines. Shells never break walls.

The custom track loops during missions only (it pauses on pause, mission cards, and the clear/game-over screens), follows the M mute, and replaces the built-in music layers; sound effects still play. It is remembered between sessions in IndexedDB when the browser allows it on `file://`; otherwise it lasts for the current session. A file the browser cannot play shows "Could not play that file" and the built-in music returns.

## Enemies

| Type | Notes |
|---|---|
| Sentry | stationary, slow turret and shells |
| Drifter | patrols, fires on line of sight |
| Twin | two parallel fast shells, no ricochet |
| Sapper | fast, lays mines on its routes |
| Lobber | keeps distance, mortar rounds that fly over walls |
| Mirror | 3 ricochets, searches bank-shot angles |
| Bulwark | frontal shield deflects direct shells; hit it from the side, rear, by a ricochet, or with a mine |
| Charger | very fast, short-range 3-shell fan |
| Splitter | splits into two Mites when destroyed |
| Warden | boss, 3 hit points, mines, 2-ricochet fast shells |

24 missions in 4 districts; missions 6, 12, 18 and 24 are Warden fights. You start with 3 lives and gain one after every 4th mission cleared.

## Tests

```
node test/smoke.mjs   # headless simulation of every mission + rule checks + Director's Cut abilities and a scripted run of all 24 missions
node test/boot.mjs    # loads index.html scripts against stubs, runs the main loop, menu pages and both modes
node test/lumen.mjs   # Lumen rules, every ability, campaign isolation, a scripted run of all 24 missions and a 90 s beam-sweep stress per mission
node test/boot_lumen.mjs  # stubbed boot flow: Director's Cut, G, every Lumen ability, collapse, F/G cross-morph, mission clear
```
