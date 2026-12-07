import numpy as np, math
from PIL import Image
from scipy import ndimage
exec(open('sym.py').read().split("def symm")[0])
def wedge(S, a0, span, feather=1.5):
    yy,xx=np.mgrid[0:S,0:S]; a=np.degrees(np.arctan2(yy-(S-1)/2, xx-(S-1)/2))
    d=(a-a0+180)%360-180   # angle from wedge centre
    return np.clip((span/2+feather/2-np.abs(d))/feather,0,1)
def rep(m,a0,n,core=0):
    S=m.shape[0]; out=np.zeros_like(m); wsum=np.zeros_like(m)
    W=wedge(S,a0,360/n)
    for k in range(n):
        ang=360*k/n
        piece=ndimage.rotate(m*W,-ang,reshape=False,order=1) if k else m*W
        wk=ndimage.rotate(W,-ang,reshape=False,order=1) if k else W
        out+=piece; wsum+=wk
    out=out/np.maximum(wsum,1e-6)
    if core:
        yy,xx=np.mgrid[0:S,0:S]; r=np.hypot(xx-(S-1)/2,yy-(S-1)/2)/S; w=np.clip((r-core)/0.015,0,1); out=out*w+m*(1-w)
    return out
def d2(m):
    S=m.shape[0]; h=S//2; q=m[:h, h:]   # top-right quadrant
    top=np.hstack([np.fliplr(q),q]); return np.vstack([top,np.flipud(top)])
JOBS={'kambi':(1254,'C',0,4,0),'sikku':(1254,'C',0,4,0),'floral':(1254,'D2',0,0,0),'circle':(1280,'C',-90,12,0.19),'panel':(1280,'C',-90,4,0)}
for k,(size,kind,a0,n,core) in JOBS.items():
    m=load(k,size)
    if k not in('panel',): m=centre(m)
    s=d2(m) if kind=='D2' else rep(m,a0,n,core)
    s=ndimage.gaussian_filter(np.clip((s-0.5)*4+0.5,0,1),0.5)
    Image.fromarray((s*255).astype(np.uint8)).save(f'/tmp/des/sym/{k}.png'); print(k,'ok')
