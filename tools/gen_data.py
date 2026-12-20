"""Fictional refinery compressor & pump house (3 levels) for an ArcGIS Indoors
O&G demo: equipment (vertical assets), hazardous-area zones, gas detectors and
permits to work. Writes Indoors-model layers plus PTW data."""
import json, math, os, random

random.seed(300)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
os.makedirs(OUT, exist_ok=True)

LON0, LAT0, ROT = 116.90200, -1.20400, math.radians(-15)
M_LAT, M_LON = 110574.0, 111320.0 * math.cos(math.radians(LAT0))
def ll(x, y):
    xr, yr = x * math.cos(ROT) - y * math.sin(ROT), x * math.sin(ROT) + y * math.cos(ROT)
    return [round(LON0 + xr / M_LON, 8), round(LAT0 + yr / M_LAT, 8)]
def rect(b):
    x0, y0, x1, y1 = b
    return [[ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)]]
fc = lambda f: {"type": "FeatureCollection", "features": f}
feat = lambda g, p: {"type": "Feature", "geometry": g, "properties": p}
poly = lambda b: {"type": "Polygon", "coordinates": rect(b)}
pt = lambda x, y: {"type": "Point", "coordinates": ll(x, y)}

FAC, FAC_NAME = "TRU300", "Teratai Refinery – Unit 300 Compressor & Pump House"
LEVELS = [("TRU300.EL0", "Ground EL +0.0", "+0", 0), ("TRU300.EL5", "Mezzanine EL +5.0", "+5", 1), ("TRU300.EL10", "Upper deck EL +10.0", "+10", 2)]
L0, L1, L2 = (l[0] for l in LEVELS)
UNITS = {
    L0: [("CMP", "Compressor Bay", "Process Area", (0, 0, 45, 32)), ("PMP", "Pump Bay", "Process Area", (45, 0, 80, 32)),
         ("LOR", "Lube Oil Room", "Utility", (80, 0, 100, 16)), ("FWP", "Fire Water Pump Room", "Utility", (80, 16, 100, 32)),
         ("ACC", "Access Way", "Corridor", (0, 32, 100, 38)), ("WSH", "Maintenance Workshop", "Workshop", (0, 38, 30, 50)),
         ("STW", "Stair West", "Stairs", (30, 38, 36, 50)), ("CHM", "Chemical Store", "Storage", (36, 38, 60, 50)),
         ("SMP", "Drain Sump Pit (confined space)", "Confined Space", (60, 38, 76, 50)), ("SAM", "Sample Station", "Process Area", (76, 38, 94, 50)),
         ("STE", "Stair East", "Stairs", (94, 38, 100, 50))],
    L1: [("CMD", "Compressor Deck", "Process Area", (0, 0, 45, 32)), ("COL", "Air Cooler Deck", "Process Area", (45, 0, 80, 32)),
         ("VLV", "Valve Platform", "Process Area", (80, 0, 100, 32)), ("WLK", "Walkway", "Corridor", (0, 32, 100, 38)),
         ("INS", "Instrument Room", "Technical Room", (0, 38, 30, 50)), ("STW", "Stair West", "Stairs", (30, 38, 36, 50)),
         ("PRK", "Pipe Rack", "Pipe Rack", (36, 38, 94, 50)), ("STE", "Stair East", "Stairs", (94, 38, 100, 50))],
    L2: [("CCR", "Central Control Room", "Control Room", (0, 0, 35, 24)), ("DCS", "DCS / Server Room", "Technical Room", (0, 24, 35, 32)),
         ("MCC", "MCC & Substation", "Electrical", (35, 0, 75, 32)), ("BAT", "Battery Room", "Electrical", (75, 0, 100, 16)),
         ("UPS", "UPS Room", "Electrical", (75, 16, 100, 32)), ("COR", "Corridor", "Corridor", (0, 32, 100, 38)),
         ("PTO", "Permit Office", "Office", (0, 38, 30, 50)), ("STW", "Stair West", "Stairs", (30, 38, 36, 50)),
         ("ANH", "Analyzer House", "Technical Room", (36, 38, 60, 50)), ("HVC", "HVAC Plant", "Utility", (60, 38, 94, 50)),
         ("STE", "Stair East", "Stairs", (94, 38, 100, 50))],
}
ZONES = [  # hazardous area classification (IEC 60079-10-1 style), per level
    (L0, "Zone 2", (0, 0, 100, 38)), (L0, "Zone 1", (6, 6, 40, 26)), (L0, "Zone 1", (48, 8, 78, 24)),
    (L0, "Zone 1", (60, 38, 94, 50)), (L1, "Zone 2", (0, 0, 100, 38)), (L1, "Zone 1", (80, 4, 100, 28)),
    (L1, "Zone 2", (36, 38, 94, 50)), (L2, "Zone 2", (36, 38, 60, 50)),
]
# tag, name, class, service, criticality, status, level, x, y
EQUIP = [
    ("K-301A", "Gas Compressor A", "Compressor", "Hydrocarbon gas", "A", "Running", L0, 14, 12),
    ("K-301B", "Gas Compressor B", "Compressor", "Hydrocarbon gas", "A", "Standby", L0, 32, 12),
    ("V-301", "Suction KO Drum", "Vessel", "Hydrocarbon gas", "A", "Running", L0, 8, 24),
    ("LO-301", "Lube Oil Console", "Package", "Lube oil", "B", "Running", L0, 88, 8),
    ("P-301A", "Crude Charge Pump A", "Pump", "Crude oil", "A", "Running", L0, 52, 12),
    ("P-301B", "Crude Charge Pump B", "Pump", "Crude oil", "A", "Isolated", L0, 60, 12),
    ("P-302A", "Condensate Pump A", "Pump", "Condensate", "B", "Running", L0, 56, 27),
    ("P-302B", "Condensate Pump B", "Pump", "Condensate", "B", "Standby", L0, 66, 20),
    ("V-302", "Sour Water Drum", "Vessel", "Sour water (H2S)", "A", "Running", L0, 74, 26),
    ("P-303", "Sump Pump", "Pump", "Oily water", "C", "Isolated", L0, 68, 44),
    ("FWP-01", "Diesel Fire Water Pump", "Pump", "Fire water", "A", "Standby", L0, 90, 24),
    ("SC-301", "Sample Cooler", "Exchanger", "Crude oil", "C", "Running", L0, 84, 44),
    ("E-301A", "Air Cooler A", "Exchanger", "Hydrocarbon gas", "B", "Running", L1, 52, 9),
    ("E-301B", "Air Cooler B", "Exchanger", "Hydrocarbon gas", "B", "Running", L1, 62, 9),
    ("E-301C", "Air Cooler C", "Exchanger", "Hydrocarbon gas", "B", "Running", L1, 72, 9),
    ("V-303", "Discharge Drum", "Vessel", "Hydrocarbon gas", "A", "Running", L1, 20, 16),
    ("MOV-301", "Compressor Suction MOV", "Valve", "Hydrocarbon gas", "A", "Running", L1, 84, 8),
    ("MOV-302", "Pump Discharge MOV", "Valve", "Crude oil", "A", "Isolated", L1, 90, 16),
    ("MOV-303", "Flare Header MOV", "Valve", "Hydrocarbon gas", "A", "Running", L1, 96, 24),
    ("PSV-301", "Discharge Drum PSV", "Relief valve", "Hydrocarbon gas", "A", "Running", L1, 26, 22),
    ("PSV-302", "Pump Discharge PSV", "Relief valve", "Crude oil", "A", "Maintenance", L1, 88, 20),
    ("CV-305", "Anti-surge Control Valve", "Valve", "Hydrocarbon gas", "A", "Running", L1, 36, 8),
    ("MCC-301", "Motor Control Centre 301", "Electrical", "Electrical", "A", "Running", L2, 45, 12),
    ("TR-301", "Transformer 6.6/0.4 kV", "Electrical", "Electrical", "A", "Running", L2, 66, 22),
    ("UPS-301", "UPS 301", "Electrical", "Electrical", "A", "Running", L2, 86, 24),
    ("BAT-301", "Battery Bank 301", "Electrical", "Electrical", "B", "Running", L2, 86, 8),
    ("DCS-01", "DCS Cabinets", "Control system", "Instrument", "A", "Running", L2, 16, 28),
    ("AN-301", "Gas Chromatograph", "Analyzer", "Hydrocarbon gas", "B", "Running", L2, 48, 44),
]
DET = [  # id, kind, level, x, y
    ("GD-301", "LEL", L0, 10, 4), ("GD-302", "LEL", L0, 24, 18), ("GD-303", "LEL", L0, 38, 4), ("GD-304", "LEL", L0, 52, 20),
    ("GD-305", "LEL", L0, 70, 6), ("GD-306", "LEL", L0, 86, 35), ("GD-307", "LEL", L0, 68, 47), ("GD-308", "LEL", L1, 12, 26),
    ("GD-309", "LEL", L1, 40, 20), ("GD-310", "LEL", L1, 66, 20), ("GD-311", "LEL", L1, 92, 6), ("GD-312", "LEL", L2, 50, 47),
    ("HD-301", "H2S", L0, 78, 20), ("HD-302", "H2S", L0, 86, 47), ("HD-303", "H2S", L0, 62, 30), ("HD-304", "H2S", L1, 80, 30),
]
NOW = "2026-12-21T08:00:00+08:00"
PERMITS = [
    ("PTW-2612-0412", "Hot Work", "Active", L1, (40, 40, 55, 48), "Weld new pipe support on rack bay 3", "PT Borneo Fabrikasi (contractor)", [], 4, "07:30", "17:00"),
    ("PTW-2612-0413", "Confined Space Entry", "Active", L0, (62, 40, 74, 48), "Desludge drain sump pit", "Maintenance crew B", ["P-303"], 3, "07:00", "15:00"),
    ("PTW-2612-0414", "Hot Work", "Active", L0, (4, 40, 26, 48), "Grinding and cutting in workshop", "Maintenance crew A", [], 2, "08:00", "16:00"),
    ("PTW-2612-0415", "Cold Work – Line Breaking", "Active", L1, (82, 12, 98, 22), "Remove PSV-302 for bench test", "Mechanical team", ["MOV-302", "PSV-302"], 3, "07:30", "13:00"),
    ("PTW-2612-0416", "Hot Work", "Active", L0, (52, 24, 64, 31), "Cut old pipe bracket near condensate pumps", "PT Borneo Fabrikasi (contractor)", [], 2, "09:00", "12:00"),
    ("PTW-2612-0417", "Electrical Isolation (LOTO)", "Active", L2, (40, 6, 55, 18), "Isolate feeder for P-301B motor overhaul", "Electrical team", ["P-301B"], 2, "06:30", "18:00"),
    ("PTW-2612-0418", "Work at Height", "Active", L1, (58, 3, 76, 14), "Scaffold for air cooler fan inspection", "PT Scaffolding Kaltim (contractor)", [], 5, "07:00", "17:00"),
    ("PTW-2612-0419", "Hot Work", "Pending approval", L0, (12, 8, 22, 18), "Weld instrument bracket on K-301A skid", "PT Borneo Fabrikasi (contractor)", [], 2, "10:00", "14:00"),
    ("PTW-2612-0420", "Cold Work", "Pending approval", L0, (44, 6, 56, 16), "Replace pressure gauge on P-301A", "Instrument team", [], 2, "10:00", "11:30"),
]

