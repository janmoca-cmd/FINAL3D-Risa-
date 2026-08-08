let THREE;
try {
  THREE = await import('https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.min.js');
} catch (primaryError) {
  console.warn('Primary Three.js CDN failed, trying fallback.', primaryError);
  try {
    THREE = await import('https://unpkg.com/three@0.185.1/build/three.module.min.js');
  } catch (fallbackError) {
    clearTimeout(window.__RISA3D_BOOT_TIMER);
    const overlay = document.getElementById('errorOverlay');
    const text = document.getElementById('errorText');
    if (text) text.textContent = '3D engine se nepodařilo načíst. Zkontroluj internet a obnov stránku.';
    if (overlay) overlay.classList.remove('hidden');
    throw fallbackError;
  }
}

const $ = (id) => document.getElementById(id);
const ui = {
  root: $('gameRoot'), start: $('startOverlay'), startBtn: $('startBtn'), loadStatus: $('loadStatus'), voiceStatus:$('voiceStatus'), voiceTestBtn:$('voiceTestBtn'),
  error: $('errorOverlay'), errorText: $('errorText'), reload: $('reloadBtn'),
  hearts: $('hearts'), wood: $('woodCount'), stone: $('stoneCount'), dirt: $('dirtCount'),
  woodSlot: $('woodSlot'), stoneSlot: $('stoneSlot'), dirtSlot: $('dirtSlot'),
  mission: $('missionText'), progress: $('missionProgress'), toast: $('toast'), hint: $('targetHint'),
  build: $('buildCount'), buildGoal: $('buildGoal'), inventory: $('inventory'), buildGuide:$('buildGuide'), buildStageTitle:$('buildStageTitle'), buildStageText:$('buildStageText'), buildStageProgress:$('buildStageProgress'), buildStageCount:$('buildStageCount'),
  musicBtn: $('musicBtn'), music: $('musicTrack'), chapter: $('chapterOverlay'),
  chapterTitle: $('chapterTitle'), chapterText: $('chapterText'),
  win: $('winOverlay'), winText: $('winText'), continueBtn: $('continueBtn'), resetBtn: $('resetBtn'),
  mineBtn: $('mineBtn'), buildBtn: $('buildBtn'), jumpBtn: $('jumpBtn')
};

const SAVE_KEY = 'risa_block_adventure_3d_v2_4_guided';
const SAVE_VERSION = 4;
const MAX_SAVED_BLOCKS = 500;
const MATERIAL_TARGETS = { wood: 15, stone: 9, dirt: 9 };
const BUILD_GOAL = 33;
const BUILD_STAGES = [
  {id:'foundation', title:'1/4 Kamenný základ', text:'Postav 9 kamenů jako podlahu a pevný základ.', type:'stone', count:9, speaker:'jirkochu'},
  {id:'lowerWalls', title:'2/4 Dřevěné stěny', text:'Postav 7 dřevěných bloků. Jedno místo zůstane volné jako dveře.', type:'wood', count:7, speaker:'jirichu'},
  {id:'upperWalls', title:'3/4 Horní patro stěn', text:'Přidej 8 dřevěných bloků nad první řadu stěn.', type:'wood', count:8, speaker:'jirichu'},
  {id:'roof', title:'4/4 Střecha', text:'Zakryj domeček 9 bloky hlíny. Krteček už se těší!', type:'dirt', count:9, speaker:'mole'}
];
ui.buildGoal.textContent = String(BUILD_GOAL);

