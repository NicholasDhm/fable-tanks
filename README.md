# Fable Tanks

Written: 2026-12-19

An original top-down ricochet tank arena game. Vanilla JS + Canvas 2D + WebAudio, no dependencies, no build step, no assets.

## Open

Double-click `index.html` (works from `file://`).

## Menu

Title (click) leads to a menu with animated demo tanks behind it. Navigate with the mouse (hover + click) or Up/Down/Left/Right + Enter; Esc goes back one level.

- **Campaign**: the original game, mission 1 onward.
- **Director's Cut**: the same 50 missions and enemies, with six transformations, the Colossus (F), the Lumen (G), the Wyrm (H), the Reefjaw (B), the Dragon (J) and the Mimic (T) (below). Every form is a registered module (see Adding a form).
- **Co-op Online**: two players on two computers play the Campaign, an Expedition or a Survival arena together (below).
- **Expeditions**: ten self-contained five-room expeditions, each with its own mechanic and a boss at the end (below).
- **Tank Showcase**: a list of your tank, every hostile type and every Director's Cut form; open one for a live, looping scripted demo on the real simulation, its stats from config and (hostiles) a Level 1/2/3 switch (below).
- **Mission Select**: grid of the 50 missions by district, two pages of four districts (tabs at the top right, or Left/Right on them). A toggle at the top picks Campaign or Director's Cut; missions up to the best reached in that mode are open, the rest are locked.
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

#### The Wyrm (H)

**H** turns the tank into the Wyrm, a long segmented origami serpent in jade plates with brass edges, an ember glow in the creases and a folded-paper dragon head about twice the tank's size, with swept brass horns, whiskers and tusked jaws (the wall collision radius is the tank's). The transformation takes about 1.2 s, is invulnerable, and ends with a shock ring that deletes shells within 3 cells. H again folds back. **F**, **G** and **H** morph directly between all three forms. Campaign and co-op ignore H and every Wyrm input.

The body is 8 segments that follow the head's path. A hit destroys the last segment; one regrows every 3 s, or at once on a kill by contact, Constrict or eruption. A hit with only the head left collapses the form: you survive as the tank with 1.5 s of invulnerability and a 6 s lockout on H. Tanks touching the body are crushed; the Warden loses 1 per 0.5 s of contact.

| Input (Wyrm) | Ability |
| --- | --- |
| Passive | Constrict: crossing your own body closes a loop that destroys every tank, shell, mine and breakable wall inside (the Warden takes 2), then a 1 s pass-through window. A faint ember line hints at a possible closing point |
| Space | Burrow: tap to burrow, tap again to surface (holding does nothing more). Untouchable, passes under walls, pits, tanks and mines, 40% faster. The breath gauge lasts 4 s and refills in 3 s. Surfacing lands on the nearest floor and erupts (about 1.8 cells: kills tanks, detonates mines, breaks walls) |
| Left click | Tail Whip: a 0.35 s 360 degree sweep within about 3 cells. Kills tanks, clears shells, the Warden takes 1, mines are flung and detonate 0.5 s later. 3 s cooldown |
| Right click | Sinkhole at the cursor: 3 s, radius about 2.5 cells, drags and swallows tanks, shells and mines. The Warden is dragged, not swallowed, and takes 1 per second. 8 s cooldown |

The HUD adapts: the form selector, the three ability slots (Tail Whip, Burrow, Sinkhole), the segment chain and breath gauge, with a distinct crosshair. The built-in music gains a stalking bass layer in Wyrm form (not with a custom track); all sound is synthesized.

#### The Reefjaw (B)

