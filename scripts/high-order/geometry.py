"""Arc-length reference and geometric endpoint interpolation. Unit circular radius."""
from dataclasses import dataclass
from functools import lru_cache
from math import sin, cos, comb, pi, radians
import numpy as np
from scipy.integrate import solve_ivp
from scipy.interpolate import CubicSpline

def cross(x,y):
    return x[...,0]*y[...,1]-x[...,1]*y[...,0]

def speed(v):
    return np.hypot(v[...,0],v[...,1])

@dataclass
class End:
    p: np.ndarray
    angle: float
    k: float
    dk: float

    def __post_init__(self):
        c,s=cos(self.angle),sin(self.angle)
        self.T=np.array([c,s])
        self.N=np.array([-s,c])

class Target:
    # R = 1. The node entry samples the registered JavaScript curvature law,
    # so new laws require no translation into Python or hardcoded coefficients.
    def __init__(self, degrees, samples, weights):
        self.alpha = self.full = radians(degrees)
        self.weights = weights
        # ∫ κ ds = α. For a symmetric ramp the mean is 1/2, but a
        # registered custom ramp need not have this symmetry.
        unit = CubicSpline(np.linspace(0, 1, len(samples)), samples, bc_type="clamped")
        mean = unit.integrate(0, 1)
        self.L = 2*self.alpha if abs(mean - .5) < 1.e-13 else self.alpha/mean
        grid = np.linspace(0, self.L, len(samples))
        self.curvature = CubicSpline(grid, samples, bc_type="clamped")
        self.rate = self.curvature.derivative()
        theta = self.curvature.antiderivative()

        def rhs(s, _):
            a = theta(s)
            return cos(a), sin(a)

        ref = solve_ivp(rhs, (0, self.L), [0, 0], method="DOP853",
                        rtol=3e-14, atol=4e-16, max_step=self.L/50, t_eval=grid)
        if not ref.success or abs(theta(self.L) - self.alpha) > 5e-12:
            raise ValueError("The ramp does not integrate to the requested turn")
        self.ref = CubicSpline(grid, np.column_stack([ref.y.T, theta(grid)]))
        self.C = ref.y[:, -1] + np.array([-sin(self.alpha), cos(self.alpha)])
        self.A = End(np.zeros(2), 0, 0, 0)
        self.B = End(ref.y[:, -1], self.alpha, 1, 0)

    def evaluate(self, s):
        # Outside the original transition, continue along the circle.
        s = np.asarray(s)
        t = np.clip(s, 0, self.L)
        p = self.ref(t)
        k = self.curvature(t)
        dk = self.rate(t)
        if s.max() > self.L:
            a = s - self.L + self.alpha
            arc = np.stack([self.C[0]+np.sin(a), self.C[1]-np.cos(a), a], axis=-1)
            p = np.where((s > self.L)[..., None], arc, p)
        return p[..., :2], p[..., 2], k, dk

    def jet(self, s):
        p, angle, k, d = self.evaluate(s)
        return End(p, float(angle), float(k), float(d))


def quartic(target,joint=None):
    # One side from a straight line. The first four points lie on the x axis.
    # P3 follows from tangency, P2 from k=1 at B, P1 from k'=0 at B.
    A,B=target.A,joint if joint is not None else target.B
    v=4*B.p[1]/sin(B.angle)
    p3=B.p-B.T*v/4
    p2=np.array([p3[0]-v*v*B.k/(12*sin(B.angle)),0.])
    acc=12*((B.p-2*p3+p2)@B.T)
    # 24 N·(B-3P3+3P2-P1) = 3 k v a + v^3 k_s
    x1=((B.p-3*p3+3*p2)@B.N-(3*B.k*v*acc+v**3*B.dk)/24)/B.N[0]
    return np.array([A.p,[x1,0],p2,p3,B.p])

def quintic(A,B,v,w):
    p=A.p+v*A.T/5
    q=B.p-w*B.T/5
    a=2*p-A.p+A.N*(v*v*A.k/20)
    b=2*q-B.p+B.N*(w*w*B.k/20)
    # Exact linear system for the two tangential accelerations.
    left=v**3*A.dk/3-20*((b-3*a+3*p-A.p)@A.N)
    right=w**3*B.dk/3-20*((B.p-3*q+3*b-a)@B.N)
    g=sin(B.angle-A.angle)
    x,y=-v*A.k,-w*B.k
    den=x*y-g*g
    if abs(den)<1e-14*max(g*g, abs(x*y)): raise ValueError("Singular endpoint system")
    acc0=(y*left-g*right)/den
    acc1=(x*right-g*left)/den
    return np.array([A.p,p,a+acc0*A.T/20,b+acc1*B.T/20,q,B.p])

