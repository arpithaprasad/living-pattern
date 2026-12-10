import json, numpy as np
from PIL import Image
from skimage.measure import find_contours, label, regionprops
src=open('extract.py').read().split('def walk_skeleton')[0]; exec(src)
SP={'kambi':{'kind':'C','n':4,'a0':0},'kambi_full':{'kind':'none'},'sikku':{'kind':'C','n':4,'a0':0},'floral':{'kind':'D2'}}
D=json.load(open('designs.json'))
def rings(maskc,S,step=2):
    cs=find_contours(np.pad(maskc,1).astype(float),0.5)
    cs=[c-1 for c in cs if len(c)>12]
    if not cs: return None,[]
    area=lambda c:(np.ptp(c[:,0])*np.ptp(c[:,1]))
    cs.sort(key=area,reverse=True)
    out=[np.array([[x/S,y/S] for y,x in c[::step]]) for c in cs]
    return out[0],[h for h,c in zip(out[1:],cs[1:]) if len(c)>60]
for name,spec in SP.items():
    im=np.asarray(Image.open('sym/%s.png'%('kambi' if name=='kambi_full' else name)).convert('L')).astype(float)/255
    S=im.shape[0]; m=im>0.5; G=group(spec['kind'],spec.get('n',4)) if spec['kind']!='none' else [np.eye(2)]
    bl=label(~m,connectivity=1); comps=[]
    for r in regionprops(bl):
        minr,minc,maxr,maxc=r.bbox
        if minr<=3 or minc<=3 or maxr>=S-3 or maxc>=S-3: continue      # the open ground outside the kolam
        if r.area<(S*0.009)**2: continue                                # too small to point at
        comps.append({'lab':r.label,'c':np.array([r.centroid[1]/S,r.centroid[0]/S]),'a':r.area})
    # group each space with its symmetry copies
    parent=list(range(len(comps)))
    def f(i):
        while parent[i]!=i: parent[i]=parent[parent[i]]; i=parent[i]
        return i
    C=np.array([q['c'] for q in comps])
    for i,q in enumerate(comps):
        for M in G[1:]:
            p=(q['c']-0.5)@M.T+0.5; d=np.linalg.norm(C-p,axis=1); j=int(d.argmin())
            if d[j]<0.012 and abs(comps[j]['a']-q['a'])<0.25*q['a']: parent[f(i)]=f(j)
    orbits={}
    for i in range(len(comps)): orbits.setdefault(f(i),[]).append(i)
    regions=[]
    for mem in orbits.values():
        polys=[rings(bl==comps[i]['lab'],S) for i in mem]
        (P0,H0)=polys[0]
        from scipy import ndimage
        mm=bl==comps[mem[0]]['lab']; dtm=ndimage.distance_transform_edt(mm); ay,ax=np.unravel_index(dtm.argmax(),dtm.shape)
        regions.append({'poly':np.round(P0,4).tolist(),'holes':[np.round(h,4).tolist() for h in H0],
            'copies':[np.round(p,4).tolist() for p,h in polys[1:]],'copyHoles':[[np.round(x,4).tolist() for x in h] for p,h in polys[1:]],
            'cx':round(ax/S,4),'cy':round(ay/S,4)})
    D[name]['regions']=regions; print(name,'spaces',len(comps),'regions',len(regions))
json.dump(D,open('designs.json','w'),separators=(',',':'))
