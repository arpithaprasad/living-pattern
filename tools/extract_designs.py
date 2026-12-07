# extract.py — turn each vector (white art on black) into a traceable design:
# strokes (centre-lines), fills (solid shapes), dots, colour regions, with symmetry copies.
import json, math, sys
import numpy as np
from PIL import Image
from scipy import ndimage
from skimage.morphology import skeletonize, disk, opening as binary_opening
from skimage.measure import find_contours, label, regionprops
D='/tmp/claude-tool-results/6bdf5e06-2ce1-5041-b17c-3393708ae16e/mcp-Figma-blob-'
SRC={'kambi':D+'1796660505548-fxbtcf-f357b5a2.png','sikku':D+'1796660503841-89hkgt-4cd34881.png',
     'floral':D+'1796660506801-44ttby-e72b8866.png','circle':D+'1796660508138-1wydi6-1b3bb4d9.png','panel':D+'1796660510215-5erjji-d2cdd87e.png'}

def rot(a):
    c,s=math.cos(a),math.sin(a); return np.array([[c,-s],[s,c]])
MX=np.array([[-1,0],[0,1]]); MY=np.array([[1,0],[0,-1]])
def group(kind,n=4):
    if kind=='C': return [rot(2*math.pi*k/n) for k in range(n)]
    if kind=='D2': return [np.eye(2),MX,MY,rot(math.pi)]
    return [np.eye(2)]

def in_domain(x,y,spec):
    # x,y relative to centre (y down)
    kind,n,a0=spec['kind'],spec.get('n',1),spec.get('a0',0)
    if kind=='none': return True
    if kind=='D2': return x>=0 and y<=0
    a=(math.atan2(y,x)-a0+math.pi/n)%(2*math.pi)
    return a < 2*math.pi/n

