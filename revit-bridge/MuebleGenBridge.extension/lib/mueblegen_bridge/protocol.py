# -*- coding: utf-8 -*-
"""Strict zero-RCE JSON ModelIR protocol validator, token auth, and CORS policy.

Compatible with both IronPython 2.7 (pyRevit / Revit 2024-2027) and Python 3.x (unit tests).
Never executes or evaluates any string received over the network.
"""

from __future__ import division

import hmac
import math
import re

PROTOCOL_VERSION = 1
SERVICE_ID = "mueblegen-revit-bridge"
MAX_PAYLOAD_BYTES = 2 * 1024 * 1024  # 2 MB
TOKEN_HEADER = "X-MuebleGen-Token"
PROTOCOL_HEADER = "X-MuebleGen-Protocol"
MIN_CURVE_METERS = 0.003
MAX_PRIMITIVES = 2000
MAX_SYMBOLIC_LINES = 1000
MAX_CONNECTORS = 128
MAX_MATERIALS = 128
MAX_VARIANTS = 64

VALID_ACTIONS = ("generate_active_rfa", "create_and_load_rvt")
VALID_CATEGORIES = (
    "OST_Furniture",
    "OST_Casework",
    "OST_PlumbingFixtures",
    "OST_GenericModel",
)
VALID_ORIGIN_MODES = ("corner", "back-center", "center")
VALID_FRONT_LABELS = ("+Y", "-Y", "+X", "-X")
VALID_PRIMITIVE_KINDS = ("box", "cylinder", "polygon", "stadium", "arc_band", "revolve", "sweep", "blend")
VALID_MEP_KINDS = ("cold_water", "hot_water", "sanitary", "electrical", "data")
VALID_PART_ROLES = ("panel", "trim", "hardware", "fixture")
PAIRING_CODE_RE = re.compile(r"^[0-9]{6}$")
PAIR_ALLOWED_KEYS = frozenset(("protocolVersion", "clientName", "pairingCode"))

TOP_LEVEL_ALLOWED_KEYS = frozenset(
    ("protocolVersion", "requestId", "action", "model", "options")
)
OPTIONS_ALLOWED_KEYS = frozenset(
    (
        "rftPath",
        "saveDirectory",
        "familyFileName",
        "overwriteExisting",
        "overwriteParameterValues",
        "replaceExistingForms",
    )
)
MODEL_ALLOWED_KEYS = frozenset(
    (
        "templateId",
        "typeName",
        "category",
        "originMode",
        "frontSideLabel",
        "primitives",
        "symbolicLines",
        "connectors",
        "materials",
        "infoParams",
        "visibilityParams",
        "derivedParams",
        "identity",
        "typeVariants",
        "sharedParameters",
        "fullBounds",
        "activeBounds",
    )
)
IDENTITY_ALLOWED_KEYS = frozenset(
    (
        "description",
        "typeComments",
        "manufacturer",
        "modelCode",
        "keynote",
        "classificationCode",
        "unitCost",
        "url",
    )
)
LOD_ALLOWED_KEYS = frozenset(("coarse", "medium", "fine", "plan"))

REVIT_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
FORBIDDEN_REVIT_CHARS_RE = re.compile(r"[\\:{}\[\]|;<>?`~]")
CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")

try:
    STRING_TYPES = (basestring,)  # noqa: F821 (Python 2 / IronPython)
except NameError:
    STRING_TYPES = (str,)


class ProtocolValidationError(Exception):
    """Raised when an incoming JSON bridge payload violates the strict schema."""

    def __init__(self, code, message, field="payload"):
        super(ProtocolValidationError, self).__init__(message)
        self.code = code
        self.message = message
        self.field = field


def _is_str(value):
    return isinstance(value, STRING_TYPES)


def _is_bool(value):
    return isinstance(value, bool)


def _is_finite_number(value):
    if isinstance(value, bool):
        return False
    if not isinstance(value, (int, float)):
        return False
    return not (math.isnan(value) or math.isinf(value))


def _ensure_allowed_keys(obj, allowed, context):
    for key in obj.keys():
        if key not in allowed:
            raise ProtocolValidationError(
                "FORBIDDEN_FIELD",
                "Unexpected or forbidden field '%s' in %s." % (key, context),
                field="%s.%s" % (context, key),
            )


def _check_non_empty_str(value, field, max_len=256, disallow_revit_chars=False):
    if not _is_str(value):
        raise ProtocolValidationError("INVALID_TYPE", "Field '%s' must be a string." % field, field)
    trimmed = value.strip()
    if not trimmed:
        raise ProtocolValidationError("EMPTY_STRING", "Field '%s' cannot be empty." % field, field)
    if len(trimmed) > max_len:
        raise ProtocolValidationError(
            "STRING_TOO_LONG",
            "Field '%s' exceeds max length %d." % (field, max_len),
            field,
        )
    if CONTROL_CHARS_RE.search(trimmed):
        raise ProtocolValidationError(
            "INVALID_CHARS",
            "Field '%s' contains control characters." % field,
            field,
        )
    if disallow_revit_chars and FORBIDDEN_REVIT_CHARS_RE.search(trimmed):
        raise ProtocolValidationError(
            "FORBIDDEN_REVIT_CHARS",
            "Field '%s' contains forbidden Revit characters." % field,
            field,
        )
    return trimmed


def _validate_rgb(rgb, field):
    if not isinstance(rgb, list) or len(rgb) != 3:
        raise ProtocolValidationError("INVALID_RGB", "Field '%s' must be [R, G, B]." % field, field)
    out = []
    for ch in rgb:
        if not _is_finite_number(ch) or ch < 0 or ch > 255:
            raise ProtocolValidationError(
                "INVALID_RGB",
                "RGB channel in '%s' must be in [0, 255]." % field,
                field,
            )
        out.append(int(round(ch)))
    return out


