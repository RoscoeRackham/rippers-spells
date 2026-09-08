// build-spells.mjs — generate the rippers-spells pack sources from the campaign
// master spell list. Re-runnable; reads lodge-docs/SPELLS-master-list.json and writes
//   src/packs/spells/*.json       — PART A: type:"spell" Items for the 4 Rippers-only
//                                    casters PFU lacks (Illusionist, Malefactor, Vampyre,
//                                    Sin-Eater) + their heroic-skill spells
//   src/packs/spell-names/*.json  — PART B: a JournalEntry naming register for the core
//                                    casters PFU already ships (Elementalist, Spiritist,
//                                    Entropist, Hexer) — NAMES ONLY, no Items
//
// HARD RULING (Austin): resistance/immunity/affinity bypass is core PFU. The retired
// "ignoring Resistances = +1 Pressure Tick" house rule is NOT implemented — spells that
// ignore resistances simply say so in prose; no active effect, no pressure cost.
//
// Run:  node tools/build-spells.mjs   (from the module dir; the master list is read from
//       ../../lodge-docs/ i.e. the main repo — a dev-tree tool, like build-class-compendium.mjs)
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const MODULE = dirname(HERE);
const MASTER = join(MODULE, '..', '..', 'lodge-docs', 'SPELLS-master-list.json');

const PART_A = ['Illusionist', 'Malefactor', 'Vampyre', 'Sin-Eater'];
const PART_B = ['Elementalist', 'Spiritist', 'Entropist', 'Hexer'];

// ---- helpers ---------------------------------------------------------------
const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Player-safe strip (same policy as the class-compendium generator / stripCommentary):
// the master list's prose carries house ✎/⚠/⛔/★ commentary. Drop any sentence a glyph
// leads, remove bare glyphs, tidy. Applied to player-facing rule text (effect/variants).
// The `notes` field is design/naming rationale by nature and is dropped wholesale below.
function clean(text) {
  if (!text) return '';
  const kept = String(text)
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !/^\s*[✎⚠⛔★]/.test(s))
    .join(' ')
    .replace(/[✎⚠⛔★]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return kept;
}
function id16(prefix, n) {
  // 16-char alphanumeric, deterministic: prefix (<=6) + zero-padded index
  const p = prefix.replace(/[^A-Za-z0-9]/g, '').slice(0, 6);
  return (p + String(n).padStart(16 - p.length, '0')).slice(0, 16);
}
const baseClass = (c) => c.replace(/\s*\(Heroic Skill\).*/i, '').trim();
const isHeroic = (c) => /Heroic Skill/i.test(c);
function durationOf(d) {
  const s = String(d || '').toLowerCase();
  if (s.startsWith('instant')) return 'instantaneous';
  if (s.startsWith('scene')) return 'scene';
  return 'special'; // Until lifted, Special, Conditional, etc.
}

// ---- load ------------------------------------------------------------------
const data = JSON.parse(readFileSync(MASTER, 'utf8'));
const spells = data.spells;

// Compiler's structured combat extraction (T74/FDN spell-wire). Keyed by spell
// name; overlays PFU's native spell schema onto each Part-A Item so casting
// rolls the Magic Check, deals typed damage, and offers the status on a hit.
// SOURCING RULE: printed values only — owed, never invented.
const COMBAT = join(MODULE, '..', '..', 'lodge-docs', 'spell-combat-data.json');
const combatRaw = JSON.parse(readFileSync(COMBAT, 'utf8'));
const combatList = Array.isArray(combatRaw) ? combatRaw : combatRaw.spells;
const combatByName = new Map(combatList.map((c) => [c.name, c]));

