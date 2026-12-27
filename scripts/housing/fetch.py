import sys,os,subprocess
from PIL import Image
key=sys.argv[1];d=f'/tmp/cand/{key}';os.makedirs(d,exist_ok=True)
for i,u in enumerate(sys.argv[2:]):
    p=f'{d}/{i}.raw'
    subprocess.run(['curl','-s','-L','--http1.1','--compressed','-m','40','-o',p,u])
    try:
        im=Image.open(p).convert('RGB');w,h=im.size
        if w/h>2.0:
            nw=int(h*1.6);x=(w-nw)//2;im=im.crop((x,0,x+nw,h))
        im.save(f'{d}/{i}.jpg',quality=88);print(key,i,w,h,os.path.getsize(p))
    except Exception as e: print(key,i,'FAIL',os.path.getsize(p) if os.path.exists(p) else 0)