def _validate_lod(lod, field):
    if not isinstance(lod, dict):
        raise ProtocolValidationError("INVALID_LOD", "Field '%s' must be an object." % field, field)
    _ensure_allowed_keys(lod, LOD_ALLOWED_KEYS, field)
    for k in ("coarse", "medium", "fine", "plan"):
        if k not in lod or not _is_bool(lod[k]):
            raise ProtocolValidationError(
                "INVALID_LOD",
                "Field '%s.%s' must be boolean." % (field, k),
                "%s.%s" % (field, k),
            )


def _validate_points_2d(points, field):
    if not isinstance(points, list) or len(points) < 3 or len(points) > 512:
        raise ProtocolValidationError(
            "INVALID_POLYGON",
            "Field '%s' must contain between 3 and 512 2D points." % field,
            field,
        )
    for idx, pt in enumerate(points):
        if (
            not isinstance(pt, list)
            or len(pt) != 2
            or not _is_finite_number(pt[0])
            or not _is_finite_number(pt[1])
        ):
            raise ProtocolValidationError(
                "INVALID_POINT",
                "Point %d in '%s' must be [x, y] finite numbers." % (idx, field),
                field,
            )


def _validate_loop_2d(loop, field):
    if not isinstance(loop, dict):
        raise ProtocolValidationError("INVALID_LOOP", "Hole in '%s' must be an object." % field, field)
    ltype = loop.get("type")
    if ltype == "points":
        _validate_points_2d(loop.get("points"), field + ".points")
    elif ltype == "circle":
        for k in ("cx", "cy", "radius"):
            if not _is_finite_number(loop.get(k)):
                raise ProtocolValidationError("INVALID_LOOP", "Invalid circle hole '%s.%s'." % (field, k), field)
        if loop["radius"] < MIN_CURVE_METERS:
            raise ProtocolValidationError("SHORT_RADIUS", "Circle hole radius below 3mm.", field)
    elif ltype == "stadium":
        for k in ("cx", "cy", "rMinor", "halfStraight"):
            if not _is_finite_number(loop.get(k)):
                raise ProtocolValidationError("INVALID_LOOP", "Invalid stadium hole '%s.%s'." % (field, k), field)
        if loop["rMinor"] < MIN_CURVE_METERS or loop["halfStraight"] < 0:
            raise ProtocolValidationError("INVALID_LOOP", "Invalid stadium hole radii.", field)
        if loop.get("orientation") not in ("H", "V"):
            raise ProtocolValidationError("INVALID_LOOP", "Stadium hole orientation must be H or V.", field)
    else:
        raise ProtocolValidationError("INVALID_LOOP", "Unsupported hole loop type in '%s'." % field, field)


def _validate_vec3(vec, field):
    if (
        not isinstance(vec, list)
        or len(vec) != 3
        or not all(_is_finite_number(v) for v in vec)
    ):
        raise ProtocolValidationError("INVALID_VECTOR", "Field '%s' must be [x, y, z] finite numbers." % field, field)