const FU_DAMAGE_TYPES = new Set(['physical', 'air', 'bolt', 'dark', 'earth', 'fire', 'ice', 'light', 'poison']);
const ATTR = { INS: 'ins', WLP: 'wlp', MIG: 'mig', DEX: 'dex' };
const lcAttr = (a) => ATTR[String(a || '').toUpperCase().trim()] || 'ins';
function mapDamageType(t) {
  if (!t) return null;
  const s = String(t).toLowerCase().trim();
  if (s === 'lightning') return 'bolt'; // FU calls it bolt
  return FU_DAMAGE_TYPES.has(s) ? s : null; // composite/unknown -> null (owed)
}
// Printed {expr,type} -> PFU rollInfo.damage, or null when not cleanly
// structurable (composite / conditional / flat / missing type -> owed, prose).
function parseDamage(combat, name, owedArr) {
  const dmg = combat.damage;
  const isHarm = /\bHarm\b/i.test(name); // Vampyre Harm
  if (!dmg) {
    if (isHarm) { owedArr.push({ name, class: combat.class, reason: "RESOLVED (Austin ruling): Harm damage type = untyped" }); return { type: 'untyped', value: 0 }; }
    return null;
  }
  const expr = String(dmg.expr || '');
  const type = mapDamageType(dmg.type);
  // Vampyre 'Harm' — Austin ruling: type = untyped (reverses the earlier
  // retype-to-dark carried in the spec). Overrides the spec's printed type.
  if (isHarm) {
    const hm = expr.match(/^HR(?:\s*\+\s*(\d+))?/i);
    owedArr.push({ name, class: combat.class, reason: "RESOLVED (Austin ruling): Harm damage type = untyped (reverses the earlier retype-to-dark)" });
    return { type: 'untyped', value: hm && hm[1] ? parseInt(hm[1], 10) : 0 };
  }
  // Illusionist 'Create Phantasm: Strike' — Austin ruling: unaspected. PFU
  // supports an untyped damage type (FU.damageTypes.untyped = "Untyped"), so
  // use it rather than the Light fallback.
  if (!type && /Create Phantasm:\s*Strike/i.test(name)) {
    const sm = expr.match(/^HR(?:\s*\+\s*(\d+))?/i);
    owedArr.push({ name, class: combat.class, reason: "RESOLVED (Austin ruling): unaspected -> PFU 'untyped' damage (PFU supports it; Light fallback unused)" });
    return { type: 'untyped', value: sm && sm[1] ? parseInt(sm[1], 10) : 0 };
  }
  const composite = !type
    || /[/+]|multi|chosen|then/i.test(String(dmg.type || ''))
    || /then|\bor\b|per turn|per status|half target|named type|already in crisis/i.test(expr);
  const m = expr.match(/^HR(?:\s*\+\s*(\d+))?/i);
  if (!m || composite) {
    owedArr.push({ name, class: combat.class, reason: `damage not cleanly structurable (expr="${expr}", type="${dmg.type}") — kept as prose, not auto-rolled` });
    return null;
  }
  return { type, value: m[1] ? parseInt(m[1], 10) : 0 };
}
// Printed MP/HP cost string -> PFU system.cost {resource, amount, perTarget}.
function parseCost(combat, name, owedArr) {
  const s = String(combat.mpCost || '').trim();
  if (!s) return null;
  const resource = /hp/i.test(s) ? 'hp' : 'mp';
  const perTarget = /[×x]\s*t\b|per target/i.test(s);
  if (/up to|special/i.test(s)) owedArr.push({ name, class: combat.class, reason: `variable/special cost "${s}" — amount taken best-effort from the number` });
  const nMatch = s.match(/\d+/);
  return { resource, amount: nMatch ? nMatch[0] : '', perTarget };
}

// ---- PART A: spell Items ---------------------------------------------------
rmSync(join(MODULE, 'src', 'packs', 'spells'), { recursive: true, force: true });
mkdirSync(join(MODULE, 'src', 'packs', 'spells'), { recursive: true });

const counts = {};
const wiredCounts = {}; // per-class count of Items given native cast/damage
let wiredTotal = 0;
const owed = [];        // {name, class, reason}
const offensiveTextOnly = []; // offensive spells NOT auto-rolled (kept as prose)
let idx = 0;