levels = fc([feat(poly((0, 0, 100, 50)), {"LEVEL_ID": l, "FACILITY_ID": FAC, "NAME": n, "NAME_SHORT": s, "LEVEL_NUMBER": o,
                                          "VERTICAL_ORDER": o, "ELEVATION_RELATIVE": o * 5.0}) for l, n, s, o in LEVELS])
facilities = fc([feat(poly((0, 0, 100, 50)), {"FACILITY_ID": FAC, "NAME": FAC_NAME, "NAME_LONG": FAC_NAME + " (fictional demo)",
                                              "ADDRESS": "Kalimantan Timur (demo location)", "HEIGHT_RELATIVE": 15})])
units = fc([feat(poly(b), {"UNIT_ID": f"{lid}.{c}", "NAME": n, "USE_TYPE": u, "LEVEL_ID": lid, "FACILITY_ID": FAC,
                           "AREA_M2": (b[2] - b[0]) * (b[3] - b[1]), "BOX": list(b)}) for lid, us in UNITS.items() for c, n, u, b in us])
zones = fc([feat(poly(b), {"ZONE_ID": f"HAZ-{i:02d}", "ZONE": z, "LEVEL_ID": lid, "BOX": list(b)}) for i, (lid, z, b) in enumerate(ZONES, 1)])
def pm():
    return f"2027-{random.randint(1, 4):02d}-{random.randint(1, 28):02d}"
