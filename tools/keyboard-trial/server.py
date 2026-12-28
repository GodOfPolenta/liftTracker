"""Local server with a scripted model, for screenshots."""
import sys, json, uuid, asyncio, tempfile, datetime
from pathlib import Path
sys.path.insert(0,'tests')
import uvicorn
from test_assistant import Model, say, use_all
def use(tool,**k): return use_all((tool,k))
from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings
port=int(sys.argv[1])
s=Settings(Path(tempfile.mkdtemp()),1<<20,web_dir=Path(sys.argv[3]),ai_key='x')
app=create_app(s); db=app.state.db; u=db.create_user('Marco'); g=db.create_user('Giulia')
print(db.create_token(u,'phone'),flush=True)
IDS=json.loads(sys.argv[2])
def ex(key,i,reps,load,n=3,rest=120,mode='total',notes=''):
    return {"key":key,"exercise_id":IDS[i],"rest_s":rest,"notes":notes,"sets":[{"set_type":"normal","reps_min":reps[0],"reps_max":reps[1],**({"load_kg":load,"load_mode":mode} if load else {})} for _ in range(n)]}
A={"notes":"","exercises":[ex('e1',0,(6,8),70),ex('e2',1,(5,8),None),ex('e3',2,(8,10),18,mode='per_hand',rest=90)]}
B=json.loads(json.dumps(A)); 
for x in B['exercises'][0]['sets']: x['load_kg']=72.5
B['exercises'][2]=ex('e3',2,(8,10),18,n=2,mode='per_hand',rest=90)
N={"notes":"","exercises":[ex('n1',3,(5,6),90,rest=180),ex('n2',4,(8,10),80,rest=150)]}
R='11111111-1111-4111-8111-111111111111'
from lifttracker_backend.store import Store
from lifttracker_backend.db import Principal,now_iso
st=Store(db); p=Principal(u,'Marco','read_write','user')
st.put('routine',R,p,{"id":R,"name":"Spinta e tirata","content":A,"updated_at":now_iso()})
def gym(i,name,kinds):
    st.put('gym',i,p,{"id":i,"name":name,"shared":False,"stations":[],"equipment":[{"id":str(uuid.uuid4()),"kind":k,"name":k,"quantity":1,"station_id":None,"attributes":{"bar_kg":20} if k=="barbell" else {"min_kg":2,"max_kg":30,"step_kg":2} if k=="dumbbell" else {}} for k in kinds],"updated_at":now_iso()})
