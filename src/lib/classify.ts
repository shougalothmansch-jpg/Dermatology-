/**
 * Matching book chapters to syllabus topics and sections, by meaning rather than
 * exact wording ("Lichen Planus and Lichenoid Dermatoses" ↔ "Lichen planus and
 * lichenoid eruptions"; "Pemphigus" ↔ "Pemphigus group").
 */
import type { Section, Topic } from '../db/types';
import { normTitle } from './topicMatch';

const STOP = new Set(
  ('and or of the in on with without other others its their a an to for by from as at into including include related ' +
    'disorder disorders disease diseases condition conditions skin cutaneous dermatologic dermatological dermatology ' +
    'approach overview introduction general principle principles group groups variant variants type types part section chapter ' +
    'clinical feature features management treatment therapy therapies human').split(' '),
);
const SYN: Record<string, string> = {
  eczemas: 'eczema', eczematous: 'eczema', dermatitides: 'dermatitis', naevi: 'nevus', naevus: 'nevus', nevi: 'nevus',
  tumours: 'tumor', tumour: 'tumor', tumors: 'tumor', neoplasm: 'tumor', neoplasms: 'tumor', neoplasia: 'tumor',
  haemangioma: 'hemangioma', haemangiomas: 'hemangioma', paediatric: 'pediatric', oedema: 'edema', anaesthesia: 'anesthesia',
  hair: 'hair', hairs: 'hair', nails: 'nail', infections: 'infection', infestations: 'infestation', lymphomas: 'lymphoma',
  carcinomas: 'carcinoma', urticarias: 'urticaria', erythemas: 'erythema', purpuras: 'purpura', alopecias: 'alopecia',
  ichthyoses: 'ichthyosis', keratodermas: 'keratoderma', porphyrias: 'porphyria', mucinoses: 'mucinosis', panniculitides: 'panniculitis',
  vasculitides: 'vasculitis', exanthems: 'exanthem', exanthemata: 'exanthem', dermatoses: 'dermatosis', photodermatoses: 'photodermatosis',
  cysts: 'cyst', lasers: 'laser', ultraviolet: 'phototherapy', uv: 'phototherapy', papillomaviruses: 'hpv', papillomavirus: 'hpv',
  herpesviruses: 'herpesvirus', glucocorticosteroids: 'corticosteroid', glucocorticosteroid: 'corticosteroid', glucocorticoids: 'corticosteroid',
  corticosteroids: 'corticosteroid', scleroderma: 'sclerosis', drugs: 'drug', eruptions: 'eruption', reactions: 'reaction', signs: 'sign',
};

export function tokens(s: string): Set<string> {
  const out = new Set<string>();
  // keep "T-cell" and "B-cell" apart (single letters would otherwise be dropped)
  for (let w of normTitle(s).replace(/\b([tb]) cell\b/g, '$1cell').split(' ')) {
    if (!w || STOP.has(w)) continue;
    w = SYN[w] ?? w;
    if (w.length > 4 && w.endsWith('s') && !/(ss|us|is|sis)$/.test(w)) w = w.slice(0, -1);
    if (w.length >= 3 || /\d/.test(w)) out.add(w);
  }
  return out;
}

function dice(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return (2 * n) / (a.size + b.size);
}

