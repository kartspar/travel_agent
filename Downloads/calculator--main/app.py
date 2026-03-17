from flask import Flask, request, jsonify, send_file, send_from_directory, abort
from datetime import datetime, timedelta
import csv
import io
import os
import json
from threading import Lock
import requests
from xml.etree import ElementTree as ET

try:
    from openpyxl import Workbook
    HAS_OPENPYXL = True
except ImportError:
    HAS_OPENPYXL = False

ROOT = os.path.dirname(__file__)
CASES_FILE = os.path.join(ROOT, 'cases.json')

app = Flask(__name__, static_folder='.', static_url_path='')
lock = Lock()

# Cache for real-time rates
_rates_cache = {'sofr': None, 'effr': None, 'timestamp': None}
_rates_cache_lock = Lock()
_contracts_cache = {'data': None, 'timestamp': None}
_contracts_cache_lock = Lock()


MONTH_CODES = {
    1: 'F', 2: 'G', 3: 'H', 4: 'J', 5: 'K', 6: 'M',
    7: 'N', 8: 'Q', 9: 'U', 10: 'V', 11: 'X', 12: 'Z'
}

MONTH_NAMES = {
    1: 'Jan', 2: 'Feb', 3: 'Mar', 4: 'Apr', 5: 'May', 6: 'Jun',
    7: 'Jul', 8: 'Aug', 9: 'Sep', 10: 'Oct', 11: 'Nov', 12: 'Dec'
}

MONTH_ABBR_TO_NUM = {v: k for k, v in MONTH_NAMES.items()}

FOMC_MEETING_DATES_2026 = [
    '2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17',
    '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09'
]


def _next_contract_month(year, month, offset):
    m = ((month - 1 + offset) % 12) + 1
    y = year + ((month - 1 + offset) // 12)
    return y, m


def _fetch_contract_price(symbol):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?interval=1d&range=1d"
    headers = {'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json,text/plain,*/*'}
    try:
        response = requests.get(url, headers=headers, timeout=10)
        if response.status_code != 200:
            print(f"[WARNING] Failed to fetch {symbol}: HTTP {response.status_code} - {response.text[:100]}")
            return None, None
        payload = response.json()
        result = payload.get('chart', {}).get('result') or []
        if not result:
            print(f"[WARNING] No result data for {symbol}")
            return None, None
        meta = result[0].get('meta', {})
        price = meta.get('regularMarketPrice')
        timestamp = meta.get('regularMarketTime')
        if price is None:
            print(f"[WARNING] No price data for {symbol}")
        return float(price) if price is not None else None, timestamp
    except Exception as e:
        print(f"[ERROR] Exception fetching {symbol}: {str(e)}")
        return None, None


def fetch_sr1_zq_strip(count=12):
    global _contracts_cache
    with _contracts_cache_lock:
        if _contracts_cache['timestamp'] and (datetime.utcnow() - _contracts_cache['timestamp']).seconds < 900:
            print(f"[INFO] Using cached contracts data (age: {(datetime.utcnow() - _contracts_cache['timestamp']).seconds}s)")
            return _contracts_cache['data'] or []

    now = datetime.utcnow()
    contracts = []
    for offset in range(count):
        y, m = _next_contract_month(now.year, now.month, offset)
        code = f"{MONTH_CODES[m]}{str(y % 100).zfill(2)}"
        label = f"{MONTH_NAMES[m]}-{str(y % 100).zfill(2)}"

        zq_symbol = f"ZQ{code}.CBT"
        sr1_symbol = f"SR1{code}.CME"

        zq_price, zq_ts = _fetch_contract_price(zq_symbol)
        sr1_price, sr1_ts = _fetch_contract_price(sr1_symbol)

        contracts.append({
            'contract': label,
            'zq_symbol': zq_symbol,
            'zq_price': round(zq_price, 4) if zq_price is not None else None,
            'zq_implied_rate': round(100.0 - zq_price, 4) if zq_price is not None else None,
            'sr1_symbol': sr1_symbol,
            'sr1_price': round(sr1_price, 4) if sr1_price is not None else None,
            'sr1_implied_rate': round(100.0 - sr1_price, 4) if sr1_price is not None else None,
            'asof': sr1_ts or zq_ts
        })

    with _contracts_cache_lock:
        _contracts_cache = {'data': contracts, 'timestamp': datetime.utcnow()}
    return contracts


def _month_start(year, month):
    return datetime(year, month, 1)


def _month_end(year, month):
    if month == 12:
        return datetime(year + 1, 1, 1) - timedelta(days=1)
    return datetime(year, month + 1, 1) - timedelta(days=1)


def _simulate_monthly_avg(base_effr_pct, meetings, target_months):
    if not target_months:
        return {}

    start_year, start_month = min(target_months)
    end_year, end_month = max(target_months)
    start = _month_start(start_year, start_month)
    end = _month_end(end_year, end_month)

    meetings_sorted = sorted(
        [{'date': datetime.strptime(m['date'], '%Y-%m-%d'), 'change_pct': float(m.get('change_pct', 0.0))} for m in meetings],
        key=lambda x: x['date']
    )

    month_sums = {k: 0.0 for k in target_months}
    month_counts = {k: 0 for k in target_months}

    cumulative_change = 0.0
    mi = 0
    d = start
    while d <= end:
        while mi < len(meetings_sorted) and meetings_sorted[mi]['date'] < d:
            cumulative_change += meetings_sorted[mi]['change_pct']
            mi += 1

        key = (d.year, d.month)
        if key in month_sums:
            day_rate = base_effr_pct + cumulative_change
            month_sums[key] += day_rate
            month_counts[key] += 1
        d = d + timedelta(days=1)

    averages = {}
    for key in target_months:
        cnt = month_counts.get(key, 0)
        averages[key] = (month_sums[key] / cnt) if cnt > 0 else base_effr_pct
    return averages


def _solve_linear_system(matrix, vector):
    n = len(vector)
    if n == 0:
        return []

    aug = [row[:] + [vector[i]] for i, row in enumerate(matrix)]
    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(aug[r][col]))
        if abs(aug[pivot_row][col]) < 1e-12:
            return None
        aug[col], aug[pivot_row] = aug[pivot_row], aug[col]

        pivot = aug[col][col]
        for j in range(col, n + 1):
            aug[col][j] /= pivot

        for r in range(n):
            if r == col:
                continue
            factor = aug[r][col]
            for j in range(col, n + 1):
                aug[r][j] -= factor * aug[col][j]

    return [aug[i][n] for i in range(n)]


