"""Private numerical worker for scripts/fit/high-order.mjs. JSON in, JSON out."""
import json
import sys
import numpy as np
from geometry import Target
from solver import constraints, defaults, solve, stats, elevate_start


def checked_fit(target, count, degree, split=None, start=None):
    x, curves = solve(target, degree, split, start, count)
    metrics = stats(curves, target, steps=16384)
    margin = constraints(curves, target, 3, 0).min()
    if not (margin > 0 and metrics["minRate"] > -1e-8 and
            metrics["minSpeed"] > .001 and max(metrics["maxJump"]) < 2e-8):
        raise ValueError("Rejected singular, nonmonotone or discontinuous fit")
    return metrics, curves, x


def alternatives(target):
    result = {}
    for degree in range(4, 8):
        for count in range(1, 4):
            if count == 2 and degree >= 6:
                continue  # These two have their own multi-start search below.
            key = f"{count}x{degree}"
            starts = [None]
            if count == 3:
                # Retry difficult targets with a different pair of initial knots.
                for first, last in ((.25, .75), (.35, .62), (.29, .68), (.39, .73)):
                    if degree != 4 and first == .25:
                        continue
                    start = defaults(degree, count)[0]
                    start[0], start[5] = first, last
                    starts.append(start)
            for start in starts:
                try:
                    metrics, curves, _ = checked_fit(target, count, degree, start=start)
                    result[key] = {"controls": [p.tolist() for p in curves], "metrics": metrics}
                    break
                except (ValueError, np.linalg.LinAlgError) as error:
                    reason = str(error)
            else:
                # The single quartic is fixed by its two ends. It need not be
                # monotone. Never substitute another profile under its label.
                print(f"{key} unavailable: {reason}", file=sys.stderr)
    return result


def main(request):
    target = Target(request["alpha"], request["samples"], request["weights"])
    if request.get("variantsOnly"):
        return {"variants": alternatives(target)}
    result = {"circleCenter": target.C.tolist(), "controls": {}, "metrics": {}}
    seed = None
    for degree in (6, 7):
        best = None
        starts = [(t, None) for t in request.get("splits", [None])]
        if degree == 7:
            starts.append((None, seed))
        for split, start in starts:
            try:
                metrics, curves, x = checked_fit(target, 2, degree, split, start)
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
    result["variants"] = alternatives(target)
    return result


if __name__ == "__main__":
    print(json.dumps(main(json.load(sys.stdin)), allow_nan=False))