def _validate_primitive(prim, idx, mat_ids, vis_ids):
    field = "model.primitives[%d]" % idx
    if not isinstance(prim, dict):
        raise ProtocolValidationError("INVALID_PRIMITIVE", "Primitive must be an object.", field)

    kind = prim.get("kind")
    if kind not in VALID_PRIMITIVE_KINDS:
        raise ProtocolValidationError("INVALID_PRIMITIVE_KIND", "Unsupported primitive kind '%s'." % kind, field)

    _check_non_empty_str(prim.get("id"), field + ".id", max_len=120)
    mat_id = _check_non_empty_str(prim.get("materialId"), field + ".materialId", max_len=80)
    if mat_id not in mat_ids:
        raise ProtocolValidationError(
            "UNKNOWN_MATERIAL",
            "Primitive '%s' references unknown materialId '%s'." % (prim["id"], mat_id),
            field + ".materialId",
        )

    _validate_lod(prim.get("lod"), field + ".lod")

    if "visibilityParamId" in prim and prim["visibilityParamId"] is not None:
        vid = _check_non_empty_str(prim["visibilityParamId"], field + ".visibilityParamId", max_len=120)
        if vid not in vis_ids:
            raise ProtocolValidationError(
                "UNKNOWN_VISIBILITY_PARAM",
                "Primitive '%s' references unknown visibilityParamId '%s'." % (prim["id"], vid),
                field + ".visibilityParamId",
            )

    if "partRole" in prim and prim["partRole"] is not None:
        if prim["partRole"] not in VALID_PART_ROLES:
            raise ProtocolValidationError("INVALID_PART_ROLE", "Invalid partRole.", field + ".partRole")

    if "subcategory" in prim and prim["subcategory"] is not None:
        _check_non_empty_str(prim["subcategory"], field + ".subcategory", max_len=80, disallow_revit_chars=True)

    if "rotation" in prim and prim["rotation"] is not None:
        _validate_vec3(prim["rotation"], field + ".rotation")

    if "pivot" in prim and prim["pivot"] is not None:
        _validate_vec3(prim["pivot"], field + ".pivot")

    if "isVoid" in prim and prim["isVoid"] is not None and not _is_bool(prim["isVoid"]):
        raise ProtocolValidationError("INVALID_VOID", "isVoid must be boolean.", field + ".isVoid")

    if "cutTargetIds" in prim and prim["cutTargetIds"] is not None:
        if not prim.get("isVoid"):
            raise ProtocolValidationError(
                "INVALID_VOID_CUT",
                "cutTargetIds is only allowed when isVoid is true.",
                field + ".cutTargetIds",
            )
        if not isinstance(prim["cutTargetIds"], list) or len(prim["cutTargetIds"]) > 128:
            raise ProtocolValidationError("INVALID_VOID_CUT", "cutTargetIds must be a list.", field + ".cutTargetIds")
        for tid in prim["cutTargetIds"]:
            _check_non_empty_str(tid, field + ".cutTargetIds", max_len=120)

    if "edgeBanding" in prim and prim["edgeBanding"] is not None:
        if not isinstance(prim["edgeBanding"], dict):
            raise ProtocolValidationError("INVALID_EDGE_BANDING", "edgeBanding must be an object.", field + ".edgeBanding")

    if kind in ("box", "cylinder", "polygon", "stadium", "arc_band", "blend"):
        if not _is_finite_number(prim.get("zIni")) or not _is_finite_number(prim.get("zFin")):
            raise ProtocolValidationError("INVALID_Z", "zIni/zFin must be finite numbers.", field)

        axis = prim.get("axis", "Z") if kind == "cylinder" else "Z"
        if kind == "cylinder" and axis not in ("Z", "X", "Y"):
            raise ProtocolValidationError("INVALID_AXIS", "Cylinder axis must be Z, X, or Y.", field)

        if axis == "Z" and (prim["zFin"] - prim["zIni"]) < MIN_CURVE_METERS:
            raise ProtocolValidationError("SHORT_HEIGHT", "Primitive height below 3mm tolerance.", field)

    if kind == "box":
        for k in ("x1", "y1", "x2", "y2"):
            if not _is_finite_number(prim.get(k)):
                raise ProtocolValidationError("INVALID_BOX", "Box field '%s' must be finite." % k, field)
        if (prim["x2"] - prim["x1"]) < MIN_CURVE_METERS or (prim["y2"] - prim["y1"]) < MIN_CURVE_METERS:
            raise ProtocolValidationError("SHORT_BOX_DIM", "Box dimensions below 3mm tolerance.", field)
    elif kind == "cylinder":
        axis = prim.get("axis", "Z")
        for k in ("cx", "cy", "radius"):
            if not _is_finite_number(prim.get(k)):
                raise ProtocolValidationError("INVALID_CYLINDER", "Cylinder field '%s' must be finite." % k, field)
        if prim["radius"] < MIN_CURVE_METERS:
            raise ProtocolValidationError("SHORT_RADIUS", "Cylinder radius below 3mm.", field)
        if axis == "X":
            if not _is_finite_number(prim.get("xIni")) or not _is_finite_number(prim.get("xFin")):
                raise ProtocolValidationError("INVALID_CYLINDER", "Horizontal X cylinder requires xIni/xFin.", field)
            if (prim["xFin"] - prim["xIni"]) < MIN_CURVE_METERS:
                raise ProtocolValidationError("SHORT_HEIGHT", "Cylinder X length below 3mm.", field)
        elif axis == "Y":
            if not _is_finite_number(prim.get("yIni")) or not _is_finite_number(prim.get("yFin")):
                raise ProtocolValidationError("INVALID_CYLINDER", "Horizontal Y cylinder requires yIni/yFin.", field)
            if (prim["yFin"] - prim["yIni"]) < MIN_CURVE_METERS:
                raise ProtocolValidationError("SHORT_HEIGHT", "Cylinder Y length below 3mm.", field)
    elif kind == "polygon":
        _validate_points_2d(prim.get("outer"), field + ".outer")
        holes = prim.get("holes")
        if holes is not None:
            if not isinstance(holes, list) or len(holes) > 64:
                raise ProtocolValidationError("INVALID_HOLES", "Polygon holes must be a list.", field + ".holes")
            for h_idx, hole in enumerate(holes):
                _validate_loop_2d(hole, "%s.holes[%d]" % (field, h_idx))
    elif kind == "stadium":
        for k in ("cx", "cy", "rMinor", "halfStraight"):
            if not _is_finite_number(prim.get(k)):
                raise ProtocolValidationError("INVALID_STADIUM", "Stadium field '%s' must be finite." % k, field)
        if prim["rMinor"] < MIN_CURVE_METERS or prim["halfStraight"] < 0:
            raise ProtocolValidationError("INVALID_STADIUM", "Invalid stadium dimensions.", field)
        if prim.get("orientation") not in ("H", "V"):
            raise ProtocolValidationError("INVALID_STADIUM", "Stadium orientation must be H or V.", field)
        inner = prim.get("innerHole")
        if inner is not None:
            if (
                not isinstance(inner, dict)
                or not _is_finite_number(inner.get("rMinor"))
                or not _is_finite_number(inner.get("halfStraight"))
                or inner["rMinor"] < MIN_CURVE_METERS
                or (prim["rMinor"] - inner["rMinor"]) < MIN_CURVE_METERS
            ):
                raise ProtocolValidationError("INVALID_INNER_STADIUM", "Invalid stadium innerHole.", field)
    elif kind == "arc_band":
        for k in ("cx", "cy", "rInt", "rExt", "angIni", "angFin"):
            if not _is_finite_number(prim.get(k)):
                raise ProtocolValidationError("INVALID_ARC_BAND", "arc_band field '%s' must be finite." % k, field)
        sweep = prim["angFin"] - prim["angIni"]
        if sweep < 0.05 or sweep > 1.95 * math.pi:
            raise ProtocolValidationError("INVALID_ARC_SWEEP", "arc_band sweep out of bounds.", field)
        if prim["rInt"] < MIN_CURVE_METERS or (prim["rExt"] - prim["rInt"]) < MIN_CURVE_METERS:
            raise ProtocolValidationError("INVALID_ARC_RADII", "arc_band radii below 3mm.", field)
    elif kind == "revolve":
        _validate_points_2d(prim.get("profile"), field + ".profile")
        for pt in prim["profile"]:
            if pt[0] < -1e-6:
                raise ProtocolValidationError("INVALID_REVOLVE", "Revolve profile radius must be >= 0.", field + ".profile")
        _validate_vec3(prim.get("axisOrigin"), field + ".axisOrigin")
        if "axisDirection" in prim and prim["axisDirection"] is not None:
            _validate_vec3(prim["axisDirection"], field + ".axisDirection")
            ad = prim["axisDirection"]
            if math.sqrt(ad[0] * ad[0] + ad[1] * ad[1] + ad[2] * ad[2]) < 1e-6:
                raise ProtocolValidationError("INVALID_REVOLVE", "Revolve axisDirection cannot be zero.", field)
        ang = prim.get("angle")
        if not _is_finite_number(ang) or ang < 0.05 or ang > (2.0 * math.pi + 1e-4):
            raise ProtocolValidationError("INVALID_REVOLVE", "Revolve angle out of [0.05, 2*pi].", field + ".angle")
        if "startAngle" in prim and prim["startAngle"] is not None and not _is_finite_number(prim["startAngle"]):
            raise ProtocolValidationError("INVALID_REVOLVE", "Revolve startAngle must be finite.", field + ".startAngle")
    elif kind == "sweep":
        _validate_loop_2d(prim.get("profile"), field + ".profile")
        path = prim.get("path")
        if not isinstance(path, list) or len(path) == 0 or len(path) > 256:
            raise ProtocolValidationError("INVALID_SWEEP", "Sweep path must be a non-empty list.", field + ".path")
        for s_idx, seg in enumerate(path):
            sfield = "%s.path[%d]" % (field, s_idx)
            if not isinstance(seg, dict) or seg.get("kind") not in ("line", "arc"):
                raise ProtocolValidationError("INVALID_SWEEP", "Sweep segment must be line or arc.", sfield)
            _validate_vec3(seg.get("start"), sfield + ".start")
            _validate_vec3(seg.get("end"), sfield + ".end")
            if seg["kind"] == "arc":
                _validate_vec3(seg.get("mid"), sfield + ".mid")
        loc = prim.get("profilePlaneLocation")
        if loc is not None and loc not in ("start", "mid", "end"):
            raise ProtocolValidationError("INVALID_SWEEP", "Invalid profilePlaneLocation.", field)
    elif kind == "blend":
        _validate_loop_2d(prim.get("bottomProfile"), field + ".bottomProfile")
        _validate_loop_2d(prim.get("topProfile"), field + ".topProfile")
        top_off = prim.get("topOffset")
        if top_off is not None:
            if (
                not isinstance(top_off, list)
                or len(top_off) != 2
                or not _is_finite_number(top_off[0])
                or not _is_finite_number(top_off[1])
            ):
                raise ProtocolValidationError("INVALID_BLEND", "Blend topOffset must be [dx, dy].", field + ".topOffset")


