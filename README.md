# LabLens

A Bennett University electronics-lab prototype. Students can identify equipment from a camera frame or uploaded photo, open a related demo experiment, and record breadboard observations.

![LabLens homepage in dark mode with a breadboard inspection demo](docs/lablens-home.webp)

## Run locally

1. Install Python 3. No package installation or API key is needed.
2. From the repository root, run `python3 -m http.server 8080 --directory dist`.
3. Open `http://localhost:8080`. For mobile camera testing on another device, serve `dist/` over HTTPS and allow camera access.

## Demo

- Start on the homepage. Browse the five experiment cards directly below the hero.
- Open **Scan**. Upload a sharp photo with the instrument label in view, or select **Enable camera**, frame the front panel, and select **Identify instrument**.
- Select **Open experiment workspace** on the result. For the breadboard, select **Simulate fix**, scan again, and log the observation. Download the CSV from **Observations**.
- Sample frames are available on the scanner page if you do not have equipment.

## How it works

The scanner uses Tesseract’s neural OCR in a browser worker to read printed instrument labels and match them against the five instrument categories in `dist/experiments.json`. Reference-image matching handles supplied examples and suggests possible matches for similar images. A manual selection remains available if the scan is unclear. Images are processed on-device. The catalog uses fictional demo records and instrument images. It is not connected to a university system.

The separate breadboard workspace uses color markers to check jumper placement. Its cropped display reader can suggest seven-segment multimeter readings. Observations are stored in the current browser.

The vendored OCR runtime and language data notices are in `dist/ocr/`.
