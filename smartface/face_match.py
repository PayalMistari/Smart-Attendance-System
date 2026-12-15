"""Compare face-api.js embeddings using only the Python standard library."""
import math

THRESHOLD = 0.55


def valid_descriptor(vector):
    if not isinstance(vector, list) or len(vector) != 128:
        return False
    return all(type(x) in (float, int) and -1000 <= x <= 1000 and math.isfinite(x) for x in vector)


def closest_face(vector, students):
    best, distance = None, math.inf
    for student in students:
        reference = student.get("faceDescriptor")
        if valid_descriptor(reference):
            candidate = math.dist(vector, reference)
            if candidate < distance:
                best, distance = student, candidate
    # This display value is a scaled distance, not a probability.
    score = max(0, 1 - distance / (THRESHOLD * 1.7))
    return best, distance, math.floor(score * 100 + 0.5)
