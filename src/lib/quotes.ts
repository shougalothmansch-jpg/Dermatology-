/**
 * Quote of the day: an original line of encouragement for a dermatology trainee,
 * each paired with a short fact about the skin. One per day, the same on every device.
 */
export interface DailyQuote {
  id: string;
  quote: string;
  fact: string;
}

export const QUOTES: DailyQuote[] = [
  { id: 'q01', quote: 'Your skin renews itself every few weeks. So can your focus — start fresh today.', fact: 'A keratinocyte takes roughly four weeks to travel from the basal layer to the surface and shed.' },
  { id: 'q02', quote: 'The best dermatologists look twice. Be patient with the second look, and with yourself.', fact: 'Dermoscopy lets you see structures below the skin surface that the naked eye misses, such as pigment networks and vessels.' },
  { id: 'q03', quote: 'Every great diagnosis began with someone describing a rash carefully. Precision is a skill you can build.', fact: 'A good description covers morphology, colour, distribution, configuration and secondary changes such as scale or crust.' },
  { id: 'q04', quote: 'Small daily gains add up — like melanocytes quietly protecting every cell around them.', fact: 'Each melanocyte supplies melanin to about 30–40 keratinocytes; together they form the epidermal melanin unit.' },
  { id: 'q05', quote: 'You don’t need to know everything today. You need to know a little more than yesterday.', fact: 'The skin is the body’s largest organ, about 15% of total body weight in an adult.' },
  { id: 'q06', quote: 'Resilience is a barrier you build layer by layer.', fact: 'The stratum corneum works like “bricks and mortar”: corneocytes held together by lipids such as ceramides.' },
  { id: 'q07', quote: 'Be the doctor who notices the lesion nobody else asked about.', fact: 'The “ugly duckling” sign — a mole that looks different from the patient’s other moles — is a useful clue to melanoma.' },
  { id: 'q08', quote: 'Hard topics become easy topics through repetition. That’s just how memory works.', fact: 'Spaced repetition strengthens memory by reviewing just as you are about to forget.' },
  { id: 'q09', quote: 'Healing takes time and the right environment. So does learning.', fact: 'Wound healing moves through four overlapping phases: haemostasis, inflammation, proliferation and remodelling.' },
  { id: 'q10', quote: 'Some answers are only visible at the right angle. Change your perspective and look again.', fact: 'Wood’s lamp makes erythrasma glow coral-red, from porphyrins made by Corynebacterium minutissimum.' },
  { id: 'q11', quote: 'Your patients will feel seen when you truly look at their skin. That care starts with study like today’s.', fact: 'Skin disease is among the most common reasons people consult a doctor, and its effect on quality of life can be as large as other chronic illnesses.' },
  { id: 'q12', quote: 'Trust the process: even the strongest barrier is built one cell at a time.', fact: 'Filaggrin helps hold the skin barrier together; loss-of-function mutations are a major risk factor for atopic dermatitis.' },
  { id: 'q13', quote: 'Curiosity is your best diagnostic tool. Ask “why” one more time.', fact: 'The Koebner phenomenon — new lesions at sites of injury — is seen in psoriasis, vitiligo and lichen planus.' },
  { id: 'q14', quote: 'Steady effort beats bursts of panic. Keep a gentle, regular rhythm.', fact: 'Hair grows in cycles: anagen (growth), catagen (regression) and telogen (rest).' },
  { id: 'q15', quote: 'You are training eyes that will catch cancers early. That is worth today’s effort.', fact: 'When melanoma is found while still thin and localised, the outlook is excellent, which is why early detection matters so much.' },
  { id: 'q16', quote: 'Mistakes in practice questions are gifts — they show you exactly what to learn next.', fact: 'Nikolsky sign — skin shearing off with gentle pressure — points to splitting within the epidermis, as in pemphigus vulgaris.' },
  { id: 'q17', quote: 'Like the skin, you can protect, sense and repair. Use all three today.', fact: 'Skin has several kinds of sensory receptors, including Meissner corpuscles for light touch and Pacinian corpuscles for vibration.' },
  { id: 'q18', quote: 'Patterns are everywhere once you learn to see them. Today, learn one more pattern.', fact: 'Lines of Blaschko trace the paths of embryonic cell migration; some genetic skin conditions follow them in streaks and whorls.' },
  { id: 'q19', quote: 'Be kind to your mind; it’s learning a whole new language of lesions.', fact: 'A macule is flat and under 1 cm; a patch is flat and larger. A papule is raised and under 1 cm; a plaque is raised and larger.' },
  { id: 'q20', quote: 'Brilliance in medicine is mostly consistency in disguise.', fact: 'Langerhans cells are antigen-presenting immune cells in the epidermis, recognised by Birbeck granules on electron microscopy.' },
  { id: 'q21', quote: 'Shine a light on what you don’t understand — that’s where growth lives.', fact: 'Narrowband UVB (around 311 nm) is a standard phototherapy for psoriasis and vitiligo.' },
  { id: 'q22', quote: 'One topic at a time. One page at a time. One patient at a time.', fact: 'Psoriasis plaques show Auspitz sign: pinpoint bleeding when the scale is scraped away.' },
  { id: 'q23', quote: 'Your future patients are lucky you’re showing up today.', fact: 'Eccrine sweat glands are found almost everywhere on the body and are densest on the palms and soles.' },
  { id: 'q24', quote: 'Even the deepest layers can change. Don’t underestimate how much you’re growing.', fact: 'The dermis is made largely of collagen — mainly types I and III — with elastic fibres that let skin recoil.' },
  { id: 'q25', quote: 'Calm, careful, curious: the three Cs of a good dermatologist.', fact: 'Darier sign — a lesion that swells and reddens when rubbed — is typical of mastocytosis.' },
  { id: 'q26', quote: 'Rest is part of learning. Memories settle while you sleep.', fact: 'Skin has its own circadian rhythms; barrier repair and cell division vary across the day and night.' },
  { id: 'q27', quote: 'Every expert was once a beginner who refused to stop.', fact: 'Acne involves four key steps: excess sebum, blocked follicles, Cutibacterium acnes, and inflammation.' },
  { id: 'q28', quote: 'Look closely, think broadly, and decide clearly.', fact: 'Annular lesions have a wide differential, including tinea, granuloma annulare, urticaria and subacute cutaneous lupus.' },
  { id: 'q29', quote: 'You’re not behind. You’re exactly where your next step begins.', fact: 'Nails grow slowly: fingernails take about six months to replace fully, toenails about a year or more.' },
  { id: 'q30', quote: 'Protect your energy the way sunscreen protects skin — a little, every day.', fact: 'UVA penetrates deeper into the dermis and drives photoageing; UVB mainly causes sunburn.' },
  { id: 'q31', quote: 'Clarity comes from structure. Organise today’s learning and it will stay.', fact: 'The epidermis has four main layers on most skin — basal, spinous, granular and cornified — plus the stratum lucidum on palms and soles.' },
  { id: 'q32', quote: 'Being thorough is a form of kindness.', fact: 'A full skin examination includes the scalp, nails, mouth, genitals, and between the toes — places where important lesions hide.' },
  { id: 'q33', quote: 'Today’s confusion is tomorrow’s confident answer.', fact: 'Pemphigus targets desmogleins within the epidermis; bullous pemphigoid targets the basement membrane zone, giving tense blisters.' },
  { id: 'q34', quote: 'Your knowledge is a garden. Water it a little each day.', fact: 'Vitamin D synthesis begins in the skin, when UVB converts 7-dehydrocholesterol to previtamin D3.' },
  { id: 'q35', quote: 'Great clinicians are made in the quiet hours like this one.', fact: 'The thinnest skin is on the eyelids; the thickest is on the soles of the feet.' },
  { id: 'q36', quote: 'Notice the details — they tell the story.', fact: 'Dermatophytes live on keratin, which is why tinea affects skin, hair and nails but not mucous membranes.' },
  { id: 'q37', quote: 'Progress, not perfection.', fact: 'Seborrhoeic keratoses often look “stuck on” and show milia-like cysts and comedo-like openings on dermoscopy.' },
  { id: 'q38', quote: 'Learn it well enough to explain it simply to a patient. Then you truly know it.', fact: 'Atopic dermatitis usually begins in infancy, on the cheeks and extensor surfaces, and later favours the flexures.' },
  { id: 'q39', quote: 'Your brain is the most powerful dermatoscope you own. Keep it sharp.', fact: 'Basal cell carcinoma is the most common skin cancer; classic signs include a pearly edge and arborising vessels.' },
  { id: 'q40', quote: 'Courage is opening the hard chapter anyway.', fact: 'Stevens–Johnson syndrome and toxic epidermal necrolysis are a spectrum, graded by how much body surface the skin detaches from.' },
  { id: 'q41', quote: 'The skin tells the story of the whole body. Every system you study helps you read it.', fact: 'Acanthosis nigricans — velvety darkening of the neck and folds — is often linked to insulin resistance.' },
  { id: 'q42', quote: 'Gentle persistence works. Ask any healing wound.', fact: 'Keloids grow beyond the original wound edges, while hypertrophic scars stay within them and often improve over time.' },
  { id: 'q43', quote: 'Today, choose depth over speed.', fact: 'Merkel cells sit in the basal layer and act as touch receptors; Merkel cell carcinoma is rare but aggressive.' },
  { id: 'q44', quote: 'You were made for work that helps people feel at home in their own skin.', fact: 'Vitiligo results from loss of melanocytes; repigmentation often starts around hair follicles, which hold a melanocyte reservoir.' },
  { id: 'q45', quote: 'Review is not repetition — it’s reinforcement.', fact: 'Lichen planus is remembered by the “six Ps”: purple, polygonal, planar, pruritic papules and plaques.' },
  { id: 'q46', quote: 'Look beneath the surface — in skin, and in yourself.', fact: 'Subcutaneous fat is not just padding: it insulates, stores energy and produces hormones such as leptin.' },
  { id: 'q47', quote: 'A focused hour beats a distracted day.', fact: 'Rosacea commonly affects the central face, with flushing, persistent redness, papules and pustules, and sometimes the eyes.' },
  { id: 'q48', quote: 'Your effort today becomes someone’s relief tomorrow.', fact: 'Scabies causes intense itching that is often worse at night, with burrows typically between the fingers and on the wrists.' },
  { id: 'q49', quote: 'Every question you get wrong today is one you’ll get right in clinic.', fact: 'Herpes zoster follows a dermatome because the virus reactivates in a single sensory ganglion.' },
  { id: 'q50', quote: 'Stay curious about the rare things — and confident about the common ones.', fact: 'Common things are common: eczema, acne, psoriasis and skin infections make up a large share of dermatology visits.' },
  { id: 'q51', quote: 'You are building expertise that lasts a lifetime. Lay the foundation well.', fact: 'The basement membrane zone anchors the epidermis to the dermis, with key proteins such as type VII collagen in its anchoring fibrils.' },
  { id: 'q52', quote: 'Be proud of the work no one sees.', fact: 'Apocrine glands open into hair follicles in the armpits and groin and become active at puberty.' },
  { id: 'q53', quote: 'Clear mind, clear diagnosis.', fact: 'Urticaria wheals typically last less than 24 hours each; a lesion that lasts longer suggests urticarial vasculitis.' },
  { id: 'q54', quote: 'Learning is your superpower. Use it gently but daily.', fact: 'Sebaceous glands are largest and most numerous on the face and scalp, and absent on the palms and soles.' },
  { id: 'q55', quote: 'Every page you read today brings a patient one step closer to the right answer.', fact: 'Dermatitis herpetiformis is an intensely itchy blistering rash linked to coeliac disease.' },
  { id: 'q56', quote: 'Bright ideas need protection too. Guard your study time.', fact: 'Broad-spectrum sunscreens protect against both UVA and UVB; SPF measures mainly UVB protection.' },
  { id: 'q57', quote: 'The finest details reward the most attentive minds.', fact: 'Nail pitting, onycholysis and “oil-drop” discolouration are classic nail signs of psoriasis.' },
  { id: 'q58', quote: 'You can do hard things — you’re already doing them.', fact: 'Hidradenitis suppurativa affects skin folds with painful nodules, abscesses and sinus tracts, and is often diagnosed late.' },
  { id: 'q59', quote: 'Think of today as one layer of a beautiful, strong skin.', fact: 'Tattoo ink stays because dermal macrophages take it up — and pass it on to new macrophages when they die.' },
  { id: 'q60', quote: 'Dr. is a title. Dermatologist is a calling. Keep answering it.', fact: 'Dermatology covers more than 3,000 recognised skin, hair and nail conditions.' },
];

/** Today's quote (local date), the same on every device. */
export function quoteForToday(d = new Date()): DailyQuote {
  const day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  return QUOTES[((day % QUOTES.length) + QUOTES.length) % QUOTES.length];
}
