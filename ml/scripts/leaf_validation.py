import cv2
import numpy as np


def passes_leaf_precheck(image_bytes: bytes) -> bool:
    img = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return False

    # --- Color check ---
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    s_chan = hsv[:, :, 1]
    # Nearly achromatic images (UI placeholders, gray panels) stay at S≈0; sparse
    # noise / JPEG can still trip HSV masks without real plant pigment — require a
    # strong saturation tail in the frame.
    if float(np.percentile(s_chan, 95)) < 40.0:
        color_pass = False
    else:
        mask_green = cv2.inRange(hsv, np.array([25, 40, 40]), np.array([90, 255, 255]))
        mask_yellow = cv2.inRange(hsv, np.array([15, 40, 40]), np.array([35, 255, 255]))
        mask_brown = cv2.inRange(hsv, np.array([8, 60, 40]), np.array([18, 180, 120]))
        combined = mask_green | mask_yellow | mask_brown
        color_pass = (np.sum(combined > 0) / combined.size) >= 0.20

    # --- Shape check ---
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 50, 150)
    contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    shape_pass = False
    img_area = float(img.shape[0] * img.shape[1])
    if contours:
        largest = max(contours, key=cv2.contourArea)
        area = cv2.contourArea(largest)
        perimeter = cv2.arcLength(largest, True)
        if perimeter > 0:
            circularity = (4 * np.pi * area) / (perimeter ** 2)
            rel_area = area / img_area
            # Full-frame card / border rectangle: ~π/4 circularity; real leaves rarely fill
            # the plane with both near-square circularity and >94% contour/image area.
            if rel_area > 0.94 and circularity > 0.70:
                shape_pass = False
            else:
                shape_pass = 0.1 < circularity < 0.85

    return color_pass and shape_pass
