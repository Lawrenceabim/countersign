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
MIRROR=np.diag([-1.,1,1])
def build(pose,grasp=None):
    """`grasp` says, for a side, where the thumb's end of the handle points. The fingers close around it."""
    v,f=load()
    for e in('african','asian','caucasian'): target(v,e+'-female-young',1/3)
    target(v,'universal-female-young-averagemuscle-averageweight',1)
    target(v,'proportions/female-young-averagemuscle-averageweight-idealproportions',.8)
    sk=json.load(open(D+'rigs/default.mhskel'));wt=json.load(open(D+'rigs/default_weights.mhw'))['weights']
    J={k:v[i].mean(0) for k,i in sk['joints'].items()}
    B=sk['bones'];R={};T={};own={};s=.1
    for b in B:
        own[b]=np.eye(3)
        for ax,deg in pose.get(b,[]): own[b]=rot(ax,deg)@own[b]
    def world(b):
        if b in R: return
        p=B[b]['parent']
        if p: world(p); Rp,Tp=R[p],T[p]
        else: Rp,Tp=np.eye(3),np.zeros(3)
        h=J[B[b]['head']];L=own[b]
        # L is given in rest-pose axes, applied before the parent's motion
        R[b]=Rp@L; T[b]=Rp@(h-L@h)+Tp
    handles={}
    if grasp:
        from grip import Hand,reach
        hand=Hand(v*s,{b:J[B[b]['head']]*s for b in B},{b:J[B[b]['tail']]*s for b in B},wt).solve()
        for side,(way,bend) in grasp.items():
            M=np.eye(3) if side=='L' else MIRROR
            for n in range(5):
                for j in range(3): own[f'finger{n+1}-{j+1}.{side}']=M@hand.R[n,j]@M
            world('lowerarm01.'+side);fore=J[B['wrist.'+side]['head']]-J[B['lowerarm01.'+side]['head']]
            twist,turned=reach(R['lowerarm01.'+side],fore,M@hand.a,M@hand.n,M@hand.side,np.array(way,float),bend)
            own['lowerarm02.'+side]=twist;own['wrist.'+side]=turned
            w='wrist.'+side;world(w);handles[side]=(R[w]@(M@hand.c)+T[w]*s,R[w]@M@hand.a)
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
    body=tri(f['body']);y0=out[np.unique(body)][:,1].min()
    sh=np.array([0,-y0,0])
    return dict(v=(out+sh)*s,body=body,hair=tri(f['helper-hair']),skirt=tri(f['helper-skirt']),
      eyes=np.vstack([tri(f['helper-l-eye']),tri(f['helper-r-eye'])]),
      J={k:(p+sh)*s for k,p in Jp.items()},E={k:(p+sh)*s for k,p in Je.items()},R=R,bones=bones,M=M,
      handles={k:(c+sh*s,a) for k,(c,a) in handles.items()})
POSE={
 'root':[(Z,-2)],
 'spine04':[(Z,2),(Y,4)],'spine02':[(Z,3),(Y,4)],'spine01':[(Z,1)],
 'neck01':[(Y,6),(Z,-3)],'neck03':[(Y,6)],'head':[(Y,6),(X,5)],
 # her left arm (+x) is raised and holds the scales
 'clavicle.L':[(Z,14)],'shoulder01.L':[(Z,10)],'upperarm01.L':[(Z,60),(Y,-20)],
 'lowerarm01.L':[(Z,30),(Y,8)],
 # her right arm (-x) rests on the sword
 'clavicle.R':[(Z,2)],'upperarm01.R':[(Z,20),(X,6)],'lowerarm01.R':[(X,-38),(Y,-4)],
 'upperleg01.R':[(Z,5)],'upperleg01.L':[(X,-20),(Z,-6),(Y,10)],'lowerleg01.L':[(X,34)],'foot.L':[(X,-10)],
}
# which way the thumb's end of each handle points, and how far the wrist may bend back for it
GRASP={'L':((-.95,0,.31),.15),'R':((-.013,.934,.356),.15)}
if __name__=='__main__':
    from view import shot
    b=build(POSE,GRASP);print(b['handles'])
    hl,hr=b['handles']['L'][0],b['handles']['R'][0]
    shot('body.png',[(b['v'],b['body'])],[(0,.95,0,0,2.1),(60,.95,0,0,2.1),(0,hl[1],hl[0],hl[2],.35),(0,hr[1],hr[0],hr[2],.35),(-90,hr[1],hr[0],hr[2],.35)])
