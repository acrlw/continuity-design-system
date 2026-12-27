"""One to three polynomial segments per transition. Keep endpoints and the arc fixed."""
from functools import lru_cache
from math import comb, cos, sin
import numpy as np
from scipy.optimize import least_squares, minimize
from scipy.integrate import cumulative_simpson
from geometry import (End, derivatives, differential, quadrature, speed,
                      septic, sextic, quintic, quartic_chain)


def build(tar, degree, x, pieces=2):
    # The quartic has no free handle at a fixed pair of end conditions.
    # Construct backwards so the following segment supplies the missing jet.
    if degree == 4:
        return quartic_chain(tar, x)
    offset = 5 * (pieces - 1)
    params = x[offset:].reshape(pieces, -1)
    knots = x[:offset].reshape(-1, 5)
    lengths = tar.L * np.diff(np.r_[0, knots[:, 0], 1])
    nodes = [tar.A]
    for z in knots:
        base = tar.jet(tar.L * z[0])
        # Normal displacement, tangent, curvature and curvature rate.
        # These four scales only condition the solve, not the objective.
        p, a, k, dk = (.008, .025, .05, .2) if pieces == 2 else (.0002, .002, .005, .08)
        nodes.append(End(base.p + p*tar.L*z[1]*base.N,
                         base.angle + a*tar.alpha*z[2],
                         base.k + k*z[3], base.dk + dk*z[4]/tar.L))
    nodes.append(tar.B)
    if degree == 5:
        return [quintic(a, b, v*h, w*h) for a,b,(v,w),h in zip(nodes,nodes[1:],params,lengths)]
    f = sextic if degree == 6 else septic
    return [f(a,b,p,h) for a,b,p,h in zip(nodes,nodes[1:],params,lengths)]


def defaults(degree, pieces=2):
    x, low, high = [], [], []
    for i in range(1,pieces):
        u = i/pieces
        if degree == 4:
            span = .29 if pieces == 2 else .45/pieces
            x.extend([u,0.,0.,1.,0.])
            low.extend([u-span,-4.,-4.,.25,-7.])
            high.extend([u+span,4.,4.,2.5,7.])
        elif pieces == 2:
            x.extend([u,0.,0.,0.,0.])
            low.extend([.24,-1.5,-1.5,-2.,-4.])
            high.extend([.76,1.5,1.5,2.,4.])
        else:
            x.extend([u,0.,0.,0.,0.])
            low.extend([u-.43/pieces,-6.,-6.,-6.,-6.])
            high.extend([u+.43/pieces,6.,6.,6.,6.])
    if degree == 5:
        x += [1.,1.]*pieces
        low += [.25,.25]*pieces
        high += [2.3,2.3]*pieces
    elif degree == 6:
        x += [1.,0.]*2*pieces
        low += [.2,-14]*2*pieces
        high += [2.5,14]*2*pieces
    elif degree == 7:
        x += [1.,0.,0.]*2*pieces
        low += [.2,-15.,-120.]*2*pieces
        high += [2.6,15.,120.]*2*pieces
    return np.array(x), np.array(low), np.array(high)


@lru_cache(maxsize=16)
def sign_samples(degree):
    t=np.r_[.0001,.001,.003,np.arange(1,100)/100,.997,.999,.9999]
    return derivatives(degree,t),np.maximum(.0003,np.minimum(t,1-t))

def residual(curves,tar,penalty,count=32):
    result=[]
    offset=0.
    L=tar.L
    rate,position=tar.weights
    for c in curves:
        deg=len(c)-1
        D,weight,M,W=quadrature(deg,count)
        pts,v,vel,k,dk=differential(D,c)
        s=(speed(M@c)*W).sum(axis=1)+offset
        offset=s[-1]
        expected,_,k0,d0=tar.evaluate(s[:-1])
        w=np.sqrt(weight*vel/L)
        result.extend([w*(k-k0),rate*w*L*(dk-d0),
                       (position*w[:,None]/L*(pts-expected)).ravel()])
        # Bound the speed away from zero and the forward projection away from reversal.
        z,edge=sign_samples(deg)
        _,v,vel,_,d=differential(z,c)
        result.append(np.minimum(0,vel*len(curves)/L-.12))
        result.append(np.minimum(0,v@np.array([cos(tar.full*.5),sin(tar.full*.5)])/L))
        if penalty:
            result.append(penalty*L*np.minimum(0,d-1.e-7*edge)/np.sqrt(len(d)*edge))
    result.append(np.array([position*(offset-L)/L]))
    return np.concatenate(result)

