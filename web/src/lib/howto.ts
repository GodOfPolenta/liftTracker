// SPDX-License-Identifier: AGPL-3.0-or-later
// The points that matter for each exercise that has an animation: how to start, how to move, what to
// avoid. Written for this project, by the name of the exercise's icon (art.ts), so the user's own
// exercises have them too. The longer text of the catalog is separate.
import { iconSlug } from "./art";
import type { Locale } from "./i18n";

/** Three points, plus one first for equipment that few know. */
type Points = readonly [string, string, string, ...string[]];

export const HOW_TO: Record<string, Record<Locale, Points>> = {
  "ab-crunch-machine": {
    en: ["Lower back on the pad, feet behind the roller, hands on the handles", "Bring the ribs towards the hips by curling the trunk, not by pulling with the arms", "Hips stay on the seat; come back slowly"],
    it: ["Zona lombare sul cuscino, piedi dietro il rullo, mani sulle maniglie", "Avvicina le costole al bacino arrotondando il busto, senza tirare con le braccia", "Il bacino resta sul sedile; torna piano"],
  },
  "ab-wheel-rollout": {
    en: ["Kneel on a mat and hold the wheel under your shoulders with straight arms", "Roll the wheel forward: hips and arms move forward together, abs tight", "Go only as far as you can without your lower back sagging; pull back with your abs"],
    it: ["In ginocchio su un tappetino, tieni la ruota sotto le spalle a braccia distese", "Fai rotolare la ruota in avanti: bacino e braccia avanzano insieme, addominali contratti", "Fermati prima che la zona lombare ceda; torna indietro con gli addominali"],
  },
  "arnold-press": {
    en: ["Sit with your back supported, dumbbells in front of the shoulders, palms towards you", "Press up as you open the elbows to the sides and turn the palms forward", "Come down turning the palms towards you again; do not arch your lower back"],
    it: ["Siediti con la schiena appoggiata, manubri davanti alle spalle, palmi verso di te", "Spingi in alto mentre apri i gomiti e giri i palmi in avanti", "Scendi girando di nuovo i palmi verso di te; non inarcare la zona lombare"],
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
  "band-biceps-curl": {
    en: ["Stand on the band, one end in each hand, palms forward, arms almost straight", "Bend your elbows and bring your hands towards your shoulders", "Keep your elbows by your sides and your trunk still; come down slowly"],
    it: ["In piedi sull'elastico, un capo per mano, palmi in avanti, braccia quasi distese", "Piega i gomiti e porta le mani verso le spalle", "Tieni i gomiti ai fianchi e il busto fermo; scendi piano"],
  },
  "band-chest-press": {
    en: ["Band around your upper back, under your armpits, one end in each hand, one foot forward", "Push your hands forward at chest height until your arms are almost straight", "Come back slowly until your hands are beside your chest; keep your shoulders low"],
    it: ["Elastico dietro la schiena, sotto le ascelle, un capo per mano e un piede avanti", "Spingi le mani in avanti all'altezza del petto finché le braccia sono quasi distese", "Torna piano finché le mani sono ai lati del petto; tieni le spalle basse"],
  },
  "band-external-rotation": {
    en: ["Anchor the band at elbow height, stand side-on and hold it with the hand further away", "Elbow bent at your side: turn your forearm outwards, away from your belly", "Keep your elbow at your side and your trunk still; come back slowly"],
    it: ["Fissa l'elastico all'altezza del gomito, mettiti di fianco e tienilo con la mano più lontana", "Gomito piegato al fianco: ruota l'avambraccio verso l'esterno, allontanandolo dalla pancia", "Tieni il gomito al fianco e il busto fermo; torna piano"],
  },
  "band-good-morning": {
    en: ["Stand on one end of a loop band and pass the other behind your neck, onto your shoulders", "Push your hips back and lean forward, knees slightly bent, back straight", "Stop when you feel a stretch at the back of your thighs, then bring your hips forward"],
    it: ["Piedi su un capo dell'elastico ad anello, l'altro capo dietro il collo, sulle spalle", "Porta indietro il bacino e inclina il busto, ginocchia appena piegate, schiena dritta", "Fermati quando senti tirare dietro le cosce, poi riporta avanti il bacino"],
  },
  "band-lat-pulldown": {
    en: ["Loop the band over a high bar and kneel down, one end in each hand, arms up", "Pull your elbows down to your sides until your hands are beside your shoulders", "Do not lean back to help; let your arms go up again slowly"],
    it: ["Elastico sopra una sbarra alta: in ginocchio, un capo per mano, braccia in alto", "Tira i gomiti in basso verso i fianchi finché le mani sono accanto alle spalle", "Non inclinarti indietro per aiutarti; fai risalire le braccia piano"],
  },
  "band-lateral-raise": {
    en: ["Stand on the band, arms by your sides, one end in each hand, palms facing in", "Raise your arms out to the sides, a little in front of you, up to shoulder height", "Elbows slightly bent, shoulders low; come down slowly without swinging"],
    it: ["In piedi sull'elastico, braccia lungo i fianchi, un capo per mano, palmi verso le cosce", "Alza le braccia ai lati, un po' davanti a te, fino all'altezza delle spalle", "Gomiti appena piegati, spalle basse; scendi piano, senza slancio"],
  },
  "band-overhead-triceps": {
    en: ["Anchor the band low behind you; hold it behind your head, elbows up, one foot forward", "Straighten your arms up and forward, moving only your forearms", "Keep your elbows still beside your head; bend them again slowly"],
    it: ["Elastico fissato in basso dietro di te, mani dietro la testa, gomiti in alto, un piede avanti", "Distendi le braccia in alto e in avanti, muovendo solo gli avambracci", "Tieni i gomiti fermi ai lati della testa; piegali di nuovo piano"],
  },
  "band-pull-apart": {
    en: ["Hold the band in front of you at shoulder height, palms down, arms almost straight", "Open your arms to the sides until the band touches your chest", "Keep your shoulders low, away from your ears; come back slowly"],
    it: ["Tieni l'elastico davanti a te all'altezza delle spalle, palmi in giù, braccia quasi distese", "Apri le braccia verso l'esterno finché l'elastico tocca il petto", "Tieni le spalle basse, lontane dalle orecchie; torna piano"],
  },
  "band-shoulder-press": {
    en: ["Stand on the band and hold the ends at your shoulders, palms forward", "Press up until your arms are almost straight above your shoulders", "Do not arch your lower back; come down slowly to your shoulders"],
    it: ["In piedi sull'elastico, tieni i capi all'altezza delle spalle, palmi in avanti", "Spingi in alto finché le braccia sono quasi distese sopra le spalle", "Non inarcare la zona lombare; scendi piano fino alle spalle"],
  },
  "band-squat": {
    en: ["Stand on the band, feet a little wider than your shoulders, ends held at your shoulders", "Sit back and down until your thighs are parallel to the floor, knees in line with your toes", "Keep your heels down and your back straight; push up until you stand tall"],
    it: ["In piedi sull'elastico, piedi un po' più larghi delle spalle, capi all'altezza delle spalle", "Porta indietro il bacino e scendi a cosce parallele a terra, ginocchia in linea con le punte", "Talloni a terra e schiena dritta; spingi fino a tornare in piedi"],
  },
  "barbell-curl": {
    en: ["Stand tall, palms up, hands at shoulder width", "Bend only the elbows and bring the bar towards the shoulders", "Keep your elbows by your sides and don't swing your torso"],
    it: ["In piedi, palmi in su, mani alla larghezza delle spalle", "Piega solo i gomiti e porta il bilanciere verso le spalle", "Gomiti fermi ai fianchi: non darti slancio con la schiena"],
  },
  "barbell-row": {
    en: ["Knees slightly bent, torso leaning well forward, back flat", "Pull the bar to the belly, elbows going back", "The torso stays still: if it rises, the weight is too much"],
    it: ["Ginocchia poco piegate, busto ben inclinato in avanti, schiena piatta", "Tira il bilanciere verso la pancia, portando i gomiti indietro", "Il busto resta fermo: se si alza, il peso è troppo"],
  },
  "bench-dip": {
    en: ["Hands on the edge of the bench beside your hips, knees bent, feet flat on the floor", "Lower your hips close to the bench, elbows pointing straight back", "Stop before your shoulders hurt or roll forward; push up until your arms are almost straight"],
    it: ["Mani sul bordo della panca accanto ai fianchi, ginocchia piegate, piedi a terra", "Scendi con il bacino vicino alla panca, gomiti puntati all'indietro", "Fermati prima che le spalle facciano male o vadano avanti; risali fino a braccia quasi distese"],
  },
  "bench-press": {
    en: ["Shoulder blades together and down, feet firm on the floor", "Lower the bar to the middle of the chest, forearms vertical", "Push up without lifting shoulders or hips from the bench"],
    it: ["Scapole vicine e basse, piedi ben piantati a terra", "Porta il bilanciere a metà petto, con gli avambracci verticali", "Spingi senza staccare spalle e sedere dalla panca"],
  },
  "bent-arm-dumbbell-pullover": {
    en: ["Lie across the bench, shoulder blades on it, dumbbell held in both hands above your chest", "Lower it in an arc behind your head until your upper arms are in line with your trunk", "Keep the same bend in your elbows; bring it back above your chest"],
    it: ["Sdraiati di traverso sulla panca, scapole appoggiate, manubrio a due mani sopra il petto", "Scendi ad arco dietro la testa finché le braccia sono in linea con il busto", "Tieni i gomiti piegati sempre allo stesso modo; riporta il manubrio sopra il petto"],
  },
  "bicycle-crunch": {
    en: ["Lie on your back, shoulder blades off the floor, fingertips beside your ears", "Turn your chest and bring one elbow towards the opposite knee while the other leg stretches out", "Switch sides slowly; keep your lower back down and do not pull on your head"],
    it: ["Sdraiati sulla schiena, scapole sollevate, dita accanto alle orecchie", "Ruota il petto e porta un gomito verso il ginocchio opposto, mentre stendi l'altra gamba", "Cambia lato lentamente; tieni la zona lombare a terra e non tirare la testa con le mani"],
  },
  "bird-dog": {
    en: ["On hands and knees, hands under the shoulders, knees under the hips", "Stretch one arm and the opposite leg until they are in line with the back", "Hips level: do not arch the lower back"],
    it: ["A quattro zampe, mani sotto le spalle e ginocchia sotto le anche", "Allunga un braccio e la gamba opposta, in linea con la schiena", "Bacino fermo e in piano: non inarcare la zona lombare"],
  },
  "bodyweight-calf-raise": {
    en: ["Balls of your feet on a step, heels off the edge, hands on a support", "Rise onto your toes as high as you can and pause at the top", "Go down slowly until your heels are lower than the step; do not bounce"],
    it: ["Avampiedi su un gradino, talloni fuori dal bordo, mani su un appoggio", "Sali sulle punte più in alto che puoi e fermati un attimo in cima", "Scendi piano finché i talloni sono più bassi del gradino; non rimbalzare"],
  },
  "bodyweight-reverse-lunge": {
    en: ["Stand with your feet hip-width apart and your hands on your hips", "Take a long step back and lower your back knee until it is close to the floor", "Front foot flat, trunk upright; push with your front leg to come back"],
    it: ["In piedi, piedi larghi come il bacino, mani sui fianchi", "Fai un passo lungo indietro e scendi finché il ginocchio dietro è vicino al pavimento", "Piede davanti tutto a terra, busto dritto; torna spingendo con la gamba davanti"],
  },
  "bodyweight-squat": {
    en: ["Feet about shoulder-width apart, toes turned out a little", "Sit back and down, knees in line with your toes; bring your arms forward for balance", "Keep your heels on the floor and chest up; go only as low as you can with a flat back"],
    it: ["Piedi larghi circa quanto le spalle, punte un po' in fuori", "Scendi portando indietro il bacino, ginocchia in linea con le punte, braccia avanti", "Talloni a terra e petto alto; scendi solo finché la schiena resta piatta"],
  },
  "box-jump": {
    en: ["Stand close to a sturdy box, bend your hips and knees and swing your arms back", "Swing your arms forward, jump and land softly with your whole feet on the box", "Stand up straight, then step down one foot at a time"],
    it: ["Mettiti vicino a un box stabile, piega anche e ginocchia e porta indietro le braccia", "Slancia le braccia in avanti, salta e atterra morbido, con i piedi ben appoggiati sul box", "Raddrizzati, poi scendi un piede alla volta"],
  },
  "box-squat": {
    en: ["Bar on your upper back, feet wider than your hips, a stable box behind you", "Move your hips back and sit down slowly; do not drop onto the box", "Keep your muscles tight for a moment, then push with your feet and stand up"],
    it: ["Bilanciere sulla parte alta della schiena, piedi più larghi dei fianchi, box stabile dietro", "Porta indietro il bacino e siediti lentamente; non lasciarti cadere sul box", "Resta in tensione un attimo, poi spingi con i piedi e alzati"],
  },
  "bulgarian-split-squat": {
    en: ["Back foot on the bench, front foot far enough forward", "Go straight down until the front thigh is about parallel to the floor", "Push with the front leg, its knee in line with the toes"],
    it: ["Piede dietro sulla panca, quello davanti abbastanza avanti", "Scendi in verticale finché la coscia davanti è circa parallela al pavimento", "Spingi con la gamba davanti, ginocchio in linea con la punta del piede"],
  },
  burpee: {
    en: ["Squat down, put your hands on the floor and jump or step your feet back", "Do a push-up with your body in a straight line, then bring your feet back in", "Jump up with your arms overhead and land softly with bent knees"],
    it: ["Scendi in squat, mani a terra, e porta indietro i piedi con un salto o uno alla volta", "Fai un piegamento con il corpo in linea, poi riporta avanti i piedi", "Salta con le braccia in alto e atterra morbido, a ginocchia piegate"],
  },
  "butterfly-stretch": {
    en: ["Sit on the floor with the soles of your feet together and your hands on your feet", "Let your knees go down and lean forward from your hips, with a long back", "Do not push or bounce your knees; hold for 15 to 30 seconds"],
    it: ["Siediti a terra con le piante dei piedi unite e le mani sui piedi", "Lascia scendere le ginocchia e inclinati in avanti dalle anche, con la schiena dritta", "Non spingere e non molleggiare con le ginocchia; resta da 15 a 30 secondi"],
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
  "cable-hip-adduction": {
    en: ["Side-on to the low pulley, ankle cuff on the leg nearer to it, hold on to the machine", "Start with your leg out to the side; bring your foot across in front of the standing leg", "Keep your hips and trunk still; let your leg go out again slowly"],
    it: ["Di fianco alla carrucola bassa, cavigliera alla gamba più vicina, tieniti alla macchina", "Parti con la gamba aperta e porta il piede davanti alla gamba d'appoggio, incrociandola", "Tieni fermi il bacino e il busto; lascia riaprire la gamba piano"],
  },
  "cable-internal-rotation": {
    en: ["Pulley at elbow height; stand side-on and hold the handle with the hand nearer to it", "Elbow bent at your side: turn your forearm inwards until it is in front of your belly", "Keep your elbow at your side and your trunk still; come back slowly"],
    it: ["Carrucola all'altezza del gomito; mettiti di fianco e prendi la maniglia con la mano più vicina", "Gomito piegato al fianco: ruota l'avambraccio verso l'interno fin davanti alla pancia", "Tieni il gomito al fianco e il busto fermo; torna piano"],
  },
  "cable-lateral-raise": {
    en: ["Low pulley at your side, handle in the far hand", "Raise the arm sideways and a little forward, up to shoulder height", "Shoulder down and torso still, lower slowly"],
    it: ["Cavo basso di lato, maniglia nella mano più lontana", "Alza il braccio di lato e un po' in avanti, fino all'altezza della spalla", "Spalla bassa e busto fermo, scendi piano"],
  },
  "cable-pull-through": {
    en: ["Face away from the low pulley, rope between your legs, feet wide", "Hips back, back flat, knees soft: the hands go back between the legs", "Stand up by pushing the hips forward; the arms do not pull"],
    it: ["Spalle al cavo basso, corda tra le gambe, piedi larghi", "Bacino indietro, schiena piatta, ginocchia morbide: le mani vanno tra le gambe", "Torna su spingendo il bacino in avanti; le braccia non tirano"],
  },
  "cable-rear-delt-fly": {
    en: ["Pulleys a little above your shoulders; take each handle with the opposite hand", "Open your arms out to the sides at shoulder height until they are in line with your shoulders", "Keep your elbows slightly bent and your trunk still; come back slowly"],
    it: ["Carrucole un po' sopra le spalle; impugna ogni maniglia con la mano opposta", "Apri le braccia ai lati, all'altezza delle spalle, finché sono in linea con le spalle", "Tieni i gomiti appena piegati e il busto fermo; torna piano"],
  },
  "cable-row-bench": {
    en: ["Knees a little bent, arms straight, back flat", "Pull the handle to the navel, elbows close to your sides", "The torso hardly moves: do not swing to lift more"],
    it: ["Ginocchia un po' piegate, braccia distese, schiena piatta", "Tira la maniglia verso l'ombelico, gomiti vicini ai fianchi", "Il busto quasi non si muove: non dondolare per tirare di più"],
  },
  "cable-wood-chop": {
    en: ["Stand side-on to the high pulley, feet wide, arms almost straight", "Turn trunk and hips together, bringing the hands down to the opposite knee", "Pivot on the ball of your back foot; come back slowly, then switch sides"],
    it: ["Di fianco al cavo alto, piedi larghi, braccia quasi distese", "Gira busto e bacino insieme, portando le mani verso il ginocchio opposto", "Il piede dietro ruota sull'avampiede; torna piano, poi cambia lato"],
  },
  "cat-stretch": {
    en: ["On hands and knees, hands under your shoulders, knees under your hips", "Tuck your pelvis under, round your back upwards and let your head hang", "Hold for 15 to 30 seconds, breathing slowly, then come back to a flat back"],
    it: ["In ginocchio con le mani a terra, mani sotto le spalle e ginocchia sotto le anche", "Avvicina il pube all'ombelico, incurva la schiena verso l'alto e lascia scendere la testa", "Resta da 15 a 30 secondi respirando lentamente, poi torna con la schiena dritta"],
  },
  "chest-dip": {
    en: ["Arms almost straight on the parallel bars, torso leaning forward from the start", "Go down leaning further forward, elbows a little out, until you feel the chest stretch", "Stop with the upper arms about parallel to the floor; push up without swinging the legs"],
    it: ["Braccia quasi distese sulle parallele, busto inclinato in avanti fin dall'inizio", "Scendi inclinandoti di più in avanti, gomiti un po' in fuori, finché senti il petto allungarsi", "Fermati con la parte alta delle braccia quasi orizzontale; risali senza dondolare le gambe"],
  },
  "chest-supported-reverse-fly": {
    en: ["Chest on the incline bench, arms hanging, elbows slightly bent", "Open the arms to the sides up to shoulder height", "Chest stays on the bench: light weight, no swing"],
    it: ["Petto sulla panca inclinata, braccia che pendono, gomiti leggermente piegati", "Apri le braccia di lato fino all'altezza delle spalle", "Il petto resta appoggiato: peso leggero, niente slancio"],
  },
  "chest-supported-row": {
    en: ["Chest on the incline bench, arms hanging, palms facing each other", "Pull the elbows back towards the hips and bring the shoulder blades together", "Chest stays on the bench, arms fully stretched at the bottom"],
    it: ["Petto sulla panca inclinata, braccia che pendono, palmi uno verso l'altro", "Porta i gomiti indietro verso i fianchi e avvicina le scapole", "Il petto resta appoggiato, in basso le braccia si distendono del tutto"],
  },
  "chest-supported-t-bar-row": {
    en: ["Chest on the pad, feet on the footrests, palms facing your feet, arms almost straight", "Pull your elbows up and back until your hands are beside your lower ribs", "Keep your chest on the pad; lower slowly until your arms are almost straight"],
    it: ["Petto sul cuscino, piedi sulle pedane, palmi verso i piedi e braccia quasi distese", "Tira i gomiti in alto e indietro finché le mani sono ai lati delle ultime costole", "Tieni il petto sul cuscino; abbassa piano il peso finché le braccia sono quasi distese"],
  },
  "childs-pose": {
    en: ["On hands and knees, knees apart, big toes close together", "Sit back on your heels and lower your chest between your thighs, arms stretched forward", "Rest your forehead on the floor; hold for 15 to 30 seconds and breathe slowly"],
    it: ["In ginocchio con le mani a terra, ginocchia larghe e alluci vicini", "Siediti sui talloni e abbassa il petto tra le cosce, con le braccia distese in avanti", "Appoggia la fronte a terra; resta da 15 a 30 secondi e respira lentamente"],
  },
  "chin-up": {
    en: ["Palms towards you, hands at shoulder width", "Pull the elbows down until the chin is over the bar", "Come down until the arms are straight, without swinging the legs"],
    it: ["Palmi verso di te, mani alla larghezza delle spalle", "Tira i gomiti in basso finché il mento supera la sbarra", "Scendi fino a braccia distese, senza oscillare con le gambe"],
  },
  clamshell: {
    en: ["Lie on your side, knees bent, feet together, band just above your knees", "Open your upper knee as far as you can, keeping your feet together", "Your pelvis stays still and does not roll back; close slowly"],
    it: ["Sdraiati su un fianco, ginocchia piegate, piedi uniti, elastico appena sopra le ginocchia", "Apri il ginocchio di sopra finché riesci, tenendo i piedi uniti", "Il bacino resta fermo e non ruota indietro; richiudi piano"],
  },
  "close-grip-bench-press": {
    en: ["Hands about shoulder-width apart; any narrower strains the wrists", "Lower the bar to the lower chest with the elbows near the body", "Push until the arms are straight, shoulders on the bench"],
    it: ["Mani circa alla larghezza delle spalle, non più strette, o i polsi soffrono", "Porta il bilanciere alla parte bassa del petto, gomiti vicini al corpo", "Spingi fino a distendere le braccia, spalle sulla panca"],
  },
  "close-grip-pulldown": {
    en: ["Thighs held under the pads, chest up, torso leaning back a little", "Pull the handle to the upper chest, elbows down near the body", "Let the arms stretch fully on the way up, without swinging"],
    it: ["Cosce bloccate, petto in fuori, busto appena inclinato indietro", "Tira la maniglia alla parte alta del petto, gomiti in basso vicino al corpo", "In salita distendi del tutto le braccia, senza oscillare"],
  },
  "concentration-curl": {
    en: ["Sit with legs apart, upper arm against the inner thigh, free hand on the other leg", "Bend the elbow and bring the dumbbell towards the shoulder", "Keep torso and upper arm still; lower slowly, then switch sides"],
    it: ["Siediti a gambe larghe, parte alta del braccio sull'interno coscia, altra mano sull'altra gamba", "Piega il gomito e porta il manubrio verso la spalla", "Busto e parte alta del braccio fermi; scendi piano, poi cambia lato"],
  },
  "cross-body-hammer-curl": {
    en: ["Stand with a dumbbell in each hand, palms facing your body", "Bend one elbow and bring the dumbbell across your chest towards the opposite shoulder", "Keep your thumb up and your elbow at your side; lower slowly, then change arm"],
    it: ["In piedi, un manubrio per mano, palmi verso il corpo", "Piega un gomito e porta il manubrio davanti al petto, verso la spalla opposta", "Tieni il pollice in alto e il gomito al fianco; scendi piano, poi cambia braccio"],
  },
  "cross-body-shoulder-stretch": {
    en: ["Bring one arm across your chest, almost straight, at shoulder height", "With the other hand, just above the elbow, bring it closer to your chest", "Keep the shoulder low and your trunk still; hold for 15 to 30 seconds, then change arm"],
    it: ["Porta un braccio davanti al petto, quasi disteso, all'altezza delle spalle", "Con l'altra mano, appena sopra il gomito, avvicinalo al petto", "Tieni la spalla bassa e il busto fermo; resta da 15 a 30 secondi, poi cambia braccio"],
  },
  crunch: {
    en: ["Lie on your back with bent knees, fingertips beside your ears, elbows open", "Lift only your head and shoulder blades: the ribs come towards the hips", "Keep your lower back on the floor and do not pull on your head"],
    it: ["Sdraiati sulla schiena a ginocchia piegate, dita accanto alle orecchie, gomiti aperti", "Solleva solo testa e scapole: le costole si avvicinano al bacino", "Tieni la zona lombare a terra e non tirare la testa con le mani"],
  },
  "curl-21": {
    en: ["7 reps from the bottom to halfway", "7 reps from halfway to the top, then 7 full ones, without a pause", "Keep your elbows by your sides and use a lighter weight than usual"],
    it: ["7 ripetizioni dal basso a metà", "7 da metà in alto, poi 7 complete, senza pausa", "Gomiti fermi ai fianchi, peso più leggero del solito"],
  },
  "curtsy-lunge": {
    en: ["Step one foot back and across behind the other, landing on the ball of that foot", "Go down until your back knee is close to the floor; the front foot stays flat", "Hips and chest keep facing forward; push on your front foot to come back"],
    it: ["Fai un passo indietro con un piede e incrocialo dietro l'altro, appoggiando l'avampiede", "Scendi finché il ginocchio dietro è vicino al pavimento; il piede davanti resta tutto a terra", "Bacino e petto restano rivolti in avanti; spingi sul piede davanti per tornare"],
  },
  "dead-bug": {
    en: ["On your back, arms up, hips and knees at 90 degrees", "Stretch one arm back past your head and the opposite leg, close to the floor", "Lower back always pressed to the floor: if it lifts, stretch less"],
    it: ["A pancia in su, braccia in alto, anche e ginocchia a 90 gradi", "Allunga un braccio dietro la testa e la gamba opposta, vicino al pavimento", "Zona lombare sempre schiacciata a terra: se si stacca, allungati di meno"],
  },
  deadlift: {
    en: ["Bar over the middle of the foot, close to the shins, back flat", "Push the floor away, hips and shoulders rising together", "Bar always close to the legs; at the top stand straight, without leaning back"],
    it: ["Bilanciere sopra metà piede, vicino alle tibie, schiena piatta", "Spingi via il pavimento: bacino e spalle salgono insieme", "Bilanciere sempre vicino alle gambe; in alto resta dritto, senza inclinarti indietro"],
  },
  "decline-bench-press": {
    en: ["Hook your legs under the rollers and lie down, bar above the shoulders", "Lower the bar to the lower chest, elbows at about 45 to 60 degrees from the torso", "Press up without bouncing; use safety stops or ask someone to spot you"],
    it: ["Blocca le gambe sotto i rulli e sdraiati, bilanciere sopra le spalle", "Porta il bilanciere alla parte bassa del petto, gomiti a circa 45-60 gradi dal busto", "Spingi senza rimbalzo; usa i fermi di sicurezza o fatti assistere"],
  },
  "decline-push-up": {
    en: ["Feet on a bench, hands on the floor a little wider than your shoulders, body in one line", "Bend your elbows until your chest is close to the floor, then push back up", "Do not let your hips sag; this is harder, so learn normal push-ups first"],
    it: ["Piedi su una panca, mani a terra un po' più larghe delle spalle, corpo in linea", "Piega i gomiti finché il petto è vicino al pavimento, poi spingi e risali", "Non far cedere il bacino; impara prima i piegamenti a terra, questo è più difficile"],
  },
  "diamond-push-up": {
    en: ["Hands close together under the chest", "Lower the chest to the hands, elbows near the body", "Body in one line, from head to heels"],
    it: ["Mani vicine tra loro, sotto il petto", "Porta il petto verso le mani, gomiti vicini al corpo", "Corpo in linea, dalla testa ai talloni"],
  },
  "doorway-chest-stretch": {
    en: ["Stand in a doorway, forearms on the door frame, elbows at shoulder height", "With one foot in front, move your whole body forward until your chest stretches", "Do not arch your lower back or raise your shoulders; hold for 15 to 30 seconds"],
    it: ["Mettiti nel vano di una porta, avambracci sugli stipiti, gomiti all'altezza delle spalle", "Con un piede davanti, porta avanti tutto il corpo finché senti allungarsi il petto", "Non inarcare la zona lombare e non alzare le spalle; resta da 15 a 30 secondi"],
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
  "dumbbell-fly": {
    en: ["Lie on the bench, dumbbells above the chest, palms facing each other, elbows a little bent", "Open your arms in a wide arc until you feel the chest stretch", "Bring your arms back along the same arc, same bend in the elbows; use a light weight"],
    it: ["Sdraiati sulla panca, manubri sopra il petto, palmi uno verso l'altro, gomiti poco piegati", "Apri le braccia con un arco ampio finché senti il petto allungarsi", "Richiudi con lo stesso arco, gomiti sempre con la stessa piega; usa un peso leggero"],
  },
  "dumbbell-front-raise": {
    en: ["Stand tall, dumbbells in front of the thighs, elbows a little bent", "Raise your arms in front of you up to shoulder height", "Lower slowly; do not lean back or swing"],
    it: ["In piedi, manubri davanti alle cosce, gomiti poco piegati", "Solleva le braccia davanti a te fino all'altezza delle spalle", "Scendi piano; non inclinarti indietro e non dondolare"],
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
  "dumbbell-step-up": {
    en: ["Whole foot on the step, dumbbells by your sides", "Lean forward a little and stand up by pushing with the leg on the step", "Do not push off with the foot on the floor; come down slowly, then switch sides"],
    it: ["Tutto il piede sul gradino, manubri lungo i fianchi", "Inclinati un po' in avanti e sali spingendo con la gamba sul gradino", "Non darti la spinta con il piede a terra; scendi piano, poi cambia lato"],
  },
  "dumbbell-triceps-kickback": {
    en: ["Knee and hand on the bench, back flat, dumbbell in the free hand, upper arm level by your side", "Extend your elbow until your arm is almost straight behind you", "Move only your forearm: your upper arm stays still; bend your elbow again slowly"],
    it: ["Ginocchio e mano sulla panca, schiena dritta, manubrio nella mano libera, gomito alto al fianco", "Distendi il gomito finché il braccio è quasi dritto dietro di te", "Muovi solo l'avambraccio: la parte alta del braccio resta ferma; piega di nuovo il gomito piano"],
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
  "farmers-walk": {
    en: ["Pick the weights up from the floor with a flat back, as in a deadlift", "Walk with short, steady steps, torso upright, shoulders level", "Keep breathing and do not let the weights swing; stop before your grip gives way"],
    it: ["Solleva i pesi da terra con la schiena piatta, come in uno stacco", "Cammina a passi corti e regolari, busto dritto, spalle alla stessa altezza", "Continua a respirare e non far oscillare i pesi; fermati prima che ceda la presa"],
  },
  "figure-four-stretch": {
    en: ["Lie on your back, knees bent, one ankle on the other thigh close to the knee", "Hold the thigh underneath with both hands and bring it towards your chest", "Head and shoulders stay on the floor; hold for 15 to 30 seconds, then change side"],
    it: ["Sdraiati sulla schiena a ginocchia piegate, una caviglia sull'altra coscia, vicino al ginocchio", "Prendi con entrambe le mani la coscia che sta sotto e portala verso il petto", "Testa e spalle restano a terra; resta da 15 a 30 secondi, poi cambia lato"],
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
  "glute-kickback": {
    en: ["On hands and knees, hands under your shoulders, knees under your hips", "Keep the knee bent and push the sole of your foot up towards the ceiling", "Stop when your thigh is in line with your trunk; do not arch your lower back"],
    it: ["A quattro zampe, mani sotto le spalle, ginocchia sotto il bacino", "Con il ginocchio piegato, spingi la pianta del piede verso il soffitto", "Fermati quando la coscia è in linea con il busto; non inarcare la zona lombare"],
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
  "high-cable-curl": {
    en: ["Stand between two pulleys at shoulder height, arms out to the sides, palms up", "Bend your elbows and bring your hands towards the sides of your head", "Keep your upper arms still at shoulder height; straighten your arms slowly"],
    it: ["In piedi tra due carrucole all'altezza delle spalle, braccia aperte ai lati, palmi in alto", "Piega i gomiti e porta le mani verso i lati della testa", "Tieni ferma la parte alta delle braccia, all'altezza delle spalle; distendi le braccia piano"],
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
  "incline-dumbbell-curl": {
    en: ["Sit back on an incline bench, arms hanging straight down, palms facing each other", "Bend only the elbows, turning the palms up as you lift", "Lower until the arms are almost straight; do not let the elbows move forward"],
    it: ["Schiena appoggiata alla panca inclinata, braccia che pendono dritte, palmi uno verso l'altro", "Piega solo i gomiti, girando i palmi in su durante la salita", "Scendi fino a braccia quasi distese; i gomiti non vanno in avanti"],
  },
  "incline-dumbbell-fly": {
    en: ["Bench at 30 degrees, dumbbells above your shoulders, palms facing in, elbows slightly bent", "Open your arms to the sides until your hands are level with your shoulders", "Keep the same slight bend in your elbows; close your arms again as in a hug"],
    it: ["Panca a circa 30 gradi, manubri sopra le spalle, palmi uno verso l'altro, gomiti poco piegati", "Apri le braccia ai lati finché le mani sono all'altezza delle spalle", "Tieni i gomiti piegati sempre allo stesso modo; richiudi le braccia come in un abbraccio"],
  },
  "incline-dumbbell-press": {
    en: ["Bench at about 30 degrees, shoulder blades together", "Lower the dumbbells beside the upper chest", "Push up and slightly inwards, without arching the back"],
    it: ["Panca a circa 30 gradi, scapole vicine", "Porta i manubri ai lati della parte alta del petto", "Spingi in alto e un po' verso l'interno, senza inarcare la schiena"],
  },
  "incline-push-up": {
    en: ["Hands on the edge of a bench, a little wider than your shoulders, body in one line", "Bend your elbows until your chest is close to the edge, then push back up", "Do not let your hips sag; a higher support makes it easier"],
    it: ["Mani sul bordo di una panca, un po' più larghe delle spalle, corpo in linea", "Piega i gomiti finché il petto è vicino al bordo, poi spingi e risali", "Non far cedere il bacino; con un appoggio più alto è più facile"],
  },
  "incline-treadmill-walk": {
    en: ["Set speed and incline so that you can still talk", "Upright, natural steps, arms swinging", "Do not hold the handles: holding on takes away much of the work"],
    it: ["Scegli velocità e pendenza che ti lasciano ancora parlare", "Busto dritto, passo naturale, braccia che oscillano", "Non reggerti alle maniglie: toglie buona parte del lavoro"],
  },
  "inverted-row": {
    en: ["Hang under a fixed bar just below waist height, heels on the floor, body in one line", "Pull your chest to the bar and bring your shoulder blades together", "Keep your hips up and go down slowly; a higher bar makes it easier"],
    it: ["Appeso a una sbarra fissa poco più bassa della vita, talloni a terra, corpo in linea", "Tira il petto verso la sbarra e avvicina le scapole", "Non far cedere il bacino e scendi piano; con la sbarra più alta è più facile"],
  },
  "jammer-chest-press": {
    en: ["Jammer arms are two lever arms fixed to a rack, loaded with plates", "Handles at chest height, shoulder blades together against the bench", "Push up and forward until the arms are almost straight", "Come back slowly, without letting the shoulders slip forward"],
    it: ["I jammer arms sono due bracci a leva fissati al rack, da caricare con i dischi", "Impugnature all'altezza del petto, scapole vicine contro la panca", "Spingi in alto e in avanti fino ad avere le braccia quasi distese", "Torna piano, senza far scivolare avanti le spalle"],
  },
  "jammer-incline-press": {
    en: ["Jammer arms are two lever arms fixed to a rack, loaded with plates", "Back rest steep, handles at the height of the upper chest", "Push forward and up until the arms are almost straight", "Shoulder blades against the pad, feet flat, come back slowly"],
    it: ["I jammer arms sono due bracci a leva fissati al rack, da caricare con i dischi", "Schienale ben inclinato, impugnature all'altezza della parte alta del petto", "Spingi in avanti e in alto finché le braccia sono quasi distese", "Scapole contro lo schienale, piedi a terra, torna indietro piano"],
  },
  "jammer-leg-press": {
    en: ["Jammer arms are two lever arms fixed to a rack, loaded with plates", "Back and hips flat against the seat, feet at shoulder width", "Bend the knees to about 90 degrees", "Push with the whole foot, without locking the knees at the end"],
    it: ["I jammer arms sono due bracci a leva fissati al rack, da caricare con i dischi", "Schiena e bacino ben appoggiati, piedi alla larghezza delle spalle", "Piega le ginocchia fino a circa 90 gradi", "Spingi con tutto il piede, senza bloccare le ginocchia alla fine"],
  },
  "jammer-row": {
    en: ["Jammer arms are two lever arms fixed to a rack, loaded with plates", "Torso leaning forward, back flat, arms straight", "Pull the elbows back and bring the shoulder blades together", "Torso still, let the arms stretch on the way back"],
    it: ["I jammer arms sono due bracci a leva fissati al rack, da caricare con i dischi", "Busto inclinato in avanti, schiena piatta, braccia distese", "Porta i gomiti indietro e avvicina le scapole", "Busto fermo, al ritorno lascia distendere le braccia"],
  },
  "jammer-shoulder-press": {
    en: ["Jammer arms are two lever arms fixed to a rack, loaded with plates", "Handles at shoulder height, one foot forward, belly tight", "Push up until the arms are almost straight, following the arc of the levers", "Do not arch the back to finish the push"],
    it: ["I jammer arms sono due bracci a leva fissati al rack, da caricare con i dischi", "Impugnature all'altezza delle spalle, un piede avanti, pancia contratta", "Spingi in alto fino ad avere le braccia quasi distese, seguendo l'arco delle leve", "Non inarcare la schiena per finire la spinta"],
  },
  "jump-squat": {
    en: ["Stand with your feet shoulder-width apart, toes slightly out", "Squat down with your arms back, then jump straight up, swinging them forward", "Land softly on the balls of your feet, bend your knees and find your balance again"],
    it: ["In piedi, piedi larghi come le spalle, punte leggermente in fuori", "Scendi in squat con le braccia indietro, poi salta in alto portandole in avanti", "Atterra morbido sull'avampiede, piega le ginocchia e ritrova l'equilibrio"],
  },
  "jumping-jack": {
    en: ["Stand with your feet together and your arms by your sides", "Jump your feet apart while your arms go up, then jump back to the start", "Land softly on the balls of your feet with your knees slightly bent"],
    it: ["In piedi, piedi uniti e braccia lungo i fianchi", "Salta aprendo le gambe mentre alzi le braccia, poi salta e torna come all'inizio", "Atterra morbido sull'avampiede, con le ginocchia appena piegate"],
  },
  "kettlebell-clean": {
    en: ["Swing the kettlebell back between your legs, hips back and back flat", "Snap your hips forward and guide it up close to your body", "Slide your hand through the handle so that it lands softly on the forearm, elbow by your ribs"],
    it: ["Slancia la kettlebell indietro tra le gambe, bacino indietro e schiena piatta", "Porta il bacino avanti con decisione e guidala in alto, vicino al corpo", "Infila la mano nella maniglia: la palla si appoggia piano all'avambraccio, gomito al fianco"],
  },
  "kettlebell-deadlift": {
    en: ["Kettlebell between your feet: push your hips back, back flat, and grip it with straight arms", "Push the floor away and bring your hips forward until you stand tall", "Lower it by pushing your hips back; do not round your back"],
    it: ["Kettlebell tra i piedi: porta indietro il bacino, schiena piatta, e afferrala a braccia distese", "Spingi via il pavimento e porta avanti il bacino fino ad avere il busto dritto", "Torna giù portando indietro il bacino; non curvare la schiena"],
  },
  "kettlebell-goblet-squat": {
    en: ["Hold the kettlebell by the sides of the handle, close to your chest, elbows down", "Sit down between your legs, knees in line with your toes", "Keep your heels on the floor and your chest up; push up with your whole foot"],
    it: ["Tieni la kettlebell per i lati della maniglia, vicino al petto, gomiti in basso", "Scendi con il bacino tra le gambe, ginocchia in linea con le punte dei piedi", "Talloni a terra e petto alto; risali spingendo con tutto il piede"],
  },
  "kettlebell-pistol-squat": {
    en: ["Stand on one leg, the other stretched forward, kettlebell held in front of your chest", "Sit back and down as far as you can, without lifting your heel", "Your knee follows your toes; keep the other foot off the floor and push to rise"],
    it: ["In piedi su una gamba, l'altra distesa in avanti, kettlebell davanti al petto", "Porta il bacino indietro e scendi finché riesci, senza staccare il tallone", "Il ginocchio segue la punta del piede; tieni l'altro piede sollevato e spingi per risalire"],
  },
  "kettlebell-press": {
    en: ["Kettlebell at the shoulder, resting on the forearm, elbow by your ribs, wrist straight", "Tighten abs and glutes and press up until the arm is above the shoulder", "Do not lean to the side; lower slowly to the shoulder, then switch sides"],
    it: ["Kettlebell alla spalla, appoggiata all'avambraccio, gomito al fianco, polso dritto", "Contrai addominali e glutei e spingi in alto finché il braccio è sopra la spalla", "Non inclinarti di lato; torna piano alla spalla, poi cambia lato"],
  },
  "kettlebell-row": {
    en: ["One foot forward, free hand on the front thigh, torso leaning forward with a flat back", "Pull the kettlebell towards your hip, elbow close to your body", "Lower it until the arm is straight, without turning your torso; then switch sides"],
    it: ["Un piede avanti, mano libera sulla coscia davanti, busto inclinato con la schiena piatta", "Tira la kettlebell verso il fianco, gomito vicino al corpo", "Scendi fino a braccio disteso senza ruotare il busto; poi cambia lato"],
  },
  "kettlebell-snatch": {
    en: ["Swing the kettlebell back between your legs, hips back and back flat", "Snap your hips forward so that it rises close to your body in one movement", "At the top push your hand through the handle: it lands softly on the forearm, arm straight"],
    it: ["Slancia la kettlebell indietro tra le gambe, bacino indietro e schiena piatta", "Porta il bacino avanti con decisione e falla salire vicino al corpo in un solo movimento", "In alto spingi la mano nella maniglia: la palla si posa piano sull'avambraccio, braccio disteso"],
  },
  "kettlebell-swing": {
    en: ["Feet a little wider than the shoulders, hips back, back flat, kettlebell between the legs", "Snap the hips forward: they throw the kettlebell up to chest height", "The arms do not lift; let the kettlebell fall back between the legs, close to the hips"],
    it: ["Piedi un po' più larghi delle spalle, bacino indietro, schiena piatta, kettlebell tra le gambe", "Porta il bacino avanti con decisione: è questa spinta a lanciare la kettlebell ad altezza petto", "Le braccia non sollevano; lascia ricadere la kettlebell tra le gambe, vicino al bacino"],
  },
  "kettlebell-windmill": {
    en: ["Kettlebell overhead with a straight arm, feet wide and turned away from that arm", "Push your hip out under the kettlebell and slide the free hand down the inside of the front leg", "Keep the arm vertical, eyes on the kettlebell; go only as low as you can with a straight back"],
    it: ["Kettlebell in alto a braccio disteso, piedi larghi e girati dalla parte opposta a quel braccio", "Spingi il fianco sotto la kettlebell; mano libera giù lungo l'interno della gamba davanti", "Braccio verticale e occhi sulla kettlebell; scendi solo finché la schiena resta dritta"],
  },
  "knee-push-up": {
    en: ["Knees on a mat, hands a little wider than your shoulders, straight from head to knees", "Bend your elbows until your chest is close to the floor, then push back up", "Hips and chest move together: do not leave your hips behind or let them sag"],
    it: ["Ginocchia a terra, mani un po' più larghe delle spalle, corpo in linea fino alle ginocchia", "Piega i gomiti finché il petto è vicino al pavimento, poi spingi e risali", "Bacino e petto si muovono insieme: non lasciare indietro il bacino e non farlo cedere"],
  },
  "kneeling-forearm-stretch": {
    en: ["On hands and knees, palms on the floor and fingers pointing at your knees", "With straight arms, move your hips back slowly until your forearms stretch", "Keep your palms on the floor; hold for 15 to 30 seconds"],
    it: ["In ginocchio con le mani a terra, palmi appoggiati e dita rivolte verso le ginocchia", "A braccia tese, porta lentamente indietro il bacino finché senti allungarsi gli avambracci", "Tieni i palmi a terra; resta da 15 a 30 secondi"],
  },
  "kneeling-hip-flexor-stretch": {
    en: ["One knee on a mat, the other foot in front, hands on your hips, trunk upright", "Tighten your buttock and move your hips forward until the front of your hip stretches", "Do not arch your lower back; hold for 15 to 30 seconds, then change side"],
    it: ["Un ginocchio sul tappetino, l'altro piede davanti, mani sui fianchi, busto dritto", "Contrai il gluteo, porta avanti il bacino finché senti allungarsi la parte anteriore dell'anca", "Non inarcare la zona lombare; resta da 15 a 30 secondi, poi cambia lato"],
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
  "lateral-band-walk": {
    en: ["Small loop band just above your knees, feet hip-width apart, knees bent", "Step sideways with one foot, then follow slowly with the other", "Stay low, toes forward, knees pushed out; do the same number of steps each way"],
    it: ["Elastico ad anello appena sopra le ginocchia, piedi larghi come il bacino, gambe piegate", "Fai un passo di lato con un piede, poi avvicina piano l'altro", "Resta basso, punte avanti, ginocchia aperte; tanti passi da una parte quanti dall'altra"],
  },
  "lateral-lunge": {
    en: ["Take a long step to the side, both feet flat and toes almost forward", "Push your hips back and bend that knee; the other leg stays straight", "The knee follows the toes and the back stays flat; push back to the start"],
    it: ["Fai un passo lungo di lato, piedi tutti a terra e punte quasi in avanti", "Porta il bacino indietro e piega quella gamba; l'altra resta distesa", "Il ginocchio segue la punta del piede e la schiena resta dritta; spingi per tornare all'inizio"],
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
  "leg-press-calf-raise": {
    en: ["Balls of your feet on the lower edge of the platform, heels free, knees slightly bent", "Push with the balls of your feet as far as you can, without moving your knees", "Come back slowly until you feel your calves stretch; keep the safety catches in if you can"],
    it: ["Avampiedi sul bordo basso della pedana, talloni fuori, ginocchia appena piegate", "Spingi con gli avampiedi fin dove arrivi, senza muovere le ginocchia", "Torna piano finché senti allungarsi i polpacci; se puoi, tieni inseriti i fermi di sicurezza"],
  },
  "low-to-high-cable-fly": {
    en: ["Low pulleys, one foot forward, palms facing ahead, elbows a little bent", "Bring the hands up and together in front of the upper chest, in a wide arc", "Go back slowly, keeping the same bend in your elbows and your trunk still"],
    it: ["Cavi bassi, un piede avanti, palmi in avanti, gomiti poco piegati", "Porta le mani in alto e insieme davanti alla parte alta del petto, con un arco ampio", "Torna piano, gomiti sempre con la stessa piega, busto fermo"],
  },
  "lying-hamstring-stretch": {
    en: ["Lie on your back with a strap round one foot, the other leg stretched on the floor", "Raise the leg, almost straight, until you feel the back of your thigh stretch", "Pull gently with your arms, hips on the floor; hold for 15 to 30 seconds, then change leg"],
    it: ["Sdraiati sulla schiena con una cinghia intorno a un piede, l'altra gamba distesa a terra", "Alza la gamba, quasi distesa, finché senti allungarsi la parte posteriore della coscia", "Tira con delicatezza, bacino a terra; resta da 15 a 30 secondi, poi cambia gamba"],
  },
  "lying-knee-across-body": {
    en: ["Lie on your back, bend one knee and stretch the arm of that side out on the floor", "With the other hand bring the knee across your body, towards the floor", "Both shoulders stay on the floor; hold for 15 to 30 seconds, then change side"],
    it: ["Sdraiati sulla schiena, piega un ginocchio e apri a terra il braccio dello stesso lato", "Con l'altra mano porta il ginocchio dall'altra parte del corpo, verso il pavimento", "Entrambe le spalle restano a terra; resta da 15 a 30 secondi, poi cambia lato"],
  },
  "lying-leg-curl": {
    en: ["Face down, knees in line with the pivot, roller above the heels", "Bend the knees as far as you can", "Hips stay on the bench, come down slowly"],
    it: ["A pancia in giù, ginocchia in linea con il perno, rullo sopra i talloni", "Piega le ginocchia più che puoi", "Il bacino resta sulla panca, scendi piano"],
  },
  "lying-leg-raise": {
    en: ["Lie on your back, legs together and almost straight, hands on the floor by your sides", "Raise your legs until they point straight up, then lower them slowly", "Stop just above the floor, or higher if your lower back starts to lift"],
    it: ["Sdraiati sulla schiena, gambe unite e quasi distese, mani a terra lungo i fianchi", "Alza le gambe finché puntano in alto, poi abbassale piano", "Fermati appena sopra il pavimento, o prima se la zona lombare si stacca da terra"],
  },
  "machine-chest-press": {
    en: ["Set the seat so the handles are at the middle of the chest", "Shoulder blades on the pad, push until the arms are almost straight", "Come back slowly, elbows a little lower than the shoulders"],
    it: ["Regola la seduta: impugnature all'altezza di metà petto", "Scapole contro lo schienale, spingi finché le braccia sono quasi distese", "Torna indietro piano, gomiti un po' più bassi delle spalle"],
  },
  "machine-dip": {
    en: ["Back on the pad, hands on the handles beside your hips, elbows bent at a right angle", "Push down until your arms are almost straight", "Keep your shoulders low and your elbows pointing back; let the handles come up slowly"],
    it: ["Schiena contro lo schienale, mani sulle maniglie ai lati dei fianchi, gomiti ad angolo retto", "Spingi in basso finché le braccia sono quasi distese", "Tieni le spalle basse e i gomiti rivolti indietro; fai risalire le maniglie piano"],
  },
  "machine-high-row": {
    en: ["Thighs under the rollers, hands on the handles above you, arms almost straight", "Pull your elbows down and back until your hands are in front of your shoulders", "Keep your trunk still; let your arms go up again slowly"],
    it: ["Cosce sotto i rulli, mani sulle maniglie in alto, braccia quasi distese", "Tira i gomiti in basso e indietro finché le mani sono davanti alle spalle", "Tieni il busto fermo; fai risalire le braccia piano"],
  },
  "machine-incline-press": {
    en: ["Set the seat so the handles are beside your upper chest, back and head on the pad", "Push forward and up until your arms are almost straight", "Keep your shoulder blades on the pad; come back slowly to your chest"],
    it: ["Regola la seduta: maniglie ai lati della parte alta del petto, schiena e testa appoggiate", "Spingi in avanti e in alto finché le braccia sono quasi distese", "Tieni le scapole sullo schienale; torna piano fino al petto"],
  },
  "machine-lateral-raise": {
    en: ["Set the seat so your shoulders line up with the pivots, arms against the pads", "Raise your elbows out to the sides up to shoulder height, pushing with your arms", "Do not push with your hands or shrug; come down slowly"],
    it: ["Regola la seduta: spalle all'altezza dei perni della macchina, braccia contro i cuscini", "Alza i gomiti ai lati fino all'altezza delle spalle, spingendo con le braccia", "Non spingere con le mani e non alzare le spalle; scendi piano"],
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
  "machine-triceps-extension": {
    en: ["Upper arms on the pad, elbows in line with the pivots, palms facing each other", "Straighten your arms, moving only your forearms, until they are almost straight", "Keep your upper arms on the pad; bend your elbows again slowly"],
    it: ["Parte alta delle braccia sul cuscino, gomiti in linea con i perni, palmi uno verso l'altro", "Distendi le braccia, muovendo solo gli avambracci, finché sono quasi distese", "Tieni le braccia sul cuscino; piega di nuovo i gomiti piano"],
  },
  "monster-walk": {
    en: ["Band just above your knees, feet wider than your hips, knees and hips half bent", "Take short steps forward, then the same number back, feet always wide", "Push your knees outwards against the band; do not sway and do not rise"],
    it: ["Elastico sopra le ginocchia, piedi più larghi dei fianchi, ginocchia e anche piegate a metà", "Fai passi corti in avanti, poi altrettanti indietro, con i piedi sempre larghi", "Spingi le ginocchia in fuori contro l'elastico; non ondeggiare e non rialzarti"],
  },
  "mountain-climber": {
    en: ["Start as for a push-up: hands under your shoulders, body in a straight line", "Bring one knee towards your chest, take the foot back, then switch legs", "Keep your hips low and your shoulders over your hands"],
    it: ["Parti come per un piegamento: mani sotto le spalle, corpo in linea", "Porta un ginocchio verso il petto, riporta indietro il piede, poi cambia gamba", "Tieni il bacino basso e le spalle sopra le mani"],
  },
  "neutral-grip-dumbbell-bench-press": {
    en: ["Lie on a flat bench, dumbbells above your shoulders, palms facing each other", "Lower the dumbbells beside your chest, elbows close to your trunk, forearms upright", "Keep your shoulder blades together; push up until your arms are almost straight"],
    it: ["Sdraiati sulla panca piana, manubri sopra le spalle, palmi uno verso l'altro", "Scendi con i manubri ai lati del petto, gomiti vicini al busto, avambracci verticali", "Tieni le scapole vicine; spingi in alto finché le braccia sono quasi distese"],
  },
  "nordic-curl": {
    en: ["Kneel on a soft pad with your heels held down firmly, body straight from the knees up", "Lean forward as slowly as you can, without bending at the hips", "Land on your hands, then push off the floor to help yourself back up"],
    it: ["In ginocchio su qualcosa di morbido, talloni ben bloccati, corpo dritto dalle ginocchia in su", "Scendi in avanti più piano che puoi, senza piegarti alle anche", "Atterra sulle mani, poi spingiti da terra per aiutarti a risalire"],
  },
  "one-arm-dumbbell-row": {
    en: ["One hand and one knee on the bench, back flat", "Pull the elbow back towards the hip", "Shoulders level: do not turn the torso to pull more"],
    it: ["Una mano e un ginocchio sulla panca, schiena piatta", "Porta il gomito indietro verso il fianco", "Spalle in piano: non ruotare il busto per tirare di più"],
  },
  "one-arm-kettlebell-swing": {
    en: ["Hold the kettlebell with one hand between your legs, hips back, back flat", "Snap your hips forward: they throw the kettlebell up to chest height", "Keep your shoulders level and do not let your torso turn; then switch hands"],
    it: ["Tieni la kettlebell con una mano tra le gambe, bacino indietro, schiena piatta", "Porta il bacino avanti con decisione: è questa spinta a lanciarla ad altezza petto", "Spalle alla stessa altezza, il busto non ruota; poi cambia mano"],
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
  "overhead-triceps-stretch": {
    en: ["Raise one arm and bend the elbow, so that your hand goes down behind your neck", "With the other hand bring the elbow gently towards your head", "Do not arch your lower back; hold for 15 to 30 seconds, then change arm"],
    it: ["Alza un braccio e piega il gomito, in modo che la mano scenda dietro il collo", "Con l'altra mano porta delicatamente il gomito verso la testa", "Non inarcare la zona lombare; resta da 15 a 30 secondi, poi cambia braccio"],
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
  "pike-push-up": {
    en: ["Hands and feet on the floor, hips high: your body makes an upside-down V", "Bend your elbows and bring your head down in front of your hands, close to the floor", "Keep your hips high and push back up the same way; do not drop onto your head"],
    it: ["Mani e piedi a terra, bacino in alto: il corpo forma una V rovesciata", "Piega i gomiti e porta la testa davanti alle mani, vicino al pavimento", "Tieni il bacino alto e risali lungo lo stesso percorso; non lasciarti cadere sulla testa"],
  },
  "plank-to-push-up": {
    en: ["Start in a plank on your forearms, feet a little apart", "Place one hand on the floor, then the other, and straighten your arms", "Keep your hips as still as you can; alternate which arm goes first"],
    it: ["Parti dal plank sugli avambracci, piedi un po' larghi", "Appoggia una mano, poi l'altra, e distendi le braccia", "Bacino più fermo possibile; cambia il braccio che comincia"],
  },
  "plie-dumbbell-squat": {
    en: ["Feet wide, toes turned out, one dumbbell held with both hands between your legs", "Go straight down, trunk almost upright, until your thighs are almost level with the floor", "Your knees follow your toes; push on your whole feet to rise"],
    it: ["Piedi larghi, punte in fuori, un manubrio tenuto con entrambe le mani tra le gambe", "Scendi in verticale, busto quasi dritto, finché le cosce sono quasi parallele al pavimento", "Le ginocchia seguono le punte dei piedi; spingi con tutto il piede per risalire"],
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
  "push-press": {
    en: ["Bar on the front of your shoulders, hands just outside them, trunk upright", "Bend your knees a little, then push hard with your legs and press the bar overhead", "Finish with straight arms, the bar above your head; lower it back to your shoulders"],
    it: ["Bilanciere appoggiato davanti sulle spalle, mani appena fuori dalle spalle, busto dritto", "Piega poco le ginocchia, poi spingi forte con le gambe e porta il bilanciere sopra la testa", "Finisci con le braccia distese e il bilanciere sopra la testa; poi riportalo alle spalle"],
  },
  "push-up": {
    en: ["Hands a little wider than the shoulders, body in one line", "Lower the chest almost to the floor, elbows at about 45 degrees from the body", "Do not let the hips drop"],
    it: ["Mani un po' più larghe delle spalle, corpo in linea", "Porta il petto quasi a terra, gomiti a circa 45 gradi dal corpo", "Non far cadere il bacino"],
  },
  "rack-pull": {
    en: ["Set the bar on the supports just below your knees and stand close to it", "Back flat, arms straight: push your hips forward until you stand upright", "Put the bar back on the supports slowly, without dropping it"],
    it: ["Metti il bilanciere sui supporti, poco sotto le ginocchia, e stai vicino alla barra", "Schiena dritta e braccia distese: spingi le anche in avanti finché sei in piedi", "Riporta il bilanciere sui supporti lentamente, senza lasciarlo cadere"],
  },
  "reverse-barbell-curl": {
    en: ["Stand, hold the bar at shoulder width with the backs of your hands facing forward", "Bend your elbows until the bar is near the height of your shoulders", "Keep your elbows at your sides and your wrists straight; lower the bar slowly"],
    it: ["In piedi, impugna il bilanciere alla larghezza delle spalle, con il dorso delle mani in avanti", "Piega i gomiti finché il bilanciere è quasi all'altezza delle spalle", "Tieni i gomiti ai fianchi e i polsi dritti; abbassa il bilanciere piano"],
  },
  "reverse-crunch": {
    en: ["Lie on your back, arms by your sides, thighs upright and knees bent", "Roll your pelvis off the floor and bring your knees over your chest", "Lower slowly, without swinging your legs or arching your back"],
    it: ["Sdraiati sulla schiena, braccia lungo i fianchi, cosce verticali e ginocchia piegate", "Stacca il bacino da terra e porta le ginocchia sopra il petto", "Torna giù lentamente, senza slanciare le gambe e senza inarcare la schiena"],
  },
  "reverse-grip-barbell-row": {
    en: ["Trunk leaning forward, back flat, knees bent; palms facing forward, hands at shoulder width", "Pull the bar to your navel, elbows close to your body", "Lower until your arms are almost straight; the trunk stays still"],
    it: ["Busto inclinato, schiena dritta, ginocchia piegate; palmi in avanti, mani larghe come le spalle", "Tira il bilanciere verso l'ombelico, con i gomiti vicini al corpo", "Scendi finché le braccia sono quasi distese; il busto resta fermo"],
  },
  "reverse-grip-pushdown": {
    en: ["Face the high pulley, hold the bar with your palms up, elbows at your sides", "Push the bar down until your arms are almost straight, moving only your forearms", "Keep your elbows still and your wrists straight; come up slowly"],
    it: ["Davanti alla carrucola alta, impugna la barra con i palmi in alto, gomiti ai fianchi", "Spingi la barra in basso finché le braccia sono quasi distese, muovendo solo gli avambracci", "Tieni i gomiti fermi e i polsi dritti; risali piano"],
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
  "russian-twist": {
    en: ["Sit with bent knees and lean back, spine straight, arms out in front of your chest", "Turn your chest with your arms to one side, then to the other", "Move slowly; keep hips and knees still and do not round your back"],
    it: ["Siediti a ginocchia piegate, busto indietro e schiena dritta, braccia davanti al petto", "Ruota il petto insieme alle braccia da un lato, poi dall'altro", "Muoviti lentamente; bacino e ginocchia fermi, senza curvare la schiena"],
  },
  "seated-band-row": {
    en: ["Sit with your legs forward and the band around your feet, one end in each hand", "Pull your hands to your lower ribs, elbows by your sides, shoulder blades together", "Keep your trunk upright; go back slowly until your arms are almost straight"],
    it: ["Siediti con le gambe in avanti e l'elastico intorno ai piedi, un capo per mano", "Porta le mani alle ultime costole, gomiti vicini ai fianchi, e avvicina le scapole", "Tieni il busto dritto; torna piano finché le braccia sono quasi distese"],
  },
  "seated-barbell-press": {
    en: ["Backrest almost upright, bar on the front of the shoulders, hands just wider than the shoulders", "Press the bar up close to the face until it is above the shoulders, arms almost straight", "Bring the bar back to the front of the shoulders every rep; do not arch your lower back"],
    it: ["Schienale quasi dritto, bilanciere sulla parte davanti delle spalle, mani un po' più larghe", "Spingi in alto, vicino al viso, finché il bilanciere è sopra le spalle, braccia quasi distese", "Riporta sempre il bilanciere sulla parte davanti delle spalle; non inarcare la zona lombare"],
  },
  "seated-bent-over-reverse-fly": {
    en: ["Sit on the bench, lean forward with a flat back, arms hanging beside your calves", "Raise your arms out to the sides, elbows slightly bent, up to the height of your shoulders", "Keep your trunk still, without swinging; lower your arms slowly"],
    it: ["Siediti sulla panca, busto in avanti e schiena dritta, braccia distese accanto ai polpacci", "Alza le braccia ai lati, gomiti poco piegati, fino all'altezza delle spalle", "Tieni il busto fermo, senza slanci; abbassa le braccia piano"],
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
  "side-neck-stretch": {
    en: ["Stand or sit upright, shoulders low, and bring one ear towards your shoulder", "Rest the hand of that side on your head, without pulling", "The other shoulder stays low; hold for 15 to 30 seconds, then change side"],
    it: ["In piedi o su una sedia, busto dritto e spalle basse, avvicina un orecchio alla spalla", "Appoggia sulla testa la mano dello stesso lato, senza tirare", "L'altra spalla resta bassa; resta da 15 a 30 secondi, poi cambia lato"],
  },
  "side-plank": {
    en: ["Elbow under the shoulder, legs straight", "Lift the hips until the body is in one line", "Do not let the hips drop or turn, and keep breathing"],
    it: ["Gomito sotto la spalla, gambe distese", "Alza il bacino finché il corpo è in linea", "Non far cadere né ruotare il bacino, e continua a respirare"],
  },
  "single-arm-cable-row": {
    en: ["Sit with your feet on the plates and your knees bent, handle in one hand, arm almost straight", "Pull your elbow back, close to your side, until your hand is beside your belly", "Keep your trunk still, without turning it; let your arm go forward slowly"],
    it: ["Seduto, piedi sulle pedane e ginocchia piegate, maniglia in una mano, braccio quasi disteso", "Tira il gomito indietro, vicino al fianco, finché la mano è accanto alla pancia", "Tieni il busto fermo, senza girarlo; lascia tornare avanti il braccio piano"],
  },
  "single-arm-pulldown": {
    en: ["Thighs under the pads, arm almost straight, shoulder stretched upwards", "Pull the elbow down to your side, towards the hip", "Do not twist the trunk; let the arm go up slowly, then change side"],
    it: ["Cosce sotto i cuscini, braccio quasi disteso, spalla allungata verso l'alto", "Tira il gomito in basso lungo il fianco, verso l'anca", "Non girare il busto; lascia risalire piano, poi cambia lato"],
  },
  "single-arm-reverse-pushdown": {
    en: ["Face the high pulley, handle in one hand with your palm up, elbow at your side", "Push the handle down until your arm is almost straight, moving only your forearm", "Keep your elbow still at your side; come up slowly"],
    it: ["Davanti alla carrucola alta, maniglia in una mano con il palmo in alto, gomito al fianco", "Spingi la maniglia in basso finché il braccio è quasi disteso, muovendo solo l'avambraccio", "Tieni il gomito fermo al fianco; risali piano"],
  },
  "single-knee-to-chest": {
    en: ["Lie on your back, one leg stretched on the floor, the other knee bent", "Hold your shin just below the knee and bring your thigh towards your chest", "Keep the other leg on the floor; hold for 15 to 30 seconds, then change side"],
    it: ["Sdraiati sulla schiena, una gamba distesa a terra, l'altro ginocchio piegato", "Prendi la gamba appena sotto il ginocchio e porta la coscia verso il petto", "Tieni l'altra gamba a terra; resta da 15 a 30 secondi, poi cambia lato"],
  },
  "single-leg-glute-bridge": {
    en: ["On your back, one foot on the floor, the other leg raised", "Push with the heel until torso and thigh are in line", "Hips level: squeeze the glute, do not arch the back"],
    it: ["A pancia in su, un piede a terra, l'altra gamba sollevata", "Spingi con il tallone finché busto e coscia sono in linea", "Bacino in piano: stringi il gluteo, non inarcare la schiena"],
  },
  "single-leg-romanian-deadlift": {
    en: ["Stand on one leg, knee soft, dumbbell in the opposite hand", "Tip forward from the hip as the free leg rises behind you, dumbbell close to the standing leg", "Go down only while the back stays flat and the hips level; come back up, then switch sides"],
    it: ["In piedi su una gamba, ginocchio morbido, manubrio nella mano opposta", "Piegati all'anca mentre l'altra gamba sale dietro, manubrio vicino alla gamba d'appoggio", "Scendi solo finché riesci a tenere schiena piatta e bacino in piano; torna su, poi cambia lato"],
  },
  "sit-up": {
    en: ["Lie on your back, knees bent, feet on the floor, hands beside your head", "Curl your trunk up starting from your shoulders, until you are almost upright", "Do not pull on your neck; go down slowly, lower back first"],
    it: ["Sdraiati sulla schiena, ginocchia piegate, piedi a terra, mani ai lati della testa", "Solleva il busto partendo dalle spalle, fino a essere quasi seduto", "Non tirare il collo; scendi piano, appoggiando prima la zona lombare"],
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
  "spider-curl": {
    en: ["Chest on a bench at about 45 degrees, arms hanging straight down, palms facing forward", "Bend your elbows until the bar is near the height of your shoulders", "Your upper arms stay vertical and still; lower the bar slowly"],
    it: ["Petto su una panca a circa 45 gradi, braccia verticali verso il basso, palmi in avanti", "Piega i gomiti finché il bilanciere è quasi all'altezza delle spalle", "La parte alta delle braccia resta ferma e verticale; abbassa il bilanciere piano"],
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
  "standing-leg-curl": {
    en: ["Thigh against the pad, knee in line with the pivot, roller just above your heel", "Bend your knee and bring your heel towards your buttock", "Keep your thigh and hips still; lower your leg slowly, then change leg"],
    it: ["Coscia contro il cuscino, ginocchio in linea con il perno, rullo appena sopra il tallone", "Piega il ginocchio e porta il tallone verso il gluteo", "Tieni fermi la coscia e il bacino; abbassa la gamba piano, poi cambia gamba"],
  },
  "standing-quad-stretch": {
    en: ["Stand on one leg with one hand on a wall, bend the other knee and hold that foot", "Bring your heel towards your buttock, knees side by side", "Do not arch your lower back; hold for 15 to 30 seconds, then change leg"],
    it: ["In piedi su una gamba con una mano al muro, piega l'altro ginocchio e prendi il piede", "Porta il tallone verso il gluteo, tenendo le ginocchia vicine", "Non inarcare la zona lombare; resta da 15 a 30 secondi, poi cambia gamba"],
  },
  "stationary-bike": {
    en: ["Saddle height: with the pedal at its lowest the knee stays a little bent", "Ball of the foot on the pedal, knees in line with the feet", "Still hips, light hands: if you rock from side to side, lower the saddle"],
    it: ["Altezza della sella: con il pedale in basso il ginocchio resta un po' piegato", "Avampiede sul pedale, ginocchia in linea con i piedi", "Bacino fermo, mani leggere: se dondoli di lato abbassa la sella"],
  },
  "step-up-with-knee-raise": {
    en: ["Put one whole foot on a stable box, the other stays on the floor", "Push on the foot on the box, stand up and raise the other knee to the height of your hip", "Do not push off with the foot on the floor; step down slowly"],
    it: ["Appoggia un piede per intero su un rialzo stabile, l'altro resta a terra", "Spingi sul piede appoggiato al rialzo, sali e porta l'altro ginocchio all'altezza dell'anca", "Non darti la spinta con il piede a terra; scendi piano"],
  },
  "stiff-leg-deadlift": {
    en: ["Legs almost straight, knees only slightly bent; they stay that way the whole time", "Bend at the hips and lower the bar close to your legs, back flat", "Stop when you feel the back of your thighs stretch, before your back rounds"],
    it: ["Gambe quasi tese, ginocchia appena piegate: restano così per tutto l'esercizio", "Piegati dalle anche e abbassa il bilanciere vicino alle gambe, con la schiena dritta", "Fermati quando senti tendere il retro delle cosce, prima che la schiena si incurvi"],
  },
  "straight-arm-pulldown": {
    en: ["Arms almost straight in front of you, torso leaning a little", "Pull the bar to the thighs in an arc", "Keep the slight bend at the elbows the same, torso still"],
    it: ["Braccia quasi distese davanti a te, busto un po' inclinato", "Porta la barra alle cosce con un arco", "Gomiti appena piegati, sempre allo stesso modo, busto fermo"],
  },
  "sumo-deadlift": {
    en: ["Feet wide, toes out, bar over the middle of the foot, hands inside the knees", "Push the floor away, knees in line with the toes, bar close to the legs", "Stand tall without leaning back, then lower the bar with a flat back"],
    it: ["Piedi larghi, punte in fuori, bilanciere sopra metà piede, mani all'interno delle ginocchia", "Spingi via il pavimento, ginocchia in linea con le punte, bilanciere vicino alle gambe", "In alto resta con il busto dritto, senza inclinarti indietro; scendi con la schiena piatta"],
  },
  superman: {
    en: ["Face down, arms stretched ahead", "Lift arms, chest and legs a little and hold for two seconds", "Look at the floor: do not force the neck or go too high"],
    it: ["A pancia in giù, braccia distese in avanti", "Solleva di poco braccia, petto e gambe e tieni due secondi", "Guarda il pavimento: non forzare il collo e non salire troppo"],
  },
  "trap-bar-deadlift": {
    en: ["Stand in the middle of the bar, bend knees and hips and hold the handles at your sides", "Push the floor away with your legs; back flat, arms straight", "Stand up fully, then lower the bar to the floor under control"],
    it: ["Mettiti al centro della barra, piega ginocchia e anche e prendi le maniglie ai lati", "Spingi il pavimento con le gambe; schiena dritta, braccia distese", "Alzati del tutto, poi riporta la barra a terra in modo controllato"],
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
  "underhand-pulldown": {
    en: ["Thighs under the rollers, palms facing you, hands shoulder-width apart, arms almost straight", "Pull your elbows down to your sides until the bar is at your upper chest", "Do not swing your trunk; let the bar go up again slowly"],
    it: ["Cosce sotto i rulli, palmi verso di te, mani larghe come le spalle, braccia quasi distese", "Tira i gomiti in basso verso i fianchi finché la barra arriva alla parte alta del petto", "Non dondolare il busto; fai risalire la barra piano"],
  },
  "upright-row": {
    en: ["Hands a little wider than the shoulders, bar against the thighs", "Lead with the elbows, bar close to the body", "Stop with the elbows at shoulder height; if your shoulders hurt, choose another exercise"],
    it: ["Mani un po' più larghe delle spalle, bilanciere contro le cosce", "Porta in alto i gomiti, bilanciere vicino al corpo", "Fermati con i gomiti all'altezza delle spalle; se le spalle fanno male, cambia esercizio"],
  },
  "walking-lunge": {
    en: ["Take a long step forward and go down until your back knee is just above the floor", "Push on your front foot, rise and bring the back foot straight to the next step", "Keep your trunk upright; your front knee points the same way as your toes"],
    it: ["Fai un passo lungo in avanti e scendi finché il ginocchio dietro è poco sopra il pavimento", "Spingi sul piede davanti, risali e porta il piede dietro direttamente al passo successivo", "Tieni il busto dritto; il ginocchio davanti punta nella stessa direzione del piede"],
  },
  "wall-calf-stretch": {
    en: ["Hands on the wall, one foot a long step back, toes pointing at the wall", "Bend your front knee and bring your hips forward, back leg straight and heel on the floor", "Hold for 15 to 30 seconds without bouncing, then change leg"],
    it: ["Mani al muro, un piede un lungo passo indietro, punte dei piedi rivolte verso il muro", "Piega il ginocchio davanti e porta avanti il bacino, gamba dietro distesa e tallone a terra", "Resta da 15 a 30 secondi senza molleggiare, poi cambia gamba"],
  },
  "wall-sit": {
    en: ["Back against a wall, slide down until your thighs are parallel to the floor, as if on a chair", "Knees above your ankles, feet flat, arms hanging by your sides", "Hold the position and keep breathing; do not press your hands on your thighs"],
    it: ["Schiena contro il muro, scendi finché le cosce sono parallele a terra, come su una sedia", "Ginocchia sopra le caviglie, piante dei piedi a terra, braccia lungo i fianchi", "Mantieni la posizione e continua a respirare; non premere le mani sulle cosce"],
  },
  "weighted-back-extension": {
    en: ["Pad just below the hips, weight held to the chest", "Go down bending at the hips, back flat", "Come up until the body is in one line, no further"],
    it: ["Cuscino appena sotto le anche, peso tenuto al petto", "Scendi piegandoti alle anche, schiena piatta", "Risali finché il corpo è in linea, non oltre"],
  },
  "worlds-greatest-stretch": {
    en: ["Take a long lunge, back leg almost straight, one hand on each side of your front foot", "Raise the arm next to your front leg towards the ceiling and turn your chest and eyes with it", "Hold for a few breaths, bring the hand back and repeat; then change side"],
    it: ["Fai un affondo lungo, gamba dietro quasi distesa, mani a terra ai lati del piede davanti", "Alza verso il soffitto il braccio vicino alla gamba davanti e ruota petto e sguardo", "Resta per qualche respiro, riporta giù la mano e ripeti; poi cambia lato"],
  },
  "zercher-squat": {
    en: ["Hold the bar in the bend of your elbows, close to your body, fists up", "Squat until your elbows are close to your thighs, trunk upright, heels on the floor", "Push with your whole feet and rise; do not let your elbows drop"],
    it: ["Tieni il bilanciere nell'incavo dei gomiti, vicino al corpo, con i pugni in alto", "Scendi finché i gomiti sono vicini alle cosce, busto dritto e talloni a terra", "Spingi con tutto il piede e risali; non abbassare i gomiti"],
  },
};

/** The points of an exercise in a language, or none when it has no animation. */
export function howTo(exercise: Parameters<typeof iconSlug>[0], locale: Locale, gym = false): readonly string[] {
  const slug = iconSlug(exercise, gym);
  return (slug && HOW_TO[slug]?.[locale]) || [];
}