G1,G2='22222222-1111-4111-8111-111111111111','33333333-1111-4111-8111-111111111111'
BID,RID=str(uuid.uuid4()),str(uuid.uuid4())
G3='44444444-1111-4111-8111-111111111111'
gym(G1,'Casa',['barbell','bench','rack']); gym(G2,'Palestra di Giulia, in centro',['dumbbell','cable'])
d=st.get('gym',G1,u); d['equipment'][0]['id']=BID; d['equipment'][2]['id']=RID; st.put('gym',G1,p,d|{"updated_at":now_iso()})
st.put('gym',G3,Principal(g,'Giulia','read_write','user'),{"id":G3,"name":"Garage di Giulia","shared":True,"stations":[],"equipment":[],"updated_at":now_iso()})
st.put('profile',u,p,{"id":u,"default_gym_id":G1,"updated_at":now_iso()})
class M(Model):
    async def _create(self,**r):
        await asyncio.sleep(1.2)
        last=r['messages'][-1]
        if isinstance(last['content'],list) and last['content'][-1]['type']=='text':
            q=last['content'][-1]['text'].lower()
            if 'settimana' in q or 'week' in q: self.answers=[use('get_coach_context'),say("Questa settimana hai fatto **2 allenamenti su 3**, 41 serie in tutto.\n\n- **Panca piana**: 70 kg per 8 in tutte e tre le serie, il massimo del tuo intervallo. Si può salire.\n- **Trazioni**: ferme a 6 da due settimane. Non è ancora uno stallo.\n- **Gambe**: nessuna serie. È stata una scelta, o è saltato il giorno?\n\nVuoi che ti prepari la panca a 72,5 kg?")]
            elif 'garage' in q: self.answers=[use_all(('propose_gym_change',dict(name='Garage',add=[{'kind':'barbell','name':'Bilanciere olimpico','attributes':{'bar_kg':20}}]+[{'kind':'plate','name':'Dischi','quantity':4,'attributes':{'mass_kg':k}} for k in (20,10,5,2.5)]+[{'kind':'fixed_weight','name':'Peso','attributes':{'mass_kg':16,'subkind':'kettlebell'}},{'kind':'bench','name':'Panca regolabile'},{'kind':'rack','name':'Rack'}]))),say('Ecco cosa ho scritto.')]
            elif 'dischi' in q: self.answers=[use_all(('propose_gym_change',dict(gym_id=G1,add=[{'kind':'plate','name':'Disco','quantity':4,'attributes':{'mass_kg':1.25}},{'kind':'adjustable_dumbbell','name':'Manubri regolabili','attributes':{'min_kg':2,'max_kg':24,'increment_kg':2}}],change=[{'id':BID,'attributes':{'bar_kg':15}}],remove=[RID]))),say('Ho preparato la modifica a **Casa**. Guardala qui sotto e approvala se è giusta.')]
            elif 'giulia' in q: self.answers=[use_all(('propose_gym_change',dict(gym_id=G3,add=[{'kind':'band','name':'Elastici','quantity':3}]))),say('Ho aggiunto gli elastici.')]
            elif 'nuova' in q: self.answers=[use('get_equipment'),use('propose_routine',name='Gambe',content=N,rationale='Due esercizi principali, circa 35 minuti.'),say("Ti ho preparato una routine per le gambe con due esercizi. Guardala qui sotto: se va bene, approvala.")]
            elif 'suon' in q: self.answers=[use('draft_feedback',kind='problem',text="Quando lo schermo è spento, alla fine del recupero il timer non suona. Mi aspettavo di sentirlo anche con il telefono in tasca."),say("Ho scritto la segnalazione. Leggila qui sotto: parte solo se la invii.")]
            elif any(b['type']=='image' for b in last['content']): self.answers=[say("Ecco cosa leggo nella foto, **Giorno A**:\n\n- **Panca piana**: 4 x 6, 70 kg, recupero 2 minuti\n- **Trazioni**: 4 x max\n- **Lento con manubri**: 3 x 10, 18 kg\n- **Curl**: 3 x 12, il carico non si legge\n\nLa trasformo in una routine così com'è, o vuoi prima ragionare su cosa cambiare?")]
            elif 'spalla' in q: self.answers=[use_all(('save_coach_note',{'category':'limitation','basis':'person','title':'Spalla destra','body':'Dà fastidio sopra la testa.'})),say("Me lo segno, così la prossima volta ne tengo conto. Se il fastidio dura o peggiora, fatti vedere da un medico o da un fisioterapista.")]
            elif 'errore' in q: 
                import anthropic,httpx2
                self.answers=[anthropic.APIConnectionError(request=httpx2.Request('POST','https://x'))]
            elif 'piano' in q: await asyncio.sleep(25); self.answers=[say('ok')]
            else: self.answers=[use('get_routine',routine_id=R),use('propose_routine',name='Spinta e tirata',routine_id=R,content=B,rationale='Panca al massimo delle ripetizioni per due volte di fila; una serie in meno di spalle perché ti davano fastidio.'),say("Ho alzato la panca a **72,5 kg** e tolto una serie di spalle. Il resto è uguale. Se va bene, approva la proposta.")]
        return await super()._create(**r)
app.state.assistant.client=M()
fb=app.state.feedback
for who,k,x in ((g,'idea','Vorrei poter copiare una routine già fatta e cambiarle solo il nome.'),(g,'problem','Nella pagina Storico, se scelgo una data vecchia, torna sempre a oggi.')):
    fb.decide(who,fb.draft(who,k,x)['id'],True)
uvicorn.run(app,host='0.0.0.0',port=port,log_level='warning')
