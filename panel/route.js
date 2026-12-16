// Use the center line for unobstructed spokes. For other routes search the
// small grid formed by the orbit's edges. Only the first six nodes float.
export function radialRoute(a,b,orbit,width,side) {
  const dx=b.x-a.x,dy=b.mid-a.mid
  const port=(n,sign)=>{
    const k=sign/Math.max(Math.abs(dx)/(n.right-n.x),Math.abs(dy)/(n.bottom-n.mid))
    return [n.x+k*dx,n.mid+k*dy]
  }
  const inside=(x,y,n)=>x>n.left-1&&x<n.right+1&&y>n.top-1&&y<n.bottom+1
  const floor=Math.max(...orbit.map(n=>n.bottom))
  const gutter=side || b.top-floor>80
  const dest=b.orbit?[b.x,b.mid]:[gutter?(side?5:width-5):b.x,floor+10]
  const begin=port(a,1),finish=port(b,-1)
  if(!side && b.orbit && !orbit.some(n=>{
    if (n===a || n===b) return false
    for(let i=0;i<=40;i++) if(inside(a.x+dx*i/40,a.mid+dy*i/40,n))return true
    return false
  })) return 'M'+begin+' L'+finish
  const tail=b.orbit?'':' V'+(b.top-(side?9:16))+' H'+b.x+' V'+b.top
  if(!a.orbit)return ''
  const lanes=(axis,lo,hi,limit)=>[...new Set([4,limit-4,dest[axis],...orbit.flatMap(n=>[n[lo]-2,n[hi]+2,axis?n.mid:n.x])])].sort((l,r)=>l-r)
  const xs=lanes(0,'left','right',width),ys=lanes(1,'top','bottom',Math.max(...orbit.map(n=>n.bottom))+12)
  const obstacles=orbit.filter(n=>n!==a&&n!==b)
  const queue=[[xs.indexOf(a.x),ys.indexOf(a.mid),null]],seen=new Set()
  for(let k=0;k<queue.length;k++){
    const [i,j,parent]=queue[k], x=xs[i],y=ys[j]
    if (x===dest[0] && y===dest[1]) {
      const line=[[x,y]]
      for(let p=parent;p;p=p[2])line.unshift([xs[p[0]],ys[p[1]]])
      // Trim inside the start/end nodes and intersect the real card boundary.
      const trim=n=>{
        while(line.length>1 && inside(...line[1],n))line.shift()
        const [x,y]=line[1]
        line[0]=[Math.min(n.right,Math.max(n.left,x)),Math.min(n.bottom,Math.max(n.top,y))]
      }
      trim(a)
      if (b.orbit) {line.reverse();trim(b);line.reverse()}
      return 'M'+line.map(([u,v])=>u+' '+v).join(' L')+tail
    }
    for(const [u,v] of [[i-1,j],[i+1,j],[i,j+1],[i,j-1]]){
      if(xs[u]===undefined||ys[v]===undefined||seen.has(u+','+v)) continue
      if(obstacles.some(n=>inside(xs[u],ys[v],n)||inside((x+xs[u])/2,(y+ys[v])/2,n))) continue
      seen.add(u+','+v)
      queue.push([u,v,queue[k]])
    }
  }
  return ''
}
