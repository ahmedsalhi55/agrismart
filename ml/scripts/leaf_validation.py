import cv2
import numpy as np


def passes_leaf_precheck(image_bytes: bytes) -> bool:
    img = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return False

    # --- Color check ---
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    s_chan = hsv[:, :, 1]
    v_chan = hsv[:, :, 2]

    # Skin tone rejection — faces and hands have hue 0-25, saturation 20-150. Yellowed
    # and browned *diseased* leaves fall in the same hue band, so this only applies when
    # there is little green in the frame: measured on PlantVillage + PlantDoc, the old
    # unconditional rule rejected 13% of real leaves (83% -> 96% accepted), while non-leaf
    # photos rejected went 77% -> 73% (ml/EVALUATION.md).
    mask_skin = cv2.inRange(hsv, np.array([0, 20, 60]), np.array([25, 150, 255]))
    skin_ratio = float(np.sum(mask_skin > 0)) / float(mask_skin.size)
    green_ratio = float(np.sum(cv2.inRange(hsv, np.array([25, 40, 40]), np.array([90, 255, 255])) > 0)) / float(mask_skin.size)
    if skin_ratio > 0.25 and green_ratio < 0.10:
        return False

    # Grayscale / marble / UI grays stay at S≈0 on almost all pixels. Sharp gray↔black
    # edges falsely spike chroma in BGR→HSV, so p95(S) alone is not reliable — require
    # broad vivid color (mean S + share of pixels with S>=45) on visible pixels (V>38).
    valid = v_chan > 38
    n_pix = int(img.shape[0] * img.shape[1])
    n_valid = int(np.count_nonzero(valid))
    strong_color_pass = False
    moderate_color_pass = False
    if n_valid >= max(64, int(0.05 * n_pix)):
        s_vis = s_chan[valid]
        # Walls and PC screens are low saturation uniformly
        # If more than 80% of visible pixels have S < 30, it's a flat gray/beige surface
        low_sat_ratio = float(np.count_nonzero(s_vis < 30)) / float(s_vis.size)
        if low_sat_ratio > 0.80:
            return False

        mean_s_vis = float(np.mean(s_vis))
        frac_vivid = float(np.count_nonzero(s_vis >= 45)) / float(s_vis.size)
        # Some vividness is required, but the bar is low so close-up leaves with
        # smooth lighting still qualify.
        if mean_s_vis >= 22.0 and frac_vivid >= 0.08:
            mask_green = cv2.inRange(hsv, np.array([25, 40, 40]), np.array([90, 255, 255]))
            mask_yellow = cv2.inRange(hsv, np.array([15, 40, 40]), np.array([35, 255, 255]))
            mask_brown = cv2.inRange(hsv, np.array([8, 60, 40]), np.array([18, 180, 120]))
            combined = mask_green | mask_yellow | mask_brown
            frac_combined = float(np.sum(combined > 0)) / float(combined.size)
            frac_green = float(np.sum(mask_green > 0)) / float(mask_green.size)
            # Strong signal: dominant green is almost certainly vegetation.
            strong_color_pass = frac_green >= 0.18
            # Moderate signal: leaf-ish color mix (green + yellow/brown) with at
            # least some real green — rejects orange-only / brown-only scenes
            # (rust, wood, soil, autumn road) that have no green at all.
            moderate_color_pass = frac_combined >= 0.22 and frac_green >= 0.04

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
            # Reject only obvious card / border rectangles: contour fills nearly
            # the whole frame with a near-perfect square aspect.
            if rel_area > 0.97 and circularity > 0.85:
                shape_pass = False
            else:
                # Real leaves span a wide circularity range (elongated lance to
                # near-round). Keep the lower bound loose to allow filled frames.
                shape_pass = 0.05 < circularity < 0.90

    # Tiered acceptance:
    #   - Strong green color is enough on its own (covers full-frame close-ups
    #     where shape detection is unreliable).
    #   - Otherwise we still require BOTH some leaf-like color AND a leaf-like
    #     contour, which rejects cars / wood / rust that triggered the previous
    #     regression.
    if strong_color_pass:
        return True
    return moderate_color_pass and shape_pass