let scene, camera, renderer, clock, raycaster;
let worldGroup, playerGroup, houseGuideGroup;
let terrainMesh;
let started = false, gameWon = false, musicOn = true;
let yaw = Math.PI * 0.1, pitch = 0.34;
let dragging = false, lastPointerX = 0, lastPointerY = 0;
let toastTimer = null, chapterTimer = null;
let sfxCtx = null;
let currentTarget = null;
let lastBuildStage = -1;
const announcedBuildStages = new Set();
const dialogue = {queue:[],active:false,current:null,voices:[],voiceReady:false,naturalAvailable:false,resumeWanted:false,resumeTimer:0,musicDucked:false,normalMusicVolume:.42};
const voiceProfiles={narrator:{rate:.96,pitch:1.00,volume:1.0,voiceIndex:0},jirichu:{rate:1.03,pitch:1.10,volume:1.0,voiceIndex:1},mole:{rate:1.06,pitch:1.22,volume:.98,voiceIndex:2},jirkochu:{rate:.91,pitch:.82,volume:1.0,voiceIndex:3},yellow:{rate:1.02,pitch:1.16,volume:1.0,voiceIndex:4}};
function voiceQualityScore(v){const n=(v?.name||'').toLowerCase(),l=(v?.lang||'').toLowerCase();if(!(l.startsWith('cs')||n.includes('czech')||n.includes('češt')))return -999;let s=0;if(/natural|neural|premium|enhanced/.test(n))s+=8;if(n.includes('google'))s+=6;if(n.includes('microsoft'))s+=4;if(/online|cloud/.test(n))s+=3;if(/jakub|anton|antonín|vlasta|zuzana|czech|češt/.test(n))s+=2;if(v.localService===false)s+=1;return s;}
function refreshVoices(){if(!('speechSynthesis'in window)||typeof SpeechSynthesisUtterance!=='function'){dialogue.voiceReady=true;dialogue.naturalAvailable=false;if(ui.voiceTestBtn)ui.voiceTestBtn.disabled=true;if(ui.voiceStatus){ui.voiceStatus.textContent='🔇 Přirozený český hlas není dostupný – robotický hlas je vypnutý.';ui.voiceStatus.classList.add('off');}return;}const all=speechSynthesis.getVoices()||[];dialogue.voices=all.filter(v=>voiceQualityScore(v)>=4).sort((a,b)=>voiceQualityScore(b)-voiceQualityScore(a));dialogue.voiceReady=all.length>0;dialogue.naturalAvailable=dialogue.voices.length>0;if(ui.voiceTestBtn)ui.voiceTestBtn.disabled=!dialogue.naturalAvailable;if(ui.voiceStatus){ui.voiceStatus.classList.toggle('good',dialogue.naturalAvailable);ui.voiceStatus.classList.toggle('off',dialogue.voiceReady&&!dialogue.naturalAvailable);if(dialogue.naturalAvailable){const names=[...new Set(dialogue.voices.slice(0,3).map(v=>v.name))].join(', ');ui.voiceStatus.textContent=`🎙️ Přirozené české dialogy připraveny: ${names}`;}else if(dialogue.voiceReady)ui.voiceStatus.textContent='🔇 Kvalitní český hlas nenalezen – raději bez hlasu než robot.';}}
function cleanSpeechText(text){return String(text||'').replace(/[„“"«»]/g,'').replace(/[💎❤️🔥👾🐾🍔🏁⬆🚀🏠🧱⛏️🪵🪨]/g,'').replace(/\s+/g,' ').trim();}
function pickVoice(speaker){if(!dialogue.naturalAvailable)return null;const p=voiceProfiles[speaker]||voiceProfiles.narrator;return dialogue.voices[p.voiceIndex%dialogue.voices.length]||dialogue.voices[0]||null;}
function estimateSpeechMs(text){const words=cleanSpeechText(text).split(/\s+/).filter(Boolean).length;return Math.max(1600,Math.min(6800,700+words*360));}
function pauseForDialogue(){
  clearTimeout(dialogue.resumeTimer);
  dialogue.resumeWanted=dialogue.resumeWanted||!!(musicOn&&started&&!gameWon);
  if(musicOn&&started&&!gameWon){
    dialogue.musicDucked=true;
    ui.music.volume=0;
  }
}
function queueDialogue(text,speaker='narrator',fallbackMs=3200,visualEl=null){if(!musicOn)return;const clean=cleanSpeechText(text);if(!clean)return;dialogue.queue.push({text:clean,speaker,fallbackMs,visualEl});if(!dialogue.active)playNextDialogue();}
function playNextDialogue(){
  if(!dialogue.queue.length){
    dialogue.active=false;dialogue.current=null;clearTimeout(dialogue.resumeTimer);
    dialogue.resumeTimer=setTimeout(()=>{
      if(dialogue.musicDucked){
        ui.music.volume=dialogue.normalMusicVolume;
        dialogue.musicDucked=false;
      }
      if(dialogue.resumeWanted&&musicOn&&started&&!gameWon&&!document.hidden){
        dialogue.resumeWanted=false;
        if(ui.music.paused)playMusic();
        else updateMusicButton();
      }
    },140);
    return;
  }
  dialogue.active=true;pauseForDialogue();const item=dialogue.queue.shift();dialogue.current=item;item.visualEl?.classList.add('speaking');const finish=()=>{item.visualEl?.classList.remove('speaking');if(dialogue.current===item)dialogue.current=null;playNextDialogue();};const voice=pickVoice(item.speaker);if(!voice||!('speechSynthesis'in window)){setTimeout(finish,Math.min(item.fallbackMs,estimateSpeechMs(item.text)));return;}try{const u=new SpeechSynthesisUtterance(item.text);const profile=voiceProfiles[item.speaker]||voiceProfiles.narrator;u.lang=voice.lang||'cs-CZ';u.voice=voice;u.rate=profile.rate;u.pitch=profile.pitch;u.volume=profile.volume;let done=false;const end=()=>{if(done)return;done=true;clearTimeout(watchdog);finish();};u.onend=end;u.onerror=end;const watchdog=setTimeout(end,Math.max(item.fallbackMs,estimateSpeechMs(item.text)+2200));speechSynthesis.speak(u);}catch(_){setTimeout(finish,Math.min(item.fallbackMs,estimateSpeechMs(item.text)));}}
function cancelDialogues(){
  dialogue.queue.length=0;dialogue.active=false;
  dialogue.current?.visualEl?.classList.remove('speaking');dialogue.current=null;
  clearTimeout(dialogue.resumeTimer);dialogue.resumeWanted=false;
  if(dialogue.musicDucked){
    ui.music.volume=dialogue.normalMusicVolume;
    dialogue.musicDucked=false;
  }
  try{window.speechSynthesis?.cancel();}catch(_){}
}

const input = { forward:false, back:false, left:false, right:false };
const state = {
  hearts: 3,
  inventory: { wood:0, stone:0, dirt:0 },
  selected: 'wood',
  mined: new Set(),
  built: new Map(),
  metMole: false,
  metJirichu: false,
  metDad: false,
  houseComplete: false,
  trophyGiven: false
};

const player = {
  pos: new THREE.Vector3(-11, 0, 10),
  velY: 0,
  grounded: true,
  radius: 0.38,
  jumpTime: -999,
  superUsed: false,
  safePos: new THREE.Vector3(-11, 0, 10)
};

const resourceMeshes = [];
const placedMeshes = [];
const solidMeshes = [];
const buildSurfaceMeshes = [];
const enemies = [];
const npcGroups = [];
const blueprint = [];
const blueGhosts = [];
const labels = [];

const boxGeo = new THREE.BoxGeometry(1,1,1);
const materials = {
  grass: new THREE.MeshLambertMaterial({color:0x64ad4c}),
  sand: new THREE.MeshLambertMaterial({color:0xe6c77b}),
  dirt: new THREE.MeshLambertMaterial({color:0x875b37}),
  dirtLight: new THREE.MeshLambertMaterial({color:0xa66c3d}),
  stone: new THREE.MeshLambertMaterial({color:0x7c8790}),
  stoneLight: new THREE.MeshLambertMaterial({color:0x9ca5aa}),
  wood: new THREE.MeshLambertMaterial({color:0x845330}),
  woodTop: new THREE.MeshLambertMaterial({color:0xb98248}),
  leaves: new THREE.MeshLambertMaterial({color:0x3d984a}),
  water: new THREE.MeshPhongMaterial({color:0x4aa7dc,transparent:true,opacity:.58,shininess:80}),
  yellow: new THREE.MeshLambertMaterial({color:0xf5cf38}),
  red: new THREE.MeshLambertMaterial({color:0xa72e32}),
  navy: new THREE.MeshLambertMaterial({color:0x19476b}),
  skin: new THREE.MeshLambertMaterial({color:0xf0b27c}),
  blond: new THREE.MeshLambertMaterial({color:0xf0c44b}),
  brownHair: new THREE.MeshLambertMaterial({color:0x5d3929}),
  mole: new THREE.MeshLambertMaterial({color:0x42342b}),
  slime: new THREE.MeshLambertMaterial({color:0x66cc56}),
  slimeDark: new THREE.MeshLambertMaterial({color:0x234f2a}),
  black: new THREE.MeshLambertMaterial({color:0x101820}),
  white: new THREE.MeshLambertMaterial({color:0xf5f6f2}),
  blue: new THREE.MeshLambertMaterial({color:0x1d71b8})
};

function fail(message) {
  console.error(message);
  clearTimeout(window.__RISA3D_BOOT_TIMER);
  started = false;
  try { renderer?.setAnimationLoop(null); } catch (_) {}
  try { ui.music?.pause(); } catch (_) {}
  ui.errorText.textContent = message || '3D svět se nenačetl.';
  ui.error.classList.remove('hidden');
}

try {
  if (!window.WebGL2RenderingContext && !window.WebGLRenderingContext) {
    throw new Error('Tento prohlížeč nepodporuje WebGL.');
  }
  init();
} catch (err) {
  fail('3D svět se nepodařilo spustit: ' + (err?.message || err));
}

function init() {
  refreshVoices();
  if('speechSynthesis' in window)speechSynthesis.addEventListener?.('voiceschanged',refreshVoices);
  setTimeout(refreshVoices,350);setTimeout(refreshVoices,1200);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x82c9ef);
  scene.fog = new THREE.Fog(0x82c9ef, 28, 62);

  camera = new THREE.PerspectiveCamera(64, innerWidth/innerHeight, 0.08, 120);
  camera.position.set(-11, 4, 16);

  renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.65));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute('aria-label','3D voxelový svět Ríša Block Adventure');
  ui.root.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    fail('3D grafika byla přerušena. Obnov stránku a hra se načte z uloženého postupu.');
  }, false);

  clock = new THREE.Clock();
  raycaster = new THREE.Raycaster();
  raycaster.far = 7;

  const hemi = new THREE.HemisphereLight(0xd8f2ff, 0x6b4a2b, 2.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1cc, 2.1);
  sun.position.set(-15, 26, 10);
  scene.add(sun);

  worldGroup = new THREE.Group();
  scene.add(worldGroup);

  buildTerrain();
  buildDecor();
  buildResources();
  buildHouseBlueprint();
  buildNPCs();
  buildEnemies();
  buildPlayer();

  loadSave();
  syncSaveToWorld();
  reconcileHouseState(false);
  bindControls();
  updateHUD();
  updateMission();
  ui.error.classList.add('hidden');
  onResize();
  window.addEventListener('resize', onResize);

  renderer.setAnimationLoop(loop);
  window.__RISA3D_READY = true;
  clearTimeout(window.__RISA3D_BOOT_TIMER);
  document.documentElement.dataset.gameStatus = 'ready';
  ui.startBtn.disabled = false;
  ui.startBtn.textContent = '▶ HRÁT 3D';
  ui.loadStatus.textContent = '3D svět připraven. Hudba se spustí po kliknutí na HRÁT.';
}

