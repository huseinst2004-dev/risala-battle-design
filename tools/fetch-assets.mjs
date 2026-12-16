// Downloads the CC0 assets used by the game into web/tex and trims the animation clips to keep them small.
// Usage: npm install && npm run fetch-assets
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { prune, dedup, resample } from '@gltf-transform/functions';

const OUT = 'web/tex';
fs.mkdirSync(`${OUT}/models`, { recursive: true });
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return Buffer.from(await r.arrayBuffer()); };

// 1) Poly Haven (CC0): 1k photographic PBR textures + a desert sky HDRI
const TEX = ['aerial_sand', 'clay_block_wall', 'clay_plaster', 'rustic_stone_wall', 'brown_planks_03', 'palm_tree_bark', 'thatch_roof_angled', 'cliff_side', 'wool_boucle'];
for (const id of TEX) {
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  for (const [key, suffix] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['Rough', 'rough']]) {
    const entry = files[key]?.['1k']?.jpg;
    if (entry) fs.writeFileSync(`${OUT}/${id}_${suffix}.jpg`, await get(entry.url));
  }
  console.log('texture', id);
}
const sky = await (await fetch('https://api.polyhaven.com/files/syferfontein_18d_clear_puresky')).json();
fs.writeFileSync(`${OUT}/sky.hdr`, await get(sky.hdri['2k'].hdr.url));

// 2) Quaternius animals (CC0) from a public mirror of the original pack; keep only the clips the game uses
const MIRROR = 'https://raw.githubusercontent.com/cdomotor-g/game1/main/assets/models/quaternius-animals/glTF/';
const KEEP = { Horse: ['Idle', 'Walk', 'Gallop'], Donkey: ['Idle', 'Walk', 'Gallop'], Deer: ['Idle', 'Walk', 'Gallop', 'Death'], Alpaca: ['Idle', 'Walk', 'Gallop'] };
const io = new NodeIO();
for (const [name, clips] of Object.entries(KEEP)) {
  const tmp = `${OUT}/models/_${name}.gltf`;
  fs.writeFileSync(tmp, await get(`${MIRROR}${name}.gltf`));
  const doc = await io.read(tmp);
  doc.getRoot().listAnimations().forEach((a) => { if (!clips.includes(a.getName())) a.dispose(); });
  await doc.transform(prune(), dedup());
  await io.write(`${OUT}/models/${name}.glb`, doc);
  fs.unlinkSync(tmp);
  console.log('model', name);
}

// 3) Quaternius Universal Animation Library mannequin (faceless); keep 5 clips and resample the rest away
const UAL = 'https://raw.githubusercontent.com/tilakpatell/tilakverse-assets/main/quaternius/universal-animation-library/Unreal-Godot/UAL1.glb';
const tmp = `${OUT}/models/_UAL1.glb`;
fs.writeFileSync(tmp, await get(UAL));
const man = await io.read(tmp);
const clips = ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Hit_Chest', 'Death01'];
man.getRoot().listAnimations().forEach((a) => { if (!clips.includes(a.getName())) a.dispose(); });
await man.transform(prune(), dedup(), resample({ tolerance: 0.002 }), prune());
await io.write(`${OUT}/models/Man.glb`, man);
fs.unlinkSync(tmp);
console.log('model Man');
console.log('Done. Assets are in', OUT);