def _validate_symbolic_line(sym, idx, vis_ids):
    field = "model.symbolicLines[%d]" % idx
    if not isinstance(sym, dict):
        raise ProtocolValidationError("INVALID_SYMBOLIC", "Symbolic line must be an object.", field)
    kind = sym.get("kind")
    _check_non_empty_str(sym.get("id"), field + ".id", max_len=120)
    if "z" in sym and sym["z"] is not None and not _is_finite_number(sym["z"]):
        raise ProtocolValidationError("INVALID_SYMBOLIC", "Symbolic z must be finite.", field)
    if "subcategory" in sym and sym["subcategory"] is not None:
        _check_non_empty_str(sym["subcategory"], field + ".subcategory", max_len=80, disallow_revit_chars=True)
    if "visibilityParamId" in sym and sym["visibilityParamId"] is not None:
        vid = _check_non_empty_str(sym["visibilityParamId"], field + ".visibilityParamId", max_len=120)
        if vid not in vis_ids:
            raise ProtocolValidationError("UNKNOWN_VISIBILITY_PARAM", "Unknown symbolic visibilityParamId.", field)

    if kind == "line":
        for k in ("x1", "y1", "x2", "y2"):
            if not _is_finite_number(sym.get(k)):
                raise ProtocolValidationError("INVALID_SYMBOLIC", "Line coord '%s' must be finite." % k, field)
        if math.hypot(sym["x2"] - sym["x1"], sym["y2"] - sym["y1"]) < MIN_CURVE_METERS:
            raise ProtocolValidationError("SHORT_CURVE", "Symbolic line shorter than 3mm.", field)
    elif kind == "arc":
        for k in ("cx", "cy", "radius", "angIni", "angFin"):
            if not _is_finite_number(sym.get(k)):
                raise ProtocolValidationError("INVALID_SYMBOLIC", "Arc field '%s' must be finite." % k, field)
        if sym["radius"] < MIN_CURVE_METERS:
            raise ProtocolValidationError("SHORT_RADIUS", "Symbolic arc radius below 3mm.", field)
        sweep = sym["angFin"] - sym["angIni"]
        if sweep < 0.05 or sweep > 1.95 * math.pi:
            raise ProtocolValidationError("INVALID_ARC_SWEEP", "Symbolic arc sweep out of bounds.", field)
    else:
        raise ProtocolValidationError("INVALID_SYMBOLIC", "Unsupported symbolic line kind '%s'." % kind, field)


