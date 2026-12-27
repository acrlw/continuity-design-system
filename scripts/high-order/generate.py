"""Private numerical worker for scripts/fit/high-order.mjs. JSON in, JSON out."""
import json
import sys
import numpy as np
from geometry import Target
from solver import constraints, solve, stats, elevate_start


def main(request):
    target = Target(request["alpha"], request["samples"], request["weights"])
    result = {"circleCenter": target.C.tolist(), "controls": {}, "metrics": {}}
    seed = None
    for degree in (6, 7):
        best = None
        starts = [(t, None) for t in request.get("splits", [None])]
        if degree == 7:
            starts.append((None, seed))
        for split, start in starts:
            try:
                x, curves = solve(target, degree, split, start)
                metrics = stats(curves, target, steps=16384)
                margin = constraints(curves, target, 3, 0).min()
                if not (margin > 0 and metrics["minRate"] > -1e-8 and
                        metrics["minSpeed"] > .001 and max(metrics["maxJump"]) < 2e-8):
                    raise ValueError("Rejected singular, nonmonotone or discontinuous fit")
                if not best or metrics["score"] < best[0]["score"]:
                    best = metrics, curves, x
            except (ValueError, np.linalg.LinAlgError) as error:
                print(f"{degree}: {error}", file=sys.stderr)
        if not best:
            raise ValueError(f"No feasible degree {degree} solution")
        metrics, curves, x = best
        if degree == 6:
            seed = elevate_start(target, x, curves)
        result["controls"][degree] = [curve.tolist() for curve in curves]
        result["metrics"][degree] = metrics
    return result


if __name__ == "__main__":
    print(json.dumps(main(json.load(sys.stdin)), allow_nan=False))
