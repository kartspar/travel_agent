# 2026 Outrights Calculator

A web-based dashboard to compute monthly outrights for 2026 based on EFFR and FOMC meeting changes.

## Setup & Run

Simply open `index.html` in your browser to use the dashboard.

For a local server, use PowerShell (included with Windows):

Open PowerShell or terminal and run:
```powershell
cd "c:\Users\kartik.parashar\Documents\calculator"
# Start a local HTTP server from another terminal
```

Or open the files directly:
- [index.html](index.html) - Open this in your browser

## Usage

- **EFFR**: Enter current effective federal funds rate (e.g. `5.25%` or `525bps`)
- **Meeting Changes**: For each FOMC date, enter the expected rate change (e.g. `+25bps`, `-0.25%`, or `0bps`)
- **Compute**: Click to recalculate monthly outrights
- **Download CSV**: Export results to CSV file

## How it Works

- Iterates through each day of 2026
- Applies FOMC meeting rate changes **effective the next day** after the meeting
- Computes daily-averaged effective rates for each month
- Calculates outrights as: **Outright = 100 - Average Monthly Rate**