function buildTerrain() {
  const grassPositions = [];
  const sandPositions = [];
  const size = 34;
  for (let x=-size/2; x<size/2; x++) {
    for (let z=-size/2; z<size/2; z++) {
      const beach = x < -12 || z > 13;
      (beach ? sandPositions : grassPositions).push([x, -0.5, z]);
    }
  }
  terrainMesh = new THREE.InstancedMesh(boxGeo, materials.grass, grassPositions.length);
  const dummy = new THREE.Object3D();
  grassPositions.forEach((p,i)=>{dummy.position.set(...p);dummy.updateMatrix();terrainMesh.setMatrixAt(i,dummy.matrix);});
  terrainMesh.instanceMatrix.needsUpdate = true;
  terrainMesh.userData.kind = 'terrain';
  worldGroup.add(terrainMesh);
  buildSurfaceMeshes.push(terrainMesh);

  const sandMesh = new THREE.InstancedMesh(boxGeo, materials.sand, sandPositions.length);
  sandPositions.forEach((p,i)=>{dummy.position.set(...p);dummy.updateMatrix();sandMesh.setMatrixAt(i,dummy.matrix);});
  sandMesh.instanceMatrix.needsUpdate = true;
  sandMesh.userData.kind = 'terrain';
  worldGroup.add(sandMesh);
  buildSurfaceMeshes.push(sandMesh);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(90,90), materials.water);
  water.rotation.x = -Math.PI/2;
  water.position.y = -1.04;
  worldGroup.add(water);

  // Boundary hills are instanced to keep mobile draw calls low.
  const hillPositions=[];
  for (let i=0;i<70;i++) {
    const edge=i%4; let x,z;
    if(edge===0){x=-18-Math.floor(i/12)%3;z=-17+(i*5)%35;}
    else if(edge===1){x=18+Math.floor(i/12)%3;z=-17+(i*7)%35;}
    else if(edge===2){z=-18-Math.floor(i/12)%3;x=-17+(i*9)%35;}
    else{z=18+Math.floor(i/12)%3;x=-17+(i*11)%35;}
    const h=1+(i%4);
    for(let y=0;y<h;y++) hillPositions.push([x,y+.5,z]);
  }
  const hillMat=new THREE.MeshLambertMaterial({color:0x4d8f42});
  const hills=new THREE.InstancedMesh(boxGeo,hillMat,hillPositions.length);
  hillPositions.forEach((pos,i)=>{dummy.position.set(...pos);dummy.scale.set(.98,.98,.98);dummy.updateMatrix();hills.setMatrixAt(i,dummy.matrix);});
  dummy.scale.set(1,1,1); hills.instanceMatrix.needsUpdate=true; worldGroup.add(hills);

  // Path to the house plot.
  for(let i=0;i<16;i++){
    const x=-8+i;
    addCube(x,-.02,4-i*.55,materials.sand,.92,.08);
  }
}

function buildDecor() {
  // Clouds share one material to reduce allocations on mobile.
  const cloudMat=new THREE.MeshLambertMaterial({color:0xffffff,transparent:true,opacity:.82});
  for(let c=0;c<8;c++){
    const g=new THREE.Group();
    for(let i=0;i<5;i++){
      const m=new THREE.Mesh(boxGeo,cloudMat);
      m.scale.set(2.2, .8, 1.2);
      m.position.set(i*1.4, (i%2)*.35, (i%3)*.45);
      g.add(m);
    }
    g.position.set(-25+c*8, 10+(c%3)*1.4, -15+(c%4)*10);
    g.userData.cloudSpeed=.2+(c%3)*.06;
    scene.add(g);
    labels.push(g); // reused as animated decor list
  }

  // Flowers / coral-like decorations share materials instead of allocating one material per mesh.
  const stemMat=new THREE.MeshLambertMaterial({color:0x3d8f46});
  const flowerMats=[0xff7aa2,0xffd34d,0x7ae2ff,0xb68cff].map(color=>new THREE.MeshLambertMaterial({color}));
  for(let i=0;i<45;i++){
    const x=-15+(i*7%30), z=-14+(i*11%28);
    if(Math.abs(x-8)<5 && Math.abs(z+7)<5) continue;
    const stem=addCube(x,.14,z,stemMat,.12,.28);
    const head=addCube(x,.42,z,flowerMats[i%flowerMats.length],.28,.28);
    stem.userData.decor=head.userData.decor=true;
  }
}

function buildResources() {
  const trees=[
    [-12,5],[-8,12],[-4,8],[-2,-12],[3,11],[5,5],[11,8],[13,2],[-10,-6],[14,-12],[1,-3]
  ];
  trees.forEach((p,i)=>createTree(`tree-${i}`,p[0],p[1]));

  const rocks=[
    [-9,1],[-6,-8],[-1,13],[2,7],[5,-12],[10,12],[13,6],[14,-3],[-14,-11],[-3,-5],[7,1],[11,-14]
  ];
  rocks.forEach((p,i)=>createRock(`rock-${i}`,p[0],p[1]));

  const dirts=[
    [-13,10],[-7,7],[-5,-13],[0,10],[4,13],[8,10],[13,10],[15,-7],[-12,-2],[2,-9],[11,-1]
  ];
  dirts.forEach((p,i)=>createDirtPile(`dirt-${i}`,p[0],p[1]));
}

function createTree(id,x,z){
  const g=new THREE.Group();g.position.set(x,0,z);worldGroup.add(g);
  const trunk=new THREE.Mesh(boxGeo,materials.wood);trunk.scale.set(.72,2.7,.72);trunk.position.y=1.35;g.add(trunk);
  trunk.userData={kind:'resource',resource:'wood',yield:4,id,root:g,label:'Dřevo +4'};
  resourceMeshes.push(trunk);solidMeshes.push(trunk);
  for(let ix=-1;ix<=1;ix++)for(let iz=-1;iz<=1;iz++){
    const leaf=new THREE.Mesh(boxGeo,materials.leaves);leaf.scale.set(.9,.9,.9);leaf.position.set(ix*.75,3.0,iz*.75);g.add(leaf);
  }
  const top=new THREE.Mesh(boxGeo,materials.leaves);top.scale.set(1.15,.9,1.15);top.position.y=3.8;g.add(top);
  g.userData.resourceId=id;
}

function createRock(id,x,z){
  const g=new THREE.Group();g.position.set(x,0,z);worldGroup.add(g);
  const rock=new THREE.Mesh(boxGeo,materials.stone);rock.scale.set(1.25,.95,1.15);rock.position.y=.48;g.add(rock);
  const cap=new THREE.Mesh(boxGeo,materials.stoneLight);cap.scale.set(.65,.4,.68);cap.position.set(.25,1.05,-.15);g.add(cap);
  rock.userData={kind:'resource',resource:'stone',yield:3,id,root:g,label:'Kámen +3'};
  resourceMeshes.push(rock);solidMeshes.push(rock);g.userData.resourceId=id;
}

function createDirtPile(id,x,z){
  const g=new THREE.Group();g.position.set(x,0,z);worldGroup.add(g);
  const dirt=new THREE.Mesh(boxGeo,materials.dirtLight);dirt.scale.set(1.15,.72,1.15);dirt.position.y=.36;g.add(dirt);
  dirt.userData={kind:'resource',resource:'dirt',yield:3,id,root:g,label:'Hlína +3'};
  resourceMeshes.push(dirt);solidMeshes.push(dirt);g.userData.resourceId=id;
}

