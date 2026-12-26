// Room around the body. Walls, doors and tall furniture near it, and how far
// away they are in one direction, from the same volumes the walker meets.
const {abs,min,max}=Math

export class Space{
  constructor(world){this.world=world;this.list=[];this.count=0}
  // Keep what stands within `far` of a point and somewhere between two heights.
  gather(x,z,low,high,far=.8){
    let n=0
    for(const b of this.world?.blocks??[]){
      if(abs(x-b.x)>far+b.dx||abs(z-b.z)>far+b.dz||b.y-b.half>=high||b.y+b.half<=low)continue
      this.list[n++]=b
    }
    this.count=n
  }
  // Distance from a point to the first face along a level direction.
  reach(x,z,ux,uz,far=.8){
    let best=far
    for(let i=0;i<this.count;i++){
      const b=this.list[i],dx=x-b.x,dz=z-b.z
      const px=dx*b.c-dz*b.s,pz=dx*b.s+dz*b.c,vx=ux*b.c-uz*b.s,vz=ux*b.s+uz*b.c
      let from=-9,to=9
      if(abs(vx)>1e-6){const k=(-b.a-px)/vx,l=(b.a-px)/vx;from=max(from,min(k,l));to=min(to,max(k,l))}
      else if(abs(px)>b.a)continue
      if(abs(vz)>1e-6){const k=(-b.b-pz)/vz,l=(b.b-pz)/vz;from=max(from,min(k,l));to=min(to,max(k,l))}
      else if(abs(pz)>b.b)continue
      if(from<=to&&to>0&&from<best)best=max(0,from)
    }
    return best
  }
}
