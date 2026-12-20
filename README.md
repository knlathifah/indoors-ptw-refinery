# Permit to Work & Gas Safety: an ArcGIS Indoors use case for Indonesian oil & gas

**Live demo:** https://knlathifah.github.io/indoors-ptw-refinery/

This demo takes [ArcGIS Indoors](https://www.esri.com/en-us/arcgis/products/arcgis-indoors/overview) into a process plant. The setting is the three-level compressor & pump house of a **fictional** refinery unit in East Kalimantan (Teratai Refinery, Unit 300). Its floor-aware indoor map becomes the common operating picture for the **permit to work (PTW)** process.

![Gas high alarm during a methane leak drill](docs/screenshot.jpg)

## The problem

On a refinery unit, several crews work at the same time: hot work, confined-space entry, line breaking, electrical isolation and scaffolding. A paper or spreadsheet PTW system shows each permit on its own. It does not show that a welding job is 9 m from an open sump pit, sits inside a Zone 1 area, or is directly above another crew one deck down. Simultaneous operations (SIMOPS) are where incidents start.

## What the demo does

| Need | How the app handles it |
|---|---|
| One picture of the unit | Floor-aware map of 3 levels (EL +0, +5, +10) showing units, hazardous-area classification (Zone 1 / Zone 2), 28 tagged equipment items with status and criticality, 16 fixed gas detectors and every permit's work area. |
| SIMOPS checks on every permit | Hot work in Zone 1 (blocked) or Zone 2 (gas monitoring and fire watch). Running hydrocarbon equipment inside the work area. Isolations not confirmed (LOTO). Hot work within 15 m of a confined-space entry or a line break. Hot work directly above or below other work. Gas present at the work area. |
| Raise a new permit | **＋ New permit**, then click two corners on the map. The checks run live as you change the permit type and isolations, before you submit for approval. |
| Approve, suspend, close | Pending permits can be approved only when no blocking conflict remains. Active permits can be suspended or closed out. |
| Gas release drill | Two scenarios: a methane leak at the K-301A seal and an H₂S release at V-302. Detectors read the growing cloud, including on the deck above. A high alarm raises the unit alarm, stops all hot work and lists the permits to suspend, with a one-click **Suspend affected permits**. |

## Data model

The layers follow the ArcGIS Indoors information model, plus O&G layers:

| File | Contents |
|---|---|
| `facilities`, `levels`, `units` | Indoors model: `FACILITY_ID`, `LEVEL_ID`, `VERTICAL_ORDER`, `UNIT_ID`, `USE_TYPE` |
| `hazard_zones` | `ZONE` (Zone 1 / Zone 2), `LEVEL_ID` |
| `equipment` | `TAG`, `EQUIP_CLASS`, `SERVICE`, `CRITICALITY`, `STATUS`, `NEXT_PM`, `RUN_HOURS` |
| `gas_detectors` | `DET_ID`, `GAS` (LEL / H2S), `ALARM_LOW`, `ALARM_HIGH`, `LAST_BUMP_TEST` |
| `permits` | `PERMIT_ID`, `PERMIT_TYPE`, `STATUS`, `WORK_DESC`, `PERFORMER`, `ISOLATIONS`, `VALID_FROM/TO`, work-area polygon |

`tools/gen_data.py` regenerates every file.

## ArcGIS Online

The layers are published as hosted feature layers, together with a floor-aware web map (*Teratai Refinery Unit 300 – Permit to Work & Gas Safety (demo)*), in the author's ArcGIS Online organization.

## Stack

- ArcGIS Maps SDK for JavaScript 4.34, in plain HTML, CSS and JS with no build step
- SIMOPS rule engine and a Gaussian-style gas dispersion toy model, both in the browser
- Hosted on GitHub Pages

## Next steps toward a real deployment

- Feed detector readings from the plant historian or the DCS (for example PI) through ArcGIS Velocity
- Link permits to the site's ePTW or CMMS (for example SAP PM work orders) by `PERMIT_ID` and `TAG`
- Bring in the P&IDs and the utility network so an isolation can be traced to every valve it needs (a utility network trace)
- Use Indoors Mobile and Field Maps for gas tests and permit sign-off at the work site

---
*The refinery, tags, companies and readings are invented. The location is only for illustration. The rules are simplified and do not replace a site's PTW procedure.*