for (const r of spells) {
  const cls = r.class || '';
  const bc = baseClass(cls);
  if (!PART_A.includes(bc)) continue;

  idx += 1;
  counts[cls] = (counts[cls] || 0) + 1;

  const offensive = String(r.offensive || '').trim();
  const isOff = offensive.toLowerCase() === 'yes';

  // register / alternate names footer
  const alt = [];
  if (r.licensed_name) alt.push(`<strong>Licensed:</strong> ${esc(r.licensed_name)}`);
  if (r.cheap_name) alt.push(`<strong>Street:</strong> ${esc(r.cheap_name)}`);
  if (r.also_called && r.also_called !== `${r.licensed_name} | ${r.cheap_name}`) {
    alt.push(`<strong>Also called:</strong> ${esc(r.also_called)}`);
  }

  const descParts = [`<p>${esc(clean(r.effect))}</p>`];
  const variants = clean(r.variants);
  if (variants) descParts.push(`<p><em>Variants:</em> ${esc(variants)}</p>`);
  // `notes` is design/naming rationale — dropped from the player-facing Item (not a rule).
  if (alt.length) descParts.push(`<hr /><p>${alt.join(' &middot; ')}</p>`);
  if (isHeroic(cls)) descParts.push(`<p><em>Heroic-skill spell.</em></p>`);

  // ---- combat overlay (Compiler's spell-combat-data, matched by name) -----
  const combat = combatByName.get(r.name);
  const cOff = combat ? combat.offensive === true : isOff;
  const cHasRoll = !!(combat && combat.offensive === true && combat.castRoll);
  const dmg = combat ? parseDamage(combat, r.name, owed) : null;
  const cost = combat ? parseCost(combat, r.name, owed) : null;
  let rollInfo = null;
  if (cHasRoll) {
    rollInfo = {
      useWeapon: { hrZero: { value: false } },
      attributes: { primary: { value: lcAttr(combat.castRoll.attr1) }, secondary: { value: lcAttr(combat.castRoll.attr2) } },
      accuracy: { value: 0 },
      damage: dmg
        ? { hasDamage: { value: true }, type: { value: dmg.type }, value: dmg.value }
        : { hasDamage: { value: false }, type: { value: 'physical' }, value: 0 },
    };
    wiredCounts[cls] = (wiredCounts[cls] || 0) + 1;
    wiredTotal += 1;
  } else if (cOff) {
    offensiveTextOnly.push(`${bc}: ${r.name}`);
  }
  // opposed by something other than plain Magic Defense -> owed, left mdef + prose
  if (combat && combat.opposedBy && String(combat.opposedBy).toLowerCase() !== 'none') {
    owed.push({ name: r.name, class: cls, reason: `opposed by "${combat.opposedBy}" — not plain Magic Defense; defense left mdef, opposition in prose` });
  }
  // statuses -> inline @EFFECT[...] (PFU renders these as apply-on-hit on the card)
  if (combat && (combat.statuses || []).length) {
    const names = [...new Set(combat.statuses.map((x) => x.name))].filter((n) => n && n !== 'chosen');
    if (names.length) {
      const trig = combat.statuses[0].trigger ? ` <em>(${esc(clean(combat.statuses[0].trigger))})</em>` : '';
      descParts.push(`<hr /><p><strong>Inflicts:</strong> ${names.map((n) => `@EFFECT[${n}]`).join(' ')}${trig}</p>`);
    }
    if (combat.statuses.some((x) => x.name === 'chosen')) owed.push({ name: r.name, class: cls, reason: 'status "chosen" (caster/target picks which) — left in prose' });
  }
  // compact mechanics line so the card reads the printed damage at a glance
  if (cHasRoll && dmg) descParts.push(`<hr /><p><strong>【HR + ${dmg.value}】 ${dmg.type}</strong> damage on a hit.</p>`);

  const _id = id16('RSsp', idx);
  const system = {
    fuid: (r.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    source: 'Rippers Unmasked — SPELLS-master-list.json',
    summary: { value: clean(r.effect).split('.')[0].slice(0, 120) },
    description: descParts.join(''),
    class: { value: bc },
    mpCost: { value: String(combat?.mpCost ?? r.mp ?? '') },
    target: { value: String(combat?.target ?? r.target ?? '') },
    duration: { value: durationOf(combat?.duration ?? r.duration) },
    isOffensive: { value: cOff },
    opportunity: '',
    hasRoll: { value: cHasRoll },
  };
  if (cHasRoll) { system.rollInfo = rollInfo; system.defense = 'mdef'; }
  if (cost) system.cost = cost;
  const item = {
    name: r.name,
    type: 'spell',
    _id,
    img: 'icons/svg/book.svg',
    system,
    effects: [],
    folder: null,
    flags: {
      'rippers-spells': {
        printedClass: cls,
        offensive: combat ? (combat.offensive === true ? 'yes' : 'no') : offensive,
        combatWired: cHasRoll, // native cast roll + typed damage populated from the spec
        sourcePage: combat?.page ?? null,
      },
    },
    _stats: { coreVersion: '13.0.0', systemId: 'projectfu' },
    _key: `!items!${_id}`,
  };
  writeFileSync(
    join(MODULE, 'src', 'packs', 'spells', `spell_${item.fuid || _id}.json`),
    JSON.stringify(item, null, '\t'),
  );
}

// ---- PART B: naming register Journal ---------------------------------------
rmSync(join(MODULE, 'src', 'packs', 'spell-names'), { recursive: true, force: true });
mkdirSync(join(MODULE, 'src', 'packs', 'spell-names'), { recursive: true });

const journalId = 'RSspellnames0001';
const pages = [];
let pn = 0;
const pageId = () => id16('RSpg', ++pn);

const introId = pageId();
pages.push({
  _id: introId, name: 'The Registers', type: 'text', title: { show: true, level: 1 },
  text: { format: 1, content:
    '<p><strong>Every spell is named by who taught it.</strong> The name a character uses announces where they learned it — two players can use different names for the same effect and both be right.</p>'
    + '<p>Four institutions, not two registers:</p><ul>'
    + '<li><strong>Licensed</strong> — the Lodge (Elementalist, Entropist, Spiritist). Pays in Mind Points; Latinate, taxonomic, eponymous.</li>'
    + '<li><strong>Street</strong> — the cheap register (Witch/Hexer). Pays in Hit Points; trade and slang.</li>'
    + '<li><strong>The Halls</strong> — the Illusionist. Its own guild; stage-conjuring shop-talk.</li>'
    + '<li><strong>Inherited</strong> — the Vampyre. A nosology, not a curriculum.</li>'
    + '<li><strong>Bound</strong> — the Arcanum. Goetic and Enochian. Closed.</li></ul>'
    + '<p><em>Below: the licensed / cheap / also-called names for the core casters Project FU already ships. The Rippers-only casters carry their register names on the spell Items themselves.</em></p>' },
  sort: 100000, ownership: { default: -1 }, flags: {},
  _key: `!journal.pages!${journalId}.${introId}`,
});

const nameRows = {};
for (const c of PART_B) nameRows[c] = [];
for (const r of spells) {
  const bc = baseClass(r.class || '');
  if (PART_B.includes(bc)) nameRows[bc].push(r);
}
const coreCounts = {};
for (const c of PART_B) {
  coreCounts[c] = nameRows[c].length;
  const rows = nameRows[c].map((r) =>
    `<tr><td>${esc(r.name)}</td><td>${esc(r.licensed_name)}</td><td>${esc(r.cheap_name)}</td><td>${esc(r.also_called)}</td></tr>`,
  ).join('');
  const pid = pageId();
  pages.push({
    _id: pid, name: `${c} — names`, type: 'text', title: { show: true, level: 1 },
    text: { format: 1, content:
      `<table><thead><tr><th>Spell</th><th>Licensed</th><th>Street</th><th>Also called</th></tr></thead><tbody>${rows}</tbody></table>` },
    sort: 100000 + pn * 100000, ownership: { default: -1 }, flags: {},
    _key: `!journal.pages!${journalId}.${pid}`,
  });
}

const journal = {
  _id: journalId,
  name: 'Spell Names — The Registers',
  folder: null,
  pages,
  flags: {},
  _stats: { coreVersion: '13.0.0', systemId: 'projectfu' },
  _key: `!journal!${journalId}`,
};
writeFileSync(join(MODULE, 'src', 'packs', 'spell-names', 'journal_spell-names.json'), JSON.stringify(journal, null, '\t'));

// ---- report ----------------------------------------------------------------
console.log('PART A — spell Items by printed class (wired = native cast/damage):');
for (const [k, v] of Object.entries(counts)) console.log(`  ${k}: ${v}  (wired ${wiredCounts[k] || 0})`);
console.log(`  TOTAL Part A Items: ${idx}  (combat-wired: ${wiredTotal})`);
console.log('PART B — core-caster name tables:');
for (const [k, v] of Object.entries(coreCounts)) console.log(`  ${k}: ${v} spells`);
console.log(`OFFENSIVE spells authored text-only (hasRoll=false; PFU won't auto-roll — mechanic is in the description prose): ${offensiveTextOnly.length}`);
console.log('OWED / ambiguous:');
if (!owed.length) console.log('  (none)');
for (const o of owed) console.log(`  ${o.class} — ${o.name}: ${o.reason}`);