/** Best syllabus topic for a chapter title, or undefined when nothing is a clear match. */
export function bestTopic(title: string, topics: Topic[]): { topic: Topic; score: number } | undefined {
  const t = tokens(title);
  if (!t.size) return undefined;
  const scored = topics
    .map((topic) => {
      const tt = tokens(topic.name);
      let s = dice(t, tt);
      // a one-word chapter that is the topic's key word ("Pemphigus" ↔ "Pemphigus group", "Rosacea" ↔ "Rosacea and perioral dermatitis")
      if (t.size === 1 && [...t][0].length >= 6 && tt.has([...t][0])) s = Math.max(s, 0.6);
      // every word of the chapter appears in the topic, including its bracketed examples
      // ("Alopecia Areata" ↔ "Non-scarring alopecias (androgenetic, alopecia areata, telogen effluvium)")
      if (t.size >= 2 && [...t].every((w) => tt.has(w))) s = Math.max(s, 0.9);
      if (normTitle(title) === normTitle(topic.name)) s = 1;
      return { topic, score: s };
    })
    .sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  if (!best || best.score < 0.5) return undefined;
  // a broad chapter ("Alopecias") that fits several topics equally ("Scarring…", "Non-scarring…") isn't a match for any one
  if (best.score < 1 && topics.filter((x) => [...t].every((w) => tokens(x.name).has(w))).length > 1) return undefined;
  if (second && second.score >= best.score - 0.05 && second.score < 1) return undefined; // ambiguous (e.g. "Alopecia": scarring or non-scarring?)
  return best;
}

// ---------------------------------------------------------------------------
// subject → section
// ---------------------------------------------------------------------------