def _validate_connector(conn, idx, vis_ids, seen_ids):
    field = "model.connectors[%d]" % idx
    if not isinstance(conn, dict):
        raise ProtocolValidationError("INVALID_CONNECTOR", "Connector must be an object.", field)
    cid = _check_non_empty_str(conn.get("id"), field + ".id", max_len=120)
    if cid in seen_ids:
        raise ProtocolValidationError("DUPLICATE_CONNECTOR_ID", "Duplicate connector id '%s'." % cid, field)
    seen_ids.add(cid)

    if conn.get("kind") not in VALID_MEP_KINDS:
        raise ProtocolValidationError("INVALID_CONNECTOR_KIND", "Unsupported MEP connector kind.", field)

    for vec_key in ("position", "normal"):
        vec = conn.get(vec_key)
        if (
            not isinstance(vec, list)
            or len(vec) != 3
            or not all(_is_finite_number(v) for v in vec)
        ):
            raise ProtocolValidationError("INVALID_VECTOR", "Connector '%s' must be [x,y,z]." % vec_key, field)

    nx, ny, nz = conn["normal"]
    if math.sqrt(nx * nx + ny * ny + nz * nz) < 1e-6:
        raise ProtocolValidationError("ZERO_NORMAL", "Connector normal cannot be zero.", field)

    if "diameterMeters" in conn and conn["diameterMeters"] is not None:
        if not _is_finite_number(conn["diameterMeters"]) or conn["diameterMeters"] < MIN_CURVE_METERS:
            raise ProtocolValidationError("SHORT_DIAMETER", "Connector diameter below 3mm.", field)

    if "voltage" in conn and conn["voltage"] is not None:
        if not _is_finite_number(conn["voltage"]) or conn["voltage"] <= 0:
            raise ProtocolValidationError("INVALID_VOLTAGE", "Connector voltage must be > 0.", field)

    if "apparentLoadVA" in conn and conn["apparentLoadVA"] is not None:
        if not _is_finite_number(conn["apparentLoadVA"]) or conn["apparentLoadVA"] < 0:
            raise ProtocolValidationError("INVALID_LOAD", "Connector apparentLoadVA must be >= 0.", field)

    if "visibilityParamId" in conn and conn["visibilityParamId"] is not None:
        vid = _check_non_empty_str(conn["visibilityParamId"], field + ".visibilityParamId", max_len=120)
        if vid not in vis_ids:
            raise ProtocolValidationError("UNKNOWN_VISIBILITY_PARAM", "Unknown connector visibilityParamId.", field)


def _validate_identity(ident, field, allow_empty=False):
    if not isinstance(ident, dict):
        raise ProtocolValidationError("INVALID_IDENTITY", "Identity must be an object.", field)
    _ensure_allowed_keys(ident, IDENTITY_ALLOWED_KEYS, field)
    for k in ("description", "typeComments", "manufacturer", "modelCode", "keynote", "classificationCode", "url"):
        if k in ident and ident[k] is not None:
            if not _is_str(ident[k]):
                raise ProtocolValidationError("INVALID_IDENTITY", "Field '%s.%s' must be string." % (field, k), field)
            if len(ident[k]) > 512 or CONTROL_CHARS_RE.search(ident[k]):
                raise ProtocolValidationError("INVALID_IDENTITY", "Invalid characters/length in '%s.%s'." % (field, k), field)
    if "unitCost" in ident and ident["unitCost"] is not None:
        if not _is_finite_number(ident["unitCost"]) or ident["unitCost"] < 0:
            raise ProtocolValidationError("INVALID_UNIT_COST", "unitCost must be a non-negative finite number.", field)
    if not allow_empty:
        if "description" not in ident or "typeComments" not in ident:
            raise ProtocolValidationError("INVALID_IDENTITY", "identity requires description and typeComments.", field)


def _validate_options(options):
    if options is None:
        return {}
    if not isinstance(options, dict):
        raise ProtocolValidationError("INVALID_OPTIONS", "Field 'options' must be an object.", "options")
    _ensure_allowed_keys(options, OPTIONS_ALLOWED_KEYS, "options")
    cleaned = {}
    if "rftPath" in options and options["rftPath"] is not None:
        rft = _check_non_empty_str(options["rftPath"], "options.rftPath", max_len=512)
        if not rft.lower().endswith(".rft"):
            raise ProtocolValidationError("INVALID_RFT_EXTENSION", "rftPath must end with .rft.", "options.rftPath")
        cleaned["rftPath"] = rft
    if "saveDirectory" in options and options["saveDirectory"] is not None:
        cleaned["saveDirectory"] = _check_non_empty_str(
            options["saveDirectory"], "options.saveDirectory", max_len=512
        )
    if "familyFileName" in options and options["familyFileName"] is not None:
        fname = _check_non_empty_str(
            options["familyFileName"],
            "options.familyFileName",
            max_len=120,
            disallow_revit_chars=True,
        )
        if ".." in fname or "/" in fname or "\\" in fname:
            raise ProtocolValidationError(
                "INVALID_FAMILY_FILENAME",
                "familyFileName cannot contain path traversal or separators.",
                "options.familyFileName",
            )
        if fname.lower().endswith(".rfa"):
            fname = fname[:-4]
        cleaned["familyFileName"] = fname
    for bool_key in ("overwriteExisting", "overwriteParameterValues", "replaceExistingForms"):
        if bool_key in options and options[bool_key] is not None:
            if not _is_bool(options[bool_key]):
                raise ProtocolValidationError(
                    "INVALID_OPTIONS",
                    "Field 'options.%s' must be boolean." % bool_key,
                    "options.%s" % bool_key,
                )
            cleaned[bool_key] = options[bool_key]
    return cleaned


