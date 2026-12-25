(() => {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let firstVisit = true;
  try { firstVisit = localStorage.getItem('ms-xmas-2026-visited') !== '1'; localStorage.setItem('ms-xmas-2026-visited','1'); } catch {}
  const root = document.createElement('section');
  root.id = 'ms-xmas-intro';
  root.setAttribute('role','dialog');
  root.setAttribute('aria-label','MovieStream Christmas celebration');
  root.innerHTML = '<canvas id="ms-xmas-canvas" aria-hidden="true"></canvas><div class="ms-xmas-brand">MOVIESTREAM</div><button class="ms-xmas-close" type="button" aria-label="Skip Christmas intro">×</button><div class="ms-xmas-count" aria-live="off">10</div><div class="ms-xmas-message"><strong>Merry Christmas</strong><span>Thanks for spending it at MovieStream</span></div><div class="ms-xmas-audio-prompt" role="dialog" aria-label="Christmas music"><div class="ms-xmas-audio-card"><button class="ms-xmas-audio-close" type="button" aria-label="Close music popup">×</button><div class="ms-xmas-audio-note">♪</div><strong>Turn on the Christmas music?</strong><span>Make the celebration a little more festive.</span><small>Music: Jingle Bells — Kevin MacLeod (CC BY 3.0)</small><div class="ms-xmas-audio-actions"><button class="ms-xmas-audio-enable" type="button">♪ Turn sound on</button><button class="ms-xmas-audio-silent" type="button">Continue silently</button></div></div></div>';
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
      let localX=random(-spread,spread),localZ=random(-spread,spread);
      const radius=Math.hypot(localX,localZ);
      if(radius>spread){localX*=spread/radius;localZ*=spread/radius;}
      particles.push({x,y,vx:random(-.2,.2),vy:random(-.3,.3),r:random(1,3.2),a:random(.25,.9),color:colors[Math.floor(Math.random()*colors.length)],tx:cx+localX,tz:localZ,ty:targetY,phase:random(0,Math.PI*2),seed:Math.random()});
    }
  }
  function draw(){
    if(closed)return;
    ctx.fillStyle='rgba(3,5,7,.24)';ctx.fillRect(0,0,width,height);
    const elapsed=performance.now()-started;
    const assemble=Math.max(0,Math.min(1,(elapsed-(firstVisit?10000:0))/3300));
    treeMode=assemble>0;
    const ease=assemble*assemble*(3-2*assemble);
    const rotation=elapsed*.00042;
    const cos=Math.cos(rotation),sin=Math.sin(rotation);
    for(const p of particles){
      const drift=Math.sin(elapsed*.0006+p.phase)*.5;
      if(treeMode){
        const rotatedX=width/2+(p.tx-width/2)*cos+p.tz*sin;
        const tx=rotatedX+drift;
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
  const audioCloseButton=root.querySelector('.ms-xmas-audio-close');
  // Recorded Jingle Bells arrangement by Kevin MacLeod, CC BY 3.0.
  // Audio playback starts only after the visitor taps the sound button.
  const song=new Audio('https://upload.wikimedia.org/wikipedia/commons/4/4d/Jingle_Bells_%28ISRC_USUAN1100187%29.mp3');
  song.preload='auto';
  song.loop=true;
  song.load();
  song.volume=.68;
  async function enableSound(){
    try{
      enableSoundButton.textContent='Loading music…';
      enableSoundButton.disabled=true;
      await song.play();
      audioOn=true;
      audioPrompt.classList.add('is-hidden');
    }catch(error){
      enableSoundButton.textContent='Audio unavailable';
      enableSoundButton.disabled=true;
    }
  }
  enableSoundButton.addEventListener('click',enableSound);
  const dismissAudioPrompt=()=>audioPrompt.classList.add('is-hidden');
  silentButton.addEventListener('click',dismissAudioPrompt);
  audioCloseButton.addEventListener('click',dismissAudioPrompt);
  function stopSound(){
    audioOn=false;
    song.pause();
    song.currentTime=0;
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