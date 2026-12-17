# 🛰️ MMM-DeepSpaceSignals

A MagicMirror² module that polls various astronomy data sources for new and unusual signals.  
It can show recent **Fast Radio Bursts**, **gravitational-wave catalog entries**, and **pulsar observations**.
It can also display the latest **NASA Astronomy Picture of the Day (APOD)**.

---

## 🛠️ Installation

```bash
cd ~/MagicMirror/modules
git clone https://github.com/PierreGode/MMM-DeepSpaceSignals
cd MMM-DeepSpaceSignals
npm install
```

The module uses a Node helper to fetch data server-side. Your configuration is sent to the helper when the module starts, and it handles periodic updates.

---

## 🔄 Update

```bash
cd ~/MagicMirror/modules/MMM-DeepSpaceSignals
git pull
npm install
```

---

## 🐍 Optional: Python Pulsar Support (ATNF Fetcher)

If the optional Python dependencies are installed, the Node helper will run
`pulsar_fetcher.py` automatically the first time it needs a local
`pulsars.json` file. The script now writes this file to the module directory so
the helper can load it without needing a specific working directory. You can
also point `apiUrls.pulsar` directly to a Python script (e.g. `fetch_pulsars.py`).
If the URL ends with `.py`, the helper executes the script and expects JSON on
stdout. Install the required packages, for example on Raspberry Pi:

```bash
pip install psrqpy astropy --break-system-packages
```

The example scripts query the ATNF catalogue and either write the results to
`pulsars.json` or output JSON directly.

If your Python script emits runtime warnings to stdout, earlier versions of the
helper could fail with a **"Pulsar unrecognized content"** message. The helper
now trims non‑JSON lines before parsing so such warnings no longer break the
parsing step.

---

## ⚙️ Configuration

Add the module to the `modules` array in `config.js`:

```javascript
{
  module: "MMM-DeepSpaceSignals",
  position: "top_right",
  config: {
    updateInterval: 10 * 60 * 1000,
    maxWidth: "340px",
    sources: {
      frb: true,
      gravitational: true,
      pulsar: false,
      apod: true
    },
    apiUrls: {
      frb: "data/frb_sample.json",
      frbBackup: null,
      gravitational: "https://gwosc.org/api/v2/event-versions?lastver=true&include-default-parameters=true&pagesize=20",
      pulsar: "fetch_pulsars.py",
      apod: "https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=1"
    },
    minStrength: {
      frb: null,
      gravitational: null,
      pulsar: null,
      apod: null
    }
  }
}
```

`intensity` values depend on the data source:
- FRB events use **fluence (Jy·ms)**
- GWOSC v2 entries show **network SNR** when the catalog provides it (otherwise “SNR unavailable”). The default shows the latest 20 entries by event time, not live alerts.
- Pulsars may report **signal-to-noise ratio (SNR)**

### Intensity Levels

The value in the **Intensity** column is color‑coded to make reading the table easier:

| Fluence (Jy·ms) | Interpretation | Notes |
|-------------------|---------------|-------|
| <span style="color:#4d4dff;">&lt; 1</span> | Very weak | Hard to detect, may be near background noise |
| <span style="color:#00cc00;">1 – 5</span> | Weak to moderate | Common range for many typical FRBs |
| <span style="color:#cccc00;">5 – 20</span> | Moderate to strong | Likely detectable with medium-sized radio arrays |
| <span style="color:#ff8800;">&gt; 20</span> | Strong or rare | May indicate nearby or unusually energetic source |
| <span style="color:#ff4040;">&gt; 100</span> | Extremely strong (rare) | Often referred to as "giant bursts" or hyperflares |

---

## 🧠 Signal Types Explained

This module detects and displays multiple types of deep space signals. Here's what each one means:

### 💥 FRB – Fast Radio Burst
Fast Radio Bursts are extremely brief but powerful pulses of radio waves from deep space.  
- Duration: milliseconds  
- Possible sources: magnetars, neutron stars, or unknown phenomena  
- Measured in **fluence** (Jy·ms)  
- Often mysterious and still under research

### 🌊 GE – Gravitational Events (Gravitational Waves)
Gravitational waves are ripples in the fabric of spacetime, typically caused by:  
- Colliding black holes  
- Merging neutron stars  
- Detected by observatories like **LIGO** and **Virgo**  
- Strength is indicated by a **significance score** or **FAP** (False Alarm Probability)

### 🌟 Pulsar
Pulsars are fast-rotating neutron stars that emit beams of electromagnetic radiation.  
- Often observed as regular pulses (like a cosmic lighthouse)  
- Identified by **SNR** (Signal-to-Noise Ratio), rotation speed, or pulse period  
- Useful for studying extreme physics like gravity and magnetism

---

## 🌐 Data Sources

The helper polls the following public APIs:

| Source          | Description                         | API Key Required |
|-----------------|-------------------------------------|------------------|
| **CHIME/FRB**   | Recent Fast Radio Burst detections  | ❌ No            |
| **CHIME/FRB (backup)** | Mirror of FRB events             | ❌ No            |
| **GWOSC**        | Gravitational-wave catalog           | ❌ No            |
| **ATNF Pulsars**| Pulsar observations (JSON or script)| ❌ / Optional    |
| **NASA APOD**   | Daily astronomy image + caption     | ❌ No    |

> When enabled, the module displays the APOD image and its explanation directly in the table if the media type is an image. The image is constrained to a maximum width of 200 px to fit nicely inside the module. If the caption is longer than 10 lines it appears in a scrollable box that scrolls over 40&nbsp;seconds and then pauses for 10&nbsp;seconds before restarting.

If the primary FRB endpoint is unreachable (e.g., 404 error), the module
tries the `frbBackup` URL. If that also fails, it loads the local file
`data/frb_sample.json`.

NASA’s [APOD Basic feed](https://api.nasa.gov/assets/files/apod/APOD-APIs-and-RSS-info.pdf) does not require an API key. If your `config.js` explicitly sets `apiUrls.apod` to the old `api.nasa.gov/planetary/apod` endpoint, replace it with the APOD URL in the example above. Working custom feeds can still return a single legacy-style APOD object.

Run the APOD regression tests with `node --test test/apod.test.js` (Node.js 18+). Set `APOD_LIVE_TEST=1` to also test the live NASA endpoints and image URLs.

---

## 📃 License

MIT © [Pierre Gode](https://github.com/PierreGode)

The default gravitational-wave feed uses [GWOSC API v2](https://gwosc.org/api/). No key or config change is needed when using the default. If `config.js` explicitly sets the old GWOSC URL, remove that override or replace it with the v2 example above. Custom legacy feeds with an `events` object or array are still accepted.

Run the gravitational-wave regression tests with `node --test test/gwosc.test.js` (Node.js 18+).