def validate_bridge_request(raw):
    """Validates an incoming BridgeSendRequestV1 dictionary strictly (zero-RCE allowlist).

    Returns a normalized copy if valid; otherwise raises ProtocolValidationError.
    """
    if not isinstance(raw, dict):
        raise ProtocolValidationError("INVALID_PAYLOAD", "Request body must be a JSON object.")

    _ensure_allowed_keys(raw, TOP_LEVEL_ALLOWED_KEYS, "request")

    if raw.get("protocolVersion") != PROTOCOL_VERSION or _is_bool(raw.get("protocolVersion")):
        raise ProtocolValidationError(
            "UNSUPPORTED_PROTOCOL",
            "Unsupported protocolVersion; expected %d." % PROTOCOL_VERSION,
            "protocolVersion",
        )

    req_id = _check_non_empty_str(raw.get("requestId"), "requestId", max_len=64)
    if not REQUEST_ID_RE.match(req_id):
        raise ProtocolValidationError("INVALID_REQUEST_ID", "Invalid requestId format.", "requestId")

    action = raw.get("action")
    if action not in VALID_ACTIONS:
        raise ProtocolValidationError("INVALID_ACTION", "Unsupported action '%s'." % action, "action")

    cleaned_options = _validate_options(raw.get("options"))

    model = raw.get("model")
    if not isinstance(model, dict):
        raise ProtocolValidationError("INVALID_MODEL", "Field 'model' must be a JSON object.", "model")
    _ensure_allowed_keys(model, MODEL_ALLOWED_KEYS, "model")

    _check_non_empty_str(model.get("templateId"), "model.templateId", max_len=80)
    type_name = _check_non_empty_str(
        model.get("typeName"), "model.typeName", max_len=128, disallow_revit_chars=True
    )

    if model.get("category") not in VALID_CATEGORIES:
        raise ProtocolValidationError(
            "INVALID_CATEGORY",
            "Category '%s' is not in allowed Revit BuiltInCategory list." % model.get("category"),
            "model.category",
        )

    if "originMode" in model and model["originMode"] is not None:
        if model["originMode"] not in VALID_ORIGIN_MODES:
            raise ProtocolValidationError("INVALID_ORIGIN_MODE", "Invalid originMode.", "model.originMode")

    if "frontSideLabel" in model and model["frontSideLabel"] is not None:
        if model["frontSideLabel"] not in VALID_FRONT_LABELS:
            raise ProtocolValidationError("INVALID_FRONT_LABEL", "Invalid frontSideLabel.", "model.frontSideLabel")

    # Materials
    materials = model.get("materials")
    if not isinstance(materials, list) or len(materials) == 0 or len(materials) > MAX_MATERIALS:
        raise ProtocolValidationError(
            "INVALID_MATERIALS",
            "model.materials must be a non-empty list (max %d)." % MAX_MATERIALS,
            "model.materials",
        )
    mat_ids = set()
    used_param_names = set()
    for idx, mat in enumerate(materials):
        mfield = "model.materials[%d]" % idx
        if not isinstance(mat, dict):
            raise ProtocolValidationError("INVALID_MATERIAL", "Material must be an object.", mfield)
        mid = _check_non_empty_str(mat.get("id"), mfield + ".id", max_len=80)
        if mid in mat_ids:
            raise ProtocolValidationError("DUPLICATE_MATERIAL_ID", "Duplicate material id '%s'." % mid, mfield)
        mat_ids.add(mid)
        _check_non_empty_str(mat.get("revitName"), mfield + ".revitName", max_len=128, disallow_revit_chars=True)
        if "paramName" in mat and mat["paramName"] is not None:
            pname = _check_non_empty_str(mat["paramName"], mfield + ".paramName", max_len=128)
            if not REVIT_NAME_RE.match(pname):
                raise ProtocolValidationError("INVALID_PARAM_NAME", "Invalid material paramName.", mfield)
            if pname.lower() in used_param_names:
                raise ProtocolValidationError("DUPLICATE_PARAM_NAME", "Duplicate material paramName.", mfield)
            used_param_names.add(pname.lower())
        _validate_rgb(mat.get("rgb"), mfield + ".rgb")
        if not _is_finite_number(mat.get("shininess", 60)) or not (0 <= mat.get("shininess", 60) <= 128):
            raise ProtocolValidationError("INVALID_MATERIAL", "shininess must be in [0, 128].", mfield)
        if not _is_finite_number(mat.get("smoothness", 50)) or not (0 <= mat.get("smoothness", 50) <= 100):
            raise ProtocolValidationError("INVALID_MATERIAL", "smoothness must be in [0, 100].", mfield)

    # Info, Visibility & Derived Params
    info_params = model.get("infoParams")
    if not isinstance(info_params, list) or len(info_params) > 128:
        raise ProtocolValidationError("INVALID_INFO_PARAMS", "infoParams must be a list.", "model.infoParams")
    for idx, ip in enumerate(info_params):
        if not isinstance(ip, dict):
            raise ProtocolValidationError("INVALID_INFO_PARAMS", "infoParam must be an object.", "model.infoParams")
        rname = _check_non_empty_str(ip.get("revitName"), "model.infoParams[%d].revitName" % idx, max_len=128)
        if not REVIT_NAME_RE.match(rname):
            raise ProtocolValidationError("INVALID_PARAM_NAME", "Invalid infoParam revitName '%s'." % rname)
        if not _is_finite_number(ip.get("meters")):
            raise ProtocolValidationError("INVALID_INFO_PARAMS", "infoParam meters must be finite.")

    vis_params = model.get("visibilityParams")
    if not isinstance(vis_params, list) or len(vis_params) > 128:
        raise ProtocolValidationError("INVALID_VIS_PARAMS", "visibilityParams must be a list.", "model.visibilityParams")
    base_vis_ids = set()
    vis_ids = set()
    for idx, vp in enumerate(vis_params):
        if not isinstance(vp, dict):
            raise ProtocolValidationError("INVALID_VIS_PARAMS", "visibilityParam must be an object.")
        vid = _check_non_empty_str(vp.get("id"), "model.visibilityParams[%d].id" % idx, max_len=120)
        rname = _check_non_empty_str(vp.get("revitName"), "model.visibilityParams[%d].revitName" % idx, max_len=128)
        if not REVIT_NAME_RE.match(rname):
            raise ProtocolValidationError("INVALID_PARAM_NAME", "Invalid visibility revitName '%s'." % rname)
        if not _is_bool(vp.get("defaultValue")):
            raise ProtocolValidationError("INVALID_VIS_PARAMS", "defaultValue must be boolean.")
        base_vis_ids.add(vid)
        vis_ids.add(vid)

    derived_params = model.get("derivedParams")
    if not isinstance(derived_params, list) or len(derived_params) > 128:
        raise ProtocolValidationError("INVALID_DERIVED_PARAMS", "derivedParams must be a list.", "model.derivedParams")
    for idx, dp in enumerate(derived_params):
        if not isinstance(dp, dict):
            raise ProtocolValidationError("INVALID_DERIVED_PARAMS", "derivedParam must be an object.")
        did = _check_non_empty_str(dp.get("id"), "model.derivedParams[%d].id" % idx, max_len=120)
        rname = _check_non_empty_str(dp.get("revitName"), "model.derivedParams[%d].revitName" % idx, max_len=128)
        if not REVIT_NAME_RE.match(rname):
            raise ProtocolValidationError("INVALID_PARAM_NAME", "Invalid derived revitName '%s'." % rname)
        if dp.get("op") not in ("not", "and"):
            raise ProtocolValidationError("INVALID_DERIVED_PARAMS", "derived op must be 'not' or 'and'.")
        src = _check_non_empty_str(dp.get("sourceRevitName"), "model.derivedParams[%d].sourceRevitName" % idx)
        if not REVIT_NAME_RE.match(src):
            raise ProtocolValidationError("INVALID_PARAM_NAME", "Invalid sourceRevitName '%s'." % src)
        if "sourceRevitNames" in dp and dp["sourceRevitNames"] is not None:
            if not isinstance(dp["sourceRevitNames"], list):
                raise ProtocolValidationError("INVALID_DERIVED_PARAMS", "sourceRevitNames must be list.")
            for sname in dp["sourceRevitNames"]:
                s_clean = _check_non_empty_str(sname, "sourceRevitNames")
                if not REVIT_NAME_RE.match(s_clean):
                    raise ProtocolValidationError("INVALID_PARAM_NAME", "Invalid sourceRevitNames entry.")
        if not _is_bool(dp.get("resolvedValue")):
            raise ProtocolValidationError("INVALID_DERIVED_PARAMS", "resolvedValue must be boolean.")
        vis_ids.add(did)

    # Primitives
    primitives = model.get("primitives")
    if not isinstance(primitives, list) or len(primitives) == 0 or len(primitives) > MAX_PRIMITIVES:
        raise ProtocolValidationError(
            "INVALID_PRIMITIVES",
            "model.primitives must be a non-empty list (max %d)." % MAX_PRIMITIVES,
            "model.primitives",
        )
    solid_ids = set()
    for idx, prim in enumerate(primitives):
        _validate_primitive(prim, idx, mat_ids, vis_ids)
        if not prim.get("isVoid"):
            solid_ids.add(prim["id"])

    for idx, prim in enumerate(primitives):
        if prim.get("isVoid") and prim.get("cutTargetIds"):
            for tid in prim["cutTargetIds"]:
                if tid == prim["id"] or tid not in solid_ids:
                    raise ProtocolValidationError(
                        "INVALID_VOID_CUT",
                        "Void '%s' references invalid or non-solid cutTargetId '%s'." % (prim["id"], tid),
                        "model.primitives[%d].cutTargetIds" % idx,
                    )

    # Optional Symbolic Lines
    sym_lines = model.get("symbolicLines")
    if sym_lines is not None:
        if not isinstance(sym_lines, list) or len(sym_lines) > MAX_SYMBOLIC_LINES:
            raise ProtocolValidationError("INVALID_SYMBOLIC", "symbolicLines must be a list.")
        for idx, sym in enumerate(sym_lines):
            _validate_symbolic_line(sym, idx, vis_ids)

    # Optional MEP Connectors
    connectors = model.get("connectors")
    if connectors is not None:
        if not isinstance(connectors, list) or len(connectors) > MAX_CONNECTORS:
            raise ProtocolValidationError("INVALID_CONNECTORS", "connectors must be a list.")
        seen_conn_ids = set()
        for idx, conn in enumerate(connectors):
            _validate_connector(conn, idx, vis_ids, seen_conn_ids)

    # Identity
    _validate_identity(model.get("identity"), "model.identity", allow_empty=False)

    # Optional Type Variants
    variants = model.get("typeVariants")
    if variants is not None:
        if not isinstance(variants, list) or len(variants) > MAX_VARIANTS:
            raise ProtocolValidationError("INVALID_VARIANTS", "typeVariants must be a list.")
        seen_v_names = set([type_name.lower()])
        for idx, tv in enumerate(variants):
            vfield = "model.typeVariants[%d]" % idx
            if not isinstance(tv, dict):
                raise ProtocolValidationError("INVALID_VARIANT", "Type variant must be an object.", vfield)
            _check_non_empty_str(tv.get("id"), vfield + ".id", max_len=120)
            vname = _check_non_empty_str(tv.get("typeName"), vfield + ".typeName", max_len=128, disallow_revit_chars=True)
            if vname.lower() in seen_v_names:
                raise ProtocolValidationError(
                    "DUPLICATE_TYPE_NAME",
                    "Type variant '%s' duplicates another typeName." % vname,
                    vfield,
                )
            seen_v_names.add(vname.lower())
            if tv.get("visibilityOverrides") is not None:
                if not isinstance(tv["visibilityOverrides"], dict):
                    raise ProtocolValidationError("INVALID_VARIANT", "visibilityOverrides must be dict.", vfield)
                for vk, vv in tv["visibilityOverrides"].items():
                    if vk not in base_vis_ids or not _is_bool(vv):
                        raise ProtocolValidationError("INVALID_VARIANT", "Invalid visibilityOverride in variant.", vfield)
            if tv.get("materialOverrides") is not None:
                if not isinstance(tv["materialOverrides"], dict):
                    raise ProtocolValidationError("INVALID_VARIANT", "materialOverrides must be dict.", vfield)
                for mk, mv in tv["materialOverrides"].items():
                    if mk not in mat_ids or not isinstance(mv, dict):
                        raise ProtocolValidationError("INVALID_VARIANT", "Invalid materialOverride in variant.", vfield)
                    _validate_rgb(mv.get("rgb"), vfield + ".materialOverrides." + mk)
                    if mv.get("revitName") is not None:
                        _check_non_empty_str(mv["revitName"], vfield + ".revitName", disallow_revit_chars=True)
            if tv.get("identity") is not None:
                _validate_identity(tv["identity"], vfield + ".identity", allow_empty=True)

    # Optional Shared Parameters
    sp = model.get("sharedParameters")
    if sp is not None:
        if not isinstance(sp, dict):
            raise ProtocolValidationError("INVALID_SHARED_PARAMS", "sharedParameters must be an object.")
        _ensure_allowed_keys(sp, frozenset(("filePath", "bindInfoParams")), "model.sharedParameters")
        if sp.get("filePath") is not None:
            sp_path = _check_non_empty_str(sp["filePath"], "model.sharedParameters.filePath", max_len=512)
            if not sp_path.lower().endswith(".txt"):
                raise ProtocolValidationError(
                    "INVALID_SHARED_PARAMS",
                    "sharedParameters.filePath must point to a .txt file.",
                    "model.sharedParameters.filePath",
                )
        if sp.get("bindInfoParams") is not None and not _is_bool(sp["bindInfoParams"]):
            raise ProtocolValidationError("INVALID_SHARED_PARAMS", "bindInfoParams must be boolean.")

    # Bounds
    for bkey in ("fullBounds", "activeBounds"):
        bounds = model.get(bkey)
        if (
            not isinstance(bounds, list)
            or len(bounds) != 6
            or not all(_is_finite_number(v) for v in bounds)
        ):
            raise ProtocolValidationError("INVALID_BOUNDS", "Field 'model.%s' must be 6 finite numbers." % bkey)

    return {
        "protocolVersion": PROTOCOL_VERSION,
        "requestId": req_id,
        "action": action,
        "model": model,
        "options": cleaned_options,
    }


