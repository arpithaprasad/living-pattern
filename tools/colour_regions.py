import json, math, numpy as np
from PIL import Image
from skimage.measure import find_contours, label, regionprops
src=open('extract.py').read().split('def walk_skeleton')[0]; exec(src)
SP={'kambi':{'kind':'C','n':4,'a0':0},'kambi_full':{'kind':'none'},'sikku':{'kind':'C','n':4,'a0':0},'floral':{'kind':'D2'}}
D=json.load(open('designs.json'))
for name,spec in SP.items():
    im=np.asarray(Image.open('sym/%s.png'%('kambi' if name=='kambi_full' else name)).convert('L')).astype(float)/255
    S=im.shape[0]; m=im>0.5; c=np.array([0.5,0.5]); G=group(spec['kind'],spec.get('n',4))
    bl=label(~m, connectivity=1); regions=[]
    for r in regionprops(bl):
        minr,minc,maxr,maxc=r.bbox
        if minr<=3 or minc<=3 or maxr>=S-3 or maxc>=S-3: continue
        if r.area<(S*0.012)**2 or r.area>(S*0.2)**2: continue
        cy,cx=r.centroid
        if not in_domain(cx/S-c[0],cy/S-c[1],spec): continue
        cont=find_contours(np.pad(bl==r.label,1).astype(float),0.5); cc=max(cont,key=len)-1
        poly=np.array([[x/S,y/S] for y,x in cc[::3]])
        regions.append({'poly':np.round(poly,4).tolist(),'copies':[np.round((poly-c)@M.T+c,4).tolist() for M in G[1:]],'cx':round(cx/S,4),'cy':round(cy/S,4)})
    D[name]['regions']=regions; print(name,len(regions))
json.dump(D,open('designs.json','w'),separators=(',',':'))
