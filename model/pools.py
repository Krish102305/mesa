"""v2 traveler-pool model: fitted parameters + decision logic only.

No fitting happens here.
"""

FEATURES = ["age", "drinks", "smokes", "diet_strictness", "n_languages"]

DIET_STRICTNESS = {"flexible": 0, "mostly": 1, "strict": 2, "unknown": 0}

MEDIAN_FILLS = {"drinks": 2.0, "smokes": 0.0, "n_languages": 1.0}

SCALER_MEAN = [32.364726, 1.910143, 0.238416, 0.173793, 1.491227]
SCALER_SCALE = [9.471621, 0.687338, 0.5533, 0.485577, 0.746562]

# One row per pool, in scaled space, columns in FEATURES order.
CENTROIDS = [
    [-0.374185, 0.335052, 2.104903, -0.290177, -0.193432],
    [-0.179899, -0.129012, -0.089852, 2.600189, -0.04773],
    [-0.33892, 0.095519, -0.430898, -0.35791, -0.657985],
    [1.784345, -0.501569, -0.36408, -0.213081, -0.314643],
    [-0.264721, 0.017094, -0.363473, -0.300337, 1.225982],
]

# Average real-unit values of each pool on the training data (for display).
POOL_AVERAGES = [
    [28.8206, 2.1404, 1.4031, 0.0329, 1.3468],
    [30.6608, 1.8215, 0.1887, 1.4364, 1.4556],
    [29.1546, 1.9758, 0.0, 0.0, 1.0],
    [49.2654, 1.5654, 0.037, 0.0703, 1.2563],
    [29.8574, 1.9219, 0.0373, 0.028, 2.4065],
]

SEATING_RULE = "Seat only with people in the same pool, tables of 5, gender-balanced."


def assign_pool(traveler):
    """Return the pool, its averages and the seating rule for one traveler.

    traveler: dict with age, drinks, smokes, n_languages (numbers or None)
    and diet_strictness ("flexible", "mostly", "strict" or "unknown").
    """
    values = dict(traveler)
    values["diet_strictness"] = DIET_STRICTNESS[values["diet_strictness"]]
    for name, median in MEDIAN_FILLS.items():
        if values.get(name) is None:
            values[name] = median

    scaled = [
        (float(values[name]) - mean) / scale
        for name, mean, scale in zip(FEATURES, SCALER_MEAN, SCALER_SCALE)
    ]
    distances = [
        sum((x - c) ** 2 for x, c in zip(scaled, centroid)) for centroid in CENTROIDS
    ]
    pool = distances.index(min(distances))

    return {
        "pool": pool,
        "averages": dict(zip(FEATURES, POOL_AVERAGES[pool])),
        "rule": SEATING_RULE,
    }
