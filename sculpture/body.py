"""Pose the CC0 MakeHuman base body as a standing figure with one arm raised."""
import json, numpy as np
D='mh/makehuman/data/'
def load():
    v=[];f={};g=None
    for l in open(D+'3dobjs/base.obj'):
        if l.startswith('v '): v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('g '): g=l.split()[1]; f.setdefault(g,[])
        elif l.startswith('f '): f[g].append([int(t.split('/')[0])-1 for t in l.split()[1:]])
    return np.array(v),f
def tri(q):
    o=[]
    for a in q:
        for i in range(1,len(a)-1): o.append([a[0],a[i],a[i+1]])
    return np.array(o)
def target(v,name,w):
    for l in open(D+'targets/macrodetails/'+name+'.target'):
        if l[0]=='#' or not l.strip(): continue
        p=l.split(); v[int(p[0])]+=w*np.array([float(x) for x in p[1:4]])
def rot(axis,deg):
    a=np.asarray(axis,float);a/=np.linalg.norm(a);t=np.radians(deg)
    K=np.array([[0,-a[2],a[1]],[a[2],0,-a[0]],[-a[1],a[0],0]])
    return np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K
X,Y,Z=np.eye(3)
def build(pose,curl):
    v,f=load()
    for e in('african','asian','caucasian'): target(v,e+'-female-young',1/3)
    target(v,'universal-female-young-averagemuscle-averageweight',1)
    target(v,'proportions/female-young-averagemuscle-averageweight-idealproportions',.8)
    sk=json.load(open(D+'rigs/default.mhskel'));wt=json.load(open(D+'rigs/default_weights.mhw'))['weights']
    J={k:v[i].mean(0) for k,i in sk['joints'].items()}
    B=sk['bones'];R={};T={}
    def world(b):
        if b in R: return
        p=B[b]['parent']
        if p: world(p); Rp,Tp=R[p],T[p]
        else: Rp,Tp=np.eye(3),np.zeros(3)
        h=J[B[b]['head']]
        L=np.eye(3)
        for ax,deg in pose.get(b,[]): L=rot(ax,deg)@L
        if b.startswith('finger'):
            side=b[-1];n=int(b[6]);j=int(b[8])
            a,c,d=[J[k] for k in sk['planes'][B[b]['rotation_plane']]]
            nrm=np.cross(c-a,d-c)
            if np.linalg.norm(nrm)<1e-6: nrm=Z
            if n==1 and j==1:
                hand=J[B['finger3-1.'+side]['head']]-J[B['wrist.'+side]['head']]
                L=rot(hand,THUMB[side])
            L=L@rot(nrm,curl[side][0 if n==1 else 1][j-1])
        # L is given in rest-pose axes, applied before the parent's motion
        R[b]=Rp@L; T[b]=Rp@(h-L@h)+Tp
    for b in B: world(b)
    out=np.zeros_like(v);W=np.zeros(len(v))
    for b,ws in wt.items():
        i=np.array([int(a) for a,_ in ws]);w=np.array([c for _,c in ws])
        out[i]+=w[:,None]*(v[i]@R[b].T+T[b]);W[i]+=w
    ok=W>1e-6;out[ok]/=W[ok,None];out[~ok]=v[~ok]
    Jp={b:R[b]@J[B[b]['head']]+T[b] for b in B};Je={b:R[b]@J[B[b]['tail']]+T[b] for b in B}
    bones=np.array(list(wt));M=np.zeros((len(v),len(bones)))
    for k,b in enumerate(bones):
        for a,c in wt[b]: M[int(a),k]=c
    s=.1
    body=tri(f['body']);y0=out[np.unique(body)][:,1].min()
    sh=np.array([0,-y0,0])
    return dict(v=(out+sh)*s,body=body,hair=tri(f['helper-hair']),skirt=tri(f['helper-skirt']),
      eyes=np.vstack([tri(f['helper-l-eye']),tri(f['helper-r-eye'])]),
      J={k:(p+sh)*s for k,p in Jp.items()},E={k:(p+sh)*s for k,p in Je.items()},R=R,bones=bones,M=M)
POSE={
 'root':[(Z,-2)],
 'spine04':[(Z,2),(Y,4)],'spine02':[(Z,3),(Y,4)],'spine01':[(Z,1)],
 'neck01':[(Y,6),(Z,-3)],'neck03':[(Y,6)],'head':[(Y,6),(X,5)],
 # her left arm (+x) is raised and holds the scales
 'clavicle.L':[(Z,14)],'shoulder01.L':[(Z,10)],'upperarm01.L':[(Z,60),(Y,-20)],
 'lowerarm01.L':[(Z,30),(Y,8)],
 # her right arm (-x) rests on the sword
 'clavicle.R':[(Z,2)],'upperarm01.R':[(Z,20),(X,6)],'lowerarm01.R':[(X,-38),(Y,-4)],'wrist.R':[(X,-14)],
 'upperleg01.R':[(Z,5)],'upperleg01.L':[(X,-20),(Z,-6),(Y,10)],'lowerleg01.L':[(X,34)],'foot.L':[(X,-10)],
}
THUMB={'L':-62,'R':62}
CURL={'L':((28,45,45),(74,88,60)),'R':((28,45,45),(74,88,60))}
if __name__=='__main__':
    from view import shot
    b=build(POSE,CURL)
    print({k:b['J'][k].round(3) for k in('head','wrist.L','wrist.R','upperarm01.L','foot.L','foot.R')},b['v'][np.unique(b['body'])].max(0))
    hl,hr=b['J']['finger3-1.L'],b['J']['finger3-1.R'];print(hl,hr)
    shot('body.png',[(b['v'],b['body'])],[(0,.95,0,0,2.1),(60,.95,0,0,2.1),(0,hl[1],hl[0],hl[2],.35),(0,hr[1],hr[0],hr[2],.35),(-90,hr[1],hr[0],hr[2],.35)])