equip = fc([feat(pt(x, y), {"TAG": t, "NAME": n, "EQUIP_CLASS": c, "SERVICE": s, "CRITICALITY": k, "STATUS": st, "LEVEL_ID": lid,
                            "X_LOCAL": x, "Y_LOCAL": y, "LAST_INSPECTION": f"2026-{random.randint(6, 12):02d}-{random.randint(1, 28):02d}",
                            "NEXT_PM": pm(), "RUN_HOURS": random.randint(1200, 42000) if c in ("Compressor", "Pump") else None})
            for t, n, c, s, k, st, lid, x, y in EQUIP])
dets = fc([feat(pt(x, y), {"DET_ID": d, "GAS": g, "LEVEL_ID": lid, "X_LOCAL": x, "Y_LOCAL": y,
                           "UNIT": "%LEL" if g == "LEL" else "ppm", "ALARM_LOW": 20 if g == "LEL" else 10, "ALARM_HIGH": 40 if g == "LEL" else 15,
                           "LAST_BUMP_TEST": f"2026-12-{random.randint(1, 18):02d}"}) for d, g, lid, x, y in DET])
permits = fc([feat(poly(b), {"PERMIT_ID": i, "PERMIT_TYPE": t, "STATUS": s, "LEVEL_ID": lid, "WORK_DESC": d, "PERFORMER": who,
                             "ISOLATIONS": ", ".join(iso), "PERSONNEL": n, "VALID_FROM": f"2026-12-21 {a}", "VALID_TO": f"2026-12-21 {z}",
                             "ISSUER": "Area Authority – Unit 300", "BOX": list(b)})
               for i, t, s, lid, b, d, who, iso, n, a, z in PERMITS])
meta = {"facility": FAC, "name": FAC_NAME, "origin": [LON0, LAT0], "rotation_deg": math.degrees(ROT), "m_per_deg": [M_LON, M_LAT], "now": NOW,
        "levels": [{"id": l, "name": n, "short": s, "order": o} for l, n, s, o in LEVELS],
        "muster": {"name": "Muster Point M-3 (north gate)", "x": 50, "y": 70}}
for name, obj in [("facilities", facilities), ("levels", levels), ("units", units), ("hazard_zones", zones), ("equipment", equip),
                  ("gas_detectors", dets), ("permits", permits)]:
    json.dump(obj, open(os.path.join(OUT, f"{name}.geojson"), "w"), ensure_ascii=False)
json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), ensure_ascii=False)
print(len(units["features"]), "units", len(EQUIP), "equipment", len(DET), "detectors", len(PERMITS), "permits")