def stats(cs,g,steps=2048):
    ds=0; allpts=[]
    prev=None; maxima=np.zeros(4)
    for c in cs:
        t=np.linspace(0.,1.,steps+1)
        pts,v,vel,k,d=differential(derivatives(len(c)-1,t),c)
        s=cumulative_simpson(vel,dx=1/steps,initial=0)+ds
        ds=s[-1]
        expected,_,k0,d0=g.evaluate(s)
        allpts.append(np.column_stack((s,speed(pts-expected),k-k0,d-d0,vel,k,d)))
        first=np.r_[pts[0],v[0]/vel[0],k[0],d[0]]
        last=np.r_[pts[-1],v[-1]/vel[-1],k[-1],d[-1]]
        if prev is None:prev=np.r_[g.A.p,g.A.T,g.A.k,g.A.dk]
        def check(a,b):
            diff=np.abs(a-b)
            return np.array([speed(diff[:2]),speed(diff[2:4]),*diff[4:]])
        maxima=np.maximum(maxima,check(prev,first))
        prev=last
    maxima=np.maximum(maxima,check(prev,np.r_[g.B.p,g.B.T,g.B.k,g.B.dk]))
    a=np.concatenate(allpts,axis=0)
    s,p,e,b,v,k,d=a.T
    return dict(length=ds,pos=p.max(),maxK=np.abs(e).max(),sAtMax=s[np.argmax(np.abs(e))],
                rms=np.sqrt(np.trapezoid(e**2,s)/ds),slope=np.abs(b).max(),
                minSpeed=v.min(),maxJump=maxima.tolist(),minRate=d.min(),peak=k.max(),
                score=np.linalg.norm(residual(cs,g,0,48)))

@lru_cache(None)
def bins(n):
    return np.array([comb(n,i) for i in range(n+1)],dtype=float)

def numerator(c):
    # Bernstein product: convolve binomially weighted coefficients.
    n=len(c)-1
    v=np.diff(c,axis=0)*n
    a=np.diff(v,axis=0)*(n-1)
    j=np.diff(a,axis=0)*(n-2)
    def weighted(p):
        return (bins(len(p)-1)[:,None]*p).T.copy()
    v,a,j=map(weighted,[v,a,j])
    mul=np.convolve
    def dot(p,q):
        return mul(p[0],q[0])+mul(p[1],q[1])
    def wedge(p,q):
        return mul(p[0],q[1])-mul(p[1],q[0])
    return (mul(wedge(v,j),dot(v,v))-3*mul(wedge(v,a),dot(v,a)))/bins(4*n-6)

@lru_cache(None)
def subdivision(degree,depth):
    # Return a map of control coefficients after 2**depth equal subdivisions.
    cells=[np.eye(degree+1)]
    for _ in range(depth):
        out=[]
        for pts in cells:
            left=[pts[0]];right=[pts[-1]]
            for i in range(degree):
                pts=.5*(pts[1:]+pts[:-1])
                left.append(pts[0]);right.append(pts[-1])
            out.extend([np.array(left),np.array(right)[::-1]])
        cells=out
    return np.vstack([row[:-1] for row in cells]+[cells[-1][-1:]])

def constraints(cs,tar,depth=3,margin=2e-8):
    out=[]
    forward=np.array([cos(tar.full/2),sin(tar.full/2)])
    for i,c in enumerate(cs):
        H=numerator(c)
        coeff=subdivision(len(H)-1,depth)@H
        d=tar.L/len(cs)
        out.append((subdivision(len(c)-2,2)@(np.diff(c,axis=0)@forward))*(len(c)-1)/d-.08)
        # H(0), H(1) on the straight/arc joints vanish by construction.
        # Positive coefficients in the open interval suffice.
        aa=int(i==0 and len(c)>4);bb=len(coeff)-int(i==len(cs)-1 and len(c)>4)
        out.append(coeff[aa:bb]*tar.L/d**6-margin)
    return np.concatenate(out)

def refine(g,d,x,depth=3,steps=85,fac=None,margin=2e-8,verbose=False,pieces=2):
    x0,lo,hi=defaults(d,pieces)
    def pack(x): return build(g,d,x,pieces)
    def r(x): return residual(pack(x),g,0,32)
    def cost(x):
        z=r(x)
        return z@z
    def con(x):
        return constraints(pack(x),g,depth,margin)
    if fac is None:fac=min(.2/max(cost(x),1e-10),1e8)
    # The tangential jerk and acceleration use different units.
    # Scale them consistently with the sensitivity of the residual vector.
    z=r(x)
    h=3e-6
    sizes=np.array([np.linalg.norm(r(x+v*h)-z)/h for v in np.eye(len(x))])
    scale=np.clip(.1/np.maximum(sizes,1e-7),.001,30.)
    loss=lambda y:cost(x+y*scale)*fac
    cons=lambda y:con(x+y*scale)
    res=minimize(loss,np.zeros_like(x),method="SLSQP",
            constraints=[{"type":"ineq","fun":cons}],
            bounds=list(zip((lo-x)/scale,(hi-x)/scale)),
            options=dict(maxiter=steps,ftol=2.e-12,eps=3e-8))
    u=x+res.x*scale
    if verbose: print(res.message,'n',res.nit,'min %.2g'%con(u).min(),flush=True)
    return u,pack(u)