const RULES: { section: RegExp; words: string[] }[] = [
  { section: /premalignant|malignant/i, words: ['malignant', 'carcinoma', 'cancer', 'melanoma', 'merkel', 'sarcoma', 'kaposi', 'lymphoma', 'leukemia', 'leukaemia', 'histiocytos', 'metasta', 'paget', 'actinic keratos', 'premalignant', 'mycosis fungoides', 'lymphoproliferative', 'keratoacanthoma', 'bowen'] },
  { section: /benign/i, words: ['benign', 'cyst', 'nevus', 'nevi', 'naevi', 'seborrheic keratos', 'adnexal neoplasm', 'adnexal tumor', 'vascular tumor', 'vascular malformation', 'hemangioma', 'fibrous', 'fibrohistiocytic', 'neural tumor', 'lipoma', 'smooth muscle', 'fat ', 'keloid', 'acanthoma', 'tumor'] },
  { section: /vesiculobullous/i, words: ['bullous', 'blister', 'pemphig', 'epidermolysis bullosa acquisita', 'dermatitis herpetiformis', 'linear iga', 'vesicul', 'bullae'] },
  { section: /infection|infestation/i, words: ['infection', 'bacterial', 'viral', 'virus', 'fungal', 'mycos', 'mycobacter', 'leprosy', 'tuberculosis', 'herpes', 'papillomavirus', 'wart', 'molluscum', 'exanthem', 'hiv', 'sexually', 'syphilis', 'rickettsial', 'lyme', 'protozoa', 'leishman', 'parasit', 'infestation', 'scabies', 'lice', 'bite', 'sting', 'arthropod', 'helminth', 'tropical', 'spirochet', 'yeast', 'candid', 'dermatophyt'] },
  { section: /adnexal|acne|hair|nail/i, words: ['acne', 'rosacea', 'hidradenitis', 'folliculitis', 'hair', 'alopecia', 'hirsutism', 'hypertrichosis', 'nail', 'sweat', 'hyperhidrosis', 'oral', 'mucosa', 'mucous membrane', 'eccrine', 'apocrine', 'sebaceous', 'follicular'] },
  { section: /rheumatologic|connective/i, words: ['lupus', 'dermatomyositis', 'systemic sclerosis', 'scleroderma', 'morphea', 'sjogren', 'rheumat', 'connective tissue', 'autoinflammatory', 'raynaud', 'lichen sclerosus', 'still disease', 'relapsing polychondritis'] },
  { section: /urticaria|erythema|purpura/i, words: ['urticaria', 'angioedema', 'erythema', 'purpura', 'vasculitis', 'vasculopathy', 'panniculitis', 'drug eruption', 'drug reaction', 'neutrophilic', 'sweet', 'pyoderma', 'mastocytosis', 'figurate', 'livedo', 'ulcer', 'stevens', 'toxic epidermal', 'dress', 'microvascular', 'occlusion'] },
  { section: /papulosquamous|eczematous/i, words: ['papulosquamous', 'psoriasis', 'eczema', 'dermatitis', 'lichen', 'pityriasis', 'erythroderma', 'photodermatos', 'photosensitiv', 'prurigo', 'pruritus', 'itch', 'parapsoriasis', 'keratosis pilaris'] },
  { section: /pigment/i, words: ['pigment', 'vitiligo', 'melasma', 'hypopigment', 'hyperpigment', 'lentig', 'cafe', 'albinism', 'melanosis', 'dyschromia'] },
  { section: /genoderm/i, words: ['genetic', 'genodermatos', 'ichthyosis', 'keratoderma', 'darier', 'hailey', 'neurofibromatosis', 'tuberous', 'ectodermal', 'mosaic', 'porokeratosis', 'ehlers', 'elastic tissue', 'xeroderma', 'inherited', 'cornification', 'epidermolysis bullosa', 'collagen', 'heritable', 'syndrome'] },
  { section: /metabolic|systemic/i, words: ['systemic disease', 'metabolic', 'diabetes', 'endocrine', 'thyroid', 'porphyria', 'mucinosis', 'amyloid', 'calcinosis', 'calciphylaxis', 'sarcoid', 'granulomatous', 'xanthoma', 'lipid', 'nutrition', 'vitamin', 'paraneoplastic', 'graft', 'pregnancy', 'deposition', 'renal', 'hepatic', 'internal disease', 'perforating'] },
  { section: /pediatric|paediatric/i, words: ['pediatric', 'paediatric', 'neonat', 'newborn', 'child', 'infant', 'birthmark'] },
  { section: /dermatopath|pathology/i, words: ['histopath', 'dermatopath', 'pathology', 'stain', 'immunohisto', 'immunofluores', 'histology', 'reaction pattern'] },
  { section: /therapeutic/i, words: ['therapy', 'therapeutic', 'topical', 'corticosteroid', 'glucocorticoid', 'glucocorticosteroid', 'ultraviolet', 'retinoid', 'antimicrobial', 'antibiotic', 'antifungal', 'antiviral', 'antihistamine', 'immunosuppress', 'immunomodulat', 'biologic', 'phototherapy', 'photodynamic', 'sunscreen', 'photoprotection', 'dressing', 'drug interaction', 'systemic agent', 'jak', 'cytotoxic', 'vehicles'] },
  { section: /surgery|cosmetic/i, words: ['surgery', 'surgical', 'anesthesia', 'suture', 'wound closure', 'flap', 'graft', 'mohs', 'excision', 'biopsy', 'complication', 'cosmetic', 'botulinum', 'filler', 'peel', 'hair restoration', 'scar', 'aesthetic', 'rejuvenation', 'liposuction', 'sclerotherapy', 'leg vein', 'nail surgery', 'hemostasis'] },
  { section: /procedure|laser/i, words: ['laser', 'intense pulsed', 'light-based', 'cryo', 'electrosurg', 'radiation', 'radiotherapy', 'dermoscopy', 'dermatoscopy', 'patch test', 'photography', 'ultrasound', 'confocal', 'procedure'] },
  { section: /basic science|structure/i, words: ['basic', 'anatomy', 'structure', 'function', 'biology', 'immunology', 'immune system', 'embryology', 'physiology', 'keratinocyte', 'melanocyte biology', 'wound healing', 'morphology', 'diagnosis', 'molecular', 'barrier', 'basement membrane', 'extracellular matrix', 'vasculature', 'nerve', 'history', 'examination'] },
];

/** The syllabus section a chapter belongs in, by subject keywords. */
export function bestSection(title: string, sections: Section[]): Section | undefined {
  const t = ` ${title.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  let best: { s: Section; score: number } | undefined;
  for (const rule of RULES) {
    const section = sections.find((s) => rule.section.test(s.name));
    if (!section) continue;
    let score = 0;
    for (const w of rule.words) if (t.includes(` ${w}`)) score += 1 + w.length / 10;
    if (score && (!best || score > best.score)) best = { s: section, score };
  }
  return best?.s;
}