function buildHouseBlueprint() {
  houseGuideGroup=new THREE.Group();scene.add(houseGuideGroup);const cx=8,cz=-7;const defs=[];
  for(let z=0;z<3;z++)for(let x=0;x<3;x++)defs.push({pos:[cx+x-1,.5,cz+z-1],type:'stone',stage:0});
  for(let z=0;z<3;z++)for(let x=0;x<3;x++){if(!(x===0||x===2||z===0||z===2))continue;if(z===2&&x===1)continue;defs.push({pos:[cx+x-1,1.5,cz+z-1],type:'wood',stage:1});}
  for(let z=0;z<3;z++)for(let x=0;x<3;x++)if(x===0||x===2||z===0||z===2)defs.push({pos:[cx+x-1,2.5,cz+z-1],type:'wood',stage:2});
  for(let z=0;z<3;z++)for(let x=0;x<3;x++)defs.push({pos:[cx+x-1,3.5,cz+z-1],type:'dirt',stage:3});
  defs.forEach((d,i)=>{const pos=new THREE.Vector3(...d.pos);blueprint.push({index:i,pos,type:d.type,stage:d.stage});const ghostMat=new THREE.MeshBasicMaterial({color:0x65e8ff,transparent:true,opacity:.12,wireframe:true,depthTest:false});const ghost=new THREE.Mesh(boxGeo,ghostMat);ghost.position.copy(pos);ghost.visible=false;ghost.userData={blueprintIndex:i,kind:'blueprintGhost'};ghost.renderOrder=20;houseGuideGroup.add(ghost);blueGhosts.push(ghost);});
  const plotMat=new THREE.MeshBasicMaterial({color:0x46d7ff,transparent:true,opacity:.14,side:THREE.DoubleSide});const plot=new THREE.Mesh(new THREE.PlaneGeometry(5.2,5.2),plotMat);plot.rotation.x=-Math.PI/2;plot.position.set(cx,.012,cz);houseGuideGroup.add(plot);houseGuideGroup.visible=false;
  const sign=createTextSprite('🏠 RÍŠŮV POZEMEK','#ffe06a');sign.position.set(cx,2.1,cz+3.4);scene.add(sign);
}

function buildNPCs(){
  const mole=createMole();mole.position.set(-10,0,7);scene.add(mole);npcGroups.push({id:'mole',group:mole,radius:2.4});
  const brother=createHuman('JIRICHU',materials.red,materials.brownHair);brother.position.set(5,0,-3);scene.add(brother);npcGroups.push({id:'brother',group:brother,radius:2.5});
  const dad=createHuman('JIRKOCHU',materials.navy,new THREE.MeshLambertMaterial({color:0xc4b596}));dad.position.set(12,0,-2);scene.add(dad);npcGroups.push({id:'dad',group:dad,radius:2.6});
  const yellow=createYellowFriend();yellow.position.set(13,0,-10);scene.add(yellow);npcGroups.push({id:'yellow',group:yellow,radius:2.5});
}

function createHuman(label,shirt,hair){
  const g=new THREE.Group();
  addPart(g,0,.95,0,.75,1.0,.42,shirt);
  addPart(g,0,1.7,0,.62,.62,.62,materials.skin);
  addPart(g,0,2.04,-.02,.68,.16,.66,hair);
  addPart(g,-.23,1.75,-.32,.08,.08,.06,materials.black);addPart(g,.23,1.75,-.32,.08,.08,.06,materials.black);
  addPart(g,-.27,.28,0,.24,.58,.28,materials.navy);addPart(g,.27,.28,0,.24,.58,.28,materials.navy);
  addPart(g,-.49,1.0,0,.18,.78,.23,materials.skin);addPart(g,.49,1.0,0,.18,.78,.23,materials.skin);
  const s=createTextSprite(label,'#ffffff');s.position.set(0,2.7,0);g.add(s);return g;
}
function createMole(){
  const g=new THREE.Group();addPart(g,0,.62,0,.88,1.05,.68,materials.mole);addPart(g,0,1.2,-.05,.68,.6,.62,materials.mole);
  addPart(g,-.22,1.27,-.34,.1,.1,.08,materials.white);addPart(g,.22,1.27,-.34,.1,.1,.08,materials.white);addPart(g,0,1.08,-.38,.12,.1,.08,materials.black);
  const s=createTextSprite('KRTEČEK','#ffe06a');s.position.set(0,2.0,0);g.add(s);return g;
}
function createYellowFriend(){
  const g=new THREE.Group();addPart(g,0,1.0,0,.95,1.5,.48,materials.yellow);addPart(g,-.23,1.2,-.27,.16,.2,.06,materials.white);addPart(g,.23,1.2,-.27,.16,.2,.06,materials.white);
  addPart(g,-.23,1.2,-.31,.06,.08,.04,materials.blue);addPart(g,.23,1.2,-.31,.06,.08,.04,materials.blue);addPart(g,0,.86,-.28,.5,.08,.05,materials.white);
  addPart(g,-.27,.14,0,.2,.55,.24,materials.dirt);addPart(g,.27,.14,0,.2,.55,.24,materials.dirt);
  const s=createTextSprite('ŽLUTÝ KAMARÁD','#ffe06a');s.position.set(0,2.2,0);g.add(s);return g;
}
function addPart(group,x,y,z,sx,sy,sz,mat){const m=new THREE.Mesh(boxGeo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);group.add(m);return m;}

function buildEnemies(){
  const data=[[-2,3,2.2],[7,8,2.6],[10,-13,2.0],[-8,-10,2.3]];
  data.forEach((d,i)=>{
    const g=new THREE.Group();
    addPart(g,0,.42,0,.88,.75,.88,materials.slime);addPart(g,-.2,.52,-.46,.12,.13,.05,materials.black);addPart(g,.2,.52,-.46,.12,.13,.05,materials.black);
    const s=createTextSprite('SLIZOUN','#c8ff9d');s.position.set(0,1.3,0);g.add(s);
    g.position.set(d[0],0,d[1]);scene.add(g);
    enemies.push({group:g,base:new THREE.Vector3(d[0],0,d[1]),axis:i%2?'x':'z',range:d[2],speed:.85+i*.13,phase:i,defeated:false});
  });
}

function buildPlayer(){
  playerGroup=new THREE.Group();
  addPart(playerGroup,0,.82,0,.7,.9,.4,materials.blue);
  addPart(playerGroup,0,1.55,0,.62,.62,.62,materials.skin);
  addPart(playerGroup,0,1.88,.02,.68,.18,.66,materials.blond);
  addPart(playerGroup,-.23,1.6,-.33,.07,.07,.05,new THREE.MeshLambertMaterial({color:0x617a4b}));
  addPart(playerGroup,.23,1.6,-.33,.07,.07,.05,new THREE.MeshLambertMaterial({color:0x617a4b}));
  addPart(playerGroup,-.24,.24,0,.22,.52,.25,materials.navy);addPart(playerGroup,.24,.24,0,.22,.52,.25,materials.navy);
  addPart(playerGroup,-.45,.82,0,.15,.72,.2,materials.skin);addPart(playerGroup,.45,.82,0,.15,.72,.2,materials.skin);
  const name=createTextSprite('RÍŠA','#ffffff');name.position.set(0,2.45,0);playerGroup.add(name);
  playerGroup.position.copy(player.pos);scene.add(playerGroup);
}

function addCube(x,y,z,mat,scale=1,height=null){
  const m=new THREE.Mesh(boxGeo,mat);m.position.set(x,y,z);m.scale.set(scale,height??scale,scale);worldGroup.add(m);return m;
}

function createTextSprite(text,color='#ffffff'){
  const c=document.createElement('canvas');c.width=512;c.height=128;const ctx=c.getContext('2d');
  ctx.fillStyle='rgba(3,16,25,.76)';if(ctx.roundRect){ctx.beginPath();ctx.roundRect(12,22,488,82,22);ctx.fill();}else{ctx.fillRect(12,22,488,82);}
  ctx.font='900 42px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(text,256,64);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false});const s=new THREE.Sprite(mat);s.scale.set(3.2,.8,1);return s;
}

