(() => {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let firstVisit = true;
  try { firstVisit = localStorage.getItem('ms-xmas-2026-visited') !== '1'; localStorage.setItem('ms-xmas-2026-visited','1'); } catch {}
  const root = document.createElement('section');
  root.id = 'ms-xmas-intro';
  root.setAttribute('role','dialog');
  root.setAttribute('aria-label','MovieStream Christmas celebration');
  root.innerHTML = '<canvas id="ms-xmas-canvas" aria-hidden="true"></canvas><div class="ms-xmas-brand">MOVIESTREAM</div><button class="ms-xmas-close" type="button" aria-label="Skip Christmas intro">×</button><div class="ms-xmas-count" aria-live="off">10</div><div class="ms-xmas-message"><strong>Merry Christmas</strong><span>Thanks for spending it at MovieStream</span></div><div class="ms-xmas-audio-prompt" role="dialog" aria-label="Christmas music"><div class="ms-xmas-audio-card"><div class="ms-xmas-audio-note">♪</div><strong>Turn on the Christmas music?</strong><span>Make the celebration a little more festive.</span><div class="ms-xmas-audio-actions"><button class="ms-xmas-audio-enable" type="button">♪ Turn sound on</button><button class="ms-xmas-audio-silent" type="button">Continue silently</button></div></div></div>';
  document.body.appendChild(root);
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d',{alpha:false});
  const count = root.querySelector('.ms-xmas-count');
  const message = root.querySelector('.ms-xmas-message');
  let width=0,height=0,dpr=1,raf=0,closed=false,treeMode=false,audioCtx=null,audioTimer=null,audioStep=0,audioOn=false;
  const colors=['#f4f6f8','#c9d4df','#d8b86d','#b83c49','#2e8a65','#9db8ce'];
  const particles=[];
  const random=(a,b)=>a+Math.random()*(b-a);
  function resize(){
    dpr=Math.min(window.devicePixelRatio||1,1.6);
    width=window.innerWidth;height=window.innerHeight;
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    canvas.style.width=width+'px';canvas.style.height=height+'px';
    ctx.setTransform(dpr,0,0,dpr,0,0);
    makeParticles();
  }
  function makeParticles(){
    particles.length=0;
    const amount=Math.min(850,Math.max(360,Math.round(width*height/1050)));
    const cx=width/2,top=height*.07,base=height*.92,treeH=base-top,treeW=Math.min(width*.88,treeH*.78);
    for(let i=0;i<amount;i++){
      const y=random(0,height),x=random(0,width);
      const tier=random(0,1),targetY=top+tier*treeH;
      const spread=(tier*.5+.045)*treeW;
      const targetX=cx+random(-spread,spread);
      particles.push({x,y,vx:random(-.2,.2),vy:random(-.3,.3),r:random(1,3.2),a:random(.25,.9),color:colors[Math.floor(Math.random()*colors.length)],tx:targetX,ty:targetY,phase:random(0,Math.PI*2),seed:Math.random()});
    }
  }
  function draw(){
    if(closed)return;
    ctx.fillStyle='rgba(3,5,7,.24)';ctx.fillRect(0,0,width,height);
    const elapsed=performance.now()-started;
    const assemble=Math.max(0,Math.min(1,(elapsed-(firstVisit?10000:0))/3300));
    treeMode=assemble>0;
    const ease=assemble*assemble*(3-2*assemble);
    for(const p of particles){
      const drift=Math.sin(elapsed*.0006+p.phase)*.5;
      if(treeMode){
        const tx=p.tx+drift;
        p.x+=(tx-p.x)*(.012+ease*.065);
        p.y+=(p.ty-p.y)*(.012+ease*.065);
      }else{
        p.x+=p.vx+Math.sin(elapsed*.0004+p.phase)*.12;
        p.y+=p.vy+.12;
        if(p.y>height+5){p.y=-5;p.x=random(0,width)}
        if(p.x<0)p.x=width;if(p.x>width)p.x=0;
      }
      const glow=treeMode?(.65+.35*Math.sin(elapsed*.004+p.phase)):1;
      ctx.globalAlpha=p.a*glow;
      ctx.fillStyle=p.color;
      ctx.beginPath();ctx.arc(p.x,p.y,p.r*(treeMode?1.08:1),0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;
    if(treeMode){
      const cx=width/2,top=height*.07;
      ctx.save();ctx.translate(cx,top-18);
      ctx.fillStyle='#f4e6b5';ctx.shadowColor='#e9d38c';ctx.shadowBlur=24;
      ctx.font='36px system-ui';ctx.textAlign='center';ctx.fillText('★',0,0);ctx.restore();
      if(assemble>.65){
        ctx.strokeStyle='rgba(218,228,232,.58)';ctx.lineWidth=1.1;
        for(let tier=0;tier<3;tier++){
          const y=height*(.39+tier*.13),w=width*(.12+tier*.055);
          ctx.beginPath();ctx.moveTo(width/2-w,y);ctx.quadraticCurveTo(width/2,y+height*.045,width/2+w,y);ctx.stroke();
        }
      }
    }
    raf=requestAnimationFrame(draw);
  }
  const audioPrompt=root.querySelector('.ms-xmas-audio-prompt');
  const enableSoundButton=root.querySelector('.ms-xmas-audio-enable');
  const silentButton=root.querySelector('.ms-xmas-audio-silent');
  // Public-domain Jingle Bells chorus, played as an original synthesized bell arrangement in C major.
  const melody=[329.63,329.63,329.63,329.63,329.63,329.63,329.63,392.00,261.63,293.66,329.63,349.23,349.23,349.23,349.23,349.23,329.63,329.63,329.63,329.63,293.66,293.66,329.63,293.66,392.00];
  function bell(freq,when,duration,volume){
    if(!audioCtx)return;
    const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();
    osc.type='sine';osc.frequency.setValueAtTime(freq,when);
    gain.gain.setValueAtTime(.0001,when);
    gain.gain.exponentialRampToValueAtTime(volume,when+.025);
    gain.gain.exponentialRampToValueAtTime(.0001,when+duration);
    osc.connect(gain);gain.connect(audioCtx.destination);
    osc.start(when);osc.stop(when+duration+.03);
  }
  function playStep(){
    if(!audioOn||!audioCtx||audioCtx.state!=='running')return;
    const now=audioCtx.currentTime+.015;
    const note=melody[audioStep%melody.length];
    bell(note,now,.48,.12);
    if(audioStep%4===0)bell(note/2,now,.8,.045);
    audioStep++;
  }
  async function enableSound(){
    try{
      audioCtx=new (window.AudioContext||window.webkitAudioContext)();
      await audioCtx.resume();audioOn=true;playStep();
      audioTimer=window.setInterval(playStep,330);
      audioPrompt.classList.add('is-hidden');
    }catch(error){
      enableSoundButton.textContent='Audio unavailable';
      enableSoundButton.disabled=true;
    }
  }
  enableSoundButton.addEventListener('click',enableSound);
  silentButton.addEventListener('click',()=>audioPrompt.classList.add('is-hidden'));
  function stopSound(){
    audioOn=false;window.clearInterval(audioTimer);audioTimer=null;
    if(audioCtx&&audioCtx.state!=='closed')audioCtx.close().catch(()=>{});
  }
  function close(){
    if(closed)return;closed=true;cancelAnimationFrame(raf);stopSound();

    root.classList.add('is-out');
    window.setTimeout(()=>root.remove(),950);
  }
  root.querySelector('.ms-xmas-close').addEventListener('click',close);
  const started=performance.now();
  resize();window.addEventListener('resize',resize,{passive:true});draw();
  let n=10;
  if(!firstVisit){
    count.style.display='none';
    window.setTimeout(()=>message.classList.add('show'),4200);
    window.setTimeout(close,17700);
  }
  const tick=()=>{
    if(closed)return;
    n--;
    if(n>0){
      count.classList.remove('ms-xmas-count');void count.offsetWidth;
      count.textContent=String(n);count.classList.add('ms-xmas-count');
      if(firstVisit)window.setTimeout(tick,1000);
    }else{
      count.style.opacity='0';count.style.transition='opacity .35s ease';
      window.setTimeout(()=>message.classList.add('show'),1500);
      window.setTimeout(close,17700);
    }
  };
  window.setTimeout(tick,1000);
  if(firstVisit)window.setTimeout(()=>{if(!closed)message.classList.add('show')},14000);
  window.addEventListener('pagehide',()=>{cancelAnimationFrame(raf);stopSound();window.removeEventListener('resize',resize)});
})();