def walk_skeleton(sk):
    """skeleton pixels -> list of polylines, pairing branches at junctions by straightest continuation"""
    H,W=sk.shape
    pts=set(zip(*np.nonzero(sk)))
    nb=lambda p:[(p[0]+dy,p[1]+dx) for dy in (-1,0,1) for dx in (-1,0,1) if (dy or dx) and (p[0]+dy,p[1]+dx) in pts]
    deg={p:len(nb(p)) for p in pts}
    nodes={p for p in pts if deg[p]!=2}
    # cluster junction pixels
    edges=[]; seen=set()
    for s in nodes:
        for q in nb(s):
            if (s,q) in seen: continue
            path=[s,q]; seen.add((s,q)); prev,cur=s,q
            while cur not in nodes:
                nxt=[r for r in nb(cur) if r!=prev and r not in path[-3:]]
                if not nxt: break
                prev,cur=cur,nxt[0]; path.append(cur)
            seen.add((path[-1],path[-2]) if len(path)>1 else None)
            edges.append(path)
    # loops with no nodes
    used=set(p for e in edges for p in e)
    rest=pts-used
    while rest:
        s=rest.pop(); path=[s]; prev=None; cur=s
        while True:
            nxt=[r for r in nb(cur) if r!=prev and r in rest]
            if not nxt: break
            prev,cur=cur,nxt[0]; rest.discard(cur); path.append(cur)
        if len(path)>4: path.append(path[0]); edges.append(path)
    # dedupe edges (each found from both ends)
    uniq={}; 
    for e in edges:
        k=(min(e[0],e[-1]),max(e[0],e[-1]),len(e))
        uniq.setdefault(k,e)
    edges=list(uniq.values())
    # pair at junctions: group edge ends by node cluster
    def cluster_key(p):
        return (p[0]//4,p[1]//4)
    ends={}
    for i,e in enumerate(edges):
        if e[0]==e[-1] and len(e)>4: continue
        for side in (0,1):
            p=e[0] if side==0 else e[-1]
            if deg.get(p,0)>=3: ends.setdefault(p,[]).append((i,side))
    # merge nearby junction pixels
    jkeys={}
    for p in list(ends):
        found=None
        for q in jkeys:
            if abs(q[0]-p[0])<=3 and abs(q[1]-p[1])<=3: found=q; break
        if found: jkeys[found]+=ends[p]
        else: jkeys[p]=list(ends[p])
    link={}
    def direction(i,side):
        e=edges[i]; seg=e[:8] if side==0 else e[-8:][::-1]
        a,b=np.array(seg[0],float),np.array(seg[-1],float); d=b-a; n=np.linalg.norm(d); return d/n if n else d
    for j,lst in jkeys.items():
        lst=[x for x in lst]; free=set(range(len(lst)))
        while len(free)>=2:
            best=None
            for a in free:
                for b in free:
                    if a>=b: continue
                    da,db=direction(*lst[a]),direction(*lst[b])
                    score=np.dot(da,db)  # outgoing directions: straight continuation => -1
                    if best is None or score<best[0]: best=(score,a,b)
            _,a,b=best; free-={a,b}
            link[lst[a]]=lst[b]; link[lst[b]]=lst[a]
    # chain edges into strokes
    out=[]; done=set()
    for i,e in enumerate(edges):
        if i in done: continue
        if e[0]==e[-1] and len(e)>4: out.append(e); done.add(i); continue
        # go to one free end first
        start=(i,0); cur=start; visited=set()
        while cur in link and link[cur][0] not in visited and link[cur][0]!=i:
            visited.add(cur[0]); nxt=link[cur]; cur=(nxt[0],1-nxt[1])
        # now walk from cur
        chain=[]; ci,cs=cur; vis=set()
        while True:
            if ci in vis: break
            vis.add(ci); done.add(ci)
            seg=edges[ci] if cs==0 else edges[ci][::-1]
            chain+=seg if not chain else seg[1:]
            endkey=(ci,1-cs)
            if endkey in link:
                ni,ns=link[endkey]
                if ni in vis: break
                ci,cs=ni,ns
            else: break
        out.append(chain)
    return out

def rdp_resample(poly,step):
    p=np.array(poly,float)
    if len(p)<2: return p
    # smooth
    k=5
    if len(p)>k*2:
        pad=np.vstack([np.repeat(p[:1],k,0),p,np.repeat(p[-1:],k,0)])
        sm=np.array([pad[i:i+2*k+1].mean(0) for i in range(len(p))]); sm[0]=p[0]; sm[-1]=p[-1]; p=sm
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
    if d[-1]<step: return p[[0,-1]]
    t=np.arange(0,d[-1],step); t=np.r_[t,d[-1]]
    return np.c_[np.interp(t,d,p[:,0]),np.interp(t,d,p[:,1])]

def plen(p): return float(np.sum(np.linalg.norm(np.diff(p,axis=0),axis=1))) if len(p)>1 else 0.0

def process(name,spec):
    im=np.asarray(Image.open(SRC[name]).convert('L')).astype(float)/255
    S=im.shape[0]; m=im>0.5
    m[:3,:]=m[-3:,:]=m[:,:3]=m[:,-3:]=False
    dt=ndimage.distance_transform_edt(m)
    lab=label(m)
    sk0=skeletonize(m)
    w=2*np.median(dt[sk0]) if sk0.any() else 4   # stroke width (px)
    norm=lambda yx:[round(yx[1]/S,4),round(yx[0]/S,4)]
    c=np.array(spec.get('c',[0.5,0.5]))
    G=group(spec['kind'],spec.get('n',4))
    dots=[]; fills=[]; thin=np.zeros_like(m)
    for r in regionprops(lab):
        h,wd=r.bbox[2]-r.bbox[0],r.bbox[3]-r.bbox[1]
        if r.area< (w*w*12) and max(h,wd)<w*5 and r.eccentricity<0.8:   # a dot
            cy,cx=r.centroid; dots.append([cx/S,cy/S]); continue
        thin[lab==r.label]=True
    # fat (filled) parts: what survives an opening wider than a stroke
    fat=binary_opening(thin,disk(max(2,int(w*0.85)))) if spec.get('fills',True) else np.zeros_like(thin)
    fat=ndimage.binary_dilation(fat,iterations=1)&thin
    flab=label(fat)
    for r in regionprops(flab):
        if r.area<w*w*3: fat[flab==r.label]=False; continue
        cont=find_contours(np.pad(flab==r.label,1).astype(float),0.5)
        if not cont: continue
        cc=max(cont,key=len)-1
        fills.append([[x/S,y/S] for y,x in cc[::2]])
    lines=thin & ~ndimage.binary_dilation(fat,iterations=int(w*0.6)+1)
    sk=skeletonize(lines)
    # cut to the fundamental domain
    if spec['kind']!='none':
        ys,xs=np.nonzero(sk)
        for y,x in zip(ys,xs):
            if not in_domain(x/S-c[0],y/S-c[1],spec) and not (spec.get('core',0) and math.hypot(x/S-c[0],y/S-c[1])<spec['core']): sk[y,x]=False
    polys=walk_skeleton(sk)
    step=0.008
    strokes=[]
    for pl in polys:
        p=rdp_resample([[x/S,y/S] for y,x in pl],step)
        if len(p)<2: continue
        strokes.append(p)
    def transform(p,M,core=False):
        if core: return p
        return (np.array(p)-c)@M.T+c
    def is_core(p):
        return spec.get('core',0) and np.all(np.hypot(p[:,0]-c[0],p[:,1]-c[1])<spec['core'])
    traced=[]; details=[]
    Lmin=spec.get('Lmin',0.05)
    for p in strokes:
        core=is_core(p)
        copies=[] if core else [np.round(transform(p,M),4).tolist() for M in G[1:]]
        item={'pts':np.round(p,4).tolist(),'copies':copies,'closed':bool(np.linalg.norm(p[0]-p[-1])<0.01),'len':round(plen(p),3)}
        (traced if item['len']>=Lmin else details).append(item)
    # cap the number of traced strokes: longest first
    cap=spec.get('cap',14)
    traced.sort(key=lambda s:-s['len'])
    details+=traced[cap:]; traced=traced[:cap]
    # order: greedy nearest, starting from the top
    order=[]; rem=traced[:]
    cur=np.array([c[0],0])
    while rem:
        i=min(range(len(rem)),key=lambda i:min(np.linalg.norm(np.array(rem[i]['pts'][0])-cur),np.linalg.norm(np.array(rem[i]['pts'][-1])-cur)))
        s=rem.pop(i)
        if np.linalg.norm(np.array(s['pts'][-1])-cur)<np.linalg.norm(np.array(s['pts'][0])-cur):
            s['pts']=s['pts'][::-1]; s['copies']=[q[::-1] for q in s['copies']]
        order.append(s); cur=np.array(s['pts'][-1])
    # dots: in-domain representatives with copies (or all, for 'full')
    dot_items=[]
    if spec['kind']=='none':
        dot_items=[{'x':round(x,4),'y':round(y,4),'copies':[]} for x,y in dots]
    else:
        for x,y in dots:
            if in_domain(x-c[0],y-c[1],spec) or (spec.get('core') and math.hypot(x-c[0],y-c[1])<spec['core']):
                cps=[] if (spec.get('core') and math.hypot(x-c[0],y-c[1])<spec['core']) else [np.round((np.array([x,y])-c)@M.T+c,4).tolist() for M in G[1:]]
                dot_items.append({'x':round(x,4),'y':round(y,4),'copies':cps})
    # colour regions: enclosed background holes
    regions=[]
    if spec.get('regions'):
        bg=~m; bl=label(bg)
        for r in regionprops(bl):
            minr,minc,maxr,maxc=r.bbox
            if minr<=3 or minc<=3 or maxr>=S-3 or maxc>=S-3: continue
            if r.area<(S*0.012)**2 or r.area>(S*0.12)**2: continue
            cy,cx=r.centroid
            if not in_domain(cx/S-c[0],cy/S-c[1],spec): continue
            cont=find_contours(np.pad(bl==r.label,1).astype(float),0.5)
            cc=max(cont,key=len)-1
            poly=np.array([[x/S,y/S] for y,x in cc[::3]])
            regions.append({'poly':np.round(poly,4).tolist(),'copies':[np.round((poly-c)@M.T+c,4).tolist() for M in G[1:]],'cx':round(cx/S,4),'cy':round(cy/S,4)})
    # solid shapes: the ones in the domain become dabs (tap to paint), with symmetry copies
    taps=[]; auto_fills=[]
    for f in fills:
        P_=np.array(f); cx_,cy_=P_.mean(0)
        dx_,dy_=cx_-c[0],cy_-c[1]
        core=spec.get('core',0) and math.hypot(dx_,dy_)<spec['core']
        if spec['kind']=='none' or in_domain(dx_,dy_,spec) or core:
            area=0.5*abs(np.dot(P_[:,0],np.roll(P_[:,1],1))-np.dot(P_[:,1],np.roll(P_[:,0],1)))
            cps=[] if (core or spec['kind']=='none') else [np.round((P_-c)@M.T+c,4).tolist() for M in G[1:]]
            taps.append({'poly':np.round(P_,4).tolist(),'copies':cps,'x':round(cx_,4),'y':round(cy_,4),'area':area})
    taps.sort(key=lambda t:-t['area'])
    tcap=spec.get('tapcap',8)
    for t in taps[tcap:]: auto_fills.append(t['poly']); auto_fills+=t['copies']
    taps=taps[:tcap]
    for t in taps: t.pop('area')
    # details & auto fills cover the whole design (all copies), drawn at the end
    det_all=[]
    for d_ in details: det_all.append(d_['pts']); det_all+=d_['copies']
    out={'name':name,'w':round(w/S,4),'c':c.tolist(),'sym':spec['kind'],'n':spec.get('n',1),
         'strokes':[{k:v for k,v in s.items() if k!='len'} for s in order],
         'details':[[[round(a,4),round(b,4)] for a,b in p] for p in det_all],
         'fills':auto_fills,'taps':taps,
         'dots':dot_items,'regions':regions,'alldots':[[round(x,4),round(y,4)] for x,y in dots]}
    return out
SPECS={
  'kambi':{'kind':'C','n':4,'a0':0,'fills':False,'Lmin':0.04,'cap':12},
  'kambi_full':{'kind':'none','fills':False,'Lmin':0.05,'cap':16,'src':'kambi'},
  'sikku':{'kind':'C','n':4,'a0':0,'fills':False,'Lmin':0.04,'cap':12,'regions':True},
  'floral':{'kind':'D2','fills':False,'Lmin':0.05,'cap':12},
  'circle':{'kind':'C','n':12,'a0':-math.pi/2,'core':0.2,'Lmin':0.03,'cap':10,'tapcap':4},
  'dancer':{'kind':'C','n':12,'a0':-math.pi/2,'Lmin':0.012,'cap':8,'tapcap':4,'src':'circle','only_domain':True},
  'panel':{'kind':'C','n':4,'a0':-math.pi/2,'Lmin':0.06,'cap':10,'tapcap':8},
}
res={}
for k,spec in SPECS.items():
    src=spec.get('src',k); SRC.setdefault(k,SRC[src])
    d=process(k,spec); res[k]=d
    print(k,'w',d['w'],'strokes',len(d['strokes']),'details',len(d['details']),'taps',len(d['taps']),'fills',len(d['fills']),'dots',len(d['dots']),'/',len(d['alldots']),'regions',len(d['regions']))
json.dump(res,open('/tmp/des/designs.json','w'),separators=(',',':'))