function bindControls(){
  ui.voiceTestBtn.addEventListener('click',()=>{if(!dialogue.naturalAvailable)return;cancelDialogues();const tests=[['Ahoj Ríšo! Tady Jirichu. Ukážu ti, jak postavit domeček.','jirichu'],['Ahoj méďo! Tady Krteček. Já budu tvůj pomocník.','mole'],['Ahoj Ríšo. Jirkochu hlásí: nejdřív pořádný kamenný základ.','jirkochu'],['Ahoj Ríšo! Až bude domeček hotový, přijď za mnou.','yellow']];for(const [text,speaker] of tests)dialogue.queue.push({text,speaker,fallbackMs:3600,visualEl:null});if(!dialogue.active)playNextDialogue();});
  ui.startBtn.addEventListener('click',async()=>{
    cancelDialogues();
    started=true;
    ui.start.classList.add('hidden');
    ui.music.currentTime=0;
    const musicStarted=await playMusic();
    setTimeout(()=>{
      if(started&&!gameWon){
        showChapter('KAPITOLA 1','Ahoj Ríšo! Najdi Krtečka u stromů. Ukáže ti, jak získat bloky na domeček.','narrator');
      }
    },musicStarted?850:100);
  });
  ui.reload.addEventListener('click',()=>location.reload());
  let lastMusicPointerToggle=0;
  const toggleMusic=()=>{
    musicOn=!musicOn;
    if(!musicOn){cancelDialogues();pauseMusic();}
    else if(started&&!gameWon){playMusic();}
    updateMusicButton();
  };
  ui.musicBtn.addEventListener('pointerup',(e)=>{
    e.preventDefault();
    lastMusicPointerToggle=performance.now();
    toggleMusic();
  });
  ui.musicBtn.addEventListener('click',(e)=>{
    if(performance.now()-lastMusicPointerToggle<600)return;
    e.preventDefault();
    toggleMusic();
  });
  ui.continueBtn.addEventListener('click',()=>{ui.win.classList.add('hidden');gameWon=false;started=true;toast('Volná stavba odemčena. Stav si dál, jak chceš! 🧱',2600);});
  ui.resetBtn.addEventListener('click',()=>{localStorage.removeItem(SAVE_KEY);location.reload();});
  ui.music.addEventListener('error',()=>toast('Hudbu se nepodařilo načíst, hra ale funguje dál. 🎵',3000));
  document.addEventListener('visibilitychange',()=>{
    Object.keys(input).forEach(k=>input[k]=false);
    dragging=false;
    if(document.hidden){cancelDialogues();ui.music.volume=dialogue.normalMusicVolume;ui.music.pause();}
    else if(started&&musicOn&&!dialogue.active){playMusic();}
  });

  const keyMap={KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right'};
  addEventListener('keydown',(e)=>{
    if(keyMap[e.code]){input[keyMap[e.code]]=true;e.preventDefault();}
    if(e.code==='Space'&&!e.repeat){jump();e.preventDefault();}
    if(e.code==='KeyE'&&!e.repeat){mine();e.preventDefault();}
    if(e.code==='KeyF'&&!e.repeat){build();e.preventDefault();}
    if(e.code==='Digit1')selectMaterial('wood');
    if(e.code==='Digit2')selectMaterial('stone');
    if(e.code==='Digit3')selectMaterial('dirt');
  });
  addEventListener('keyup',(e)=>{if(keyMap[e.code]){input[keyMap[e.code]]=false;e.preventDefault();}});
  addEventListener('blur',()=>{Object.keys(input).forEach(k=>input[k]=false);dragging=false;});

  renderer.domElement.addEventListener('contextmenu',(e)=>{e.preventDefault();if(started)build();});
  renderer.domElement.addEventListener('pointerdown',(e)=>{
    if(e.pointerType==='mouse' && e.button!==0) return;
    dragging=true;lastPointerX=e.clientX;lastPointerY=e.clientY;
    try{renderer.domElement.setPointerCapture(e.pointerId);}catch(_){}
  });
  renderer.domElement.addEventListener('pointermove',(e)=>{
    if(!dragging||!started)return;
    const dx=e.clientX-lastPointerX,dy=e.clientY-lastPointerY;lastPointerX=e.clientX;lastPointerY=e.clientY;
    yaw-=dx*.006;pitch=Math.max(.12,Math.min(.72,pitch-dy*.0045));
  });
  const stopCameraDrag=(e)=>{dragging=false;try{renderer.domElement.releasePointerCapture(e.pointerId);}catch(_){}};
  renderer.domElement.addEventListener('pointerup',stopCameraDrag);
  renderer.domElement.addEventListener('pointercancel',stopCameraDrag);

  document.querySelectorAll('.slot').forEach(btn=>btn.addEventListener('click',()=>selectMaterial(btn.dataset.material)));

  document.querySelectorAll('[data-move]').forEach(btn=>{
    const k=btn.dataset.move;
    const on=(e)=>{e.preventDefault();input[k]=true;btn.classList.add('pressed');};
    const off=(e)=>{e.preventDefault();input[k]=false;btn.classList.remove('pressed');};
    btn.addEventListener('pointerdown',on);btn.addEventListener('pointerup',off);btn.addEventListener('pointercancel',off);btn.addEventListener('pointerleave',off);
  });
  ui.jumpBtn.addEventListener('pointerdown',(e)=>{e.preventDefault();jump();});
  ui.mineBtn.addEventListener('pointerdown',(e)=>{e.preventDefault();mine();});
  ui.buildBtn.addEventListener('pointerdown',(e)=>{e.preventDefault();build();});
}

function jump(){
  if(!started||gameWon)return;
  const now=performance.now();
  const doubleTap=now-player.jumpTime<320;
  player.jumpTime=now;
  if(doubleTap&&!player.superUsed){
    player.velY=10.6;player.grounded=false;player.superUsed=true;return;
  }
  if(player.grounded){
    player.velY=6.7;player.grounded=false;player.superUsed=false;beep(520,.05);
  }
}

function mine(){
  if(!started||gameWon)return;const hit=findTarget(true);if(!hit){toast('Přibliž se ke stromu, kameni nebo hlíně.',2100,'narrator',true);return;}const mesh=hit.object;
  if(mesh.userData.kind==='placed'){const key=mesh.userData.buildKey,type=mesh.userData.materialType;state.inventory[type]++;state.built.delete(key);removePlacedMesh(mesh);reconcileHouseState(false);save();updateHUD();updateMission();microToast(`Blok vrácen: ${nice(type)} +1`,1600);beep(380,.05);return;}
  const d=mesh.userData;if(d.kind!=='resource')return;state.inventory[d.resource]+=d.yield;state.mined.add(d.id);if(d.root)d.root.visible=false;removeSolid(mesh);save();updateHUD();updateMission();microToast(`${d.label}`,1500);beep(d.resource==='wood'?430:d.resource==='stone'?330:390,.07);
}

function build(){
  if(!started||gameWon)return;if(!state.metJirichu){toast('Ahoj Ríšo! Nejdřív nasbírej materiál a doběhni za Jirichu k pozemku.',2800,'jirichu',true);return;}
  const nearPlot=Math.hypot(player.pos.x-8,player.pos.z+7)<7.0;
  if(!state.houseComplete){if(!nearPlot){toast('Ríšo, vrať se na svítící stavební pozemek. Domeček stavíme tam.',2600,'jirichu',true);return;}const next=getNextBlueprintTarget();if(!next){reconcileHouseState(true);return;}const required=next.type;selectMaterial(required);if(state.inventory[required]<=0){toast(`Došel ti ${nice(required)}. Běž ještě něco vytěžit.`,2600,next.stage===0?'jirkochu':next.stage===3?'mole':'jirichu',true);return;}const distXZ=Math.hypot(player.pos.x-next.pos.x,player.pos.z-next.pos.z);if(distXZ>5.2){toast('Přijdi blíž ke žluté kostce a zmáčkni STAVĚT.',2300,'jirichu',true);return;}placeBlock(next.pos,required,true,next);return;}
  let type=state.selected;if(state.inventory[type]<=0){const fallback=['wood','stone','dirt'].find(t=>state.inventory[t]>0);if(!fallback){toast('Nemáš žádný materiál. Nejdřív něco vytěž.',2200,'narrator',true);return;}type=fallback;selectMaterial(type);}const hit=findBuildSurface();let pos;if(hit){const normal=hit.face?.normal?.clone()||new THREE.Vector3(0,1,0);if(hit.object.isInstancedMesh){const nmat=new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);normal.applyMatrix3(nmat).normalize();}else normal.transformDirection(hit.object.matrixWorld);pos=hit.point.clone().add(normal.multiplyScalar(.52));pos.set(Math.round(pos.x),Math.floor(pos.y)+.5,Math.round(pos.z));}else{const f=forwardVector();pos=player.pos.clone().add(f.multiplyScalar(2.2));pos.set(Math.round(pos.x),.5,Math.round(pos.z));}if(pos.y<.5||pos.y>7.5){microToast('Tady blok položit nejde.',1500);return;}if(Math.hypot(pos.x-player.pos.x,pos.z-player.pos.z)<.9&&Math.abs(pos.y-player.pos.y)<1.7){microToast('Nestav blok přímo do Ríši. 😄',1500);return;}placeBlock(pos,type,false,null);
}

