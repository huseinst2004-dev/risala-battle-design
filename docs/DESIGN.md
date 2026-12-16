# Design notes

## Campaign (14 chapters)

| # | Chapter | Stage | Highlights |
|---|---|---|---|
| 1 | Makkah: steadfastness | prep | counsel, patience, hold-the-line drill, hunting, enter the Kaaba plaza |
| 2 | Hijra: the road to Medina | field | collect water, pass the oasis, repel road raiders |
| 3 | Medina: building the mosque | build | gather logs, builder drills, three mosque stages |
| 4 | Organising the community | prep | supplies, wells, outpost, build wall segments, recruit volunteers |
| 5 | Preparation: training | drill | four drills x2, hold the line |
| 6 | Taming horses | field | stable, calm approach, ride 300 m, cavalry timing |
| 7 | Scouting | field | scout, high ground, enemy camp, hunt raiders |
| 8 | March to Badr | field | 14 water skins, landmarks, ride 500 m, hunting |
| 9 | Convoy and supply | field | logs, third outpost, builder drills |
| 10 | Night before Badr | prep | counsel x3, patience x2, supplies |
| 11 | Skirmish | battle | one wave, -25% pressure |
| 12 | Badr | battle | three waves, +18% / +35% pressure |
| 13 | After the battle: ethics | prep | treat captives, tend the wounded, share fairly |
| 14 | Closing: returning with pardon | finale | auto-played closing scene |

## Battle formula (simplified)

`lane strength = sum(unit values) x multiplier`, where the multiplier grows with drills, morale, discipline and role mini-game wins, and
shrinks if rules of engagement are ignored. Front units are strongest on the wadi and high ground (once scouted); archers need a front
unit ahead of them; reserves are split to the weakest lane; a broken lane leaks pressure into its neighbours.

## Power meter

Hits on enemies raise power (+6, guards +4); hitting an ally lowers it (-14). Higher power makes arrows faster. At zero you are
"defeated by your mistakes" and restart from the chapter's starting point.

## Quality levels

`low` (no shadows, no post-processing, 25% crowds), `mid` (1024 shadows, 50% crowds), `high` (everything). The default is chosen from CPU cores and memory.
