(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const COLS = RY.CFG.COLS, ROWS = RY.CFG.ROWS;
  const OPP = { L: 'R', R: 'L', T: 'B', B: 'T' };

  // Interior rows are 24 cells as three groups of 8 (spaces ignored); the border is added by build().
  // . floor  # wall  = beam-proof wall  b breakable  o pit  i ice  > < v ^ conveyor  x barrel
  // 1 triple shot  2 shield  3 speed  4 extra ricochet  P player (room 1)  S D T K L M B C X enemies  s sentry that shoots from the dark
  // gates: w = emitter wall (L R T B), at = first row/column, th = thickness in cells, ph = phase in ticks (cycle 300)
  // exit: side/at/n = opening in the border; the next room's entrance is derived from it
  // further symbols and room fields come from expedition mods (exp_mods.js); new expeditions call RY.Rooms.add from js/exp_<id>.js
  const BUILT_IN = [
    {
      id: 'freight', name: 'Staple Row Freight', blurb: 'Loading docks, barrels and the first Lance Gates.', variant: 0, order: 10,
      palette: { floor: '#26344f', floor2: '#2b3a58', line: 'rgba(190,208,240,0.075)', wall: '#d9c9a0', wallTop: '#f3e8c9', wallSide: '#b9a77a', brk: '#e2674f', brkTop: '#f08a6c', brkSide: '#a8412e' },
      rooms: [
        { name: 'Loading Dock', exit: { side: 'R', at: 6, n: 3 }, rows: [
          '........ ........ ........',
          '.##..... ........ .....##.',
          '.#...... ...x.... ......#.',
          '........ ..xxx... ........',
          '........ ...x.... ........',
          '........ ........ ......S.',
          'P....... ........ ........',
          '........ ........ ........',
          '........ ...2.... ....D...',
          '........ ........ ........',
          '.#...... ........ ......#.',
          '.##..... ...x.... .....##.',
          '........ ........ ........',
          '........ ........ ........'] },
        { name: 'Three Gates', exit: { side: 'R', at: 6, n: 3 }, gates: [{ w: 'T', at: 6, ph: 0 }, { w: 'T', at: 12, ph: 100 }, { w: 'T', at: 18, ph: 200 }], rows: [
          '######## ######## ########',
          '######## ######## ########',
          '........ ........ ........',
          '..##.... .D...... ....##..',
          '........ ........ ........',
          '........ ........ ........',
          '........ ........ ...T....',
          '........ ........ ........',
          '........ ........ ........',
          '..##.... ........ ....##..',
          '..2..... ........ ........',
          '######.# ######.# ########',
          '######## ######## ########',
          '######## ######## ########'] },
        { name: 'Barrel Hall', sealed: true, exit: { side: 'R', at: 7, n: 2 }, rows: [
          '........ ........ ........',
          '........ ........ ........',
          '.bb..... ........ ....bb..',
          '.b...... ....x... .....b..',
          '........ ...xxx.. ........',
          '........ ....x... ........',
          '....s... ........ ........',
          '........ .x...... ........',
          '........ xxx..... ......x.',
          '...K.... .x.....x ..T..xxx',
          '.bb..... ........ ....bb..',
          '.b...... ....S... .....b..',
          '.3...... ........ ........',
          '........ ........ ........'] },
        { name: 'The Long Sweep', exit: { side: 'R', at: 6, n: 3 }, gates: [{ w: 'L', at: 2, th: 2, ph: 0 }], rows: [
          '######## ######## ########',
          '........ ........ ........',
          '........ ........ ........',
          '#..##### #.###### .####..#',
          '#..##### ######## #####..#',
          '........ #....... ........',
          '........ #....... ........',
          '........ #....... ...T....',
          '..1..... #....... ........',
          '........ #..##... ..xx....',
          '........ #..##... ........',
          '..##.D.. #....... ....K...',
          '..##.... #....... ........',
          '........ #....... ........'] },
        { name: 'The Pulper', boss: true, rows: [
          '........ ........ ...#####',
          '.2...... ..vv.... ...#####',
          '..##.... ..vv.... ...#####',
          '........ ..vv.... ...#####',
          '........ ..vv.... ...#####',
          '........ ........ ...#####',
          '........ ........ ...#####',
          '........ ........ ...#####',
          '........ ..^^.... ...#####',
          '........ ..^^.... ...#####',
          '..##.... ..^^.... ...#####',
          '........ ..^^.... ...#####',
          '.1...... ........ ...#####',
          '........ ........ ...#####'] }
      ]
    },
    {
      id: 'detour', name: 'Glue Canyon Detour', blurb: 'Slick ice, belts, crushing blocks and beams out of the dark.', variant: 1, order: 20,
      palette: { floor: '#3a3150', floor2: '#413757', line: 'rgba(220,200,245,0.075)', wall: '#dcc8a6', wallTop: '#f5e6cb', wallSide: '#b9a07a', brk: '#e56a55', brkTop: '#f48d78', brkSide: '#a7402f' },
      rooms: [
        { name: 'Slick Entry', exit: { side: 'R', at: 6, n: 3 }, rows: [
          '........ ........ ........',
          '.iiiiiii iiiiiiii iiiiiii.',
          '.iiiiiii iiiiiiii iiiiiSi.',
          '.iii##ii iiiiiiii ii##iii.',
          '.iiiiiii iiiiiiii iiiiiii.',
          '.iiiiiii iiiiiiii iiiiiii.',
          'Piiiiiii iiiiiiii iiiiiii.',
          '.iiiiiii iiiiiiii iiiiiii.',
          '.iiiiiii iiii2iii iiiiiii.',
          '.iii##ii iiiiiiii ii##iii.',
          '.iiiiiii iiiiiiii iiiiiii.',
          '.iiiiiii iiiiiiii iiiiiDi.',
          '.iiiiiii iiiiMiii iiiiiii.',
          '........ ........ ........'] },
        { name: 'Belt Line', exit: { side: 'B', at: 10, n: 3 }, gates: [{ w: 'L', at: 11, th: 2, ph: 60 }], rows: [
          '........ ........ ........',
          '........ ........ ........',
          '..##.... ........ ....##..',
          '........ ........ ........',
          '........ ........ ....D...',
          '..>>>>>> >>>>>>>> >>>>>>..',
          '..>>>>>> >>>>>>>> >>>>>>..',
          '..>>>>>> >>>>>>>> >>>>>>..',
          '........ ........ ........',
          '..oo.... ........ ....oo..',
          '........ ........ ........',
          '........ ........ ........',
          '.3...... ...K.... ........',
          '........ ........ ........'] },
        { name: 'Crusher Run', sealed: true, arrive: 0, exit: { side: 'R', at: 3, n: 3 }, sliders: [{ cx: 6, cy: 8, ax: 'x', len: 2, per: 360, ph: 0 }, { cx: 17, cy: 8, ax: 'x', len: 2, per: 360, ph: 180 }, { cx: 10, cy: 11, ax: 'y', len: 3, per: 300, ph: 100 }], rows: [
          '........ ........ ........',
          '........ ........ ........',
          '........ ........ ........',
          '..b..... ........ .....b..',
          '........ ........ .......#',
          '........ ........ ........',
          '........ ........ ........',
          '#####... ######## ...#####',
          '........ ........ ........',
          '...K.... ........ ....T...',
          '.#...... ...xx... ......#.',
          '.#...... ........ ......#.',
          '..2..... ....S... ........',
          '........ ........ ........'] },
        { name: 'Glue Stairs', arrive: 5, exit: { side: 'R', at: 6, n: 3 }, gates: [{ w: 'R', at: 3, th: 3, ph: 40 }, { w: 'T', at: 14, ph: 160 }, { w: 'B', at: 20, ph: 260 }], rows: [
          '........ ........ ........',
          '........ ........ ........',
          '........ ........ ........',
          '........ ........ ........',
          '..=..... ....##.. ........',
          '........ ........ ........',
          '........ ..#..... ...T....',
          '..##.... ..#..... ........',
          '........ ........ ..##....',
          '........ ......C. ..##....',
          '....K... ........ ........',
          '........ ..bb.... ........',
          '..4..... ..bb.... ........',
          '........ ........ ........'] },
        { name: 'The Pulper', boss: true, rows: [
          '........ ........ ...#####',
          '.2...... ..vv.... ...#####',
          '..##.... ..vv.... ...#####',
          '........ ..vv.... ...#####',
          '........ ..vv.... ...#####',
          '........ ........ ...#####',
          '........ ...##... ...#####',
          '........ ...##... ...#####',
          '........ ..^^.... ...#####',
          '........ ..^^.... ...#####',
          '..##.... ..^^.... ...#####',
          '........ ..^^.... ...#####',
          '.1...... ........ ...#####',
          '........ ........ ...#####'] }
      ]
    },
    {
      id: 'spire', name: 'Compass Spire', blurb: 'Glass floors, staggered lines and the loudest Pulper yet.', variant: 2, order: 30,
      palette: { floor: '#16363f', floor2: '#1b3f49', line: 'rgba(170,240,235,0.08)', wall: '#cfd8d2', wallTop: '#eef4ee', wallSide: '#a2afa8', brk: '#e2674f', brkTop: '#f08a6c', brkSide: '#a8412e' },
      rooms: [
        { name: 'Glass Floor', exit: { side: 'R', at: 6, n: 3 }, rows: [
          '........ ........ ........',
          '.iiiiiii iiiiiiii iiiiiii.',
          '.iiiiiii iii##iii iiiiiii.',
          '.iiiiiii iiiiiiii iiiBiii.',
          '.>>>>>>> >>>>>>>> >>>>>>>.',
          '.iiiiiii iiiiiiii iiiiiii.',
          'Piiiiiii iiiiiiii iiiiiii.',
          '.iiiiiii iiiiiiii iiiiiii.',
          '.<<<<<<< <<<<<<<< <<<<<<<.',
          '.iiiiiii iiiiiiii iiiiiii.',
          '.iiiiiii iiiMiiii iiiiiii.',
          '.iiiiiii iii##iii iiiiiiS.',
          '.iii3iii iiiiiiii iiiiiii.',
          '........ ........ ........'] },
        { name: 'Staggered Lines', exit: { side: 'B', at: 10, n: 3 }, gates: [{ w: 'T', at: 5, th: 2, ph: 0 }, { w: 'R', at: 3, ph: 75 }, { w: 'T', at: 14, th: 2, ph: 150 }, { w: 'L', at: 11, th: 2, ph: 225 }], rows: [
          '........ ........ ........',
          '........ ........ ........',
          '........ ...##... ........',
          '........ ........ ........',
          '........ ........ ....bb..',
          '........ ........ ........',
          '........ ..M..... ........',
          '........ ........ ........',
          '..bb.... ........ ........',
          '.....=.. ........ ..=.....',
          '........ ........ ........',
          '........ ...C.... ........',
          '..3..... ........ ....T...',
          '........ ........ ........'] },
        { name: 'Mill Floor', sealed: true, arrive: 0, exit: { side: 'R', at: 3, n: 3 }, sliders: [{ cx: 6, cy: 8, ax: 'x', len: 2, per: 330, ph: 0 }, { cx: 17, cy: 8, ax: 'x', len: 2, per: 330, ph: 165 }, { cx: 11, cy: 10, ax: 'y', len: 3, per: 270, ph: 60 }], rows: [
          '........ ........ ........',
          '........ ........ ........',
          '........ ........ ........',
          '..b..... .s...... .....b..',
          '........ ........ .......#',
          '........ ........ ........',
          '........ ........ ........',
          '#####... ######## ...#####',
          '........ ........ ........',
          '...B.... ........ ....L...',
          '.#>>>>>> ..xx.... <<<<<#..',
          '.#...... ........ ......#.',
          '..2..... ....K... ........',
          '........ ........ ........'] },
        { name: 'Gauntlet of Light', arrive: 5, exit: { side: 'R', at: 6, n: 3 }, gates: [{ w: 'R', at: 3, th: 3, ph: 40 }, { w: 'L', at: 11, th: 2, ph: 140 }, { w: 'T', at: 12, th: 2, ph: 220 }, { w: 'B', at: 20, ph: 260 }], rows: [
          '........ ........ ........',
          '........ ........ ........',
          '........ ........ ........',
          '........ ........ ........',
          '..=..... ...##... ........',
          '........ ........ ........',
          '........ ..L..... ...C....',
          '..##.... ........ ........',
          '........ ...xx... ..##....',
          '........ ........ ..##....',
          '.4...... ........ ........',
          '........ ..bb.... ....B...',
          '........ ..bb.... ........',
          '........ ........ ........'] },
        { name: 'The Pulper', boss: true, rows: [
          '........ ........ ...#####',
          '.2...... ..vv.... ...#####',
          '..##.... ..vv.... ...#####',
          '........ ..vv.... ...#####',
          '........ ........ ...#####',
          '........ ...##... ...#####',
          '........ ........ ...#####',
          '........ ........ ...#####',
          '........ ...##... ...#####',
          '........ ........ ...#####',
          '..##.... ..^^.... ...#####',
          '........ ..^^.... ...#####',
          '.1...... ..^^.... ...#####',
          '........ ..^^.... ...#####'] }
      ]
    }
  ];

  function build(def) {
    def.rooms.forEach((rm, i) => {
      const grid = [];
      grid.push('#'.repeat(COLS));
      for (const r of rm.rows) grid.push('#' + r.replace(/ /g, '') + '#');
      grid.push('#'.repeat(COLS));
      const open = (side, at, n) => {
        for (let k = 0; k < n; k++) {
          const cx = side === 'R' ? COLS - 1 : side === 'L' ? 0 : at + k, cy = side === 'B' ? ROWS - 1 : side === 'T' ? 0 : at + k;
          if (grid[cy]) grid[cy] = grid[cy].slice(0, cx) + '.' + grid[cy].slice(cx + 1);
        }
      };
      if (rm.exit) open(rm.exit.side, rm.exit.at, rm.exit.n);
      const prev = def.rooms[i - 1];
      if (prev && prev.exit) open(OPP[prev.exit.side], prev.exit.at, prev.exit.n);
      rm.rows = grid;
      rm.gates = (rm.gates || []).map((g) => Object.assign({ th: 1, ph: 0 }, g));
      rm.sliders = rm.sliders || [];
    });
  }

  // the list is kept sorted by `order` (then id), whatever order the files load in
  const EXPEDITIONS = [];
  function add(def) {
    const bad = (m) => { throw new Error(`expedition "${def && def.id}": ${m}`); };
    if (!def || !/^[a-z][a-z0-9]*$/.test(def.id || '')) bad('id must be lowercase letters and digits');
    if (EXPEDITIONS.some((d) => d.id === def.id)) bad('already registered');
    if (typeof def.order !== 'number') bad('needs a numeric order');
    if (!def.name || !def.palette || !Array.isArray(def.rooms) || !def.rooms.length) bad('needs name, palette and rooms');
    if (!def.rooms[def.rooms.length - 1].boss) bad('the last room must be a boss room');
    if (def.rooms[0].rows.join('').indexOf('P') < 0) bad('room 1 needs a P (player start)');
    def.rooms.slice(0, -1).forEach((rm, i) => { if (!rm.exit) bad(`room ${i + 1} needs an exit`); });
    build(def);
    EXPEDITIONS.push(def);
    EXPEDITIONS.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    return def;
  }
  function remove(id) { const i = EXPEDITIONS.findIndex((d) => d.id === id); if (i >= 0) EXPEDITIONS.splice(i, 1); }

  RY.Rooms = { EXPEDITIONS, add, remove, get: (id) => EXPEDITIONS.find((d) => d.id === id) || null };
  BUILT_IN.forEach(add);
})();