function placeBlock(pos,type,guided,target=null){
  const key=keyFor(pos);if(state.built.has(key)){microToast('Tady už blok je.',1400);return;}if(state.inventory[type]<=0){toast(`Došel ti ${nice(type)}.`,1800,'narrator',true);return;}state.inventory[type]--;state.built.set(key,{x:pos.x,y:pos.y,z:pos.z,type});createPlacedMesh(pos,type,key);save();updateHUD();updateMission();const houseCount=getHouseCount();microToast(guided?`Domeček ${houseCount}/${BUILD_GOAL}`:`Postaven: ${nice(type)}`,1300);beep(610,.04);const previousStage=target?.stage??-1;const next=getNextBlueprintTarget();if(guided&&(!next||next.stage!==previousStage))announceBuildStage(next?.stage??4);if(houseCount>=BUILD_GOAL&&!state.houseComplete)completeHouse();
}

function createPlacedMesh(pos,type,key){
  const mesh=new THREE.Mesh(boxGeo,materials[type]);mesh.position.copy(pos);mesh.userData={kind:'placed',materialType:type,buildKey:key};
  scene.add(mesh);placedMeshes.push(mesh);solidMeshes.push(mesh);buildSurfaceMeshes.push(mesh);
  const ghost=blueGhosts.find(g=>g.userData.blueprintIndex===blueprint.findIndex(b=>keyFor(b.pos)===key));
  if(ghost)ghost.visible=false;
}

function blueprintComplete(b){const placed=state.built.get(keyFor(b.pos));return !!placed&&placed.type===b.type;}
function getHouseCount(){let n=0;for(const b of blueprint)if(blueprintComplete(b))n++;return n;}
function getNextBlueprintTarget(){return blueprint.find(b=>!blueprintComplete(b))||null;}
function getStageProgress(stageIndex){const slots=blueprint.filter(b=>b.stage===stageIndex);const done=slots.filter(blueprintComplete).length;return {done,total:slots.length};}
function getCurrentBuildStage(){const next=getNextBlueprintTarget();return next?next.stage:4;}
function announceBuildStage(stageIndex){if(stageIndex>=4||announcedBuildStages.has(stageIndex))return;announcedBuildStages.add(stageIndex);const s=BUILD_STAGES[stageIndex];selectMaterial(s.type);const intros=['Ahoj Ríšo. Začneme jako pořádní stavitelé: devět kamenů vytvoří pevný základ.','Výborně Ríšo! Základ drží. Teď dřevěné stěny a vpředu necháme otvor na dveře.','Paráda, méďo! Teď druhá řada dřevěných stěn. Domeček už dostává tvar.','Ahoj méďo! Poslední krok je střecha. Devět bloků hlíny a máme hotovo!'];showChapter(s.title,intros[stageIndex],s.speaker);}
function updateHouseGuide(){const active=state.metJirichu&&!state.houseComplete;ui.buildGuide.classList.toggle('hidden',!active);houseGuideGroup.visible=active;const stage=getCurrentBuildStage();if(!active||stage>=4){blueGhosts.forEach(g=>g.visible=false);document.querySelectorAll('.slot').forEach(b=>b.classList.remove('required'));return;}const s=BUILD_STAGES[stage],prog=getStageProgress(stage);ui.buildStageTitle.textContent=s.title;ui.buildStageText.textContent=s.text;ui.buildStageCount.textContent=`${prog.done} / ${prog.total}`;ui.buildStageProgress.style.width=`${prog.total?prog.done/prog.total*100:0}%`;document.querySelectorAll('.slot').forEach(b=>b.classList.toggle('required',b.dataset.material===s.type));const next=getNextBlueprintTarget();blueGhosts.forEach((g,i)=>{const b=blueprint[i];if(blueprintComplete(b)||b.stage!==stage){g.visible=false;return;}g.visible=true;const isNext=next&&b.index===next.index;g.material.color.setHex(isNext?0xffd84f:0x65e8ff);g.material.opacity=isNext?0.55:0.12;g.scale.setScalar(isNext?1.06:1.0);});if(lastBuildStage!==stage){lastBuildStage=stage;selectMaterial(s.type);}}

function reconcileHouseState(announce=true){
  const complete=getHouseCount()>=BUILD_GOAL;
  if(!complete){
    const wasComplete=state.houseComplete;
    state.houseComplete=false; state.trophyGiven=false; gameWon=false;
    if(announce&&wasComplete)toast('Domečku chybí blok. Oprav ho podle modrého plánu. 🧱',2600);
    return;
  }
  if(!state.houseComplete){
    if(announce)completeHouse();
    else state.houseComplete=true;
  }
}

function completeHouse(){
  state.houseComplete=true;state.trophyGiven=false;save();updateMission();updateHouseGuide();
  showChapter('DOMEČEK HOTOVÝ!','Ríšo, domeček stojí! Krteček má kamenný základ, dřevěné stěny, dveře i střechu. Teď se běž pochlubit žlutému kamarádovi za domem!','mole');
  microToast('🏠 DOMEČEK STOJÍ! +100 RÍŠA XP',3000);victoryFanfare();
}

function findTarget(includePlaced){
  raycaster.setFromCamera(new THREE.Vector2(0,0),camera);
  const targets=includePlaced?[...resourceMeshes.filter(m=>m.visible&&m.parent?.visible!==false),...placedMeshes.filter(m=>m.visible)]:resourceMeshes.filter(m=>m.visible&&m.parent?.visible!==false);
  const hits=raycaster.intersectObjects(targets,false);
  if(hits[0]&&hits[0].distance<=7)return hits[0];
  // accessibility fallback: nearest resource in front/near player
  const f=forwardVector();
  let best=null,bestScore=999;
  for(const m of targets){
    const wp=new THREE.Vector3();m.getWorldPosition(wp);const v=wp.clone().sub(player.pos);const dist=v.length();
    if(dist>3.0)continue;const dot=v.normalize().dot(f);if(dot<-.1)continue;
    const score=dist-dot*.4;if(score<bestScore){bestScore=score;best={object:m,distance:dist,point:wp,face:null};}
  }
  return best;
}
function findBuildSurface(){
  raycaster.setFromCamera(new THREE.Vector2(0,0),camera);
  const hits=raycaster.intersectObjects(buildSurfaceMeshes.filter(m=>m.visible!==false),false);
  return hits.find(h=>h.distance<=7)||null;
}

