(function(){
  'use strict';
  const viewport=document.querySelector('#plateViewport');
  const content=document.querySelector('#plateContent');
  const toggle=document.querySelector('#plateToggle');
  const reset=document.querySelector('#plateReset');
  const labels=document.querySelector('#plateLabels');
  if(!viewport||!content||!toggle||!reset||!labels)return;

  const normalize=value=>String(value??'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const partWords=[['arroz','rice'],['tropeiro','beans'],['vinagrete','salad'],['mandioca','cassava']];
  const beverageWords=/\b(?:bebida|latas?\b|refri|coca|guarana|fanta|sprite|suco|agua)/;
  const excluded=/\b(?:cerveja|chopp?|alcool|vinho|vodka|whisk|cachaca|caipirinha|destilad|licor|gin\b|rum\b)/;
  const outsidePreview=item=>excluded.test([item.name,item.category,item.description,item.sector].map(normalize).join(' '));
  function classifyMenuItem(item={}){
    if(outsidePreview(item))return null;
    const name=normalize(item.name),category=normalize(item.category),description=normalize(item.description),sector=normalize(item.sector);
    const identity=name+' '+category;
    if(beverageWords.test(identity)||sector==='bebidas')return 'bebida';
    if(name.includes('jantinha'))return 'jantinha';
    if(/espet/.test(identity))return 'espetinho';
    if(partWords.some(([word])=>name.includes(word)))return 'jantinha';
    if(category.includes('jantinha'))return 'jantinha';
    if(beverageWords.test(description))return 'bebida';
    if(description.includes('jantinha')||partWords.some(([word])=>(category+' '+description).includes(word)))return 'jantinha';
    if(/espet|churras/.test(identity+' '+description)||sector==='churrasqueira')return 'espetinho';
    return null;
  }
  function plateParts(item){
    const name=normalize(item?.name);
    const all=partWords.map(([,part])=>part);
    const side=partWords.find(([word])=>name.includes(word));
    if(!name.includes('jantinha')&&side)return [side[1]];
    const text=[name,item.category,item.description].map(normalize).join(' ');
    if(text.includes('jantinha'))return all;
    return partWords.filter(([word])=>text.includes(word)).map(([,part])=>part);
  }
  function summarize(lines){
    const parts=new Set(),tags=new Map();
    let skewers=0,drinks=0;
    for(const line of lines||[]){
      const item=line?.item||line,qty=Math.max(0,Math.floor(Number(line?.qty)||0));
      if(!item||!qty)continue;
      if(outsidePreview(item))continue;
      const kind=classifyMenuItem(item);
      if(kind==='jantinha')plateParts(item).forEach(part=>parts.add(part));
      if(kind==='espetinho')skewers+=qty;
      if(kind==='bebida')drinks+=qty;
      const name=String(item.name||'Item');
      const flavor=kind==='espetinho'?name.replace(/^espetinhos?\s*(?:de\s+)?/i,''):'';
      const shortName=flavor?flavor[0].toUpperCase()+flavor.slice(1):name;
      tags.set(shortName,(tags.get(shortName)||0)+qty);
    }
    const pieces=new Map();
    parts.forEach(part=>pieces.set(part,{kind:part,delay:pieces.size*65}));
    const count=Math.min(5,skewers);
    for(let i=0;i<count;i++)pieces.set('skewer-'+i,{kind:'skewer',offset:i-(count-1)/2});
    if(drinks)pieces.set('can',{kind:'can'});
    return {pieces,tags,skewers,drinks,hasFood:parts.size>0};
  }

  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced=motion.matches,visible=true,inView=true,collapsed=false;
  let yaw=0,pitch=0,velocity=0,drag=null,resetting=false,frameId=0,lastTime=0;
  let scene3d=null,current=summarize([]),fallback;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const active=()=>visible&&inView&&!collapsed;

  function makeFallback(){
    const holder=document.createElement('div');
    holder.className='plate-fallback';
    holder.innerHTML='<svg viewBox="100 32 440 236" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">'+
      '<defs>'+
      '<radialGradient id="p3-ceramic"><stop stop-color="#fff"/><stop offset=".67" stop-color="#f7f4eb"/><stop offset=".8" stop-color="#ddd8ce"/><stop offset=".86" stop-color="#fffdf5"/><stop offset=".97" stop-color="#e5ded1"/><stop offset="1" stop-color="#b6aaa0"/></radialGradient>'+
      '<radialGradient id="p3-shadow"><stop stop-color="#000" stop-opacity=".65"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>'+
      '<pattern id="p3-rice-texture" width="12" height="9" patternUnits="userSpaceOnUse"><rect width="12" height="9" fill="#e9e2cd"/><g fill="#fff9e8" stroke="#cfc4ab" stroke-width=".5"><ellipse cx="3" cy="2" rx="2.6" ry="1" transform="rotate(-22 3 2)"/><ellipse cx="9" cy="6" rx="2.7" ry="1" transform="rotate(28 9 6)"/></g></pattern>'+
      '<pattern id="p3-bean-texture" width="15" height="12" patternUnits="userSpaceOnUse"><rect width="15" height="12" fill="#724428"/><g fill="#492316"><ellipse cx="4" cy="3" rx="3.3" ry="2" transform="rotate(-25 4 3)"/><ellipse cx="11" cy="9" rx="3" ry="1.8"/></g><g fill="#dfb47a"><circle cx="10" cy="3" r="1.2"/><circle cx="3" cy="9" r="1"/></g><circle cx="7" cy="7" r="1" fill="#6e9846"/></pattern>'+
      '<linearGradient id="p3-meat" x2=".8" y2="1"><stop stop-color="#d89050"/><stop offset=".45" stop-color="#a34f2b"/><stop offset="1" stop-color="#60301d"/></linearGradient>'+
      '<linearGradient id="p3-cassava" x2=".5" y2="1"><stop stop-color="#fff1a4"/><stop offset=".65" stop-color="#e9c35f"/><stop offset="1" stop-color="#be8735"/></linearGradient>'+
      '<linearGradient id="p3-can-metal"><stop stop-color="#797c7d"/><stop offset=".26" stop-color="#f3f1e8"/><stop offset=".55" stop-color="#a4a5a2"/><stop offset=".8" stop-color="#f2f0e7"/><stop offset="1" stop-color="#767879"/></linearGradient>'+
      '<linearGradient id="p3-can-red"><stop stop-color="#731e19"/><stop offset=".28" stop-color="#e94a35"/><stop offset=".52" stop-color="#f35b40"/><stop offset=".8" stop-color="#b82922"/><stop offset="1" stop-color="#771b18"/></linearGradient>'+
      '<g id="p3-rice"><path d="M-43 12 Q-47-12-29-27 Q-10-43 16-32 Q43-26 46 2 Q51 24 27 32 Q-2 42-31 29Z" fill="url(#p3-rice-texture)" stroke="#d6cbb5" stroke-width="1.5"/></g>'+
      '<g id="p3-beans"><path d="M-44 5 Q-42-25-18-31 Q11-41 36-22 Q52-6 42 20 Q31 38 1 34 Q-32 37-44 5Z" fill="url(#p3-bean-texture)" stroke="#59341f" stroke-width="2"/></g>'+
      '<g id="p3-salad"><ellipse rx="43" ry="31" fill="#778247"/>'+
      '<g fill="#d84c36"><rect x="-35" y="-19" width="15" height="13" rx="3" transform="rotate(-15 -28 -12)"/><rect x="-7" y="-26" width="16" height="13" rx="3"/><rect x="15" y="-8" width="17" height="14" rx="3" transform="rotate(18 23 0)"/><rect x="-18" y="8" width="17" height="13" rx="3"/></g>'+
      '<g fill="#f4ead9"><rect x="-14" y="-12" width="13" height="12" rx="2"/><rect x="13" y="-25" width="13" height="10" rx="2"/><rect x="3" y="9" width="14" height="12" rx="2"/><rect x="-32" y="3" width="10" height="10" rx="2"/></g>'+
      '<g fill="#77a34c"><rect x="-7" y="-3" width="13" height="10" rx="2"/><rect x="26" y="8" width="11" height="11" rx="2"/><rect x="-21" y="-25" width="10" height="10" rx="2"/></g></g>'+
      '<g id="p3-cassava" fill="url(#p3-cassava)" stroke="#ba8d3c" stroke-width="1.3"><rect x="-40" y="-23" width="38" height="17" rx="7" transform="rotate(17 -20 -15)"/><rect x="-4" y="-21" width="41" height="17" rx="7" transform="rotate(-15 17 -12)"/><rect x="-30" y="0" width="40" height="19" rx="8" transform="rotate(-14 -10 10)"/><rect x="4" y="3" width="36" height="18" rx="7" transform="rotate(22 22 12)"/></g>'+
      '<g id="p3-skewer"><path d="M-94 0H90" stroke="#c69351" stroke-width="4" stroke-linecap="round"/>'+
      '<g fill="url(#p3-meat)" stroke="#71371e" stroke-width="1.5"><rect x="-64" y="-14" width="27" height="28" rx="8" transform="rotate(-7 -50 0)"/><rect x="-31" y="-16" width="28" height="32" rx="8" transform="rotate(6 -17 0)"/><rect x="3" y="-14" width="28" height="28" rx="8" transform="rotate(-5 17 0)"/><rect x="37" y="-15" width="28" height="30" rx="8" transform="rotate(7 51 0)"/></g>'+
      '<path d="M-57-10l12 17m18-19 12 20m22-19 13 19m23-18 11 17" stroke="#572719" stroke-width="3" opacity=".7"/></g>'+
      '<g id="p3-can"><ellipse cy="59" rx="30" ry="8" fill="#000" opacity=".28"/><path d="M-25-48Q-29-41-29-35V43Q-29 52-23 55Q0 62 23 55Q29 52 29 43V-35Q29-41 25-48Z" fill="url(#p3-can-metal)"/>'+
      '<path d="M-29-31Q0-23 29-31V39Q0 49-29 39Z" fill="url(#p3-can-red)"/><path d="M-26 10Q0-8 26 4" fill="none" stroke="#f8bd71" stroke-width="3" opacity=".8"/>'+
      '<ellipse cy="-48" rx="25" ry="7" fill="url(#p3-can-metal)" stroke="#777" stroke-width="1.5"/><ellipse cy="-48" rx="15" ry="3.7" fill="none" stroke="#888"/><ellipse cx="4" cy="-48" rx="5" ry="2" fill="none" stroke="#666"/></g>'+
      '</defs><ellipse class="plate-fallback-shadow" cx="320" cy="223" rx="151" ry="26" fill="url(#p3-shadow)"/>'+
      '<g class="plate-fallback-plane" transform="translate(320 145) scale(1 .68)">'+
      '<circle r="132" fill="url(#p3-ceramic)" stroke="#d7cec0" stroke-width="2"/><circle r="112" fill="none" stroke="#c6bbae" stroke-opacity=".55" stroke-width="1.5"/>'+
      '<g class="plate-fallback-rotation"></g></g><g class="plate-fallback-drink"></g></svg>';
    viewport.appendChild(holder);
    return {holder,plane:holder.querySelector('.plate-fallback-plane'),rotation:holder.querySelector('.plate-fallback-rotation'),drink:holder.querySelector('.plate-fallback-drink'),shadow:holder.querySelector('.plate-fallback-shadow'),nodes:new Map()};
  }
  fallback=makeFallback();
  const svgNS='http://www.w3.org/2000/svg';
  function fallbackPose(spec){
    const positions={rice:'translate(-49 -47)',beans:'translate(48 -47)',salad:'translate(-49 47)',cassava:'translate(48 47)'};
    if(spec.kind==='skewer')return 'rotate(-12) translate(0 '+(spec.offset*30)+')';
    return positions[spec.kind]||'';
  }
  function animateSvg(node,enter,delay=0){
    if(reduced||scene3d||!active()||typeof node.animate!=='function')return null;
    return node.animate(enter?
      [{opacity:0,transform:'translateY(-32px) scale(.9)'},{opacity:1,transform:'translateY(3px) scale(1.02)',offset:.75},{opacity:1,transform:'translateY(0) scale(1)'}]:
      [{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(-18px) scale(.75)'}],
      {duration:enter?480:220,delay,easing:'ease-out',fill:'both'});
  }
  function updateFallback(spec){
    const shifted=spec.drinks>0,cx=shifted?270:320;
    fallback.plane.setAttribute('transform','translate('+cx+' 145) scale(1 '+(.68+pitch*.15)+')');
    fallback.shadow.setAttribute('cx',String(cx));
    for(const [key,entry] of fallback.nodes){
      if(spec.pieces.has(key))continue;
      fallback.nodes.delete(key);
      const animation=animateSvg(entry.motion,false);
      if(animation)animation.finished.catch(()=>{}).then(()=>entry.outer.remove());
      else entry.outer.remove();
    }
    for(const [key,piece] of spec.pieces){
      if(fallback.nodes.has(key)){
        if(piece.kind==='skewer')fallback.nodes.get(key).outer.setAttribute('transform',fallbackPose(piece));
        continue;
      }
      const outer=document.createElementNS(svgNS,'g'),inner=document.createElementNS(svgNS,'g'),use=document.createElementNS(svgNS,'use');
      inner.setAttribute('class','plate-fallback-motion');
      use.setAttribute('href','#p3-'+piece.kind);
      if(piece.kind==='can'){
        outer.setAttribute('transform','translate(480 147)');
        fallback.drink.appendChild(outer);
      }else{
        outer.setAttribute('transform',fallbackPose(piece));
        if(piece.kind==='skewer')fallback.rotation.appendChild(outer);
        else fallback.rotation.prepend(outer);
      }
      inner.appendChild(use);outer.appendChild(inner);
      fallback.nodes.set(key,{outer,motion:inner});
      animateSvg(inner,true,piece.delay);
    }
  }
  function drawFallback(){
    fallback.rotation.setAttribute('transform','rotate('+(yaw*180/Math.PI)+')');
    fallback.plane.setAttribute('transform','translate('+(current.drinks?270:320)+' 145) scale(1 '+(.68+pitch*.15)+')');
  }
  function requestDraw(){
    if(!active()||frameId)return;
    frameId=requestAnimationFrame(frame);
  }
  function frame(time){
    frameId=0;
    if(!active()){lastTime=0;return;}
    const dt=lastTime?Math.min(.05,(time-lastTime)/1000):1/60;
    lastTime=time;
    let moving=false;
    if(resetting){
      const factor=Math.exp(-9*dt);
      yaw*=factor;pitch*=factor;
      if(Math.abs(yaw)+Math.abs(pitch)<.002){yaw=0;pitch=0;resetting=false;}
      else moving=true;
    }
    if(!drag&&!reduced&&Math.abs(velocity)>.015){
      yaw+=velocity*dt;velocity*=Math.exp(-5*dt);moving=true;
    }else if(!drag)velocity=0;
    if(scene3d){
      try{moving=scene3d.render(yaw,pitch,dt,time)||moving;}
      catch{useFallback();}
    }else drawFallback();
    if(moving)requestDraw();
    else lastTime=0;
  }
  function suspend(){
    if(!active()){
      if(frameId)cancelAnimationFrame(frameId);
      frameId=0;lastTime=0;velocity=0;
    }else requestDraw();
  }
  viewport.addEventListener('pointerdown',event=>{
    if(event.pointerType==='mouse'&&event.button!==0)return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,time:performance.now()};
    velocity=0;resetting=false;
    try{viewport.setPointerCapture(event.pointerId);}catch(error){}
  });
  viewport.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.id)return;
    const now=performance.now(),dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    yaw+=dx*.012;pitch=clamp(pitch+dy*.003,-.24,.24);
    velocity=clamp(dx*.012/Math.max(.016,(now-drag.time)/1000),-5,5);
    drag.x=event.clientX;drag.y=event.clientY;drag.time=now;requestDraw();
  });
  function endDrag(event){
    if(!drag||event.pointerId!==drag.id)return;
    if(reduced||performance.now()-drag.time>90)velocity=0;
    drag=null;requestDraw();
  }
  viewport.addEventListener('pointerup',endDrag);
  viewport.addEventListener('pointercancel',endDrag);
  viewport.addEventListener('lostpointercapture',endDrag);
  reset.addEventListener('click',()=>{
    velocity=0;
    if(reduced){yaw=0;pitch=0;resetting=false;}
    else{yaw=((yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;resetting=true;}
    requestDraw();
  });
  toggle.addEventListener('click',()=>{
    collapsed=!collapsed;content.hidden=collapsed;
    toggle.textContent=collapsed?'Ver 3D':'Ocultar 3D';
    toggle.setAttribute('aria-expanded',String(!collapsed));
    if(!collapsed&&scene3d)scene3d.resize();
    suspend();
  });
  document.addEventListener('visibilitychange',()=>{visible=!document.hidden;suspend();});
  visible=!document.hidden;
  if('IntersectionObserver'in window){
    const observer=new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;suspend();});
    observer.observe(viewport);
  }
  if('ResizeObserver'in window){
    const observer=new ResizeObserver(()=>{if(scene3d&&!collapsed)scene3d.resize();requestDraw();});
    observer.observe(viewport);
  }else window.addEventListener('resize',()=>{if(scene3d&&!collapsed)scene3d.resize();requestDraw();});
  if(motion.addEventListener)motion.addEventListener('change',event=>{
    reduced=event.matches;velocity=0;
    if(reduced&&resetting){yaw=0;pitch=0;resetting=false;}
    requestDraw();
  });

  function useFallback(){
    scene3d=null;
    viewport.querySelector('canvas')?.remove();
    fallback.holder.hidden=false;
    drawFallback();
  }
  function updateFromCart(lines){
    current=summarize(lines);
    updateFallback(current);
    if(scene3d){
      try{scene3d.update(current);}catch{useFallback();}
    }
    const entries=[...current.tags].map(([name,qty])=>{
      const tag=document.createElement('span');tag.className='plate-tag';tag.textContent=qty+'x '+name;return tag;
    });
    if(current.skewers>5){
      const extra=document.createElement('span');extra.className='plate-tag plate-extra';extra.textContent='+'+(current.skewers-5);entries.push(extra);
    }
    labels.replaceChildren(...entries);
    viewport.setAttribute('aria-label',entries.length?'Prato com '+[...current.tags].map(([name,qty])=>qty+'x '+name).join(', '):'Prato branco vazio');
    requestDraw();
  }
  window.JantinhaPlate3D={classifyMenuItem,updateFromCart,resetView:()=>reset.click()};
  window.dispatchEvent(new Event('jantinha:plate-ready'));
  requestDraw();

  function createScene(THREE){
    const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
    renderer.setClearColor(0x14130f,0);
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.04;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    const canvas=renderer.domElement;
    canvas.className='plate-canvas';canvas.setAttribute('aria-hidden','true');
    const scene=new THREE.Scene(),root=new THREE.Group();
    scene.add(root);
    const camera=new THREE.OrthographicCamera(-4,4,3,-3,.1,60);
    camera.position.set(0,8.1,10);camera.lookAt(0,0,0);
    scene.add(new THREE.HemisphereLight(0xffead0,0x6d5845,2.05));
    const key=new THREE.DirectionalLight(0xffe4bc,3.2);
    key.position.set(-3.5,7,4);key.castShadow=true;
    key.shadow.mapSize.set(1024,1024);
    key.shadow.camera.left=-7;key.shadow.camera.right=7;key.shadow.camera.top=7;key.shadow.camera.bottom=-7;
    key.shadow.normalBias=.025;key.shadow.bias=-.0002;scene.add(key);
    const fill=new THREE.DirectionalLight(0xfff4dd,1.3);fill.position.set(4,4,-4);scene.add(fill);
    let seed=1741;
    function rnd(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
    function texture(size,paint){
      const c=document.createElement('canvas');c.width=c.height=size;
      paint(c.getContext('2d'),size);
      const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
    }
    const shadowTex=texture(128,(ctx,n)=>{
      const g=ctx.createRadialGradient(n/2,n/2,n*.14,n/2,n/2,n*.5);
      g.addColorStop(0,'rgba(0,0,0,.65)');g.addColorStop(.7,'rgba(0,0,0,.4)');g.addColorStop(1,'rgba(0,0,0,0)');
      ctx.fillStyle=g;ctx.fillRect(0,0,n,n);
    });
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(6.1,6.1),new THREE.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2;shadow.position.y=-.045;root.add(shadow);
    function mesh(geometry,material,parent){
      const m=new THREE.Mesh(geometry,material);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
    }
    const ceramic=new THREE.MeshPhysicalMaterial({color:0xfffcf2,roughness:.23,metalness:0,clearcoat:.7,clearcoatRoughness:.25,side:THREE.DoubleSide});
    const profile=[[0,.015],[1.55,.015],[1.78,.035],[2.1,.09],[2.4,.17],[2.51,.21],[2.53,.25],[2.49,.285],[2.37,.28],[2.12,.23],[1.85,.16],[1.6,.12],[0,.12]];
    mesh(new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),96),ceramic,root);
    const rim=mesh(new THREE.TorusGeometry(2.31,.012,8,96),new THREE.MeshStandardMaterial({color:0xe1d4bc,roughness:.35}),root);
    rim.rotation.x=Math.PI/2;rim.position.y=.263;
    const standard=(color,roughness=.75)=>new THREE.MeshStandardMaterial({color,roughness});
    const sphere=new THREE.SphereGeometry(1,12,8),grainGeo=new THREE.SphereGeometry(1,7,5);
    function ellipsoid(parent,mat,x,y,z,sx,sy,sz){
      const m=mesh(sphere,mat,parent);m.position.set(x,y,z);m.scale.set(sx,sy,sz);return m;
    }
    function scatter(parent,geometry,material,count,make){
      const inst=new THREE.InstancedMesh(geometry,material,count),dummy=new THREE.Object3D();
      for(let i=0;i<count;i++){
        const data=make(i);
        dummy.position.set(...data.p);dummy.scale.set(...data.s);dummy.rotation.set(...(data.r||[0,0,0]));dummy.updateMatrix();
        inst.setMatrixAt(i,dummy.matrix);
        if(data.c!==undefined)inst.setColorAt(i,new THREE.Color(data.c));
      }
      inst.castShadow=true;inst.receiveShadow=true;parent.add(inst);return inst;
    }
    function moundPoint(rx,rz,base,top){
      const a=rnd()*Math.PI*2,r=Math.sqrt(rnd()),x=Math.cos(a)*r*rx,z=Math.sin(a)*r*rz;
      return [x,base+top*Math.sqrt(Math.max(0,1-r*r)),z];
    }
    function pick(values){return values[Math.floor(rnd()*values.length)];}
    const riceBase=standard(0xe4d8b8),beanBase=standard(0x70452b);
    const whiteGrain=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.82});
    const beanMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.55});
    function makeRice(g){
      ellipsoid(g,riceBase,0,.12,0,.72,.27,.58);
      scatter(g,grainGeo,whiteGrain,260,()=>({p:moundPoint(.69,.56,.13,.26),s:[.075,.028,.03],r:[(rnd()-.5)*.5,rnd()*Math.PI,(rnd()-.5)*.6],c:pick([0xfff7df,0xf4e9cc,0xfff9ea,0xece1c6])}));
    }
    function makeBeans(g){
      ellipsoid(g,beanBase,0,.12,0,.72,.25,.58);
      scatter(g,grainGeo,beanMat,115,()=>({p:moundPoint(.68,.53,.14,.24),s:[.085,.045,.055],r:[rnd()*.6,rnd()*6.28,rnd()*.5],c:pick([0x552c1e,0x69341f,0x854829,0x4e271a])}));
      scatter(g,grainGeo,whiteGrain,105,()=>({p:moundPoint(.68,.53,.16,.25),s:[.028,.022,.024],r:[0,rnd()*6.28,0],c:pick([0xd6ae70,0xb58b51,0x75954b,0x89a653])}));
    }
    function makeSalad(g){
      scatter(g,new THREE.BoxGeometry(1,1,1),whiteGrain,100,()=>{
        const a=rnd()*6.28,r=Math.sqrt(rnd()),x=Math.cos(a)*r*.66,z=Math.sin(a)*r*.52;
        return {p:[x,.10+rnd()*.18+(1-r)*.12,z],s:[.13+rnd()*.07,.11+rnd()*.07,.13+rnd()*.07],r:[rnd()*.4,rnd()*6.28,rnd()*.4],c:pick([0xd84932,0xf16945,0xf6e4c7,0xfff1dc,0x6c9b43,0x89ad54])};
      });
    }
    const cassavaMat=standard(0xf1ce6c,.69),goldMat=standard(0xc28b37);
    function makeCassava(g){
      const profile=[[0,-.39],[.14,-.39],[.19,-.34],[.2,.31],[.16,.39],[0,.39]];
      const geo=new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),16);
      [[-.3,-.18,.2],[.28,-.13,.2],[-.23,.22,.27],[.34,.23,.2]].forEach(([x,z,y],i)=>{
        const piece=new THREE.Group();g.add(piece);piece.position.set(x,y,z);piece.rotation.y=[.18,-.32,-.2,.3][i];
        const m=mesh(geo,cassavaMat,piece);m.rotation.z=Math.PI/2;
        ellipsoid(piece,goldMat,0,.17,.08,.22,.016,.026);
      });
    }
    const meatTex=texture(128,(ctx,n)=>{
      const g=ctx.createLinearGradient(0,0,n,n);g.addColorStop(0,'#e1a05c');g.addColorStop(.5,'#a3542d');g.addColorStop(1,'#67321d');
      ctx.fillStyle=g;ctx.fillRect(0,0,n,n);
      for(let i=0;i<600;i++){ctx.fillStyle=pick(['#ba7442','#713b23','#d28b51','#8d4726']);ctx.globalAlpha=.35;ctx.fillRect(rnd()*n,rnd()*n,1+rnd()*3,1+rnd()*3);}
      ctx.globalAlpha=.7;ctx.strokeStyle='#59291c';ctx.lineWidth=5;
      for(let x=-n;x<n*2;x+=33){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+n*.5,n);ctx.stroke();}
      ctx.globalAlpha=1;
    });
    const meatMat=new THREE.MeshStandardMaterial({map:meatTex,roughness:.61});
    const wood=standard(0xc49354,.8);
    function makeSkewer(g){
      const rod=mesh(new THREE.CylinderGeometry(.025,.032,3.75,10),wood,g);rod.rotation.z=Math.PI/2;rod.position.y=.2;
      const geo=new THREE.SphereGeometry(1,16,12),pos=geo.attributes.position;
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
        const shape=v=>Math.sign(v)*Math.pow(Math.abs(v),.53);
        pos.setXYZ(i,shape(x),shape(y),shape(z));
      }
      geo.computeVertexNormals();
      for(let i=0;i<5;i++){
        const m=mesh(geo,meatMat,g);m.position.set(-1.22+i*.57,.23,0);
        m.scale.set(.28,.22+rnd()*.035,.24+rnd()*.035);m.rotation.set(rnd()*.2,rnd()*.2,(rnd()-.5)*.17);
      }
    }
    const canLabel=texture(256,(ctx,n)=>{
      const g=ctx.createLinearGradient(0,0,n,0);g.addColorStop(0,'#831e18');g.addColorStop(.26,'#df3929');g.addColorStop(.48,'#fa6545');g.addColorStop(.72,'#c82b21');g.addColorStop(1,'#831e18');
      ctx.fillStyle=g;ctx.fillRect(0,0,n,n);
      ctx.strokeStyle='#f6bd78';ctx.lineWidth=5;ctx.globalAlpha=.8;
      for(let y of [42,188]){ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(70,y-25,180,y+22,n,y-8);ctx.stroke();}
      ctx.globalAlpha=1;
    });
    const metal=new THREE.MeshStandardMaterial({color:0xc8c9c5,metalness:.72,roughness:.3});
    const redCan=new THREE.MeshStandardMaterial({map:canLabel,metalness:.25,roughness:.3});
    function makeCan(g){
      const profile=[[0,.015],[.27,.015],[.33,.07],[.37,.19],[.37,1.24],[.32,1.36],[.31,1.4],[0,1.4]];
      mesh(new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),40),metal,g);
      const label=mesh(new THREE.CylinderGeometry(.373,.373,1.01,40,1,true),redCan,g);label.position.y=.715;
      const top=mesh(new THREE.TorusGeometry(.305,.026,8,40),metal,g);top.rotation.x=Math.PI/2;top.position.y=1.41;
      const tab=mesh(new THREE.TorusGeometry(.105,.022,8,24),metal,g);tab.rotation.x=Math.PI/2;tab.scale.x=.7;tab.position.set(.035,1.425,0);
    }
    const builders={rice:makeRice,beans:makeBeans,salad:makeSalad,cassava:makeCassava,can:makeCan};
    const skewer=new THREE.Group();
    makeSkewer(skewer);
    // At most four sides, five identical skewers and one can. Reuse their GPU buffers.
    const models=new Map(),records=new Map();
    function modelFor(id,kind){
      if(!models.has(id)){
        const model=kind==='skewer'?skewer.clone():new THREE.Group();
        if(kind!=='skewer')builders[kind](model);
        models.set(id,model);
      }
      return models.get(id);
    }
    let lastSpec=summarize([]),height=5;
    function pose(piece,spec){
      const y=spec.hasFood ? .52 : .14;
      const places={rice:[-.84,.15,-.83],beans:[.84,.15,-.83],salad:[-.84,.15,.83],cassava:[.84,.15,.83],can:[3.16,.02,-.12]};
      if(piece.kind==='skewer')return {p:[-.10*piece.offset,y,.55*piece.offset],r:-.18};
      return {p:places[piece.kind],r:0};
    }
    function resize(){
      const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight),aspect=w/h;
      height=Math.max(4.5,(lastSpec.drinks?6.65:5.6)/aspect);
      camera.left=-height*aspect/2;camera.right=height*aspect/2;camera.top=height/2;camera.bottom=-height/2;
      camera.updateProjectionMatrix();renderer.setSize(w,h,false);
    }
    function update(spec){
      lastSpec=spec;
      for(const [id,record] of records){
        if(!spec.pieces.has(id)&&!record.leaving){record.leaving=true;record.started=performance.now();}
      }
      for(const [id,piece] of spec.pieces){
        const target=pose(piece,spec),existing=records.get(id);
        if(existing){
          existing.target=target;
          if(existing.leaving){existing.leaving=false;existing.started=performance.now();}
          continue;
        }
        const object=modelFor(id,piece.kind);
        // Keep the can beside the rim while the customer rotates the plate.
        (piece.kind==='can'?scene:root).add(object);
        object.position.set(target.p[0],target.p[1]+(reduced?0:1.1),target.p[2]);object.rotation.y=target.r;
        object.scale.setScalar(reduced?1:.84);
        records.set(id,{object,target,started:performance.now()+(piece.delay||0),leaving:false});
      }
      resize();
    }
    function render(angle,tilt,dt,now){
      let moving=false;
      root.rotation.y=angle;root.rotation.x=tilt;
      const targetX=lastSpec.drinks ? -.5 : 0;
      root.position.x+=(targetX-root.position.x)*(reduced?1:1-Math.exp(-10*dt));
      if(Math.abs(targetX-root.position.x)>.002)moving=true;
      for(const [id,record] of records){
        const {object,target}=record,elapsed=Math.max(0,now-record.started);
        object.visible=reduced||now>=record.started;
        if(id==='can')target.p[0]=3.16+root.position.x;
        if(record.leaving){
          const t=reduced?1:Math.min(1,elapsed/240);
          object.scale.setScalar(Math.max(.001,1-t));object.position.y=target.p[1]+t*.35;
          if(t>=1){object.removeFromParent();records.delete(id);}
          else moving=true;
          continue;
        }
        const t=reduced?1:Math.min(1,elapsed/480);
        const drop=Math.min(1,t/.7),bounce=Math.sin(Math.PI*(t-.7)/.3);
        const lift=t<.7 ? 1.1*(1-drop*drop) : .075*bounce;
        const factor=reduced?1:1-Math.exp(-12*dt);
        object.position.x+=(target.p[0]-object.position.x)*factor;
        object.position.z+=(target.p[2]-object.position.z)*factor;
        object.position.y=target.p[1]+lift;object.rotation.y=target.r;
        object.scale.setScalar(.84+.16*drop);
        if(t<1||Math.abs(object.position.x-target.p[0])+Math.abs(object.position.z-target.p[2])>.005)moving=true;
      }
      renderer.render(scene,camera);return moving;
    }
    update(current);
    viewport.appendChild(canvas);fallback.holder.hidden=true;
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();useFallback();
    });
    return {resize,update,render};
  }
  import('https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js')
    .then(THREE=>{
      try{scene3d=createScene(THREE);requestDraw();}
      catch(error){fallback.holder.hidden=false;requestDraw();}
    })
    .catch(()=>{fallback.holder.hidden=false;requestDraw();});
})();