def quartic_chain(target,x):
    """Assemble from the circle backwards, with five variables per inner join.

    At each join, choose position in a normal chart, tangent direction, and the
    speed and tangential acceleration at the far end of the piece. This gives the
    start curvature and its derivative, to be shared with the preceding piece.
    """
    B=target.B
    previous=target.L
    result=[]
    for z in reversed(x.reshape(-1,5)):
        s=target.L*z[0]
        J=target.jet(s)
        M=J.p+target.L*.001*z[1]*J.N
        gamma=J.angle+target.alpha*.01*z[2]
        T=np.array([cos(gamma),sin(gamma)])
        v=(previous-s)*z[3]
        acc=(previous-s)*z[4]
        p3=B.p-v*B.T/4
        p2=2*p3-B.p+(acc*B.T+v*v*B.k*B.N)/12
        lhs=(B.p-3*p3+3*p2-M)@B.N
        h=(lhs-(3*B.k*v*acc+B.dk*v**3)/24)/(T@B.N)
        p1=M+h*T
        result.insert(0,np.array([M,p1,p2,p3,B.p]))
        # Signed h permits trial steps. Reject negative speeds by the constraints.
        k=12*cross(T,p2-M)/(4*h)**2
        a=12*((p2-M)@T-2*h)
        j=24*(p3-3*p2+3*p1-M)
        dk=(cross(T,j)-3*k*4*h*a)/(4*h)**3
        B=End(M,gamma,k,dk)
        previous=s
    return [quartic(target,B)]+result


def septic(A,B,params,L):
    def end(J,sign,d):
        # v = ds/dt, a = d²s/dt², b = d³s/dt³ in the forward direction.
        v,a,b=d*L
        p=J.p
        q=p+sign*(v/7)*J.T
        z=2*q-p+(a*J.T+v*v*J.k*J.N)/42
        jerk=(b-v**3*J.k**2)*J.T+(3*v*a*J.k+v**3*J.dk)*J.N
        return [p,q,z,3*z-3*q+p+sign*jerk/210]
    return np.array(end(A,1,params[:3])+end(B,-1,params[3:])[::-1])

def sextic(A,B,params,L):
    """Two endpoint speeds and two accelerations are free. The two normal
    projections of the remaining middle point impose the two rates."""
    v,p,w,q=params*L
    p1=A.p+A.T*(v/6)
    p2=2*p1-A.p+(A.T*p+A.N*A.k*v*v)/30
    p5=B.p-B.T*(w/6)
    p4=2*p5-B.p+(B.T*q+B.N*B.k*w*w)/30
    l=A.N@(3*p2-3*p1+A.p)+(3*A.k*v*p+A.dk*v**3)/120
    r=B.N@(B.p-3*p5+3*p4)-(3*B.k*w*q+B.dk*w**3)/120
    p3=np.linalg.solve(np.stack([A.N,B.N]),np.array([l,r]))
    return np.array([A.p,p1,p2,p3,p4,p5,B.p])


def basis(degree,t):
    i=np.arange(degree+1)
    t=np.asarray(t)[...,None]
    return np.array([comb(degree,j) for j in i])*(1-t)**(degree-i)*t**i

def derivatives(degree,t):
    C=np.eye(degree+1)
    rows=[]
    for i in range(4):
        rows.append(basis(degree-i,t)@C)
        C=np.diff(C,axis=0)*(degree-i)
    return rows

def differential(D,P):
    p,v,a,j=(u@P for u in D)
    vel=speed(v)
    k=cross(v,a)/vel**3
    dk=cross(v,j)/vel**4-3*k*np.sum(v*a,axis=-1)/vel**3
    return p,v,vel,k,dk

@lru_cache(maxsize=32)
def quadrature(degree,count,order=16):
    x,w=np.polynomial.legendre.leggauss(count)
    t=(x+1)/2
    # Each integration for s(t) is independent of the fitting samples.
    u,b=np.polynomial.legendre.leggauss(order)
    z=(u+1)/2*np.r_[t,1][:,None]
    ds=basis(degree-1,z)@np.diff(np.eye(degree+1),axis=0)*degree
    weights=b/2*np.r_[t,1][:,None]
    return derivatives(degree,t),w/2,ds,weights