function updateTargetHint(){
  if(!started||gameWon){ui.hint.classList.add('hidden');return;}
  if(state.metJirichu&&!state.houseComplete&&Math.hypot(player.pos.x-8,player.pos.z+7)<7){const next=getNextBlueprintTarget();if(next){ui.hint.textContent=`🟨 DALŠÍ BLOK: ${nice(next.type).toUpperCase()} · F / 🧱 STAVĚT`;ui.hint.classList.remove('hidden');return;}}
  const hit=findTarget(true);if(!hit){currentTarget=null;ui.hint.classList.add('hidden');return;}currentTarget=hit.object;const d=currentTarget.userData;ui.hint.textContent=d.kind==='placed'?`E: rozebrat ${nice(d.materialType)} · F: stavět`:`E / ⛏️: ${d.label}`;ui.hint.classList.remove('hidden');
}

function selectMaterial(type){
  if(!['wood','stone','dirt'].includes(type))return;
  state.selected=type;
  document.querySelectorAll('.slot').forEach(b=>b.classList.toggle('selected',b.dataset.material===type));
}

function updateMission(){const totalTargets=MATERIAL_TARGETS.wood+MATERIAL_TARGETS.stone+MATERIAL_TARGETS.dirt;const collected=Math.min(state.inventory.wood,MATERIAL_TARGETS.wood)+Math.min(state.inventory.stone,MATERIAL_TARGETS.stone)+Math.min(state.inventory.dirt,MATERIAL_TARGETS.dirt);const hc=getHouseCount();if(state.houseComplete&&state.trophyGiven){ui.mission.textContent='Mise splněna! Teď je odemčené volné stavění.';ui.progress.style.width='100%';}else if(state.houseComplete){ui.mission.textContent='Domeček je hotový! Běž za žlutým kamarádem za domem.';ui.progress.style.width='100%';}else if(!state.metMole){ui.mission.textContent='1. Najdi Krtečka u stromů.';ui.progress.style.width='5%';}else if(!state.metJirichu&&!hasMaterials()){ui.mission.textContent=`2. Nasbírej: 🪵 ${state.inventory.wood}/${MATERIAL_TARGETS.wood} · 🪨 ${state.inventory.stone}/${MATERIAL_TARGETS.stone} · 🟫 ${state.inventory.dirt}/${MATERIAL_TARGETS.dirt}`;ui.progress.style.width=(8+collected/totalTargets*42)+'%';}else if(!state.metJirichu){ui.mission.textContent='3. Materiál máš. Najdi Jirichu u stavebního pozemku.';ui.progress.style.width='52%';}else{const stage=getCurrentBuildStage();const s=BUILD_STAGES[Math.min(stage,3)];const prog=stage<4?getStageProgress(stage):{done:0,total:0};ui.mission.textContent=stage<4?`4. ${s.title}: ${prog.done}/${prog.total}. Mačkej F / STAVĚT u žluté kostky.`:'Domeček je hotový!';ui.progress.style.width=(55+hc/BUILD_GOAL*44)+'%';}ui.build.textContent=String(hc);updateHouseGuide();}

function hasMaterials(){
  return state.inventory.wood>=MATERIAL_TARGETS.wood&&state.inventory.stone>=MATERIAL_TARGETS.stone&&state.inventory.dirt>=MATERIAL_TARGETS.dirt;
}

function updateHUD(){
  ui.hearts.textContent=String(state.hearts);
  ui.wood.textContent=ui.woodSlot.textContent=String(state.inventory.wood);
  ui.stone.textContent=ui.stoneSlot.textContent=String(state.inventory.stone);
  ui.dirt.textContent=ui.dirtSlot.textContent=String(state.inventory.dirt);
  ui.build.textContent=String(getHouseCount());
}

function updateNPCs(){for(const n of npcGroups){const dist=player.pos.distanceTo(n.group.position);if(dist>n.radius)continue;if(n.id==='mole'&&!state.metMole){state.metMole=true;player.safePos.set(-9,0,8);showChapter('KRTEČEK','Ahoj méďo! Nejdřív si nasbíráme stavební bloky. Potřebuješ patnáct dřeva, devět kamene a devět hlíny. Namiř křížek na surovinu a zmáčkni E nebo TĚŽIT.','mole');save();updateMission();}if(n.id==='brother'&&!state.metJirichu&&hasMaterials()){state.metJirichu=true;player.safePos.set(4,0,-1);showChapter('JIRICHU – STAVITEL','Ahoj Ríšo! Teď už je to jednoduché. Domeček postavíme ve čtyřech krocích. Vždy svítí jen jedna žlutá kostka. Přijdi k ní a zmáčkni STAVĚT.','jirichu');announceBuildStage(0);save();updateMission();}else if(n.id==='brother'&&!state.metJirichu&&!hasMaterials()){toastOnce('brother-wait','Ahoj Ríšo! Ještě nemáš všechen materiál. Podívej se vlevo nahoře na počty.',3000,'jirichu',true);}if(n.id==='dad'&&!state.metDad){state.metDad=true;player.safePos.set(10,0,-1);showChapter('JIRKOCHU','Ahoj Ríšo. Já bych začal kamenem. Pevný základ, potom dřevo a nakonec střecha. A hlavně klid, méďo. Baník!','jirkochu');save();}if(n.id==='yellow'&&state.houseComplete&&!state.trophyGiven&&!gameWon){state.trophyGiven=true;save();updateMission();gameWon=true;started=false;showChapter('ŽLUTÝ KAMARÁD','Ahoj Ríšo! Domeček je parádní. Krteček má kde bydlet a diamantový pohár je tvůj!','yellow');setTimeout(()=>ui.win.classList.remove('hidden'),650);}else if(n.id==='yellow'&&!state.houseComplete){toastOnce('yellow-wait','Ahoj Ríšo! Nejdřív dokonči Krtečkův domeček. Pak přijď za mnou.',2800,'yellow',true);}}}

const onceTimes=new Map();
function toastOnce(key,text,ms=2200,speaker='narrator',speak=true){
  const now=performance.now();if(now-(onceTimes.get(key)||0)<6000)return;onceTimes.set(key,now);toast(text,ms,speaker,speak);
}

function updateEnemies(dt,time){
  for(const e of enemies){
    if(e.defeated){e.group.visible=false;continue;}
    const off=Math.sin(time*e.speed+e.phase)*e.range;
    e.group.position[e.axis]=e.base[e.axis]+off;
    e.group.position.y=Math.abs(Math.sin(time*3+e.phase))*.18;
    const dx=player.pos.x-e.group.position.x,dz=player.pos.z-e.group.position.z;
    const dist=Math.hypot(dx,dz);
    if(dist<.8){
      if(player.velY<-.8&&player.pos.y>.55){
        e.defeated=true;player.velY=5.2;microToast('Slizoun přeskočen! 👾 +ODRAZ',1700);beep(930,.08);
      } else if(player.pos.y<.75){
        hurt('Slizoun tě chytil! Přeskoč ho. 👾');
      }
    }
  }
}

let hurtCooldown=0;
function hurt(msg){
  const now=performance.now();if(now<hurtCooldown)return;hurtCooldown=now+1300;
  state.hearts--;if(state.hearts<=0){state.hearts=3;toast('Ríšo, dostáváš nové tři životy. Opatrně na Slizouny!',3000,'narrator',true);}else toast(msg,2600,'narrator',true);
  player.pos.copy(player.safePos);player.velY=0;player.grounded=true;player.superUsed=false;updateHUD();save();beep(160,.15);
}

function updatePlayer(dt){
  const f=forwardVector(),r=new THREE.Vector3(Math.cos(yaw),0,Math.sin(yaw));
  const move=new THREE.Vector3();
  if(input.forward)move.add(f);if(input.back)move.sub(f);if(input.right)move.add(r);if(input.left)move.sub(r);
  if(move.lengthSq()>0){
    move.normalize();const speed=4.4;const next=player.pos.clone().addScaledVector(move,speed*dt);
    if(!collides(next)){player.pos.x=next.x;player.pos.z=next.z;}
    playerGroup.rotation.y=Math.atan2(move.x,move.z);
  }
  player.pos.x=Math.max(-16.1,Math.min(16.1,player.pos.x));player.pos.z=Math.max(-16.1,Math.min(16.1,player.pos.z));

  player.velY-=15.5*dt;player.pos.y+=player.velY*dt;
  if(player.pos.y<=0){player.pos.y=0;player.velY=0;player.grounded=true;player.superUsed=false;}
  else player.grounded=false;

  playerGroup.position.copy(player.pos);

  // Keep Ríša from entering the central house blueprint as it fills.
  updateNPCs();
}

