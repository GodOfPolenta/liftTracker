// SPDX-License-Identifier: AGPL-3.0-or-later
// The points that matter for each exercise that has an animation: how to start, how to move, what to
// avoid. Written for this project, by the name of the exercise's icon (art.ts), so the user's own
// exercises have them too. The longer text of the catalog is separate.
import { iconSlug } from "./art";
import type { Locale } from "./i18n";

type Points = readonly [string, string, string];

export const HOW_TO: Record<string, Record<Locale, Points>> = {
  "ab-crunch-machine": {
    en: ["Lower back on the pad, feet behind the roller, hands on the handles", "Bring the ribs towards the hips by curling the trunk, not by pulling with the arms", "Hips stay on the seat; come back slowly"],
    it: ["Zona lombare sul cuscino, piedi dietro il rullo, mani sulle maniglie", "Avvicina le costole al bacino arrotondando il busto, senza tirare con le braccia", "Il bacino resta sul sedile; torna piano"],
  },
  "assisted-dip": {
    en: ["Loop the band across both handles, kneel on it, arms straight", "Go down until the elbows are at about 90 degrees, elbows pointing back", "Do not go deeper than that, and use a lighter band as you get stronger"],
    it: ["Elastico teso tra le due impugnature, ginocchia sopra, braccia distese", "Scendi con i gomiti indietro, finché sono piegati a circa 90 gradi", "Non scendere oltre, e passa a un elastico più leggero man mano che migliori"],
  },
  "assisted-pull-up": {
    en: ["Loop the band over the bar and stand in it with both feet, arms straight", "Pull the elbows down until the chin is over the bar", "Come down slowly, without swinging; step out of the band with care"],
    it: ["Elastico agganciato alla sbarra, tutti e due i piedi dentro, braccia distese", "Tira i gomiti in basso finché il mento supera la sbarra", "Scendi piano, senza oscillare, e togli i piedi dall'elastico con attenzione"],
  },
  "assisted-pull-up-machine": {
    en: ["Use the steps to get both knees on the pad; more weight means more help", "Start with the arms almost straight, pull the elbows down and to the sides", "Get your chin over the bar, then lower slowly; don't just drop down"],
    it: ["Sali dai gradini, entrambe le ginocchia sul cuscino; più peso vuol dire più aiuto", "Parti a braccia quasi distese, tira i gomiti in basso lungo i fianchi", "Mento sopra la sbarra, poi scendi piano senza lasciarti cadere sul cuscino"],
  },
  "back-squat": {
    en: ["Bar on the upper back, feet about shoulder width, toes slightly out", "Go down between your legs until the thighs are at least parallel to the floor", "Knees in line with the toes, back braced, whole foot on the floor"],
    it: ["Bilanciere in alto sulla schiena, piedi larghi come le spalle, punte un po' in fuori", "Scendi tra le gambe finché le cosce sono almeno parallele al pavimento", "Ginocchia in linea con le punte, schiena ferma, tutto il piede a terra"],
  },
  "barbell-curl": {
    en: ["Stand tall, palms up, hands at shoulder width", "Bend only the elbows and bring the bar towards the shoulders", "Keep your elbows by your sides and don't swing your torso"],
    it: ["In piedi, palmi in su, mani alla larghezza delle spalle", "Piega solo i gomiti e porta il bilanciere verso le spalle", "Gomiti fermi ai fianchi: non darti slancio con la schiena"],
  },
  "barbell-row": {
    en: ["Knees slightly bent, torso leaning well forward, back flat", "Pull the bar to the belly, elbows going back", "The torso stays still: if it rises, the weight is too much"],
    it: ["Ginocchia poco piegate, busto ben inclinato in avanti, schiena piatta", "Tira il bilanciere verso la pancia, portando i gomiti indietro", "Il busto resta fermo: se si alza, il peso è troppo"],
  },
  "bench-press": {
    en: ["Shoulder blades together and down, feet firm on the floor", "Lower the bar to the middle of the chest, forearms vertical", "Push up without lifting shoulders or hips from the bench"],
    it: ["Scapole vicine e basse, piedi ben piantati a terra", "Porta il bilanciere a metà petto, con gli avambracci verticali", "Spingi senza staccare spalle e sedere dalla panca"],
  },
  "bird-dog": {
    en: ["On hands and knees, hands under the shoulders, knees under the hips", "Stretch one arm and the opposite leg until they are in line with the back", "Hips level: do not arch the lower back"],
    it: ["A quattro zampe, mani sotto le spalle e ginocchia sotto le anche", "Allunga un braccio e la gamba opposta, in linea con la schiena", "Bacino fermo e in piano: non inarcare la zona lombare"],
  },
  "bulgarian-split-squat": {
    en: ["Back foot on the bench, front foot far enough forward", "Go straight down until the front thigh is about parallel to the floor", "Push with the front leg, its knee in line with the toes"],
    it: ["Piede dietro sulla panca, quello davanti abbastanza avanti", "Scendi in verticale finché la coscia davanti è circa parallela al pavimento", "Spingi con la gamba davanti, ginocchio in linea con la punta del piede"],
  },
  "cable-crunch": {
    en: ["Kneel with the rope beside your head", "Curl the back, bringing the ribs towards the hips", "Hips still: do not sit back on your heels and do not pull with the arms"],
    it: ["In ginocchio, con la corda ai lati della testa", "Arrotola la schiena, avvicinando le costole al bacino", "Bacino fermo: non sederti sui talloni e non tirare con le braccia"],
  },
  "cable-curl": {
    en: ["One step from the low pulley, palms up, elbows at your sides", "Bend only the elbows, the upper arms stay still", "Come down slowly, without leaning back or swinging"],
    it: ["A un passo dal cavo basso, palmi in su, gomiti ai fianchi", "Piega solo i gomiti, la parte alta del braccio resta ferma", "Scendi piano, senza inclinarti indietro o dondolare"],
  },
  "cable-fly": {
    en: ["One foot forward, torso leaning a little, elbows slightly bent", "Bring the hands together in front of the chest in a wide arc", "Open until you feel a chest stretch, keeping the same bend in your elbows"],
    it: ["Un piede avanti, busto un po' inclinato, gomiti leggermente piegati", "Unisci le mani davanti al petto con un arco ampio", "Torna finché senti il petto allungarsi, sempre con la stessa piega nei gomiti"],
  },
  "cable-glute-kickback": {
    en: ["Cuff on the ankle, hands on the machine, trunk leaning a little forward", "Push the leg back from the hip until you feel the glute squeeze", "Stop before the lower back arches; bring the leg back slowly"],
    it: ["Cavigliera alla caviglia, mani sulla macchina, busto un po' in avanti", "Spingi la gamba indietro partendo dall'anca, finché il gluteo è contratto", "Fermati prima di inarcare la schiena; riporta la gamba piano"],
  },
  "cable-lateral-raise": {
    en: ["Low pulley at your side, handle in the far hand", "Raise the arm sideways and a little forward, up to shoulder height", "Shoulder down and torso still, lower slowly"],
    it: ["Cavo basso di lato, maniglia nella mano più lontana", "Alza il braccio di lato e un po' in avanti, fino all'altezza della spalla", "Spalla bassa e busto fermo, scendi piano"],
  },
  "cable-pull-through": {
    en: ["Face away from the low pulley, rope between your legs, feet wide", "Hips back, back flat, knees soft: the hands go back between the legs", "Stand up by pushing the hips forward; the arms do not pull"],
    it: ["Spalle al cavo basso, corda tra le gambe, piedi larghi", "Bacino indietro, schiena piatta, ginocchia morbide: le mani vanno tra le gambe", "Torna su spingendo il bacino in avanti; le braccia non tirano"],
  },
  "cable-row-bench": {
    en: ["Knees a little bent, arms straight, back flat", "Pull the handle to the navel, elbows close to your sides", "The torso hardly moves: do not swing to lift more"],
    it: ["Ginocchia un po' piegate, braccia distese, schiena piatta", "Tira la maniglia verso l'ombelico, gomiti vicini ai fianchi", "Il busto quasi non si muove: non dondolare per tirare di più"],
  },
  "cable-wood-chop": {
    en: ["Stand side-on to the high pulley, feet wide, arms almost straight", "Turn trunk and hips together, bringing the hands down to the opposite knee", "Pivot on the ball of your back foot; come back slowly, then switch sides"],
    it: ["Di fianco al cavo alto, piedi larghi, braccia quasi distese", "Gira busto e bacino insieme, portando le mani verso il ginocchio opposto", "Il piede dietro ruota sull'avampiede; torna piano, poi cambia lato"],
  },
  "chest-supported-reverse-fly": {
    en: ["Chest on the incline bench, arms hanging, elbows slightly bent", "Open the arms to the sides up to shoulder height", "Chest stays on the bench: light weight, no swing"],
    it: ["Petto sulla panca inclinata, braccia che pendono, gomiti leggermente piegati", "Apri le braccia di lato fino all'altezza delle spalle", "Il petto resta appoggiato: peso leggero, niente slancio"],
  },
  "chest-supported-row": {
    en: ["Chest on the incline bench, arms hanging, palms facing each other", "Pull the elbows back towards the hips and bring the shoulder blades together", "Chest stays on the bench, arms fully stretched at the bottom"],
    it: ["Petto sulla panca inclinata, braccia che pendono, palmi uno verso l'altro", "Porta i gomiti indietro verso i fianchi e avvicina le scapole", "Il petto resta appoggiato, in basso le braccia si distendono del tutto"],
  },
  "chin-up": {
    en: ["Palms towards you, hands at shoulder width", "Pull the elbows down until the chin is over the bar", "Come down until the arms are straight, without swinging the legs"],
    it: ["Palmi verso di te, mani alla larghezza delle spalle", "Tira i gomiti in basso finché il mento supera la sbarra", "Scendi fino a braccia distese, senza oscillare con le gambe"],
  },
  "close-grip-bench-press": {
    en: ["Hands about shoulder-width apart; any narrower strains the wrists", "Lower the bar to the lower chest with the elbows near the body", "Push until the arms are straight, shoulders on the bench"],
    it: ["Mani circa alla larghezza delle spalle, non più strette, o i polsi soffrono", "Porta il bilanciere alla parte bassa del petto, gomiti vicini al corpo", "Spingi fino a distendere le braccia, spalle sulla panca"],
  },
  "close-grip-pulldown": {
    en: ["Thighs held under the pads, chest up, torso leaning back a little", "Pull the handle to the upper chest, elbows down near the body", "Let the arms stretch fully on the way up, without swinging"],
    it: ["Cosce bloccate, petto in fuori, busto appena inclinato indietro", "Tira la maniglia alla parte alta del petto, gomiti in basso vicino al corpo", "In salita distendi del tutto le braccia, senza oscillare"],
  },
  "curl-21": {
    en: ["7 reps from the bottom to halfway", "7 reps from halfway to the top, then 7 full ones, without a pause", "Keep your elbows by your sides and use a lighter weight than usual"],
    it: ["7 ripetizioni dal basso a metà", "7 da metà in alto, poi 7 complete, senza pausa", "Gomiti fermi ai fianchi, peso più leggero del solito"],
  },
  "dead-bug": {
    en: ["On your back, arms up, hips and knees at 90 degrees", "Stretch one arm back past your head and the opposite leg, close to the floor", "Lower back always pressed to the floor: if it lifts, stretch less"],
    it: ["A pancia in su, braccia in alto, anche e ginocchia a 90 gradi", "Allunga un braccio dietro la testa e la gamba opposta, vicino al pavimento", "Zona lombare sempre schiacciata a terra: se si stacca, allungati di meno"],
  },
  deadlift: {
    en: ["Bar over the middle of the foot, close to the shins, back flat", "Push the floor away, hips and shoulders rising together", "Bar always close to the legs; at the top stand straight, without leaning back"],
    it: ["Bilanciere sopra metà piede, vicino alle tibie, schiena piatta", "Spingi via il pavimento: bacino e spalle salgono insieme", "Bilanciere sempre vicino alle gambe; in alto resta dritto, senza inclinarti indietro"],
  },
  "diamond-push-up": {
    en: ["Hands close together under the chest", "Lower the chest to the hands, elbows near the body", "Body in one line, from head to heels"],
    it: ["Mani vicine tra loro, sotto il petto", "Porta il petto verso le mani, gomiti vicini al corpo", "Corpo in linea, dalla testa ai talloni"],
  },
  "dumbbell-bench-press": {
    en: ["Shoulder blades together, feet firm on the floor", "Lower the dumbbells beside the chest, forearms vertical", "Push up and slightly inwards, without banging them together"],
    it: ["Scapole vicine, piedi ben piantati a terra", "Porta i manubri ai lati del petto, avambracci verticali", "Spingi in alto e un po' verso l'interno, senza farli sbattere"],
  },
  "dumbbell-calf-raise": {
    en: ["Balls of your feet on the step, heels hanging off the edge", "Rise as high as you can and stop for a moment", "Lower the heels slowly below the step, knees almost straight"],
    it: ["Avampiedi sul gradino, talloni liberi", "Sali più in alto che puoi e fermati un attimo", "Scendi piano con i talloni sotto il gradino, ginocchia quasi distese"],
  },
  "dumbbell-curl": {
    en: ["Stand tall, palms facing forward", "Bend only the elbows and bring the dumbbells towards the shoulders", "Keep the elbows by your sides, lower slowly until the arms are straight"],
    it: ["In piedi, palmi in avanti", "Piega solo i gomiti e porta i manubri verso le spalle", "Gomiti fermi ai fianchi, scendi piano fino a distendere le braccia"],
  },
  "dumbbell-floor-press": {
    en: ["On your back with bent knees, dumbbells above the chest", "Go down until the upper arms rest gently on the floor, forearms vertical", "Stop for a moment, then push: do not bounce the elbows on the floor"],
    it: ["Sdraiati a terra con le ginocchia piegate, manubri sopra il petto", "Scendi piano finché i tricipiti toccano terra, avambracci verticali", "Fermati un attimo e poi spingi: non far rimbalzare i gomiti sul pavimento"],
  },
  "dumbbell-lunge": {
    en: ["Take a long step forward", "Go straight down until the back knee is just off the floor", "Push with the front heel to come back, torso upright"],
    it: ["Fai un passo lungo in avanti", "Scendi in verticale finché il ginocchio dietro sfiora il pavimento", "Spingi con il tallone del piede avanti per tornare, busto dritto"],
  },
  "dumbbell-reverse-lunge": {
    en: ["Take a long step back, on the ball of the foot", "Go straight down until the back knee is just off the floor", "Push with the front leg to come back, knee in line with the toes"],
    it: ["Fai un passo lungo indietro, appoggiando l'avampiede", "Scendi in verticale finché il ginocchio dietro sfiora il pavimento", "Torna su spingendo con la gamba davanti, ginocchio in linea con la punta"],
  },
  "dumbbell-romanian-deadlift": {
    en: ["Bend your knees slightly and keep that angle the whole time", "Push the hips back, dumbbells close to the legs", "Stop when the back of the thighs pulls: the back stays flat"],
    it: ["Ginocchia poco piegate, con un angolo che non cambia", "Porta il bacino indietro, manubri vicini alle gambe", "Fermati quando senti tirare dietro le cosce: la schiena resta piatta"],
  },
  "dumbbell-shrug": {
    en: ["Arms straight at your sides", "Lift the shoulders straight up towards the ears and stop for a moment", "Do not roll the shoulders and do not bend the elbows"],
    it: ["Braccia distese lungo i fianchi", "Alza le spalle in verticale verso le orecchie e fermati un attimo", "Non ruotare le spalle e non piegare i gomiti"],
  },
  "dumbbell-squat": {
    en: ["Dumbbells at your sides, feet about shoulder width", "Go down until the thighs are about parallel to the floor", "Chest up, knees in line with the toes, heels on the floor"],
    it: ["Manubri ai lati, piedi circa alla larghezza delle spalle", "Scendi finché le cosce sono circa parallele al pavimento", "Petto in alto, ginocchia in linea con le punte, talloni a terra"],
  },
  "elliptical-trainer": {
    en: ["Upright, whole foot on the pedal", "Push with the legs and use the arms too, pushing and pulling the handles", "Even rhythm, without leaning on the handles"],
    it: ["Busto dritto, tutto il piede sul pedale", "Spingi con le gambe e usa anche le braccia, spingendo e tirando le leve", "Ritmo regolare, senza appoggiarti alle leve"],
  },
  "ez-bar-curl": {
    en: ["Hands on the slanted parts of the bar, wrists straight", "Bend only the elbows and bring the bar towards the shoulders", "Keep your elbows by your sides and don't swing your torso"],
    it: ["Mani sulle parti inclinate del bilanciere, polsi dritti", "Piega solo i gomiti e porta il bilanciere verso le spalle", "Gomiti fermi ai fianchi: non darti slancio con la schiena"],
  },
  "face-pull": {
    en: ["Pulley at face height or a little higher, one end of the rope in each hand", "Pull towards the face, opening the hands beside the ears", "Elbows high and back, torso still"],
    it: ["Cavo all'altezza del viso o poco sopra, un capo della corda per mano", "Tira verso il viso, aprendo le mani ai lati delle orecchie", "Gomiti alti e indietro, busto fermo"],
  },
  "front-plank": {
    en: ["Elbows under the shoulders, on forearms and toes", "Tighten belly and glutes, body in one line", "Do not let the hips drop or rise, and keep breathing"],
    it: ["Gomiti sotto le spalle, appoggio su avambracci e punte dei piedi", "Stringi pancia e glutei, corpo in linea", "Non far cadere né alzare il bacino, e continua a respirare"],
  },
  "front-squat": {
    en: ["Bar on the front of the shoulders, elbows high", "Go straight down between your legs, torso upright", "If the elbows drop, the bar rolls forward: keep them up"],
    it: ["Bilanciere sulla parte davanti delle spalle, gomiti alti", "Scendi in verticale tra le gambe, busto dritto", "Se i gomiti scendono il bilanciere scivola avanti: tienili alti"],
  },
  "glute-bridge": {
    en: ["On your back, feet flat and close to the hips", "Push with the heels until knees, hips and shoulders are in one line", "Squeeze the glutes at the top: do not arch the lower back"],
    it: ["Sdraiati sulla schiena, piedi a terra vicini al sedere", "Spingi con i talloni finché ginocchia, bacino e spalle sono in linea", "In alto stringi i glutei: non inarcare la zona lombare"],
  },
  "goblet-squat": {
    en: ["Hold the weight close to the chest with both hands", "Go down between your legs, elbows inside the knees", "Chest up, heels on the floor"],
    it: ["Tieni il peso vicino al petto con due mani", "Scendi tra le gambe, gomiti all'interno delle ginocchia", "Petto in alto, talloni a terra"],
  },
  "hack-squat": {
    en: ["Back and hips against the pad, shoulders under the pads, feet well forward", "Go down in 2 seconds until the thighs are about parallel to the platform", "Push with the whole foot, heels down, without locking the knees at the top"],
    it: ["Schiena e bacino contro lo schienale, spalle sotto i cuscini, piedi ben avanti", "Scendi in 2 secondi finché le cosce sono circa parallele alla pedana", "Spingi con tutto il piede, talloni giù, senza bloccare le ginocchia in alto"],
  },
  "hammer-curl": {
    en: ["Palms facing the body, thumbs forward", "Bend only the elbows and bring the dumbbells towards the shoulders", "Do not turn the wrists and do not swing"],
    it: ["Palmi verso il corpo, pollici in avanti", "Piega solo i gomiti e porta i manubri verso le spalle", "Non ruotare i polsi e non darti slancio"],
  },
  "hanging-leg-raise": {
    en: ["Hang with straight arms, shoulders pulled slightly down", "Raise the legs at least to hip height, rolling the hips up", "Come down slowly, without swinging. Too hard? Bend the knees"],
    it: ["Appeso a braccia distese, spalle attive", "Alza le gambe almeno all'altezza delle anche, arrotolando il bacino", "Scendi piano, senza oscillare. Troppo difficile? Piega le ginocchia"],
  },
  "hip-abduction-machine": {
    en: ["Back against the rest, pads on the outside of the knees", "Push the knees outwards as far as you can without lifting the hips", "Come back slowly: the weights must not slam"],
    it: ["Schiena contro lo schienale, cuscini all'esterno delle ginocchia", "Spingi le ginocchia in fuori fin dove riesci senza alzare il bacino", "Torna piano: i pesi non devono sbattere"],
  },
  "hip-adduction-machine": {
    en: ["Back against the rest, pads on the inside of the knees", "Start only as wide as is comfortable for your groin", "Bring the knees together, hold for a moment, open slowly"],
    it: ["Schiena contro lo schienale, cuscini all'interno delle ginocchia", "Parti da un'apertura comoda, senza forzare l'inguine", "Avvicina le ginocchia, fermati un attimo, riapri piano"],
  },
  "hip-thrust": {
    en: ["Shoulder blades on the edge of the bench, padded bar on the hips", "Push with the heels until torso and thighs are in line", "At the top the shins are vertical: squeeze the glutes, do not arch the back"],
    it: ["Scapole sul bordo della panca, bilanciere con imbottitura sul bacino", "Spingi con i talloni finché busto e cosce sono in linea", "In alto le tibie sono verticali: stringi i glutei, non inarcare la schiena"],
  },
  "incline-barbell-press": {
    en: ["Bench at about 30 degrees, shoulder blades together", "Lower the bar to the upper chest, forearms vertical", "Push straight up, hips on the bench"],
    it: ["Panca a circa 30 gradi, scapole vicine", "Porta il bilanciere alla parte alta del petto, avambracci verticali", "Spingi in verticale, sedere sulla panca"],
  },
  "incline-dumbbell-press": {
    en: ["Bench at about 30 degrees, shoulder blades together", "Lower the dumbbells beside the upper chest", "Push up and slightly inwards, without arching the back"],
    it: ["Panca a circa 30 gradi, scapole vicine", "Porta i manubri ai lati della parte alta del petto", "Spingi in alto e un po' verso l'interno, senza inarcare la schiena"],
  },
  "incline-treadmill-walk": {
    en: ["Set speed and incline so that you can still talk", "Upright, natural steps, arms swinging", "Do not hold the handles: holding on takes away much of the work"],
    it: ["Scegli velocità e pendenza che ti lasciano ancora parlare", "Busto dritto, passo naturale, braccia che oscillano", "Non reggerti alle maniglie: toglie buona parte del lavoro"],
  },
  "jammer-chest-press": {
    en: ["Handles at chest height, shoulder blades together against the bench", "Push up and forward until the arms are almost straight", "Come back slowly, without letting the shoulders slip forward"],
    it: ["Impugnature all'altezza del petto, scapole vicine contro la panca", "Spingi in alto e in avanti fino ad avere le braccia quasi distese", "Torna piano, senza far scivolare avanti le spalle"],
  },
  "jammer-incline-press": {
    en: ["Back rest steep, handles at the height of the upper chest", "Push forward and up until the arms are almost straight", "Shoulder blades against the pad, feet flat, come back slowly"],
    it: ["Schienale ben inclinato, impugnature all'altezza della parte alta del petto", "Spingi in avanti e in alto finché le braccia sono quasi distese", "Scapole contro lo schienale, piedi a terra, torna indietro piano"],
  },
  "jammer-leg-press": {
    en: ["Back and hips flat against the seat, feet at shoulder width", "Bend the knees to about 90 degrees", "Push with the whole foot, without locking the knees at the end"],
    it: ["Schiena e bacino ben appoggiati, piedi alla larghezza delle spalle", "Piega le ginocchia fino a circa 90 gradi", "Spingi con tutto il piede, senza bloccare le ginocchia alla fine"],
  },
  "jammer-row": {
    en: ["Torso leaning forward, back flat, arms straight", "Pull the elbows back and bring the shoulder blades together", "Torso still, let the arms stretch on the way back"],
    it: ["Busto inclinato in avanti, schiena piatta, braccia distese", "Porta i gomiti indietro e avvicina le scapole", "Busto fermo, al ritorno lascia distendere le braccia"],
  },
  "jammer-shoulder-press": {
    en: ["Handles at shoulder height, one foot forward, belly tight", "Push up until the arms are almost straight, following the arc of the levers", "Do not arch the back to finish the push"],
    it: ["Impugnature all'altezza delle spalle, un piede avanti, pancia contratta", "Spingi in alto fino ad avere le braccia quasi distese, seguendo l'arco delle leve", "Non inarcare la schiena per finire la spinta"],
  },
  "landmine-180": {
    en: ["End of the bar in both hands, arms almost straight, feet wide", "Swing it from one hip to the other in an arc in front of you", "Feet planted, let the hips turn a little; don't force the twist from your lower back"],
    it: ["Punta del bilanciere con due mani, braccia quasi distese, piedi larghi", "Portalo da un fianco all'altro con un arco davanti a te", "Piedi fermi, il bacino ruota un po': non forzare la torsione con la zona lombare"],
  },
  "landmine-row": {
    en: ["Astride the bar, hips back, back flat", "Pull the handle to the belly, elbows near the body", "Torso still, arms fully stretched at the bottom"],
    it: ["A cavallo del bilanciere, bacino indietro, schiena piatta", "Tira la maniglia verso la pancia, gomiti vicini al corpo", "Busto fermo, in basso le braccia si distendono del tutto"],
  },
  "lat-pulldown": {
    en: ["Thighs held under the pads, chest up, hands wider than the shoulders", "Pull the bar to the upper chest, elbows down", "Let the arms stretch fully on the way up, without swinging"],
    it: ["Cosce bloccate, petto in fuori, mani più larghe delle spalle", "Tira la barra alla parte alta del petto, gomiti verso il basso", "In salita distendi del tutto le braccia, senza oscillare"],
  },
  "lateral-raise": {
    en: ["Elbows slightly bent, dumbbells at your sides", "Raise the arms sideways and a little forward, up to shoulder height", "No swing: if you need it, the weight is too much"],
    it: ["Gomiti leggermente piegati, manubri ai lati", "Alza le braccia di lato e un po' in avanti, fino all'altezza delle spalle", "Niente slancio: se ti serve, il peso è troppo"],
  },
  "leg-extension": {
    en: ["Knees in line with the machine's pivot, roller just above the feet", "Straighten the legs and stop for a moment at the top", "Come down slowly, hips on the seat"],
    it: ["Ginocchia in linea con il perno, rullo appena sopra i piedi", "Distendi le gambe e fermati un attimo in alto", "Scendi piano, sedere sul sedile"],
  },
  "leg-press-45": {
    en: ["Back and hips flat on the pad, feet as wide as the hips", "Go down in 2 seconds until the knees are at about 90 degrees", "If the lower back lifts off the pad you are going too low; do not lock the knees"],
    it: ["Schiena e bacino ben appoggiati, piedi larghi come le anche", "Scendi in 2 secondi finché le ginocchia sono a circa 90 gradi", "Se il bacino si stacca stai scendendo troppo; non bloccare le ginocchia"],
  },
  "low-to-high-cable-fly": {
    en: ["Low pulleys, one foot forward, palms facing ahead, elbows a little bent", "Bring the hands up and together in front of the upper chest, in a wide arc", "Go back slowly, keeping the same bend in your elbows and your trunk still"],
    it: ["Cavi bassi, un piede avanti, palmi in avanti, gomiti poco piegati", "Porta le mani in alto e insieme davanti alla parte alta del petto, con un arco ampio", "Torna piano, gomiti sempre con la stessa piega, busto fermo"],
  },
  "lying-leg-curl": {
    en: ["Face down, knees in line with the pivot, roller above the heels", "Bend the knees as far as you can", "Hips stay on the bench, come down slowly"],
    it: ["A pancia in giù, ginocchia in linea con il perno, rullo sopra i talloni", "Piega le ginocchia più che puoi", "Il bacino resta sulla panca, scendi piano"],
  },
  "machine-chest-press": {
    en: ["Set the seat so the handles are at the middle of the chest", "Shoulder blades on the pad, push until the arms are almost straight", "Come back slowly, elbows a little lower than the shoulders"],
    it: ["Regola la seduta: impugnature all'altezza di metà petto", "Scapole contro lo schienale, spingi finché le braccia sono quasi distese", "Torna indietro piano, gomiti un po' più bassi delle spalle"],
  },
  "machine-leg-extension": {
    en: ["Knees in line with the pivot of the machine, roller just above the feet", "Lift until the legs are straight and hold for a moment", "Come down slowly, hips on the seat"],
    it: ["Ginocchia in linea con il perno della macchina, rullo appena sopra i piedi", "Alza finché le gambe sono distese e fermati un attimo", "Scendi piano, con il bacino sul sedile"],
  },
  "machine-lying-leg-curl": {
    en: ["Knees just off the pad, in line with the pivot; roller just above the heels", "Bring the heels towards the glutes, hips down on the pad", "Lower slowly until the legs are almost straight"],
    it: ["Ginocchia appena fuori dal cuscino, in linea col perno; rullo sopra i talloni", "Porta i talloni verso i glutei, bacino appoggiato al cuscino", "Scendi piano finché le gambe sono quasi distese"],
  },
  "machine-row": {
    en: ["Chest against the pad for the whole set, arms straight", "Pull the elbows back beside your trunk and bring the shoulder blades together", "Let the weight go back slowly, shoulders down"],
    it: ["Petto contro il cuscino per tutta la serie, braccia distese", "Tira i gomiti indietro accanto al busto e avvicina le scapole", "Lascia tornare il peso piano, spalle basse"],
  },
  "machine-shoulder-press": {
    en: ["Handles at chin height, back against the pad", "Push up until the arms are almost straight, without shrugging", "Come down slowly to chin height, forearms vertical"],
    it: ["Impugnature all'altezza del mento, schiena contro lo schienale", "Spingi in alto finché le braccia sono quasi distese, senza alzare le spalle", "Scendi piano fino al mento, avambracci verticali"],
  },
  "one-arm-dumbbell-row": {
    en: ["One hand and one knee on the bench, back flat", "Pull the elbow back towards the hip", "Shoulders level: do not turn the torso to pull more"],
    it: ["Una mano e un ginocchio sulla panca, schiena piatta", "Porta il gomito indietro verso il fianco", "Spalle in piano: non ruotare il busto per tirare di più"],
  },
  "one-arm-triceps-extension": {
    en: ["Arm up beside the head, belly tight", "Lower the dumbbell behind the head by bending only the elbow", "Upper arm still, back not arched"],
    it: ["Braccio in alto accanto alla testa, pancia contratta", "Porta il manubrio dietro la testa piegando solo il gomito", "La parte alta del braccio resta ferma, schiena non inarcata"],
  },
  "overhead-cable-triceps": {
    en: ["Face away from the pulley, one foot forward, elbows beside your head", "Straighten the arms up and forward", "Only the forearms move: elbows still, back not arched"],
    it: ["Spalle al cavo, un piede avanti, gomiti ai lati della testa", "Distendi le braccia in alto e in avanti", "Si muovono solo gli avambracci: gomiti fermi, schiena non inarcata"],
  },
  "overhead-dumbbell-extension": {
    en: ["Both palms under the upper plates, dumbbell above the head", "Bend only the elbows and lower the dumbbell behind the head", "Elbows forward and still, stomach tight: do not arch your back"],
    it: ["Palmi sotto i dischi superiori, manubrio sopra la testa", "Piega solo i gomiti e fai scendere il manubrio dietro la testa", "Gomiti in avanti e fermi, pancia stretta: non inarcare la schiena"],
  },
  "overhead-press": {
    en: ["Bar on the front of the shoulders, at collarbone height, glutes and abs tight", "Press straight up, chin back so the bar passes close to the face, then head forward again", "At the top, bar over mid-foot, back not arched; lower it to the shoulders every rep"],
    it: ["Bilanciere sulle spalle, all'altezza delle clavicole, glutei e addominali contratti", "Spingi in verticale, mento indietro per far passare il bilanciere, poi testa di nuovo avanti", "In alto, bilanciere sopra metà piede e schiena non inarcata; riportalo sempre sulle spalle"],
  },
  "pallof-press": {
    en: ["Stand side-on to the cable, pulley at chest height, hands at your chest", "Press the hands straight ahead and hold for a moment", "Hips and shoulders keep facing ahead: do not let the cable turn you; then change side"],
    it: ["Di fianco al cavo, carrucola all'altezza del petto, mani al petto", "Spingi le mani dritte in avanti e resta così un attimo", "Bacino e spalle guardano avanti: non farti girare dal cavo; poi cambia lato"],
  },
  "parallel-bar-knee-raise": {
    en: ["Forearms on the pads, back against the pad, shoulders down", "Bring the knees up above the hips and curl the pelvis a little", "Come down slowly, without swinging the legs"],
    it: ["Avambracci sui cuscinetti, schiena appoggiata, spalle basse", "Porta le ginocchia sopra l'altezza delle anche e arrotola un po' il bacino", "Scendi piano, senza dondolare le gambe"],
  },
  "pec-deck-fly": {
    en: ["Hands at chest height, elbows slightly bent and held at that angle", "Close the arms in front of you, as in a hug", "Open slowly until the arms are in line with the shoulders, no further"],
    it: ["Mani all'altezza del petto, gomiti un po' piegati e sempre uguali", "Chiudi le braccia davanti a te, come in un abbraccio", "Riapri piano finché le braccia sono in linea con le spalle, non oltre"],
  },
  "plank-to-push-up": {
    en: ["Start in a plank on your forearms, feet a little apart", "Place one hand on the floor, then the other, and straighten your arms", "Keep your hips as still as you can; alternate which arm goes first"],
    it: ["Parti dal plank sugli avambracci, piedi un po' larghi", "Appoggia una mano, poi l'altra, e distendi le braccia", "Bacino più fermo possibile; cambia il braccio che comincia"],
  },
  "preacher-curl": {
    en: ["Back of the arms flat on the pad, armpits close to its edge", "Lower slowly until the arms are almost straight", "Bend the elbows without lifting them from the pad"],
    it: ["Retro delle braccia ben appoggiato, ascelle vicine al bordo", "Scendi piano fino ad avere le braccia quasi distese", "Piega i gomiti senza staccarli dall'appoggio"],
  },
  "pull-up": {
    en: ["Palms facing each other, arms straight, chest up", "Pull the elbows down until the chin passes the hands", "Come down until the arms are straight, without swinging"],
    it: ["Palmi uno verso l'altro, braccia distese, petto in fuori", "Tira i gomiti in basso finché il mento supera le mani", "Scendi fino a braccia distese, senza oscillare"],
  },
  "pull-up-bar": {
    en: ["Palms forward, hands a little wider than the shoulders", "Pull the elbows down until the chin is over the bar", "Come down until the arms are straight, without swinging"],
    it: ["Palmi in avanti, mani un po' più larghe delle spalle", "Tira i gomiti in basso finché il mento supera la sbarra", "Scendi fino a braccia distese, senza oscillare"],
  },
  "push-up": {
    en: ["Hands a little wider than the shoulders, body in one line", "Lower the chest almost to the floor, elbows at about 45 degrees from the body", "Do not let the hips drop"],
    it: ["Mani un po' più larghe delle spalle, corpo in linea", "Porta il petto quasi a terra, gomiti a circa 45 gradi dal corpo", "Non far cadere il bacino"],
  },
  "reverse-pec-deck": {
    en: ["Chest against the pad, handles at shoulder height, elbows a little bent", "Open the arms until they are in line with the shoulders", "Shoulders away from the ears: use a light weight"],
    it: ["Petto contro il cuscino, impugnature all'altezza delle spalle, gomiti morbidi", "Apri le braccia finché sono in linea con le spalle", "Spalle lontane dalle orecchie: usa un peso leggero"],
  },
  "ring-dip": {
    en: ["Straight arms, rings close to the body and still", "Go down with control until the elbows are at about 90 degrees", "First learn to hold the rings still at the top, then go down"],
    it: ["Braccia distese, anelli vicini al corpo e fermi", "Scendi con controllo finché i gomiti sono a circa 90 gradi", "Impara prima a tenere fermi gli anelli in alto, poi scendi"],
  },
  "ring-pull-up": {
    en: ["Rings low enough to keep the feet on the floor, arms straight", "Pull with the arms and the back, the legs help as little as possible", "Come down slowly, in 3 to 5 seconds, using the legs only if you need to"],
    it: ["Anelli abbastanza bassi da tenere i piedi a terra, braccia distese", "Tira con braccia e schiena, le gambe aiutano il meno possibile", "Scendi piano, in 3-5 secondi, usando le gambe solo se serve"],
  },
  "ring-push-up": {
    en: ["Rings just off the floor, body in one line", "Go down keeping the rings close to the chest", "Push up until the arms are straight, without letting the rings drift apart"],
    it: ["Anelli poco sopra il pavimento, corpo in linea", "Scendi tenendo gli anelli vicini al petto", "Spingi fino a distendere le braccia, senza far aprire gli anelli"],
  },
  "ring-row": {
    en: ["Hang under the rings with straight arms, body in one line", "Pull the chest to the rings, bringing the shoulder blades together", "The more horizontal you are, the harder it is"],
    it: ["Sotto gli anelli a braccia distese, corpo in linea", "Porta il petto agli anelli, avvicinando le scapole", "Più il corpo è orizzontale, più è difficile"],
  },
  "romanian-deadlift": {
    en: ["Bend your knees slightly and keep that angle the whole time", "Push the hips back, bar close to the legs", "Stop when the back of the thighs pulls: the back stays flat"],
    it: ["Ginocchia poco piegate, con un angolo che non cambia", "Porta il bacino indietro, bilanciere vicino alle gambe", "Fermati quando senti tirare dietro le cosce: la schiena resta piatta"],
  },
  "rope-pushdown": {
    en: ["Elbows at your sides, torso leaning a little", "Straighten the arms and open the rope at the bottom", "Only the forearms move: elbows still"],
    it: ["Gomiti ai fianchi, busto appena inclinato", "Distendi le braccia e apri la corda in basso", "Si muovono solo gli avambracci: gomiti fermi"],
  },
  "rowing-machine": {
    en: ["Push with your legs first, then lean back, and finally pull with your arms", "Return in the reverse order: arms, torso, legs", "Back straight, the return slower than the pull"],
    it: ["Prima spingono le gambe, poi il busto va indietro, per ultime tirano le braccia", "Al ritorno l'ordine contrario: braccia, busto, gambe", "Schiena dritta, ritorno più lento della tirata"],
  },
  "seated-cable-row": {
    en: ["Knees slightly bent, back straight, arms stretched", "Pull the handle to the belly and bring the shoulder blades together", "The torso stays still: do not swing back"],
    it: ["Ginocchia poco piegate, schiena dritta, braccia distese", "Tira la maniglia alla pancia e avvicina le scapole", "Il busto resta fermo: non andare indietro con lo slancio"],
  },
  "seated-calf-raise": {
    en: ["Balls of the feet on the step, pad on the thighs just above the knees", "Let the heels go below the step, then rise as high as you can", "Hold at the top for a moment, no bouncing at the bottom"],
    it: ["Avampiedi sul gradino, cuscino sulle cosce appena sopra le ginocchia", "Lascia scendere i talloni sotto il gradino, poi sali più in alto che puoi", "Fermati un attimo in alto e non rimbalzare in basso"],
  },
  "seated-dumbbell-press": {
    en: ["Back against the bench, dumbbells beside the shoulders, elbows a little forward", "Push up until the arms are straight", "Lower to shoulder height, without arching the back"],
    it: ["Schiena contro la panca, manubri ai lati delle spalle, gomiti un po' in avanti", "Spingi in alto fino a distendere le braccia", "Scendi all'altezza delle spalle, senza inarcare la schiena"],
  },
  "seated-leg-curl": {
    en: ["Knees in line with the pivot, thighs held down by the pad", "Pull the heels down and back under the seat", "Let the legs come up slowly until they are almost straight"],
    it: ["Ginocchia in linea con il perno, cosce tenute ferme dal cuscino", "Porta i talloni in basso e indietro, sotto il sedile", "Lascia risalire le gambe piano, finché sono quasi distese"],
  },
  "side-plank": {
    en: ["Elbow under the shoulder, legs straight", "Lift the hips until the body is in one line", "Do not let the hips drop or turn, and keep breathing"],
    it: ["Gomito sotto la spalla, gambe distese", "Alza il bacino finché il corpo è in linea", "Non far cadere né ruotare il bacino, e continua a respirare"],
  },
  "single-arm-pulldown": {
    en: ["Thighs under the pads, arm almost straight, shoulder stretched upwards", "Pull the elbow down to your side, towards the hip", "Do not twist the trunk; let the arm go up slowly, then change side"],
    it: ["Cosce sotto i cuscini, braccio quasi disteso, spalla allungata verso l'alto", "Tira il gomito in basso lungo il fianco, verso l'anca", "Non girare il busto; lascia risalire piano, poi cambia lato"],
  },
  "single-leg-glute-bridge": {
    en: ["On your back, one foot on the floor, the other leg raised", "Push with the heel until torso and thigh are in line", "Hips level: squeeze the glute, do not arch the back"],
    it: ["A pancia in su, un piede a terra, l'altra gamba sollevata", "Spingi con il tallone finché busto e coscia sono in linea", "Bacino in piano: stringi il gluteo, non inarcare la schiena"],
  },
  "skull-crusher": {
    en: ["On your back, arms up, elbows at shoulder width", "Lower the bar towards the forehead or just behind it", "Only the forearms move: elbows still and not flaring out"],
    it: ["Sdraiati sulla panca, braccia in alto, gomiti alla larghezza delle spalle", "Porta il bilanciere verso la fronte o poco dietro", "Si muovono solo gli avambracci: gomiti fermi, senza allargarli"],
  },
  "smith-machine-bench-press": {
    en: ["Bench placed so that the bar comes down on the lower half of the chest", "Shoulder blades back, forearms upright, elbows at about 45 to 60 degrees", "Touch lightly, push up without bouncing; safety stops at chest height"],
    it: ["Panca messa in modo che la sbarra scenda sulla metà bassa del petto", "Scapole indietro, avambracci dritti, gomiti a circa 45-60 gradi dal busto", "Sfiora il petto e spingi senza rimbalzo; fermi di sicurezza all'altezza del petto"],
  },
  "smith-machine-incline-press": {
    en: ["Backrest at 30 to 45 degrees, bar in line with the upper chest", "Bring the bar down to the upper chest, forearms upright", "Push up without lifting the back; safety stops at chest height"],
    it: ["Schienale a 30-45 gradi, sbarra in linea con la parte alta del petto", "Porta la sbarra alla parte alta del petto, avambracci dritti", "Spingi senza staccare la schiena; fermi di sicurezza all'altezza del petto"],
  },
  "smith-machine-squat": {
    en: ["Feet shoulder-width apart, just ahead of the bar; set the stops just below your lowest point", "Go down until thighs are parallel to the floor, knees in line with toes", "Push through the whole foot, back firm; do not lock the knees"],
    it: ["Piedi larghi come le spalle, un po' davanti alla sbarra; fermi appena sotto il punto più basso", "Scendi fino a cosce parallele a terra, ginocchia in linea con le punte", "Spingi con tutto il piede, schiena salda; non bloccare le ginocchia"],
  },
  "split-squat": {
    en: ["Stagger your feet, one well in front of the other, and keep them there", "Go straight down until the back knee is just off the floor", "Weight on the front leg, knee in line with the toes"],
    it: ["Piedi fermi, uno ben davanti all'altro", "Scendi in verticale finché il ginocchio dietro sfiora il pavimento", "Peso sulla gamba davanti, ginocchio in linea con la punta"],
  },
  "stair-climber": {
    en: ["Whole foot on the step, push down through the heel", "Trunk almost upright, hands only resting on the rails", "Start slowly: if you have to lean on the rails, lower the speed"],
    it: ["Tutto il piede sul gradino, spingi con il tallone", "Busto quasi dritto, mani solo appoggiate ai corrimano", "Parti piano: se devi reggerti ai corrimano, abbassa la velocità"],
  },
  "standing-calf-machine": {
    en: ["Shoulders under the pads, balls of the feet on the step", "Heels below the step, then up as high as you can", "Knees almost straight and still: only the ankles move"],
    it: ["Spalle sotto i cuscini, avampiedi sul gradino", "Talloni sotto il gradino, poi su più in alto che puoi", "Ginocchia quasi distese e ferme: si muovono solo le caviglie"],
  },
  "stationary-bike": {
    en: ["Saddle height: with the pedal at its lowest the knee stays a little bent", "Ball of the foot on the pedal, knees in line with the feet", "Still hips, light hands: if you rock from side to side, lower the saddle"],
    it: ["Altezza della sella: con il pedale in basso il ginocchio resta un po' piegato", "Avampiede sul pedale, ginocchia in linea con i piedi", "Bacino fermo, mani leggere: se dondoli di lato abbassa la sella"],
  },
  "straight-arm-pulldown": {
    en: ["Arms almost straight in front of you, torso leaning a little", "Pull the bar to the thighs in an arc", "Keep the slight bend at the elbows the same, torso still"],
    it: ["Braccia quasi distese davanti a te, busto un po' inclinato", "Porta la barra alle cosce con un arco", "Gomiti appena piegati, sempre allo stesso modo, busto fermo"],
  },
  superman: {
    en: ["Face down, arms stretched ahead", "Lift arms, chest and legs a little and hold for two seconds", "Look at the floor: do not force the neck or go too high"],
    it: ["A pancia in giù, braccia distese in avanti", "Solleva di poco braccia, petto e gambe e tieni due secondi", "Guarda il pavimento: non forzare il collo e non salire troppo"],
  },
  "treadmill-run": {
    en: ["Look ahead, shoulders loose, elbows at about 90 degrees", "Short, quick steps: the foot lands under you, not far in front", "Do not hold the handles; step off only when the belt has stopped"],
    it: ["Guarda avanti, spalle morbide, gomiti a circa 90 gradi", "Passi corti e rapidi: il piede arriva sotto di te, non troppo avanti", "Non reggerti alle maniglie; scendi solo a nastro fermo"],
  },
  "treadmill-walk": {
    en: ["Upright, eyes ahead, arms swinging", "Land on the heel, roll over the foot and push off with the toes", "Do not hold the handles; for more effort raise the speed or the incline"],
    it: ["Busto dritto, sguardo avanti, braccia che oscillano", "Appoggia il tallone, fai la rullata e spingi con le dita", "Non reggerti alle maniglie; per faticare di più alza velocità o pendenza"],
  },
  "triceps-dip": {
    en: ["Straight arms, shoulders low, torso leaning a little forward", "Go down until the elbows are at about 90 degrees, keeping them close", "If the front of the shoulder hurts, go down less"],
    it: ["Braccia distese, spalle basse, busto un po' in avanti", "Scendi finché i gomiti sono a circa 90 gradi, tenendoli vicini", "Se fa male davanti alla spalla, scendi di meno"],
  },
  "triceps-pushdown": {
    en: ["Elbows at your sides, torso leaning a little", "Push the bar down until the arms are straight", "Only the forearms move: elbows still"],
    it: ["Gomiti ai fianchi, busto appena inclinato", "Spingi la barra in basso fino a distendere le braccia", "Si muovono solo gli avambracci: gomiti fermi"],
  },
  "weighted-back-extension": {
    en: ["Pad just below the hips, weight held to the chest", "Go down bending at the hips, back flat", "Come up until the body is in one line, no further"],
    it: ["Cuscino appena sotto le anche, peso tenuto al petto", "Scendi piegandoti alle anche, schiena piatta", "Risali finché il corpo è in linea, non oltre"],
  },
};

/** The points of an exercise in a language, or none when it has no animation. */
export function howTo(exercise: Parameters<typeof iconSlug>[0], locale: Locale, gym = false): readonly string[] {
  const slug = iconSlug(exercise, gym);
  return (slug && HOW_TO[slug]?.[locale]) || [];
}
