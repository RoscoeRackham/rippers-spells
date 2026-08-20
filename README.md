# rippers-spells

Spellcasting content Project FU does not ship, for the Rippers Unmasked campaign. **Content only —
no automation code.** Layers on the **Project FU** system (`projectfu`), Foundry **v13**. Original
Rippers content, **not for redistribution**; ships **no** Project FU or Fabula Ultima content.

## Packs

| Pack | Type | Contents |
|---|---|---|
| **Rippers Spells** (`spells`) | Item (`spell`) | 45 `type:"spell"` Items for the four Rippers-only caster classes PFU lacks — **Illusionist, Malefactor, Vampyre, Sin-Eater** — plus their heroic-skill spells. Each carries class, MP cost, target, duration, offensive flag, effect, and its register names. |
| **Spell Names — The Registers** (`spell-names`) | JournalEntry | Names-only register for the **core** casters PFU already ships (Elementalist, Spiritist, Entropist, Hexer): the four-institution style intro + a per-class table mapping each core spell to its Licensed / Cheap-Witch / also-called names. **No Items** — PFU already provides those spells. |

Generated from `lodge-docs/SPELLS-master-list.json` (style: `lodge-docs/SPELLS-naming-registers.md`).

### Rules notes

- **Bypass is core PFU.** Where a spell ignores Resistances/Immunities it simply says so; the retired
  "ignoring Resistances = +1 Pressure Tick" house rule is **not** implemented — no active effects, no
  pressure cost.
- **Offensive spells are authored text-only** (`hasRoll:false`): their attack roll / damage type / `(HR+X)`
  live in the description prose, not as structured PFU combat fields — the master list does not specify
  attributes/defense/damage-type per spell, and those are not invented. Flagged per spell in
  `flags.rippers-spells.rollMechanicsInProse`.
- **Player-safe:** the master list's ✎/⚠/⛔/★ design commentary and its `notes` (design/naming rationale)
  are stripped; only the player rule text + register names ship.

## Build

```
npm install                       # once — @foundryvtt/foundryvtt-cli
node tools/build-spells.mjs       # regenerate src/packs/* from the master list (dev tree)
npm run pack                      # compile src/packs/<pack> -> packs/<pack> (LevelDB)
npm run unpack                    # reverse
```

`tools/build-spells.mjs` reads `../../lodge-docs/SPELLS-master-list.json` — a dev-tree tool (like
`build-class-compendium.mjs`); the published module ships only the generated `src/packs` + built `packs`.

## Install (personal table)

Install/update on ForgeVTT (or copy into `Data/modules/`) via the manifest URL:

```
https://github.com/RoscoeRackham/rippers-spells/releases/latest/download/module.json
```

Enable in your Project FU v13 world; the Item and Journal compendiums appear in their sidebars.

## Owed / ambiguous (author's call needed)

- **Sin-Eater — Cardinal Rotation:** `offensive="Conditional"` — attack/roll semantics ambiguous; authored text-only.
- **Vampyre — Reanimate:** variable MP (`Special (HP = corpse's Crisis score)`) — kept as a string, not a computed cost.
- **Malefactor — Malady:** variable MP (`up to 20`) — kept as a string.