def validate_pair_request(raw):
    """Validates an optional JSON body sent to POST /api/v1/pair."""
    if raw is None:
        return {"protocolVersion": PROTOCOL_VERSION, "clientName": "KubicBIM Web", "pairingCode": None}
    if not isinstance(raw, dict):
        raise ProtocolValidationError("INVALID_PAYLOAD", "Pair request body must be a JSON object.")
    _ensure_allowed_keys(raw, PAIR_ALLOWED_KEYS, "pair")
    if "protocolVersion" in raw:
        if raw.get("protocolVersion") != PROTOCOL_VERSION or _is_bool(raw.get("protocolVersion")):
            raise ProtocolValidationError(
                "UNSUPPORTED_PROTOCOL",
                "Unsupported protocolVersion; expected %d." % PROTOCOL_VERSION,
                "protocolVersion",
            )
    client_name = "KubicBIM Web"
    if raw.get("clientName") is not None:
        client_name = _check_non_empty_str(raw.get("clientName"), "clientName", max_len=64)
    pairing_code = None
    if raw.get("pairingCode") is not None:
        code_clean = _check_non_empty_str(raw.get("pairingCode"), "pairingCode", max_len=16).replace("-", "").replace(" ", "")
        if not PAIRING_CODE_RE.match(code_clean):
            raise ProtocolValidationError("INVALID_PAIRING_CODE", "pairingCode must be 6 digits.", "pairingCode")
        pairing_code = code_clean
    return {
        "protocolVersion": PROTOCOL_VERSION,
        "clientName": client_name,
        "pairingCode": pairing_code,
    }


def constant_time_token_equals(provided, expected):
    """Constant-time token comparison safe for both IronPython 2.7 and Python 3."""
    if not _is_str(provided) or not _is_str(expected):
        return False
    a = provided.strip()
    b = expected.strip()
    if not a or not b:
        return False
    a_bytes = a.encode("utf-8")
    b_bytes = b.encode("utf-8")
    if hasattr(hmac, "compare_digest"):
        return hmac.compare_digest(a_bytes, b_bytes)
    if len(a_bytes) != len(b_bytes):
        return False
    diff = 0
    for x, y in zip(a_bytes, b_bytes):
        diff |= ord(x) ^ ord(y) if isinstance(x, str) else (x ^ y)
    return diff == 0


def is_origin_allowed(origin, allowed_origins):
    """Strict CORS origin validation (never wildcard '*')."""
    if not origin:
        # Non-browser clients (e.g. curl/tests without Origin header) are permitted
        # only when authenticated via token; CORS headers are simply omitted.
        return True
    if not _is_str(origin):
        return False
    norm = origin.strip().rstrip("/")
    if not norm:
        return False
    allowed_set = set([o.strip().rstrip("/") for o in (allowed_origins or []) if _is_str(o) and o.strip()])
    return norm in allowed_set
