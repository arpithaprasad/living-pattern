import json, numpy as np
from PIL import Image
from scipy import ndimage
from skimage.measure import label, regionprops
F=0.75
D=json.load(open('backup_w/designs.json'))
for k in ['kambi','sikku','floral','circle','panel']:
    a=np.asarray(Image.open(f'backup_w/{k}.png').convert('L')).astype(float)/255; S=a.shape[0]
    m=a>0.5; w=D[k]['w']*S; e=(1-F)*w/2
    # dots: remember them so they keep their size
    dots=[]
    if k in ('kambi','sikku','floral'):
        lab=label(m)
        for r in regionprops(lab):
            h,wd=r.bbox[2]-r.bbox[0],r.bbox[3]-r.bbox[1]
            if r.area<(w*w*12) and max(h,wd)<w*5 and r.eccentricity<0.8: dots.append((r.centroid, np.sqrt(r.area/np.pi)))
    sdf=ndimage.distance_transform_edt(m)-ndimage.distance_transform_edt(~m)
    out=np.clip(sdf-e+0.5,0,1)
    yy,xx=np.mgrid[0:S,0:S]
    for (cy,cx),R in dots:
        d=np.hypot(xx-cx,yy-cy); out=np.maximum(out,np.clip(R+0.5-d,0,1))
    Image.fromarray((out*255).astype(np.uint8)).save(f'sym/{k}.png')
    A=Image.fromarray((out*255).astype(np.uint8)).resize((1024,1024),Image.LANCZOS)
    Image.merge('RGBA',[Image.new('L',(1024,1024),255)]*3+[A]).save(f'/home/claude/living-pattern/assets/art/{k}.png',optimize=True)
    print(k,'w px',round(w,1),'erode',round(e,2),'dots',len(dots))
for k in D: D[k]['w']=round(D[k]['w']*F,5)
json.dump(D,open('designs.json','w'),separators=(',',':'))