**B** turns the tank into the Reefjaw, a long-snouted slate-blue deep-water giant about 7 floor tiles long (the wall collision radius is the tank's): a seafoam outline and two rows of seafoam spots along its flanks, a row of overlapping paper scale-plates down the spine, branching coral growing on its back, a coral-horn crown, pleated fan frills at the jaw hinge, needle teeth, four webbed feet and a broad paddle tail with coral fins. It walks in a slow stomp (each foot lifts and plants, the head leads turns), and every footfall puffs dust and ripples the floor grid. The transformation takes about 1.6 s, is invulnerable and starts in slow motion: the floor turns to paper water, the tank sinks, a vast shadow circles with the coral tips cutting the surface, and the Reefjaw breaches head-first in a wall of spray with a bellow; the shock ring clears shells within 3 cells. B again folds back (quicker). **F**, **G**, **H** and **B** morph directly between all four forms. Campaign, Survival and co-op ignore B and every Reefjaw input.

It has 5 coral trees on its back, shown above it and in the HUD. A hit knocks one off (a chunk of coral flies off and the body flinches; 0.7 s of invulnerability), one regrows every 6 s, and at 0 the form collapses: you survive as the tank with 1.5 s of invulnerability and a 6 s lockout on B. On land it moves at about 45% of the tank's speed with heavy momentum, and its footfalls shake the floor. Submerged it swims at about 170%.

| Input (Reefjaw) | Ability |
| --- | --- |
| Hold left click | Tide Beam: the Lumen's beam rules (read from the same constants), leaving the open jaws: a charge of light runs from the tail fin up the body (flank spots and coral light up in turn) and the beam fires when it reaches the head. Drawn as a white-hot core in an amber body inside a seafoam sheath. Slow turn, movement at most 25% of the tank's speed while firing |
| Space | Submerge (toggle): a 0.4 s dive; only a V wake, ripple trail, dark body shadow and the coral tips cutting the surface show. Immune to shells and blasts, passes under tanks, mines, pits and every interior wall (solid or breakable) but not the outer border, cannot attack. 5 s of breath, refilled in 4 s; at 0 it surfaces by itself. Surfacing happens in place: every interior wall cell within about 1.1 cells of the Reefjaw is destroyed (not the border, beam-proof steel, the boss face, pits or sliding walls; there it moves to the nearest floor), then it erupts: about 1.7 cells kills tanks (the Warden takes 2), breaks breakables and sets off mines; about 2.5 cells swats shells |
| Right click | Bellow (land only): a pressure wave out to 5 cells. Stuns tanks for 2.5 s (the Warden 1 s), shatters enemy shells, detonates mines, cracks breakables and breaks those within 1.5 cells. No direct damage. 7 s cooldown |

Shift is unbound. In Expeditions' Director's Cut the Lance Gate beams cost a coral tree, also when submerged; submerged it ignores conveyors, ice, barrels, interior walls and sliding walls, but still cannot cross the border, a closed exit or the boss face. Barrels set off by a surfacing cost no plate. The HUD adds the form selector, the three ability slots and the coral, beam and breath gauges with a distinct reticle. The built-in music gains a swaying bass and distant bells in Reefjaw form; all sound is synthesized.

#### The Dragon (J)

**J** turns the tank into the Dragon, a two-legged armoured paper dragon in crimson and gold whose wings are its front limbs: it walks on the wing knuckles and its hind legs (the collision radius is the tank's). The transformation takes about 1.4 s, is invulnerable and starts in slow motion: the hull cracks open like an egg of folded panels, the wings unfan spoke by spoke, neck, head and tail unroll, gilt races along the folds, and the Dragon rears and sends a column of flame straight up. A shock ring then deletes shells within 3 cells and leaves a scorch decal. J again folds back, faster. **F**, **G**, **H** and **J** morph directly between all four forms. Campaign, Survival and co-op ignore J and every Dragon input.

The Dragon has 4 ember-hearts. A hit removes one (0.7 s of invulnerability), one regrows every 5 s, and a hit at 0 collapses the form: you survive as the tank with 1.5 s of invulnerability and a 6 s lockout on J.

| Input (Dragon) | Ability |
| --- | --- |
| Left click | Fire Shot: a straight fireball (0.6 s cooldown) that kills the first enemy tank (the Warden takes 2) and lights a strip about 0.8 cells wide along its path; on a wall it bursts, leaving a burning wall face and a small patch. Burns last 3 s, then leave a scorch decal; at most 8 strips burn at once. Burning floor deals 1 damage per 0.5 s to tanks, burns shells and detonates mines. Fire never destroys walls |
| Hold right click | Fire Breath: a fluid cone about 1 cell wide at the mouth that widens with distance. The flame travels out from the mouth at 14 px per tick (about 21 cells per second) instead of appearing at full reach. Walls block it (a pillar casts a flame shadow, a doorway narrows it). a tank in the flame ignites and turns red; the burn always runs 1 s (even if you stop or fold back), then costs 1 hit, so a one-hit tank dies after 1 s and sustained breath deals 1 damage per second to tougher tanks (a mission is not won while the last enemies burn); shells and mines are destroyed at once, breakable walls are only scorched. Turning is limited to about 140 deg/s and you move at 60%. The gauge lasts 4 s and refills in 3 s; it needs 15% to start |
| Space | Flight: a take-off gust and a 0.4 s rise, then +50% speed over walls, pits, tanks and mines. Immune to shells and ground blasts but not mortars. Stamina lasts 6 s and refills in 4 s; at 0 you are forced down. While flying, Fire Shot becomes a dive-bomb (0.4 s, about 1.4-cell patch) and the breath strafes from beneath you. Landing takes 0.3 s and ends in a slam of about 1.6 cells; a landing on a wall or pit resolves to the nearest floor cell |
| Hold Shift or E | Wing Guard: wings wrap round you for up to 2 s (5 s cooldown). Shells are batted away and blasts do nothing, but you move at 30% and cannot attack. Ground only |

In Expeditions the Lance Gate beams cost embers, on the ground and in the air; flying ignores conveyors, ice, barrels and sliders. The HUD adds the ability slots, ember, breath and flight gauges, and a crosshair that shows a faint breath cone while aiming (a drop target while flying). The built-in music gains a soft layer in Dragon form (a warm root-and-fifth drone, a plucked chord-tone ostinato and a bell on every other bar, locked to the base tempo and chords; not with a custom track); all sound is synthesized.

#### The Mimic (T)

**T** turns the tank into the Mimic, which can become any hostile tank that has an ability of its own. The transformation takes 0.8 s, is invulnerable, and ends with a shock ring that deletes shells within 3 cells. T again folds back. It starts as the Twin and remembers its last shape within a mission. Campaign, Survival and co-op ignore T.

**Hold Tab** to open the wheel: time crawls (12%), point at a tank with the mouse, let go to become it. Letting go with the cursor in the middle, or without moving it, changes nothing. Cooldowns pause while the wheel is open, and it does not open while burrowed.

A change of shape is a real morph (`render_morph.js`), 0.6 s long and purely visual: both drawings are traced, warped onto an outline in between and mixed from the core outward, so barrels stretch, split and shrink while the hull reshapes. You can drive and fight during it.

**Left click** fires that tank's weapon. **Space or right click** uses its ability, or lays an ordinary mine if it has none:

| Shape | Ability |
| --- | --- |
| Splitter | splits off two Mites that fight for you (also when you are hit). 8 s cooldown |
| Skater | dash, invulnerable; 3 charges, one back every 1.5 s |
| Mirage | two decoys that draw enemy fire for 10 s. 12 s cooldown |
| Binder | glues a wreck back together as an ally (1 s, stay close; wrecks last 15 s). It drives and shoots, without its hostile's special tricks |
| Mason | a paper block on the cursor; up to 3, 8 s each |
| Mole | burrow under shells, mines and tanks for up to 4 s; Space again surfaces |
| Twine | drops a bobbin; the wire between it and you cuts tanks for 10 s |
| Sapper, Quartermaster | up to 4 and 6 mines at once |

The other shapes are their weapon or their hull: Twin, Lobber, Mirror, Bulwark (front shield), Charger, Warden, Echo, Phantom (unseen until it fires or comes close), Rocketeer, Rattler, Janus, Hound, Tosser and Needle. The Sentry, Drifter, Mite and Fable Tank are not on the wheel. The player's copies reload faster than the hostiles, and at most 4 allies fight at once.

The Mimic has 3 pips shared by every shape. A hit removes one, one regrows every 5 s, and losing the last folds you back to the tank with 1.5 s of invulnerability and a 6 s lockout on T.

Mines arm after 1 s, blow after about 9 s, when an enemy comes close, or when any shell hits them. The blast (about 2 cells) kills any tank, including yours, removes breakable walls and chains other mines. Shells never break walls.

The custom track loops during missions only (it pauses on pause, mission cards, and the clear/game-over screens), follows the M mute, and replaces the built-in music layers; sound effects still play. It is remembered between sessions in IndexedDB when the browser allows it on `file://`; otherwise it lasts for the current session. A file the browser cannot play shows "Could not play that file" and the built-in music returns.

## Co-op Online

Two players, each on their own computer, play the Campaign missions, an Expedition or a Survival arena together against the enemy tanks.

- **Both players open the game page** (the hosted page, or `index.html`; a local file works too). Each side needs internet access for the first few seconds to find the other.
- **Host**: Co-op Online, Host game. A 6-letter room code appears (letters only, no I or O). Tell it to your partner. When "Partner connected" shows, pick the mode (Campaign, Expedition or Survival; click, or Up / Down), then what to play (Left / Right: a starting mission up to your Campaign best, one of the 10 expeditions, or one of the 4 arenas; co-op progress does not change the Campaign best) and press Start. The guest sees the choice live. After a run both players return to this lobby and the host can pick again without reconnecting.
- **Join**: Co-op Online, Join game. Type the code (or paste it) and press Enter. Messages: room code not found, timed out, connection failed.
- Esc leaves the lobby at any point and closes the connection.

Rules: the host is Player 1 (coral tank), the guest Player 2 (sky blue). Same controls as Campaign; each player has their own 5 shells and 2 mines. Friendly fire is on: your shells and mines can destroy your partner. A destroyed player waits out the rest of the mission and is back for the next one; the mission fails only when both tanks are down. Lives are shared (3 at the start, +1 every 4th mission cleared); a failed mission costs one. The host advances the mission cards and the clear, game over and victory screens. Either player can pause (P / Esc) for both; Q while paused ends the session for both. If the guest disconnects, the host keeps playing solo; if the host disconnects, the guest returns to the menu. A hidden tab pauses the game for both. Director's Cut is not available in co-op. Each side keeps its own sound settings and custom music.

**Co-op Expeditions.** Plain tanks only (no Director's Cut forms), friendly fire on. When either player drives through the exit, both move to the next room: the partner is placed on free floor beside the one who left, and a player who was down is back in the new room. Hazards, gates, sliders, barrels and the Pulper are the same on both screens; the first player to touch a pickup gets it (pickups are never shared). Lives are one shared pool (3): a player who is down spectates with a countdown and comes back beside the partner after 5 s (`RY.EX.REVIVE`, 1.5 s of invulnerability) as long as the partner is still alive; if both are down at the same time the room restarts, costing one life from the pool; when the pool is spent the expedition is lost. The end card shows time, lives and each player's kills, tanks lost and pickups.

**Co-op Survival.** Both players fight the waves of the chosen arena. Waves are 40% bigger (`RY.COOP.SV_SCALE` in `config.js`, one number, applied to the wave budget and the concurrent-enemy cap). Scraps and combo are per player and credited to whoever got the kill; the team score (wave bonuses included) is the sum. Between waves each player picks one upgrade from their own offer of three; the next wave starts when both have picked, or after a 25 s countdown (`RY.COOP.CARD_T`) shown to both, and a player who did not pick gets nothing that wave. A player who is down returns at the start of the next wave; the run ends when both are down in the same wave. Results go to a separate co-op top 5 per arena (`ry_svco_<arena>`, entries `{score, wave, date, p: [P1 score, P2 score]}`), written by each side to its own browser; the solo boards are untouched.

How it connects: the browsers talk directly (WebRTC data channels, STUN `stun.l.google.com:19302`, no relay server). To find each other with only the short code, both briefly use the free public PeerJS signalling server (`0.peerjs.com`); only the room code and WebRTC connection data are sent, and the signalling socket is closed once the direct connection is open. Some strict networks (corporate, some campus or mobile carriers, symmetric NAT) block direct connections; if "Connection failed" appears, try another network, such as a phone hotspot. The host runs the game; the guest sends its controls and draws the host's state about 100 ms behind, with its own tank predicted locally. State snapshots (30 Hz) use the unreliable channel; events, room changes, the shop and phase changes use the reliable one. Every mission, room and run carries an epoch, and snapshots from an earlier one are dropped. The protocol is version 7: a host and guest on different versions refuse each other with a message asking both to reload.

## Expeditions

Single player or co-op, ten expeditions of five rooms (26x16 each). The first three share the hazards below and end at the Pulper; expeditions 4 to 10 each add their own mechanic and boss, described in their own subsections. Pick an expedition and Tank or Director's Cut on the select screen (Left/Right, Up/Down, Enter; three cards per page, `<` `>` or Left/Right past the last card turn the page). Three lives per expedition: dying restarts the current room (enemies reset) with one life fewer, no lives ends the expedition. The best room and a cleared flag (with the best time) are stored per expedition in `ry_expeditions`.

- **Rooms continue**: borders have 2-3 cell openings and a dim strip of the next room shows through. Driving through slides the view (about 0.5 s) and you arrive just inside the matching opening; shells leave the room, enemies never do, and the way back shuts. **Sealed** rooms keep a folded-paper shutter closed until every hostile is dead. Turrets in the next room can shoot through an opening; a muzzle glint is the only warning, and the same turrets are there when you arrive.
- **Lance Gates**: a 300-tick cycle (2 s charge with an iris, motes, a warning line and a countdown ring, then a 0.8 s beam across the whole room, 1-2 cells thick, row or column emitters, each with its own phase). The beam destroys tanks (powered forms pay their normal damage cost), shells, mines, breakable walls and barrels. Only striped beam-proof blocks stop it. Beams can arrive from the next room through an opening. High-skill enemies leave a line that is about to fire; low-skill ones get caught.
- **Other hazards**: explosive barrels (they chain), ice, conveyors, sliding walls (they shove, never crush; a trapped tank makes the block wait) and four pickups lasting about 12 s each with a HUD timer: triple shot, one-hit shield, speed, extra ricochet.
- **The Pulper** (room 5 of each expedition): a machine built into the far wall. Only an open vent takes damage (a shell 1, a mine or powered hit 2, at most 2 per opening). Phase 1: vents open one at a time, mortar salvos with markers, a sweeping beam, Mite spits. At 2/3 HP: twin beams in alternation around a moving safe lane, drum suction that curves shells and drags tanks, conveyors switch on. At 1/3 HP: shrapnel rings with gaps, a faster vent cycle, dropped barrels. Touching the drum destroys a tank. Each expedition has more HP and one extra attack: Mk I (14 HP) fires five-shell salvos, Mk II (18) adds a column beam from the roof, Mk III (22) has a faster, stronger drum. The boss plays a darker arrangement of the music.
- **Expeditions**: Staple Row Freight (Loading Dock, Three Gates, Barrel Hall, The Long Sweep, The Pulper), Glue Canyon Detour (Slick Entry, Belt Line, Crusher Run, Glue Stairs, The Pulper) and Compass Spire (Glass Floor, Staggered Lines, Mill Floor, Gauntlet of Light, The Pulper).

Pause with P / Esc, Q quits to the menu. Code: `exp_mods.js` (the mod and boss registry), `rooms.js` (data), `hazards.js` (gates, barrels, floors, sliders and the Pulper as mods, pickups), `expedition.js` (rooms, transitions, lives, unseen shooters), `render_expedition.js`, `audio_expedition.js`, `expedition_ui.js`; `sim.js` / `ai.js` only call into them when `sim.exp` is set.

### Expedition 4: Inkwell Flats

A night-shift ink works in the dark (`js/exp_inkwell.js`, `exp_inkwell_render.js`, `exp_inkwell_audio.js`; tests `test/exp_inkwell.mjs`, `test/boot_exp_inkwell.mjs`). Rooms: Night Shift, Blotting Hall, Tap Room (sealed), Press Line (Lance Gates, conveyors, barrels) and The Gloam.

- **Darkness**: each player tank carries a lantern (116 px; Lumen 168). Shells glow, muzzle flashes light 58 px for 14 ticks and blasts light twice their radius for 40 ticks. Lantern posts (symbol `l`, a solid post) light up when a shell, blast or beam touches them and light 150 px for 900 ticks (540 in the boss room), with a ring that burns down. Hostiles in the dark are hidden apart from muzzle flashes and tread glints; walls and pits stay faintly visible. An enemy only fires at a player it can see: on lit ground with a clear line, within 84 px, or for 50 ticks after that player fires. Otherwise it goes to the last place it saw them (170 ticks) and then patrols slowly.
- **Ink** (symbol `n`): grounded tanks drive at 0.55 speed, and leave prints and a mark that gives their position away to both sides for 180 ticks.
- **The Gloam**, a deep-ink angler, with 6 / 6 / 8 HP across three barriers (transitions of 150 and 170 ticks). Barrier 1, the lure: a telegraphed lunge (an aim line, then a lock 26 ticks before it goes), and the lure bulb is open for 130 ticks after each lunge. Barrier 2, lights out: a shriek puts every post out and shrinks the lanterns to 54 px. It stalks in the shade and lashes tendrils (with a coil telegraph), and its eye only opens while it stands on lit ground. Barrier 3, the flood: telegraphed ink lanes (100 ticks of warning) slow tanks and speed up its tendril timing for anyone in them, ink blobs put posts out and blot lanterns, and the maw is open for 90 ticks after each attack. When it is beaten, the lights come back up post by post.
- Co-op: the guest's view is masked from the same packed state (lanterns, posts, flares, marks, the flood).

### Expedition 5: Paperclip Foundry

Wire-and-clip works with magnets (`js/exp_foundry.js`, `_render.js`, `_audio.js`). Red plates pull, blue plates push, within 124 px. Shells passing a pull plate bend toward it at full speed. A push plate slows a head-on shell and can turn it back, never faster than it was fired. Tanks are dragged or shoved by up to about 1 px a tick (enemies 72%), and driving against the force wins. Cycling plates flip every 6 s on the ring gauge (HUD and on each plate), with a flicker and a tick sound 0.9 s before the flip. Plates wired to a switch flip when a shell or a blast hits the switch. Held for 0.6 s against a hopper by a field, a tank is drawn in. Iron-filing lines show each field, and the aim line shows the predicted bend. Enemies hold shots the field would turn back on them, and drive off a hopper edge when pinned. Rooms: Clip Yard, Polarity Lane, The Coil Pit (sealed), Press Line, The Lodestone.

**The Lodestone** is a fixed magnet crane on a gantry over the crusher, with barriers of 6 / 5 / 6 and at most 2 hits per opening.
1. **Drag.** The head follows you, charges for 1.2 s, then pulls tanks toward the crusher and steers shells into itself. The coil pack overheats afterwards (2.8 s): that is the weak point.
2. **Reversal.** Shells near the head are caught in an orbit, then flung back at you as a volley aimed at a marked point. During the flip the room's plates reverse and the cab capacitor vents. Its shield stops direct shots; only a ricochet or a shell bent at least 0.35 rad by the plates gets in.
3. **Scrap storm.** It rips card blocks and clip bins out of the arena and throws them onto marked circles. The core opens while it reloads.

On defeat, the head drops and the gantry folds. Tests: `node test/exp_foundry.mjs` (rules, AI statistics, every barrier and form, a plain-tank bot clear, co-op) and `node test/boot_exp_foundry.mjs`.

### Expedition 6: Bellows Ridge

A windy paper ridge: slate-teal floors, card windbreak walls (row symbol `w`), accordion bellows in the outer walls, kite-coloured windsocks and pennants, cliff-edge pits. `js/exp_bellows.js` (rooms, the wind mod, the boss), `js/exp_bellows_render.js`, `js/exp_bellows_audio.js`; tests `test/exp_bellows.mjs`, `test/boot_exp_bellows.mjs`.

- **Wind**: each room's `bellows: { cycle, warn, gust, first, k, src: [{ side, at, n, ph }] }` names the walls that blow and their phase. A source warns for 90 ticks (bellows fill, socks lift, a sound), then gusts for about 200 ticks, blowing straight across the room from its side within its band. A gust pushes grounded tanks 0.8 px/tick (driving upwind wins), bends shells (crosswind curves, tailwind up to x1.3, headwind down to x0.55), slides mines (they drop into pits) and drifts mortar markers. Walls cast a 120 px lee (40 px fade). A tank pinned against a downwind pit edge teeters for about 40 ticks and goes over: enemies are lost, players take a hit and are set back upwind. The Lumen hovering and the flying Dragon are pushed 1.5x and ignore pits; the burrowed Wyrm and the submerged Reefjaw are not pushed. Enemies avoid downwind edges in their paths and danger checks, brace into the wind and aim off for the drift.
- **The Gale Baron** is a super tank (`RY.TANKS.galebaron`, `expBoss`), 10/7/6. Barrier 1: it runs before each gust along a lane (fast in gusts, slow in lulls), fires telegraphed broadsides and rams; a charger and a skater escort it; any hull hit counts. Barrier 2: moored at the east end behind a tethered kite that turns shells and stops beams; the kite swings with the north and south gusts, so the hull opens on the windward side and from the flanks; a lobber and a tosser escort it. Barrier 3: anchored mid-arena in a storm whose wind turns steadily; mortar salvos land on marked circles; the hull only clangs, and the bow winch takes at most two hits while it hauls the anchor to the next point. Defeat: the sail tears free and the hull capsizes.

### Expedition 7: Ticker Yard

`js/exp_ticker.js` (rules, rooms, boss), `js/exp_ticker_render.js`, `js/exp_ticker_audio.js`; tests `test/exp_ticker.mjs` and `test/boot_exp_ticker.mjs`. A clockmaker's counting yard (order 70, Hard). Clock hands turn on steel hubs (`h` cells): they block shells and beams, shove tanks and crush them against walls (the closing cells are hatched red ahead of the hand). Turntables carry tanks round, turning their heading too. A wall clock counts to the chime: on the strike every hand jumps one step (30 deg) and reversible turntables change direction; ghost hands show the jump 2 s ahead. Rooms set `ticker: { hands: [{ at, len, speed, a0 }], tables: [{ at, r, speed, rev }], chime, clock }`. Boss: The Regulator, a great clock in the east wall. Barrier 1: the numerals the minute hand passes fire, the pendulum window opens on the chime. Barrier 2: two counter-rotating hands, a cuckoo tank per chime, the escapement is open between ticks. Barrier 3: overwound, with spinning turntables, skipping hands and the pendulum swinging free over the floor.

### Expedition 8: Carbon Copy Annex

A copying office after hours: indigo carbon-paper floors, cream ruled form-paper walls. `js/exp_carbon.js` (rooms, the portal mod, the boss), `js/exp_carbon_render.js`, `js/exp_carbon_audio.js`; tests `test/exp_carbon.mjs`, `test/boot_exp_carbon.mjs`.

- **Punched holes** come in pairs, matched by ring colour and symbol (row letters `a c d e f g h`, two of each). A tank whose centre enters a hole (13 px) or a shell (9 px) comes out of the partner with the same heading and speed, offset point-reflected; shells keep their remaining ricochets. Each body has a 24-tick cooldown and must clear the exit before it can use a hole again. A tank needs free floor at the exit or it is jammed back. A hole named in `turn` (arrow mark) turns everything a quarter clockwise. A `swap` group re-pairs its holes every `per` ticks, with a countdown arc and a 90-tick colour warning. Mines, the Wyrm, a hovering or flying form, a submerged Reefjaw and the Colossus mid-jump or mid-grapple do not travel. The aim line continues out of the partner; a dotted trace shows the pair when the reticle is near a hole. Enemies bank shots and chase through holes (`aiAdjust`); sentries (speed 0) do not.
- **The Carbon Twin** is a super tank (`RY.TANKS.carbontwin`, `expBoss`), 6/6/5 hull hits. Barrier 1, *copy*: it holds the mirror point of the marked player and fires each of their shots back after 24 ticks. Barrier 2, *duplicate*: a stamped real Twin and a faint one (blots out shells, takes no damage) trade places every 360 ticks with a 50-tick warning. Barrier 3, *transposition*: sealed; an 80-tick stamp ring swaps it with a grounded player (an air or underwater form is stamped instead), re-links the holes and opens a 180-tick hit window. In co-op it re-marks a player at each barrier. It blots out as a spreading smudge.

### Expedition 9: Pop-up Gorge

Expedition `popup` (order 90): a storybook gorge of card cliffs where the terrain moves. Pop-up wall panels (row digits 5-9, u, w) stand up on a timer or from a switch tab; a tab fills for 72 ticks before a timed panel moves, a shot tab moves its panel 36 ticks later, and a panel never rises under a tank (it waits, and pushes half-covered tanks aside). Raised panels block tanks, shells and beams. Fold-out card bridges (q r t y j k n) over the gorge (g) unfold on a cycle or from a tab and fold after a visible countdown (120 ticks, 66 when shot open); a tank still on one falls. Some tabs can only be reached by a ricochet. Shooter enemies aim at tabs (a visible sight line for 48 ticks) to fold the bridge beside the player or raise a wall on them. Rooms: First Fold, Switchback Ledges, The Bindery Pit (sealed), Gorge Run. Boss: The Bookbinder, a press and sewing frame in the east wall, three barriers: the press slams the player's lane (shadow and crease first) and exposes its screw; the stitching head boxes the player in panels (tabs fold sides down) and runs needles along rows (thread lines first); the deck folds away into islands with cycling crossings and slow homing pages, and the book's heart opens when a volley is spent. Files `js/exp_popup.js`, `js/exp_popup_render.js`, `js/exp_popup_audio.js`; tests `node test/exp_popup.mjs` and `node test/boot_exp_popup.mjs`.


### Expedition 10: Tidewater Basin

Expedition `tidewater` (order 100), the last one: a tidal paper basin of wet sand-and-teal floor with a moving sheen, barnacled driftwood-card walls, tide pools (`w`, a pit) and rusted rails. Sand-planks (`c`) crack under a grounded tank (1 s, a creak), fall into the basin for 7 s and wash back (a filling outline over the last 2 s); a player on a falling plank takes a hit and is set down on the nearest firm floor, an enemy is lost, shells fly over the gaps, blasts crack planks in reach. Rail saws run along visible rails (`tide.saws` in the room data): bounce saws on a fixed out-wait-back timetable, station saws that park at each end with a countdown ring and an arrow for the way they leave next, and leave 1 s after a warning tick; a shot on a station's brass lever sends a parked saw off at once or a moving one back the way it came. The rail glows where the blade will be over the next 1.6 s, and the blade's whine gets louder as it nears. Blades hit players, destroy enemies and break shells and mines; flying, burrowed and submerged forms pass. Enemies path around cracking planks and the blades' coming path (`penalty`, `danger`, `aiAdjust`). Rooms: Low Water, Saw Lane, The Sluice (sealed), Breakwater Run; Needle, Mason, Mole, Twine, Binder and the Fable Tank among the top of the roster, some stickered. Boss: the Sailback (rules in `js/boss_sailback.js`, see its own test), three barriers of 12 (36 in Director's Cut): on the sand it clubs and spits (the mouth opens in the spit's rear-up); at the first break it roars, wades to the middle and the tide comes in (the outer ring of floor turns to sand-planks); behind the second the sweeping beam (three mouth hits stagger it) and the spit, with the rail saws running; at the second break it roars and goes under; in the deep it dives and breaches under a player on a marked circle, breaking a patch of floor where it surfaces, and clubs between dives, and it can only be hurt while up. Defeated, it breaches one last time, rolls and sinks, the tide goes out and every gap washes back. It hunts either player in co-op and both players' shells hurt it; every form hurts it through the usual strike, at most 3 per hit and 4 per second. A burrowed Wyrm cannot tunnel under its body; the breach reaches a submerged Reefjaw and a flying Dragon, the beam a flying Dragon; the club and the body miss all three. Files `js/exp_tidewater.js`, `js/exp_tidewater_render.js`, `js/exp_tidewater_audio.js` (the creature: `js/sailback_art.js`, `js/boss_sailback.js`, `js/render_sailback.js`, `js/audio_sailback.js`); tests `node test/exp_tidewater.mjs`, `node test/boot_exp_tidewater.mjs` and `node test/sailback.mjs`.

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
| Echo | indigo, halo shells that ricochet forever; only a tank or another shell stops them, and they come back for their owner too (2 live shells) |
| Phantom | pale paper ghost, invisible except for its tread marks; shows itself for a moment every 5 s and whenever it fires, and as a faint outline when you are close; still hittable while hidden |
| Rocketeer | magenta, large and slow to reload; a fast rocket with a wide hit radius, no ricochet. It bursts on any end (a wall, a tank or a shell) in a small blast (40 px) that kills a tank hugging the wall it hits; the blast never breaks walls |
| Rattler | brown, spins its barrel up for half a second, then sprays 10-14 small bullets with a spread; any shell cancels a bullet |
| Janus | black and white, two barrels: every shot also leaves out the back. It waits or repositions when the return path would cross itself (it misjudges about 1 time in 6 at level 1) |
| Hound | green, fires a homing missile with a limited turn rate; shoot it down, put cover between you, or out-turn it |
| Skater | yellow on runners, dashes sideways away from a shell that would hit it; two charges, one comes back every 4 s |
| Mirage | rose crystal, splits into two decoys that fire harmless shells; a real hit on the right one removes all of them. The clones draw a lighter shadow |
| Tosser | steel blue, lobs mines that land near your path (a marker shows the spot) and arm after 1 s; at most 3 out. Level 2: the mine bounces once, 64 px further along your path, and arms there (both spots are marked). Level 3: a fan of three bouncing mines 46 px apart, at most 6 out |
| Quartermaster | olive, shoots and lays mines at chokepoints and behind you, and keeps clear of its own |
| Fable Tank | ivory paper hull with ink treads, a gold foil stripe and a folded-page pennant; an ordinary shell (like a Drifter's), but it reads every shell in flight, ricochets included, and mine blasts about 1.7 s ahead and drives the line none of them reach, away from mines and pits. A faint dotted line marks the path it has read. Single shots almost never land; corner it and send a volley |
| Needle | wine-red sniper with a very long barrel and a scope. It holds an aim line on you for 1.5 s (1.2 s at levels 2 and 3) before one very fast, thin shell (11 px/tick); the line brightens and narrows and a tone rises. The aim eases toward a 70% lead, so it trails a moving target; breaking line of sight cancels the charge. Reloads 4 s and moves to a new vantage after every shot. Level 3: one ricochet, the line draws the bounce, and it can bank its aim off a wall onto you out of sight |
| Binder | mint, bandaged pill hull with a glue pot, unarmed. A hostile destroyed while a Binder lives leaves a wreck for 12 s; the Binder drives to it and channels a glue thread (2 s, 1.33 s at level 3) to bring it back with 1 hit point and a seam (the Survival or kill credit is not given twice). It hides behind other tanks. Killing or stunning it breaks the channel. Revives: 1 (level 1), 2 (levels 2 and 3). Bosses, Mites, Mirage decoys and Binders are never revived |
| Mason | sand, boxy hull with a brick hod and a trowel barrel; slow two-ricochet shells. Every 5 s (3.3 s at level 3) it lays a paper block in your line of fire to it or an ally, or across your lane; at most 3 stand, each crumbles after 8 s, one shell breaks one (two at level 3). Level 2 and 3 lay two-cell walls. It never places one on a tank, mine or landing spot, and never cuts any floor off from you |
| Mole | slate teardrop hull with a spiral drill. It digs down and travels as a mound (shells, mines and tanks pass over it; only a Wyrm erupting or a Reefjaw breaching under it reaches it), then cracks the floor for 0.7 s and surfaces 130-190 px behind or beside you (90-130 px at level 2, after a longer 4 s underground), fires two volleys and digs in again after 3 s. Level 3 opens with a three-shell fan |
| Twine | violet bobbin pair joined by a wire (210 px, 270 px at levels 2 and 3). They drive to either side of you and sweep the taut wire across you: it destroys a player tank it touches (one hit per 0.67 s), shimmers as it nears, and shells pass through it. A wall between them makes the wire slack and harmless. Kill one and the wire snaps: the other goes berserk (1.6x speed, reload x0.4, 2 shells). Level 3 wires also cut your shells. A burrowed Wyrm, submerged Reefjaw, flying Dragon or jumping Colossus is not touched |

Tank levels: every type can appear at level 1 (plain), level 2 (brass trim and a chevron: hardened shells that your shells cannot cancel, about 20% faster reload) and level 3 (gold trim and two chevrons: also +1 ricochet where the type ricochets, faster shells, better aim and dodging, and a type extra: Hound 2 missiles, Rattler longer burst, Skater 3 charges, Mirage 3 clones, Echo 3 live shells, Quartermaster 5 mines, Tosser bouncing fan of three). The Fable Tank's dodging is already exact prediction, so the level dodging bonus does not apply to it. Hardened shells show a steel ring.

50 missions in 8 districts; missions 6, 12, 18 and 24 are Warden fights, and so are 30 (level 1), 36 (level 2) and 43 (level 3); mission 50 is the finale with two level-3 Wardens and an elite escort. You start with 3 lives and gain one after every 4th mission cleared.

| Missions | District | Notes |
|---|---|---|
| 25-30 | Lantern Quarter | Echo, Phantom, Rocketeer, Rattler; Warden at 30 |
| 31-36 | Tape Reservoir | Janus, Hound, Skater, Mirage, Tosser; Needle at 31, Mason at 33, Mole at 35 (each alone among the newest five); level 2 Warden at 36 |
| 37-43 | Scissor Heights | Quartermaster, level 2 and 3 tanks, the Fable Tank at 40; Binder at 37, Twine at 39, then mixed (40-43); level 3 Warden at 43 |
| 44-50 | Binding Vault | level 2 and 3 mixes, Fable Tanks at 44 (level 2) and 48 (level 3), the newest five mixed from 45, Needle, Binder, Mole and Twine in the grand finale at 50 |

Survival introduces the new types after wave 12 (Echo at 13, up to Quartermaster at 22 and the Fable Tank at 24, then Needle 25, Mason 26, Mole 27, Twine 28, Binder 29) and level 2 and 3 tanks late (from waves 14 and 20); waves 1-10 are unchanged. Co-op snapshots carry level, Phantom visibility, clones, missiles, lobbed mines with their bounce, and bullets; the newest five add one block at the end (Needle charge and aim, Binder channel, Mole state, Twine links, wrecks and Mason blocks, which the guest writes into its own grid; protocol version 7).

Legend symbols for the newest five: N Needle, Y Binder, % Mason, U Mole, & Twine. Code: `enemies3.js` (rules, composed onto `enemies2.js` hooks), `render_enemies3.js`, `audio_enemies3.js`, `showcase_units3.js`; `sim.js` only checks `t.under`, `sim.e3` and `t.glued`.

## Stickers

A sticker is a modifier on a hostile, independent of its type and level, drawn as a paper sticker on the hull. One per tank; bosses, Mites, Mirage decoys and player tanks never carry one. Numbers are in `RY.STICKERS` (`js/config.js`), rules in `js/stickers.js`, drawing in `js/render_stickers.js`.

| Sticker | Rule |
|---|---|
| Armoured | the first hit knocks the plate off instead of hurting the tank |
| Bubble | a soap bubble absorbs one hit, pops, and re-forms 8 s later |
| Volatile | explodes 0.2 s after it is destroyed: 1.25 cells, hurts every tank (so they chain), never breaks walls |
| Swift | drives 30% faster |
| Rapid | reloads 30% faster |

Missions 31-50 place them in the level data with a marker after the enemy letter (`+` armoured, `~` bubble, `*` volatile, `>` swift, `=` rapid), one tank at 31 up to half the tanks at 50; missions 1-30 have none. Survival rolls them from the wave seed starting at wave 12 (6%, +3% per wave, capped at 45%); a stickered tank costs 2 more budget and pays 1.5 times the scrap. Co-op snapshots carry the sticker and its state. `RY.Stickers.give(sim, tank, id)` puts one on any tank.

## Tank Showcase

Menu row `showcase` (order 60). The list has three columns (your tank and the forms, the original hostiles, the newer hostiles) and pages if a new type does not fit. Mouse hover and click, or arrows and Enter; Esc or Back returns. On a unit page, Left/Right (or the Prev/Next arrows) step through units, Up/Down or 1/2/3 pick the level of a hostile, Enter or a click on the demo restarts it, Esc returns to the same list row.

Entries come from config: every `RY.TANKS` type except the player and the mite, and every `RY.Forms.list()` form. A type or form with no hand-written demo gets a generic one, so a new type needs no edit here. Demos are scenarios (`SC.scenario(id, def)` in `js/showcase_units.js`; forms are small input tables in `js/showcase_forms.js`) run on the real sim and AI with fade-and-restart looping and a fixed seed. Form demos drive the form only through the game's input object, using the registered HUD slots, and `WYRM_TAP` at the top of `showcase_forms.js` picks hold or tap for the Wyrm's burrow. Sounds are the normal effects on a quieter bus (mute is respected, music keeps playing); leaving resets the renderer and drops the sim, and nothing is saved.

## Tests

```
node test/smoke.mjs   # headless simulation of every mission + rule checks + Director's Cut abilities and a scripted run of all 50 missions
node test/boot.mjs    # loads index.html scripts against stubs, runs the main loop, menu pages and both modes
node test/lumen.mjs   # Lumen rules, every ability, campaign isolation, a scripted run of all 50 missions and a 90 s beam-sweep stress per mission
node test/boot_lumen.mjs  # stubbed boot flow: Director's Cut, G, every Lumen ability, collapse, F/G cross-morph, mission clear
node test/wyrm.mjs    # Wyrm rules, every ability, campaign/co-op isolation, a scripted run of all 50 missions and a 90 s respawn stress per mission
node test/boot_wyrm.mjs   # stubbed boot flow: Director's Cut, H, every Wyrm ability, loop, burrow/erupt, collapse, cross-morphs, mission clear
node test/dragon.mjs  # Dragon rules, every ability, embers, fire strips, breath cone, flight, Wing Guard, Expeditions, mode gating and a scripted run of all 24 missions
node test/boot_dragon.mjs  # stubbed boot flow: Director's Cut, J, every Dragon ability, take-off/landing, collapse, cross-morphs, mission clear
node test/mimic.mjs   # Mimic rules: the wheel, every shape's weapon and ability, pips, allies, the morph's outlines and pixels, mode isolation, random play over every mission and expedition room
node test/forms.mjs   # the form registry with a runtime fixture form (test/fixture_form.js): transforms for every pair, lockouts, input, routing, audio dispatch, HUD layout, mode gating
node test/expedition.mjs  # Expeditions rules: all 15 rooms validated with the tightest gate window per room, transitions, unseen shooters, gates, hazards, AI, every Pulper phase and variation, scripted full runs and 60 s per-room stress
node test/boot_expedition.mjs  # stubbed boot flow: Expeditions menu, room 1 to 2, death and retry, the Pulper, completion card, Director's Cut start
node test/exp_mods.mjs  # the expedition and mod registries with the reference expedition in test/fixtures: parse errors, state, every hook, a three-barrier boss against every form, select paging, a co-op round trip
node test/exp_<id>.mjs  # one per added expedition (inkwell, foundry, bellows, ticker, carbon, popup, tidewater): rooms, the mechanic, enemy AI, every boss barrier, every form, a bot run, a co-op round trip
node test/boot_exp_<id>.mjs  # stubbed boot flow for that expedition: select card, rooms, the boss, completion
node test/sailback.mjs  # the Sailback's rules in Tidewater Basin's boss room: armour, weak points, every attack and its telegraph, roars, walking, death, every form capped
node test/enemies2.mjs  # new enemy types and tank levels: every behaviour (rocket blast, Tosser bounce and fan, Fable Tank dodging, cornering, pits, cost), 50 mission validation, clearing 25-50, Survival plans, loopback co-op on new missions
node test/boot_enemies2.mjs  # stubbed boot flow: Mission Select with 50 missions, starting 25 and 50, clear, victory, How to Play pages
node test/enemies3.mjs  # Needle, Binder, Mason, Mole, Twine: every rule and level twist, form interactions, determinism, co-op snapshot, Survival waves, missions 1-29 unchanged, tick cost
node test/boot_enemies3.mjs  # stubbed boot flow: How to Play section fit, Showcase unit pages at every level, debut missions and the finale with renderer and sound
node test/stickers.mjs  # every sticker against shells, mines, blasts and each form, Bubble timing, Volatile chains, exclusions, mission and Survival placement, a co-op round trip
node test/boot_stickers.mjs  # stubbed boot flow: a stickered mission, pause, victory, the showcase sticker pages
node test/showcase.mjs  # every unit has an entry and a demo (also for a fixture type and form), 3 loops per scenario at every level with its defining behaviour asserted, identical loops
node test/boot_showcase.mjs  # stubbed boot flow: menu, Tank Showcase list, unit pages, levels, Next/Prev, every unit, Back/Esc, Campaign unaffected
node test/coop.mjs    # two-player rules + host/guest sessions over an in-memory link with latency, jitter and loss
node test/coop_modes.mjs  # co-op Expeditions and Survival: lobby, room transitions, hazard parity, shared lives, shop, boards, scripted full runs, end-card text for host and guest
node test/boot_coop_modes.mjs  # stubbed boot flow: menu, Co-op, host lobby, mode picker, an Expedition room and a Survival wave over a loopback guest
node test/coop_live.mjs   # (add --exp and/or --sv for a room transition and a wave with the upgrade pick) two headless Chromium instances, real PeerJS signalling and WebRTC (needs internet;
                          # finds Playwright's chrome-headless-shell, or pass its path as the first argument)
```

## Adding a menu entry / How to Play section

`js/menu_registry.js` loads right after `config.js`, so any feature file can register itself without touching `main.js`:

- `RY.Menu.register({ id, label, sub, order, enter, badge })` adds a main-menu row. `enter()` runs when it is chosen; `badge()` (optional) returns the right-aligned text. Rows are sorted by `order` (built-ins: Campaign 10, Director's Cut 20, Co-op 30, Tank Showcase 60, Mission Select 80, How to Play 90, Sound 100; use 40-70 for new modes). Up to 10 rows fit; the card shrinks rows automatically past 6.
- `RY.HowTo.register({ id, title, order, draw(ctx, x, y, w) })` adds a How to Play section; `draw` paints from the top `y` and returns the height used. Sections flow through two columns and extra pages (Left/Right or the arrows). Helpers: `RY.HowTo.heading/line/note`.
- `unregister(id)` exists on both. Tests should select a menu item by id (`menu().sel === id`), never by counting key presses (see `pick()` in `test/boot.mjs`).

## Adding a form

A Director's Cut form is one `RY.Forms.register(def)` call in `js/form_<id>.js`, plus its script tags in `index.html` (after `sim.js`/`render.js`/`audio.js` for the files it composes). No edit to `sim.js`, `render.js`, `audio.js`, `main.js`, `input.js`, `expedition_ui.js` or the HUD code is needed; `test/fixture_form.js` is a complete minimal example.

- `id` (lowercase letters and digits; not `tank`, nor starting with `exp` or `sv`), `name`, `key` (a `KeyboardEvent.code`; pressing it transforms, pressing it again folds back, pressing another form's key morphs across), `order` (selector and How to Play order), `color` (accent in the selector), `lockMax` (lockout length in ticks, for the selector ring).
- `sim`: `init(sim, p)` sets the form's player fields; `enter(sim, p, from)` / `exit(sim, p, to)` run on a switch (`from`/`to` is a form id or `'tank'`); `tick(sim, p, inp)` runs every real tick; `update(sim, p, inp)` runs the player's tick while `owns(p)` is true. Optional: `canLeave`, `canEnter`, `busy` (mid-transform), `untouchable`, `hit(sim, p, src)` (return true to absorb a hit), `blastHit`, `shellHit`, `lock(p)` (ticks left), `room(sim)` / `expPost(sim, p)` for Expeditions. Announce arrival with an event whose type starts with the id (`<id>Xf`, `<id>Deny` for a lockout).
- Input arrives as one standard set in `inp`: `mx my ax ay fire primary secondary space spaceHeld shift mine formKey` (built by `RY.Input.playerInput()`), so a form never reads keys itself. The Mimic adds one held key, `inp.wheel` (Tab), by wrapping that function in `form_mimic.js`.
- `render`: `owns`, `drawPlayer`, `drawLeaving(ctx, p, k)`, `drawFloor`, `drawAbove`, `drawScreen`, `reticle`, `consume(e)`, `update(sim)`, `reset`, `gauges(ctx, p)` for top-bar gauges, `tabIcon(ctx, color)`, `icon(ctx, name, color)` for slot icons, `howtoArt(ctx)`.
- `audio`: `music { step(dest, chord, i, t), tail, tc }` (a layer mixed in while the form is active), `sfx(name, o)` (names that start with the id are routed here), `loops(sim, p, on)` (called every frame while active, once with `on = false` afterwards), `persist(sim, p)`, `hitStop { eventType: ticks }`.
- `hud.slots(p)` returns the ability slots (`key, name, icon, on, cd 0..1, active?, cost?`); the selector draws the tabs and the slot row for any number of forms. `howto { title, lines: [[key, text]] }` becomes a How to Play section (an empty key makes a note line).
- Everything is optional apart from `id` and `key`. Forms only exist in Director's Cut (also inside Expeditions started in it); Campaign, Survival and co-op never call them.

## Adding an expedition

An expedition is new files only: its data and rules in `js/exp_<id>.js`, its drawing in `js/exp_<id>_render.js`, its sound in `js/exp_<id>_audio.js`, a rules test `test/exp_<id>.mjs` and a stubbed boot test `test/boot_exp_<id>.mjs`. Add the three script tags to `index.html` in that order, after `showcase_ui.js` and before `main.js`, and add the file to the loader lists of tests that load scripts by name. Nothing in `sim.js`, `expedition.js`, the forms, the UI or co-op needs editing. The worked example is the test-only reference expedition in `test/fixtures/exp_ref.js`, `exp_ref_render.js` and `exp_ref_audio.js` (pop-up walls, a fan, tar, a darkness mask and a three-barrier boss), driven through every hook by `test/exp_mods.mjs`.

### The expedition

`RY.Rooms.add(def)` registers it; `RY.Rooms.EXPEDITIONS` stays sorted by `order` (built-ins 10, 20, 30; use 40 and up), then id. Progress (`ry_expeditions`), the menu badge, the select screen (three cards per page, `<` `>` and Left/Right across pages, a `k / N` indicator) and the co-op picker work for any count.

- `id` (lowercase letters and digits), `name`, `blurb` (one card line), `order`, `palette { floor floor2 line wall wallTop wallSide brk brkTop brkSide }`, `variant` (the Pulper's Mk when the boss is `true`), `mods: ['<id>']` (the mods it runs, besides the `always` ones), `tags` (extra card tags), `rooms`.
- Rules checked by `add`: unique id, numeric order, the last room is a boss room, room 1 has a `P`, every other room has an `exit`. Row errors are reported by `RY.Expedition.parseRoom(def, i).errors` (test them: they should be empty).
- Any number of rooms (the HUD, cards, banners and end cards size their chains to it); a boss room last.

A room: `{ name, rows, exit, sealed, arrive, gates, sliders, boss, <mod field> }`.

- The grid is 26 x 16 cells of 40 px, border included. `rows` holds the 14 interior rows of 24 characters each (spaces are ignored; three groups of 8 read best); `build()` adds the border.
- `exit: { side: 'L'|'R'|'T'|'B', at, n }` opens `n` border cells starting at grid row/column `at` (border counted). The next room's entrance is the opposite side at the same cells; it shuts behind the player. `sealed: true` keeps the exit shut until every hostile is dead. `arrive: k` places the player at cell `k` along the entrance instead of the opening's middle.
- Taken characters: `.` floor, `#` wall, `=` beam-proof wall, `b` breakable, `o` pit, `i` ice, `> < v ^` conveyors, `x` barrel, `1 2 3 4` pickups (triple, shield, speed, ricochet), `P` player start (room 1), `s` an unseen sentry (shoots through the opening from the next room), and every enemy letter: `S` sentry, `D` drifter, `T` twin, `K` sapper, `L` lobber, `M` mirror, `B` bulwark, `C` charger, `X` splitter, `W` warden, `E` echo, `F` phantom, `R` rocketeer, `G` rattler, `J` janus, `H` hound, `Z` skater, `I` mirage, `V` tosser, `Q` quartermaster. Anything else must be claimed by a mod's `symbols`.
- `gates: [{ w: 'L'|'R'|'T'|'B', at, th, ph }]` Lance Gates (emitter wall, first row/column, thickness, phase in a 300-tick cycle); `sliders: [{ cx, cy, ax: 'x'|'y', len, per, ph }]` sliding walls.
- `boss: true` is the Pulper; `boss: { mod: '<id>', ...config }` is a mod's boss (the config reaches `boss.parse/init/phases`).
- Difficulty is expressed through the rows (which enemies and how many, cover, sealed rooms), the gates (count, thickness, phase spacing), hazard density and the boss config (barrier hit points, transition length, attack rates). Enemies spawn at level 1 with a short grace.

### The mod

`RY.ExpMods.register(mod)` in `js/exp_<id>.js`. The mod's state lives in `sim.exp[mod.key]` (per room, `key` defaults to the id) and `sim.exp.run[id]` (per run). Hooks are compiled per expedition, so an expedition that does not list a mod pays nothing for it. Every hook is optional and gets `(sim, st, ...)` where `st` is the room state.

| field / hook | when | returns |
|---|---|---|
| `id`, `label` (card tag), `howto: [key, text]` (How to Play line), `always` (runs in every expedition; its tag shows when a room fills its field, or when `uses(def)` says so), `key`, `field` (room field, default the id) | | |
| `symbols: { ch: 'floor'\|'wall'\|'break'\|'pit' }` | row parsing; the tile under the symbol | |
| `parse(room, cells, err, pr)` | once per room (cached); `cells = [{ cx, cy, ch }]` in grid coordinates; `err(msg)` reports `<id>: msg` | the room config |
| `room(sim, cfg, how)` | every room load: `how` is `'start'`, `'enter'` or `'restart'` | the room state |
| `run(sim)` | run start; kept across rooms, restored to its room-entry value on a restart (keep it JSON) | the run state |
| `idle(sim, st)` | room load and every tick | true when nothing of the mod is solid now (skips `solid` checks) |
| `pre(sim, st)` | every tick, after the clock, before anything moves (not during a room slide) | |
| `onShell(sim, st, s)` | every live shell, in `pre`: forces on shells (change `s.vx`, `s.vy`) | |
| `post(sim, st)` | after tanks, shells, gates and pickups moved | |
| `onTank(sim, st, t, cx, cy)` | every grounded tank (not hovering, flying, burrowed, submerged or mid-jump), in `post`: floor effects and forces (`RY.ExpMods.push(sim, t, dx, dy)`) | |
| `shellStep(sim, st, s)` | every shell sub-step, after barrels and the boss | true if it took the shell |
| `solid(sim, st, x, y)` | pixel solidity: shells, beams, rays, line of fire | bool |
| `block(sim, st, cx, cy)` | cell blocks tanks and AI paths | bool |
| `overlap(sim, st, x, y, r)` | co-op placement of the second tank | bool |
| `collide(sim, st, t)` | after a tank was pushed out of walls | |
| `eject(sim, st, body)` | a body landed, surfaced or appeared: push it out | |
| `under(sim, st, cx, cy)` | cells the burrowed Wyrm and submerged Reefjaw can neither pass nor break | bool |
| `speed(sim, st, t)` | drive speed multiplier (all multiply) | number |
| `traction(sim, st, t)` | grip; first non-null wins, default 0.3, ice 0.045 | number or null |
| `blast(sim, st, x, y, radius, o)` | every explosion and ability blast (`o.walls` for wall-breaking ones) | |
| `killed(sim, st, t)` | any tank destroyed | |
| `beamStop(sim, st, x0, y0, x1, y1)` | Lumen and Reefjaw beams | fraction 0..1 where the beam stops, or null |
| `reach(sim, st, x, y, r, layer, ahead)` | what hurts a flying (`'air'`, the Dragon) or submerged (`'under'`, the Reefjaw) body, `ahead` ticks from now | a shot key (one hit per key) or null |
| `penalty(sim, st, pen)` | AI path costs: add to `pen[cy * 26 + cx]` | |
| `danger(sim, st, x, y, rad, soon)` | hurts now or within `soon` ticks (skilled enemies leave, the escape search avoids it) | bool |
| `aiAdjust(sim, st, t, cmd)` | last word on an enemy's command (`mx my speed fire aim`) | |
| `pack(sim, st)` | co-op host, every snapshot (30 Hz): keep it a short array of rounded numbers | array |
| `unpack(sim, st, a, b, k, span, n)` | co-op guest mirror: snapshots `a`, `b`, `k` 0..1 between them, `n` the nearer one | |
| `apply(sim, st, e)` | co-op guest: each host event with the mod's prefix (grid changes, one-off state) | |

Helpers on `RY.ExpMods`: `grounded(t)`, `push(sim, t, dx, dy)`, `hurt(sim, t, { cause, shot, dmg })` (players lose one hit, once per `shot` key; enemies are destroyed or lose `dmg`), `bossTank(sim, b, type, x, y)`, `segDist`, `ptDist(pt, x, y)`.

Events are `sim.events.push({ type, ... })` with a type starting with `exp` + the capitalised id (`expRef...` for `ref`); registration refuses a prefix that collides with a built-in or another mod. They reach the mod's `consume` and `sfx` and travel to the co-op guest.

**Render half** (`RY.ExpMods.render(id, {...})`): `consume(e, sim)`, `update(sim, st)` every frame, `drawFloor(ctx, sim, st)` over the floor, `drawWalls` with the walls, `drawAbove` over tanks, `drawMask` last in the world (darkness, fog), `drawHud(ctx, sim, st)` in screen space over the HUD strip and under banners (a HUD element), `reset()`; for its boss `drawBoss(ctx, sim, b)`, `drawBossAbove`, `drawBossHud`, `bossUpdate(sim, b)`. World layers draw in world pixels; `RY.RenderExp.fx` has `dots smokes bloom shock embers chunks flash scorch shake`.

**Audio half** (`RY.ExpMods.audio(id, {...})`): `sfx(name, o)` for its events, `loops(sim, st, on)` every frame (and once with `(null, null, false)` when the expedition leaves the screen), `music.step(dest, chord, i, bar, t, mode)` a layer on its own gain under the music; for its boss `bossLoops(sim, b, on)`, `bossStep(dest, chord, i, bar, t)` (replaces the Pulper's arrangement while the boss fights) and `sfx` also receives `expBossBreak` / `expBossPhase`. Use `RY.Audio.kit` (`tone noise mtof throttle now sfxBus`).

### The boss

A mod's `boss: {...}` object. The framework creates it on room load (`init`), sets `b.mod`, keeps it `'dormant'` for `wake` ticks (default 40), then sets `'wake'` and emits `expBossWake` at `at`; the boss's `step` moves it to `'fight'` and finally to `'dead'` (via `die`), which wins the run. Every damage source (shells, mines, barrels, the six forms' attacks) reaches it through `RY.Expedition.strike`, so there is no form-specific boss code.

- Shown as: `title(cfg)` → `{ name, sub }` (cards, end cards, co-op), `label(b)` (bar text, default the name), `bar: { x0, x1 }` (span of the boss bar), `marks` (ticks on a single bar). The bar appears from `'wake'` (fading in over `b.wakeT` 0..40 if set) and shows `b.hp / b.max`.
- `phases` (array or `(cfg) => array`) of barriers `{ hp, trans }`. The framework sets `b.bars`, `b.phase` (from 1), `b.hp`, `b.max`. Damage only lowers the current barrier, without carrying over. When it reaches 0 and it is not the last: `b.trans = trans` ticks (default `EX.BOSS_TRANS` 90) during which every strike is ignored and weak points are hidden, `expBossBreak { phase, n, x, y }` is emitted and `phaseEnd(sim, b, phase)` runs (react, return to a reset point, reshape the arena, call in tanks: `RY.Sim.addTank`). When the beat ends: `b.phase++`, a full `b.hp`, `expBossPhase { phase, n }`, `phaseStart(sim, b, phase)`. The last barrier calls `die`. The HUD draws one segment per barrier. `step` keeps running during the beat (`b.trans > 0`) so it can animate.
- Weak points: `points(sim, b)` → `[{ id, x, y, r, open }]`, or capsules `{ x0, y0, x1, y1, r }`, or `{ rect: { x0, y0, x1, y1 } }`; computed every call, so they move with the body. Only `open` ones take damage. `damage(kind, n)` → hit points for `'shell' 'blast' 'beam' 'cone' 'power' 'stun' 'tank'` (default 1, stun 0). `hurt(sim, b, pt, dmg, kind)` (default `RY.Expedition.hurtBoss`, which keeps the barrier rules), `rate` ticks between hits of continuous attacks (default 20), `shellHit(sim, b, s, x, y, wall)` for shells on its body (true to take the shell).
- Kinds of body: (a) a fixed installation: wall cells in the rows plus `body(sim, b, cx, cy)` for burrowed or submerged forms; (b) a moving body with `b.x`, `b.y`: `solid(sim, b, x, y)`, `block(sim, b, cx, cy)`, `collide(sim, b, t)` (push tanks out) and contact damage in `step` (`RY.ExpMods.hurt`), or a sim tank via `RY.ExpMods.bossTank(sim, b, type, x, y)`: every hit on that tank from any source becomes `damage('tank', lost)`, the tank never dies and leaves with the boss (put the type in `RY.TANKS`; drive it with the AI or freeze it and move it in `step`); (c) away from the surface (dive, burrow, flight): set `b.away = true` and it cannot be hit or targeted. Event positions use `b.x`, `b.y` when set. A boss tank's type in `RY.TANKS` must set `expBoss: true`: it keeps the type out of the Tank Showcase and off the Warden's hit pips (the boss bar shows its barriers).
- The player's seekers: Starfall darts home on `targets(sim, b)` (default the open weak points; a dart follows a moving one by `id`). The Wyrm Sinkhole strikes points in reach (`'power'`, continuous) and calls `affect(sim, b, 'pull', { x, y, r })` every tick; the Reefjaw Bellow strikes `'stun'` and calls `affect(sim, b, 'stun', { x, y, r })` once; the Colossus grapple anchors on an open weak point, strikes `'power'` and calls `affect(sim, b, 'grapple', { x, y })`. By default `affect` does nothing. A boss tank gets what any hostile tank gets: darts, the pull (a swallow is a 99 hit: cap it in `damage`), the bellow stun, the grapple reel and Time Fold. Time Fold sets `sim.foldK` below 1; a mod boss scales its own `step` by it if it should slow. Enemy homing shells (the Hound) seek players only.
- Also: `wake`, `at: { x, y }`, `parse(cfg, err)`, `reach(sim, b, x, y, r, layer, ahead)` (shots that hit flying or submerged forms), `penalty`, `danger`, `loops(sim, b)` → `{ charge, beam, suck }` for the built-in loops, `pack(b)` / `unpack(b, a)` for co-op (the framework adds phase and transition itself), `apply(sim, b, e)` on the guest for `expBoss*` and the mod's own events.
- A boss whose rules live in another module (such as the Sailback, `js/boss_sailback.js`) needs only a thin adapter in `js/exp_<id>.js`: `init` builds that module's state for the room, `step` calls its tick and copies hit points and position onto `b` (`b.x`, `b.y`, `b.away`, `b.state`), `points` or `bossTank` map its targets, `phases` / `phaseEnd` / `phaseStart` map its stages (or one barrier if it keeps its own), `pack` / `unpack` wrap its snapshot functions, and the render and audio halves call its drawing and sound from `drawBoss` / `bossStep`. Its own module stays loaded before `exp_<id>.js`.

### Co-op and AI

Co-op works without extra code when the mod `pack`s what the guest must draw, `unpack`s it, and changes the grid only through an event the guest `apply`s. The host runs every hook; the guest mirror only unpacks and draws. The protocol version is 4. Enemies use `penalty`, `danger` and `aiAdjust`; pathing is on the grid only (an expedition cannot add path edges, such as between portals).

### Checklist

1. `js/exp_<id>.js`: `RY.ExpMods.register` (symbols, room field, hooks, boss) and `RY.Rooms.add` with a unique `order`.
2. `js/exp_<id>_render.js` and `js/exp_<id>_audio.js`.
3. Three script tags before `main.js`; the files in the name-based test loaders that need them.
4. `parseRoom(def, i).errors` empty for every room; a route from each entrance to its exit; pickups and the player start on floor.
5. `test/exp_<id>.mjs`: the rules, every hook it uses, restart and room-change state, each form against its boss, the win, a co-op round trip (copy `test/exp_mods.mjs`).
6. `test/boot_exp_<id>.mjs`: menu, select page, room 1 to 2, a death, the boss, the end card (copy `test/boot_expedition.mjs`).
7. Screenshots with the harness; no red error line.
8. A boss tank type added to `RY.TANKS` sets `expBoss: true` (kept out of the Tank Showcase and off the hit pips).

### Screenshot harness

`/tmp/ry-wt/harness-exp.html` (generated from `index.html` by `/tmp/ry-wt/tools/gen-harness-exp.mjs`; `main.js` is loaded last with `document.write`). Hash parameters: `scene=select|exp|lobby|howto`; `page=k` (select page), `key=ArrowRight&keyAt=n` (press a key n frames before the shot); `dummies=N` (N copies of expedition 1, for paging); `ref=1` (load the reference expedition); `e=i&r=j` (expedition and room index); `form=tank|colossus|lumen|wyrm|behemoth|dragon`; `freeze=1|0` (enemies); `px=&py=` (player); `ticks=N` (frames after setup); `boss=open` (boss room, fighting, weak point open); `js=<code>` run with `(sim, p, RY)`; `sel=i` (co-op lobby pick). Chrome: `chrome-headless-shell --headless --no-sandbox --hide-scrollbars --window-size=1040,688 --virtual-time-budget=20000 --screenshot=<png> "file:///tmp/ry-wt/harness-exp.html#scene=exp&e=0&r=1"`.

### The seven planned mechanics on these hooks

- Darkness and lanterns: `drawMask` for the dark, a room field for lantern cells, run state for a carried lantern, `s` sentries for shots from the dark; enemy sight ignores darkness, so `aiAdjust` must hold their fire.
- Magnets: `onShell` bends shells, `onTank` pulls tanks with `push`, `danger`/`penalty` near the poles, `pack` the polarity.
- Wind: `onShell` and `onTank` forces (the fan in the reference mod), `speed` against the wind, `drawAbove` streaks, a `music` layer.
- Clock hands and turntables: a moving wall is `solid` + `block` + `overlap` + `collide`/`eject` + `under` + `beamStop` + `danger` (as the pop-up walls); a turntable is `onTank` moving tanks along the circle and turning `t.hull`; `pack` the angle.
- Portals: `onShell` and `onTank` move bodies (then `RY.Sim.resolveWalls`), `apply` nothing (positions sync); AI cannot path through them (only `aiAdjust`).
- Pop-up walls: the reference mod.
- Crumbling floor and saws: `onTank` counts time on a cell and turns it into a pit through an event the guest `apply`s; saws move in `pre`, hurt in `post` with `hurt`, `reach` for flying forms if they should, `danger`/`penalty`, `pack` their positions.
