import cv2
import numpy as np


def passes_leaf_precheck(image_bytes: bytes) -> bool:
    print("🔍 precheck running")
    img = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return False

    # --- Color check ---
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    s_chan = hsv[:, :, 1]
    v_chan = hsv[:, :, 2]

    # Skin tone rejection — faces have hue 0-25, medium saturation 20-150, medium value
    mask_skin = cv2.inRange(hsv, np.array([0, 20, 60]), np.array([25, 150, 255]))
    skin_ratio = float(np.sum(mask_skin > 0)) / float(mask_skin.size)
    # If more than 25% of pixels are skin-toned, likely a face/hand — reject early
    if skin_ratio > 0.25:
        return False

    # Grayscale / marble / UI grays stay at S≈0 on almost all pixels. Sharp gray↔black
    # edges falsely spike chroma in BGR→HSV, so p95(S) alone is not reliable — require
    # broad vivid color (mean S + share of pixels with S>=45) on visible pixels (V>38).
    valid = v_chan > 38
    n_pix = int(img.shape[0] * img.shape[1])
    n_valid = int(np.count_nonzero(valid))
    if n_valid < max(64, int(0.05 * n_pix)):
        color_pass = False
    else:
        s_vis = s_chan[valid]
        # Walls and PC screens are low saturation uniformly
        # If more than 80% of visible pixels have S < 30, it's a flat gray/beige surface
        low_sat_ratio = float(np.count_nonzero(s_vis < 30)) / float(s_vis.size)
        if low_sat_ratio > 0.80:
            return False

        mean_s_vis = float(np.mean(s_vis))
        frac_vivid = float(np.count_nonzero(s_vis >= 45)) / float(s_vis.size)
        if mean_s_vis < 28.0 or frac_vivid < 0.12:
            color_pass = False
        else:
            mask_green = cv2.inRange(hsv, np.array([25, 40, 40]), np.array([90, 255, 255]))
            mask_yellow = cv2.inRange(hsv, np.array([15, 40, 40]), np.array([35, 255, 255]))
            mask_brown = cv2.inRange(hsv, np.array([8, 60, 40]), np.array([18, 180, 120]))
            combined = mask_green | mask_yellow | mask_brown
            frac_combined = float(np.sum(combined > 0)) / float(combined.size)
            frac_green = float(np.sum(mask_green > 0)) / float(mask_green.size)
            # Real plant leaves have a meaningful green presence even when stressed/yellowing.
            # Backgrounds dominated only by orange/brown (autumn foliage, rust, wood, soil)
            # can pass the combined mask but lack any actual green — reject those.
            color_pass = frac_combined >= 0.22 and frac_green >= 0.06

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
        if perimeter > 0 and area > (img_area * 0.05):  # contour must cover at least 5% of image
            circularity = (4 * np.pi * area) / (perimeter ** 2)
            rel_area = area / img_area
            # Full-frame card / border rectangle: ~π/4 circularity; real leaves rarely fill
            # the plane with both near-square circularity and >94% contour/image area.
            if rel_area > 0.94 and circularity > 0.70:
                shape_pass = False
            else:
                shape_pass = 0.1 < circularity < 0.75

    # Both gates must pass: a leaf has BOTH leaf-like color AND a leaf-like contour.
    # OR-gating allowed cars-on-autumn-roads / wood / rusted metal to slip through.
    return color_pass and shape_pass