def restore(g,degree,x,margin=2e-8,pieces=2):
    """Small local correction for nearly-active sign constraints.

    A constrained least-squares solve seeks the smallest change of parameters
    satisfying the linearized inequalities. Always recheck the nonlinear step.
    """
    _,lo,hi=defaults(degree,pieces)
    scale=np.maximum(.05,np.abs(x))
    def con(z):
        return constraints(build(g,degree,z,pieces),g,3,0)
    for _ in range(10):
        c=con(x)
        if c.min()>=margin*.5:return x,build(g,degree,x,pieces)
        keep=c<.001
        h=2.e-7
        J=np.array([((con(x+v*h)-con(x-v*h))/(2*h))[keep]
                    for v in np.diag(scale)]).T
        amp=1e-3
        lower=(lo-x)/scale/amp
        upper=(hi-x)/scale/amp
        rhs=(margin-c[keep])/amp
        res=minimize(lambda z:z@z,np.zeros(len(x)),jac=lambda z:2*z,
             method="SLSQP",constraints=[{"type":"ineq","fun":lambda z:J@z-rhs,"jac":lambda z:J}],
             bounds=list(zip(lower,upper)),options=dict(ftol=5e-15,maxiter=65))
        x=x+amp*res.x*scale
    if con(x).min()<=0:raise ValueError('No feasible result')
    return x,build(g,degree,x,pieces)


def solve(target, degree, split=None, seed=None, count=2):
    x, low, high = defaults(degree, count)
    if not len(x):
        return x, build(target, degree, x, count)
    if count == 3 and degree != 4:
        x[0], x[5] = .25, .75
    if count == 2:
        x[0] = split if split is not None else (.49 if degree == 7 else .5)
    if seed is not None:
        x = np.clip(seed, low, high)
    for weight in (0, .01, .18):
        def cost(z):
            return residual(build(target, degree, z, count), target, weight)
        result = least_squares(cost, x, bounds=(low, high), x_scale='jac',
                               max_nfev=60 if degree == 6 else 100,
                               ftol=5e-11, xtol=1e-10, gtol=1e-12)
        x = result.x
    # For nearly exact polynomial targets, an unscaled gradient test can
    # stop several digits too early. Refine symmetrically before enforcing
    # any active inequalities, and keep the better feasible candidate.
    def polish(z):
        return 1e4 * residual(build(target, degree, z, count), target, 0, 48)

    def jac(z):
        h = 2.e-5*np.maximum(1, np.abs(z))
        return np.stack([(polish(z+v)-polish(z-v))/(2*t)
                         for v,t in zip(np.diag(h),h)], axis=1)

    result = least_squares(polish, x, jac=jac, bounds=(low, high), x_scale="jac",
                           max_nfev=140, ftol=1e-12, xtol=2e-12, gtol=1e-13)
    pieces = build(target, degree, result.x, count)
    if constraints(pieces, target, 3, 0).min() > 0:
        return result.x, pieces
    margin = 1e-7 if degree == 6 else 1e-8
    x, _ = refine(target, degree, x, pieces=count, steps=100 if degree == 6 else 180,
                  margin=margin if degree == 6 else 2e-8)
    x, _ = refine(target, degree, x, pieces=count, steps=100, fac=1e6, margin=margin)
    return restore(target, degree, x, pieces=count)


def elevate_start(target, x, curves):
    """A degree-6 curve is also degree 7. Keep the shared knot and recover
    the two endpoint speeds and their first two parameter derivatives."""
    values = list(x[:5])
    for c, length in zip(curves, target.L * np.array([x[0], 1-x[0]])):
        _, v, a, j = (matrix @ c for matrix in derivatives(6, np.array([0., 1.])))
        for v0, a0, j0 in zip(v, a, j):
            u = speed(v0)
            acc = (v0 @ a0)/u
            jerk = (a0 @ a0 + v0 @ j0 - acc*acc)/u
            values.extend((u/length, acc/length, jerk/length))
    return np.array(values)