def infer_implied_meeting_moves_from_zq(live_effr_pct, zq_contracts):
    observed = []
    for c in zq_contracts:
        zq_price = c.get('zq_price')
        label = c.get('contract', '')
        if zq_price is None or '-' not in label:
            continue
        mon, yy = label.split('-')
        month_num = MONTH_ABBR_TO_NUM.get(mon)
        if not month_num:
            continue
        year = 2000 + int(yy)
        observed.append({
            'year': year,
            'month': month_num,
            'avg_rate': 100.0 - float(zq_price)
        })

    if not observed:
        return [], []

    today = datetime.utcnow().date()
    meeting_dates = []
    for date_text in FOMC_MEETING_DATES_2026:
        dt = datetime.strptime(date_text, '%Y-%m-%d').date()
        if dt >= today:
            meeting_dates.append(dt)

    if not meeting_dates:
        return [], observed

    target_months = sorted({(o['year'], o['month']) for o in observed})
    meetings_zero = [{'date': d.strftime('%Y-%m-%d'), 'change_pct': 0.0} for d in meeting_dates]
    baseline = _simulate_monthly_avg(live_effr_pct, meetings_zero, target_months)

    n = len(meeting_dates)
    m = len(observed)
    a = [[0.0 for _ in range(n)] for _ in range(m)]
    y = [0.0 for _ in range(m)]

    for row_idx, obs in enumerate(observed):
        key = (obs['year'], obs['month'])
        y[row_idx] = obs['avg_rate'] - baseline[key]

    for col_idx, mtg in enumerate(meeting_dates):
        meetings_unit = [{'date': d.strftime('%Y-%m-%d'), 'change_pct': 0.0} for d in meeting_dates]
        meetings_unit[col_idx]['change_pct'] = 1.0
        avg_with_unit = _simulate_monthly_avg(live_effr_pct, meetings_unit, target_months)
        for row_idx, obs in enumerate(observed):
            key = (obs['year'], obs['month'])
            a[row_idx][col_idx] = avg_with_unit[key] - baseline[key]

    ridge = 1e-6
    ata = [[0.0 for _ in range(n)] for _ in range(n)]
    aty = [0.0 for _ in range(n)]
    for i in range(n):
        for j in range(n):
            ata[i][j] = sum(a[row][i] * a[row][j] for row in range(m)) + (ridge if i == j else 0.0)
        aty[i] = sum(a[row][i] * y[row] for row in range(m))

    solution = _solve_linear_system(ata, aty)
    if solution is None:
        solution = [0.0 for _ in range(n)]

    rows = []
    cumulative_pct = 0.0
    for idx, mtg in enumerate(meeting_dates):
        move_pct = max(-2.0, min(2.0, solution[idx]))
        cumulative_pct += move_pct
        move_bps = move_pct * 100.0
        direction = 'Hold'
        if move_bps > 1e-6:
            direction = 'Hike'
        elif move_bps < -1e-6:
            direction = 'Cut'
        rows.append({
            'meeting_date': mtg.strftime('%Y-%m-%d'),
            'implied_move_bps': round(move_bps, 2),
            'direction': direction,
            'cumulative_bps': round(cumulative_pct * 100.0, 2),
            'implied_effr_after_meeting': round(live_effr_pct + cumulative_pct, 4)
        })

    return rows, observed


