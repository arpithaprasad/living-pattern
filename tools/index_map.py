# indexmap.py — assign every pixel of each design's artwork to the stroke (or dab) it belongs to,
# so tracing a stroke reveals exactly its own pixels: no stubs from crossing lines, no dot halos.
import json, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree
from skimage.measure import label, regionprops
D=json.load(open('/tmp/des/designs.json'))
N=512
ART={'kambi':'kambi','kambi_full':'kambi','sikku':'sikku','floral':'floral','circle':'circle','panel':'panel','dancer':None}
KOLAM={'kambi','kambi_full','sikku','floral'}
def art_mask(name):
    if name=='dancer':
        im=Image.open('/tmp/des/sym/circle.png'); S=im.size[0]; half=0.5*0.24/0.78
        im=im.crop((int((0.5-half)*S),int((0.24-half)*S),int((0.5+half)*S),int((0.24+half)*S)))
    else: im=Image.open(f'/tmp/des/sym/{ART[name]}.png')
    return np.asarray(im.convert('L').resize((N,N),Image.LANCZOS)).astype(float)/255
report={}
for name,d in D.items():
    a=art_mask(name); m=a>0.35
    # dots: small round blobs (drawn separately in the app)
    lab=label(m); dotpix=np.zeros_like(m); dot_r=[]
    w=d['w']*N
    for r in regionprops(lab):
        h,wd=r.bbox[2]-r.bbox[0],r.bbox[3]-r.bbox[1]
        if r.area<(w*w*12) and max(h,wd)<w*5 and r.eccentricity<0.8:
            dotpix[lab==r.label]=True; dot_r.append(np.sqrt(r.area/np.pi)/N)
    line=m&~dotpix
    # task order exactly as craft.js builds it
    taps=d.get('taps',[]); strokes=d['strokes']
    order=([('tap',t) for t in taps]+[('line',s) for s in strokes]) if name not in KOLAM else ([('line',s) for s in strokes]+[('tap',t) for t in taps])
    P=[]; T=[]; F=[]
    for ti,(kind,it) in enumerate(order):
        if kind!='line': continue
        for path in [it['pts']]+it['copies']:
            n=len(path)
            # densify to ~1px spacing so nearest-point lookup is exact
            pp=np.array(path)*N
            seg=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pp,axis=0),axis=1))]
            tt=np.arange(0,seg[-1]+0.5,0.7)
            xs=np.interp(tt,seg,pp[:,0]); ys=np.interp(tt,seg,pp[:,1]); fr=np.interp(tt,seg,np.linspace(0,1,n))
            P+=list(zip(xs,ys)); T+=[ti]*len(xs); F+=list(fr)
    for path in d['details']:
        pp=np.array(path)*N
        if len(pp)<2: continue
        seg=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pp,axis=0),axis=1))]; tt=np.arange(0,seg[-1]+0.5,0.7)
        P+=list(zip(np.interp(tt,seg,pp[:,0]),np.interp(tt,seg,pp[:,1]))); T+=[255]*len(tt); F+=[1.0]*len(tt)
    P=np.array(P); T=np.array(T); F=np.array(F)
    ys,xs=np.nonzero(line)
    R=np.full((N,N),255,np.uint8); G=np.full((N,N),255,np.uint8); B=np.full((N,N),255,np.uint8); A=np.zeros((N,N),np.uint8)
    if len(P):
        tsk=T!=255
        Pt,Tt,Ft=P[tsk],T[tsk],F[tsk]; Pd=P[~tsk]
        R[ys,xs]=255; G[ys,xs]=254; A[ys,xs]=255
        if len(Pt):
            tree=cKDTree(Pt); dist,idx=tree.query(np.c_[xs,ys],k=60); dmin=dist[:,0]
            cand_t=np.where(dist<=dmin[:,None]+1.2, Tt[idx], 999); best=np.argmin(cand_t,axis=1)
            tsel=Tt[idx[np.arange(len(xs)),best]]; fsel=Ft[idx[np.arange(len(xs)),best]]
            dd=cKDTree(Pd).query(np.c_[xs,ys])[0] if len(Pd) else np.full(len(xs),1e9)
            # a real stroke owns the pixel unless a detail line is clearly closer
            own=(dmin<=dd+2.0)|(dmin<w*0.75)
            own&=dmin<=max(3,w*1.6)
            # kolam: short joining pieces belong to the nearest stroke, so no gaps open up while tracing
            if name in KOLAM: own|=dmin<=max(4,w*3.0)
            R[ys[own],xs[own]]=tsel[own]; G[ys[own],xs[own]]=np.clip(np.round(fsel[own]*254),0,254).astype(np.uint8)
            # crossings: a second stroke within the line width also owns the pixel
            other=np.where((dist<=w*0.5+0.5)&(Tt[idx]!=tsel[:,None]), Tt[idx], 999).min(axis=1)
            sec=own&(other<999)
            B[ys[sec],xs[sec]]=other[sec].astype(np.uint8)
    # dabs: everything inside the shape belongs to that tap (revealed only when done)
    img=Image.new('L',(N,N),0)
    for ti,(kind,it) in enumerate(order):
        if kind!='tap': continue
        for poly in [it['poly']]+it['copies']:
            mm=Image.new('L',(N,N),0); ImageDraw.Draw(mm).polygon([(x*N,y*N) for x,y in poly],fill=1)
            core=np.asarray(mm).astype(bool)
            ring=ndimage.binary_dilation(core,iterations=2)&m&~core
            # the shape owns its inside; around its edge, a pixel already owned by a line stays with that line
            ring&=~((A>0)&(R<255)&(G<255))
            mm=(core&m)|ring
            R[mm]=ti; G[mm]=255; A[mm]=255
    # auto fills (panel details) stay 255
    Image.fromarray(np.dstack([R,G,B,A]),'RGBA').save(f'/home/claude/living-pattern/assets/index/{name}.png',optimize=True)
    d['dotR']=round(float(np.median(dot_r)) if dot_r else 0.01,4)
    # symmetry check: how far traced strokes and their copies sit from the artwork's lines
    dtl=ndimage.distance_transform_edt(~line)
    devs=[]
    for kind,it in order:
        if kind!='line': continue
        for path in [it['pts']]+it['copies']:
            pp=np.clip((np.array(path)*N).astype(int),0,N-1); devs+=list(dtl[pp[:,1],pp[:,0]])
    owned=(A>0)&(R<255)
    report[name]={'tasks':len(order),'copy_dev_px_mean':round(float(np.mean(devs)),2) if devs else None,'copy_dev_px_p95':round(float(np.percentile(devs,95)),2) if devs else None,'pixels_owned_by_tasks':round(float(owned.sum()/max(1,(A>0).sum())),2),'dotR':d['dotR']}
json.dump(D,open('/tmp/des/designs.json','w'),separators=(',',':'))
for k,v in report.items(): print(k,v)