function collides(pos){
  // Player is a circle in XZ. Only low solid meshes block movement.
  for(const m of solidMeshes){
    if(!m.visible||m.parent?.visible===false)continue;
    const wp=new THREE.Vector3();m.getWorldPosition(wp);
    const sy=m.scale?.y||1;if(wp.y-sy*.5>1.6||wp.y+sy*.5<0.05)continue;
    const halfX=(m.scale?.x||1)*.5+.28,halfZ=(m.scale?.z||1)*.5+.28;
    if(Math.abs(pos.x-wp.x)<halfX&&Math.abs(pos.z-wp.z)<halfZ)return true;
  }
  return false;
}

function updateCamera(dt){
  const f=forwardVector(),r=new THREE.Vector3(Math.cos(yaw),0,Math.sin(yaw));
  const dist=6.1, height=2.7+pitch*4.0;
  const desired=player.pos.clone().add(new THREE.Vector3(0,height,0)).addScaledVector(f,-dist).addScaledVector(r,.65);
  camera.position.lerp(desired,Math.min(1,dt*7.5));
  const look=player.pos.clone().add(new THREE.Vector3(0,1.15,0)).addScaledVector(f,4.2);
  camera.lookAt(look);
}

function forwardVector(){return new THREE.Vector3(Math.sin(yaw),0,-Math.cos(yaw)).normalize();}

function loop(){
  const dt=Math.min(.033,clock.getDelta());
  const t=clock.elapsedTime;
  if(started&&!gameWon){
    updatePlayer(dt);updateEnemies(dt,t);updateCamera(dt);updateTargetHint();
  } else updateCamera(dt);

  // Slow cloud drift.
  for(const c of labels){if(c.userData.cloudSpeed){c.position.x+=c.userData.cloudSpeed*dt;if(c.position.x>32)c.position.x=-32;}}
  renderer.render(scene,camera);
}

function removeSolid(mesh){
  let i=solidMeshes.indexOf(mesh);if(i>=0)solidMeshes.splice(i,1);
}
function removePlacedMesh(mesh){
  mesh.visible=false;scene.remove(mesh);
  for(const arr of [placedMeshes,solidMeshes,buildSurfaceMeshes]){const i=arr.indexOf(mesh);if(i>=0)arr.splice(i,1);}
}

function keyFor(v){return `${Math.round(v.x)},${Math.round((v.y-.5)*10)/10},${Math.round(v.z)}`;}
function nice(t){return t==='wood'?'dřevo':t==='stone'?'kámen':'hlína';}

function microToast(text,ms=1600){ui.toast.textContent=text;ui.toast.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>ui.toast.classList.add('hidden'),ms);}
function toast(text,ms=3000,speaker='narrator',speak=true){ui.toast.textContent=text;ui.toast.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>ui.toast.classList.add('hidden'),ms);if(speak)queueDialogue(text,speaker,ms,ui.toast);}
function showChapter(title,text,speaker='narrator'){ui.chapterTitle.textContent=title;ui.chapterText.textContent=text;ui.chapter.classList.remove('hidden');clearTimeout(chapterTimer);chapterTimer=setTimeout(()=>ui.chapter.classList.add('hidden'),6200);queueDialogue(text,speaker,6200,ui.chapter);}

async function playMusic(){
  if(!musicOn||document.hidden)return false;
  if(!dialogue.musicDucked)ui.music.volume=dialogue.normalMusicVolume;
  try{
    await ui.music.play();
    return true;
  }catch(err){
    console.warn('Music playback was blocked or unavailable.',err);
    return false;
  }
}
function pauseMusic(){ui.music.pause();}
function updateMusicButton(){
  ui.musicBtn.textContent=musicOn?'🔊':'🔇';ui.musicBtn.setAttribute('aria-pressed',String(musicOn));
}
function beep(freq=440,dur=.05){
  if(dialogue.active)return;
  try{
    const AudioCtor=window.AudioContext||window.webkitAudioContext;if(!AudioCtor)return;sfxCtx??=new AudioCtor();
    const o=sfxCtx.createOscillator(),g=sfxCtx.createGain();o.type='sine';o.frequency.value=freq;g.gain.value=.018;o.connect(g);g.connect(sfxCtx.destination);o.start();o.stop(sfxCtx.currentTime+dur);
  }catch(_){}
}
function victoryFanfare(){if(dialogue.active)return;[660,820,990].forEach((f,i)=>setTimeout(()=>beep(f,.12),i*120));}

function save(){
  try{
    localStorage.setItem(SAVE_KEY,JSON.stringify({
      version:SAVE_VERSION, hearts:state.hearts,inventory:state.inventory,mined:[...state.mined],built:[...state.built.entries()].slice(0,MAX_SAVED_BLOCKS),
      metMole:state.metMole,metJirichu:state.metJirichu,metDad:state.metDad,houseComplete:state.houseComplete,trophyGiven:state.trophyGiven
    }));
  }catch(_){}
}
function loadSave(){
  try{
    const raw=localStorage.getItem(SAVE_KEY);if(!raw)return;const s=JSON.parse(raw);
    if(Number(s.version)>SAVE_VERSION){console.warn('Save comes from a newer game version; ignoring it.');return;}
    state.hearts=Math.max(1,Math.min(3,Number(s.hearts)||3));
    for(const t of ['wood','stone','dirt'])state.inventory[t]=Math.max(0,Math.min(999,Number(s.inventory?.[t])||0));
    const validResource=/^(tree|rock|dirt)-\d+$/;
    state.mined=new Set((Array.isArray(s.mined)?s.mined:[]).filter(id=>typeof id==='string'&&validResource.test(id)));
    const validBuilt=[];
    for(const item of (Array.isArray(s.built)?s.built:[]).slice(0,MAX_SAVED_BLOCKS)){
      if(!Array.isArray(item)||item.length!==2)continue;
      const [key,b]=item; const type=b?.type; const x=Number(b?.x),y=Number(b?.y),z=Number(b?.z);
      if(typeof key!=='string'||!['wood','stone','dirt'].includes(type))continue;
      if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))continue;
      if(Math.abs(x)>20||Math.abs(z)>20||y<.5||y>8.5)continue;
      const expected=keyFor({x,y,z}); if(key!==expected)continue;
      validBuilt.push([key,{x,y,z,type}]);
    }
    state.built=new Map(validBuilt);
    state.metMole=!!s.metMole;state.metJirichu=!!s.metJirichu;state.metDad=!!s.metDad;state.houseComplete=!!s.houseComplete;state.trophyGiven=!!s.trophyGiven;
  }catch(e){console.warn('Save ignored',e);}
}
function syncSaveToWorld(){
  for(const m of resourceMeshes){
    if(state.mined.has(m.userData.id)){if(m.userData.root)m.userData.root.visible=false;removeSolid(m);}
  }
  for(const [key,b] of state.built){
    if(!['wood','stone','dirt'].includes(b.type))continue;
    const p=new THREE.Vector3(Number(b.x),Number(b.y),Number(b.z));createPlacedMesh(p,b.type,key);
  }
}

function onResize(){
  if(!renderer||!camera)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,innerWidth<700?1.35:1.65));renderer.setSize(innerWidth,innerHeight);
}

window.addEventListener('error',(e)=>{if(!window.__RISA3D_READY)fail('Chyba při načítání 3D hry: '+(e.message||'neznámá chyba'));});
