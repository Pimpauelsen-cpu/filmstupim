const express=require('express');
const http=require('http');
const {Server}=require('socket.io');
const multer=require('multer');
const fs=require('fs');
const path=require('path');
const {spawn}=require('child_process');
const SUPABASE_URL='https://syqtsixcwjhnyornpubn.supabase.co';
const SUPABASE_ANON_KEY='sb_publishable_5EPEAEjp_C9W1K2TqL4pfA_BbJBQ8YT';
const app=express();
const SITE_DIR = fs.existsSync(path.join(__dirname, 'site'))
  ? path.join(__dirname, 'site')
  : path.join(__dirname, '..', 'site');

app.use(express.static(SITE_DIR));

app.get('/', (req, res) => {
  res.sendFile(path.join(SITE_DIR, 'index.html'));
});
const httpServer=http.createServer(app);
const allowedOrigins=(process.env.CORS_ORIGIN||'*').split(',').map(x=>x.trim());
const corsOrigin=(origin,cb)=>{if(!origin||allowedOrigins.includes('*')||allowedOrigins.includes(origin))return cb(null,true);cb(new Error('Origin niet toegestaan: '+origin));};
const io=new Server(httpServer,{maxHttpBufferSize:1e8,cors:{origin:corsOrigin,methods:['GET','POST']}});
const uploadDir=path.join(__dirname,'uploads');
const takeDir=path.join(uploadDir,'takes');
fs.mkdirSync(uploadDir,{recursive:true});fs.mkdirSync(takeDir,{recursive:true});
let currentVideo=fs.readdirSync(uploadDir).map(n=>path.join(uploadDir,n)).find(p=>/^current\.(mp4|mov|m4v|webm)$/i.test(path.basename(p)))||null;
let currentBackground=path.join(uploadDir,'current-background.wav');
const videoUpload=multer({dest:uploadDir,limits:{fileSize:1024*1024*1024}});
const takeUpload=multer({dest:takeDir,limits:{fileSize:100*1024*1024}});
const rooms=new Map();
const run=(cmd,args,opts={})=>new Promise((resolve,reject)=>{const p=spawn(cmd,args,opts);let out='',err='';p.stdout?.on('data',d=>out+=d);p.stderr?.on('data',d=>err+=d);p.on('error',reject);p.on('close',c=>c===0?resolve({out,err}):reject(new Error((err||out||`${cmd} stopte met code ${c}`).slice(-1800))))});
app.use((req,res,next)=>{const origin=req.headers.origin;if(!origin||allowedOrigins.includes('*')||allowedOrigins.includes(origin)){res.header('Access-Control-Allow-Origin',origin||'*');res.header('Vary','Origin');res.header('Access-Control-Allow-Headers','Content-Type, Authorization');res.header('Access-Control-Allow-Methods','GET,POST,OPTIONS');}if(req.method==='OPTIONS')return res.sendStatus(204);next();});
app.use(express.static(path.join(__dirname, 'site')));
app.get('/api/health',(req,res)=>res.json({ok:true,service:'Filmstupim',video:!!currentVideo,background:fs.existsSync(currentBackground),python:process.env.PYTHON||'python3',ffmpeg:'required'}));
app.get('/media/current',(req,res)=>{if(!currentVideo||!fs.existsSync(currentVideo))return res.status(404).send('Nog geen film geüpload.');res.sendFile(currentVideo)});
app.post('/api/video',videoUpload.single('video'),(req,res)=>{if(!req.file)return res.status(400).json({error:'Geen video ontvangen.'});const ext=(path.extname(req.file.originalname)||'.mp4').toLowerCase();const dest=path.join(uploadDir,'current'+ext);try{if(currentVideo&&fs.existsSync(currentVideo))fs.unlinkSync(currentVideo);fs.renameSync(req.file.path,dest);currentVideo=dest;try{if(fs.existsSync(currentBackground))fs.unlinkSync(currentBackground)}catch{}const room=req.body.room||'';if(room)io.to(room).emit('video-ready',{url:'/media/current',name:req.file.originalname});res.json({ok:true,url:'/media/current',name:req.file.originalname})}catch(e){res.status(500).json({error:'Video opslaan mislukt: '+e.message})}});
app.post('/api/transcribe',videoUpload.single('video'),async(req,res)=>{if(!req.file)return res.status(400).json({error:'Upload eerst een video.'});const input=req.file.path,wav=input+'.wav';try{await run('ffmpeg',['-y','-i',input,'-vn','-ac','2','-ar','44100',wav]);let audioForAI=wav,separation='niet beschikbaar';if(!fs.existsSync(currentBackground)&&process.env.DISABLE_DEMUCS!=='1'){try{await run(process.env.PYTHON|| (process.platform==='win32'?'python':'python3'),['-m','demucs','--two-stems=vocals','-n','htdemucs',wav],{cwd:__dirname});const base=path.basename(wav,path.extname(wav));const separated=path.join(__dirname,'separated','htdemucs',base,'vocals.wav');if(fs.existsSync(separated)){audioForAI=separated;separation='Demucs vocals-stem';const bg=path.join(__dirname,'separated','htdemucs',base,'no_vocals.wav');if(fs.existsSync(bg))fs.copyFileSync(bg,currentBackground)}}catch(e){separation='Demucs niet beschikbaar; originele audio gebruikt'}}else if(fs.existsSync(currentBackground)){separation='vooraf aangeleverde achtergrondtrack zonder dialogen';}const py=process.env.PYTHON||(process.platform==='win32'?'python':'python3');const {out}=await run(py,[path.join(__dirname,'local_ai.py'),audioForAI],{cwd:__dirname});const result=JSON.parse(out);result.separation=separation;result.backgroundTrack=fs.existsSync(currentBackground);res.json(result)}catch(e){res.status(500).json({error:e.message||'AI-analyse mislukt.'})}finally{for(const f of [input,wav])try{fs.unlinkSync(f)}catch{}}});
app.post('/api/take',takeUpload.single('take'),(req,res)=>{if(!req.file)return res.status(400).json({error:'Geen opname ontvangen.'});const id=String(req.body.id||'take').replace(/[^a-zA-Z0-9_-]/g,'_');const ext=req.file.mimetype.includes('mp4')?'.m4a':'.webm';const dest=path.join(takeDir,`${Date.now()}-${id}${ext}`);fs.renameSync(req.file.path,dest);res.json({ok:true,id,path:'/api/take/'+path.basename(dest),file:path.basename(dest)})});
app.get('/api/take/:file',(req,res)=>{const file=path.basename(req.params.file);const full=path.join(takeDir,file);if(!fs.existsSync(full))return res.sendStatus(404);res.sendFile(full)});
app.post('/api/export',async(req,res)=>{if(!currentVideo||!fs.existsSync(currentVideo))return res.status(400).json({error:'Upload eerst een film.'});const takes=Array.isArray(req.body.takes)?req.body.takes:[];if(!takes.length)return res.status(400).json({error:'Neem eerst minstens één take op.'});const valid=takes.filter(t=>t&&typeof t.file==='string'&&path.basename(t.file)===t.file&&fs.existsSync(path.join(takeDir,t.file)));if(!valid.length)return res.status(400).json({error:'Geen geldige opnames gevonden.'});const out=path.join(uploadDir,'Filmstupim-dub-'+Date.now()+'.mp4');const hasBg=fs.existsSync(currentBackground);const args=['-y','-i',currentVideo];let nextInput=1;if(hasBg){args.push('-i',currentBackground);nextInput++}valid.forEach(t=>args.push('-i',path.join(takeDir,t.file)));const filters=[];const labels=[];if(hasBg)filters.push('[1:a]volume=1.0[bg]');else filters.push('[0:a]volume=0.35[bg]');valid.forEach((t,i)=>{const inputIndex=nextInput+i;const delay=Math.max(0,Math.round(Number(t.start||0)*1000));filters.push(`[${inputIndex}:a]adelay=${delay}|${delay},aresample=44100,volume=1.0[a${i}]`);labels.push(`[a${i}]`)});filters.push(`[bg]${labels.join('')}amix=inputs=${valid.length+1}:duration=first:normalize=0,alimiter=limit=0.95[dub]`);args.push('-filter_complex',filters.join(';'),'-map','0:v:0','-map','[dub]','-c:v','copy','-c:a','aac','-b:a','192k','-shortest',out);try{await run('ffmpeg',args);res.download(out,'Filmstupim-dub.mp4',()=>{try{fs.unlinkSync(out)}catch{}})}catch(e){res.status(500).json({error:'Export mislukt: '+e.message})}});
function leave(socket){const room=socket.data.room;if(room&&rooms.has(room)){const set=rooms.get(room);set.delete(socket.id);const all=[...set].map(id=>({id,name:io.sockets.sockets.get(id)?.data.name||'Gast'}));socket.to(room).emit('peer-left',{id:socket.id,all});if(!all.length)rooms.delete(room)}}
io.on('connection',socket=>{
 socket.on('join',async({room,name,memberToken})=>{
  room=String(room||'').trim().toUpperCase();
  if(!room||!memberToken){socket.emit('room-error','Geen geldige kamer of toegangscode.');return}
  try{
   const check=await fetch(SUPABASE_URL+'/rest/v1/rpc/filmstupim_get_room_state',{
    method:'POST',
    headers:{'Content-Type':'application/json','apikey':SUPABASE_ANON_KEY,'Authorization':'Bearer '+SUPABASE_ANON_KEY},
    body:JSON.stringify({p_code:room,p_member_token:memberToken})
   });
   if(!check.ok){socket.emit('room-error','Kamer niet gevonden of toegangstoken ongeldig.');return}
   const state=await check.json();
   const verified=(state.members||[]).find(m=>m.display_name===String(name||'').slice(0,30));
   if(!verified){socket.emit('room-error','Deelnemer kon niet worden gecontroleerd.');return}
   leave(socket);
   let members=rooms.get(room)||new Set();
   if(members.size>=4&&!members.has(socket.id)){socket.emit('room-full');return}
   socket.data.room=room;socket.data.name=verified.display_name;
   const existing=[...members].map(id=>({id,name:io.sockets.sockets.get(id)?.data.name||'Gast'}));
   socket.join(room);members.add(socket.id);rooms.set(room,members);
   socket.emit('joined',{peers:existing});
   socket.to(room).emit('peer-joined',{id:socket.id,name:socket.data.name,all:[...members].map(id=>({id,name:io.sockets.sockets.get(id)?.data.name||'Gast'}))});
  }catch(e){socket.emit('room-error','Controle met Supabase mislukt. Controleer de internetverbinding van de host.')}
 });
 socket.on('signal',d=>{if(d?.to&&d.signal)io.to(d.to).emit('signal',{from:socket.id,signal:d.signal})});
 for(const event of ['media','transcript'])socket.on(event,d=>{if(socket.data.room&&d?.room===socket.data.room)socket.to(d.room).emit(event,d)});
 socket.on('disconnect',()=>leave(socket));
});
app.use(express.static(__dirname));
const port=process.env.PORT||3000;httpServer.listen(port,'0.0.0.0',()=>console.log(`Filmstupim draait op http://localhost:${port}`));
