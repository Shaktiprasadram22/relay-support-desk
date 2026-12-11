#!/usr/bin/env python3
"""Small, bounded localhost read benchmark; not a production capacity test."""
import argparse
import concurrent.futures
import json
import math
import platform
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--origin', default='http://127.0.0.1:5080')
parser.add_argument('--requests', type=int, default=60)
parser.add_argument('--concurrency', type=int, default=4)
args = parser.parse_args()
if urllib.parse.urlparse(args.origin).hostname not in ('localhost', '127.0.0.1', '::1'):
    parser.error('This helper only targets localhost. Use a dedicated load-test plan for hosted systems.')
if not 1 <= args.requests <= 200 or not 1 <= args.concurrency <= 8:
    parser.error('Use 1–200 requests and 1–8 concurrent clients.')
origin = args.origin.rstrip('/')
login = urllib.request.Request(origin + '/api/auth/demo',
    data=json.dumps({'tenantId': 'northstar', 'role': 'agent'}).encode(),
    headers={'Content-Type': 'application/json'})
with urllib.request.urlopen(login, timeout=10) as response:
    token = json.load(response)['token']
headers = {'Authorization': 'Bearer ' + token}

def get(path):
    return urllib.request.urlopen(urllib.request.Request(origin + path, headers=headers), timeout=10)

with get('/api/summary') as response:
    response.read()  # Explicit warm-up; results below are warm-cache observations.
with get('/api/diagnostics') as response:
    before = json.load(response)

def request(_):
    started = time.perf_counter()
    try:
        with get('/api/summary') as response:
            response.read()
            status = response.status
    except urllib.error.HTTPError as error:
        status = error.code
        error.close()
    except (OSError, TimeoutError):
        status = 'network_error'
    return (time.perf_counter() - started) * 1000, str(status)

started = time.perf_counter()
with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as pool:
    results = list(pool.map(request, range(args.requests)))
duration = time.perf_counter() - started
with get('/api/diagnostics') as response:
    after = json.load(response)
latencies = sorted(latency for latency, _ in results)
percentile = lambda p: round(latencies[max(0, math.ceil(len(latencies) * p) - 1)], 2)
print(json.dumps({
    'scope': 'Local warm-cache /api/summary; no internet latency or production capacity claim',
    'platform': platform.platform(),
    'requests': args.requests,
    'concurrency': args.concurrency,
    'statusCounts': dict(Counter(status for _, status in results)),
    'elapsedSeconds': round(duration, 3),
    'p50Ms': percentile(.50),
    'p95Ms': percentile(.95),
    'cacheHitsDelta': after['cacheHits'] - before['cacheHits'],
    'cacheMissesDelta': after['cacheMisses'] - before['cacheMisses'],
}, indent=2))
