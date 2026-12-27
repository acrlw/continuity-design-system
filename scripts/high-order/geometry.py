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