def fetch_sofr_and_effr():
    """Fetch real-time SOFR and EFFR rates from Federal Reserve's API."""
    global _rates_cache
    
    try:
        with _rates_cache_lock:
            # Check if cache is fresh (less than 4 hours old)
            if _rates_cache['timestamp'] and (datetime.utcnow() - _rates_cache['timestamp']).seconds < 14400:
                return _rates_cache['sofr'], _rates_cache['effr']
        
        sofr = None
        effr = None
        
        # Fetch from NY Fed's official rates API
        try:
            rates_url = "https://markets.newyorkfed.org/api/rates/all/latest.json"
            print(f"[INFO] Fetching rates from {rates_url}")
            response = requests.get(rates_url, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                print(f"[INFO] Successfully received response")
                
                # Parse the refRates array
                if 'refRates' in data and isinstance(data['refRates'], list):
                    for rate_data in data['refRates']:
                        rate_type = rate_data.get('type')
                        
                        # Look for SOFR
                        if rate_type == 'SOFR' and 'percentRate' in rate_data:
                            sofr = float(rate_data['percentRate'])
                            effective_date = rate_data.get('effectiveDate', 'unknown')
                            print(f"[SOFR] Found: {sofr}% (effective: {effective_date})")
                        
                        # Look for EFFR
                        elif rate_type == 'EFFR' and 'percentRate' in rate_data:
                            effr = float(rate_data['percentRate'])
                            effective_date = rate_data.get('effectiveDate', 'unknown')
                            print(f"[EFFR] Found: {effr}% (effective: {effective_date})")
                else:
                    print("[WARN] No refRates found in response")
            else:
                print(f"[ERROR] API returned status {response.status_code}")
                
        except requests.exceptions.Timeout:
            print(f"[ERROR] Request timeout")
        except requests.exceptions.ConnectionError:
            print(f"[ERROR] Connection error")
        except Exception as e:
            print(f"[ERROR] {type(e).__name__}: {e}")
        
        # If both failed, provide default values
        if sofr is None and effr is None:
            print("[WARN] Using default fallback values")
            sofr = 3.71
            effr = 3.64
        elif sofr is None:
            print("[WARN] SOFR not found, using fallback")
            sofr = 3.71
        elif effr is None:
            print("[WARN] EFFR not found, using fallback")
            effr = 3.64
        
        print(f"[SUCCESS] Final rates - SOFR: {sofr}%, EFFR: {effr}%")
        
        # Update cache
        with _rates_cache_lock:
            _rates_cache = {
                'sofr': sofr,
                'effr': effr,
                'timestamp': datetime.utcnow()
            }
        
        return sofr, effr
    except Exception as e:
        print(f"[ERROR] fetch_sofr_and_effr failed: {e}")
        return 3.71, 3.64  # Return current default values


@app.route('/')
def index():
    return send_from_directory('.', 'index.html')


def parse_rate(text):
    """Parse rate input: accepts formats like '25bps', '0.25%', '5.25', or raw bps/percent.

    Returns: float percent (e.g., 0.25 for 25bps, or 5.25 for 5.25%).
    """
    if text is None:
        return 0.0
    text = str(text).strip()
    if text == '':
        return 0.0
    # bps explicit (e.g., '25bps' or '+25bps')
    if text.lower().endswith('bps'):
        try:
            return float(text[:-3]) / 100.0
        except ValueError:
            raise ValueError(f'Invalid bps value: {text}')
    # percent explicit (e.g., '0.25%')
    if text.endswith('%'):
        try:
            return float(text[:-1])
        except ValueError:
            raise ValueError(f'Invalid percent value: {text}')
    # Plain number: ambiguous. We'll interpret small integers as bps, and larger values as percent.
    try:
        v = float(text)
    except ValueError:
        raise ValueError(f'Invalid numeric value: {text}')
    # Heuristic: if abs(v) > 50 assume percent (e.g., 525 -> 525%), else assume bps
    if abs(v) > 50:
        return v
    return v / 100.0


def get_last_working_day(year, month):
    """Return the last working day (Mon-Fri) datetime for the given year/month."""
    # move to last day of month
    if month == 12:
        last = datetime(year + 1, 1, 1) - timedelta(days=1)
    else:
        last = datetime(year, month + 1, 1) - timedelta(days=1)
    # if weekend adjust
    if last.weekday() == 5:  # Saturday
        last = last - timedelta(days=1)
    elif last.weekday() == 6:  # Sunday
        last = last - timedelta(days=2)
    return last


def compute_outrights(effr_pct, meetings, me_bps=0.0, qe_bps=0.0, ye_bps=0.0):
    """
    Compute monthly outrights for 2026 using daily averages.

    - `effr_pct` is percent (e.g., 5.25)
    - `meetings` is a list of {'date': 'YYYY-MM-DD', 'change_pct': percent}
    - `me_bps`, `qe_bps`, `ye_bps` are basis points (numeric), applied as percent = bps/100

    Meeting changes are effective from the next calendar day after the meeting.
    ME/QE/YE are applied on the last working day and carried forward through consecutive weekends (including into the next month) until the next weekday clears them.
    """
    meetings_sorted = sorted(meetings, key=lambda x: datetime.strptime(x['date'], '%Y-%m-%d'))

    month_sums = [0.0] * 12
    month_counts = [0] * 12

    start = datetime(2026, 1, 1)
    end = datetime(2026, 12, 31)

    cum_change = 0.0
    mi = 0
    special_active = False
    special_value = 0.0

    # convert bps to percent
    me_pct = float(me_bps) / 100.0
    qe_pct = float(qe_bps) / 100.0
    ye_pct = float(ye_bps) / 100.0

    d = start
    while d <= end:
        # apply meeting changes effective from next day
        while mi < len(meetings_sorted) and datetime.strptime(meetings_sorted[mi]['date'], '%Y-%m-%d') < d:
            cum_change += meetings_sorted[mi]['change_pct']
            mi += 1

        day_rate = effr_pct + cum_change

        month = d.month
        last_wd = get_last_working_day(2026, month)

        # If this is the last working day: set special_active and special_value
        if d.date() == last_wd.date():
            special_active = True
            if month == 12:
                special_value = ye_pct
            elif month in (3, 6, 9):
                special_value = qe_pct
            else:
                special_value = me_pct

        # If weekday and not last working day, clear special
        if d.weekday() < 5 and d.date() != last_wd.date():
            special_active = False
            special_value = 0.0

        if special_active:
            day_rate += special_value

        month_sums[d.month - 1] += day_rate
        month_counts[d.month - 1] += 1

        d = d + timedelta(days=1)

    month_names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    out = []
    for i in range(12):
        avg = month_sums[i] / month_counts[i] if month_counts[i] > 0 else effr_pct
        outright = 100.0 - avg
        out.append({'month': f"{month_names[i]} 2026", 'avg_rate': round(avg, 4), 'outright': round(outright, 4)})
    return out


@app.route('/api/compute', methods=['POST'])
def api_compute():
    data = request.get_json(force=True)
    try:
        _, live_effr = fetch_sofr_and_effr()
        if live_effr is None:
            live_effr = 3.64
        effr_pct = float(live_effr)

        meetings_input = data.get('meetings', {})
        meetings = []
        if isinstance(meetings_input, dict):
            for date, raw in meetings_input.items():
                change_pct = 0.0
                if raw is not None and raw != '':
                    # meetings inputs expected in bps or percent string
                    if isinstance(raw, (int, float)):
                        change_pct = float(raw) / 100.0
                    else:
                        change_pct = parse_rate(str(raw))
                meetings.append({'date': date, 'change_pct': change_pct})
        else:
            for item in meetings_input:
                meetings.append({'date': item.get('date'), 'change_pct': float(item.get('change_pct', 0))})

        me = data.get('me', 0)
        qe = data.get('qe', 0)
        ye = data.get('ye', 0)
        me_bps = float(me) if me is not None and me != '' else 0.0
        qe_bps = float(qe) if qe is not None and qe != '' else 0.0
        ye_bps = float(ye) if ye is not None and ye != '' else 0.0

        results = compute_outrights(effr_pct, meetings, me_bps, qe_bps, ye_bps)
        return jsonify({'success': True, 'data': results, 'effr_used': effr_pct})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/get-contracts', methods=['GET'])
def api_get_contracts():
    try:
        count = request.args.get('count', default=12, type=int)
        count = max(1, min(count, 24))
        contracts = fetch_sr1_zq_strip(count=count)
        return jsonify({'success': True, 'contracts': contracts, 'count': len(contracts)})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@app.route('/api/implied-meetings', methods=['GET'])
def api_implied_meetings():
    try:
        count = request.args.get('count', default=12, type=int)
        count = max(1, min(count, 24))
        contracts = fetch_sr1_zq_strip(count=count)
        _, live_effr = fetch_sofr_and_effr()
        live_effr = float(live_effr) if live_effr is not None else 3.64

        implied_rows, observed_months = infer_implied_meeting_moves_from_zq(live_effr, contracts)

        return jsonify({
            'success': True,
            'live_effr': live_effr,
            'contracts_used': len([c for c in contracts if c.get('zq_price') is not None]),
            'observed_months': observed_months,
            'meetings': implied_rows
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@app.route('/api/download-csv', methods=['POST'])
def api_download_csv():
    data = request.get_json(force=True)
    try:
        resp = api_compute()
        if isinstance(resp, tuple) and resp[1] != 200:
            return resp
        body = resp.get_json()
        if not body.get('success'):
            return jsonify({'success': False, 'error': 'Compute failed'}), 400
        results = body['data']

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(['Month', 'Avg Rate (%)', 'Outright'])
        for r in results:
            writer.writerow([r['month'], r['avg_rate'], r['outright']])
        output.seek(0)
        return send_file(io.BytesIO(output.getvalue().encode('utf-8')), mimetype='text/csv', as_attachment=True, download_name='outrights_2026.csv')
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/download-excel', methods=['POST'])
def api_download_excel():
    if not HAS_OPENPYXL:
        return jsonify({'success': False, 'error': 'openpyxl not installed'}), 400
    
    try:
        # Load all saved cases
        cases = load_cases()
        
        if not cases:
            # If no cases saved, compute current and return single sheet
            data = request.get_json(force=True)
            resp = api_compute()
            if isinstance(resp, tuple) and resp[1] != 200:
                return resp
            body = resp.get_json()
            if not body.get('success'):
                return jsonify({'success': False, 'error': 'Compute failed'}), 400
            results = body['data']
            cases = [{'name': 'Current', 'results': results}]
        
        wb = Workbook()
        # Remove default sheet
        if len(wb.sheetnames) > 0:
            wb.remove(wb.active)
        
        # Create a sheet for each case
        for i, case in enumerate(cases):
            case_name = case.get('name', f'Case {i}')
            # Sanitize sheet name (max 31 chars, no special chars)
            safe_name = case_name.replace('[', '').replace(']', '').replace(':', '').replace('*', '').replace('?', '').replace('/', '').replace('\\', '')
            safe_name = safe_name[:31] if len(safe_name) > 31 else safe_name
            if not safe_name:
                safe_name = f'Case {i}'
            
            ws = wb.create_sheet(title=safe_name)
            results = case.get('results', [])
            
            # Headers
            ws.append(['Month', 'Avg Rate (%)', 'Outright', '1M Spread'])
            
            # Data rows with 1M spread calculation
            for j, r in enumerate(results):
                spread = 'N/A'
                if j < len(results) - 1:
                    spread = round(r['outright'] - results[j+1]['outright'], 4)
                ws.append([r['month'], r['avg_rate'], r['outright'], spread])
            
            # Auto-width columns
            for column in ws.columns:
                max_length = 0
                column_letter = column[0].column_letter
                for cell in column:
                    try:
                        if len(str(cell.value)) > max_length:
                            max_length = len(str(cell.value))
                    except:
                        pass
                adjusted_width = min(max_length + 2, 50)
                ws.column_dimensions[column_letter].width = adjusted_width
        
        # Write to bytes
        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        return send_file(output, mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', as_attachment=True, download_name='outrights_2026.xlsx')
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 400


def load_cases():
    if not os.path.exists(CASES_FILE):
        return []
    with lock:
        with open(CASES_FILE, 'r', encoding='utf-8') as f:
            try:
                return json.load(f)
            except Exception:
                return []


def save_cases(cases):
    with lock:
        with open(CASES_FILE, 'w', encoding='utf-8') as f:
            json.dump(cases, f, indent=2)


@app.route('/api/save-case', methods=['POST'])
def api_save_case():
    data = request.get_json(force=True)
    name = data.get('name') or f"Case {int(datetime.utcnow().timestamp())}"
    resp = api_compute()
    if isinstance(resp, tuple) and resp[1] != 200:
        return resp
    body = resp.get_json()
    if not body.get('success'):
        return jsonify({'success': False, 'error': 'Compute failed'}), 400
    results = body['data']

    cases = load_cases()
    case_id = len(cases)
    case = {'id': case_id, 'name': name, 'inputs': data, 'results': results, 'created': datetime.utcnow().isoformat()}
    cases.append(case)
    save_cases(cases)
    return jsonify({'success': True, 'case': case})


@app.route('/api/update-case/<int:case_id>', methods=['POST'])
def api_update_case(case_id):
    data = request.get_json(force=True)
    resp = api_compute()
    if isinstance(resp, tuple) and resp[1] != 200:
        return resp
    body = resp.get_json()
    if not body.get('success'):
        return jsonify({'success': False, 'error': 'Compute failed'}), 400
    results = body['data']

    cases = load_cases()
    for c in cases:
        if c['id'] == case_id:
            c['inputs'] = data
            c['results'] = results
            c['updated'] = datetime.utcnow().isoformat()
            save_cases(cases)
            return jsonify({'success': True, 'results': results})
    return jsonify({'success': False, 'error': 'Case not found'}), 404


@app.route('/api/get-rates', methods=['GET'])
def api_get_rates():
    """Fetch current real-time SOFR and EFFR rates."""
    try:
        sofr, effr = fetch_sofr_and_effr()
        return jsonify({
            'success': True,
            'sofr': sofr,
            'effr': effr,
            'timestamp': datetime.utcnow().isoformat()
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@app.route('/api/list-cases', methods=['GET'])
def api_list_cases():
    cases = load_cases()
    meta = [{'id': c['id'], 'name': c.get('name'), 'created': c.get('created')} for c in cases]
    return jsonify({'success': True, 'cases': meta})


@app.route('/api/get-case/<int:case_id>', methods=['GET'])
def api_get_case(case_id):
    cases = load_cases()
    for c in cases:
        if c['id'] == case_id:
            return jsonify({'success': True, 'case': c})
    return jsonify({'success': False, 'error': 'Not found'}), 404


@app.route('/api/delete-case/<int:case_id>', methods=['POST'])
def api_delete_case(case_id):
    cases = load_cases()
    found = False
    new_cases = []
    for c in cases:
        if c['id'] == case_id:
            found = True
            continue
        new_cases.append(c)
    if not found:
        return jsonify({'success': False, 'error': 'Case not found'}), 404
    # reassign ids to keep them sequential
    for idx, c in enumerate(new_cases):
        c['id'] = idx
    save_cases(new_cases)
    return jsonify({'success': True})


@app.route('/api/clear-cases', methods=['POST'])
def api_clear_cases():
    save_cases([])
    return jsonify({'success': True})


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5001, debug=False)
