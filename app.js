// Le même code est publié sur le laboratoire et sur le site principal.
// Seules les données locales sont séparées afin qu'une partie de préproduction
// ne puisse jamais écraser une partie ou un compte mémorisé en production.
const IS_PREPRODUCTION = /\/Labo-Orapa(?:\/|$)/i.test(window.location.pathname);
const LOCAL_STORAGE_PREFIX = IS_PREPRODUCTION ? 'orapaPreprod' : 'orapaMine';
// La version du code chargé vient directement du paramètre du script dans
// index.html. Cela évite qu'une version dupliquée ici soit oubliée lors d'une
// publication et provoque une demande de mise à jour en boucle.
const APP_VERSION = (()=>{
  try{
    return new URL(document.currentScript?.src || '',window.location.href).searchParams.get('v') || '20260902-0001';
  }catch(_error){
    return '20260902-0001';
  }
})();
let publishedAppVersion = null;
let lastVersionCheckAt = 0;
let versionCheckPromise = null;

async function fetchPublishedAppVersion(force=false){
  const now=Date.now();
  if(!force && publishedAppVersion && now-lastVersionCheckAt<60000) return publishedAppVersion;
  if(versionCheckPromise) return versionCheckPromise;
  versionCheckPromise=(async()=>{
    const response=await fetch(`version.json?_=${now}`,{cache:'no-store'});
    if(!response.ok) throw new Error(`Version inaccessible (${response.status})`);
    const data=await response.json();
    if(!data?.version) throw new Error('Version publiée invalide');
    publishedAppVersion=String(data.version);
    lastVersionCheckAt=Date.now();
    return publishedAppVersion;
  })();
  try{return await versionCheckPromise;}finally{versionCheckPromise=null;}
}
function openAppUpdateModal(kind='outdated'){
  const unavailable=kind==='unavailable';
  $('#appUpdateMessage').textContent=unavailable
    ? 'Impossible de vérifier que le défi du jour utilise la dernière version. Vérifie ta connexion puis réessaie.'
    : 'Une nouvelle version d’Orapa Mine est disponible. La mise à jour est nécessaire pour accéder au défi du jour.';
  $('#appUpdateConfirm').textContent=unavailable?'Réessayer':'Mettre à jour';
  $('#appUpdateConfirm').dataset.action=unavailable?'retry':'update';
  $('#appUpdateModal').classList.add('open');
}
function closeAppUpdateModal(){ $('#appUpdateModal').classList.remove('open'); }
async function ensureCurrentAppVersion(required=false,force=false){
  try{
    const remoteVersion=await fetchPublishedAppVersion(force);
    if(remoteVersion!==APP_VERSION){ openAppUpdateModal('outdated'); return false; }
    return true;
  }catch(error){
    if(required) openAppUpdateModal('unavailable');
    return !required;
  }
}
function reloadLatestAppVersion(){
  const url=new URL(window.location.href);
  url.searchParams.set('update',publishedAppVersion||Date.now());
  window.location.replace(url.toString());
}
// =====================================================================
// ORAPA MINE — Console du maître du jeu (v3)
// =====================================================================
// L’onde est simulée en géométrie continue : elle avance en ligne droite et
// rebondit sur la première arête de pièce rencontrée.
//  - Arête droite (horizontale/verticale)  -> renvoie en sens inverse.
//  - Arête oblique (45°)                   -> dévie à angle droit.
//  - Corps noir       -> arrête l’onde dès contact (aucune sortie).
//  - Diamant          -> dévie normalement mais ne colore jamais l’onde.
// Les pièces ne peuvent se toucher que par un coin (jamais par un côté).
// =====================================================================

const COLS = 10, ROWS = 8;
// Environ deux fois l'épaisseur visuelle d'une ligne de la grille.
const SPACE_RING_HALF_WIDTH = 0.035;
const TOP_LABELS    = Array.from({length:COLS}, (_,i)=> String(i+1));               // 1..10
const BOTTOM_LABELS = Array.from({length:COLS}, (_,i)=> String.fromCharCode(73+i)); // I..R
const LEFT_LABELS   = Array.from({length:ROWS}, (_,i)=> String.fromCharCode(65+i)); // A..H
const RIGHT_LABELS  = Array.from({length:ROWS}, (_,i)=> String(11+i));              // 11..18
const EARTH_SKY_ROWS=16;
const EARTH_SKY_LEFT_LABELS=Array.from({length:EARTH_SKY_ROWS},(_,i)=>String.fromCharCode(65+i)); // A..P
const EARTH_SKY_RIGHT_LABELS=Array.from({length:EARTH_SKY_ROWS},(_,i)=>String(11+i)); // 11..26
const EARTH_SKY_BOTTOM_LABELS=Array.from({length:COLS},(_,i)=>String.fromCharCode(81+i)); // Q..Z
function isEarthSky(){return state.gameVariant==='earthSky';}
function isDailyLab(){return state.gameVariant==='dailyLab';}
function isDailyRemix(){return state.isDaily&&state.dailyKind==='remix';}
function activeRows(){return isEarthSky()?EARTH_SKY_ROWS:ROWS;}
function activeBottomLabels(){return isEarthSky()?EARTH_SKY_BOTTOM_LABELS:BOTTOM_LABELS;}
function activeLeftLabels(){return isEarthSky()?EARTH_SKY_LEFT_LABELS:LEFT_LABELS;}
function activeRightLabels(){return isEarthSky()?EARTH_SKY_RIGHT_LABELS:RIGHT_LABELS;}

// Formes de base, sommets en coordonnées LOCALES relatives au centre (unité = 1 case).
function rightTrianglePts(size){ const h=size/2; return [[-h,-h],[h,-h],[h,h]]; }
function isocelesPts(base, height){ const hb=base/2, hh=height/2; return [[-hb,-hh],[hb,-hh],[0,hh]]; }
const SHAPES = {
  onyx:    { pts: [[-1,-0.5],[1,-0.5],[1,0.5],[-1,0.5]] },           // rectangle 2x1
  red:     { pts: [[-1.5,0.5],[-0.5,-0.5],[1.5,-0.5],[0.5,0.5]] },   // trapèze/parallélogramme
  yellow:  { pts: rightTrianglePts(2) },                             // triangle rectangle, cathètes=2
  blue:    { pts: isocelesPts(4,2) },                                // base 4, hauteur 2
  white:   { pts: isocelesPts(4,2) },                                // base 4, hauteur 2
  rhombus: { pts: [[0,-1],[1,0],[0,1],[-1,0]] },                     // losange 2x2
  gray:    { pts: isocelesPts(2,1) },                                // base 2, hauteur 1
  sapphire:{ pts: [[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,0.5]] },   // carré plein 1x1
  // Quadrilatère de 2×4 : le grand côté (4 cases) est le premier côté.
  // Cette orientation source pose ce grand côté à gauche ; les rotations
  // permettent ensuite de le placer contre n’importe quel bord.
  // Demi-octogone 4 x 2, centré comme toutes les autres planètes. Le premier
  // côté est le grand côté de quatre cases qui doit toucher le bord.
  spaceWhiteLarge:{pts:[[-1,-2],[-1,2],[0,2],[1,1],[1,-1],[0,-2]]},
  spaceRedSmall:{pts:[[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,0.5]]},
  spaceRedLarge:{pts:[[0,-1],[1,0],[0,1],[-1,0]]},
  spaceBlue:{pts:[[0,-1],[1,0],[0,1],[-1,0]]},
  spaceYellow:{pts:[[-0.5,-1.5],[0.5,-1.5],[1.5,-0.5],[1.5,0.5],[0.5,1.5],[-0.5,1.5],[-1.5,0.5],[-1.5,-0.5]]},
  // Losange central de 2×2 prolongé par deux anneaux centrés sur son axe.
  spaceRing:{pts:[[-2,-SPACE_RING_HALF_WIDTH],[-1,-SPACE_RING_HALF_WIDTH],[-1,-1],[1,-1],[1,-SPACE_RING_HALF_WIDTH],[2,-SPACE_RING_HALF_WIDTH],[2,SPACE_RING_HALF_WIDTH],[1,SPACE_RING_HALF_WIDTH],[1,1],[-1,1],[-1,SPACE_RING_HALF_WIDTH],[-2,SPACE_RING_HALF_WIDTH]]},
  spaceBlackHole:{pts:[[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,0.5]]},
  spaceWormhole:{pts:[[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,0.5]]}
};

const CONFIG = {
  PIECES: {
    red:     { label:'Trapèze rouge',  hex:'#d1293d', colorKey:'red' },
    yellow:  { label:'Triangle jaune', hex:'#e0a72e', colorKey:'yellow' },
    blue:    { label:'Triangle bleu',  hex:'#2f6fd1', colorKey:'blue' },
    white:   { label:'Triangle blanc', hex:'#f5f1e8', colorKey:'white' },
    rhombus: { label:'Losange blanc',  hex:'#f5f1e8', colorKey:'white' },
    gray:    { label:'Diamant',        hex:'#cfd8dc', colorKey:null, isDiamond:true },
    onyx:    { label:'Corps noir',     hex:'#0d0b08', colorKey:null, isOnyx:true },
    sapphire:{ label:'Saphir bleu ciel', hex:'#a8d8f0', colorKey:null, colorKeys:['blue','white'], minHits:3 },
    spaceWhiteLarge:{label:'Grande planète blanche',hex:'#f5f1e8',colorKey:'white',space:true},
    spaceRedSmall:{label:'Petite planète rouge',hex:'#d1293d',colorKey:'red',space:true},
    spaceRedLarge:{label:'Grande planète rouge',hex:'#d1293d',colorKey:'red',space:true},
    spaceBlue:{label:'Planète bleue',hex:'#2f6fd1',colorKey:'blue',space:true},
    spaceYellow:{label:'Planète jaune',hex:'#e0a72e',colorKey:'yellow',space:true},
    spaceRing:{label:'Planète annulaire blanche',hex:'#f5f1e8',colorKey:'white',space:true,isRing:true},
    spaceBlackHole:{label:'Trou noir',hex:'#0d0b08',colorKey:null,space:true,isBlackHole:true},
    spaceWormhole:{label:'Trou de ver',hex:'#17101f',colorKey:null,space:true,isWormhole:true}
  },
  MIX: {
    'red':                    { name:'Rouge',        hex:'#d1293d' },
    'blue':                   { name:'Bleu',         hex:'#2f6fd1' },
    'yellow':                 { name:'Jaune',        hex:'#e0a72e' },
    'white':                  { name:'Blanc',        hex:'#f5f1e8' },
    'red+yellow':             { name:'Orange',       hex:'#e0763c' },
    'blue+red':               { name:'Violet',       hex:'#9b4fd1' },
    'blue+yellow':            { name:'Vert',         hex:'#5cb82f' },
    'red+white+yellow':       { name:'Orange clair', hex:'#eec397' },
    'blue+red+white':         { name:'Violet clair', hex:'#cdaee6' },
    'blue+white+yellow':      { name:'Vert clair',   hex:'#aee089' },
    'red+white':              { name:'Rose',         hex:'#f2a7bd' },
    'white+yellow':           { name:'Jaune clair',  hex:'#f5f0a3' },
    'blue+white':             { name:'Bleu ciel',    hex:'#a8d8f0' },
    'blue+red+yellow':        { name:'Noir',         hex:'#171310' },
    'blue+red+white+yellow':  { name:'Gris',         hex:'#8f8f8f' }
  },
  NONE:     { name:'Transparent', hex:'#8a93a3' },
  ABSORBED: { name:'Absorbé',     hex:'#0d0b08' },
  DISAPPEARED:{name:'Disparue',hex:'#0d0b08'},
  TRAPPED:{name:'Prisonnière',hex:'#45404d'}
};

// ---------------------------------------------------------------------
// STATE
// ---------------------------------------------------------------------
let state = {
  mode:'gm', // 'gm' | 'solo'
  started:false,
  includeGray:true,
  includeOnyx:true,
  includeSapphire:true,
  includeBlackHole:false,
  includeWormhole:false,
  earthSkyMineOnTop:true,
  pieces:[],
  secretPieces:[],
  soloAttempts:0,
  soloOver:false,
  soloResult:null,
  soloShowGuess:true,
  soloShowSecret:true,
  moveCost:0,
  firstActionTime:null,
  rayCount:0,
  coordCount:0,
  gridId:null,gridAlias:null,
  gridRanked:true,
  finalTimeMs:null,
  isDaily:false,
  gameVariant:'classic',
  missingType:null,
  selectedMissingType:null,
  placementBonus:false,
  dailyDate:null,
  dailyKind:null,
  labReference:null,
  labTypes:[],
  labExceptionRule:null,
  labExceptionType:null,
  labTouchTypes:[],
  history:[],
  historyHintShown:false,
  labelColor:{ top:{}, bottom:{}, left:{}, right:{} },
  labelBounce:{ top:{}, bottom:{}, left:{}, right:{} },
  labelPair:{ top:{}, bottom:{}, left:{}, right:{} },
  labelPartner:{ top:{}, bottom:{}, left:{}, right:{} },
  labelExitMarker:{ top:{}, bottom:{}, left:{}, right:{} },
  cellUsed:{},
  traces:[],
  emptyMarks:[],
  occupiedMarks:[],
  coordDots:[],
  draftEmptyCells:{}
};
// Outil volontairement discret : cinq clics sur « Placement des … » l'ouvrent
// pendant la création d'une grille. Il ne fait partie d'aucune partie jouable.
const placementSurvey={unlocked:false,active:false,cells:new Set(),clicks:0,wallStart:null,walls:[]};
function placementSurveyAllowed(){return state.mode==='gm'&&!state.started&&!state.isDaily;}
function placementSurveyCellLabel(row,col){return `${String.fromCharCode(65+row)}${col+1}`;}
function placementSurveyVertexKey(x,y){return `${x},${y}`;}
function placementSurveyVertexFromKey(key){const [x,y]=key.split(',').map(Number);return {x,y};}
function togglePlacementSurveyVertex(x,y){
  const key=placementSurveyVertexKey(x,y);
  if(!placementSurvey.wallStart){placementSurvey.wallStart=key;return;}
  if(placementSurvey.wallStart===key){placementSurvey.wallStart=null;return;}
  const existing=placementSurvey.walls.findIndex(([start,end])=>(start===placementSurvey.wallStart&&end===key)||(start===key&&end===placementSurvey.wallStart));
  if(existing>=0)placementSurvey.walls.splice(existing,1);else placementSurvey.walls.push([placementSurvey.wallStart,key]);
  placementSurvey.wallStart=null;
}
function placementSurveyPayload(){
  const cells=[...placementSurvey.cells].map(key=>{const [row,col]=key.split(',').map(Number);return {row,col,label:placementSurveyCellLabel(row,col)};});
  return {
    name:$('#placementSurveyName')?.value.trim()||'Pièce',
    variant:state.gameVariant||'classic',
    cells,
    walls:placementSurvey.walls.map(([start,end])=>[placementSurveyVertexFromKey(start),placementSurveyVertexFromKey(end)]),
    pieces:state.pieces.filter(piece=>piece.center).map(piece=>({
      type:piece.type,center:{x:Number(piece.center.x.toFixed(3)),y:Number(piece.center.y.toFixed(3))},
      rotation:Number(piece.rotation)||0,flipped:!!piece.flipped
    }))
  };
}
function updatePlacementSurveyTools(){
  const tools=$('#placementSurveyTools');if(!tools)return;
  const available=placementSurveyAllowed()&&placementSurvey.unlocked;
  tools.hidden=!available;
  if(!available)return;
  $('#placementSurveyStatus').textContent=placementSurvey.active
    ?(placementSurvey.wallStart?`Sommet de départ choisi : sélectionne le sommet d’arrivée. (${placementSurvey.cells.size} cellules, ${placementSurvey.walls.length} mur${placementSurvey.walls.length>1?'s':''})`:`${placementSurvey.cells.size} cellule${placementSurvey.cells.size>1?'s':''} · ${placementSurvey.walls.length} mur${placementSurvey.walls.length>1?'s':''}. Clique les cellules, puis deux sommets pour ajouter un mur.`)
    :'Relevé temporaire prêt : clique les cellules à relever.';
}
let paletteScale = 1;
let showFirstWaveHelp = false;
let palettePosition = 'top';
let palettePositionRevision = 0;
const VISUAL_THEMES=[
  ['explorateur','Marron · actuel'],['desert','Sable','#382419','#543a26','#b58d5c','#f2cd88','#f6ead7','#c9b396'],
  ['parchemin','Beige clair','#f4ead6','#e9d8b8','#9a7651','#67431f','#322718','#6d5b44'],
  ['cerisier','Rose clair','#faedf0','#f1d9e0','#bd8797','#733c58','#3d2533','#785965'],
  ['crepuscule','Rose foncé','#321c2a','#4a2c3c','#c2859c','#ffd3d6','#fff1ed','#deb7bd'],
  ['volcan','Rouge brique','#211716','#382522','#a36952','#ffc68d','#f9e5d7','#c8aaa0'],
  ['amethyste','Violet prune','#21172a','#352642','#9878ad','#e4c4f1','#f6eafa','#c3a9d0'],
  ['nebuleuse','Violet nuit','#171328','#292041','#7665a9','#d8baf6','#f2ecff','#bab0d4'],
  ['nuit','Bleu nuit','#111425','#1d233b','#69799d','#c8d6f1','#e8eefa','#a8b1c8'],
  ['aurore','Bleu glacier','#101d2b','#1a303d','#689caa','#aee9d5','#e3f5f2','#a3bec4'],
  ['cristal','Turquoise foncé','#102020','#1d3535','#61928d','#a8ddd0','#e2f1e9','#a4bfba'],
  ['baker','Vert foncé','#101b19','#1a2c25','#72866a','#e1c287','#edf0df','#abbbaa'],
  ['foret','Vert forêt','#152316','#253720','#788f55','#d8d69a','#f2f0db','#b7c3a0'],
  ['surprise','Thème aléatoire chaque jour']
];
const VISUAL_THEME_IDS=VISUAL_THEMES.map(theme=>theme[0]);
let visualTheme='explorateur',visualThemeRevision=0,visualThemeSave=Promise.resolve(),visualThemeMidnightTimer=null;
function normalizedVisualTheme(value){return VISUAL_THEME_IDS.includes(value)?value:'explorateur';}
function dailyVisualTheme(date=new Date()){
  const count=VISUAL_THEMES.length-1,day=Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000),cycle=Math.floor(day/count),index=((day%count)+count)%count;
  const permutation=round=>{let seed=(Math.imul(round,0x9e3779b1)^0x4f524150)>>>0;const items=VISUAL_THEMES.slice(0,-1).map(theme=>theme[0]);for(let i=items.length-1;i>0;i--){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;const j=(seed>>>0)%(i+1);[items[i],items[j]]=[items[j],items[i]];}return items;};
  const current=permutation(cycle),previous=permutation(cycle-1);if(current[0]===previous[count-1])[current[0],current[1]]=[current[1],current[0]];
  return current[index];
}
function applyVisualTheme(value){
  visualTheme=normalizedVisualTheme(value);visualThemeRevision++;
  if(visualThemeMidnightTimer!==null){clearTimeout(visualThemeMidnightTimer);visualThemeMidnightTimer=null;}
  const actual=visualTheme==='surprise'?dailyVisualTheme():visualTheme,theme=VISUAL_THEMES.find(item=>item[0]===actual),root=document.documentElement;
  const keys=['--bg','--panel','--panel-2','--stone','--stone-2','--vein','--vein-light','--gold','--gold-bright','--text','--text-dim','--text-faint'];
  keys.forEach(key=>root.style.removeProperty(key));
  if(actual!=='explorateur'){
    const [, ,bg,panel,border,gold,text,muted]=theme;
    const values=[bg,panel,panel,panel,panel,border,border,gold,gold,text,muted,muted];keys.forEach((key,index)=>root.style.setProperty(key,values[index]));
    root.dataset.visualTheme=actual;
  }else delete root.dataset.visualTheme;
  const select=document.getElementById('accountVisualTheme');if(select)select.value=visualTheme;
  if(visualTheme==='surprise'){
    const tomorrow=new Date();tomorrow.setHours(24,0,0,0);
    visualThemeMidnightTimer=setTimeout(()=>{visualThemeMidnightTimer=null;if(visualTheme==='surprise')applyVisualTheme('surprise');},Math.max(1000,tomorrow.getTime()-Date.now()+100));
  }
}
function cachedVisualTheme(account){try{return normalizedVisualTheme(localStorage.getItem('orapaVisualTheme:'+account?.id));}catch(_error){return 'explorateur';}}
function cacheVisualTheme(account,value){try{if(account?.id)localStorage.setItem('orapaVisualTheme:'+account.id,normalizedVisualTheme(value));}catch(_error){}}
async function loadAccountVisualTheme(account=currentPlayerAccount){
  if(!account?.session_token)return;
  const revision=visualThemeRevision,session=account.session_token;
  try{const result=await supabaseRpc('orapa_get_visual_theme',{p_session_token:session});if(currentPlayerAccount?.session_token!==session||revision!==visualThemeRevision)return;const value=normalizedVisualTheme(result?.visual_theme);cacheVisualTheme(account,value);applyVisualTheme(value);}
  catch(error){console.warn('Chargement du thème impossible :',error);}
}
function saveAccountVisualTheme(value){
  const account=currentPlayerAccount,session=account?.session_token;if(!session)return;
  const previous=visualTheme,selected=normalizedVisualTheme(value);applyVisualTheme(selected);const revision=visualThemeRevision;
  visualThemeSave=visualThemeSave.catch(()=>{}).then(async()=>{
    const result=await supabaseRpc('orapa_set_visual_theme',{p_session_token:session,p_theme:selected});if(!result?.saved)throw new Error('Enregistrement refusé');cacheVisualTheme(account,selected);
  }).catch(error=>{if(currentPlayerAccount?.session_token===session&&visualThemeRevision===revision)applyVisualTheme(previous);showErrorToast('Impossible d’enregistrer le thème : '+error.message);});
}
function applyPalettePosition(value){
  palettePositionRevision++;
  palettePosition=value==='bottom'?'bottom':'top';
  const move=(ids,anchor)=>{
    const target=document.getElementById(anchor);if(!target?.parentNode)return;
    for(const id of ids){const element=document.getElementById(id);if(element&&element.parentNode===target.parentNode)target.parentNode.insertBefore(element,target);}
  };
  // En création Terre et Ciel les deux réserves restent distinctes et leurs
  // familles inchangées ; seule la première est déplacée après le plateau.
  move(['paletteTitle','palette'],palettePosition==='bottom'?'earthSkyBottomPaletteTitle':'boardSectionTitle');
  move(['streetPaletteTitle','streetPalette','streetSurveyTools'],palettePosition==='bottom'?'streetHistoryDisclosure':'streetBoardSectionTitle');
}
function normalizePaletteScale(value){
  const raw=Number(value);
  const scale=raw>1?raw/100:raw;
  return [0.25,0.5,0.75,1].includes(scale)?scale:1;
}
let pieceIdSeq = 1;

// ---------------------------------------------------------------------
// CLASSEMENTS SOLO
// ---------------------------------------------------------------------
const COST_RAY = 1, COST_COORD = 3;
const RANKING_COMBOS = [
  [false,false,false],[true,false,false],[false,true,false],[false,false,true],
  [true,true,false],[true,false,true],[false,true,true],[true,true,true]
];
function configKey(g,o,s){
  const parts = [];
  if(g) parts.push('Diamant');
  if(o) parts.push('Corps noir');
  if(s) parts.push('Saphir bleu ciel');
  return parts.length ? parts.join(' + ') : 'Aucune extension';
}
const HISTORY_OPTION_DEFS={
  classic:[['includeGray','💎'],['includeOnyx','⬛️'],['includeSapphire','🟦']],
  space:[['includeBlackHole','🕳️'],['includeWormhole','🌀']],
  earthSky:[['includeGray','💎'],['includeOnyx','⬛️'],['includeSapphire','🟦'],['includeBlackHole','🕳️'],['includeWormhole','🌀']]
};
function newHistoryOptionFilters(variant){
  return Object.fromEntries((HISTORY_OPTION_DEFS[variant]||[]).map(([key])=>[key,0]));
}
function historyOptionFilterHtml(id,variant){
  const buttons=(HISTORY_OPTION_DEFS[variant]||[]).map(([key,icon])=>`<button type="button" class="history-option-filter" data-filter-key="${key}" aria-label="Filtre ${icon} : avec ou sans cette option"><span>${icon}</span><b aria-hidden="true"></b></button>`).join('');
  return `<div id="${id}" class="history-option-filters"><span class="history-filter-label">Filtres</span><span class="history-filter-help-wrap"><button type="button" class="history-filter-help-button" aria-label="Aide sur les filtres" aria-expanded="false">?</button><span class="history-filter-help-popover" role="tooltip">Cliquez plusieurs fois sur chaque filtre pour changer son état.<br><b>🕳️</b> : avec ou sans cette option.<br><b>🕳️ ✅</b> : option présente.<br><b>🕳️ ❌</b> : option absente.</span></span><span class="history-filter-buttons">${buttons}</span></div>`;
}
function updateHistoryOptionFilterButton(button,value){
  const icon=button.querySelector('span')?.textContent||'';
  const marker=button.querySelector('b');
  button.classList.toggle('present',value===1);
  button.classList.toggle('absent',value===-1);
  if(marker)marker.textContent=value===1?'✅':value===-1?'❌':'';
  button.setAttribute('aria-label',`Filtre ${icon} : ${value===1?'option présente':value===-1?'option absente':'avec ou sans cette option'}`);
}
let historyFilterHelpDocumentBound=false;
function closeHistoryFilterHelp(wrap){
  wrap.classList.remove('open');
  wrap.querySelector('.history-filter-help-button')?.setAttribute('aria-expanded','false');
}
function bindHistoryOptionFilters(id,filters,onChange){
  const root=$('#'+id);if(!root)return;
  root.querySelectorAll('.history-option-filter').forEach(button=>{
    const key=button.dataset.filterKey;
    updateHistoryOptionFilterButton(button,filters[key]||0);
    button.onclick=async()=>{
      if(root.classList.contains('loading'))return;
      filters[key]=(filters[key]||0)===0?1:filters[key]===1?-1:0;
      updateHistoryOptionFilterButton(button,filters[key]);
      root.classList.add('loading');button.classList.add('loading');
      root.querySelectorAll('.history-option-filter').forEach(item=>item.disabled=true);
      try{await onChange?.();}
      finally{
        root.classList.remove('loading');button.classList.remove('loading');
        root.querySelectorAll('.history-option-filter').forEach(item=>item.disabled=false);
      }
    };
  });
  const helpWrap=root.querySelector('.history-filter-help-wrap'),helpButton=root.querySelector('.history-filter-help-button');
  if(helpButton){
    helpButton.onclick=event=>{event.stopPropagation();const open=!helpWrap.classList.contains('open');document.querySelectorAll('.history-filter-help-wrap.open').forEach(closeHistoryFilterHelp);helpWrap.classList.toggle('open',open);helpWrap.classList.toggle('suppress-hover',!open);helpButton.setAttribute('aria-expanded',String(open));};
    helpWrap.onmouseleave=()=>helpWrap.classList.remove('suppress-hover');
  }
  if(!historyFilterHelpDocumentBound){
    document.addEventListener('click',()=>document.querySelectorAll('.history-filter-help-wrap.open').forEach(closeHistoryFilterHelp));
    historyFilterHelpDocumentBound=true;
  }
}
function historyOptionFiltersMatch(decoded,filters){
  if(!decoded)return false;
  return Object.entries(filters).every(([key,value])=>value===0||Boolean(decoded[key])===(value===1));
}
function historyOptionFilterSignature(filters){
  return Object.keys(filters).map(key=>filters[key]===1?'1':filters[key]===-1?'0':'*').join('');
}
const FILTERED_HISTORY_PAGE_SIZE=10;
function createFilteredHistoryPager(fetchPage){
  const state={branches:Object.create(null),reverse:false};
  const branchFor=filters=>{
    const signature=historyOptionFilterSignature(filters);
    if(!state.branches[signature])state.branches[signature]={rows:[],hasMore:true,loading:null,visible:FILTERED_HISTORY_PAGE_SIZE};
    return {signature,branch:state.branches[signature]};
  };
  state.loadNext=async filters=>{
    const {branch}=branchFor(filters);
    if(!branch.hasMore)return;
    if(branch.loading)return branch.loading;
    branch.loading=(async()=>{
      const page=await fetchPage(filters,branch.rows.length,FILTERED_HISTORY_PAGE_SIZE+1);
      const pageRows=Array.isArray(page)?page:[];
      branch.rows.push(...pageRows.slice(0,FILTERED_HISTORY_PAGE_SIZE));
      branch.hasMore=pageRows.length>FILTERED_HISTORY_PAGE_SIZE;
    })();
    try{await branch.loading;}finally{branch.loading=null;}
  };
  state.result=async(filters,addPage=false)=>{
    const {signature,branch}=branchFor(filters);
    if(addPage)branch.visible+=FILTERED_HISTORY_PAGE_SIZE;
    while(branch.rows.length<branch.visible&&branch.hasMore)await state.loadNext(filters);
    return {rows:branch.rows.slice(0,branch.visible),hasMore:branch.rows.length>branch.visible||branch.hasMore,signature,target:branch.visible};
  };
  return state;
}
function historyFilterRpcArgs(filters){
  return Object.fromEntries(Object.entries(filters).map(([key,value])=>{
    const option=key.replace(/^include/,'').replace(/^./,letter=>letter.toLowerCase()).replace(/[A-Z]/g,letter=>'_'+letter.toLowerCase());
    return [`p_${option}`,Number(value)||0];
  }));
}
function formatDuration(ms){
  if(Number(ms)>=86400000) return '> 24 h';
  const s = Math.max(0, Math.round(ms/1000));
  const m = Math.floor(s/60), sec = s%60;
  return m>0 ? `${m} min ${sec}s` : `${sec}s`;
}
function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, c=> ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function registerSoloAction(kind){
  if(state.mode!=='solo' || state.soloOver) return;
  if(state.firstActionTime === null) state.firstActionTime = Date.now();
  if(kind==='ray'){ state.moveCost = (state.moveCost||0) + COST_RAY; state.rayCount = (state.rayCount||0) + 1; }
  else { state.moveCost = (state.moveCost||0) + COST_COORD; state.coordCount = (state.coordCount||0) + 1; }
}
let activeAttempt=null,attemptSyncPromise=null,activeAttemptRefreshIssue=null,activeAttemptRefreshStatus=null;
const pendingAttemptActions=[];
function attemptKindForState(){return isDailyRemix()?'dailyRemix':(state.isDaily?'daily':(isEarthSky()?'earthSky':state.gameVariant||'classic'));}
function attemptReferenceForState(){return state.isDaily?state.dailyDate:state.gridId;}
function attemptContextForState(){
  return state.isDaily
    ? (isDailyRemix()?dailyRemixContextFromState():{option_mask:(state.includeGray?1:0)+(state.includeOnyx?2:0)+(state.includeSapphire?4:0)})
    : (state.gameVariant==='space'
      ? {has_black_hole:!!state.includeBlackHole,has_wormhole:!!state.includeWormhole}
      : (isEarthSky()?{mine_on_top:state.earthSkyMineOnTop!==false,option_flags:earthSkyOptionFlags()}:{}));
}
function activeAttemptProgress(){
  return {history:state.history,historyHintShown:!!state.historyHintShown,labelColor:state.labelColor,labelBounce:state.labelBounce,labelPair:state.labelPair,labelPartner:state.labelPartner,labelExitMarker:state.labelExitMarker,cellUsed:state.cellUsed,traces:state.traces,emptyMarks:state.emptyMarks,occupiedMarks:state.occupiedMarks,coordDots:state.coordDots,firstActionTime:state.firstActionTime,soloAttempts:state.soloAttempts};
}
function applyActiveAttemptProgress(attempt){
  const progress=attempt?.progress;
  if(!progress||typeof progress!=='object')return;
  for(const key of ['history','labelColor','labelBounce','labelPair','labelPartner','labelExitMarker','cellUsed','traces','emptyMarks','occupiedMarks','coordDots']){
    if(progress[key]!=null)state[key]=progress[key];
  }
  state.historyHintShown=!!progress.historyHintShown;
  state.firstActionTime=Number(progress.firstActionTime)||null;
  state.soloAttempts=Math.max(0,Number(progress.soloAttempts)||0);
  state.rayCount=Number(attempt.ray_count)||0;
  state.coordCount=Number(attempt.coord_count)||0;
  state.moveCost=state.rayCount*COST_RAY+state.coordCount*COST_COORD;
}
function attemptMatches(target,attempt=activeAttempt){return !!attempt&&attempt.game_kind===target.kind&&attempt.reference===String(target.reference||'').toUpperCase();}
async function fetchActiveAttempt(){
  if(!currentPlayerAccount?.session_token)return null;
  activeAttempt=await supabaseRpc('orapa_get_active_attempt',{p_session_token:currentPlayerAccount.session_token});
  return activeAttempt;
}
async function beginActiveAttempt(target){
  const result=target.kind==='dailyStreet'
    ?await supabaseRpc('orapa_begin_daily_street',{p_session_token:currentPlayerAccount.session_token,p_daily_date:target.reference,p_context:target.context||{}})
    :await supabaseRpc('orapa_begin_active_attempt',{p_session_token:currentPlayerAccount.session_token,p_game_kind:target.kind,p_reference:target.reference,p_context:target.context||{},p_progress:target.progress||{}});
  if(result?.accepted)activeAttempt=result.attempt||null;
  return result;
}
async function abandonServerAttempt(attempt=activeAttempt){
  if(!attempt?.attempt_id||!currentPlayerAccount?.session_token)return true;
  await flushActiveAttemptActions();
  if(attempt.game_kind==='dailyStreet'||attempt.game_kind==='street')await window.OrapaStreetPrototype?.flushStreetPendingActions(attempt);
  const result=attempt.game_kind==='dailyStreet'
    ?await supabaseRpc('orapa_finish_daily_street',{p_session_token:currentPlayerAccount.session_token,p_attempt_id:attempt.attempt_id,p_success:false,p_time_ms:0,p_abandoned:true})
    :await supabaseRpc(attempt.game_kind==='street'?'orapa_abandon_street_attempt':'orapa_abandon_active_attempt',{p_session_token:currentPlayerAccount.session_token,p_attempt_id:attempt.attempt_id});
  if(result?.accepted&&attempt.game_kind==='dailyStreet')invalidateDailyStreetRanking(attempt.reference);
  if(result?.accepted&&attempt===activeAttempt)activeAttempt=null;
  return result?.accepted!==false;
}
function markLocalAttemptAbandoned(){
  if(state.mode!=='solo'||state.soloOver)return;
  state.soloOver=true;state.soloResult='lose';state.finalTimeMs=state.firstActionTime?Date.now()-state.firstActionTime:0;
  if(state.isDaily&&state.dailyDate)saveDailyAttempt({date:state.dailyDate,result:'abandoned',accountId:dailyAttemptAccountKey()});
  saveState();
}
async function prepareNewActiveAttempt(target,ranked=true){
  if(!currentPlayerAccount?.session_token)return {ok:false};
  let current=null;
  try{current=await fetchActiveAttempt();}catch(error){showErrorToast('Impossible de vérifier la partie en cours. Vérifie ta connexion puis réessaie.');return {ok:false};}
  if(current&&!attemptMatches(target,current)){
    const currentIsDisplayed=attemptMatches({kind:attemptKindForState(),reference:attemptReferenceForState()},current);
    const choice=await activeAttemptChoice(`Une partie ${activeAttemptSentenceLabel(current)} est en cours. Celle-ci sera perdue si vous démarrez une nouvelle grille.`);
    if(choice!=='abandon')return {ok:false,resume:choice==='continue',attempt:current};
    try{if(!await abandonServerAttempt(current))return {ok:false};}
    catch(error){showErrorToast('Impossible d’abandonner la partie en cours. Vérifie ta connexion puis réessaie.');return {ok:false};}
    if(currentIsDisplayed)markLocalAttemptAbandoned();
  }
  if(!ranked)return {ok:true,attempt:null};
  try{
    const result=await beginActiveAttempt({...target,progress:{}});
    if(!result?.accepted)return {ok:false,reason:result?.reason||'rejected'};
    return {ok:true,attempt:result.attempt||null,resumed:!!result.resumed};
  }catch(error){showErrorToast('Impossible de démarrer la tentative classée. Vérifie ta connexion puis réessaie.');return {ok:false};}
}
async function ensureCurrentLocalAttempt(){
  if(state.mode!=='solo'||state.soloOver||(!state.gridRanked&&!state.isDaily)||!attemptReferenceForState()||!currentPlayerAccount?.session_token)return null;
  const target={kind:attemptKindForState(),reference:attemptReferenceForState(),context:attemptContextForState(),progress:activeAttemptProgress()};
  if(attemptMatches(target))return activeAttempt;
  const current=await fetchActiveAttempt();
  if(current){
    if(attemptMatches(target,current))reconcileLocalAttemptActions(current);
    return current;
  }
  const result=await beginActiveAttempt(target);
  return result?.attempt||null;
}
function reconcileLocalAttemptActions(attempt){
  if(!attempt?.attempt_id)return;
  const progress=activeAttemptProgress();
  const missingRays=Math.max(0,(Number(state.rayCount)||0)-(Number(attempt.ray_count)||0));
  const missingCoords=Math.max(0,(Number(state.coordCount)||0)-(Number(attempt.coord_count)||0));
  const missingProposals=Math.max(0,(Number(state.soloAttempts)||0)-(Number(attempt.progress?.soloAttempts)||0));
  for(const [kind,count] of [['ray',missingRays],['coord',missingCoords],['proposal',missingProposals]]){
    for(let index=0;index<count;index++)pendingAttemptActions.push({kind,actionId:crypto.randomUUID(),attemptId:attempt.attempt_id,progress});
  }
  if(missingRays||missingCoords||missingProposals)void drainAttemptActions();
}
async function abandonCurrentLocalAttempt(){
  try{
    const attempt=await ensureCurrentLocalAttempt();
    if(attempt&&attemptMatches({kind:attemptKindForState(),reference:attemptReferenceForState()})){await abandonServerAttempt(attempt);}
    markLocalAttemptAbandoned();
    return true;
  }catch(error){showErrorToast('Impossible d’abandonner la partie en cours. Vérifie ta connexion puis réessaie.');return false;}
}
function activeAttemptTypeLabel(attempt){
  return attempt?.game_kind==='dailyStreet'?'Défi du jour Street':attempt?.game_kind==='street'?'Orapa Street':attempt?.game_kind==='dailyRemix'?'Défi du jour remix':attempt?.game_kind==='daily'?'Défi du jour classique':attempt?.game_kind==='lost'?'Gemme perdue':attempt?.game_kind==='space'?'Orapa Space':attempt?.game_kind==='earthSky'?'Terre et Ciel':'Orapa Mine';
}
function activeAttemptSentenceLabel(attempt){return attempt?.game_kind==='dailyStreet'?'du Défi du jour Street':attempt?.game_kind==='street'?'d’Orapa Street':attempt?.game_kind==='dailyRemix'?'du Défi du jour remix':attempt?.game_kind==='daily'?'du Défi du jour classique':attempt?.game_kind==='lost'?'de Gemme perdue':attempt?.game_kind==='space'?'d’Orapa Space':attempt?.game_kind==='earthSky'?'de Terre et Ciel':'d’Orapa Mine';}
function queueActiveAttemptAction(kind){
  if(!activeAttempt?.attempt_id||state.mode!=='solo'||state.soloOver||(!state.gridRanked&&!state.isDaily))return;
  pendingAttemptActions.push({kind,actionId:crypto.randomUUID(),attemptId:activeAttempt.attempt_id,progress:activeAttemptProgress()});
  void drainAttemptActions();
}
async function drainAttemptActions(){
  if(attemptSyncPromise)return attemptSyncPromise;
  attemptSyncPromise=(async()=>{
    while(pendingAttemptActions.length){
      const action=pendingAttemptActions[0];
      try{
        const result=await supabaseRpc('orapa_record_active_attempt_action',{p_session_token:currentPlayerAccount?.session_token||'',p_attempt_id:action.attemptId,p_action_id:action.actionId,p_action_kind:action.kind,p_progress:action.progress});
        if(result?.attempt&&activeAttempt?.attempt_id===action.attemptId)activeAttempt=result.attempt;
        pendingAttemptActions.shift();
      }catch(error){console.warn('Synchronisation de la tentative différée :',error);break;}
    }
  })();
  try{await attemptSyncPromise;}finally{attemptSyncPromise=null;}
}
async function finishActiveAttempt(){
  if(!activeAttempt?.attempt_id||!currentPlayerAccount?.session_token)return;
  await drainAttemptActions();
  if(pendingAttemptActions.length)throw new Error('La synchronisation des coups n’est pas terminée.');
  const closing=activeAttempt;
  await supabaseRpc('orapa_finish_active_attempt',{p_session_token:currentPlayerAccount.session_token,p_attempt_id:closing.attempt_id});
  if(activeAttempt===closing)activeAttempt=null;
}
async function flushActiveAttemptActions(){
  await drainAttemptActions();
  if(pendingAttemptActions.length)throw new Error('La synchronisation des coups n’est pas terminée. Réessaie dans quelques secondes.');
}
async function refreshCurrentActiveAttemptProgress(render=false){
  if(state.mode!=='solo'||state.soloOver||(!state.gridRanked&&!state.isDaily)||!currentPlayerAccount?.session_token)return true;
  activeAttemptRefreshIssue=null;
  activeAttemptRefreshStatus=null;
  const target={kind:attemptKindForState(),reference:attemptReferenceForState()};
  try{
    await flushActiveAttemptActions();
    let serverAttempt=await fetchActiveAttempt();
    if(!attemptMatches(target,serverAttempt)){
      activeAttemptRefreshIssue='missing';
      if(state.isDaily){
        const status=await refreshDailyStatusFromSupabase(true,state.dailyKind||'classic');
        if(status.alreadyPlayed){activeAttemptRefreshIssue='completed_elsewhere';activeAttemptRefreshStatus=status;}
      }
      return false;
    }
    if((Number(state.rayCount)||0)>(Number(serverAttempt.ray_count)||0)||(Number(state.coordCount)||0)>(Number(serverAttempt.coord_count)||0)||(Number(state.soloAttempts)||0)>(Number(serverAttempt.progress?.soloAttempts)||0)){
      reconcileLocalAttemptActions(serverAttempt);
      await flushActiveAttemptActions();
      serverAttempt=await fetchActiveAttempt();
      if(!attemptMatches(target,serverAttempt)){
        activeAttemptRefreshIssue='missing';
        if(state.isDaily){
          const status=await refreshDailyStatusFromSupabase(true,state.dailyKind||'classic');
          if(status.alreadyPlayed){activeAttemptRefreshIssue='completed_elsewhere';activeAttemptRefreshStatus=status;}
        }
        return false;
      }
    }
    applyActiveAttemptProgress(serverAttempt);
    saveState();
    if(render)renderAll();
    return true;
  }catch(error){
    activeAttemptRefreshIssue='error';
    console.warn('Actualisation de la tentative impossible :',error);
    if(render)return false;
    showErrorToast('Impossible de synchroniser les coups. Vérifie ta connexion puis réessaie.');
    return false;
  }
}
async function leaveCompletedDailyAttempt(message){
  const status=activeAttemptRefreshStatus||dailyStatusToday(state.dailyKind||'classic');
  const result=status.attempt?.result||'lose';
  activeAttempt=null;
  state.soloOver=true;
  state.soloResult=result==='win'?'win':'lose';
  state.dailyAlreadyRecorded=true;
  if(state.dailyDate)saveDailyAttempt({date:state.dailyDate,result,accountId:dailyAttemptAccountKey()});
  saveState();
  await gameAlert(message,'Défi déjà terminé');
  showHome();
}
function formatScoreLine(e){
  return `${e.cost} pts (${e.rayCount||0}🔦 + ${e.coordCount||0}📍) · ${formatDuration(e.timeMs)}`;
}
function streetShareLabel(decoded){
  if(decoded?.version!==2)return 'Orapa Street';
  const profiles={normal:'Normal',sherlock7:'Sherlock 7',sherlockExtreme:'Sherlock Extrême',absurd:'Absurde',free:'Libre'};
  return decoded.profile==='free'?`Orapa Street v2 · Libre · ${decoded.pieces?.length||0} 🧩 · ⬢${decoded.centralZone?'✅':'❌'}`:`Orapa Street v2 · ${profiles[decoded.profile]||'Normal'}`;
}
function streetHistoryOption(decoded){
  if(decoded?.version!==2)return 'v1';
  const profiles={normal:'Normal',sherlock7:'Sherlock 7',sherlockExtreme:'Sherlock Extrême',absurd:'Absurde',free:'Libre'};
  return decoded.profile==='free'?`Libre · ${decoded.pieces?.length||0} 🧩 · ⬢${decoded.centralZone?'✅':'❌'}`:(profiles[decoded.profile]||'Normal');
}
function streetHistoryFilterKey(id){const decoded=decodeGridId(id);return decoded?.version===2?(decoded.profile||'normal'):'v1';}
function streetHistoryFilterOptions(){return '<option value="all">Toutes les parties</option><option value="v1">V1</option><option value="normal">Normal</option><option value="sherlock7">Sherlock 7</option><option value="sherlockExtreme">Sherlock Extrême</option><option value="absurd">Absurde</option><option value="free">Libre</option>';}
function formatShareText(e){
  const d = e.isDaily && e.dailyDate
    ? formatDailyDate(e.dailyDate)
    : new Date(e.date).toLocaleDateString('fr-FR');
  if(e.isDaily){
    return `${e.dailyKind==='street'?'Orapa Street':'Orapa Mine'} · Défi du jour ${e.dailyKind==='street'?'Street':e.dailyKind==='remix'?'remix':'classique'} · ${d}\n${e.name||'Anonyme'} - ${e.success===false?'😞':'🏅'} - ${e.cost} pts (${e.rayCount||0}🔦/${e.coordCount||0}📍)\nhttps://argone57.github.io/Orapa-Mine/`;
  }
  const sharedGridId=publicGridId(e.gridId)||'?';
  const decoded = e.gridId ? decodeGridId(e.gridId) : null;
  if(e.gameVariant==='lost'||decoded?.variant==='lost'){
    const puzzle=e.success!==false&&e.placementBonus?'/🧩':'';
    return `Orapa Mine · Gemme perdue · ${d}\n${e.name||'Anonyme'} - ${e.success===false?'😞':'🏅'} - ${e.cost} pts (${e.rayCount||0}🔦/${e.coordCount||0}📍${puzzle}) - ID: ${sharedGridId}\nhttps://argone57.github.io/Orapa-Mine/`;
  }
  if(e.gameVariant==='space'||decoded?.variant==='space')return `Orapa Space · ${spaceFlagsEmojiLine(decoded)} · ${d}\n${e.name||'Anonyme'} - ${e.success===false?'😞':'🏅'} - ${e.cost} pts (${e.rayCount||0}🔦/${e.coordCount||0}📍) - ID: ${sharedGridId}\nhttps://argone57.github.io/Orapa-Mine/`;
  if(e.gameVariant==='earthSky'||decoded?.variant==='earthSky')return `Orapa Mine · Terre et Ciel · ${d}\n${e.name||'Anonyme'} - ${e.success===false?'😞':'🏅'} - ${e.cost} pts (${e.rayCount||0}🔦/${e.coordCount||0}📍)\n${earthSkyFlagsEmojiLine(decoded)}\nID: ${sharedGridId}\nhttps://argone57.github.io/Orapa-Mine/`;
  if(e.gameVariant==='street'||decoded?.variant==='street')return `${streetShareLabel(decoded)} · ${d}\n${e.name||'Anonyme'} - ${e.success===false?'😞':'🏅'} - ${e.cost} pts (${e.rayCount||0}🔦/${e.coordCount||0}📍) - ID: ${sharedGridId}\nhttps://argone57.github.io/Orapa-Mine/`;
  const gems = decoded
    ? gemFlagsEmojiLine(decoded.includeGray, decoded.includeOnyx, decoded.includeSapphire)
    : gemFlagsEmojiLine(state.includeGray, state.includeOnyx, state.includeSapphire);
  const idPart = `ID: ${sharedGridId}`;
  return `Orapa Mine · ${gems} · ${d}\n${e.name||'Anonyme'} - ${e.success===false?'😞':'🏅'} - ${e.cost} pts (${e.rayCount||0}🔦/${e.coordCount||0}📍) - ${idPart}\nhttps://argone57.github.io/Orapa-Mine/`;
}
function gridChallengeText(gridId){
  const canonical=gridCanonicalByAlias.get(normalizeGridAlias(gridId))||gridId;
  const decoded=decodeGridId(canonical),id=publicGridId(canonical);
  if(decoded?.variant==='lost')return `Je te défie à Orapa Mine · Gemme perdue !\nID: ${id}\nhttps://argone57.github.io/Orapa-Mine/`;
  if(decoded?.variant==='space')return `Je te défie à Orapa Space ! ${spaceFlagsEmojiLine(decoded)}\nID: ${id}\nhttps://argone57.github.io/Orapa-Mine/`;
  if(decoded?.variant==='earthSky')return `Je te défie à Terre et Ciel !\n${earthSkyFlagsEmojiLine(decoded)}\nID: ${id}\nhttps://argone57.github.io/Orapa-Mine/`;
  if(decoded?.variant==='street')return `Je te défie à ${streetShareLabel(decoded)} !\nID: ${id}\nhttps://argone57.github.io/Orapa-Mine/`;
  const gems=decoded?gemFlagsEmojiLine(decoded.includeGray,decoded.includeOnyx,decoded.includeSapphire):'';
  return `Je te défie à Orapa Mine !\n${gems}\nID: ${id}\nhttps://argone57.github.io/Orapa-Mine/`;
}
// ---------------------------------------------------------------------
// DÉFI DU JOUR — tentative classée unique par compte + instantané final local.
// ---------------------------------------------------------------------
const DAILY_ATTEMPT_KEY = `${LOCAL_STORAGE_PREFIX}DailyAttemptV1`;
const DAILY_RANKINGS_KEY = `${LOCAL_STORAGE_PREFIX}DailyRankingsV1`;
const DAILY_FINAL_SNAPSHOTS_KEY = `${LOCAL_STORAGE_PREFIX}DailyFinalSnapshotsV1`;
const DAILY_REMIX_ATTEMPT_KEY = `${LOCAL_STORAGE_PREFIX}DailyRemixAttemptV1`;
const DAILY_REMIX_RANKINGS_KEY = `${LOCAL_STORAGE_PREFIX}DailyRemixRankingsV1`;
const DAILY_REMIX_FINAL_SNAPSHOTS_KEY = `${LOCAL_STORAGE_PREFIX}DailyRemixFinalSnapshotsV1`;
// Instantané local des mises à jour déjà consultées. Il est volontairement
// indépendant du compte : chaque navigateur garde sa propre dernière visite.
const UPDATES_READ_KEY = `${LOCAL_STORAGE_PREFIX}UpdatesReadV2`;
const GAME_UPDATES = [
  {id:'themes-20261213',date:'13/12/2026',title:'Ajout de thèmes visuels.'},
  {id:'inversion-20261204',date:'04/12/2026',title:'Ajout d\'une option pour inverser la zone des pièces à placer avec la grille.'},
  {id:'permatest-20261204',date:'04/12/2026',title:'Ajout d\'une option pour Street permettant d\'afficher l\'onde de test à chaque clic, y compris lors du lancement d’une onde réelle (désactivée par défaut).'},
  {id:'Defi-streetv2-20261202',date:'02/12/2026',title:'Le défi du jour Street arrive le 03/12/2026.'},
  {id:'Masquage-20261202',date:'02/12/2026',title:'Petit ajout pour le mode Masquer les cases, vous pouvez "glisser" pour masquer plusieurs cases.'},
  {id:'streetv2-20261125',date:'25/11/2026',title:'Orapa Street v2 vient d\'arriver !\nLes règles officielles (avec une exception) ainsi que les nouvelles pièces remplacent les anciennes.\n\nBientôt, un nouveau défi ;)'},
  {id:'pc-shortcuts-20261120',date:'20/11/2026',title:'2 nouveautés sur PC\n Clic droit sur une case de la grille permet de la masquer/réafficher.\n Le mode peut également être activé/désactivé avec la touche Tab.\n Pour Orapa Street, clic droit sur une flèche/case permet d\'afficher directement l\'onde de test (y compris sur les moitiés des cases autour de la grille)'},
  {id:'street-20261001',date:'01/10/2026',title:'Nouveau mode de jeu : Orapa Street. A noter que tout est basé sur la seule image existante à ce jour donc il est possible que toutes les règles ne soient pas respectées.'},
  {id:'aides-20260914',date:'14/09/2026',title:'Légère correction du mode indice et ajout d\'un mode pour marquer les cases vides'},
  {id:'daily-remix-20260913',date:'13/09/2026',title:'Nouveau mode de jeu : Défi du jour remix'},  
  {id:'myludo-20260907',date:'07/09/2026',title:'Export Myludo possible via l\'extension Chrome et Firefox Orapa2Myludo, direction vos options'},
  {id:'wormhole-20260901',date:'01/09/2026',title:'Trou de ver pour Space et Terre et Ciel'},
  {id:'engine-20260901',date:'01/09/2026',title:'Nouveau moteur de jeu'},
  {id:'earth-sky-20260821',date:'21/08/2026',title:'Mode de jeu : Terre et Ciel'},
  {id:'short-ids-20260821',date:'21/08/2026',title:'Identifiants courts pour les grilles'},
  {id:'first-wave-help-20260821',date:'21/08/2026',title:'Option : bulle d’aide à la première onde'},
  {id:'space-20260820',date:'20/08/2026',title:'Mode de jeu : Orapa Space et tutoriel dédié'},
  {id:'palette-size-20260815',date:'15/08/2026',title:'Option : taille des gemmes à placer'},
  {id:'lost-mode-20260813',date:'13/08/2026',title:'Mode de jeu : Gemme perdue'},
  {id:'achievements-options-20260813',date:'13/08/2026',title:'Succès avec options dédiées'},
  {id:'firefox-performance-20260813',date:'13/08/2026',title:'Option : performance pour Firefox'},
  {id:'tutorial-20260726',date:'26/07/2026',title:'Tutoriel'},
  {id:'accounts-20260724',date:'24/07/2026',title:'Comptes et profils'},
  {id:'rankings-history-20260724',date:'24/07/2026',title:'Classements et historiques'},
  {id:'shared-grids-20260724',date:'24/07/2026',title:'Grilles partagées'},
  {id:'daily-challenge-20260724',date:'24/07/2026',title:'Mode de jeu : Défi du jour'}
];
function readSeenUpdates(){try{const value=JSON.parse(localStorage.getItem(UPDATES_READ_KEY)||'[]');return new Set(Array.isArray(value)?value:[]);}catch(error){return new Set();}}
function saveSeenUpdates(seen){try{localStorage.setItem(UPDATES_READ_KEY,JSON.stringify([...seen]));}catch(error){}}
function unreadGameUpdates(){const seen=readSeenUpdates();return GAME_UPDATES.filter(update=>!seen.has(update.id));}
function renderUpdatesButton(){const button=$('#updatesFab');if(!button)return;button.classList.toggle('has-unread',unreadGameUpdates().length>0);}
function updatesListHtml(updates,emptyText){
  if(!updates.length)return `<div class="updates-empty">${emptyText}</div>`;
  const groups=[];
  updates.forEach(update=>{let group=groups.find(item=>item.date===update.date);if(!group){group={date:update.date,items:[]};groups.push(group);}group.items.push(update);});
  return `<div class="updates-list">${groups.map(group=>`<section class="updates-date-group"><time datetime="${group.date.split('/').reverse().join('-')}">${group.date}</time><ul>${group.items.map(update=>`<li>${escapeHtml(update.title)}</li>`).join('')}</ul></section>`).join('')}</div>`;
}
function openUpdatesModal(history=false){
  const unread=unreadGameUpdates();
  if(!history&&!unread.length)history=true;
  if(!history&&unread.length){const seen=readSeenUpdates();unread.forEach(update=>seen.add(update.id));saveSeenUpdates(seen);renderUpdatesButton();}
  $('#updatesTitle').textContent=history?'✨ Historique des mises à jour':'✨ Nouveautés';
  $('#updatesContent').innerHTML=history?updatesListHtml(GAME_UPDATES,'Aucune mise à jour dans l’historique.') : updatesListHtml(unread,'Vous êtes à jour.');
  $('#updatesHistoryButton').style.display=history?'none':'';
  $('#updatesHistoryButton').textContent='Historique';
  $('#updatesHistoryButton').onclick=()=>openUpdatesModal(true);
  $('#updatesModal').classList.add('open');
}
let globalGamesTotalCache=null;
let globalGamesActivityCache=null;
let globalGamesByModeCache=null;
let globalGamesActivityByModeCache=null;
let globalGamesActivityCacheDate=null;
let aboutGamesActivityByModeFailed=false;
let aboutSelectedActivityDate=null;
let publicPlayerDirectoryCache=null;
const publicPlayerStatsCache=new Map();
function activityDateLabel(value){
  const parts=String(value||'').slice(0,10).split('-');
  return parts.length===3?`${parts[2]}/${parts[1]}`:String(value||'');
}
function renderAboutGamesActivity(rows){
  const host=$('#aboutGamesActivity');if(!host)return;
  const activity=(Array.isArray(rows)?rows:[]).map(row=>({date:String(row.activity_date||''),games:Math.max(0,Number(row.games)||0)}));
  if(!activity.length){host.innerHTML='<div class="about-activity-loading">Activité temporairement indisponible.</div>';return;}
  const width=420,height=142,pad={left:31,right:8,top:8,bottom:23},plotWidth=width-pad.left-pad.right,plotHeight=height-pad.top-pad.bottom;
  const maximum=Math.max(1,...activity.map(row=>row.games));
  const x=index=>pad.left+(activity.length===1?plotWidth/2:index*plotWidth/(activity.length-1));
  const y=value=>pad.top+plotHeight-(value/maximum)*plotHeight;
  const points=activity.map((row,index)=>`${x(index).toFixed(1)},${y(row.games).toFixed(1)}`).join(' ');
  const area=`${pad.left},${pad.top+plotHeight} ${points} ${pad.left+plotWidth},${pad.top+plotHeight}`;
  const middle=Math.floor((activity.length-1)/2),labelIndexes=[0,middle,activity.length-1];
  const tickValues=[maximum,Math.round(maximum/2),0].filter((value,index,array)=>array.indexOf(value)===index);
  const total=activity.reduce((sum,row)=>sum+row.games,0);
  const hitWidth=activity.length===1?plotWidth:plotWidth/(activity.length-1);
  host.innerHTML=`<div class="about-activity-head"><b>Activité des 30 derniers jours</b><span>${total.toLocaleString('fr-FR')} partie${total===1?'':'s'}</span></div><div class="about-chart-wrap"><svg viewBox="0 0 ${width} ${height}" role="group" aria-label="Évolution du nombre de parties jouées pendant les 30 derniers jours"><defs><linearGradient id="aboutActivityGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--gold-bright)" stop-opacity=".25"/><stop offset="100%" stop-color="var(--gold-bright)" stop-opacity=".025"/></linearGradient></defs>${tickValues.map(value=>`<line class="about-chart-grid" x1="${pad.left}" y1="${y(value)}" x2="${pad.left+plotWidth}" y2="${y(value)}"/><text class="about-chart-axis" x="${pad.left-6}" y="${y(value)+3}" text-anchor="end">${value}</text>`).join('')}<polygon class="about-chart-area" points="${area}"/><polyline class="about-chart-line" points="${points}"/>${activity.map((row,index)=>`<circle class="about-chart-point" data-point="${index}" cx="${x(index)}" cy="${y(row.games)}" r="2.7"/>`).join('')}${labelIndexes.map((index,labelIndex)=>`<text class="about-chart-axis" x="${x(index)}" y="${height-5}" text-anchor="${labelIndex===0?'start':labelIndex===labelIndexes.length-1?'end':'middle'}">${activityDateLabel(activity[index].date)}</text>`).join('')}${activity.map((row,index)=>`<rect class="about-chart-hit" x="${x(index)-hitWidth/2}" y="${pad.top}" width="${hitWidth}" height="${plotHeight}" data-index="${index}" tabindex="0" role="button" aria-pressed="false" aria-label="${activityDateLabel(row.date)} : ${row.games} partie${row.games===1?'':'s'}"/>`).join('')}</svg><div class="about-chart-tooltip" role="status" hidden></div></div>`;
  const tooltip=host.querySelector('.about-chart-tooltip'),chartWrap=host.querySelector('.about-chart-wrap'),markers=host.querySelectorAll('.about-chart-point');let pinned=null;
  function showPoint(index){
    markers.forEach((marker,i)=>marker.classList.toggle('selected',i===index));
    if(index===null){tooltip.hidden=true;return;}
    const row=activity[index];tooltip.textContent=`${activityDateLabel(row.date)} : ${row.games.toLocaleString('fr-FR')} partie${row.games===1?'':'s'}`;
    tooltip.hidden=false;
    const half=tooltip.offsetWidth/2,chartWidth=chartWrap.clientWidth,chartHeight=chartWrap.clientHeight;
    tooltip.style.left=`${Math.max(half+2,Math.min(chartWidth-half-2,x(index)/width*chartWidth))}px`;
    tooltip.style.top=`${Math.max(tooltip.offsetHeight*1.15+2,y(row.games)/height*chartHeight)}px`;
  }
  host.querySelectorAll('.about-chart-hit').forEach(hit=>{
    const index=Number(hit.dataset.index);
    hit.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')showPoint(index);});
    hit.addEventListener('pointerleave',()=>showPoint(pinned));
    hit.addEventListener('focus',()=>showPoint(index));
    hit.addEventListener('blur',()=>showPoint(pinned));
    const toggle=()=>{
      pinned=pinned===index?null:index;aboutSelectedActivityDate=pinned===null?null:activity[pinned].date;
      host.querySelectorAll('.about-chart-hit').forEach((item,i)=>item.setAttribute('aria-pressed',String(i===pinned)));
      showPoint(pinned);if(globalGamesByModeCache)renderAboutGamesByMode(globalGamesByModeCache);
    };
    hit.addEventListener('click',toggle);
    hit.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();toggle();}});
  });
}
const ABOUT_GAME_MODES=[['mine','Orapa Mine'],['space','Orapa Space'],['street','Orapa Street'],['lost','Gemme perdue'],['earth_sky','Terre et Ciel'],['daily_classic','Défi classique'],['daily_remix','Défi remix'],['daily_street','Défi Street']];
function renderAboutGamesByMode(rows){
  const host=$('#aboutGamesByMode');if(!host)return;
  if(!Array.isArray(rows)){host.innerHTML='<div class="about-modes-loading">Répartition temporairement indisponible.</div>';return;}
  const counts=new Map(rows.map(row=>[row.mode,Math.max(0,Number(row.games)||0)])),periodCounts=new Map();
  if(globalGamesActivityByModeCache)globalGamesActivityByModeCache.forEach(row=>{
    if(aboutSelectedActivityDate&&String(row.activity_date).slice(0,10)!==aboutSelectedActivityDate)return;
    periodCounts.set(row.mode,(periodCounts.get(row.mode)||0)+Math.max(0,Number(row.games)||0));
  });
  const periodLabel=aboutSelectedActivityDate?activityDateLabel(aboutSelectedActivityDate):'30 jours';
  const periodUnavailable=aboutGamesActivityByModeFailed?'Détail temporairement indisponible.':null;
  const hint=aboutSelectedActivityDate?'Recliquez : 30 jours':'Cliquez sur une date : détail du jour';
  host.innerHTML=`<h3>Parties jouées par mode <span>${hint}</span></h3><table><thead><tr><th scope="col">Mode de jeu</th><th scope="col">${periodLabel}</th><th scope="col">Total</th></tr></thead><tbody>${ABOUT_GAME_MODES.map(([key,label])=>`<tr><th scope="row">${label}</th><td>${globalGamesActivityByModeCache?(periodCounts.get(key)||0).toLocaleString('fr-FR'):'—'}</td><td>${(counts.get(key)||0).toLocaleString('fr-FR')}</td></tr>`).join('')}</tbody></table>${periodUnavailable?`<p class="about-modes-note">${periodUnavailable}</p>`:''}`;
}
async function openAboutModal(){
  const modal=$('#aboutModal'),total=$('#aboutGamesTotal'),activity=$('#aboutGamesActivity'),modes=$('#aboutGamesByMode'),jobs=[];
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Paris'});
  if(globalGamesActivityCacheDate!==today){globalGamesActivityCacheDate=today;globalGamesActivityCache=null;globalGamesActivityByModeCache=null;}
  aboutSelectedActivityDate=null;
  modal.classList.add('open');
  if(globalGamesTotalCache!==null){
    total.textContent=`${globalGamesTotalCache.toLocaleString('fr-FR')} partie${globalGamesTotalCache===1?'':'s'} jouée${globalGamesTotalCache===1?'':'s'} au total`;
    total.disabled=false;
  }else{
    total.disabled=true;
    total.textContent='Nombre de parties jouées : chargement…';
    jobs.push(supabaseRpc('orapa_total_games_played').then(value=>{
      globalGamesTotalCache=Math.max(0,Number(value)||0);
      if(!modal.classList.contains('open'))return;
      total.textContent=`${globalGamesTotalCache.toLocaleString('fr-FR')} partie${globalGamesTotalCache===1?'':'s'} jouée${globalGamesTotalCache===1?'':'s'} au total`;
      total.disabled=false;
    }).catch(()=>{if(modal.classList.contains('open')){total.textContent='Nombre total de parties temporairement indisponible.';total.disabled=true;}}));
  }
  if(globalGamesActivityCache){
    renderAboutGamesActivity(globalGamesActivityCache);
  }else{
    activity.innerHTML='<div class="about-activity-loading">Chargement de l’activité…</div>';
    jobs.push(supabaseRpc('orapa_games_activity',{p_days:30}).then(rows=>{
      globalGamesActivityCache=Array.isArray(rows)?rows:[];
      if(modal.classList.contains('open'))renderAboutGamesActivity(globalGamesActivityCache);
    }).catch(()=>{if(modal.classList.contains('open'))activity.innerHTML='<div class="about-activity-loading">Activité temporairement indisponible.</div>';}));
  }
  if(globalGamesByModeCache){renderAboutGamesByMode(globalGamesByModeCache);}
  else{
    modes.innerHTML='<div class="about-modes-loading">Chargement des modes…</div>';
    jobs.push(supabaseRpc('orapa_games_by_mode').then(rows=>{if(!Array.isArray(rows))throw new Error('Données indisponibles');globalGamesByModeCache=rows;if(modal.classList.contains('open'))renderAboutGamesByMode(rows);}).catch(()=>{if(modal.classList.contains('open'))renderAboutGamesByMode(null);}));
  }
  if(!globalGamesActivityByModeCache){
    aboutGamesActivityByModeFailed=false;
    jobs.push(supabaseRpc('orapa_games_activity_by_mode',{p_days:30}).then(rows=>{
      if(!Array.isArray(rows))throw new Error('Données indisponibles');
      globalGamesActivityByModeCache=rows;aboutGamesActivityByModeFailed=false;
      if(modal.classList.contains('open')&&globalGamesByModeCache)renderAboutGamesByMode(globalGamesByModeCache);
    }).catch(()=>{aboutGamesActivityByModeFailed=true;if(modal.classList.contains('open')&&globalGamesByModeCache)renderAboutGamesByMode(globalGamesByModeCache);}));
  }
  await Promise.allSettled(jobs);
}
function normalizePlayerSearch(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr-FR').trim();}
function renderPublicPlayerDirectory(){
  const list=$('#playerDirectoryList'),query=normalizePlayerSearch($('#playerDirectorySearch').value);
  const rows=(publicPlayerDirectoryCache||[]).filter(row=>normalizePlayerSearch(row.player_name).includes(query));
  list.innerHTML=rows.length?rows.map(row=>`<button class="player-directory-row" type="button" data-account-id="${escapeHtml(row.account_id)}"><span>${escapeHtml(row.player_name||'Anonyme')}</span><b>${Number(row.played).toLocaleString('fr-FR')} partie${Number(row.played)===1?'':'s'}</b></button>`).join(''):'<div class="history-empty">Aucun pseudo trouvé.</div>';
  list.querySelectorAll('[data-account-id]').forEach(button=>button.onclick=()=>openPublicPlayerStats(button.dataset.accountId,button.querySelector('span')?.textContent||'Joueur'));
}
async function openPublicPlayerDirectory(){
  const modal=$('#playerDirectoryModal'),list=$('#playerDirectoryList'),summary=$('#playerDirectorySummary'),search=$('#playerDirectorySearch');
  modal.classList.add('open');search.value='';
  if(publicPlayerDirectoryCache){summary.textContent=`${publicPlayerDirectoryCache.length.toLocaleString('fr-FR')} joueur${publicPlayerDirectoryCache.length===1?'':'s'} avec au moins une partie.`;renderPublicPlayerDirectory();search.focus();return;}
  summary.textContent='';list.innerHTML='<div class="history-empty">Chargement des joueurs…</div>';
  try{
    const rows=await supabaseRpc('orapa_public_player_directory');
    publicPlayerDirectoryCache=Array.isArray(rows)?rows:[];
    if(!modal.classList.contains('open'))return;
    summary.textContent=`${publicPlayerDirectoryCache.length.toLocaleString('fr-FR')} joueur${publicPlayerDirectoryCache.length===1?'':'s'} avec au moins une partie.`;
    renderPublicPlayerDirectory();search.focus();
  }catch(error){if(modal.classList.contains('open'))list.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openPublicPlayerStats(accountId,fallbackName='Joueur'){
  const modal=$('#publicPlayerStatsModal'),title=$('#publicPlayerStatsTitle'),total=$('#publicPlayerStatsTotal'),content=$('#publicPlayerStatsContent');
  title.textContent=`📊 ${fallbackName}`;total.textContent='';content.innerHTML='<div class="history-empty">Chargement des statistiques…</div>';modal.classList.add('open');
  try{
    let stats=publicPlayerStatsCache.get(accountId);
    if(!stats){const [base,street,dailyStreet]=await Promise.all([supabaseRpc('orapa_public_player_stats',{p_account_id:accountId}),supabaseRpc('orapa_public_player_street_stats',{p_account_id:accountId}).catch(()=>null),supabaseRpc('orapa_public_player_daily_street_stats',{p_account_id:accountId}).catch(()=>null)]);stats={...base,street,daily_street:dailyStreet};publicPlayerStatsCache.set(accountId,stats);}
    if(!modal.classList.contains('open'))return;
    title.textContent=`📊 ${stats.player_name||fallbackName}`;
    const totalGames=[stats.daily_classic?.participations,stats.daily_remix?.participations,stats.daily_street?.participations,stats.mine?.played,stats.lost?.played,stats.space?.played,stats.earth_sky?.played,stats.street?.played].reduce((sum,value)=>sum+(Number(value)||0),0);
    total.textContent=`${totalGames.toLocaleString('fr-FR')} partie${totalGames===1?'':'s'} jouée${totalGames===1?'':'s'}`;
    content.innerHTML=accountStatisticsHtml(stats.daily_classic,stats.daily_remix,stats.mine,stats.lost,stats.space,stats.earth_sky,stats.street,[],stats.achievements,stats.daily_street);
  }catch(error){if(modal.classList.contains('open'))content.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
let remoteDailyStatusCache = null;
let remoteDailyStatusPromise = null;
let remoteDailyRemixStatusCache = null;
let remoteDailyRemixStatusPromise = null;
let dailyActiveAttemptCache={classic:null,remix:null};
function dailyStorageKey(kind,classicKey,remixKey){return kind==='remix'?remixKey:classicKey;}
function loadDailyAttempt(kind='classic'){
  try{ const raw = localStorage.getItem(dailyStorageKey(kind,DAILY_ATTEMPT_KEY,DAILY_REMIX_ATTEMPT_KEY)); return raw ? JSON.parse(raw) : null; }catch(e){ return null; }
}
function saveDailyAttempt(a,kind=state.dailyKind||'classic'){ try{ localStorage.setItem(dailyStorageKey(kind,DAILY_ATTEMPT_KEY,DAILY_REMIX_ATTEMPT_KEY), JSON.stringify(a)); }catch(e){} }
function dailyAttemptAccountKey(){ return String(currentPlayerAccount?.id || currentPlayerAccount?.display_name || 'local'); }
function dailySnapshotAccountKey(){
  return String(currentPlayerAccount?.id || currentPlayerAccount?.display_name || 'local');
}
function dailySnapshotKey(dateKey,kind='classic'){ return kind==='remix'?`${dailySnapshotAccountKey()}::remix::${dateKey}`:`${dailySnapshotAccountKey()}::${dateKey}`; }
function loadDailyFinalSnapshots(kind='classic'){
  try{ const raw=localStorage.getItem(dailyStorageKey(kind,DAILY_FINAL_SNAPSHOTS_KEY,DAILY_REMIX_FINAL_SNAPSHOTS_KEY)); return raw?JSON.parse(raw):{}; }catch(e){ return {}; }
}
function saveDailyFinalSnapshot(){
  if(!state.isDaily || !state.dailyDate || !state.soloOver) return;
  try{
    const kind=state.dailyKind||'classic',snapshots=loadDailyFinalSnapshots(kind);
    snapshots[dailySnapshotKey(state.dailyDate,kind)]={state:JSON.parse(JSON.stringify(state)),lastScoreResult:JSON.parse(JSON.stringify(lastScoreResult))};
    localStorage.setItem(dailyStorageKey(kind,DAILY_FINAL_SNAPSHOTS_KEY,DAILY_REMIX_FINAL_SNAPSHOTS_KEY),JSON.stringify(snapshots));
  }catch(e){}
}
function loadDailyFinalSnapshot(dateKey,kind='classic'){
  const snapshot=loadDailyFinalSnapshots(kind)[dailySnapshotKey(dateKey,kind)];
  return snapshot?.state?.isDaily && snapshot.state.soloOver ? snapshot : null;
}
function loadDailyBoards(kind='classic'){
  try{ const raw = localStorage.getItem(dailyStorageKey(kind,DAILY_RANKINGS_KEY,DAILY_REMIX_RANKINGS_KEY)); return raw ? JSON.parse(raw) : {}; }catch(e){ return {}; }
}
function saveDailyBoards(b,kind='classic'){ try{ localStorage.setItem(dailyStorageKey(kind,DAILY_RANKINGS_KEY,DAILY_REMIX_RANKINGS_KEY), JSON.stringify(b)); }catch(e){} }
// Ne garde que le défi d'aujourd'hui et celui d'hier (verrouillé, visible jusqu'à ce soir 23h59).
function pruneDailyBoards(boards){
  const todayKey = parisDateKey();
  const yesterdayKey = parisDateKey(new Date(Date.now()-24*3600*1000));
  Object.keys(boards).forEach(k=>{ if(k!==todayKey && k!==yesterdayKey) delete boards[k]; });
  return boards;
}
function recordDailyScore(name, dateKey, success, elapsedMsOverride,kind=state.dailyKind||'classic'){
  const boards = pruneDailyBoards(loadDailyBoards(kind));
  if(!boards[dateKey]) boards[dateKey] = [];
  const elapsedMs = elapsedMsOverride!=null ? elapsedMsOverride : (state.firstActionTime ? (Date.now() - state.firstActionTime) : 0);
  const entry = {
    name: (name||'').trim().slice(0,24) || 'Anonyme',
    cost: state.moveCost||0, timeMs: elapsedMs,
    rayCount: state.rayCount||0, coordCount: state.coordCount||0,
    success: !!success,
    isDaily: true, dailyDate: dateKey,
    date: Date.now()
  };
  boards[dateKey].push(entry);
  boards[dateKey].sort((a,b)=> (b.success-a.success) || (a.cost-b.cost) || (a.timeMs-b.timeMs));
  saveDailyBoards(boards,kind);
  const rank = boards[dateKey].indexOf(entry) + 1;
  return { entry, rank, board: boards[dateKey] };
}

// ---------------------------------------------------------------------
// CLASSEMENT GLOBAL DU DÉFI DU JOUR — Supabase
// ---------------------------------------------------------------------
const SUPABASE_URL = 'https://itiegzwnjlllhtwhfnxs.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_dbom16g7Bts5GvJTq6n3nw_O0nIVvw5';
const GLOBAL_SCORE_IDS_KEY = `${LOCAL_STORAGE_PREFIX}GlobalScoreIdsV1`;

const PLAYER_ACCOUNT_KEY = `${LOCAL_STORAGE_PREFIX}PlayerAccountV1`;
const PLAYER_TRUST_KEY = `${LOCAL_STORAGE_PREFIX}PlayerTrustV1`;
const FIREFOX_PERFORMANCE_KEY = `${LOCAL_STORAGE_PREFIX}FirefoxPerformanceV1`;
const LEGACY_FIREFOX_ANDROID_PERFORMANCE_KEY = `${LOCAL_STORAGE_PREFIX}FirefoxAndroidPerformanceV1`;
const STREET_PERMANENT_WAVE_KEY = `${LOCAL_STORAGE_PREFIX}StreetPermanentWaveV1`;
function streetPermanentWaveEnabled(){try{return localStorage.getItem(STREET_PERMANENT_WAVE_KEY)==='1';}catch(_error){return false;}}
let currentPlayerAccount = loadPlayerAccount();
let scoreIdentityResolver = null;
const DEFAULT_MYLUDO_PREFERENCES=Object.freeze({
  player_mode:'default',custom_player_name:'',challenge_game_id:96014,lost_game_id:96014,
  daily_game_id:96014,daily_remix_game_id:96014,earth_sky_game_id:96014,street_game_id:101482,fill_score:false,
  location_mode:'default',custom_location:'',exclude_from_statistics:false,auto_submit:false,
  duplicate_detection:true
});
let myludoPreferencesCache=null;

function normalizeMyludoPreferences(value={}){
  const mineGameId=id=>Number(id)===81131?81131:96014;
  const earthSkyGameId=id=>[81131,89980].includes(Number(id))?Number(id):96014;
  return {
    player_mode:value.player_mode==='custom'?'custom':'default',
    custom_player_name:String(value.custom_player_name||'').trim().slice(0,80),
    challenge_game_id:mineGameId(value.challenge_game_id),lost_game_id:mineGameId(value.lost_game_id),
    daily_game_id:mineGameId(value.daily_game_id),daily_remix_game_id:earthSkyGameId(value.daily_remix_game_id),earth_sky_game_id:earthSkyGameId(value.earth_sky_game_id),street_game_id:101482,
    fill_score:!!value.fill_score,location_mode:value.location_mode==='custom'?'custom':'default',
    custom_location:String(value.custom_location||'').trim().slice(0,80),
    exclude_from_statistics:!!value.exclude_from_statistics,auto_submit:!!value.auto_submit,
    duplicate_detection:value.duplicate_detection!==false
  };
}
async function loadMyludoPreferences(force=false){
  if(!currentPlayerAccount?.session_token)return normalizeMyludoPreferences(DEFAULT_MYLUDO_PREFERENCES);
  if(myludoPreferencesCache&&!force)return myludoPreferencesCache;
  const value=await supabaseRpc('orapa_get_myludo_preferences',{p_session_token:currentPlayerAccount.session_token});
  myludoPreferencesCache=normalizeMyludoPreferences(value||{});
  return myludoPreferencesCache;
}

function isFirefox(){
  const ua=navigator.userAgent||'';
  return /Firefox\//i.test(ua);
}
function firefoxPerformanceEnabled(){
  if(!isFirefox())return false;
  try{return localStorage.getItem(FIREFOX_PERFORMANCE_KEY)==='1'||localStorage.getItem(LEGACY_FIREFOX_ANDROID_PERFORMANCE_KEY)==='1';}catch(e){return false;}
}
function applyFirefoxPerformanceMode(){
  document.body.classList.toggle('firefox-performance',firefoxPerformanceEnabled());
}
function setFirefoxPerformanceMode(enabled){
  try{
    enabled?localStorage.setItem(FIREFOX_PERFORMANCE_KEY,'1'):localStorage.removeItem(FIREFOX_PERFORMANCE_KEY);
    localStorage.removeItem(LEGACY_FIREFOX_ANDROID_PERFORMANCE_KEY);
  }catch(e){}
  applyFirefoxPerformanceMode();
}

function loadPlayerAccount(){
  try{ return JSON.parse(localStorage.getItem(PLAYER_ACCOUNT_KEY)||'null'); }catch(e){ return null; }
}
function savePlayerAccount(account){
  const previousAccountId=currentPlayerAccount?.id;
  currentPlayerAccount=account||null;
  if(previousAccountId!==currentPlayerAccount?.id){applyPalettePosition('top');applyVisualTheme(currentPlayerAccount?cachedVisualTheme(currentPlayerAccount):'explorateur');if(currentPlayerAccount)void loadAccountVisualTheme(currentPlayerAccount);}
  myludoPreferencesCache=null;
  if(!currentPlayerAccount)showFirstWaveHelp=false;
  invalidateGlobalSoloScores();
  try{
    if(account) localStorage.setItem(PLAYER_ACCOUNT_KEY,JSON.stringify(account));
    else localStorage.removeItem(PLAYER_ACCOUNT_KEY);
  }catch(e){}
  updateAccountFab();
}
function isTrustedDevice(){ return localStorage.getItem(PLAYER_TRUST_KEY)==='1'; }
function setTrustedDevice(value){
  try{ value ? localStorage.setItem(PLAYER_TRUST_KEY,'1') : localStorage.removeItem(PLAYER_TRUST_KEY); }catch(e){}
}
function updateAccountFab(){
  const btn=$('#accountFab'); if(!btn) return;
  btn.textContent=currentPlayerAccount ? `👤 ${currentPlayerAccount.display_name}` : '👤 Compte';
  btn.classList.toggle('connected',!!currentPlayerAccount);
}
async function rawSupabaseRpc(fn,params={}){
  const response=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`,{
    method:'POST',headers:supabaseHeaders({'Content-Type':'application/json'}),body:JSON.stringify(params)
  });
  let data=null; try{data=await response.json();}catch(e){}
  if(!response.ok){
    const msg=data?.message||data?.error||`Erreur HTTP ${response.status}`;
    throw new Error(msg);
  }
  return data;
}
async function supabaseRpc(fn,params={}){
  const data=await rawSupabaseRpc(fn,params);
  if(fn!=='orapa_get_grid_aliases'&&fn!=='orapa_resolve_grid_alias'&&fn!=='orapa_ensure_grid_alias'){
    try{await preloadGridAliases(data);}catch(e){/* Le site reste compatible avant l'installation du script 21. */}
  }
  return data;
}
let achievementCatalogCache=null,achievementExpanded=new Set(),achievementMode='list',achievementSort='order',achievementFilter='all',achievementReverse=false,achievementQueueBusy=false,achievementNotificationQueue=[],achievementNotificationQueued=new Set();
const ACHIEVEMENT_NAMES={welcome:'Bienvenue',good_student:'Bon élève',first_step:'Premier pas',first_win:'Première victoire',founder:'Fondateur',ancestor:'Ancêtre',adventurous:'Aventureux',adventurous_victorious:'Aventureux et victorieux',meticulous:'Méticuleux',diamond:'Diamant',black_body:'Corps noir',sky_sapphire:'Saphir bleu ciel',curious:'Curieux',architect:'Architecte',challenger:'Défieur',mine_regular:'Habitué de la mine',confirmed_miner:'Mineur confirmé',first_try:'Du premier coup',economical:'Économe',mole_eye:'Œil de taupe',back_to_mine:'Retour au fond de la mine',regular:'Régulier',challenge_week:'Une semaine de défis',always_present:'Toujours présent',assiduous:'Assidu',winning_streak:'Série victorieuse',perfect_week:'Semaine parfaite',podium:'Sur le podium',number_one:'Numéro un',next_day_revenge:'La revanche du lendemain',photofinish:'Photofinish',copycat:'Copie conforme',first_visitor:'Premier visiteur',deja_vu:'Une impression de déjà-vu',two_waves_late:'Deux ondes de retard',triforce:'Triforce',where_is_charlie:'Où est Charlie ?',seven_at_home:'Sept à la maison',eight_out_of_eight:'Huit sur huit',perfect_reconstructions:'Reconstitutions parfaites',lost_quickly_found:'Perdue, mais vite retrouvée',fine_sleuth:'Fin limier',organized_search:'Battue organisée',missing_notice:'Avis de disparition',without_touching_evidence:'Sans toucher aux preuves',detective_flair:'Le flair du détective',dissectologist:'Dissectologue',cephaloclastophile:'Céphaloclastophile',indiana_and_short_round:'Indiana Jones et Demi-Lune',firebug:'Firebug',fifty_fifty:'50/50',lab_guinea_pig:'Cobaye',space_student:'Aspirant astronaute',space_first_launch:'Premier décollage',space_first_flight:'Premier vol',space_engineer:'Ingénieur',space_first_alien:'Premier alien',space_black_hole:'Trou noir',space_one_shot:'One-shot',space_regular:'Habitué du cosmos',lost_in_space:'Perdue dans l’espace',street_irregular:'Irrégulier de Baker Street'};
async function refreshAchievements(eventKey=null){
  if(!currentPlayerAccount?.session_token)return null;
  let triforceResult=null,allModeResult=null;
  try{triforceResult=await supabaseRpc('orapa_triforce_status',{p_session_token:currentPlayerAccount.session_token});}
  catch(error){console.error('Vérification du succès Triforce impossible :',error);}
  try{allModeResult=await supabaseRpc('orapa_refresh_all_mode_achievements',{p_session_token:currentPlayerAccount.session_token});}catch(error){console.error('All-mode achievement check failed:',error);}
  try{
    const result=await supabaseRpc('orapa_refresh_achievements',{p_session_token:currentPlayerAccount.session_token,p_event:eventKey});
    achievementCatalogCache=null;
    const keys=[...new Set([...(Array.isArray(result?.new_keys)?result.new_keys:[]),...(Array.isArray(allModeResult?.new_keys)?allModeResult.new_keys:[]),...(triforceResult?.newly_unlocked?['triforce']:[])])];
    if(keys.includes('welcome')) showWelcomeAchievement();
    const regular=keys.filter(key=>key!=='welcome');
    if(regular.length&&!result?.hide_notifications) queueAchievementNotifications(regular);
    return {...result,new_keys:keys,triforce_unlocked:!!triforceResult?.unlocked,triforce_check_ok:!!triforceResult};
  }catch(error){
    console.error('Actualisation des succès impossible :',error);
    if(triforceResult?.newly_unlocked&&!triforceResult.hide_notifications)queueAchievementNotifications(['triforce']);
    return triforceResult?{triforce_unlocked:!!triforceResult.unlocked,triforce_check_ok:true}:null;
  }
}
function queueAchievementNotifications(keys){
  for(const key of keys||[]){
    if(!key||achievementNotificationQueued.has(key))continue;
    achievementNotificationQueued.add(key);
    achievementNotificationQueue.push(key);
  }
  if(!achievementQueueBusy&&achievementNotificationQueue.length)void drainAchievementNotifications();
}
async function awardSpaceEvent(eventKey){
  if(!currentPlayerAccount?.session_token)return null;
  const before=new Set((await getAchievementCatalog(true)).filter(item=>item.unlocked).map(item=>item.achievement_key));
  const awarded=await supabaseRpc('orapa_award_space_event',{p_session_token:currentPlayerAccount.session_token,p_event:eventKey});
  const refresh=await refreshAchievements();
  const notices=(await getAchievementCatalog(true)).filter(item=>item.unlocked&&!before.has(item.achievement_key)&&item.achievement_key!=='welcome').map(item=>item.achievement_key);
  if(notices.length&&!refresh?.hide_notifications)queueAchievementNotifications(notices);
  return awarded;
}
async function drainAchievementNotifications(){
  achievementQueueBusy=true;
  while(achievementNotificationQueue.length){
    const key=achievementNotificationQueue.shift();
    let toast=$('#achievementToast');
    if(!toast){toast=document.createElement('div');toast.id='achievementToast';toast.className='achievement-toast';document.body.appendChild(toast);}
    toast.textContent=`🏆 Succès débloqué · ${ACHIEVEMENT_NAMES[key]||key}`;toast.classList.add('show');
    await new Promise(resolve=>setTimeout(resolve,2000));toast.classList.remove('show');await new Promise(resolve=>setTimeout(resolve,220));
    achievementNotificationQueued.delete(key);
  }
  achievementQueueBusy=false;
}
function showWelcomeAchievement(){
  $('#welcomeAchievementCard').innerHTML='<div class="achievement-row unlocked"><div class="achievement-row-top"><span class="achievement-name">🏆 Bienvenue</span><span class="achievement-points">5 pts</span></div><div class="achievement-detail" style="display:block">Créer un compte joueur.</div></div>';
  $('#welcomeAchievementModal').classList.add('open');
}
async function getAchievementCatalog(force=false){
  if(!force&&achievementCatalogCache)return achievementCatalogCache;
  achievementCatalogCache=await supabaseRpc('orapa_achievement_catalog',{p_session_token:currentPlayerAccount.session_token});
  const progressKeys={space_regular:10,dissectologist:100,cephaloclastophile:200};
  const relevant=(achievementCatalogCache||[]).filter(row=>progressKeys[row.achievement_key]);
  await Promise.all(relevant.map(async row=>{try{const value=await supabaseRpc('orapa_space_progress',{p_account_id:currentPlayerAccount.id,p_key:row.achievement_key});row.progress_value=Number(value)||0;row.progress_target=progressKeys[row.achievement_key];row.has_progress=true;}catch(error){console.warn('Progression Space indisponible',row.achievement_key,error);}}));
  return achievementCatalogCache||[];
}
function achievementToolbar(rows,myOnly=false){const visible=sortedAchievements(rows,myOnly),allExpanded=visible.length>0&&visible.every(row=>achievementExpanded.has(row.achievement_key));return `<div class="achievement-toolbar"><select id="achievementSort" class="ranking-select"><option value="order">Ordre</option><option value="date">Date d’obtention</option><option value="name">Nom</option><option value="count">Nombre de joueurs</option><option value="points">Points</option></select><select id="achievementFilter" class="ranking-select"><option value="all">Tous</option><option value="unlocked">Obtenus</option><option value="locked">Non obtenus</option></select><button id="achievementReverse" class="ghost achievement-direction" aria-label="Inverser l’ordre">${achievementReverse?'↑':'↓'}</button><button id="achievementExpandAll" class="ghost achievement-expand-all" aria-label="${allExpanded?'Replier':'Déplier'} tous les succès">${allExpanded?'−':'+'}</button></div>`;}
function sortedAchievements(rows,myOnly=false){
  let result=rows.filter(row=>!myOnly||row.unlocked).filter(row=>achievementFilter==='all'||(achievementFilter==='unlocked'?row.unlocked:!row.unlocked));
  const value=row=>achievementSort==='date'?(row.unlocked_at?new Date(row.unlocked_at).getTime():0):achievementSort==='name'?String(row.name).localeCompare('', 'fr'):achievementSort==='count'?Number(row.unlock_count):achievementSort==='points'?Number(row.points):Number(row.display_order);
  result.sort((a,b)=>{if(achievementSort==='name')return String(a.name).localeCompare(String(b.name),'fr');if(achievementSort==='date')return (new Date(a.unlocked_at||0)-new Date(b.unlocked_at||0));return value(a)-value(b);});
  if(achievementSort!=='count'&&achievementSort!=='points'&&achievementSort!=='date')result.sort((a,b)=>(Number(b.unlocked)-Number(a.unlocked))||(achievementSort==='name'?String(a.name).localeCompare(String(b.name),'fr'):Number(a.display_order)-Number(b.display_order)));
  if(achievementReverse)result.reverse();return result;
}
function meticulousProgress(row){const won=new Set((row.progress_data||[]).map(Number));return `<div style="display:grid;gap:3px;margin-top:7px">${Array.from({length:8},(_,mask)=>`<div>${won.has(mask)?'✅':'⬜'} ${gemFlagsEmojiLine(!!(mask&1),!!(mask&2),!!(mask&4))}</div>`).sort((a,b)=>(a.startsWith('✅')?1:0)-(b.startsWith('✅')?1:0)).join('')}</div>`;}
function achievementRowsHtml(rows,myOnly=false){
  const sorted=sortedAchievements(rows,myOnly);if(!sorted.length)return '<div class="history-empty">Aucun succès dans cette sélection.</div>';
  return `<div class="achievement-list">${sorted.map(row=>{const expanded=achievementExpanded.has(row.achievement_key),secret=row.visibility==='hidden',star=Number(row.points||0)===0&&(secret||row.visibility==='masked'),showProgress=row.progress_target&&(row.visibility!=='masked'||row.unlocked),progress=showProgress?`<div class="achievement-progress"><i style="width:${Math.min(100,100*Number(row.progress_value||0)/Number(row.progress_target))}%"></i></div><small>${row.progress_value||0} / ${row.progress_target}</small>${row.achievement_key==='meticulous'?meticulousProgress(row):''}`:'',date=row.unlocked_at?new Date(row.unlocked_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}):'';return `<div class="achievement-row ${row.unlocked?'unlocked':'locked'}${secret?' hidden-achievement':''}${expanded?' expanded':''}" data-achievement-key="${row.achievement_key}"><div class="achievement-row-top"><span class="achievement-title-cell"><span class="achievement-status">${row.unlocked?'✓':'○'}</span><span class="achievement-name">${escapeHtml(row.name)}</span></span><span class="achievement-date">${date}</span><span class="achievement-count">👥 ${row.unlock_count||0}</span><span class="achievement-points">${star?'<span class="achievement-star" aria-label="Succès sans points">★</span>':row.points+' pts'}</span></div><div class="achievement-detail"><div>${escapeHtml(row.description)}</div>${progress}<div class="achievement-actions"><button class="ghost achievement-unlockers" data-achievement-key="${row.achievement_key}">Voir les joueurs</button></div></div></div>`;}).join('')}</div>`;
}
function bindAchievementList(container,rows,myOnly=false,toolbarContainer=null){
  container.querySelectorAll('[data-achievement-key].achievement-row').forEach(row=>row.onclick=event=>{if(event.target.closest('button'))return;const key=row.dataset.achievementKey;achievementExpanded.has(key)?achievementExpanded.delete(key):achievementExpanded.add(key);renderAchievementsInto(container,rows,myOnly,toolbarContainer);});
  container.querySelectorAll('.achievement-unlockers').forEach(button=>button.onclick=event=>{event.stopPropagation();openAchievementUnlockers(button.dataset.achievementKey,rows.find(row=>row.achievement_key===button.dataset.achievementKey)?.name);});
}
function renderAchievementsInto(container,rows,myOnly=false,toolbarContainer=null){const toolbarHost=toolbarContainer||container;if(toolbarContainer){toolbarHost.innerHTML=achievementToolbar(rows,myOnly);container.innerHTML=achievementRowsHtml(rows,myOnly);}else container.innerHTML=achievementToolbar(rows,myOnly)+achievementRowsHtml(rows,myOnly);const sort=toolbarHost.querySelector('#achievementSort'),filter=toolbarHost.querySelector('#achievementFilter'),reverse=toolbarHost.querySelector('#achievementReverse'),expandAll=toolbarHost.querySelector('#achievementExpandAll');sort.value=achievementSort;filter.value=achievementFilter;sort.onchange=e=>{achievementSort=e.target.value;renderAchievementsInto(container,rows,myOnly,toolbarContainer)};filter.onchange=e=>{achievementFilter=e.target.value;renderAchievementsInto(container,rows,myOnly,toolbarContainer)};reverse.onclick=()=>{achievementReverse=!achievementReverse;renderAchievementsInto(container,rows,myOnly,toolbarContainer)};expandAll.onclick=()=>{const visible=sortedAchievements(rows,myOnly),allExpanded=visible.length>0&&visible.every(row=>achievementExpanded.has(row.achievement_key));visible.forEach(row=>allExpanded?achievementExpanded.delete(row.achievement_key):achievementExpanded.add(row.achievement_key));renderAchievementsInto(container,rows,myOnly,toolbarContainer)};bindAchievementList(container,rows,myOnly,toolbarContainer);}
async function openAchievementUnlockers(key,name){
  $('#achievementUnlockersTitle').textContent=`🏆 ${name||'Succès'}`;$('#achievementUnlockersContent').innerHTML='<div class="history-empty">Chargement…</div>';$('#achievementUnlockersModal').classList.add('open');
  try{const rows=await supabaseRpc('orapa_achievement_unlockers',{p_session_token:currentPlayerAccount.session_token,p_achievement_key:key});$('#achievementUnlockersContent').innerHTML=rows?.length?rows.map(row=>`<div class="achievement-ranking-row${row.is_mine?' mine':''}"><span>${row.is_mine?'✓':'•'}</span><strong>${escapeHtml(row.player_name)}</strong><small style="grid-column:3/5">${new Date(row.unlocked_at).toLocaleDateString('fr-FR')}</small></div>`).join(''):'<div class="history-empty">Personne pour le moment.</div>';}catch(e){$('#achievementUnlockersContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`;}
}
async function openMyAchievements(){openGridDataShell('🏆 Mes succès','',true);await refreshAchievements();try{const rows=await getAchievementCatalog(true);renderAchievementsInto($('#gridDataContent'),rows,false);}catch(e){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`;}}
function validPin(pin){ return /^\d{4}$/.test(pin||''); }
function looksLikeEmailAddress(name){ return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test((name||'').trim()); }
const EMAIL_AS_PSEUDO_WARNING='Attention, il semble que vous ayez saisi une adresse mail à la place d’un pseudo.';
function accountError(id,msg){
  const el=$(id);
  if(!el) return;
  el.textContent=msg||'';
  el.style.display=msg?'block':'none';
}
function accountInput(label,id,type='text',extra=''){
  return `<label>${label}<input id="${id}" type="${type}" ${extra}></label>`;
}
async function validateSavedAccount(){
  if(!currentPlayerAccount?.session_token) return;
  try{
    const data=await supabaseRpc('orapa_get_account',{p_session_token:currentPlayerAccount.session_token});
    savePlayerAccount({...currentPlayerAccount,id:data.id,display_name:data.display_name});
    try{await supabaseRpc('orapa_sync_profile_name',{p_session_token:currentPlayerAccount.session_token});}catch(syncError){console.error('Synchronisation du pseudo impossible :',syncError);}
  }catch(e){ savePlayerAccount(null); setTrustedDevice(false); }
}
async function loadMyAccountStats(){
  if(!currentPlayerAccount) return null;
  return supabaseRpc('orapa_my_stats',{p_session_token:currentPlayerAccount.session_token});
}
function dailyAccountStatisticsPanel(st,id){
  const rate=st?.participations?Math.round((st.wins||0)/st.participations*100):0;
  return `<div id="${id}" class="account-daily-stats-panel"><div class="account-stats-grid">
    <div class="account-stat"><b>${st?.participations||0}</b>défis</div>
    <div class="account-stat"><b>${st?.wins||0}</b>réussites</div>
    <div class="account-stat"><b>${rate}%</b>réussite</div>
    <div class="account-stat"><b>${st?.best_score==null?'—':st.best_score+' pts'}</b>meilleur score</div>
    <div class="account-stat"><b>${st?.best_time_ms==null?'—':formatDuration(st.best_time_ms)}</b>meilleur temps</div>
  </div></div>`;
}
function accountStatisticsHtml(st,remixStats,gridStats,lostStats,spaceStats,earthSkyStats,streetStats,achievementRows,achievementSummary=null,dailyStreetStats=null){
  const visibleUnlocked=(achievementRows||[]).filter(row=>row.unlocked&&row.visibility!=='hidden');
  const achievementStats=achievementSummary?.hidden
    ? '<div class="account-stat"><b>—</b>masqués</div>'
    : `<div class="account-stat"><b>${achievementSummary?Number(achievementSummary.unlocked)||0:visibleUnlocked.length}</b>débloqués</div><div class="account-stat"><b>${achievementSummary?Number(achievementSummary.points)||0:visibleUnlocked.reduce((sum,row)=>sum+Number(row.points||0),0)}</b>points</div>`;
  return `<h3 class="account-section-title">📅 Défis du jour classique</h3>
  ${dailyAccountStatisticsPanel(st,'accountDailyClassicStats')}
  <h3 class="account-section-title">🧬 Défis du jour remix</h3>
  ${dailyAccountStatisticsPanel(remixStats,'accountDailyRemixStats')}
  ${dailyStreetStats?`<h3 class="account-section-title">🏠 Défis du jour Street</h3>${dailyAccountStatisticsPanel(dailyStreetStats,'accountDailyStreetStats')}`:''}
  ${gridStats?`<h3 class="account-section-title">💎 Orapa Mine</h3><div class="account-stats-grid">
    <div class="account-stat"><b>${gridStats.played||0}</b>jouées</div>
    <div class="account-stat"><b>${gridStats.played?Math.round((gridStats.wins||0)/gridStats.played*100):0}%</b>réussite</div>
    <div class="account-stat"><b>${gridStats.created||0}</b>partagées</div>
    <div class="account-stat"><b>${gridStats.best_score==null?'—':gridStats.best_score+' pts'}</b>meilleur score</div>
    <div class="account-stat"><b>${gridStats.average_score==null?'—':gridStats.average_score+' pts'}</b>score moyen</div>
    <div class="account-stat"><b>${gridStats.average_rank==null?'—':'#'+gridStats.average_rank}</b>rang moyen</div>
  </div>`:''}
  ${spaceStats?`<h3 class="account-section-title">🪐 Orapa Space</h3><div class="account-stats-grid"><div class="account-stat"><b>${spaceStats.played||0}</b>jouées</div><div class="account-stat"><b>${spaceStats.played?Math.round((spaceStats.wins||0)*100/spaceStats.played):0}%</b>réussite</div><div class="account-stat"><b>${spaceStats.shared||0}</b>partagées</div><div class="account-stat"><b>${spaceStats.best_score==null?'—':spaceStats.best_score+' pts'}</b>meilleur score</div><div class="account-stat"><b>${spaceStats.best_time_ms==null?'—':formatDuration(spaceStats.best_time_ms)}</b>meilleur temps</div><div class="account-stat"><b>${spaceStats.black_hole_wins||0}</b>avec trou noir</div></div>`:''}
  ${streetStats?`<h3 class="account-section-title">🏠 Orapa Street</h3><div class="account-stats-grid"><div class="account-stat"><b>${streetStats.played||0}</b>jouées</div><div class="account-stat"><b>${streetStats.played?Math.round((streetStats.wins||0)*100/streetStats.played):0}%</b>réussite</div><div class="account-stat"><b>${streetStats.shared||0}</b>partagées</div><div class="account-stat"><b>${streetStats.best_score==null?'—':streetStats.best_score+' pts'}</b>meilleur score</div><div class="account-stat"><b>${streetStats.best_time_ms==null?'—':formatDuration(streetStats.best_time_ms)}</b>meilleur temps</div></div>`:''}
  ${lostStats?`<h3 class="account-section-title">💎 Gemme perdue</h3><div class="account-stats-grid"><div class="account-stat"><b>${lostStats.played||0}</b>jouées</div><div class="account-stat"><b>${lostStats.played?Math.round((lostStats.wins||0)*100/lostStats.played):0}%</b>réussite</div><div class="account-stat"><b>${lostStats.shared||0}</b>partagées</div><div class="account-stat"><b>${lostStats.best_score==null?'—':lostStats.best_score+' pts'}</b>meilleur score</div><div class="account-stat"><b>${lostStats.best_time_ms==null?'—':formatDuration(lostStats.best_time_ms)}</b>meilleur temps</div><div class="account-stat"><b>${lostStats.full_placements||0}</b>🧩 complets</div></div>`:''}
  ${earthSkyStats?`<h3 class="account-section-title">🌍☁️ Terre et Ciel</h3><div class="account-stats-grid"><div class="account-stat"><b>${earthSkyStats.played||0}</b>jouées</div><div class="account-stat"><b>${earthSkyStats.played?Math.round((earthSkyStats.wins||0)*100/earthSkyStats.played):0}%</b>réussite</div><div class="account-stat"><b>${earthSkyStats.shared||0}</b>partagées</div><div class="account-stat"><b>${earthSkyStats.best_score==null?'—':earthSkyStats.best_score+' pts'}</b>meilleur score</div><div class="account-stat"><b>${earthSkyStats.best_time_ms==null?'—':formatDuration(earthSkyStats.best_time_ms)}</b>meilleur temps</div><div class="account-stat"><b>${earthSkyStats.black_hole_wins||0}</b>avec trou noir</div></div>`:''}
  <h3 class="account-section-title">🏆 Succès</h3><div class="account-stats-grid">${achievementStats}</div>`;
}
async function openAccountStatistics(){
  if(!currentPlayerAccount)return;
  const modal=$('#accountStatsModal'),content=$('#accountStatsContent'),totalLabel=$('#accountStatsTotal');
  modal.classList.add('open');
  totalLabel.textContent='';
  content.innerHTML='<div class="history-empty">Chargement des statistiques…</div>';
  try{
    await refreshAchievements();
    const [st,remixStats,gridStats,lostStats,spaceStats,earthSkyStats,streetStats,achievementRows,dailyStreetStats]=await Promise.all([
      loadMyAccountStats(),
      supabaseRpc('orapa_my_daily_remix_stats',{p_session_token:currentPlayerAccount.session_token}).catch(()=>null),
      supabaseRpc('orapa_my_grid_stats',{p_session_token:currentPlayerAccount.session_token}).catch(()=>null),
      supabaseRpc('orapa_my_lost_stats',{p_session_token:currentPlayerAccount.session_token}).catch(()=>null),
      supabaseRpc('orapa_my_space_stats',{p_session_token:currentPlayerAccount.session_token}).catch(()=>null),
      supabaseRpc('orapa_my_earth_sky_stats',{p_session_token:currentPlayerAccount.session_token}).catch(()=>null),
      supabaseRpc('orapa_my_street_stats',{p_session_token:currentPlayerAccount.session_token}).catch(()=>null),
      getAchievementCatalog(true).catch(()=>[]),
      supabaseRpc('orapa_my_daily_street_stats',{p_session_token:currentPlayerAccount.session_token}).catch(()=>null)
    ]);
    const totalGames=[st?.participations,remixStats?.participations,dailyStreetStats?.participations,gridStats?.played,lostStats?.played,spaceStats?.played,earthSkyStats?.played,streetStats?.played]
      .reduce((sum,value)=>sum+(Number(value)||0),0);
    totalLabel.textContent=`${totalGames} partie${totalGames===1?'':'s'} jouée${totalGames===1?'':'s'}`;
    content.innerHTML=accountStatisticsHtml(st,remixStats,gridStats,lostStats,spaceStats,earthSkyStats,streetStats,achievementRows,null,dailyStreetStats);
  }catch(e){content.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`;}
}
function showAccountLogin(){
  const content=$('#accountContent');
  content.innerHTML=`<div class="account-status disconnected">⚪ Non connecté</div>
    <p>Connecte-toi avec ton pseudo unique et ton code à 4 chiffres.</p>
    <div class="account-form">
      ${accountInput('Pseudo','accountLoginName','text','maxlength="24" autocomplete="nickname"')}
      ${accountInput('Code à 4 chiffres','accountLoginPin','password','inputmode="numeric" maxlength="4" autocomplete="off"')}
      <div class="account-error" id="accountLoginError"></div>
    </div>
    <div class="account-main-actions">
      <button class="primary" id="accountLoginBtn">Se connecter</button>
      <button class="ghost" id="accountCreateBtn">Créer un compte</button>
    </div>`;
  $('#accountLoginBtn').onclick=async()=>{
    accountError('#accountLoginError','');
    const name=$('#accountLoginName').value.trim(), pin=$('#accountLoginPin').value;
    if(!name||!validPin(pin)){accountError('#accountLoginError','Saisis un pseudo et un code de 4 chiffres.');return;}
    try{
      const data=await supabaseRpc('orapa_login_profile',{p_name:name,p_pin:pin});
      savePlayerAccount(data); showToast(`Connecté : ${data.display_name}`); await renderAccountHome();
    }catch(e){accountError('#accountLoginError',e.message);}
  };
  $('#accountCreateBtn').onclick=showAccountCreate;
}
function showAccountCreate(){
  $('#accountContent').innerHTML=`<button class="ghost" id="accountBackLogin">← Retour</button>
    <h3 style="margin-top:14px;">Créer un compte</h3>
    <p>Le pseudo sera unique. Aucune adresse mail n’est demandée.</p>
    <div class="account-form">
      ${accountInput('Pseudo','accountCreateName','text','maxlength="24" autocomplete="nickname"')}
      ${accountInput('Code à 4 chiffres','accountCreatePin','password','inputmode="numeric" maxlength="4" autocomplete="off"')}
      ${accountInput('Confirmer le code','accountCreatePinConfirm','password','inputmode="numeric" maxlength="4" autocomplete="off"')}
      <div class="account-error" id="accountCreateError"></div>
    </div>
    <div class="controls" style="justify-content:flex-end;"><button class="primary" id="accountCreateSave">Créer le compte</button></div>`;
  $('#accountBackLogin').onclick=showAccountLogin;
  $('#accountCreateSave').onclick=async()=>{
    accountError('#accountCreateError','');
    const name=$('#accountCreateName').value.trim(), pin=$('#accountCreatePin').value, confirmPin=$('#accountCreatePinConfirm').value;
    if(!name){accountError('#accountCreateError','Saisis un pseudo.');return;}
    if(looksLikeEmailAddress(name)){accountError('#accountCreateError',EMAIL_AS_PSEUDO_WARNING);return;}
    if(!validPin(pin)){accountError('#accountCreateError','Le code doit contenir exactement 4 chiffres.');return;}
    if(pin!==confirmPin){accountError('#accountCreateError','Les deux codes ne correspondent pas.');return;}
    try{
      const data=await supabaseRpc('orapa_create_profile',{p_name:name,p_pin:pin});
      savePlayerAccount(data); showToast(`Compte créé : ${data.display_name}`); await renderAccountHome();
    }catch(e){accountError('#accountCreateError',e.message);}
  };
}
async function renderAccountHome(){
  if(!currentPlayerAccount){ showAccountLogin(); return; }
  const content=$('#accountContent');
  content.innerHTML=`<div class="account-card account-profile-row"><strong>👤 ${escapeHtml(currentPlayerAccount.display_name)}</strong><span class="account-status connected">● Connecté</span></div>
    <button class="ghost account-stats-button" id="accountStatsBtn">📊 Statistiques</button>
    <label class="account-trust"><input type="checkbox" id="accountTrustDevice" ${isTrustedDevice()?'checked':''}><span><b>Enregistrer mes scores sans redemander le code sur cet appareil</b></span></label>
    <div class="achievement-preferences"><div class="account-theme-row"><label for="accountVisualTheme"><b>Thème visuel</b></label><div class="account-theme-controls"><button type="button" class="ghost" id="accountThemePrevious" aria-label="Thème précédent">‹</button><select id="accountVisualTheme" class="ranking-select">${VISUAL_THEMES.map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select><button type="button" class="ghost" id="accountThemeNext" aria-label="Thème suivant">›</button></div></div><label class="account-palette-size"><span><b>Taille des pièces à placer</b></span><select id="accountPaletteScale" class="ranking-select"><option value="0.25">25 %</option><option value="0.5">50 %</option><option value="0.75">75 %</option><option value="1">100 %</option></select></label><label class="account-palette-size"><span><b>Zone des pièces à placer</b></span><select id="accountPalettePosition" class="ranking-select"><option value="top">En haut</option><option value="bottom">En bas</option></select></label><label class="account-palette-size"><span><b>Commandes des ondes Orapa Street</b></span><select id="accountStreetWaveControls" class="ranking-select"><option value="auto">Auto</option><option value="arrows">Flèches</option><option value="choices">Cases</option></select></label><label class="account-palette-size"><span><b>Onde de test permanente</b></span><select id="accountStreetPermanentWave" class="ranking-select"><option value="0">Désactivée</option><option value="1">Activée</option></select></label><label class="account-trust"><input type="checkbox" id="accountFirstWaveHelp"><span><b>Afficher la bulle d’aide et la pulsation dès la première utilisation d’une onde</b></span></label><label class="account-trust"><input type="checkbox" id="accountHideAchievementNotifications"><span><b>Ne pas afficher les notifications des succès</b></span></label><label class="account-trust"><input type="checkbox" id="accountHideAchievementRankings"><span><b>Ne pas afficher mon pseudo dans les classements des succès</b></span></label></div>
    ${isFirefox()?`<div class="achievement-preferences"><label class="account-trust"><input type="checkbox" id="accountFirefoxPerformance" ${firefoxPerformanceEnabled()?'checked':''}><span><b>Mode performances Firefox</b><small>Réduit certains effets visuels et opérations d’affichage afin d’améliorer la fluidité sur Firefox.</small></span></label></div>`:''}
    <div class="account-actions">
      <button class="ghost" id="accountAchievementsBtn">🏆 Mes succès</button>
      <button class="ghost" id="accountDailyHistoryBtn">📅 Historique des défis</button>
      <button class="ghost" id="accountGridHistoryBtn">🕘 Historique des grilles</button>
      <button class="ghost" id="accountSharedGridsBtn">📤 Mes grilles partagées</button>
      <button class="ghost" id="accountRenameBtn">✏️ Changer le pseudo</button>
      <button class="ghost" id="accountPinBtn">🔢 Modifier le code</button>
      <button class="ghost account-myludo-button" id="accountMyludoBtn"><span>⚙️ Options</span><img src="Ressources/myludo-logo.svg" alt="Myludo"></button>
      <button class="danger account-logout-button" id="accountLogoutBtn">🚪 Se déconnecter</button>
    </div>`;
  $('#accountTrustDevice').onchange=e=>setTrustedDevice(e.target.checked);
  const themeSelect=$('#accountVisualTheme');themeSelect.value=visualTheme;
  themeSelect.onchange=()=>saveAccountVisualTheme(themeSelect.value);
  const stepTheme=direction=>{const index=VISUAL_THEME_IDS.indexOf(visualTheme);saveAccountVisualTheme(VISUAL_THEME_IDS[(index+direction+VISUAL_THEME_IDS.length)%VISUAL_THEME_IDS.length]);};
  $('#accountThemePrevious').onclick=()=>stepTheme(-1);$('#accountThemeNext').onclick=()=>stepTheme(1);
  const permanentWave=$('#accountStreetPermanentWave');
  permanentWave.value=streetPermanentWaveEnabled()?'1':'0';
  permanentWave.onchange=()=>{try{localStorage.setItem(STREET_PERMANENT_WAVE_KEY,permanentWave.value);showToast('Préférence enregistrée sur ce navigateur');}catch(_error){permanentWave.value=streetPermanentWaveEnabled()?'1':'0';showErrorToast('Impossible d’enregistrer la préférence sur ce navigateur.');}};
  const positionSelect=$('#accountPalettePosition');positionSelect.value=palettePosition;positionSelect.disabled=true;
  positionSelect.onchange=async()=>{
    const previous=palettePosition,selected=positionSelect.value,session=currentPlayerAccount?.session_token;
    positionSelect.disabled=true;applyPalettePosition(selected);
    try{const result=await supabaseRpc('orapa_set_palette_position',{p_session_token:session,p_position:selected});if(!result?.saved)throw new Error('Enregistrement refusé');showToast('Position de la réserve enregistrée');}
    catch(error){if(currentPlayerAccount?.session_token===session){applyPalettePosition(previous);positionSelect.value=previous;}showErrorToast('Impossible d’enregistrer la position : '+error.message);}
    finally{positionSelect.disabled=false;}
  };
  const firefoxPerformance=$('#accountFirefoxPerformance');
  if(firefoxPerformance)firefoxPerformance.onchange=e=>{setFirefoxPerformanceMode(e.target.checked);showToast(e.target.checked?'Mode performances activé':'Mode performances désactivé');};
  $('#accountStatsBtn').onclick=openAccountStatistics;
  $('#accountMyludoBtn').onclick=openMyludoOptions;
  $('#accountAchievementsBtn').onclick=openMyAchievements;
  $('#accountDailyHistoryBtn').onclick=()=>openMyDailyHistory();
  $('#accountGridHistoryBtn').onclick=()=>openMyGridHistory();
  $('#accountSharedGridsBtn').onclick=()=>openMySharedGrids();
  $('#accountRenameBtn').onclick=showRenameAccount;
  $('#accountPinBtn').onclick=showChangePin;
  $('#accountLogoutBtn').onclick=()=>{savePlayerAccount(null);setTrustedDevice(false);showAccountLogin();showToast('Déconnecté');};
  try{
    const accountSession=currentPlayerAccount.session_token,positionRevision=palettePositionRevision;
    const [achievementPreferences,streetPreferences]=await Promise.all([supabaseRpc('orapa_get_achievement_preferences',{p_session_token:currentPlayerAccount.session_token}).catch(()=>({})),supabaseRpc('orapa_get_street_preferences',{p_session_token:currentPlayerAccount.session_token}).catch(()=>({wave_controls:'auto'}))]);
    if(!positionSelect.isConnected||currentPlayerAccount?.session_token!==accountSession)return;
    $('#accountHideAchievementNotifications').checked=!!achievementPreferences.hide_notifications;
    $('#accountHideAchievementRankings').checked=!!achievementPreferences.hide_from_rankings;
    showFirstWaveHelp=!!achievementPreferences.show_first_wave_help;
    $('#accountFirstWaveHelp').checked=showFirstWaveHelp;
    paletteScale=normalizePaletteScale(achievementPreferences.palette_scale);
    $('#accountPaletteScale').value=String(paletteScale);
    if(positionRevision===palettePositionRevision)applyPalettePosition(achievementPreferences.palette_position);
    positionSelect.value=palettePosition;positionSelect.disabled=false;
    $('#accountStreetWaveControls').value=['auto','arrows','choices'].includes(streetPreferences.wave_controls)?streetPreferences.wave_controls:'auto';
    renderPalette();
    const saveAchievementPreferences=async()=>{paletteScale=normalizePaletteScale($('#accountPaletteScale').value);showFirstWaveHelp=$('#accountFirstWaveHelp').checked;renderPalette();try{await Promise.all([supabaseRpc('orapa_set_achievement_preferences',{p_session_token:currentPlayerAccount.session_token,p_hide_notifications:$('#accountHideAchievementNotifications').checked,p_hide_from_rankings:$('#accountHideAchievementRankings').checked,p_palette_scale:Math.round(paletteScale*100)}),supabaseRpc('orapa_set_first_wave_help_preference',{p_session_token:currentPlayerAccount.session_token,p_show_first_wave_help:showFirstWaveHelp}),supabaseRpc('orapa_set_street_preferences',{p_session_token:currentPlayerAccount.session_token,p_wave_controls:$('#accountStreetWaveControls').value})]);showToast('Préférences enregistrées');}catch(e){showErrorToast('Enregistrement impossible : '+e.message);}};
    $('#accountPaletteScale').onchange=saveAchievementPreferences;
    $('#accountStreetWaveControls').onchange=event=>{window.OrapaStreetPrototype?.setWavePreference(event.target.value);void saveAchievementPreferences();};
    $('#accountFirstWaveHelp').onchange=saveAchievementPreferences;$('#accountHideAchievementNotifications').onchange=saveAchievementPreferences;$('#accountHideAchievementRankings').onchange=saveAchievementPreferences;
  }catch(e){showErrorToast(`Chargement des préférences impossible : ${e.message}`);}
}
function myludoMineGameOptions(selected){
  return `<option value="96014"${Number(selected)===96014?' selected':''}>Orapa Mine 🇫🇷 (96014)</option><option value="81131"${Number(selected)===81131?' selected':''}>Orapa Mine 🇬🇧 (81131)</option>`;
}
function myludoEarthSkyGameOptions(selected){
  return `${myludoMineGameOptions(selected)}<option value="89980"${Number(selected)===89980?' selected':''}>Orapa Space 🇬🇧 (89980)</option>`;
}
async function openMyludoOptions(){
  const content=$('#myludoOptionsContent');
  content.innerHTML='<div class="history-empty">Chargement…</div>';
  $('#myludoOptionsModal').classList.add('open');
  try{
    const pref=await loadMyludoPreferences(true);
    content.innerHTML=`<div class="myludo-settings">
      <section class="myludo-settings-section"><h3>Nom du joueur</h3>
        <div class="myludo-setting-row"><label for="myludoPlayerMode">Valeur utilisée</label><select id="myludoPlayerMode" class="ranking-select"><option value="default">Information par défaut de Myludo</option><option value="custom"${pref.player_mode==='custom'?' selected':''}>Nom personnalisé</option></select></div>
        <div class="myludo-setting-row myludo-custom-field" id="myludoPlayerNameRow"><label for="myludoPlayerName">Nom personnalisé</label><input id="myludoPlayerName" maxlength="80" value="${escapeHtml(pref.custom_player_name)}"></div>
      </section>
      <section class="myludo-settings-section"><h3>Choix de la fiche Myludo</h3>
        <div class="myludo-setting-row"><label for="myludoChallengeGame">Orapa Mine</label><select id="myludoChallengeGame" class="ranking-select">${myludoMineGameOptions(pref.challenge_game_id)}</select></div>
        <div class="myludo-setting-row"><label for="myludoSpaceGame">Orapa Space</label><select id="myludoSpaceGame" class="ranking-select"><option value="89980">Orapa Space 🇬🇧 (89980)</option></select></div>
        <div class="myludo-setting-row"><label for="myludoStreetGame">Orapa Street</label><select id="myludoStreetGame" class="ranking-select"><option value="101482">Orapa Street 🇬🇧 (101482)</option></select></div>
        <div class="myludo-setting-row"><label for="myludoDailyGame">Défi du jour classique</label><select id="myludoDailyGame" class="ranking-select">${myludoMineGameOptions(pref.daily_game_id)}</select></div>
        <div class="myludo-setting-row"><label for="myludoDailyRemixGame">Défi du jour remix</label><select id="myludoDailyRemixGame" class="ranking-select">${myludoEarthSkyGameOptions(pref.daily_remix_game_id)}</select></div>
        <div class="myludo-setting-row"><label for="myludoLostGame">Gemme perdue</label><select id="myludoLostGame" class="ranking-select">${myludoMineGameOptions(pref.lost_game_id)}</select></div>
        <div class="myludo-setting-row"><label for="myludoEarthSkyGame">Terre et Ciel</label><select id="myludoEarthSkyGame" class="ranking-select">${myludoEarthSkyGameOptions(pref.earth_sky_game_id)}</select></div>
      </section>
      <section class="myludo-settings-section"><h3>Informations de la partie</h3>
        <div class="myludo-setting-row"><label for="myludoSubmitMode">Enregistrer la partie</label><select id="myludoSubmitMode" class="ranking-select"><option value="manual">Manuellement</option><option value="automatic"${pref.auto_submit?' selected':''}>Automatiquement</option></select></div>
        <div class="myludo-setting-row"><label for="myludoDuplicateDetection">Détection des doublons</label><select id="myludoDuplicateDetection" class="ranking-select"><option value="yes">Oui</option><option value="no"${pref.duplicate_detection?'':' selected'}>Non</option></select></div>
        <div class="myludo-setting-row"><label for="myludoScoreMode">Score</label><select id="myludoScoreMode" class="ranking-select"><option value="none">Ne pas saisir le score</option><option value="fill"${pref.fill_score?' selected':''}>Saisir le score</option></select></div>
        <div class="myludo-setting-row"><label for="myludoLocationMode">Lieu</label><select id="myludoLocationMode" class="ranking-select"><option value="default">Orapa-Mine</option><option value="custom"${pref.location_mode==='custom'?' selected':''}>Nom personnalisé</option></select></div>
        <div class="myludo-setting-row myludo-custom-field" id="myludoLocationRow"><label for="myludoLocation">Lieu personnalisé</label><input id="myludoLocation" maxlength="80" value="${escapeHtml(pref.custom_location)}"></div>
        <div class="myludo-setting-row"><label for="myludoExcludeStats">Exclure des statistiques</label><select id="myludoExcludeStats" class="ranking-select"><option value="no">Non</option><option value="yes"${pref.exclude_from_statistics?' selected':''}>Oui</option></select></div>
      </section>
      <div class="account-error" id="myludoOptionsError"></div>
      <div class="myludo-options-footer"><p class="myludo-options-credit">Un grand merci à the_real_hnk et son extension <a href="https://github.com/therealhnk/bga2myludo-web-extension" target="_blank" rel="noopener noreferrer">BGA2Myludo</a> sur laquelle est basée cette extension !</p><div class="controls"><button class="ghost" id="cancelMyludoOptions">Annuler</button><button class="primary" id="saveMyludoOptions">Enregistrer</button></div></div>
    </div>`;
    const updateCustomFields=()=>{$('#myludoPlayerNameRow').hidden=$('#myludoPlayerMode').value!=='custom';$('#myludoLocationRow').hidden=$('#myludoLocationMode').value!=='custom';};
    $('#myludoPlayerMode').onchange=updateCustomFields;$('#myludoLocationMode').onchange=updateCustomFields;updateCustomFields();
    $('#cancelMyludoOptions').onclick=closeMyludoOptions;
    $('#saveMyludoOptions').onclick=async()=>{
      const next=normalizeMyludoPreferences({player_mode:$('#myludoPlayerMode').value,custom_player_name:$('#myludoPlayerName').value,challenge_game_id:$('#myludoChallengeGame').value,lost_game_id:$('#myludoLostGame').value,daily_game_id:$('#myludoDailyGame').value,daily_remix_game_id:$('#myludoDailyRemixGame').value,earth_sky_game_id:$('#myludoEarthSkyGame').value,street_game_id:$('#myludoStreetGame').value,fill_score:$('#myludoScoreMode').value==='fill',location_mode:$('#myludoLocationMode').value,custom_location:$('#myludoLocation').value,exclude_from_statistics:$('#myludoExcludeStats').value==='yes',auto_submit:$('#myludoSubmitMode').value==='automatic',duplicate_detection:$('#myludoDuplicateDetection').value==='yes'});
      if(next.player_mode==='custom'&&!next.custom_player_name){accountError('#myludoOptionsError','Saisis le nom personnalisé à utiliser sur Myludo.');return;}
      if(next.location_mode==='custom'&&!next.custom_location){accountError('#myludoOptionsError','Saisis le lieu personnalisé à utiliser sur Myludo.');return;}
      const button=$('#saveMyludoOptions');button.disabled=true;
      try{await supabaseRpc('orapa_set_myludo_preferences',{p_session_token:currentPlayerAccount.session_token,p_preferences:next});myludoPreferencesCache=next;closeMyludoOptions();showToast('Options Myludo enregistrées');}catch(error){accountError('#myludoOptionsError','Enregistrement impossible : '+error.message);}finally{button.disabled=false;}
    };
  }catch(error){content.innerHTML=`<div class="account-error" style="display:block">Chargement impossible : ${escapeHtml(error.message)}</div>`;}
}
function closeMyludoOptions(){$('#myludoOptionsModal').classList.remove('open');}
function showRenameAccount(){
  $('#accountContent').innerHTML=`<button class="ghost" id="accountBackHome">← Retour</button><h3 style="margin-top:14px;">Renommer le pseudo</h3>
    <div class="account-form">${accountInput('Nouveau pseudo','accountNewName','text','maxlength="24"')}${accountInput('Code actuel','accountRenamePin','password','inputmode="numeric" maxlength="4"')}<div class="account-error" id="accountRenameError"></div></div>
    <div class="controls" style="justify-content:flex-end;"><button class="primary" id="accountRenameSave">Enregistrer</button></div>`;
  $('#accountNewName').value=currentPlayerAccount.display_name;
  $('#accountBackHome').onclick=renderAccountHome;
  $('#accountRenameSave').onclick=async()=>{
    accountError('#accountRenameError',''); const name=$('#accountNewName').value.trim(),pin=$('#accountRenamePin').value;
    if(!name||!validPin(pin)){accountError('#accountRenameError','Saisis le nouveau pseudo et ton code actuel.');return;}
    if(looksLikeEmailAddress(name)){accountError('#accountRenameError',EMAIL_AS_PSEUDO_WARNING);return;}
    try{
      const d=await supabaseRpc('orapa_rename_profile',{p_session_token:currentPlayerAccount.session_token,p_pin:pin,p_new_name:name});
      savePlayerAccount({...currentPlayerAccount,display_name:d.display_name});
      try{await supabaseRpc('orapa_sync_profile_name',{p_session_token:currentPlayerAccount.session_token});if(DAILY_STREET_ENABLED)await supabaseRpc('orapa_sync_daily_street_name',{p_session_token:currentPlayerAccount.session_token});}catch(syncError){console.error('Synchronisation du pseudo impossible :',syncError);}
      globalAllScoresCache=null;globalRankingCache={};invalidateDailyStreetRanking();showToast('Pseudo modifié');renderAccountHome();
    }catch(e){accountError('#accountRenameError',e.message);}
  };
}
function showChangePin(){
  $('#accountContent').innerHTML=`<button class="ghost" id="accountBackHome">← Retour</button><h3 style="margin-top:14px;">Modifier le code</h3>
    <div class="account-form">${accountInput('Ancien code','accountOldPin','password','inputmode="numeric" maxlength="4"')}${accountInput('Nouveau code','accountNewPin','password','inputmode="numeric" maxlength="4"')}${accountInput('Confirmer le nouveau code','accountConfirmPin','password','inputmode="numeric" maxlength="4"')}<div class="account-error" id="accountPinError"></div></div>
    <div class="controls" style="justify-content:flex-end;"><button class="primary" id="accountPinSave">Enregistrer</button></div>`;
  $('#accountBackHome').onclick=renderAccountHome;
  $('#accountPinSave').onclick=async()=>{
    accountError('#accountPinError',''); const old=$('#accountOldPin').value,nw=$('#accountNewPin').value,confirmPin=$('#accountConfirmPin').value;
    if(!validPin(old)||!validPin(nw)){accountError('#accountPinError','Les codes doivent contenir exactement 4 chiffres.');return;}
    if(nw!==confirmPin){accountError('#accountPinError','Les deux nouveaux codes ne correspondent pas.');return;}
    if(old===nw){accountError('#accountPinError','Choisis un code différent de l’ancien.');return;}
    try{await supabaseRpc('orapa_change_pin',{p_session_token:currentPlayerAccount.session_token,p_old_pin:old,p_new_pin:nw});showToast('Code modifié');renderAccountHome();}catch(e){accountError('#accountPinError',e.message);}
  };
}
async function openAccountModal(){
  $('#accountModal').classList.add('open');
  await renderAccountHome();
}

let gridDataReturnsToAccount=false;
let gridDataReturnsToVictory=false;
let gridDataReturnsToStreetResult=false;
let accountFilteredHistoryPagers={};
let accountHistoryViewRevision=0;
function accountFilteredHistoryPager(variant,fetchPage){
  if(!accountFilteredHistoryPagers[variant])accountFilteredHistoryPagers[variant]=createFilteredHistoryPager(fetchPage);
  return accountFilteredHistoryPagers[variant];
}
function openGridDataShell(title,intro='',returnToAccount=false,returnToVictory=false,returnToStreetResult=false){
  achievementExpanded.clear();
  expandedScores.clear();
  gridDataReturnsToAccount=returnToAccount;
  gridDataReturnsToVictory=returnToVictory;
  gridDataReturnsToStreetResult=returnToStreetResult;
  if(!returnToAccount) $('#accountModal').classList.remove('open');
  $('#victoryModal').classList.remove('open');
  $('#gridDataTitle').textContent=title;
  $('#gridDataIntro').innerHTML=intro;
  const modeTabs=$('#gridDataIntro .achievement-subtabs');
  if(modeTabs&&title.includes('Historique des grilles')&&!$('#accountHistoryStreet')){const button=document.createElement('button');button.id='accountHistoryStreet';button.className='ghost';button.textContent='Street';button.onclick=openMyStreetGridHistory;modeTabs.insertBefore(button,$('#accountHistoryLost')||null);}
  if(modeTabs&&title.includes('Mes grilles partagées')&&!$('#accountSharedStreet')){const button=document.createElement('button');button.id='accountSharedStreet';button.className='ghost';button.textContent='Street';button.onclick=openMySharedStreetGrids;modeTabs.insertBefore(button,$('#accountSharedLost')||null);}
  $('#gridDataContent').innerHTML='<div class="history-empty">Chargement…</div>';
  $('#gridDataBack').textContent='← Retour au compte';
  $('#gridDataBack').style.display='none';
  $('#gridDataModal').classList.add('open');
}
function gridRankingRows(rows){
  if(!rows?.length) return '<div class="history-empty">Aucun score classé pour cette grille.</div>';
  return rows.map(row=>{
    const mine=!!row.is_mine;
    return `<div class="ranking-row grid-ranking-row one-line-ranking${mine?' ranking-mine':''}"><div class="ranking-row-top">
    <span class="ranking-player-cell"><span class="ranking-rank${Number(row.rank)===1?' top1':''}">${rankingMedal(Number(row.rank)-1)}</span><span class="ranking-name">${escapeHtml(row.player_name||'Anonyme')}${row.played_by_creator?' *':''}</span>${row.success?'':'<span class="ranking-fail">Échec</span>'}</span>
    <span class="ranking-query-cell">${row.ray_count||0} 🔦 + ${row.coord_count||0} 📍${row.placement_bonus?' · 🧩':''}</span>
    <span class="ranking-points">${row.cost} pts</span><span class="ranking-time">${formatDuration(row.time_ms)}</span>
  </div></div>`;
  }).join('');
}
function gridRankingIntro(gridId,copyButtonId,playButtonId,returnToVictory=false){
  const decoded=decodeGridId(gridId);
  const gems=decoded?.variant==='lost'?'💎 Gemme perdue':(decoded?.variant==='space'?`🪐 Orapa Space · ${spaceFlagsEmojiLine(decoded)}`:(decoded?.variant==='earthSky'?`🌍☁️ Terre et Ciel · ${earthSkyFlagsEmojiLine(decoded)}`:(decoded?.variant==='street'?`🏠 ${streetHistoryOption(decoded)}`:(decoded?gemFlagsEmojiLine(decoded.includeGray,decoded.includeOnyx,decoded.includeSapphire):''))));
  return `<div class="grid-ranking-idline"><p>Grille <b>${escapeHtml(publicGridId(gridId))}</b></p><span class="ranking-gems">${gems}</span></div><div class="controls ranked-grid-actions"><button id="${copyButtonId}" class="ghost">📋 Copier ID</button>${returnToVictory?'<button id="gridResultBack" class="ghost">← Retour au résultat</button>':''}<button id="${playButtonId}" class="primary ranked-grid-play">▶ Jouer cette grille</button></div>`;
}
async function playGridFromRanking(gridId,button){
  const originalText=button.textContent;
  button.disabled=true;button.textContent='Vérification…';
  try{
    const decoded=await resolveGridReference(String(gridId||'').trim().toUpperCase());
    if(!decoded||!decodedGridLayoutIsValid(decoded)){openInvalidGridIdModal();return;}
    ['nestedGridRankingModal','gridDataModal','rankingsModal','accountModal','victoryModal','streetResultModal','sharedGridPreviewModal'].forEach(id=>$(`#${id}`)?.classList.remove('open'));
    document.body.classList.remove('solo-menu-open');
    await (decoded.variant==='street'?window.OrapaStreetPrototype.openSolo(decoded.id):(decoded.variant==='lost'?startLostGame(decoded.id):(decoded.variant==='space'?startSpaceSoloGame(decoded.id):(decoded.variant==='earthSky'?startEarthSkySoloGame(decoded.id):startSoloGame(decoded.id)))));
  }catch(error){showErrorToast(`Impossible de lancer cette grille : ${error.message}`);}
  finally{button.disabled=false;button.textContent=originalText;}
}
async function openGridRanking(gridId,returnToAccount=false,returnToVictory=false,returnToStreetResult=false){
  if(!gridId) return;
  const variant=decodeGridId(gridId)?.variant;
  await ensureGridAlias(gridId,variant||'classic');
  const lost=variant==='lost',space=variant==='space',earthSky=variant==='earthSky',street=variant==='street';
  const rankingRpc=street?'orapa_street_grid_ranking':(earthSky?'orapa_earth_sky_grid_ranking':(space?'orapa_space_grid_ranking':(lost?'orapa_lost_grid_ranking':'orapa_get_grid_scores')));
  const rankingArgs={p_grid_id:gridId,p_session_token:currentPlayerAccount?.session_token||''};
  if(returnToAccount&&$('#gridDataModal').classList.contains('open')){
    $('#nestedGridRankingIntro').innerHTML=gridRankingIntro(gridId,'copyNestedRankedGridId','playNestedRankedGrid');
    $('#nestedGridRankingContent').innerHTML='<div class="history-empty">Chargement…</div>';
    $('#nestedGridRankingModal').classList.add('open');
    $('#copyNestedRankedGridId').onclick=()=>{const id=publicGridId(gridId);navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));};
    $('#playNestedRankedGrid').onclick=event=>playGridFromRanking(gridId,event.currentTarget);
    try{
      const rows=await supabaseRpc(rankingRpc,rankingArgs);
      if(!$('#nestedGridRankingModal').classList.contains('open'))return;
      const wins=(rows||[]).filter(row=>row.success).length;
      $('#nestedGridRankingContent').innerHTML=`<div class="global-ranking-summary"><b>${rows?.length||0}</b> participant${rows?.length===1?'':'s'} · <b>${wins}</b> réussite${wins===1?'':'s'}</div>${gridRankingRows(rows)}${rows?.some(row=>row.played_by_creator)?'<p class="stats-note">* Cette personne a créé la grille et l’a jouée après la période de protection.</p>':''}`;
    }catch(e){
      $('#nestedGridRankingContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`;
    }
    return;
  }
  const returnsToResult=returnToVictory||returnToStreetResult;
  openGridDataShell('🏆 Classement de la grille',gridRankingIntro(gridId,'copyRankedGridId','playRankedGrid',returnsToResult),returnToAccount,returnToVictory,returnToStreetResult);
  $('#copyRankedGridId').onclick=()=>{const id=publicGridId(gridId);navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));};
  $('#playRankedGrid').onclick=event=>playGridFromRanking(gridId,event.currentTarget);
  if(returnsToResult) $('#gridResultBack').onclick=()=>closeGridDataModal(true);
  try{
    const rows=await supabaseRpc(rankingRpc,rankingArgs);
    const wins=(rows||[]).filter(row=>row.success).length;
    $('#gridDataContent').innerHTML=`<div class="global-ranking-summary"><b>${rows?.length||0}</b> participant${rows?.length===1?'':'s'} · <b>${wins}</b> réussite${wins===1?'':'s'}</div>${gridRankingRows(rows)}${rows?.some(row=>row.played_by_creator)?'<p class="stats-note">* Cette personne a créé la grille et l’a jouée après la période de protection.</p>':''}`;
  }catch(e){ $('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`; }
}
function myludoHistoryEntryAttribute(row,gameVariant='classic',extra={}){
  const entry={
    name:currentPlayerAccount?.display_name||'Anonyme',
    gameVariant,
    gridId:row.grid_id||null,
    isDaily:false,
    dailyDate:null,
    success:!!row.success,
    placementBonus:!!row.placement_bonus,
    cost:Number(row.cost||0),
    rayCount:Number(row.ray_count||0),
    coordCount:Number(row.coord_count||0),
    timeMs:Number(row.time_ms||0),
    date:new Date(row.played_at).getTime(),
    ...extra
  };
  return ` data-orapa-myludo-entry="${escapeHtml(encodeURIComponent(JSON.stringify(entry)))}"`;
}
async function openMyGridHistory(){
  if(!currentPlayerAccount) return;
  const viewRevision=++accountHistoryViewRevision;
  if(!$('#gridDataModal').classList.contains('open'))accountFilteredHistoryPagers={};
  const optionFilters=newHistoryOptionFilters('classic');
  openGridDataShell('🕘 Historique des grilles',`<div class="achievement-subtabs"><button id="accountHistoryClassic" class="ghost active">Mine</button><button id="accountHistorySpace" class="ghost">Space</button><button id="accountHistoryStreet" class="ghost">Street</button><button id="accountHistoryLost" class="ghost">Gemme perdue</button><button id="accountHistoryEarthSky" class="ghost">Terre et Ciel</button></div><div class="shared-grid-toolbar">${historyOptionFilterHtml('accountHistoryOptionFilters','classic')}<select id="accountHistorySortSelect" class="ranking-select"><option value="date">Date</option><option value="points">Points</option><option value="time">Temps</option></select><button id="accountHistorySortReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>`,true);
  const historyState=accountFilteredHistoryPager('classic',(filters,offset,limit)=>supabaseRpc('orapa_my_grid_history_filtered',{p_session_token:currentPlayerAccount.session_token,p_limit:limit,p_offset:offset,...historyFilterRpcArgs(filters)}));
  historyState.reverse=false;
  let renderRevision=0;
  try{
    const renderHistory=async(addPage=false)=>{
      const revision=++renderRevision;
      const pageResult=await historyState.result(optionFilters,addPage);
      if(revision!==renderRevision||viewRevision!==accountHistoryViewRevision)return;
      const sortMode=$('#accountHistorySortSelect')?.value||'date';
      const activeRows=pageResult.rows.slice().sort((a,b)=>{let value=sortMode==='points'?Number(a.cost)-Number(b.cost):sortMode==='time'?Number(a.time_ms)-Number(b.time_ms):new Date(b.played_at)-new Date(a.played_at);if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));return historyState.reverse?-value:value;});
      const rowsHtml=activeRows.map((row,i)=>{
        const key=`history:${row.grid_id}`,expanded=expandedScores.has(key),decoded=decodeGridId(row.grid_id);
        const gems=decoded?gemFlagsEmojiLine(decoded.includeGray,decoded.includeOnyx,decoded.includeSapphire):'';
        const date=new Date(row.played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'});
        return `<div class="ranking-row account-history-row account-ranked-history${expanded?' expanded':''}" data-grid-index="${i}"><div class="ranking-row-top"><span class="account-result-position"><span class="solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><b>#${row.rank}</b></span><span class="ranking-gems">${gems}</span><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${date}</span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${row.ray_count} 🔦 + ${row.coord_count} 📍 · ${row.cost} pts · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions"${myludoHistoryEntryAttribute(row,'classic')}><button class="history-summary ghost" data-grid-index="${i}">📋 Résumé</button><button class="history-copy-id ghost" data-grid-index="${i}">📋 ID</button><button class="grid-history-ranking primary" data-grid-index="${i}">🏆 Grille</button></div>`:''}</div>`;
      }).join('');
      const empty=!activeRows.length?'<div class="history-empty">Aucune grille de cette configuration.</div>':'';
      const more=pageResult.hasMore?'<button id="historyLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'';
      $('#gridDataContent').innerHTML=rowsHtml+empty+more;
      $('#gridDataContent').querySelectorAll('.account-history-row').forEach(el=>el.onclick=ev=>{if(ev.target.closest('button'))return;const row=activeRows[Number(el.dataset.gridIndex)],key=`history:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);renderHistory();});
      $('#gridDataContent').querySelectorAll('.grid-history-ranking').forEach(btn=>btn.onclick=()=>openGridRanking(activeRows[Number(btn.dataset.gridIndex)].grid_id,true));
      $('#gridDataContent').querySelectorAll('.history-copy-id').forEach(btn=>btn.onclick=()=>{const id=publicGridId(activeRows[Number(btn.dataset.gridIndex)].grid_id);navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));});
      $('#gridDataContent').querySelectorAll('.history-summary').forEach(btn=>btn.onclick=()=>{const row=activeRows[Number(btn.dataset.gridIndex)];navigator.clipboard?.writeText(formatShareText({name:currentPlayerAccount.display_name,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,gridId:row.grid_id,date:new Date(row.played_at).getTime(),success:row.success})).then(()=>showToast('Résumé copié !'));});
      const loadMore=$('#historyLoadMore');
      if(loadMore) loadMore.onclick=async()=>{loadMore.disabled=true;loadMore.textContent='Chargement…';try{await renderHistory(true);}catch(e){showErrorToast(`Chargement impossible : ${e.message}`);loadMore.disabled=false;loadMore.textContent='Afficher les résultats suivants';}};
    };
    bindHistoryOptionFilters('accountHistoryOptionFilters',optionFilters,renderHistory);
    $('#accountHistorySortSelect').addEventListener('change',()=>renderHistory());
    $('#accountHistorySortReverse').addEventListener('click',()=>{historyState.reverse=!historyState.reverse;$('#accountHistorySortReverse').textContent=historyState.reverse?'↑':'↓';renderHistory();});
    $('#accountHistoryClassic').addEventListener('click',openMyGridHistory);
    $('#accountHistoryStreet').addEventListener('click',openMyStreetGridHistory);
    $('#accountHistoryLost').addEventListener('click',openMyLostGridHistory);
    $('#accountHistorySpace').addEventListener('click',openMySpaceGridHistory);
    $('#accountHistoryEarthSky').addEventListener('click',openMyEarthSkyGridHistory);
    renderHistory();
  }catch(e){ $('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`; }
}
async function openMyLostGridHistory(){
  if(!currentPlayerAccount)return;
  const viewRevision=++accountHistoryViewRevision;
  if(!$('#gridDataModal').classList.contains('open'))accountFilteredHistoryPagers={};
  openGridDataShell('🕘 Historique des grilles',`<div class="achievement-subtabs"><button id="accountHistoryClassic" class="ghost">Mine</button><button id="accountHistorySpace" class="ghost">Space</button><button id="accountHistoryStreet" class="ghost">Street</button><button id="accountHistoryLost" class="ghost active">Gemme perdue</button><button id="accountHistoryEarthSky" class="ghost">Terre et Ciel</button></div><div class="shared-grid-toolbar"><select id="accountHistoryLostFilter" class="ranking-select"><option value="ALL">Toutes les parties</option><option value="WIN">Réussites</option><option value="FAIL">Échecs</option></select><select id="accountHistoryLostSort" class="ranking-select"><option value="date">Date</option><option value="points">Points</option><option value="time">Temps</option></select><button id="accountHistoryLostReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>`,true);
  const list=accountFilteredHistoryPager('lost',(filters,offset,limit)=>supabaseRpc('orapa_my_lost_grid_history_filtered',{p_session_token:currentPlayerAccount.session_token,p_limit:limit,p_offset:offset,p_result:filters.result||0}));
  list.reverse=false;let renderRevision=0;
  const render=async(addPage=false)=>{
    const revision=++renderRevision,filter=$('#accountHistoryLostFilter')?.value||'ALL',filters={result:filter==='WIN'?1:filter==='FAIL'?-1:0};
    const pageResult=await list.result(filters,addPage);
    if(revision!==renderRevision||viewRevision!==accountHistoryViewRevision)return;
    const sort=$('#accountHistoryLostSort')?.value||'date';const rows=pageResult.rows.slice().sort((a,b)=>{let value=sort==='points'?Number(a.cost)-Number(b.cost):sort==='time'?Number(a.time_ms)-Number(b.time_ms):new Date(b.played_at)-new Date(a.played_at);if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));return list.reverse?-value:value;});
    $('#gridDataContent').innerHTML=rows.map((row,index)=>{const key=`lost-history:${row.grid_id}`,expanded=expandedScores.has(key),date=new Date(row.played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),moves=`<span class="lost-history-moves-inner"><span>${row.ray_count} 🔦 + ${row.coord_count} 📍 +</span><span>🧩 ${row.placement_bonus?'✅':'❌'}</span></span>`;return `<div class="ranking-row account-history-row account-ranked-history${expanded?' expanded':''}" data-lost-index="${index}"><div class="ranking-row-top"><span class="account-result-position"><span class="solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><b>#${row.rank}</b></span><span class="ranking-query-cell lost-history-moves">${moves}</span><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${date}</span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions three"${myludoHistoryEntryAttribute(row,'lost')}><button class="lost-account-copy ghost" data-index="${index}">📋 Résumé</button><button class="lost-account-id ghost" data-index="${index}">📋 ID</button><button class="lost-account-ranking primary" data-index="${index}">🏆 Grille</button></div>`:''}</div>`;}).join('')+(!rows.length?'<div class="history-empty">Aucune partie correspondant à ce filtre.</div>':'')+(pageResult.hasMore?'<button id="lostAccountLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
    $('#gridDataContent').querySelectorAll('.account-history-row').forEach(element=>element.onclick=event=>{if(event.target.closest('button'))return;const row=rows[Number(element.dataset.lostIndex)],key=`lost-history:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);render();});
    $('#gridDataContent').querySelectorAll('.lost-account-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id,true));
    $('#gridDataContent').querySelectorAll('.lost-account-copy').forEach(button=>button.onclick=()=>{const row=rows[Number(button.dataset.index)];navigator.clipboard?.writeText(formatShareText({gameVariant:'lost',gridId:row.grid_id,name:currentPlayerAccount.display_name,success:row.success,placementBonus:row.placement_bonus,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,date:new Date(row.played_at).getTime()})).then(()=>showToast('Résumé copié !'));});
    $('#gridDataContent').querySelectorAll('.lost-account-id').forEach(button=>button.onclick=()=>{const id=publicGridId(rows[Number(button.dataset.index)].grid_id);navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));});
    if($('#lostAccountLoadMore'))$('#lostAccountLoadMore').onclick=async()=>{const button=$('#lostAccountLoadMore');button.disabled=true;button.textContent='Chargement…';try{await render(true);}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);button.disabled=false;button.textContent='Afficher les résultats suivants';}};
  };
  try{$('#accountHistoryClassic').onclick=openMyGridHistory;$('#accountHistoryStreet').onclick=openMyStreetGridHistory;$('#accountHistoryLost').onclick=openMyLostGridHistory;$('#accountHistorySpace').onclick=openMySpaceGridHistory;$('#accountHistoryEarthSky').onclick=openMyEarthSkyGridHistory;$('#accountHistoryLostFilter').onchange=()=>render();$('#accountHistoryLostSort').onchange=()=>render();$('#accountHistoryLostReverse').onclick=()=>{list.reverse=!list.reverse;$('#accountHistoryLostReverse').textContent=list.reverse?'↑':'↓';render();};await render();}catch(error){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openMySpaceGridHistory(){
  if(!currentPlayerAccount)return;
  const viewRevision=++accountHistoryViewRevision;
  if(!$('#gridDataModal').classList.contains('open'))accountFilteredHistoryPagers={};
  const optionFilters=newHistoryOptionFilters('space');
  openGridDataShell('🕘 Historique des grilles',`<div class="achievement-subtabs"><button id="accountHistoryClassic" class="ghost">Mine</button><button id="accountHistorySpace" class="ghost active">Space</button><button id="accountHistoryStreet" class="ghost">Street</button><button id="accountHistoryLost" class="ghost">Gemme perdue</button><button id="accountHistoryEarthSky" class="ghost">Terre et Ciel</button></div><div class="shared-grid-toolbar">${historyOptionFilterHtml('accountHistorySpaceFilters','space')}<select id="accountHistorySpaceSort" class="ranking-select"><option value="date">Date</option><option value="points">Points</option><option value="time">Temps</option></select><button id="accountHistorySpaceReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>`,true);
  const list=accountFilteredHistoryPager('space',(filters,offset,limit)=>supabaseRpc('orapa_my_space_grid_history_filtered',{p_session_token:currentPlayerAccount.session_token,p_limit:limit,p_offset:offset,...historyFilterRpcArgs(filters)}));
  list.reverse=false;
  let renderRevision=0;
  const render=async(addPage=false)=>{
    const revision=++renderRevision;
    const pageResult=await list.result(optionFilters,addPage);
    if(revision!==renderRevision||viewRevision!==accountHistoryViewRevision)return;
    const sort=$('#accountHistorySpaceSort')?.value||'date';
    const rows=pageResult.rows.slice().sort((a,b)=>{let value=sort==='points'?Number(a.cost)-Number(b.cost):sort==='time'?Number(a.time_ms)-Number(b.time_ms):new Date(b.played_at)-new Date(a.played_at);if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));return list.reverse?-value:value;});
    $('#gridDataContent').innerHTML=rows.map((row,index)=>{const key=`space-account:${row.grid_id}`,expanded=expandedScores.has(key),date=new Date(row.played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),decoded=decodeGridId(row.grid_id),moves=`${row.ray_count} 🔦 + ${row.coord_count} 📍`;return `<div class="ranking-row account-history-row account-ranked-history${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="account-result-position"><span class="solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><b>#${row.rank}</b></span><span class="ranking-gems space-history-options">${spaceFlagsEmojiLine(decoded)}</span><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${date}</span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${moves} · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions three"${myludoHistoryEntryAttribute(row,'space')}><button class="space-account-summary ghost" data-index="${index}">📋 Résumé</button><button class="space-account-id ghost" data-index="${index}">📋 ID</button><button class="space-account-ranking primary" data-index="${index}">🏆 Grille</button></div>`:''}</div>`;}).join('')+(!rows.length?'<div class="history-empty">Aucune partie correspondant à ce filtre.</div>':'')+(pageResult.hasMore?'<button id="spaceAccountMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
    $('#gridDataContent').querySelectorAll('.account-history-row').forEach(node=>node.onclick=e=>{if(e.target.closest('button'))return;const row=rows[Number(node.dataset.index)],key=`space-account:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);render();});
    $('#gridDataContent').querySelectorAll('.space-account-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id,true));
    $('#gridDataContent').querySelectorAll('.space-account-id').forEach(button=>button.onclick=()=>navigator.clipboard?.writeText(publicGridId(rows[Number(button.dataset.index)].grid_id)).then(()=>showToast('Identifiant copié !')));
    $('#gridDataContent').querySelectorAll('.space-account-summary').forEach(button=>button.onclick=()=>{const row=rows[Number(button.dataset.index)];navigator.clipboard?.writeText(formatShareText({gameVariant:'space',gridId:row.grid_id,name:currentPlayerAccount.display_name,success:row.success,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,date:new Date(row.played_at).getTime()})).then(()=>showToast('Résumé copié !'));});
    if($('#spaceAccountMore'))$('#spaceAccountMore').onclick=async()=>{const button=$('#spaceAccountMore');button.disabled=true;button.textContent='Chargement…';try{await render(true);}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);button.disabled=false;button.textContent='Afficher les résultats suivants';}};
  };
  try{$('#accountHistoryClassic').onclick=openMyGridHistory;$('#accountHistoryStreet').onclick=openMyStreetGridHistory;$('#accountHistoryLost').onclick=openMyLostGridHistory;$('#accountHistorySpace').onclick=openMySpaceGridHistory;$('#accountHistoryEarthSky').onclick=openMyEarthSkyGridHistory;bindHistoryOptionFilters('accountHistorySpaceFilters',optionFilters,()=>render());$('#accountHistorySpaceSort').onchange=()=>render();$('#accountHistorySpaceReverse').onclick=()=>{list.reverse=!list.reverse;$('#accountHistorySpaceReverse').textContent=list.reverse?'↑':'↓';render();};await render();}catch(error){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openMyEarthSkyGridHistory(){
  if(!currentPlayerAccount)return;
  const viewRevision=++accountHistoryViewRevision;
  if(!$('#gridDataModal').classList.contains('open'))accountFilteredHistoryPagers={};
  const optionFilters=newHistoryOptionFilters('earthSky');
  openGridDataShell('🕘 Historique des grilles',`<div class="achievement-subtabs"><button id="accountHistoryClassic" class="ghost">Mine</button><button id="accountHistorySpace" class="ghost">Space</button><button id="accountHistoryStreet" class="ghost">Street</button><button id="accountHistoryLost" class="ghost">Gemme perdue</button><button id="accountHistoryEarthSky" class="ghost active">Terre et Ciel</button></div><div class="shared-grid-toolbar">${historyOptionFilterHtml('accountHistoryEarthSkyFilters','earthSky')}<select id="accountHistoryEarthSkySort" class="ranking-select"><option value="date">Date</option><option value="points">Points</option><option value="time">Temps</option></select><button id="accountHistoryEarthSkyReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>`,true);
  const list=accountFilteredHistoryPager('earthSky',(filters,offset,limit)=>supabaseRpc('orapa_my_earth_sky_grid_history_filtered',{p_session_token:currentPlayerAccount.session_token,p_limit:limit,p_offset:offset,...historyFilterRpcArgs(filters)}));
  list.reverse=false;
  let renderRevision=0;
  const bindTabs=()=>{$('#accountHistoryClassic').onclick=openMyGridHistory;$('#accountHistoryStreet').onclick=openMyStreetGridHistory;$('#accountHistoryLost').onclick=openMyLostGridHistory;$('#accountHistorySpace').onclick=openMySpaceGridHistory;$('#accountHistoryEarthSky').onclick=openMyEarthSkyGridHistory;};
  const render=async(addPage=false)=>{
    const revision=++renderRevision;
    const pageResult=await list.result(optionFilters,addPage);
    if(revision!==renderRevision||viewRevision!==accountHistoryViewRevision)return;
    const sort=$('#accountHistoryEarthSkySort')?.value||'date';
    const rows=pageResult.rows.slice().sort((a,b)=>{let value=sort==='points'?Number(a.cost)-Number(b.cost):sort==='time'?Number(a.time_ms)-Number(b.time_ms):new Date(b.played_at)-new Date(a.played_at);if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));return list.reverse?-value:value;});
    $('#gridDataContent').innerHTML=(rows.length?rows.map((row,index)=>{const key=`earth-sky-account:${row.grid_id}`,expanded=expandedScores.has(key),date=new Date(row.played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),decoded=decodeGridId(row.grid_id),moves=`${row.ray_count} 🔦 + ${row.coord_count} 📍`;return `<div class="ranking-row account-history-row account-ranked-history${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="account-result-position"><span class="solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><b>#${row.rank}</b></span><span class="ranking-gems earth-sky-history-options">${earthSkyFlagsEmojiLine(decoded)}</span><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${date}</span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${moves} · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions three"${myludoHistoryEntryAttribute(row,'earthSky')}><button class="earth-sky-account-summary ghost" data-index="${index}">📋 Résumé</button><button class="earth-sky-account-id ghost" data-index="${index}">📋 ID</button><button class="earth-sky-account-ranking primary" data-index="${index}">🏆 Grille</button></div>`:''}</div>`;}).join(''):'<div class="history-empty">Aucune partie correspondant à ce filtre.</div>')+(pageResult.hasMore?'<button id="earthSkyAccountMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
    $('#gridDataContent').querySelectorAll('.account-history-row').forEach(node=>node.onclick=e=>{if(e.target.closest('button'))return;const row=rows[Number(node.dataset.index)],key=`earth-sky-account:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);render();});
    $('#gridDataContent').querySelectorAll('.earth-sky-account-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id,true));
    $('#gridDataContent').querySelectorAll('.earth-sky-account-id').forEach(button=>button.onclick=()=>navigator.clipboard?.writeText(publicGridId(rows[Number(button.dataset.index)].grid_id)).then(()=>showToast('Identifiant copié !')));
    $('#gridDataContent').querySelectorAll('.earth-sky-account-summary').forEach(button=>button.onclick=()=>{const row=rows[Number(button.dataset.index)];navigator.clipboard?.writeText(formatShareText({gameVariant:'earthSky',gridId:row.grid_id,name:currentPlayerAccount.display_name,success:row.success,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,date:new Date(row.played_at).getTime()})).then(()=>showToast('Résumé copié !'));});
    if($('#earthSkyAccountMore'))$('#earthSkyAccountMore').onclick=async()=>{const button=$('#earthSkyAccountMore');button.disabled=true;button.textContent='Chargement…';try{await render(true);}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);button.disabled=false;button.textContent='Afficher les résultats suivants';}};
  };
  try{bindTabs();bindHistoryOptionFilters('accountHistoryEarthSkyFilters',optionFilters,()=>render());$('#accountHistoryEarthSkySort').onchange=()=>render();$('#accountHistoryEarthSkyReverse').onclick=()=>{list.reverse=!list.reverse;$('#accountHistoryEarthSkyReverse').textContent=list.reverse?'↑':'↓';render();};await render();}catch(error){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openMyStreetGridHistory(){
  if(!currentPlayerAccount)return;
  const viewRevision=++accountHistoryViewRevision;
  openGridDataShell('🕘 Historique des grilles',`<div class="achievement-subtabs"><button id="accountHistoryClassic" class="ghost">Mine</button><button id="accountHistorySpace" class="ghost">Space</button><button id="accountHistoryStreet" class="ghost active">Street</button><button id="accountHistoryLost" class="ghost">Gemme perdue</button><button id="accountHistoryEarthSky" class="ghost">Terre et Ciel</button></div><div class="shared-grid-toolbar"><select id="accountHistoryStreetSort" class="ranking-select"><option value="date">Date</option><option value="points">Points</option><option value="time">Temps</option></select><button id="accountHistoryStreetReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>`,true);
  const list={rows:[],hasMore:true,loading:false,reverse:false};
  const streetFilter=document.createElement('select');streetFilter.className='ranking-select';streetFilter.setAttribute('aria-label','Type de partie');streetFilter.innerHTML=streetHistoryFilterOptions();$('#accountHistoryStreetSort').before(streetFilter);
  const loadPage=async()=>{
    if(list.loading||!list.hasMore)return;
    list.loading=true;
    try{
      const page=await supabaseRpc('orapa_my_street_grid_history',{p_session_token:currentPlayerAccount.session_token,p_limit:11,p_offset:list.rows.length});
      const rows=Array.isArray(page)?page:[];
      list.rows.push(...rows.slice(0,10));list.hasMore=rows.length>10;
    }finally{list.loading=false;}
  };
  const render=()=>{
    if(viewRevision!==accountHistoryViewRevision)return;
    const sort=$('#accountHistoryStreetSort')?.value||'date';
    const rows=list.rows.filter(row=>streetFilter.value==='all'||streetHistoryFilterKey(row.grid_id)===streetFilter.value).sort((a,b)=>{
      let value=sort==='points'?Number(a.cost)-Number(b.cost):sort==='time'?Number(a.time_ms)-Number(b.time_ms):new Date(b.played_at)-new Date(a.played_at);
      if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));
      return list.reverse?-value:value;
    });
    $('#gridDataContent').innerHTML=(rows.length?rows.map((row,index)=>{
      const key=`street-account:${row.grid_id}`,expanded=expandedScores.has(key),date=new Date(row.played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),moves=`${row.ray_count} 🔦 + ${row.coord_count} 📍`,configuration=streetHistoryOption(decodeGridId(row.grid_id));
      return `<div class="ranking-row account-history-row account-ranked-history${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="account-result-position"><span class="solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><b>#${row.rank}</b></span><span class="ranking-query-cell street-history-option">${escapeHtml(configuration)}</span><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${date}</span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${moves} · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions three"${myludoHistoryEntryAttribute(row,'street')}><button class="street-account-summary ghost" data-index="${index}">📋 Résumé</button><button class="street-account-id ghost" data-index="${index}">📋 ID</button><button class="street-account-ranking primary" data-index="${index}">🏆 Grille</button></div>`:''}</div>`;
    }).join(''):'<div class="history-empty">Aucune partie correspondant à ce filtre.</div>')+(list.hasMore?'<button id="streetAccountMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
    $('#gridDataContent').querySelectorAll('.account-history-row').forEach(node=>node.onclick=event=>{if(event.target.closest('button'))return;const row=rows[Number(node.dataset.index)],key=`street-account:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);render();});
    $('#gridDataContent').querySelectorAll('.street-account-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id,true));
    $('#gridDataContent').querySelectorAll('.street-account-id').forEach(button=>button.onclick=()=>{const id=publicGridId(rows[Number(button.dataset.index)].grid_id);navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));});
    $('#gridDataContent').querySelectorAll('.street-account-summary').forEach(button=>button.onclick=()=>{const row=rows[Number(button.dataset.index)];navigator.clipboard?.writeText(formatShareText({gameVariant:'street',gridId:row.grid_id,name:currentPlayerAccount.display_name,success:row.success,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,date:new Date(row.played_at).getTime()})).then(()=>showToast('Résumé copié !'));});
    if($('#streetAccountMore'))$('#streetAccountMore').onclick=async()=>{const button=$('#streetAccountMore');button.disabled=true;button.textContent='Chargement…';try{await loadPage();render();}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);button.disabled=false;button.textContent='Afficher les résultats suivants';}};
  };
  $('#accountHistoryClassic').onclick=openMyGridHistory;
  $('#accountHistoryStreet').onclick=openMyStreetGridHistory;
  $('#accountHistoryLost').onclick=openMyLostGridHistory;
  $('#accountHistorySpace').onclick=openMySpaceGridHistory;
  $('#accountHistoryEarthSky').onclick=openMyEarthSkyGridHistory;
  $('#accountHistoryStreet').onclick=openMyStreetGridHistory;
  $('#accountHistoryStreetSort').onchange=render;
  streetFilter.onchange=async()=>{streetFilter.disabled=true;try{if(streetFilter.value!=='all')while(list.hasMore)await loadPage();render();}catch(error){showErrorToast('Chargement impossible : '+error.message);}finally{streetFilter.disabled=false;}};
  $('#accountHistoryStreetReverse').onclick=()=>{list.reverse=!list.reverse;$('#accountHistoryStreetReverse').textContent=list.reverse?'↑':'↓';render();};
  try{await loadPage();render();}catch(error){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
const streetDailyPieceTypesCache=new Map();
async function loadStreetDailyPieceTypes(dates){
  const missing=[...new Set(dates)].filter(date=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&date>=DAILY_STREET_FIRST_DATE&&date<=parisDateKey()&&!streetDailyPieceTypesCache.has(date));
  if(!missing.length)return;
  try{
    const rows=await supabaseRpc('orapa_daily_street_piece_types',{p_dates:missing});
    if(Array.isArray(rows))rows.forEach(row=>{const date=String(row.daily_date).slice(0,10);if(missing.includes(date)&&Array.isArray(row.piece_types)&&row.piece_types.length)streetDailyPieceTypesCache.set(date,row.piece_types);});
  }catch(error){console.warn('Compositions Street indisponibles, utilisation du générateur local.',error);}
  // Les dates sans résultat n'ont pas encore de composition enregistrée.
  for(const date of missing){
    if(streetDailyPieceTypesCache.has(date))continue;
    await new Promise(resolve=>setTimeout(resolve,0));
    const types=window.OrapaStreetPrototype?.dailyPieceTypesForDate(date);
    if(types?.length)streetDailyPieceTypesCache.set(date,types);
  }
}
function streetDailyPiecesHtml(date,size=18){
  return window.OrapaStreetPrototype?.dailyPieceTypesHtml(streetDailyPieceTypesCache.get(date)||[],size)||'';
}
async function openMyDailyHistory(kind='classic'){
  if(!currentPlayerAccount)return;
  kind=kind==='street'?'street':kind==='remix'?'remix':'classic';
  openGridDataShell('📅 Historique des défis',`<div class="daily-kind-tabs"><button id="accountDailyClassic" class="ghost${kind==='classic'?' active':''}">Classique</button><button id="accountDailyRemix" class="ghost${kind==='remix'?' active':''}">Remix</button><button id="accountDailyStreet" class="ghost${kind==='street'?' active':''}">Street</button></div><p>Défis du jour ${kind==='street'?'Street':kind==='remix'?'remix':'classiques'} joués avec ce compte, chargés par 10.</p>`,true);
  $('#accountDailyClassic').onclick=()=>openMyDailyHistory('classic');$('#accountDailyRemix').onclick=()=>openMyDailyHistory('remix');$('#accountDailyStreet').onclick=()=>openMyDailyHistory('street');
  const activeTab=$(`#accountDaily${kind==='street'?'Street':kind==='remix'?'Remix':'Classic'}`);
  const dailyState={rows:[],hasMore:true};
  const loadPage=async()=>{const page=await supabaseRpc(kind==='street'?'orapa_my_daily_street_history':kind==='remix'?'orapa_my_daily_remix_history':'orapa_my_daily_history',{p_session_token:currentPlayerAccount.session_token,p_limit:11,p_offset:dailyState.rows.length});const pageRows=Array.isArray(page)?page:[];const visible=pageRows.slice(0,10);if(kind==='street')await loadStreetDailyPieceTypes(visible.map(row=>String(row.daily_date).slice(0,10)));dailyState.rows.push(...visible);dailyState.hasMore=pageRows.length>10;};
  try{
    await loadPage();if(!activeTab.isConnected)return;
    const renderDaily=()=>{
      const rows=dailyState.rows;
      const rowsHtml=rows.map((row,i)=>{
        const key=`daily-${kind}-history:${row.id}`,expanded=expandedScores.has(key),dateKey=String(row.daily_date).slice(0,10);
        const layout=kind==='street'?null:kind==='remix'?generateDailyLabLayout(dailyRemixReference(dateKey)):generateDailyLayout(dateKey);
        const pieces=kind==='street'?streetDailyPiecesHtml(dateKey,16):kind==='remix'?remixPieceTypesHtml(Array.isArray(row.piece_types)&&row.piece_types.length?row.piece_types:(layout?.types||[]),16):(layout?gemFlagsEmojiLine(layout.flags.gray,layout.flags.onyx,layout.flags.sapphire):'');
        const outcome=row.abandoned?'Tentative abandonnée · ':'';
        const extra=kind==='street'?{isDaily:true,dailyDate:dateKey,dailyKind:'street'}:kind==='remix'?{isDaily:true,dailyDate:dateKey,dailyKind:'remix',includeGray:!!layout?.types?.includes('gray'),includeOnyx:!!layout?.types?.includes('onyx'),includeSapphire:!!layout?.types?.includes('sapphire'),includeBlackHole:!!layout?.types?.includes('spaceBlackHole'),includeWormhole:!!layout?.types?.includes('spaceWormhole')}:{isDaily:true,dailyDate:dateKey,dailyKind:'classic',includeGray:!!layout?.flags?.gray,includeOnyx:!!layout?.flags?.onyx,includeSapphire:!!layout?.flags?.sapphire};
        const myludoAttribute=row.abandoned?'':myludoHistoryEntryAttribute(row,kind==='street'?'street':kind==='remix'?'dailyLab':'classic',extra);
        return `<div class="ranking-row account-daily-row${kind==='street'?' street-daily-row':''}${kind!=='classic'?' has-daily-piece-list':''}${expanded?' expanded':''}" data-daily-index="${i}"><div class="ranking-row-top"><span class="account-result-position"><span class="solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><b>#${row.rank}</b></span><span class="ranking-date">${shortFrenchDate(dateKey)}</span><span class="ranking-gems">${pieces}</span><span class="ranking-points">${row.cost} pts</span></div>${expanded?`<div class="ranking-row-detail">${outcome}${row.ray_count} 🔦 + ${row.coord_count} 📍 · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions daily-history-actions"${myludoAttribute}><button class="daily-history-summary ghost" data-daily-index="${i}">📋 Résumé</button></div>`:''}</div>`;
      }).join('');
      $('#gridDataContent').innerHTML=(rowsHtml||`<div class="history-empty">Aucun défi du jour ${kind==='street'?'Street':kind==='remix'?'remix':'classique'} joué avec ce compte.</div>`)+(dailyState.hasMore?'<button id="dailyHistoryLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
      $('#gridDataContent').querySelectorAll('.account-daily-row').forEach(el=>el.onclick=ev=>{if(ev.target.closest('button'))return;const row=rows[Number(el.dataset.dailyIndex)],key=`daily-${kind}-history:${row.id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);renderDaily();});
      $('#gridDataContent').querySelectorAll('.daily-history-summary').forEach(btn=>btn.onclick=()=>{const row=rows[Number(btn.dataset.dailyIndex)];navigator.clipboard?.writeText(formatShareText({name:currentPlayerAccount.display_name,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,dailyDate:String(row.daily_date).slice(0,10),dailyKind:kind,isDaily:true,date:new Date(row.played_at).getTime(),success:row.success})).then(()=>showToast('Résumé copié !'));});
      const more=$('#dailyHistoryLoadMore');if(more)more.onclick=async()=>{more.disabled=true;more.textContent='Chargement…';try{await loadPage();if(activeTab.isConnected)renderDaily();}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);more.disabled=false;more.textContent='Afficher les résultats suivants';}};
    };renderDaily();
  }catch(error){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
let blockedCreatorGridId=null;
function readOnlyGridSvg(decoded){
  const polygons=decoded.pieces.map(piece=>{
    const def=CONFIG.PIECES[piece.type];
    if(def.isBlackHole||def.isWormhole)return `<circle cx="${piece.center.x}" cy="${piece.center.y}" r=".46" fill="#050407" stroke="${def.isWormhole?'#8d6ec4':'#655b72'}" stroke-width="${def.isWormhole?'.1':'.06'}"/>${def.isWormhole?`<circle cx="${piece.center.x}" cy="${piece.center.y}" r=".25" fill="none" stroke="#75b6db" stroke-width=".055"/>`:''}`;
    if(def.isRing){
      return spaceRingVisualParts().map(part=>part.map(vertex=>transformVertex(vertex,piece.flipped,piece.rotation,piece.center))).map(part=>`<polygon points="${polyPointsAttr(part)}" fill="#f5f1e8" stroke="#f5f1e8" stroke-width=".01"/>`).join('');
    }
    const fill=def.isDiamond?'rgba(207,216,220,.62)':def.hex;
    return `<polygon points="${polyPointsAttr(pieceVertices(piece))}" fill="${fill}" stroke="rgba(0,0,0,.42)" stroke-width=".045"/>`;
  }).join('');
  const rows=decoded.variant==='earthSky'?EARTH_SKY_ROWS:ROWS;
  const junction=decoded.variant==='earthSky'?`<line x1="0" y1="${ROWS}" x2="${COLS}" y2="${ROWS}" stroke="#d8b86b" stroke-width=".09" stroke-dasharray=".24 .18"/>`:'';
  return `<svg viewBox="-.16 -.16 ${COLS+.32} ${rows+.32}" role="img" aria-label="Disposition complète de la grille"><defs><pattern id="readonlyGridPattern" width="1" height="1" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#7d8795"/><path d="M 1 0 L 0 0 0 1" fill="none" stroke="#606b79" stroke-width=".035"/></pattern></defs><rect x="0" y="0" width="${COLS}" height="${rows}" rx=".08" fill="url(#readonlyGridPattern)"/>${junction}${polygons}</svg>`;
}
async function openSharedGridPreview(gridId){
  const decoded=decodeGridId(gridId);
  if(!decoded){showErrorToast('Identifiant de grille invalide.');return;}
  await ensureGridAlias(decoded.id,decoded.variant||'classic');
  if(decoded.variant==='street'){
    const displayedId=publicGridId(decoded.id),svg=window.OrapaStreetPrototype?.sharedPreviewSvg?.(decoded.id);
    if(!svg){showErrorToast('Aperçu Street indisponible.');return;}
    $('#sharedGridPreviewContent').innerHTML=`<div class="readonly-grid-meta"><b>${escapeHtml(displayedId)}</b><span>🏠 ${escapeHtml(streetShareLabel(decoded))}</span></div><div class="readonly-grid-board street-readonly-grid-board">${svg}</div><p class="readonly-grid-note">Aucune action n’est possible dans cet aperçu.</p><div class="controls readonly-grid-actions"><button class="ghost" id="sharedPreviewCopyId">📋 Copier l’ID</button><button class="primary" id="sharedPreviewRanking">🏆 Classement</button></div>`;
    $('#sharedPreviewCopyId').onclick=()=>navigator.clipboard?.writeText(displayedId).then(()=>showToast('Identifiant copié : '+displayedId));
    $('#sharedPreviewRanking').onclick=()=>{const fromList=$('#gridDataModal').classList.contains('open');if(!fromList)closeSharedGridPreview();openGridRanking(decoded.id,fromList);};
    $('#sharedGridPreviewModal').classList.add('open');
    return;
  }
  const gems=decoded.variant==='lost'?'💎 Gemme perdue':(decoded.variant==='space'?`🪐 Orapa Space · ${spaceFlagsEmojiLine(decoded)}`:(decoded.variant==='earthSky'?`🌍☁️ Terre et Ciel · ${earthSkyFlagsEmojiLine(decoded)}`:gemFlagsEmojiLine(decoded.includeGray,decoded.includeOnyx,decoded.includeSapphire)));
  const displayedId=publicGridId(decoded.id);
  $('#sharedGridPreviewContent').innerHTML=`<div class="readonly-grid-meta"><b>${escapeHtml(displayedId)}</b><span>${gems}</span></div><div class="readonly-grid-board">${readOnlyGridSvg(decoded)}</div><p class="readonly-grid-note">Aucune action n’est possible dans cet aperçu.</p><div class="controls readonly-grid-actions"><button class="ghost" id="sharedPreviewCopyId">📋 Copier l’ID</button><button class="primary" id="sharedPreviewRanking">🏆 Classement</button></div>`;
  $('#sharedPreviewCopyId').onclick=()=>navigator.clipboard?.writeText(displayedId).then(()=>showToast('Identifiant copié : '+displayedId));
  $('#sharedPreviewRanking').onclick=()=>{const fromList=$('#gridDataModal').classList.contains('open');if(!fromList)closeSharedGridPreview();openGridRanking(decoded.id,fromList);};
  $('#sharedGridPreviewModal').classList.add('open');
}
function closeSharedGridPreview(){$('#sharedGridPreviewModal').classList.remove('open');}
function openCreatorGridBlockedModal(gridId){blockedCreatorGridId=gridId;$('#creatorGridBlockedModal').classList.add('open');}
function closeCreatorGridBlockedModal(){$('#creatorGridBlockedModal').classList.remove('open');}
document.querySelector('#closeSharedGridPreview').addEventListener('click',closeSharedGridPreview);
document.querySelector('#sharedGridPreviewModal').addEventListener('click',e=>{if(e.target.id==='sharedGridPreviewModal')closeSharedGridPreview();});
document.querySelector('#closeCreatorGridBlocked').addEventListener('click',closeCreatorGridBlockedModal);
document.querySelector('#dismissCreatorGridBlocked').addEventListener('click',closeCreatorGridBlockedModal);
document.querySelector('#creatorGridBlockedModal').addEventListener('click',e=>{if(e.target.id==='creatorGridBlockedModal')closeCreatorGridBlockedModal();});
document.querySelector('#viewBlockedCreatorGrid').addEventListener('click',()=>{const id=blockedCreatorGridId;closeCreatorGridBlockedModal();closeSoloChoiceModal();if(id)openSharedGridPreview(id);});
function openAlreadyPlayedGridModal(){$('#alreadyPlayedGridModal').classList.add('open');}
function closeAlreadyPlayedGridModal(){$('#alreadyPlayedGridModal').classList.remove('open');}
document.querySelector('#closeAlreadyPlayedGrid').addEventListener('click',closeAlreadyPlayedGridModal);
document.querySelector('#dismissAlreadyPlayedGrid').addEventListener('click',closeAlreadyPlayedGridModal);
document.querySelector('#alreadyPlayedGridModal').addEventListener('click',event=>{if(event.target.id==='alreadyPlayedGridModal')closeAlreadyPlayedGridModal();});
function openIncorrectSolutionModal(){document.querySelector('#incorrectSolutionModal').classList.add('open');}
function closeIncorrectSolutionModal(){document.querySelector('#incorrectSolutionModal').classList.remove('open');}
document.querySelector('#closeIncorrectSolution').addEventListener('click',closeIncorrectSolutionModal);
document.querySelector('#dismissIncorrectSolution').addEventListener('click',closeIncorrectSolutionModal);
document.querySelector('#incorrectSolutionModal').addEventListener('click',event=>{if(event.target.id==='incorrectSolutionModal')closeIncorrectSolutionModal();});

function bindSharedGridModeTabs(){
  $('#accountSharedClassic').onclick=openMySharedGrids;
  $('#accountSharedSpace').onclick=openMySharedSpaceGrids;
  if($('#accountSharedStreet'))$('#accountSharedStreet').onclick=openMySharedStreetGrids;
  $('#accountSharedLost').onclick=openMySharedLostGrids;
  $('#accountSharedEarthSky').onclick=openMySharedEarthSkyGrids;
}

async function openMySharedGrids(){
  if(!currentPlayerAccount) return;
  const configOptions='<option value="ALL">Toutes les configurations</option>'+RANKING_COMBOS.map(([g,o,s])=>{const key=configKey(g,o,s);return `<option value="${key}">${key}</option>`;}).join('');
  openGridDataShell('📤 Mes grilles partagées',`<p>Les grilles dont ce compte est le créateur, chargées par 10. Elles sont consultables mais ne peuvent plus être résolues avec ce compte.</p><div class="achievement-subtabs"><button id="accountSharedClassic" class="ghost active">Mine</button><button id="accountSharedSpace" class="ghost">Space</button><button id="accountSharedLost" class="ghost">Gemme perdue</button><button id="accountSharedEarthSky" class="ghost">Terre et Ciel</button></div><div class="shared-grid-toolbar"><select id="accountSharedConfigSelect" class="ranking-select">${configOptions}</select><select id="accountSharedSortSelect" class="ranking-select"><option value="date">Date</option><option value="players">Nombre de joueurs</option><option value="points">Nombre de points</option></select><button id="accountSharedSortReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>`,true);
  bindSharedGridModeTabs();
  const sharedState={rows:[],hasMore:true,reverse:false};
  const loadPage=async()=>{
    const page=await supabaseRpc('orapa_my_shared_grids',{p_session_token:currentPlayerAccount.session_token,p_limit:11,p_offset:sharedState.rows.length});
    const pageRows=Array.isArray(page)?page:[];
    sharedState.rows.push(...pageRows.slice(0,10));
    sharedState.hasMore=pageRows.length>10;
  };
  try{
    await loadPage();
    if(!sharedState.rows.length){ $('#gridDataContent').innerHTML='<div class="history-empty">Aucune grille partagée avec ce compte.</div>'; return; }
    const renderShared=()=>{
      const selectedConfig=$('#accountSharedConfigSelect')?.value||'ALL';
      const sortMode=$('#accountSharedSortSelect')?.value||'date';
      const rows=sharedState.rows.filter(row=>{
        if(selectedConfig==='ALL')return true;
        const decoded=decodeGridId(row.grid_id);
        return decoded&&configKey(decoded.includeGray,decoded.includeOnyx,decoded.includeSapphire)===selectedConfig;
      }).sort((a,b)=>{
        let value=0;
        if(sortMode==='players')value=Number(b.score_count||0)-Number(a.score_count||0);
        else if(sortMode==='points')value=(a.best_score==null?Number.MAX_SAFE_INTEGER:Number(a.best_score))-(b.best_score==null?Number.MAX_SAFE_INTEGER:Number(b.best_score));
        else value=new Date(b.shared_at||0)-new Date(a.shared_at||0);
        if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));
        return sharedState.reverse?-value:value;
      });
      const rowsHtml=rows.map((row,i)=>{
        const key=`shared:${row.grid_id}`,expanded=expandedScores.has(key),decoded=decodeGridId(row.grid_id);
        const gems=decoded?gemFlagsEmojiLine(decoded.includeGray,decoded.includeOnyx,decoded.includeSapphire):'';
        const sharedDate=row.shared_at?new Date(row.shared_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}):'';
        const rate=Number(row.score_count||0)>0?`${Math.round(100*Number(row.success_count||0)/Number(row.score_count))}%`:'—';
        return `<div class="ranking-row account-shared-row${expanded?' expanded':''}" data-grid-index="${i}"><div class="ranking-row-top"><span class="account-shared-date">${sharedDate||'—'}</span><span class="ranking-gems">${gems}</span><span class="ranking-points">${row.best_score==null?'—':`${row.best_score} pts`}</span><span class="ranking-count">${row.score_count||0} 👥</span><span class="ranking-rate">${rate}</span></div>${expanded?`<div class="account-grid-meta-line"><span class="account-grid-id">ID : ${escapeHtml(publicGridId(row.grid_id))}</span><span>Consultation uniquement</span></div>${row.best_time_ms==null?'':`<div class="ranking-row-detail">Meilleur temps : ${formatDuration(row.best_time_ms)}</div>`}<div class="controls ranking-compact-actions three"><button class="shared-copy ghost" data-grid-index="${i}">📋 ID</button><button class="shared-ranking ghost" data-grid-index="${i}">🏆 Classement</button><button class="shared-preview primary" data-grid-index="${i}">👁️ Voir</button></div>`:''}</div>`;
      }).join('');
      const empty=!rows.length?'<div class="history-empty">Aucune grille de cette configuration dans les pages chargées.</div>':'';
      const more=sharedState.hasMore?'<button id="sharedLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'';
      $('#gridDataContent').innerHTML=rowsHtml+empty+more;
      $('#gridDataContent').querySelectorAll('.account-shared-row').forEach(el=>el.onclick=ev=>{if(ev.target.closest('button'))return;const row=rows[Number(el.dataset.gridIndex)],key=`shared:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);renderShared();});
       $('#gridDataContent').querySelectorAll('.shared-copy').forEach(btn=>btn.onclick=()=>{const row=rows[Number(btn.dataset.gridIndex)];navigator.clipboard?.writeText(gridChallengeText(row.grid_id)).then(()=>showToast('Défi copié !'));});
      $('#gridDataContent').querySelectorAll('.shared-ranking').forEach(btn=>btn.onclick=()=>openGridRanking(rows[Number(btn.dataset.gridIndex)].grid_id,true));
      $('#gridDataContent').querySelectorAll('.shared-preview').forEach(btn=>btn.onclick=()=>openSharedGridPreview(rows[Number(btn.dataset.gridIndex)].grid_id));
      const loadMore=$('#sharedLoadMore');
      if(loadMore) loadMore.onclick=async()=>{loadMore.disabled=true;loadMore.textContent='Chargement…';try{await loadPage();renderShared();}catch(e){showErrorToast(`Chargement impossible : ${e.message}`);loadMore.disabled=false;loadMore.textContent='Afficher les résultats suivants';}};
    };
    $('#accountSharedConfigSelect').addEventListener('change',renderShared);
    $('#accountSharedSortSelect').addEventListener('change',renderShared);
    $('#accountSharedSortReverse').addEventListener('click',()=>{sharedState.reverse=!sharedState.reverse;$('#accountSharedSortReverse').textContent=sharedState.reverse?'↑':'↓';renderShared();});
    bindSharedGridModeTabs();
    renderShared();
  }catch(e){ $('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`; }
}
async function openMySharedStreetGrids(){
  if(!currentPlayerAccount)return;
  openGridDataShell('📤 Mes grilles partagées',`<p>Les grilles dont ce compte est le créateur, chargées par 10. Elles sont consultables mais ne peuvent plus être résolues avec ce compte.</p><div class="achievement-subtabs"><button id="accountSharedClassic" class="ghost">Mine</button><button id="accountSharedSpace" class="ghost">Space</button><button id="accountSharedLost" class="ghost">Gemme perdue</button><button id="accountSharedEarthSky" class="ghost">Terre et Ciel</button></div><div class="shared-grid-toolbar"><select id="accountSharedStreetSortSelect" class="ranking-select"><option value="date">Date</option><option value="players">Nombre de joueurs</option><option value="points">Nombre de points</option></select><button id="accountSharedStreetSortReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>`,true);
  $('#accountSharedStreet')?.classList.add('active');
  bindSharedGridModeTabs();
  const sharedState={rows:[],hasMore:true,reverse:false};
  const loadPage=async()=>{
    const page=await supabaseRpc('orapa_my_shared_street_grids',{p_session_token:currentPlayerAccount.session_token,p_limit:11,p_offset:sharedState.rows.length});
    const pageRows=Array.isArray(page)?page:[];
    sharedState.rows.push(...pageRows.slice(0,10));
    sharedState.hasMore=pageRows.length>10;
  };
  try{
    await loadPage();
    const render=()=>{
      const sort=$('#accountSharedStreetSortSelect')?.value||'date';
      const rows=sharedState.rows.slice().sort((a,b)=>{
        let value=sort==='players'?Number(b.participation_count||0)-Number(a.participation_count||0):sort==='points'?(a.best_score==null?Number.MAX_SAFE_INTEGER:Number(a.best_score))-(b.best_score==null?Number.MAX_SAFE_INTEGER:Number(b.best_score)):new Date(b.shared_at||0)-new Date(a.shared_at||0);
        if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));
        return sharedState.reverse?-value:value;
      });
      const cards=rows.map((row,index)=>{
        const key=`shared-street:${row.grid_id}`,expanded=expandedScores.has(key);
        const date=row.shared_at?new Date(row.shared_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}):'—';
        const total=Number(row.participation_count||0),rate=total?Math.round(100*Number(row.success_count||0)/total)+' %':'—';
        return `<div class="ranking-row account-shared-row${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="account-shared-date">${date}</span><span class="ranking-gems">🏠 Street</span><span class="ranking-points">${row.best_score==null?'—':row.best_score+' pts'}</span><span class="ranking-count">${total} 👥</span><span class="ranking-rate">${rate}</span></div>${expanded?`<div class="account-grid-meta-line"><span class="account-grid-id">ID : ${escapeHtml(publicGridId(row.grid_id))}</span><span>Consultation uniquement</span></div>${row.best_time_ms==null?'':`<div class="ranking-row-detail">Meilleur temps : ${formatDuration(row.best_time_ms)}</div>`}<div class="controls ranking-compact-actions three"><button class="street-shared-copy ghost" data-index="${index}">📋 ID</button><button class="street-shared-ranking ghost" data-index="${index}">🏆 Classement</button><button class="street-shared-preview primary" data-index="${index}">👁️ Voir</button></div>`:''}</div>`;
      }).join('');
      $('#gridDataContent').innerHTML=(cards||'<div class="history-empty">Aucune grille Orapa Street partagée avec ce compte.</div>')+(sharedState.hasMore?'<button id="sharedStreetLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
      $('#gridDataContent').querySelectorAll('.account-shared-row').forEach(node=>node.onclick=event=>{if(event.target.closest('button'))return;const row=rows[Number(node.dataset.index)],key=`shared-street:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);render();});
      $('#gridDataContent').querySelectorAll('.street-shared-copy').forEach(button=>button.onclick=()=>navigator.clipboard?.writeText(gridChallengeText(rows[Number(button.dataset.index)].grid_id)).then(()=>showToast('Défi copié !')));
      $('#gridDataContent').querySelectorAll('.street-shared-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id,true));
      $('#gridDataContent').querySelectorAll('.street-shared-preview').forEach(button=>button.onclick=()=>openSharedGridPreview(rows[Number(button.dataset.index)].grid_id));
      const more=$('#sharedStreetLoadMore');
      if(more)more.onclick=async()=>{more.disabled=true;more.textContent='Chargement…';try{await loadPage();render();}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);more.disabled=false;more.textContent='Afficher les résultats suivants';}};
    };
    $('#accountSharedStreetSortSelect').addEventListener('change',render);
    $('#accountSharedStreetSortReverse').addEventListener('click',()=>{sharedState.reverse=!sharedState.reverse;$('#accountSharedStreetSortReverse').textContent=sharedState.reverse?'↑':'↓';render();});
    render();
  }catch(error){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openMySharedLostGrids(){
  if(!currentPlayerAccount)return;
  const missingOptions='<option value="ALL">Toutes les gemmes perdues</option>'+TYPE_ORDER.map(type=>`<option value="${type}">${escapeHtml(CONFIG.PIECES[type]?.label||type)}</option>`).join('');
  openGridDataShell('📤 Mes grilles partagées',`<p>Les grilles dont ce compte est le créateur, chargées par 10. Elles sont consultables mais ne peuvent plus être résolues avec ce compte.</p><div class="achievement-subtabs"><button id="accountSharedClassic" class="ghost">Mine</button><button id="accountSharedSpace" class="ghost">Space</button><button id="accountSharedLost" class="ghost active">Gemme perdue</button><button id="accountSharedEarthSky" class="ghost">Terre et Ciel</button></div><div class="shared-grid-toolbar"><select id="accountSharedLostGemSelect" class="ranking-select">${missingOptions}</select><select id="accountSharedLostSortSelect" class="ranking-select"><option value="date">Date</option><option value="players">Nombre de joueurs</option><option value="points">Nombre de points</option></select><button id="accountSharedLostSortReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>`,true);
  bindSharedGridModeTabs();
  const sharedState={rows:[],hasMore:true,reverse:false};
  const loadPage=async()=>{
    const page=await supabaseRpc('orapa_my_shared_lost_grids',{p_session_token:currentPlayerAccount.session_token,p_limit:11,p_offset:sharedState.rows.length});
    const pageRows=Array.isArray(page)?page:[];
    sharedState.rows.push(...pageRows.slice(0,10));
    sharedState.hasMore=pageRows.length>10;
  };
  try{
    await loadPage();
    if(!sharedState.rows.length){$('#gridDataContent').innerHTML='<div class="history-empty">Aucune grille Gemme perdue partagée.</div>';return;}
    const renderShared=()=>{
      const selectedGem=$('#accountSharedLostGemSelect')?.value||'ALL';
      const sortMode=$('#accountSharedLostSortSelect')?.value||'date';
      const rows=sharedState.rows.filter(row=>selectedGem==='ALL'||decodeGridId(row.grid_id)?.missingType===selectedGem).sort((a,b)=>{
        let value=0;
        if(sortMode==='players')value=Number(b.score_count||0)-Number(a.score_count||0);
        else if(sortMode==='points')value=(a.best_score==null?Number.MAX_SAFE_INTEGER:Number(a.best_score))-(b.best_score==null?Number.MAX_SAFE_INTEGER:Number(b.best_score));
        else value=new Date(b.shared_at||0)-new Date(a.shared_at||0);
        if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));
        return sharedState.reverse?-value:value;
      });
      const rowsHtml=rows.map((row,index)=>{
        const key=`shared-lost:${row.grid_id}`,expanded=expandedScores.has(key),decoded=decodeGridId(row.grid_id);
        const missingGem=decoded?.missingType?shapeIconSVG(decoded.missingType,18):'';
        const total=Number(row.score_count||0),rate=total?`${Math.round(Number(row.success_count||0)*100/total)}%`:'—';
        const date=row.shared_at?new Date(row.shared_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}):'—';
         return `<div class="ranking-row account-shared-row${expanded?' expanded':''}" data-grid-index="${index}"><div class="ranking-row-top"><span class="account-shared-date">${date}</span><span class="ranking-gems lost-shared-gem-label"><span>Gemme perdue</span>${missingGem}</span><span class="ranking-points">${row.best_score==null?'—':row.best_score+' pts'}</span><span class="ranking-count">${total} 👥</span><span class="ranking-rate">${rate}</span></div>${expanded?`<div class="account-grid-meta-line"><span class="account-grid-id">ID : ${escapeHtml(publicGridId(row.grid_id))}</span><span>Consultation uniquement</span></div>${row.best_time_ms==null?'':`<div class="ranking-row-detail">Meilleur temps : ${formatDuration(row.best_time_ms)}</div>`}<div class="controls ranking-compact-actions three"><button class="shared-lost-copy ghost" data-index="${index}">📋 ID</button><button class="shared-lost-ranking ghost" data-index="${index}">🏆 Classement</button><button class="shared-lost-preview primary" data-index="${index}">👁️ Voir</button></div>`:''}</div>`;
      }).join('');
      const more=sharedState.hasMore?'<button id="sharedLostLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'';
      $('#gridDataContent').innerHTML=rowsHtml+(!rows.length?'<div class="history-empty">Aucune grille avec cette gemme perdue dans les pages chargées.</div>':'')+more;
      $('#gridDataContent').querySelectorAll('.account-shared-row').forEach(element=>element.onclick=event=>{if(event.target.closest('button'))return;const row=rows[Number(element.dataset.gridIndex)],key=`shared-lost:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);renderShared();});
        $('#gridDataContent').querySelectorAll('.shared-lost-copy').forEach(button=>button.onclick=()=>navigator.clipboard?.writeText(gridChallengeText(rows[Number(button.dataset.index)].grid_id)).then(()=>showToast('Défi copié !')));
      $('#gridDataContent').querySelectorAll('.shared-lost-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id,true));
      $('#gridDataContent').querySelectorAll('.shared-lost-preview').forEach(button=>button.onclick=()=>openSharedGridPreview(rows[Number(button.dataset.index)].grid_id));
      const loadMore=$('#sharedLostLoadMore');
      if(loadMore)loadMore.onclick=async()=>{loadMore.disabled=true;loadMore.textContent='Chargement…';try{await loadPage();renderShared();}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);loadMore.disabled=false;loadMore.textContent='Afficher les résultats suivants';}};
    };
    $('#accountSharedLostGemSelect').addEventListener('change',renderShared);
    $('#accountSharedLostSortSelect').addEventListener('change',renderShared);
    $('#accountSharedLostSortReverse').addEventListener('click',()=>{sharedState.reverse=!sharedState.reverse;$('#accountSharedLostSortReverse').textContent=sharedState.reverse?'↑':'↓';renderShared();});
    renderShared();
  }catch(error){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openMySharedSpaceGrids(){
  if(!currentPlayerAccount)return;
  openGridDataShell('📤 Mes grilles partagées','<p>Les grilles dont ce compte est le créateur, chargées par 10. Elles sont consultables mais ne peuvent plus être résolues avec ce compte.</p><div class="achievement-subtabs"><button id="accountSharedClassic" class="ghost">Mine</button><button id="accountSharedSpace" class="ghost active">Space</button><button id="accountSharedLost" class="ghost">Gemme perdue</button><button id="accountSharedEarthSky" class="ghost">Terre et Ciel</button></div><div class="shared-grid-toolbar"><select id="accountSharedSpaceConfigSelect" class="ranking-select"><option value="ALL">Toutes les configurations</option><option value="WITHOUT">Sans trou noir</option><option value="WITH">Avec trou noir</option></select><select id="accountSharedSpaceSortSelect" class="ranking-select"><option value="date">Date</option><option value="players">Nombre de joueurs</option><option value="points">Nombre de points</option></select><button id="accountSharedSpaceSortReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>',true);
  bindSharedGridModeTabs();
  const sharedState={rows:[],hasMore:true,reverse:false};
  const loadPage=async()=>{const page=await supabaseRpc('orapa_my_shared_space_grids',{p_session_token:currentPlayerAccount.session_token,p_limit:11,p_offset:sharedState.rows.length});const pageRows=Array.isArray(page)?page:[];sharedState.rows.push(...pageRows.slice(0,10));sharedState.hasMore=pageRows.length>10;};
  try{
    await loadPage();
    const render=()=>{
      const config=$('#accountSharedSpaceConfigSelect')?.value||'ALL',sort=$('#accountSharedSpaceSortSelect')?.value||'date';
      const rows=sharedState.rows.filter(row=>config==='ALL'||(decodeGridId(row.grid_id)?.includeBlackHole===(config==='WITH'))).sort((a,b)=>{
        let value=sort==='players'?Number(b.score_count||0)-Number(a.score_count||0):sort==='points'?(a.best_score==null?Number.MAX_SAFE_INTEGER:Number(a.best_score))-(b.best_score==null?Number.MAX_SAFE_INTEGER:Number(b.best_score)):new Date(b.shared_at||0)-new Date(a.shared_at||0);
        if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));return sharedState.reverse?-value:value;
      });
      const cards=rows.map((row,index)=>{const key=`shared-space:${row.grid_id}`,expanded=expandedScores.has(key),date=new Date(row.shared_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),total=Number(row.score_count||0),rate=total?Math.round(100*Number(row.success_count||0)/total)+' %':'—',decoded=decodeGridId(row.grid_id);return `<div class="ranking-row account-shared-row${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="account-shared-date">${date}</span><span class="ranking-gems">${spaceFlagsEmojiLine(decoded)}</span><span class="ranking-points">${row.best_score==null?'—':row.best_score+' pts'}</span><span class="ranking-count">${total} 👥</span><span class="ranking-rate">${rate}</span></div>${expanded?`<div class="account-grid-meta-line"><span class="account-grid-id">ID : ${escapeHtml(publicGridId(row.grid_id))}</span><span>Consultation uniquement</span></div><div class="controls ranking-compact-actions three"><button class="space-shared-copy ghost" data-index="${index}">📋 ID</button><button class="space-shared-ranking ghost" data-index="${index}">🏆 Classement</button><button class="space-shared-preview primary" data-index="${index}">👁️ Voir</button></div>`:''}</div>`;}).join('');
      $('#gridDataContent').innerHTML=(cards||'<div class="history-empty">Aucune grille Orapa Space dans cette sélection.</div>')+(sharedState.hasMore?'<button id="sharedSpaceLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
      $('#gridDataContent').querySelectorAll('.account-shared-row').forEach(node=>node.onclick=e=>{if(e.target.closest('button'))return;const row=rows[Number(node.dataset.index)],key=`shared-space:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);render();});
      $('#gridDataContent').querySelectorAll('.space-shared-copy').forEach(button=>button.onclick=()=>navigator.clipboard?.writeText(gridChallengeText(rows[Number(button.dataset.index)].grid_id)).then(()=>showToast('Défi copié !')));
      $('#gridDataContent').querySelectorAll('.space-shared-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id,true));
      $('#gridDataContent').querySelectorAll('.space-shared-preview').forEach(button=>button.onclick=()=>openSharedGridPreview(rows[Number(button.dataset.index)].grid_id));
      const more=$('#sharedSpaceLoadMore');if(more)more.onclick=async()=>{more.disabled=true;more.textContent='Chargement…';try{await loadPage();render();}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);more.disabled=false;more.textContent='Afficher les résultats suivants';}};
    };
    $('#accountSharedSpaceConfigSelect').addEventListener('change',render);$('#accountSharedSpaceSortSelect').addEventListener('change',render);$('#accountSharedSpaceSortReverse').addEventListener('click',()=>{sharedState.reverse=!sharedState.reverse;$('#accountSharedSpaceSortReverse').textContent=sharedState.reverse?'↑':'↓';render();});render();
  }catch(error){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openMySharedEarthSkyGrids(){
  if(!currentPlayerAccount)return;
  const configOptions='<option value="ALL">Toutes les configurations</option>'+[false,true].flatMap(g=>[false,true].flatMap(o=>[false,true].flatMap(s=>[false,true].map(h=>{const key=`${g?1:0}${o?1:0}${s?1:0}${h?1:0}`;return `<option value="${key}">${gemFlagsEmojiLine(g,o,s)} / 🕳️ ${h?'✅':'❌'}</option>`;})))).join('');
  openGridDataShell('📤 Mes grilles partagées',`<p>Les grilles dont ce compte est le créateur, chargées par 10. Elles sont consultables mais ne peuvent plus être résolues avec ce compte.</p><div class="achievement-subtabs"><button id="accountSharedClassic" class="ghost">Mine</button><button id="accountSharedSpace" class="ghost">Space</button><button id="accountSharedLost" class="ghost">Gemme perdue</button><button id="accountSharedEarthSky" class="ghost active">Terre et Ciel</button></div><div class="shared-grid-toolbar"><select id="accountSharedEarthSkyConfigSelect" class="ranking-select">${configOptions}</select><select id="accountSharedEarthSkySortSelect" class="ranking-select"><option value="date">Date</option><option value="players">Nombre de joueurs</option><option value="points">Nombre de points</option></select><button id="accountSharedEarthSkySortReverse" class="ghost shared-sort-reverse" aria-label="Inverser le tri">↓</button></div>`,true);
  bindSharedGridModeTabs();
  const state={rows:[],hasMore:true,reverse:false};const load=async()=>{const page=await supabaseRpc('orapa_my_shared_earth_sky_grids',{p_session_token:currentPlayerAccount.session_token,p_limit:11,p_offset:state.rows.length});state.rows.push(...(page||[]).slice(0,10));state.hasMore=(page||[]).length>10;};
  try{await load();const render=()=>{
    const config=$('#accountSharedEarthSkyConfigSelect')?.value||'ALL',sort=$('#accountSharedEarthSkySortSelect')?.value||'date';
    const rows=state.rows.filter(row=>{if(config==='ALL')return true;const d=decodeGridId(row.grid_id);return d&&`${d.includeGray?1:0}${d.includeOnyx?1:0}${d.includeSapphire?1:0}${d.includeBlackHole?1:0}`===config;}).sort((a,b)=>{let value=sort==='players'?Number(b.score_count||0)-Number(a.score_count||0):sort==='points'?(a.best_score==null?Number.MAX_SAFE_INTEGER:Number(a.best_score))-(b.best_score==null?Number.MAX_SAFE_INTEGER:Number(b.best_score)):new Date(b.shared_at||0)-new Date(a.shared_at||0);if(value===0)value=String(a.grid_id).localeCompare(String(b.grid_id));return state.reverse?-value:value;});
    $('#gridDataContent').innerHTML=(rows.length?rows.map((row,index)=>{const key=`shared-earth-sky:${row.grid_id}`,expanded=expandedScores.has(key),date=new Date(row.shared_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),total=Number(row.score_count||0),rate=total?Math.round(100*Number(row.success_count||0)/total)+' %':'—',decoded=decodeGridId(row.grid_id);return `<div class="ranking-row account-shared-row${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="account-shared-date">${date}</span><span class="ranking-gems">${earthSkyFlagsEmojiLine(decoded)}</span><span class="ranking-points">${row.best_score==null?'—':row.best_score+' pts'}</span><span class="ranking-count">${total} 👥</span><span class="ranking-rate">${rate}</span></div>${expanded?`<div class="account-grid-meta-line"><span class="account-grid-id">ID : ${escapeHtml(publicGridId(row.grid_id))}</span><span>Consultation uniquement</span></div><div class="controls ranking-compact-actions three"><button class="earth-sky-shared-copy ghost" data-index="${index}">📋 ID</button><button class="earth-sky-shared-ranking ghost" data-index="${index}">🏆 Classement</button><button class="earth-sky-shared-preview primary" data-index="${index}">👁️ Voir</button></div>`:''}</div>`;}).join(''):'<div class="history-empty">Aucune grille Terre et Ciel dans cette sélection.</div>')+(state.hasMore?'<button id="sharedEarthSkyMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
    $('#gridDataContent').querySelectorAll('.account-shared-row').forEach(node=>node.onclick=e=>{if(e.target.closest('button'))return;const row=rows[Number(node.dataset.index)],key=`shared-earth-sky:${row.grid_id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);render();});
    $('#gridDataContent').querySelectorAll('.earth-sky-shared-copy').forEach(button=>button.onclick=()=>navigator.clipboard?.writeText(gridChallengeText(rows[Number(button.dataset.index)].grid_id)).then(()=>showToast('Défi copié !')));
    $('#gridDataContent').querySelectorAll('.earth-sky-shared-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id,true));$('#gridDataContent').querySelectorAll('.earth-sky-shared-preview').forEach(button=>button.onclick=()=>openSharedGridPreview(rows[Number(button.dataset.index)].grid_id));if($('#sharedEarthSkyMore'))$('#sharedEarthSkyMore').onclick=async()=>{await load();render();};
  };$('#accountSharedEarthSkyConfigSelect').addEventListener('change',render);$('#accountSharedEarthSkySortSelect').addEventListener('change',render);$('#accountSharedEarthSkySortReverse').addEventListener('click',()=>{state.reverse=!state.reverse;$('#accountSharedEarthSkySortReverse').textContent=state.reverse?'↑':'↓';render();});render();}catch(error){$('#gridDataContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}

function closeScoreIdentity(result=null){
  $('#scoreIdentityModal').classList.remove('open');
  const r=scoreIdentityResolver; scoreIdentityResolver=null; if(r) r(result);
}
function renderScoreAccountPrompt(resolve){
  const content=$('#scoreIdentityContent');
  accountError('#scoreIdentityError','');
  if(!currentPlayerAccount){
    content.innerHTML=`<div class="score-account-summary guest">
        <strong>👤 Invité</strong>
        <span>Connecte-toi ou crée un compte pour enregistrer ce score dans le classement global.</span>
      </div>
      <div class="account-error" id="scoreIdentityError"></div>
      <div class="score-identity-actions">
        <button class="primary" id="scoreLoginBtn">Se connecter</button>
        <button class="ghost" id="scoreCreateBtn">Créer un compte</button>
      </div>`;
    $('#scoreLoginBtn').onclick=()=>renderScoreInlineLogin(resolve,false);
    $('#scoreCreateBtn').onclick=()=>renderScoreInlineLogin(resolve,true);
    return;
  }
  const trusted=isTrustedDevice();
  content.innerHTML=`<div class="score-account-summary">
      <span>Le score sera enregistré sous :</span>
      <strong>👤 ${escapeHtml(currentPlayerAccount.display_name)}</strong>
    </div>
    ${trusted?'':`<div class="account-form">${accountInput('Code à 4 chiffres','scoreConnectedPin','password','inputmode="numeric" maxlength="4" autocomplete="off"')}</div><p class="score-account-note">Tu peux éviter cette demande pour les prochains scores en activant l’option correspondante dans <b>Compte</b>.</p>`}
    <div class="account-error" id="scoreIdentityError"></div>
    <div class="score-identity-actions">
      <button class="primary" id="scoreSaveConnectedBtn">Enregistrer</button>
      <button class="ghost" id="scoreSwitchAccountBtn">Changer de compte</button>
    </div>`;
  $('#scoreSaveConnectedBtn').onclick=async()=>{
    accountError('#scoreIdentityError','');
    try{
      let account=currentPlayerAccount;
      if(!trusted){
        const pin=$('#scoreConnectedPin').value;
        if(!validPin(pin)){accountError('#scoreIdentityError','Saisis ton code à 4 chiffres.');return;}
        account=await supabaseRpc('orapa_login_profile',{p_name:currentPlayerAccount.display_name,p_pin:pin});
        savePlayerAccount(account);
      }
      closeScoreIdentity({saveGlobal:true,name:account.display_name,pin:'',sessionToken:account.session_token});
    }catch(e){accountError('#scoreIdentityError',e.message);}
  };
  $('#scoreSwitchAccountBtn').onclick=()=>renderScoreInlineLogin(resolve,false,true);
}
function renderScoreInlineLogin(resolve,create=false,switching=false){
  const content=$('#scoreIdentityContent');
  content.innerHTML=`<button class="ghost" id="scoreBackAccount">← Retour</button>
    <h3 style="margin-top:14px;">${create?'Créer un compte':'Se connecter'}</h3>
    <div class="account-form">
      ${accountInput('Pseudo','scoreInlineName','text','maxlength="24" autocomplete="nickname"')}
      ${accountInput('Code à 4 chiffres','scoreInlinePin','password','inputmode="numeric" maxlength="4" autocomplete="off"')}
      ${create?accountInput('Confirmer le code','scoreInlinePinConfirm','password','inputmode="numeric" maxlength="4" autocomplete="off"'):''}
      <div class="account-error" id="scoreIdentityError"></div>
    </div>
    <div class="controls" style="justify-content:flex-end;"><button class="primary" id="scoreInlineSubmit">${create?'Créer et enregistrer':'Se connecter et enregistrer'}</button></div>`;
  $('#scoreBackAccount').onclick=()=>renderScoreAccountPrompt(resolve);
  $('#scoreInlineSubmit').onclick=async()=>{
    accountError('#scoreIdentityError','');
    const name=$('#scoreInlineName').value.trim(),pin=$('#scoreInlinePin').value;
    if(!name){accountError('#scoreIdentityError','Saisis un pseudo.');return;}
    if(create&&looksLikeEmailAddress(name)){accountError('#scoreIdentityError',EMAIL_AS_PSEUDO_WARNING);return;}
    if(!validPin(pin)){accountError('#scoreIdentityError','Le code doit contenir exactement 4 chiffres.');return;}
    if(create && pin!==$('#scoreInlinePinConfirm').value){accountError('#scoreIdentityError','Les deux codes ne correspondent pas.');return;}
    try{
      const account=create
        ? await supabaseRpc('orapa_create_profile',{p_name:name,p_pin:pin})
        : await supabaseRpc('orapa_login_profile',{p_name:name,p_pin:pin});
      savePlayerAccount(account);
      closeScoreIdentity({saveGlobal:true,name:account.display_name,pin:'',sessionToken:account.session_token});
    }catch(e){accountError('#scoreIdentityError',e.message);}
  };
}
async function requestScoreIdentity(title='Enregistrer le score'){
  return new Promise(resolve=>{
    scoreIdentityResolver=resolve;
    const heading=$('#scoreIdentityModal h2');
    if(heading) heading.textContent=`🏆 ${title}`;
    $('#scoreIdentityModal').classList.add('open');
    renderScoreAccountPrompt(resolve);
  });
}
async function requestDailyIdentity(){ return requestScoreIdentity(`Enregistrer le défi du jour ${isDailyRemix()?'remix':'classique'}`); }
async function requestGridIdentity(){ return requestScoreIdentity('Enregistrer ce score'); }
let globalRankingLoading = false;
let globalRankingCache = {};
let globalRemixRankingCache = {};
const globalStreetRankingCache=new Map();
const globalStreetRankingRequests=new Map();
const globalStreetRankingRevisions=new Map();
function invalidateDailyStreetRanking(dateKey=null){
  if(dateKey){globalStreetRankingCache.delete(dateKey);globalStreetRankingRevisions.set(dateKey,Symbol());globalStreetRankingRequests.delete(dateKey);}
  else{globalStreetRankingCache.clear();for(const key of globalStreetRankingRequests.keys())globalStreetRankingRevisions.set(key,Symbol());globalStreetRankingRequests.clear();}
  globalAllStreetDailyScoresCache=null;
}

function loadGlobalScoreIds(){
  try{ return JSON.parse(localStorage.getItem(GLOBAL_SCORE_IDS_KEY) || '{}'); }
  catch(e){ return {}; }
}
function rememberGlobalScoreId(dateKey, id){
  if(id==null) return;
  const ids = loadGlobalScoreIds();
  ids[dateKey] = id;
  try{ localStorage.setItem(GLOBAL_SCORE_IDS_KEY, JSON.stringify(ids)); }catch(e){}
}
function supabaseHeaders(extra={}){
  return { apikey:SUPABASE_ANON_KEY, Authorization:`Bearer ${SUPABASE_ANON_KEY}`, ...extra };
}
async function submitGlobalDailyScore(entry, identity){
  if(!entry || !entry.dailyDate || !identity) return null;
  try{
    await flushActiveAttemptActions();
    const dailyFlags=generateDailyLayout(entry.dailyDate)?.flags||{};
    const row=await supabaseRpc('orapa_submit_daily_score',{
      p_name:identity.name,
      p_pin:identity.pin||'',
      p_session_token:identity.sessionToken||'',
      p_daily_date:entry.dailyDate,
      p_success:!!entry.success,
      p_cost:Number(entry.cost)||0,
      p_ray_count:Number(entry.rayCount)||0,
      p_coord_count:Number(entry.coordCount)||0,
      p_time_ms:Math.max(0,Math.round(Number(entry.timeMs)||0)),
      p_option_mask:(dailyFlags.gray?1:0)+(dailyFlags.onyx?2:0)+(dailyFlags.sapphire?4:0)
    });
    if(row?.accepted||row?.reason==='already_played')await finishActiveAttempt();
    if(row?.accepted===false&&row?.reason==='already_played'){
      showToast('Ce défi du jour est déjà enregistré avec ce compte.');
      return row;
    }
    if(!row?.accepted){
      showErrorToast('Le résultat du défi du jour n’a pas pu être ajouté au classement.');
      return row;
    }
    if(row?.id!=null) rememberGlobalScoreId(entry.dailyDate,row.id);
    delete globalRankingCache[entry.dailyDate]; globalAllScoresCache=null;
    row.rank=await authoritativeDailyRank(row,entry.dailyDate,'classic');
    showToast('🌍 Score ajouté au classement global');
    refreshAchievements();
    return row;
  }catch(err){
    console.error('Envoi du score global impossible :',err);
    showErrorToast(`⚠️ Envoi global impossible : ${err.message}`);
    return null;
  }
}
async function submitGlobalDailyRemixScore(entry,identity){
  if(!entry?.dailyDate||!identity?.sessionToken)return null;
  try{
    await flushActiveAttemptActions();
    const row=await supabaseRpc('orapa_submit_daily_remix_score',{p_session_token:identity.sessionToken,p_daily_date:entry.dailyDate,p_success:!!entry.success,p_cost:Number(entry.cost)||0,p_ray_count:Number(entry.rayCount)||0,p_coord_count:Number(entry.coordCount)||0,p_time_ms:Math.max(0,Math.round(Number(entry.timeMs)||0)),p_context:dailyRemixContextFromState()});
    if(row?.accepted||row?.reason==='already_played')await finishActiveAttempt();
    if(row?.accepted===false&&row?.reason==='already_played'){showToast('Ce défi du jour remix est déjà enregistré avec ce compte.');return row;}
    if(!row?.accepted){showErrorToast('Le résultat du défi du jour remix n’a pas pu être ajouté au classement.');return row;}
    delete globalRemixRankingCache[entry.dailyDate];globalAllRemixScoresCache=null;
    row.rank=await authoritativeDailyRank(row,entry.dailyDate,'remix');
    showToast('🌍 Score ajouté au classement du défi du jour remix');
    achievementCatalogCache=null;
    const keys=Array.isArray(row.new_keys)?row.new_keys:[];
    if(keys.includes('welcome'))showWelcomeAchievement();
    const regular=keys.filter(key=>key!=='welcome');
    if(regular.length&&!row.hide_notifications)queueAchievementNotifications(regular);
    refreshAchievements();
    return row;
  }catch(error){console.error('Envoi du score remix impossible :',error);showErrorToast(`⚠️ Envoi global impossible : ${error.message}`);return null;}
}
async function shareGridGlobally(gridId){
  if(!gridId) return null;
  const result=await supabaseRpc('orapa_share_grid',{
    p_grid_id:gridId,
    p_session_token:currentPlayerAccount.session_token
  });
  if(currentPlayerAccount?.session_token) refreshAchievements();
  return result;
}
async function submitGlobalGridScore(entry, identity){
  if(!entry?.gridId || !identity?.sessionToken) return null;
  try{
    await flushActiveAttemptActions();
    const row=await supabaseRpc('orapa_submit_grid_score',{
      p_grid_id:entry.gridId,
      p_session_token:identity.sessionToken,
      p_success:entry.success!==false,
      p_cost:Number(entry.cost)||0,
      p_ray_count:Number(entry.rayCount)||0,
      p_coord_count:Number(entry.coordCount)||0,
      p_time_ms:Math.max(0,Math.round(Number(entry.timeMs)||0))
    });
    if(row?.accepted||row?.reason==='already_played')await finishActiveAttempt();
    if(row?.accepted){invalidateGlobalSoloScores();refreshAchievements(entry.firstTry?'first_try':null);}
    if(row?.reason==='already_played'){refreshAchievements('deja_vu');}
    else if(row?.reason==='creator_protected') showToast('⭐ Cette grille est la vôtre et ne peut pas être résolue avec ce compte.');
    else showToast(row?.rank ? `🌍 Première tentative enregistrée · rang #${row.rank}` : '🌍 Première tentative enregistrée');
    return row;
  }catch(err){
    console.error('Envoi du score de grille impossible :',err);
    showErrorToast(`⚠️ Envoi global impossible : ${err.message}`);
    return null;
  }
}
async function submitSpaceGridScore(entry,identity){
  if(!entry?.gridId||!identity?.sessionToken)return null;
  try{
    await flushActiveAttemptActions();
    const unlockedBefore=new Set((await getAchievementCatalog(true)).filter(item=>item.unlocked).map(item=>item.achievement_key));
    const row=await supabaseRpc('orapa_submit_space_grid_score',{p_grid_id:entry.gridId,p_session_token:identity.sessionToken,p_success:entry.success!==false,p_cost:Number(entry.cost)||0,p_ray_count:Number(entry.rayCount)||0,p_coord_count:Number(entry.coordCount)||0,p_time_ms:Math.max(0,Math.round(Number(entry.timeMs)||0)),p_has_black_hole:!!state.includeBlackHole,p_first_try:!!entry.firstTry});
    if(row?.accepted||row?.reason==='already_played')await finishActiveAttempt();
    if(row?.accepted){
      const result=await refreshAchievements();
      const unlockedAfter=(await getAchievementCatalog(true)).filter(item=>item.unlocked).map(item=>item.achievement_key);
      const alreadyNotified=new Set(Array.isArray(result?.new_keys)?result.new_keys:[]);
      const notices=unlockedAfter.filter(key=>!unlockedBefore.has(key)&&key!=='welcome'&&!alreadyNotified.has(key));
      if(notices.length&&!result?.hide_notifications)queueAchievementNotifications(notices);
    }
    if(row?.accepted)showToast(row?.rank?`🌍 Première tentative enregistrée · rang #${row.rank}`:'🌍 Première tentative enregistrée');
    else if(row?.reason==='already_played')showToast('Cette grille a déjà été jouée avec ce profil. Le nouveau résultat ne sera pas enregistré.');
    else if(row?.reason==='creator_protected')showToast('Cette grille a été créée avec ce profil et reste disponible uniquement en consultation.');
    return row;
  }catch(error){console.error(error);showErrorToast(`⚠️ Envoi global impossible : ${error.message}`);return null;}
}
async function shareSpaceGridGlobally(gridId){
  if(!gridId)return null;
  const unlockedBefore=currentPlayerAccount?.session_token?new Set((await getAchievementCatalog(true)).filter(item=>item.unlocked).map(item=>item.achievement_key)):new Set();
  const result=await supabaseRpc('orapa_share_space_grid',{p_grid_id:gridId,p_session_token:currentPlayerAccount?.session_token||''});
  if(currentPlayerAccount?.session_token){
    await supabaseRpc('orapa_award_space_event',{p_session_token:currentPlayerAccount.session_token,p_event:'shared'});
    const refresh=await refreshAchievements();
    const notices=(await getAchievementCatalog(true)).filter(item=>item.unlocked&&!unlockedBefore.has(item.achievement_key)&&item.achievement_key!=='welcome').map(item=>item.achievement_key);
    if(notices.length&&!refresh?.hide_notifications)queueAchievementNotifications(notices);
  }return result;
}
function earthSkyOptionFlags(){return (state.includeGray?1:0)|(state.includeOnyx?2:0)|(state.includeSapphire?4:0)|(state.includeBlackHole?8:0);}
async function shareEarthSkyGridGlobally(gridId){
  if(!gridId)return null;
  return supabaseRpc('orapa_share_earth_sky_grid',{p_grid_id:gridId,p_session_token:currentPlayerAccount?.session_token||'',p_mine_on_top:state.earthSkyMineOnTop!==false,p_option_flags:earthSkyOptionFlags()});
}
async function submitEarthSkyGridScore(entry,identity){
  if(!entry?.gridId||!identity?.sessionToken)return null;
  try{
    await flushActiveAttemptActions();
    const row=await supabaseRpc('orapa_submit_earth_sky_grid_score',{p_grid_id:entry.gridId,p_session_token:identity.sessionToken,p_success:entry.success!==false,p_cost:Number(entry.cost)||0,p_ray_count:Number(entry.rayCount)||0,p_coord_count:Number(entry.coordCount)||0,p_time_ms:Math.max(0,Math.round(Number(entry.timeMs)||0)),p_mine_on_top:state.earthSkyMineOnTop!==false,p_option_flags:earthSkyOptionFlags(),p_first_try:!!entry.firstTry});
    if(row?.accepted||row?.reason==='already_played')await finishActiveAttempt();
    if(row?.accepted)showToast(row?.rank?`🌍 Première tentative enregistrée · rang #${row.rank}`:'🌍 Première tentative enregistrée');
    else if(row?.reason==='already_played')showToast('Cette grille a déjà été jouée avec ce profil. Le nouveau résultat ne sera pas enregistré.');
    else if(row?.reason==='creator_protected')showToast('Cette grille a été créée avec ce profil et reste disponible uniquement en consultation.');
    return row;
  }catch(error){console.error(error);showErrorToast(`⚠️ Envoi global impossible : ${error.message}`);return null;}
}
async function submitLostGridScore(entry,identity){
  if(!entry?.gridId||!identity?.sessionToken)return null;
  try{
    await flushActiveAttemptActions();
    const unlockedBefore=new Set((await getAchievementCatalog(true)).filter(item=>item.unlocked).map(item=>item.achievement_key));
    const row=await supabaseRpc('orapa_submit_lost_grid_score',{p_grid_id:entry.gridId,p_session_token:identity.sessionToken,p_success:entry.success!==false,p_placement_bonus:!!entry.placementBonus,p_placed_count:state.pieces.filter(piece=>piece.center).length,p_cost:Number(entry.cost)||0,p_ray_count:Number(entry.rayCount)||0,p_coord_count:Number(entry.coordCount)||0,p_time_ms:Math.max(0,Math.round(Number(entry.timeMs)||0))});
    if(row?.accepted||row?.reason==='already_played')await finishActiveAttempt();
    if(row?.accepted){
      achievementCatalogCache=null;
      const result=await refreshAchievements(entry.placementBonus?'lost_full_placement':'lost_completed');
      const unlockedAfter=(await getAchievementCatalog(true)).filter(item=>item.unlocked).map(item=>item.achievement_key);
      const newlyUnlocked=unlockedAfter.filter(key=>!unlockedBefore.has(key));
      if(newlyUnlocked.includes('welcome'))showWelcomeAchievement();
      const alreadyNotified=new Set(Array.isArray(result?.new_keys)?result.new_keys:[]);
      const notices=newlyUnlocked.filter(key=>key!=='welcome'&&!alreadyNotified.has(key));
      if(notices.length&&!result?.hide_notifications)queueAchievementNotifications(notices);
    }
    return row;
  }catch(error){console.error('Envoi Gemme perdue impossible',error);showErrorToast(`⚠️ Envoi global impossible : ${error.message}`);return null;}
}
async function shareLostGridGlobally(gridId){
  return supabaseRpc('orapa_share_lost_grid',{p_grid_id:gridId,p_session_token:currentPlayerAccount?.session_token||''});
}
async function fetchGlobalDailyScores(dateKey, force=false){
  if(!force && globalRankingCache[dateKey]) return globalRankingCache[dateKey];
  const query = new URLSearchParams({
    select:'id,daily_date,player_id,player_name,success,cost,ray_count,coord_count,time_ms,created_at',
    daily_date:`eq.${dateKey}`,
    order:'success.desc,cost.asc,time_ms.asc,created_at.asc',
    limit:'100'
  });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/daily_scores?${query}`, {headers:supabaseHeaders()});
  if(!response.ok) throw new Error(`HTTP ${response.status}`);
  const rows = await response.json();
  globalRankingCache[dateKey] = rows;
  return rows;
}
async function fetchGlobalDailyRemixScores(dateKey,force=false){
  if(!force&&globalRemixRankingCache[dateKey])return globalRemixRankingCache[dateKey];
  const query=new URLSearchParams({select:'id,daily_date,player_id,player_name,success,cost,ray_count,coord_count,time_ms,created_at',daily_date:`eq.${dateKey}`,order:'success.desc,cost.asc,time_ms.asc,created_at.asc',limit:'100'});
  const response=await fetch(`${SUPABASE_URL}/rest/v1/daily_remix_scores?${query}`,{headers:supabaseHeaders()});
  if(!response.ok)throw new Error(`HTTP ${response.status}`);
  const rows=await response.json();globalRemixRankingCache[dateKey]=rows;return rows;
}
async function authoritativeDailyRank(result,dateKey,kind='classic'){
  if(!result?.accepted||result.id==null)return null;
  try{
    const rows=kind==='remix'
      ? await fetchGlobalDailyRemixScores(dateKey,true)
      : await fetchGlobalDailyScores(dateKey,true);
    const index=rows.findIndex(row=>String(row.id)===String(result.id));
    if(index>=0)return index+1;
  }catch(error){
    console.warn('Vérification du rang quotidien impossible :',error);
  }
  const serverRank=Number(result.rank);
  return Number.isInteger(serverRank)&&serverRank>0?serverRank:null;
}
let globalAllScoresCache = null;
let globalAllRemixScoresCache=null;
let globalAllStreetDailyScoresCache=null;
async function fetchAllGlobalScores(force=false,kind=dailyRankingKind){
  const street=kind==='street',remix=kind==='remix',cache=street?globalAllStreetDailyScoresCache:remix?globalAllRemixScoresCache:globalAllScoresCache;
  if(!force && cache) return cache;
  const all=[];
  const pageSize=1000;
  for(let start=0;;start+=pageSize){
    const query=new URLSearchParams({
      select:'id,daily_date,player_id,player_name,success,cost,ray_count,coord_count,time_ms,created_at',
      order:'daily_date.desc,created_at.asc'
    });
    const response=await fetch(`${SUPABASE_URL}/rest/v1/${street?'daily_street_scores':remix?'daily_remix_scores':'daily_scores'}?${query}`,{
      headers:supabaseHeaders({Range:`${start}-${start+pageSize-1}`})
    });
    if(!response.ok) throw new Error(`HTTP ${response.status}`);
    const rows=await response.json();
    all.push(...rows);
    if(rows.length<pageSize) break;
  }
  if(street)globalAllStreetDailyScoresCache=all;else if(remix)globalAllRemixScoresCache=all;else globalAllScoresCache=all;
  return all;
}

function piecesEditable(){
  if(state.mode==='solo') return !state.soloOver;
  return !state.started;
}
function raysEnabled(){
  if(state.mode==='solo') return !state.soloOver;
  return state.started;
}

function classicTypes(){
  const t = ['red','yellow','blue','white','rhombus'];
  if(state.includeGray) t.push('gray');
  if(state.includeOnyx) t.push('onyx');
  if(state.includeSapphire) t.push('sapphire');
  return t;
}
const SPACE_TYPE_ORDER=['spaceWhiteLarge','spaceRedSmall','spaceRedLarge','spaceBlue','spaceYellow','spaceRing','spaceBlackHole','spaceWormhole'];
function spaceTypes(){
  const types=SPACE_TYPE_ORDER.slice(0,6);
  if(state.includeBlackHole)types.push('spaceBlackHole');
  if(state.includeWormhole)types.push('spaceWormhole','spaceWormhole');
  return types;
}
function allTypes(){
  if(state.gameVariant==='lost') return TYPE_ORDER.slice();
  if(state.gameVariant==='space') return spaceTypes();
  if(state.gameVariant==='earthSky') return earthSkyTypes();
  if(isDailyLab()) return Array.isArray(state.labTypes)?state.labTypes.slice():[];
  return classicTypes();
}
function earthSkyTypes(){
  const types=['red','yellow','blue','white','rhombus'];
  if(state.includeGray)types.push('gray');
  if(state.includeOnyx)types.push('onyx');
  if(state.includeSapphire)types.push('sapphire');
  types.push(...SPACE_TYPE_ORDER.slice(0,6));
  if(state.includeBlackHole)types.push('spaceBlackHole');
  if(state.includeWormhole)types.push('spaceWormhole','spaceWormhole');
  return types;
}
function earthSkyPieceIsSpace(pieceOrType){
  const type=typeof pieceOrType==='string'?pieceOrType:pieceOrType?.type;
  return String(type||'').startsWith('space');
}
function earthSkyHalfBounds(piece){
  const mineTop=state.earthSkyMineOnTop==null?true:state.earthSkyMineOnTop!==false;
  const top=earthSkyPieceIsSpace(piece)?!mineTop:mineTop;
  return {minY:top?0:ROWS,maxY:top?ROWS:EARTH_SKY_ROWS};
}
function freshPieceSet(){ return allTypes().map(t=> newPiece(t)); }
function newPiece(type){ return { id:'p'+(pieceIdSeq++), type, center:null, rotation:0, flipped:false }; }
function isKnownPiece(piece){
  return !!(piece && typeof piece.type==='string' && SHAPES[piece.type] && CONFIG.PIECES[piece.type]);
}

function saveState(){
  try{
    localStorage.setItem(`${LOCAL_STORAGE_PREFIX}StateV3`,JSON.stringify({...state,savedScoreResult:lastScoreResult}));
  }catch(e){}
}
function loadState(){
  try{
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}StateV3`);
    if(!raw) return false;
    const s = JSON.parse(raw);
    if(!s || !Array.isArray(s.pieces)) return false;
    // Une ancienne version peut avoir enregistré un type de pièce qui n'existe
    // plus (ou une pièce incomplète après un chargement interrompu). Cette
    // sauvegarde ne peut pas être reprise de manière fiable : on la laisse de
    // côté et on repart d'un état propre plutôt que de bloquer tout le rendu.
    if(!s.pieces.every(isKnownPiece) || (Array.isArray(s.secretPieces) && !s.secretPieces.every(isKnownPiece))){
      console.warn('Sauvegarde locale incompatible ignorée.');
      localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}StateV3`);
      return false;
    }
    lastScoreResult = s.savedScoreResult || null;
    delete s.savedScoreResult;
    state = s;
    state.mode = state.mode || 'gm';
    state.gameVariant = state.gameVariant || 'classic';
    state.missingType = state.missingType || null;
    state.selectedMissingType = state.selectedMissingType || null;
    state.placementBonus = !!state.placementBonus;
    state.includeBlackHole=!!state.includeBlackHole;
    state.includeWormhole=!!state.includeWormhole;
    state.earthSkyMineOnTop=state.gameVariant==='earthSky'&&state.mode==='gm'&&!state.pieces.some(piece=>piece.center)&&state.earthSkyMineOnTop==null
      ? null
      : state.earthSkyMineOnTop!==false;
    state.secretPieces = state.secretPieces || [];
    state.soloAttempts = state.soloAttempts || 0;
    state.soloOver = state.soloOver || false;
    state.soloResult = state.soloResult || null;
    state.labelBounce = state.labelBounce || {top:{},bottom:{},left:{},right:{}};
    state.labelPair = state.labelPair || {top:{},bottom:{},left:{},right:{}};
    state.labelPartner = state.labelPartner || {top:{},bottom:{},left:{},right:{}};
    const hadLabelExitMarker=!!state.labelExitMarker;
    state.labelExitMarker = state.labelExitMarker || {top:{},bottom:{},left:{},right:{}};
    state.cellUsed = state.cellUsed || {};
    state.occupiedMarks = state.occupiedMarks || [];
    state.coordDots = state.coordDots || [];
    state.draftEmptyCells = state.draftEmptyCells && typeof state.draftEmptyCells==='object' ? state.draftEmptyCells : {};
    if(state.moveCost === undefined) state.moveCost = 0;
    if(state.firstActionTime === undefined) state.firstActionTime = null;
    if(state.rayCount === undefined) state.rayCount = 0;
    if(state.coordCount === undefined) state.coordCount = 0;
    if(state.gridId === undefined) state.gridId = null;
    if(state.finalTimeMs === undefined) state.finalTimeMs = null;
    if(state.isDaily === undefined) state.isDaily = false;
    if(state.dailyDate === undefined) state.dailyDate = null;
    if(state.dailyKind === undefined) state.dailyKind = state.isDaily?'classic':null;
    if(state.labReference === undefined) state.labReference = null;
    if(!Array.isArray(state.labTypes)) state.labTypes = [];
    if(state.labExceptionRule === undefined) state.labExceptionRule = null;
    if(state.labExceptionType === undefined) state.labExceptionType = null;
    if(!Array.isArray(state.labTouchTypes)) state.labTouchTypes = [];
    if(state.historyHintShown === undefined) state.historyHintShown = false;
    if(state.gridRanked === undefined) state.gridRanked = true;
    if(state.soloShowGuess === undefined) state.soloShowGuess = true;
    if(state.soloShowSecret === undefined) state.soloShowSecret = true;
    if(state.includeSapphire === undefined) state.includeSapphire = true;
    if(!hadLabelExitMarker&&spaceBlackHoleExitMode()) rebuildSpaceBlackHoleLabelState();
    pieceIdSeq = 1 + state.pieces.concat(state.secretPieces).reduce((m,p)=>Math.max(m, parseInt((p.id||'p0').slice(1))||0), 0);
    // Resynchronise state.pieces avec les cases à cocher (répare les sauvegardes antérieures
    // à l'ajout d'une extension : le drapeau existe mais la pièce n'a jamais été créée).
    // Ne touche jamais aux pièces déjà placées (center non nul) des autres types.
    if(state.mode==='gm' && state.gameVariant==='classic'){
      [['gray',state.includeGray],['onyx',state.includeOnyx],['sapphire',state.includeSapphire]].forEach(([type,include])=>{
        const exists = state.pieces.some(p=>p.type===type);
        if(include && !exists) state.pieces.push(newPiece(type));
        else if(!include && exists) state.pieces = state.pieces.filter(p=>p.type!==type);
      });
    }
    return true;
  }catch(e){ return false; }
}
function resetAll(){
  placementSurvey.unlocked=false;placementSurvey.active=false;placementSurvey.cells.clear();placementSurvey.wallStart=null;placementSurvey.walls=[];placementSurvey.clicks=0;
  if(state.isDaily && state.soloOver) saveDailyFinalSnapshot();
  const g = state.includeGray, o = state.includeOnyx, s2 = state.includeSapphire;
  state = { mode:'gm', gameVariant:'classic',missingType:null,selectedMissingType:null,placementBonus:false,started:false, includeGray:g, includeOnyx:o, includeSapphire:s2, includeBlackHole:false,includeWormhole:false,earthSkyMineOnTop:true, pieces:[], secretPieces:[],
            soloAttempts:0, soloOver:false, soloResult:null, soloShowGuess:true, soloShowSecret:true, history:[], historyHintShown:false,
            gridId:null, gridAlias:null, gridRanked:true, moveCost:0, firstActionTime:null, finalTimeMs:null, rayCount:0, coordCount:0,
            isDaily:false, dailyDate:null, dailyKind:null, labReference:null, labTypes:[], labExceptionRule:null, labExceptionType:null, labTouchTypes:[],
            labelColor:{top:{},bottom:{},left:{},right:{}}, labelBounce:{top:{},bottom:{},left:{},right:{}},
            labelPair:{top:{},bottom:{},left:{},right:{}},
            labelPartner:{top:{},bottom:{},left:{},right:{}},
            labelExitMarker:{top:{},bottom:{},left:{},right:{}},
            cellUsed:{}, traces:[], emptyMarks:[], occupiedMarks:[], coordDots:[], draftEmptyCells:{} };
  resetHistoryDisclosure();
  lastScoreResult = null;
  state.pieces = freshPieceSet();
  saveState();
  renderAll();
}

// ---------------------------------------------------------------------
// PLACEMENT ALÉATOIRE — respecte le contact coin-à-coin et l'accessibilité
// sans rebond, en tenant compte des extensions activées.
// ---------------------------------------------------------------------
const GRID_ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O/1/I/L ambigus, valeurs 0-31
const TYPE_ORDER = ['red','yellow','blue','white','rhombus','gray','onyx','sapphire'];
const LOST_GRID_ID_MARKER = 'Z';
const SPACE_GRID_ID_MARKER = 'Y';
const EARTH_SKY_GRID_ID_MARKER='X';
// Extensions compatibles avec les anciens identifiants Y/X. Les nouveaux
// marqueurs ne sont utilisés que lorsqu'une paire de trous de ver est présente.
const SPACE_WORMHOLE_GRID_ID_MARKER='V';
const EARTH_SKY_WORMHOLE_GRID_ID_MARKER='W';

// L'identifiant encode DIRECTEMENT le contenu de la grille (position/rotation/miroir
// de chaque gemme), pas une graine aléatoire : deux grilles identiques donnent toujours
// le même identifiant, sur n'importe quel appareil ou navigateur, et ça fonctionne aussi
// bien pour une grille générée aléatoirement que pour une grille placée à la main.
function encodeGridId(pieces, includeGray, includeOnyx, includeSapphire){
  const header = (includeGray?1:0) + (includeOnyx?2:0) + (includeSapphire?4:0);
  const chars = [GRID_ID_CHARS[header]];
  for(const type of TYPE_ORDER){
    if(type==='gray' && !includeGray) continue;
    if(type==='onyx' && !includeOnyx) continue;
    if(type==='sapphire' && !includeSapphire) continue;
    const piece = pieces.find(p=>p.type===type && p.center);
    if(!piece) return null; // grille incomplète, pas d'identifiant possible
    const x2 = Math.max(0, Math.min(31, Math.round(piece.center.x*2)));
    const y2 = Math.max(0, Math.min(31, Math.round(piece.center.y*2)));
    const rotIdx = Math.max(0, ROTATIONS.indexOf(piece.rotation));
    const combined = rotIdx*2 + (piece.flipped?1:0);
    chars.push(GRID_ID_CHARS[x2], GRID_ID_CHARS[y2], GRID_ID_CHARS[combined]);
  }
  return chars.join('').match(/.{1,4}/g).join('-');
}
function encodeLostGridId(pieces, missingType){
  const missingIndex=TYPE_ORDER.indexOf(missingType);
  if(missingIndex<0)return null;
  const chars=[LOST_GRID_ID_MARKER,GRID_ID_CHARS[missingIndex]];
  for(const type of TYPE_ORDER){
    if(type===missingType)continue;
    const piece=pieces.find(p=>p.type===type&&p.center);
    if(!piece)return null;
    const x2=Math.max(0,Math.min(31,Math.round(piece.center.x*2)));
    const y2=Math.max(0,Math.min(31,Math.round(piece.center.y*2)));
    const rotIdx=Math.max(0,ROTATIONS.indexOf(piece.rotation));
    chars.push(GRID_ID_CHARS[x2],GRID_ID_CHARS[y2],GRID_ID_CHARS[rotIdx*2+(piece.flipped?1:0)]);
  }
  return chars.join('').match(/.{1,4}/g).join('-');
}
function encodedPieceChars(piece){
  const x2=Math.max(0,Math.min(31,Math.round(piece.center.x*2))),y2=Math.max(0,Math.min(31,Math.round(piece.center.y*2))),rotIdx=Math.max(0,ROTATIONS.indexOf(piece.rotation));
  return [GRID_ID_CHARS[x2],GRID_ID_CHARS[y2],GRID_ID_CHARS[rotIdx*2+(piece.flipped?1:0)]];
}
function piecesForEncodedTypes(pieces,types){
  const seen={};
  return types.map(type=>{
    const index=seen[type]||0;seen[type]=index+1;
    return pieces.filter(item=>item.type===type&&item.center)[index]||null;
  });
}
function encodeSpaceGridId(pieces,includeBlackHole,includeWormhole=false){
  const types=['spaceWhiteLarge','spaceRedSmall','spaceRedLarge','spaceBlue','spaceYellow','spaceRing',...(includeBlackHole?['spaceBlackHole']:[]),...(includeWormhole?['spaceWormhole','spaceWormhole']:[])];
  const chars=[includeWormhole?SPACE_WORMHOLE_GRID_ID_MARKER:SPACE_GRID_ID_MARKER,GRID_ID_CHARS[includeBlackHole?1:0]];
  for(const piece of piecesForEncodedTypes(pieces,types)){
    if(!piece)return null;
    chars.push(...encodedPieceChars(piece));
  }
  return chars.join('').match(/.{1,4}/g).join('-');
}
function encodeEarthSkyGridId(pieces){
  const flags=(state.includeGray?1:0)|(state.includeOnyx?2:0)|(state.includeSapphire?4:0)|(state.includeBlackHole?8:0)|(state.earthSkyMineOnTop?16:0);
  const chars=[state.includeWormhole?EARTH_SKY_WORMHOLE_GRID_ID_MARKER:EARTH_SKY_GRID_ID_MARKER,GRID_ID_CHARS[flags]];
  for(const piece of piecesForEncodedTypes(pieces,earthSkyTypes())){
    if(!piece)return null;
    chars.push(...encodedPieceChars(piece));
  }
  return chars.join('').match(/.{1,4}/g).join('-');
}
function decodeGridId(input){
  const street=window.OrapaStreetPrototype?.decode?.(input);if(street)return street;
  const clean = (input||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(clean.length < 1) return null;
  if(clean[0]===EARTH_SKY_GRID_ID_MARKER||clean[0]===EARTH_SKY_WORMHOLE_GRID_ID_MARKER){
    const flags=GRID_ID_CHARS.indexOf(clean[1]);if(flags<0)return null;
    const decoded={variant:'earthSky',includeGray:!!(flags&1),includeOnyx:!!(flags&2),includeSapphire:!!(flags&4),includeBlackHole:!!(flags&8),includeWormhole:clean[0]===EARTH_SKY_WORMHOLE_GRID_ID_MARKER,earthSkyMineOnTop:!!(flags&16)};
    const types=['red','yellow','blue','white','rhombus',...(decoded.includeGray?['gray']:[]),...(decoded.includeOnyx?['onyx']:[]),...(decoded.includeSapphire?['sapphire']:[]),...SPACE_TYPE_ORDER.slice(0,6),...(decoded.includeBlackHole?['spaceBlackHole']:[]),...(decoded.includeWormhole?['spaceWormhole','spaceWormhole']:[])];
    if(clean.length!==2+types.length*3)return null;
    const pieces=[];let idx=2;
    for(const type of types){const cx=GRID_ID_CHARS.indexOf(clean[idx]),cy=GRID_ID_CHARS.indexOf(clean[idx+1]),cc=GRID_ID_CHARS.indexOf(clean[idx+2]);if(cx<0||cy<0||cc<0||cc>7)return null;pieces.push({type,center:{x:cx/2,y:cy/2},rotation:ROTATIONS[Math.floor(cc/2)],flipped:!!(cc%2)});idx+=3;}
    return {...decoded,pieces,id:clean.match(/.{1,4}/g).join('-')};
  }
  if(clean[0]===SPACE_GRID_ID_MARKER||clean[0]===SPACE_WORMHOLE_GRID_ID_MARKER){
    const flag=GRID_ID_CHARS.indexOf(clean[1]);
    if(flag<0||flag>1)return null;
    const includeBlackHole=!!flag,includeWormhole=clean[0]===SPACE_WORMHOLE_GRID_ID_MARKER;
    const types=['spaceWhiteLarge','spaceRedSmall','spaceRedLarge','spaceBlue','spaceYellow','spaceRing',...(includeBlackHole?['spaceBlackHole']:[]),...(includeWormhole?['spaceWormhole','spaceWormhole']:[])];
    if(clean.length!==2+types.length*3)return null;
    const pieces=[];let idx=2;
    for(const type of types){
      const cx=GRID_ID_CHARS.indexOf(clean[idx]),cy=GRID_ID_CHARS.indexOf(clean[idx+1]),cc=GRID_ID_CHARS.indexOf(clean[idx+2]);
      if(cx<0||cy<0||cc<0||cc>7)return null;
      pieces.push({type,center:{x:cx/2,y:cy/2},rotation:ROTATIONS[Math.floor(cc/2)],flipped:!!(cc%2)});idx+=3;
    }
    return {variant:'space',includeBlackHole,includeWormhole,pieces,id:clean.match(/.{1,4}/g).join('-')};
  }
  if(clean[0]===LOST_GRID_ID_MARKER){
    if(clean.length!==2+7*3)return null;
    const missingIndex=GRID_ID_CHARS.indexOf(clean[1]);
    const missingType=TYPE_ORDER[missingIndex];
    if(!missingType)return null;
    const pieces=[];let idx=2;
    for(const type of TYPE_ORDER.filter(type=>type!==missingType)){
      const cx=GRID_ID_CHARS.indexOf(clean[idx]),cy=GRID_ID_CHARS.indexOf(clean[idx+1]),cc=GRID_ID_CHARS.indexOf(clean[idx+2]);
      if(cx<0||cy<0||cc<0||cc>7)return null;
      pieces.push({type,center:{x:cx/2,y:cy/2},rotation:ROTATIONS[Math.floor(cc/2)],flipped:!!(cc%2)});idx+=3;
    }
    return {variant:'lost',missingType,includeGray:true,includeOnyx:true,includeSapphire:true,pieces,id:clean.match(/.{1,4}/g).join('-')};
  }
  const header = GRID_ID_CHARS.indexOf(clean[0]);
  if(header<0 || header>7) return null;
  const includeGray = !!(header&1), includeOnyx = !!(header&2), includeSapphire = !!(header&4);
  const types = TYPE_ORDER.filter(t=> (t!=='gray'||includeGray) && (t!=='onyx'||includeOnyx) && (t!=='sapphire'||includeSapphire));
  if(clean.length !== 1 + types.length*3) return null;
  const pieces = [];
  let idx = 1;
  for(const type of types){
    const cx = GRID_ID_CHARS.indexOf(clean[idx]), cy = GRID_ID_CHARS.indexOf(clean[idx+1]), cc = GRID_ID_CHARS.indexOf(clean[idx+2]);
    if(cx<0||cy<0||cc<0) return null;
    pieces.push({ type, center:{x:cx/2,y:cy/2}, rotation:ROTATIONS[Math.floor(cc/2)], flipped: !!(cc%2) });
    idx += 3;
  }
  const formatted = clean.match(/.{1,4}/g).join('-');
  return { variant:'classic',includeGray, includeOnyx, includeSapphire, pieces, id: formatted };
}
const gridAliasByCanonical=new Map(),gridCanonicalByAlias=new Map();
function normalizeGridAlias(value){return String(value||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');}
function looksLikeGridAlias(value){const clean=normalizeGridAlias(value);return clean.length===10&&/[MLSTR]$/.test(clean);}
function rememberGridAlias(gridId,alias){
  const canonical=String(gridId||'').trim().toUpperCase(),formatted=String(alias||'').trim().toUpperCase();
  if(!canonical||!formatted)return;
  gridAliasByCanonical.set(canonical,formatted);gridCanonicalByAlias.set(normalizeGridAlias(formatted),canonical);
}
function publicGridId(gridId){
  const canonical=String(gridId||'').trim().toUpperCase();
  return gridAliasByCanonical.get(canonical)||((state.gridId===canonical&&state.gridAlias)?state.gridAlias:canonical);
}
function collectGridIds(payload,result=new Set()){
  if(!payload||result.size>=100)return result;
  if(Array.isArray(payload)){for(const item of payload)collectGridIds(item,result);return result;}
  if(typeof payload==='object'){
    if(typeof payload.grid_id==='string'&&decodeGridId(payload.grid_id))result.add(payload.grid_id.toUpperCase());
    for(const value of Object.values(payload))if(value&&typeof value==='object')collectGridIds(value,result);
  }
  return result;
}
async function preloadGridAliases(payload){
  const ids=[...collectGridIds(payload)].filter(id=>!gridAliasByCanonical.has(id));
  if(!ids.length)return;
  const rows=await rawSupabaseRpc('orapa_get_grid_aliases',{p_grid_ids:ids});
  for(const row of rows||[])rememberGridAlias(row.grid_id,row.alias);
}
async function ensureGridAlias(gridId,variant){
  if(!gridId)return null;
  const known=gridAliasByCanonical.get(String(gridId).toUpperCase());if(known)return known;
  try{
    const alias=await rawSupabaseRpc('orapa_ensure_grid_alias',{p_grid_id:gridId,p_game_variant:variant});
    if(alias){rememberGridAlias(gridId,alias);return alias;}
  }catch(e){console.warn('Alias court indisponible',e);}
  return null;
}
async function resolveGridReference(input){
  const direct=decodeGridId(input);if(direct)return direct;
  if(!looksLikeGridAlias(input))return null;
  const cached=gridCanonicalByAlias.get(normalizeGridAlias(input));
  if(cached)return decodeGridId(cached);
  try{
    const resolved=await rawSupabaseRpc('orapa_resolve_grid_alias',{p_alias:input});
    if(!resolved?.accepted||!resolved.grid_id)return null;
    rememberGridAlias(resolved.grid_id,resolved.alias);
    return decodeGridId(resolved.grid_id);
  }catch(e){console.warn('Resolution de l’alias impossible',e);return null;}
}
function decodedGridLayoutIsValid(decoded){
  if(decoded?.variant==='street')return window.OrapaStreetPrototype?.debug?.validatePieces(decoded.pieces,true,decoded.version===2?{v2:true,centralZone:decoded.centralZone}:{v2:false,centralZone:false}).size===0;
  if(!decoded?.pieces?.length)return false;
  const pieces=decoded.pieces.map((piece,index)=>({
    ...piece,
    id:`validation-${index}`,
    center:piece.center?{...piece.center}:null
  }));
  const previous={variant:state.gameVariant,mineOnTop:state.earthSkyMineOnTop};state.gameVariant=decoded.variant;state.earthSkyMineOnTop=decoded.earthSkyMineOnTop!==false;
  const valid=computeInvalidPieceIds(pieces).size===0;
  state.gameVariant=previous.variant;state.earthSkyMineOnTop=previous.mineOnTop;return valid;
}
function gemFlagsEmojiLine(g,o,s){
  return `💎 ${g?'✅':'❌'} / ⬛️ ${o?'✅':'❌'} / 🟦 ${s?'✅':'❌'}`;
}
function earthSkyFlagsEmojiLine(decoded){
  const source=decoded||state;
  return `${gemFlagsEmojiLine(!!source.includeGray,!!source.includeOnyx,!!source.includeSapphire)} / 🕳️ ${source.includeBlackHole?'✅':'❌'} / 🌀 ${source.includeWormhole?'✅':'❌'}`;
}
function spaceFlagsEmojiLine(source){
  const config=source||state;
  return `🕳️ ${config.includeBlackHole?'✅':'❌'} / 🌀 ${config.includeWormhole?'✅':'❌'}`;
}

const ROTATIONS = [0,90,180,270];

function mulberry32(seed){
  return function(){
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function seedFromString(str){
  let h = 0;
  for(let i=0;i<str.length;i++) h = Math.imul(31,h) + str.charCodeAt(i) | 0;
  return h>>>0;
}
// Fisher-Yates : contrairement à sort(()=>rng()-0.5), le résultat est garanti identique
// quel que soit le moteur JS (le tri natif n'est pas spécifié pour un comparateur "aléatoire").
function seededShuffle(arr, rngFn){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(rngFn()*(i+1));
    [a[i],a[j]] = [a[j],a[i]];
  }
  return a;
}

function tryRandomLayout(rngFn,requestedTypes){
  rngFn = rngFn || Math.random;
  return window.OrapaEngine.generateLayout({
    types:requestedTypes||allTypes(),attempts:1,triesPerPiece:250,rng:rngFn,
    candidateFor(type,random,tries,placed){
      const rotation = ROTATIONS[Math.floor(rngFn()*4)];
      const flipped = rngFn() < 0.5;
      // Deux trous de ver partagent un type mais restent deux pièces
      // distinctes pour le simulateur et les contrôles de placement.
      const generatedId='r_'+type+'_'+placed.filter(piece=>piece.type===type).length;
      const probe = { id:generatedId, type, center:{x:COLS/2,y:ROWS/2}, rotation, flipped };
      const {hw,hh} = boundingHalfExtents(probe);
      if(hw*2>COLS || hh*2>ROWS) return null;
      const bounds=pieceLocalBounds(probe);
      const polygonBounds=state.gameVariant==='space'||isEarthSky();
      const half=isEarthSky()?earthSkyHalfBounds(probe):{minY:0,maxY:ROWS};
      const minX=polygonBounds?-bounds.minX:hw,maxX=polygonBounds?COLS-bounds.maxX:COLS-hw;
      const minY=polygonBounds?half.minY-bounds.minY:hh,maxY=polygonBounds?half.maxY-bounds.maxY:ROWS-hh;
      const rawX=minX+rngFn()*(maxX-minX),rawY=minY+rngFn()*(maxY-minY);
      const {x:cx,y:cy}=snapPieceCenterWithinBounds(rawX,rawY,probe);
      return { id:generatedId, type, center:{x:cx,y:cy}, rotation, flipped };
    },
    placementValid:(candidate,placed)=>placementValid(candidate,null,placed),
    layoutValid:placed=>unreachablePieces(placed).length===0,
    finalize:p=>({id:'p'+(pieceIdSeq++),type:p.type,center:p.center,rotation:p.rotation,flipped:p.flipped})
  });
}
function generateRandomLayout(maxAttempts,requestedTypes){
  maxAttempts = maxAttempts || 60;
  for(let attempt=0;attempt<maxAttempts;attempt++){const layout=tryRandomLayout(Math.random,requestedTypes);if(layout)return layout;}
  return null;
}
// ---------------------------------------------------------------------
// DÉFI DU JOUR — grille déterministe (même graine = même grille partout),
// avec 0 à 3 gemmes optionnelles tirées au sort et UNE exception de placement
// (contact par un côté OU dépassement partiel) appliquée à une gemme au hasard.
// ---------------------------------------------------------------------
function parisDateKey(d){
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit' });
  return fmt.format(d || new Date()); // "AAAA-MM-JJ"
}
function dailyTypesForFlags(gray,onyx,sapphire){
  const t = ['red','yellow','blue','white','rhombus'];
  if(gray) t.push('gray');
  if(onyx) t.push('onyx');
  if(sapphire) t.push('sapphire');
  return t;
}
function dailyPlacementValid(candidate,placed){
  if(window.OrapaEngine)return window.OrapaEngine.validatePlacement({
    candidate,
    pieces:placed,
    bounds:{minX:0,minY:0,maxX:COLS,maxY:ROWS},
    polygonsFor:piece=>[pieceVertices(piece)]
  });
  const {hw,hh}=boundingHalfExtents(candidate);
  if(candidate.center.x-hw < -1e-6 || candidate.center.x+hw > COLS+1e-6 || candidate.center.y-hh < -1e-6 || candidate.center.y+hh > ROWS+1e-6)return false;
  return !placed.some(other=>touchesBySide(pieceVertices(candidate),pieceVertices(other)));
}
function dailyUnreachablePieces(pieces){
  if(window.OrapaEngine)return actualUnreachablePieces(pieces,COLS,ROWS);
  const previousVariant=state.gameVariant;
  state.gameVariant='classic';
  try{return unreachablePieces(pieces);}
  finally{state.gameVariant=previousVariant;}
}
// Cherche une position qui colle EXCEPTIONNELLEMENT la pièce contre un voisin par un côté.
function findForcedSideTouch(type, placed, rngFn){
  for(const rotation of seededShuffle(ROTATIONS, rngFn)){
    for(const flipped of [false,true]){
      const probe = { id:'ex', type, center:{x:0,y:0}, rotation, flipped };
      const {hw,hh} = boundingHalfExtents(probe);
      const neighbors = seededShuffle(placed, rngFn);
      for(const nb of neighbors){
        const {hw:nhw, hh:nhh} = boundingHalfExtents(nb);
        const candidates = [
          {x:nb.center.x+nhw+hw, y:nb.center.y}, {x:nb.center.x-nhw-hw, y:nb.center.y},
          {x:nb.center.x, y:nb.center.y+nhh+hh}, {x:nb.center.x, y:nb.center.y-nhh-hh}
        ];
        for(const c of candidates){
          let {x:cx,y:cy} = snapPieceCenter(c.x, c.y, probe);
          cx = Math.min(COLS-hw, Math.max(hw,cx));
          cy = Math.min(ROWS-hh, Math.max(hh,cy));
          const candidate = { id:'ex', type, center:{x:cx,y:cy}, rotation, flipped };
          let overlap=false, sideTouch=false;
          for(const other of placed){
            const kind = edgeContactKind(pieceVertices(candidate), pieceVertices(other));
            if(kind==='overlap'){ overlap=true; break; }
            if(kind==='sideTouch') sideTouch=true;
          }
          if(!overlap && sideTouch) return candidate;
        }
      }
    }
  }
  return null;
}
// Cherche une position qui dépasse EXCEPTIONNELLEMENT du plateau (en gardant >=1 case occupée).
function findForcedPartialOut(type, placed, rngFn){
  for(let tries=0; tries<400; tries++){
    const rotation = ROTATIONS[Math.floor(rngFn()*4)];
    const flipped = rngFn()<0.5;
    const probe = { id:'ex', type, center:{x:0,y:0}, rotation, flipped };
    const {hw,hh} = boundingHalfExtents(probe);
    const rawX = -hw + rngFn()*(COLS+2*hw);
    const rawY = -hh + rngFn()*(ROWS+2*hh);
    const {x:cx,y:cy} = snapPieceCenter(rawX, rawY, probe);
    const candidate = { id:'ex', type, center:{x:cx,y:cy}, rotation, flipped };
    const outOfBounds = (cx-hw < -1e-6 || cx+hw > COLS+1e-6 || cy-hh < -1e-6 || cy+hh > ROWS+1e-6);
    if(!outOfBounds) continue;
    let overlap = false;
    for(const other of placed){
      if(edgeContactKind(pieceVertices(candidate), pieceVertices(other))==='overlap'){ overlap=true; break; }
    }
    if(overlap) continue;
    let hasCell = false;
    for(let r=0;r<ROWS && !hasCell;r++){
      for(let c=0;c<COLS;c++){
        const cellPoly=[{x:c,y:r},{x:c+1,y:r},{x:c+1,y:r+1},{x:c,y:r+1}];
        const inter = clipPolygon(ensureCCW(pieceVertices(candidate)), cellPoly);
        if(inter.length>0 && polyArea(inter) > 0.3){ hasCell = true; break; }
      }
    }
    if(hasCell) return candidate;
  }
  return null;
}
function tryDailyLayout(rngFn){
  const flags = { gray: rngFn()<0.5, onyx: rngFn()<0.5, sapphire: rngFn()<0.5 };
  const types = seededShuffle(dailyTypesForFlags(flags.gray, flags.onyx, flags.sapphire), rngFn);
  const exceptionRule = rngFn()<0.5 ? 'sideTouch' : 'partialOut';
  const exceptionType = types[Math.floor(rngFn()*types.length)];
  const placed = [];
  for(const type of types){
    if(type===exceptionType){
      const forced = exceptionRule==='sideTouch'
        ? findForcedSideTouch(type, placed, rngFn)
        : findForcedPartialOut(type, placed, rngFn);
      if(!forced) return null;
      placed.push(forced);
      continue;
    }
    let ok = false;
    for(let tries=0; tries<250 && !ok; tries++){
      const rotation = ROTATIONS[Math.floor(rngFn()*4)];
      const flipped = rngFn() < 0.5;
      const probe = { id:'r_'+type, type, center:{x:COLS/2,y:ROWS/2}, rotation, flipped };
      const {hw,hh} = boundingHalfExtents(probe);
      if(hw*2>COLS || hh*2>ROWS) break;
      const rawX = hw + rngFn()*(COLS-2*hw);
      const rawY = hh + rngFn()*(ROWS-2*hh);
      let {x:cx,y:cy} = snapPieceCenter(rawX, rawY, probe);
      cx = Math.min(COLS-hw, Math.max(hw,cx));
      cy = Math.min(ROWS-hh, Math.max(hh,cy));
      const candidate = { id:'r_'+type, type, center:{x:cx,y:cy}, rotation, flipped };
      if(dailyPlacementValid(candidate,placed)){
        placed.push(candidate);
        ok = true;
      }
    }
    if(!ok) return null;
  }
  if(dailyUnreachablePieces(placed).length > 0) return null;
  return {
    pieces: placed.map(p=> ({ id:'p'+(pieceIdSeq++), type:p.type, center:p.center, rotation:p.rotation, flipped:p.flipped })),
    flags, exceptionRule, exceptionType
  };
}
function placeDailyRegularPiece(type, placed, rngFn){
  for(let tries=0; tries<250; tries++){
    const rotation = ROTATIONS[Math.floor(rngFn()*4)];
    const flipped = rngFn()<0.5;
    const probe = { id:'r_'+type, type, center:{x:COLS/2,y:ROWS/2}, rotation, flipped };
    const {hw,hh} = boundingHalfExtents(probe);
    if(hw*2>COLS || hh*2>ROWS) return null;
    const rawX = hw+rngFn()*(COLS-2*hw);
    const rawY = hh+rngFn()*(ROWS-2*hh);
    let {x:cx,y:cy} = snapPieceCenter(rawX,rawY,probe);
    cx=Math.min(COLS-hw,Math.max(hw,cx));
    cy=Math.min(ROWS-hh,Math.max(hh,cy));
    const candidate={id:'r_'+type,type,center:{x:cx,y:cy},rotation,flipped};
    if(dailyPlacementValid(candidate,placed)) return candidate;
  }
  return null;
}
function pieceIsPartiallyOutside(piece){
  const {hw,hh}=boundingHalfExtents(piece);
  return piece.center.x-hw < -1e-6 || piece.center.x+hw > COLS+1e-6 ||
         piece.center.y-hh < -1e-6 || piece.center.y+hh > ROWS+1e-6;
}
function sideTouchPairs(pieces){
  const pairs=[];
  for(let i=0;i<pieces.length;i++) for(let j=i+1;j<pieces.length;j++){
    if(edgeContactKind(pieceVertices(pieces[i]),pieceVertices(pieces[j]))==='sideTouch') pairs.push([pieces[i].type,pieces[j].type]);
  }
  return pairs;
}
// Depuis le 30/07/2026, les deux exceptions sont tirées explicitement :
// dépassement seul, contact seul, ou les deux. Dans ce dernier cas, le contact
// peut concerner la gemme qui dépasse ou deux autres gemmes.
function createDailyLayoutV2Plan(rngFn){
  const flags={gray:rngFn()<0.5,onyx:rngFn()<0.5,sapphire:rngFn()<0.5};
  const types=seededShuffle(dailyTypesForFlags(flags.gray,flags.onyx,flags.sapphire),rngFn);
  const modes=['partialOut','sideTouch','both'];
  const exceptionRule=modes[Math.floor(rngFn()*modes.length)];
  const needsPartial=exceptionRule!=='sideTouch';
  const needsTouch=exceptionRule!=='partialOut';
  const partialType=needsPartial ? types[Math.floor(rngFn()*types.length)] : null;
  let touchTypes=[];
  if(needsTouch){
    const touchPool=seededShuffle(types,rngFn);
    touchTypes=[touchPool[0],touchPool[1]];
  }
  return {flags,types,exceptionRule,needsPartial,needsTouch,partialType,touchTypes};
}
function rerollDailyLayoutV2Roles(plan,rngFn){
  const {flags,types,exceptionRule,needsPartial,needsTouch}=plan;
  const keepPartialInPair=exceptionRule==='both'&&plan.touchTypes.includes(plan.partialType);
  const partialType=needsPartial ? types[Math.floor(rngFn()*types.length)] : null;
  let touchTypes=[];
  if(needsTouch){
    if(exceptionRule==='both'){
      if(keepPartialInPair){
        const partners=seededShuffle(types.filter(type=>type!==partialType),rngFn);
        touchTypes=seededShuffle([partialType,partners[0]],rngFn);
      }else{
        touchTypes=seededShuffle(types.filter(type=>type!==partialType),rngFn).slice(0,2);
      }
    }else{
      touchTypes=seededShuffle(types,rngFn).slice(0,2);
    }
  }
  return {flags,types,exceptionRule,needsPartial,needsTouch,partialType,touchTypes};
}
function tryDailyLayoutV2(rngFn,useUniqueTemporaryIds=false,fixedPlan=null){
  const plan=fixedPlan||createDailyLayoutV2Plan(rngFn);
  const {flags,types,exceptionRule,needsPartial,needsTouch,partialType,touchTypes}=plan;
  const placed=[];
  if(needsPartial){
    const partial=findForcedPartialOut(partialType,placed,rngFn);
    if(!partial) return null;
    if(useUniqueTemporaryIds) partial.id='daily_partial_'+partialType;
    placed.push(partial);
  }
  if(needsTouch){
    const partialInPair=touchTypes.includes(partialType);
    if(partialInPair){
      const otherType=touchTypes.find(type=>type!==partialType);
      const touching=findForcedSideTouch(otherType,placed,rngFn);
      if(!touching) return null;
      if(useUniqueTemporaryIds) touching.id='daily_touch_'+otherType;
      placed.push(touching);
    }else{
      const anchor=placeDailyRegularPiece(touchTypes[0],placed,rngFn);
      if(!anchor) return null;
      placed.push(anchor);
      const touching=findForcedSideTouch(touchTypes[1],placed,rngFn);
      if(!touching) return null;
      if(useUniqueTemporaryIds) touching.id='daily_touch_'+touchTypes[1];
      placed.push(touching);
    }
  }
  for(const type of types){
    if(placed.some(piece=>piece.type===type)) continue;
    const candidate=placeDailyRegularPiece(type,placed,rngFn);
    if(!candidate) return null;
    placed.push(candidate);
  }
  const partialCount=placed.filter(pieceIsPartiallyOutside).length;
  const touches=sideTouchPairs(placed);
  if(needsPartial ? partialCount!==1 : partialCount!==0) return null;
  if(useUniqueTemporaryIds&&needsTouch){
    const expected=touchTypes.slice().sort().join('|');
    if(touches.length!==1||touches[0].slice().sort().join('|')!==expected) return null;
  }else if(needsTouch ? touches.length<1 : touches.length!==0) return null;
  if(dailyUnreachablePieces(placed).length>0) return null;
  return {
    pieces:placed.map(p=>({id:'p'+(pieceIdSeq++),type:p.type,center:p.center,rotation:p.rotation,flipped:p.flipped})),
    flags,exceptionRule,exceptionType:partialType,touchTypes
  };
}
function generateDailyLayout(dateKey){
  const useV2=dateKey>='2026-07-30';
  const useUniqueTemporaryIds=dateKey>='2026-08-06';
  const rngFn = mulberry32(seedFromString((useV2?'DAILY-V2-':'DAILY-')+dateKey));
  let fixedPlan=useUniqueTemporaryIds?createDailyLayoutV2Plan(rngFn):null;
  const maxAttempts=120;
  for(let attempt=0; attempt<maxAttempts; attempt++){
    if(useUniqueTemporaryIds&&attempt>0&&attempt%8===0){
      fixedPlan=rerollDailyLayoutV2Roles(fixedPlan,rngFn);
    }
    const result = useV2 ? tryDailyLayoutV2(rngFn,useUniqueTemporaryIds,fixedPlan) : tryDailyLayout(rngFn);
    if(result) return result;
  }
  return null;
}

// ---------------------------------------------------------------------
// LABORATOIRE — variante temporaire, déterministe et strictement locale.
// La référence contient la version du générateur et sa graine ; elle suffit
// donc à reproduire une grille sans créer d'identifiant public ni écrire dans
// Supabase.
// ---------------------------------------------------------------------
const DAILY_LAB_VERSION='LAB2';
const DAILY_LAB_REFERENCE_CHARS='ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans 0/O/1/I/L
const DAILY_LAB_REGULAR_TYPES=['red','yellow','blue','white','rhombus','gray','sapphire','spaceWhiteLarge','spaceRedLarge','spaceBlue','spaceYellow','spaceRing'];
const DAILY_LAB_BLACK_TYPES=['onyx','spaceBlackHole','spaceWormhole'];
function normalizeDailyLabReference(value){
  const text=String(value||'').trim().toUpperCase().replace(/\s+/g,'');
  if(/^LAB1-[0-9A-Z]{6,10}$/.test(text))return text;
  return new RegExp(`^${DAILY_LAB_VERSION}-[${DAILY_LAB_REFERENCE_CHARS}]{6,10}$`).test(text)?text:null;
}
function newDailyLabReference(){
  const bytes=new Uint8Array(10);
  if(globalThis.crypto?.getRandomValues)crypto.getRandomValues(bytes);
  else for(let index=0;index<bytes.length;index++)bytes[index]=Math.floor(Math.random()*256);
  const suffix=Array.from(bytes,value=>DAILY_LAB_REFERENCE_CHARS[value%DAILY_LAB_REFERENCE_CHARS.length]).join('');
  return `${DAILY_LAB_VERSION}-${suffix}`;
}
function dailyLabAuditReference(index){
  const base=DAILY_LAB_REFERENCE_CHARS.length;
  let value=Math.max(0,Number(index)||0),suffix='';
  do{suffix=DAILY_LAB_REFERENCE_CHARS[value%base]+suffix;value=Math.floor(value/base);}while(value>0);
  return `${DAILY_LAB_VERSION}-${suffix.padStart(6,DAILY_LAB_REFERENCE_CHARS[0])}`;
}
function dailyLabColorKeys(type){
  if(type==='gray')return ['gray'];
  if(type==='sapphire')return ['skyBlue'];
  const definition=CONFIG.PIECES[type]||{};
  return definition.colorKey?[definition.colorKey]:[];
}
function createDailyLabTypePlan(rngFn,fixedTarget=null){
  const target=fixedTarget==null?5+Math.floor(rngFn()*4):fixedTarget;
  const blackRoll=rngFn();
  const blackType=blackRoll<.55?DAILY_LAB_BLACK_TYPES[Math.floor(rngFn()*DAILY_LAB_BLACK_TYPES.length)]:null;
  const blackEntries=blackType==='spaceWormhole'?['spaceWormhole','spaceWormhole']:(blackType?[blackType]:[]);
  const wantedRegular=target-blackEntries.length;
  const selected=[],counts={};
  for(const type of seededShuffle(DAILY_LAB_REGULAR_TYPES,rngFn)){
    const colors=dailyLabColorKeys(type);
    if(colors.some(color=>(counts[color]||0)>=2))continue;
    selected.push(type);
    colors.forEach(color=>counts[color]=(counts[color]||0)+1);
    if(selected.length===wantedRegular)break;
  }
  if(selected.length!==wantedRegular)return null;
  const hasMine=selected.some(type=>!earthSkyPieceIsSpace(type));
  const hasSpace=selected.some(earthSkyPieceIsSpace)||blackEntries.some(earthSkyPieceIsSpace);
  if(!hasMine||!hasSpace)return null;
  return seededShuffle([...selected,...blackEntries],rngFn);
}
function dailyLabContactKind(pieceA,pieceB){
  let side=false;
  for(const polyA of piecePlacementPolygons(pieceA))for(const polyB of piecePlacementPolygons(pieceB)){
    const kind=edgeContactKind(polyA,polyB);
    if(kind==='overlap')return 'overlap';
    if(kind==='sideTouch')side=true;
  }
  return side?'sideTouch':'none';
}
function dailyLabInsideStatus(piece){
  const vertices=pieceVertices(piece),xs=vertices.map(point=>point.x),ys=vertices.map(point=>point.y);
  const inside=Math.min(...xs)>=-1e-6&&Math.max(...xs)<=COLS+1e-6&&Math.min(...ys)>=-1e-6&&Math.max(...ys)<=ROWS+1e-6;
  const board=ensureCCW([{x:0,y:0},{x:COLS,y:0},{x:COLS,y:ROWS},{x:0,y:ROWS}]);
  const visibleArea=pieceCollisionPolygons(piece).reduce((sum,poly)=>sum+polyArea(clipPolygon(ensureCCW(poly),board)),0);
  return {inside,partial:!inside&&visibleArea>.3,visibleArea};
}
function dailyLabWhiteEdgeValid(piece){
  if(piece.type!=='spaceWhiteLarge')return true;
  const [a,b]=pieceVertices(piece),tol=1e-6;
  const within=(value,min,max)=>value>=min-tol&&value<=max+tol;
  if(Math.abs(a.x)<tol&&Math.abs(b.x)<tol)return within(a.y,0,ROWS)&&within(b.y,0,ROWS);
  if(Math.abs(a.x-COLS)<tol&&Math.abs(b.x-COLS)<tol)return within(a.y,0,ROWS)&&within(b.y,0,ROWS);
  if(Math.abs(a.y)<tol&&Math.abs(b.y)<tol)return within(a.x,0,COLS)&&within(b.x,0,COLS);
  if(Math.abs(a.y-ROWS)<tol&&Math.abs(b.y-ROWS)<tol)return within(a.x,0,COLS)&&within(b.x,0,COLS);
  return false;
}
function dailyLabCandidates(entry,rngFn,mode='inside'){
  const candidates=[];
  for(const rotation of ROTATIONS)for(const flipped of [false,true]){
    const probe={id:entry.key,type:entry.type,center:{x:0,y:0},rotation,flipped};
    const bounds=pieceLocalBounds(probe),fractions=pieceSnapFractions(probe);
    const minX=Math.ceil(-bounds.maxX-fractions.fracX)+fractions.fracX;
    const maxX=Math.floor(COLS-bounds.minX-fractions.fracX)+fractions.fracX;
    const minY=Math.ceil(-bounds.maxY-fractions.fracY)+fractions.fracY;
    const maxY=Math.floor(ROWS-bounds.minY-fractions.fracY)+fractions.fracY;
    for(let x=minX;x<=maxX+1e-6;x++)for(let y=minY;y<=maxY+1e-6;y++){
      const candidate={...probe,center:{x,y}};
      const status=dailyLabInsideStatus(candidate);
      if(mode==='inside'&&!status.inside)continue;
      if(mode==='partial'&&!status.partial)continue;
      if(entry.type==='spaceWhiteLarge'&&!dailyLabWhiteEdgeValid(candidate))continue;
      candidates.push(candidate);
    }
  }
  return seededShuffle(candidates,rngFn);
}
function dailyLabCandidateFits(candidate,placed,{allowSideWith=null}={}){
  let sideCount=0;
  for(const other of placed){
    const kind=dailyLabContactKind(candidate,other);
    if(kind==='overlap')return false;
    if(kind==='sideTouch'){
      if(other.id!==allowSideWith)return false;
      sideCount++;
    }
  }
  return allowSideWith?sideCount===1:sideCount===0;
}
function dailyLabPlace(entry,placed,rngFn,mode='inside',allowSideWith=null){
  const candidates=dailyLabCandidates(entry,rngFn,mode);
  for(const candidate of candidates){
    if(dailyLabCandidateFits(candidate,placed,{allowSideWith}))return candidate;
  }
  return null;
}
function tryDailyLabLayout(rngFn,fixedTarget=null){
  const types=createDailyLabTypePlan(rngFn,fixedTarget);
  if(!types)return null;
  const entries=types.map((type,index)=>({type,key:`lab_${index}_${type}`}));
  const modes=['partialOut','sideTouch','both'];
  const exceptionRule=modes[Math.floor(rngFn()*modes.length)];
  const needsPartial=exceptionRule!=='sideTouch',needsTouch=exceptionRule!=='partialOut';
  const partialPool=entries.filter(entry=>!['spaceWhiteLarge','spaceBlackHole','spaceWormhole'].includes(entry.type));
  const touchPool=entries.filter(entry=>!['spaceBlackHole','spaceWormhole'].includes(entry.type));
  if(needsPartial&&!partialPool.length||needsTouch&&touchPool.length<2)return null;
  const partialEntry=needsPartial?partialPool[Math.floor(rngFn()*partialPool.length)]:null;
  let touchEntries=[];
  if(needsTouch){
    const pool=seededShuffle(touchPool,rngFn);
    if(needsPartial&&rngFn()<.5){
      const partner=pool.find(entry=>entry.key!==partialEntry.key);
      touchEntries=[partialEntry,partner];
    }else touchEntries=pool.filter(entry=>entry.key!==partialEntry?.key).slice(0,2);
    if(touchEntries.length<2)return null;
  }
  const placed=[];
  if(partialEntry){
    const partial=dailyLabPlace(partialEntry,placed,rngFn,'partial');
    if(!partial)return null;
    placed.push(partial);
  }
  if(needsTouch){
    let anchor=placed.find(piece=>piece.id===touchEntries[0].key||piece.id===touchEntries[1].key);
    let partnerEntry;
    if(anchor)partnerEntry=touchEntries.find(entry=>entry.key!==anchor.id);
    else{
      anchor=dailyLabPlace(touchEntries[0],placed,rngFn,'inside');
      if(!anchor)return null;
      placed.push(anchor);
      partnerEntry=touchEntries[1];
    }
    const touching=dailyLabPlace(partnerEntry,placed,rngFn,'inside',anchor.id);
    if(!touching)return null;
    placed.push(touching);
  }
  for(const entry of seededShuffle(entries,rngFn)){
    if(placed.some(piece=>piece.id===entry.key))continue;
    const candidate=dailyLabPlace(entry,placed,rngFn,'inside');
    if(!candidate)return null;
    placed.push(candidate);
  }
  const partialCount=placed.filter(piece=>dailyLabInsideStatus(piece).partial).length;
  let touchCount=0,overlapCount=0;
  for(let i=0;i<placed.length;i++)for(let j=i+1;j<placed.length;j++){
    const kind=dailyLabContactKind(placed[i],placed[j]);
    if(kind==='sideTouch')touchCount++;
    if(kind==='overlap')overlapCount++;
  }
  if(overlapCount||partialCount!==(needsPartial?1:0)||touchCount!==(needsTouch?1:0))return null;
  if(dailyUnreachablePieces(placed).length)return null;
  return {
    pieces:placed.map(piece=>({...piece,id:'p'+pieceIdSeq++})),types,
    exceptionRule,exceptionType:partialEntry?.type||null,touchTypes:touchEntries.map(entry=>entry.type)
  };
}
function generateDailyLabLayout(reference){
  const normalized=normalizeDailyLabReference(reference);
  if(!normalized)return null;
  const legacy=normalized.startsWith('LAB1-');
  const rngFn=mulberry32(seedFromString(`${legacy?'DAILY-LAB-V1':'DAILY-LAB-V2'}-${normalized}`));
  if(legacy){
    // LAB1 conserve son ancien tirage de taille à chaque essai afin que les
    // références déjà communiquées restent reproductibles.
    for(let attempt=0;attempt<180;attempt++){
      const result=tryDailyLabLayout(rngFn,null);
      if(result)return result;
    }
    return null;
  }
  let target=5+Math.floor(rngFn()*4);
  for(let attempt=0;attempt<180;attempt++){
    // La taille tirée reste prioritaire pendant plusieurs compositions et
    // placements. Cela évite qu'une grille dense soit aussitôt remplacée par
    // une plus petite au premier échec, tout en conservant un repli aléatoire.
    if(attempt>0&&attempt%30===0)target=5+Math.floor(rngFn()*4);
    const result=tryDailyLabLayout(rngFn,target);
    if(result)return result;
  }
  return null;
}
function dailyRemixReference(dateKey){
  const rngFn=mulberry32(seedFromString(`DAILY-REMIX-V1-${dateKey}`));
  let suffix='';
  for(let index=0;index<10;index++)suffix+=DAILY_LAB_REFERENCE_CHARS[Math.floor(rngFn()*DAILY_LAB_REFERENCE_CHARS.length)];
  return `${DAILY_LAB_VERSION}-${suffix}`;
}
function dailyRemixContext(layout){
  return {generator_version:'REMIX1',piece_types:(layout?.types||[]).slice(),special_rules:{partial_out:layout?.exceptionRule==='partialOut'||layout?.exceptionRule==='both',side_touch:layout?.exceptionRule==='sideTouch'||layout?.exceptionRule==='both'}};
}
function dailyRemixContextFromState(){
  return {generator_version:'REMIX1',piece_types:(state.labTypes||[]).slice(),special_rules:{partial_out:state.labExceptionRule==='partialOut'||state.labExceptionRule==='both',side_touch:state.labExceptionRule==='sideTouch'||state.labExceptionRule==='both'}};
}

// Audit de génération sans effet sur le tirage : les signatures ignorent les
// identifiants temporaires, dont l'incrémentation ne participe pas au hasard.
// Il permet de vérifier en une passe la stabilité du défi et ses exceptions.
window.runDailyGeneratorAudit=function(startDate='2026-07-30',days=180){
  const failures=[],knownIssues=[],counts={partialOut:0,sideTouch:0,both:0,bothIndependent:0};
  const signature=layout=>JSON.stringify({
    flags:layout?.flags||null,
    exceptionRule:layout?.exceptionRule||null,
    exceptionType:layout?.exceptionType||null,
    touchTypes:(layout?.touchTypes||[]).slice(),
    pieces:(layout?.pieces||[]).map(piece=>({type:piece.type,center:piece.center,rotation:piece.rotation,flipped:piece.flipped}))
  });
  const date=new Date(`${startDate}T12:00:00Z`);
  for(let offset=0;offset<days;offset++){
    const dateKey=date.toISOString().slice(0,10);
    const first=generateDailyLayout(dateKey),second=generateDailyLayout(dateKey);
    if(!first){failures.push({dateKey,reason:'generation'});date.setUTCDate(date.getUTCDate()+1);continue;}
    if(signature(first)!==signature(second))failures.push({dateKey,reason:'non-deterministe'});
    const partial=first.pieces.filter(pieceIsPartiallyOutside);
    const touches=sideTouchPairs(first.pieces);
    let overlaps=0;
    for(let i=0;i<first.pieces.length;i++)for(let j=i+1;j<first.pieces.length;j++){
      if(edgeContactKind(pieceVertices(first.pieces[i]),pieceVertices(first.pieces[j]))==='overlap')overlaps++;
    }
    const rule=first.exceptionRule;
    counts[rule]=(counts[rule]||0)+1;
    const expectsPartial=rule==='partialOut'||rule==='both';
    const expectsTouch=rule==='sideTouch'||rule==='both';
    if(partial.length!==(expectsPartial?1:0))failures.push({dateKey,reason:'depassement',rule,count:partial.length});
    if(expectsTouch?touches.length<1:touches.length!==0)failures.push({dateKey,reason:'contact',rule,count:touches.length});
    if(overlaps)failures.push({dateKey,reason:'chevauchement',count:overlaps});
    if(dailyUnreachablePieces(first.pieces).length){
      const issue={dateKey,reason:'inaccessible'};
      // Défi historique volontairement conservé : il a donné lieu au succès
      // « Deux ondes de retard » et ne doit pas être régénéré différemment.
      (dateKey==='2026-08-05'?knownIssues:failures).push(issue);
    }
    if(rule==='both'&&partial.length&&touches.some(pair=>!pair.includes(partial[0].type)))counts.bothIndependent++;
    date.setUTCDate(date.getUTCDate()+1);
  }
  if(counts.both&&!counts.bothIndependent)failures.push({reason:'aucun-cas-double-independant'});
  return {ok:failures.length===0,checked:days,counts,knownIssues,failures};
};
window.runDailyLabGeneratorAudit=function(samples=80){
  const failures=[],counts={partialOut:0,sideTouch:0,both:0,blackBody:0,blackHole:0,wormhole:0,noBlack:0};
  const signature=layout=>JSON.stringify({types:layout?.types,exceptionRule:layout?.exceptionRule,exceptionType:layout?.exceptionType,touchTypes:layout?.touchTypes,pieces:layout?.pieces.map(piece=>({type:piece.type,center:piece.center,rotation:piece.rotation,flipped:piece.flipped}))});
  for(let index=0;index<samples;index++){
    const reference=dailyLabAuditReference(index);
    const first=generateDailyLabLayout(reference),second=generateDailyLabLayout(reference);
    if(!first){failures.push({reference,reason:'generation'});continue;}
    if(signature(first)!==signature(second))failures.push({reference,reason:'non-deterministe'});
    const physical=first.types.length;
    if(physical<5||physical>8)failures.push({reference,reason:'nombre-pieces',physical});
    const colorCounts={};
    first.types.forEach(type=>dailyLabColorKeys(type).forEach(color=>colorCounts[color]=(colorCounts[color]||0)+1));
    if(Object.values(colorCounts).some(count=>count>2))failures.push({reference,reason:'couleur',colorCounts});
    const black=[...new Set(first.types.filter(type=>DAILY_LAB_BLACK_TYPES.includes(type)))];
    if(black.length>1)failures.push({reference,reason:'mecanismes-noirs',black});
    if(first.types.filter(type=>type==='spaceWormhole').length===1)failures.push({reference,reason:'trou-de-ver-isole'});
    const whiteLarge=first.pieces.find(piece=>piece.type==='spaceWhiteLarge');
    if(whiteLarge&&(!dailyLabWhiteEdgeValid(whiteLarge)||dailyLabInsideStatus(whiteLarge).partial))failures.push({reference,reason:'grande-blanche'});
    if(first.pieces.some(piece=>['spaceBlackHole','spaceWormhole'].includes(piece.type)&&dailyLabInsideStatus(piece).partial))failures.push({reference,reason:'mecanisme-hors-grille'});
    counts[first.exceptionRule]++;
    if(black[0]==='onyx')counts.blackBody++;else if(black[0]==='spaceBlackHole')counts.blackHole++;else if(black[0]==='spaceWormhole')counts.wormhole++;else counts.noBlack++;
  }
  return {ok:failures.length===0,checked:samples,counts,failures};
};
const requestedLabAudit=new URLSearchParams(location.search).get('labAudit');
if(requestedLabAudit==='daily'||requestedLabAudit==='experimental'){
  setTimeout(()=>{
    const result=requestedLabAudit==='experimental'?window.runDailyLabGeneratorAudit(80):window.runDailyGeneratorAudit('2026-07-30',240);
    const output=document.createElement('pre');
    output.id='lab-audit-output';
    output.dataset.status=result.ok?'passed':'failed';
    output.textContent=JSON.stringify(result,null,2);
    document.body.replaceChildren(output);
  },0);
}

function randomizePlacement(){
  if(isEarthSky())state.earthSkyMineOnTop=Math.random()<.5;
  // Une génération Gemme perdue repart toujours des huit types de référence.
  // Elle ne dépend jamais du contenu mutable de la réserve précédente.
  const generatedMissingType=state.gameVariant==='lost'?TYPE_ORDER[Math.floor(Math.random()*TYPE_ORDER.length)]:null;
  const requestedTypes=generatedMissingType?TYPE_ORDER.filter(type=>type!==generatedMissingType):null;
  const layout = generateRandomLayout(isEarthSky()?500:60,requestedTypes);
  if(layout){
    state.history = [];
    resetHistoryDisclosure();
    state.labelColor = {top:{},bottom:{},left:{},right:{}};
    state.labelBounce = {top:{},bottom:{},left:{},right:{}};
    state.labelPair = {top:{},bottom:{},left:{},right:{}};
    state.labelPartner = {top:{},bottom:{},left:{},right:{}};
    state.labelExitMarker = {top:{},bottom:{},left:{},right:{}};
    state.cellUsed = {};
    state.traces = [];
    state.emptyMarks = [];
    state.coordDots = [];
    state.draftEmptyCells = {};
    state.pieces = state.gameVariant==='lost'?[...layout,newPiece(generatedMissingType)]:layout;
    if(state.gameVariant==='lost')state.missingType=state.pieces.find(piece=>!piece.center)?.type||null;
    saveState();
    renderAll();
    return true;
  }
  setTimeout(()=>void gameAlert("Je n'ai pas trouvé de disposition valide. Retente en cliquant à nouveau sur Aléatoire.",'Génération impossible'),60);
  return false;
}

// ---------------------------------------------------------------------
// GRILLE ALÉATOIRE — une grille secrète est générée, le joueur doit la retrouver.
// ---------------------------------------------------------------------
async function startSoloGame(explicitId,creatorRetry=0){
  const previousOptions={includeGray:state.includeGray,includeOnyx:state.includeOnyx,includeSapphire:state.includeSapphire};
  let gridId, secret, ranked;
  if(explicitId){
    const decoded = decodeGridId(explicitId);
    if(!decoded){
      showErrorToast("Identifiant invalide. Vérifie qu’il a été copié en entier.");
      return;
    }
    state.includeGray = decoded.includeGray;
    state.includeOnyx = decoded.includeOnyx;
    state.includeSapphire = decoded.includeSapphire;
    secret = decoded.pieces.map(p=> ({ id:'p'+(pieceIdSeq++), type:p.type, center:p.center, rotation:p.rotation, flipped:p.flipped }));
    if(computeInvalidPieceIds(secret).size>0){
      showErrorToast("Cet identifiant ne correspond à aucune grille valide.");
      return;
    }
    gridId = decoded.id;
    ranked = true;
  } else {
    // La génération classique ne doit jamais dépendre du mode précédent
    // (notamment après avoir quitté une partie « Gemme perdue »).
    secret = generateRandomLayout(60,classicTypes());
    if(!secret){
      setTimeout(()=>void gameAlert("Je n'ai pas réussi à générer une grille aléatoire. Réessaie.",'Génération impossible'),60);
      return;
    }
    gridId = encodeGridId(secret, state.includeGray, state.includeOnyx, state.includeSapphire);
    ranked = true;
  }
  let gridStatus={};
  try{
    gridStatus=await supabaseRpc('orapa_get_grid_status',{p_grid_id:gridId,p_session_token:currentPlayerAccount.session_token});
  }catch(e){
    console.warn('Statut de grille indisponible',e);
    showErrorToast('Impossible de vérifier cette grille. Vérifie ta connexion puis réessaie.');
    return;
  }
  if(gridStatus?.is_creator){
    if(!explicitId&&creatorRetry<20)return startSoloGame(null,creatorRetry+1);
    if(explicitId)Object.assign(state,previousOptions);
    openCreatorGridBlockedModal(gridId);
    return;
  }
  const gridAlias=await ensureGridAlias(gridId,'classic');
  const unrankedReason=gridStatus?.creator_protected?'creator_protected':(gridStatus?.already_played?'already_played':null);
  const attemptStart=await prepareNewActiveAttempt({kind:'classic',reference:gridId,context:{}},!unrankedReason);
  if(!attemptStart.ok){if(explicitId)Object.assign(state,previousOptions);if(attemptStart.resume&&attemptStart.attempt)await resumeServerAttempt(attemptStart.attempt);return;}
  setHintMode(false);
  state.mode = 'solo';
  state.gameVariant='classic';state.missingType=null;state.selectedMissingType=null;state.placementBonus=false;
  state.started = false;
  state.secretPieces = secret;
  state.pieces = freshPieceSet();
  state.gridId = gridId;
  state.gridAlias = gridAlias;
  state.gridRanked = ranked && !unrankedReason;
  state.gridUnrankedReason = unrankedReason;
  state.soloAttempts = 0;
  state.soloOver = false;
  state.soloResult = null;
  state.soloShowGuess = true;
  state.soloShowSecret = true;
  state.moveCost = 0;
  state.firstActionTime = null;
  state.finalTimeMs = null;
  state.rayCount = 0;
  state.coordCount = 0;
  lastScoreResult = null;
  state.isDaily = false;
  state.dailyDate = null;
  state.dailyKind = null;
  state.history = [];
  resetHistoryDisclosure();
  state.labelColor = {top:{},bottom:{},left:{},right:{}};
  state.labelBounce = {top:{},bottom:{},left:{},right:{}};
  state.labelPair = {top:{},bottom:{},left:{},right:{}};
  state.labelPartner = {top:{},bottom:{},left:{},right:{}};
  state.labelExitMarker = {top:{},bottom:{},left:{},right:{}};
  state.cellUsed = {};
  state.traces = [];
  state.emptyMarks = [];
  state.coordDots = [];
  state.draftEmptyCells = {};
  applyActiveAttemptProgress(attemptStart.attempt);
  saveState();
  document.body.classList.remove('solo-menu-open');
  showGame();
  renderAll();
  if(unrankedReason==='creator_protected') setTimeout(()=>void gameAlert('Vous avez créé cette grille récemment. Vous pouvez jouer normalement, mais votre score ne sera pas ajouté au classement pour le moment.','Grille non classée'),60);
  else if(unrankedReason==='already_played') setTimeout(openAlreadyPlayedGridModal,60);
}
async function startSpaceSoloGame(explicitId,creatorRetry=0){
  let secret,gridId;
  const previousVariant=state.gameVariant,previousBlackHole=state.includeBlackHole,previousWormhole=state.includeWormhole;
  state.gameVariant='space';
  if(explicitId){
    const decoded=decodeGridId(explicitId);
    if(!decoded||decoded.variant!=='space'){state.gameVariant=previousVariant;showErrorToast('Cet identifiant ne correspond pas à une grille Orapa Space.');return;}
    state.includeBlackHole=decoded.includeBlackHole;
    state.includeWormhole=!!decoded.includeWormhole;
    secret=decoded.pieces.map(piece=>({...piece,id:'p'+pieceIdSeq++,center:{...piece.center}}));gridId=decoded.id;
    if(computeInvalidPieceIds(secret).size){state.gameVariant=previousVariant;showErrorToast('Cet identifiant ne correspond à aucune grille Orapa Space valide.');return;}
  }else{
    secret=generateRandomLayout(180,spaceTypes());
    if(!secret){state.gameVariant=previousVariant;await gameAlert("Je n'ai pas réussi à générer une grille Orapa Space. Réessaie.",'Génération impossible');return;}
    gridId=encodeSpaceGridId(secret,state.includeBlackHole,state.includeWormhole);
  }
  let status={};
  try{status=await supabaseRpc('orapa_get_space_grid_status',{p_grid_id:gridId,p_session_token:currentPlayerAccount?.session_token||''});}
  catch(error){console.warn('Statut Orapa Space indisponible',error);state.gameVariant=previousVariant;state.includeBlackHole=previousBlackHole;state.includeWormhole=previousWormhole;showErrorToast('Impossible de vérifier cette grille. Vérifie ta connexion puis réessaie.');return;}
  if(status?.is_creator){
    if(!explicitId&&creatorRetry<20)return startSpaceSoloGame(null,creatorRetry+1);
    state.gameVariant=previousVariant;state.includeBlackHole=previousBlackHole;state.includeWormhole=previousWormhole;openCreatorGridBlockedModal(gridId);return;
  }
  const gridAlias=await ensureGridAlias(gridId,'space');
  const attemptStart=await prepareNewActiveAttempt({kind:'space',reference:gridId,context:{has_black_hole:!!state.includeBlackHole,has_wormhole:!!state.includeWormhole}},!status?.already_played);
  if(!attemptStart.ok){state.gameVariant=previousVariant;state.includeBlackHole=previousBlackHole;state.includeWormhole=previousWormhole;if(attemptStart.resume&&attemptStart.attempt)await resumeServerAttempt(attemptStart.attempt);return;}
  setHintMode(false);
  Object.assign(state,{mode:'solo',gameVariant:'space',started:false,secretPieces:secret,pieces:spaceTypes().map(type=>newPiece(type)),gridId,gridAlias,gridRanked:!status?.already_played,gridUnrankedReason:status?.already_played?'already_played':null,soloAttempts:0,soloOver:false,soloResult:null,soloShowGuess:true,soloShowSecret:true,moveCost:0,firstActionTime:null,finalTimeMs:null,rayCount:0,coordCount:0,isDaily:false,dailyDate:null,history:[],labelColor:{top:{},bottom:{},left:{},right:{}},labelBounce:{top:{},bottom:{},left:{},right:{}},labelPair:{top:{},bottom:{},left:{},right:{}},labelPartner:{top:{},bottom:{},left:{},right:{}},labelExitMarker:{top:{},bottom:{},left:{},right:{}},cellUsed:{},traces:[],emptyMarks:[],occupiedMarks:[],coordDots:[],draftEmptyCells:{}});
  resetHistoryDisclosure();
  applyActiveAttemptProgress(attemptStart.attempt);
  lastScoreResult=null;saveState();document.body.classList.remove('solo-menu-open');showGame();renderAll();
  if(status?.already_played)setTimeout(openAlreadyPlayedGridModal,60);
}

async function startEarthSkySoloGame(explicitId=null,creatorRetry=0){
  const previous={variant:state.gameVariant,mineOnTop:state.earthSkyMineOnTop};
  let decoded=null,secret=null,gridId=null;
  state.gameVariant='earthSky';
  if(explicitId){
    decoded=decodeGridId(explicitId);
    if(!decoded||decoded.variant!=='earthSky'){Object.assign(state,{gameVariant:previous.variant,earthSkyMineOnTop:previous.mineOnTop});showErrorToast('Cet identifiant ne correspond pas à une grille Terre et Ciel.');return;}
    Object.assign(state,{includeGray:decoded.includeGray,includeOnyx:decoded.includeOnyx,includeSapphire:decoded.includeSapphire,includeBlackHole:decoded.includeBlackHole,includeWormhole:!!decoded.includeWormhole,earthSkyMineOnTop:decoded.earthSkyMineOnTop});
    secret=decoded.pieces.map(piece=>({...piece,id:'p'+pieceIdSeq++,center:{...piece.center}}));gridId=decoded.id;
  }else{
    state.earthSkyMineOnTop=Math.random()<.5;
    secret=generateRandomLayout(500,earthSkyTypes());
    if(!secret){Object.assign(state,{gameVariant:previous.variant,earthSkyMineOnTop:previous.mineOnTop});await gameAlert("Je n'ai pas réussi à générer une double grille valide. Réessaie.",'Génération impossible');return;}
    gridId=encodeEarthSkyGridId(secret);
  }
  if(computeInvalidPieceIds(secret).size){Object.assign(state,{gameVariant:previous.variant,earthSkyMineOnTop:previous.mineOnTop});showErrorToast('Cette double grille n’est pas valide.');return;}
  let status={};
  try{status=await supabaseRpc('orapa_get_earth_sky_grid_status',{p_grid_id:gridId,p_session_token:currentPlayerAccount?.session_token||''});}
  catch(error){console.warn('Statut Terre et Ciel indisponible',error);Object.assign(state,{gameVariant:previous.variant,earthSkyMineOnTop:previous.mineOnTop});showErrorToast('Impossible de vérifier cette grille. Vérifie ta connexion puis réessaie.');return;}
  if(status?.is_creator){
    if(!explicitId&&creatorRetry<20)return startEarthSkySoloGame(null,creatorRetry+1);
    Object.assign(state,{gameVariant:previous.variant,earthSkyMineOnTop:previous.mineOnTop});openCreatorGridBlockedModal(gridId);return;
  }
  const gridAlias=await ensureGridAlias(gridId,'earthSky');
  const attemptStart=await prepareNewActiveAttempt({kind:'earthSky',reference:gridId,context:{mine_on_top:state.earthSkyMineOnTop!==false,option_flags:earthSkyOptionFlags()}},!status?.already_played);
  if(!attemptStart.ok){Object.assign(state,{gameVariant:previous.variant,earthSkyMineOnTop:previous.mineOnTop});if(attemptStart.resume&&attemptStart.attempt)await resumeServerAttempt(attemptStart.attempt);return;}
  setHintMode(false);
  Object.assign(state,{mode:'solo',gameVariant:'earthSky',started:false,secretPieces:secret,pieces:earthSkyTypes().map(type=>newPiece(type)),gridId,gridAlias,gridRanked:!status?.already_played,gridUnrankedReason:status?.already_played?'already_played':null,soloAttempts:0,soloOver:false,soloResult:null,soloShowGuess:true,soloShowSecret:true,moveCost:0,firstActionTime:null,finalTimeMs:null,rayCount:0,coordCount:0,isDaily:false,dailyDate:null,history:[],labelColor:{top:{},bottom:{},left:{},right:{}},labelBounce:{top:{},bottom:{},left:{},right:{}},labelPair:{top:{},bottom:{},left:{},right:{}},labelPartner:{top:{},bottom:{},left:{},right:{}},labelExitMarker:{top:{},bottom:{},left:{},right:{}},cellUsed:{},traces:[],emptyMarks:[],occupiedMarks:[],coordDots:[],draftEmptyCells:{}});
  resetHistoryDisclosure();
  applyActiveAttemptProgress(attemptStart.attempt);
  lastScoreResult=null;saveState();closeSoloChoiceModal();showGame();renderAll();
  if(status?.already_played)setTimeout(openAlreadyPlayedGridModal,60);
}

async function startLostGame(explicitId=null,creatorRetry=0){
  // La génération et la validation doivent toujours s'effectuer dans le contexte
  // Gemme perdue : après Terre et Ciel, conserver le mode précédent donnait
  // à tort une hauteur de 16 lignes aux coordonnées encodées.
  const previous={variant:state.gameVariant,includeGray:state.includeGray,includeOnyx:state.includeOnyx,includeSapphire:state.includeSapphire};
  Object.assign(state,{gameVariant:'lost',includeGray:true,includeOnyx:true,includeSapphire:true});
  const restorePrevious=()=>Object.assign(state,{gameVariant:previous.variant,includeGray:previous.includeGray,includeOnyx:previous.includeOnyx,includeSapphire:previous.includeSapphire});
  let decoded=null,secret=null,gridId=null,missingType=null;
  if(explicitId){
    decoded=decodeGridId(explicitId);
    if(!decoded||decoded.variant!=='lost'){restorePrevious();showErrorToast('Cet identifiant ne correspond pas à une grille Gemme perdue.');return;}
    secret=decoded.pieces.map(p=>({id:'p'+(pieceIdSeq++),type:p.type,center:{...p.center},rotation:p.rotation,flipped:p.flipped}));
    missingType=decoded.missingType;gridId=decoded.id;
  }else{
    missingType=TYPE_ORDER[Math.floor(Math.random()*TYPE_ORDER.length)];
    secret=generateRandomLayout(100,TYPE_ORDER.filter(type=>type!==missingType));
    if(!secret){restorePrevious();showErrorToast('Impossible de générer cette grille. Réessaie.');return;}
    gridId=encodeLostGridId(secret,missingType);
  }
  if(computeInvalidPieceIds(secret).size>0){restorePrevious();showErrorToast('Cet identifiant ne correspond à aucune grille valide.');return;}
  let gridStatus={};
  try{gridStatus=await supabaseRpc('orapa_get_lost_grid_status',{p_grid_id:gridId,p_session_token:currentPlayerAccount?.session_token||''});}
  catch(error){console.warn('Statut Gemme perdue indisponible',error);if(explicitId){restorePrevious();showErrorToast('Impossible de vérifier cette grille.');return;}}
  if(gridStatus?.is_creator){
    if(!explicitId&&creatorRetry<24)return startLostGame(null,creatorRetry+1);
    restorePrevious();openCreatorGridBlockedModal(gridId);return;
  }
  const gridAlias=await ensureGridAlias(gridId,'lost');
  const attemptStart=await prepareNewActiveAttempt({kind:'lost',reference:gridId,context:{}},!gridStatus?.already_played);
  if(!attemptStart.ok){restorePrevious();if(attemptStart.resume&&attemptStart.attempt)await resumeServerAttempt(attemptStart.attempt);return;}
  setHintMode(false);
  state.mode='solo';state.gameVariant='lost';state.started=false;state.includeGray=true;state.includeOnyx=true;state.includeSapphire=true;
  state.secretPieces=secret;state.pieces=TYPE_ORDER.map(type=>newPiece(type));state.missingType=missingType;state.selectedMissingType=null;state.placementBonus=false;
  state.gridId=gridId;state.gridAlias=gridAlias;state.gridRanked=!gridStatus?.already_played;state.gridUnrankedReason=gridStatus?.already_played?'already_played':null;
  state.soloAttempts=0;state.soloOver=false;state.soloResult=null;state.soloShowGuess=true;state.soloShowSecret=true;state.moveCost=0;state.firstActionTime=null;state.finalTimeMs=null;state.rayCount=0;state.coordCount=0;lastScoreResult=null;state.isDaily=false;state.dailyDate=null;state.history=[];resetHistoryDisclosure();state.labelColor={top:{},bottom:{},left:{},right:{}};state.labelBounce={top:{},bottom:{},left:{},right:{}};state.labelPair={top:{},bottom:{},left:{},right:{}};state.labelPartner={top:{},bottom:{},left:{},right:{}};state.labelExitMarker={top:{},bottom:{},left:{},right:{}};state.cellUsed={};state.traces=[];state.emptyMarks=[];state.occupiedMarks=[];state.coordDots=[];state.draftEmptyCells={};
  applyActiveAttemptProgress(attemptStart.attempt);
  saveState();closeSoloChoiceModal();showGame();renderAll();
  if(gridStatus?.already_played)setTimeout(openAlreadyPlayedGridModal,60);
}

function dailyStatusToday(kind='classic'){
  const dateKey = parisDateKey();
  const attempt = loadDailyAttempt(kind);
  const accountKey=dailyAttemptAccountKey();
  const localAttempt=attempt && attempt.date===dateKey
    && (attempt.accountId===accountKey || (!attempt.accountId && accountKey==='local')) ? attempt : null;
  const cache=kind==='remix'?remoteDailyRemixStatusCache:remoteDailyStatusCache;
  const remoteAttempt=cache?.dateKey===dateKey && cache.accountKey===accountKey ? cache.attempt : null;
  const currentAttempt=localAttempt||remoteAttempt;
  return {dateKey,kind,alreadyPlayed:!!currentAttempt,attempt:currentAttempt,canReview:!!loadDailyFinalSnapshot(dateKey,kind)};
}
async function refreshDailyStatusFromSupabase(force=false,kind='classic'){
  if(!currentPlayerAccount?.session_token) return dailyStatusToday(kind);
  const dateKey=parisDateKey(),accountKey=dailyAttemptAccountKey();
  const cache=kind==='remix'?remoteDailyRemixStatusCache:remoteDailyStatusCache;
  if(!force && cache?.dateKey===dateKey && cache.accountKey===accountKey && Date.now()-cache.checkedAt<30000){
    return dailyStatusToday(kind);
  }
  const existing=kind==='remix'?remoteDailyRemixStatusPromise:remoteDailyStatusPromise;
  if(existing)return existing;
  const promise=(async()=>{
    const response=await supabaseRpc(kind==='remix'?'orapa_my_daily_remix_history':'orapa_my_daily_history',{p_session_token:currentPlayerAccount.session_token,p_limit:1,p_offset:0});
    const row=(Array.isArray(response)?response:[]).find(item=>String(item.daily_date).slice(0,10)===dateKey);
    const next={
      dateKey,accountKey,checkedAt:Date.now(),
      attempt:row?{date:dateKey,result:row.abandoned?'abandoned':(row.success?'win':'lose'),accountId:accountKey,source:'supabase'}:null
    };
    if(kind==='remix')remoteDailyRemixStatusCache=next;else remoteDailyStatusCache=next;
    return dailyStatusToday(kind);
  })();
  if(kind==='remix')remoteDailyRemixStatusPromise=promise;else remoteDailyStatusPromise=promise;
  try{return await promise;}finally{if(kind==='remix')remoteDailyRemixStatusPromise=null;else remoteDailyStatusPromise=null;}
}
function formatDailyDate(dateKey){
  const match=String(dateKey||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(dateKey||'');
}
function reviewDailyFinalGrid(dateKey,kind='classic'){
  const snapshot=loadDailyFinalSnapshot(dateKey,kind);
  if(!snapshot){ showErrorToast('La grille finale n’est plus disponible sur ce navigateur.'); return; }
  state=JSON.parse(JSON.stringify(snapshot.state));
  lastScoreResult=snapshot.lastScoreResult?JSON.parse(JSON.stringify(snapshot.lastScoreResult)):null;
  pieceIdSeq=1+state.pieces.concat(state.secretPieces||[]).reduce((max,piece)=>Math.max(max,parseInt((piece.id||'p0').slice(1))||0),0);
  saveState();
  closeSoloChoiceModal();
  showGame();
  renderAll();
}
function openCompletedDailyStatus(status){
  if(status?.attempt?.result==='abandoned'){showToast('Cette tentative a été abandonnée.');return;}
  if(status?.canReview){reviewDailyFinalGrid(status.dateKey,status.kind||'classic');return;}
  showToast('Ce défi a été terminé sur un autre navigateur.');
}
async function startDailyChallenge(resumeAttempt=null){
  const dailyStatus=resumeAttempt?{dateKey:resumeAttempt.reference,alreadyPlayed:false,attempt:null}:dailyStatusToday();
  const { dateKey, alreadyPlayed } = dailyStatus;
  if(!resumeAttempt&&alreadyPlayed){
    openCompletedDailyStatus(dailyStatus);
    return;
  }
  if(!resumeAttempt&&!await verifyTriforcePrerequisite(true)) return;
  if(!await ensureCurrentAppVersion(true,true)) return;
  const daily = generateDailyLayout(dateKey);
  if(!daily){
    setTimeout(()=>void gameAlert("Je n'ai pas réussi à générer le défi du jour. Réessaie plus tard.",'Génération impossible'),60);
    return;
  }
  const optionMask=(daily.flags.gray?1:0)+(daily.flags.onyx?2:0)+(daily.flags.sapphire?4:0);
  if(resumeAttempt)activeAttempt=resumeAttempt;
  const attemptStart=resumeAttempt?{ok:true,attempt:resumeAttempt,resumed:true}:await prepareNewActiveAttempt({kind:'daily',reference:dateKey,context:{option_mask:optionMask}},true);
  if(!attemptStart.ok){
    if(attemptStart.reason==='already_played'){
      const status=await refreshDailyStatusFromSupabase(true);
      openCompletedDailyStatus(status);
    }else if(attemptStart.reason==='triforce_required')openTriforcePrerequisiteModal(false);
    else if(attemptStart.resume&&attemptStart.attempt)await resumeServerAttempt(attemptStart.attempt);
    return;
  }
  setHintMode(false);
  state.includeGray = daily.flags.gray;
  state.includeOnyx = daily.flags.onyx;
  state.includeSapphire = daily.flags.sapphire;
  state.mode = 'solo';
  state.gameVariant='classic';state.missingType=null;state.selectedMissingType=null;state.placementBonus=false;
  state.started = false;
  state.secretPieces = daily.pieces;
  state.pieces = freshPieceSet();
  state.gridId = null;
  state.gridRanked = false;
  state.isDaily = true;
  state.dailyDate = dateKey;
  state.dailyKind = 'classic';
  state.dailyAlreadyRecorded = false;
  state.soloAttempts = 0;
  state.soloOver = false;
  state.soloResult = null;
  state.soloShowGuess = true;
  state.soloShowSecret = true;
  state.moveCost = 0;
  state.firstActionTime = null;
  state.finalTimeMs = null;
  state.rayCount = 0;
  state.coordCount = 0;
  lastScoreResult = null;
  state.history = [];
  resetHistoryDisclosure();
  state.labelColor = {top:{},bottom:{},left:{},right:{}};
  state.labelBounce = {top:{},bottom:{},left:{},right:{}};
  state.labelPair = {top:{},bottom:{},left:{},right:{}};
  state.labelPartner = {top:{},bottom:{},left:{},right:{}};
  state.labelExitMarker = {top:{},bottom:{},left:{},right:{}};
  state.cellUsed = {};
  state.traces = [];
  state.emptyMarks = [];
  state.coordDots = [];
  state.draftEmptyCells = {};
  applyActiveAttemptProgress(attemptStart.attempt);
  saveState();
  document.body.classList.remove('solo-menu-open');
  showGame();
  renderAll();
}
async function startDailyLabChallenge(resumeAttempt=null){
  const dateKey=resumeAttempt?.reference||parisDateKey();
  const normalized=dailyRemixReference(dateKey);
  const layout=generateDailyLabLayout(normalized);
  if(!layout)return {ok:false,reason:'generation'};
  if(resumeAttempt)activeAttempt=resumeAttempt;
  const attemptStart=resumeAttempt?{ok:true,attempt:resumeAttempt,resumed:true}:await prepareNewActiveAttempt({kind:'dailyRemix',reference:dateKey,context:dailyRemixContext(layout)},true);
  if(!attemptStart.ok){
    if(attemptStart.reason==='already_played')openCompletedDailyStatus(await refreshDailyStatusFromSupabase(true,'remix'));
    else if(attemptStart.reason==='remix_prerequisites_required')openDailyRemixPrerequisiteModal(false);
    else if(attemptStart.resume&&attemptStart.attempt)await resumeServerAttempt(attemptStart.attempt);
    return attemptStart;
  }
  setHintMode(false);
  Object.assign(state,{
    mode:'solo',gameVariant:'dailyLab',started:false,secretPieces:layout.pieces,
    labReference:normalized,labTypes:layout.types.slice(),labExceptionRule:layout.exceptionRule,
    labExceptionType:layout.exceptionType,labTouchTypes:layout.touchTypes.slice(),
    pieces:layout.types.map(type=>newPiece(type)),gridId:null,gridAlias:null,gridRanked:false,
    gridUnrankedReason:null,soloAttempts:0,soloOver:false,soloResult:null,dailyAlreadyRecorded:false,
    soloShowGuess:true,soloShowSecret:true,moveCost:0,firstActionTime:null,finalTimeMs:null,
    rayCount:0,coordCount:0,isDaily:true,dailyDate:dateKey,dailyKind:'remix',history:[],
    labelColor:{top:{},bottom:{},left:{},right:{}},labelBounce:{top:{},bottom:{},left:{},right:{}},
    labelPair:{top:{},bottom:{},left:{},right:{}},labelPartner:{top:{},bottom:{},left:{},right:{}},
    labelExitMarker:{top:{},bottom:{},left:{},right:{}},cellUsed:{},traces:[],emptyMarks:[],occupiedMarks:[],coordDots:[],draftEmptyCells:{}
  });
  state.includeGray=layout.types.includes('gray');
  state.includeOnyx=layout.types.includes('onyx');
  state.includeSapphire=layout.types.includes('sapphire');
  state.includeBlackHole=layout.types.includes('spaceBlackHole');
  state.includeWormhole=layout.types.includes('spaceWormhole');
  activeAttempt=attemptStart.attempt;lastScoreResult=null;resetHistoryDisclosure();applyActiveAttemptProgress(attemptStart.attempt);saveState();
  closeSoloChoiceModal();document.body.classList.remove('solo-menu-open');showGame();renderAll();
  return {ok:true};
}
function polygonVertexSetsMatch(vA,vB,tol=1e-3){
  if(vA.length !== vB.length) return false;
  const used = new Array(vB.length).fill(false);
  for(const va of vA){
    let found = false;
    for(let i=0;i<vB.length;i++){
      if(used[i]) continue;
      if(Math.abs(va.x-vB[i].x)<tol && Math.abs(va.y-vB[i].y)<tol){ used[i]=true; found=true; break; }
    }
    if(!found) return false;
  }
  return true;
}
function polygonsMatch(pA,pB,tol=1e-3){
  if(window.OrapaEngine)return window.OrapaEngine.polygonsMatch(pieceVertices(pA),pieceVertices(pB),tol);
  return polygonVertexSetsMatch(pieceVertices(pA),pieceVertices(pB),tol);
}
function cross2(a,b,c){
  return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
}
function normalizedClippedPieceVertices(piece,tol=1e-7){
  const board=ensureCCW([{x:0,y:0},{x:COLS,y:0},{x:COLS,y:ROWS},{x:0,y:ROWS}]);
  let vertices=clipPolygon(ensureCCW(pieceVertices(piece)),board);
  vertices=vertices.filter((point,index)=>{
    const previous=vertices[(index+vertices.length-1)%vertices.length];
    return Math.hypot(point.x-previous.x,point.y-previous.y)>tol;
  });
  let changed=true;
  while(changed&&vertices.length>2){
    changed=false;
    vertices=vertices.filter((point,index)=>{
      const previous=vertices[(index+vertices.length-1)%vertices.length];
      const next=vertices[(index+1)%vertices.length];
      const collinear=Math.abs(cross2(previous,point,next))<=tol;
      if(collinear)changed=true;
      return !collinear;
    });
  }
  return vertices;
}
function visiblePolygonsMatch(pA,pB,tol=1e-3){
  return polygonVertexSetsMatch(normalizedClippedPieceVertices(pA),normalizedClippedPieceVertices(pB),tol);
}
function pieceGroupsMatch(secretPieces,guessPieces,compare){
  if(secretPieces.length!==guessPieces.length)return false;
  const unmatched=guessPieces.slice();
  for(const secret of secretPieces){
    const matchIndex=unmatched.findIndex(guess=>compare(secret,guess));
    if(matchIndex<0)return false;
    unmatched.splice(matchIndex,1);
  }
  return true;
}
function evaluateGuess(){
  const compare=(state.isDaily||isDailyLab())?visiblePolygonsMatch:polygonsMatch;
  for(const type of new Set(allTypes())){
    const secrets=state.secretPieces.filter(piece=>piece.type===type);
    const guesses=state.pieces.filter(piece=>piece.type===type&&piece.center);
    if(!pieceGroupsMatch(secrets,guesses,compare))return false;
  }
  return true;
}
let lastScoreResult = null;
function currentEntryForDisplay(){
  return {
    name: (lastScoreResult && lastScoreResult.entry.name) || currentPlayerAccount?.display_name || 'Anonyme',
    cost: state.moveCost||0,
    timeMs: state.finalTimeMs||0,
    rayCount: state.rayCount||0,
    coordCount: state.coordCount||0,
    gridId: state.gridId,
    isDaily: state.isDaily,
    gameVariant:state.gameVariant||'classic',
    placementBonus:!!state.placementBonus,
    dailyDate: state.dailyDate,
    dailyKind: state.dailyKind||'classic',
    success: state.soloResult==='win',
    firstTry: state.soloResult==='win'&&state.soloAttempts===0,
    date: (lastScoreResult && lastScoreResult.entry.date) || Date.now()
  };
}
function localDateKey(value){
  const date=new Date(value||Date.now());
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function myludoGameIdForEntry(entry,preferences){
  if(entry.gameVariant==='street')return preferences.street_game_id;
  if(entry.gameVariant==='space')return 89980;
  if(entry.isDaily)return entry.dailyKind==='remix'?preferences.daily_remix_game_id:preferences.daily_game_id;
  if(entry.gameVariant==='lost')return preferences.lost_game_id;
  if(entry.gameVariant==='earthSky')return preferences.earth_sky_game_id;
  return preferences.challenge_game_id;
}
function myludoPayloadForEntry(entry,preferences,providedOptionSource=null){
  const decoded=entry.gridId?decodeGridId(entry.gridId):null;
  const optionSource=providedOptionSource||decoded||entry;
  const gameId=myludoGameIdForEntry(entry,preferences);
  return {
    schemaVersion:1,
    source:'orapa-mine',
    gameId,
    gameVariant:entry.gameVariant||'classic',
    isDaily:!!entry.isDaily,
    dedupeReference:entry.isDaily?`daily:${entry.dailyKind==='street'?'street':entry.dailyKind==='remix'?'remix':'classic'}:${entry.dailyDate||localDateKey(entry.date)}`:(publicGridId(entry.gridId)||''),
    solo:true,
    online:true,
    win:!!entry.success,
    playerName:preferences.player_mode==='custom'?preferences.custom_player_name:'',
    resultPlayerName:String(entry.name||''),
    score:preferences.fill_score?Number(entry.cost||0):null,
    date:localDateKey(entry.date),
    durationMinutes:Math.max(1,Math.round(Number(entry.timeMs||0)/60000)),
    location:preferences.location_mode==='custom'?preferences.custom_location:'Orapa-Mine',
    excludeFromStatistics:!!preferences.exclude_from_statistics,
    autoSubmit:!!preferences.auto_submit,
    duplicateDetection:preferences.duplicate_detection!==false,
    comment:formatShareText(entry),
    options:{
      diamond:!!optionSource.includeGray,
      blackBody:!!optionSource.includeOnyx,
      sapphire:!!optionSource.includeSapphire,
      blackHole:!!optionSource.includeBlackHole,
      wormhole:!!optionSource.includeWormhole
    }
  };
}
function currentMyludoPayload(preferences){
  const entry=currentEntryForDisplay();
  const decoded=state.gridId?decodeGridId(state.gridId):null;
  return myludoPayloadForEntry(entry,preferences,decoded||state);
}
document.addEventListener('orapa:myludo-request',async()=>{
  if(document.body.classList.contains('street-open'))return;
  if(!state.soloOver||!state.soloResult||state.gridUnrankedReason==='already_played')return;
  let preferences=normalizeMyludoPreferences(DEFAULT_MYLUDO_PREFERENCES);
  try{preferences=await loadMyludoPreferences();}catch(error){console.error('Chargement des options Myludo impossible :',error);}
  document.dispatchEvent(new CustomEvent('orapa:myludo-result',{detail:JSON.stringify(currentMyludoPayload(preferences))}));
});
document.addEventListener('orapa:myludo-history-request',async event=>{
  try{
    const entry=JSON.parse(decodeURIComponent(String(event.detail||'')));
    if(!entry||(!entry.gridId&&!entry.isDaily))throw new Error('Partie historique invalide');
    let preferences=normalizeMyludoPreferences(DEFAULT_MYLUDO_PREFERENCES);
    try{preferences=await loadMyludoPreferences();}catch(error){console.error('Chargement des options Myludo impossible :',error);}
    document.dispatchEvent(new CustomEvent('orapa:myludo-result',{detail:JSON.stringify(myludoPayloadForEntry(entry,preferences))}));
  }catch(error){
    console.error('Préparation de la partie historique Myludo impossible :',error);
  }
});
function openVictoryModal(){
  const entry = currentEntryForDisplay();
  const won = state.soloResult==='win';
  $('#resultModalTitle').textContent = won ? '🏆 Victoire !' : '💥 Défaite';
  $('#victoryMessage').textContent = won
    ? (isDailyLab()?'Tu as retrouvé la disposition exacte des gemmes et des astres !':(state.gameVariant==='lost'?(state.placementBonus?'Tu as identifié la gemme perdue et reconstitué toute la grille !':'Tu as identifié la gemme perdue !'):(state.gameVariant==='space'?'Tu as retrouvé la disposition exacte des planètes !':(isEarthSky()?'Tu as retrouvé la disposition exacte des gemmes et des astres !':'Tu as retrouvé la disposition exacte !'))))
    : ((state.isDaily||isDailyLab())
      ? 'Solution incorrecte : la grille secrète est révélée ci-dessous.'
      : (state.gameVariant==='lost'
        ? 'La gemme sélectionnée n’était pas la gemme perdue : la grille secrète est révélée ci-dessous.'
        : `La seconde proposition est incorrecte : ${state.gameVariant==='space'?'la carte spatiale':(isEarthSky()?'la double grille':'la grille secrète')} est révélée ci-dessous.`));
  $('#victoryScoreLine').textContent = formatScoreLine(entry);
  $('#victoryRankLine').textContent = lastScoreResult?.alreadyPlayed
    ? 'Ce défi avait déjà été terminé avec ce compte sur un autre appareil. Cette tentative n’a pas été enregistrée.'
    : (lastScoreResult && lastScoreResult.madeList
      ? `Classé #${lastScoreResult.rank} dans « ${lastScoreResult.key} »`
      : (state.isDaily ? '' : (state.gridUnrankedReason==='creator_protected'
      ? '⭐ Cette grille est la vôtre et ne peut pas être résolue avec ce compte.'
      : '')));
  $('#victoryGridId').textContent = state.isDaily ? `Défi du jour ${isDailyRemix()?'remix':'classique'} (${formatDailyDate(state.dailyDate)})` : `${state.gameVariant==='lost'?'Gemme perdue · ':(state.gameVariant==='space'?'Orapa Space · ':(isEarthSky()?'Terre et Ciel · ':''))}${publicGridId(state.gridId)||''}`;
  $('#btnVictoryGridRanking').style.display=(state.isDaily||state.gridId)?'':'none';
  const resultAlreadyRecorded=state.gridUnrankedReason==='already_played';
  $('#btnVictoryCopySummary').style.display=resultAlreadyRecorded?'none':'';
  $('#btnVictoryCopyId').style.display=state.isDaily?'none':'';
  $('#btnVictorySolo').style.display=state.isDaily?'':'none';
  $('#btnVictoryCopyId').textContent='📋 Copier ID';
  $('#victoryActions').dataset.orapaMyludoResult=resultAlreadyRecorded?'false':'true';
  document.dispatchEvent(new Event('orapa:myludo-buttons-refresh'));
  $('#victoryModal').classList.add('open');
}
async function proposeSolution(){
  if(state.mode!=='solo' || state.soloOver) return;
  if(tutorialActive){tutorialPropose();return;}
  if(state.gameVariant==='lost'){openLostSolutionModal();return;}
  if(!await refreshCurrentActiveAttemptProgress()){
    if(activeAttemptRefreshIssue==='completed_elsewhere')await leaveCompletedDailyAttempt('Ce défi a déjà été terminé avec ce compte sur un autre appareil. La proposition affichée sur ce navigateur ne peut plus être envoyée.');
    else if(activeAttemptRefreshIssue==='missing')showErrorToast('Cette tentative n’est plus active sur le serveur. Retourne à l’accueil pour choisir une grille.');
    return;
  }
  if(state.pieces.some(piece=>!piece.center)) return;
  const correct=evaluateGuess();
  if(correct){
    state.soloOver=true; state.soloResult='win';
    const elapsedMs=state.firstActionTime?(Date.now()-state.firstActionTime):0; state.finalTimeMs=elapsedMs;
    if(state.isDaily){
      const identity=await requestDailyIdentity();
      if(!identity){ state.soloOver=false; state.soloResult=null; return; }
      const candidate={...currentEntryForDisplay(),name:identity.name||'Invité',success:true,gridId:null,isDaily:true,dailyDate:state.dailyDate};
      candidate.dailyKind=state.dailyKind||'classic';
      const globalResult=identity.saveGlobal!==false?(isDailyRemix()?await submitGlobalDailyRemixScore(candidate,identity):await submitGlobalDailyScore(candidate,identity)):null;
      state.dailyAlreadyRecorded=globalResult?.accepted===false&&globalResult?.reason==='already_played';
      if(state.dailyAlreadyRecorded){
        lastScoreResult={key:`Défi du jour ${isDailyRemix()?'remix':'classique'}`,entry:candidate,rank:null,madeList:false,alreadyPlayed:true};
      }else{
        const daily=recordDailyScore(identity.name||'Invité',state.dailyDate,true,elapsedMs,state.dailyKind||'classic');
        const globalRank=Number(globalResult?.rank);
        const hasGlobalRank=globalResult?.accepted===true&&Number.isInteger(globalRank)&&globalRank>0;
        lastScoreResult={key:`Défi du jour ${isDailyRemix()?'remix':'classique'}`,entry:{...daily.entry,gridId:null,isDaily:true,dailyDate:state.dailyDate,dailyKind:state.dailyKind||'classic'},rank:hasGlobalRank?globalRank:null,madeList:hasGlobalRank};
      }
      saveDailyAttempt({date:state.dailyDate,result:'win',accountId:dailyAttemptAccountKey()},state.dailyKind||'classic');
    }else if(state.gridRanked){
      const identity=await requestGridIdentity();
      if(!identity){ state.soloOver=false; state.soloResult=null; return; }
      lastScoreResult={key:'classement global de la grille',entry:{...currentEntryForDisplay(),name:identity.name||'Invité'},rank:null,madeList:false};
      if(identity.saveGlobal!==false){
        const globalResult=state.gameVariant==='space'?await submitSpaceGridScore(lastScoreResult.entry,identity):(isEarthSky()?await submitEarthSkyGridScore(lastScoreResult.entry,identity):await submitGlobalGridScore(lastScoreResult.entry,identity));
        if(globalResult?.rank){ lastScoreResult.rank=globalResult.rank; lastScoreResult.madeList=true; }
        if(globalResult?.reason){ state.gridUnrankedReason=globalResult.reason; state.gridRanked=false; }
      }
    }else lastScoreResult=null;
    if(!state.isDaily&&state.gameVariant==='classic'&&state.gridUnrankedReason==='already_played'){
      void refreshAchievements('deja_vu');
    }
    if(state.isDaily) saveDailyFinalSnapshot();
    saveState();renderAll();setTimeout(()=>openVictoryModal(),60);return;
  }
  state.soloAttempts++;
  if(state.isDaily||isDailyLab()||state.soloAttempts>=2){
    state.soloOver=true;state.soloResult='lose';
    const elapsedMs=state.firstActionTime?(Date.now()-state.firstActionTime):0;state.finalTimeMs=elapsedMs;
    if(state.isDaily){
      const identity=await requestDailyIdentity();
      if(!identity){ state.soloOver=false;state.soloResult=null;state.soloAttempts--;return; }
      const candidate={...currentEntryForDisplay(),name:identity.name||'Invité',success:false,gridId:null,isDaily:true,dailyDate:state.dailyDate};
      candidate.dailyKind=state.dailyKind||'classic';
      const globalResult=identity.saveGlobal!==false?(isDailyRemix()?await submitGlobalDailyRemixScore(candidate,identity):await submitGlobalDailyScore(candidate,identity)):null;
      state.dailyAlreadyRecorded=globalResult?.accepted===false&&globalResult?.reason==='already_played';
      if(!state.dailyAlreadyRecorded) recordDailyScore(identity.name||'Invité',state.dailyDate,false,elapsedMs,state.dailyKind||'classic');
      saveDailyAttempt({date:state.dailyDate,result:'lose',accountId:dailyAttemptAccountKey()},state.dailyKind||'classic');
    }else if(state.gridRanked){
      const identity=await requestGridIdentity();
      if(!identity){ state.soloOver=false;state.soloResult=null;state.soloAttempts--;return; }
      if(identity.saveGlobal!==false){
        const entry={...currentEntryForDisplay(),name:identity.name||'Invité',success:false};
        const globalResult=state.gameVariant==='space'?await submitSpaceGridScore(entry,identity):(isEarthSky()?await submitEarthSkyGridScore(entry,identity):await submitGlobalGridScore(entry,identity));
        if(globalResult?.reason){ state.gridUnrankedReason=globalResult.reason; state.gridRanked=false; }
      }
    }
    if(!state.isDaily&&state.gameVariant==='classic'&&state.gridUnrankedReason==='already_played'){
      void refreshAchievements('deja_vu');
    }
    if(state.isDaily) saveDailyFinalSnapshot();
    saveState();renderAll();setTimeout(()=>openVictoryModal(),60);
  }else{saveState();queueActiveAttemptAction('proposal');renderControls();setTimeout(openIncorrectSolutionModal,60);}
}
function lostPlacementIsExact(){
  const placed=state.pieces.filter(piece=>piece.center);
  if(placed.length!==7||placed.some(piece=>piece.type===state.missingType))return false;
  return state.secretPieces.every(secret=>{const guess=placed.find(piece=>piece.type===secret.type);return guess&&polygonsMatch(secret,guess);});
}
async function finalizeLostSolution(){
  if(state.gameVariant!=='lost'||state.soloOver||!state.selectedMissingType)return;
  if(!await refreshCurrentActiveAttemptProgress())return;
  $('#lostSolutionModal').classList.remove('open');
  const won=state.selectedMissingType===state.missingType;
  const originalCost=state.moveCost||0;
  state.soloOver=true;state.soloResult=won?'win':'lose';state.placementBonus=won&&lostPlacementIsExact();state.soloAttempts=1;state.finalTimeMs=state.firstActionTime?Date.now()-state.firstActionTime:0;
  if(state.placementBonus)state.moveCost=Math.max(0,originalCost-5);
  if(state.gridRanked){
    const identity=await requestGridIdentity();
    if(!identity){state.soloOver=false;state.soloResult=null;state.placementBonus=false;state.soloAttempts=0;state.moveCost=originalCost;return;}
    const entry={...currentEntryForDisplay(),name:identity.name||'Invité',success:won};
    lastScoreResult={key:'classement Gemme perdue',entry,rank:null,madeList:false};
    if(identity.saveGlobal!==false){const result=await submitLostGridScore(entry,identity);if(result?.rank){lastScoreResult.rank=result.rank;lastScoreResult.madeList=true;}if(result?.reason){state.gridUnrankedReason=result.reason;state.gridRanked=false;}}
  }
  saveState();renderAll();setTimeout(openVictoryModal,60);
}
// ---------------------------------------------------------------------
// GEOMETRY — transform & rendering helpers
// ---------------------------------------------------------------------
function transformVertex(v, flipped, rotation, center){
  return window.OrapaEngine.transformVertex(v,flipped,rotation,center);
}
function pieceVertices(piece){
  const shape = SHAPES[piece.type];
  return shape.pts.map(v=> transformVertex(v, piece.flipped, piece.rotation, piece.center));
}
// Pour une gemme qui dépasse du plateau, seule sa partie visible participe à l’onde.
// Le contour créé par la limite du plateau devient donc une paroi droite : une onde
// qui entre exactement à cet endroit repart par sa propre entrée (N→N, O→O, etc.).
function beamEdges(piece){
  if(CONFIG.PIECES[piece.type]?.isRing){
    // Le losange et les deux parties de l'anneau suivent leur silhouette
    // visible. Chaque partie est découpée séparément au bord du plateau :
    // lorsque le losange dépasse, la coupe forme la même paroi réfléchissante
    // que pour toutes les autres pièces partiellement hors de la grille.
    const boardPoly=ensureCCW([{x:0,y:0},{x:COLS,y:0},{x:COLS,y:activeRows()},{x:0,y:activeRows()}]);
    return pieceCollisionPolygons(piece).flatMap(poly=>{
      const clipped=clipPolygon(ensureCCW(poly),boardPoly);
      return clipped.length<2?[]:clipped.map((point,index)=>[point,clipped[(index+1)%clipped.length]]);
    });
  }
  const boardPoly = ensureCCW([{x:0,y:0},{x:COLS,y:0},{x:COLS,y:activeRows()},{x:0,y:activeRows()}]);
  const clipped = clipPolygon(ensureCCW(pieceVertices(piece)), boardPoly);
  if(clipped.length < 2) return [];
  const edges = [];
  for(let i=0;i<clipped.length;i++) edges.push([clipped[i], clipped[(i+1)%clipped.length]]);
  return edges;
}
function boundingHalfExtents(piece){
  const bounds=pieceLocalBounds(piece);
  return {hw:(bounds.maxX-bounds.minX)/2,hh:(bounds.maxY-bounds.minY)/2};
}
function pieceLocalBounds(piece){
  const pts=SHAPES[piece.type].pts.map(v=>transformVertex(v,piece.flipped,piece.rotation,{x:0,y:0}));
  const xs=pts.map(point=>point.x),ys=pts.map(point=>point.y);
  return {minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)};
}
// Aligne les SOMMETS de la gemme sur les intersections de la grille.
// C'est plus fiable que l'alignement basé uniquement sur sa largeur/hauteur,
// notamment pour les triangles et les pièces partiellement hors plateau.
function pieceSnapFractions(piece){
  // Le centre du losange et l’axe des anneaux doivent rester exactement sur
  // les lignes de la grille ; leur faible épaisseur ne doit pas décaler la pièce.
  if(piece.type==='spaceRing')return {fracX:0,fracY:0};
  const local = SHAPES[piece.type].pts.map(v=> transformVertex(v, piece.flipped, piece.rotation, {x:0,y:0}));
  return {
    fracX: ((-local[0].x % 1) + 1) % 1,
    fracY: ((-local[0].y % 1) + 1) % 1
  };
}
function snapOnLattice(raw, frac){
  return Math.round(raw - frac) + frac;
}
function clampOnLattice(value, min, max, frac){
  const latticeMin = Math.ceil(min - frac - 1e-9) + frac;
  const latticeMax = Math.floor(max - frac + 1e-9) + frac;
  return Math.min(latticeMax, Math.max(latticeMin, snapOnLattice(value, frac)));
}
function snapPieceCenter(rawX, rawY, piece){
  const {fracX,fracY} = pieceSnapFractions(piece);
  return {
    x: snapOnLattice(rawX, fracX),
    y: snapOnLattice(rawY, fracY)
  };
}
function snapPieceCenterWithinBounds(rawX, rawY, piece){
  const {hw,hh} = boundingHalfExtents(piece);
  const {fracX,fracY} = pieceSnapFractions(piece);
  const bounds=pieceLocalBounds(piece);
  // Les planètes d’Orapa Space ne sont pas toutes centrées autour de leur
  // point de rotation. On utilise donc leurs limites réelles plutôt qu’une
  // demi-largeur symétrique (indispensable pour poser le grand côté blanc au bord).
  const labMustStayInside=isDailyLab()&&['spaceWhiteLarge','spaceBlackHole','spaceWormhole'].includes(piece.type);
  const polygonBounds=state.gameVariant==='space'||isEarthSky()||labMustStayInside;
  const half=isEarthSky()?earthSkyHalfBounds(piece):{minY:0,maxY:ROWS};
  const allowsPartial=state.isDaily||isDailyLab();
  const minX = polygonBounds ? -bounds.minX : (allowsPartial ? -hw+0.5 : hw);
  const maxX = polygonBounds ? COLS-bounds.maxX : (allowsPartial ? COLS+hw-0.5 : COLS-hw);
  const minY = polygonBounds ? half.minY-bounds.minY : (allowsPartial ? -hh+0.5 : hh);
  const maxY = polygonBounds ? half.maxY-bounds.maxY : (allowsPartial ? ROWS+hh-0.5 : ROWS-hh);
  return {
    x: clampOnLattice(rawX, minX, maxX, fracX),
    y: clampOnLattice(rawY, minY, maxY, fracY)
  };
}
function resnapAfterTransform(piece){
  if(!piece.center) return;
  piece.center = snapPieceCenterWithinBounds(piece.center.x, piece.center.y, piece);
}
function pieceAtCell(row,col,piecesList){
  piecesList = piecesList || state.pieces;
  const cellPoly = [{x:col,y:row},{x:col+1,y:row},{x:col+1,y:row+1},{x:col,y:row+1}];
  return piecesList.find(p=>{
    if(!p.center) return false;
    return pieceCollisionPolygons(p).some(poly=>{
      const inter = clipPolygon(ensureCCW(poly), cellPoly);
      return inter.length>0 && polyArea(inter) > 1e-6;
    });
  });
}
function piecesAtCoordinateCell(row,col,piecesList){
  piecesList = piecesList || state.pieces;
  const cellPoly = [{x:col,y:row},{x:col+1,y:row},{x:col+1,y:row+1},{x:col,y:row+1}];
  return piecesList.filter(piece=>{
    if(!piece.center) return false;
    // L'anneau de la planète annulaire repose exactement sur une ligne de la
    // grille : il n'occupe donc aucune des deux cases voisines pour un indice.
    // Seule sa partie centrale en losange peut rendre une case blanche.
    const polygons = piece.type==='spaceRing'
      ? [[[-1,0],[0,-1],[1,0],[0,1]].map(vertex=>transformVertex(vertex,piece.flipped,piece.rotation,piece.center))]
      : pieceCollisionPolygons(piece);
    return polygons.some(poly=>{
      const inter = clipPolygon(ensureCCW(poly), cellPoly);
      return inter.length>0 && polyArea(inter) > 1e-6;
    });
  });
}

// ---------------------------------------------------------------------
// GEOMETRY — collision : les pièces ne peuvent se toucher que par un coin
// ---------------------------------------------------------------------
function ensureCCW(poly){
  return window.OrapaEngine.ensureCCW(poly);
}
function clipPolygon(subject, clip){
  return window.OrapaEngine.clipPolygon(subject,clip);
}
function polyArea(poly){
  return window.OrapaEngine.polygonArea(poly);
}
function maxExtent(poly){
  return window.OrapaEngine.maxExtent(poly);
}
function touchesBySide(polyA, polyB){
  return window.OrapaEngine.polygonsConflict(polyA,polyB);
}
function edgeContactKind(polyA, polyB){
  return window.OrapaEngine.contactKind(polyA,polyB);
}
function pieceCollisionPolygons(piece){
  if(piece.type!=='spaceRing')return [pieceVertices(piece)];
  // L’anneau est concave : on le découpe en trois polygones convexes pour que
  // les collisions et les coordonnées révélées suivent sa silhouette réelle.
  const parts=spaceRingLocalParts();
  return parts.map(part=>part.map(vertex=>transformVertex(vertex,piece.flipped,piece.rotation,piece.center)));
}
function spaceRingLocalParts(){
  return [
    [[-1,0],[0,-1],[1,0],[0,1]],
    [[-2,-SPACE_RING_HALF_WIDTH],[-1,-SPACE_RING_HALF_WIDTH],[-1,SPACE_RING_HALF_WIDTH],[-2,SPACE_RING_HALF_WIDTH]],
    [[1,-SPACE_RING_HALF_WIDTH],[2,-SPACE_RING_HALF_WIDTH],[2,SPACE_RING_HALF_WIDTH],[1,SPACE_RING_HALF_WIDTH]]
  ];
}
function spaceRingPlacementParts(){
  // Pour les règles de placement, les deux extrémités de l'anneau sont des
  // pointes. Elles peuvent donc toucher ponctuellement une autre planète,
  // comme les sommets des autres formes, sans créer un côté partagé.
  return [
    [[-1,0],[0,-1],[1,0],[0,1]],
    [[-2,0],[-1,-SPACE_RING_HALF_WIDTH],[-1,SPACE_RING_HALF_WIDTH]],
    [[1,-SPACE_RING_HALF_WIDTH],[2,0],[1,SPACE_RING_HALF_WIDTH]]
  ];
}
function piecePlacementPolygons(piece){
  if(piece.type!=='spaceRing')return pieceCollisionPolygons(piece);
  return spaceRingPlacementParts().map(part=>part.map(vertex=>transformVertex(vertex,piece.flipped,piece.rotation,piece.center)));
}
function spaceRingVisualParts(){
  // Une barre continue derrière le losange donne l’illusion d’un anneau unique,
  // sans ajouter de contour interne au moteur des ondes.
  return [
    [[-2,-SPACE_RING_HALF_WIDTH],[2,-SPACE_RING_HALF_WIDTH],[2,SPACE_RING_HALF_WIDTH],[-2,SPACE_RING_HALF_WIDTH]],
    [[-1,0],[0,-1],[1,0],[0,1]]
  ];
}
function spacePiecesOverlap(pieceA,pieceB){
  return piecePlacementPolygons(pieceA).some(polyA=>piecePlacementPolygons(pieceB).some(polyB=>{
    if(window.OrapaEngine)return window.OrapaEngine.polygonsConflict(polyA,polyB);
    const intersection=clipPolygon(ensureCCW(polyA),ensureCCW(polyB));
    if(intersection.length===0)return false;
    // Comme dans Orapa Mine, un simple contact par une pointe reste permis,
    // mais deux planètes ne peuvent ni se chevaucher ni partager un côté.
    return polyArea(intersection)>1e-4||maxExtent(intersection)>1e-3;
  }));
}
function spaceEdgeConstraintValid(piece){
  if(piece.type!=='spaceWhiteLarge')return true;
  const vertices=pieceVertices(piece);
  // Dans la forme source, le grand côté de quatre cases relie les deux
  // premiers sommets. Lui seul doit être posé contre un bord.
  const a=vertices[0],b=vertices[1];
  const {minY,maxY}=isEarthSky()?earthSkyHalfBounds(piece):{minY:0,maxY:ROWS};
  return (Math.abs(a.x)<1e-6&&Math.abs(b.x)<1e-6)||(Math.abs(a.x-COLS)<1e-6&&Math.abs(b.x-COLS)<1e-6)||(Math.abs(a.y-minY)<1e-6&&Math.abs(b.y-minY)<1e-6)||(Math.abs(a.y-maxY)<1e-6&&Math.abs(b.y-maxY)<1e-6);
}
function placementValid(candidate, excludeId, piecesList){
  piecesList = piecesList || state.pieces;
  const {hw,hh} = boundingHalfExtents(candidate);
  if(state.gameVariant==='space'||isEarthSky()){
    const vertices=pieceVertices(candidate),xs=vertices.map(point=>point.x),ys=vertices.map(point=>point.y);
    const limits=isEarthSky()?earthSkyHalfBounds(candidate):{minY:0,maxY:ROWS};
    if(Math.min(...xs)<-1e-6||Math.max(...xs)>COLS+1e-6||Math.min(...ys)<limits.minY-1e-6||Math.max(...ys)>limits.maxY+1e-6)return false;
  }else if(candidate.center.x-hw < -1e-6 || candidate.center.x+hw > COLS+1e-6 || candidate.center.y-hh < -1e-6 || candidate.center.y+hh > ROWS+1e-6) return false;
  if((state.gameVariant==='space'||isEarthSky())&&!spaceEdgeConstraintValid(candidate))return false;
  for(const other of piecesList){
    if(!other.center || other.id===excludeId) continue;
    const differentEarthSkyFamilies=isEarthSky()&&earthSkyPieceIsSpace(candidate)!==earthSkyPieceIsSpace(other);
    // La jonction Terre/Ciel est un bord pour le placement, mais les règles
    // d'adjacence restent valables de part et d'autre : un contact par une
    // pointe est permis, jamais un côté partagé.
    const useSpaceRules=state.gameVariant==='space'||differentEarthSkyFamilies||(isEarthSky()&&earthSkyPieceIsSpace(candidate));
    if(useSpaceRules?spacePiecesOverlap(candidate,other):touchesBySide(pieceVertices(candidate), pieceVertices(other))) return false;
  }
  return true;
}

// Chaque gemme posée doit pouvoir être touchée par au moins une onde SANS rebond
// (un tir direct depuis un bord qui l'atteint avant toute autre pièce).
function firstHitPieceId(side, index, piecesList){
  piecesList = piecesList || state.pieces;
  return actualDirectHitId(side,index,piecesList,COLS,activeRows());
}
function actualDirectHitId(side,index,piecesList,width,height){
  // La validité de placement suit le trajet réel : une réfraction, une
  // absorption ou un trou de ver avant une pièce ne peut jamais compter comme
  // une atteinte directe de cette pièce.
  const result=window.OrapaEngine.simulateBeam({
    side,index,pieces:piecesList,width,height,edgesFor:beamEdges,
    definitionFor:type=>CONFIG.PIECES[type],
    resolveColor:(colors,absorbed)=>absorbed==='loop'?CONFIG.TRAPPED:(absorbed==='disappeared'?CONFIG.DISAPPEARED:(absorbed?CONFIG.ABSORBED:resolveColor(colors)))
  });
  return result.firstDirectHitId;
}
function actualUnreachablePieces(piecesList,width,height){
  const counts=new Map(),bump=id=>{if(id)counts.set(id,(counts.get(id)||0)+1);};
  for(let index=0;index<COLS;index++){bump(actualDirectHitId('top',index,piecesList,width,height));bump(actualDirectHitId('bottom',index,piecesList,width,height));}
  for(let index=0;index<height;index++){bump(actualDirectHitId('left',index,piecesList,width,height));bump(actualDirectHitId('right',index,piecesList,width,height));}
  return piecesList.filter(piece=>piece.center&&(counts.get(piece.id)||0)<(CONFIG.PIECES[piece.type]?.minHits||1));
}
function unreachablePieces(piecesList){
  piecesList = piecesList || state.pieces;
  return actualUnreachablePieces(piecesList,COLS,activeRows());
}

// Calcule l'ensemble des pièces en conflit (contact par un côté / chevauchement / hors
// grille / injoignable) SANS jamais empêcher le placement — sert uniquement à les colorer
// et à bloquer le bouton Démarrer tant qu'il en reste.
function computeInvalidPieceIds(piecesList){
  piecesList = piecesList || state.pieces;
  const placed = piecesList.filter(p=>p.center);
  const invalid = new Set();
  for(let i=0;i<placed.length;i++){
    const {hw,hh} = boundingHalfExtents(placed[i]);
    const limits=isEarthSky()?earthSkyHalfBounds(placed[i]):{minY:0,maxY:ROWS};
    const vertices=pieceVertices(placed[i]),xs=vertices.map(point=>point.x),ys=vertices.map(point=>point.y);
    if(Math.min(...xs)<-1e-6||Math.max(...xs)>COLS+1e-6||Math.min(...ys)<limits.minY-1e-6||Math.max(...ys)>limits.maxY+1e-6){
      invalid.add(placed[i].id);
    }
    for(let j=i+1;j<placed.length;j++){
      const differentEarthSkyFamilies=isEarthSky()&&earthSkyPieceIsSpace(placed[i])!==earthSkyPieceIsSpace(placed[j]);
      const useSpaceRules=state.gameVariant==='space'||differentEarthSkyFamilies||(isEarthSky()&&earthSkyPieceIsSpace(placed[i]));
      if((useSpaceRules?spacePiecesOverlap(placed[i],placed[j]):touchesBySide(pieceVertices(placed[i]), pieceVertices(placed[j])))){
        invalid.add(placed[i].id);
        invalid.add(placed[j].id);
      }
    }
  }
  if(state.gameVariant==='space'||isEarthSky())placed.filter(piece=>!spaceEdgeConstraintValid(piece)).forEach(piece=>invalid.add(piece.id));
  unreachablePieces(piecesList).forEach(p=> invalid.add(p.id));
  return invalid;
}

// ---------------------------------------------------------------------
// GEOMETRY — tracé de l’onde
// ---------------------------------------------------------------------
function colorKeyOf(set){ return [...set].sort().join('+'); }
function resolveColor(set){
  if(set.size===0) return CONFIG.NONE;
  return CONFIG.MIX[colorKeyOf(set)] || CONFIG.NONE;
}

function simulateBeam(side,index,piecesList){
  return window.OrapaEngine.simulateBeam({
    side,index,pieces:piecesList||state.pieces,width:COLS,height:activeRows(),
    edgesFor:beamEdges,
    definitionFor:type=>CONFIG.PIECES[type],
    resolveColor:(colors,absorbed)=>absorbed==='loop'?CONFIG.TRAPPED:(absorbed==='disappeared'?CONFIG.DISAPPEARED:(absorbed?CONFIG.ABSORBED:resolveColor(colors)))
  });
}
function labelText(side,index){
  if(side==='top') return TOP_LABELS[index];
  if(side==='bottom') return activeBottomLabels()[index];
  if(side==='left') return activeLeftLabels()[index];
  return activeRightLabels()[index];
}
function labelLocationFromText(value){
  const text=String(value||'').trim().toUpperCase();
  let index=TOP_LABELS.indexOf(text);if(index>=0)return {side:'top',index};
  index=activeRightLabels().indexOf(text);if(index>=0)return {side:'right',index};
  index=activeBottomLabels().indexOf(text);if(index>=0)return {side:'bottom',index};
  index=activeLeftLabels().indexOf(text);if(index>=0)return {side:'left',index};
  return null;
}
function spaceBlackHoleExitMode(pieces){
  const list=pieces||(state.mode==='solo'?state.secretPieces:state.pieces);
  return (state.gameVariant==='space'||isEarthSky()||isDailyLab())&&Array.isArray(list)&&list.some(piece=>piece.type==='spaceBlackHole'&&piece.center);
}
function applyBeamLabelResult(side,index,result,pieces){
  state.labelExitMarker=state.labelExitMarker||{top:{},bottom:{},left:{},right:{}};
  delete state.labelExitMarker[side][index];
  state.labelColor[side][index]=result.color.hex;
  if(result.absorbed){
    const outcome=result.absorbed==='loop'?'Prisonnière':(result.absorbed==='disappeared'?'Disparue':'Absorbé');
    state.labelPair[side][index]=`${outcome} (aucune sortie)`;
    state.labelPartner[side][index]=null;
    return;
  }
  const bounced=result.exitSide===side&&result.exitIndex===index;
  if(bounced){
    state.labelBounce[side][index]=true;
    state.labelPair[side][index]='Ressort ici même (↔)';
    state.labelPartner[side][index]={side,index};
    return;
  }
  state.labelPair[side][index]=`Sort en ${labelText(result.exitSide,result.exitIndex)}`;
  state.labelPartner[side][index]={side:result.exitSide,index:result.exitIndex};
  if(spaceBlackHoleExitMode(pieces)){
    state.labelExitMarker[result.exitSide][result.exitIndex]=true;
    return;
  }
  if(state.labelColor[result.exitSide][result.exitIndex]===undefined){
    state.labelColor[result.exitSide][result.exitIndex]=result.color.hex;
  }
  state.labelPair[result.exitSide][result.exitIndex]=`Sort en ${labelText(side,index)}`;
  state.labelPartner[result.exitSide][result.exitIndex]={side,index};
}
function rebuildSpaceBlackHoleLabelState(){
  if(!Array.isArray(state.history))return;
  const pieces=state.mode==='solo'?state.secretPieces:state.pieces;
  state.labelColor={top:{},bottom:{},left:{},right:{}};
  state.labelBounce={top:{},bottom:{},left:{},right:{}};
  state.labelPair={top:{},bottom:{},left:{},right:{}};
  state.labelPartner={top:{},bottom:{},left:{},right:{}};
  state.labelExitMarker={top:{},bottom:{},left:{},right:{}};
  state.history.filter(item=>item?.kind==='ray').forEach(item=>{
    const match=String(item.text||'').match(/^<b>([^<]+)<\/b>/);
    const entry=labelLocationFromText(match?.[1]);if(!entry)return;
    applyBeamLabelResult(entry.side,entry.index,simulateBeam(entry.side,entry.index,pieces),pieces);
  });
}

// ---------------------------------------------------------------------
// COLOR CONTRAST HELPER
// ---------------------------------------------------------------------
function hexToRgb(hex){ hex=hex.replace('#',''); return [parseInt(hex.substr(0,2),16),parseInt(hex.substr(2,2),16),parseInt(hex.substr(4,2),16)]; }
function contrastText(hex){
  const [r,g,b] = hexToRgb(hex);
  const lum = (0.299*r+0.587*g+0.114*b)/255;
  return lum > 0.58 ? '#14100c' : '#f5f1e8';
}
function beamColorName(hex){
  if(!hex) return '';
  const normalized = String(hex).toLowerCase();
  const colors = [...Object.values(CONFIG.MIX), CONFIG.NONE, CONFIG.ABSORBED, CONFIG.TRAPPED];
  const match = colors.find(color => color.hex.toLowerCase() === normalized);
  return match ? match.name : '';
}

// ---------------------------------------------------------------------
// RENDERING
// ---------------------------------------------------------------------
const $ = sel => document.querySelector(sel);
let gameDialogResolver=null;
function closeGameDialog(result){
  $('#gameDialogModal').classList.remove('open');
  const resolve=gameDialogResolver;gameDialogResolver=null;
  if(resolve)resolve(result);
}
function openGameDialog({title='Information',message='',confirmLabel='OK',cancelLabel=''}){
  if(gameDialogResolver)closeGameDialog(null);
  $('#gameDialogTitle').textContent=title;
  $('#gameDialogMessage').textContent=message;
  $('#gameDialogConfirm').textContent=confirmLabel;
  $('#gameDialogCancel').textContent=cancelLabel;
  $('#gameDialogCancel').style.display=cancelLabel?'':'none';
  $('#gameDialogModal').classList.add('open');
  return new Promise(resolve=>{gameDialogResolver=resolve;});
}
function gameAlert(message,title='Information'){return openGameDialog({title,message,confirmLabel:'OK'});}
function gameConfirm(message,title='Confirmation',confirmLabel='Confirmer',cancelLabel='Annuler'){
  return openGameDialog({title,message,confirmLabel,cancelLabel}).then(result=>result===true);
}
async function activeAttemptChoice(message){
  const result=await openGameDialog({title:'Partie en cours',message,confirmLabel:'Continuer la partie',cancelLabel:'Abandonner et choisir une autre grille'});
  return result===true?'continue':(result===false?'abandon':'dismiss');
}
function activeGridLabel(){
  if(state.isDaily)return `Le défi du jour ${isDailyRemix()?'remix':'classique'}`;
  if(state.gameVariant==='lost')return 'Une grille Gemme perdue';
  if(state.gameVariant==='space')return 'Une grille Orapa Space';
  if(state.gameVariant==='earthSky')return 'Une grille Terre et Ciel';
  return 'Une grille aléatoire';
}
$('#gameDialogConfirm').addEventListener('click',()=>closeGameDialog(true));
$('#gameDialogCancel').addEventListener('click',()=>closeGameDialog(false));
$('#gameDialogModal').addEventListener('click',event=>{if(event.target.id==='gameDialogModal')closeGameDialog(null);});
const boardEl = $('#board');
const pieceSvg = $('#pieceSvg');
const traceSvg = $('#traceSvg');
const paletteEl = $('#palette');
const SVGNS = 'http://www.w3.org/2000/svg';

function computeCellSize(){
  const available = Math.min(window.innerWidth - 24, 680);
  let cs = Math.floor((available - 12) / (COLS + 2));
  cs = Math.max(24, Math.min(cs, 46));
  document.documentElement.style.setProperty('--cs', cs+'px');
  return cs;
}

function renderLabels(){
  const top=$('#labelsTop'), bottom=$('#labelsBottom'), left=$('#labelsLeft'), right=$('#labelsRight');
  [top,bottom,left,right].forEach(el=>el.innerHTML='');
  for(let i=0;i<COLS;i++){ top.appendChild(makeLabel('top',i)); bottom.appendChild(makeLabel('bottom',i)); }
  for(let i=0;i<activeRows();i++){ left.appendChild(makeLabel('left',i)); right.appendChild(makeLabel('right',i)); }
}
function makeLabel(side,index){
  const div=document.createElement('div');
  const used = state.labelColor[side][index] !== undefined;
  const exitOnly = !used&&!!state.labelExitMarker?.[side]?.[index];
  div.className='label'+(raysEnabled() ? ' clickable':'');
  const labelValue=document.createElement('span');
  labelValue.className='label-value';
  labelValue.textContent=labelText(side,index);
  div.appendChild(labelValue);
  div.dataset.side = side;
  div.dataset.index = index;
  if(exitOnly)div.classList.add('space-exit-marker');
  if(used){
    const hex = state.labelColor[side][index];
    const colorName=beamColorName(hex);
    div.classList.add('used');
    if(colorName==='Transparent'){
      div.classList.add('beam-transparent');
    }else if(colorName==='Absorbé'){
      div.classList.add('beam-absorbed');
    }else if(colorName==='Disparue'){
      div.classList.add('beam-absorbed','space-disappeared');
    }else if(colorName==='Prisonnière'){
      div.classList.add('space-prison-label');
      const bars=document.createElement('span');bars.className='space-prison-icon';bars.innerHTML='<i></i><i></i><i></i><i></i>';div.appendChild(bars);
    }else if(colorName==='Noir'){
      // Le noir est une couleur obtenue par combinaison : il conserve
      // l'ancien affichage plein, contrairement à une onde absorbée.
      div.classList.add('beam-black');
    }else{
      div.style.background = hex;
      div.style.color = contrastText(hex);
    }
    if(state.labelBounce[side][index]){
      const arrow = document.createElement('span');
      arrow.className='bounce-arrow';
      arrow.textContent='↔';
      div.appendChild(arrow);
    }
  }
  if(raysEnabled()){
    if(used){
      div.addEventListener('click', ()=>{
        if(tutorialActive&&tutorialKind==='space'){
          if(!spaceTutorialWaitingStage(tutorialStage)||!tutorialTargetLabel||side!==tutorialTargetLabel.side||index!==tutorialTargetLabel.index){showErrorToast('Touche l’entrée mise en évidence.');return;}
        }
        const colorName = beamColorName(state.labelColor[side][index]);
        // Compatibilité avec les parties déjà enregistrées avant la correction :
        // les anciennes valeurs « Entré par X » sont affichées comme « Sort en X ».
        const rawPairText = state.labelPair[side][index] || '?';
        const pairText = rawPairText.replace(/^Entr(?:é|e) par\s+/i, 'Sort en ');
        const noExit=/aucune sortie/i.test(pairText);
        showLabelBubble(div, colorName&&!noExit ? `${pairText}\n${colorName}` : pairText);
        pulseLabelPair(side, index);
        if(tutorialActive&&tutorialKind==='space')spaceTutorialAfterUsedLabel();
      });
    } else {
      div.addEventListener('click', ()=> onLabelClick(side,index));
    }
  }
  return div;
}
function pulseOneLabel(side,index){
  const el = document.querySelector(`.label[data-side="${side}"][data-index="${index}"]`);
  if(!el) return;
  el.classList.remove('pulse'); void el.offsetWidth;
  el.classList.add('pulse');
  setTimeout(()=> el.classList.remove('pulse'), 1000);
}
function pulseLabelPair(side,index){
  pulseOneLabel(side,index);
  const partner = state.labelPartner[side] && state.labelPartner[side][index];
  if(partner && !(partner.side===side && partner.index===index)) pulseOneLabel(partner.side, partner.index);
}
function showUsedLabelFeedback(side,index){
  const el=document.querySelector(`.label[data-side="${side}"][data-index="${index}"]`);
  if(!el||state.labelColor?.[side]?.[index]===undefined)return;
  const colorName=beamColorName(state.labelColor[side][index]);
  const rawPairText=state.labelPair?.[side]?.[index]||'?';
  const pairText=rawPairText.replace(/^Entr(?:é|e) par\s+/i,'Sort en ');
  const noExit=/aucune sortie/i.test(pairText);
  showLabelBubble(el,colorName&&!noExit?`${pairText}\n${colorName}`:pairText);
  pulseLabelPair(side,index);
}
function showLabelBubble(el, text){
  let bubble = document.getElementById('labelBubble');
  if(!bubble){
    bubble = document.createElement('div');
    bubble.id = 'labelBubble';
    bubble.className = 'label-bubble';
    document.body.appendChild(bubble);
  }
  bubble.textContent = text;
  bubble.style.whiteSpace = 'pre';
  bubble.classList.add('show');
  const rect = el.getBoundingClientRect();
  const bw = bubble.offsetWidth, bh = bubble.offsetHeight;
  const margin = 8;
  let left = rect.left + rect.width/2;
  left = Math.max(bw/2+margin, Math.min(window.innerWidth-bw/2-margin, left));
  const above = rect.top - bh - 10 >= 0;
  bubble.classList.toggle('below', !above);
  bubble.style.left = left+'px';
  bubble.style.top = (above ? rect.top : rect.bottom) + 'px';
  clearTimeout(showLabelBubble._t);
  showLabelBubble._t = setTimeout(()=> bubble.classList.remove('show'), 1600);
}

function renderBgGrid(){
  const cs = computeCellSize();
  const bg = $('#bgGrid'); bg.innerHTML='';
  const surveySvg=$('#placementSurveySvg');
  const surveyWalls=$('#placementSurveyWalls');
  const surveyPoints=$('#placementSurveyPoints');
  const surveying=placementSurveyAllowed()&&placementSurvey.active;
  surveySvg.innerHTML='';surveyWalls.innerHTML='';surveyPoints.innerHTML='';surveySvg.hidden=true;surveyWalls.hidden=!surveying;surveyPoints.hidden=!surveying;
  boardEl.style.width = (cs*COLS)+'px';
  boardEl.style.height = (cs*activeRows())+'px';
  boardEl.classList.toggle('earth-sky-board',isEarthSky());
  pieceSvg.setAttribute('viewBox',`0 0 ${COLS} ${activeRows()}`);
  traceSvg.setAttribute('viewBox',`0 0 ${COLS} ${activeRows()}`);
  const frag = document.createDocumentFragment();
  for(let r=0;r<activeRows();r++){
    for(let c=0;c<COLS;c++){
      const cell = document.createElement('div');
      cell.className='cellhit';
      cell.style.left=(c*cs)+'px'; cell.style.top=(r*cs)+'px';
      cell.style.width=cs+'px'; cell.style.height=cs+'px';
      cell.style.border='1px solid rgba(0,0,0,.18)';
      cell.dataset.row=r; cell.dataset.col=c;
      const key=r+','+c;
      cell.classList.toggle('placement-survey-selected',surveying&&placementSurvey.cells.has(key));
      if(surveying){
        const label=document.createElement('span');label.className='placement-survey-cell-label';label.textContent=placementSurveyCellLabel(r,c);cell.appendChild(label);
      }
      cell.classList.toggle('draft-empty',state.mode==='solo'&&!state.soloOver&&!!state.draftEmptyCells?.[key]);
      if(surveying)cell.addEventListener('click',event=>{
        event.stopPropagation();placementSurvey.cells.has(key)?placementSurvey.cells.delete(key):placementSurvey.cells.add(key);renderBgGrid();updatePlacementSurveyTools();
      });
      else if(raysEnabled()) cell.addEventListener('click', ()=> onCellClick(r,c,cell));
      cell.addEventListener('contextmenu',event=>{
        if(state.mode!=='solo'||state.soloOver||tutorialActive)return;
        event.preventDefault();
        toggleDraftCell(r,c,cell);
      });
      frag.appendChild(cell);
    }
  }
  bg.appendChild(frag);
  if(surveying){
    placementSurvey.walls.forEach(([start,end])=>{
      const a=placementSurveyVertexFromKey(start),b=placementSurveyVertexFromKey(end);
      const dx=(b.x-a.x)*cs,dy=(b.y-a.y)*cs,length=Math.hypot(dx,dy),wall=document.createElement('div');
      wall.className='placement-survey-wall';wall.style.left=(a.x*cs)+'px';wall.style.top=(a.y*cs)+'px';wall.style.width=length+'px';wall.style.transform=`rotate(${Math.atan2(dy,dx)}rad)`;surveyWalls.appendChild(wall);
    });
    for(let y=0;y<=activeRows();y++)for(let x=0;x<=COLS;x++){
      const key=placementSurveyVertexKey(x,y),vertex=document.createElement('button');
      vertex.type='button';vertex.className=`placement-survey-vertex${placementSurvey.wallStart===key?' selected':''}`;vertex.style.left=(x*cs)+'px';vertex.style.top=(y*cs)+'px';vertex.title=`Sommet ${x}, ${y}`;
      vertex.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();togglePlacementSurveyVertex(x,y);renderBgGrid();updatePlacementSurveyTools();});surveyPoints.appendChild(vertex);
    }
  }
}

function polyPointsAttr(verts){ return verts.map(v=> v.x+','+v.y).join(' '); }

function svgPolyForPiece(piece, opts){
  opts = opts || {};
  const def = CONFIG.PIECES[piece.type];
  const verts = pieceVertices(piece);
  if(def.isBlackHole||def.isWormhole){
    const group=document.createElementNS(SVGNS,'g');
    const circle=document.createElementNS(SVGNS,'circle');circle.setAttribute('cx',piece.center.x);circle.setAttribute('cy',piece.center.y);circle.setAttribute('r','.46');circle.setAttribute('fill','#050407');circle.setAttribute('stroke',opts.invalid?'#ff8a5c':(def.isWormhole?'#8d6ec4':'#655b72'));circle.setAttribute('stroke-width',def.isWormhole?'.1':'.06');group.appendChild(circle);
    if(def.isWormhole){for(const radius of [.29,.13]){const ring=document.createElementNS(SVGNS,'circle');ring.setAttribute('cx',piece.center.x);ring.setAttribute('cy',piece.center.y);ring.setAttribute('r',radius);ring.setAttribute('fill','none');ring.setAttribute('stroke','#75b6db');ring.setAttribute('stroke-width','.055');group.appendChild(ring);}}
    group.setAttribute('class','piece-poly'+(piecesEditable()?' interactive':'')+(opts.invalid?' piece-invalid':''));group.dataset.id=piece.id;return group;
  }
  if(def.isRing&&!opts.outline){
    const group=document.createElementNS(SVGNS,'g');
    spaceRingVisualParts().map(part=>part.map(vertex=>transformVertex(vertex,piece.flipped,piece.rotation,piece.center))).forEach(points=>{const part=document.createElementNS(SVGNS,'polygon');part.setAttribute('points',polyPointsAttr(points));part.setAttribute('fill',opts.invalid?'rgba(180,60,50,.75)':def.hex);part.setAttribute('stroke',opts.invalid?'#ff8a5c':def.hex);part.setAttribute('stroke-width','.01');part.setAttribute('vector-effect','non-scaling-stroke');group.appendChild(part);});
    group.setAttribute('class','piece-poly'+(piecesEditable()?' interactive':'')+(opts.invalid?' piece-invalid':''));group.dataset.id=piece.id;return group;
  }
  const poly = document.createElementNS(SVGNS,'polygon');
  poly.setAttribute('points', polyPointsAttr(verts));
  if(opts.outline){
    poly.setAttribute('fill','none');
    poly.setAttribute('stroke', def.isOnyx ? '#cfd8dc' : def.hex);
    poly.setAttribute('stroke-width', 0.1);
    poly.setAttribute('stroke-dasharray','0.14,0.09');
  } else if(opts.invalid){
    poly.setAttribute('fill', 'rgba(180,60,50,0.75)');
    poly.setAttribute('stroke', '#ff8a5c');
    poly.setAttribute('stroke-width', 0.06);
  } else {
    poly.setAttribute('fill', def.isDiamond ? 'rgba(207,216,220,0.55)' : def.hex);
    poly.setAttribute('stroke', def.isOnyx ? '#cfd8dc' : 'rgba(0,0,0,.4)');
    poly.setAttribute('stroke-width', def.isOnyx ? 0.03 : 0.045);
  }
  poly.setAttribute('vector-effect','non-scaling-stroke');
  poly.setAttribute('class','piece-poly'+(!opts.outline && piecesEditable() ? ' interactive':'')+(opts.invalid?' piece-invalid':''));
  poly.dataset.id = piece.id;
  return poly;
}
function svgOutlinePiece(piece){
  const def = CONFIG.PIECES[piece.type];
  if(def.isBlackHole||def.isWormhole){
    if(def.isWormhole){
      const group=document.createElementNS(SVGNS,'g');
      for(const [radius,stroke,width] of [[.46,'#8d6ec4','.12'],[.25,'#75b6db','.07']]){const ring=document.createElementNS(SVGNS,'circle');ring.setAttribute('cx',piece.center.x);ring.setAttribute('cy',piece.center.y);ring.setAttribute('r',radius);ring.setAttribute('fill',radius===.46?'rgba(8,6,12,.45)':'none');ring.setAttribute('stroke',stroke);ring.setAttribute('stroke-width',width);group.appendChild(ring);}
      group.dataset.id=piece.id;return group;
    }
    const circle=document.createElementNS(SVGNS,'circle');
    circle.setAttribute('cx',piece.center.x);circle.setAttribute('cy',piece.center.y);circle.setAttribute('r','.48');
    circle.setAttribute('fill',def.isWormhole?'rgba(8,6,12,.45)':'rgba(5,4,7,.4)');circle.setAttribute('stroke',def.isWormhole?'#8d6ec4':'#cfd8dc');circle.setAttribute('stroke-width',def.isWormhole?'.1':'.1');
    circle.dataset.id=piece.id;
    return circle;
  }
  if(def.isRing){
    const group=document.createElementNS(SVGNS,'g');
    spaceRingVisualParts().map(part=>part.map(vertex=>transformVertex(vertex,piece.flipped,piece.rotation,piece.center))).forEach(points=>{
      const poly=document.createElementNS(SVGNS,'polygon');
      poly.setAttribute('points',polyPointsAttr(points));poly.setAttribute('fill',def.hex);poly.setAttribute('fill-opacity','.4');
      poly.setAttribute('stroke',def.hex);poly.setAttribute('stroke-width','.08');poly.setAttribute('stroke-linejoin','round');poly.setAttribute('vector-effect','non-scaling-stroke');
      group.appendChild(poly);
    });
    group.dataset.id=piece.id;
    return group;
  }
  const pts = polyPointsAttr(pieceVertices(piece));
  const g = document.createElementNS(SVGNS,'g');
  const tint = def.isOnyx ? '#e8e2d6' : def.hex;
  const fill = document.createElementNS(SVGNS,'polygon');
  fill.setAttribute('points', pts);
  fill.setAttribute('fill', tint);
  fill.setAttribute('fill-opacity','0.4');
  fill.setAttribute('stroke','none');
  const back = document.createElementNS(SVGNS,'polygon');
  back.setAttribute('points', pts);
  back.setAttribute('fill','none');
  back.setAttribute('stroke','rgba(8,6,4,0.95)');
  back.setAttribute('stroke-width', 0.32);
  back.setAttribute('stroke-linejoin','round');
  back.setAttribute('vector-effect','non-scaling-stroke');
  const front = document.createElementNS(SVGNS,'polygon');
  front.setAttribute('points', pts);
  front.setAttribute('fill','none');
  front.setAttribute('stroke', tint);
  front.setAttribute('stroke-width', 0.16);
  front.setAttribute('stroke-linejoin','round');
  front.setAttribute('vector-effect','non-scaling-stroke');
  g.appendChild(fill);
  g.appendChild(back);
  g.appendChild(front);
  g.dataset.id = piece.id;
  return g;
}
function renderPieces(){
  pieceSvg.innerHTML='';
  if(state.mode==='solo' && state.soloOver){
    // Comparaison finale : la grille secrète en plein, les gemmes du joueur en contour épais bien visible.
    if(state.soloShowSecret){
      state.secretPieces.forEach(piece=>{
        pieceSvg.appendChild(svgPolyForPiece(piece));
      });
    }
    if(state.soloShowGuess){
      state.pieces.filter(p=>p.center).forEach(piece=>{
        pieceSvg.appendChild(svgOutlinePiece(piece));
      });
    }
    return;
  }
  const invalidIds = (state.mode==='gm' && !state.started) ? computeInvalidPieceIds(state.pieces) : new Set();
  state.pieces.filter(p=>p.center).forEach(piece=>{
    const el = svgPolyForPiece(piece, { invalid: invalidIds.has(piece.id) });
    pieceSvg.appendChild(el);
    if(piecesEditable()) attachPieceInteraction(el, piece);
  });
}

function renderPalette(){
  paletteEl.innerHTML='';
  const earthSkyBottomPalette=$('#earthSkyBottomPalette');
  const earthSkyBottomTitle=$('#earthSkyBottomPaletteTitle');
  if(earthSkyBottomPalette)earthSkyBottomPalette.innerHTML='';
  const inPalette = state.pieces.filter(p=>!p.center);
  paletteEl.classList.toggle('earth-sky-solo-reserve',isEarthSky()&&state.mode==='solo');
  paletteEl.classList.toggle('empty', inPalette.length===0);
  paletteEl.dataset.emptyLabel=isDailyLab()?'Toutes les pièces sont placées sur la grille.':(isEarthSky()?'Toutes les gemmes et tous les astres sont placés.':(state.gameVariant==='space'?'Toutes les planètes sont placées sur la carte.':'Toutes les gemmes sont placées sur la grille.'));
  const showPalette = piecesEditable();
  const showCheckboxes = state.mode==='gm' && !state.started && state.gameVariant!=='lost';
  if(state.mode==='gm'&&state.gameVariant!=='space'){
    // Les cases à cocher reflètent toujours la présence réelle des pièces (et non un
    // simple drapeau qui pourrait se désynchroniser, par ex. après un retour du mode solo).
    const hasGray = state.pieces.some(p=>p.type==='gray');
    const hasOnyx = state.pieces.some(p=>p.type==='onyx');
    const hasSapphire = state.pieces.some(p=>p.type==='sapphire');
    state.includeGray = hasGray;
    state.includeOnyx = hasOnyx;
    state.includeSapphire = hasSapphire;
    $('#optGray').checked = hasGray;
    $('#optOnyx').checked = hasOnyx;
    $('#optSapphire').checked = hasSapphire;
  }
  const hasBlackHole=state.pieces.some(piece=>piece.type==='spaceBlackHole');
  const wormholeCount=state.pieces.filter(piece=>piece.type==='spaceWormhole').length;
  if(state.gameVariant==='space'||isEarthSky()){state.includeBlackHole=hasBlackHole;state.includeWormhole=wormholeCount===2;$('#optBlackHole').checked=hasBlackHole;$('#optWormhole').checked=state.includeWormhole;}
  $('#optGray').parentElement.style.display=state.gameVariant==='space'?'none':'';
  $('#optOnyx').parentElement.style.display=state.gameVariant==='space'?'none':'';
  $('#optSapphire').parentElement.style.display=state.gameVariant==='space'?'none':'';
  $('#optBlackHoleLabel').style.display=(state.gameVariant==='space'||isEarthSky())?'':'none';
  $('#optWormholeLabel').style.display=(state.gameVariant==='space'||isEarthSky())?'':'none';
  const splitEarthSkyReserve=isEarthSky()&&state.mode==='gm'&&!state.started;
  const earthSkyAssigned=splitEarthSkyReserve&&state.earthSkyMineOnTop!=null;
  $('#paletteTitle').style.display = showPalette?'':'none';
  paletteEl.style.display = showPalette?'flex':'none';
  if(earthSkyBottomPalette){
    earthSkyBottomPalette.classList.remove('visible');
    earthSkyBottomTitle.classList.remove('visible');
  }
  $('#setupOptions').style.display = showCheckboxes?'flex':'none';
  $('#setupHint').style.display = showPalette&&state.mode==='gm'?'block':'none';
  const subject=(isEarthSky()||isDailyLab())?'élément':(state.gameVariant==='space'?'planète':'gemme');
  $('#setupHint').textContent = state.mode==='solo'
    ? `Place tes ${subject}s comme tu penses que la grille secrète est composée · tape pour pivoter · reste appuyé pour retourner en miroir · clique un bord ou une case pour indice`
    : isEarthSky()
      ? (earthSkyAssigned?'Chaque famille reste dans sa moitié · tape pour pivoter · reste appuyé pour retourner en miroir':'Pose la première gemme ou le premier astre dans la moitié de ton choix pour déterminer la disposition.')
      : `Glisse une ${subject} sur la grille · tape dessus pour la faire pivoter de 90° · reste appuyé pour la retourner en miroir`;
  if(!showPalette) return;
  const cs = computeCellSize();
  const reserveScale=normalizePaletteScale(paletteScale);
  paletteEl.style.setProperty('--palette-scale',String(reserveScale));
  const appendPiece=(piece,target)=>{
    const shape = SHAPES[piece.type];
    const def = CONFIG.PIECES[piece.type];
    if(!shape||!def){
      console.warn('Pièce ignorée dans la réserve : type inconnu.',piece?.type);
      return;
    }
    // Encombrement maximal possible (à rotation 0, une rotation de 90° ne fait qu'échanger
    // largeur/hauteur donc le plus grand côté reste identique) -> taille de conteneur FIXE,
    // pour que la tuile ne change jamais de taille/position dans la palette en tournant.
    const basePts = shape.pts.map(v=> transformVertex(v,false,0,{x:0,y:0}));
    const bxs=basePts.map(p=>p.x), bys=basePts.map(p=>p.y);
    const baseW = Math.max(...bxs)-Math.min(...bxs), baseH = Math.max(...bys)-Math.min(...bys);
    const pad = 0.15;
    const boxSize = Math.max(baseW,baseH) + 2*pad;

    const pts = shape.pts.map(v=> transformVertex(v, piece.flipped, piece.rotation, {x:0,y:0}));
    const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
    const cx=(Math.min(...xs)+Math.max(...xs))/2, cy=(Math.min(...ys)+Math.max(...ys))/2;
    const svg = document.createElementNS(SVGNS,'svg');
    svg.setAttribute('viewBox', `${cx-boxSize/2} ${cy-boxSize/2} ${boxSize} ${boxSize}`);
    svg.style.width = (boxSize*cs*reserveScale)+'px';
    svg.style.height = (boxSize*cs*reserveScale)+'px';
    svg.classList.add('palette-tile',`palette-piece-${piece.type}`);
    if(def.isBlackHole||def.isWormhole){
      const radius=Math.max(baseW,baseH)*.45;
      const outer=document.createElementNS(SVGNS,'circle');outer.setAttribute('cx',cx);outer.setAttribute('cy',cy);outer.setAttribute('r',radius);outer.setAttribute('fill','#020204');outer.setAttribute('stroke',def.isWormhole?'#8d6ec4':'#5c574f');outer.setAttribute('stroke-width','.13');svg.appendChild(outer);
      const inner=document.createElementNS(SVGNS,'circle');inner.setAttribute('cx',cx);inner.setAttribute('cy',cy);inner.setAttribute('r',def.isWormhole?radius*.62:radius);inner.setAttribute('fill','none');inner.setAttribute('stroke',def.isWormhole?'#75b6db':'#c9a15a');inner.setAttribute('stroke-width','.045');svg.appendChild(inner);
      if(def.isWormhole){const core=document.createElementNS(SVGNS,'circle');core.setAttribute('cx',cx);core.setAttribute('cy',cy);core.setAttribute('r',radius*.28);core.setAttribute('fill','none');core.setAttribute('stroke','#75b6db');core.setAttribute('stroke-width','.045');svg.appendChild(core);}
    }else if(def.isRing){
      spaceRingVisualParts().forEach(part=>{const poly=document.createElementNS(SVGNS,'polygon');const partPts=part.map(v=>transformVertex(v,piece.flipped,piece.rotation,{x:0,y:0}));poly.setAttribute('points',polyPointsAttr(partPts));poly.setAttribute('fill',def.hex);poly.setAttribute('stroke',def.hex);poly.setAttribute('stroke-width','.01');svg.appendChild(poly);});
    }else{
      const poly = document.createElementNS(SVGNS,'polygon');
      poly.setAttribute('points', polyPointsAttr(pts));
      poly.setAttribute('fill', def.isDiamond ? 'rgba(207,216,220,0.55)' : def.hex);
      poly.setAttribute('stroke', def.isOnyx ? '#b99a61' : 'rgba(230,194,122,.46)');
      poly.setAttribute('stroke-width', def.isOnyx ? '.16' : '.055');
      poly.setAttribute('vector-effect','non-scaling-stroke');
      svg.appendChild(poly);
      if(def.isOnyx){
        const inner=document.createElementNS(SVGNS,'polygon');
        inner.setAttribute('points',polyPointsAttr(pts));inner.setAttribute('fill','none');inner.setAttribute('stroke','#f3d58e');inner.setAttribute('stroke-width','.055');inner.setAttribute('vector-effect','non-scaling-stroke');svg.appendChild(inner);
      }
    }
    svg.dataset.id = piece.id;
    target.appendChild(svg);
    attachPieceInteraction(svg, piece);
  };
  paletteEl.classList.toggle('earth-sky-neutral',splitEarthSkyReserve&&!earthSkyAssigned);
  if(splitEarthSkyReserve&&!earthSkyAssigned){
    const mineGroup=document.createElement('div');mineGroup.className='earth-sky-reserve-group';mineGroup.innerHTML='<div class="earth-sky-reserve-label">💎 Gemmes</div>';
    const spaceGroup=document.createElement('div');spaceGroup.className='earth-sky-reserve-group';spaceGroup.innerHTML='<div class="earth-sky-reserve-label">🪐 Astres</div>';
    paletteEl.append(mineGroup,spaceGroup);
    inPalette.forEach(piece=>appendPiece(piece,earthSkyPieceIsSpace(piece)?spaceGroup:mineGroup));
  }else if(earthSkyAssigned){
    const mineTop=state.earthSkyMineOnTop!==false;
    const topIsSpace=!mineTop;
    const bottomPieces=inPalette.filter(piece=>earthSkyPieceIsSpace(piece)!==topIsSpace);
    $('#paletteTitle').textContent=topIsSpace?'Astres à placer':'Gemmes à placer';
    earthSkyBottomTitle.textContent=topIsSpace?'Gemmes à placer':'Astres à placer';
    earthSkyBottomPalette.classList.toggle('visible',bottomPieces.length>0);
    earthSkyBottomTitle.classList.toggle('visible',bottomPieces.length>0);
    inPalette.forEach(piece=>appendPiece(piece,(earthSkyPieceIsSpace(piece)===topIsSpace)?paletteEl:earthSkyBottomPalette));
  }else if(isEarthSky()&&state.mode==='solo'){
    const spaceGroup=document.createElement('div');spaceGroup.className='earth-sky-reserve-group earth-sky-solo-row';
    const mineGroup=document.createElement('div');mineGroup.className='earth-sky-reserve-group earth-sky-solo-row';
    paletteEl.append(spaceGroup,mineGroup);
    inPalette.filter(piece=>earthSkyPieceIsSpace(piece)).forEach(piece=>appendPiece(piece,spaceGroup));
    inPalette.filter(piece=>!earthSkyPieceIsSpace(piece)).forEach(piece=>appendPiece(piece,mineGroup));
  }else inPalette.forEach(piece=>appendPiece(piece,paletteEl));
}

// Mise à jour locale d'une pièce. Les rotations et miroirs n'ont plus à
// reconstruire la grille, la réserve et leurs écouteurs au complet.
function updatePalettePieceGeometry(piece){
  const svg=document.querySelector(`.palette-tile[data-id="${piece.id}"]`);
  if(!svg)return false;
  const shape=SHAPES[piece.type],def=CONFIG.PIECES[piece.type];
  const pts=shape.pts.map(vertex=>transformVertex(vertex,piece.flipped,piece.rotation,{x:0,y:0}));
  const xs=pts.map(point=>point.x),ys=pts.map(point=>point.y);
  const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
  const viewBox=svg.viewBox.baseVal;
  if(viewBox&&viewBox.width)svg.setAttribute('viewBox',`${cx-viewBox.width/2} ${cy-viewBox.height/2} ${viewBox.width} ${viewBox.height}`);
  svg.replaceChildren();
  if(def.isBlackHole||def.isWormhole){
    const radius=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))*.45;
    const outer=document.createElementNS(SVGNS,'circle');outer.setAttribute('cx',cx);outer.setAttribute('cy',cy);outer.setAttribute('r',radius);outer.setAttribute('fill','#020204');outer.setAttribute('stroke',def.isWormhole?'#8d6ec4':'#5c574f');outer.setAttribute('stroke-width','.13');svg.appendChild(outer);
    const inner=document.createElementNS(SVGNS,'circle');inner.setAttribute('cx',cx);inner.setAttribute('cy',cy);inner.setAttribute('r',def.isWormhole?radius*.62:radius);inner.setAttribute('fill','none');inner.setAttribute('stroke',def.isWormhole?'#75b6db':'#c9a15a');inner.setAttribute('stroke-width','.045');svg.appendChild(inner);
    if(def.isWormhole){const core=document.createElementNS(SVGNS,'circle');core.setAttribute('cx',cx);core.setAttribute('cy',cy);core.setAttribute('r',radius*.28);core.setAttribute('fill','none');core.setAttribute('stroke','#75b6db');core.setAttribute('stroke-width','.045');svg.appendChild(core);}
  }else if(def.isRing){
    spaceRingVisualParts().forEach(part=>{const poly=document.createElementNS(SVGNS,'polygon');poly.setAttribute('points',polyPointsAttr(part.map(vertex=>transformVertex(vertex,piece.flipped,piece.rotation,{x:0,y:0}))));poly.setAttribute('fill',def.hex);poly.setAttribute('stroke',def.hex);poly.setAttribute('stroke-width','.01');svg.appendChild(poly);});
  }else{
    const poly=document.createElementNS(SVGNS,'polygon');poly.setAttribute('points',polyPointsAttr(pts));poly.setAttribute('fill',def.isDiamond?'rgba(207,216,220,0.55)':def.hex);poly.setAttribute('stroke',def.isOnyx?'#5c574f':'rgba(230,194,122,.46)');poly.setAttribute('stroke-width',def.isOnyx?'.13':'.055');poly.setAttribute('vector-effect','non-scaling-stroke');svg.appendChild(poly);
    if(def.isOnyx){const inner=document.createElementNS(SVGNS,'polygon');inner.setAttribute('points',polyPointsAttr(pts));inner.setAttribute('fill','none');inner.setAttribute('stroke','#e6c27a');inner.setAttribute('stroke-width','.045');inner.setAttribute('vector-effect','non-scaling-stroke');svg.appendChild(inner);}
  }
  return true;
}
function updatePlacedPieceGeometry(piece){
  const existing=pieceSvg.querySelector(`[data-id="${piece.id}"]`);
  if(!piece.center){if(existing)existing.remove();return true;}
  const invalid=(state.mode==='gm'&&!state.started)&&computeInvalidPieceIds(state.pieces).has(piece.id);
  const replacement=svgPolyForPiece(piece,{invalid});
  if(piecesEditable())attachPieceInteraction(replacement,piece);
  if(existing)existing.replaceWith(replacement);else pieceSvg.appendChild(replacement);
  return true;
}
function refreshPieceIncrementally(piece,{paletteMembershipChanged=false}={}){
  // Toujours synchroniser la grille, y compris lorsqu'une pièce vient d'en
  // sortir. Dans ce dernier cas `updatePlacedPieceGeometry` retire son ancien
  // nœud SVG ; ne faire que redessiner la réserve laissait un résidu cliquable
  // sur le plateau.
  updatePlacedPieceGeometry(piece);
  if(!piece.center&&!updatePalettePieceGeometry(piece))paletteMembershipChanged=true;
  if(paletteMembershipChanged)renderPalette();
  // Un déplacement peut aussi changer l'état de conflit des voisines, sans
  // nécessiter de recréer celles qui n'ont pas changé.
  if(state.mode==='gm'&&!state.started){
    const invalidIds=computeInvalidPieceIds(state.pieces);
    state.pieces.filter(candidate=>candidate.center&&candidate.id!==piece.id).forEach(candidate=>{
      const node=pieceSvg.querySelector(`[data-id="${candidate.id}"]`),isInvalid=node?.classList.contains('piece-invalid');
      if(!!isInvalid!==invalidIds.has(candidate.id))updatePlacedPieceGeometry(candidate);
    });
  }
  renderControls();
}

function renderTraces(){
  let html = state.traces.map(t=>{
    const d = t.points.map((p,i)=> (i===0?'M':'L')+p.x+','+p.y).join(' ');
    return `<path d="${d}" fill="none" stroke="${t.hex}" stroke-width="0.55" stroke-linejoin="round" stroke-linecap="round" opacity="0.32" vector-effect="non-scaling-stroke"/>
            <path d="${d}" fill="none" stroke="${t.hex}" stroke-width="0.3" stroke-linejoin="round" stroke-linecap="round" opacity="1" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  html += state.emptyMarks.map(m=>{
    const s=0.14;
    return `<g stroke="rgba(20,16,12,0.55)" stroke-width="0.045" vector-effect="non-scaling-stroke">
      <line x1="${m.x-s}" y1="${m.y-s}" x2="${m.x+s}" y2="${m.y+s}"/>
      <line x1="${m.x-s}" y1="${m.y+s}" x2="${m.x+s}" y2="${m.y-s}"/>
    </g>`;
  }).join('');
  html += state.coordDots.map(m=>coordinateMarkerShapes(m.hexes||[m.hex],m.x,m.y,0.17)).join('');
  traceSvg.innerHTML = html;
}

function coordinateMarkerShapes(rawColors,cx,cy,r){
  const colors=(Array.isArray(rawColors)?rawColors:[rawColors]).filter(Boolean);
  if(!colors.length)colors.push('#6b6355');
  const outline=`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(0,0,0,.55)" stroke-width="${r*.18}"/>`;
  if(colors.length===1)return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colors[0]}" stroke="rgba(0,0,0,.45)" stroke-width="${r*.18}"/>`;
  if(colors.length===2){
    const top=cy-r,bottom=cy+r,zag=r*.26;
    return `<g><circle cx="${cx}" cy="${cy}" r="${r}" fill="${colors[0]}"/>`+
      `<path d="M ${cx} ${top} A ${r} ${r} 0 0 1 ${cx} ${bottom} L ${cx-zag} ${cy+r*.5} L ${cx+zag} ${cy} L ${cx-zag} ${cy-r*.5} Z" fill="${colors[1]}"/>`+
      `<path d="M ${cx} ${top} L ${cx-zag} ${cy-r*.5} L ${cx+zag} ${cy} L ${cx-zag} ${cy+r*.5} L ${cx} ${bottom}" fill="none" stroke="rgba(0,0,0,.5)" stroke-width="${r*.13}" stroke-linejoin="round"/>${outline}</g>`;
  }
  const step=Math.PI*2/colors.length;
  const sectors=colors.map((color,index)=>{
    const a1=-Math.PI/2+index*step,a2=a1+step;
    const x1=cx+Math.cos(a1)*r,y1=cy+Math.sin(a1)*r,x2=cx+Math.cos(a2)*r,y2=cy+Math.sin(a2)*r;
    return `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${step>Math.PI?1:0} 1 ${x2} ${y2} Z" fill="${color}"/>`;
  }).join('');
  return `<g>${sectors}${outline}</g>`;
}

function historyCoordinateSwatch(hexes){
  return `<svg class="history-swatch history-swatch-svg" viewBox="-1 -1 2 2" aria-hidden="true">${coordinateMarkerShapes(hexes,0,0,.86)}</svg>`;
}

function renderHistory(){
  const el=$('#history');
  const moveCount=$('#historyMoveCount');
  if(moveCount){
    const rays=state.mode==='solo'?Number(state.rayCount||0):state.history.filter(h=>h.kind==='ray'||(!h.kind&&!/<b>[A-H](?:10|[1-9])<\/b>/i.test(h.text||''))).length;
    const coords=state.mode==='solo'?Number(state.coordCount||0):state.history.length-rays;
    moveCount.textContent=`${rays}🔦 / ${coords}📍`;
  }
  if(firefoxPerformanceEnabled()&&$('#historyDisclosure')?.classList.contains('collapsed'))return;
  if(state.history.length===0){
    el.innerHTML='';
    return;
  }
  el.innerHTML = state.history.slice().reverse().map(h=>{
    const coordinateHexes=Array.isArray(h.hexes)?h.hexes.filter(Boolean):[];
    if(h.kind==='coord'&&coordinateHexes.length>1){
      return `
      <div class="history-item">
        ${historyCoordinateSwatch(coordinateHexes)}
        <span class="history-text">${h.text}</span>
        <span class="history-time">${h.time}</span>
      </div>`;
    }
    const colorName=beamColorName(h.hex);
    const specialClass=colorName==='Transparent'?' beam-transparent':(colorName==='Absorbé'||colorName==='Disparue')?' beam-absorbed':colorName==='Prisonnière'?' space-prison-swatch':'';
    const swatchStyle=specialClass?'':` style="background:${h.hex}"`;
    return `
    <div class="history-item">
      <span class="history-swatch${specialClass}"${swatchStyle}></span>
      <span class="history-text">${h.text}</span>
      <span class="history-time">${h.time}</span>
    </div>`;
  }).join('');
}
function resetHistoryDisclosure(){
  state.historyHintShown=false;
  const disclosure=$('#historyDisclosure'),toggle=$('#historyToggle'),indicator=$('#historyToggleIndicator');
  if(!disclosure||!toggle||!indicator)return;
  const keepOpen=tutorialActive;
  disclosure.classList.toggle('collapsed',!keepOpen);
  toggle.setAttribute('aria-expanded',String(keepOpen));
  indicator.textContent=keepOpen?'−':'+';
}
function toggleHistoryDisclosure(){
  const disclosure=$('#historyDisclosure'),toggle=$('#historyToggle'),indicator=$('#historyToggleIndicator');
  if(!disclosure||!toggle||!indicator)return;
  if(tutorialActive){
    disclosure.classList.remove('collapsed');
    toggle.setAttribute('aria-expanded','true');
    indicator.textContent='−';
    return;
  }
  const opening=disclosure.classList.contains('collapsed');
  disclosure.classList.toggle('collapsed',!opening);
  toggle.setAttribute('aria-expanded',String(opening));
  indicator.textContent=opening?'−':'+';
  if(opening)renderHistory();
  if(opening&&!state.historyHintShown){
    state.historyHintShown=true;
    saveState();
    showToast('Vous pouvez revoir la couleur et le point de sortie d’une onde en touchant à nouveau une lettre ou un chiffre déjà utilisé.',5000);
  }
}
function renderModePill(){
  const pill=$('#modePill');
  let text, cls;
  if(state.mode==='solo'){
    if(tutorialActive){text='Tutoriel guidé';cls='live';}
    else if(state.soloOver){
      if(state.isDaily){
        text = state.soloResult==='win' ? `📅 Défi du jour ${isDailyRemix()?'remix':'classique'} — ${formatDailyDate(state.dailyDate)} — Victoire !` : `📅 Défi du jour ${isDailyRemix()?'remix':'classique'} — ${formatDailyDate(state.dailyDate)} — Défaite`;
      } else {
        text = state.gameVariant==='lost' ? `💎 Gemme perdue — ${state.soloResult==='win'?'Victoire !':'Défaite'}` : (state.gameVariant==='space'?`🚀 Orapa Space — ${state.soloResult==='win'?'Victoire !':'Défaite'}`:(isEarthSky()?`🌍☁️ Terre et Ciel — ${state.soloResult==='win'?'Victoire !':'Défaite'}`:`🎲 Grille aléatoire — ${state.soloResult==='win'?'Victoire !':'Défaite'}`));
      }
      cls = state.soloResult==='win' ? 'win' : 'lose';
    } else {
      text = state.isDaily ? `📅 Défi du jour ${isDailyRemix()?'remix':'classique'} — ${formatDailyDate(state.dailyDate)}` : (state.gameVariant==='lost'?'💎 Gemme perdue':(state.gameVariant==='space'?'🚀 Orapa Space':(isEarthSky()?'🌍☁️ Terre et Ciel':'🎲 Grille aléatoire')));
      cls = 'live';
    }
  } else {
    text = state.started ? 'Partie en cours' : (isEarthSky()?'Placement des gemmes et des astres':(state.gameVariant==='space'?'Placement des planètes':'Placement des gemmes'));
    cls = state.started ? 'live' : '';
  }
  pill.className = 'mode-pill' + (cls ? (' '+cls) : '');
  pill.querySelector('span:last-child').textContent = text;
}
function renderControls(){
  const isSpace=state.gameVariant==='space';
  const earthSky=isEarthSky();
  const lab=isDailyLab();
  $('#appGameTitle').textContent=lab?'🧬 Orapa Remix':(earthSky?'🌍☁️ Terre et Ciel':(isSpace?'🪐 Orapa Space':'💎 Orapa Mine'));
  $('#paletteTitle').textContent=lab?'Pièces à placer':(earthSky?(state.mode==='solo'?'Gemmes et astres à placer':(state.earthSkyMineOnTop==null?'Gemmes et astres à placer':(state.earthSkyMineOnTop?'Gemmes à placer':'Astres à placer'))):(isSpace?'Planètes à placer':'Gemmes à placer'));
  $('#boardSectionTitle').textContent=lab?'Grille du défi remix':(earthSky?'Double grille Terre et Ciel':(isSpace?'Carte spatiale':'Plateau de la mine'));
  $('#masterSubtitle').textContent=lab?'Défi du jour remix':(earthSky?'Entre mine et espace':(isSpace?'Console de l’explorateur':'Console du maître du jeu'));
  $('#masterSubtitle').style.display=(state.isDaily||lab)?'none':'';
  // Ces options ne servent qu'à préparer une grille classique côté maître du jeu.
  // Elles ne doivent jamais réapparaître lors du rendu d'une partie en cours.
  const showSetupOptions=state.mode==='gm'&&!state.started&&state.gameVariant!=='lost';
  $('#setupOptions').style.display=showSetupOptions?'flex':'none';
  $('#setupHint').textContent=state.gameVariant==='lost'
    ?'Place sept gemmes sur la grille : celle qui restera dans la réserve deviendra la gemme perdue.'
    :(earthSky?(state.earthSkyMineOnTop==null?'Pose la première gemme ou le premier astre dans la moitié de ton choix pour déterminer la disposition.':'Chaque famille reste dans sa moitié · tape pour pivoter · reste appuyé pour retourner en miroir'):`Glisse une ${isSpace?'planète':'gemme'} sur la grille · tape dessus pour la faire pivoter de 90° · reste appuyé pour la retourner en miroir`);
  const gmPreStart = state.mode==='gm' && !state.started;
  $('#btnRandom').style.display = gmPreStart ? '' : 'none';
  $('#btnStart').style.display = gmPreStart ? '' : 'none';
  $('#btnEndGame').style.display = (state.mode==='gm' && state.started) ? '' : 'none';
  $('#btnShareGrid').style.display = gmPreStart ? '' : 'none';
  let startBlockReason = '';
  if(state.mode==='gm' && !state.started){
    const unplacedCount = state.pieces.filter(p=>!p.center).length;
    const conflictCount = computeInvalidPieceIds(state.pieces).size;
    if(state.gameVariant==='lost'&&unplacedCount!==1) startBlockReason = 'Place exactement sept gemmes avant de démarrer ou de partager.';
    else if(state.gameVariant!=='lost'&&unplacedCount>0) startBlockReason = earthSky?'Place toutes les gemmes et tous les astres avant de démarrer.':`Place toutes les ${isSpace?'planètes':'gemmes'} avant de démarrer.`;
    else if(conflictCount>0) startBlockReason = `${conflictCount} ${earthSky?'élément':(isSpace?'planète':'gemme')}${conflictCount>1?'s':''} en conflit (en rouge) à corriger avant de démarrer.`;
  }
  $('#btnStart').disabled = state.started || !!startBlockReason;
  $('#btnShareGrid').disabled = !gmPreStart || !!startBlockReason;
  $('#startBlockMsg').textContent = startBlockReason;
  // Hauteur réservée dans tous les modes de création : l'apparition d'un
  // conflit ne déplace plus les réserves ni le plateau.
  $('#startBlockMsg').style.display = gmPreStart ? 'block' : 'none';
  $('#btnPropose').style.display = (state.mode==='solo' && !state.soloOver) ? '' : 'none';
  const proposeBlocked=state.mode==='solo'&&!state.soloOver&&state.gameVariant!=='lost'&&state.pieces.some(piece=>!piece.center);
  $('#btnPropose').disabled=proposeBlocked;
  $('#btnPropose').title=proposeBlocked?'Place toutes les pièces avant de proposer une solution.':'';
  $('#btnHint').style.display = (state.mode==='solo' && !state.soloOver) ? '' : 'none';
  $('#btnDraft').style.display = (state.mode==='solo' && !state.soloOver && !tutorialActive) ? '' : 'none';
  if(state.mode!=='solo'||state.soloOver){hintModeActive=false;draftModeActive=false;}
  updateCellToolsUI();
  $('#btnBackToGM').style.display = 'none';
  const soloReveal = state.mode==='solo' && state.soloOver;
  $('#btnToggleGuess').style.display = soloReveal ? '' : 'none';
  $('#btnToggleSecret').style.display = soloReveal ? '' : 'none';
  $('#btnToggleGuess').textContent = (state.soloShowGuess?'👁 ':'🚫 ') + (lab?'Mes pièces':(earthSky?'Ma grille':(isSpace?'Mes planètes':'Mes gemmes')));
  $('#btnToggleSecret').textContent = (state.soloShowSecret?'👁 ':'🚫 ') + (lab?'Pièces à trouver':(earthSky?'Grille à trouver':(isSpace?'Planètes à trouver':'Gemmes à trouver')));
  const showGridId = soloReveal && !!state.gridId && !lab;
  $('#gridIdRow').style.display = showGridId ? 'flex' : 'none';
  if(showGridId){
    $('#gridIdText').textContent = publicGridId(state.gridId);
    $('#btnCopyGridId').textContent = '📋 Copier';
  }
  $('#btnReplayVictory').style.display = (state.mode==='solo' && state.soloOver) ? '' : 'none';
  $('#btnReset').style.display = state.isDaily ? 'none' : '';
  updatePlacementSurveyTools();
  const proposeButton=$('#btnPropose');
  const showAttemptCounter=state.mode==='solo'&&!state.soloOver&&!state.isDaily&&!lab&&state.gameVariant!=='lost'&&!tutorialActive;
  proposeButton.classList.toggle('has-attempt-counter',showAttemptCounter);
  if(state.gameVariant==='lost')proposeButton.textContent='💎 Choisir la gemme perdue';
  else if(showAttemptCounter){
    const remaining=Math.max(1,2-(Number(state.soloAttempts)||0));
    proposeButton.innerHTML=`<span>✅ Proposer une solution</span><span class="attempt-counter${remaining===1?' last':''}" aria-label="${remaining} proposition${remaining>1?'s':''} restante${remaining>1?'s':''}" title="Propositions restantes">${remaining} essai${remaining>1?'s':''}</span>`;
  }else proposeButton.textContent='✅ Proposer une solution';
}
function renderAll(){
  renderModePill();
  renderControls();
  renderLabels();
  renderBgGrid();
  renderPalette();
  renderPieces();
  renderTraces();
  renderHistory();
  buildMixBoard();
}

function shapeIconSVG(type, size){
  size = size||22;
  if(type==='spaceBlackHole')return `<svg class="mix-icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-label="Trou noir"><circle cx="12" cy="12" r="9" fill="#050407" stroke="#8d6ec4" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="#000" stroke="#6caed6" stroke-width="1.5"/></svg>`;
  if(type==='spaceWormhole')return `<svg class="mix-icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-label="Trou de ver"><circle cx="12" cy="12" r="9" fill="#08060c" stroke="#8d6ec4" stroke-width="2"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#75b6db" stroke-width="1.5"/><circle cx="12" cy="12" r="2" fill="#111827"/></svg>`;
  if(type==='spaceRing'){
    const parts=spaceRingVisualParts();
    const points=parts.flat();
    const xs=points.map(point=>point[0]),ys=points.map(point=>point[1]),pad=.2;
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    return `<svg class="mix-icon" width="${size}" height="${size}" viewBox="${minX-pad} ${minY-pad} ${(maxX-minX)+2*pad} ${(maxY-minY)+2*pad}" aria-label="Planète annulaire blanche">${parts.map(part=>`<polygon points="${part.map(point=>point.join(',')).join(' ')}" fill="#f5f1e8"/>`).join('')}</svg>`;
  }
  const shape = SHAPES[type];
  const pts = shape.pts.map(v=> transformVertex(v,false,0,{x:0,y:0}));
  const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const pad=0.2;
  const def = CONFIG.PIECES[type];
  const fill = def.isDiamond ? 'rgba(207,216,220,0.7)' : def.hex;
  const stroke = def.isOnyx ? '#cfd8dc' : 'rgba(0,0,0,.4)';
  return `<svg class="mix-icon" width="${size}" height="${size}" viewBox="${minX-pad} ${minY-pad} ${(maxX-minX)+2*pad} ${(maxY-minY)+2*pad}">
    <polygon points="${polyPointsAttr(pts)}" fill="${fill}" stroke="${stroke}" stroke-width="0.05"/>
  </svg>`;
}
function remixPieceTypesHtml(types,size=18){
  return `<span class="remix-piece-list">${(types||[]).map(type=>shapeIconSVG(type,size)).join('')}</span>`;
}
function lostGemChoiceMarkup(type,selected){
  const shape=SHAPES[type],def=CONFIG.PIECES[type],points=shape.pts.map(([x,y])=>`${50+x*20},${50+y*20}`).join(' ');
  return `<button type="button" class="lost-gem-choice${selected===type?' selected':''}" data-lost-type="${type}" aria-label="${escapeHtml(def.label)}"><svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="${points}" fill="${def.isDiamond?'rgba(207,216,220,.55)':def.hex}" stroke="${def.isOnyx?'#cfd8dc':'rgba(255,255,255,.35)'}" stroke-width="1.5"/></svg></button>`;
}
function renderLostGemChoices(hostId,selected,onSelect){
  const host=$(hostId);host.classList.toggle('has-selection',!!selected);host.innerHTML=TYPE_ORDER.map(type=>lostGemChoiceMarkup(type,selected)).join('');
  host.querySelectorAll('[data-lost-type]').forEach(button=>button.onclick=()=>onSelect(button.dataset.lostType));
}
function openLostSolutionModal(){
  const selectLostType=type=>{state.selectedMissingType=type;renderLostGemChoices('#lostGemChoices',type,selectLostType);$('#confirmLostSolution').disabled=false;};
  state.selectedMissingType=null;renderLostGemChoices('#lostGemChoices',null,selectLostType);
  $('#confirmLostSolution').disabled=true;$('#lostSolutionModal').classList.add('open');
}
function buildMixBoard(){
  const el = $('#mixBoard');
  function colorDot(type){
    const def=CONFIG.PIECES[type];
    const color=def.isDiamond?'#cfd8dc':def.hex;
    const outline=(type==='white'||type==='rhombus')?'box-shadow:inset 0 0 0 1px rgba(55,45,35,.5);':'';
    return `<span class="mix-combo-dot" style="background:${color};${outline}" aria-label="${escapeHtml(def.label)}"></span>`;
  }
  function row(types, resultKey){
    const icons = types.map(t=> colorDot(t)).join('<span style="color:var(--text-faint);font-size:.8rem;">+</span>');
    const res = CONFIG.MIX[resultKey];
    return `<div class="mix-row">${icons}<span style="color:var(--text-faint);">=</span>
      <span class="mix-swatch" style="background:${res.hex}"></span><span class="mix-name">${res.name}</span></div>`;
  }
  const baseMixMarkup=`
    <div class="mix-quad">
      <div class="mix-block">
        ${row(['red','yellow'],'red+yellow')}
        ${row(['red','blue'],'blue+red')}
        ${row(['yellow','blue'],'blue+yellow')}
      </div>
      <div class="mix-block">
        ${row(['red','yellow','white'],'red+white+yellow')}
        ${row(['red','blue','white'],'blue+red+white')}
        ${row(['yellow','blue','white'],'blue+white+yellow')}
      </div>
    </div>
    <hr class="mix-sep">
    <div class="mix-quad">
      <div class="mix-block">
        ${row(['red','white'],'red+white')}
        ${row(['yellow','white'],'white+yellow')}
        ${row(['blue','white'],'blue+white')}
      </div>
      <div class="mix-block">
        ${row(['red','yellow','blue'],'blue+red+yellow')}
        ${row(['red','yellow','blue','white'],'blue+red+white+yellow')}
      </div>
    </div>`;
  const blackHoleMarkup=state.includeBlackHole?`<hr class="mix-sep"><div class="mix-section-title"><span>🕳️</span><span>Trou noir</span></div><p class="mix-option-text"><b>Disparue :</b> l’onde entre directement dans le trou noir et ne ressort pas.</p><p class="mix-option-text"><b>Prisonnière :</b> l’onde reste prise dans une boucle. Ce résultat est représenté par des barreaux clairs.</p><div class="mix-space-examples"><figure><figcaption>Disparue :</figcaption><img src="Ressources/space-disappeared-example.png" alt="Exemple d’une onde disparue dans le trou noir"></figure><figure><figcaption>Emprisonnée :</figcaption><img src="Ressources/space-trapped-example.png" alt="Exemple d’une onde emprisonnée après une réfraction"></figure></div>`:'';
  const wormholeMarkup=state.includeWormhole?`<hr class="mix-sep"><div class="mix-section-title"><span>🌀</span><span>Trous de ver</span></div><p class="mix-option-text">Une onde qui entre dans un trou de ver ressort de l’autre dans la même direction, sans rebond ni modification de couleur. Une même onde peut emprunter la paire plusieurs fois.</p>`:'';
  if(state.gameVariant==='space'){
    el.innerHTML=`${baseMixMarkup}${blackHoleMarkup}${wormholeMarkup}`;
    return;
  }
  el.innerHTML = `
    ${baseMixMarkup}
    ${state.includeSapphire ? `
    <hr class="mix-sep">
    <div class="mix-section-title">${shapeIconSVG('sapphire')}<span>Saphir bleu ciel — compte comme bleu + blanc à chaque contact</span></div>
    <p class="mix-reminder mix-warning"><span>⚠️</span><span>Le Saphir bleu ciel doit pouvoir être atteint directement par au moins 3 ondes différentes, sans rebond.</span></p>
    <div class="mix-quad">
      <div class="mix-block">
        ${row(['sapphire'],'blue+white')}
        ${row(['sapphire','white'],'blue+white')}
        ${row(['sapphire','blue'],'blue+white')}
      </div>
      <div class="mix-block">
        ${row(['sapphire','red'],'blue+red+white')}
        ${row(['sapphire','yellow'],'blue+white+yellow')}
        ${row(['sapphire','red','yellow'],'blue+red+white+yellow')}
      </div>
    </div>` : ''}
    ${state.includeGray ? `
    <hr class="mix-sep">
    <div class="mix-section-title">${shapeIconSVG('gray')}<span>Diamant</span></div>
    <p class="mix-option-text">Le diamant ne modifie pas la couleur de l’onde.<br>Si l’onde vient heurter le diamant en plus des autres gemmes, sa couleur reste déterminée uniquement par les autres gemmes.</p>` : ''}
    ${state.includeOnyx ? `
    <hr class="mix-sep">
    <div class="mix-section-title">${shapeIconSVG('onyx')}<span>Corps noir</span></div>
    <p class="mix-option-text">Le corps noir absorbe l’onde sans la renvoyer.</p>
    <img class="mix-onyx-example" src="Ressources/onyx-absorption-example.png" alt="Exemple d’une onde absorbée par le corps noir">` : ''}
    ${isEarthSky()?blackHoleMarkup+wormholeMarkup:''}`;
}

// ---------------------------------------------------------------------
// INTERACTIONS — tap = pivoter, appui long = miroir, glisser = déplacer
// ---------------------------------------------------------------------
function attachPieceInteraction(el, piece){
  // Safari iOS n'applique pas toujours touch-action:none aux formes SVG.
  // Bloque son scroll natif uniquement si le geste commence sur une gemme.
  const keepPieceGesture=event=>event.preventDefault();
  el.addEventListener('touchstart',keepPieceGesture,{passive:false});
  el.addEventListener('touchmove',keepPieceGesture,{passive:false});
  el.addEventListener('pointerdown', ev=> onPieceDown(ev, piece, el));
}
let toastTimer = null;
function showToast(msg,duration=1600,tone='neutral'){
  let toast = document.getElementById('toastMsg');
  if(!toast){
    toast = document.createElement('div');
    toast.id = 'toastMsg';
    toast.className = 'toast-msg';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.toggle('error',tone==='error');
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> toast.classList.remove('show'), duration);
}
function showErrorToast(msg,duration=1600){showToast(msg,duration,'error');}
function lockViewportAnchoringForPieceGesture(){
  if(!isFirefox())return ()=>{};
  const root=document.documentElement,body=document.body;
  const previousRoot=root.style.overflowAnchor;
  const previousBody=body.style.overflowAnchor;
  root.style.overflowAnchor='none';
  body.style.overflowAnchor='none';
  return ()=>{
    root.style.overflowAnchor=previousRoot;
    body.style.overflowAnchor=previousBody;
  };
}
function revealEarthSkyReserveMove(previousAssignment){
  if(!isEarthSky()||state.mode!=='gm'||state.started)return false;
  const wasAssigned=previousAssignment!=null;
  const isAssigned=state.earthSkyMineOnTop!=null;
  if(wasAssigned===isAssigned)return false;
  const target=isAssigned?$('#earthSkyBottomPaletteTitle'):$('#paletteTitle');
  if(!target)return false;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const rect=target.getBoundingClientRect();
    const viewportHeight=window.visualViewport?.height||window.innerHeight;
    const desiredTop=isAssigned?Math.min(viewportHeight*.7,viewportHeight-110):90;
    let delta=rect.top-desiredTop;
    // Il s'agit d'un accompagnement visuel ponctuel, pas d'un recentrage.
    delta=Math.max(-240,Math.min(240,delta));
    if(isAssigned)delta=Math.max(80,delta);
    else delta=Math.min(-80,delta);
    window.scrollBy({top:delta,left:0,behavior:'auto'});
  }));
  return true;
}
function onPieceDown(ev, piece, el){
  if(!piecesEditable()) return;
  if(tutorialActive&&!((tutorialStage===7&&piece.id===tutorialWrongPieceId)||([11,12].includes(tutorialStage)&&piece.id===tutorialPlacementPieceId))){showErrorToast('Utilise uniquement l’élément mis en évidence.');return;}
  ev.preventDefault();
  try{ el.setPointerCapture(ev.pointerId); }catch(e){}
  const startX=ev.clientX, startY=ev.clientY;
  const startedPlaced=!!piece.center;
  const unlockViewportAnchoring=lockViewportAnchoringForPieceGesture();
  let viewportAnchoringLocked=true;
  const releaseViewportAnchoring=()=>{
    if(!viewportAnchoringLocked)return;
    viewportAnchoringLocked=false;
    requestAnimationFrame(unlockViewportAnchoring);
  };
  let moved=false, longPressed=false, dragging=false;
  let ghost=null;
  let ghostFrame=0, ghostX=startX, ghostY=startY, ghostHalfW=0, ghostHalfH=0;
  const boardRect = ()=> boardEl.getBoundingClientRect();
  const cs = ()=> boardRect().width / COLS;

  const longPressTimer = setTimeout(()=>{
    if(!moved){
      longPressed = true;
      piece.flipped = !piece.flipped;
      resnapAfterTransform(piece);
      saveState();
      el.classList.add('flip-pulse');
      setTimeout(()=>el.classList.remove('flip-pulse'),350);
      if(navigator.vibrate) navigator.vibrate(15);
      refreshPieceIncrementally(piece);
      tutorialAfterPieceAction(piece);
    }
  }, 480);

  function startDrag(){
    dragging = true;
    el.classList.add('dragging');
    ghost = document.createElement('div');
    ghost.style.position='fixed'; ghost.style.zIndex=999; ghost.style.pointerEvents='none';
    const shape = SHAPES[piece.type];
    const pts = shape.pts.map(v=> transformVertex(v, piece.flipped, piece.rotation, {x:0,y:0}));
    const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const w=maxX-minX, h=maxY-minY, pad=0.15;
    const csVal = cs();
    ghost.style.width = ((w+2*pad)*csVal)+'px';
    ghost.style.height = ((h+2*pad)*csVal)+'px';
    ghost.style.left='0';
    ghost.style.top='0';
    ghost.style.willChange='transform';
    ghostHalfW=((w+2*pad)*csVal)/2;
    ghostHalfH=((h+2*pad)*csVal)/2;
    const def = CONFIG.PIECES[piece.type];
    const ringParts=def.isRing?spaceRingVisualParts().map(part=>part.map(v=>transformVertex(v,piece.flipped,piece.rotation,{x:0,y:0}))):[];
    const ghostShape=(def.isBlackHole||def.isWormhole)
      ? `<circle cx="0" cy="0" r=".46" fill="#050407" stroke="${def.isWormhole?'#8d6ec4':'#655b72'}" stroke-width=".1"/>${def.isWormhole?'<circle cx="0" cy="0" r=".25" fill="none" stroke="#75b6db" stroke-width=".055"/>':''}`
      : def.isRing
        ? ringParts.map(part=>`<polygon points="${polyPointsAttr(part)}" fill="${def.hex}" stroke="${def.hex}" stroke-width=".01"/>`).join('')
        : `<polygon points="${polyPointsAttr(pts)}" fill="${def.isDiamond?'rgba(207,216,220,0.55)':def.hex}" stroke="rgba(0,0,0,.4)" stroke-width="0.06"/>`;
    ghost.innerHTML = `<svg viewBox="${minX-pad} ${minY-pad} ${w+2*pad} ${h+2*pad}" width="100%" height="100%">${ghostShape}</svg>`;
    document.body.appendChild(ghost);
    positionGhost(ev.clientX, ev.clientY);
  }
  function positionGhost(x,y){
    ghostX=x; ghostY=y;
    if(ghostFrame) return;
    ghostFrame=requestAnimationFrame(()=>{
      ghostFrame=0;
      if(!ghost?.isConnected) return;
      ghost.style.transform=`translate3d(${ghostX-ghostHalfW}px,${ghostY-ghostHalfH}px,0)`;
    });
  }
  function cleanupGesture(){
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('blur', onCancel);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if(ghostFrame){cancelAnimationFrame(ghostFrame);ghostFrame=0;}
  }
  function onVisibilityChange(){
    if(document.hidden) onCancel();
  }
  function onMove(e){
    if(e.pointerId!==ev.pointerId)return;
    if(e.cancelable)e.preventDefault();
    const dx=e.clientX-startX, dy=e.clientY-startY;
    if(!moved && Math.hypot(dx,dy) > 9){ moved=true; clearTimeout(longPressTimer); startDrag(); }
    if(dragging) positionGhost(e.clientX, e.clientY);
  }
  function onUp(e){
    if(e.pointerId!==ev.pointerId)return;
    if(e.cancelable)e.preventDefault();
    cleanupGesture();
    clearTimeout(longPressTimer);
    if(dragging){
      const previousEarthSkyAssignment=isEarthSky()?state.earthSkyMineOnTop:undefined;
      const rect = boardRect();
      const cellsz = rect.width / COLS;
      const rawX = (e.clientX - rect.left) / cellsz;
      const rawY = (e.clientY - rect.top) / cellsz;
      const insideEarthSkyBoard=isEarthSky()&&e.clientX>=rect.left&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom;
      if(insideEarthSkyBoard&&state.earthSkyMineOnTop==null){
        const placedOnTop=rawY<ROWS;
        state.earthSkyMineOnTop=earthSkyPieceIsSpace(piece)?!placedOnTop:placedOnTop;
      }
      const {hw,hh} = boundingHalfExtents(piece);
      const {x:cx,y:cy} = snapPieceCenterWithinBounds(rawX, rawY, piece);
      const marginX = (state.isDaily||isDailyLab()) ? hw*cellsz : 0;
      const marginY = (state.isDaily||isDailyLab()) ? hh*cellsz : 0;
      const withinBoard = e.clientX>=rect.left-marginX && e.clientX<=rect.right+marginX && e.clientY>=rect.top-marginY && e.clientY<=rect.bottom+marginY;
      piece.center = withinBoard ? {x:cx,y:cy} : null;
      if(isEarthSky()&&!state.pieces.some(candidate=>candidate.center))state.earthSkyMineOnTop=null;
      ghost.remove();
      el.classList.remove('dragging');
      saveState();
      const reserveMoved=revealEarthSkyReserveMove(previousEarthSkyAssignment);
      refreshPieceIncrementally(piece,{paletteMembershipChanged:startedPlaced!==!!piece.center||reserveMoved});
      releaseViewportAnchoring();
      tutorialAfterPiecePlacement(piece);
    } else if(!longPressed){
      piece.rotation = (piece.rotation + 90) % 360;
      resnapAfterTransform(piece);
      saveState();
      refreshPieceIncrementally(piece);
      releaseViewportAnchoring();
      tutorialAfterPieceAction(piece);
    } else {
      releaseViewportAnchoring();
    }
  }
  function onCancel(e){
    if(e?.pointerId!==undefined&&e.pointerId!==ev.pointerId)return;
    cleanupGesture();
    clearTimeout(longPressTimer);
    if(ghost?.isConnected) ghost.remove();
    el.classList.remove('dragging');
    releaseViewportAnchoring();
  }
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('blur', onCancel);
  document.addEventListener('visibilitychange', onVisibilityChange);
}

// ---------------------------------------------------------------------
// GAME ACTIONS
// ---------------------------------------------------------------------
function timeNow(){ const d=new Date(); return d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit'}); }

function onLabelClick(side,index){
  if(tutorialActive){
    const allowed=tutorialKind==='space'
      ? spaceTutorialWaitingStage(tutorialStage)&&tutorialTargetLabel&&side===tutorialTargetLabel.side&&index===tutorialTargetLabel.index
      : tutorialStage===1&&tutorialTargetLabel&&side===tutorialTargetLabel.side&&index===tutorialTargetLabel.index;
    if(!allowed){showErrorToast('Touche l’entrée mise en évidence.');return;}
  }
  if(state.labelColor[side][index] !== undefined) return;
  registerSoloAction('ray');
  const piecesForRay = state.mode==='solo' ? state.secretPieces : state.pieces;
  const result = simulateBeam(side,index,piecesForRay);
  applyBeamLabelResult(side,index,result,piecesForRay);
  const entryLabelTxt = labelText(side,index);
  let text;
  if(result.absorbed){
    const outcome=result.absorbed==='loop'?'Prisonnière':(result.absorbed==='disappeared'?'Disparue':'Absorbé');
    text = `<b>${entryLabelTxt}</b> — ${outcome}`;
    if(result.absorbed==='loop'&&state.mode==='solo'&&state.gameVariant==='space'&&currentPlayerAccount?.session_token){awardSpaceEvent('trapped').catch(()=>{});}
  } else {
    const bounced = result.exitSide===side && result.exitIndex===index;
    const exitLabel = labelText(result.exitSide, result.exitIndex);
    text = bounced
      ? `<b>${entryLabelTxt}</b> ↔ — ${result.color.name}`
      : `<b>${entryLabelTxt}</b> — <b>${exitLabel}</b> — ${result.color.name}`;
  }
  state.history.push({ text, hex: result.color.hex, time: timeNow(), kind:'ray' });
  if(state.mode!=='solo'){
    state.traces.push({ points: result.points, hex: result.color.hex });
  }
  saveState();
  queueActiveAttemptAction('ray');
  renderLabels(); renderHistory(); renderTraces();
  if(showFirstWaveHelp&&!tutorialActive)setTimeout(()=>showUsedLabelFeedback(side,index),0);
  if(tutorialActive) tutorialAfterRay(result);
}

function gemDisplayName(piece){
  const def = CONFIG.PIECES[piece.type];
  if(def.colorKey) return CONFIG.MIX[def.colorKey].name;
  return def.label;
}
let hintModeActive = false;
let draftModeActive = false;
function setHintMode(active){
  hintModeActive=!!active;
  draftModeActive=false;
  updateCellToolsUI();
}
function setDraftMode(active){
  draftModeActive=!!active;
  if(draftModeActive)hintModeActive=false;
  updateCellToolsUI();
}
function toggleDraftCell(r,c,cellEl){
  const key=r+','+c;
  state.draftEmptyCells=state.draftEmptyCells&&typeof state.draftEmptyCells==='object'?state.draftEmptyCells:{};
  if(state.draftEmptyCells[key])delete state.draftEmptyCells[key];else state.draftEmptyCells[key]=true;
  cellEl?.classList.toggle('draft-empty',!!state.draftEmptyCells[key]);
  saveState();
}
// Repasser sur une case pendant le même geste inverse à nouveau son état.
function installDraftDrag(board,{enabled,cellAt,toggle}){
  if(!board||board.dataset.draftDragInstalled)return;
  board.dataset.draftDragInstalled='true';
  let gesture=null,suppressClick=false,suppressContext=false;
  const cellFromPoint=(x,y)=>{
    for(const element of document.elementsFromPoint(x,y)){
      const cell=cellAt(element);
      if(cell&&board.contains(cell))return cell;
    }
    return null;
  };
  const visit=(x,y)=>{
    const cell=cellFromPoint(x,y);if(!cell){gesture.lastKey=null;return;}
    const key=cell.dataset.cell??`${cell.dataset.row},${cell.dataset.col}`;
    if(gesture.lastKey===key)return;
    gesture.lastKey=key;toggle(cell);
  };
  board.addEventListener('pointerdown',event=>{
    const right=event.pointerType!=='touch'&&event.button===2;
    if(gesture||!enabled(right)||(!right&&event.button!==0)||!cellFromPoint(event.clientX,event.clientY))return;
    gesture={pointerId:event.pointerId,right,lastKey:null,x:event.clientX,y:event.clientY};
    if(right)suppressContext=gesture;else suppressClick=true;
    event.preventDefault();event.stopPropagation();
    try{board.setPointerCapture(event.pointerId);}catch(_error){}
    visit(event.clientX,event.clientY);
  },true);
  window.addEventListener('pointermove',event=>{
    if(!gesture||gesture.pointerId!==event.pointerId)return;
    if(event.cancelable)event.preventDefault();
    const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y,steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/5));
    for(let i=1;i<=steps;i++)visit(gesture.x+dx*i/steps,gesture.y+dy*i/steps);
    gesture.x=event.clientX;gesture.y=event.clientY;
  },{passive:false});
  const finish=event=>{
    if(!gesture||gesture.pointerId!==event.pointerId)return;
    try{if(board.hasPointerCapture(event.pointerId))board.releasePointerCapture(event.pointerId);}catch(_error){}
    const finishedGesture=gesture,right=gesture.right;gesture=null;
    setTimeout(()=>{if(right){if(suppressContext===finishedGesture)suppressContext=false;}else suppressClick=false;},right?1000:100);
  };
  window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);
  board.addEventListener('click',event=>{if(!suppressClick)return;suppressClick=false;event.preventDefault();event.stopImmediatePropagation();},true);
  board.addEventListener('contextmenu',event=>{if(!suppressContext)return;event.preventDefault();event.stopImmediatePropagation();},true);
}
installDraftDrag(document.getElementById('board'),{
  enabled:right=>state.mode==='solo'&&!state.soloOver&&!tutorialActive&&(right||draftModeActive),
  cellAt:element=>element.closest?.('.cellhit'),
  toggle:cell=>toggleDraftCell(Number(cell.dataset.row),Number(cell.dataset.col),cell)
});
function resetCellTools(){
  hintModeActive=false;
  draftModeActive=false;
  updateCellToolsUI();
}
function updateCellToolsUI(){
  const hintButton=document.getElementById('btnHint'),draftButton=document.getElementById('btnDraft');
  if(hintButton){
    hintButton.classList.toggle('active',hintModeActive);
    hintButton.textContent=hintModeActive?'🔍 Mode indice activé':'🔍 Demander un indice';
  }
  if(draftButton){
    draftButton.classList.toggle('active',draftModeActive);
    draftButton.textContent=draftModeActive?'◻️ Masquage activé':'◻️ Masquer les cases';
  }
  document.getElementById('board')?.classList.toggle('cell-tool-active',hintModeActive||draftModeActive);
  document.getElementById('board')?.classList.toggle('draft-drag-active',draftModeActive&&state.mode==='solo'&&!tutorialActive);
}

async function onCellClick(r,c,cellEl){
  const key = r+','+c;
  if(draftModeActive&&state.mode==='solo'&&!state.soloOver){
    toggleDraftCell(r,c,cellEl);
    return;
  }
  if(tutorialActive&&(![5,15,17].includes(tutorialStage)||!tutorialTargetCell||r!==tutorialTargetCell.r||c!==tutorialTargetCell.c)){showErrorToast('Touche la case mise en \u00e9vidence.');return;}
  if(state.cellUsed[key]) return;
  if(state.mode==='solo' && !hintModeActive) return;
  const coord = activeLeftLabels()[r] + (c+1);
  if(state.mode==='solo'){
    if(!tutorialActive&&!await gameConfirm(`Révéler le contenu de la case ${coord} ?`,'Demander un indice','Révéler','Annuler')) return;
    registerSoloAction('coord');
  }
  state.cellUsed[key] = true;
  const piecesForQuery = state.mode==='solo' ? state.secretPieces : state.pieces;
  const pieces = piecesAtCoordinateCell(r,c,piecesForQuery);
  let text, hex;
  let hexes=null;
  if(pieces.length){
    const results=pieces.map(piece=>({name:gemDisplayName(piece),hex:CONFIG.PIECES[piece.type].hex}));
    text = `<b>${coord}</b> — ${results.map(result=>result.name).join(' / ')}`;
    hexes=results.map(result=>result.hex);
    hex=hexes[0];
    if(state.mode==='solo') state.coordDots.push({x:c+0.5,y:r+0.5,hex,hexes});
  } else {
    text = `<b>${coord}</b> — Vide`;
    hex = '#6b6355';
    state.emptyMarks.push({x:c+0.5, y:r+0.5});
  }
  state.history.push({text,hex,hexes,time:timeNow(),kind:'coord'});
  if(state.mode==='solo') setHintMode(false);
  saveState();
  queueActiveAttemptAction('coord');
  renderHistory();
  renderTraces();
  cellEl.classList.remove('queried'); void cellEl.offsetWidth; cellEl.classList.add('queried');
  if(tutorialActive) tutorialAfterCell();
}

// ---------------------------------------------------------------------
// TOP LEVEL EVENTS
// ---------------------------------------------------------------------
function showHome(){
  document.body.classList.add('home-view');
  window.scrollTo({top:0,behavior:'smooth'});
}
function showGame(){
  document.body.classList.remove('home-view');
  window.scrollTo({top:0,behavior:'smooth'});
  setTimeout(()=>{ computeCellSize(); renderAll(); },0);
}
async function resumeServerAttempt(attempt){
  if(!attempt)return;
  activeAttempt=attempt;
  if(attempt.game_kind==='dailyStreet')return window.OrapaStreetPrototype?.openDaily(attempt);
  if(attempt.game_kind==='dailyRemix')return startDailyLabChallenge(attempt);
  if(attempt.game_kind==='daily')return startDailyChallenge(attempt);
  if(attempt.game_kind==='lost')return startLostGame(attempt.reference);
  if(attempt.game_kind==='space')return startSpaceSoloGame(attempt.reference);
  if(attempt.game_kind==='earthSky')return startEarthSkySoloGame(attempt.reference);
  if(attempt.game_kind==='street')return window.OrapaStreetPrototype?.resume(attempt);
  return startSoloGame(attempt.reference);
}
let enterSoloPending=false;
async function enterSolo(){
  if(enterSoloPending)return;
  enterSoloPending=true;
  const homeSoloButton=$('#homeSolo');
  if(homeSoloButton){homeSoloButton.disabled=true;homeSoloButton.setAttribute('aria-busy','true');}
  try{
  if(!currentPlayerAccount){
    $('#soloAccountPromptModal').classList.add('open');
    return;
  }
  if(state.mode==='solo' && !state.soloOver){
    if(!await activeSoloGridIsAllowed())return;
    if(state.isDaily){
      try{
        await flushActiveAttemptActions();
        const dailyKind=state.dailyKind||'classic';
        const displayedTarget={kind:dailyKind==='remix'?'dailyRemix':'daily',reference:state.dailyDate};
        const [status,serverAttempt]=await Promise.all([refreshDailyStatusFromSupabase(true,dailyKind),fetchActiveAttempt()]);
        if(status.alreadyPlayed){
          state.soloOver=true;
          state.soloResult=status.attempt?.result==='win'?'win':'lose';
          saveState();
          if(attemptMatches(displayedTarget,serverAttempt)){activeAttempt=serverAttempt;await finishActiveAttempt();openSoloChoiceModal();return;}
        }
        if(!attemptMatches(displayedTarget,serverAttempt)){
          state.soloOver=true;
          saveState();
          if(!serverAttempt){openSoloChoiceModal();return;}
          const choice=await activeAttemptChoice(`Une partie ${activeAttemptSentenceLabel(serverAttempt)} est en cours. Celle-ci sera perdue si vous démarrez une nouvelle grille.`);
          if(choice==='continue')await resumeServerAttempt(serverAttempt);
          else if(choice==='abandon')try{if(await abandonServerAttempt(serverAttempt))openSoloChoiceModal();}catch(error){showErrorToast('Impossible d’abandonner la partie en cours. Vérifie ta connexion puis réessaie.');}
          return;
        }
        activeAttempt=serverAttempt;
      }catch(error){showErrorToast('Impossible de vérifier le défi du jour. Vérifie ta connexion puis réessaie.');return;}
    }
    const choice=await activeAttemptChoice(`Une partie ${activeAttemptSentenceLabel({game_kind:attemptKindForState()})} est en cours. Celle-ci sera perdue si vous démarrez une nouvelle grille.`);
    if(choice==='continue')showGame();
    else if(choice==='abandon'&&await abandonCurrentLocalAttempt())openSoloChoiceModal();
    return;
  }
  try{
    const serverAttempt=await fetchActiveAttempt();
    if(serverAttempt){
      const choice=await activeAttemptChoice(`Une partie ${activeAttemptSentenceLabel(serverAttempt)} est en cours. Celle-ci sera perdue si vous démarrez une nouvelle grille.`);
      if(choice==='continue')await resumeServerAttempt(serverAttempt);
      else if(choice==='abandon')try{if(await abandonServerAttempt(serverAttempt))openSoloChoiceModal();}catch(error){showErrorToast('Impossible d’abandonner la partie en cours. Vérifie ta connexion puis réessaie.');}
      return;
    }
  }catch(error){console.warn('Recherche de la partie en cours impossible :',error);}
  openSoloChoiceModal();
  }finally{
    enterSoloPending=false;
    if(homeSoloButton){homeSoloButton.disabled=false;homeSoloButton.removeAttribute('aria-busy');}
  }
}
$('#homeSolo').addEventListener('click', enterSolo);
$('#btnVictorySolo').addEventListener('click',()=>{
  if(!state.isDaily||!state.soloOver)return;
  $('#victoryModal').classList.remove('open');
  resetAll();showHome();void enterSolo();
});
async function activeSoloGridIsAllowed(){
  if(state.mode!=='solo'||state.isDaily||!state.gridId||!currentPlayerAccount?.session_token)return true;
  try{
    const rpc=state.gameVariant==='lost'?'orapa_get_lost_grid_status':(state.gameVariant==='space'?'orapa_get_space_grid_status':(isEarthSky()?'orapa_get_earth_sky_grid_status':'orapa_get_grid_status'));
    const status=await supabaseRpc(rpc,{p_grid_id:state.gridId,p_session_token:currentPlayerAccount.session_token});
    if(status?.is_creator){showHome();openCreatorGridBlockedModal(state.gridId);return false;}
    return true;
  }catch(error){showErrorToast('Vérification de la grille impossible.');return false;}
}
const TUTORIAL_PROGRESS_KEY=`${LOCAL_STORAGE_PREFIX}TutorialProgressV1`,SPACE_TUTORIAL_PROGRESS_KEY=`${LOCAL_STORAGE_PREFIX}SpaceTutorialProgressV1`;
let tutorialActive=false,tutorialKind='mine',tutorialResumeKind='mine',tutorialStage=0,tutorialTargetLabel=null,tutorialTargetCell=null,tutorialWrongPieceId=null,tutorialLastResult=null,tutorialRayExamples=[],tutorialRayIndex=0,tutorialPlacementIndex=0,tutorialPlacementPieceId=null,tutorialPlacementEnds=[],tutorialStepNumber=0,tutorialStepKey='';
function tutorialProgressKey(kind=tutorialKind){return kind==='space'?SPACE_TUTORIAL_PROGRESS_KEY:TUTORIAL_PROGRESS_KEY;}
function tutorialProgressVersion(kind=tutorialKind){return kind==='space'?8:1;}
function tutorialLoadProgress(kind=tutorialKind){try{const data=JSON.parse(localStorage.getItem(tutorialProgressKey(kind))||'null');return data?.version===tutorialProgressVersion(kind)&&data.state?data:null;}catch(e){return null;}}
function tutorialSaveProgress(){
  if(!tutorialActive)return;
  try{localStorage.setItem(tutorialProgressKey(),JSON.stringify({version:tutorialProgressVersion(),tutorialKind,state,tutorialStage,tutorialTargetLabel,tutorialTargetCell,tutorialWrongPieceId,tutorialLastResult,tutorialRayIndex,tutorialPlacementIndex,tutorialPlacementPieceId,tutorialStepNumber,tutorialStepKey}));}catch(e){}
}
function tutorialClearProgress(kind=tutorialKind){try{localStorage.removeItem(tutorialProgressKey(kind));}catch(e){}}
function tutorialClearTargets(){document.querySelectorAll('.tutorial-target').forEach(el=>el.classList.remove('tutorial-target'));document.querySelectorAll('.tutorial-placement-target').forEach(el=>el.remove());}
function tutorialCoach(title,text,actionLabel=''){
  tutorialClearTargets();
  const coach=$('#tutorialCoach');
  coach.classList.remove('minimized');
  const spaceAtTop=tutorialKind==='space'&&tutorialTargetLabel?.side!=='top';
  coach.classList.toggle('tutorial-coach-top',tutorialKind==='space'?spaceAtTop:![8,11,12].includes(tutorialStage));
  $('#tutorialCoachTitle').innerHTML=title;
  $('#tutorialCoachText').innerHTML=text;
  const stepKey=`${tutorialStage}:${tutorialRayIndex}:${tutorialPlacementIndex}`;
  if(stepKey!==tutorialStepKey){tutorialStepKey=stepKey;tutorialStepNumber++;}
  $('#tutorialCoachStep').textContent=`\u00c9tape ${tutorialStepNumber}`;
  $('#tutorialCoachAction').innerHTML=actionLabel;
  $('#tutorialCoachAction').style.display=actionLabel?'':'none';
  $('#tutorialCoachStep').style.display=tutorialKind==='space'?'':(([9,10].includes(tutorialStage)||tutorialStage>=13)?'none':'');
  tutorialSaveProgress();
  setTimeout(tutorialHighlightTarget,40);
}
function tutorialHighlightTarget(){
  tutorialClearTargets();
  let target=null;
  if((tutorialStage===1||(tutorialKind==='space'&&spaceTutorialWaitingStage(tutorialStage)))&&tutorialTargetLabel){
    target=document.querySelector(`#labels${tutorialTargetLabel.side[0].toUpperCase()+tutorialTargetLabel.side.slice(1)} .label:nth-child(${tutorialTargetLabel.index+1})`);
  }else if([5,15,17].includes(tutorialStage)&&tutorialTargetCell){
    target=document.querySelector(`.cellhit[data-row="${tutorialTargetCell.r}"][data-col="${tutorialTargetCell.c}"]`);
  }else if(tutorialStage===7&&tutorialWrongPieceId){
    target=document.querySelector(`#pieceSvg .piece-poly[data-id="${tutorialWrongPieceId}"]`);
  }else if((tutorialStage===11||tutorialStage===12)&&tutorialPlacementPieceId){
    target=document.querySelector(`#palette [data-id="${tutorialPlacementPieceId}"]`);
    tutorialDrawPlacementTarget();
  }else if(tutorialStage===8) target=$('#btnPropose');
  if(target){
    target.classList.add('tutorial-target');
    if(tutorialStage===11||tutorialStage===12)$('#paletteTitle').scrollIntoView({behavior:'smooth',block:'start'});
    else if(tutorialStage===8)window.scrollTo({top:0,behavior:'smooth'});
    else target.scrollIntoView({behavior:'smooth',block:'center'});
  }
}
function tutorialFindOccupiedCell(){
  for(let r=0;r<ROWS;r++) for(let c=0;c<COLS;c++) if(pieceAtCell(r,c,state.secretPieces)) return {r,c};
  return {r:3,c:4};
}
function tutorialFindEmptyCell(){
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++)if(!pieceAtCell(r,c,state.secretPieces))return {r,c};
  return {r:0,c:0};
}
function tutorialFixedLesson(){
  const pieces=[
    {id:'tutorial-red',type:'red',center:{x:7.5,y:2.5},rotation:180,flipped:true},
    {id:'tutorial-yellow',type:'yellow',center:{x:2,y:3},rotation:90,flipped:false},
    {id:'tutorial-white',type:'white',center:{x:7,y:7},rotation:0,flipped:false},
    {id:'tutorial-blue',type:'blue',center:{x:3,y:5},rotation:180,flipped:false},
    {id:'tutorial-rhombus',type:'rhombus',center:{x:5,y:2},rotation:270,flipped:false}
  ];
  const inputs=[
    ['right',0],['right',1],['right',2],['right',5],
    ['top',6],
    ['right',4],['bottom',1],['bottom',4],
    ['top',1],
    ['right',6],['bottom',5]
  ];
  const examples=inputs.map(([side,index])=>{
    const result=simulateBeam(side,index,pieces);
    return {side,index,result,same:!result.absorbed&&result.exitSide===side&&result.exitIndex===index,colored:result.color.name!=='Transparent'};
  });
  return {pieces,examples,ends:[4,7,7,8,10]};
}
function tutorialPlacementType(){return ['red','blue','rhombus','yellow','white'][tutorialPlacementIndex]||'red';}
function tutorialTargetTransform(piece,secret){
  const probe={...piece,center:{...secret.center}};
  const flips=piece.type==='red'?[secret.flipped]:[false];
  for(const flipped of flips)for(const rotation of [0,90,180,270]){
    probe.flipped=flipped;probe.rotation=rotation;
    if(polygonsMatch(probe,secret))return {flipped,rotation};
  }
  return {flipped:secret.flipped,rotation:secret.rotation};
}
function tutorialPreparePlacement(stage){
  const type=tutorialPlacementType();
  const piece=state.pieces.find(p=>p.type===type);
  if(!piece)return;
  piece.center=null;piece.rotation=0;piece.flipped=false;
  tutorialPlacementPieceId=piece.id;tutorialStage=stage;
  renderPalette();renderPieces();renderTraces();tutorialShowStage();
}
function tutorialDrawPlacementTarget(){
  if(!(tutorialStage===11||tutorialStage===12))return;
  const secret=state.secretPieces.find(p=>p.type===tutorialPlacementType());
  if(!secret)return;
  const poly=document.createElementNS(SVGNS,'polygon');
  poly.setAttribute('points',polyPointsAttr(pieceVertices(secret)));
  poly.setAttribute('class','tutorial-placement-target');
  poly.setAttribute('fill','rgba(255,220,90,.2)');
  poly.setAttribute('stroke','#ffe27a');
  poly.setAttribute('stroke-width','.06');
  poly.setAttribute('stroke-dasharray','.14 .1');
  poly.setAttribute('pointer-events','none');
  pieceSvg.appendChild(poly);
}
function tutorialAfterPiecePlacement(piece){
  if(!tutorialActive||![11,12].includes(tutorialStage)||piece.id!==tutorialPlacementPieceId)return;
  const secret=state.secretPieces.find(p=>p.type===piece.type);
  if(!secret||!piece.center)return;
  const close=Math.hypot(piece.center.x-secret.center.x,piece.center.y-secret.center.y)<1.1;
  if(!close){piece.center=null;showErrorToast('Place la gemme dans la zone mise en \u00e9vidence.');renderPalette();renderPieces();tutorialShowStage();return;}
  piece.center={...secret.center};
  renderPalette();renderPieces();renderTraces();
  if(polygonsMatch(piece,secret))tutorialCompletePlacement();
  else{tutorialStage=12;tutorialShowStage();}
}
function tutorialCompletePlacement(){
  tutorialPlacementIndex++;tutorialPlacementPieceId=null;
  renderPalette();renderPieces();renderTraces();
  if(tutorialPlacementIndex>=5){tutorialStage=8;tutorialShowStage();return;}
  if(tutorialPlacementEnds[tutorialPlacementIndex]===tutorialRayIndex){tutorialPreparePlacement(11);return;}
  tutorialRayIndex++;
  const ray=tutorialRayExamples[tutorialRayIndex];
  tutorialTargetLabel={side:ray.side,index:ray.index};tutorialStage=1;tutorialShowStage();
}
function tutorialObservationText(result){
  const exit=labelText(result.exitSide,result.exitIndex),color=result.color.name;
  if((result.hitPieceIds||[]).length===0)return `L&rsquo;onde ressort en <b>${exit}</b>, toujours transparente : elle a travers&eacute; la mine en ligne droite sans rencontrer de gemme.`;
  const colorTypes=[...new Set((result.hitPieceIds||[]).map(id=>state.secretPieces.find(p=>p.id===id)?.type).filter(Boolean))];
  const colored=[...new Set(colorTypes.flatMap(type=>{const def=CONFIG.PIECES[type];return def.colorKeys||[def.colorKey].filter(Boolean);} ))];
  const returned=result.entrySide===result.exitSide&&result.entryIndex===result.exitIndex;
  if(colored.length===1){const adjective={red:'rouge',yellow:'jaune',blue:'bleue',white:'blanche'}[colored[0]];const movement=returned?`L&rsquo;onde est revenue &agrave; son point de d&eacute;part <b>${exit}</b> : une gemme l&rsquo;a renvoy&eacute;e`:`L&rsquo;onde ressort en <b>${exit}</b> : une gemme l&rsquo;a d&eacute;vi&eacute;e`;return `${movement} et elle est devenue <b>${color.toLowerCase()}</b>. Elle n&rsquo;a rencontr&eacute; que la gemme ${adjective}.`;}
  const names=colored.map(key=>({key,name:{red:'rouge',yellow:'jaune',blue:'bleue',white:'blanche'}[key]}));
  const descriptions=names.map(({key,name})=>key==='white'?`au moins une gemme ${name}`:`la gemme ${name}`);
  const encountered=descriptions.length===2
    ? `${descriptions[0]} et ${descriptions[1]}`
    : descriptions.slice(0,-1).join(', ')+` et ${descriptions.at(-1)}`;
  const formula=names.map(({name})=>name.charAt(0).toUpperCase()+name.slice(1)).join(' + ')+` = ${color}`;
  return `L&rsquo;onde ressort en <b>${exit}</b> avec la couleur <b>${color}</b>.<br><b>${formula}</b> : elle a rencontr&eacute; ${encountered}.`;
}
function tutorialWaveGroup(){
  const placement=tutorialPlacementEnds.findIndex(end=>tutorialRayIndex<=end);
  if(placement<0)return null;
  const start=placement===0?4:tutorialPlacementEnds[placement-1]+1;
  return {placement,start,count:tutorialPlacementEnds[placement]-start+1,offset:tutorialRayIndex-start};
}
function tutorialShowStage(){
  if(tutorialActive){
    const disclosure=$('#historyDisclosure'),toggle=$('#historyToggle'),indicator=$('#historyToggleIndicator');
    disclosure?.classList.remove('collapsed');
    toggle?.setAttribute('aria-expanded','true');
    if(indicator)indicator.textContent='−';
    renderHistory();
  }
  if(!tutorialActive)return;
  if(tutorialKind==='space'){spaceTutorialShowStage();return;}
  if(tutorialStage===0)tutorialCoach('Bienvenue dans le tutoriel','Nous avons re&ccedil;u la mission de localiser les gemmes de la mine d&rsquo;Orapa. En envoyant des ondes supersoniques &agrave; travers le sol et en interpr&eacute;tant correctement les signaux qui nous reviennent, nous devons &ecirc;tre capables de d&eacute;terminer la position et l&rsquo;&eacute;tat des gemmes recherch&eacute;es&hellip;','D&eacute;couvrir les actions');
  else if(tutorialStage===24)tutorialCoach('Deux actions pour enqu&ecirc;ter','Tu peux obtenir des informations de deux fa&ccedil;ons :<br><br><b>Envoyer une onde</b> co&ucirc;te 1 point et r&eacute;v&egrave;le sa sortie ainsi que sa couleur.<br><br><b>Demander une coordonn&eacute;e</b> co&ucirc;te 3 points et indique directement si une case est vide ou occup&eacute;e.<br><br>Commen&ccedil;ons par l&rsquo;action principale : envoyer des ondes.','Commencer l&rsquo;enqu&ecirc;te');
  else if(tutorialStage===1){const name=labelText(tutorialTargetLabel.side,tutorialTargetLabel.index),group=tutorialWaveGroup();let intro='';if(tutorialRayIndex===0)intro='Commen&ccedil;ons par observer le trajet le plus simple.';else if(tutorialRayIndex===1)intro='Teste maintenant l&rsquo;entr&eacute;e suivante pour comparer les deux trajets.';else if(tutorialRayIndex===2)intro='Poursuis avec l&rsquo;entr&eacute;e suivante.';else if(tutorialRayIndex===3)intro='Cette onde va montrer comment plusieurs couleurs peuvent se combiner.';else if(group?.placement===0&&group.offset===0)intro='L&rsquo;onde rouge d&eacute;j&agrave; observ&eacute;e permet de localiser le trap&egrave;ze. V&eacute;rifions son orientation depuis cette entr&eacute;e.';else if(group?.placement===1&&group.offset===0)intro='L&rsquo;onde verte a notamment rencontr&eacute; la gemme bleue. Cherchons maintenant une trajectoire uniquement bleue.';else if(group?.placement===3&&group.offset===0)intro='Reprenons maintenant la recherche de la gemme jaune rencontr&eacute;e par l&rsquo;onde verte.';else if(group?.placement===4&&group.offset===0)intro='Il reste maintenant &agrave; placer le triangle blanc.';else intro=['Envoie cette onde pour obtenir une nouvelle information.','Observe maintenant la gemme depuis un autre bord.','Cette derni&egrave;re direction va confirmer son placement et son orientation.'][group?.offset||0];tutorialCoach('Envoie une onde',`${intro}<br><br>Touche l&rsquo;entr&eacute;e <b>${name}</b>, mise en &eacute;vidence.`);}
  else if(tutorialStage===2){const group=tutorialWaveGroup();let follow='';if(tutorialRayIndex===1)follow='En comparant ces deux trajectoires, tu peux commencer &agrave; d&eacute;limiter la zone occup&eacute;e.';else if(tutorialRayIndex===2)follow='Cette nouvelle couleur indique qu&rsquo;une autre gemme intervient sur ce trajet.';else if(group?.placement===0&&group.offset===0)follow='Avec l&rsquo;onde rouge obtenue depuis 13, ce second trajet permet maintenant de d&eacute;duire l&rsquo;emplacement et l&rsquo;orientation du trap&egrave;ze.';else if(group?.placement===1&&group.offset===2)follow='L&rsquo;onde envoy&eacute;e depuis M est renvoy&eacute;e par le bord droit du triangle. Si celui-ci se trouvait une ligne plus haut et un cran plus &agrave; gauche, cette onde ne le toucherait pas.<br><br>Avec les r&eacute;sultats obtenus depuis 15, J et M, ainsi que l&rsquo;onde verte observ&eacute;e plus t&ocirc;t, son placement peut maintenant &ecirc;tre d&eacute;termin&eacute;.';else if(group?.placement===3&&group.offset===0)follow='Cette onde indique l&rsquo;orientation du triangle jaune. En la recoupant avec le trajet vert clair qui revient en 16, son emplacement devient lui aussi d&eacute;terminable.';else if(group?.offset===0)follow='Ce r&eacute;sultat apporte une premi&egrave;re information sur cette gemme.';else if(group?.offset===1)follow=group.count===2?'En recoupant ces deux directions avec les trajets d&eacute;j&agrave; observ&eacute;s, son placement devient d&eacute;terminable.':'Cette seconde direction pr&eacute;cise les positions encore possibles.';else if(group?.offset===2)follow='Cette troisi&egrave;me direction confirme le placement et l&rsquo;orientation retenus.';tutorialCoach('Observe le r\u00e9sultat',`${tutorialObservationText(tutorialLastResult)}${follow?'<br><br>'+follow:''}`,'Continuer');}
  else if(tutorialStage===3)tutorialCoach('Comprendre les m&eacute;langes','L&rsquo;aide pr&eacute;sente les diff&eacute;rentes combinaisons de couleurs obtenues lorsqu&rsquo;une onde rencontre plusieurs gemmes.','Afficher l\u2019aide des couleurs');
  else if(tutorialStage===8)tutorialCoach('Propose cette solution','Toutes les gemmes sont plac&eacute;es. Dans une grille al&eacute;atoire, tu peux proposer une solution <b>deux fois au maximum</b> : une seule erreur est donc permise.<br><br>Touche maintenant <b>Proposer une solution</b>.');
  else if(tutorialStage===19)tutorialCoach('Bravo, tu as trouv&eacute; !','La disposition est correcte : tu viens de terminer le tutoriel.<br><br>Voici maintenant quelques informations suppl&eacute;mentaires sur les autres grilles et les fonctions du site.','Continuer');
  else if(tutorialStage===9)tutorialCoach('Les gemmes optionnelles','Cette grille utilise uniquement les cinq gemmes de base. D&rsquo;autres parties peuvent ajouter une ou plusieurs de ces gemmes :<br><br>&#128142; <b>Diamant</b> : d&eacute;vie l&rsquo;onde sans ajouter de couleur.<br>&#11035; <b>Corps noir</b> : absorbe l&rsquo;onde, qui ne ressort pas.<br>&#128998; <b>Saphir bleu ciel</b> : ajoute simultan&eacute;ment le bleu et le blanc au r&eacute;sultat.','D&eacute;couvrir les autres fonctions');
  else if(tutorialStage===11){const name=CONFIG.PIECES[tutorialPlacementType()].label;const start=tutorialPlacementIndex===0?4:tutorialPlacementEnds[tutorialPlacementIndex-1]+1;const count=tutorialPlacementEnds[tutorialPlacementIndex]-start+1;let explanation='';if(tutorialPlacementIndex===0)explanation='Les deux ondes rouges obtenues depuis les entr&eacute;es 13 et 7 permettent de placer et d&rsquo;orienter le trap&egrave;ze.';else if(tutorialPlacementIndex===1)explanation='Ces trois ondes bleues, recoup&eacute;es avec l&rsquo;onde verte qui a aussi rencontr&eacute; cette gemme, permettent de placer le triangle bleu sans ambigu&iuml;t&eacute;.';else if(tutorialPlacementIndex===2)explanation='La coordonn&eacute;e r&eacute;v&eacute;l&eacute;e confirme la pr&eacute;sence d&rsquo;une gemme blanche &agrave; cet endroit. L&rsquo;onde blanche envoy&eacute;e depuis 12, l&rsquo;onde bleue envoy&eacute;e depuis 4 et la ligne transparente A&ndash;11 permettent d&rsquo;identifier le losange et de d&eacute;terminer son emplacement.';else if(tutorialPlacementIndex===3)explanation='L&rsquo;onde jaune envoy&eacute;e depuis 2 indique l&rsquo;orientation du triangle. En suivant le trajet de l&rsquo;onde vert clair, qui revient &agrave; son point de d&eacute;part en 16, il ne reste qu&rsquo;une fa&ccedil;on de le placer.';else if(tutorialPlacementIndex===4)explanation='Il ne reste plus que le triangle blanc. Les trajectoires 17&ndash;Q et N&ndash;G suffisent &agrave; d&eacute;terminer sa position et son orientation.';else explanation=`Les ${count===3?'trois':'deux'} derni&egrave;res ondes, recoup&eacute;es avec les r&eacute;sultats pr&eacute;c&eacute;dents, permettent de retenir ce placement et cette orientation.`;tutorialCoach(`Place la gemme ${tutorialPlacementIndex+1} sur 5`,`${explanation}<br><br>Fais glisser <b>${name}</b> jusqu&rsquo;&agrave; cet emplacement.`);}
  else if(tutorialStage===12){const piece=state.pieces.find(p=>p.id===tutorialPlacementPieceId),secret=state.secretPieces.find(p=>p.type===piece?.type),target=piece&&secret?tutorialTargetTransform(piece,secret):null;const needsFlip=piece?.type==='red'&&target&&piece.flipped!==target.flipped;const turns=piece&&target?((target.rotation-piece.rotation+360)%360)/90:0;let action=needsFlip?'<b>Reste appuy&eacute; sur le trap&egrave;ze</b> pour le retourner en miroir.':'';if(turns)action+=(action?'<br>':'')+`<b>Touche la gemme ${turns===1?'une fois':turns+' fois'}</b> pour la faire pivoter.`;tutorialCoach('Oriente la gemme',`La position est correcte. Il reste &agrave; adapter son orientation aux trajectoires.<br><br>${action}`);}
  else if(tutorialStage===13)tutorialCoach('Les r&egrave;gles de placement','Une gemme doit rester enti&egrave;rement dans la mine. Ses sommets se placent sur les intersections de la grille.<br><br>Deux gemmes ne peuvent ni se chevaucher ni partager un c&ocirc;t&eacute;. Elles peuvent toutefois se toucher par une pointe.<br><br>Toutes les gemmes doivent aussi pouvoir &ecirc;tre atteintes directement par au moins une onde.','D&eacute;couvrir la seconde action');
  else if(tutorialStage===14)tutorialCoach('Demander une coordonn&eacute;e','Voici la seconde action pr&eacute;sent&eacute;e au d&eacute;but du tutoriel. Une <b>coordonn&eacute;e</b> co&ucirc;te 3 points et r&eacute;v&egrave;le directement si une case est vide ou occup&eacute;e. Elle est utile pour trancher entre deux placements encore possibles.','Tester une case vide');
  else if(tutorialStage===15){const coord=LEFT_LABELS[tutorialTargetCell.r]+(tutorialTargetCell.c+1);tutorialCoach('Active le mode indice',`Le tutoriel a activ&eacute; <b>Demander un indice</b>. Touche la case <b>${coord}</b>, mise en &eacute;vidence.`);}
  else if(tutorialStage===16)tutorialCoach('Premier r&eacute;sultat : case vide','La croix indique que la case est vide : aucune gemme ne peut occuper ou traverser cet emplacement.','Tester une case occup&eacute;e');
  else if(tutorialStage===17){const coord=LEFT_LABELS[tutorialTargetCell.r]+(tutorialTargetCell.c+1);tutorialCoach('Un second exemple',`Touche maintenant la case <b>${coord}</b>. Cette fois, elle contient une gemme.`);}
  else if(tutorialStage===18)tutorialCoach('Second r&eacute;sultat : gemme trouv&eacute;e','Un point color&eacute; marque la case et l&rsquo;historique indique la gemme rencontr&eacute;e. Tu connais maintenant les deux r&eacute;sultats possibles d&rsquo;une coordonn&eacute;e.','Poursuivre l&rsquo;enqu&ecirc;te');
  else if(tutorialStage===20)tutorialCoach('Jouer en solo','<div class="tutorial-summary-grid"><div><b>&#127922; Al&eacute;atoire</b><span>R&eacute;sous une grille g&eacute;n&eacute;r&eacute;e al&eacute;atoirement.</span></div><div><b>&#128142; Gemme perdue</b><span>Retrouve laquelle des huit gemmes est absente.</span></div><div><b>&#127757; D&eacute;fi du jour</b><span>Une nouvelle grille chaque jour, identique pour tout le monde, avec des r&egrave;gles sp&eacute;ciales et une seule tentative &#128520;</span></div><div><b>&#128273; Par identifiant</b><span>Rejoins une grille pr&eacute;cise partag&eacute;e par un joueur.</span></div></div>','Suivant');
  else if(tutorialStage===21)tutorialCoach('Cr&eacute;er une grille','Cr&eacute;e tes propres grilles pour les utiliser avec le jeu physique ou les partager avec d&rsquo;autres joueurs.','Suivant');
  else if(tutorialStage===22)tutorialCoach('Le compte joueur','Le compte est n&eacute;cessaire pour jouer en solo, mais il suffit d&rsquo;un <b>pseudo</b> et d&rsquo;un <b>code &agrave; 4 chiffres</b> : aucune adresse e-mail n&rsquo;est demand&eacute;e. Il permet de retrouver ton profil depuis n&rsquo;importe quel navigateur.<br><br>Tu y retrouves ton historique de grilles, tes d&eacute;fis du jour, tes grilles partag&eacute;es et tes informations de joueur. Il permet aussi d&rsquo;identifier tes r&eacute;sultats dans les classements.','Terminer');
  else tutorialCoach('Tutoriel termin\u00e9 !','Tu connais maintenant les principes du jeu et les principales fonctions du site. Tu peux revenir au tutoriel &agrave; tout moment depuis l&rsquo;accueil.','Retour \u00e0 l\u2019accueil');
}
async function beginInteractiveTutorial(){
  if(state.mode==='solo'&&!state.soloOver&&state.gridUnrankedReason!=='tutorial'){
    if(!await gameConfirm('Celle-ci sera perdue.','Abandonner la partie en cours ?','Abandonner','Continuer'))return;
    if(!await abandonCurrentLocalAttempt())return;
  }
  tutorialKind='mine';state.includeGray=false;state.includeOnyx=false;state.includeSapphire=false;
  const lesson=tutorialFixedLesson();
  if(!lesson.pieces||lesson.examples.length<11){showErrorToast('Le tutoriel est momentan\u00e9ment indisponible.');return;}
  tutorialRayExamples=lesson.examples;tutorialPlacementEnds=lesson.ends;tutorialRayIndex=0;tutorialPlacementIndex=0;tutorialPlacementPieceId=null;
  tutorialActive=true;tutorialStage=0;tutorialStepNumber=0;tutorialStepKey='';tutorialTargetLabel={side:tutorialRayExamples[0].side,index:tutorialRayExamples[0].index};tutorialTargetCell=null;tutorialWrongPieceId=null;tutorialLastResult=null;
  document.body.classList.add('tutorial-active');
  state.mode='solo';state.gameVariant='classic';state.missingType=null;state.selectedMissingType=null;state.placementBonus=false;state.started=false;state.secretPieces=lesson.pieces.map(p=>({...p,center:{...p.center}}));state.pieces=freshPieceSet();
  state.gridId=null;state.gridRanked=false;state.gridUnrankedReason='tutorial';state.soloAttempts=0;state.soloOver=false;state.soloResult=null;state.soloShowGuess=true;state.soloShowSecret=true;state.moveCost=0;state.firstActionTime=null;state.finalTimeMs=null;state.rayCount=0;state.coordCount=0;state.isDaily=false;state.dailyDate=null;state.history=[];resetHistoryDisclosure();state.labelColor={top:{},bottom:{},left:{},right:{}};state.labelBounce={top:{},bottom:{},left:{},right:{}};state.labelPair={top:{},bottom:{},left:{},right:{}};state.labelPartner={top:{},bottom:{},left:{},right:{}};state.labelExitMarker={top:{},bottom:{},left:{},right:{}};state.cellUsed={};state.traces=[];state.emptyMarks=[];state.coordDots=[];
  showGame();setTimeout(tutorialShowStage,80);
}
function startInteractiveTutorial(){
  tutorialKind='mine';tutorialResumeKind='mine';
  if(tutorialLoadProgress('mine')){$('#tutorialResumeModal').classList.add('open');return;}
  beginInteractiveTutorial();
}
function resumeInteractiveTutorial(){
  if(tutorialResumeKind==='space')return resumeSpaceInteractiveTutorial();
  tutorialKind='mine';const saved=tutorialLoadProgress('mine');if(!saved)return beginInteractiveTutorial();
  state=saved.state;tutorialStage=saved.tutorialStage;tutorialTargetLabel=saved.tutorialTargetLabel;tutorialTargetCell=saved.tutorialTargetCell;tutorialWrongPieceId=saved.tutorialWrongPieceId;tutorialLastResult=saved.tutorialLastResult;tutorialRayIndex=saved.tutorialRayIndex||0;tutorialPlacementIndex=saved.tutorialPlacementIndex||0;tutorialPlacementPieceId=saved.tutorialPlacementPieceId||null;tutorialStepNumber=saved.tutorialStepNumber||0;tutorialStepKey=saved.tutorialStepKey||'';
  pieceIdSeq=1+state.pieces.concat(state.secretPieces).reduce((max,piece)=>Math.max(max,parseInt((piece.id||'p0').slice(1))||0),0);
  const lesson=tutorialFixedLesson();tutorialRayExamples=lesson.examples;tutorialPlacementEnds=lesson.ends;tutorialActive=true;document.body.classList.add('tutorial-active');
  $('#tutorialResumeModal').classList.remove('open');showGame();setTimeout(tutorialShowStage,100);
}
function exitInteractiveTutorial(completed=false){tutorialActive=false;document.body.classList.remove('tutorial-active');tutorialClearTargets();if(completed)tutorialClearProgress();resetAll();showHome();}
function tutorialAfterRay(result){
  tutorialLastResult=result;
  if(tutorialKind==='space'){spaceTutorialAfterRay();return;}
  tutorialStage=2;tutorialShowStage();
}
function tutorialAfterCell(){
  if(tutorialStage===15)tutorialStage=16;
  else if(tutorialStage===17)tutorialStage=18;
  else tutorialStage=6;
  tutorialShowStage();
}
function tutorialAfterPieceAction(piece){
  if(!tutorialActive||![11,12].includes(tutorialStage)||piece.id!==tutorialPlacementPieceId)return;
  if(tutorialStage===11){tutorialShowStage();return;}
  const secret=state.secretPieces.find(p=>p.type===piece.type);
  if(secret&&polygonsMatch(piece,secret))tutorialCompletePlacement();
  else tutorialShowStage();
}
function tutorialPropose(){
  if(tutorialStage!==8){showErrorToast('Suis d\u2019abord l\u2019\u00e9tape mise en \u00e9vidence.');tutorialShowStage();return;}
  if(!evaluateGuess()){tutorialCoach('Pas encore','La gemme mise en &eacute;vidence n&rsquo;est pas dans la bonne orientation. Touche-la encore avant de proposer.');return;}
  tutorialStage=19;tutorialClearTargets();tutorialShowStage();
}
function spaceTutorialPiece(id,type,x,y,rotation=0){return {id,type,center:{x,y},rotation,flipped:false};}
function spaceTutorialBoards(){
  return [
    [
      spaceTutorialPiece('st1-white','spaceWhiteLarge',1,5,0),spaceTutorialPiece('st1-ring','spaceRing',3,3,90),
      spaceTutorialPiece('st1-yellow','spaceYellow',6.5,2.5),spaceTutorialPiece('st1-red-small','spaceRedSmall',8.5,1.5),
      spaceTutorialPiece('st1-red-large','spaceRedLarge',6,6),spaceTutorialPiece('st1-blue','spaceBlue',3,7)
    ],
    [
      spaceTutorialPiece('st2-white','spaceWhiteLarge',2,1,90),spaceTutorialPiece('st2-red-small','spaceRedSmall',5.5,2.5),
      spaceTutorialPiece('st2-blue','spaceBlue',1,4),spaceTutorialPiece('st2-red-large','spaceRedLarge',4,4),
      spaceTutorialPiece('st2-yellow','spaceYellow',3.5,6.5),spaceTutorialPiece('st2-ring','spaceRing',8,3),
      spaceTutorialPiece('st2-hole','spaceBlackHole',7.5,6.5)
    ],
    [
      spaceTutorialPiece('st3-white','spaceWhiteLarge',1,4),spaceTutorialPiece('st3-ring','spaceRing',3,2,90),
      spaceTutorialPiece('st3-blue','spaceBlue',6,1),spaceTutorialPiece('st3-hole','spaceBlackHole',7.5,2.5),
      spaceTutorialPiece('st3-red-large','spaceRedLarge',8,4),spaceTutorialPiece('st3-yellow','spaceYellow',3.5,6.5),
      spaceTutorialPiece('st3-red-small','spaceRedSmall',.5,7.5)
    ],
    [
      spaceTutorialPiece('st4-yellow','spaceYellow',3.5,1.5),spaceTutorialPiece('st4-blue','spaceBlue',8,1),
      spaceTutorialPiece('st4-ring','spaceRing',4,4),spaceTutorialPiece('st4-hole','spaceBlackHole',6.5,4.5),
      spaceTutorialPiece('st4-red-large','spaceRedLarge',1,7),spaceTutorialPiece('st4-white','spaceWhiteLarge',5,7,270),
      spaceTutorialPiece('st4-red-small','spaceRedSmall',8.5,6.5)
    ]
  ];
}
function resetSpaceTutorialBoardState(){
  state.history=[];resetHistoryDisclosure();state.labelColor={top:{},bottom:{},left:{},right:{}};state.labelBounce={top:{},bottom:{},left:{},right:{}};state.labelPair={top:{},bottom:{},left:{},right:{}};state.labelPartner={top:{},bottom:{},left:{},right:{}};state.labelExitMarker={top:{},bottom:{},left:{},right:{}};state.cellUsed={};state.traces=[];state.emptyMarks=[];state.occupiedMarks=[];state.coordDots=[];
}
function applySpaceTutorialBoard(index){
  state.mode='gm';state.gameVariant='space';state.started=true;state.includeBlackHole=index>0;state.includeWormhole=false;state.pieces=spaceTutorialBoards()[index].map(piece=>({...piece,center:{...piece.center}}));state.secretPieces=[];resetSpaceTutorialBoardState();renderAll();
}
function spaceTutorialWaitingStage(stage){return [104,106,108,110,113,115,117,119,121,122,124,127,129,132].includes(stage);}
function setSpaceTutorialTarget(stage,side,index){tutorialStage=stage;tutorialTargetLabel={side,index};renderLabels();tutorialShowStage();}
function spaceTutorialAfterRay(){
  if(tutorialStage===104)setSpaceTutorialTarget(106,'top',5);
  else if(tutorialStage===106)setSpaceTutorialTarget(108,'top',2);
  else if(tutorialStage===108)setSpaceTutorialTarget(110,'top',3);
  else if(tutorialStage===110){tutorialStage=111;tutorialShowStage();}
  else if(tutorialStage===113)setSpaceTutorialTarget(115,'top',4);
  else if(tutorialStage===115)setSpaceTutorialTarget(117,'right',5);
  else if(tutorialStage===117){tutorialStage=118;tutorialShowStage();}
  else if(tutorialStage===119){tutorialStage=120;tutorialShowStage();}
  else if(tutorialStage===124){tutorialStage=125;tutorialShowStage();}
  else if(tutorialStage===127){tutorialStage=128;tutorialShowStage();}
  else if(tutorialStage===129){tutorialStage=130;tutorialShowStage();}
  else if(tutorialStage===132){tutorialStage=133;tutorialShowStage();}
}
function spaceTutorialAfterUsedLabel(){
  if(tutorialStage===121)setSpaceTutorialTarget(122,'right',7);
  else if(tutorialStage===122)setSpaceTutorialTarget(124,'bottom',6);
}
function spaceTutorialShowStage(){
  if(tutorialStage===100)tutorialCoach('Bienvenue dans Orapa Space','Tout comme dans Orapa Mine, l&rsquo;objectif est de reconstituer la grille avec les diff&eacute;rents astres. Les actions disponibles pour y parvenir sont identiques.<br><br>Il est donc pr&eacute;f&eacute;rable de terminer le tutoriel d&rsquo;Orapa Mine avant celui-ci.','D&eacute;couvrir les plan&egrave;tes');
  else if(tutorialStage===101)tutorialCoach('Les plan&egrave;tes &agrave; replacer','Voici les six plan&egrave;tes de base &agrave; replacer.','Voir les r&egrave;gles de placement');
  else if(tutorialStage===102)tutorialCoach('Les r&egrave;gles de placement','Les r&egrave;gles sont identiques &agrave; Orapa Mine :<br><br>&bull; Chaque plan&egrave;te doit pouvoir &ecirc;tre atteinte directement par au moins une onde sans rebond.<br>&bull; Deux plan&egrave;tes ne peuvent pas partager une m&ecirc;me case.<br>&bull; Deux plan&egrave;tes ne peuvent pas &ecirc;tre coll&eacute;es par un c&ocirc;t&eacute;, mais peuvent se toucher par une pointe.<br><br>La grande plan&egrave;te blanche poss&egrave;de une contrainte particuli&egrave;re : son plus grand c&ocirc;t&eacute; doit obligatoirement se trouver contre un bord de la grille.','Voir un exemple');
  else if(tutorialStage===103)tutorialCoach('La plan&egrave;te annulaire','Voici un exemple de placement. Nous allons observer le fonctionnement de la plan&egrave;te blanche et de son anneau. Les ondes sont disponibles comme dans une partie d&eacute;marr&eacute;e depuis le mode de cr&eacute;ation.','Comprendre son fonctionnement');
  else if(tutorialStage===104)tutorialCoach('Un anneau qui renvoie','L&rsquo;anneau fonctionne comme un mur : il renvoie les ondes qui arrivent perpendiculairement.<br><br>Touche l&rsquo;entr&eacute;e <b>B</b>.');
  else if(tutorialStage===106)tutorialCoach('Renvoi par l&rsquo;anneau','L&rsquo;onde est revenue &agrave; son point de d&eacute;part apr&egrave;s avoir rencontr&eacute; l&rsquo;anneau.<br><br>Touche maintenant l&rsquo;entr&eacute;e <b>6</b> pour observer le m&ecirc;me comportement sur une face droite.');
  else if(tutorialStage===108)tutorialCoach('Dans l&rsquo;axe de l&rsquo;anneau','Lorsqu&rsquo;une onde longe l&rsquo;anneau dans son axe, celui-ci ne la d&eacute;vie pas.<br><br>Touche l&rsquo;entr&eacute;e <b>3</b>.');
  else if(tutorialStage===110)tutorialCoach('Une ligne voisine','Cette onde a suivi l&rsquo;axe de l&rsquo;anneau. Touche maintenant l&rsquo;entr&eacute;e voisine <b>4</b>.');
  else if(tutorialStage===111)tutorialCoach('Les plan&egrave;tes de base','Sans le trou noir, seules les formes changent par rapport &agrave; Orapa Mine. Tu disposes &eacute;galement de deux tentatives pour r&eacute;soudre la grille.<br><br>Voyons maintenant le fonctionnement du trou noir.','D&eacute;couvrir le trou noir');
  else if(tutorialStage===112)tutorialCoach('Le trou noir','Le trou noir produit plusieurs effets sur les ondes. Comme le corps noir, il fait dispara&icirc;tre une onde qui arrive directement sur lui.','Commencer l&rsquo;exemple');
  else if(tutorialStage===113)tutorialCoach('Disparition','Touche l&rsquo;entr&eacute;e <b>P</b>.');
  else if(tutorialStage===115)tutorialCoach('Aucune sortie','L&rsquo;onde dirig&eacute;e sur le trou noir a disparu : aucune sortie ni couleur ne peut &ecirc;tre observ&eacute;e.<br><br>Touche maintenant l&rsquo;entr&eacute;e <b>5</b>.');
  else if(tutorialStage===117)tutorialCoach('La r&eacute;fraction','La grande nouveaut&eacute; du trou noir est sa capacit&eacute; &agrave; r&eacute;fracter les ondes qui passent juste &agrave; c&ocirc;t&eacute; de lui.<br><br>Touche l&rsquo;entr&eacute;e <b>16</b>.');
  else if(tutorialStage===118)tutorialCoach('Observe le r&eacute;sultat','L&rsquo;onde a long&eacute; le trou noir avant d&rsquo;&ecirc;tre redirig&eacute;e vers le bas : c&rsquo;est la <b>r&eacute;fraction</b>.<br><br>Elle ressort en <b>O</b>. Prends le temps d&rsquo;observer son trajet sur la grille et son résultat dans l&rsquo;historique.','Continuer');
  else if(tutorialStage===119)tutorialCoach('Une sortie sans couleur','Comme tu peux le constater, la couleur de la sortie n&rsquo;est plus affich&eacute;e sur la case ! Avec la r&eacute;fraction, il est maintenant possible que plusieurs ondes diff&eacute;rentes ressortent par un m&ecirc;me endroit.<br><br>Touche l&rsquo;entr&eacute;e <b>18</b>.');
  else if(tutorialStage===120)tutorialCoach('Observe cette seconde onde','Cette onde ressort elle aussi en <b>O</b>. Observe son trajet sur la grille et compare-le au pr&eacute;c&eacute;dent dans l&rsquo;historique.','Continuer');
  else if(tutorialStage===121)tutorialCoach('Premier point important','Comme tu peux le constater, cette onde est &eacute;galement ressortie par <b>O</b>. Cela am&egrave;ne un premier point tr&egrave;s important : une onde ne subira qu&rsquo;<b>une seule et unique r&eacute;fraction</b> sur son trajet.<br><br>C&rsquo;est pour cette raison qu&rsquo;apr&egrave;s avoir rebondi sur l&rsquo;anneau de la plan&egrave;te blanche, l&rsquo;onde n&rsquo;a pas &eacute;t&eacute; d&eacute;vi&eacute;e pour ressortir en 18, mais a continu&eacute; tout droit vers O.<br><br>Reclique sur <b>16</b> pour revoir sa sortie.');
  else if(tutorialStage===122)tutorialCoach('Comparer les deux ondes','Reclique maintenant sur <b>18</b>.');
  else if(tutorialStage===124)tutorialCoach('V&eacute;rifier depuis la sortie','N&rsquo;oublie pas que tu peux aussi envoyer une onde depuis une sortie afin de v&eacute;rifier son propre parcours.<br><br>Touche la lettre <b>O</b>.');
  else if(tutorialStage===125)tutorialCoach('Observe le trajet depuis O','L&rsquo;onde envoy&eacute;e depuis <b>O</b> ressort en <b>16</b>. Prends le temps d&rsquo;observer ce trajet sur la grille et son r&eacute;sultat dans l&rsquo;historique avant de passer au deuxi&egrave;me point important.','Continuer');
  else if(tutorialStage===127)tutorialCoach('Deuxi&egrave;me point important','Un trou noir peut se trouver &agrave; proximit&eacute; d&rsquo;une ou plusieurs plan&egrave;tes.<br><br>Lorsqu&rsquo;une r&eacute;fraction doit avoir lieu sur la m&ecirc;me case qu&rsquo;un rebond sur une plan&egrave;te, cette r&eacute;fraction est <b>annul&eacute;e</b>. Selon la suite du parcours, elle pourra donc encore se produire un peu plus loin.<br><br>Touche la lettre <b>O</b> pour observer ce comportement.');
  else if(tutorialStage===128)tutorialCoach('Observe la r&eacute;fraction report&eacute;e','La r&eacute;fraction qui aurait pu avoir lieu en B7 a &eacute;t&eacute; annul&eacute;e par le rebond sur la plan&egrave;te bleue. L&rsquo;onde a &eacute;t&eacute; dirig&eacute;e vers 12 mais, comme elle n&rsquo;avait pas encore subi de r&eacute;fraction, celle-ci s&rsquo;est d&eacute;clench&eacute;e en B9 avant de diriger l&rsquo;onde vers la plan&egrave;te rouge et sa sortie en <b>14</b>.<br><br>Prends le temps d&rsquo;observer le trajet complet.','Continuer');
  else if(tutorialStage===129)tutorialCoach('Un autre trajet','Touche maintenant l&rsquo;entr&eacute;e <b>9</b> pour observer ce qui se produit lorsque le rebond annule la r&eacute;fraction.');
  else if(tutorialStage===130)tutorialCoach('Observe la r&eacute;fraction annul&eacute;e','Ici, la r&eacute;fraction est annul&eacute;e en D9 par le rebond sur la plan&egrave;te rouge. L&rsquo;onde ressort simplement en <b>14</b>.<br><br>Observe son trajet avant de passer &agrave; la derni&egrave;re situation.','Continuer');
  else if(tutorialStage===132)tutorialCoach('Une onde prisonni&egrave;re','Une derni&egrave;re situation peut se produire : apr&egrave;s une r&eacute;fraction, une onde peut se retrouver dans une boucle infinie &agrave; l&rsquo;int&eacute;rieur de la grille.<br><br>Touche l&rsquo;entr&eacute;e <b>16</b>.');
  else if(tutorialStage===133)tutorialCoach('Tutoriel termin&eacute; !','&Agrave; cause de la r&eacute;fraction du trou noir, l&rsquo;onde effectue un aller-retour sans fin entre les deux plan&egrave;tes blanches : elle est consid&eacute;r&eacute;e comme <b>prisonni&egrave;re</b>.<br><br>Puisqu&rsquo;elle ne ressort pas, les plan&egrave;tes rencontr&eacute;es et sa couleur restent inconnues.<br><br>Bon courage dans ton p&eacute;riple spatial, et fais attention au trou noir !','Terminer');
}
function initializeSpaceTutorialState(){
  resetAll();tutorialKind='space';tutorialActive=true;tutorialStage=100;tutorialTargetLabel=null;tutorialStepNumber=0;tutorialStepKey='';tutorialLastResult=null;document.body.classList.add('tutorial-active');
  state.mode='gm';state.gameVariant='space';state.started=false;state.includeBlackHole=false;state.includeWormhole=false;state.gridUnrankedReason='tutorial';state.pieces=spaceTypes(false).map(type=>newPiece(type));state.secretPieces=[];resetSpaceTutorialBoardState();showGame();setTimeout(tutorialShowStage,80);
}
async function beginSpaceInteractiveTutorial(){
  if(state.mode==='solo'&&!state.soloOver&&state.gridUnrankedReason!=='tutorial'){
    if(!await gameConfirm('Celle-ci sera perdue.','Abandonner la partie en cours ?','Abandonner','Continuer'))return;
    if(!await abandonCurrentLocalAttempt())return;
  }
  initializeSpaceTutorialState();
}
function startSpaceInteractiveTutorial(){
  tutorialKind='space';tutorialResumeKind='space';
  if(tutorialLoadProgress('space')){$('#tutorialResumeModal').classList.add('open');return;}
  beginSpaceInteractiveTutorial();
}
function resumeSpaceInteractiveTutorial(){
  tutorialKind='space';const saved=tutorialLoadProgress('space');if(!saved)return beginSpaceInteractiveTutorial();
  state=saved.state;tutorialStage=saved.tutorialStage;tutorialTargetLabel=saved.tutorialTargetLabel;tutorialLastResult=saved.tutorialLastResult;tutorialStepNumber=saved.tutorialStepNumber||0;tutorialStepKey=saved.tutorialStepKey||'';tutorialActive=true;pieceIdSeq=1+state.pieces.reduce((max,piece)=>Math.max(max,parseInt((piece.id||'p0').slice(1))||0),0);document.body.classList.add('tutorial-active');$('#tutorialResumeModal').classList.remove('open');showGame();setTimeout(tutorialShowStage,100);
}
let spaceTutorialStep=0;
const SPACE_TUTORIAL_STEPS=[
 ['Avant de décoller','Les principes des ondes, des couleurs, des coordonnées et du score sont identiques à Orapa Mine. Il est conseillé de terminer d’abord son tutoriel complet.'],
 ['Six nouvelles planètes','Les faces droites renvoient une onde et les faces obliques la dévient à angle droit. La planète annulaire laisse passer une onde suivant son axe, mais la renvoie lorsqu’elle arrive perpendiculairement.'],
 ['Règles de placement','Toutes les planètes restent dans le plateau et deux planètes ne peuvent pas partager une même case. Le grand côté de la grande planète blanche doit toucher l’un des quatre bords.'],
 ['Couleurs','Les couleurs et leurs combinaisons sont les mêmes que dans Orapa Mine : Rouge, Bleu, Jaune, Blanc, puis leurs mélanges, dont Jaune clair.'],
 ['🕳️ Trou noir','Une onde dirigée sur le trou noir disparaît. Une onde passant juste à côté suit son contour une seule fois. La réflexion d’une planète reste prioritaire si les deux effets se produisent au même endroit.'],
 ['Onde prisonnière','Certaines trajectoires ne ressortent jamais : elles sont indiquées comme Prisonnières, avec un symbole formé de barreaux clairs. Tu connais maintenant toutes les différences d’Orapa Space.']
];
function renderSpaceTutorial(){const step=SPACE_TUTORIAL_STEPS[spaceTutorialStep];$('#spaceTutorialTitle').textContent=`🚀 ${step[0]}`;$('#spaceTutorialContent').innerHTML=`<p>${step[1]}</p><p class="muted">Étape ${spaceTutorialStep+1} sur ${SPACE_TUTORIAL_STEPS.length}</p>`;$('#spaceTutorialPrevious').style.display=spaceTutorialStep?'':'none';$('#spaceTutorialNext').textContent=spaceTutorialStep===SPACE_TUTORIAL_STEPS.length-1?'Terminer':'Suivant';}
function canPreviewSpaceTutorial(){
  return true;
}
function canPreviewEarthSky(){
  return true;
}
$('#homeLearn').addEventListener('click',()=>{
  $('#tutorialSpace').hidden=!canPreviewSpaceTutorial();
  $('#tutorialChoiceModal').classList.add('open');
});
$('#tutorialChoiceClose').addEventListener('click',()=>$('#tutorialChoiceModal').classList.remove('open'));
$('#tutorialMine').addEventListener('click',()=>{$('#tutorialChoiceModal').classList.remove('open');startInteractiveTutorial();});
$('#tutorialSpace').addEventListener('click',()=>{if(!canPreviewSpaceTutorial())return;$('#tutorialChoiceModal').classList.remove('open');startSpaceInteractiveTutorial();});
$('#tutorialStreet').addEventListener('click',()=>{
  $('#tutorialChoiceModal').classList.remove('open');
  void window.OrapaStreetPrototype?.startTutorial?.();
});
$('#spaceTutorialClose').addEventListener('click',()=>$('#spaceTutorialModal').classList.remove('open'));
$('#spaceTutorialPrevious').addEventListener('click',()=>{spaceTutorialStep=Math.max(0,spaceTutorialStep-1);renderSpaceTutorial();});
$('#spaceTutorialNext').addEventListener('click',async()=>{if(spaceTutorialStep<SPACE_TUTORIAL_STEPS.length-1){spaceTutorialStep++;renderSpaceTutorial();return;}$('#spaceTutorialModal').classList.remove('open');if(currentPlayerAccount?.session_token)await awardSpaceEvent('tutorial');showToast('Tutoriel Orapa Space terminé !');});
$('#tutorialCoachClose').addEventListener('click',()=>$('#tutorialExitModal').classList.add('open'));
$('#tutorialCoachMinimize').addEventListener('click',event=>{event.stopPropagation();$('#tutorialCoach').classList.add('minimized');});
$('#tutorialCoach').addEventListener('click',event=>{if($('#tutorialCoach').classList.contains('minimized')&&!event.target.closest('.tutorial-coach-close'))$('#tutorialCoach').classList.remove('minimized');});
const closeTutorialExit=()=>$('#tutorialExitModal').classList.remove('open');
$('#tutorialExitContinue').addEventListener('click',closeTutorialExit);$('#tutorialExitContinueX').addEventListener('click',closeTutorialExit);
$('#tutorialExitModal').addEventListener('click',event=>{if(event.target.id==='tutorialExitModal')closeTutorialExit();});
$('#tutorialExitConfirm').addEventListener('click',()=>{closeTutorialExit();exitInteractiveTutorial(false);});
const cancelTutorialResume=()=>$('#tutorialResumeModal').classList.remove('open');
$('#tutorialResumeCancel').addEventListener('click',cancelTutorialResume);$('#tutorialResumeCancelX').addEventListener('click',cancelTutorialResume);
$('#tutorialResumeModal').addEventListener('click',event=>{if(event.target.id==='tutorialResumeModal')cancelTutorialResume();});
$('#tutorialResumeContinue').addEventListener('click',resumeInteractiveTutorial);
$('#tutorialResumeRestart').addEventListener('click',()=>{tutorialClearProgress(tutorialResumeKind);cancelTutorialResume();tutorialResumeKind==='space'?beginSpaceInteractiveTutorial():beginInteractiveTutorial();});
async function advanceSpaceTutorial(){
  if(tutorialStage===100){tutorialStage=101;tutorialShowStage();}
  else if(tutorialStage===101){tutorialStage=102;tutorialShowStage();}
  else if(tutorialStage===102){applySpaceTutorialBoard(0);tutorialStage=103;tutorialShowStage();}
  else if(tutorialStage===103)setSpaceTutorialTarget(104,'left',1);
  else if(tutorialStage===105)setSpaceTutorialTarget(106,'top',5);
  else if(tutorialStage===107)setSpaceTutorialTarget(108,'top',2);
  else if(tutorialStage===109)setSpaceTutorialTarget(110,'top',3);
  else if(tutorialStage===111){applySpaceTutorialBoard(1);tutorialStage=112;tutorialShowStage();}
  else if(tutorialStage===112)setSpaceTutorialTarget(113,'bottom',7);
  else if(tutorialStage===114)setSpaceTutorialTarget(115,'top',4);
  else if(tutorialStage===116)setSpaceTutorialTarget(117,'right',5);
  else if(tutorialStage===118)setSpaceTutorialTarget(119,'right',7);
  else if(tutorialStage===120)setSpaceTutorialTarget(121,'right',5);
  else if(tutorialStage===123)setSpaceTutorialTarget(124,'bottom',6);
  else if(tutorialStage===125){applySpaceTutorialBoard(2);setSpaceTutorialTarget(127,'bottom',6);}
  else if(tutorialStage===128)setSpaceTutorialTarget(129,'top',8);
  else if(tutorialStage===130){applySpaceTutorialBoard(3);setSpaceTutorialTarget(132,'right',5);}
  else if(tutorialStage===133){if(currentPlayerAccount?.session_token)await awardSpaceEvent('tutorial');showToast('Tutoriel Orapa Space terminé !');exitInteractiveTutorial(true);}
}
$('#tutorialCoachAction').addEventListener('click',()=>{
  if(tutorialKind==='space'){void advanceSpaceTutorial();return;}
  if(tutorialStage===0){tutorialStage=24;tutorialShowStage();}
  else if(tutorialStage===24){tutorialStage=1;renderLabels();tutorialShowStage();}
  else if(tutorialStage===2){
    if(tutorialRayIndex===3){tutorialStage=3;tutorialShowStage();}
    else if(tutorialPlacementEnds[tutorialPlacementIndex]===tutorialRayIndex)tutorialPreparePlacement(11);
    else if(tutorialRayIndex<tutorialRayExamples.length-1){tutorialRayIndex++;const ray=tutorialRayExamples[tutorialRayIndex];tutorialTargetLabel={side:ray.side,index:ray.index};tutorialStage=1;tutorialShowStage();}
  }
  else if(tutorialStage===3){buildMixBoard();$('#helpModal').classList.add('open');tutorialStage=13;tutorialShowStage();}
  else if(tutorialStage===13){tutorialStage=14;tutorialShowStage();}
  else if(tutorialStage===14){tutorialTargetCell=tutorialFindEmptyCell();setHintMode(true);tutorialStage=15;renderBgGrid();tutorialShowStage();}
  else if(tutorialStage===16){tutorialTargetCell=tutorialFindOccupiedCell();setHintMode(true);tutorialStage=17;renderBgGrid();tutorialShowStage();}
  else if(tutorialStage===18){tutorialRayIndex++;const ray=tutorialRayExamples[tutorialRayIndex];tutorialTargetLabel={side:ray.side,index:ray.index};tutorialStage=1;tutorialShowStage();}
  else if(tutorialStage===19){tutorialStage=9;tutorialShowStage();}
  else if(tutorialStage===9){tutorialStage=20;tutorialShowStage();}
  else if(tutorialStage===20){tutorialStage=21;tutorialShowStage();}
  else if(tutorialStage===21){tutorialStage=22;tutorialShowStage();}
  else if(tutorialStage===22){tutorialStage=23;refreshAchievements('tutorial_complete');tutorialShowStage();}
  else if(tutorialStage===23) exitInteractiveTutorial(true);
});
$('#closeSoloAccountPrompt').addEventListener('click',()=>$('#soloAccountPromptModal').classList.remove('open'));
$('#soloAccountPromptModal').addEventListener('click',e=>{if(e.target.id==='soloAccountPromptModal')$('#soloAccountPromptModal').classList.remove('open');});
$('#soloPromptLogin').addEventListener('click',async()=>{$('#soloAccountPromptModal').classList.remove('open');await openAccountModal();});
$('#soloPromptRegister').addEventListener('click',async()=>{$('#soloAccountPromptModal').classList.remove('open');await openAccountModal();showAccountCreate();});
$('#homeCreate').addEventListener('click', async()=>{
  if(state.mode==='solo'){
    if(!state.soloOver){
      if(!await gameConfirm('Celle-ci sera perdue.','Abandonner la partie en cours ?','Abandonner','Continuer'))return;
      if(!await abandonCurrentLocalAttempt())return;
    }
    resetAll();
  }
  const spaceCreationZone=$('#createSpaceMode').closest('.choice-zone');
  if(spaceCreationZone)spaceCreationZone.hidden=!canPreviewSpaceTutorial();
  document.querySelectorAll('#createModeModal .earth-sky-preview').forEach(zone=>zone.hidden=!canPreviewEarthSky());
  $('#createModeModal').classList.add('open');
});
function closeCreateModeModal(){$('#createModeModal').classList.remove('open');}
$('#closeCreateMode').addEventListener('click',closeCreateModeModal);
$('#createModeModal').addEventListener('click',event=>{if(event.target.id==='createModeModal')closeCreateModeModal();});
$('#createClassicMode').addEventListener('click',()=>{closeCreateModeModal();resetAll();state.gameVariant='classic';showGame();renderAll();});
$('#createLostMode').addEventListener('click',()=>{
  (async()=>{
  if(!await verifyTriforcePrerequisite(true))return;
  closeCreateModeModal();resetAll();state.mode='gm';state.gameVariant='lost';state.includeGray=true;state.includeOnyx=true;state.includeSapphire=true;state.missingType=null;state.pieces=TYPE_ORDER.map(type=>newPiece(type));showGame();renderAll();
  })();
});
$('#createSpaceMode').addEventListener('click',()=>{if(!canPreviewSpaceTutorial())return;closeCreateModeModal();resetAll();state.mode='gm';state.gameVariant='space';state.includeBlackHole=false;state.includeWormhole=false;state.pieces=spaceTypes().map(type=>newPiece(type));showGame();renderAll();});
$('#createEarthSkyMode').addEventListener('click',()=>{if(!canPreviewEarthSky())return;closeCreateModeModal();resetAll();Object.assign(state,{mode:'gm',gameVariant:'earthSky',includeGray:false,includeOnyx:false,includeSapphire:false,includeBlackHole:false,includeWormhole:false,earthSkyMineOnTop:null});state.pieces=earthSkyTypes().map(type=>newPiece(type));showGame();renderAll();});
$('#btnHome').addEventListener('click',async()=>{
  if(state.mode==='solo'&&!state.soloOver){
    if(state.isDaily&&!await refreshCurrentActiveAttemptProgress()){
      if(activeAttemptRefreshIssue==='completed_elsewhere')await leaveCompletedDailyAttempt('Ce défi a déjà été terminé avec ce compte sur un autre appareil. La partie encore affichée sur ce navigateur n’est plus active.');
      else if(activeAttemptRefreshIssue==='missing'){
        state.soloOver=true;
        saveState();
        showErrorToast('Cette tentative n’est plus active sur le serveur.');
        showHome();
      }
      return;
    }
    if(!await gameConfirm('La grille en cours restera disponible dans ce navigateur tant que vous ne démarrez pas une autre grille.','Revenir à l’accueil ?','Revenir à l’accueil','Continuer la partie')) return;
    try{await flushActiveAttemptActions();}
    catch(error){showErrorToast('Impossible de synchroniser les derniers coups. Vérifie ta connexion puis réessaie.');return;}
  }
  if(state.mode==='solo'&&state.soloOver) resetAll();
  showHome();
});
$('#btnRandom').addEventListener('click', ()=>{ if(state.mode!=='gm' || state.started) return; randomizePlacement(); });
$('#btnStart').addEventListener('click', async()=>{
  if(state.mode!=='gm' || state.started) return;
  const unplaced=state.pieces.filter(piece=>!piece.center);
  if((state.gameVariant==='lost'&&unplaced.length!==1)||(state.gameVariant!=='lost'&&unplaced.length)){
    await gameAlert(state.gameVariant==='lost'?'Place exactement sept gemmes sur la grille avant de démarrer la partie.':isEarthSky()?'Place toutes les gemmes et tous les astres sur leur moitié de grille avant de démarrer.':state.gameVariant==='space'?'Place toutes les planètes sur la carte spatiale avant de démarrer la partie.':'Place toutes les gemmes sur la grille avant de démarrer la partie.','Placement incomplet');
    return;
  }
  if(computeInvalidPieceIds(state.pieces).size>0){
    await gameAlert(state.gameVariant==='space'?'Certaines planètes sont invalides (affichées en rouge) : côté partagé, chevauchement, planète inaccessible directement ou grand côté de la grande planète blanche non placé contre un bord. Corrigez-les avant de démarrer.':'Certaines gemmes sont en conflit (affichées en rouge sur la grille) : contact par un côté, chevauchement ou gemme injoignable. Corrigez-les avant de démarrer.','Placement invalide');
    return;
  }
  if(state.gameVariant==='lost')state.missingType=unplaced[0].type;
  state.started = true;
  state.gridId = state.gameVariant==='lost'?encodeLostGridId(state.pieces,state.missingType):(state.gameVariant==='space'?encodeSpaceGridId(state.pieces,state.includeBlackHole,state.includeWormhole):(isEarthSky()?encodeEarthSkyGridId(state.pieces):encodeGridId(state.pieces, state.includeGray, state.includeOnyx, state.includeSapphire)));
  state.gridAlias = await ensureGridAlias(state.gridId,isEarthSky()?'earthSky':state.gameVariant);
  saveState();
  renderAll();
});
$('#btnEndGame').addEventListener('click',async()=>{
  if(state.mode!=='gm'||!state.started) return;
  if(!await gameConfirm('Terminer cette partie et revenir à l’accueil ?','Fin de partie','Terminer','Annuler')) return;
  resetAll();
  showHome();
});
$('#btnShareGrid').addEventListener('click',async()=>{
  if(state.mode!=='gm'||state.started||$('#btnShareGrid').disabled) return;
  if(!currentPlayerAccount){
    await gameAlert('Connectez-vous pour enregistrer cette grille comme la vôtre et la partager. Aucune adresse mail n’est nécessaire.','Connexion nécessaire');
    await openAccountModal();
    return;
  }
  if(state.gameVariant==='lost')state.missingType=state.pieces.find(piece=>!piece.center)?.type||null;
  const gridId=state.gameVariant==='lost'?encodeLostGridId(state.pieces,state.missingType):(state.gameVariant==='space'?encodeSpaceGridId(state.pieces,state.includeBlackHole,state.includeWormhole):(isEarthSky()?encodeEarthSkyGridId(state.pieces):encodeGridId(state.pieces,state.includeGray,state.includeOnyx,state.includeSapphire)));
  if(!gridId) return;
  try{
    await (isEarthSky()?shareEarthSkyGridGlobally(gridId):(state.gameVariant==='lost'?shareLostGridGlobally(gridId):(state.gameVariant==='space'?shareSpaceGridGlobally(gridId):shareGridGlobally(gridId))));
    const variant=isEarthSky()?'earthSky':state.gameVariant;
    await ensureGridAlias(gridId,variant);
    await navigator.clipboard?.writeText(gridChallengeText(gridId));
    showToast('Grille partagée et défi copié !');
  }catch(err){ showErrorToast(`⚠️ Partage impossible : ${err.message}`); }
});
$('#btnHint').addEventListener('click', ()=> setHintMode(!hintModeActive));
$('#btnDraft').addEventListener('click',()=>setDraftMode(!draftModeActive));
document.addEventListener('keydown',event=>{
  if(event.key!=='Tab'||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey)return;
  if(document.body.classList.contains('street-open')||state.mode!=='solo'||state.soloOver||tutorialActive)return;
  if(event.target?.matches?.('input,textarea,select,[contenteditable="true"]'))return;
  event.preventDefault();
  setDraftMode(!draftModeActive);
});
$('#btnPropose').addEventListener('click', ()=> proposeSolution());
$('#btnToggleGuess').addEventListener('click', ()=>{ state.soloShowGuess = !state.soloShowGuess; saveState(); renderControls(); renderPieces(); });
$('#btnToggleSecret').addEventListener('click', ()=>{ state.soloShowSecret = !state.soloShowSecret; saveState(); renderControls(); renderPieces(); });
$('#btnReplayVictory').addEventListener('click', ()=> openVictoryModal());
$('#btnCopyGridId').addEventListener('click', async()=>{
  if(!state.gridId || !navigator.clipboard) return;
  if(state.mode==='gm'){
    try{
      await (isEarthSky()?shareEarthSkyGridGlobally(state.gridId):(state.gameVariant==='lost'?shareLostGridGlobally(state.gridId):(state.gameVariant==='space'?shareSpaceGridGlobally(state.gridId):shareGridGlobally(state.gridId))));
      await ensureGridAlias(state.gridId,isEarthSky()?'earthSky':state.gameVariant);
      await navigator.clipboard.writeText(gridChallengeText(state.gridId));
      showToast('Grille partagée et défi copié !');
    }catch(err){
      console.error('Partage Supabase impossible :',err);
      await navigator.clipboard.writeText(gridChallengeText(state.gridId));
      showErrorToast('Défi copié · enregistrement en ligne impossible');
    }
  } else {
    {const id=publicGridId(state.gridId);navigator.clipboard.writeText(id).then(()=> showToast('Identifiant copié : '+id));}
  }
});
$('#btnBackToGM').addEventListener('click', ()=>{
  showHome();
});
$('#btnReset').addEventListener('click', async()=>{
  if(state.mode==='solo'){
    if(!state.soloOver){
      if(!await gameConfirm('Celle-ci sera perdue.','Abandonner la partie en cours ?','Abandonner','Continuer'))return;
      if(!await abandonCurrentLocalAttempt())return;
    }
    if(state.gameVariant==='lost'){
      startLostGame();
      return;
    }
    if(isDailyLab()){
      const result=await startDailyLabChallenge();
      if(!result.ok)showErrorToast('Impossible de générer une nouvelle expérience. Réessaie.');
      return;
    }
    if(state.gameVariant==='space'){$('#spaceOptBlackHole').checked=!!state.includeBlackHole;$('#spaceOptWormhole').checked=!!state.includeWormhole;$('#spaceIntroModal').classList.add('open');return;}
    if(isEarthSky()){$('#earthSkyOptGray').checked=!!state.includeGray;$('#earthSkyOptOnyx').checked=!!state.includeOnyx;$('#earthSkyOptSapphire').checked=!!state.includeSapphire;$('#earthSkyOptBlackHole').checked=!!state.includeBlackHole;$('#earthSkyOptWormhole').checked=!!state.includeWormhole;$('#earthSkyIntroModal').classList.add('open');return;}
    openSoloSetupModal();
    return;
  }
  const resetSubject=state.gameVariant==='space'?'planètes':'gemmes';
  if(!await gameConfirm(`Recommencer efface le placement des ${resetSubject} et tout l’historique. Continuer ?`,'Recommencer','Recommencer','Annuler')) return;
  const variant=state.gameVariant;
  const includeBlackHole=!!state.includeBlackHole,includeWormhole=!!state.includeWormhole;
  const earthSkyOptions={includeGray:state.includeGray,includeOnyx:state.includeOnyx,includeSapphire:state.includeSapphire,includeBlackHole:state.includeBlackHole,includeWormhole:state.includeWormhole,earthSkyMineOnTop:null};
  resetAll();
  if(variant==='space'){
    state.mode='gm';state.gameVariant='space';state.includeBlackHole=includeBlackHole;state.includeWormhole=includeWormhole;
    state.pieces=spaceTypes().map(type=>newPiece(type));saveState();renderAll();
  }else if(variant==='earthSky'){
    Object.assign(state,{mode:'gm',gameVariant:'earthSky',...earthSkyOptions});state.pieces=earthSkyTypes().map(type=>newPiece(type));saveState();renderAll();
  }else if(variant==='lost'){
    state.mode='gm';state.gameVariant='lost';state.includeGray=true;state.includeOnyx=true;state.includeSapphire=true;
    state.pieces=TYPE_ORDER.map(type=>newPiece(type));saveState();renderAll();
  }
});

let dailyTriforceState={checked:false,unlocked:false,spaceStudentChecked:false,spaceStudentUnlocked:false,error:false};
let prerequisiteModalContext='triforce';
function updateSoloChoiceViewportHeight(){
  const backdrop=$('#soloChoiceModal'),modal=backdrop?.querySelector('.modal');
  if(!backdrop?.classList.contains('open')||!modal)return;
  modal.classList.remove('fill-viewport');
  requestAnimationFrame(()=>{
    if(!backdrop.classList.contains('open'))return;
    modal.classList.toggle('fill-viewport',modal.scrollHeight>modal.clientHeight+1);
  });
}
function renderDailyStatusLine(status,kind=status?.kind||'classic'){
  const line=$('#dailyStatusLine');
  const button=$(kind==='remix'?'#soloChoiceDailyLab':'#soloChoiceDaily');
  const detail=button.querySelector('small');
  button.classList.remove('review-available','already-played','in-progress','prerequisite-locked','prerequisite-checking');
  if(status?.alreadyPlayed){
    const abandoned=status.attempt?.result==='abandoned';
    if(status.canReview&&!abandoned)button.classList.add('review-available');
    else button.classList.add('already-played');
    const outcome=status.attempt?.result==='win'?'réussi 🏆':'raté 💥';
    detail.textContent=`Déjà joué (${outcome})${status.canReview&&!abandoned?' · Revoir la grille':''}`;
  }else{
    if(!dailyTriforceState.checked||(kind==='remix'&&!dailyTriforceState.spaceStudentChecked)){
      button.classList.add('prerequisite-checking');
      detail.textContent='Vérification du prérequis…';
    }else if(!dailyTriforceState.unlocked||(kind==='remix'&&!dailyTriforceState.spaceStudentUnlocked)){
      button.classList.add('prerequisite-locked');
      if(dailyTriforceState.error)detail.textContent='Vérification impossible';
      else if(kind==='remix'){
        const missing=[];
        if(!dailyTriforceState.unlocked)missing.push('Triforce');
        if(!dailyTriforceState.spaceStudentUnlocked)missing.push('Aspirant astronaute');
        detail.textContent=`🔒 ${missing.join(' + ')} requis`;
      }else detail.textContent='🔒 Succès Triforce requis';
    }else detail.textContent='Une seule tentative aujourd’hui';
  }
  line.textContent='';line.style.display='none';
  if($('#soloChoiceModal').classList.contains('open'))updateSoloChoiceViewportHeight();
}
function renderDailyActiveAttemptLabels(){
  for(const kind of ['classic','remix']){
    if(!dailyActiveAttemptCache[kind]||dailyStatusToday(kind).alreadyPlayed)continue;
    const button=$(kind==='remix'?'#soloChoiceDailyLab':'#soloChoiceDaily');button.classList.remove('prerequisite-checking','prerequisite-locked');button.classList.add('in-progress');button.querySelector('small').textContent='Continuer';
  }
}
async function refreshDailyOverview(){
  if(!currentPlayerAccount?.session_token)return;
  const dateKey=parisDateKey(),accountKey=dailyAttemptAccountKey(),result=await supabaseRpc('orapa_daily_challenges_status',{p_session_token:currentPlayerAccount.session_token,p_daily_date:dateKey});
  const statusAttempt=(score)=>score?{date:dateKey,result:score.abandoned?'abandoned':(score.success?'win':'lose'),accountId:accountKey,source:'supabase'}:null;
  remoteDailyStatusCache={dateKey,accountKey,checkedAt:Date.now(),attempt:statusAttempt(result?.classic_score)};
  remoteDailyRemixStatusCache={dateKey,accountKey,checkedAt:Date.now(),attempt:statusAttempt(result?.remix_score)};
  dailyActiveAttemptCache={classic:result?.classic_attempt||null,remix:result?.remix_attempt||null};
  dailyTriforceState={checked:true,unlocked:!!result?.triforce_unlocked,spaceStudentChecked:true,spaceStudentUnlocked:!!result?.space_student_unlocked,error:false};
  renderDailyStatusLine(dailyStatusToday('classic'),'classic');renderDailyStatusLine(dailyStatusToday('remix'),'remix');renderDailyActiveAttemptLabels();
}
function openTriforcePrerequisiteModal(checkError=false){
  prerequisiteModalContext='triforce';
  $('#triforcePrerequisiteTitle').textContent=checkError?'⚠️ Vérification impossible':'🔒 Défi du jour verrouillé';
  $('#triforcePrerequisiteText').innerHTML=checkError
    ? 'Impossible de vérifier le succès <b>Triforce</b>. Vérifie ta connexion puis réessaie.'
    : 'Pour accéder aux défis du jour, débloque d’abord le succès <b>Triforce</b> en remportant une grille aléatoire comprenant les trois gemmes optionnelles : Diamant, Corps noir et Saphir bleu ciel.';
  $('#triforcePrerequisiteAchievement').style.display=checkError?'none':'';
  $('#triforcePrerequisiteRetry').style.display=checkError?'':'none';
  $('#triforcePrerequisiteModal').classList.add('open');
}
function openDailyRemixPrerequisiteModal(checkError=false){
  prerequisiteModalContext='daily_remix';
  $('#triforcePrerequisiteTitle').textContent=checkError?'⚠️ Vérification impossible':'🔒 Défi du jour remix verrouillé';
  const missing=[];
  if(!dailyTriforceState.unlocked)missing.push('<b>Triforce</b>');
  if(!dailyTriforceState.spaceStudentUnlocked)missing.push('<b>Aspirant astronaute</b>');
  $('#triforcePrerequisiteText').innerHTML=checkError
    ? 'Impossible de vérifier les succès requis. Vérifie ta connexion puis réessaie.'
    : `Pour accéder au défi du jour remix, débloque d’abord ${missing.length?missing.join(' et '):'les succès <b>Triforce</b> et <b>Aspirant astronaute</b>'}.`;
  $('#triforcePrerequisiteAchievement').style.display=checkError?'none':'';
  $('#triforcePrerequisiteRetry').style.display=checkError?'':'none';
  $('#triforcePrerequisiteModal').classList.add('open');
}
function openSpaceStudentPrerequisiteModal(checkError=false){
  prerequisiteModalContext='space_student';
  $('#triforcePrerequisiteTitle').textContent=checkError?'⚠️ Vérification impossible':'🔒 Orapa Space verrouillé';
  $('#triforcePrerequisiteText').innerHTML=checkError
    ? 'Impossible de vérifier le succès <b>Aspirant astronaute</b>. Vérifie ta connexion puis réessaie.'
    : 'Pour accéder aux grilles aléatoires <b>Orapa Space</b>, termine d’abord le tutoriel correspondant afin de débloquer le succès <b>Aspirant astronaute</b>.';
  $('#triforcePrerequisiteAchievement').style.display=checkError?'none':'';
  $('#triforcePrerequisiteRetry').style.display=checkError?'':'none';
  $('#triforcePrerequisiteModal').classList.add('open');
}
function openStreetTutorialPrerequisiteModal(checkError=false){
  prerequisiteModalContext='street_irregular';
  $('#triforcePrerequisiteTitle').textContent=checkError?'⚠️ Vérification impossible':'🔒 Orapa Street verrouillé';
  $('#triforcePrerequisiteText').innerHTML=checkError
    ? 'Impossible de vérifier le tutoriel <b>Orapa Street v2</b>. Vérifie ta connexion puis réessaie.'
    : 'Pour accéder aux grilles aléatoires <b>Orapa Street v2</b>, termine d’abord son tutoriel.';
  $('#triforcePrerequisiteAchievement').style.display='none';
  $('#triforcePrerequisiteRetry').style.display=checkError?'':'none';
  $('#triforcePrerequisiteModal').classList.add('open');
}
const DAILY_STREET_FIRST_DATE='2026-12-03';
const DAILY_STREET_ENABLED=true;
let dailyStreetStatus=null;
async function refreshDailyStreetStatus(){
  if(!currentPlayerAccount?.session_token)return null;
  dailyStreetStatus=await supabaseRpc('orapa_daily_street_status',{p_session_token:currentPlayerAccount.session_token,p_daily_date:parisDateKey()});
  const button=$('#soloChoiceDailyStreet'),detail=button.querySelector('small'),score=dailyStreetStatus?.score;
  button.classList.remove('review-available','already-played','in-progress','prerequisite-locked');
  if(score){const review=!score.abandoned&&!!window.OrapaStreetPrototype?.canReviewDaily(parisDateKey());button.classList.add(review?'review-available':'already-played');detail.textContent=`Déjà joué (${score.success?'réussi 🏆':'raté 💥'})${review?' · Revoir la grille':''}`;}
  else if(dailyStreetStatus?.attempt){button.classList.add('in-progress');detail.textContent='Continuer';}
  else if(!dailyStreetStatus?.tutorial_completed){button.classList.add('prerequisite-locked');detail.textContent='🔒 Tutoriel Street v2 requis';}
  else detail.textContent='Une seule tentative aujourd’hui';
  return dailyStreetStatus;
}
function openEarthSkyPrerequisiteModal(checkError=false){
  prerequisiteModalContext='earth_sky';
  $('#triforcePrerequisiteTitle').textContent=checkError?'⚠️ Vérification impossible':'🔒 Terre et Ciel verrouillé';
  $('#triforcePrerequisiteText').innerHTML=checkError
    ? 'Impossible de vérifier les succès requis. Vérifie ta connexion puis réessaie.'
    : 'Pour accéder aux grilles aléatoires <b>Terre et Ciel</b>, débloque d’abord les succès <b>Triforce</b> et <b>Aspirant astronaute</b>.';
  $('#triforcePrerequisiteAchievement').style.display=checkError?'none':'';
  $('#triforcePrerequisiteRetry').style.display=checkError?'':'none';
  $('#triforcePrerequisiteModal').classList.add('open');
}
function closeTriforcePrerequisiteModal(){$('#triforcePrerequisiteModal').classList.remove('open');}
async function verifyTriforcePrerequisite(showModal=false){
  if(dailyTriforceState.checked&&!dailyTriforceState.error){if(showModal&&!dailyTriforceState.unlocked)openTriforcePrerequisiteModal(false);return dailyTriforceState.unlocked;}
  if(!currentPlayerAccount?.session_token){
    dailyTriforceState={checked:true,unlocked:false,spaceStudentChecked:false,spaceStudentUnlocked:false,error:true};
    if(showModal)openTriforcePrerequisiteModal(true);
    return false;
  }
  try{
    const result=await refreshAchievements();
    if(!result?.triforce_check_ok)throw new Error('Vérification indisponible');
    dailyTriforceState={...dailyTriforceState,checked:true,unlocked:!!result.triforce_unlocked,error:false};
  }catch(error){dailyTriforceState={...dailyTriforceState,checked:true,unlocked:false,error:true};}
  renderDailyStatusLine(dailyStatusToday('classic'),'classic');renderDailyStatusLine(dailyStatusToday('remix'),'remix');
  if(showModal&&!dailyTriforceState.unlocked)openTriforcePrerequisiteModal(dailyTriforceState.error);
  return dailyTriforceState.unlocked;
}
async function verifyDailyRemixPrerequisites(showModal=false){
  if(dailyTriforceState.checked&&dailyTriforceState.spaceStudentChecked&&!dailyTriforceState.error){
    const unlocked=dailyTriforceState.unlocked&&dailyTriforceState.spaceStudentUnlocked;
    if(showModal&&!unlocked)openDailyRemixPrerequisiteModal(false);
    return unlocked;
  }
  if(!currentPlayerAccount?.session_token){
    dailyTriforceState={checked:true,unlocked:false,spaceStudentChecked:true,spaceStudentUnlocked:false,error:true};
    if(showModal)openDailyRemixPrerequisiteModal(true);
    return false;
  }
  try{
    const achievementResult=await refreshAchievements();
    if(!achievementResult?.triforce_check_ok)throw new Error('Vérification indisponible');
    const catalog=await getAchievementCatalog(true);
    const unlockedKeys=new Set((catalog||[]).filter(row=>row.unlocked).map(row=>row.achievement_key));
    dailyTriforceState={checked:true,unlocked:!!achievementResult.triforce_unlocked,spaceStudentChecked:true,spaceStudentUnlocked:unlockedKeys.has('space_student'),error:false};
  }catch(error){dailyTriforceState={checked:true,unlocked:false,spaceStudentChecked:true,spaceStudentUnlocked:false,error:true};}
  renderDailyStatusLine(dailyStatusToday('classic'),'classic');renderDailyStatusLine(dailyStatusToday('remix'),'remix');
  const unlocked=dailyTriforceState.unlocked&&dailyTriforceState.spaceStudentUnlocked;
  if(showModal&&!unlocked)openDailyRemixPrerequisiteModal(dailyTriforceState.error);
  return unlocked;
}
async function verifySpaceStudentPrerequisite(showModal=false){
  if(!currentPlayerAccount?.session_token){
    if(showModal)openSpaceStudentPrerequisiteModal(false);
    return false;
  }
  try{
    const catalog=await getAchievementCatalog(true);
    const unlocked=catalog.some(row=>row.achievement_key==='space_student'&&row.unlocked);
    if(showModal&&!unlocked)openSpaceStudentPrerequisiteModal(false);
    return unlocked;
  }catch(error){
    if(showModal)openSpaceStudentPrerequisiteModal(true);
    return false;
  }
}
async function verifyStreetTutorialPrerequisite(showModal=false){
  if(!currentPlayerAccount?.session_token){
    if(showModal)openStreetTutorialPrerequisiteModal(false);
    return false;
  }
  try{
    const result=await supabaseRpc('orapa_street_v2_tutorial_status',{p_session_token:currentPlayerAccount.session_token});
    const unlocked=result?.completed===true;
    if(showModal&&!unlocked)openStreetTutorialPrerequisiteModal(false);
    return unlocked;
  }catch(error){
    if(showModal)openStreetTutorialPrerequisiteModal(true);
    return false;
  }
}
async function verifyEarthSkyPrerequisites(showModal=false){
  if(!currentPlayerAccount?.session_token){if(showModal)openEarthSkyPrerequisiteModal(false);return false;}
  try{
    const catalog=await getAchievementCatalog(true);
    const keys=new Set(catalog.filter(row=>row.unlocked).map(row=>row.achievement_key));
    const unlocked=keys.has('triforce')&&keys.has('space_student');
    if(showModal&&!unlocked)openEarthSkyPrerequisiteModal(false);
    return unlocked;
  }catch(error){if(showModal)openEarthSkyPrerequisiteModal(true);return false;}
}
async function openSoloChoiceModal(){
  document.body.classList.add('solo-menu-open');
  const line = $('#dailyStatusLine');
  dailyTriforceState={checked:false,unlocked:false,spaceStudentChecked:false,spaceStudentUnlocked:false,error:false};
  renderDailyStatusLine(dailyStatusToday('classic'),'classic');renderDailyStatusLine(dailyStatusToday('remix'),'remix');
  $('#soloChoiceModal').classList.add('open');
  document.querySelectorAll('#soloChoiceModal .earth-sky-preview').forEach(zone=>zone.hidden=!canPreviewEarthSky());
  updateSoloChoiceViewportHeight();
  if(currentPlayerAccount){
    line.textContent='Vérification du défi du jour…';
    line.style.display='block';
    try{
      await refreshDailyOverview();
      if(DAILY_STREET_ENABLED)await refreshDailyStreetStatus();
    }catch(error){
      if($('#soloChoiceModal').classList.contains('open')){renderDailyStatusLine(dailyStatusToday('classic'),'classic');renderDailyStatusLine(dailyStatusToday('remix'),'remix');}
    }
  }
  if(!dailyStatusToday('classic').alreadyPlayed&&$('#soloChoiceModal').classList.contains('open'))await verifyTriforcePrerequisite(false);
  if(!dailyStatusToday('remix').alreadyPlayed&&$('#soloChoiceModal').classList.contains('open'))await verifyDailyRemixPrerequisites(false);
  updateSoloChoiceViewportHeight();
}
function closeSoloChoiceModal(){ $('#soloChoiceModal').classList.remove('open');$('#soloChoiceModal .modal')?.classList.remove('fill-viewport');document.body.classList.remove('solo-menu-open'); }
$('#closeSoloChoice').addEventListener('click',closeSoloChoiceModal);
$('#soloChoiceCancel').addEventListener('click', closeSoloChoiceModal);
$('#soloChoiceModal').addEventListener('click', e=>{ if(e.target.id==='soloChoiceModal') closeSoloChoiceModal(); });
window.addEventListener('resize',updateSoloChoiceViewportHeight);
window.visualViewport?.addEventListener('resize',updateSoloChoiceViewportHeight);
function closeDailyStreetRules(){ $('#dailyStreetRulesModal').classList.remove('open');document.body.classList.remove('solo-menu-open'); }
$('#soloChoiceDailyStreet').addEventListener('click',async()=>{
  if(!currentPlayerAccount?.session_token){closeSoloChoiceModal();openAccountModal();return;}
  if(parisDateKey()<DAILY_STREET_FIRST_DATE){
    let incomplete=false;try{const status=await supabaseRpc('orapa_street_v2_tutorial_status',{p_session_token:currentPlayerAccount.session_token});incomplete=status?.completed===false;}catch(_error){}
    $('#dailyStreetRulesMessage').textContent='Le défi Street sera disponible à partir de demain 😉'+(incomplete?' Vous pouvez déjà terminer le tutoriel Street v2 pour en débloquer l’accès.':'');
    $('#dailyStreetRulesDetails').hidden=true;$('#startDailyStreet').hidden=true;closeSoloChoiceModal();$('#dailyStreetRulesModal').classList.add('open');return;
  }
  try{await refreshDailyStreetStatus();}catch(error){showErrorToast('Impossible de vérifier le défi Street : '+error.message);return;}
  if(dailyStreetStatus?.score){if(!dailyStreetStatus.score.abandoned&&window.OrapaStreetPrototype?.reviewDaily(parisDateKey()))return;showToast(dailyStreetStatus.score.abandoned?'Cette tentative a été abandonnée.':'Ce défi a été terminé sur un autre navigateur.');return;}
  if(!await verifyStreetTutorialPrerequisite(true))return;
  if(dailyStreetStatus?.attempt){await window.OrapaStreetPrototype?.openDaily(dailyStreetStatus.attempt);return;}
  $('#dailyStreetRulesMessage').textContent='Une grille quotidienne de 5 à 8 pièces mêlant pièces Street v2 et prototypes.';
  $('#dailyStreetRulesDetails').hidden=false;$('#startDailyStreet').hidden=false;closeSoloChoiceModal();$('#dailyStreetRulesModal').classList.add('open');
});
$('#startDailyStreet').addEventListener('click',async()=>{const button=$('#startDailyStreet');button.disabled=true;try{if(await window.OrapaStreetPrototype?.openDaily())closeDailyStreetRules();}finally{button.disabled=false;}});
$('#closeDailyStreetRules').addEventListener('click',()=>{closeDailyStreetRules();openSoloChoiceModal();});
$('#cancelDailyStreetRules').addEventListener('click',()=>{closeDailyStreetRules();openSoloChoiceModal();});
$('#dailyStreetRulesModal').addEventListener('click',event=>{if(event.target.id==='dailyStreetRulesModal'){closeDailyStreetRules();openSoloChoiceModal();}});
$('#soloChoiceDaily').addEventListener('click', async()=>{
  try{await refreshDailyStatusFromSupabase();}catch(error){}
  const status=dailyStatusToday();
  if(status.alreadyPlayed){
    openCompletedDailyStatus(status);
    return;
  }
  if(!await verifyTriforcePrerequisite(true))return;
  if(!await ensureCurrentAppVersion(true,true)) return;
  if(dailyActiveAttemptCache.classic?.reference===parisDateKey()){closeSoloChoiceModal();await startDailyChallenge(dailyActiveAttemptCache.classic);return;}
  closeSoloChoiceModal();
  document.body.classList.add('solo-menu-open');
  $('#dailyRulesModal').classList.add('open');
});
function closeDailyLabRules(){
  $('#dailyLabRulesModal').classList.remove('open');
  document.body.classList.remove('solo-menu-open');
}
$('#soloChoiceDailyLab').addEventListener('click',async()=>{
  try{await refreshDailyStatusFromSupabase(false,'remix');}catch(error){}
  const status=dailyStatusToday('remix');
  if(status.alreadyPlayed){openCompletedDailyStatus(status);return;}
  if(!await verifyDailyRemixPrerequisites(true))return;
  if(!await ensureCurrentAppVersion(true,true))return;
  if(dailyActiveAttemptCache.remix?.reference===parisDateKey()){closeSoloChoiceModal();await startDailyLabChallenge(dailyActiveAttemptCache.remix);return;}
  closeSoloChoiceModal();
  document.body.classList.add('solo-menu-open');
  $('#dailyLabRulesModal').classList.add('open');
});
$('#closeDailyLabRules').addEventListener('click',()=>{closeDailyLabRules();openSoloChoiceModal();});
$('#cancelDailyLabRules').addEventListener('click',()=>{closeDailyLabRules();openSoloChoiceModal();});
$('#dailyLabRulesModal').addEventListener('click',event=>{if(event.target.id==='dailyLabRulesModal'){closeDailyLabRules();openSoloChoiceModal();}});
$('#startDailyLab').addEventListener('click',async()=>{
  const button=$('#startDailyLab');button.disabled=true;
  try{
    const result=await startDailyLabChallenge();
    if(!result.ok)showErrorToast('Impossible de démarrer le défi du jour remix. Réessaie.');
    else closeDailyLabRules();
  }finally{button.disabled=false;}
});
$('#closeTriforcePrerequisite').addEventListener('click',closeTriforcePrerequisiteModal);
$('#triforcePrerequisiteClose').addEventListener('click',closeTriforcePrerequisiteModal);
$('#triforcePrerequisiteModal').addEventListener('click',e=>{if(e.target.id==='triforcePrerequisiteModal')closeTriforcePrerequisiteModal();});
$('#triforcePrerequisiteRetry').addEventListener('click',async()=>{
  closeTriforcePrerequisiteModal();
  if(prerequisiteModalContext==='earth_sky'){
    if(await verifyEarthSkyPrerequisites(true))showToast('Prérequis Terre et Ciel vérifiés.');
  }else if(prerequisiteModalContext==='space_student'){
    if(await verifySpaceStudentPrerequisite(true))showToast('Succès Aspirant astronaute vérifié.');
  }else if(prerequisiteModalContext==='street_irregular'){
    if(await verifyStreetTutorialPrerequisite(true))showToast('Tutoriel Street v2 vérifié.');
  }else if(prerequisiteModalContext==='daily_remix'){
    if(await verifyDailyRemixPrerequisites(true))showToast('Prérequis du défi remix vérifiés.');
  }else if(await verifyTriforcePrerequisite(true))showToast('Succès Triforce vérifié.');
});
$('#triforcePrerequisiteAchievement').addEventListener('click',async()=>{
  closeTriforcePrerequisiteModal();
  closeSoloChoiceModal();
  await openMyAchievements();
});
$('#dailyRulesCancel').addEventListener('click', ()=>{
  $('#dailyRulesModal').classList.remove('open');
  document.body.classList.remove('solo-menu-open');
  openSoloChoiceModal();
});
$('#dailyRulesStart').addEventListener('click', ()=>{
  $('#dailyRulesModal').classList.remove('open');
  document.body.classList.remove('solo-menu-open');
  startDailyChallenge();
});
$('#dailyRulesModal').addEventListener('click', e=>{
  if(e.target.id==='dailyRulesModal'){
    $('#dailyRulesModal').classList.remove('open');
    document.body.classList.remove('solo-menu-open');
    openSoloChoiceModal();
  }
});
$('#appUpdateLater').addEventListener('click',closeAppUpdateModal);
$('#appUpdateConfirm').addEventListener('click',async e=>{
  if(e.currentTarget.dataset.action==='update'){ reloadLatestAppVersion(); return; }
  closeAppUpdateModal();
  if(await ensureCurrentAppVersion(true,true)) showToast('La version du site est à jour.');
});
$('#appUpdateModal').addEventListener('click',e=>{if(e.target.id==='appUpdateModal')closeAppUpdateModal();});
$('#soloChoiceRandom').addEventListener('click', ()=>{ closeSoloChoiceModal(); openSoloSetupModal(); });
$('#soloChoiceSpace').addEventListener('click',async()=>{if(!await verifySpaceStudentPrerequisite(true))return;closeSoloChoiceModal();$('#spaceOptBlackHole').checked=!!state.includeBlackHole;$('#spaceOptWormhole').checked=!!state.includeWormhole;$('#spaceIntroModal').classList.add('open');});
$('#soloChoiceStreet').addEventListener('click',async()=>{if(!await verifyStreetTutorialPrerequisite(true))return;window.OrapaStreetPrototype?.openSolo();});
$('#soloChoiceEarthSky').addEventListener('click',async()=>{if(!canPreviewEarthSky()||!await verifyEarthSkyPrerequisites(true))return;closeSoloChoiceModal();$('#earthSkyOptGray').checked=!!state.includeGray;$('#earthSkyOptOnyx').checked=!!state.includeOnyx;$('#earthSkyOptSapphire').checked=!!state.includeSapphire;$('#earthSkyOptBlackHole').checked=!!state.includeBlackHole;$('#earthSkyOptWormhole').checked=!!state.includeWormhole;$('#earthSkyIntroModal').classList.add('open');});
function closeEarthSkyIntro(){$('#earthSkyIntroModal').classList.remove('open');}
$('#closeEarthSkyIntro').addEventListener('click',closeEarthSkyIntro);$('#cancelEarthSkyIntro').addEventListener('click',()=>{closeEarthSkyIntro();openSoloChoiceModal();});
$('#earthSkyIntroModal').addEventListener('click',event=>{if(event.target.id==='earthSkyIntroModal'){closeEarthSkyIntro();openSoloChoiceModal();}});
$('#startEarthSkyGame').addEventListener('click',()=>{Object.assign(state,{includeGray:$('#earthSkyOptGray').checked,includeOnyx:$('#earthSkyOptOnyx').checked,includeSapphire:$('#earthSkyOptSapphire').checked,includeBlackHole:$('#earthSkyOptBlackHole').checked,includeWormhole:$('#earthSkyOptWormhole').checked});closeEarthSkyIntro();startEarthSkySoloGame();});
function closeSpaceIntro(){$('#spaceIntroModal').classList.remove('open');}
$('#closeSpaceIntro').addEventListener('click',closeSpaceIntro);
$('#cancelSpaceIntro').addEventListener('click',()=>{closeSpaceIntro();openSoloChoiceModal();});
$('#spaceIntroModal').addEventListener('click',event=>{if(event.target.id==='spaceIntroModal'){closeSpaceIntro();openSoloChoiceModal();}});
$('#startSpaceGame').addEventListener('click',()=>{state.includeBlackHole=$('#spaceOptBlackHole').checked;state.includeWormhole=$('#spaceOptWormhole').checked;closeSpaceIntro();startSpaceSoloGame();});
$('#soloChoiceLost').addEventListener('click',async()=>{
  if(!await verifyTriforcePrerequisite(true)){
    if($('#triforcePrerequisiteModal').classList.contains('open')){
      $('#triforcePrerequisiteTitle').textContent=dailyTriforceState.error?'⚠️ Vérification impossible':'🔒 Gemme perdue verrouillée';
      if(!dailyTriforceState.error)$('#triforcePrerequisiteText').innerHTML='Pour accéder au mode <b>Gemme perdue</b>, débloque d’abord le succès <b>Triforce</b> en remportant une grille aléatoire comprenant les trois gemmes optionnelles.';
    }
    return;
  }
  closeSoloChoiceModal();$('#lostIntroModal').classList.add('open');
});
function closeLostIntro(){$('#lostIntroModal').classList.remove('open');}
$('#closeLostIntro').addEventListener('click',closeLostIntro);$('#cancelLostIntro').addEventListener('click',closeLostIntro);
$('#lostIntroModal').addEventListener('click',event=>{if(event.target.id==='lostIntroModal')closeLostIntro();});
$('#startLostGame').addEventListener('click',()=>{closeLostIntro();startLostGame();});
function closeLostSolution(){$('#lostSolutionModal').classList.remove('open');}
$('#closeLostSolution').addEventListener('click',closeLostSolution);$('#cancelLostSolution').addEventListener('click',closeLostSolution);
$('#lostSolutionModal').addEventListener('click',event=>{if(event.target.id==='lostSolutionModal')closeLostSolution();});
$('#confirmLostSolution').addEventListener('click',finalizeLostSolution);
$('#soloChoiceById').addEventListener('click', ()=> promptLoadGridById());
function promptLoadGridById(){
  $('#gridIdEntryInput').value='';
  accountError('#gridIdEntryError','');
  $('#gridIdEntryModal').classList.add('open');
  setTimeout(()=>$('#gridIdEntryInput').focus(),0);
}
function closeGridIdEntry(){
  $('#gridIdEntryModal').classList.remove('open');
  accountError('#gridIdEntryError','');
}
function openInvalidGridIdModal(){$('#invalidGridIdModal').classList.add('open');}
function closeInvalidGridIdModal(){
  $('#invalidGridIdModal').classList.remove('open');
  setTimeout(()=>$('#gridIdEntryInput').focus(),0);
}
async function confirmGridIdEntry(){
  const id=$('#gridIdEntryInput').value.trim().toUpperCase();
  const decoded=await resolveGridReference(id);
  if(!decoded){accountError('#gridIdEntryError','Identifiant invalide. Vérifie qu’il a été copié en entier.');return;}
  if(!decodedGridLayoutIsValid(decoded)){openInvalidGridIdModal();return;}
  const button=$('#confirmGridIdEntry');
  button.disabled=true;
  button.textContent='Vérification…';
  closeGridIdEntry();
  closeSoloChoiceModal();
  try{await (decoded.variant==='street'?window.OrapaStreetPrototype.openSolo(decoded.id):(decoded.variant==='lost'?startLostGame(decoded.id):(decoded.variant==='space'?startSpaceSoloGame(decoded.id):(decoded.variant==='earthSky'?startEarthSkySoloGame(decoded.id):startSoloGame(decoded.id)))));}finally{button.disabled=false;button.textContent='Lancer la grille';}
}
$('#closeGridIdEntry').addEventListener('click',closeGridIdEntry);
$('#cancelGridIdEntry').addEventListener('click',closeGridIdEntry);
$('#confirmGridIdEntry').addEventListener('click',confirmGridIdEntry);
$('#dismissInvalidGridId').addEventListener('click',closeInvalidGridIdModal);
$('#gridIdEntryInput').addEventListener('keydown',event=>{if(event.key==='Enter')confirmGridIdEntry();});
$('#gridIdEntryModal').addEventListener('click',event=>{if(event.target.id==='gridIdEntryModal')closeGridIdEntry();});

function openSoloSetupModal(){
  document.body.classList.add('solo-menu-open');
  $('#soloOptGray').checked = state.includeGray;
  $('#soloOptOnyx').checked = state.includeOnyx;
  $('#soloOptSapphire').checked = state.includeSapphire;
  $('#soloSetupModal').classList.add('open');
}
function closeSoloSetupModal(){ $('#soloSetupModal').classList.remove('open'); document.body.classList.remove('solo-menu-open'); }
$('#soloSetupCancel').addEventListener('click', ()=>{ closeSoloSetupModal(); openSoloChoiceModal(); });
$('#soloSetupModal').addEventListener('click', e=>{ if(e.target.id==='soloSetupModal'){ closeSoloSetupModal(); openSoloChoiceModal(); } });
$('#soloSetupConfirm').addEventListener('click', ()=>{
  state.includeGray = $('#soloOptGray').checked;
  state.includeOnyx = $('#soloOptOnyx').checked;
  state.includeSapphire = $('#soloOptSapphire').checked;
  closeSoloSetupModal();
  startSoloGame();
});
$('#optGray').addEventListener('change', e=> syncOptionalPiece('gray', e.target.checked, 'includeGray'));
$('#optOnyx').addEventListener('change', e=> syncOptionalPiece('onyx', e.target.checked, 'includeOnyx'));
$('#optSapphire').addEventListener('change', e=> syncOptionalPiece('sapphire', e.target.checked, 'includeSapphire'));
$('#optBlackHole').addEventListener('change',e=>syncOptionalPiece('spaceBlackHole',e.target.checked,'includeBlackHole'));
$('#optWormhole').addEventListener('change',e=>syncOptionalPiece('spaceWormhole',e.target.checked,'includeWormhole',2));
function syncOptionalPiece(type, include, flagName, requiredCount=1){
  state[flagName] = include;
  const existing = state.pieces.filter(p=>p.type===type);
  if(include && existing.length<requiredCount)while(state.pieces.filter(p=>p.type===type).length<requiredCount)state.pieces.push(newPiece(type));
  else if(!include) state.pieces = state.pieces.filter(p=>p.type!==type);
  saveState(); renderPalette(); renderPieces(); renderControls(); buildMixBoard();
}
$('#helpFab').addEventListener('click', ()=>{
  const isSpace=state.gameVariant==='space';
  const earthSky=isEarthSky();
  const lab=isDailyLab();
  $('#helpModal h2').textContent=lab?'Rappels du défi du jour remix':(isSpace?'Rappels Orapa Space':(earthSky?'Rappels Terre et Ciel':'Rappels'));
  $('#helpDirectReachReminder').textContent=lab
    ? 'Chaque pièce doit pouvoir être atteinte directement par au moins une onde, sans rebond. Les exceptions de placement sont déjà intégrées à cette grille.'
    : isSpace
    ? 'Chaque astre doit pouvoir être atteint directement par au moins une onde, sans rebond.'
    : (earthSky?'Chaque gemme et chaque astre doivent pouvoir être atteints directement par au moins une onde, sans rebond.':'Chaque gemme doit pouvoir être atteinte directement par au moins une onde, sans rebond.');
  buildMixBoard();
  $('#helpModal').classList.add('open');
});
$('#closeHelp').addEventListener('click', ()=> $('#helpModal').classList.remove('open'));
$('#updatesFab').addEventListener('click',()=>openUpdatesModal());
$('#closeUpdates').addEventListener('click',()=>$('#updatesModal').classList.remove('open'));
$('#updatesModal').addEventListener('click',event=>{if(event.target.id==='updatesModal')$('#updatesModal').classList.remove('open');});
$('#closeVictory').addEventListener('click', ()=> $('#victoryModal').classList.remove('open'));
$('#victoryModal').addEventListener('click', e=>{ if(e.target.id==='victoryModal') $('#victoryModal').classList.remove('open'); });
$('#btnVictoryCopyId').addEventListener('click', ()=>{
  if(state.isDaily){
    const text = `Défi du jour classique (${formatDailyDate(state.dailyDate)})`;
    if(navigator.clipboard) navigator.clipboard.writeText(text).then(()=> showToast('Copié : '+text));
    return;
  }
  if(!state.gridId) return;
  if(navigator.clipboard){const id=publicGridId(state.gridId);navigator.clipboard.writeText(id).then(()=> showToast('Identifiant copié : '+id));}
});
$('#btnVictoryCopySummary').addEventListener('click', ()=>{
  const text = formatShareText(currentEntryForDisplay());
  if(navigator.clipboard) navigator.clipboard.writeText(text).then(()=> showToast('Résumé copié !'));
});
$('#btnVictoryGridRanking').addEventListener('click',()=>state.isDaily?openDailyRankingView(state.dailyKind||'classic',state.dailyDate):openGridRanking(state.gridId,false,true));
function closeGridDataModal(returnToOrigin=true){
  $('#gridDataModal').classList.remove('open');
  achievementExpanded.clear();
  expandedScores.clear();
  if(returnToOrigin){
    if(gridDataReturnsToVictory) openVictoryModal();
    else if(gridDataReturnsToStreetResult) window.OrapaStreetPrototype?.openResult();
    else if(gridDataReturnsToAccount) $('#accountModal').classList.add('open');
  }
  gridDataReturnsToAccount=false;
  gridDataReturnsToVictory=false;
  gridDataReturnsToStreetResult=false;
}
$('#closeGridData').addEventListener('click',()=>closeGridDataModal(false));
$('#gridDataBack').addEventListener('click',()=>closeGridDataModal(true));
$('#gridDataModal').addEventListener('click',e=>{if(e.target.id==='gridDataModal')closeGridDataModal(false);});
$('#closeNestedGridRanking').addEventListener('click',()=>$('#nestedGridRankingModal').classList.remove('open'));
$('#nestedGridRankingModal').addEventListener('click',e=>{if(e.target.id==='nestedGridRankingModal')$('#nestedGridRankingModal').classList.remove('open');});
$('#helpModal').addEventListener('click', e=>{ if(e.target.id==='helpModal') $('#helpModal').classList.remove('open'); });

let rankingView = 'solo';
let dailyRankingKind='classic';
function shiftDateKey(dateKey, days){
  const [year,month,day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month-1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,'0')}-${String(date.getUTCDate()).padStart(2,'0')}`;
}
function shortFrenchDate(dateKey){
  const [year,month,day]=dateKey.split('-');
  return `${day}/${month}/${String(year).slice(-2)}`;
}
function globalDateLabel(dateKey, index){
  if(index===0) return `Aujourd’hui · ${shortFrenchDate(dateKey)}`;
  if(index===1) return `Hier · ${shortFrenchDate(dateKey)}`;
  const [year,month,day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year,month-1,day));
  const weekday = new Intl.DateTimeFormat('fr-FR',{weekday:'long',timeZone:'UTC'}).format(date);
  return `${weekday.charAt(0).toUpperCase()+weekday.slice(1)} · ${shortFrenchDate(dateKey)}`;
}
function selectGlobalRankingDate(dateKey){
  if(!dateKey || dateKey>parisDateKey()) return;
  const select=$('#rankingConfigSelect'),value=`GLOBAL:${dateKey}`;
  let option=[...select.options].find(item=>item.value===value);
  if(!option){
    option=document.createElement('option');
    option.value=value;
    const today=parisDateKey();
    option.textContent=globalDateLabel(dateKey,dateKey===today?0:dateKey===shiftDateKey(today,-1)?1:2);
    select.appendChild(option);
  }
  select.value=value;
  $('#rankingDatePicker').value=dateKey;
  $('#rankingDateNext').disabled=dateKey>=parisDateKey();
  renderRankingList();
}
function buildRankingConfigOptions(){
  const select = $('#rankingConfigSelect');
  if(rankingView==='global'){
    const todayKey = parisDateKey();
    select.innerHTML = Array.from({length:7},(_,index)=>{
      const dateKey = shiftDateKey(todayKey,-index);
      return `<option value="GLOBAL:${dateKey}">${globalDateLabel(dateKey,index)}</option>`;
    }).join('');
  } else {
    if(historyDisplayMode==='lost'){select.innerHTML='<option value="LOST_HISTORY:ALL">Gemme perdue</option>';return;}
    if(historyDisplayMode==='space'){select.innerHTML='<option value="SPACE_HISTORY:ALL">Orapa Space</option>';return;}
    if(historyDisplayMode==='earthSky'){select.innerHTML='<option value="EARTH_SKY_HISTORY:ALL">Terre et Ciel</option>';return;}
    if(historyDisplayMode==='street'){select.innerHTML='<option value="STREET_HISTORY:ALL">Orapa Street</option>';return;}
    select.innerHTML='<option value="GLOBAL_SOLO:ALL">Orapa Mine</option>';
  }
}
function renderGlobalHistoryOptionFilters(){
  const host=$('#rankingOptionFilters');
  const variant=historyDisplayMode==='earthSky'?'earthSky':historyDisplayMode;
  const visible=rankingView==='solo'&&['classic','space','earthSky'].includes(variant);
  host.style.display=visible?'':'none';
  if(!visible){host.innerHTML='';return;}
  host.innerHTML=historyOptionFilterHtml('globalHistoryOptionFilterBar',variant);
  bindHistoryOptionFilters('globalHistoryOptionFilterBar',globalHistoryOptionFilters[variant],renderRankingList);
}
function setRankingView(view){
  rankingView = view;
  $('#rankingTabSolo').classList.toggle('active', view==='solo');
  $('#rankingTabDaily').classList.toggle('active', view==='grids');
  $('#rankingTabGlobal').classList.toggle('active', view==='global');
  $('#rankingTabAchievements').classList.toggle('active', view==='achievements');
  $('#rankingSoloIntro').style.display = view==='solo' ? '' : 'none';
  $('#rankingDailyIntro').style.display = view==='grids' ? '' : 'none';
  $('#rankingGlobalIntro').style.display = view==='global' ? '' : 'none';
  $('#rankingAchievementsIntro').style.display = view==='achievements' ? '' : 'none';
  $('#rankingDateControls').style.display=(view==='grids'||view==='achievements')?'none':'grid';
  $('#rankingConfigSelect').style.display=view==='solo'?'none':'';
  $('#rankingList').style.maxHeight=view==='grids'?'480px':'320px';
  $('#btnRefreshGlobal').style.display = (view==='global'||view==='grids') ? '' : 'none';
  $('#btnRefreshGlobal').textContent=view==='grids'?'↻ Actualiser les grilles':'↻ Actualiser';
  $('#btnStatsGlobal').style.display = (view==='global'||view==='solo') ? '' : 'none';
  $('#btnStatsGlobal').textContent=view==='solo'?(historyDisplayMode==='lost'?'📊 Statistiques Gemme perdue':historyDisplayMode==='space'?'📊 Statistiques Orapa Space':historyDisplayMode==='earthSky'?'📊 Statistiques Terre et Ciel':historyDisplayMode==='street'?'📊 Statistiques Orapa Street':'📊 Statistiques Orapa Mine'):'📊 Statistiques';
  const picker=$('#rankingDatePicker');
  $('#rankingDatePickerWrap').style.display=view==='global'?'flex':'none';
  $('#rankingDatePrevious').style.display=view==='global'?'flex':'none';
  $('#rankingDateNext').style.display=view==='global'?'flex':'none';
  picker.max=parisDateKey();
  if(view!=='grids'&&view!=='achievements') buildRankingConfigOptions();
  if(view==='solo') $('#rankingConfigSelect').value = 'GLOBAL_SOLO:ALL';
  if(view==='solo'&&historyDisplayMode==='lost')$('#rankingConfigSelect').value='LOST_HISTORY:ALL';
  if(view==='solo'&&historyDisplayMode==='space')$('#rankingConfigSelect').value='SPACE_HISTORY:ALL';
  if(view==='solo'&&historyDisplayMode==='earthSky')$('#rankingConfigSelect').value='EARTH_SKY_HISTORY:ALL';
  if(view==='solo'&&historyDisplayMode==='street')$('#rankingConfigSelect').value='STREET_HISTORY:ALL';
  if(view==='global'){
    picker.value=($('#rankingConfigSelect').value||'').replace('GLOBAL:','')||parisDateKey();
    $('#rankingDateNext').disabled=picker.value>=parisDateKey();
  }
  renderGlobalHistoryOptionFilters();
  renderRankingList();
}
let expandedScores = new Set();
let gridDisplayMode='classic',historyDisplayMode='classic';
const globalHistoryOptionFilters={classic:newHistoryOptionFilters('classic'),space:newHistoryOptionFilters('space'),earthSky:newHistoryOptionFilters('earthSky')};
let gridCatalogState={popular:null,searched:null,searchError:'',accountId:null};
async function fetchGridCatalog(sort,limit,offset=0){
  if(gridDisplayMode==='street'){
    const rows=await supabaseRpc('orapa_street_grid_catalog',{p_sort:sort,p_limit:limit,p_offset:offset,p_session_token:currentPlayerAccount?.session_token||''});
    return Array.isArray(rows)?rows:[];
  }
  if(gridDisplayMode==='earthSky'){
    const rows=await supabaseRpc('orapa_earth_sky_grid_catalog',{p_sort:sort,p_limit:limit,p_offset:offset,p_session_token:currentPlayerAccount?.session_token||''});
    return Array.isArray(rows)?rows:[];
  }
  if(gridDisplayMode==='space'){
    const rows=await supabaseRpc('orapa_space_grid_catalog',{p_sort:sort,p_limit:limit,p_offset:offset,p_session_token:currentPlayerAccount?.session_token||''});
    return Array.isArray(rows)?rows:[];
  }
  if(gridDisplayMode==='lost'){
    const rows=await supabaseRpc('orapa_lost_grid_catalog',{p_sort:sort,p_limit:limit,p_offset:offset,p_session_token:currentPlayerAccount?.session_token||''});
    return Array.isArray(rows)?rows:[];
  }
  const rows=currentPlayerAccount?.session_token
    ? await supabaseRpc('orapa_get_grid_catalog_for_account',{p_sort:sort,p_limit:limit,p_offset:offset,p_session_token:currentPlayerAccount.session_token})
    : await supabaseRpc('orapa_get_grid_catalog',{p_sort:sort,p_limit:limit,p_offset:offset});
  return Array.isArray(rows)?rows:[];
}
function gridCatalogCard(row,section,index){
  const id=String(row.grid_id||''),displayedId=publicGridId(id),decoded=decodeGridId(id);
  const gems=decoded?.variant==='lost'?'💎 Gemme perdue':decoded?.variant==='space'?`🪐 Orapa Space · ${spaceFlagsEmojiLine(decoded)}`:decoded?.variant==='earthSky'?earthSkyFlagsEmojiLine(decoded):decoded?.variant==='street'?`🏠 ${streetShareLabel(decoded)}`:(decoded?gemFlagsEmojiLine(decoded.includeGray,decoded.includeOnyx,decoded.includeSapphire):'');
  const count=Number(row.participation_count)||0,wins=Number(row.success_count)||0,rate=count?Math.round(wins/count*100):0;
  const key=`gridcatalog:${section}:${id}`,expanded=expandedScores.has(key);
  const lastDate=row.last_played_at?new Date(row.last_played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}):'—';
  const label=section==='popular'?rankingMedal(index):'';
  const statusKind=row.shared_by_me?'shared':row.solved_by_me===true?'win':row.solved_by_me===false?'fail':'';
  const playedResult=statusKind==='shared'?'<span class="grid-catalog-status-icon share" aria-label="Grille partagée par ce compte">📤</span>':statusKind==='win'?'<span class="grid-catalog-status-icon win" aria-label="Grille réussie">✓</span>':statusKind==='fail'?'<span class="grid-catalog-status-icon fail" aria-label="Grille échouée">✕</span>':'';
  const detail=expanded?`<div class="grid-catalog-detail"><div class="grid-catalog-id">ID : ${escapeHtml(displayedId)}</div><div>${wins} réussite${wins===1?'':'s'} · ${count-wins} échec${count-wins===1?'':'s'} · meilleur score : <b>${row.best_score==null?'—':row.best_score+' pts'}</b> · meilleur temps : <b>${row.best_time_ms==null?'—':formatDuration(Number(row.best_time_ms))}</b> · dernière partie : ${lastDate}</div></div><div class="controls grid-catalog-actions"><button class="grid-catalog-copy ghost" data-grid-id="${escapeHtml(id)}" data-public-grid-id="${escapeHtml(displayedId)}">📋 Copier l’ID</button><button class="grid-catalog-ranking primary" data-grid-id="${escapeHtml(id)}">🏆 Classement</button></div>`:'';
  return `<div class="ranking-row grid-catalog-row${['space','earthSky','street'].includes(decoded?.variant)?' grid-catalog-space':''}${expanded?' expanded':''}" data-grid-catalog-key="${escapeHtml(key)}"><div class="ranking-row-top"><span class="grid-catalog-label">${label}</span><span class="grid-catalog-gems ranking-gems">${gems}</span><span class="grid-catalog-solved ${statusKind}">${playedResult}</span><span class="grid-catalog-count">${count} 👥</span><span class="grid-catalog-rate">${count?rate+' %':'—'}</span></div>${detail}</div>`;
}
function bindGridCatalogActions(){
  const el=$('#rankingList');
  el.querySelectorAll('[data-grid-catalog-key]').forEach(row=>row.onclick=event=>{
    if(event.target.closest('button'))return;
    const key=row.dataset.gridCatalogKey;
    expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);
    renderGridCatalog();
  });
  el.querySelectorAll('.grid-catalog-copy').forEach(button=>button.onclick=event=>{event.stopPropagation();const id=button.dataset.publicGridId||publicGridId(button.dataset.gridId);navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));});
  el.querySelectorAll('.grid-catalog-ranking').forEach(button=>button.onclick=event=>{event.stopPropagation();openGridRanking(button.dataset.gridId);});
}
async function renderGridCatalog(force=false){
  const el=$('#rankingList'),savedScrollTop=el.scrollTop;
  const accountId=currentPlayerAccount?.id||null;
  if(gridCatalogState.accountId!==accountId){gridCatalogState={popular:null,searched:null,searchError:'',accountId};force=true;}
  if(force)gridCatalogState.popular=null;
  try{
    if(!gridCatalogState.popular){
      el.innerHTML='<div class="history-empty">Chargement des grilles les plus jouées…</div>';
      gridCatalogState.popular=await fetchGridCatalog('popular',10);
      if(rankingView!=='grids')return;
    }
    const searched=gridCatalogState.searchError?`<div class="grid-search-error">${escapeHtml(gridCatalogState.searchError)}</div>`:gridCatalogState.searched?`<section class="grid-catalog-section"><h3 class="grid-catalog-title">Résultat de la recherche</h3>${gridCatalogCard(gridCatalogState.searched,'search',0)}</section>`:'';
    const popular=gridCatalogState.popular.length?gridCatalogState.popular.map((row,index)=>gridCatalogCard(row,'popular',index)).join(''):'<div class="history-empty grid-catalog-empty">Aucune grille jouée.</div>';
    el.innerHTML=`${searched}<section class="grid-catalog-section"><h3 class="grid-catalog-title">Les 10 grilles les plus jouées</h3>${popular}</section>`;
    bindGridCatalogActions();
    el.scrollTop=savedScrollTop;
  }catch(error){el.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function searchGridCatalog(input){
  const decoded=await resolveGridReference(input);
  if(!decoded){gridCatalogState.searched=null;gridCatalogState.searchError='Identifiant de grille incorrect.';renderGridCatalog();return;}
  gridCatalogState.searchError='';
  $('#rankingList').innerHTML='<div class="history-empty">Recherche de la grille…</div>';
  const expectedVariant=gridDisplayMode==='lost'?'lost':gridDisplayMode==='space'?'space':gridDisplayMode==='earthSky'?'earthSky':gridDisplayMode==='street'?'street':'classic';
  if(decoded.variant!==expectedVariant){gridCatalogState.searched=null;gridCatalogState.searchError=`Cet identifiant correspond à une grille ${decoded.variant==='lost'?'Gemme perdue':decoded.variant==='space'?'Orapa Space':decoded.variant==='earthSky'?'Terre et Ciel':decoded.variant==='street'?'Orapa Street':'Orapa Mine'}.`;renderGridCatalog();return;}
  try{
    if(gridDisplayMode==='street'){
      const rows=await supabaseRpc('orapa_street_grid_overview',{p_grid_id:decoded.id,p_session_token:currentPlayerAccount?.session_token||''});
      gridCatalogState.searched=Array.isArray(rows)&&rows[0]?rows[0]:{grid_id:decoded.id,participation_count:0,success_count:0};renderGridCatalog();return;
    }
    if(gridDisplayMode==='earthSky'){
      const rows=await supabaseRpc('orapa_earth_sky_grid_overview',{p_grid_id:decoded.id,p_session_token:currentPlayerAccount?.session_token||''});
      gridCatalogState.searched=Array.isArray(rows)&&rows[0]?rows[0]:{grid_id:decoded.id,participation_count:0,success_count:0};renderGridCatalog();return;
    }
    if(gridDisplayMode==='space'){
      const rows=await supabaseRpc('orapa_space_grid_overview',{p_grid_id:decoded.id,p_session_token:currentPlayerAccount?.session_token||''});
      gridCatalogState.searched=Array.isArray(rows)&&rows[0]?rows[0]:{grid_id:decoded.id,participation_count:0,success_count:0};renderGridCatalog();return;
    }
    if(gridDisplayMode==='lost'){
      const rows=await supabaseRpc('orapa_lost_grid_overview',{p_grid_id:decoded.id,p_session_token:currentPlayerAccount?.session_token||''});
      gridCatalogState.searched=Array.isArray(rows)&&rows[0]?rows[0]:{grid_id:decoded.id,participation_count:0,success_count:0};renderGridCatalog();return;
    }
    const rows=currentPlayerAccount?.session_token
      ? await supabaseRpc('orapa_get_grid_overview_for_account',{p_grid_id:decoded.id,p_session_token:currentPlayerAccount.session_token})
      : await supabaseRpc('orapa_get_grid_overview',{p_grid_id:decoded.id});
    gridCatalogState.searched=Array.isArray(rows)&&rows[0]?rows[0]:{grid_id:decoded.id,participation_count:0,success_count:0,best_score:null,best_time_ms:null,last_played_at:null};
    renderGridCatalog();
  }catch(error){gridCatalogState.searched=null;gridCatalogState.searchError='Recherche impossible : '+error.message;renderGridCatalog();}
}
function rankingMedal(i){ return ['🥇','🥈','🥉'][i] || `#${i+1}`; }
function globalEntryToLocal(e,kind=dailyRankingKind){
  return {
    id:e.id, accountId:e.player_id, name:e.player_name, success:e.success, cost:e.cost,
    rayCount:e.ray_count, coordCount:e.coord_count, timeMs:e.time_ms,
    date:new Date(e.created_at).getTime(), dailyDate:e.daily_date, dailyKind:kind, isDaily:true
  };
}
async function fetchGlobalDailyStreetScores(dateKey,force=false){
  if(!force&&globalStreetRankingCache.has(dateKey))return globalStreetRankingCache.get(dateKey);
  if(!force&&globalStreetRankingRequests.has(dateKey))return globalStreetRankingRequests.get(dateKey);
  const revision=Symbol();globalStreetRankingRevisions.set(dateKey,revision);
  const request=(async()=>{
    const rows=[];
    for(let offset=0;;offset+=1000){
      const query=new URLSearchParams({select:'id,daily_date,player_id,player_name,success,cost,ray_count,coord_count,time_ms,created_at,abandoned',daily_date:`eq.${dateKey}`,order:'success.desc,cost.asc,time_ms.asc,created_at.asc,id.asc'});
      const response=await fetch(`${SUPABASE_URL}/rest/v1/daily_street_scores?${query}`,{headers:supabaseHeaders({Range:`${offset}-${offset+999}`})});
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      const page=await response.json();rows.push(...page);if(page.length<1000)break;
    }
    if(globalStreetRankingRevisions.get(dateKey)===revision)globalStreetRankingCache.set(dateKey,rows);
    return rows;
  })();
  globalStreetRankingRequests.set(dateKey,request);
  try{return await request;}finally{if(globalStreetRankingRequests.get(dateKey)===request)globalStreetRankingRequests.delete(dateKey);}
}
async function renderGlobalRanking(dateKey, force=false){
  const el = $('#rankingList');
  const token = `${dateKey}:${crypto.randomUUID()}`;
  el.dataset.renderToken = token;
  globalRankingLoading = true;
  const kind=dailyRankingKind;
  if(kind!=='street'||force||!globalStreetRankingCache.has(dateKey)||!streetDailyPieceTypesCache.has(dateKey))el.innerHTML = '<div class="history-empty">🌍 Chargement du classement global…</div>';
  try{
    const [rows]=await Promise.all([
      kind==='street'?fetchGlobalDailyStreetScores(dateKey,force):kind==='remix'?fetchGlobalDailyRemixScores(dateKey,force):fetchGlobalDailyScores(dateKey,force),
      kind==='street'?loadStreetDailyPieceTypes([dateKey]):Promise.resolve()
    ]);
    if(el.dataset.renderToken!==token || rankingView!=='global'||dailyRankingKind!==kind)return;
    const myAccountId = currentPlayerAccount?.id;
    const layout = dailyRankingKind==='street'?null:dailyRankingKind==='remix'?generateDailyLabLayout(dailyRemixReference(dateKey)):generateDailyLayout(dateKey);
    const gems = dailyRankingKind==='street'?streetDailyPiecesHtml(dateKey,17):dailyRankingKind==='remix'?remixPieceTypesHtml(layout?.types||[],17):(layout ? gemFlagsEmojiLine(layout.flags.gray, layout.flags.onyx, layout.flags.sapphire) : '');
    if(rows.length===0){
      el.innerHTML = `${gems?`<div class="global-ranking-summary daily-ranking-summary ${dailyRankingKind==='classic'?'classic-summary':dailyRankingKind==='street'?'street-summary':'remix-summary'}"><span>${dailyRankingKind==='classic'?'Configuration du jour':'Pièces du jour'}</span><span class="summary-gems">${gems}</span></div>`:''}<div class="history-empty">Aucun score global enregistré pour ce défi.</div>`;
      return;
    }
    const wins = rows.filter(r=>r.success).length;
    el.innerHTML = `<div class="global-ranking-summary daily-ranking-summary ${dailyRankingKind==='classic'?'classic-summary':dailyRankingKind==='street'?'street-summary':'remix-summary'}"><span class="summary-stat" title="Participants"><b>${rows.length}</b> 👥</span><span class="summary-separator">·</span><span class="summary-stat"><b>${wins}</b> réussite${wins>1?'s':''}</span><span class="summary-gems">${gems}</span></div>` + rows.map((raw,i)=>{
      const e=globalEntryToLocal(raw,dailyRankingKind);
      const mine=!!myAccountId&&String(e.accountId)===String(myAccountId);
      const failTag=e.success ? '' : '<span class="ranking-fail">Échec</span>';
      return `<div class="ranking-row global-row one-line-ranking${mine?' ranking-mine':''}" data-global-idx="${i}"><div class="ranking-row-top"><span class="ranking-player-cell"><span class="ranking-rank${i===0?' top1':''}">${rankingMedal(i)}</span><span class="ranking-name">${escapeHtml(e.name||'Anonyme')}</span>${failTag}</span><span class="ranking-query-cell">${e.rayCount} 🔦 + ${e.coordCount} 📍</span><span class="ranking-points">${e.cost} pts</span><span class="ranking-time">${formatDuration(e.timeMs)}</span></div></div>`;
    }).join('');
    el.querySelectorAll('.global-row').forEach(row=>row.addEventListener('click',()=>{
      const entry=globalEntryToLocal(rows[Number(row.dataset.globalIdx)],dailyRankingKind);
      navigator.clipboard?.writeText(formatShareText(entry)).then(()=>showToast('Résumé copié !'));
    }));
  }catch(err){
    console.error('Chargement du classement global impossible :',err);
    if(el.dataset.renderToken===token) el.innerHTML='<div class="history-empty">⚠️ Impossible de joindre le classement global.<br><small>Vérifie la connexion puis utilise « Actualiser ».</small></div>';
  }finally{ globalRankingLoading=false; }
}
function average(values){
  return values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : 0;
}
function formatDecimal(value){
  return value.toLocaleString('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1});
}
function formatStatsDate(dateKey){
  const [year,month,day]=dateKey.split('-');
  return `${day}/${month}/${year}`;
}
let globalStatsMode = 'daily';
let globalStatsRows = [];

// L'identité d'un joueur est son compte. Le pseudo ne sert qu'à l'affichage : il
// peut changer au fil du temps et ne doit jamais fragmenter ses statistiques.
function statsPlayerKey(row){
  if(row && typeof row==='object'){
    const accountId=row.account_id??row.player_id;
    if(accountId!=null&&String(accountId).trim()) return `account:${String(accountId).trim()}`;
    return `legacy:${(row.player_name||'Anonyme').trim().toLocaleLowerCase('fr-FR')}`;
  }
  return `legacy:${String(row||'Anonyme').trim().toLocaleLowerCase('fr-FR')}`;
}
function statsDateOptions(selectedDate){
  const dates=Array.from({length:7},(_,index)=>shiftDateKey(parisDateKey(),-index));
  return dates.map((dateKey,index)=>`<option value="${dateKey}"${dateKey===selectedDate?' selected':''}>${globalDateLabel(dateKey,index)}</option>`).join('');
}
function statsSummaryCards(rows){
  const successes=rows.filter(row=>row.success);
  const failures=rows.filter(row=>!row.success);
  const rate=rows.length ? Math.round(successes.length/rows.length*100) : 0;
  return `<div class="stats-grid">
    <div class="stats-card"><b>${rows.length}</b><span>participation${rows.length>1?'s':''}</span></div>
    <div class="stats-card"><b>${successes.length}</b><span>réussite${successes.length>1?'s':''}</span></div>
    <div class="stats-card"><b>${failures.length}</b><span>échec${failures.length>1?'s':''}</span></div>
    <div class="stats-card"><b>${rows.length?rate+' %':'—'}</b><span>de réussite</span></div>
  </div>`;
}
function statsDetails(rows){
  const successes=rows.filter(row=>row.success);
  const bestScore=successes.length ? Math.min(...successes.map(row=>Number(row.cost)||0)) : null;
  const bestTime=successes.length ? Math.min(...successes.map(row=>Number(row.time_ms)||0)) : null;
  const averageScore=rows.length ? average(rows.map(row=>Number(row.cost)||0)) : null;
  const averageTime=rows.length ? average(rows.map(row=>Number(row.time_ms)||0)) : null;
  return `<div class="mode-stats-details">
    <div class="mode-stat-detail"><span>Meilleur score réussi</span><b>${bestScore==null?'—':bestScore+' pts'}</b></div>
    <div class="mode-stat-detail"><span>Temps record réussi</span><b>${bestTime==null?'—':formatDuration(bestTime)}</b></div>
    <div class="mode-stat-detail"><span>Score moyen</span><b>${averageScore==null?'—':formatDecimal(averageScore)+' pts'}</b></div>
    <div class="mode-stat-detail"><span>Temps moyen</span><b>${averageTime==null?'—':formatDuration(averageTime)}</b></div>
  </div>`;
}
function aggregatePlayers(rows){
  const map=new Map();
  rows.forEach(row=>{
    const key=statsPlayerKey(row);
    if(!map.has(key)) map.set(key,{key,name:(row.player_name||'Anonyme').trim()||'Anonyme',rows:[]});
    map.get(key).rows.push(row);
  });
  return [...map.values()].sort((a,b)=>b.rows.length-a.rows.length || b.rows.filter(r=>r.success).length-a.rows.filter(r=>r.success).length || a.name.localeCompare(b.name,'fr'));
}
function statsPlayerButtons(rows, daily=false){
  if(rows.length&&rows.every(row=>row.played!=null)){
    const players=rows.slice().sort((a,b)=>Number(b.played)-Number(a.played)||Number(b.wins)-Number(a.wins)||String(a.player_name).localeCompare(String(b.player_name),'fr'));
    return `<div class="stats-section-title"><h3>Statistiques par pseudo</h3><small>Clique sur un pseudo</small></div><div class="stats-player-list">${players.map(row=>{
      const rate=Number(row.played)?Math.round(Number(row.wins)*100/Number(row.played)):0;
      return `<button class="stats-player" data-player-key="${escapeHtml(statsPlayerKey(row))}"><span>${escapeHtml((row.player_name||'Anonyme').trim()||'Anonyme')}</span><b>${row.played} partie${Number(row.played)>1?'s':''}</b><em>${rate} % de réussite</em></button>`;
    }).join('')}</div>`;
  }
  const players=aggregatePlayers(rows);
  if(!players.length) return '';
  return `<div class="stats-section-title"><h3>${daily?'Joueurs du défi':'Statistiques par pseudo'}</h3><small>Clique sur un pseudo</small></div><div class="stats-player-list">${players.map(player=>{
    const wins=player.rows.filter(r=>r.success).length;
    const rate=Math.round(wins/player.rows.length*100);
    return `<button class="stats-player" data-player-key="${escapeHtml(player.key)}"><span>${escapeHtml(player.name)}</span><b>${player.rows.length} partie${player.rows.length>1?'s':''}</b><em>${rate} % de réussite</em></button>`;
  }).join('')}</div>`;
}
function bindStatsPlayerButtons(){
  $('#globalStatsContent').querySelectorAll('[data-player-key]').forEach(button=>button.addEventListener('click',()=>renderPlayerStats(button.dataset.playerKey)));
}
function renderPlayerStats(playerKey){
  const content=$('#playerStatsContent');
  const playerRows=globalStatsRows.filter(row=>statsPlayerKey(row)===playerKey);
  if(!playerRows.length) return;
  if(playerRows[0].played!=null){
    const row=playerRows[0],name=(row.player_name||'Anonyme').trim()||'Anonyme';
    const played=Number(row.played)||0,wins=Number(row.wins)||0,losses=played-wins,rate=played?Math.round(wins*100/played):0;
    const date=value=>value?new Date(value).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}):'—';
    content.innerHTML=`<div class="mode-stats-heading"><h3>${escapeHtml(name)}</h3><p class="stats-subtitle">Parties associées à ce compte.</p></div><div class="stats-grid"><div class="stats-card"><b>${played}</b><span>participation${played>1?'s':''}</span></div><div class="stats-card"><b>${wins}</b><span>réussite${wins>1?'s':''}</span></div><div class="stats-card"><b>${losses}</b><span>échec${losses>1?'s':''}</span></div><div class="stats-card"><b>${played?rate+' %':'—'}</b><span>de réussite</span></div></div><div class="mode-stats-details"><div class="mode-stat-detail"><span>Grilles différentes</span><b>${row.grid_count||0}</b></div><div class="mode-stat-detail"><span>Première participation</span><b>${date(row.first_played_at)}</b></div><div class="mode-stat-detail"><span>Dernière participation</span><b>${date(row.last_played_at)}</b></div><div class="mode-stat-detail"><span>Meilleur score réussi</span><b>${row.best_score==null?'—':row.best_score+' pts'}</b></div><div class="mode-stat-detail"><span>Temps record réussi</span><b>${row.best_time_ms==null?'—':formatDuration(Number(row.best_time_ms))}</b></div><div class="mode-stat-detail"><span>Score moyen</span><b>${row.average_score==null?'—':formatDecimal(Number(row.average_score))+' pts'}</b></div><div class="mode-stat-detail"><span>Temps moyen</span><b>${row.average_time_ms==null?'—':formatDuration(Number(row.average_time_ms))}</b></div></div>`;
    $('#playerStatsModal').classList.add('open');
    return;
  }
  const name=(playerRows[0].player_name||'Anonyme').trim()||'Anonyme';
  const dates=playerRows.map(row=>row.daily_date||row.played_date).filter(Boolean).sort();
  const distinctItems=new Set(playerRows.map(row=>row.daily_date||row.grid_id).filter(Boolean)).size;
  const isDaily=playerRows.some(row=>row.daily_date);
  content.innerHTML=`<div class="mode-stats-heading"><h3>${escapeHtml(name)}</h3><p class="stats-subtitle">${isDaily?'Défis du jour':'Parties'} associés à ce pseudo.</p></div>${statsSummaryCards(playerRows)}<div class="mode-stats-details"><div class="mode-stat-detail"><span>${isDaily?'Défis':'Grilles'} différents</span><b>${distinctItems}</b></div><div class="mode-stat-detail"><span>Première participation</span><b>${dates.length?formatStatsDate(dates[0]):'—'}</b></div><div class="mode-stat-detail"><span>Dernière participation</span><b>${dates.length?formatStatsDate(dates[dates.length-1]):'—'}</b></div></div>${statsDetails(playerRows)}`;
  $('#playerStatsModal').classList.add('open');
}
async function renderGlobalStatsView(force=false){
  const modal=$('#globalStatsModal');
  const content=$('#globalStatsContent');
  const dateSelect=$('#globalStatsDateSelect');
  $('#statsModeDaily').classList.toggle('active',globalStatsMode==='daily');
  $('#statsModeAll').classList.toggle('active',globalStatsMode==='all');
  dateSelect.style.display=globalStatsMode==='daily'?'':'none';
  content.innerHTML='<div class="history-empty">📊 Calcul des statistiques…</div>';
  try{
    if(globalStatsMode==='daily'){
      const dateKey=dateSelect.value || parisDateKey();
      const rows=dailyRankingKind==='street'?await fetchGlobalDailyStreetScores(dateKey,force):dailyRankingKind==='remix'?await fetchGlobalDailyRemixScores(dateKey,force):await fetchGlobalDailyScores(dateKey,force);
      if(!modal.classList.contains('open')) return;
      globalStatsRows=rows;
      content.innerHTML=`<div class="stats-daily-heading"><h3>Défi du jour ${dailyRankingKind==='street'?'Street':dailyRankingKind==='remix'?'remix':'classique'} du ${formatStatsDate(dateKey)}</h3><div class="stats-daily-nav"><button id="globalStatsDatePrevious" class="ranking-date-step" type="button" aria-label="Jour précédent">&lt;</button><button id="globalStatsDateNext" class="ranking-date-step" type="button" aria-label="Jour suivant"${dateKey>=parisDateKey()?' disabled':''}>&gt;</button><label class="ranking-date-picker-wrap stats-date-picker-wrap" aria-label="Choisir une autre date"><span aria-hidden="true">&#128197;</span><input id="globalStatsDatePicker" class="ranking-date-picker" type="date" value="${dateKey}" max="${parisDateKey()}"></label></div></div>${rows.length ? statsSummaryCards(rows)+statsDetails(rows)+statsPlayerButtons(rows,true) : '<div class="history-empty">Aucune participation pour cette date.</div>'}`;
      const changeStatsDate=nextDate=>{if(nextDate>parisDateKey())return;if(![...dateSelect.options].some(option=>option.value===nextDate))dateSelect.add(new Option(formatStatsDate(nextDate),nextDate));dateSelect.value=nextDate;renderGlobalStatsView();};
      $('#globalStatsDatePrevious').onclick=()=>changeStatsDate(shiftDateKey(dateKey,-1));
      $('#globalStatsDateNext').onclick=()=>changeStatsDate(shiftDateKey(dateKey,1));
      $('#globalStatsDatePicker')?.addEventListener('change',event=>{
        const picked=event.target.value;
        if(!picked)return;
        if(![...dateSelect.options].some(option=>option.value===picked))dateSelect.add(new Option(formatStatsDate(picked),picked));
        dateSelect.value=picked;
        renderGlobalStatsView();
      });
    }else{
      const rows=await fetchAllGlobalScores(force,dailyRankingKind);
      if(!modal.classList.contains('open')) return;
      globalStatsRows=rows;
      const uniquePlayers=aggregatePlayers(rows).length;
      const uniqueDays=new Set(rows.map(row=>row.daily_date)).size;
      const participantsByDay=new Map();
      rows.forEach(row=>participantsByDay.set(row.daily_date,(participantsByDay.get(row.daily_date)||0)+1));
      const maxDailyParticipants=participantsByDay.size?Math.max(...participantsByDay.values()):0;
      const extra=`<div class="mode-stats-details"><div class="mode-stat-detail"><span>Pseudos différents</span><b>${uniquePlayers}</b></div><div class="mode-stat-detail"><span>Défis enregistrés</span><b>${uniqueDays}</b></div><div class="mode-stat-detail"><span>Record de participation à un défi</span><b>${maxDailyParticipants} joueur${maxDailyParticipants>1?'s':''}</b></div></div>`;
      content.innerHTML=`<h3>Depuis le début</h3><p class="stats-subtitle">Toutes les participations enregistrées.</p>${rows.length ? statsSummaryCards(rows)+extra+statsDetails(rows)+statsPlayerButtons(rows,false) : '<div class="history-empty">Aucune participation enregistrée.</div>'}`;
    }
    bindStatsPlayerButtons();
  }catch(err){
    console.error('Chargement des statistiques globales impossible :',err);
    content.innerHTML='<div class="history-empty">⚠️ Impossible de charger les statistiques.<br><small>Vérifie la connexion puis réessaie.</small></div>';
  }
}
async function openGlobalStats(){
  setGridStatsNavigation(null);
  const selected=$('#rankingConfigSelect').value||'';
  const selectedDate=selected.startsWith('GLOBAL:') ? selected.slice(7) : parisDateKey();
  globalStatsMode='all';
  $('#globalStatsToolbar').style.display='flex';
  $('#globalStatsDateSelect').innerHTML=statsDateOptions(selectedDate);
  $('#globalStatsDateSelect').value=selectedDate;
  $('#globalStatsModal').classList.add('open');
  await renderGlobalStatsView();
}
const GRID_STATS_MODE_ORDER=['classic','space','street','lost','earthSky'];
let globalStatsGridMode=null;
function setGridStatsNavigation(mode){
  globalStatsGridMode=mode;
  $('#statsModeNavigation').hidden=!mode;
}
function cycleGridStats(direction){
  const current=Math.max(0,GRID_STATS_MODE_ORDER.indexOf(globalStatsGridMode));
  const next=GRID_STATS_MODE_ORDER[(current+direction+GRID_STATS_MODE_ORDER.length)%GRID_STATS_MODE_ORDER.length];
  ({classic:openClassicGridGlobalStats,space:openSpaceGlobalStats,street:openStreetGlobalStats,lost:openLostGlobalStats,earthSky:openEarthSkyGlobalStats}[next])();
}
async function openLostGlobalStats(){
  setGridStatsNavigation('lost');
  $('#globalStatsModal').classList.add('open');$('#globalStatsToolbar').style.display='none';$('#globalStatsContent').innerHTML='<div class="history-empty">Calcul des statistiques Gemme perdue…</div>';
  try{const [stats,rows]=await Promise.all([supabaseRpc('orapa_lost_global_stats'),supabaseRpc('orapa_lost_stats_rows')]);globalStatsRows=Array.isArray(rows)?rows:[];$('#globalStatsContent').innerHTML=renderGridModeGlobalStats('💎 Gemme perdue',stats,true)+statsPlayerButtons(globalStatsRows,false);bindStatsPlayerButtons();}catch(error){$('#globalStatsContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
function renderGridModeGlobalStats(title,stats,lost=false){
  const detail=(label,value)=>`<div class="mode-stat-detail"><span>${label}</span><b>${value}</b></div>`;
  return `<div class="mode-stats-heading"><h3>${title}</h3><p class="stats-subtitle">Toutes les parties enregistrées dans ce mode.</p></div><div class="stats-grid mode-stats-summary"><div class="stats-card"><b>${stats.played||0}</b><span>participations</span></div><div class="stats-card"><b>${stats.wins||0}</b><span>réussites</span></div><div class="stats-card"><b>${stats.losses||0}</b><span>échecs</span></div><div class="stats-card"><b>${stats.success_rate||0} %</b><span>de réussite</span></div></div><div class="mode-stats-details">${detail('Pseudos différents',stats.players||0)}${detail('Grilles jouées',stats.grids||0)}${detail('Grilles partagées',stats.shared_grids||0)}${lost?detail('Reconstitutions complètes',stats.full_placements||0):''}${detail('Meilleur score réussi',stats.best_score==null?'—':stats.best_score+' pts')}${detail('Temps record réussi',stats.best_time_ms==null?'—':formatDuration(stats.best_time_ms))}${detail('Score moyen',stats.average_score==null?'—':formatDecimal(Number(stats.average_score))+' pts')}${detail('Temps moyen',stats.average_time_ms==null?'—':formatDuration(Number(stats.average_time_ms)))}</div>`;
}
async function openClassicGridGlobalStats(){
  setGridStatsNavigation('classic');
  $('#globalStatsModal').classList.add('open');$('#globalStatsToolbar').style.display='none';$('#globalStatsContent').innerHTML='<div class="history-empty">Calcul des statistiques des grilles classiques…</div>';
  try{const [stats,rows]=await Promise.all([supabaseRpc('orapa_grid_global_stats'),supabaseRpc('orapa_grid_player_stats')]);globalStatsRows=Array.isArray(rows)?rows:[];$('#globalStatsContent').innerHTML=renderGridModeGlobalStats('🧩 Grilles classiques',stats,false)+statsPlayerButtons(globalStatsRows,false);bindStatsPlayerButtons();}catch(error){$('#globalStatsContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openSpaceGlobalStats(){
  setGridStatsNavigation('space');
  $('#globalStatsModal').classList.add('open');$('#globalStatsToolbar').style.display='none';$('#globalStatsContent').innerHTML='<div class="history-empty">Calcul des statistiques Orapa Space…</div>';
  try{const [stats,rows]=await Promise.all([supabaseRpc('orapa_space_global_stats'),supabaseRpc('orapa_space_stats_rows')]);globalStatsRows=Array.isArray(rows)?rows:[];$('#globalStatsContent').innerHTML=renderGridModeGlobalStats('🪐 Orapa Space',stats,false)+statsPlayerButtons(globalStatsRows,false);bindStatsPlayerButtons();}catch(error){$('#globalStatsContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openEarthSkyGlobalStats(){
  setGridStatsNavigation('earthSky');
  $('#globalStatsModal').classList.add('open');$('#globalStatsToolbar').style.display='none';$('#globalStatsContent').innerHTML='<div class="history-empty">Calcul des statistiques Terre et Ciel…</div>';
  try{const [stats,rows]=await Promise.all([supabaseRpc('orapa_earth_sky_global_stats'),supabaseRpc('orapa_earth_sky_stats_rows')]);globalStatsRows=Array.isArray(rows)?rows:[];$('#globalStatsContent').innerHTML=renderGridModeGlobalStats('🌍☁️ Terre et Ciel',stats,false)+statsPlayerButtons(globalStatsRows,false);bindStatsPlayerButtons();}catch(error){$('#globalStatsContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function openStreetGlobalStats(version=2){
  setGridStatsNavigation('street');
  $('#globalStatsModal').classList.add('open');$('#globalStatsToolbar').style.display='none';$('#globalStatsContent').innerHTML='<div class="history-empty">Calcul des statistiques Orapa Street…</div>';
  try{
    const [stats,rows]=await Promise.all([supabaseRpc('orapa_street_global_stats',{p_version:version}),supabaseRpc('orapa_street_stats_rows',{p_version:version})]);
    globalStatsRows=Array.isArray(rows)?rows:[];
    $('#globalStatsContent').innerHTML=`<div class="achievement-subtabs"><button class="ghost${version===1?' active':''}" id="streetStatsV1">Street v1</button><button class="ghost${version===2?' active':''}" id="streetStatsV2">Street v2</button></div>`+renderGridModeGlobalStats(`🏠 Orapa Street v${version}`,stats,false)+statsPlayerButtons(globalStatsRows,false);
    $('#streetStatsV1').onclick=()=>openStreetGlobalStats(1);$('#streetStatsV2').onclick=()=>openStreetGlobalStats(2);bindStatsPlayerButtons();
  }catch(error){$('#globalStatsContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}

const GLOBAL_SOLO_PAGE_SIZE=10;
let globalSoloRenderRevision=0;
let globalFilteredHistoryPagers={classic:null,space:null,earthSky:null,street:null};
let globalFilteredHistoryRenderRevision={classic:0,space:0,earthSky:0,street:0};
function invalidateGlobalSoloScores(){
  globalSoloRenderRevision=0;
  globalFilteredHistoryPagers={classic:null,space:null,earthSky:null,street:null};
  globalFilteredHistoryRenderRevision={classic:0,space:0,earthSky:0,street:0};
}
async function renderGlobalSoloScores(optionFilters=globalHistoryOptionFilters.classic,addPage=false){
  const el=$('#rankingList');
  const revision=++globalSoloRenderRevision;
  const savedScrollTop=el.scrollTop;
  if(!globalFilteredHistoryPagers.classic){
    el.innerHTML='<div class="history-empty">Chargement des grilles aléatoires…</div>';
    globalFilteredHistoryPagers.classic=createFilteredHistoryPager((filters,offset,limit)=>supabaseRpc('orapa_grid_global_history_filtered',{p_session_token:currentPlayerAccount?.session_token||'',p_limit:limit,p_offset:offset,...historyFilterRpcArgs(filters)}));
  }
  try{
    const pageResult=await globalFilteredHistoryPagers.classic.result(optionFilters,addPage);
    if(revision!==globalSoloRenderRevision||rankingView!=='solo'||historyDisplayMode!=='classic')return;
    const rows=pageResult.rows;
    const rowsHtml=rows.map((row,i)=>{
      const decoded=decodeGridId(row.grid_id);
      const gems=decoded?gemFlagsEmojiLine(decoded.includeGray,decoded.includeOnyx,decoded.includeSapphire):'';
      const expanded=expandedScores.has(`solo:${row.id}`);
      return `<div class="ranking-row solo-global-row${expanded?' expanded':''}" data-solo-row="${i}"><div class="ranking-row-top"><span class="solo-ranking-player"><span class="ranking-rank solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><span class="ranking-name${row.is_mine?' mine':''}">${escapeHtml(row.player_name||'Anonyme')}${row.played_by_creator?' *':''}</span></span><span class="solo-ranking-config ranking-gems">${gems}</span><span class="solo-ranking-score"><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${new Date(row.created_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'})}</span></span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${row.ray_count} 🔦 + ${row.coord_count} 📍 · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions"><button class="solo-copy-summary ghost" data-solo-index="${i}">📋 Résumé</button><button class="solo-copy-id ghost" data-solo-index="${i}">📋 ID</button><button class="solo-grid-ranking primary" data-solo-index="${i}">🏆 Grille</button></div>`:''}</div>`;
    }).join('');
    const emptyFiltered=!rows.length?'<div class="history-empty">Aucun résultat pour cette configuration.</div>':'';
    const creatorNote=rows.some(row=>row.played_by_creator)?'<p class="stats-note">* Créateur de la grille, résultat enregistré après la période de protection.</p>':'';
    const moreButton=pageResult.hasMore?'<button id="soloLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'';
    el.innerHTML=rowsHtml+emptyFiltered+creatorNote+moreButton;
    el.querySelectorAll('.solo-global-row').forEach(rowEl=>rowEl.onclick=ev=>{
      if(ev.target.closest('button')) return;
      const row=rows[Number(rowEl.dataset.soloRow)],key=`solo:${row.id}`;
      if(expandedScores.has(key)) expandedScores.delete(key); else expandedScores.add(key);
      renderGlobalSoloScores(optionFilters);
    });
    el.querySelectorAll('.solo-grid-ranking').forEach(btn=>btn.onclick=()=>openGridRanking(rows[Number(btn.dataset.soloIndex)].grid_id));
    el.querySelectorAll('.solo-copy-summary').forEach(btn=>btn.onclick=()=>{const row=rows[Number(btn.dataset.soloIndex)];navigator.clipboard?.writeText(formatShareText({name:row.player_name,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,gridId:row.grid_id,date:new Date(row.created_at).getTime(),success:row.success})).then(()=>showToast('Résumé copié !'));});
    el.querySelectorAll('.solo-copy-id').forEach(btn=>btn.onclick=()=>{const id=publicGridId(rows[Number(btn.dataset.soloIndex)].grid_id);navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));});
    const loadMore=$('#soloLoadMore');
    if(loadMore) loadMore.onclick=async()=>{
      loadMore.disabled=true;
      loadMore.textContent='Chargement…';
      try{await renderGlobalSoloScores(optionFilters,true);}
      catch(e){ showErrorToast(`Chargement impossible : ${e.message}`); loadMore.disabled=false; loadMore.textContent='Afficher les résultats suivants'; }
    };
    el.scrollTop=savedScrollTop;
  }catch(e){ el.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`; }
}

async function renderAchievementRanking(){
  const el=$('#rankingList');el.innerHTML='<div class="history-empty">Chargement du classement…</div>';
  try{const rows=await supabaseRpc('orapa_achievement_leaderboard',{p_session_token:currentPlayerAccount.session_token});el.innerHTML=rows?.length?rows.map(row=>`<div class="achievement-ranking-row${row.is_mine?' mine':''}" data-achievement-account="${row.account_id}"><span>${rankingMedal(Number(row.rank)-1)}</span><strong>${escapeHtml(row.player_name)}</strong><b>${row.points} pts</b><small>${row.achievement_count} succès</small></div>`).join(''):'<div class="history-empty">Aucun succès débloqué.</div>';el.querySelectorAll('[data-achievement-account]').forEach(row=>row.onclick=()=>openPlayerAchievements(row.dataset.achievementAccount,row.querySelector('strong').textContent));}catch(e){el.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`;}
}
async function openPlayerAchievements(accountId,name){
  achievementExpanded.clear();$('#achievementDetailTitle').textContent=`🏆 Succès de ${name}`;$('#achievementDetailToolbar').innerHTML='';$('#achievementDetailContent').innerHTML='<div class="history-empty">Chargement…</div>';$('#achievementDetailModal').classList.add('open');
  try{
    const [catalog,unlockedRows]=await Promise.all([
      getAchievementCatalog(true),
      supabaseRpc('orapa_player_achievements',{p_session_token:currentPlayerAccount.session_token,p_account_id:accountId})
    ]);
    const unlockedByKey=new Map((unlockedRows||[]).map(row=>[row.achievement_key,row]));
    const combined=[...(catalog||[])];
    (unlockedRows||[]).forEach(row=>{if(!combined.some(item=>item.achievement_key===row.achievement_key))combined.push(row);});
    const normalized=combined.map((row,index)=>{const unlocked=unlockedByKey.get(row.achievement_key);return {...row,unlocked:!!unlocked,unlocked_at:unlocked?.unlocked_at||null,display_order:Number(row.display_order||index+1),unlock_count:Number(unlocked?.unlock_count??row.unlock_count??0),has_progress:false,progress_value:null,progress_target:null,progress_data:null};});
    if(!normalized.length){$('#achievementDetailContent').innerHTML='<div class="history-empty">Aucun succès visible.</div>';return;}
    renderAchievementsInto($('#achievementDetailContent'),normalized,false,$('#achievementDetailToolbar'));
  }catch(e){$('#achievementDetailContent').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`;}
}
async function renderAchievementsRankingView(){
  $('#btnRefreshGlobal').style.display='none';$('#btnStatsGlobal').style.display='none';const toolbarHost=$('#rankingAchievementToolbar');toolbarHost.style.display='none';toolbarHost.innerHTML='';
  if(!currentPlayerAccount){$('#rankingList').innerHTML='<div class="history-empty">Connecte-toi pour consulter les succès.</div>';return;}
  $('#achievementListTab').classList.toggle('active',achievementMode==='list');$('#achievementRankingTab').classList.toggle('active',achievementMode==='ranking');
  if(achievementMode==='ranking'){renderAchievementRanking();return;}
  toolbarHost.style.display='block';$('#rankingList').innerHTML='<div class="history-empty">Chargement des succès…</div>';await refreshAchievements('open_achievements');try{const rows=await getAchievementCatalog(true);renderAchievementsInto($('#rankingList'),rows,false,toolbarHost);}catch(e){$('#rankingList').innerHTML=`<div class="account-error" style="display:block">${escapeHtml(e.message)}</div>`;}
}
function renderRankingList(){
  if(rankingView==='achievements'){renderAchievementsRankingView();return;}
  if(rankingView==='grids'){
    renderGridCatalog();
    return;
  }
  const key = $('#rankingConfigSelect').value || '';
  if(key.startsWith('SPACE_HISTORY:')){renderSpaceHistoryRanking(globalHistoryOptionFilters.space);return;}
  if(key.startsWith('EARTH_SKY_HISTORY:')){renderEarthSkyHistoryRanking(globalHistoryOptionFilters.earthSky);return;}
  if(key.startsWith('LOST_HISTORY:')){renderLostHistoryRanking();return;}
  if(key.startsWith('STREET_HISTORY:')){renderStreetHistoryRanking();return;}
  if(key.startsWith('GLOBAL_SOLO:')){
    renderGlobalSoloScores(globalHistoryOptionFilters.classic);
    return;
  }
  if(key.startsWith('GLOBAL:')){
    renderGlobalRanking(key.slice(7));
    return;
  }
}
async function renderSpaceHistoryRanking(optionFilters=globalHistoryOptionFilters.space,addPage=false){
  const el=$('#rankingList');
  const revision=++globalFilteredHistoryRenderRevision.space;
  if(!globalFilteredHistoryPagers.space){
    el.innerHTML='<div class="history-empty">Chargement des parties Orapa Space…</div>';
    globalFilteredHistoryPagers.space=createFilteredHistoryPager((filters,offset,limit)=>supabaseRpc('orapa_space_global_history_filtered',{p_session_token:currentPlayerAccount?.session_token||'',p_limit:limit,p_offset:offset,...historyFilterRpcArgs(filters)}));
  }
  const pager=globalFilteredHistoryPagers.space;
  try{
    const pageResult=await pager.result(optionFilters,addPage);
    if(revision!==globalFilteredHistoryRenderRevision.space||rankingView!=='solo'||historyDisplayMode!=='space')return;
    const rows=pageResult.rows;
    el.innerHTML=(rows.length?rows.map((row,index)=>{const key=`global-space-history:${row.id}`,expanded=expandedScores.has(key),date=new Date(row.played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),decoded=decodeGridId(row.grid_id),moves=`${row.ray_count} 🔦 + ${row.coord_count} 📍`;return `<div class="ranking-row solo-global-row${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="solo-ranking-player"><span class="ranking-rank solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><span class="ranking-name${row.is_mine?' mine':''}">${escapeHtml(row.player_name||'Anonyme')}</span></span><span class="solo-ranking-config ranking-gems space-history-options">${spaceFlagsEmojiLine(decoded)}</span><span class="solo-ranking-score"><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${date}</span></span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${moves} · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions three"><button class="space-history-summary ghost" data-index="${index}">📋 Résumé</button><button class="space-history-id ghost" data-index="${index}">📋 ID</button><button class="space-history-ranking primary" data-index="${index}">🏆 Grille</button></div>`:''}</div>`;}).join(''):'<div class="history-empty">Aucune partie correspondant à cette configuration.</div>')+(pageResult.hasMore?'<button id="spaceHistoryLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
    el.querySelectorAll('.solo-global-row').forEach(element=>element.onclick=event=>{if(event.target.closest('button'))return;const row=rows[Number(element.dataset.index)],key=`global-space-history:${row.id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);renderSpaceHistoryRanking(optionFilters);});
    el.querySelectorAll('.space-history-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id));
    el.querySelectorAll('.space-history-summary').forEach(button=>button.onclick=()=>{const row=rows[Number(button.dataset.index)];navigator.clipboard?.writeText(formatShareText({gameVariant:'space',gridId:row.grid_id,name:row.player_name||'Anonyme',success:row.success,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,date:new Date(row.played_at).getTime()})).then(()=>showToast('Résumé copié !'));});
    el.querySelectorAll('.space-history-id').forEach(button=>button.onclick=()=>{const id=publicGridId(rows[Number(button.dataset.index)].grid_id);navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));});
    const more=$('#spaceHistoryLoadMore');if(more)more.onclick=async()=>{more.disabled=true;more.textContent='Chargement…';try{await renderSpaceHistoryRanking(optionFilters,true);}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);more.disabled=false;more.textContent='Afficher les résultats suivants';}};
  }catch(error){el.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function renderEarthSkyHistoryRanking(optionFilters=globalHistoryOptionFilters.earthSky,addPage=false){
  const el=$('#rankingList');
  const revision=++globalFilteredHistoryRenderRevision.earthSky;
  if(!globalFilteredHistoryPagers.earthSky){
    el.innerHTML='<div class="history-empty">Chargement des parties Terre et Ciel…</div>';
    globalFilteredHistoryPagers.earthSky=createFilteredHistoryPager((filters,offset,limit)=>supabaseRpc('orapa_earth_sky_global_history_filtered',{p_session_token:currentPlayerAccount?.session_token||'',p_limit:limit,p_offset:offset,...historyFilterRpcArgs(filters)}));
  }
  const pager=globalFilteredHistoryPagers.earthSky;
  try{
    const pageResult=await pager.result(optionFilters,addPage);
    if(revision!==globalFilteredHistoryRenderRevision.earthSky||rankingView!=='solo'||historyDisplayMode!=='earthSky')return;
    const rows=pageResult.rows;
    el.innerHTML=(rows.length?rows.map((row,index)=>{const key=`global-earth-sky:${row.id}`,expanded=expandedScores.has(key),date=new Date(row.played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),decoded=decodeGridId(row.grid_id),moves=`${row.ray_count} 🔦 + ${row.coord_count} 📍`;return `<div class="ranking-row solo-global-row${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="solo-ranking-player"><span class="ranking-rank solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><span class="ranking-name${row.is_mine?' mine':''}">${escapeHtml(row.player_name||'Anonyme')}</span></span><span class="solo-ranking-config ranking-gems earth-sky-history-options">${earthSkyFlagsEmojiLine(decoded)}</span><span class="solo-ranking-score"><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${date}</span></span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${moves} · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions three"><button class="earth-sky-history-summary ghost" data-index="${index}">📋 Résumé</button><button class="earth-sky-history-id ghost" data-index="${index}">📋 ID</button><button class="earth-sky-history-ranking primary" data-index="${index}">🏆 Grille</button></div>`:''}</div>`;}).join(''):'<div class="history-empty">Aucune partie correspondant à cette configuration.</div>')+(pageResult.hasMore?'<button id="earthSkyHistoryMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
    el.querySelectorAll('.solo-global-row').forEach(node=>node.onclick=e=>{if(e.target.closest('button'))return;const row=rows[Number(node.dataset.index)],key=`global-earth-sky:${row.id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);renderEarthSkyHistoryRanking(optionFilters);});
    el.querySelectorAll('.earth-sky-history-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id));
    el.querySelectorAll('.earth-sky-history-id').forEach(button=>button.onclick=()=>navigator.clipboard?.writeText(publicGridId(rows[Number(button.dataset.index)].grid_id)).then(()=>showToast('Identifiant copié !')));
    el.querySelectorAll('.earth-sky-history-summary').forEach(button=>button.onclick=()=>{const row=rows[Number(button.dataset.index)];navigator.clipboard?.writeText(formatShareText({gameVariant:'earthSky',gridId:row.grid_id,name:row.player_name||'Anonyme',success:row.success,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,date:new Date(row.played_at).getTime()})).then(()=>showToast('Résumé copié !'));});
    const more=$('#earthSkyHistoryMore');if(more)more.onclick=async()=>{more.disabled=true;more.textContent='Chargement…';try{await renderEarthSkyHistoryRanking(optionFilters,true);}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);more.disabled=false;more.textContent='Afficher les résultats suivants';}};
  }catch(error){el.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
let streetGlobalHistoryFilter='all';
async function renderStreetHistoryRanking(addPage=false){
  const el=$('#rankingList');
  const revision=++globalFilteredHistoryRenderRevision.street;
  if(!globalFilteredHistoryPagers.street){
    el.innerHTML='<div class="history-empty">Chargement des parties Orapa Street…</div>';
    globalFilteredHistoryPagers.street=createFilteredHistoryPager((_filters,offset,limit)=>supabaseRpc('orapa_street_global_history',{p_session_token:currentPlayerAccount?.session_token||'',p_limit:limit,p_offset:offset}));
  }
  const pager=globalFilteredHistoryPagers.street;
  try{
    let pageResult=await pager.result({},addPage);
    if(streetGlobalHistoryFilter!=='all')while(pageResult.hasMore){pageResult=await pager.result({},true);if(revision!==globalFilteredHistoryRenderRevision.street)return;}
    if(revision!==globalFilteredHistoryRenderRevision.street||rankingView!=='solo'||historyDisplayMode!=='street')return;
    const rows=pageResult.rows.filter(row=>streetGlobalHistoryFilter==='all'||streetHistoryFilterKey(row.grid_id)===streetGlobalHistoryFilter);
    el.innerHTML=`<div class="shared-grid-toolbar"><select id="streetGlobalHistoryFilter" class="ranking-select" aria-label="Type de partie">${streetHistoryFilterOptions()}</select></div>`+(rows.length?rows.map((row,index)=>{
      const key=`global-street-history:${row.id}`,expanded=expandedScores.has(key),date=new Date(row.played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),moves=`${row.ray_count} 🔦 + ${row.coord_count} 📍`,configuration=streetHistoryOption(decodeGridId(row.grid_id));
      return `<div class="ranking-row solo-global-row${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="solo-ranking-player"><span class="ranking-rank solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><span class="ranking-name${row.is_mine?' mine':''}">${escapeHtml(row.player_name||'Anonyme')}</span></span><span class="solo-ranking-config street-history-option">${escapeHtml(configuration)}</span><span class="solo-ranking-score"><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${date}</span></span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${moves} · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions three"><button class="street-history-summary ghost" data-index="${index}">📋 Résumé</button><button class="street-history-id ghost" data-index="${index}">📋 ID</button><button class="street-history-ranking primary" data-index="${index}">🏆 Grille</button></div>`:''}</div>`;
    }).join(''):'<div class="history-empty">Aucune partie Orapa Street enregistrée.</div>')+(pageResult.hasMore?'<button id="streetHistoryLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
    const filter=el.querySelector('#streetGlobalHistoryFilter');filter.value=streetGlobalHistoryFilter;filter.onchange=()=>{streetGlobalHistoryFilter=filter.value;void renderStreetHistoryRanking();};
    el.querySelectorAll('.solo-global-row').forEach(node=>node.onclick=event=>{if(event.target.closest('button'))return;const row=rows[Number(node.dataset.index)],key=`global-street-history:${row.id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);renderStreetHistoryRanking();});
    el.querySelectorAll('.street-history-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id));
    el.querySelectorAll('.street-history-id').forEach(button=>button.onclick=()=>{const id=publicGridId(rows[Number(button.dataset.index)].grid_id);navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));});
    el.querySelectorAll('.street-history-summary').forEach(button=>button.onclick=()=>{const row=rows[Number(button.dataset.index)];navigator.clipboard?.writeText(formatShareText({gameVariant:'street',gridId:row.grid_id,name:row.player_name||'Anonyme',success:row.success,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,date:new Date(row.played_at).getTime()})).then(()=>showToast('Résumé copié !'));});
    const more=$('#streetHistoryLoadMore');
    if(more)more.onclick=async()=>{more.disabled=true;more.textContent='Chargement…';try{await renderStreetHistoryRanking(true);}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);more.disabled=false;more.textContent='Afficher les résultats suivants';}};
  }catch(error){el.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
async function renderLostHistoryRanking(){
  const el=$('#rankingList');el.innerHTML='<div class="history-empty">Chargement des parties Gemme perdue…</div>';
  const state={rows:[],hasMore:true,loading:false};
  const loadPage=async()=>{if(state.loading||!state.hasMore)return;state.loading=true;try{const page=await supabaseRpc('orapa_lost_global_history',{p_session_token:currentPlayerAccount?.session_token||'',p_limit:11,p_offset:state.rows.length});const pageRows=Array.isArray(page)?page:[];state.rows.push(...pageRows.slice(0,10));state.hasMore=pageRows.length>10;}finally{state.loading=false;}};
  try{
    await loadPage();
    const render=()=>{const rows=state.rows;el.innerHTML=(rows.length?rows.map((row,index)=>{const key=`global-lost-history:${row.id}`,expanded=expandedScores.has(key),date=new Date(row.played_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}),moves=`<span class="lost-history-moves-inner"><span>${row.ray_count} 🔦 + ${row.coord_count} 📍 +</span><span>🧩 ${row.placement_bonus?'✅':'❌'}</span></span>`;return `<div class="ranking-row solo-global-row${expanded?' expanded':''}" data-index="${index}"><div class="ranking-row-top"><span class="solo-ranking-player"><span class="ranking-rank solo-result-mark ${row.success?'win':'fail'}">${row.success?'✓':'✕'}</span><span class="ranking-name${row.is_mine?' mine':''}">${escapeHtml(row.player_name||'Anonyme')}</span></span><span class="solo-ranking-config ranking-query-cell lost-history-moves">${moves}</span><span class="solo-ranking-score"><span class="ranking-points">${row.cost} pts</span><span class="ranking-date">${date}</span></span></div>${expanded?`<div class="ranking-row-detail">ID <b>${escapeHtml(publicGridId(row.grid_id))}</b> · ${formatDuration(row.time_ms)}</div><div class="controls ranking-compact-actions three"><button class="lost-history-summary ghost" data-index="${index}">📋 Résumé</button><button class="lost-history-id ghost" data-index="${index}">📋 ID</button><button class="lost-history-ranking primary" data-index="${index}">🏆 Grille</button></div>`:''}</div>`;}).join(''):'<div class="history-empty">Aucune partie Gemme perdue enregistrée.</div>')+(state.hasMore?'<button id="lostHistoryLoadMore" class="ghost solo-load-more">Afficher les résultats suivants</button>':'');
    el.querySelectorAll('.solo-global-row').forEach(element=>element.onclick=event=>{if(event.target.closest('button'))return;const row=rows[Number(element.dataset.index)],key=`global-lost-history:${row.id}`;expandedScores.has(key)?expandedScores.delete(key):expandedScores.add(key);render();});
    el.querySelectorAll('.lost-history-ranking').forEach(button=>button.onclick=()=>openGridRanking(rows[Number(button.dataset.index)].grid_id));
    el.querySelectorAll('.lost-history-summary').forEach(button=>button.onclick=()=>{const row=rows[Number(button.dataset.index)];navigator.clipboard?.writeText(formatShareText({gameVariant:'lost',gridId:row.grid_id,name:row.player_name||'Anonyme',success:row.success,placementBonus:row.placement_bonus,cost:row.cost,rayCount:row.ray_count,coordCount:row.coord_count,timeMs:row.time_ms,date:new Date(row.played_at).getTime()})).then(()=>showToast('Résumé copié !'));});
    el.querySelectorAll('.lost-history-id').forEach(button=>button.onclick=()=>{const id=rows[Number(button.dataset.index)].grid_id;navigator.clipboard?.writeText(id).then(()=>showToast('Identifiant copié : '+id));});const more=$('#lostHistoryLoadMore');if(more)more.onclick=async()=>{more.disabled=true;more.textContent='Chargement…';try{await loadPage();render();}catch(error){showErrorToast(`Chargement impossible : ${error.message}`);more.disabled=false;more.textContent='Afficher les résultats suivants';}};};render();
  }catch(error){el.innerHTML=`<div class="account-error" style="display:block">${escapeHtml(error.message)}</div>`;}
}
$('#rankingTabSolo').addEventListener('click', ()=> setRankingView('solo'));
$('#rankingTabDaily').addEventListener('click', ()=> setRankingView('grids'));
$('#rankingTabGlobal').addEventListener('click', ()=> setRankingView('global'));
$('#rankingTabAchievements').addEventListener('click', ()=> setRankingView('achievements'));
function setDailyRankingKind(kind){dailyRankingKind=kind;$('#dailyRankingClassic').classList.toggle('active',kind==='classic');$('#dailyRankingRemix').classList.toggle('active',kind==='remix');$('#dailyRankingStreet').classList.toggle('active',kind==='street');}
$('#dailyRankingClassic').addEventListener('click',()=>{setDailyRankingKind('classic');renderRankingList();});
$('#dailyRankingRemix').addEventListener('click',()=>{setDailyRankingKind('remix');renderRankingList();});
$('#dailyRankingStreet').addEventListener('click',()=>{setDailyRankingKind('street');renderRankingList();});
$('#achievementListTab').addEventListener('click',()=>{achievementMode='list';renderAchievementsRankingView();});
$('#achievementRankingTab').addEventListener('click',()=>{achievementMode='ranking';renderAchievementsRankingView();});
function selectGridCatalogMode(mode){
  gridDisplayMode=mode;gridCatalogState={popular:null,searched:null,searchError:'',accountId:null};
  const names={classic:'Classic',lost:'Lost',space:'Space',earthSky:'EarthSky',street:'Street'};
  Object.entries(names).forEach(([key,name])=>$('#gridMode'+name).classList.toggle('active',key===mode));
  renderGridCatalog(true);
}
$('#gridModeClassic').addEventListener('click',()=>selectGridCatalogMode('classic'));
$('#gridModeLost').addEventListener('click',()=>selectGridCatalogMode('lost'));
$('#gridModeSpace').addEventListener('click',()=>selectGridCatalogMode('space'));
$('#gridModeEarthSky').addEventListener('click',()=>selectGridCatalogMode('earthSky'));
$('#gridModeStreet').addEventListener('click',()=>selectGridCatalogMode('street'));
function selectGridHistoryMode(mode){
  historyDisplayMode=mode;
  const names={classic:'Classic',lost:'Lost',space:'Space',earthSky:'EarthSky',street:'Street'};
  Object.entries(names).forEach(([key,name])=>$('#historyMode'+name).classList.toggle('active',key===mode));
  buildRankingConfigOptions();setRankingView('solo');
}
$('#historyModeClassic').addEventListener('click',()=>selectGridHistoryMode('classic'));
$('#historyModeLost').addEventListener('click',()=>selectGridHistoryMode('lost'));
$('#historyModeSpace').addEventListener('click',()=>selectGridHistoryMode('space'));
$('#historyModeEarthSky').addEventListener('click',()=>selectGridHistoryMode('earthSky'));
$('#historyModeStreet').addEventListener('click',()=>selectGridHistoryMode('street'));
$('#btnRefreshGlobal').addEventListener('click', ()=>{
  if(rankingView==='grids'){renderGridCatalog(true);return;}
  const key=$('#rankingConfigSelect').value;
  if(key.startsWith('GLOBAL:')) renderGlobalRanking(key.slice(7),true);
});
$('#gridSearchForm').addEventListener('submit',event=>{event.preventDefault();searchGridCatalog($('#gridSearchInput').value);});
$('#btnStatsGlobal').addEventListener('click',()=>rankingView==='solo'?(historyDisplayMode==='lost'?openLostGlobalStats():historyDisplayMode==='space'?openSpaceGlobalStats():historyDisplayMode==='earthSky'?openEarthSkyGlobalStats():historyDisplayMode==='street'?openStreetGlobalStats():openClassicGridGlobalStats()):openGlobalStats());
$('#closeGlobalStats').addEventListener('click', ()=>{ $('#playerStatsModal').classList.remove('open'); $('#globalStatsModal').classList.remove('open'); });
$('#globalStatsModal').addEventListener('click', e=>{ if(e.target.id==='globalStatsModal') $('#globalStatsModal').classList.remove('open'); });
$('#statsModePrevious').addEventListener('click',()=>cycleGridStats(-1));
$('#statsModeNext').addEventListener('click',()=>cycleGridStats(1));
$('#closePlayerStats').addEventListener('click',()=>$('#playerStatsModal').classList.remove('open'));
$('#playerStatsModal').addEventListener('click',e=>{if(e.target.id==='playerStatsModal')$('#playerStatsModal').classList.remove('open');});
$('#statsModeDaily').addEventListener('click', ()=>{ globalStatsMode='daily'; renderGlobalStatsView(); });
$('#statsModeAll').addEventListener('click', ()=>{ globalStatsMode='all'; renderGlobalStatsView(); });
$('#globalStatsDateSelect').addEventListener('change', ()=> renderGlobalStatsView());
$('#rankingsFab').addEventListener('click', ()=>{
  achievementExpanded.clear();
  expandedScores.clear();
  setRankingView('global');
  $('#rankingsModal').classList.add('open');
});
function openDailyRankingView(kind='classic',dateKey=parisDateKey()){
  setDailyRankingKind(kind==='street'?'street':kind==='remix'?'remix':'classic');
  setRankingView('global');selectGlobalRankingDate(dateKey);$('#rankingsModal').classList.add('open');
}
function closeRankingsModal(){achievementExpanded.clear();expandedScores.clear();$('#rankingsModal').classList.remove('open');}
function closeAchievementDetailModal(){achievementExpanded.clear();$('#achievementDetailModal').classList.remove('open');$('#achievementDetailToolbar').innerHTML='';}
$('#closeRankings').addEventListener('click',closeRankingsModal);
$('#rankingsModal').addEventListener('click',e=>{if(e.target.id==='rankingsModal')closeRankingsModal();});
$('#closeAchievementDetail').addEventListener('click',closeAchievementDetailModal);
$('#achievementDetailModal').addEventListener('click',e=>{if(e.target.id==='achievementDetailModal')closeAchievementDetailModal();});
$('#closeAchievementUnlockers').addEventListener('click',()=>$('#achievementUnlockersModal').classList.remove('open'));
$('#achievementUnlockersModal').addEventListener('click',e=>{if(e.target.id==='achievementUnlockersModal')$('#achievementUnlockersModal').classList.remove('open');});
$('#welcomeAchievementOk').addEventListener('click',()=>$('#welcomeAchievementModal').classList.remove('open'));
$('#welcomeAchievementAccount').addEventListener('click',()=>{$('#welcomeAchievementModal').classList.remove('open');openAccountModal();});
$('#welcomeAchievementModal').addEventListener('click',e=>{if(e.target.id==='welcomeAchievementModal')$('#welcomeAchievementModal').classList.remove('open');});
$('#rankingConfigSelect').addEventListener('change', ()=>{
  const value=$('#rankingConfigSelect').value;
  if(value.startsWith('GLOBAL:')){
    const dateKey=value.slice(7);
    $('#rankingDatePicker').value=dateKey;
    $('#rankingDateNext').disabled=dateKey>=parisDateKey();
  }
  renderRankingList();
});
// Chrome n'ouvre pas toujours le calendrier natif sur toute la surface de
// l'input date. Le conteneur entier reste utilisable, y compris dans les stats.
document.addEventListener('click',event=>{
  const wrap=event.target.closest?.('.ranking-date-picker-wrap');
  const picker=wrap?.querySelector('input.ranking-date-picker');
  if(!picker||typeof picker.showPicker!=='function')return;
  try{picker.showPicker();event.preventDefault();}catch(_error){/* Laisser le comportement natif sur les navigateurs non compatibles. */}
});
$('#rankingDatePicker').addEventListener('change',()=>{
  const dateKey=$('#rankingDatePicker').value;
  selectGlobalRankingDate(dateKey);
});
$('#rankingDatePrevious').addEventListener('click',()=>{
  const current=($('#rankingConfigSelect').value||'').replace('GLOBAL:','')||parisDateKey();
  selectGlobalRankingDate(shiftDateKey(current,-1));
});
$('#rankingDateNext').addEventListener('click',()=>{
  const current=($('#rankingConfigSelect').value||'').replace('GLOBAL:','')||parisDateKey();
  selectGlobalRankingDate(shiftDateKey(current,1));
});
$('#accountFab').addEventListener('click',openAccountModal);
$('#aboutFab').addEventListener('click',openAboutModal);
$('#closeAbout').addEventListener('click',()=>$('#aboutModal').classList.remove('open'));
$('#aboutModal').addEventListener('click',event=>{if(event.target.id==='aboutModal')$('#aboutModal').classList.remove('open');});
$('#aboutGamesTotal').addEventListener('click',openPublicPlayerDirectory);
$('#playerDirectorySearch').addEventListener('input',renderPublicPlayerDirectory);
$('#closePlayerDirectory').addEventListener('click',()=>$('#playerDirectoryModal').classList.remove('open'));
$('#playerDirectoryModal').addEventListener('click',event=>{if(event.target.id==='playerDirectoryModal')$('#playerDirectoryModal').classList.remove('open');});
$('#closePublicPlayerStats').addEventListener('click',()=>$('#publicPlayerStatsModal').classList.remove('open'));
$('#publicPlayerStatsModal').addEventListener('click',event=>{if(event.target.id==='publicPlayerStatsModal')$('#publicPlayerStatsModal').classList.remove('open');});
$('#closeAccount').addEventListener('click',()=>{$('#accountStatsModal').classList.remove('open');closeMyludoOptions();$('#accountModal').classList.remove('open');});
$('#accountModal').addEventListener('click',e=>{if(e.target.id==='accountModal'){$('#accountStatsModal').classList.remove('open');closeMyludoOptions();$('#accountModal').classList.remove('open');}});
$('#closeAccountStats').addEventListener('click',()=>$('#accountStatsModal').classList.remove('open'));
$('#closeMyludoOptions').addEventListener('click',closeMyludoOptions);
$('#myludoOptionsModal').addEventListener('click',event=>{if(event.target.id==='myludoOptionsModal')closeMyludoOptions();});
$('#accountStatsModal').addEventListener('click',e=>{if(e.target.id==='accountStatsModal')$('#accountStatsModal').classList.remove('open');});
$('#cancelScoreIdentity').addEventListener('click',()=>closeScoreIdentity(null));
$('#scoreIdentityModal').addEventListener('click',e=>{if(e.target.id==='scoreIdentityModal')closeScoreIdentity(null);});

let resizeRenderFrame=0,lastRenderedBoardWidth=0;
window.addEventListener('resize', ()=>{
  if(!firefoxPerformanceEnabled()){renderBgGrid();renderPieces();renderTraces();return;}
  if(resizeRenderFrame)return;
  resizeRenderFrame=requestAnimationFrame(()=>{
    resizeRenderFrame=0;
    const width=Math.round($('#board')?.getBoundingClientRect().width||window.innerWidth);
    if(width===lastRenderedBoardWidth)return;
    lastRenderedBoardWidth=width;
    computeCellSize();renderBgGrid();renderPieces();renderTraces();
  });
});
document.addEventListener('dblclick',event=>{
  if(event.target.closest('#board,.street-board,.palette,.street-palette'))event.preventDefault();
},{passive:false});
$('#historyToggle').addEventListener('click',toggleHistoryDisclosure);
$('#modePill').addEventListener('click',()=>{
  if(!placementSurveyAllowed())return;
  placementSurvey.clicks++;
  if(placementSurvey.clicks<5)return;
  placementSurvey.clicks=0;placementSurvey.unlocked=!placementSurvey.unlocked;placementSurvey.active=placementSurvey.unlocked;placementSurvey.wallStart=null;
  updatePlacementSurveyTools();renderBgGrid();showToast(placementSurvey.active?'Outil de relevé temporaire activé.':'Outil de relevé masqué.');
});
$('#placementSurveyClear').addEventListener('click',()=>{
  placementSurvey.cells.clear();placementSurvey.walls=[];placementSurvey.wallStart=null;renderBgGrid();updatePlacementSurveyTools();
});
$('#placementSurveyCopy').addEventListener('click',async()=>{
  if(!placementSurveyAllowed())return;
  const payload=placementSurveyPayload();delete payload.pieces;
  try{await navigator.clipboard?.writeText(JSON.stringify(payload,null,2));showToast('Relevé copié.');}
  catch(_error){showErrorToast('Copie impossible.');}
});
$('#placementSurveyCopyPlacements').addEventListener('click',async()=>{
  if(!placementSurveyAllowed())return;
  const payload=placementSurveyPayload();delete payload.cells;delete payload.walls;
  try{await navigator.clipboard?.writeText(JSON.stringify(payload,null,2));showToast('Placements copiés.');}
  catch(_error){showErrorToast('Copie impossible.');}
});

// ---------------------------------------------------------------------
// INIT
// ---------------------------------------------------------------------
function init(){
  document.body.classList.toggle('preproduction',IS_PREPRODUCTION);
  applyVisualTheme(currentPlayerAccount?cachedVisualTheme(currentPlayerAccount):'explorateur');
  renderUpdatesButton();
  applyFirefoxPerformanceMode();
  updateAccountFab();
  buildMixBoard();
  const restored = loadState();
  if(!restored){ state.pieces = freshPieceSet(); }
  $('#optGray').checked = state.includeGray;
  $('#optOnyx').checked = state.includeOnyx;
  $('#optSapphire').checked = state.includeSapphire;
  computeCellSize();
  renderAll();
  const disclosure=$('#historyDisclosure'),toggle=$('#historyToggle'),indicator=$('#historyToggleIndicator');
  disclosure?.classList.add('collapsed');
  toggle?.setAttribute('aria-expanded','false');
  if(indicator)indicator.textContent='+';
  // Une sauvegarde peut contenir une partie à reprendre, une grille terminée
  // ou de simples éléments d'historique. Elle reste disponible, mais le site
  // s'ouvre toujours sur l'accueil : la reprise est proposée depuis « Jouer en solo ».
  showHome();
  requestAnimationFrame(()=>document.body.classList.remove('app-loading'));

  // Les contrôles Supabase ne doivent jamais bloquer l'affichage initial.
  // Une éventuelle grille créée par ce compte est fermée après validation.
  void validateSavedAccount().then(async()=>{
    updateAccountFab();
    if(currentPlayerAccount?.session_token)void loadAccountVisualTheme(currentPlayerAccount);
    if(currentPlayerAccount?.session_token){
      try{
        const session=currentPlayerAccount.session_token,positionRevision=palettePositionRevision;
        const preferences=await supabaseRpc('orapa_get_achievement_preferences',{p_session_token:session});
        if(currentPlayerAccount?.session_token!==session)return;
        paletteScale=normalizePaletteScale(preferences?.palette_scale);
        showFirstWaveHelp=!!preferences?.show_first_wave_help;
        if(positionRevision===palettePositionRevision)applyPalettePosition(preferences?.palette_position);
        renderPalette();
      }catch(error){console.error('Chargement de la taille des gemmes impossible :',error);}
    }
    if(state.gridId&&!state.isDaily){
      const alias=await ensureGridAlias(state.gridId,state.gameVariant||'classic');
      if(alias&&state.gridAlias!==alias){state.gridAlias=alias;saveState();renderControls();}
    }
    if(state.mode==='solo'&&!state.soloOver&&!state.isDaily&&state.gridId){
      await activeSoloGridIsAllowed();
    }
    if(state.mode==='solo'&&!state.soloOver){
      try{await ensureCurrentLocalAttempt();}catch(error){console.warn('Enregistrement de la tentative en cours différé :',error);}
    }
  }).catch(error=>console.error('Validation du compte impossible :',error));
}
init();
ensureCurrentAppVersion(false,true);
window.addEventListener('pageshow',()=>ensureCurrentAppVersion(false,true));
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState!=='visible')return;
  if(visualTheme==='surprise')applyVisualTheme(visualTheme);
  ensureCurrentAppVersion(false,true);
  void refreshCurrentActiveAttemptProgress(true);
});
