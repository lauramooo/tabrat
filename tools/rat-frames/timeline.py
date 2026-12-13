import numpy as np
def ease(x): x=np.clip(x,0,1); return x*x*(3-2*x)
def ease_io(x,p=2.2):
    x=np.clip(x,0,1); return x**p/(x**p+(1-x)**p)
# --- transitions ---
def A_params(u):  # glasses droop 0->1 ; arm down
    return 0.0, ease_io(u,2.0)
def B_params(u):  # arm raises first, glasses pushed up as paw arrives
    a=ease_io(u/0.72,2.0); g=1-ease_io((u-0.50)/0.50,2.0)
    return a,g
def C_params(u):  # arm drops (glasses stay high)
    return 1-ease_io(u,2.0), 0.0

def back_out(x,s=1.0):
    x=np.clip(x,0,1)-1; return 1+(s+1)*x**3+s*x**2
def back_io(x,s=0.8):
    x=np.clip(x,0,1); c=s*1.525
    return np.where(x<.5,((2*x)**2*((c+1)*2*x-c))/2,((2*x-2)**2*((c+1)*(2*x-2)+c)+2)/2)
def A_params(u):   # glasses droop (slow start, small settle)
    return 0.0, float(back_io(u,0.55))
def B_params(u):   # arm rises with a little anticipation + overshoot, glasses pushed up and settle
    a=float(back_io(np.clip(u/0.74,0,1),0.55)); g=1-float(back_out(np.clip((u-0.52)/0.48,0,1),0.9))
    return a,g
def C_params(u):   # arm drops onto the receipt and settles
    return 1-float(back_out(u,0.8)), 0.0
