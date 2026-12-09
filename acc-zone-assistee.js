/* Zone manipulable : aucune écriture des données des sites ou des boucles. */
(() => {
  'use strict';
  const G=window.DemoZoneGeometry;
  const electricStyle=document.createElement('style');
  electricStyle.textContent=`
    .acc-electric-pulse,.acc-electric-halo,.acc-electric-spark{fill:none;pointer-events:none;stroke-linecap:round;stroke-linejoin:round}
    /* Le contour entier en pointillés défile sur une zone fixe. */
    .acc-electric-halo{stroke:#16baf0;opacity:.5;filter:blur(2.2px)}
    .acc-electric-pulse{stroke:#e0faff;opacity:1;filter:drop-shadow(0 0 2px #009ee8)}
    .acc-electric-spark{display:none}
    .acc-flow-segment{animation:acc-flow-circuit 24s linear infinite}
    @keyframes acc-flow-circuit{from{stroke-dashoffset:0}to{stroke-dashoffset:-1000}}
    @media(prefers-reduced-motion:reduce){.acc-flow-segment{animation:none;opacity:0}}
  `;
  document.head.append(electricStyle);
  class AccAssistedZone {
    constructor(map,onStatus,options={}){
      this.map=map;this.onStatus=onStatus;this.handles=[];this.signature='';this.readOnly=Boolean(options.readOnly);this.showHandles=options.showHandles!==false;this.skipClickUntil=0;
      const pane=map.getPane('accAssistedZone')||map.createPane('accAssistedZone');pane.style.zIndex='350';
      this.renderer=L.svg({pane:'accAssistedZone'});
      this.group=L.layerGroup().addTo(map);
      this.down=e=>this.start(e,null);
      if(!this.readOnly){
        map.getContainer().addEventListener('pointerdown',this.down,true);
        window.addEventListener('pointermove',e=>this.move(e),{passive:false});
        window.addEventListener('pointerup',e=>this.end(e));window.addEventListener('pointercancel',e=>this.end(e));
        window.addEventListener('blur',()=>this.end());
      }
      this.onZoom=()=>{if(this.shape)this.draw();};map.on?.('zoomend',this.onZoom);
      this.reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
      this.onMotion=()=>{this.stopWave();if(this.shape)this.draw();};this.reducedMotion?.addEventListener?.('change',this.onMotion);
    }
    update(pins,limit,color,nearSite){
      this.nearSite=nearSite;
      const signature=JSON.stringify([pins.map(p=>[p.id,p.lat,p.lon]),limit]);
      if(signature!==this.signature){
        this.end();this.stopWave();this.signature=signature;this.group.clearLayers();this.polygon=null;this.reference=null;this.pulse=null;this.halo=null;this.spark=null;this.invalidLine=null;this.handles=[];this.shape=null;this.invalidPins=pins;
        if(pins.length&&G.diameter(pins).metres<=limit){
          const origin={lat:pins.reduce((s,p)=>s+p.lat,0)/pins.length,lon:pins.reduce((s,p)=>s+p.lon,0)/pins.length};
          this.shape=G.make(pins,limit,G.projection(origin));
        }
      }
      this.color=color;this.draw();
    }
    draw(){
      if(!this.shape){
        if(!this.invalidLine&&this.invalidPins?.length>1){
          this.invalidLine=L.polyline(this.invalidPins.map(p=>[p.lat,p.lon]),{renderer:this.renderer,pane:'accAssistedZone',color:'#c0392b',weight:2,dashArray:'6 6',interactive:false}).addTo(this.group);
        }
        return;
      }
      const ll=G.ring(this.shape).map(p=>[p.lat,p.lon]);
      if(!this.polygon)this.polygon=L.polygon(ll,{renderer:this.renderer,pane:'accAssistedZone',color:this.color,weight:0,fillColor:this.color,fillOpacity:.19,interactive:true,bubblingMouseEvents:false}).addTo(this.group);
      else this.polygon.setLatLngs(ll).setStyle({color:this.color,fillColor:this.color});
      const contour=this.electricContour(ll);
      if(!this.reference)this.reference=L.polyline(contour,{renderer:this.renderer,pane:'accAssistedZone',color:this.color,weight:1,opacity:0,interactive:false}).addTo(this.group);
      else this.reference.setLatLngs(contour).setStyle({color:this.color});
      if(!this.pulse){
        this.halo=L.polyline(contour,{renderer:this.renderer,pane:'accAssistedZone',smoothFactor:0,color:this.color,weight:5,className:'acc-electric-halo',interactive:false}).addTo(this.group);
        this.pulse=L.polyline(contour,{renderer:this.renderer,pane:'accAssistedZone',smoothFactor:0,color:this.color,weight:2.2,className:'acc-electric-pulse',interactive:false}).addTo(this.group);
        this.spark=L.polyline(contour,{renderer:this.renderer,pane:'accAssistedZone',smoothFactor:0,color:this.color,weight:1.5,className:'acc-electric-spark',interactive:false}).addTo(this.group);
        for(const line of [this.halo,this.pulse,this.spark])line.getElement()?.setAttribute('pathLength','1000');
      }else {for(const line of [this.halo,this.pulse,this.spark])line.setLatLngs(contour).setStyle({color:this.color});}
      this.halo.getElement()?.style.setProperty('--acc-electric-color',this.color);
      if(!this.readOnly&&this.showHandles&&!this.handles.length)for(const index of [0,4,8,12]){
        const p=this.shape.project.inverse(this.shape.free[index]);
        const marker=L.marker([p.lat,p.lon],{icon:L.divIcon({className:'acc-zone-handle',html:'↔',iconSize:[26,26],iconAnchor:[13,13]}),zIndexOffset:1800,bubblingMouseEvents:false}).addTo(this.group);
        const el=marker.getElement();el.setAttribute('role','button');el.setAttribute('aria-label','Déformer la zone de la boucle — poignée '+(index/4+1));
        el.addEventListener('pointerdown',e=>this.start(e,index));
        el.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});
        el.addEventListener('keydown',e=>{
          const d={ArrowLeft:{x:-150,y:0},ArrowRight:{x:150,y:0},ArrowUp:{x:0,y:150},ArrowDown:{x:0,y:-150}}[e.key];
          if(d&&this.shape){e.preventDefault();const f=G.move(this.shape,this.shape.free,d,index);this.draw();this.notify(f);}
        });
        marker.zoneIndex=index;this.handles.push(marker);
      }
      this.handles.forEach(m=>{const p=this.shape.project.inverse(this.shape.free[m.zoneIndex]);m.setLatLng([p.lat,p.lon]);m.getElement().style.borderColor=this.color;});
      this.startWave();
    }
    electricContour(ll){
      return ll.concat([ll[0]]);
    }
    startWave(){
      for(const line of [this.halo,this.pulse]){
        const path=line?.getElement();if(!path)continue;
        path.setAttribute('pathLength','1000');
        path.setAttribute('stroke-dasharray','12 8');
        path.classList.add('acc-flow-segment');
      }
    }
    stopWave(){
      // Native SVG/CSS animation needs no animation-frame loop or timer.
      for(const line of [this.halo,this.pulse])line?.getElement()?.classList.remove('acc-flow-segment');
    }
    start(e,index){
      if(this.readOnly||!this.shape||e.button>0||this.drag)return;
      if(index===null&&e.target.closest?.('.leaflet-marker-icon,.leaflet-control,.leaflet-popup'))return;
      const ll=this.map.mouseEventToLatLng(e),point={lat:ll.lat,lon:ll.lng};
      if(index===null&&(!G.contains(this.shape,point)||this.nearSite?.(point)))return;
      e.preventDefault();e.stopPropagation();
      this.drag={pointer:e.pointerId,index,start:this.shape.project.forward(point),free:this.shape.free.map(p=>({...p})),moved:false,map:this.map.dragging.enabled(),touch:this.map.touchZoom.enabled()};
      this.map.dragging.disable();this.map.touchZoom.disable();
      try{e.target.setPointerCapture(e.pointerId);}catch(error){}
    }
    move(e){
      const d=this.drag;if(!d||d.pointer!==e.pointerId||!this.shape)return;
      e.preventDefault();
      const ll=this.map.mouseEventToLatLng(e),p=this.shape.project.forward({lat:ll.lat,lon:ll.lng});
      if(Math.hypot(p.x-d.start.x,p.y-d.start.y)>3)d.moved=true;
      const f=G.move(this.shape,d.free,{x:p.x-d.start.x,y:p.y-d.start.y},d.index);
      this.draw();this.notify(f);
    }
    notify(f){this.onStatus(f<.999?'Limite atteinte : les acteurs restent inclus et la zone ne peut pas dépasser '+(this.shape.limit/1000)+' km entre ses extrémités.':'Zone déplacée ; les acteurs restent fixes.');}
    end(e){if(!this.drag||(e&&e.pointerId!==this.drag.pointer))return;if(this.drag.moved)this.skipClickUntil=performance.now()+500;if(this.drag.map)this.map.dragging.enable();if(this.drag.touch)this.map.touchZoom.enable();this.drag=null;}
    clear(){this.end();this.stopWave();this.group.clearLayers();this.shape=null;this.polygon=null;this.reference=null;this.pulse=null;this.halo=null;this.spark=null;this.invalidLine=null;this.invalidPins=[];this.handles=[];this.signature='';}
    destroy(){this.clear();this.group.remove?.();this.renderer.remove?.();this.map.off?.('zoomend',this.onZoom);this.reducedMotion?.removeEventListener?.('change',this.onMotion);}
    reset(){this.signature='';}
    bounds(){return this.shape?L.latLngBounds(G.ring(this.shape).map(p=>[p.lat,p.lon])):null;}
  }
  window.AccAssistedZone=AccAssistedZone;
})();
